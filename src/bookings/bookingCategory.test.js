import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingCategory } from './bookingCategory.js';

const now = Date.parse('2026-12-20T15:00:00+09:00');
const arrived = '2026-12-20T15:00:00+09:00';
const future = '2026-12-21T15:00:00+09:00';

function segment(arrivalAt, ...statuses) {
  return { flight: { arrivalAt }, passengers: statuses.map(status => ({ status })) };
}

test('a completed active flight stays in Past when the future return was cancelled', () => {
  assert.equal(bookingCategory({
    status: 'Partially Cancelled',
    segments: [segment(arrived, 'Confirmed'), segment(future, 'Cancelled')],
  }, now), 'Past');
});

test('a future flight with an active passenger belongs in Upcoming', () => {
  assert.equal(bookingCategory({
    status: 'Partially Cancelled',
    segments: [segment(arrived, 'Confirmed'), segment(future, 'Cancelled', 'Confirmed')],
  }, now), 'Upcoming');
});

test('a fully cancelled booking stays in Cancelled even before the flight arrives', () => {
  assert.equal(bookingCategory({
    status: 'Cancelled',
    segments: [segment(future, 'Cancelled')],
  }, now), 'Cancelled');
});

test('saved booking summaries use the last active arrival and cancellation status', () => {
  assert.equal(bookingCategory({ status: 'partially_cancelled', lastActiveArrivalAt: arrived }, now), 'Past');
  assert.equal(bookingCategory({ status: 'partially_cancelled', lastActiveArrivalAt: future }, now), 'Upcoming');
  assert.equal(bookingCategory({ status: 'cancelled', lastActiveArrivalAt: null }, now), 'Cancelled');
  assert.equal(bookingCategory({ status: 'confirmed' }, now), 'Upcoming');
});
