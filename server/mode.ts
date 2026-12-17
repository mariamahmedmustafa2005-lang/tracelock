/**
 * Which mode is this process in?
 *
 *   demo  - no database. Every record lives in server/demo/store.ts, in memory.
 *   live  - the real TiDB database, through server/routes/* and server/pack02-api.mjs.
 *
 * The choice is automatic: if a database is configured (.env or real env vars),
 * the app runs live; with nothing configured it runs in demo mode, so
 * `npm install && npm run dev` works on a machine with no database at all.
 * TRACELOCK_MODE=demo|live overrides the guess.
 */
export type Mode = 'demo' | 'live'

export function detectMode(): Mode {
  const forced = (process.env.TRACELOCK_MODE ?? '').toLowerCase()
  if (forced === 'demo' || forced === 'live') return forced
  const configured = Boolean(
    process.env.DATABASE_URL || (process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME),
  )
  return configured ? 'live' : 'demo'
}
