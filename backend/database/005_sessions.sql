USE resky;
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  csrf_token CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY session_expiry (expires_at),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS login_attempts (
  bucket CHAR(64) PRIMARY KEY,
  attempts INT UNSIGNED NOT NULL,
  reset_at DATETIME(3) NOT NULL
) ENGINE=InnoDB;
