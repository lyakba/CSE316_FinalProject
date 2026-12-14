import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { createBookingService } from '../src/booking-service.js';
import { ensureTestAccount } from '../src/accounts.js';
import { createApp } from '../src/app.js';

test('atomic group booking and retry-safe cancellation', { skip: process.env.RUN_MYSQL_TESTS !== '1' }, async t => {
  const options = { host: '127.0.0.1', port: 13317, user: 'resky_app', password: 'isolated_test_app',
    database: 'resky', timezone: 'Z', connectionLimit: 8, allowPublicKeyRetrieval: true };
  const pool = mysql.createPool(options);
  t.after(() => pool.end());
  const api = createBookingService(pool), password = 'group-test-password';
  const user = await ensureTestAccount(pool, { email: 'group@test.invalid', password });
  const other = await ensureTestAccount(pool, { email: 'competitor@test.invalid', password });
  const [[aircraft]] = await pool.query("SELECT id FROM aircraft WHERE registration = 'RS-DEMO-01'");
  const addFlight = async (number, origin, destination, departure, arrival, fare) => {
    const [row] = await pool.execute(`INSERT INTO flights
      (flight_number, aircraft_id, origin, destination, departure_at_utc, arrival_at_utc, fare_krw)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [number, aircraft.id, origin, destination, departure, arrival, fare]);
    await pool.execute('INSERT INTO flight_seats SELECT ?, aircraft_id, seat_number FROM aircraft_seats WHERE aircraft_id = ?', [row.insertId, aircraft.id]);
    return String(row.insertId);
  };
  const out = await addFlight('GROUP101', 'ICN', 'NRT', '2099-02-01 01:00:00', '2099-02-01 03:30:00', 200000);
  const back = await addFlight('GROUP301', 'NRT', 'ICN', '2099-02-05 04:00:00', '2099-02-05 06:30:00', 180000);
  let sequence = 0;
  const key = () => 'group-action-' + ++sequence;
  const selection = (row, count = 2) => ({
    passengers: Array.from({ length: count }, (_, i) => ({ id: 'p' + (i + 1), name: 'Same Name' })),
    segments: [out, back].map(flightId => ({ flightId,
      seats: Array.from({ length: count }, (_, i) => ({ passengerId: 'p' + (i + 1), seatNumber: row + 'ABCDEF'[i] })) })),
  });
  const purchase = hold => ({ holdId: hold.holdId, holdVersion: hold.version,
    contactEmail: 'group@test.invalid', acceptedTotalKrw: hold.quote.totalFare });
  const buy = async (row, count = 2) => {
    const hold = await api.hold(user.id, selection(row, count), key());
    return { hold, booking: await api.confirm(user.id, purchase(hold), key()) };
  };
  const code = expected => error => error.code === expected;
  const seat = async (flightId, seatNumber) => (await api.seats(flightId)).seats.find(s => s.seatNumber === seatNumber).status;

  await t.test('one reference covers every passenger and both legs, including duplicate names', async () => {
    const holdKey = key();
    const held = await api.hold(user.id, selection('3', 3), holdKey);
    assert.equal((await api.hold(user.id, selection('3', 3), holdKey)).expiresAt, held.expiresAt);
    await assert.rejects(api.hold(user.id, { flightId: out, seatNumber: '3D' }, holdKey), code('IDEMPOTENCY_CONFLICT'));
    await assert.rejects(api.confirm(other.id, purchase(held), key()), code('HOLD_NOT_FOUND'));
    assert.equal(held.quote.totalFare, 1140000);
    assert.equal(held.segments.length, 2);
    assert.equal((await api.seats(out, user.id)).seats.find(s => s.seatNumber === '3A').heldByYou, true);
    const requestKey = key();
    const results = await Promise.all([
      api.confirm(user.id, purchase(held), requestKey), api.confirm(user.id, purchase(held), requestKey),
    ]);
    assert.match(results[0].reference, /^RS-[0-9A-HJKMNP-TV-Z]{8}$/);
    assert.equal(results[0].reference, results[1].reference);
    assert.equal(results[0].passengers.length, 3);
    assert.equal(results[0].segments.length, 2);
    assert.equal(results[0].segments[1].passengers.length, 3);
    assert.equal(await seat(back, '3C'), 'occupied');
    assert.ok((await api.list(user.id)).bookings.some(b => b.reference === results[0].reference));
    await assert.rejects(api.detail(other.id, results[0].reference), code('BOOKING_NOT_FOUND'));
    await assert.rejects(api.confirm(user.id, { ...purchase(held), contactEmail: 'changed@test.invalid' }, requestKey), code('IDEMPOTENCY_CONFLICT'));
  });

  await t.test('conflict on a return seat leaves no partial outbound hold', async () => {
    const blocker = await api.hold(other.id, { flightId: back, seatNumber: '4B' }, key());
    await assert.rejects(api.hold(user.id, selection('4'), key()), code('SEAT_UNAVAILABLE'));
    assert.equal(await seat(out, '4A'), 'available');
    assert.equal(await seat(back, '4A'), 'available');
    await api.release(other.id, blocker.holdId);
  });

  await t.test('nine passengers can book one-way with a single quote and reference', async () => {
    const request = { passengers: Array.from({ length: 9 }, (_, i) => ({ id: 'p' + i, name: 'Traveler ' + i })),
      segments: [{ flightId: out, seats: Array.from({ length: 9 }, (_, i) => ({
        passengerId: 'p' + i, seatNumber: String(12 + Math.floor(i / 6)) + 'ABCDEF'[i % 6],
      })) }] };
    const held = await api.hold(user.id, request, key());
    assert.equal(held.quote.totalFare, 1800000);
    const booking = await api.confirm(user.id, purchase(held), key());
    assert.equal(booking.segments.length, 1);
    assert.equal(booking.segments[0].passengers.length, 9);
    assert.equal((await api.cancel(user.id, booking.reference, { scope: 'booking' }, key())).refund.amountKrw, 1800000);
  });

  await t.test('failure on a later group item rolls back every purchase and cancellation write', async () => {
    const held = await api.hold(user.id, selection('14'), key());
    const failPool = sqlFragment => ({
      execute: pool.execute.bind(pool), query: pool.query.bind(pool),
      getConnection: async () => {
        const c = await pool.getConnection(), execute = c.execute.bind(c), release = c.release.bind(c);
        let inserts = 0;
        c.execute = async (sql, params) => {
          if (sql.includes(sqlFragment) && ++inserts === 2) throw new Error('Injected group failure');
          return execute(sql, params);
        };
        c.release = () => { c.execute = execute; c.release = release; release(); };
        return c;
      },
    });
    const requestKey = key();
    await assert.rejects(createBookingService(failPool('INSERT INTO booking_items')).confirm(user.id, purchase(held), requestKey), /Injected group failure/);
    const [[rows]] = await pool.execute('SELECT COUNT(*) AS n FROM bookings WHERE hold_id = ?', [held.holdId]);
    assert.equal(rows.n, 0);
    assert.equal(await seat(back, '14B'), 'held');
    const booked = await api.confirm(user.id, purchase(held), requestKey);
    const cancelKey = key();
    await assert.rejects(createBookingService(failPool('INSERT INTO booking_refunds')).cancel(user.id, booked.reference, { scope: 'booking' }, cancelKey), /Injected group failure/);
    assert.equal((await api.detail(user.id, booked.reference)).refundTotalKrw, 0);
    assert.equal(await seat(out, '14A'), 'occupied');
    assert.equal((await api.cancel(user.id, booked.reference, { scope: 'booking' }, cancelKey)).refund.amountKrw, 760000);
  });

  await t.test('concurrent overlapping itineraries get one complete hold, never mixed owners', async () => {
    const first = selection('5'), second = selection('5');
    for (const segment of second.segments) segment.seats[0].seatNumber = '5C';
    const firstKey = key(), secondKey = key();
    const results = await Promise.allSettled([
      api.hold(user.id, first, firstKey), api.hold(other.id, second, secondKey),
    ]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const winner = results.findIndex(r => r.status === 'fulfilled');
    const loserError = results[1 - winner].reason;
    assert.ok(['SEAT_UNAVAILABLE', 'RETRY_REQUEST'].includes(loserError.code));
    if (loserError.code === 'RETRY_REQUEST') {
      await assert.rejects(api.hold(winner === 0 ? other.id : user.id,
        winner === 0 ? second : first, winner === 0 ? secondKey : firstKey), code('SEAT_UNAVAILABLE'));
    }
    assert.equal(await seat(out, winner === 0 ? '5C' : '5A'), 'available');
    await api.release(winner === 0 ? user.id : other.id, results[winner].value.holdId);
  });

  await t.test('fare changes or cancelled returns prevent the entire purchase', async () => {
    const held = await api.hold(user.id, selection('6'), key());
    await pool.execute('UPDATE flights SET fare_krw = 999999 WHERE id = ?', [back]);
    await assert.rejects(api.confirm(user.id, purchase(held), key()), code('FARE_CHANGED'));
    await pool.execute("UPDATE flights SET fare_krw = 180000, status = 'cancelled' WHERE id = ?", [back]);
    await assert.rejects(api.confirm(user.id, purchase(held), key()), code('FLIGHT_UNAVAILABLE'));
    const [[n]] = await pool.execute('SELECT COUNT(*) AS n FROM bookings WHERE hold_id = ?', [held.holdId]);
    assert.equal(n.n, 0);
    await pool.execute("UPDATE flights SET status = 'scheduled' WHERE id = ?", [back]);
    await api.release(user.id, held.holdId);
    assert.equal(await seat(out, '6A'), 'available');
    assert.equal(await seat(back, '6B'), 'available');
  });

  await t.test('expired itinerary cannot purchase and all seats can be reclaimed', async () => {
    const held = await api.hold(user.id, selection('7'), key());
    await pool.execute('UPDATE resky_holds.itinerary_holds SET expires_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE id = ?', [held.holdId]);
    await pool.execute('UPDATE seat_claims SET expires_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE hold_id = ?', [held.holdId]);
    await assert.rejects(api.confirm(user.id, purchase(held), key()), code('HOLD_EXPIRED'));
    const replacement = await api.hold(other.id, selection('7'), key());
    await api.release(user.id, held.holdId); // must not remove the replacement owner's claims
    assert.equal(await seat(back, '7A'), 'held');
    await api.release(other.id, replacement.holdId);
  });

  await t.test('invalid return route is rejected before any hold is saved', async () => {
    const invalid = selection('8');
    invalid.segments.reverse();
    await assert.rejects(api.hold(user.id, invalid, key()), code('INVALID_ROUND_TRIP'));
    assert.equal(await seat(out, '8A'), 'available');
  });

  await t.test('passenger splits refund original fares, link references and never refund twice', async () => {
    const { booking } = await buy('9');
    await pool.execute('UPDATE flights SET fare_krw = 999999 WHERE id IN (?, ?)', [out, back]);
    const requestKey = key(), body = { scope: 'passengers', passengerIds: ['p2'] };
    const [first, retry] = await Promise.all([
      api.cancel(user.id, booking.reference, body, requestKey), api.cancel(user.id, booking.reference, body, requestKey),
    ]);
    assert.deepEqual(retry, first);
    assert.equal(first.refund.amountKrw, 380000);
    assert.equal(first.status, 'partially_cancelled');
    assert.match(first.cancelledReference, /^RS-CX-/);
    assert.equal(await seat(out, '9B'), 'available');
    assert.equal(await seat(back, '9A'), 'occupied');
    const linked = await api.detail(user.id, first.cancelledReference);
    assert.equal(linked.parentReference, booking.reference);
    assert.equal(linked.passengers.length, 1);
    assert.equal(linked.totalPaidKrw, 0);
    assert.equal(linked.refundTotalKrw, 380000);
    await assert.rejects(api.detail(other.id, first.cancelledReference), code('BOOKING_NOT_FOUND'));
    await assert.rejects(api.cancel(other.id, booking.reference, body, key()), code('BOOKING_NOT_FOUND'));
    await assert.rejects(api.cancel(user.id, booking.reference, { scope: 'booking' }, requestKey), code('IDEMPOTENCY_CONFLICT'));
    const replacement = await api.hold(other.id, { flightId: out, seatNumber: '9B' }, key());
    assert.equal((await api.cancel(user.id, booking.reference, body, key())).refund.amountKrw, 0);
    assert.equal(await seat(out, '9B'), 'held');
    await api.release(other.id, replacement.holdId);
    assert.ok((await api.list(user.id)).bookings.some(b => b.reference === first.cancelledReference));
    assert.equal((await api.cancel(user.id, booking.reference, { scope: 'segment', flightId: back }, key())).refund.amountKrw, 180000);
    assert.equal(await seat(out, '9A'), 'occupied');
    const afterReturnCancellation = (await api.list(user.id)).bookings.find(item => item.reference === booking.reference);
    assert.equal(afterReturnCancellation.lastActiveArrivalAt, booking.segments[0].arrivalAt);
    assert.equal(linked.lastActiveArrivalAt, null);
    assert.equal((await api.cancel(user.id, booking.reference, { scope: 'booking' }, key())).refund.amountKrw, 200000);
    const final = await api.detail(user.id, booking.reference);
    assert.equal(final.status, 'cancelled');
    assert.equal(final.refundTotalKrw, final.totalPaidKrw);
    assert.equal(final.lastActiveArrivalAt, null);
    assert.equal((await api.cancel(user.id, booking.reference, { scope: 'booking' }, key())).refund.amountKrw, 0);
    await pool.execute('UPDATE flights SET fare_krw = 200000 WHERE id = ?', [out]);
    await pool.execute('UPDATE flights SET fare_krw = 180000 WHERE id = ?', [back]);
  });

  await t.test('one expired segment blocks whole/passenger cancellation without partial refund', async () => {
    const { booking } = await buy('10');
    await pool.execute(`UPDATE flights SET departure_at_utc =
      DATE(UTC_TIMESTAMP() + INTERVAL 9 HOUR) - INTERVAL 9 HOUR + INTERVAL 3 HOUR WHERE id = ?`, [out]);
    await assert.rejects(api.cancel(user.id, booking.reference, { scope: 'booking' }, key()), code('CANCELLATION_CUTOFF'));
    await assert.rejects(api.cancel(user.id, booking.reference, { scope: 'passengers', passengerIds: ['p1'] }, key()), code('CANCELLATION_CUTOFF'));
    assert.equal((await api.detail(user.id, booking.reference)).refundTotalKrw, 0);
    assert.equal(await seat(back, '10A'), 'occupied');
    assert.equal((await api.cancel(user.id, booking.reference, { scope: 'segment', flightId: back }, key())).refund.amountKrw, 360000);
    assert.equal(await seat(out, '10A'), 'occupied');
    await pool.execute("UPDATE flights SET departure_at_utc = '2099-02-01 01:00:00' WHERE id = ?", [out]);
  });

  await t.test('group HTTP endpoints use session owner and return grouped detail', async () => {
    const server = createApp(pool).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    try {
      const base = 'http://127.0.0.1:' + server.address().port;
      let cookie = '', csrf = '';
      const call = async (path, method = 'GET', body, requestKey) => {
        const response = await fetch(base + path, { method, headers: {
          Cookie: cookie, Origin: 'http://localhost:8080', 'X-CSRF-Token': csrf,
          'Content-Type': 'application/json', ...(requestKey ? { 'Idempotency-Key': requestKey } : {}),
        }, body: body ? JSON.stringify(body) : undefined });
        if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        const data = await response.json(); if (data.csrfToken) csrf = data.csrfToken;
        assert.ok(response.ok, JSON.stringify(data)); return data;
      };
      await call('/api/auth/session');
      await call('/api/auth/login', 'POST', { email: 'group@test.invalid', password });
      const held = await call('/api/holds', 'POST', selection('11'), key());
      const booked = await call('/api/bookings', 'POST', purchase(held), key());
      assert.equal((await call('/api/bookings/' + booked.reference)).segments[0].passengers.length, 2);
      const cancelled = await call('/api/bookings/' + booked.reference + '/cancellations', 'POST', { scope: 'booking' }, key());
      assert.equal(cancelled.refund.amountKrw, booked.totalPaidKrw);
    } finally { await new Promise(resolve => server.close(resolve)); }
  });

  await t.test('legacy one-traveler bookings remain readable and support refund-safe cancellation', async () => {
    const held = await api.hold(user.id, { flightId: out, seatNumber: '15A' }, key());
    const booked = await api.confirm(user.id, { ...purchase(held), passengerName: 'Legacy Traveler' }, key());
    const detail = await api.detail(user.id, booked.reference);
    assert.equal(detail.segments[0].passengerName, 'Legacy Traveler');
    const body = { scope: 'passengers', passengerIds: [detail.segments[0].passengerId] }, requestKey = key();
    const cancelled = await api.cancel(user.id, booked.reference, body, requestKey);
    assert.equal(cancelled.refund.amountKrw, 200000);
    assert.deepEqual(await api.cancel(user.id, booked.reference, body, requestKey), cancelled);
    assert.equal((await api.detail(user.id, booked.reference)).status, 'cancelled');
    assert.equal(await seat(out, '15A'), 'available');
  });
});
