/**
 * PACK 05 server side: /api/logs, /api/alerts and /api/timeline.
 *
 * Same shape as pack02-api.mjs: this file exports a router factory, so the app
 * mounts it and passes its own helpers. Without them it runs on its own and
 * reads DATABASE_URL the way db/load.mjs does.
 *
 *   import { createPack05Router } from './pack05-api.mjs'
 *   app.use('/api', createPack05Router({
 *     currentUser: (req) => req.user,
 *     query: (sql, params) => pool.query(sql, params),
 *     writeAudit: (entry) => writeAudit(entry),
 *   }))
 *
 * Every column name here is the one in db/schema.sql, not the one in the pack
 * sketch: log_events.occurred_at / actor_name / actor_ip / event_code, and
 * timeline_events.occurred_at / title / detail / timestamp_source.
 *
 * One decision worth knowing: log_events has no note column, so an investigator
 * note on an event is stored as an entered timeline event pointing at it
 * (category 'note', source_table 'log_events', source_id = the event). That
 * keeps the imported log immutable and puts the note in the append-only record
 * where the timeline already shows it.
 */

import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import mysql from 'mysql2/promise'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')

/* --------------------------------------------------------------- the pool */

function readEnv() {
  const candidates = [path.join(ROOT, '.env'), path.join(ROOT, 'db', '.env'), path.join(ROOT, 'tracemind', '.env')]
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      const at = line.indexOf('=')
      if (at < 0) continue
      const key = line.slice(0, at).trim()
      const value = line.slice(at + 1).trim().replace(/^["']|["']$/g, '')
      if (!process.env[key]) process.env[key] = value
    }
  }
}
readEnv()

let ownPool = null
function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set (see db/README.md)')
  if (!ownPool) ownPool = mysql.createPool({ uri: process.env.DATABASE_URL, connectionLimit: 5 })
  return ownPool
}
function ownQuery(sql, params = []) {
  return getPool().query(sql, params).then(([rows]) => rows)
}

/* ------------------------------------------------------------------ shapes */

const ok = (res, data, meta) => res.json(meta ? { data, meta } : { data })
const fail = (res, status, code, message, details = []) => res.status(status).json({ error: { code, message, details } })

const PAGE_SIZE = 25

function pad(value) {
  return String(value).padStart(2, '0')
}

