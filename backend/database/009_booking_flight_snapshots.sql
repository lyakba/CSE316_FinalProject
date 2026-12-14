USE resky;

-- Preserve the purchased itinerary if a cancelled reservation's flight is edited.
CREATE TABLE IF NOT EXISTS booking_flight_snapshots (
  item_id CHAR(36) PRIMARY KEY,
  flight_number VARCHAR(12) NOT NULL,
  origin CHAR(3) NOT NULL,
  destination CHAR(3) NOT NULL,
  departure_at_utc DATETIME(3) NOT NULL,
  arrival_at_utc DATETIME(3) NOT NULL,
  FOREIGN KEY (item_id) REFERENCES booking_items(id)
) ENGINE=InnoDB;
