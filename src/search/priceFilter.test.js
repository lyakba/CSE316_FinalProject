import test from 'node:test';
import assert from 'node:assert/strict';
import { filterByPrice } from './priceFilter.js';

const flights = [
  { number: 'RS103', fare: 180000 },
  { number: 'RS101', fare: 200000 },
  { number: 'RS102', fare: 220000 },
];

test('includes flights exactly at both price limits', () => {
  const result = filterByPrice(flights, '200000', '220000');
  assert.deepEqual(result.map((flight) => flight.number), ['RS101', 'RS102']);
});

test('empty limits keep all flights', () => {
  assert.equal(filterByPrice(flights, '', '').length, 3);
});

test('one limit can be used on its own', () => {
  assert.deepEqual(
    filterByPrice(flights, '', '200000').map((flight) => flight.number),
    ['RS103', 'RS101']
  );
});
