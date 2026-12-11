// The demo supports these airports. Compare countries independently of time zones.
const airportCountries = { ICN: 'KR', GMP: 'KR', CJU: 'KR', NRT: 'JP' };

export function passportArrivalDate(segments) {
  const international = segments.some(({ flight }) => {
    const origin = airportCountries[flight.from];
    const destination = airportCountries[flight.to];
    return origin && destination && origin !== destination;
  });
  if (!international) return null;

  let lastArrival;
  for (const { flight } of segments) {
    if (!Number.isFinite(Date.parse(flight.arrivalAt))) return null;
    if (!lastArrival || Date.parse(flight.arrivalAt) > Date.parse(lastArrival)) {
      lastArrival = flight.arrivalAt;
    }
  }
  // The API includes the destination's local date and UTC offset.
  return lastArrival.slice(0, 10);
}

export function validatePassport(details, arrivalDate) {
  const errors = {};
  if (!details.country) errors.country = 'Enter the issuing country.';
  if (!details.number) errors.number = 'Enter the passport number.';
  if (!details.expiry) {
    errors.expiry = 'Enter the expiration date.';
  } else {
    const date = new Date(details.expiry + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== details.expiry) {
      errors.expiry = 'Enter a valid expiration date.';
    } else if (details.expiry < arrivalDate) {
      errors.expiry = 'Expiration must be on or after ' + arrivalDate + ', the last flight’s local arrival date.';
    }
  }
  return errors;
}
