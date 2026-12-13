import test from 'node:test';
import assert from 'node:assert/strict';
import { cancelBookingSegment, quoteSegmentCancellation } from './segmentCancellation.js';

function segment(id, departureAt, purchaseFare) {
  return {
    flight: { id, departureAt, fare: 999999 },
    purchaseFare,
    passengers: ['2A', '2B'].map(seat => ({ seat, status: 'Confirmed' })),
  };
}

const booking = {
  status: 'Confirmed',
  originalTotal: 760000,
  refundTotal: 0,
  segments: [
    segment(101, '2026-12-17T10:00:00+09:00', 200000),
    segment(301, '2026-12-20T13:00:00+09:00', 180000),
  ],
};
const beforeDepartureDay = Date.parse('2026-12-16T23:59:00+09:00');

test('only the selected segment changes and the purchase fare is refunded', () => {
  const updated = cancelBookingSegment(booking, 101, beforeDepartureDay);
  assert.equal(updated.status, 'Partially Cancelled');
  assert.equal(updated.originalTotal, 760000);
  assert.equal(updated.refundTotal, 400000);
  assert.equal(updated.segments[1], booking.segments[1]);
  assert.deepEqual(updated.segments[0].passengers, [
    { seat: '2A', status: 'Cancelled' },
    { seat: '2B', status: 'Cancelled' },
  ]);
  assert.equal(booking.segments[0].passengers[0].status, 'Confirmed');
});

test('the local midnight cutoff is evaluated separately for each flight', () => {
  const cutoff = Date.parse('2026-12-17T00:00:00+09:00');
  assert.ok(quoteSegmentCancellation(booking.segments[0], cutoff - 1));
  assert.equal(cancelBookingSegment(booking, 101, cutoff), booking);
  assert.equal(cancelBookingSegment(booking, 301, cutoff).refundTotal, 360000);
});

test('repeating a cancellation does not refund again', () => {
  const partial = cancelBookingSegment(booking, 101, beforeDepartureDay);
  assert.equal(cancelBookingSegment(partial, 101, beforeDepartureDay), partial);
  const cancelled = cancelBookingSegment(partial, 301, beforeDepartureDay);
  assert.equal(cancelled.status, 'Cancelled');
  assert.equal(cancelled.refundTotal, cancelled.originalTotal);
});
