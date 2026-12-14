import { createHash, randomUUID } from 'node:crypto';
import { insertBooking } from './booking-reference.js';
import { createItineraryService } from './itinerary-service.js';
import { itineraryInput } from './itinerary-input.js';

export class BookingError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const fail = (status, code, message) => { throw new BookingError(status, code, message); };
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const iso = value => new Date(value).toISOString();

function key(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(value)) {
    fail(400, 'INVALID_IDEMPOTENCY_KEY', 'Supply an 8-100 character Idempotency-Key.');
  }
  return value;
}

function owner(value) {
  if (!/^[1-9]\d*$/.test(String(value))) fail(401, 'AUTH_REQUIRED', 'Sign in first.');
  return String(value);
}

function holdInput(input) {
  if (!input || !/^[1-9]\d*$/.test(String(input.flightId)) ||
      typeof input.seatNumber !== 'string' || !/^(?:[1-9]|[12]\d|30)[A-F]$/.test(input.seatNumber)) {
    fail(400, 'INVALID_HOLD', 'Supply a flightId and a seatNumber from 1A through 30F.');
  }
  return { flightId: String(input.flightId), seatNumber: input.seatNumber };
}

function purchaseInput(input) {
  if (!input || typeof input.holdId !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(input.holdId) ||
      !Number.isSafeInteger(input.holdVersion) || input.holdVersion < 1 ||
      typeof input.passengerName !== 'string' || !input.passengerName.trim() ||
      input.passengerName.trim().length > 100 ||
      typeof input.contactEmail !== 'string' || input.contactEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail) ||
      !Number.isSafeInteger(input.acceptedTotalKrw) || input.acceptedTotalKrw <= 0) {
    fail(400, 'INVALID_PURCHASE', 'Supply hold ID/version, passenger name, contact email and accepted total.');
  }
  return {
    holdId: input.holdId, holdVersion: input.holdVersion,
    passengerName: input.passengerName.trim(), contactEmail: input.contactEmail.trim(),
    acceptedTotalKrw: input.acceptedTotalKrw,
  };
}

