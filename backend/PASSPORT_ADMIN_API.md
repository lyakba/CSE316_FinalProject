# Passport and flight administration API

Use the existing cookie session, Origin and X-CSRF-Token for mutations.
All passport endpoints are owner-only; every /api/admin endpoint requires role admin.
Responses containing passports use Cache-Control: no-store. Never put passport data in URLs.

## Passports (optional after checkout)

GET /api/bookings/:reference/passports

```json
{"reference":"RS-...","international":true,"finalArrivalDate":"2099-02-05","passengers":[{"id":"p1","name":"Alice","passport":null}]}
```

PUT /api/bookings/:reference/passengers/:passengerId/passport

```json
{"issuingCountry":"KR","passportNumber":"M12345678","expirationDate":"2099-02-05"}
```

200: `{"passengerId":"p1","passport":{"issuingCountry":"KR","passportNumber":"M12345678","expirationDate":"2099-02-05"}}`

All three fields required when saving. Country is an ISO 3166-1 alpha-2 code;
passport number is 1-20 ASCII letters/digits, normalized to uppercase. Expiration
is a real YYYY-MM-DD calendar date, on/after the final flight's arrival date in
that arrival airport's IANA timezone. Equal date is accepted. No six-month rule.
Checkout continues to work without passport data. Updates replace all three fields.
Stable passenger IDs come from booking detail (legacy: passengerId).
Linked cancelled references are history; save against the original reference.

Errors: 400 INVALID_PASSPORT / PASSPORT_EXPIRES_BEFORE_ARRIVAL;
409 DOMESTIC_BOOKING; 404 BOOKING_NOT_FOUND / PASSENGER_NOT_FOUND.

## Flight administration

GET /api/admin/flights?limit=50&offset=0 — scheduled/cancelled flights, including past flights.
GET /api/admin/flights/:flightId — one flight.
POST /api/admin/flights — create with all fields below (201).
PATCH /api/admin/flights/:flightId — send only changed fields (200).

```json
{"flightNumber":"RS701","origin":"ICN","destination":"NRT","departureAt":"2099-03-01T01:00:00Z","arrivalAt":"2099-03-01T03:00:00Z","farePerPassenger":200000}
```

```json
{"id":"17","flightNumber":"RS701","origin":"ICN","destination":"NRT","departureAt":"2099-03-01T01:00:00.000Z","arrivalAt":"2099-03-01T03:00:00.000Z","originTimeZone":"Asia/Seoul","destinationTimeZone":"Asia/Tokyo","farePerPassenger":200000,"currency":"KRW","status":"scheduled","capacity":180,"hasBookingHistory":false,"activeReservations":0}
```

List: `{"flights":[...],"limit":50,"offset":0}`. Flight IDs are strings.
Timestamps require explicit Z/offset; times stored UTC. Fixed RS-DEMO-01 aircraft,
180 seats; no aircraft/capacity field accepted. Distinct known airport codes,
future departure, arrival after departure, positive integer KRW fare. No overlapping
scheduled use of the single aircraft. Fare maximum 238609294 KRW per passenger
keeps a 9-passenger/2-leg booking inside the existing total's unsigned INT.

DELETE /api/admin/flights/:flightId — only without any purchase history (even
cancelled items count). 200: `{"flightId":"17","deleted":true}`. Preserves an
internal tombstone and historical hold rows; removes the flight from admin lists.
The old flight-number/departure combination remains reserved by its history.

POST /api/admin/flights/:flightId/cancellations — no body needed.
200: `{"flightId":"17","status":"cancelled","affectedBookings":2,"refund":{"currency":"KRW","amountKrw":400000}}`
Cancellation marks only that leg's active purchased items cancelled, refunds their
stored purchase-time fares once, releases only that flight's claims, and retains
all other legs. Administrative cancellations bypass the traveler midnight cutoff.
Retry after cancellation returns amountKrw:0, affectedBookings:0 (no new refund).
No reactivation endpoint. All cancellation changes commit in one transaction.

PATCH blocks route, flight number and schedule edits when a flight has active
reservations. Cancelled booking history does not block these edits. The original
flight details remain on the cancelled reservation.
Only future scheduled flights may be edited or cancelled. Active holds block schedule/route edits
and deletion; fare edits are allowed and confirmation rechecks the quote.

Errors: 401 AUTH_REQUIRED; 403 ADMIN_REQUIRED / CSRF_INVALID;
400 INVALID_FLIGHT / INVALID_PAGINATION; 404 FLIGHT_NOT_FOUND;
409 BOOKING_HISTORY / ACTIVE_RESERVATIONS / ACTIVE_HOLDS / FLIGHT_UNAVAILABLE / AIRCRAFT_CONFLICT /
FLIGHT_EXISTS / RETRY_REQUEST.

## Migration

Apply `008_passports_admin.sql` and `009_booking_flight_snapshots.sql` after 007 as
the database administrator, preserving the existing Docker volume. Fresh root Compose databases import it automatically.
These migrations add tables; it never changes existing booking/passenger IDs,
fares, flight schedules, or purchase records. Existing airports receive country
metadata (KR for ICN/GMP/CJU; JP for NRT). Health checks detect the new tables.

## Verification

Run `npm test` and `npm run build` from the repository root. Run
`npm run test:integration` from backend to use a disposable MySQL instance.
Tests cover owner-only passport read/write, exact local-date expiration, domestic
bookings, legacy passenger IDs, admin authorization/CSRF, booking-history locks,
180-seat creation, aircraft overlap, active holds, leg-only original-fare refunds,
concurrent traveler/admin cancellation, full rollback after a later refund fails,
health readiness, and additive migration replay preserving stored data.
