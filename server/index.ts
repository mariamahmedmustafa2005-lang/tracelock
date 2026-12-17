/**
 * THE ONE SERVER.
 *
 * One Express app, one port, every pack mounted together:
 *   pack 02  /api/dashboard, /api/cases...      (server/pack02-api.mjs, as delivered)
 *   pack 03  /api/evidence, /api/custody...     (server/routes/*.ts, router bug fixed)
 *   pack 04  /api/comparisons, /api/reports     (server/routes/*.ts + demo/pack04.ts)
 *   TraceMind /api/tracemind/...                (tracemind/server/*.mjs + server/tracemind)
 *   shared   /api/me, /api/case-options, /api/health
 *
 * Two modes, chosen by server/mode.ts:
 *   demo  no database. server/demo/* answers every route from memory, so all the
 *         pages and flows work on a laptop with nothing installed but Node.
 *   live  the real TiDB database. The real routers above answer, and the two
 *         placeholders in MERGE-NOTES.md apply (helpers.ts, DEV_USER_EMAIL).
 *
 * In production (`npm run build && npm start`) the same process also serves the
 * built front end from dist/, so there is only one address: http://localhost:3001
 */
import 'dotenv/config'
import express, { type NextFunction, type Request, type Response, type Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { detectMode } from './mode.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const PORT = Number(process.env.PORT ?? 3001)
const mode = detectMode()

const app = express()
app.disable('x-powered-by')
// Pack 05 posts the text of a log file (up to 20 MB) as JSON, so the parser
// limit is raised for it. Every other body in the app is far smaller.
app.use(express.json({ limit: '25mb' }))

app.get('/api/health', (_req, res) => res.json({ data: { mode, up: true, at: new Date().toISOString() } }))

if (mode === 'demo') {
  const { demoSession } = await import('./demo/session.js')
  const { demoRouter } = await import('./demo/router.js')
  const { demoPack04Router } = await import('./demo/pack04.js')
  app.use('/api', demoSession, demoRouter(), demoPack04Router())
} else {
  const { pool } = await import('./db.js')
  const { liveSession } = await import('./session.js')
  const { evidenceRouter } = await import('./routes/evidence.js')
  const { custodyRouter } = await import('./routes/custody.js')
  const { comparisonsRouter } = await import('./routes/comparisons.js')
  const { reportsRouter } = await import('./routes/reports.js')
  const { pack06Router } = await import('./routes/pack06.js')
  const { appendAuditLog } = await import('./helpers.js')
  const { tx, wrap } = await import('./common.js')
  const { createPack02Router } = await import('./pack02-api.mjs')
  const { createPack05Router } = await import('./pack05-api.mjs')

  app.use('/api', liveSession)

  // The same two endpoints demo mode answers, from the real tables.
  app.get('/api/me', wrap(async (_req, res) => res.json({ data: { ...res.locals.u, mode: 'live' } })))

  app.get(
    '/api/case-options',
    wrap(async (_req, res) => {
      const [rows]: any = await pool.query(
        `select c.reference, c.title from cases c
           join case_members m on m.case_id = c.id
          where m.user_id = ? and c.deleted_at is null order by c.reference`,
        [res.locals.u.id],
      )
      res.json({ data: rows.map((row: any) => ({ reference: row.reference, title: row.title })) })
    }),
  )

  app.use('/api', evidenceRouter, custodyRouter, comparisonsRouter, reportsRouter, pack06Router)

  // Packs 02 and 05 are mounted with the same pieces Mariam owns: the signed-in
  // user, the pool, and the audit chain. Without these each falls back to its own
  // DATABASE_URL pool and req.user.
  const packDeps = {
    currentUser: (req: Request) => (req as any).user ?? null,
    query: (sql: string, params: unknown[] = []) =>
      pool.query(sql, params).then(([rows]: any) => rows),
    pool: { getConnection: () => pool.getConnection() },
    writeAudit: (entry: any) =>
      entry.actor_user_id
        ? tx((connection) =>
            appendAuditLog(connection, {
              userId: entry.actor_user_id,
              action: entry.action,
              table: entry.target_table ?? undefined,
              targetId: entry.target_id ?? undefined,
              caseId: entry.case_id ?? undefined,
              metadata: { ...(entry.metadata ?? {}), ip: entry.ip_address ?? null },
            }),
          )
        : Promise.resolve(),
  }

  app.use('/api', createPack02Router(packDeps))
  app.use('/api', createPack05Router(packDeps))
}

// TraceMind - Mariam's own assistant, mounted into the same process so it shares
// the session, the permissions and the .env. The work lives in tracemind/server/
// (retrieval, prompt, model call); server/tracemind/router.mjs only mounts it and
// adds the demo-mode rows.
const traceMindPath = './tracemind/router.mjs'
const { createTraceMindRouter } = (await import(traceMindPath)) as {
  createTraceMindRouter: (options: { mode: string }) => Router
}
app.use('/api/tracemind', createTraceMindRouter({ mode }))

// Every /api answer is JSON, including a wrong path. Never plain text or HTML.
app.use('/api', (_req: Request, res: Response) =>
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.', details: [] } }),
)

// The error shape both packs use.
app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'The request could not be read.', details: [] } })
  }
  if (error?.code === 'LIMIT_FILE_SIZE') {
    return res
      .status(422)
      .json({
        error: {
          code: 'VALIDATION_FAILED',
          message: 'The file is too large (200 MB limit).',
          details: [{ field: 'file', message: 'Too large' }],
        },
      })
  }
  console.error('[api]', error)
  return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong on our side.', details: [] } })
})

// The built front end, when it exists, so `npm start` serves one address.
const DIST = path.join(ROOT, 'dist')
if (fs.existsSync(path.join(DIST, 'index.html'))) {
  app.use(express.static(DIST))
  app.get('*', (_req: Request, res: Response) => res.sendFile(path.join(DIST, 'index.html')))
}

app.listen(PORT, () => {
  const where = mode === 'demo' ? 'demo mode, in-memory records, no database' : 'live mode, TiDB'
  console.log(`TraceLock API on http://localhost:${PORT} (${where})`)
  if (mode === 'live') console.log('Live mode needs helpers.ts and DEV_USER_EMAIL replaced - see MERGE-NOTES.md')
  else console.log('Open the app with `npm run dev` (vite on http://localhost:5173)')
})
