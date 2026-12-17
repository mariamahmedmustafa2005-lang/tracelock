/**
 * PACK 02 server side: /api/dashboard and /api/cases.
 *
 * Everything here is from the build pack: the routes, the tables, the
 * permission codes and the error envelope. The front end never invents a
 * number; this file answers with the shapes src/app/api/pack02.ts reads.
 *
 * How it plugs in: Mariam owns the server core (auth, permissions, the audit
 * chain). This file exports a router factory, so her app mounts it and passes
 * its own helpers:
 *
 *   import express from 'express'
 *   import { createPack02Router } from './server/pack02-api.mjs'
 *
 *   const app = express()
 *   app.use(express.json())
 *   app.use('/api', createPack02Router({
 *     currentUser: (req) => req.user,          // { id, permissions: [] }
 *     query: (sql, params) => pool.query(sql, params),
 *     writeAudit: (entry) => writeAudit(entry), // her chain helper, optional
 *   }))
 *
 * Without those helpers it still runs on its own: it reads DATABASE_URL the
 * same way db/load.mjs does, and it takes the user from req.user.
 *
 * Envelope, from the pack:
 *   success: { data: ..., meta: { page, pageSize, total } }
 *   error:   { error: { code, message, details: [{ field, message }] } }
 */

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

const STATUS_LABEL = { open: 'Open', in_progress: 'In Progress', under_review: 'Under Review', closed: 'Closed' }
const STATUS_VALUE = { Open: 'open', 'In Progress': 'in_progress', 'Under Review': 'under_review', Closed: 'closed' }
const PRIORITY_LABEL = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' }
const PRIORITY_VALUE = { Low: 'low', Medium: 'medium', High: 'high', Critical: 'critical' }
const EVIDENCE_LABEL = { queued: 'Queued', processing: 'Processing', analyzed: 'Analyzed', integrity_flag: 'Integrity flag' }
const CASE_TYPES = ['Ransomware', 'Data exfiltration', 'Phishing', 'Unauthorised access', 'Policy violation', 'Other']

/**
 * cases.client_name varchar(160) and cases.client_contact varchar(180), both
 * nullable (db/schema.sql). Both are optional on the forms, so an empty string
 * is stored as NULL.
 */
const CLIENT_NAME_MAX = 160
const CLIENT_CONTACT_MAX = 180

/** Field errors for the two client fields, shared by create and edit. */
function clientFieldErrors(clientName, clientContact) {
  const details = []
  if (clientName.length > CLIENT_NAME_MAX) {
    details.push({ field: 'clientName', message: `Keep the client name to ${CLIENT_NAME_MAX} characters or fewer.` })
  }
  if (clientContact.length > CLIENT_CONTACT_MAX) {
    details.push({ field: 'clientContact', message: `Keep the client contact to ${CLIENT_CONTACT_MAX} characters or fewer.` })
  }
  return details
}

const ok = (res, data, meta) => res.json(meta ? { data, meta } : { data })
const fail = (res, status, code, message, details = []) => res.status(status).json({ error: { code, message, details } })

