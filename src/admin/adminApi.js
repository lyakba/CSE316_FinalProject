import { bookingRequest } from '../checkout/bookingApi.js';
import { aircraftModel } from '../shared/aircraft.js';

const inventoryPath = 'admin/flights';
const pathFor = (id) => inventoryPath + '/' + encodeURIComponent(id);
const localTime = (value, timeZone) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(new Date(value))
    .replace(' ', 'T');

export async function listAdminFlights(signal) {
  const flights = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const page = await bookingRequest(inventoryPath + '?limit=' + limit + '&offset=' + offset, {
      signal,
    });
    flights.push(
      ...page.flights.map((flight) => ({
        id: flight.id,
        number: flight.flightNumber,
        from: flight.origin,
        to: flight.destination,
        departure: localTime(flight.departureAt, flight.originTimeZone),
        arrival: localTime(flight.arrivalAt, flight.destinationTimeZone),
        departureAt: flight.departureAt,
        arrivalAt: flight.arrivalAt,
        aircraft: aircraftModel,
        capacity: flight.capacity,
        fare: flight.farePerPassenger,
        status: flight.status === 'scheduled' ? 'Scheduled' : 'Cancelled',
        hasBookingHistory: flight.hasBookingHistory,
        activeReservations: flight.activeReservations,
      })),
    );
    if (page.flights.length < limit) return flights;
  }
}

export function saveAdminFlight(mode, flight, values, signal) {
  const body = {};
  if (mode === 'create') body.flightNumber = values.number;
  if (mode !== 'fare') {
    // Every supported airport uses UTC+09:00. Leave unchanged instants intact,
    // including seconds that datetime-local's minute display does not show.
    const departure =
      values.departure === flight?.departure
        ? flight.departureAt
        : values.departure + ':00+09:00';
    const arrival =
      values.arrival === flight?.arrival ? flight.arrivalAt : values.arrival + ':00+09:00';
    Object.assign(body, {
      origin: values.from,
      destination: values.to,
      departureAt: departure,
      arrivalAt: arrival,
    });
  }
  if (mode !== 'schedule') body.farePerPassenger = values.fare;
  return mode === 'create'
    ? bookingRequest(inventoryPath, { method: 'POST', body, signal })
    : bookingRequest(pathFor(flight.id), { method: 'PATCH', body, signal });
}

export const cancelAdminFlightOnServer = (id, signal) =>
  bookingRequest(pathFor(id) + '/cancellations', { method: 'POST', signal });

export const deleteAdminFlight = (id, signal) =>
  bookingRequest(pathFor(id), { method: 'DELETE', signal });
