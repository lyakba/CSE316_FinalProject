import test from 'node:test';
import assert from 'node:assert/strict';
import { isReturnAfterArrival } from './itinerary.js';

const outbound = { arrivalAt: '2026-12-17T12:30:00+09:00' };

test('rejects a return before outbound arrival', () => {
  assert.equal(isReturnAfterArrival(outbound, {
    departureAt: '2026-12-17T12:00:00+09:00',
  }), false);
});

test('rejects a return at exactly the arrival time', () => {
  assert.equal(isReturnAfterArrival(outbound, {
    departureAt: '2026-12-17T12:30:00+09:00',
  }), false);
});

test('accepts a return after arrival', () => {
  assert.equal(isReturnAfterArrival(outbound, {
    departureAt: '2026-12-17T13:00:00+09:00',
  }), true);
});

test('compares instants using offsets rather than local clock text', () => {
  assert.equal(isReturnAfterArrival(outbound, {
    departureAt: '2026-12-17T04:00:00Z',
  }), true);
});

test('rejects missing or invalid timestamps', () => {
  assert.equal(isReturnAfterArrival(outbound, { departureAt: 'invalid' }), false);
});
