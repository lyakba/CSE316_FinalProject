import { quoteSegmentCancellation } from './segmentCancellation.js';

export function quotePassengerCancellation(booking, passengerId, now) {
  const portions = [];
  let refund = 0;

  for (const segment of booking.segments) {
    const passenger = segment.passengers.find(person =>
      person.id === passengerId && person.status === 'Confirmed');
    if (!passenger) continue;

    // The whole request must pass each active flight's deadline.
    const quote = quoteSegmentCancellation({ ...segment, passengers: [passenger] }, now);
    if (!quote) return null;
    portions.push({ segment, passengers: [passenger] });
    refund += quote.refund;
  }

  if (portions.length === 0) return null;
  return { portions, refund, name: portions[0].passengers[0].name };
}

export function cancelBookingPassenger(booking, passengerId, reference, now) {
  const quote = quotePassengerCancellation(booking, passengerId, now);
  if (!quote) return [booking];

  const segments = booking.segments.map(segment => ({
    ...segment,
    passengers: segment.passengers.filter(person =>
      person.id !== passengerId || person.status !== 'Confirmed'),
  }));
  const hasActivePassengers = segments.some(segment =>
    segment.passengers.some(person => person.status === 'Confirmed'));

  // Count this refund on the original purchase. The split records only the cancelled portions.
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
