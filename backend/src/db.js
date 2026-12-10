import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';

export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  serverPublicKey: readFileSync(
    new URL('../mysql-public-key.pem', import.meta.url),
    'utf8'
  ),
  waitForConnections: true,
  connectionLimit: 10,
  timezone: 'Z',
});