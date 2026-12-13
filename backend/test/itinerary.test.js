import test from 'node:test';
import assert from 'node:assert/strict';
import { itineraryInput, beforeCancellationCutoff } from '../src/itinerary-input.js';

const valid = () => ({ passengers: [{ id: 'p1', name: 'Same Name' }, { id: 'p2', name: 'Same Name' }],
  segments: [{ flightId: '1', seats: [{ passengerId: 'p1', seatNumber: '1A' }, { passengerId: 'p2', seatNumber: '1B' }] }] });

test('itinerary validation requires complete distinct passenger/seat assignments', () => {
  assert.equal(itineraryInput(valid()).passengers.length, 2);
  const cases = [
    { ...valid(), passengers: [] },
    { ...valid(), passengers: [{ id: 'p1', name: 'A' }, { id: 'p1', name: 'B' }] },
    { ...valid(), segments: [{ flightId: '1', seats: [{ passengerId: 'p1', seatNumber: '1A' }] }] },
    { ...valid(), segments: [{ flightId: '1', seats: [{ passengerId: 'p1', seatNumber: '1A' }, { passengerId: 'p2', seatNumber: '1A' }] }] },
    { ...valid(), segments: [...valid().segments, ...valid().segments] },
  ];
  for (const input of cases) assert.throws(() => itineraryInput(input), error => error.code === 'INVALID_ITINERARY');
});

test('cutoff rejects midnight exactly in each departure airport timezone', () => {
  const departure = '2026-12-20T01:00:00Z'; // December 20, 10:00 in Seoul.
  assert.equal(beforeCancellationCutoff(departure, 'Asia/Seoul', '2026-12-19T14:59:59.999Z'), true);
  assert.equal(beforeCancellationCutoff(departure, 'Asia/Seoul', '2026-12-19T15:00:00.000Z'), false);
  // The same instant is still the previous departure-local day in New York.
  assert.equal(beforeCancellationCutoff('2026-12-20T15:00:00Z', 'America/New_York', '2026-12-20T04:59:59Z'), true);
  assert.equal(beforeCancellationCutoff('2026-12-20T15:00:00Z', 'America/New_York', '2026-12-20T05:00:00Z'), false);
});