function stamp(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'))
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function dayLabel(date) {
  return `${String(date.getDate()).padStart(2, '0')} ${date.toLocaleString('en-GB', { month: 'short' })}`
}

/* --------------------------------------------------------------- the router */

export function createPack02Router(dependencies = {}) {
  const query = dependencies.query ?? ownQuery
  const pool = dependencies.pool ?? { getConnection: () => getPool().getConnection() }
  const currentUser = dependencies.currentUser ?? ((req) => req.user ?? null)
  const writeAudit = dependencies.writeAudit ?? null

  const router = express.Router()

  /** The permission check the pack gives for every route. */
  const needs = (code) => (req, res, next) => {
    const user = currentUser(req)
    if (!user) return fail(res, 401, 'UNAUTHENTICATED', 'Sign in first.')
    const permissions = user.permissions ?? []
    if (!permissions.includes(code)) return fail(res, 403, 'FORBIDDEN', `This needs ${code}.`)
    req.me = user
    next()
  }

  /**
   * Membership is checked in one middleware used by every case route. A user
   * who is not a member gets 404 NOT_FOUND, never 403.
   */
  const memberOfCase = async (req, res, next) => {
    try {
      const reference = req.params.ref
      const rows = await query(
        `select c.id, c.reference, c.status, c.priority, c.title, c.case_type, c.summary,
                c.client_name, c.client_contact,
                c.lead_user_id, c.opened_at, c.closed_at, c.updated_at, c.deleted_at,
                m.case_role
           from cases c
           join case_members m on m.case_id = c.id and m.user_id = ?
          where c.reference = ? and c.deleted_at is null`,
        [req.me.id, reference],
      )
      if (rows.length === 0) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
      req.caseRow = rows[0]
      req.caseRole = rows[0].case_role
      next()
    } catch (error) {
      next(error)
    }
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

  /* ------------------------------------------------------------- dashboard */

  const dashboardCache = new Map()
  const CACHE_MS = 30_000

  router.get('/dashboard', needs('case.read'), async (req, res, next) => {
    try {
      const cached = dashboardCache.get(req.me.id)
      if (cached && Date.now() - cached.at < CACHE_MS) return ok(res, cached.value)

      // The cases this user may see: the ones they are a member of.
      const cases = await query(
        `select c.id, c.reference, c.title, c.status, c.priority, c.opened_at, c.updated_at,
                coalesce(u.full_name, '') as lead_name,
                (select count(*) from evidence_files e where e.case_id = c.id and e.deleted_at is null) as evidence_count
           from cases c
           join case_members m on m.case_id = c.id and m.user_id = ?
           left join users u on u.id = c.lead_user_id
          where c.deleted_at is null`,
        [req.me.id],
      )
      const ids = cases.map((row) => row.id)
      const counts = {
        totalCases: cases.length,
        activeCases: cases.filter((row) => row.status !== 'closed').length,
        evidenceFiles: 0,
        filesAnalyzed: 0,
        pendingReviews: 0,
        criticalAlerts: 0,
      }
      let pendingReviews = []
      let waitingOnProcessing = 0

      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(', ')
        const [evidence] = await query(
          `select count(*) as total,
                  sum(status = 'analyzed') as analyzed,
                  sum(status in ('queued', 'processing')) as waiting
             from evidence_files where case_id in (${placeholders}) and deleted_at is null`,
          ids,
        )
        counts.evidenceFiles = Number(evidence.total ?? 0)
        counts.filesAnalyzed = Number(evidence.analyzed ?? 0)
        waitingOnProcessing = Number(evidence.waiting ?? 0)

        const alerts = await query(
          `select a.reference, a.title, a.severity, a.raised_at, c.reference as case_ref
             from alerts a
             join cases c on c.id = a.case_id
             left join alert_reviews r on r.alert_id = a.id
            where a.case_id in (${placeholders}) and r.id is null
            order by a.raised_at desc`,
          ids,
        )
        counts.pendingReviews = alerts.length
        counts.criticalAlerts = alerts.filter((row) => row.severity === 'critical').length
        pendingReviews = alerts.slice(0, 5).map((row) => ({
          reference: row.reference,
          title: row.title,
          severity: PRIORITY_LABEL[row.severity],
          caseRef: row.case_ref,
          raisedAt: stamp(row.raised_at),
        }))
      }

      // Cases opened per day, last seven days, days with zero still there.
      const newest = cases.reduce((latest, row) => (row.opened_at > latest ? row.opened_at : latest), new Date())
      const end = new Date(newest)
      const casesPerDay = []
      for (let back = 6; back >= 0; back -= 1) {
        const day = new Date(end)
        day.setDate(end.getDate() - back)
        const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
        casesPerDay.push({
          day: dayLabel(day),
          count: cases.filter((row) => stamp(row.opened_at).slice(0, 10) === key).length,
        })
      }

      const statusCounts = Object.keys(STATUS_LABEL).map((status) => ({
        status: STATUS_LABEL[status],
        count: cases.filter((row) => row.status === status).length,
      }))

      const recentCases = cases
        .slice()
        .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
        .slice(0, 5)
        .map((row) => ({
          reference: row.reference,
          title: row.title,
          caseType: row.case_type,
          status: STATUS_LABEL[row.status],
          priority: PRIORITY_LABEL[row.priority],
          lead: row.lead_name,
          evidenceCount: Number(row.evidence_count ?? 0),
          updatedAt: stamp(row.updated_at),
        }))

      const recentActivity = ids.length === 0 ? [] : await query(
        `select n.body, n.created_at, coalesce(u.full_name, '') as author, c.reference as case_ref
           from case_notes n
           join cases c on c.id = n.case_id
           left join users u on u.id = n.author_id
          where n.case_id in (${ids.map(() => '?').join(', ')})
          order by n.created_at desc limit 4`,
        ids,
      )

      const value = {
        counts,
        casesPerDay,
        statusCounts,
        pendingReviews,
        recentCases,
        waitingOnProcessing,
        recentActivity: recentActivity.map((row) => ({
          caseRef: row.case_ref,
          body: row.body,
          author: row.author,
          at: stamp(row.created_at),
        })),
      }
      dashboardCache.set(req.me.id, { at: Date.now(), value })
      return ok(res, value)
    } catch (error) {
      next(error)
    }
  })

  /* ------------------------------------------------------------ case list */

  const SORTS = {
    'Updated newest': 'c.updated_at desc',
    'Created newest': 'c.opened_at desc',
    'Case id': 'c.reference asc',
  }

  router.get('/cases', needs('case.read'), async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1) || 1)
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 25) || 25))
      const where = ['c.deleted_at is null', 'm.user_id = ?']
      const params = [req.me.id]

      if (req.query.status && STATUS_VALUE[req.query.status]) {
        where.push('c.status = ?')
        params.push(STATUS_VALUE[req.query.status])
      }
      if (req.query.priority && PRIORITY_VALUE[req.query.priority]) {
        where.push('c.priority = ?')
        params.push(PRIORITY_VALUE[req.query.priority])
      }
      if (req.query.q) {
        where.push('(c.reference like ? or c.title like ? or c.case_type like ? or u.full_name like ?)')
        const like = `%${req.query.q}%`
        params.push(like, like, like, like)
      }

      const order = SORTS[req.query.sort] ?? SORTS['Updated newest']
      const base = `from cases c
        join case_members m on m.case_id = c.id
        left join users u on u.id = c.lead_user_id
       where ${where.join(' and ')}`

      const [{ total }] = await query(`select count(*) as total ${base}`, params)
      const rows = await query(
        `select c.reference, c.title, c.case_type, c.status, c.priority, c.updated_at,
                c.client_name, c.client_contact,
                coalesce(u.full_name, '') as lead_name,
                (select count(*) from evidence_files e where e.case_id = c.id and e.deleted_at is null) as evidence_count
           ${base}
          order by ${order}
          limit ? offset ?`,
        [...params, pageSize, (page - 1) * pageSize],
      )

      return ok(
        res,
        rows.map((row) => ({
          reference: row.reference,
          title: row.title,
          caseType: row.case_type,
          status: STATUS_LABEL[row.status],
          priority: PRIORITY_LABEL[row.priority],
          lead: row.lead_name,
          evidenceCount: Number(row.evidence_count ?? 0),
          updatedAt: stamp(row.updated_at),
          // Carried on the row so the Edit case modal opens with the client filled in.
          clientName: row.client_name ?? null,
          clientContact: row.client_contact ?? null,
        })),
        { page, pageSize, total: Number(total) },
      )
    } catch (error) {
      next(error)
    }
  })

  /* ---------------------------------------------------------- create case */

  function slugify(title) {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 70)
  }

  /**
   * TRC-YYYY-NNN, generated inside the transaction under a lock on the highest
   * reference of the year, so two people creating a case at the same moment
   * cannot get the same number.
   */
  async function nextReference(connection, year) {
    const [rows] = await connection.query(
      `select reference from cases where reference like ? order by reference desc limit 1 for update`,
      [`TRC-${year}-%`],
    )
    const last = rows.length > 0 ? Number(String(rows[0].reference).slice(-3)) : 0
    return `TRC-${year}-${String(last + 1).padStart(3, '0')}`
  }

  router.post('/cases', needs('case.create'), async (req, res, next) => {
    const details = []
    const title = String(req.body?.title ?? '').trim()
    const caseType = String(req.body?.caseType ?? '').trim()
    const priority = String(req.body?.priority ?? 'Medium').trim()
    const description = String(req.body?.description ?? '').trim()
    const clientName = String(req.body?.clientName ?? '').trim()
    const clientContact = String(req.body?.clientContact ?? '').trim()

    if (!title) details.push({ field: 'title', message: 'Give the case a title.' })
    details.push(...clientFieldErrors(clientName, clientContact))
    if (!CASE_TYPES.includes(caseType)) details.push({ field: 'caseType', message: 'Pick one of the case types.' })
    if (!PRIORITY_VALUE[priority]) details.push({ field: 'priority', message: 'Pick one of the four priorities.' })
    if (details.length > 0) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()
      const year = new Date().getFullYear()
      const reference = await nextReference(connection, year)
      const id = crypto.randomUUID()
      await connection.query(
        `insert into cases (id, reference, slug, title, case_type, priority, status, lead_user_id,
                            summary, client_name, client_contact, findings, tags, created_by)
         values (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, '[]', '[]', ?)`,
        [
          id,
          reference,
          `${slugify(title)}-${reference.slice(-3)}`,
          title,
          caseType,
          PRIORITY_VALUE[priority],
          req.me.id,
          description || null,
          clientName || null,
          clientContact || null,
          req.me.id,
        ],
      )
      await connection.query(
        `insert into case_members (id, case_id, user_id, case_role, added_by) values (?, ?, ?, 'lead', ?)`,
        [crypto.randomUUID(), id, req.me.id, req.me.id],
      )
      await connection.commit()
      dashboardCache.clear()
      await audit(req, 'case.create', 'cases', id, id, { reference })
      return ok(res, { id, reference })
    } catch (error) {
      await connection.rollback()
      return next(error)
    } finally {
      connection.release()
    }
  })

  /* ---------------------------------------------------------- one case */

  router.get('/cases/:ref', needs('case.read'), memberOfCase, async (req, res, next) => {
    try {
      const row = req.caseRow
      const [counts] = await query(
        `select
           (select count(*) from evidence_files e where e.case_id = ? and e.deleted_at is null) as evidence_records,
           (select count(*) from alerts a left join alert_reviews r on r.alert_id = a.id
             where a.case_id = ? and r.id is null) as open_alerts`,
        [row.id, row.id],
      )
      const [lead] = await query(`select full_name from users where id = ?`, [row.lead_user_id])
      return ok(res, {
        case: {
          id: row.id,
          reference: row.reference,
          title: row.title,
          caseType: row.case_type,
          priority: PRIORITY_LABEL[row.priority],
          status: STATUS_LABEL[row.status],
          leadId: row.lead_user_id,
          leadName: lead?.full_name ?? '',
          summary: row.summary ?? '',
          clientName: row.client_name ?? null,
          clientContact: row.client_contact ?? null,
          tags: [],
          openedAt: stamp(row.opened_at),
          closedAt: stamp(row.closed_at),
          updatedAt: stamp(row.updated_at),
          deletedAt: null,
        },
        evidenceRecords: Number(counts.evidence_records ?? 0),
        openAlerts: Number(counts.open_alerts ?? 0),
      })
    } catch (error) {
      next(error)
    }
  })

  router.patch('/cases/:ref', needs('case.update'), memberOfCase, async (req, res, next) => {
    const details = []
    const title = String(req.body?.title ?? '').trim()
    const caseType = String(req.body?.caseType ?? '').trim()
    const priority = String(req.body?.priority ?? '').trim()
    const status = String(req.body?.status ?? '').trim()
    const description = String(req.body?.description ?? '').trim()
    const clientName = String(req.body?.clientName ?? '').trim()
    const clientContact = String(req.body?.clientContact ?? '').trim()

    if (!title) details.push({ field: 'title', message: 'Give the case a title.' })
    details.push(...clientFieldErrors(clientName, clientContact))
    if (!CASE_TYPES.includes(caseType)) details.push({ field: 'caseType', message: 'Pick one of the case types.' })
    if (!PRIORITY_VALUE[priority]) details.push({ field: 'priority', message: 'Pick one of the four priorities.' })
    if (!STATUS_VALUE[status]) details.push({ field: 'status', message: 'Pick one of the four statuses.' })
    if (details.length > 0) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    try {
      await query(
        `update cases set title = ?, case_type = ?, priority = ?, status = ?, summary = ?,
                          client_name = ?, client_contact = ?,
                          closed_at = if(? = 'closed', coalesce(closed_at, now(6)), null)
          where id = ?`,
        [
          title,
          caseType,
          PRIORITY_VALUE[priority],
          STATUS_VALUE[status],
          description || null,
          clientName || null,
          clientContact || null,
          STATUS_VALUE[status],
          req.caseRow.id,
        ],
      )
      dashboardCache.clear()
      await audit(req, 'case.update', 'cases', req.caseRow.id, req.caseRow.id, { status })
      return ok(res, { reference: req.caseRow.reference })
    } catch (error) {
      next(error)
    }
  })

  router.post('/cases/:ref/archive', needs('case.close'), memberOfCase, async (req, res, next) => {
    try {
      await query(`update cases set deleted_at = now(6) where id = ?`, [req.caseRow.id])
      dashboardCache.clear()
      await audit(req, 'case.archive', 'cases', req.caseRow.id, req.caseRow.id, {})
      return ok(res, { reference: req.caseRow.reference })
    } catch (error) {
      next(error)
    }
  })

  /* ------------------------------------------------------------- the tabs */

  router.get('/cases/:ref/notes', needs('case.read'), memberOfCase, async (req, res, next) => {
    try {
      const rows = await query(
        `select n.body, n.pinned, n.created_at, n.author_id, coalesce(u.full_name, '') as author_name
           from case_notes n left join users u on u.id = n.author_id
          where n.case_id = ? order by n.created_at desc`,
        [req.caseRow.id],
      )
      return ok(res, rows.map((row) => ({
        caseRef: req.caseRow.reference,
        authorId: row.author_id,
        authorName: row.author_name,
        body: row.body,
        pinned: Boolean(row.pinned),
        createdAt: stamp(row.created_at),
      })))
    } catch (error) {
      next(error)
    }
  })

  router.post('/cases/:ref/notes', needs('case.update'), memberOfCase, async (req, res, next) => {
    const body = String(req.body?.body ?? '').trim()
    if (!body) return fail(res, 422, 'VALIDATION_FAILED', 'Write the note first.', [{ field: 'body', message: 'Write the note first.' }])
    try {
      const id = crypto.randomUUID()
      await query(`insert into case_notes (id, case_id, author_id, body) values (?, ?, ?, ?)`, [id, req.caseRow.id, req.me.id, body])
      await audit(req, 'case.note.create', 'case_notes', id, req.caseRow.id, {})
      return ok(res, { id })
    } catch (error) {
      next(error)
    }
  })

  router.get('/cases/:ref/members', needs('case.read'), memberOfCase, async (req, res, next) => {
    try {
      const rows = await query(
        `select m.user_id, m.case_role, m.added_at, coalesce(u.full_name, '') as full_name, coalesce(r.code, '') as role_code
           from case_members m
           left join users u on u.id = m.user_id
           left join roles r on r.id = u.role_id
          where m.case_id = ? order by m.added_at`,
        [req.caseRow.id],
      )
      return ok(res, rows.map((row) => ({
        caseRef: req.caseRow.reference,
        userId: row.user_id,
        userName: row.full_name,
        caseRole: row.case_role,
        workspaceRole: row.role_code ? row.role_code.charAt(0).toUpperCase() + row.role_code.slice(1) : '',
        access: row.case_role === 'observer' ? 'Read only' : 'Read and write',
        addedAt: stamp(row.added_at),
      })))
    } catch (error) {
      next(error)
    }
  })

  /** The evidence module owns the rows; this is the pass-through it asked for. */
  router.get('/cases/:ref/evidence', needs('evidence.read'), memberOfCase, async (req, res, next) => {
    try {
      const rows = await query(
        `select e.reference, e.file_name, e.kind, e.mime_type, e.size_bytes, e.status, e.version_label, e.uploaded_at,
                coalesce(u.full_name, '') as uploader, coalesce(h.digest, '') as sha256
           from evidence_files e
           left join users u on u.id = e.uploaded_by
           left join evidence_hashes h on h.evidence_id = e.id and h.is_primary = 1 and h.algorithm = 'sha256'
          where e.case_id = ? and e.deleted_at is null
          order by e.uploaded_at desc`,
        [req.caseRow.id],
      )
      return ok(res, rows.map((row) => ({
        reference: row.reference,
        caseRef: req.caseRow.reference,
        fileName: row.file_name,
        kind: row.kind,
        mimeType: row.mime_type,
        sizeBytes: Number(row.size_bytes),
        status: EVIDENCE_LABEL[row.status],
        versionLabel: row.version_label,
        uploadedByName: row.uploader,
        uploadedAt: stamp(row.uploaded_at),
        sha256: row.sha256,
      })))
    } catch (error) {
      next(error)
    }
  })

  router.get('/cases/:ref/alerts', needs('logs.read'), memberOfCase, async (req, res, next) => {
    try {
      const rows = await query(
        `select a.reference, a.severity, a.title, a.detail, a.raised_at, r.decision
           from alerts a
           left join alert_reviews r on r.alert_id = a.id
          where a.case_id = ? order by a.raised_at desc`,
        [req.caseRow.id],
      )
      return ok(res, rows.map((row) => ({
        reference: row.reference,
        caseRef: req.caseRow.reference,
        severity: PRIORITY_LABEL[row.severity],
        title: row.title,
        detail: row.detail,
        raisedAt: stamp(row.raised_at),
        reviewed: Boolean(row.decision),
        decision: row.decision ?? null,
      })))
    } catch (error) {
      next(error)
    }
  })

  /** Timeline tab: the timeline module's rows, read-only here. */
  router.get('/cases/:ref/timeline', needs('timeline.read'), memberOfCase, async (req, res, next) => {
    try {
      const rows = await query(
        `select reference, occurred_at, category, title, detail
           from timeline_events where case_id = ? order by occurred_at desc limit 20`,
        [req.caseRow.id],
      )
      return ok(res, rows.map((row) => ({
        reference: row.reference,
        occurredAt: stamp(row.occurred_at),
        category: row.category,
        title: row.title,
        detail: row.detail ?? '',
      })))
    } catch (error) {
      next(error)
    }
  })

  /** Reports tab: the reports module's rows, read-only here. */
  router.get('/cases/:ref/reports', needs('report.write'), memberOfCase, async (req, res, next) => {
    try {
      const rows = await query(
        `select reference, title, status, finalised_at from reports where case_id = ? order by created_at desc`,
        [req.caseRow.id],
      )
      return ok(res, rows.map((row) => ({
        reference: row.reference,
        title: row.title,
        status: row.status === 'final' ? 'Final' : 'Draft',
        finalisedAt: stamp(row.finalised_at),
      })))
    } catch (error) {
      next(error)
    }
  })

  /* ---------------------------------------------------- the top bar search */

  router.get('/search', needs('case.read'), async (req, res, next) => {
    const text = String(req.query.q ?? '').trim()
    if (!text) return ok(res, { cases: [], evidence: [] })
    try {
      const like = `%${text}%`
      const cases = await query(
        `select c.reference, c.title from cases c
           join case_members m on m.case_id = c.id and m.user_id = ?
          where c.deleted_at is null and (c.reference like ? or c.title like ?)
          order by c.updated_at desc limit 5`,
        [req.me.id, like, like],
      )
      const evidence = await query(
        `select e.reference, e.file_name from evidence_files e
           join case_members m on m.case_id = e.case_id and m.user_id = ?
          where e.deleted_at is null and (e.reference like ? or e.file_name like ?)
          order by e.uploaded_at desc limit 5`,
        [req.me.id, like, like],
      )
      return ok(res, {
        cases: cases.map((row) => ({ reference: row.reference, title: row.title })),
        evidence: evidence.map((row) => ({ reference: row.reference, fileName: row.file_name })),
      })
    } catch (error) {
      next(error)
    }
  })

  /* ------------------------------------------------------------- errors */

  router.use((error, _req, res, _next) => {
    console.error('[pack02]', error)
    return fail(res, 500, 'SERVER_ERROR', 'Something went wrong. Please try again.')
  })

  return router
}

export default createPack02Router
