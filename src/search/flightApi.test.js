import test from 'node:test';
import assert from 'node:assert/strict';
import { searchFlightLeg } from './flightApi.js';

test('sends search criteria and maps the backend response', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = url;
    return {
      ok: true,
      json: async () => ({
        flights: [{
          id: '1', flightNumber: 'RS101', origin: 'ICN', destination: 'NRT',
          departureAt: '2026-12-17T10:00:00+09:00',
          arrivalAt: '2026-12-17T12:30:00+09:00',
          durationMinutes: 150, aircraft: 'Boeing 737-800',
          farePerPassenger: 200000, availableSeats: 1,
        }],
      }),
    };
  };
  try {
    const result = await searchFlightLeg({
      origin: 'ICN', destination: 'NRT', date: '2026-12-17', passengers: 2,
    });
    assert.match(requestedUrl, /origin=ICN/);
    assert.match(requestedUrl, /passengers=2/);
    assert.equal(result[0].number, 'RS101');
    assert.equal(result[0].seats, 1);
    assert.equal(result[0].fare, 200000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('reports a backend validation error', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    json: async () => ({ error: { message: 'Invalid origin.' } }),
  });
  try {
    await assert.rejects(
      searchFlightLeg({ origin: 'X', destination: 'NRT', date: '2026-12-17', passengers: 2 }),
      /Invalid origin/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects All Regions as an airport in a returned flight', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ flights: [{ origin: 'ICN', destination: 'ALL' }] }),
  });
  try {
    await assert.rejects(
      searchFlightLeg({ origin: 'ICN', destination: 'ALL', date: '2026-12-17', passengers: 2 }),
      /missing a specific airport/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
