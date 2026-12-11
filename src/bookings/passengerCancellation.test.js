import assert from 'node:assert/strict';
import test from 'node:test';
import { cancelBookingSegment } from './segmentCancellation.js';
import { cancelBookingPassenger, cancelBookingPassengers, quotePassengerCancellation } from './passengerCancellation.js';

const now = Date.parse('2026-12-16T12:00:00+09:00');

function flightSegment(id, date, purchaseFare) {
  return {
    flight: { id, departureAt: date + 'T10:00:00+09:00' },
    purchaseFare,
    passengers: [
      { id: '1', name: 'Min Kim', seat: '2A', status: 'Confirmed' },
      { id: '2', name: 'Min Kim', seat: '2B', status: 'Confirmed' },
    ],
  };
}

const booked = {
  reference: 'DEMO-ORIGINAL',
  originalTotal: 760000,
  refundTotal: 0,
  status: 'Confirmed',
  segments: [flightSegment(101, '2026-12-17', 200000), flightSegment(301, '2026-12-20', 180000)],
};

test('cancels one passenger by ID and records the refund on a linked split', () => {
  const [original, split] = cancelBookingPassenger(booked, '1', 'DEMO-SPLIT', now);
  assert.equal(original.originalTotal, 760000);
  assert.equal(original.refundTotal, 380000);
  assert.equal(original.status, 'Partially Cancelled');
  assert.deepEqual(original.segments.map(s => s.passengers.map(p => [p.seat, p.status])), [
    [['2B', 'Confirmed']], [['2B', 'Confirmed']],
  ]);
  assert.equal(split.originalReference, booked.reference);
  assert.equal(split.reference, 'DEMO-SPLIT');
  assert.equal(split.originalTotal, undefined);
  assert.deepEqual(split.segments.map(s => s.passengers.map(p => [p.seat, p.status])), [
    [['2A', 'Cancelled']], [['2A', 'Cancelled']],
  ]);
  assert.deepEqual(cancelBookingPassenger(original, '1', 'DEMO-REPEAT', now), [original]);
});

test('only refunds the remaining return when the outbound was already cancelled', () => {
  const partial = cancelBookingSegment(booked, 101, now);
  const [original, split] = cancelBookingPassenger(partial, '1', 'DEMO-SPLIT', now);
  assert.equal(split.refundTotal, 180000);
  assert.deepEqual(split.segments.map(segment => segment.flight.id), [301]);
  assert.equal(original.refundTotal, 580000);
  assert.equal(original.originalTotal - original.refundTotal, 180000);
});

test('rejects the whole passenger cancellation if one active segment passed its cutoff', () => {
  const cutoff = Date.parse('2026-12-17T00:00:00+09:00');
  assert.equal(quotePassengerCancellation(booked, '1', cutoff), null);
  assert.deepEqual(cancelBookingPassenger(booked, '1', 'DEMO-SPLIT', cutoff), [booked]);
});

test('cancels two selected passengers together and leaves the third passenger’s seats confirmed', () => {
  const traveler = { id: '3', name: 'Jun Lee', seat: '2C', status: 'Confirmed' };
  const booking = {
    ...booked,
    originalTotal: 1140000,
    segments: booked.segments.map(segment => ({ ...segment, passengers: [...segment.passengers, traveler] })),
  };
  const [original, split] = cancelBookingPassengers(booking, ['1', '2'], 'DEMO-GROUP-SPLIT', now);
  assert.equal(original.refundTotal, 760000);
  assert.equal(original.originalTotal - original.refundTotal, 380000);
  assert.deepEqual(original.segments.map(segment => segment.passengers), [[traveler], [traveler]]);
  assert.deepEqual(split.segments.map(segment => segment.passengers.map(person => person.seat)), [
    ['2A', '2B'], ['2A', '2B'],
  ]);
  assert.equal(split.originalReference, booking.reference);
  assert.deepEqual(cancelBookingPassengers(booking, ['1', 'unknown'], 'DEMO-INVALID', now), [booking]);
  assert.deepEqual(cancelBookingPassengers(original, ['1', '2'], 'DEMO-RETRY', now), [original]);
  assert.deepEqual(cancelBookingPassengers(booking, ['1', '2'], 'DEMO-EXPIRED',
    Date.parse('2026-12-17T00:00:00+09:00')), [booking]);
});
