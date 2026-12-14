import { getSession } from '../auth/authApi.js';

export async function bookingRequest(path, { method = 'GET', body, key, signal } = {}) {
  const headers = {};
  if (method !== 'GET') {
    const session = await getSession(signal);
    if (!session.user) {
      throw Object.assign(new Error('Your session has expired. Log in again.'), { code: 'AUTH_REQUIRED' });
    }
    if (!session.csrfToken) throw new Error('Could not verify the current session.');
    headers['X-CSRF-Token'] = session.csrfToken;
    if (body) headers['Content-Type'] = 'application/json';
    if (key) headers['Idempotency-Key'] = key;
  }
  const response = await fetch('/api/' + path, {
    method, headers, signal, credentials: 'same-origin', cache: 'no-store',
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.error?.message || 'The booking service is temporarily unavailable.'), {
      code: data.error?.code,
    });
  }
  return data;
}

export const fetchSeats = (flightId, signal) =>
  bookingRequest('flights/' + encodeURIComponent(flightId) + '/seats', { signal });

export const holdItinerary = (itinerary, key, signal) =>
  bookingRequest('holds', { method: 'POST', body: itinerary, key, signal });

export const releaseHold = (holdId, signal) =>
  bookingRequest('holds/' + encodeURIComponent(holdId), { method: 'DELETE', signal });

export const purchaseBooking = (body, key, signal) =>
  bookingRequest('bookings', { method: 'POST', body, key, signal });

export const fetchBookings = signal => bookingRequest('bookings', { signal });

export const fetchBooking = (reference, signal) =>
  bookingRequest('bookings/' + encodeURIComponent(reference), { signal });

export const cancelReservation = (reference, body, key, signal) =>
  bookingRequest('bookings/' + encodeURIComponent(reference) + '/cancellations', {
    method: 'POST', body, key, signal,
  });
