import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseReadiness } from '../src/readiness.js';

test('healthy connectivity is not readiness when a migration table or column is missing', async () => {
  for (const code of ['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR', 'ER_DBACCESS_DENIED_ERROR']) {
    const readiness = await databaseReadiness({ query: async sql => {
      if (sql.includes('FROM auth_sessions')) throw Object.assign(new Error('test'), { code });
      return [[]];
    } });
    assert.equal(readiness.status, 503);
    assert.equal(readiness.body.database, 'connected');
    assert.equal(readiness.body.error.code, 'MIGRATIONS_REQUIRED');
    assert.deepEqual(readiness.body.missingObjects, ['auth_sessions']);
  }
});

test('readiness distinguishes a database outage from missing migrations', async () => {
  const readiness = await databaseReadiness({ query: async () => { throw new Error('offline'); } });
  assert.equal(readiness.status, 503);
  assert.equal(readiness.body.database, 'unavailable');
});

test('readiness succeeds only after all required schema probes succeed', async () => {
  const queries = [];
  const readiness = await databaseReadiness({ query: async sql => { queries.push(sql); return [[]]; } });
  assert.equal(readiness.status, 200);
  assert.equal(readiness.body.migrations, 'ready');
  assert.ok(queries.some(sql => sql.includes('resky_holds.holds')));
  assert.ok(queries.some(sql => sql.includes('login_attempts')));
});
