USE resky;
CREATE TABLE IF NOT EXISTS hold_action_keys (
  owner_id BIGINT UNSIGNED NOT NULL,
  request_key VARCHAR(100) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  kind VARCHAR(12) NOT NULL,
  PRIMARY KEY (owner_id, request_key),
  FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB;

INSERT IGNORE INTO hold_action_keys (owner_id, request_key, request_hash, kind)
SELECT owner_id, request_key, request_hash, 'legacy' FROM resky_holds.holds;
CREATE TABLE IF NOT EXISTS resky_holds.itinerary_holds (
  id CHAR(36) PRIMARY KEY,
  owner_id BIGINT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  request_json JSON NOT NULL,
  request_key VARCHAR(100) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'active',
  UNIQUE KEY owner_request (owner_id, request_key),
  FOREIGN KEY (owner_id) REFERENCES resky.users(id),
  CHECK (status IN ('active','released','confirmed'))
) ENGINE=InnoDB;

INSERT IGNORE INTO hold_action_keys (owner_id, request_key, request_hash, kind)
SELECT owner_id, request_key, request_hash, 'itinerary' FROM resky_holds.itinerary_holds;

CREATE TABLE IF NOT EXISTS resky_holds.itinerary_items (
  hold_id CHAR(36) NOT NULL,
  flight_id BIGINT UNSIGNED NOT NULL,
  passenger_id VARCHAR(40) NOT NULL,
  seat_number VARCHAR(4) NOT NULL,
  quoted_fare_krw INT UNSIGNED NOT NULL,
  PRIMARY KEY (hold_id, flight_id, passenger_id),
  UNIQUE KEY held_seat (hold_id, flight_id, seat_number),
  FOREIGN KEY (hold_id) REFERENCES resky_holds.itinerary_holds(id),
  FOREIGN KEY (flight_id, seat_number) REFERENCES resky.flight_seats(flight_id, seat_number)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS booking_item_passengers (
  item_id CHAR(36) PRIMARY KEY,
  booking_id CHAR(36) NOT NULL,
  flight_id BIGINT UNSIGNED NOT NULL,
  passenger_id VARCHAR(40) NOT NULL,
  UNIQUE KEY passenger_flight (booking_id, passenger_id, flight_id),
  FOREIGN KEY (item_id) REFERENCES booking_items(id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (flight_id) REFERENCES flights(id)
) ENGINE=InnoDB;
