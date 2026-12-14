import { randomUUID } from 'node:crypto';
import { BookingError } from './booking-service.js';

const fail = (status, code, message) => {
  throw new BookingError(status, code, message);
};
const fields = [
  'flightNumber',
  'origin',
  'destination',
  'departureAt',
  'arrivalAt',
  'farePerPassenger',
];
const maxFare = 238609294;
export function flightInput(body, prior = null) {
  if (
    !body ||
    Array.isArray(body) ||
    !Object.keys(body).length ||
    Object.keys(body).some((k) => !fields.includes(k))
  )
    fail(400, 'INVALID_FLIGHT', 'Supply supported flight fields.');
  const p = { ...prior, ...body };
  const timestamp = (value) =>
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value.slice(0, 10) + 'T00:00:00Z').toISOString().slice(0, 10) ===
      value.slice(0, 10);
  if (
    typeof p.flightNumber !== 'string' ||
    !/^[A-Z0-9]{2,10}$/.test(p.flightNumber) ||
    typeof p.origin !== 'string' ||
    !/^[A-Z]{3}$/.test(p.origin) ||
    typeof p.destination !== 'string' ||
    !/^[A-Z]{3}$/.test(p.destination) ||
    p.origin === p.destination ||
    !timestamp(p.departureAt) ||
    !timestamp(p.arrivalAt) ||
    Date.parse(p.arrivalAt) <= Date.parse(p.departureAt) ||
    !Number.isSafeInteger(p.farePerPassenger) ||
    p.farePerPassenger < 1 ||
    p.farePerPassenger > maxFare
  )
    fail(
      400,
      'INVALID_FLIGHT',
      'Supply flight number, distinct airports, valid offset timestamps and a positive integer fare within the supported range.',
    );
  return p;
}
const iso = (value) => new Date(value).toISOString();
const view = (row) => ({
  id: String(row.id),
  flightNumber: row.flight_number,
  origin: row.origin,
  destination: row.destination,
  departureAt: iso(row.departure_at_utc),
  arrivalAt: iso(row.arrival_at_utc),
  originTimeZone: row.origin_time_zone,
  destinationTimeZone: row.destination_time_zone,
  farePerPassenger: row.fare_krw,
  currency: 'KRW',
  status: row.status,
  capacity: row.capacity,
  hasBookingHistory: Boolean(row.has_history),
  activeReservations: row.active_reservations,
});
const select = `SELECT f.*,o.time_zone AS origin_time_zone,d.time_zone AS destination_time_zone,a.capacity,
  EXISTS(SELECT 1 FROM booking_items i WHERE i.flight_id=f.id) AS has_history,
  (SELECT COUNT(*) FROM booking_items i WHERE i.flight_id=f.id AND i.status='confirmed') AS active_reservations
  FROM flights f JOIN airports o ON o.code=f.origin JOIN airports d ON d.code=f.destination
  JOIN aircraft a ON a.id=f.aircraft_id WHERE NOT EXISTS(SELECT 1 FROM flight_deletions x WHERE x.flight_id=f.id)`;

