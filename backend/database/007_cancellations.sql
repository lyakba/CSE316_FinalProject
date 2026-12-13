USE resky;
CREATE TABLE IF NOT EXISTS booking_cancellations (
  id CHAR(36) PRIMARY KEY,
  booking_id CHAR(36) NOT NULL,
  request_key VARCHAR(100) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  response_json JSON NOT NULL,
  UNIQUE KEY booking_request (booking_id, request_key),
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB;

-- The primary key makes a second refund for the same purchased item impossible.
CREATE TABLE IF NOT EXISTS booking_refunds (
  item_id CHAR(36) PRIMARY KEY,
  cancellation_id CHAR(36) NOT NULL,
  amount_krw INT UNSIGNED NOT NULL,
  FOREIGN KEY (item_id) REFERENCES booking_items(id),
  FOREIGN KEY (cancellation_id) REFERENCES booking_cancellations(id)
) ENGINE=InnoDB;

-- Linked cancelled references are views of the original purchased items, not
-- new purchases: no duplicate charge or seat claim is created by a split.
CREATE TABLE IF NOT EXISTS cancelled_references (
  reference VARCHAR(40) PRIMARY KEY,
  booking_id CHAR(36) NOT NULL,
  cancellation_id CHAR(36) NOT NULL UNIQUE,
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (cancellation_id) REFERENCES booking_cancellations(id)
) ENGINE=InnoDB;
