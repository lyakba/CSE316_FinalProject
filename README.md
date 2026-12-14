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

The root Docker setup creates a local demo administrator when MySQL initializes a fresh volume. The optional sample data in `010_demo_admin.sql` uses a password hash. Existing volumes and the database-only setup can use the manual steps below.

1. On the [main site](http://localhost:8080/), log out of any traveler account. Choose **Login**, enter `admin@example.test` and `ReSkyAdmin2026!`, then open **Flight Administration**. Use a separate email for traveler registration.
2. Choose **Create flight**. Use an unused flight number, a future time slot, a positive fare, and the **Boeing 737-800 · 180 seats** configuration. Enter departure and arrival times in their respective airport's local time. On the new flight's row, choose **View seats** and verify **180 of 180 seats open**. Use **Edit schedule** or **Change fare** to update the flight. An unused flight can be deleted for cleanup.
3. To verify an admin cancellation and refund, create a dedicated ICN → NRT flight on the default outbound date, for example 21:00–23:30, with a fare of KRW 200,000. Log in as the traveler, book it together with a return flight, and note the reference. Log back in as the admin and choose **Cancel flight** on the dedicated flight's row. In the traveler's **My Bookings**, confirm the outbound is cancelled, the return seat is still confirmed, and the refund is KRW 200,000 per affected passenger. Booking history prevents deletion of the flight.

Use the normal site URL for this walkthrough so the results are saved to MySQL.

### Set up a separate administrator manually

Use these steps with the root Compose project if you already have a database or want a second administrator. For the database-only project, run the command from `backend`, replace the service name `db` with `mysql`, and use the root password from your local configuration.

1. On the [main site](http://localhost:8080/), choose **Register** and create a separate account with the email `local-admin@example.test` and a password of your choice. Keep the original traveler account for booking tests.
2. With Docker running, open a second terminal in the project root and connect to MySQL:

   ```sh
   docker compose exec db mysql -u root -p resky
   ```

   At the password prompt, enter `resky_demo_root`, the default in the root `compose.yaml`. If you changed the root password when setting up this volume, use the existing password instead. At the `mysql>` prompt, run:

   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'local-admin@example.test';
   SELECT email, role FROM users WHERE email = 'local-admin@example.test';
   exit;
   ```

   The `SELECT` should return one row with role `admin`. If it returns no rows, register the account on this Docker instance first.
3. In Chrome, log out of the traveler account if needed, then log in with `local-admin@example.test` and the password you chose during registration. Choose **Flight Administration** in the top navigation. The link is hidden for traveler accounts.

## Run automated tests

Use Docker Desktop and Node.js 22.12 or later. Run these commands from the project root in a new terminal:

```sh
npm ci
npm --prefix backend ci
npm test
npm run build
npm --prefix backend run test:integration
```

The default test run skips the three MySQL integration suites. The last command runs all three against a separate, temporary MySQL instance on `127.0.0.1:13317` and cleans up its test DB afterward. Keep that port free. The integration suite does not use the demo app's database. No `backend/.env` is needed for these tests. The frontend bundle is written to `dist/`.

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

See **Run automated tests** above for the JavaScript tests, frontend build, and MySQL integration tests.
