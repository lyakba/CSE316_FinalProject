-- Local grading fixture for a fresh full-stack Docker database.
-- Replaying the seed must never promote or reset an existing account.
USE resky;

INSERT INTO users (email, display_name, password_hash, role)
SELECT 'admin@example.test', 'Demo Admin',
       'scrypt:f8fd2d88152c63119b9eaa7f67b50eda:032f0acff1a4d92e9568852639b8b9826d8f5fb1baf4fdb2ddd5fd55e4fbd1019b9645a384dea1ea0868222bbaf58636701ee360d54f18fdc3e8098c47e8e622',
       'admin'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'admin@example.test');
