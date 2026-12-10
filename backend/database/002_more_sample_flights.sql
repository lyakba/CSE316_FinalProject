-- ReSky additional fictional flights. All stored timestamps are UTC.
-- Apply AFTER 001_initial.sql, to the resky database.
-- Fixed local schedule: December 21-24, 2026 (UTC+09:00).
-- Adds 12 flights and 2,160 seats when run on the initial database.
-- Re-running skips existing flights and seat records; it never resets bookings.
-- Requires RS-DEMO-01 and its 180 aircraft_seats from the initial seed.
-- Run with the MySQL client and stop on any error; do not use --force.
USE resky;
START TRANSACTION;

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS302', a.id, 'NRT', 'ICN',
       '2026-12-21 00:00:00', '2026-12-21 02:30:00', 190000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS302'
      AND existing.departure_at_utc = '2026-12-21 00:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS201', a.id, 'ICN', 'CJU',
       '2026-12-21 04:00:00', '2026-12-21 05:10:00', 75000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS201'
      AND existing.departure_at_utc = '2026-12-21 04:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS202', a.id, 'CJU', 'GMP',
       '2026-12-21 07:00:00', '2026-12-21 08:10:00', 65000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS202'
      AND existing.departure_at_utc = '2026-12-21 07:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS203', a.id, 'GMP', 'CJU',
       '2026-12-22 00:00:00', '2026-12-22 01:10:00', 70000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS203'
      AND existing.departure_at_utc = '2026-12-22 00:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS204', a.id, 'CJU', 'ICN',
       '2026-12-22 03:00:00', '2026-12-22 04:10:00', 80000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS204'
      AND existing.departure_at_utc = '2026-12-22 03:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS105', a.id, 'ICN', 'NRT',
       '2026-12-22 06:00:00', '2026-12-22 08:30:00', 210000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS105'
      AND existing.departure_at_utc = '2026-12-22 06:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS304', a.id, 'NRT', 'ICN',
       '2026-12-23 00:00:00', '2026-12-23 02:30:00', 195000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS304'
      AND existing.departure_at_utc = '2026-12-23 00:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS205', a.id, 'ICN', 'CJU',
       '2026-12-23 04:00:00', '2026-12-23 05:10:00', 85000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS205'
      AND existing.departure_at_utc = '2026-12-23 04:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS206', a.id, 'CJU', 'GMP',
       '2026-12-23 07:00:00', '2026-12-23 08:10:00', 75000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS206'
      AND existing.departure_at_utc = '2026-12-23 07:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS207', a.id, 'GMP', 'CJU',
       '2026-12-24 00:00:00', '2026-12-24 01:10:00', 90000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS207'
      AND existing.departure_at_utc = '2026-12-24 00:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS208', a.id, 'CJU', 'ICN',
       '2026-12-24 03:00:00', '2026-12-24 04:10:00', 95000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS208'
      AND existing.departure_at_utc = '2026-12-24 03:00:00'
  );

INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw
)
SELECT 'RS107', a.id, 'ICN', 'NRT',
       '2026-12-24 06:00:00', '2026-12-24 08:30:00', 230000
FROM aircraft AS a
WHERE a.registration = 'RS-DEMO-01'
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = 'RS107'
      AND existing.departure_at_utc = '2026-12-24 06:00:00'
  );

INSERT INTO flight_seats (flight_id, aircraft_id, seat_number)
SELECT f.id, f.aircraft_id, s.seat_number
FROM flights AS f
JOIN aircraft AS a ON a.id = f.aircraft_id
JOIN aircraft_seats AS s ON s.aircraft_id = f.aircraft_id
WHERE a.registration = 'RS-DEMO-01'
  AND (
    (f.flight_number = 'RS302' AND f.departure_at_utc = '2026-12-21 00:00:00')
    OR (f.flight_number = 'RS201' AND f.departure_at_utc = '2026-12-21 04:00:00')
    OR (f.flight_number = 'RS202' AND f.departure_at_utc = '2026-12-21 07:00:00')
    OR (f.flight_number = 'RS203' AND f.departure_at_utc = '2026-12-22 00:00:00')
    OR (f.flight_number = 'RS204' AND f.departure_at_utc = '2026-12-22 03:00:00')
    OR (f.flight_number = 'RS105' AND f.departure_at_utc = '2026-12-22 06:00:00')
    OR (f.flight_number = 'RS304' AND f.departure_at_utc = '2026-12-23 00:00:00')
    OR (f.flight_number = 'RS205' AND f.departure_at_utc = '2026-12-23 04:00:00')
    OR (f.flight_number = 'RS206' AND f.departure_at_utc = '2026-12-23 07:00:00')
    OR (f.flight_number = 'RS207' AND f.departure_at_utc = '2026-12-24 00:00:00')
    OR (f.flight_number = 'RS208' AND f.departure_at_utc = '2026-12-24 03:00:00')
    OR (f.flight_number = 'RS107' AND f.departure_at_utc = '2026-12-24 06:00:00')
  )
  AND NOT EXISTS (
    SELECT 1 FROM flight_seats AS existing
    WHERE existing.flight_id = f.id
      AND existing.seat_number = s.seat_number
  );

COMMIT;

-- Expected on the initial database: 15 flights and 2,700 flight seats.
SELECT COUNT(*) AS flight_count FROM flights;
SELECT COUNT(*) AS flight_seat_count FROM flight_seats;

SELECT f.flight_number, f.origin, f.destination,
       f.departure_at_utc + INTERVAL 9 HOUR AS departure_local,
       f.arrival_at_utc + INTERVAL 9 HOUR AS arrival_local,
       f.fare_krw, COUNT(s.seat_number) AS inventory_seats
FROM flights AS f
LEFT JOIN flight_seats AS s ON s.flight_id = f.id
GROUP BY f.id
ORDER BY f.departure_at_utc;
