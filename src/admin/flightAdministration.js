import { cancelFlightPassengerPortions } from '../bookings/segmentCancellation.js';
import { dateAt } from '../search/inventory.js';
import { aircraftModel, seatLetters, seatRows } from '../shared/aircraft.js';
import { airports } from '../shared/airportData.js';

// All supported airports use UTC+09:00. Form values are airport-local times.
function localTime(value) {
  return value + ':00+09:00';
}

export const futureScheduled = (flight, now) =>
  flight.status === 'Scheduled' && Date.parse(localTime(flight.departure)) > now;

export function flightHistory(bookings, flightId) {
  return bookings.flatMap((booking) =>
    booking.segments
      .filter((segment) => segment.flight.id === flightId)
      .flatMap((segment) => segment.passengers),
  );
}

export function seatInventory(passengers) {
  const occupied = new Set(
    passengers.filter((person) => person.status === 'Confirmed').map((person) => person.seat),
  );
  return seatRows.flatMap((row) =>
    seatLetters.map((letter) => {
      const number = row + letter;
      return { number, occupied: occupied.has(number) };
    }),
  );
}

export function validateFlight(input, mode, now) {
  const errors = {};
  if (mode === 'create' && !input.number) errors.number = 'Enter a flight number.';
  if (mode !== 'fare') {
    if (!Object.hasOwn(airports, input.from)) errors.from = 'Choose a departure airport.';
    if (!Object.hasOwn(airports, input.to)) errors.to = 'Choose an arrival airport.';
    else if (input.from === input.to) errors.to = 'Choose a different arrival airport.';

    const departure = Date.parse(localTime(input.departure));
    const arrival = Date.parse(localTime(input.arrival));
    if (!Number.isFinite(departure)) errors.departure = 'Enter a departure date and time.';
    else if (departure <= now) errors.departure = 'Departure must be in the future.';
    if (!Number.isFinite(arrival)) errors.arrival = 'Enter an arrival date and time.';
    else if (arrival <= departure) errors.arrival = 'Arrival must be later than departure.';

    if (input.aircraft !== aircraftModel) errors.aircraft = 'Choose the supported aircraft.';
  }
  if (
    mode !== 'schedule' &&
    (!/^\d+$/.test(String(input.fare)) ||
      !Number.isSafeInteger(Number(input.fare)) ||
      Number(input.fare) <= 0)
  ) {
    errors.fare = 'Enter a positive whole-number fare in KRW.';
  }
  return errors;
}

export function cancelAdminFlight(state, flightId, now) {
  const selected = state.flights.find((flight) => flight.id === flightId);
  if (!selected || !futureScheduled(selected, now)) return state;
  return {
    flights: state.flights.map((flight) =>
      flight === selected ? { ...flight, status: 'Cancelled' } : flight,
    ),
    // Administrator disruptions do not use the traveler's midnight deadline.
    bookings: state.bookings.map((booking) => cancelFlightPassengerPortions(booking, flightId)),
  };
}

export function createAdminPreview(now = Date.now()) {
  function sampleFlight(number, from, to, days, start, end, fare) {
    const date = dateAt(days, now);
    return {
      id: number,
      number,
      from,
      to,
      departure: date + 'T' + start,
      arrival: date + 'T' + end,
      aircraft: aircraftModel,
      fare,
      status: 'Scheduled',
    };
  }
  const outbound = sampleFlight('RS101', 'ICN', 'NRT', 7, '10:00', '12:30', 200000);
  const returning = sampleFlight('RS301', 'NRT', 'ICN', 10, '13:00', '15:30', 180000);
  const empty = sampleFlight('RS103', 'ICN', 'CJU', 8, '09:00', '10:10', 90000);
  const withHistory = sampleFlight('RS105', 'GMP', 'CJU', 9, '11:00', '12:10', 85000);

  function portion(flight, seats, status = 'Confirmed') {
    return {
      flight,
      purchaseFare: flight.fare,
      passengers: seats.map((seat) => ({ seat, status })),
    };
  }

  return {
    flights: [outbound, returning, empty, withHistory],
    bookings: [
      {
        reference: 'ADMIN-DEMO-01',
        status: 'Confirmed',
        originalTotal: 760000,
        refundTotal: 0,
        segments: [portion(outbound, ['2A', '2B']), portion(returning, ['2A', '2B'])],
      },
      {
        reference: 'ADMIN-DEMO-02',
        status: 'Confirmed',
        originalTotal: 200000,
        refundTotal: 0,
        segments: [portion(outbound, ['3A'])],
      },
      {
        reference: 'ADMIN-DEMO-03',
        status: 'Cancelled',
        originalTotal: 85000,
        refundTotal: 85000,
        segments: [portion(withHistory, ['2A'], 'Cancelled')],
      },
    ],
  };
}
