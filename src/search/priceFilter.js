// Keep flights whose per-passenger fare falls within the inclusive KRW range.
// Empty limits leave that side of the range unrestricted.
export function filterByPrice(flights, minimum, maximum) {
  return flights.filter((flight) => {
    const meetsMinimum = minimum === '' || flight.fare >= Number(minimum);
    const meetsMaximum = maximum === '' || flight.fare <= Number(maximum);
    return meetsMinimum && meetsMaximum;
  });
}
