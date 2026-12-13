# Booking backend handoff — first one-way traveler

This document describes the compatible legacy one-traveler request format.
For group/round-trip holds and confirmation, and all three cancellation scopes,
see [ITINERARY_API.md](ITINERARY_API.md). Apply migrations 006 and 007 after 004/005
before running this version; readiness now checks those extension tables too.

Status: implemented and tested on `feature/booking-backend`; prepared for
review before frontend integration and merge. Registration is required; the login test uses an existing
traveler account. Registration does not replace the existing-account fixture.

This increment supports one traveler, one seat, one one-way flight per hold and
purchase. Do not loop over these calls to implement an atomic round trip/group:
that requires a multi-seat extension and sorted locking across all segments.

## Setup and migration

Do not replace a populated database or reimport 001. Apply 004 then 005 as the
migration administrator. They create `users`, `bookings`, `booking_items`,
`seat_claims`, `auth_sessions`, `login_attempts` in `resky`, and `holds` in
`resky_holds` on the same MySQL server. Both schemas must use InnoDB.
The migration grants the Docker app account DML access to the holds schema.

Fresh root Compose installs import all SQL files, including 004 and 005.
The backend-only Compose configuration imports 001, 002, 004, 005 explicitly.
Existing Docker volumes do not automatically run new initialization scripts.
The root README's **Existing Docker databases** section contains both supported
upgrade workflows. `/api/health/db` returns 200 only when all required tables,
columns and read grants are present (`migrations: "ready"`). Missing migration
objects/grants return 503 `MIGRATIONS_REQUIRED` with `missingObjects`, even with
a stale browser session cookie. `/api/health` checks process liveness only.
For an existing root Compose database, from the repository root:

```sh
docker compose cp backend/database/004_booking_foundation.sql db:/tmp/004.sql
docker compose cp backend/database/005_sessions.sql db:/tmp/005.sql
docker compose exec db mysql -u root -p resky
```

At `mysql>` (enter your root password only at the password prompt):

```sql
SOURCE /tmp/004.sql;
SOURCE /tmp/005.sql;
```

For backend-only Compose, run from `backend`, use service `mysql` instead of
`db`, and source paths under `/docker-entrypoint-initdb.d/` after recreating
the service with `docker compose up -d`. Never use `down -v` on your real data.

Accounts are not automatically created. Password hashes use native Node scrypt
with a per-password random salt. Travelers can register through the API below.

To provision the existing account for manual login tests, privately add
TEST_ACCOUNT_EMAIL and TEST_ACCOUNT_PASSWORD to
your ignored backend/.env, using the email specified by the team's test plan.
The test password must be 8-64 characters and must not be committed or logged.
From backend, with the database connection configured, run:

```sh
npm run seed:test-account
```

On Windows PowerShell use npm.cmd. The command preserves the account ID and all
bookings on repeat runs. It refuses to reset a different existing password or
reuse a non-traveler account. It prints only the user ID, never credentials.
Do not run it with production data.

For a full-stack Docker checkout, the script is included in the backend image.
Set TEST_ACCOUNT_EMAIL and TEST_ACCOUNT_PASSWORD privately in your shell's
environment, then from the root use:

```sh
docker compose exec -e TEST_ACCOUNT_EMAIL -e TEST_ACCOUNT_PASSWORD backend node scripts/seed-test-account.js
```

The API database variables are inherited from the backend container. Remove
the fixture password from your shell environment after provisioning. Each
developer provisions their own database; credentials are shared only privately
if the team test procedure requires a common test login.

## Browser session protocol

Use the Vite `/api` proxy, not cross-origin calls to the backend port.
Fetch with `credentials: 'same-origin'`. Do not put tokens in localStorage.

1. `GET /api/auth/session` returns an anonymous session and a CSRF token.
2. `POST /api/auth/login` sends credentials plus `X-CSRF-Token`.
3. Login rotates both session and CSRF token. Use the returned token afterwards.
4. All POST/DELETE calls require `X-CSRF-Token` and a permitted browser Origin.
   The browser sets Origin. Allowed local origins default to localhost and
   127.0.0.1 on ports 8080, 5173 and 3000; configure comma-separated APP_ORIGINS
   for other frontend ports.
5. `POST /api/auth/logout` invalidates the session and returns 204.

