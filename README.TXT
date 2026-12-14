ReSky | CSE 316 Fall 2026 | Team 7

Run the entire project on macOS, Windows, or Linux

1. Start Docker Desktop. Open a terminal in this folder, next to compose.yaml.
2. Run: docker compose up --build
3. Open http://localhost:8080 in Chrome. Database readiness is shown at
   http://localhost:8080/api/health/db (look for "connected" and "ready").

The Compose stack starts MySQL 8.4, the Express API, and the React frontend.
On a fresh volume MySQL imports the SQL scripts in backend/database and creates
sample flights, seats, and the required tables. No separate npm installation or
manual SQL import is needed for a fresh Docker run. All purchases and refunds
are simulated.

To try the system, register a test account, search the prefilled ICN to NRT
route, select each flight and seat, and choose Simulate Purchase. Open My
Bookings to view the saved reservation, enter sample passport details, or test
a cancellation. README.md includes the complete two-passenger walkthrough
and instructions for setting up a local administrator account.

Administrator login for a fresh local Docker demo
  Email:    admin@example.test
  Password: ReSkyAdmin2026!

Choose Login, sign in with the credentials above, then select Flight
Administration. The first startup creates this account automatically.
For an existing database, follow "Set up a separate administrator manually"
in README.md. For traveler tests, register using a different email.

For unit tests, the frontend build, and isolated MySQL integration tests, follow
"Run automated tests" in README.md. Those commands require local Node.js 22.12+
and Docker Desktop. The application itself can be run using Docker alone.

Stop the app with Ctrl+C. Restart with the same command to keep the existing
database. See README.md if port 8080 is in use or you need to migrate an
existing database. Keep the Docker volume when upgrading.

Repository: https://github.com/lyakba/CSE316_FinalProject
