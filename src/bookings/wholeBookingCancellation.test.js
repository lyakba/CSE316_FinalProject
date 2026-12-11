import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cancelBookingSegment, cancelWholeBooking, quoteWholeBookingCancellation,
} from './segmentCancellation.js';

const outboundCutoff = Date.parse('2026-12-17T00:00:00+09:00');

function segment(number, date, purchaseFare) {
  return {
    flight: { id: number, number, departureAt: date + 'T10:00:00+09:00' },
    purchaseFare,
    passengers: ['2A', '2B'].map(seat => ({ seat, status: 'Confirmed' })),
  };
}

const booking = {
  status: 'Confirmed',
  originalTotal: 760000,
  refundTotal: 0,
  segments: [segment('RS101', '2026-12-17', 200000), segment('RS301', '2026-12-20', 180000)],
};

test('cancels both flights and refunds the original total once', () => {
  const cancelled = cancelWholeBooking(booking, outboundCutoff - 1);
  assert.equal(cancelled.status, 'Cancelled');
  assert.equal(cancelled.originalTotal, 760000);
  assert.equal(cancelled.refundTotal, 760000);
  assert.deepEqual(cancelled.segments.flatMap(s => s.passengers.map(p => p.status)),
    ['Cancelled', 'Cancelled', 'Cancelled', 'Cancelled']);
  assert.equal(cancelWholeBooking(cancelled, outboundCutoff - 1), cancelled);
});

test('one expired flight blocks the entire request at local midnight', () => {
  const quote = quoteWholeBookingCancellation(booking, outboundCutoff);
  assert.equal(quote.blockedFlight, 'RS101');
  assert.equal(quote.refund, undefined);
  assert.equal(cancelWholeBooking(booking, outboundCutoff), booking);
});

test('an already cancelled outbound does not block or add to the new refund', () => {
  const partial = cancelBookingSegment(booking, 'RS101', outboundCutoff - 1);
  const quote = quoteWholeBookingCancellation(partial, outboundCutoff);
  assert.equal(quote.refund, 360000);
  assert.equal(cancelWholeBooking(partial, outboundCutoff).refundTotal, 760000);
});
