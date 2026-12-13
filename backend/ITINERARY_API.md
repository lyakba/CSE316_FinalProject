# Group/round-trip API contract

Implementation branch: `feature/group-bookings`. This is the contract for UI
integration; endpoints are not on main until this branch is reviewed and merged.
Existing one-traveler requests remain supported.

Apply migrations 006 and 007 after 004/005 on an existing database (see root
README). Root Compose imports all migration files on a fresh volume; the
database-only Compose configuration also includes these two files explicitly.
Neither migration changes existing booking IDs, references, fares or claims.

All mutations use the existing cookie session, Origin checks, X-CSRF-Token and
an Idempotency-Key (8-100 letters, numbers, underscores or hyphens). Reuse exactly
the same request body and key after a timeout. Never edit an unresolved purchase.

## Hold the entire itinerary: POST /api/holds

```json
{
  "passengers": [{"id":"p1","name":"Alice"},{"id":"p2","name":"Bob"}],
  "segments": [
    {"flightId":"1","seats":[{"passengerId":"p1","seatNumber":"2A"},{"passengerId":"p2","seatNumber":"2B"}]},
    {"flightId":"2","seats":[{"passengerId":"p1","seatNumber":"3A"},{"passengerId":"p2","seatNumber":"3B"}]}
  ]
}
```

Use 1-9 passengers, 1 segment for one-way or 2 for round-trip, and one distinct
seat for every passenger on every segment. IDs are client-generated, unique,
stable strings of 1-40 letters/numbers/underscores/hyphens. Names need not be
unique. Segments are supplied in travel order; the return reverses the route
and departs strictly after outbound arrival. The entire hold succeeds or fails.

HTTP 201 response (illustrative IDs/times):

```json
{
  "holdId":"<uuid>","version":1,"status":"active",
  "serverTime":"2026-12-13T01:00:00.000Z","expiresAt":"2026-12-13T01:05:00.000Z",
  "passengers":[{"id":"p1","name":"Alice"},{"id":"p2","name":"Bob"}],
  "segments":[
    {"flightId":"1","farePerPassenger":200000,"seats":[{"passengerId":"p1","seatNumber":"2A"},{"passengerId":"p2","seatNumber":"2B"}]},
    {"flightId":"2","farePerPassenger":180000,"seats":[{"passengerId":"p1","seatNumber":"3A"},{"passengerId":"p2","seatNumber":"3B"}]}
  ],
  "quote":{"currency":"KRW","totalFare":760000}
}
```

One hold ID, version, expiry and quote cover every seat. GET /api/holds/:holdId
returns this shape; DELETE releases all its seats together. Editing passengers,
flights or seats requires releasing the old hold and requesting a new one/key.
Names are recorded with the hold, not resent or silently changed at purchase.

## Confirm all seats: POST /api/bookings

```json
{"holdId":"<uuid>","holdVersion":1,"contactEmail":"alice@example.test","acceptedTotalKrw":760000}
```

HTTP 201 returns one server-issued reference and the booking detail shape:

```json
{
  "reference":"RS-7K4M2T9Q","status":"confirmed","currency":"KRW",
  "totalPaidKrw":760000,"refundTotalKrw":0,"contactEmail":"alice@example.test",
  "purchasedAt":"2026-12-13T01:01:00.000Z",
  "passengers":[{"id":"p1","name":"Alice"},{"id":"p2","name":"Bob"}],
  "segments":[
    {"flightId":"1","flightNumber":"RS101","origin":"ICN","destination":"NRT",
     "departureAt":"2026-12-17T01:00:00.000Z","arrivalAt":"2026-12-17T03:30:00.000Z",
     "passengers":[
       {"id":"p1","name":"Alice","seatNumber":"2A","purchaseFareKrw":200000,"status":"confirmed"},
       {"id":"p2","name":"Bob","seatNumber":"2B","purchaseFareKrw":200000,"status":"confirmed"}]}
  ],
  "cancelledReferences":[]
}
```

New bookings use `RS-` followed by eight uppercase letters or digits. Existing
references are still accepted by the lookup endpoints.

The real response includes every segment. Times are UTC ISO timestamps; use the
returned departure/arrival timezone names for local display. Fare and ownership
of every seat are rechecked in one transaction. GET /api/bookings/:reference
returns the same shape for its owner; GET /api/bookings lists summaries with
references, status, totalPaidKrw, refundTotalKrw, purchasedAt and
lastActiveArrivalAt (the latest UTC arrival among confirmed seats, or null
when all seats are cancelled).

## Cancel and simulate refund: POST /api/bookings/:reference/cancellations

Use one of these bodies with a fresh action key:

```json
{"scope":"passengers","passengerIds":["p2"]}
```
```json
{"scope":"segment","flightId":"2"}
```
```json
{"scope":"booking"}
```

Selected passengers means all their remaining confirmed segments. A segment
means every remaining confirmed passenger on that flight. Booking means every
remaining confirmed item. The request is all-or-nothing if any affected active
item misses its cutoff. Cutoff is strictly BEFORE midnight at the departure
airport on its departure date; at midnight cancellation is rejected.

```json
{
  "cancellationId":"<uuid>","reference":"RS-<original>","status":"partially_cancelled",
  "refund":{"currency":"KRW","amountKrw":380000},
  "cancelledReference":"RS-CX-<reference>",
  "affectedItems":[{"flightId":"1","passengerId":"p2","seatNumber":"2B","refundKrw":200000}]
}
```

The actual response includes all newly affected items. Partial passenger splits
create a linked cancelled reference; other scopes return cancelledReference:null.
The linked reference is visible in owner-only listing/detail, with parentReference.
Linked records have totalPaidKrw:0 because they are history, not new purchases.
Their refundTotalKrw is a breakdown already included in the parent's cumulative
refundTotalKrw; do not sum parent and linked refund totals as separate payments.
Refunds use stored purchase-time fares, and only affected seat claims are released.
Same-key retries return the original cancellation result; another key on already
cancelled portions returns amountKrw:0 without issuing another refund.

## Error codes

Existing auth/CSRF/idempotency envelopes apply. New input errors are HTTP 400
INVALID_ITINERARY, INVALID_CANCELLATION and existing INVALID_PURCHASE.
Conflicts (409): SEAT_UNAVAILABLE, FLIGHT_UNAVAILABLE, INVALID_ROUND_TRIP,
HOLD_EXPIRED, HOLD_VERSION_MISMATCH, HOLD_ALREADY_CONFIRMED, FARE_CHANGED,
IDEMPOTENCY_CONFLICT, CANCELLATION_CUTOFF, RETRY_REQUEST.
Unknown or unowned resources return 404 HOLD_NOT_FOUND/BOOKING_NOT_FOUND;
unknown passengers/segments in a cancellation return 400 INVALID_CANCELLATION.

No passport, seat-change or administration endpoint is included in this increment.

## Verification

From backend, `npm run test:integration` runs both legacy and itinerary suites
sequentially against a disposable Docker MySQL database, then cleans it up.
Tests include atomic holds/purchases, conflicting return seats, concurrent
requests, a nine-passenger booking, mid-transaction failures, expiry, fare
changes, passenger splits, legacy cancellation, exact timezone cutoff boundaries
(unit tests), cutoff rejection and original-fare refunds without duplicate payment.
