-- Additive migration: preserve flights, bookings, IDs, fares and hold history.
USE resky;
CREATE TABLE IF NOT EXISTS airport_countries (
  airport_code CHAR(3) PRIMARY KEY,
  country_code CHAR(2) NOT NULL,
  FOREIGN KEY (airport_code) REFERENCES airports(code)
) ENGINE=InnoDB;
INSERT IGNORE INTO airport_countries VALUES ('ICN','KR'),('GMP','KR'),('CJU','KR'),('NRT','JP');

CREATE TABLE IF NOT EXISTS passenger_passports (
  booking_id CHAR(36) NOT NULL,
  passenger_id VARCHAR(40) NOT NULL,
  issuing_country CHAR(2) NOT NULL,
  passport_number VARCHAR(20) NOT NULL,
  expiration_date DATE NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (booking_id, passenger_id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB;

-- Tombstones let deletion preserve immutable historical hold references.
CREATE TABLE IF NOT EXISTS flight_deletions (
  flight_id BIGINT UNSIGNED PRIMARY KEY,
  deleted_at DATETIME(3) NOT NULL,
  FOREIGN KEY (flight_id) REFERENCES flights(id)
) ENGINE=InnoDB;
