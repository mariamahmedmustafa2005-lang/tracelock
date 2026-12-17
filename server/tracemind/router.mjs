/**
 * TRACEMIND INSIDE THE MERGED APP - one router, mounted at /api/tracemind.
 *
 *   GET  /api/tracemind/health   is the service up, is the data reachable, is a key set
 *   GET  /api/tracemind/cases    the case list the page puts in its dropdown
 *   POST /api/tracemind/chat     question in, grounded answer out
 *
 * The work is not duplicated here. The retrieval, the prompt rules and the
 * model call are TraceMind's own files in tracemind/server/, unchanged:
 *
 *   retrieval.mjs   which rows answer the question   (SQL, live mode)
 *   prompt.mjs      the rules + the message for the model
 *   llm.mjs         Gemini, and the answer written from the rows when there is no key
 *
 * The only new piece is the demo half: with no database configured, the rows
 * come from server/demo/store.ts through server/tracemind/demo-source.ts, so
 * TraceMind answers in demo mode exactly as it does on TiDB.
 *
 * `tracemind/server/index.mjs` is still the standalone service (port 4001) and
 * still works on its own; this router is the same flow with a session in front
 * of it.
 */
import { Router } from 'express'
import { config, hasModel } from '../../tracemind/server/config.mjs'
import { SYSTEM_INSTRUCTION, buildUserMessage } from '../../tracemind/server/prompt.mjs'
import { askGemini, offlineAnswer } from '../../tracemind/server/llm.mjs'

const fail = (res, status, code, message) =>
  res.status(status).json({ error: { code, message, details: [] } })

export function createTraceMindRouter({ mode }) {
  const router = Router()

  /** TraceMind answers questions about the case file, so it needs the AI permission. */
  const need = (code) => (req, res, next) => {
    const user = res.locals.u
    if (!user) return fail(res, 401, 'UNAUTHENTICATED', 'Sign in first.')
    if (!user.permissions.includes(code)) return fail(res, 403, 'FORBIDDEN', `This needs ${code}.`)
    next()
  }

  const isDemo = mode === 'demo'
  const provider = () => ({ provider: hasModel ? 'gemini' : 'offline', model: hasModel ? config.geminiModel : null })

  router.get('/health', need('ai.ask'), async (_req, res) => {
    if (isDemo) {
      const store = await import('../demo/store.js')
      return res.json({
        ok: true,
        database: 'up',
        cases: store.cases.filter((row) => !row.deletedAt).length,
        problem: null,
        mode: 'demo',
        ...provider(),
      })
    }
    const { query, explainDatabaseError } = await import('../../tracemind/server/db.mjs')
    let database = 'up'
    let cases = null
    let problem = null
    try {
      await query('select 1')
    } catch (error) {
      database = 'down'
      problem = explainDatabaseError(error)
    }
    if (database === 'up') {
      try {
        const rows = await query('select count(*) as n from cases')
        cases = Number(rows[0].n)
        if (cases === 0) {
          database = 'empty'
          problem = {
            error: 'The database is connected and the tables are there, but they are empty.',
            hint: 'In the project folder run:  npm run db:load',
          }
        }
      } catch (error) {
        database = 'no-tables'
        problem = explainDatabaseError(error)
      }
    }
    res.json({ ok: database === 'up', database, cases, problem, mode: 'live', ...provider() })
  })

  router.get('/cases', need('ai.ask'), async (_req, res) => {
    if (isDemo) {
      const { demoCaseList } = await import('./demo-source.js')
      return res.json({ cases: demoCaseList() })
    }
    const { query, explainDatabaseError } = await import('../../tracemind/server/db.mjs')
    try {
      const rows = await query('select reference, title, status, priority from cases order by opened_at desc limit 100')
      res.json({ cases: rows })
    } catch (error) {
      res.status(503).json({ ...explainDatabaseError(error), detail: error.message })
    }
  })

  router.post('/chat', need('ai.ask'), async (req, res) => {
    const question = String(req.body?.question || '').trim()
    const caseReference = String(req.body?.case || '').trim() || null

    if (!question) return fail(res, 400, 'BAD_REQUEST', 'Ask a question first.')
    if (question.length > 1000) {
      return fail(res, 400, 'BAD_REQUEST', 'Please keep the question under 1000 characters.')
    }

    const started = Date.now()
    let result
    try {
      if (isDemo) {
        const { retrieveFromDemo } = await import('./demo-source.js')
        result = retrieveFromDemo(question, caseReference)
      } else {
        const { retrieve } = await import('../../tracemind/server/retrieval.mjs')
        result = await retrieve(question, caseReference)
      }
    } catch (error) {
      const { explainDatabaseError } = await import('../../tracemind/server/db.mjs')
      return res.status(503).json({ ...explainDatabaseError(error), detail: error.message })
    }

    const userMessage = buildUserMessage(question, result)
    let answer
    let answerProvider = 'offline'
    let model = null
    let note = null

    if (hasModel && result.intent !== 'missing_case') {
      try {
        const reply = await askGemini({ system: SYSTEM_INSTRUCTION, user: userMessage })
        answer = reply.answer
        answerProvider = 'gemini'
        model = reply.model
        if (reply.attempts && reply.attempts.length) {
          note =
            reply.attempts[0].model +
            ' was busy (' +
            (reply.attempts[0].status || 'error') +
            '), so this answer came from ' +
            reply.model +
            ' instead.'
        }
      } catch (error) {
        // A model failure must not lose the retrieved rows: answer from them instead.
        answer = offlineAnswer(result)
        note = 'The model call failed, so this answer was written from the rows: ' + error.message
      }
    } else {
      answer = offlineAnswer(result)
      if (!hasModel) note = 'No GEMINI_API_KEY is set, so this answer was written from the rows without a model.'
    }

    res.json({
      answer,
      sources: result.sources,
      intent: result.intent,
      case: result.reference || null,
      meta: {
        provider: answerProvider,
        model,
        note,
        mode: isDemo ? 'demo' : 'live',
        rows_read: result.counts || {},
        latency_ms: Date.now() - started,
        timestamp: new Date().toISOString(),
      },
    })
  })

  return router
}
