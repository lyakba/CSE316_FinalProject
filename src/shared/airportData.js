export const airports = {
  ICN: { name: 'Seoul Incheon', zone: 'KST' },
  NRT: { name: 'Tokyo Narita', zone: 'JST' },
  GMP: { name: 'Seoul Gimpo', zone: 'KST' },
  CJU: { name: 'Jeju', zone: 'KST' },
};

function formatLocalTime(time, airport, timestamp) {
  const zone = airports[airport]?.zone;
  if (zone) return time + ' ' + zone;

  // Search can include airports outside the preset list.
  const offset = timestamp?.match(/(Z|[+-]\d{2}:\d{2})$/)?.[0];
  if (!offset) return time;
  return time + (offset === 'Z' ? ' UTC' : ' UTC' + offset);
}

export function formatFlightTimes(flight) {
  const departure = formatLocalTime(flight.start, flight.from, flight.departureAt);
  const arrival = formatLocalTime(flight.end, flight.to, flight.arrivalAt);
  return departure + ' – ' + arrival;
}