// Authentication supplies ownerId; never take it from the request body.
function createLegacyBookingService(pool) {
  async function transaction(work) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT', 'ER_DUP_ENTRY'].includes(error.code)) {
        fail(409, 'RETRY_REQUEST', 'Concurrent request; retry with the same Idempotency-Key.');
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  async function now(connection) {
    const [[row]] = await connection.query('SELECT UTC_TIMESTAMP(3) AS now');
    return row.now;
  }

  async function lockSeat(connection, flightId, seatNumber) {
    // Lock order: flight, seat, hold. Future admin writers must use this order.
    const [[flight]] = await connection.execute(
      'SELECT * FROM flights WHERE id = ? FOR UPDATE', [flightId]);
    if (!flight) fail(404, 'FLIGHT_NOT_FOUND', 'Flight not found.');
    const [[seat]] = await connection.execute(
      'SELECT * FROM flight_seats WHERE flight_id = ? AND seat_number = ? FOR UPDATE',
      [flightId, seatNumber]);
    if (!seat) fail(404, 'SEAT_NOT_FOUND', 'Seat not found.');
    return flight;
  }

  function flightOpen(flight, time) {
    if (flight.status !== 'scheduled' || new Date(flight.departure_at_utc) <= new Date(time)) {
      fail(409, 'FLIGHT_UNAVAILABLE', 'Flight is cancelled or has departed.');
    }
  }

  function holdView(row, time) {
    return {
      holdId: row.id, version: row.version, flightId: String(row.flight_id),
      seatNumber: row.seat_number, expiresAt: iso(row.expires_at), serverTime: iso(time),
      status: row.status === 'active' && new Date(row.expires_at) <= new Date(time) ? 'expired' : row.status,
      quote: { currency: 'KRW', farePerPassenger: row.quoted_fare_krw, totalFare: row.quoted_fare_krw },
    };
  }

  async function detail(connection, ownerId, reference) {
    const [[booking]] = await connection.execute(
      'SELECT * FROM bookings WHERE reference = ? AND owner_id = ?', [reference, ownerId]);
    if (!booking) fail(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
    const [items] = await connection.execute(
      `SELECT i.id, i.flight_id AS flightId, COALESCE(saved.flight_number, f.flight_number) AS flightNumber,
        COALESCE(saved.origin, f.origin) AS origin, COALESCE(saved.destination, f.destination) AS destination,
        COALESCE(saved.departure_at_utc, f.departure_at_utc) AS departureAt,
        i.seat_number AS seatNumber, i.passenger_name AS passengerName,
        i.purchase_fare_krw AS purchaseFareKrw, i.status
       FROM booking_items i JOIN flights f ON f.id = i.flight_id
       LEFT JOIN booking_flight_snapshots saved ON saved.item_id = i.id
       WHERE i.booking_id = ? ORDER BY departureAt, i.id`, [booking.id]);
    return {
      reference: booking.reference, status: booking.status, contactEmail: booking.contact_email,
      currency: 'KRW', totalPaidKrw: booking.total_paid_krw, purchasedAt: iso(booking.purchased_at),
      segments: items.map(item => ({ ...item, flightId: String(item.flightId), departureAt: iso(item.departureAt) })),
    };
  }

  return {
    async getHold(ownerId, holdId) {
      const [[row]] = await pool.execute(
        'SELECT * FROM resky_holds.holds WHERE id = ? AND owner_id = ?', [holdId, owner(ownerId)]);
      if (!row) fail(404, 'HOLD_NOT_FOUND', 'Hold not found.');
      return holdView(row, await now(pool));
    },

    async seats(flightId, ownerId = null) {
      if (!/^[1-9]\d*$/.test(String(flightId))) fail(400, 'INVALID_FLIGHT', 'Invalid flight ID.');
      const [rows] = await pool.execute(
        `SELECT s.seat_number AS seatNumber, a.seat_row AS seatRow, a.seat_letter AS seatLetter,
          CASE WHEN c.booking_item_id IS NOT NULL THEN 'occupied'
               WHEN c.expires_at > UTC_TIMESTAMP(3) THEN 'held'
               ELSE 'available' END AS status,
          CASE WHEN COALESCE(h.owner_id, gh.owner_id) = ? AND c.expires_at > UTC_TIMESTAMP(3) THEN 1 ELSE 0 END AS heldByYou
         FROM flight_seats s
         JOIN aircraft_seats a ON a.aircraft_id = s.aircraft_id AND a.seat_number = s.seat_number
         LEFT JOIN seat_claims c ON c.flight_id = s.flight_id AND c.seat_number = s.seat_number
         LEFT JOIN resky_holds.holds h ON h.id = c.hold_id
         LEFT JOIN resky_holds.itinerary_holds gh ON gh.id = c.hold_id
         WHERE s.flight_id = ? ORDER BY a.seat_row, a.seat_letter`, [ownerId, flightId]);
      if (!rows.length) fail(404, 'FLIGHT_NOT_FOUND', 'Flight inventory not found.');
      return { flightId: String(flightId), seats: rows.map(row => ({ ...row, heldByYou: Boolean(row.heldByYou) })) };
    },

    async hold(ownerId, input, requestKey) {
      ownerId = owner(ownerId);
      const selected = holdInput(input);
      requestKey = key(requestKey);
      const requestHash = hash(selected);
      return transaction(async connection => {
        const flight = await lockSeat(connection, selected.flightId, selected.seatNumber);
        const time = await now(connection);
        const [[existing]] = await connection.execute(
          'SELECT * FROM resky_holds.holds WHERE owner_id = ? AND request_key = ? FOR UPDATE',
          [ownerId, requestKey]);
        if (existing) {
          if (existing.request_hash !== requestHash) fail(409, 'IDEMPOTENCY_CONFLICT', 'Key was used for another request.');
          return holdView(existing, time);
        }
        flightOpen(flight, time);
        await connection.execute(
          'DELETE FROM seat_claims WHERE flight_id = ? AND seat_number = ? AND expires_at <= ?',
          [selected.flightId, selected.seatNumber, time]);
        const [[claim]] = await connection.execute(
          'SELECT * FROM seat_claims WHERE flight_id = ? AND seat_number = ?',
          [selected.flightId, selected.seatNumber]);
        if (claim) fail(409, 'SEAT_UNAVAILABLE', 'Seat is held or occupied.');
        const id = randomUUID();
        const expiry = new Date(new Date(time).getTime() + 5 * 60000);
        await connection.execute(
          `INSERT INTO resky_holds.holds
           (id, owner_id, flight_id, seat_number, quoted_fare_krw, created_at, expires_at, request_key, request_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, ownerId, selected.flightId, selected.seatNumber, flight.fare_krw, time, expiry, requestKey, requestHash]);
        await connection.execute(
          'INSERT INTO seat_claims (flight_id, seat_number, hold_id, expires_at) VALUES (?, ?, ?, ?)',
          [selected.flightId, selected.seatNumber, id, expiry]);
        return holdView({ id, version: 1, flight_id: selected.flightId, seat_number: selected.seatNumber,
          quoted_fare_krw: flight.fare_krw, expires_at: expiry, status: 'active' }, time);
      });
    },

    async confirm(ownerId, input, requestKey) {
      ownerId = owner(ownerId);
      const purchase = purchaseInput(input);
      requestKey = key(requestKey);
      const requestHash = hash(purchase);
      return transaction(async connection => {
        // Serialize purchase retries for an owner, including different hold IDs.
        const [[account]] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [ownerId]);
        if (!account) fail(401, 'AUTH_REQUIRED', 'Sign in first.');
        const [[previous]] = await connection.execute(
          'SELECT reference, request_hash FROM bookings WHERE owner_id = ? AND purchase_key = ?', [ownerId, requestKey]);
        if (previous) {
          if (previous.request_hash !== requestHash) fail(409, 'IDEMPOTENCY_CONFLICT', 'Key was used for another request.');
          return detail(connection, ownerId, previous.reference);
        }
        const [[selected]] = await connection.execute(
          'SELECT * FROM resky_holds.holds WHERE id = ? AND owner_id = ?', [purchase.holdId, ownerId]);
        if (!selected) fail(404, 'HOLD_NOT_FOUND', 'Hold not found.');
        const flight = await lockSeat(connection, selected.flight_id, selected.seat_number);
        const [[hold]] = await connection.execute('SELECT * FROM resky_holds.holds WHERE id = ? FOR UPDATE', [selected.id]);
        const time = await now(connection);
        if (hold.status === 'confirmed') fail(409, 'HOLD_ALREADY_CONFIRMED', 'This hold already has a booking.');
        if (hold.status !== 'active' || new Date(hold.expires_at) <= new Date(time)) {
          fail(409, 'HOLD_EXPIRED', 'Hold expired or was released. Choose the seat again.');
        }
        if (hold.version !== purchase.holdVersion) fail(409, 'HOLD_VERSION_MISMATCH', 'Refresh the hold.');
        flightOpen(flight, time);
        if (flight.fare_krw !== hold.quoted_fare_krw || flight.fare_krw !== purchase.acceptedTotalKrw) {
          fail(409, 'FARE_CHANGED', 'Fare changed. Release this hold and request a new quote.');
        }
        const [[claim]] = await connection.execute(
          'SELECT * FROM seat_claims WHERE flight_id = ? AND seat_number = ?', [hold.flight_id, hold.seat_number]);
        if (claim?.hold_id !== hold.id) fail(409, 'SEAT_UNAVAILABLE', 'Hold no longer owns this seat.');
        const bookingId = randomUUID();
        const itemId = randomUUID();
        const reference = await insertBooking(connection, {
          id: bookingId, ownerId, holdId: hold.id, requestKey, requestHash,
          contactEmail: purchase.contactEmail, totalPaidKrw: flight.fare_krw, purchasedAt: time,
        });
        await connection.execute(
          `INSERT INTO booking_items
           (id, booking_id, flight_id, seat_number, passenger_name, purchase_fare_krw)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [itemId, bookingId, hold.flight_id, hold.seat_number, purchase.passengerName, flight.fare_krw]);
        await connection.execute(
          `UPDATE seat_claims SET hold_id = NULL, expires_at = NULL, booking_item_id = ?
           WHERE flight_id = ? AND seat_number = ?`, [itemId, hold.flight_id, hold.seat_number]);
        await connection.execute("UPDATE resky_holds.holds SET status = 'confirmed' WHERE id = ?", [hold.id]);
        return detail(connection, ownerId, reference);
      });
    },

    async release(ownerId, holdId) {
      ownerId = owner(ownerId);
      return transaction(async connection => {
        const [[selected]] = await connection.execute(
          'SELECT * FROM resky_holds.holds WHERE id = ? AND owner_id = ?', [holdId, ownerId]);
        if (!selected) fail(404, 'HOLD_NOT_FOUND', 'Hold not found.');
        await lockSeat(connection, selected.flight_id, selected.seat_number);
        const [[hold]] = await connection.execute('SELECT * FROM resky_holds.holds WHERE id = ? FOR UPDATE', [holdId]);
        if (hold.status === 'confirmed') fail(409, 'HOLD_ALREADY_CONFIRMED', 'Confirmed seats require booking cancellation.');
        await connection.execute('DELETE FROM seat_claims WHERE hold_id = ?', [holdId]);
        await connection.execute("UPDATE resky_holds.holds SET status = 'released' WHERE id = ?", [holdId]);
        return { holdId, status: 'released' };
      });
    },

    async list(ownerId) {
      const [rows] = await pool.execute(
        `SELECT reference, status, total_paid_krw AS totalPaidKrw, purchased_at AS purchasedAt
         FROM bookings WHERE owner_id = ? ORDER BY purchased_at DESC, reference`, [owner(ownerId)]);
      return { bookings: rows.map(row => ({ ...row, currency: 'KRW', purchasedAt: iso(row.purchasedAt) })) };
    },

    async detail(ownerId, reference) { return detail(pool, owner(ownerId), reference); },
  };
}

// Keep the existing one-traveler contract while extending the same resources.
export function createBookingService(pool) {
  const legacy = createLegacyBookingService(pool);
  const itinerary = createItineraryService(pool, legacy);
  return {
    ...legacy,
    hold: async (userId, input, requestKey) => {
      userId = owner(userId); requestKey = key(requestKey);
      const group = Array.isArray(input?.segments), selected = group ? itineraryInput(input) : holdInput(input);
      const kind = group ? 'itinerary' : 'legacy', requestHash = hash(selected);
      // One endpoint-wide namespace, including concurrent legacy/group clients.
      // Reserve the action identity separately; only seat claims and hold data
      // form the all-or-nothing reservation transaction. Failed actions may retry.
      await pool.execute(`INSERT INTO hold_action_keys (owner_id, request_key, request_hash, kind)
        VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE request_key = request_key`, [userId, requestKey, requestHash, kind]);
      const [[action]] = await pool.execute(
        'SELECT kind, request_hash FROM hold_action_keys WHERE owner_id = ? AND request_key = ?',
        [userId, requestKey],
      );
      if (action.kind !== kind || action.request_hash !== requestHash) fail(409, 'IDEMPOTENCY_CONFLICT', 'Key was used for another request.');
      return group ? itinerary.hold(userId, input, requestKey) : legacy.hold(userId, input, requestKey);
    },
    confirm: async (owner, input, key) => typeof input?.holdId === 'string' && await itinerary.isGroupHold(input.holdId)
      ? itinerary.confirm(owner, input, key) : legacy.confirm(owner, input, key),
    getHold: async (owner, id) => await itinerary.isGroupHold(id)
      ? itinerary.getHold(owner, id) : legacy.getHold(owner, id),
    release: async (owner, id) => await itinerary.isGroupHold(id)
      ? itinerary.release(owner, id) : legacy.release(owner, id),
    detail: itinerary.detail,
    list: itinerary.list,
    cancel: itinerary.cancel,
  };
}
