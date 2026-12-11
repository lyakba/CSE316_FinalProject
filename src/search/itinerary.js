// Compare absolute instants so the airports' time-zone offsets are respected.
export function isReturnAfterArrival(outbound, returning) {
  const arrival = Date.parse(outbound?.arrivalAt);
  const departure = Date.parse(returning?.departureAt);

  return Number.isFinite(arrival) &&
    Number.isFinite(departure) &&
    departure > arrival;
}
