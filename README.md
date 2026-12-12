# ReSky · CSE316 Final Project

## Run with Docker

Start Docker Desktop. From a fresh clone, open a terminal in the project root and run:

```sh
docker compose up --build
```

Wait for the frontend to start, then open [ReSky](http://localhost:8080/). The first startup builds the app, initializes the demo MySQL database, and loads sample flights and seats. The database and API stay on the Compose network, and the site is published on localhost.

1. Open [DB health](http://localhost:8080/api/health/db) and check for `"database":"connected"`.
2. Search the prefilled **ICN → NRT** round trip. The search defaults to one passenger. Set **Passengers** to 2 to try the two-traveler demo. A fresh database includes flights on the default departure and return dates.
3. For the reservation UI demo, click the **ReSky** logo to enable preview mode. Search, select both flights, and click **Continue to reservation**. Log in using the demo credentials shown below the form. Enter sample passenger details, select a seat for each traveler on each segment, and continue to review.

The preview uses flights from MySQL. Seat assignments and simulated reservations are kept within the preview. Compose credentials are for this local demo. The demo schedule covers the first 14 days after initial setup.

Press **Ctrl+C** to stop the services. Run the same command again to restart with the saved database. If port 8080 is in use, set `RESKY_PORT` to an available port before starting and use that port in the browser.

## Develop outside Docker

Use Node.js 20.19+ or 22.12+. Run `npm ci` in the root and in `backend`. Configure MySQL and the backend using the [backend setup guide](backend/SETUP.md). Start `npm run dev` in each directory in separate terminals and open the URL printed by Vite.

Run `npm test` in the root for the JavaScript tests and `npm run build` for the frontend bundle.
