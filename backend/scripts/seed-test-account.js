import { pool } from '../src/db.js';
import { ensureTestAccount } from '../src/accounts.js';

try {
  const account = await ensureTestAccount(pool, {
    email: process.env.TEST_ACCOUNT_EMAIL,
    displayName: process.env.TEST_ACCOUNT_NAME || 'Login Test Traveler',
    password: process.env.TEST_ACCOUNT_PASSWORD,
  });
  console.log(`Existing-account login fixture is ready (user ID ${account.id}).`);
} catch (error) {
  console.error(error.code || error.name, error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
