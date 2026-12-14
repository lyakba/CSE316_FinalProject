import express from 'express';
import { createAuth } from './auth.js';
import { BookingError, createBookingService } from './booking-service.js';
import { createTravelerAccount } from './accounts.js';
import { databaseReadiness } from './readiness.js';
import { createPassportService } from './passports.js';
import { createFlightAdminService } from './flight-admin.js';

export function createApp(pool, { flightsRouter, allowedOrigins, secureCookies } = {}) {
  const app = express();
  const auth = createAuth(pool, { allowedOrigins, secureCookies });
  const service = createBookingService(pool);
  const passports = createPassportService(pool);
  const admin = createFlightAdminService(pool);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  // Readiness must still be actionable when auth_sessions is missing, even
  // when the browser sends an old session cookie after an application upgrade.
  app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'ReSky API' }));
  app.get('/api/health/db', async (req, res) => {
    const readiness = await databaseReadiness(pool);
    res.set('Cache-Control', 'no-store').status(readiness.status).json(readiness.body);
  });
  app.use('/api', auth.load);
  app.use('/api/auth', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/api/auth/session', auth.session);
  app.post('/api/auth/register', auth.requireCsrf, auth.registrationLimit, async (req, res) => {
    res.status(201).json({ user: await createTravelerAccount(pool, req.body) });
  });
  app.post('/api/auth/login', auth.requireCsrf, auth.login);
  app.post('/api/auth/logout', auth.requireUser, auth.requireCsrf, auth.logout);
  app.use('/api/admin', auth.requireUser, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.auth.role !== 'admin') return next(new BookingError(403, 'ADMIN_REQUIRED', 'Administrator access required.'));
    next();
  });
  app.get('/api/admin/flights', async (req, res) => res.json(await admin.list(req.query)));
  app.get('/api/admin/flights/:flightId', async (req, res) => res.json(await admin.get(req.params.flightId)));
  app.post('/api/admin/flights', auth.requireCsrf, async (req, res) => res.status(201).json(await admin.create(req.body)));
  app.patch('/api/admin/flights/:flightId', auth.requireCsrf, async (req, res) => res.json(await admin.edit(req.params.flightId, req.body)));
  app.delete('/api/admin/flights/:flightId', auth.requireCsrf, async (req, res) => res.json(await admin.delete(req.params.flightId)));
  app.post('/api/admin/flights/:flightId/cancellations', auth.requireCsrf, async (req, res) =>
    res.json(await admin.cancel(req.params.flightId)),
  );
  if (flightsRouter) app.use('/api/flights', flightsRouter);
  app.get('/api/flights/:flightId/seats', async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await service.seats(req.params.flightId, req.auth?.user_id || null));
  });
  app.use(['/api/holds', '/api/bookings'], auth.requireUser, (req, res, next) => {
    res.set('Cache-Control', 'no-store'); next();
  });
  app.post('/api/holds', auth.requireCsrf, async (req, res) => {
    res.status(201).json(await service.hold(req.auth.user_id, req.body, req.get('Idempotency-Key')));
  });
  app.get('/api/holds/:holdId', async (req, res) => {
    res.json(await service.getHold(req.auth.user_id, req.params.holdId));
  });
  app.delete('/api/holds/:holdId', auth.requireCsrf, async (req, res) => {
    res.json(await service.release(req.auth.user_id, req.params.holdId));
  });
  app.post('/api/bookings', auth.requireCsrf, async (req, res) => {
    res.status(201).json(await service.confirm(req.auth.user_id, req.body, req.get('Idempotency-Key')));
  });
  app.post('/api/bookings/:reference/cancellations', auth.requireCsrf, async (req, res) => {
    res.json(await service.cancel(req.auth.user_id, req.params.reference, req.body, req.get('Idempotency-Key')));
  });
  app.get('/api/bookings/:reference/passports', async (req, res) => res.json(await passports.get(req.auth.user_id, req.params.reference)));
  app.put('/api/bookings/:reference/passengers/:passengerId/passport', auth.requireCsrf, async (req, res) => {
    res.json(await passports.save(req.auth.user_id, req.params.reference, req.params.passengerId, req.body));
  });
  app.get('/api/bookings', async (req, res) => res.json(await service.list(req.auth.user_id)));
  app.get('/api/bookings/:reference', async (req, res) => res.json(await service.detail(req.auth.user_id, req.params.reference)));
  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } }));
  app.use((error, req, res, next) => {
    if (error instanceof BookingError) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Supply valid JSON.' } });
    console.error('API request failed:', error.code || error.name);
    res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable.' } });
  });
  return app;
}
