import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// This Compose project and port belong ONLY to disposable automated tests.
// Replacing its anonymous volume never touches resky-demo or resky-docker data.
const compose = ['compose', '-f', 'test/compose.yaml'];
const cwd = fileURLToPath(new URL('../', import.meta.url));
const run = (command, args, env = process.env) => spawnSync(command, args, { stdio: 'inherit', env, cwd });
let status = 1;
try {
  const started = run('docker', [...compose, 'up', '-d', '--force-recreate', '--renew-anon-volumes', '--wait']);
  if (started.status === 0) {
    status = run(process.execPath, ['--test', '--test-concurrency=1', 'test/booking.integration.test.js', 'test/itinerary.integration.test.js', 'test/passports-admin.integration.test.js'],
      { ...process.env, RUN_MYSQL_TESTS: '1' }).status ?? 1;
  }
} finally {
  const stopped = run('docker', [...compose, 'down', '--volumes']);
  if (stopped.status !== 0) status = 1;
}
process.exitCode = status;