Cookies are HttpOnly, SameSite=Lax, path /api, with an eight-hour absolute expiry.
Production mode requires HTTPS through Secure cookies. Session tokens are random
256-bit values; only their hashes are stored in MySQL. Sessions survive restarts.
Login is limited to ten attempts per email per fifteen-minute window.

## Registration

First obtain an anonymous session/CSRF token as above. Then:

```http
POST /api/auth/register
X-CSRF-Token: <token>
Content-Type: application/json
```
```json
{"email":"newtraveler@example.test","password":"example8","passwordConfirmation":"example8"}
```

HTTP 201:

```json
{"user":{"id":"2","email":"newtraveler@example.test","displayName":"","role":"traveler"}}
```

Signup requires only email, password and passwordConfirmation; there is no
required display name. Email is trimmed and lowercased. Passwords are not
trimmed and must have 8-64 characters, including both boundaries. Confirmation
must exactly match the password and is neither stored nor returned. The example
password above is illustrative, not a shared account credential.
The displayName response field remains for client compatibility and is blank
for new accounts; existing named accounts remain unchanged.
The server always assigns traveler, ignoring any supplied
role. Neither plaintext passwords nor password hashes appear in responses.
An existing email returns 409 EMAIL_IN_USE, including concurrent duplicate
submissions. Invalid fields return 400 INVALID_REGISTRATION.

Registration does not automatically sign in. After success, use the same
anonymous CSRF token to POST /api/auth/login; login returns the authenticated
session and a new CSRF token. If registration times out, try login before
resubmitting: an already-created account will otherwise return EMAIL_IN_USE.

Registration is limited to ten requests per source address per fifteen minutes
and requires the same CSRF/origin checks as login. A reverse-proxied local demo
may share one registration limit across clients. No email verification or
password-recovery flow is included in this increment.

```http
GET /api/auth/session
```
```json
{"user":null,"csrfToken":"<token>"}
```
```http
POST /api/auth/login
X-CSRF-Token: <token>
Content-Type: application/json
```
```json
{"email":"<approved-account-email>","password":"<enter-privately>"}
```
```json
{"user":{"id":"1","email":"traveler@example.test","displayName":"Traveler","role":"traveler"},"csrfToken":"<new-token>"}
```

## Seat availability

`GET /api/flights/:flightId/seats` is public; signed-in clients additionally see
whether a hold belongs to them. Other travelers' identities and hold IDs are not
exposed. Search availableSeats now excludes occupied seats and unexpired holds.
Insufficient-seat flights remain visible, as required by Test 4-2.

```json
{"flightId":"1","seats":[{"seatNumber":"1A","seatRow":1,"seatLetter":"A","status":"available","heldByYou":false}]}
```

The actual response contains every inventory seat. Status is available, held,
or occupied. Expiry is checked with server time, not the browser clock. Expired
claims stop blocking immediately and are physically reclaimed when a seat is
held again; old hold rows remain as history. No background cleanup is required
for correctness in this increment.

## Create and inspect a hold

```http
POST /api/holds
X-CSRF-Token: <token>
Idempotency-Key: <unique-action-key-at-least-8-characters>
Content-Type: application/json
```
```json
{"flightId":"1","seatNumber":"1A"}
```
HTTP 201:
```json
{
  "holdId":"<uuid>","version":1,"flightId":"1","seatNumber":"1A",
  "expiresAt":"2026-12-11T12:05:00.000Z","serverTime":"2026-12-11T12:00:00.000Z",
  "status":"active",
  "quote":{"currency":"KRW","farePerPassenger":200000,"totalFare":200000}
}
```

Holds last five minutes. `GET /api/holds/:holdId` returns the same shape for its
owner, with current serverTime/status. Reusing a hold key returns the original
hold and never extends its expiry. Generate a new key for a new action.

`DELETE /api/holds/:holdId` explicitly releases an unconfirmed hold. Repeating
release is safe. Confirmed seats can only be released by booking cancellation,
which is not yet exposed. GET/DELETE never reveal another owner's hold.

## Confirm simulated purchase

```http
POST /api/bookings
X-CSRF-Token: <token>
Idempotency-Key: <purchase-action-key>
Content-Type: application/json
```
```json
{
  "holdId":"<uuid>","holdVersion":1,
  "passengerName":"Test Traveler","contactEmail":"traveler@example.test",
  "acceptedTotalKrw":200000
}
```

