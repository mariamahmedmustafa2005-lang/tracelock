// One connection pool for the whole process.
// A pool keeps a few connections open and reuses them, instead of opening a
// new connection for every query.

import mysql from 'mysql2/promise';
import { config } from './config.mjs';

const url = new URL(config.databaseUrl);

// TiDB Cloud and other managed MySQL servers require TLS, and TiDB Cloud's
// public gateway refuses a plain connection. Two ways in:
//   ?ssl=true in the URL, or a host that ends in tidbcloud.com (always TLS).
// A plain local MySQL needs neither.
const sslParam = (url.searchParams.get('ssl') || '').toLowerCase();
const wantsTls =
  ['true', 'required', '1'].includes(sslParam) || /(^|\.)tidbcloud\.com$/i.test(url.hostname);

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

// A failed query can mean five very different things, and "not reachable" for
// all of them is useless when you are the one looking at the screen. This turns
// the mysql2 error into one plain sentence and one thing to do next.
export function explainDatabaseError(error) {
  const code = (error && error.code) || '';
  const message = (error && error.message) || String(error);

  if (code === 'ER_NO_SUCH_TABLE' || code === 'ER_BAD_FIELD_ERROR') {
    return {
      error: 'TiDB answered, but the TraceLock tables are not there yet.',
      hint: 'In the project folder run:  npm run db:load',
    };
  }
  if (code === 'ER_BAD_DB_ERROR') {
    return {
      error: 'The database name in DATABASE_URL does not exist on this cluster.',
      hint: 'In the TiDB SQL Editor run:  create database if not exists tracelock;  then  npm run db:load',
    };
  }
  if (code === 'ER_ACCESS_DENIED_ERROR') {
    return {
      error: 'TiDB refused the user or the password in DATABASE_URL.',
      hint: 'Copy the connection string again from Cluster > Connect, and write @ as %40 and # as %23 in the password.',
    };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return {
      error: 'The host in DATABASE_URL could not be found.',
      hint: 'Check the host and the port from Cluster > Connect in the TiDB Cloud console.',
    };
  }
  if (['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'EPIPE'].includes(code)) {
    return {
      error: 'TiDB did not answer.',
      hint: 'Check your internet connection, and that the cluster is not paused in the TiDB Cloud console.',
    };
  }
  if (/certificate|self-signed|unable to verify|altnames/i.test(message)) {
    return {
      error: 'The TLS certificate of the server could not be verified.',
      hint: 'Check that the host is the TiDB Cloud gateway, and that DATABASE_URL ends with ?ssl=true.',
    };
  }
  if (/public key retrieval|RSA public key/i.test(message)) {
    return {
      error: 'The connection needs TLS to send the password safely.',
      hint: 'Add ?ssl=true to the end of DATABASE_URL, or use the gateway01 host from Cluster > Connect.',
    };
  }
  return { error: 'The database could not be read.', hint: message };
}
