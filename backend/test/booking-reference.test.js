import assert from 'node:assert/strict';
import test from 'node:test';
import { insertBooking } from '../src/booking-reference.js';

const booking = {
  id: 'booking-id', ownerId: '1', holdId: 'hold-id',
  requestKey: 'purchase-action', requestHash: 'request-hash',
  contactEmail: 'test@example.test', totalPaidKrw: 200000, purchasedAt: new Date(0),
};

test('a duplicate reference is regenerated within the same booking insert', async () => {
  const attempts = [];
  const connection = {
    async execute(sql, values) {
      if (sql.startsWith('SELECT')) {
        assert.deepEqual(values, [attempts[0][1]]);
        return [[{ reference: attempts[0][1] }]];
      }
      attempts.push(values);
      if (attempts.length === 1) throw Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' });
      return [{ affectedRows: 1 }];
    },
  };

  const reference = await insertBooking(connection, booking);
  assert.match(reference, /^RS-[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1][1], reference);
  assert.deepEqual(attempts[1].slice(2), attempts[0].slice(2));
});

test('a different duplicate key is reported to the transaction caller', async () => {
  const duplicate = Object.assign(new Error('duplicate purchase key'), { code: 'ER_DUP_ENTRY' });
  let inserts = 0;
  const connection = {
    async execute(sql) {
      if (sql.startsWith('SELECT')) return [[]];
      inserts += 1;
      throw duplicate;
    },
  };

  await assert.rejects(insertBooking(connection, booking), error => error === duplicate);
  assert.equal(inserts, 1);
});
