// Probe required columns with empty reads, not just connectivity. This checks
// both migration objects and the API account's read grants without reading PII.
const requiredObjects = {
  airports: 'code, time_zone',
  aircraft: 'id, model, capacity',
  aircraft_seats: 'aircraft_id, seat_number, seat_row, seat_letter',
  flights:
    'id, flight_number, aircraft_id, origin, destination, departure_at_utc, arrival_at_utc, fare_krw, status',
  flight_seats: 'flight_id, aircraft_id, seat_number',
  users: 'id, email, display_name, password_hash, role',
  bookings:
    'id, reference, owner_id, hold_id, purchase_key, request_hash, contact_email, total_paid_krw, purchased_at, status',
  booking_items:
    'id, booking_id, flight_id, seat_number, passenger_name, purchase_fare_krw, status',
  seat_claims: 'flight_id, seat_number, hold_id, booking_item_id, expires_at',
  auth_sessions: 'token_hash, user_id, csrf_token, expires_at',
  login_attempts: 'bucket, attempts, reset_at',
  'resky_holds.holds':
    'id, owner_id, version, flight_id, seat_number, quoted_fare_krw, created_at, expires_at, status, request_key, request_hash',
  'resky_holds.itinerary_holds':
    'id, owner_id, version, request_json, request_key, request_hash, created_at, expires_at, status',
  'resky_holds.itinerary_items':
    'hold_id, flight_id, passenger_id, seat_number, quoted_fare_krw',
  booking_item_passengers: 'item_id, booking_id, flight_id, passenger_id',
  hold_action_keys: 'owner_id, request_key, request_hash, kind',
  booking_cancellations: 'id, booking_id, request_key, request_hash, created_at, response_json',
  booking_refunds: 'item_id, cancellation_id, amount_krw',
  cancelled_references: 'reference, booking_id, cancellation_id',
  airport_countries: 'airport_code, country_code',
  passenger_passports:
    'booking_id, passenger_id, issuing_country, passport_number, expiration_date, updated_at',
  flight_deletions: 'flight_id, deleted_at',
  booking_flight_snapshots:
    'item_id, flight_number, origin, destination, departure_at_utc, arrival_at_utc',
};
const migrationErrors = new Set([
  'ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR', 'ER_BAD_DB_ERROR',
  'ER_DBACCESS_DENIED_ERROR', 'ER_TABLEACCESS_DENIED_ERROR', 'ER_COLUMNACCESS_DENIED_ERROR',
]);

export async function databaseReadiness(pool) {
  try {
    await pool.query('SELECT 1');
    const missing = [];
    for (const [table, columns] of Object.entries(requiredObjects)) {
      try { await pool.query(`SELECT ${columns} FROM ${table} LIMIT 0`); }
      catch (error) {
        if (!migrationErrors.has(error.code)) throw error;
        missing.push(table);
      }
    }
    if (missing.length) {
      return {
        status: 503,
        body: {
          status: 'error',
          database: 'connected',
          migrations: 'required',
          missingObjects: missing,
          error: {
            code: 'MIGRATIONS_REQUIRED',
            message:
              'Apply required database migrations and grants. See README.md: Existing Docker databases.',
          },
        },
      };
    }
    return { status: 200, body: { status: 'ok', database: 'connected', migrations: 'ready' } };
  } catch {
    return { status: 503, body: { status: 'error', database: 'unavailable' } };
  }
}
