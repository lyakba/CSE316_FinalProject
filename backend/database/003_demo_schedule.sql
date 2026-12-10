-- Add a repeatable two-week demo schedule for the four supported airports.
-- Two additional aircraft use the same 180-seat 737-800 layout.
-- All times below are airport-local times for Korea and Japan (UTC+09:00).

INSERT INTO aircraft (registration, model, capacity)
SELECT seed.registration, 'Boeing 737-800', 180
FROM (
  SELECT 'RS-DEMO-02' AS registration
  UNION ALL SELECT 'RS-DEMO-03'
) AS seed
WHERE NOT EXISTS (
  SELECT 1 FROM aircraft AS existing
  WHERE existing.registration = seed.registration
);

-- Copy the existing 30-row ABC/DEF layout to each added aircraft.
INSERT INTO aircraft_seats (aircraft_id, seat_number, seat_row, seat_letter)
SELECT target.id, template.seat_number, template.seat_row, template.seat_letter
FROM aircraft AS target
JOIN aircraft AS source ON source.registration = 'RS-DEMO-01'
JOIN aircraft_seats AS template ON template.aircraft_id = source.id
WHERE target.registration IN ('RS-DEMO-02', 'RS-DEMO-03')
  AND NOT EXISTS (
    SELECT 1 FROM aircraft_seats AS existing
    WHERE existing.aircraft_id = target.id
      AND existing.seat_number = template.seat_number
  );

-- Each aircraft follows one continuous daily route, allowing turnaround time.
INSERT INTO flights (
  flight_number, aircraft_id, origin, destination,
  departure_at_utc, arrival_at_utc, fare_krw, status
)
SELECT
  CONCAT('RX', IF(aircraft.registration = 'RS-DEMO-02', '2', '3'), route.leg),
  aircraft.id,
  route.origin,
  route.destination,
  TIMESTAMP(DATE(UTC_TIMESTAMP() + INTERVAL 9 HOUR) + INTERVAL day_number.n DAY,
            route.departure_local) - INTERVAL 9 HOUR,
  TIMESTAMP(DATE(UTC_TIMESTAMP() + INTERVAL 9 HOUR) + INTERVAL day_number.n DAY,
            route.arrival_local) - INTERVAL 9 HOUR,
  route.fare_krw,
  'scheduled'
FROM aircraft
JOIN (
  SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
  UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8
  UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12
  UNION ALL SELECT 13 UNION ALL SELECT 14
) AS day_number
JOIN (
  SELECT 1 AS leg, 'ICN' AS origin, 'CJU' AS destination, '06:00:00' AS departure_local, '07:10:00' AS arrival_local, 75000 AS fare_krw
  UNION ALL SELECT 2, 'CJU', 'GMP', '08:00:00', '09:10:00', 65000
  UNION ALL SELECT 3, 'GMP', 'CJU', '10:00:00', '11:10:00', 70000
  UNION ALL SELECT 4, 'CJU', 'ICN', '12:00:00', '13:10:00', 80000
  UNION ALL SELECT 5, 'ICN', 'NRT', '14:00:00', '16:30:00', 200000
  UNION ALL SELECT 6, 'NRT', 'ICN', '17:00:00', '19:30:00', 180000
) AS route
WHERE aircraft.registration IN ('RS-DEMO-02', 'RS-DEMO-03')
  AND NOT EXISTS (
    SELECT 1 FROM flights AS existing
    WHERE existing.flight_number = CONCAT('RX', IF(aircraft.registration = 'RS-DEMO-02', '2', '3'), route.leg)
      AND existing.departure_at_utc =
        TIMESTAMP(DATE(UTC_TIMESTAMP() + INTERVAL 9 HOUR) + INTERVAL day_number.n DAY,
                  route.departure_local) - INTERVAL 9 HOUR
  );

-- These new flights begin with all 180 seats available.
INSERT INTO flight_seats (flight_id, aircraft_id, seat_number)
SELECT flight.id, flight.aircraft_id, seat.seat_number
FROM flights AS flight
JOIN aircraft AS aircraft ON aircraft.id = flight.aircraft_id
JOIN aircraft_seats AS seat ON seat.aircraft_id = aircraft.id
WHERE aircraft.registration IN ('RS-DEMO-02', 'RS-DEMO-03')
  AND NOT EXISTS (
    SELECT 1 FROM flight_seats AS existing
    WHERE existing.flight_id = flight.id
      AND existing.seat_number = seat.seat_number
  );
