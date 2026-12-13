import { quoteSegmentCancellation } from './segmentCancellation.js';

export function quotePassengerCancellation(booking, passengerIds, now) {
  const selectedIds = new Set(Array.isArray(passengerIds) ? passengerIds : [passengerIds]);
  if (selectedIds.size === 0) return null;

  const selectedPassengers = new Map();
  const portions = [];
  let refund = 0;

  for (const segment of booking.segments) {
    const passengers = segment.passengers.filter(person =>
      selectedIds.has(person.id) && person.status === 'Confirmed');
    if (!passengers.length) continue;

    // A single expired portion blocks the entire selected group.
    const quote = quoteSegmentCancellation({ ...segment, passengers }, now);
    if (!quote) return null;
    for (const passenger of passengers) selectedPassengers.set(passenger.id, passenger);
    portions.push({ segment, passengers });
    refund += quote.refund;
  }

  if (selectedPassengers.size !== selectedIds.size) return null;
  return { portions, refund, passengers: [...selectedPassengers.values()] };
}

export function cancelBookingPassengers(booking, passengerIds, reference, now) {
  const quote = quotePassengerCancellation(booking, passengerIds, now);
  if (!quote) return [booking];

  const selectedIds = new Set(quote.passengers.map(person => person.id));
  const segments = booking.segments.map(segment => ({
    ...segment,
    passengers: segment.passengers.filter(person =>
      !selectedIds.has(person.id) || person.status !== 'Confirmed'),
  }));
  const hasActivePassengers = segments.some(segment =>
    segment.passengers.some(person => person.status === 'Confirmed'));

  // Count this refund on the original purchase and retain the details on one linked split.
  const original = {
    ...booking,
    segments,
    status: hasActivePassengers ? 'Partially Cancelled' : 'Cancelled',
    refundTotal: booking.refundTotal + quote.refund,
  };
  const split = {
    reference,
    originalReference: booking.reference,
    status: 'Cancelled',
    refundTotal: quote.refund,
    segments: quote.portions.map(({ segment, passengers }) => ({
      ...segment,
      passengers: passengers.map(person => ({ ...person, status: 'Cancelled' })),
    })),
  };
  return [original, split];
}

// Keep the single-passenger entry point for existing callers.
export function cancelBookingPassenger(booking, passengerId, reference, now) {
  return cancelBookingPassengers(booking, [passengerId], reference, now);
}
