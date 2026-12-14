import test from 'node:test';
import assert from 'node:assert/strict';
import { dateAt, inventory, matches } from './inventory.js';
const c = Date.parse('2026-12-05T15:05:00Z'),
  rows = inventory(c);
test('schedule uses Seoul calendar days', () => assert.equal(dateAt(7, c), '2026-12-13'));
test('search retains flights with fewer seats than the requested group', () =>
  assert.deepEqual(
    matches(rows, 'ICN', 'ALL', dateAt(7, c), 2, c).map((f) => f.number),
    ['RS101', 'RS102', 'RS103'],
  ));
test('single traveler can see last seat', () =>
  assert.equal(matches(rows, 'ICN', 'NRT', dateAt(7, c), 1, c).length, 3));
test('return matches reverse route on return date', () =>
  assert.equal(matches(rows, 'NRT', 'ICN', dateAt(10, c), 2, c)[0].number, 'RS301'));
test('departed flights are excluded', () =>
  assert.equal(matches(rows, 'ICN', 'NRT', dateAt(7, c), 1, c + 8 * 86400000).length, 0));
