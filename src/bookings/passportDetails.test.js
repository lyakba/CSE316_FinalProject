import assert from 'node:assert/strict';
import test from 'node:test';
import { passportArrivalDate, validatePassport } from './passportDetails.js';

test('uses the local arrival date of the final flight even for an overnight return', () => {
  const arrivalDate = passportArrivalDate([
    { flight: { from: 'NRT', to: 'ICN', arrivalAt: '2026-12-21T00:30:00+09:00' } },
    { flight: { from: 'ICN', to: 'NRT', arrivalAt: '2026-12-17T16:30:00+09:00' } },
  ]);
  const passport = { country: 'Republic of Korea', number: 'TEST12345' };

  assert.equal(arrivalDate, '2026-12-21');
  assert.match(validatePassport({ ...passport, expiry: '2026-12-20' }, arrivalDate).expiry, /2026-12-21/);
  assert.deepEqual(validatePassport({ ...passport, expiry: '2026-12-21' }, arrivalDate), {});
});

test('does not offer passport entry for domestic flights', () => {
  assert.equal(passportArrivalDate([
    { flight: { from: 'GMP', to: 'CJU', arrivalAt: '2026-12-17T16:30:00+09:00' } },
  ]), null);
});

test('reports missing fields and invalid calendar dates', () => {
  const partial = { country: 'Republic of Korea', number: '', expiry: '' };
  assert.deepEqual(Object.keys(validatePassport(partial, '2026-12-21')), ['number', 'expiry']);
  assert.match(validatePassport({ ...partial, expiry: '2026-02-30' }, '2026-02-20').expiry, /valid/);
});
