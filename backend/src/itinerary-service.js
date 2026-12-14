import { createHash, randomUUID } from 'node:crypto';
import { insertBooking } from './booking-reference.js';
import { reject, actionKey, ownerId, itineraryInput, confirmationInput,
  cancellationInput, beforeCancellationCutoff } from './itinerary-input.js';

const fingerprint = input => createHash('sha256').update(JSON.stringify(input)).digest('hex');
const json = value => typeof value === 'string' ? JSON.parse(value) : value;
const iso = value => new Date(value).toISOString();
const linkedCancellationReference = () => 'RS-CX-' + randomUUID().replaceAll('-', '').toUpperCase();
const compareIds = (a, b) => BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0;

export function createItineraryService(pool, legacy) {
  async function transaction(work) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const result = await work(c);
      await c.commit();
      return result;
    } catch (error) {
      await c.rollback();
      if (['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT','ER_DUP_ENTRY'].includes(error.code)) {
        reject(409, 'RETRY_REQUEST', 'Concurrent request; retry with the same key and body.');
      }
      throw error;
    } finally { c.release(); }
  }

  async function serverNow(c) {
    const [[row]] = await c.query('SELECT UTC_TIMESTAMP(3) AS now');
    return row.now;
  }
  async function lockOwner(c, id) {
    const [[user]] = await c.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [id]);
    if (!user) reject(401, 'AUTH_REQUIRED', 'Sign in first.');
  }
  async function lockItinerary(c, segments) {
    // Global order: owner, ALL flight IDs ascending, ALL seat keys ascending,
    // then hold/booking rows. Reverse-route requests take the same lock order.
    const flights = new Map();
    const ordered = [...segments].sort((a, b) => compareIds(a.flightId, b.flightId));
    for (const segment of ordered) {
      const [[flight]] = await c.execute('SELECT * FROM flights WHERE id = ? FOR UPDATE', [segment.flightId]);
      if (!flight) reject(404, 'FLIGHT_NOT_FOUND', 'Flight not found.');
      flights.set(segment.flightId, flight);
    }
    for (const segment of ordered) {
      for (const seat of [...segment.seats].sort((a, b) => a.seatNumber.localeCompare(b.seatNumber))) {
        const [[row]] = await c.execute(
          'SELECT seat_number FROM flight_seats WHERE flight_id = ? AND seat_number = ? FOR UPDATE',
          [segment.flightId, seat.seatNumber]);
        if (!row) reject(404, 'SEAT_NOT_FOUND', 'Seat not found.');
      }
    }
    return flights;
  }
  function checkFlights(selection, flights, time) {
    for (const flight of flights.values()) {
      if (flight.status !== 'scheduled' || new Date(flight.departure_at_utc) <= new Date(time)) {
        reject(409, 'FLIGHT_UNAVAILABLE', 'A selected flight is cancelled or has departed.');
      }
    }
    if (selection.segments.length === 2) {
      const [outbound, inbound] = selection.segments.map(s => flights.get(s.flightId));
      if (outbound.origin !== inbound.destination || outbound.destination !== inbound.origin ||
          new Date(inbound.departure_at_utc) <= new Date(outbound.arrival_at_utc)) {
        reject(409, 'INVALID_ROUND_TRIP', 'Return must reverse the route and depart after outbound arrival.');
      }
    }
  }
  async function ownedHold(c, user, id, lock = false) {
    const [[row]] = await c.execute(
      `SELECT * FROM resky_holds.itinerary_holds WHERE id = ? AND owner_id = ?${lock ? ' FOR UPDATE' : ''}`, [id, user]);
    if (!row) reject(404, 'HOLD_NOT_FOUND', 'Hold not found.');
    return row;
  }
  async function holdView(c, row, time) {
    const selected = json(row.request_json);
    const [items] = await c.execute('SELECT * FROM resky_holds.itinerary_items WHERE hold_id = ?', [row.id]);
    return {
      holdId: row.id, version: row.version,
      status: row.status === 'active' && new Date(row.expires_at) <= new Date(time) ? 'expired' : row.status,
      serverTime: iso(time), expiresAt: iso(row.expires_at), passengers: selected.passengers,
      segments: selected.segments.map(segment => ({ ...segment,
        farePerPassenger: items.find(item => String(item.flight_id) === segment.flightId).quoted_fare_krw })),
      quote: { currency: 'KRW', totalFare: items.reduce((sum, item) => sum + item.quoted_fare_krw, 0) },
    };
  }

  async function loadItems(c, bookingId, cancellationId = null) {
    const [items] = await c.execute(
      `SELECT i.*, COALESCE(p.passenger_id, i.id) AS passenger_id,
        p.item_id AS grouped_item, COALESCE(saved.flight_number, f.flight_number) AS flight_number,
        COALESCE(saved.origin, f.origin) AS origin, COALESCE(saved.destination, f.destination) AS destination,
        COALESCE(saved.departure_at_utc, f.departure_at_utc) AS departure_at_utc,
        COALESCE(saved.arrival_at_utc, f.arrival_at_utc) AS arrival_at_utc,
        o.time_zone AS origin_time_zone, d.time_zone AS destination_time_zone,
        COALESCE(r.amount_krw, 0) AS refund_krw
       FROM booking_items i
       JOIN flights f ON f.id = i.flight_id
       LEFT JOIN booking_flight_snapshots saved ON saved.item_id = i.id
       JOIN airports o ON o.code = COALESCE(saved.origin, f.origin)
       JOIN airports d ON d.code = COALESCE(saved.destination, f.destination)
       LEFT JOIN booking_item_passengers p ON p.item_id = i.id
       LEFT JOIN booking_refunds r ON r.item_id = i.id
       WHERE i.booking_id = ? AND (? IS NULL OR r.cancellation_id = ?)
       ORDER BY departure_at_utc, i.flight_id, passenger_id`, [bookingId, cancellationId, cancellationId]);
    return items;
  }
  const state = items => items.every(i => i.status === 'cancelled') ? 'cancelled'
    : items.some(i => i.status === 'cancelled') ? 'partially_cancelled' : 'confirmed';

  async function detail(c, user, requestedReference) {
    let [[booking]] = await c.execute('SELECT * FROM bookings WHERE reference = ? AND owner_id = ?', [requestedReference, user]);
    let linked = null;
    if (!booking) {
      const [[row]] = await c.execute(
        `SELECT b.*, x.cancellation_id FROM cancelled_references x
         JOIN bookings b ON b.id = x.booking_id WHERE x.reference = ? AND b.owner_id = ?`, [requestedReference, user]);
      if (!row) reject(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
      booking = row;
      linked = row.cancellation_id;
    }
    const items = await loadItems(c, booking.id, linked);
    const [links] = await c.execute(
      `SELECT x.reference, COALESCE(SUM(r.amount_krw), 0) AS refundTotalKrw
       FROM cancelled_references x LEFT JOIN booking_refunds r ON r.cancellation_id = x.cancellation_id
       WHERE x.booking_id = ? GROUP BY x.reference ORDER BY x.reference`, [booking.id]);
    const lastActiveArrival = Math.max(...items.filter(item => item.status === 'confirmed')
      .map(item => new Date(item.arrival_at_utc).getTime()));
    const extra = { status: state(items), refundTotalKrw: items.reduce((sum, i) => sum + Number(i.refund_krw), 0),
      lastActiveArrivalAt: Number.isFinite(lastActiveArrival) ? iso(lastActiveArrival) : null,
      cancelledReferences: linked ? [] : links.map(x => ({ reference: x.reference, refundTotalKrw: Number(x.refundTotalKrw) })) };
    // Preserve the old one-traveler detail shape for existing frontend clients.
    if (!linked && !items.some(i => i.grouped_item)) {
      const old = await legacy.detail(user, requestedReference);
      return { ...old, ...extra, segments: old.segments.map(i => ({ ...i, passengerId: i.id })) };
    }
    const passengers = [...new Map(items.map(i => [i.passenger_id, { id: i.passenger_id, name: i.passenger_name }])).values()];
    const segments = [...new Set(items.map(i => String(i.flight_id)))].map(flightId => {
      const group = items.filter(i => String(i.flight_id) === flightId), first = group[0];
      return { flightId, flightNumber: first.flight_number, origin: first.origin, destination: first.destination,
        departureAt: iso(first.departure_at_utc), arrivalAt: iso(first.arrival_at_utc),
        originTimeZone: first.origin_time_zone, destinationTimeZone: first.destination_time_zone,
        passengers: group.map(i => ({ id: i.passenger_id, name: i.passenger_name, seatNumber: i.seat_number,
          purchaseFareKrw: i.purchase_fare_krw, status: i.status })) };
    });
    return { reference: requestedReference, ...extra, contactEmail: booking.contact_email, currency: 'KRW',
      totalPaidKrw: linked ? 0 : booking.total_paid_krw, purchasedAt: iso(booking.purchased_at), passengers, segments,
      ...(linked ? { parentReference: booking.reference, cancelledFareKrw: items.reduce((sum, i) => sum + i.purchase_fare_krw, 0) } : {}) };
  }

  return {
    async isGroupHold(id) {
      const [[row]] = await pool.execute('SELECT id FROM resky_holds.itinerary_holds WHERE id = ?', [id]);
      return Boolean(row);
    },
    async getHold(user, id) { return holdView(pool, await ownedHold(pool, ownerId(user), id), await serverNow(pool)); },

    async hold(user, input, requestKey) {
      user = ownerId(user); requestKey = actionKey(requestKey);
      const selected = itineraryInput(input), requestHash = fingerprint(selected);
      return transaction(async c => {
        await lockOwner(c, user);
        const [[existing]] = await c.execute(
          'SELECT * FROM resky_holds.itinerary_holds WHERE owner_id = ? AND request_key = ?', [user, requestKey]);
        if (existing) {
          if (existing.request_hash !== requestHash) reject(409, 'IDEMPOTENCY_CONFLICT', 'Key was used for another request.');
          return holdView(c, existing, await serverNow(c));
        }
        const flights = await lockItinerary(c, selected.segments), time = await serverNow(c);
        checkFlights(selected, flights, time);
        // Check every seat before writing ANY claim. Expired claims are reclaimed
        // under the same stable seat locks as new claims and purchase confirmation.
        for (const segment of selected.segments) for (const seat of segment.seats) {
          await c.execute('DELETE FROM seat_claims WHERE flight_id = ? AND seat_number = ? AND expires_at <= ?',
            [segment.flightId, seat.seatNumber, time]);
          const [[claim]] = await c.execute('SELECT hold_id FROM seat_claims WHERE flight_id = ? AND seat_number = ? FOR UPDATE',
            [segment.flightId, seat.seatNumber]);
          if (claim) reject(409, 'SEAT_UNAVAILABLE', 'At least one selected seat is held or occupied.');
        }
        const id = randomUUID(), expiry = new Date(new Date(time).getTime() + 300000);
        await c.execute(
          `INSERT INTO resky_holds.itinerary_holds
           (id, owner_id, request_json, request_key, request_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, user, JSON.stringify(selected), requestKey, requestHash, time, expiry]);
        for (const segment of selected.segments) for (const seat of segment.seats) {
          await c.execute(`INSERT INTO resky_holds.itinerary_items
            (hold_id, flight_id, passenger_id, seat_number, quoted_fare_krw) VALUES (?, ?, ?, ?, ?)`,
          [id, segment.flightId, seat.passengerId, seat.seatNumber, flights.get(segment.flightId).fare_krw]);
          await c.execute('INSERT INTO seat_claims (flight_id, seat_number, hold_id, expires_at) VALUES (?, ?, ?, ?)',
            [segment.flightId, seat.seatNumber, id, expiry]);
        }
        return holdView(c, await ownedHold(c, user, id), time);
      });
    },

    async release(user, id) {
      user = ownerId(user);
      return transaction(async c => {
        await lockOwner(c, user);
        const selected = await ownedHold(c, user, id);
        await lockItinerary(c, json(selected.request_json).segments);
        const held = await ownedHold(c, user, id, true);
        if (held.status === 'confirmed') reject(409, 'HOLD_ALREADY_CONFIRMED', 'Confirmed seats require cancellation.');
        await c.execute('DELETE FROM seat_claims WHERE hold_id = ?', [id]);
        await c.execute("UPDATE resky_holds.itinerary_holds SET status = 'released' WHERE id = ?", [id]);
        return { holdId: id, status: 'released' };
      });
    },

    async confirm(user, input, requestKey) {
      user = ownerId(user); requestKey = actionKey(requestKey);
      const purchase = confirmationInput(input), requestHash = fingerprint(purchase);
      return transaction(async c => {
        await lockOwner(c, user);
        const [[previous]] = await c.execute('SELECT * FROM bookings WHERE owner_id = ? AND purchase_key = ?', [user, requestKey]);
        if (previous) {
          if (previous.request_hash !== requestHash) reject(409, 'IDEMPOTENCY_CONFLICT', 'Key was used for another request.');
          return detail(c, user, previous.reference);
        }
        const selectedHold = await ownedHold(c, user, purchase.holdId);
        const selected = json(selectedHold.request_json);
        const flights = await lockItinerary(c, selected.segments);
        const held = await ownedHold(c, user, purchase.holdId, true), time = await serverNow(c);
        if (held.status === 'confirmed') reject(409, 'HOLD_ALREADY_CONFIRMED', 'This itinerary already has a booking.');
        if (held.status !== 'active' || new Date(held.expires_at) <= new Date(time))
          reject(409, 'HOLD_EXPIRED', 'Itinerary hold expired or was released.');
        if (held.version !== purchase.holdVersion) reject(409, 'HOLD_VERSION_MISMATCH', 'Refresh the itinerary hold.');
        checkFlights(selected, flights, time);
        const [items] = await c.execute('SELECT * FROM resky_holds.itinerary_items WHERE hold_id = ?', [held.id]);
        let total = 0;
        for (const item of items) {
          const flight = flights.get(String(item.flight_id));
          if (flight.fare_krw !== item.quoted_fare_krw) reject(409, 'FARE_CHANGED', 'A fare changed; obtain a new hold and review its quote.');
          total += flight.fare_krw;
          const [[claim]] = await c.execute(
            'SELECT * FROM seat_claims WHERE flight_id = ? AND seat_number = ? FOR UPDATE',
            [item.flight_id, item.seat_number],
          );
          if (claim?.hold_id !== held.id) reject(409, 'SEAT_UNAVAILABLE', 'The itinerary hold no longer owns every seat.');
        }
        if (total !== purchase.acceptedTotalKrw) reject(409, 'FARE_CHANGED', 'The accepted total does not match the server quote.');
        const bookingId = randomUUID();
        const bookingReference = await insertBooking(c, {
          id: bookingId, ownerId: user, holdId: held.id, requestKey, requestHash,
          contactEmail: purchase.contactEmail, totalPaidKrw: total, purchasedAt: time,
        });
        for (const item of items) {
          const itemId = randomUUID(), name = selected.passengers.find(p => p.id === item.passenger_id).name;
          await c.execute(`INSERT INTO booking_items (id, booking_id, flight_id, seat_number, passenger_name, purchase_fare_krw)
            VALUES (?, ?, ?, ?, ?, ?)`, [itemId, bookingId, item.flight_id, item.seat_number, name, item.quoted_fare_krw]);
          await c.execute('INSERT INTO booking_item_passengers (item_id, booking_id, flight_id, passenger_id) VALUES (?, ?, ?, ?)',
            [itemId, bookingId, item.flight_id, item.passenger_id]);
          await c.execute(
            'UPDATE seat_claims SET hold_id = NULL, expires_at = NULL, booking_item_id = ? WHERE flight_id = ? AND seat_number = ?',
            [itemId, item.flight_id, item.seat_number],
          );
        }
        await c.execute("UPDATE resky_holds.itinerary_holds SET status = 'confirmed' WHERE id = ?", [held.id]);
        return detail(c, user, bookingReference);
      });
    },

    async detail(user, ref) { return detail(pool, ownerId(user), ref); },
    async list(user) {
      user = ownerId(user);
      const [rows] = await pool.execute(
        `SELECT b.reference, b.purchased_at FROM bookings b WHERE b.owner_id = ?
         UNION ALL SELECT x.reference, b.purchased_at FROM cancelled_references x
         JOIN bookings b ON b.id = x.booking_id WHERE b.owner_id = ? ORDER BY purchased_at DESC, reference`, [user, user]);
      const bookings = [];
      for (const row of rows) {
        const b = await detail(pool, user, row.reference);
        bookings.push({ reference: b.reference, status: b.status, currency: 'KRW', totalPaidKrw: b.totalPaidKrw,
          refundTotalKrw: b.refundTotalKrw, purchasedAt: b.purchasedAt, lastActiveArrivalAt: b.lastActiveArrivalAt,
          ...(b.parentReference ? { parentReference: b.parentReference, cancelledFareKrw: b.cancelledFareKrw } : {}) });
      }
      return { bookings };
    },

    async cancel(user, ref, input, requestKey) {
      user = ownerId(user); requestKey = actionKey(requestKey);
      const selection = cancellationInput(input), requestHash = fingerprint(selection);
      return transaction(async c => {
        await lockOwner(c, user);
        const [[booking]] = await c.execute('SELECT * FROM bookings WHERE reference = ? AND owner_id = ?', [ref, user]);
        if (!booking) reject(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
        const [[prior]] = await c.execute(
          'SELECT * FROM booking_cancellations WHERE booking_id = ? AND request_key = ?',
          [booking.id, requestKey],
        );
        if (prior) {
          if (prior.request_hash !== requestHash) reject(409, 'IDEMPOTENCY_CONFLICT', 'Key was used for another cancellation.');
          return json(prior.response_json);
        }
        const items = await loadItems(c, booking.id);
        if (selection.scope === 'segment' && !items.some(i => String(i.flight_id) === selection.flightId) ||
            selection.scope === 'passengers' && selection.passengerIds.some(id => !items.some(i => i.passenger_id === id))) {
          reject(400, 'INVALID_CANCELLATION', 'Passenger or flight is not part of this booking.');
        }
        const affected = items.filter(i => i.status === 'confirmed' && (selection.scope === 'booking' ||
          selection.scope === 'segment' && String(i.flight_id) === selection.flightId ||
          selection.scope === 'passengers' && selection.passengerIds.includes(i.passenger_id)));
        const segments = [...new Set(affected.map(i => String(i.flight_id)))].map(flightId => ({ flightId,
          seats: affected.filter(i => String(i.flight_id) === flightId).map(i => ({ seatNumber: i.seat_number })) }));
        const lockedFlights = await lockItinerary(c, segments);
        const time = await serverNow(c);
        for (const item of affected) {
          const flight = lockedFlights.get(String(item.flight_id));
          const [[airport]] = await c.execute('SELECT time_zone FROM airports WHERE code = ?', [flight.origin]);
          if (!beforeCancellationCutoff(flight.departure_at_utc, airport.time_zone, time)) {
            reject(
              409,
              'CANCELLATION_CUTOFF',
              'Cancellation must be before midnight at each affected departure airport on its departure date.',
            );
          }
        }
        const cancellationId = randomUUID();
        await c.execute(`INSERT INTO booking_cancellations
          (id, booking_id, request_key, request_hash, created_at, response_json) VALUES (?, ?, ?, ?, ?, '{}')`,
        [cancellationId, booking.id, requestKey, requestHash, time]);
        for (const item of affected) {
          await c.execute('INSERT INTO booking_refunds (item_id, cancellation_id, amount_krw) VALUES (?, ?, ?)',
            [item.id, cancellationId, item.purchase_fare_krw]);
          await c.execute("UPDATE booking_items SET status = 'cancelled' WHERE id = ?", [item.id]);
          await c.execute('DELETE FROM seat_claims WHERE flight_id = ? AND seat_number = ? AND booking_item_id = ?',
            [item.flight_id, item.seat_number, item.id]);
          item.status = 'cancelled';
        }
        let cancelledReference = null;
        if (affected.length && selection.scope === 'passengers' && items.some(i => i.status === 'confirmed')) {
          cancelledReference = linkedCancellationReference();
          await c.execute('INSERT INTO cancelled_references (reference, booking_id, cancellation_id) VALUES (?, ?, ?)',
            [cancelledReference, booking.id, cancellationId]);
        }
        const status = state(items);
        await c.execute('UPDATE bookings SET status = ? WHERE id = ?', [status === 'cancelled' ? 'cancelled' : 'confirmed', booking.id]);
        const result = { cancellationId, reference: ref, status, cancelledReference,
          refund: { currency: 'KRW', amountKrw: affected.reduce((sum, i) => sum + i.purchase_fare_krw, 0) },
          affectedItems: affected.map(i => ({ flightId: String(i.flight_id), passengerId: i.passenger_id,
            seatNumber: i.seat_number, refundKrw: i.purchase_fare_krw })) };
        await c.execute('UPDATE booking_cancellations SET response_json = ? WHERE id = ?', [JSON.stringify(result), cancellationId]);
        return result;
      });
    },
  };
}
