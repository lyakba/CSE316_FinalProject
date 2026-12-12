// Fetch one direction at a time, as documented by the backend search API.
export async function searchFlightLeg(criteria, signal) {
  const query = new URLSearchParams({
    origin: criteria.origin,
    destination: criteria.destination,
    departureDate: criteria.date,
    passengers: String(criteria.passengers),
  });

  const response = await fetch('/api/flights?' + query, { signal });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error?.message || 'Flight search is temporarily unavailable.');
  }
  if (!Array.isArray(data.flights)) {
    throw new Error('The server returned an invalid flight search response.');
  }

  // ALL is a search filter and cannot identify either airport on a returned flight.
  if (data.flights.some(flight => flight.origin === 'ALL' || flight.destination === 'ALL')) {
    throw new Error('Flight results are missing a specific airport. Try searching again.');
  }

  // Convert the server's names to the shape currently used by the React view.
  return data.flights.map((flight) => ({
    id: flight.id,
    number: flight.flightNumber,
    from: flight.origin,
    to: flight.destination,
    date: flight.departureAt.slice(0, 10),
    start: flight.departureAt.slice(11, 16),
    end: flight.arrivalAt.slice(11, 16),
    departureAt: flight.departureAt,
    arrivalAt: flight.arrivalAt,
    duration: flight.durationMinutes,
    aircraft: flight.aircraft,
    fare: Number(flight.farePerPassenger),
    seats: Number(flight.availableSeats),
  }));
}
