# ReSky · CSE316 Final Project

## Run with Docker

Start Docker Desktop. From a fresh clone, open a terminal in the project root and run:

```sh
docker compose up --build
```

Wait for the frontend to start, then open [ReSky](http://localhost:8080/). The first startup builds the app, initializes the demo MySQL database, and loads sample flights and seats. The database and API stay on the Compose network, and the site is published on localhost.

1. Open [DB health](http://localhost:8080/api/health/db) and check for `"database":"connected"` and `"migrations":"ready"`.
2. Search the prefilled **ICN → NRT** round trip for two passengers. A fresh database includes flights on the default departure and return dates.
3. For the reservation UI demo, click the **ReSky** logo to enable preview mode, search, select both flights, and click **Preview passenger details**. Enter sample passenger details, select a seat for each traveler on each segment, and continue to review.

The preview uses flights from MySQL. Seat assignments and simulated reservations are kept within the preview. Compose credentials are for this local demo. The demo schedule covers the first 14 days after initial setup.

Press **Ctrl+C** to stop the services. Run the same command again to restart with the saved database. If port 8080 is in use, set `RESKY_PORT` to an available port before starting and use that port in the browser.

## Existing Docker databases

Updating the application does **not** apply new SQL files to an existing MySQL
volume. Before running the registration/booking backend, apply **004, 005, 006, then 007**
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
docker compose exec db mysql -u root -p resky
```

Enter the database's existing root password privately. At the `mysql>` prompt:

```sql
SOURCE /tmp/004.sql;
SOURCE /tmp/005.sql;
SOURCE /tmp/006.sql;
SOURCE /tmp/007.sql;
exit;
```

Stop and investigate any SQL error before restarting the application. Migration
004 adds the booking tables, the `resky_holds` schema and the app account's
cross-schema grants; 005 adds persistent sessions and authentication throttling.
Migration 006 adds itinerary-wide holds and stable passenger IDs; 007 adds the
refund ledger, cancellation retry records and linked cancelled references.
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
docker compose exec mysql mysql -u root -p resky
```

Use the same four `SOURCE` commands above, then restart Express with `npm run dev`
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
Existing one-traveler request bodies remain supported; the extended UI needs to
send the complete itinerary together, not loop over single-seat requests.

## Develop outside Docker

Use Node.js 20.19+ or 22.12+. Run `npm ci` in the root and in `backend`. Configure MySQL and the backend using the [backend setup guide](backend/SETUP.md). Start `npm run dev` in each directory in separate terminals and open the URL printed by Vite.

Run `npm test` in the root for the JavaScript tests and `npm run build` for the frontend bundle.
