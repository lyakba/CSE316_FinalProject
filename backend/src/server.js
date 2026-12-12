import { createApp } from './app.js';
import { createFlightsRouter } from './flights.js';
import { pool } from './db.js';

const port = Number(process.env.PORT || 3000);
const allowedOrigins = process.env.APP_ORIGINS?.split(',').map(origin => origin.trim());
const app = createApp(pool, { flightsRouter: createFlightsRouter(pool), allowedOrigins });
const server = app.listen(port, () => console.log(`ReSky API running at http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => { await pool.end(); process.exit(0); }));
}
