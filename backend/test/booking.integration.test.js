import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { createBookingService } from '../src/booking-service.js';
import { createApp } from '../src/app.js';
import { verifyPassword } from '../src/auth.js';
import { ensureTestAccount } from '../src/accounts.js';
import { createFlightsRouter } from '../src/flights.js';

test('one-way booking transaction and concurrent seat claims',
  { skip: process.env.RUN_MYSQL_TESTS !== '1' }, async t => {
    // Dedicated disposable database only; never load the developer's .env here.
    const pool = mysql.createPool({
      host: '127.0.0.1', port: 13317, user: 'resky_app', password: 'isolated_test_app',
      database: 'resky', timezone: 'Z', connectionLimit: 8,
      allowPublicKeyRetrieval: true,
    });
    t.after(() => pool.end());
    const service = createBookingService(pool);
    const [[aircraft]] = await pool.query("SELECT id FROM aircraft WHERE registration = 'RS-DEMO-01'");
    const [flight] = await pool.execute(
      `INSERT INTO flights (flight_number, aircraft_id, origin, destination,
        departure_at_utc, arrival_at_utc, fare_krw)
       VALUES ('TEST101', ?, 'ICN', 'NRT', '2099-01-10 01:00:00', '2099-01-10 03:30:00', 200000)`, [aircraft.id]);
    const flightId = String(flight.insertId);
    await pool.execute(
      `INSERT INTO flight_seats SELECT ?, aircraft_id, seat_number FROM aircraft_seats WHERE aircraft_id = ?`,
      [flightId, aircraft.id]);
    const password = 'test-only-password-26';
    const ownerFixture = { email: 'owner@test.invalid', displayName: 'Owner', password };
    const u1 = await ensureTestAccount(pool, ownerFixture);
    const u2 = await ensureTestAccount(pool, { email: 'other@test.invalid', displayName: 'Other', password });
    const owner = u1.id, other = u2.id;
    const reject = (code) => error => error.code === code;
    const hold = (seatNumber, user = owner, requestKey = 'hold-key-' + seatNumber) =>
      service.hold(user, { flightId, seatNumber }, requestKey);
    const purchase = held => ({ holdId: held.holdId, holdVersion: held.version,
      passengerName: 'Test Traveler', contactEmail: 'traveler@test.invalid', acceptedTotalKrw: 200000 });

    await t.test('existing login account provisioning is repeatable and never resets its password', async () => {
      assert.equal((await ensureTestAccount(pool, ownerFixture)).id, owner);
      await assert.rejects(ensureTestAccount(pool, { ...ownerFixture, password: 'different-test-password-26' }), reject('TEST_ACCOUNT_EXISTS'));
      const [[row]] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [owner]);
      assert.notEqual(row.password_hash, password);
      assert.equal(await verifyPassword(password, row.password_hash), true);
    });

    await t.test('one booking reference persists in list/detail and a retry creates no duplicate', async () => {
      const held = await hold('1A');
      assert.equal(held.quote.totalFare, 200000);
      assert.equal(held.version, 1);
      assert.equal(new Date(held.expiresAt) - new Date(held.serverTime), 300000);
      const booking = await service.confirm(owner, purchase(held), 'purchase-key-1');
      assert.match(booking.reference, /^RS-[0-9A-HJKMNP-TV-Z]{8}$/);
      const retry = await service.confirm(owner, purchase(held), 'purchase-key-1');
      assert.equal(retry.reference, booking.reference);
      assert.equal((await service.list(owner)).bookings[0].reference, booking.reference);
      assert.equal((await service.detail(owner, booking.reference)).segments[0].seatNumber, '1A');
      assert.equal((await service.seats(flightId)).seats[0].status, 'occupied');
      await assert.rejects(service.detail(other, booking.reference), reject('BOOKING_NOT_FOUND'));
      assert.equal((await service.list(other)).bookings.length, 0);
      await assert.rejects(service.confirm(owner, purchase(held), 'another-purchase'), reject('HOLD_ALREADY_CONFIRMED'));
      const [[count]] = await pool.query('SELECT COUNT(*) AS n FROM bookings');
      assert.equal(count.n, 1);
    });

    await t.test('two users competing for a seat get exactly one hold', async () => {
      const results = await Promise.allSettled([hold('1B'), hold('1B', other)]);
      assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
      assert.equal(results.find(result => result.status === 'rejected').reason.code, 'SEAT_UNAVAILABLE');
    });

    await t.test('concurrent confirmation retries return the same reference', async () => {
      const held = await hold('1C');
      const results = await Promise.all([
        service.confirm(owner, purchase(held), 'purchase-key-2'),
        service.confirm(owner, purchase(held), 'purchase-key-2'),
      ]);
      assert.equal(results[0].reference, results[1].reference);
    });

    await t.test('expired hold fails purchase and its seat can be reclaimed', async () => {
      const held = await hold('1D');
      await pool.execute('UPDATE resky_holds.holds SET expires_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE id = ?', [held.holdId]);
      await pool.execute('UPDATE seat_claims SET expires_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE hold_id = ?', [held.holdId]);
      await assert.rejects(service.confirm(owner, purchase(held), 'expired-purchase'), reject('HOLD_EXPIRED'));
      assert.equal((await service.seats(flightId)).seats.find(s => s.seatNumber === '1D').status, 'available');
      const replacement = await hold('1D', other);
      assert.notEqual(replacement.holdId, held.holdId);
      await assert.rejects(service.release(owner, replacement.holdId), reject('HOLD_NOT_FOUND'));
    });

    await t.test('fare change never charges the accepted old quote', async () => {
      const held = await hold('1E');
      await pool.execute('UPDATE flights SET fare_krw = 210000 WHERE id = ?', [flightId]);
      await assert.rejects(service.confirm(owner, purchase(held), 'changed-purchase'), reject('FARE_CHANGED'));
      await pool.execute('UPDATE flights SET fare_krw = 200000 WHERE id = ?', [flightId]);
      await service.release(owner, held.holdId);
      await service.release(owner, held.holdId);
      assert.equal((await service.seats(flightId)).seats.find(s => s.seatNumber === '1E').status, 'available');
    });

    await t.test('keys cannot be reused with changed payloads and hold retries do not extend expiry', async () => {
      const held = await hold('1F');
      const retry = await hold('1F');
      assert.equal(retry.holdId, held.holdId);
      assert.equal(retry.expiresAt, held.expiresAt);
      await assert.rejects(hold('2A', owner, 'hold-key-1F'), reject('IDEMPOTENCY_CONFLICT'));
      await assert.rejects(service.confirm(owner, { ...purchase(held), acceptedTotalKrw: 1 }, 'tampered-purchase'), reject('FARE_CHANGED'));
      await assert.rejects(service.confirm(other, purchase(held), 'foreign-purchase'), reject('HOLD_NOT_FOUND'));
    });

    await t.test('failure after inserting reservation rolls back booking, item and claim together', async () => {
      const held = await hold('2B');
      const brokenPool = {
        execute: pool.execute.bind(pool),
        getConnection: async () => {
          const connection = await pool.getConnection();
          const original = connection.execute.bind(connection);
          connection.execute = async (sql, args) => {
            if (sql.includes('INSERT INTO booking_items')) throw new Error('Injected insert failure');
            return original(sql, args);
          };
          const release = connection.release.bind(connection);
          connection.release = () => { connection.execute = original; connection.release = release; release(); };
          return connection;
        },
      };
      await assert.rejects(createBookingService(brokenPool).confirm(owner, purchase(held), 'rollback-purchase'), /Injected insert failure/);
      const [[count]] = await pool.execute('SELECT COUNT(*) AS n FROM bookings WHERE hold_id = ?', [held.holdId]);
      assert.equal(count.n, 0);
      const [[claim]] = await pool.execute('SELECT hold_id FROM seat_claims WHERE flight_id = ? AND seat_number = ?', [flightId, '2B']);
      assert.equal(claim.hold_id, held.holdId);
      assert.ok((await service.confirm(owner, purchase(held), 'rollback-purchase')).reference);
    });
    await t.test('HTTP login -> hold -> purchase -> owner My Bookings with session restart persistence', async httpTest => {
      const makeServer = async () => {
        const server = createApp(pool, { flightsRouter: createFlightsRouter(pool) }).listen(0, '127.0.0.1');
        await new Promise(resolve => server.once('listening', resolve));
        return server;
      };
      let server = await makeServer();
      t.after(() => new Promise(resolve => server.close(resolve)));
      let base = 'http://127.0.0.1:' + server.address().port;
      const client = () => {
        let cookie = '', csrf = '';
        return {
          async request(path, method = 'GET', body, idempotencyKey, extraHeaders = {}) {
            const response = await fetch(base + path, {
              method, headers: { Origin: 'http://localhost:8080', Cookie: cookie,
                'Content-Type': 'application/json', 'X-CSRF-Token': csrf,
                ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}), ...extraHeaders },
              body: body === undefined ? undefined : JSON.stringify(body),
            });
            const setCookie = response.headers.get('set-cookie');
            if (setCookie) {
              assert.match(setCookie, /HttpOnly/);
              assert.match(setCookie, /SameSite=Lax/i);
              cookie = setCookie.split(';')[0];
            }
            const data = response.status === 204 ? null : await response.json();
            if (data?.csrfToken) csrf = data.csrfToken;
            return { status: response.status, data, cookie };
          },
        };
      };
      const alice = client(), bob = client(), anonymous = client();
      assert.equal((await anonymous.request('/api/bookings')).status, 401);
      await httpTest.test('HTTP registration validates input, prevents duplicate accounts and cannot grant roles', async () => {
        const signup = { email: ' NewTraveler@Test.Invalid ', password: '12345678', passwordConfirmation: '12345678', role: 'admin' };
        await anonymous.request('/api/auth/session');
        assert.equal((await anonymous.request('/api/auth/register', 'POST', signup, null, { 'X-CSRF-Token': '' })).status, 403);
        for (const body of [
          { ...signup, password: '1234567', passwordConfirmation: '1234567' },
          { ...signup, password: 'x'.repeat(65), passwordConfirmation: 'x'.repeat(65) },
          { ...signup, email: 'invalid' },
          { ...signup, passwordConfirmation: undefined },
          { ...signup, passwordConfirmation: 'mismatch' },
        ]) {
          const invalid = await anonymous.request('/api/auth/register', 'POST', body);
          assert.equal(invalid.status, 400);
          assert.equal(invalid.data.error.code, 'INVALID_REGISTRATION');
        }
        const registered = await anonymous.request('/api/auth/register', 'POST', signup);
        assert.equal(registered.status, 201);
        assert.equal(registered.data.user.email, 'newtraveler@test.invalid');
        assert.equal(registered.data.user.role, 'traveler');
        assert.equal(registered.data.user.displayName, '');
        assert.equal(JSON.stringify(registered.data).includes('password'), false);
        assert.equal((await anonymous.request('/api/auth/session')).data.user, null);
        const duplicate = await anonymous.request('/api/auth/register', 'POST', signup);
        assert.equal(duplicate.status, 409);
        assert.equal(duplicate.data.error.code, 'EMAIL_IN_USE');
        const [[stored]] = await pool.execute('SELECT * FROM users WHERE id = ?', [registered.data.user.id]);
        assert.notEqual(stored.password_hash, signup.password);
        assert.equal(await verifyPassword(signup.password, stored.password_hash), true);
        assert.equal((await anonymous.request('/api/auth/login', 'POST', { email: signup.email, password: signup.password })).status, 200);
        assert.equal((await anonymous.request('/api/auth/logout', 'POST', {})).status, 204);
        const first = client(), second = client();
        await first.request('/api/auth/session');
        await second.request('/api/auth/session');
        const raceBody = { ...signup, email: 'race@test.invalid' };
        const results = await Promise.all([
          first.request('/api/auth/register', 'POST', raceBody),
          second.request('/api/auth/register', 'POST', raceBody),
        ]);
        assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
        const [[count]] = await pool.query("SELECT COUNT(*) AS n FROM users WHERE email = 'race@test.invalid'");
        assert.equal(count.n, 1);
        const maximum = { email: 'maximum@test.invalid', password: 'x'.repeat(64), passwordConfirmation: 'x'.repeat(64) };
        assert.equal((await first.request('/api/auth/register', 'POST', maximum)).status, 201);
      });
      const bootstrap = await alice.request('/api/auth/session');
      assert.equal(bootstrap.data.user, null);
      assert.equal((await alice.request('/api/auth/login', 'POST', { email: 'owner@test.invalid', password }, null,
        { Origin: 'https://untrusted.invalid' })).status, 403);
      const login = await alice.request('/api/auth/login', 'POST', { email: 'owner@test.invalid', password });
      assert.equal(login.status, 200);
      assert.equal(login.data.user.id, owner);
      assert.notEqual(login.cookie, bootstrap.cookie);
      await bob.request('/api/auth/session');
      assert.equal((await bob.request('/api/auth/login', 'POST', { email: 'other@test.invalid', password: 'wrong' })).status, 401);
      assert.equal((await bob.request('/api/auth/login', 'POST', { email: 'other@test.invalid', password })).status, 200);
      const held = await alice.request('/api/holds', 'POST', { flightId, seatNumber: '2C' }, 'http-hold-key');
      assert.equal(held.status, 201);
      assert.equal((await alice.request('/api/holds/' + held.data.holdId)).data.status, 'active');
      assert.equal((await bob.request('/api/holds/' + held.data.holdId)).status, 404);
      const duringHold = await bob.request(`/api/flights/${flightId}/seats`);
      const seat = duringHold.data.seats.find(s => s.seatNumber === '2C');
      assert.equal(seat.status, 'held');
      assert.equal(seat.heldByYou, false);
      const confirmBody = purchase(held.data);
      const wrongVersion = await alice.request('/api/bookings', 'POST', { ...confirmBody, holdVersion: 2 }, 'http-wrong-version');
      assert.equal(wrongVersion.data.error.code, 'HOLD_VERSION_MISMATCH');
      assert.equal((await alice.request('/api/bookings', 'POST', confirmBody, 'http-purchase-key', { 'X-CSRF-Token': '' })).status, 403);
      const confirmation = await alice.request('/api/bookings', 'POST', confirmBody, 'http-purchase-key');
      assert.equal(confirmation.status, 201);
      const reference = confirmation.data.reference;
      assert.ok((await alice.request('/api/bookings')).data.bookings.some(b => b.reference === reference));
      assert.equal((await alice.request('/api/bookings/' + reference)).data.reference, reference);
      assert.equal((await bob.request('/api/bookings/' + reference)).status, 404);
      const retry = await alice.request('/api/bookings', 'POST', confirmBody, 'http-purchase-key');
      assert.equal(retry.data.reference, reference);
      const search = await alice.request('/api/flights?origin=ICN&destination=NRT&departureDate=2099-01-10&passengers=9');
      assert.equal(search.status, 200);
      assert.ok(search.data.flights.find(f => f.id === flightId).availableSeats < 180);
      await new Promise(resolve => server.close(resolve));
      server = await makeServer();
      base = 'http://127.0.0.1:' + server.address().port;
      assert.equal((await alice.request('/api/auth/session')).data.user.id, owner);
      assert.equal((await alice.request('/api/bookings/' + reference)).data.reference, reference);
      assert.equal((await alice.request('/api/auth/logout', 'POST', {})).status, 204);
      assert.equal((await alice.request('/api/bookings')).status, 401);
      await httpTest.test('health detects unapplied migrations even with a stale cookie, and recovers after migration', async () => {
        const admin = mysql.createPool({ host: '127.0.0.1', port: 13317,
          user: 'root', password: 'isolated_test_root', database: 'resky', allowPublicKeyRetrieval: true });
        try {
          assert.equal((await alice.request('/api/health/db')).data.migrations, 'ready');
          for (const table of ['auth_sessions', 'seat_claims', 'resky_holds.holds']) {
            const backup = table + '_readiness_test';
            await admin.query(`RENAME TABLE ${table} TO ${backup}`);
            try {
              const response = await alice.request('/api/health/db', 'GET', undefined, null,
                { Cookie: 'resky_session=' + 'a'.repeat(64) });
              assert.equal(response.status, 503);
              assert.equal(response.data.error.code, 'MIGRATIONS_REQUIRED');
              assert.ok(response.data.missingObjects.includes(table));
            } finally { await admin.query(`RENAME TABLE ${backup} TO ${table}`); }
          }
          assert.equal((await alice.request('/api/health/db')).status, 200);
        } finally { await admin.end(); }
      });
    });
  });
