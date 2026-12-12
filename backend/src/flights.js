import { Router } from 'express';

export function createFlightsRouter(pool) {
const flightsRouter = Router();

flightsRouter.get('/', async (req, res) => {
  const { origin, destination, departureDate, passengers } = req.query;

  function invalid(message, field) {
    return res.status(400).json({
      error: { code: 'INVALID_SEARCH', message, field },
    });
  }

  if (typeof origin !== 'string' || !/^[A-Z]{3}$/.test(origin)) {
    return invalid('Choose a valid departure airport.', 'origin');
  }

  if (
    typeof destination !== 'string' ||
    !/^(ALL|[A-Z]{3})$/.test(destination)
  ) {
    return invalid('Choose a valid destination.', 'destination');
  }

  if (origin === destination) {
    return invalid(
      'Departure and destination must be different.',
      'destination'
    );
  }

  if (
    typeof passengers !== 'string' ||
    !/^[1-9]$/.test(passengers)
  ) {
    return invalid('Passengers must be between 1 and 9.', 'passengers');
  }

  if (
    typeof departureDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(departureDate)
  ) {
    return invalid('Use a date in YYYY-MM-DD format.', 'departureDate');
  }

  const parsedDate = new Date(`${departureDate}T00:00:00Z`);

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== departureDate
  ) {
    return invalid('Choose a valid calendar date.', 'departureDate');
  }

  // All current demo airports use UTC+09:00.
  const today = new Date(Date.now() + 9 * 3600000)
    .toISOString()
    .slice(0, 10);

  if (departureDate < today) {
    return invalid('Departure date cannot be in the past.', 'departureDate');
  }

  try {
    const [airports] = await pool.execute(
      'SELECT code FROM airports WHERE code IN (?, ?)',
      [origin, destination]
    );

    const codes = new Set(airports.map((airport) => airport.code));

    if (!codes.has(origin)) {
      return invalid('Unknown departure airport.', 'origin');
    }

    if (destination !== 'ALL' && !codes.has(destination)) {
      return invalid('Unknown destination airport.', 'destination');
    }

    // Convert the local search day into a UTC interval.
    const start = Date.parse(`${departureDate}T00:00:00+09:00`);
    const sqlDate = (time) =>
      new Date(time).toISOString().slice(0, 19).replace('T', ' ');

    const [rows] = await pool.execute(
      `SELECT
         f.id,
         f.flight_number AS flightNumber,
         f.origin,
         f.destination,
         DATE_FORMAT(
           f.departure_at_utc + INTERVAL 9 HOUR,
           '%Y-%m-%dT%H:%i:%s+09:00'
         ) AS departureAt,
         DATE_FORMAT(
           f.arrival_at_utc + INTERVAL 9 HOUR,
           '%Y-%m-%dT%H:%i:%s+09:00'
         ) AS arrivalAt,
         o.time_zone AS originTimeZone,
         d.time_zone AS destinationTimeZone,
         TIMESTAMPDIFF(
           MINUTE, f.departure_at_utc, f.arrival_at_utc
         ) AS durationMinutes,
         a.model AS aircraft,
         a.capacity,
         f.fare_krw AS farePerPassenger,
         (
           SELECT COUNT(*)
           FROM flight_seats AS s
           WHERE s.flight_id = f.id
             AND NOT EXISTS (
               SELECT 1 FROM seat_claims AS c
               WHERE c.flight_id = s.flight_id AND c.seat_number = s.seat_number
                 AND (c.booking_item_id IS NOT NULL OR c.expires_at > UTC_TIMESTAMP(3))
             )
         ) AS availableSeats
       FROM flights AS f
       JOIN aircraft AS a ON a.id = f.aircraft_id
       JOIN airports AS o ON o.code = f.origin
       JOIN airports AS d ON d.code = f.destination
       WHERE f.origin = ?
         AND (? = 'ALL' OR f.destination = ?)
         AND f.departure_at_utc >= ?
         AND f.departure_at_utc < ?
         AND f.departure_at_utc > UTC_TIMESTAMP()
         AND f.status = 'scheduled'
       ORDER BY f.departure_at_utc, f.id`,
      [
        origin,
        destination,
        destination,
        sqlDate(start),
        sqlDate(start + 86400000),
      ]
    );

    res.json({
      flights: rows.map((flight) => ({
        ...flight,
        id: String(flight.id),
        availableSeats: Number(flight.availableSeats),
        currency: 'KRW',
        totalFare: flight.farePerPassenger * Number(passengers),
      })),
    });
  } catch (error) {
    console.error('Flight search failed:', error.code);

    res.status(503).json({
      error: {
        code: 'SEARCH_UNAVAILABLE',
        message: 'Flight search is temporarily unavailable.',
      },
    });
  }
});

return flightsRouter;
}
