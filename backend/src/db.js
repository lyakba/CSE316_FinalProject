import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';

export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // The local Compose demo discovers the key on its Docker network.
  serverPublicKey: process.env.DB_ALLOW_UNPINNED_SERVER_KEY === 'true'
    ? undefined
    : readFileSync(new URL('../mysql-public-key.pem', import.meta.url), 'utf8'),
  waitForConnections: true,
  // Explicit opt-in for the isolated local Compose network; never enable remotely.
  allowPublicKeyRetrieval: process.env.DB_ALLOW_UNPINNED_SERVER_KEY === 'true',
  connectionLimit: 10,
  timezone: 'Z',
});