export function createFlightAdminService(pool) {
  async function tx(fn) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const result = await fn(c);
      await c.commit();
      return result;
    } catch (e) {
      await c.rollback();
      if (e.code === 'ER_DUP_ENTRY')
        fail(409, 'FLIGHT_EXISTS', 'A flight with that number and departure already exists.');
      if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code))
        fail(409, 'RETRY_REQUEST', 'Concurrent change; retry the request.');
      throw e;
    } finally {
      c.release();
    }
  }
  async function flight(c, id, lock = false) {
    if (!/^[1-9]\d{0,19}$/.test(id || '')) fail(404, 'FLIGHT_NOT_FOUND', 'Flight not found.');
    const [[row]] = await c.execute(
      `SELECT * FROM flights WHERE id=?${lock ? ' FOR UPDATE' : ''}`,
      [id],
    );
    const [[deleted]] = await c.execute(
      'SELECT flight_id FROM flight_deletions WHERE flight_id=?',
      [id],
    );
    if (!row || deleted) fail(404, 'FLIGHT_NOT_FOUND', 'Flight not found.');
    return row;
  }
  async function get(c, id) {
    const [[row]] = await c.execute(select + ' AND f.id=?', [id]);
    if (!row) fail(404, 'FLIGHT_NOT_FOUND', 'Flight not found.');
    return view(row);
  }
  async function aircraft(c) {
    const [[row]] = await c.query(
      "SELECT * FROM aircraft WHERE registration='RS-DEMO-01' FOR UPDATE",
    );
    if (!row || row.capacity !== 180)
      fail(503, 'AIRCRAFT_UNAVAILABLE', 'The 180-seat demo aircraft is unavailable.');
    return row;
  }
  async function requireFuture(c, f) {
    const [[clock]] = await c.query('SELECT UTC_TIMESTAMP(3) AS now');
    if (f.status !== 'scheduled' || new Date(f.departure_at_utc) <= new Date(clock.now))
      fail(
        409,
        'FLIGHT_UNAVAILABLE',
        'Only future scheduled flights can be changed or cancelled.',
      );
  }
  async function activeHolds(c, id) {
    const [[row]] = await c.execute(
      `SELECT COUNT(*) AS n FROM seat_claims
       WHERE flight_id=? AND hold_id IS NOT NULL AND expires_at>UTC_TIMESTAMP(3)`,
      [id],
    );
    return row.n > 0;
  }
  async function validate(c, p, aircraftId, except = '0') {
    const [[clock]] = await c.query('SELECT UTC_TIMESTAMP(3) AS now');
    if (Date.parse(p.departureAt) <= new Date(clock.now).getTime())
      fail(400, 'INVALID_FLIGHT', 'Departure must be in the future.');
    const [airports] = await c.execute(
      `SELECT a.code FROM airports a JOIN airport_countries c ON c.airport_code=a.code WHERE a.code IN (?,?)`,
      [p.origin, p.destination],
    );
    if (airports.length !== 2)
      fail(400, 'INVALID_FLIGHT', 'Choose known airports with country metadata.');
    const [[overlap]] = await c.execute(
      `SELECT id FROM flights WHERE aircraft_id=? AND id<>? AND status='scheduled'
      AND departure_at_utc<? AND arrival_at_utc>? LIMIT 1`,
      [aircraftId, except, new Date(p.arrivalAt), new Date(p.departureAt)],
    );
    if (overlap)
      fail(409, 'AIRCRAFT_CONFLICT', 'The aircraft already has a flight during that interval.');
  }
  return {
    async list(query = {}) {
      const number = (value, defaultValue, max) =>
        value === undefined
          ? defaultValue
          : typeof value === 'string' &&
              /^(0|[1-9]\d*)$/.test(value) &&
              Number.isSafeInteger(Number(value)) &&
              Number(value) <= max
            ? Number(value)
            : NaN;
      const limit = number(query.limit, 50, 100),
        offset = number(query.offset, 0, 1000000);
      if (!limit || !Number.isFinite(offset))
        fail(400, 'INVALID_PAGINATION', 'Use limit 1-100 and offset 0-1000000.');
      const [rows] = await pool.query(
        select + ' ORDER BY f.departure_at_utc,f.id LIMIT ? OFFSET ?',
        [limit, offset],
      );
      return { flights: rows.map(view), limit, offset };
    },
    async get(id) {
      await flight(pool, id);
      return get(pool, id);
    },
    async create(body) {
      const p = flightInput(body);
      return tx(async (c) => {
        const a = await aircraft(c);
        await validate(c, p, a.id);
        const [row] = await c.execute(
          `INSERT INTO flights (flight_number,aircraft_id,origin,destination,departure_at_utc,arrival_at_utc,fare_krw)
          VALUES (?,?,?,?,?,?,?)`,
          [
            p.flightNumber,
            a.id,
            p.origin,
            p.destination,
            new Date(p.departureAt),
            new Date(p.arrivalAt),
            p.farePerPassenger,
          ],
        );
        await c.execute(
          'INSERT INTO flight_seats SELECT ?,aircraft_id,seat_number FROM aircraft_seats WHERE aircraft_id=?',
          [row.insertId, a.id],
        );
        const [[count]] = await c.execute(
          'SELECT COUNT(*) AS n FROM flight_seats WHERE flight_id=?',
          [row.insertId],
        );
        if (count.n !== 180)
          fail(503, 'AIRCRAFT_UNAVAILABLE', 'The aircraft seat layout must contain 180 seats.');
        return get(c, String(row.insertId));
      });
    },
    async edit(id, body) {
      return tx(async (c) => {
        const a = await aircraft(c),
          old = await flight(c, id, true);
        await requireFuture(c, old);
        const prior = {
          flightNumber: old.flight_number,
          origin: old.origin,
          destination: old.destination,
          departureAt: iso(old.departure_at_utc),
          arrivalAt: iso(old.arrival_at_utc),
          farePerPassenger: old.fare_krw,
        };
        const p = flightInput(body, prior),
          changed = fields.filter((k) => p[k] !== prior[k]);
        const structural = changed.some((k) => k !== 'farePerPassenger');
        if (structural) {
          const [[active]] = await c.execute(
            "SELECT COUNT(*) AS n FROM booking_items WHERE flight_id=? AND status='confirmed'",
            [id],
          );
          if (active.n)
            fail(
              409,
              'ACTIVE_RESERVATIONS',
              'Active reservations block changes to the flight number, route and schedule.',
            );
          if (await activeHolds(c, id))
            fail(409, 'ACTIVE_HOLDS', 'Active seat holds block schedule or route changes.');
          await validate(c, p, a.id, id);
          // Keep the first snapshot for each purchased seat across later edits.
          await c.execute(
            `INSERT INTO booking_flight_snapshots
              (item_id, flight_number, origin, destination, departure_at_utc, arrival_at_utc)
            SELECT id,?,?,?,?,? FROM booking_items WHERE flight_id=?
            ON DUPLICATE KEY UPDATE item_id=booking_flight_snapshots.item_id`,
            [
              old.flight_number,
              old.origin,
              old.destination,
              old.departure_at_utc,
              old.arrival_at_utc,
              id,
            ],
          );
        }
        // Fare changes preserve every previously purchased item's original fare.
        await c.execute(
          `UPDATE flights SET flight_number=?, origin=?, destination=?,
             departure_at_utc=?, arrival_at_utc=?, fare_krw=? WHERE id=?`,
          [
            p.flightNumber,
            p.origin,
            p.destination,
            new Date(p.departureAt),
            new Date(p.arrivalAt),
            p.farePerPassenger,
            id,
          ],
        );
        return get(c, id);
      });
    },
    async delete(id) {
      return tx(async (c) => {
        await aircraft(c);
        await flight(c, id, true);
        const [[history]] = await c.execute(
          'SELECT COUNT(*) AS n FROM booking_items WHERE flight_id=?',
          [id],
        );
        if (history.n)
          fail(409, 'BOOKING_HISTORY', 'A flight with purchase history cannot be deleted.');
        if (await activeHolds(c, id))
          fail(409, 'ACTIVE_HOLDS', 'Active holds block flight deletion.');
        await c.execute('INSERT INTO flight_deletions VALUES (?,UTC_TIMESTAMP(3))', [id]);
        await c.execute("UPDATE flights SET status='cancelled' WHERE id=?", [id]);
        await c.execute('DELETE FROM seat_claims WHERE flight_id=?', [id]);
        return { flightId: id, deleted: true };
      });
    },
    async cancel(id) {
      return tx(async (c) => {
        // Booking writers lock owner -> flights. Lock owners in ascending order
        // first so admin cancellation cannot race a purchase or traveler refund.
        // Intentionally broad serialization for the local single-aircraft demo.
        await c.query('SELECT id FROM users ORDER BY id FOR UPDATE');
        const f = await flight(c, id, true);
        if (f.status === 'cancelled')
          return {
            flightId: id,
            status: 'cancelled',
            affectedBookings: 0,
            refund: { currency: 'KRW', amountKrw: 0 },
          };
        await requireFuture(c, f);
        await c.execute(
          'SELECT seat_number FROM flight_seats WHERE flight_id=? ORDER BY seat_number FOR UPDATE',
          [id],
        );
        const [items] = await c.execute(
          "SELECT * FROM booking_items WHERE flight_id=? AND status='confirmed' ORDER BY booking_id,id FOR UPDATE",
          [id],
        );
        const bookingIds = [...new Set(items.map((i) => i.booking_id))];
        const total = items.reduce((sum, item) => sum + item.purchase_fare_krw, 0);
        for (const bookingId of bookingIds) {
          const cancellationId = randomUUID();
          await c.execute(
            `INSERT INTO booking_cancellations (id,booking_id,request_key,request_hash,created_at,response_json)
            VALUES (?,?,?,REPEAT('0',64),UTC_TIMESTAMP(3),'{}')`,
            [cancellationId, bookingId, 'admin:flight:' + id],
          );
          const affected = items.filter((i) => i.booking_id === bookingId);
          for (const item of affected) {
            await c.execute('INSERT INTO booking_refunds VALUES (?,?,?)', [
              item.id,
              cancellationId,
              item.purchase_fare_krw,
            ]);
            await c.execute("UPDATE booking_items SET status='cancelled' WHERE id=?", [
              item.id,
            ]);
          }
          const [[remaining]] = await c.execute(
            "SELECT COUNT(*) AS n FROM booking_items WHERE booking_id=? AND status='confirmed'",
            [bookingId],
          );
          const status = remaining.n ? 'partially_cancelled' : 'cancelled';
          await c.execute('UPDATE bookings SET status=? WHERE id=?', [
            remaining.n ? 'confirmed' : 'cancelled',
            bookingId,
          ]);
          await c.execute('UPDATE booking_cancellations SET response_json=? WHERE id=?', [
            JSON.stringify({
              cancellationId,
              scope: 'admin_flight',
              flightId: id,
              status,
              refund: {
                currency: 'KRW',
                amountKrw: affected.reduce((s, i) => s + i.purchase_fare_krw, 0),
              },
            }),
            cancellationId,
          ]);
        }
        await c.execute("UPDATE flights SET status='cancelled' WHERE id=?", [id]);
        await c.execute('DELETE FROM seat_claims WHERE flight_id=?', [id]);
        return {
          flightId: id,
          status: 'cancelled',
          affectedBookings: bookingIds.length,
          refund: { currency: 'KRW', amountKrw: total },
        };
      });
    },
  };
}
