-- Apply as the migration administrator after 001-003, with resky selected.
-- Confirmed records stay in resky; temporary holds use a second schema on
-- the SAME MySQL server so a single InnoDB transaction covers both schemas.
USE resky;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  display_name VARCHAR(100) NOT NULL,
  password_hash VARCHAR(512) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'traveler',
  CHECK (role IN ('traveler', 'admin', 'agent'))
) ENGINE=InnoDB;

CREATE DATABASE IF NOT EXISTS resky_holds
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS resky_holds.holds (
  id CHAR(36) PRIMARY KEY,
  owner_id BIGINT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  flight_id BIGINT UNSIGNED NOT NULL,
  seat_number VARCHAR(4) NOT NULL,
  quoted_fare_krw INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'active',
  request_key VARCHAR(100) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  UNIQUE KEY owner_request (owner_id, request_key),
  KEY expiry (status, expires_at),
  FOREIGN KEY (owner_id) REFERENCES resky.users(id),
  FOREIGN KEY (flight_id, seat_number)
    REFERENCES resky.flight_seats(flight_id, seat_number),
  CHECK (status IN ('active', 'released', 'confirmed'))
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
  id CHAR(36) PRIMARY KEY,
  reference VARCHAR(40) NOT NULL UNIQUE,
  owner_id BIGINT UNSIGNED NOT NULL,
  hold_id CHAR(36) NOT NULL UNIQUE,
  purchase_key VARCHAR(100) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  contact_email VARCHAR(254) NOT NULL,
  total_paid_krw INT UNSIGNED NOT NULL,
  purchased_at DATETIME(3) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'confirmed',
  UNIQUE KEY owner_purchase (owner_id, purchase_key),
  FOREIGN KEY (owner_id) REFERENCES users(id),
  CHECK (status IN ('confirmed', 'cancelled'))
) ENGINE=InnoDB;

-- A row is one purchased passenger/flight assignment. Original fare is
-- immutable so later refunds never depend on the current flight fare.
CREATE TABLE IF NOT EXISTS booking_items (
  id CHAR(36) PRIMARY KEY,
  booking_id CHAR(36) NOT NULL,
  flight_id BIGINT UNSIGNED NOT NULL,
  seat_number VARCHAR(4) NOT NULL,
  passenger_name VARCHAR(100) NOT NULL,
  purchase_fare_krw INT UNSIGNED NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'confirmed',
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (flight_id, seat_number)
    REFERENCES flight_seats(flight_id, seat_number),
  CHECK (status IN ('confirmed', 'cancelled'))
) ENGINE=InnoDB;

-- One claim row per seat: this primary key is the final uniqueness guard.
-- Every writer also locks the stable flight_seats row before changing claims.
CREATE TABLE IF NOT EXISTS seat_claims (
  flight_id BIGINT UNSIGNED NOT NULL,
  seat_number VARCHAR(4) NOT NULL,
  hold_id CHAR(36) NULL,
  booking_item_id CHAR(36) NULL,
  expires_at DATETIME(3) NULL,
  PRIMARY KEY (flight_id, seat_number),
  UNIQUE KEY booked_item (booking_item_id),
  KEY held_seats (hold_id),
  FOREIGN KEY (flight_id, seat_number)
    REFERENCES flight_seats(flight_id, seat_number),
  FOREIGN KEY (booking_item_id) REFERENCES booking_items(id),
  CHECK (
    (hold_id IS NOT NULL AND booking_item_id IS NULL AND expires_at IS NOT NULL)
    OR (hold_id IS NULL AND booking_item_id IS NOT NULL AND expires_at IS NULL)
  )
) ENGINE=InnoDB;

-- Existing local app account. No root access is granted to the API.
GRANT SELECT, INSERT, UPDATE, DELETE ON resky_holds.* TO 'resky_app'@'%';
