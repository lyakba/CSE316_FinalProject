import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { BookingError } from './booking-service.js';

const scrypt = promisify(scryptCallback);
const digest = value => createHash('sha256').update(value).digest('hex');
const COOKIE = 'resky_session';
const lifetimeMs = 8 * 60 * 60 * 1000;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password, encoded) {
  const [, salt, stored] = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(encoded || '') || [];
  const computed = await scrypt(password, salt || '00000000000000000000000000000000', 64);
  const expected = Buffer.from(stored || '00'.repeat(64), 'hex');
  return Boolean(salt) && timingSafeEqual(computed, expected);
}

export function createAuth(pool, options = {}) {
  const allowedOrigins = new Set(options.allowedOrigins || [
    'http://localhost:8080', 'http://127.0.0.1:8080',
    'http://localhost:5173', 'http://127.0.0.1:5173',
    'http://localhost:3000', 'http://127.0.0.1:3000',
  ]);
  const secure = options.secureCookies ?? process.env.NODE_ENV === 'production';
  const cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/api', maxAge: lifetimeMs };

  function sessionCookie(req) {
    const value = (req.headers.cookie || '').split(';').map(s => s.trim())
      .find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
    return /^[a-f0-9]{64}$/.test(value || '') ? value : null;
  }

  async function load(req, res, next) {
    try {
      const token = sessionCookie(req);
      req.auth = null;
      if (token) {
        const [[row]] = await pool.execute(
          `SELECT s.token_hash, s.csrf_token, s.user_id, u.email, u.display_name, u.role
           FROM auth_sessions s LEFT JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)`, [digest(token)]);
        if (row) req.auth = row;
      }
      next();
    } catch (error) { next(error); }
  }

  function user(row) {
    return row?.user_id ? { id: String(row.user_id), email: row.email, displayName: row.display_name, role: row.role } : null;
  }

  async function issue(res, userId = null, oldHash = null) {
    const token = randomBytes(32).toString('hex');
    const csrfToken = randomBytes(32).toString('hex');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      if (oldHash) await connection.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [oldHash]);
      await connection.execute(
        'INSERT INTO auth_sessions (token_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3) + INTERVAL 8 HOUR)',
        [digest(token), userId, csrfToken]);
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
    res.cookie(COOKIE, token, cookieOptions);
    return csrfToken;
  }

  function requireUser(req, res, next) {
    if (!req.auth?.user_id) return next(new BookingError(401, 'AUTH_REQUIRED', 'Sign in first.'));
    next();
  }

  function requireCsrf(req, res, next) {
    const supplied = req.get('X-CSRF-Token');
    if (!allowedOrigins.has(req.get('Origin')) || typeof supplied !== 'string' ||
        !req.auth || !/^[a-f0-9]{64}$/.test(supplied) ||
        !timingSafeEqual(Buffer.from(supplied), Buffer.from(req.auth.csrf_token))) {
      return next(new BookingError(403, 'CSRF_INVALID', 'Refresh your session and retry from the application.'));
    }
    next();
  }

  async function session(req, res) {
    res.set('Cache-Control', 'no-store');
    const csrfToken = req.auth?.csrf_token || await issue(res);
    res.json({ user: user(req.auth), csrfToken });
  }

  async function limitAttempts(value, maximum = 10) {
    const bucket = digest(value);
    await pool.execute(
      `INSERT INTO login_attempts (bucket, attempts, reset_at) VALUES (?, 1, UTC_TIMESTAMP(3) + INTERVAL 15 MINUTE)
       ON DUPLICATE KEY UPDATE
        attempts = IF(reset_at <= UTC_TIMESTAMP(3), 1, attempts + 1),
        reset_at = IF(reset_at <= UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) + INTERVAL 15 MINUTE, reset_at)`, [bucket]);
    const [[limit]] = await pool.execute('SELECT attempts FROM login_attempts WHERE bucket = ?', [bucket]);
    return limit.attempts > maximum;
  }

  async function registrationLimit(req, res, next) {
    try {
      if (await limitAttempts('registration:' + req.ip)) {
        throw new BookingError(429, 'REGISTRATION_RATE_LIMITED', 'Try again after 15 minutes.');
      }
      next();
    } catch (error) { next(error); }
  }

  async function login(req, res) {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || email.length > 254 ||
        typeof password !== 'string' || password.length < 1 || password.length > 128) {
      throw new BookingError(400, 'INVALID_LOGIN', 'Supply an email and password.');
    }
    const normalized = email.trim().toLowerCase();
    // Fixed per-account window survives backend restarts. Never log credentials.
    if (await limitAttempts('login:' + normalized)) {
      throw new BookingError(429, 'LOGIN_RATE_LIMITED', 'Try again after 15 minutes.');
    }
    const [[account]] = await pool.execute('SELECT * FROM users WHERE email = ?', [normalized]);
    if (!await verifyPassword(password, account?.password_hash)) {
      throw new BookingError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    const csrfToken = await issue(res, account.id, req.auth.token_hash);
    res.set('Cache-Control', 'no-store').json({
      user: { id: String(account.id), email: account.email, displayName: account.display_name, role: account.role }, csrfToken,
    });
  }

  async function logout(req, res) {
    await pool.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [req.auth.token_hash]);
    res.clearCookie(COOKIE, { httpOnly: true, secure, sameSite: 'lax', path: '/api' });
    res.status(204).end();
  }

  return { load, requireUser, requireCsrf, registrationLimit, session, login, logout };
}
