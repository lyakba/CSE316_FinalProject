import { BookingError } from './booking-service.js';

export const reject = (status, code, message) => { throw new BookingError(status, code, message); };
export const validId = value => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
export const validPassengerId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value);
export function actionKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(value)) {
    reject(400, 'INVALID_IDEMPOTENCY_KEY', 'Supply an 8-100 character Idempotency-Key.');
  }
  return value;
}
export function ownerId(value) {
  if (!validId(String(value))) reject(401, 'AUTH_REQUIRED', 'Sign in first.');
  return String(value);
}

export function itineraryInput(input) {
  const bad = () =>
    reject(
      400,
      'INVALID_ITINERARY',
      'Supply 1-9 passengers and 1-2 flight segments, with one distinct seat per passenger per segment.',
    );
  if (!Array.isArray(input?.passengers) || !input.passengers.length || input.passengers.length > 9 ||
      !Array.isArray(input?.segments) || !input.segments.length || input.segments.length > 2) bad();
  const passengers = input.passengers.map(p => {
    if (!validPassengerId(p?.id) || typeof p.name !== 'string' || !p.name.trim() ||
        p.name.trim().length > 100 || /[\u0000-\u001f\u007f]/.test(p.name)) bad();
    return { id: p.id, name: p.name.trim() };
  }).sort((a, b) => a.id.localeCompare(b.id));
  const ids = new Set(passengers.map(p => p.id));
  if (ids.size !== passengers.length) bad();
  const segments = input.segments.map(segment => {
    if (!validId(segment?.flightId) || !Array.isArray(segment.seats) || segment.seats.length !== ids.size) bad();
    const seats = segment.seats.map(s => {
      if (!ids.has(s?.passengerId) || typeof s.seatNumber !== 'string' || !/^(?:[1-9]|[12]\d|30)[A-F]$/.test(s.seatNumber)) bad();
      return { passengerId: s.passengerId, seatNumber: s.seatNumber };
    }).sort((a, b) => a.passengerId.localeCompare(b.passengerId));
    if (new Set(seats.map(s => s.passengerId)).size !== ids.size || new Set(seats.map(s => s.seatNumber)).size !== ids.size) bad();
    return { flightId: segment.flightId, seats };
  });
  if (new Set(segments.map(s => s.flightId)).size !== segments.length) bad();
  return { passengers, segments };
}

export function confirmationInput(input) {
  if (!input || typeof input.holdId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.holdId) ||
      !Number.isSafeInteger(input.holdVersion) || input.holdVersion < 1 ||
      typeof input.contactEmail !== 'string' || input.contactEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail.trim()) ||
      !Number.isSafeInteger(input.acceptedTotalKrw) || input.acceptedTotalKrw < 1) {
    reject(400, 'INVALID_PURCHASE', 'Supply hold ID/version, contact email and accepted total.');
  }
  return { holdId: input.holdId, holdVersion: input.holdVersion,
    contactEmail: input.contactEmail.trim(), acceptedTotalKrw: input.acceptedTotalKrw };
}

export function cancellationInput(input) {
  if (input?.scope === 'booking' && !input.passengerIds && !input.flightId) return { scope: 'booking' };
  if (input?.scope === 'segment' && validId(input.flightId) && !input.passengerIds) return { scope: 'segment', flightId: input.flightId };
  if (input?.scope === 'passengers' && Array.isArray(input.passengerIds) && input.passengerIds.length >= 1 &&
      input.passengerIds.length <= 9 && input.passengerIds.every(validPassengerId) && !input.flightId &&
      new Set(input.passengerIds).size === input.passengerIds.length) {
    return { scope: 'passengers', passengerIds: [...input.passengerIds].sort() };
  }
  reject(400, 'INVALID_CANCELLATION', 'Choose booking, segment with flightId, or passengers with distinct passengerIds.');
}

// MySQL DATETIME values are decoded as UTC by the pool. Compare calendar dates
// in the airport's actual IANA timezone, never the browser/server local zone.
export function beforeCancellationCutoff(departure, timeZone, now) {
  const calendar = value => new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value)).filter(part => ['year','month','day'].includes(part.type))
    .reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
  const date = value => { const p = calendar(value); return `${p.year}-${p.month}-${p.day}`; };
  return date(now) < date(departure);
}
