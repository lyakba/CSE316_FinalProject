import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAccount } from '../src/accounts.js';

const signup = password => ({ email: ' traveler@example.test ', password, passwordConfirmation: password });

test('signup accepts exactly 8 and 64 characters with no display name', () => {
  for (const length of [8, 64]) {
    const validated = validateAccount(signup('x'.repeat(length)));
    assert.equal(validated.email, 'traveler@example.test');
    assert.equal(validated.password.length, length);
    assert.equal('displayName' in validated, false);
  }
});

test('signup rejects passwords outside 8-64, missing confirmation and mismatches', () => {
  for (const input of [
    signup('x'.repeat(7)), signup('x'.repeat(65)),
    { email: 'traveler@example.test', password: 'password8' },
    { ...signup('password8'), passwordConfirmation: 'different8' },
    { ...signup('password8'), passwordConfirmation: 12345678 },
    { ...signup('password8'), email: 'invalid' },
  ]) {
    assert.throws(() => validateAccount(input), error => error.status === 400 && error.code === 'INVALID_REGISTRATION');
  }
});

test('password and confirmation are compared exactly without trimming', () => {
  const input = signup(' password8 ');
  assert.equal(validateAccount(input).password, ' password8 ');
  assert.throws(() => validateAccount({ ...input, passwordConfirmation: 'password8' }));
});
