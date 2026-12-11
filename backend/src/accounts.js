import { BookingError } from './booking-service.js';
import { hashPassword, verifyPassword } from './auth.js';

export function validateAccount(input) {
  const { email, displayName, password } = input || {};
  if (typeof email !== 'string' || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof displayName !== 'string' || !displayName.trim() ||
      displayName.trim().length > 100 || /[\u0000-\u001f\u007f]/.test(displayName) ||
      typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new BookingError(400, 'INVALID_REGISTRATION',
      'Supply a valid email, a name of 1-100 characters and a password of 12-128 characters.');
  }
  return { email: email.trim().toLowerCase(), displayName: displayName.trim(), password };
}

// No request can select an administrative role. Account creation always creates
// travelers, and the public response never contains the password hash.
export async function createTravelerAccount(pool, input) {
  const account = validateAccount(input);
  const passwordHash = await hashPassword(account.password);
  try {
    const [result] = await pool.execute(
      `INSERT INTO users (email, display_name, password_hash, role) VALUES (?, ?, ?, 'traveler')`,
      [account.email, account.displayName, passwordHash]);
    return { id: String(result.insertId), email: account.email, displayName: account.displayName, role: 'traveler' };
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw new BookingError(409, 'EMAIL_IN_USE', 'An account already exists for this email. Sign in instead.');
    }
    throw error;
  }
}

// Explicit development/test provisioning only. Re-running preserves account ID,
// password and all linked bookings; a mismatched password never resets an account.
export async function ensureTestAccount(pool, input) {
  const account = validateAccount(input);
  try { return await createTravelerAccount(pool, account); }
  catch (error) {
    if (error.code !== 'EMAIL_IN_USE') throw error;
    const [[existing]] = await pool.execute('SELECT * FROM users WHERE email = ?', [account.email]);
    if (existing.role !== 'traveler' || !await verifyPassword(account.password, existing.password_hash)) {
      throw new BookingError(409, 'TEST_ACCOUNT_EXISTS',
        'This email already has a different account/password. Nothing was changed.');
    }
    return { id: String(existing.id), email: existing.email, displayName: existing.display_name, role: existing.role };
  }
}