/** A datetime(6) value as 'YYYY-MM-DD HH:MM' for the page. */
function stamp(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return String(value)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** What goes into a datetime column. */
function sqlDate(value) {
  const date = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return null
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function reference(prefix) {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`
}

function eventCode(label) {
  const code = String(label || 'log_entry')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  return code || 'log_entry'
}

const STATE_FROM_DECISION = {
  true_positive: 'confirmed',
  false_positive: 'dismissed',
  needs_more_data: 'needs_more_data',
}

/* --------------------------------------------------------------- the router */

export function createPack05Router(dependencies = {}) {
  const query = dependencies.query ?? ownQuery
  const pool = dependencies.pool ?? { getConnection: () => getPool().getConnection() }
  const currentUser = dependencies.currentUser ?? ((req) => req.user ?? null)
  const writeAudit = dependencies.writeAudit ?? null

  const router = express.Router()

  const needs = (code) => (req, res, next) => {
    const user = currentUser(req)
    if (!user) return fail(res, 401, 'UNAUTHENTICATED', 'Sign in first.')
    const permissions = user.permissions ?? []
    if (!permissions.includes(code)) return fail(res, 403, 'FORBIDDEN', `This needs ${code}.`)
    req.me = user
    next()
  }

  /** One membership check for every route. A non-member gets 404, never 403. */
  const caseFrom = async (reference_, userId) => {
    const rows = await query(
      `select c.id, c.reference
         from cases c
         join case_members m on m.case_id = c.id and m.user_id = ?
        where c.reference = ? and c.deleted_at is null`,
      [userId, reference_],
    )
    return rows.length > 0 ? rows[0] : null
  }

  const audit = async (req, action, targetTable, targetId, caseId, metadata = {}) => {
    if (!writeAudit) return
    await writeAudit({
      actor_user_id: req.me?.id ?? null,
      action,
      target_table: targetTable,
      target_id: targetId,
      case_id: caseId,
      ip_address: req.ip ?? null,
      metadata,
    })
  }

  /* ------------------------------------------------------------------ logs */

  router.get('/logs/summary', needs('logs.read'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.query.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
      const [row] = await query(
        `select
           (select count(*) from log_events where case_id = ?) as totalEvents,
           (select coalesce(sum(row_count), 0) from log_imports where case_id = ?) as importedRows,
           (select coalesce(sum(rejected_count), 0) from log_imports where case_id = ?) as rejectedRows,
           (select count(*) from log_events where case_id = ? and status = 'success') as successfulLogins,
           (select count(*) from log_events where case_id = ? and status = 'failure') as failedLogins,
           (select count(distinct actor_ip) from log_events where case_id = ? and actor_ip is not null) as uniqueIpAddresses,
           (select count(*) from alerts where case_id = ?) as indicatorsRaised`,
        [found.id, found.id, found.id, found.id, found.id, found.id, found.id],
      )
      const imported = Number(row.importedRows ?? 0)
      const rejected = Number(row.rejectedRows ?? 0)
      ok(res, {
        totalEvents: Number(row.totalEvents ?? 0),
        parsedRows: Math.max(0, imported - rejected),
        rejectedRows: rejected,
        successfulLogins: Number(row.successfulLogins ?? 0),
        failedLogins: Number(row.failedLogins ?? 0),
        uniqueIpAddresses: Number(row.uniqueIpAddresses ?? 0),
        indicatorsRaised: Number(row.indicatorsRaised ?? 0),
      })
    } catch (error) {
      next(error)
    }
  })

  const EVENT_COLUMNS = `
    le.id, le.reference, le.occurred_at as occurredAt, le.actor_name as actor,
    le.actor_ip as actorIp, le.event_code as eventCode, le.event_label as eventLabel,
    le.status, le.description, coalesce(li.file_name, le.source, '') as sourceFile,
    (select te.detail from timeline_events te
      where te.source_table = 'log_events' and te.source_id = le.id and te.category = 'note'
      order by te.occurred_at desc limit 1) as note`

  router.get('/logs/events', needs('logs.read'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.query.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

      const where = ['le.case_id = ?']
      const params = [found.id]
      const text = String(req.query.q ?? '').trim()
      if (text) {
        where.push('(le.description like ? or le.actor_name like ? or le.actor_ip like ? or le.event_label like ?)')
        const like = `%${text}%`
        params.push(like, like, like, like)
      }
      const status = String(req.query.status ?? '')
      if (status === 'success' || status === 'failure') {
        where.push('le.status = ?')
        params.push(status)
      }

      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1)
      const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(req.query.pageSize ?? PAGE_SIZE), 10) || PAGE_SIZE))
      const direction = String(req.query.sort ?? 'newest') === 'oldest' ? 'asc' : 'desc'
      const whereSql = where.join(' and ')

      const [counted] = await query(`select count(*) as total from log_events le where ${whereSql}`, params)
      const rows = await query(
        `select ${EVENT_COLUMNS}
           from log_events le
           left join log_imports li on li.id = le.log_import_id
          where ${whereSql}
          order by le.occurred_at ${direction}
          limit ? offset ?`,
        [...params, pageSize, (page - 1) * pageSize],
      )
      ok(
        res,
        rows.map((row) => ({ ...row, occurredAt: stamp(row.occurredAt) })),
        { page, pageSize, total: Number(counted.total ?? 0) },
      )
    } catch (error) {
      next(error)
    }
  })

  router.get('/logs/events/:id', needs('logs.read'), async (req, res, next) => {
    try {
      const rows = await query(
        `select ${EVENT_COLUMNS}
           from log_events le
           left join log_imports li on li.id = le.log_import_id
           join cases c on c.id = le.case_id
           join case_members m on m.case_id = c.id and m.user_id = ?
          where le.id = ?`,
        [req.me.id, req.params.id],
      )
      if (rows.length === 0) return fail(res, 404, 'NOT_FOUND', 'No log event with that id.')
      ok(res, { ...rows[0], occurredAt: stamp(rows[0].occurredAt) })
    } catch (error) {
      next(error)
    }
  })

  router.post('/logs/events/:id/note', needs('logs.import'), async (req, res, next) => {
    try {
      const note = String(req.body?.note ?? '').trim()
      if (!note) return fail(res, 422, 'VALIDATION_FAILED', 'Note text is required.', [{ field: 'note', message: 'Required.' }])

      const rows = await query(
        `select le.id, le.reference, le.case_id, le.occurred_at
           from log_events le
           join case_members m on m.case_id = le.case_id and m.user_id = ?
          where le.id = ?`,
        [req.me.id, req.params.id],
      )
      if (rows.length === 0) return fail(res, 404, 'NOT_FOUND', 'No log event with that id.')
      const event = rows[0]

      const id = randomUUID()
      const now = sqlDate(new Date())
      await query(
        `insert into timeline_events
           (id, reference, case_id, occurred_at, category, title, detail, timestamp_source, source_table, source_id, created_by)
         values (?, ?, ?, ?, 'note', ?, ?, 'entered', 'log_events', ?, ?)`,
        [id, reference('TL'), event.case_id, now, `Investigator note on ${event.reference}`.slice(0, 255), note, event.id, req.me.id],
      )
      await audit(req, 'log_event.note_saved', 'log_events', event.id, event.case_id, { noteLength: note.length })
      ok(res, { id, note })
    } catch (error) {
      next(error)
    }
  })

  router.get('/logs/imports', needs('logs.read'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.query.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
      const rows = await query(
        `select id, file_name as fileName, source_system as sourceSystem, row_count as rowCount,
                rejected_count as rejectedCount, imported_at as importedAt
           from log_imports where case_id = ? order by imported_at desc`,
        [found.id],
      )
      ok(res, rows.map((row) => ({ ...row, importedAt: stamp(row.importedAt) })))
    } catch (error) {
      next(error)
    }
  })

  /**
   * The import. The page reads the file and sends its text, so the server needs
   * no upload middleware: the mapping and the preview were already chosen by a
   * person on the page, and this only validates and stores.
   */
  router.post('/logs/imports', needs('logs.import'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.body?.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

      const content = String(req.body?.content ?? '')
      const fileName = String(req.body?.fileName ?? 'upload.csv').slice(0, 255)
      const mapping = req.body?.columnMapping ?? {}
      if (!content) return fail(res, 422, 'VALIDATION_FAILED', 'The file is empty.', [{ field: 'content', message: 'Required.' }])

      const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0)
      if (lines.length < 2) {
        return fail(res, 422, 'VALIDATION_FAILED', 'The file needs a header row and at least one data row.')
      }

      const headers = lines[0].split(',').map((header) => header.trim().toLowerCase())
      const indexOf = (key) => headers.indexOf(String(mapping[key] ?? key).toLowerCase())
      const tsIndex = indexOf('timestamp')
      const actorIndex = indexOf('user')
      const ipIndex = indexOf('address')
      const eventIndex = indexOf('event')
      const statusIndex = indexOf('status')
      const descriptionIndex = indexOf('description')

      const valid = []
      const rejected = []
      for (let i = 1; i < lines.length; i += 1) {
        const cells = lines[i].split(',').map((cell) => cell.trim())
        const rawTimestamp = tsIndex >= 0 ? cells[tsIndex] ?? '' : ''
        const parsed = rawTimestamp ? new Date(rawTimestamp.replace(' ', 'T')) : null
        if (!parsed || Number.isNaN(parsed.getTime())) {
          rejected.push({ line: i + 1, reason: 'Invalid or missing timestamp' })
          continue
        }
        const status = (statusIndex >= 0 ? cells[statusIndex] ?? '' : '').toLowerCase()
        if (status !== 'success' && status !== 'failure') {
          rejected.push({ line: i + 1, reason: 'Status must be "success" or "failure"' })
          continue
        }
        const label = eventIndex >= 0 ? cells[eventIndex] ?? 'Log entry' : 'Log entry'
        valid.push({
          id: randomUUID(),
          reference: reference('LOG'),
          occurredAt: sqlDate(parsed),
          rawTimestamp: rawTimestamp.slice(0, 64),
          actor: (actorIndex >= 0 ? cells[actorIndex] || 'unknown' : 'unknown').slice(0, 160),
          actorIp: ipIndex >= 0 ? (cells[ipIndex] || null) : null,
          eventCode: eventCode(label),
          eventLabel: String(label || 'Log entry').slice(0, 120),
          status,
          description: descriptionIndex >= 0 ? cells[descriptionIndex] ?? '' : '',
          rawRecord: JSON.stringify({ line: i + 1, raw: lines[i] }),
        })
      }

      const conn = await pool.getConnection()
      try {
        await conn.beginTransaction()
        const importId = randomUUID()
        await conn.query(
          `insert into log_imports
             (id, case_id, file_name, source_system, row_count, rejected_count, imported_by, imported_at, notes)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            importId,
            found.id,
            fileName,
            String(req.body?.sourceSystem ?? 'Uploaded file').slice(0, 120),
            lines.length - 1,
            rejected.length,
            req.me.id,
            sqlDate(new Date()),
            JSON.stringify({ rejectedRows: rejected }).slice(0, 60000),
          ],
        )

        for (const row of valid) {
          await conn.query(
            `insert into log_events
               (id, reference, case_id, log_import_id, occurred_at, raw_timestamp, actor_name, actor_ip,
                event_code, event_label, status, source, description, raw_record)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              row.id,
              row.reference,
              found.id,
              importId,
              row.occurredAt,
              row.rawTimestamp,
              row.actor,
              row.actorIp,
              row.eventCode,
              row.eventLabel,
              row.status,
              fileName.slice(0, 120),
              row.description,
              row.rawRecord,
            ],
          )
        }

        const [rules] = await conn.query(
          `select id, code, name, severity, parameters from alert_rules where is_active = 1`,
        )
        const raised = []
        for (const rule of rules) {
          const parameters = typeof rule.parameters === 'string' ? JSON.parse(rule.parameters) : rule.parameters ?? {}

          if (rule.code === 'REPEATED_FAILURES') {
            const threshold = Number(parameters.threshold ?? 5)
            const windowMinutes = Number(parameters.windowMinutes ?? 60)
            const [groups] = await conn.query(
              `select actor_ip as ip, count(*) as hits, group_concat(id) as ids
                 from log_events
                where case_id = ? and status = 'failure' and actor_ip is not null
                  and occurred_at >= (select max(occurred_at) from log_events where case_id = ?) - interval ? minute
                group by actor_ip
               having count(*) >= ?`,
              [found.id, found.id, windowMinutes, threshold],
            )
            for (const group of groups) {
              const id = await raiseAlert(conn, {
                caseId: found.id,
                rule,
                ip: group.ip,
                title: `Repeated failures from ${group.ip} (${group.hits} in ${windowMinutes}m)`,
                detail: `${group.hits} failed logins from ${group.ip} within ${windowMinutes} minutes. A pattern to review, not proof of wrongdoing.`,
                eventIds: String(group.ids ?? '').split(',').filter(Boolean),
              })
              if (id) raised.push(id)
            }
          }

          if (rule.code === 'SUCCESS_AFTER_FAILURES') {
            const minFailures = Number(parameters.minFailures ?? 3)
            const [groups] = await conn.query(
              `select actor_ip as ip, count(*) as hits, group_concat(id) as ids
                 from log_events
                where case_id = ? and status = 'failure' and actor_ip is not null
                  and occurred_at >= (select max(occurred_at) from log_events where case_id = ?) - interval 60 minute
                group by actor_ip
               having count(*) >= ?`,
              [found.id, found.id, minFailures],
            )
            for (const group of groups) {
              const [successes] = await conn.query(
                `select id from log_events
                  where case_id = ? and status = 'success' and actor_ip = ?
                    and occurred_at >= (select max(occurred_at) from log_events
                                         where case_id = ? and status = 'failure' and actor_ip = ?)
                  limit 5`,
                [found.id, group.ip, found.id, group.ip],
              )
              if (successes.length === 0) continue
              const id = await raiseAlert(conn, {
                caseId: found.id,
                rule,
                ip: group.ip,
                title: `Success after repeated failures from ${group.ip}`,
                detail: `A successful login from ${group.ip} followed ${group.hits} failed attempts within an hour. A pattern to review, not proof of wrongdoing.`,
                eventIds: [...String(group.ids ?? '').split(',').filter(Boolean), ...successes.map((row) => row.id)],
              })
              if (id) raised.push(id)
            }
          }
        }

        await conn.commit()
        await audit(req, 'logs.imported', 'log_imports', importId, found.id, {
          fileName,
          storedCount: valid.length,
          rejectedCount: rejected.length,
          alertsRaised: raised.length,
        })
        res.status(201).json({
          data: { importId, fileName, storedCount: valid.length, rejectedCount: rejected.length, rejectedRows: rejected },
        })
      } catch (error) {
        await conn.rollback()
        throw error
      } finally {
        conn.release()
      }
    } catch (error) {
      next(error)
    }
  })

  /* ---------------------------------------------------------------- alerts */

  const raiseAlert = async (conn, { caseId, rule, ip, title, detail, eventIds }) => {
    const dedupe = `${rule.code}:${ip}`.slice(0, 191)
    const id = randomUUID()
    try {
      await conn.query(
        `insert into alerts (id, reference, case_id, rule_id, severity, title, detail, raised_at, dedupe_key)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, reference('ALT'), caseId, rule.id, rule.severity ?? 'high', title.slice(0, 255), detail, sqlDate(new Date()), dedupe],
      )
    } catch (error) {
      // uq_alerts_dedupe: the same rule already flagged this address on this case.
      if (error && error.code === 'ER_DUP_ENTRY') return null
      throw error
    }
    for (const eventId of eventIds) {
      await conn.query(`insert ignore into alert_log_events (alert_id, log_event_id) values (?, ?)`, [id, eventId])
    }
    return id
  }

  router.get('/alerts', needs('logs.read'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.query.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

      const alerts = await query(
        `select a.id, a.reference, a.severity, a.title, a.detail, a.raised_at as raisedAt,
                coalesce(ar.code, '') as ruleCode, coalesce(ar.name, '') as ruleName,
                (select r.decision from alert_reviews r where r.alert_id = a.id order by r.chain_seq desc limit 1) as lastDecision
           from alerts a
           left join alert_rules ar on ar.id = a.rule_id
          where a.case_id = ?
          order by a.raised_at desc`,
        [found.id],
      )

      for (const alert of alerts) {
        alert.raisedAt = stamp(alert.raisedAt)
        alert.state = alert.lastDecision ? STATE_FROM_DECISION[alert.lastDecision] ?? 'open' : 'open'
        alert.supportingEventIds = (
          await query(`select log_event_id as id from alert_log_events where alert_id = ?`, [alert.id])
        ).map((row) => row.id)
        delete alert.lastDecision
      }

      ok(res, alerts)
    } catch (error) {
      next(error)
    }
  })

  router.post('/alerts/:reference/reviews', needs('alert.review'), async (req, res, next) => {
    try {
      const decision = String(req.body?.decision ?? '')
      const allowed = ['true_positive', 'false_positive', 'needs_more_data']
      if (!allowed.includes(decision)) {
        return fail(res, 422, 'VALIDATION_FAILED', 'Decision must be true_positive, false_positive or needs_more_data.', [
          { field: 'decision', message: `One of ${allowed.join(', ')}.` },
        ])
      }
      const rationale = String(req.body?.rationale ?? '').trim()
      if (!rationale) {
        return fail(res, 422, 'VALIDATION_FAILED', 'A reason is required when reviewing an indicator.', [
          { field: 'rationale', message: 'Required.' },
        ])
      }

      const rows = await query(
        `select a.id, a.reference, a.case_id
           from alerts a
           join case_members m on m.case_id = a.case_id and m.user_id = ?
          where a.reference = ?`,
        [req.me.id, req.params.reference],
      )
      if (rows.length === 0) return fail(res, 404, 'NOT_FOUND', 'No indicator with that reference.')
      const alert = rows[0]

      // A retry of the same review must not add a second row to the chain.
      const [existing] = await query(
        `select id from alert_reviews
          where alert_id = ? and reviewer_id = ? and decision = ? and rationale = ?
          order by chain_seq desc limit 1`,
        [alert.id, req.me.id, decision, rationale],
      )
      if (existing) return ok(res, { id: existing.id, decision, state: STATE_FROM_DECISION[decision], repeated: true })

      const [chain] = await query(
        `select coalesce(max(chain_seq), 0) as seq,
                (select row_hash from alert_reviews where alert_id = ? order by chain_seq desc limit 1) as prevHash
           from alert_reviews where alert_id = ?`,
        [alert.id, alert.id],
      )
      const seq = Number(chain.seq ?? 0) + 1
      const prevHash = chain.prevHash ?? null
      const rowHash = createHash('sha256')
        .update([alert.id, seq, prevHash ?? '', req.me.id, decision, rationale].join('|'))
        .digest('hex')

      const id = randomUUID()
      await query(
        `insert into alert_reviews
           (id, alert_id, reviewer_id, decision, rationale, reviewed_at, chain_seq, prev_hash, row_hash)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, alert.id, req.me.id, decision, rationale, sqlDate(new Date()), seq, prevHash, rowHash],
      )
      await audit(req, 'alert.reviewed', 'alerts', alert.id, alert.case_id, { decision, chainSeq: seq })
      res.status(201).json({ data: { id, decision, state: STATE_FROM_DECISION[decision] } })
    } catch (error) {
      next(error)
    }
  })

  /* -------------------------------------------------------------- timeline */

  const TIMELINE_UNION = `
    select te.id, te.reference, te.category, te.occurred_at as occurredAt, te.title, te.detail,
           te.timestamp_source as timestampSource, te.source_table as sourceTable, te.source_id as sourceId
      from timeline_events te where te.case_id = ?
    union all
    select e.id, e.reference, 'evidence', e.uploaded_at, e.file_name, e.notes, 'recorded', 'evidence_files', e.id
      from evidence_files e where e.case_id = ? and e.deleted_at is null
    union all
    select c.id, c.reference, 'comparison', c.run_at, concat('Comparison ', c.outcome), c.summary, 'recorded', 'comparisons', c.id
      from comparisons c where c.case_id = ?
    union all
    select ce.id, concat('CUST-', left(ce.id, 8)), 'custody', ce.occurred_at, ce.action, ce.notes, 'recorded', 'custody_events', ce.id
      from custody_events ce where ce.case_id = ?
    union all
    select r.id, r.reference, 'report', r.created_at, r.title, null, 'recorded', 'reports', r.id
      from reports r where r.case_id = ?`

  router.get('/timeline', needs('timeline.read'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.query.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

      const category = String(req.query.category ?? 'all')
      const text = String(req.query.q ?? '').trim()
      const like = `%${text}%`
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1)
      const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(req.query.pageSize ?? '100'), 10) || 100))

      const rows = await query(
        `select * from (${TIMELINE_UNION}) t
          where (? = 'all' or t.category = ?)
            and (? = '' or t.title like ? or t.detail like ?)
          order by t.occurredAt desc
          limit ? offset ?`,
        [found.id, found.id, found.id, found.id, found.id, category, category, text, like, like, pageSize, (page - 1) * pageSize],
      )
      ok(
        res,
        rows.map((row) => ({ ...row, occurredAt: stamp(row.occurredAt) })),
        { page, pageSize, total: rows.length },
      )
    } catch (error) {
      next(error)
    }
  })

  router.post('/timeline/notes', needs('timeline.write'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.body?.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
      const text = String(req.body?.text ?? '').trim()
      if (!text) return fail(res, 422, 'VALIDATION_FAILED', 'Note text is required.', [{ field: 'text', message: 'Required.' }])

      const id = randomUUID()
      const reference_ = reference('TL')
      const now = sqlDate(new Date())
      await query(
        `insert into timeline_events
           (id, reference, case_id, occurred_at, category, title, detail, timestamp_source, created_by)
         values (?, ?, ?, ?, 'note', 'Investigator note', ?, 'entered', ?)`,
        [id, reference_, found.id, now, text, req.me.id],
      )
      await audit(req, 'timeline.note_added', 'timeline_events', id, found.id, {})
      res.status(201).json({
        data: { id, reference: reference_, category: 'note', occurredAt: stamp(now), title: 'Investigator note', detail: text, timestampSource: 'entered' },
      })
    } catch (error) {
      next(error)
    }
  })

  router.post('/timeline/events', needs('timeline.write'), async (req, res, next) => {
    try {
      const found = await caseFrom(String(req.body?.caseRef ?? ''), req.me.id)
      if (!found) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
      const logEventId = String(req.body?.logEventId ?? '')
      if (!logEventId) return fail(res, 422, 'VALIDATION_FAILED', 'logEventId is required.', [{ field: 'logEventId', message: 'Required.' }])

      const [event] = await query(
        `select id, reference, occurred_at, actor_name, event_label, description
           from log_events where id = ? and case_id = ?`,
        [logEventId, found.id],
      )
      if (!event) return fail(res, 404, 'NOT_FOUND', 'No log event with that id on this case.')

      const id = randomUUID()
      const reference_ = reference('TL')
      await query(
        `insert into timeline_events
           (id, reference, case_id, occurred_at, category, title, detail, timestamp_source, source_table, source_id, created_by)
         values (?, ?, ?, ?, 'log', ?, ?, 'imported', 'log_events', ?, ?)`,
        [
          id,
          reference_,
          found.id,
          event.occurred_at,
          `${event.event_label ?? 'Log entry'} (${event.actor_name ?? 'unknown'})`.slice(0, 255),
          event.description ?? null,
          event.id,
          req.me.id,
        ],
      )
      await audit(req, 'timeline.log_event_added', 'timeline_events', id, found.id, { logEventId: event.id })
      res.status(201).json({
        data: {
          id,
          reference: reference_,
          category: 'log',
          occurredAt: stamp(event.occurred_at),
          title: `${event.event_label ?? 'Log entry'} (${event.actor_name ?? 'unknown'})`,
          detail: event.description ?? null,
          timestampSource: 'imported',
        },
      })
    } catch (error) {
      next(error)
    }
  })

  return router
}
