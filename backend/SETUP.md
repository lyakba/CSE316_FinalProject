# ReSky backend setup — Docker MySQL

Works on Windows and macOS.

MySQL runs in Docker. Express and React run locally.

## Requirements

- Docker Desktop installed and running with Linux containers.
- Node.js 22.12+ or Node.js 24.
- A checkout containing the backend and both SQL files.

Run the following commands from the backend folder.

## 1. Install dependencies

```sh
npm ci
```

On Windows PowerShell, use npm.cmd instead of npm if script execution
policy blocks npm.

## 2. Create your private environment file

Copy .env.example to .env.

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

macOS:

```sh
cp .env.example .env
```

Do not overwrite an existing .env without checking it first.

Set these values in .env, replacing both password placeholders privately:

```env
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3307
DB_NAME=resky
DB_USER=resky_app
DB_PASSWORD="YOUR_DOCKER_APP_PASSWORD"
MYSQL_ROOT_PASSWORD="YOUR_DOCKER_ROOT_PASSWORD"
```

Each developer chooses their own local passwords.
Never commit .env or share passwords.

## 3. Validate and start MySQL

```sh
docker compose config --quiet
docker compose up -d
docker compose ps
```

Wait until the mysql service is healthy.

Do not share the output of docker compose config without --quiet:
it can display resolved passwords.

The database is exposed on 127.0.0.1:3307.
Port 3306 inside Docker is mapped to port 3307 on your computer.

On its first startup with an empty volume, MySQL imports:
1. database/001_initial.sql
2. database/002_more_sample_flights.sql
3. Migrations `004` through `009`, in order

Expected initial data: 15 flights and 2700 flight-seat records.

SQL imports and account initialization do not rerun on an existing
database volume. Follow [the existing database migration guide](../README.md#existing-docker-databases)
to apply missing migrations. Changing `.env` does not change existing database passwords.

## 4. Copy your Docker database's public key

```sh
docker compose cp mysql:/var/lib/mysql/public_key.pem ./mysql-public-key.pem
```

The current src/db.js reads this file for authentication.

Use the key from your own Docker database.
Never copy or share private_key.pem.
Do not commit mysql-public-key.pem.

Repeat this step if you replace the database volume and its keys change.

## 5. Start Express

```sh
npm run dev
```

On Windows PowerShell:

```powershell
npm.cmd run dev
```

Keep the terminal running.

Check:
- http://localhost:3000/api/health
- http://localhost:3000/api/health/db

Expected database response:

```json
{"status":"ok","database":"connected"}
```

If port 3000 is occupied, stop the previous backend process before starting.

## 6. Verify the sample data

In a second terminal, from backend:

```sh
docker compose exec mysql mysql -u resky_app -p resky
```

Enter your app password privately.

At mysql>, run:

```sql
SELECT COUNT(*) AS flight_count FROM flights;
SELECT COUNT(*) AS flight_seat_count FROM flight_seats;
```

Expected: 15 flights and 2700 flight-seat records.

Exit:

```sql
exit;
```

Sample flight search:

http://localhost:3000/api/flights?origin=ICN&destination=NRT&departureDate=2026-12-17&passengers=2

Expected: RS101, 180 available seats, total fare KRW 400000.

Dates are fixed in December 2026. Update fixtures before using them
after their departure dates.

See API.md for requests, responses and current limitations.

## 7. Start the frontend

Use a checkout containing flightApi.js and vite.config.js.

From the project root in another terminal:

```sh
npm ci
npm run dev
```

On Windows PowerShell, use npm.cmd.

Open the URL printed by Vite. Its /api proxy forwards requests to
the local Express server on port 3000.

## Stop and restart

From backend:

```sh
docker compose down
docker compose up -d
```

The named volume preserves database data.

Do not add -v to docker compose down unless you intend to delete
the Docker database and all its data.

## Current scope

Docker currently runs MySQL only.
Express and React run directly on each developer's computer.

Each developer has an independent local database.
GitHub stores source code and SQL files, not the running database.