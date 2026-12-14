export const bookingCategories = ['Upcoming', 'Past', 'Cancelled'];

export function bookingCategory(booking, now) {
  if (booking.status.toLowerCase() === 'cancelled') return 'Cancelled';

  // Saved bookings include the latest arrival across confirmed seats.
  // The development preview still derives that timestamp from its flights.
  const lastActiveArrival = booking.segments
    ? Math.max(...booking.segments
      .filter(segment => segment.passengers.some(passenger => passenger.status === 'Confirmed'))
      .map(segment => Date.parse(segment.flight.arrivalAt)))
    : Date.parse(booking.lastActiveArrivalAt);

  return Number.isFinite(lastActiveArrival) && lastActiveArrival <= now ? 'Past' : 'Upcoming';
}
