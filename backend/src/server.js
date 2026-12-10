import express from 'express';
import { flightsRouter } from './flights.js';
import { pool } from './db.js';

const app = express();
const port = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.use(express.json());
app.use('/api/flights', flightsRouter);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'ReSky API',
  });
});

app.get('/api/health/db', async (req, res) => {
  try {
    await pool.query('SELECT 1');

    res.json({
      status: 'ok',
      database: 'connected',
    });
  } catch (error) {
    console.error('Database connection failed:', error.code);

    res.status(503).json({
      status: 'error',
      database: 'unavailable',
    });
  }
});

app.listen(port, () => {
  console.log(`ReSky API running at http://localhost:${port}`);
});