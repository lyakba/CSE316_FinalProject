export function quoteSegmentCancellation(segment, now) {
  const passengers = segment.passengers.filter(passenger => passenger.status === 'Confirmed');
  if (passengers.length === 0) return null;

  // Use midnight at the departure airport, even if the traveler is in another time zone.
  const midnight = segment.flight.departureAt.replace(
    /T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?=Z|[+-])/,
    'T00:00:00',
  );
  if (!(now < Date.parse(midnight))) return null;

  return { passengers, refund: segment.purchaseFare * passengers.length };
}

function cancelActivePassengers(segment) {
  return {
    ...segment,
    passengers: segment.passengers.map(passenger => passenger.status === 'Confirmed'
      ? { ...passenger, status: 'Cancelled' }
      : passenger),
  };
}

export function quoteWholeBookingCancellation(booking, now) {
  const portions = booking.segments.map(segment => ({
    segment,
    passengers: segment.passengers.filter(passenger => passenger.status === 'Confirmed'),
  })).filter(portion => portion.passengers.length > 0);
  if (portions.length === 0) return null;

  let refund = 0;
  for (const { segment } of portions) {
    const quote = quoteSegmentCancellation(segment, now);
    if (!quote) return { portions, blockedFlight: segment.flight.number };
    refund += quote.refund;
  }
  return { portions, refund };
}

export function cancelWholeBooking(booking, now) {
  // Check every active flight before changing any passenger or refund amount.
  const quote = quoteWholeBookingCancellation(booking, now);
  if (!quote || quote.blockedFlight) return booking;

  return {
    ...booking,
    segments: booking.segments.map(cancelActivePassengers),
    status: 'Cancelled',
    refundTotal: booking.refundTotal + quote.refund,
  };
}

export function cancelBookingSegment(booking, flightId, now) {
  const selected = booking.segments.find(segment => segment.flight.id === flightId);
  if (!selected || !quoteSegmentCancellation(selected, now)) return booking;
  return cancelFlightPassengerPortions(booking, flightId);
}

export function cancelFlightPassengerPortions(booking, flightId) {
  const selected = booking.segments.find(segment => segment.flight.id === flightId);
  if (!selected) return booking;
  const affectedCount = selected.passengers.filter(passenger => passenger.status === 'Confirmed').length;
  if (!affectedCount) return booking;

  const segments = booking.segments.map(segment => segment === selected
    ? cancelActivePassengers(segment)
    : segment);
  const hasActivePassengers = segments.some(segment =>
    segment.passengers.some(passenger => passenger.status === 'Confirmed'));

  return {
    ...booking,
    segments,
    status: hasActivePassengers ? 'Partially Cancelled' : 'Cancelled',
    refundTotal: booking.refundTotal + selected.purchaseFare * affectedCount,
  };
}
