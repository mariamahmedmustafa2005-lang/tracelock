// One connection pool for the whole process.
// A pool keeps a few connections open and reuses them, instead of opening a
// new connection for every query.

import mysql from 'mysql2/promise';
import { config } from './config.mjs';

const url = new URL(config.databaseUrl);

// TiDB Cloud and other managed MySQL servers require TLS. Add ?ssl=true to the
// URL in .env to turn it on; a plain local MySQL needs nothing.
const wantsTls = ['true', 'required', '1'].includes((url.searchParams.get('ssl') || '').toLowerCase());

export const pool = mysql.createPool({
  host: url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: url.pathname.replace(/^\//, ''),
  waitForConnections: true,
  connectionLimit: 5,
  // Every timestamp in the schema is UTC. dateStrings keeps DATETIME values as
  // the exact text that is stored, so nothing gets shifted into another zone.
  dateStrings: true,
  timezone: 'Z',
  ...(wantsTls ? { ssl: { minVersion: 'TLSv1.2' } } : {}),
});

// DATETIME(6) comes back as '2026-11-12 06:40:00.000000'. The microseconds are
// noise in an answer, so they are trimmed to the minute once, here.
const MICRO = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}):\d{2}\.\d+$/;

function tidyRow(row) {
  const clean = {};
  for (const [key, value] of Object.entries(row)) {
    clean[key] = typeof value === 'string' ? value.replace(MICRO, '$1') : value;
  }
  return clean;
}

// Small helper so the rest of the code reads like plain SQL.
// Always pass values as ? parameters, never by pasting them into the string.
export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return Array.isArray(rows) ? rows.map(tidyRow) : rows;
}

export async function closePool() {
  await pool.end();
}