HTTP 201:
```json
{
  "reference":"RS-<server-generated-reference>","status":"confirmed",
  "contactEmail":"traveler@example.test","currency":"KRW","totalPaidKrw":200000,
  "purchasedAt":"2026-12-11T12:01:00.000Z",
  "segments":[{
    "id":"<booking-item-uuid>","flightId":"1","flightNumber":"RS101",
    "origin":"ICN","destination":"NRT","departureAt":"2026-12-17T01:00:00.000Z",
    "seatNumber":"1A","passengerName":"Test Traveler","purchaseFareKrw":200000,"status":"confirmed"
  }]
}
```

The server validates flight status, hold ownership/version/expiry, seat claim,
current fare and accepted total. Fare changes return FARE_CHANGED: release the
old hold, request a new one and require the traveler to review the new quote.
Never silently charge a new price. There is no real payment provider.

Retry a timed-out purchase using exactly the same body and Idempotency-Key.
The server returns the original booking/reference, even if the original hold's
time has since passed. Changed bodies with the same key are rejected.
Another key for an already-confirmed hold cannot create another purchase.

## My Bookings

`GET /api/bookings` returns only the signed-in owner's records:

```json
{"bookings":[{"reference":"RS-<reference>","status":"confirmed","totalPaidKrw":200000,"currency":"KRW","purchasedAt":"2026-12-11T12:01:00.000Z"}]}
```

`GET /api/bookings/:reference` returns the confirmation detail shape above.
Render that server-issued reference on checkout and My Bookings. Do not generate
a DEMO reference. Unauthorized owner access returns 404 to avoid revealing
whether another traveler's reference exists.

## Error envelope

```json
{"error":{"code":"HOLD_EXPIRED","message":"Hold expired or was released. Choose the seat again."}}
```

| HTTP | Codes |
| --- | --- |
| 400 | INVALID_HOLD, INVALID_PURCHASE, INVALID_IDEMPOTENCY_KEY, INVALID_FLIGHT, INVALID_LOGIN, INVALID_REGISTRATION, INVALID_JSON |
| 401 | AUTH_REQUIRED, INVALID_CREDENTIALS |
| 403 | CSRF_INVALID |
| 404 | FLIGHT_NOT_FOUND, SEAT_NOT_FOUND, HOLD_NOT_FOUND, BOOKING_NOT_FOUND, NOT_FOUND |
| 409 | EMAIL_IN_USE, SEAT_UNAVAILABLE, FLIGHT_UNAVAILABLE, HOLD_EXPIRED, HOLD_VERSION_MISMATCH, HOLD_ALREADY_CONFIRMED, FARE_CHANGED, IDEMPOTENCY_CONFLICT, RETRY_REQUEST |
| 429 | LOGIN_RATE_LIMITED, REGISTRATION_RATE_LIMITED |
| 503 | SERVICE_UNAVAILABLE (search retains SEARCH_UNAVAILABLE); health uses MIGRATIONS_REQUIRED for missing migration objects/grants |

For RETRY_REQUEST, retry with the same action key/body. Other conflicts require
refreshing the relevant state and displaying the server message.

## Verification

From backend, with Docker running:

```sh
npm run test:integration
```

This creates/replaces ONLY the disposable `resky-booking-tests` database on
127.0.0.1:13317, runs tests, and removes its test containers/volumes. It does not
load your .env or use the application's database. Do not store real data in
that test project. The tests include competing holds, concurrent purchase
retries, rollback, expiry, fare tampering, ownership, CSRF, cookie rotation,
logout, persistence across a new Express instance, registration validation,
concurrent duplicate registration, traveler-only roles and repeatable existing
account provisioning. Login tests use accounts created BEFORE login, not a
registration shortcut or a mock authentication bypass.

## Remaining agreement and implementation

- Connect React registration, login, checkout and My Bookings; current UI remains a preview.
- Extend one-seat operations to atomic multi-passenger and round-trip purchases.
- Review latest cancellation policy before implementing local-midnight cutoffs,
  original-fare refunds, passenger splits and retry-safe cancellation history.
- Obtain exact passport, seat-change and flight-administration requirements.
