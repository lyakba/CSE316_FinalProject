# ReSky · CSE316 Final Project

## Run with Docker

Start Docker Desktop. From a fresh clone, open a terminal in the project root and run:

```sh
docker compose up --build
```

Wait for the frontend to start, then open [ReSky](http://localhost:8080/). The first startup builds the app, initializes the demo MySQL database, and loads sample flights and seats. The database and API stay on the Compose network, and the site is published on localhost.

### Verify a two-passenger round trip and refund

1. Open [DB health](http://localhost:8080/api/health/db) and check for `"database":"connected"` and `"migrations":"ready"`.
2. On the [main site](http://localhost:8080/), choose **Register**, create a test account, then log in.
3. Search the prefilled **ICN → NRT** route with **Round trip** and **2** passengers. Select an outbound and a return flight, then choose **Continue to reservation**.
4. Enter two sample passenger names and a contact email. Select one seat for each passenger on each flight. **Continue to review** holds all four seats for five minutes.
5. Choose **Simulate Purchase** and note the booking reference. Open [My Bookings](http://localhost:8080/my-bookings) and expand the booking. Refresh the page and reopen it to verify both flights and all four seats.
6. In **Passport details**, choose a passenger and enter a sample two-letter country code, passport number and expiration date on or after the displayed arrival date. Save, log out, and log back in to confirm the same passenger's details persist.
7. Under **Passengers to cancel**, select one passenger and choose **Cancel selected passengers**. Verify the quoted refund is that passenger's original fare across both flights, then confirm. The other passenger's seats should still show **confirmed**. The booking also supports cancelling a single flight or the remaining booking.

A fresh database includes sample flights on the default dates. The demo schedule covers the first 14 days after initialization. All payments and refunds are simulated. Test bookings on the main site are saved to the local MySQL database.

Press **Ctrl+C** to stop the services. Run the same command again to restart with the saved database. If port 8080 is in use, set `RESKY_PORT` to an available port before starting and use that port in each browser URL. For example, on macOS or Linux:

```sh
RESKY_PORT=8090 docker compose up --build
```

The [development preview](http://localhost:8080/?passengerPreview) uses demo accounts and temporary browser bookings. Reloading or logging out clears these bookings.

### Verify flight administration

For the local demo, register a separate account such as `admin@example.test`.
Promote that exact account in the local Docker database using the MySQL root
password configured in `compose.yaml`:

```sh
docker compose exec db mysql -u root -p resky
```

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@example.test';
exit;
```

Log in again as that account and open **Flight Administration**. Create a future
flight in an unused time slot, then view its 180 seats. Use **Edit schedule** or
**Change fare** to update the flight. Use a test booking to verify that cancelling
a flight refunds only its affected seats at the original fare. A flight with any
booking history stays in the inventory and cannot be deleted.

## Existing Docker databases

Updating the application does **not** apply new SQL files to an existing MySQL
volume. Before running the registration/booking backend, apply the missing migrations in order from **004 through 009**
as the database administrator. Keep the existing volume and its data; do not
reimport `001_initial.sql` or run `docker compose down -v`.

For the **root full-stack Compose setup**, from the project root:

```sh
docker compose stop frontend backend
docker compose up -d db
docker compose cp backend/database/004_booking_foundation.sql db:/tmp/004.sql
docker compose cp backend/database/005_sessions.sql db:/tmp/005.sql
docker compose cp backend/database/006_itinerary_holds.sql db:/tmp/006.sql
docker compose cp backend/database/007_cancellations.sql db:/tmp/007.sql
docker compose cp backend/database/008_passports_admin.sql db:/tmp/008.sql
docker compose cp backend/database/009_booking_flight_snapshots.sql db:/tmp/009.sql
docker compose exec db mysql -u root -p resky
```

Enter the database's existing root password privately. At the `mysql>` prompt:

```sql
SOURCE /tmp/004.sql;
SOURCE /tmp/005.sql;
SOURCE /tmp/006.sql;
SOURCE /tmp/007.sql;
SOURCE /tmp/008.sql;
SOURCE /tmp/009.sql;
exit;
```

Stop and investigate any SQL error before restarting the application. Migration
004 adds the booking tables, the `resky_holds` schema and the app account's
cross-schema grants; 005 adds persistent sessions and authentication throttling.
Migration 006 adds itinerary-wide holds and stable passenger IDs; 007 adds the
refund ledger, cancellation retry records and linked cancelled references. Migration
008 adds passport details and admin flight deletion records. Migration 009 preserves
the original flight details of cancelled bookings when the live flight is edited.
These scripts may be rerun after a partial application, but they do not repair
an incompatible pre-existing table definition.

Back in the terminal, rebuild/start the application:

```sh
docker compose up -d --build
docker compose ps
```

For the **database-only setup in `backend/compose.yaml`**, run from `backend`
instead. Stop any locally running Express process before applying migrations:

```sh
docker compose up -d mysql
docker compose cp database/004_booking_foundation.sql mysql:/tmp/004.sql
docker compose cp database/005_sessions.sql mysql:/tmp/005.sql
docker compose cp database/006_itinerary_holds.sql mysql:/tmp/006.sql
docker compose cp database/007_cancellations.sql mysql:/tmp/007.sql
docker compose cp database/008_passports_admin.sql mysql:/tmp/008.sql
docker compose cp database/009_booking_flight_snapshots.sql mysql:/tmp/009.sql
docker compose exec mysql mysql -u root -p resky
```

Use the applicable `SOURCE` commands above in order, then restart Express with `npm run dev`
(`npm.cmd run dev` on Windows PowerShell).

Verify [DB health through the root Docker app](http://localhost:8080/api/health/db),
or `http://localhost:3000/api/health/db` for the database-only setup:

```json
{"status":"ok","database":"connected","migrations":"ready"}
```

Readiness checks the tables and columns required by flight search,
registration, sessions, holds and bookings, including the holds schema's read
grants. Missing objects/columns or grants return **HTTP 503** with
`error.code: "MIGRATIONS_REQUIRED"` and `missingObjects`. A database connection
failure returns **HTTP 503** with `database: "unavailable"`. Root Compose's
backend health check calls this endpoint, so it stays unhealthy and prevents
frontend startup until the schema is ready. `/api/health` remains liveness only.

Fresh databases run these migrations automatically through MySQL initialization.
See [the booking API handoff](backend/BOOKING_API.md) for signup, login, holds,
confirmation, test-account provisioning and error responses.
For atomic multi-passenger/round-trip requests and passenger, segment and
whole-booking cancellation, see [the itinerary API contract](backend/ITINERARY_API.md).
Existing one-traveler request bodies remain supported. The current UI submits
all passengers and both flights together for a round-trip hold. See the
[passport and flight administration API](backend/PASSPORT_ADMIN_API.md) for those endpoints.

## Develop outside Docker

Use Node.js 20.19+ or 22.12+. Run `npm ci` in the root and in `backend`. Configure MySQL and the backend using the [backend setup guide](backend/SETUP.md). Start `npm run dev` in each directory in separate terminals and open the URL printed by Vite.

Run `npm test` in the root for the JavaScript tests and `npm run build` for the frontend bundle.
