export function bookingCategory(booking, now) {
  if (booking.status === 'Cancelled') return 'Cancelled';

  // Use the last flight that still has a confirmed passenger.
  const lastActiveArrival = Math.max(...booking.segments
    .filter(segment => segment.passengers.some(passenger => passenger.status !== 'Cancelled'))
    .map(segment => Date.parse(segment.flight.arrivalAt)));

  return lastActiveArrival <= now ? 'Past' : 'Upcoming';
}
