import assert from 'node:assert/strict';
import test from 'node:test';
import { cancelAdminFlight, createAdminPreview, flightHistory, seatInventory, validateFlight } from './flightAdministration.js';

const now = Date.parse('2026-12-12T10:00:00+09:00');

test('creates 180 distinct seat labels and finds occupied seats from confirmed assignments', () => {
  const { bookings } = createAdminPreview(now);
  const seats = seatInventory(flightHistory(bookings, 'RS101'));
  assert.equal(seats.length, 180);
  assert.equal(new Set(seats.map(seat => seat.number)).size, 180);
  assert.deepEqual(seats.filter(seat => seat.occupied).map(seat => seat.number), ['2A', '2B', '3A']);
});

test('requires a valid future flight, strictly later arrival, supported aircraft, and positive fare', () => {
  const { flights: [flight] } = createAdminPreview(now);
  assert.deepEqual(validateFlight(flight, 'create', now), {});
  assert.equal(Object.keys(validateFlight({}, 'create', now)).length, 7);
  assert.deepEqual(Object.keys(validateFlight({ ...flight, to: flight.from,
    arrival: flight.departure, aircraft: 'Unsupported', fare: 0 }, 'create', now)),
  ['to', 'arrival', 'aircraft', 'fare']);
});

test('administrator cancellation releases only affected seats and refunds the purchase-time fare once', () => {
  const state = createAdminPreview(now);
  state.flights[0].fare = 250000;
  const departureDay = Date.parse('2026-12-19T07:00:00+09:00');
  const result = cancelAdminFlight(state, 'RS101', departureDay);
  assert.equal(result.flights[0].status, 'Cancelled');
  assert.equal(result.bookings[0].status, 'Partially Cancelled');
  assert.equal(result.bookings[0].refundTotal, 400000);
  assert.equal(result.bookings[1].refundTotal, 200000);
  assert.equal(result.bookings[0].originalTotal, 760000);
  assert.equal(seatInventory(flightHistory(result.bookings, 'RS101')).filter(seat => seat.occupied).length, 0);
  assert.equal(seatInventory(flightHistory(result.bookings, 'RS301')).filter(seat => seat.occupied).length, 2);
  assert.deepEqual(cancelAdminFlight(result, 'RS101', departureDay), result);
});
