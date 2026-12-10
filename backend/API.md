\# ReSky Flight Search API — Milestone 1



Backend: http://localhost:3000



\## Search flights



GET /api/flights



Query parameters:



| Parameter | Required | Meaning |

|---|---|---|

| origin | Yes | Departure airport code: ICN, NRT, GMP, CJU |

| destination | Yes | Destination airport code or ALL |

| departureDate | Yes | YYYY-MM-DD in the departure airport's local date |

| passengers | Yes | Integer from 1 to 9 |



Example:

GET /api/flights?origin=ICN\&destination=NRT\&departureDate=2026-12-17\&passengers=2



Use an actual seeded flight date. Sample dates are fixed in the database;

they do not move forward each time the server starts.



\## Successful response — HTTP 200



```json

{

&#x20; "flights": \[

&#x20;   {

&#x20;     "id": "1",

&#x20;     "flightNumber": "RS101",

&#x20;     "origin": "ICN",

&#x20;     "destination": "NRT",

&#x20;     "departureAt": "2026-12-17T10:00:00+09:00",

&#x20;     "arrivalAt": "2026-12-17T12:30:00+09:00",

&#x20;     "originTimeZone": "Asia/Seoul",

&#x20;     "destinationTimeZone": "Asia/Tokyo",

&#x20;     "durationMinutes": 150,

&#x20;     "aircraft": "Boeing 737-800",

&#x20;     "capacity": 180,

&#x20;     "farePerPassenger": 200000,

&#x20;     "availableSeats": 180,

&#x20;     "currency": "KRW",

&#x20;     "totalFare": 400000

&#x20;   }

&#x20; ]

}

```



IDs and dates above are illustrative.



\- Prices are whole Korean won.

\- Fare is per passenger for one flight leg.

\- Total fare equals farePerPassenger multiplied by passengers.

\- Results are ordered by departure time, then flight ID.

\- Cancelled and departed flights are excluded.

\- No matches returns HTTP 200 with {"flights":\[]}.



\## Round trips and time zones



Send one request for the outbound leg and another for the return leg,

reversing the airports and using the return date.



For destination=ALL, choose the outbound destination before requesting

its return flights.



All current demo airports use UTC+09:00. Database times are UTC;

response timestamps include +09:00 and airport timezone names.

Support for airports with other offsets is not implemented.



\## Errors



Invalid search: HTTP 400.



```json

{

&#x20; "error": {

&#x20;   "code": "INVALID\_SEARCH",

&#x20;   "message": "Passengers must be between 1 and 9.",

&#x20;   "field": "passengers"

&#x20; }

}

```



Search/database failure: HTTP 503.



```json

{

&#x20; "error": {

&#x20;   "code": "SEARCH\_UNAVAILABLE",

&#x20;   "message": "Flight search is temporarily unavailable."

&#x20; }

}

```



The frontend should handle loading, successful results, empty results,

validation errors, server errors, and network failures.



\## Current limitations



\- Availability currently counts inventory seats only.

\- Bookings and temporary holds are not implemented.

\- Flight selection does not reserve seats.

\- Prices and availability must be revalidated during future booking.

\- Frontend integration and its Vite proxy/CORS setup remain to be agreed.

\- Aircraft scheduling conflicts are not yet validated.



\## Checks performed



Manual checks passed for:

\- ICN–NRT search: RS101, 180 seats, KRW 400000 for two passengers.

\- Passenger count 0 rejected.

\- Valid route with no flights returns an empty array.

\- Same origin and destination rejected.

\- Invalid calendar date rejected.

\- ALL destination search.

\- NRT–ICN return: RS301, KRW 360000 for two passengers.



These are manual checks, not an automated test suite.

## Insufficient seat availability

Matching flights remain visible even when availableSeats is less
than the requested passenger count, including zero available seats.

The frontend must disable selection when:
availableSeats < passengers

The backend must revalidate availability when creating a hold or booking.
Hold and booking endpoints are not implemented yet.

Manual API check passed:
- Temporarily reduced RS101 inventory to one seat.
- Searched for two passengers.
- Confirmed RS101 remained in results with availableSeats: 1.
- Restored and verified all 180 inventory seats.

Frontend disabled-selection behavior still needs integration testing.

