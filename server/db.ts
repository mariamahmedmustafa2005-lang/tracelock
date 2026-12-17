import 'dotenv/config';
import mysql from 'mysql2/promise';

/**
 * The one pool for the live (TiDB) path.
 *
 * Two ways to name the database, because the app and TraceMind read the same
 * .env and TraceMind uses the URL form:
 *
 *   DATABASE_URL=mysql://user:password@host:port/database[?ssl=true]
 *   DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME
 *
 * DATABASE_URL wins when it is set. TLS is on for ?ssl=true, for any host ending
 * in tidbcloud.com, or when DB_SSL=true.
 */
const url = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
const sslParam = (url?.searchParams.get('ssl') ?? '').toLowerCase();

export const pool = mysql.createPool({
  host: url?.hostname ?? process.env.DB_HOST,
  port: Number(url?.port || process.env.DB_PORT || 4000),
  user: url ? decodeURIComponent(url.username) : process.env.DB_USER,
  password: url ? decodeURIComponent(url.password) : process.env.DB_PASSWORD,
  database: url ? url.pathname.replace(/^\//, '') : process.env.DB_NAME,
  ssl:
    ['true', 'required', '1'].includes(sslParam) ||
    /(^|\.)tidbcloud\.com$/i.test(url?.hostname ?? '') ||
    process.env.DB_SSL === 'true'
      ? { minVersion: 'TLSv1.2' as const }
      : undefined,
  timezone: 'Z',
  connectionLimit: 10, // all times are UTC
});
