/**
 * REPORTS - the live (TiDB) routes for pack 04.
 *
 *   GET   /api/reports?caseRef=      saved reports, newest first
 *   GET   /api/reports/preview       one section, built from the records now
 *   GET   /api/reports/:ref          one report with its sections
 *   POST  /api/reports               build a Draft from the chosen sections
 *   PATCH /api/reports/:ref          the title, and regenerating a Draft
 *   POST  /api/reports/:ref/finalise lock a Draft, stamp the user and the time
 *
 * The twelve sections are built by server/report-sections.ts, the same functions
 * demo mode calls. This file only loads the records they read and stores the
 * result. Reads evidence_files, evidence_hashes, comparisons, alerts, log_events,
 * timeline_events, custody_events and case_notes; writes reports, report_sections,
 * timeline_events and audit_log.
 */
import { Router } from 'express'
import crypto from 'node:crypto'
import { pool } from '../db.js'
import { appendAuditLog } from '../helpers.js'
import { fail, need, paged, tx, wrap } from '../common.js'
import {
  SECTION_CODES,
  SECTION_DEFS,
  buildSection,
  buildSections,
  sectionHeading,
  type ReportData,
  type SectionCode,
} from '../report-sections.js'

export const reportsRouter = Router()

const iso = (value: any): string => (value ? new Date(value).toISOString() : '')

/** Every record the twelve builders read, for one case. */
export async function loadReportData(caseId: string): Promise<ReportData> {
  const [[caseRow]]: any = await pool.query(
    `select c.reference, c.title, c.case_type caseType, c.status, c.priority, u.full_name lead,
            c.summary, c.tags, c.opened_at openedAt, c.closed_at closedAt
       from cases c left join users u on u.id = c.lead_user_id where c.id = ?`,
    [caseId],
  )
  const [members]: any = await pool.query(
    `select u.full_name name, m.case_role caseRole from case_members m join users u on u.id = m.user_id
      where m.case_id = ? order by m.case_role, u.full_name`,
    [caseId],
  )
  const [evidence]: any = await pool.query(
    `select e.reference, e.file_name fileName, e.kind, e.size_bytes sizeBytes, e.status,
            e.uploaded_at uploadedAt, u.full_name uploader, h.digest
       from evidence_files e
       join users u on u.id = e.uploaded_by
       left join evidence_hashes h on h.evidence_id = e.id and h.is_primary = 1
      where e.case_id = ? and e.deleted_at is null order by e.uploaded_at`,
    [caseId],
  )
  const [comparisons]: any = await pool.query(
    `select cm.reference, ea.reference evidenceA, eb.reference evidenceB, cm.outcome, cm.hash_match hashMatch,
            ha.digest digestA, hb.digest digestB, cm.lines_added linesAdded, cm.lines_removed linesRemoved,
            cm.lines_changed linesChanged, cm.run_at runAt, u.full_name runBy
       from comparisons cm
       join evidence_files ea on ea.id = cm.evidence_a_id
       join evidence_files eb on eb.id = cm.evidence_b_id
       left join evidence_hashes ha on ha.evidence_id = ea.id and ha.is_primary = 1
       left join evidence_hashes hb on hb.evidence_id = eb.id and hb.is_primary = 1
       join users u on u.id = cm.run_by
      where cm.case_id = ? order by cm.run_at`,
    [caseId],
  )
  const [alerts]: any = await pool.query(
    `select a.reference, a.title, a.severity, a.raised_at raisedAt,
            exists(select 1 from alert_reviews r where r.alert_id = a.id) reviewed
       from alerts a where a.case_id = ? order by a.raised_at desc`,
    [caseId],
  )
  const [[logCount]]: any = await pool.query('select count(*) n from log_events where case_id = ?', [caseId])
  const [timeline]: any = await pool.query(
    `select reference, occurred_at occurredAt, category, title, detail, timestamp_source timestampSource
       from timeline_events where case_id = ? order by occurred_at`,
    [caseId],
  )
  const [custody]: any = await pool.query(
    `select action, count(*) n, min(occurred_at) first, max(occurred_at) last
       from custody_events where case_id = ? group by action order by action`,
    [caseId],
  )
  const [notes]: any = await pool.query(
    `select u.full_name author, n.body, n.created_at createdAt, n.pinned
       from case_notes n join users u on u.id = n.author_id
      where n.case_id = ? order by n.created_at desc`,
    [caseId],
  )

  const tags = (() => {
    try {
      const parsed = typeof caseRow.tags === 'string' ? JSON.parse(caseRow.tags) : caseRow.tags
      return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
      return []
    }
  })()

  return {
    case: {
      reference: caseRow.reference,
      title: caseRow.title,
      caseType: caseRow.caseType,
      status: caseRow.status,
      priority: caseRow.priority,
      lead: caseRow.lead ?? '',
      summary: caseRow.summary ?? '',
      tags,
      openedAt: iso(caseRow.openedAt),
      closedAt: caseRow.closedAt ? iso(caseRow.closedAt) : null,
    },
    members: members.map((row: any) => ({ name: row.name, caseRole: row.caseRole })),
    evidence: evidence.map((row: any) => ({
      reference: row.reference,
      fileName: row.fileName,
      kind: row.kind,
      sizeBytes: Number(row.sizeBytes),
      status: row.status,
      uploadedAt: iso(row.uploadedAt),
      uploader: row.uploader,
      digest: row.digest ?? null,
    })),
    comparisons: comparisons.map((row: any) => ({
      reference: row.reference,
      evidenceA: row.evidenceA,
      evidenceB: row.evidenceB,
      outcome: row.outcome,
      hashMatch: row.hashMatch === null ? null : Boolean(row.hashMatch),
      digestA: row.digestA ?? null,
      digestB: row.digestB ?? null,
      linesAdded: Number(row.linesAdded),
      linesRemoved: Number(row.linesRemoved),
      linesChanged: Number(row.linesChanged),
      runAt: iso(row.runAt),
      runBy: row.runBy,
    })),
    alerts: alerts.map((row: any) => ({
      reference: row.reference,
      title: row.title,
      severity: row.severity,
      raisedAt: iso(row.raisedAt),
      reviewed: Boolean(row.reviewed),
    })),
    logEventCount: Number(logCount.n),
    timeline: timeline.map((row: any) => ({
      reference: row.reference,
      occurredAt: iso(row.occurredAt),
      category: row.category,
      title: row.title,
      detail: row.detail ?? null,
      timestampSource: row.timestampSource,
    })),
    custody: custody.map((row: any) => ({
      action: row.action,
      count: Number(row.n),
      first: iso(row.first),
      last: iso(row.last),
    })),
    custodyTotal: custody.reduce((total: number, row: any) => total + Number(row.n), 0),
    notes: notes.map((row: any) => ({
      author: row.author,
      body: row.body,
      createdAt: iso(row.createdAt),
      pinned: Boolean(row.pinned),
    })),
    traceMindEnabled: Boolean(process.env.GEMINI_API_KEY),
  }
}

const RSELECT = `select r.id, r.reference, r.case_id caseId, c.reference caseRef, c.title caseTitle, r.title,
    r.status, r.version, u.full_name author, f.full_name finalisedBy, r.finalised_at finalisedAt,
    r.created_at createdAt, r.updated_at updatedAt
  from reports r
  join cases c on c.id = r.case_id
  join users u on u.id = r.author_id
  left join users f on f.id = r.finalised_by
  where r.case_id in (select case_id from case_members where user_id = ?)`

const shape = (row: any) => ({
  id: row.id,
  reference: row.reference,
  caseRef: row.caseRef,
  caseTitle: row.caseTitle,
  title: row.title,
  status: row.status,
  version: Number(row.version ?? 1),
  author: row.author,
  finalisedBy: row.finalisedBy ?? null,
  finalisedAt: row.finalisedAt ? iso(row.finalisedAt) : null,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
})

async function sectionsOf(reportId: string) {
  const [rows]: any = await pool.query(
    `select section_code sectionCode, heading, body, source_refs sourceRefs, is_generated isGenerated,
            needs_human_input needsHumanInput, sort_order sortOrder
       from report_sections where report_id = ? order by sort_order`,
    [reportId],
  )
  return rows.map((row: any) => {
    let sources: string[] = []
    try {
      const parsed = typeof row.sourceRefs === 'string' ? JSON.parse(row.sourceRefs) : row.sourceRefs
      sources = Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
      sources = []
    }
    return {
      code: row.sectionCode as SectionCode,
      heading: row.heading,
      body: row.body ?? '',
      sources,
      needsHumanInput: Boolean(row.needsHumanInput),
      sortOrder: Number(row.sortOrder),
    }
  })
}

/** The case the request names, if the user is a member of it. Outside the case is a 404. */
async function caseForUser(reference: string, userId: string) {
  const [[row]]: any = await pool.query(
    `select c.id, c.reference, c.title from cases c join case_members m on m.case_id = c.id
      where c.reference = ? and c.deleted_at is null and m.user_id = ?`,
    [reference, userId],
  )
  return row ?? null
}

const cleanCodes = (value: unknown): SectionCode[] => {
  const list = Array.isArray(value) ? value : []
  return SECTION_CODES.filter((code) => list.includes(code))
}

reportsRouter.get(
  '/reports',
  need('report.write'),
  wrap(async (req, res) => {
    const { n, p } = paged(req.query)
    const args: any[] = [res.locals.u.id]
    let clause = ''
    if (req.query.caseRef) {
      clause = ' and c.reference = ?'
      args.push(String(req.query.caseRef))
    }
    if (req.query.status) {
      clause += ' and r.status = ?'
      args.push(String(req.query.status))
    }
    const [rows]: any = await pool.query(
      RSELECT + clause + ' order by r.created_at desc limit ? offset ?',
      [...args, n, (p - 1) * n],
    )
    const [[count]]: any = await pool.query(`select count(*) n from (${RSELECT}${clause}) x`, args)
    const withCounts = await Promise.all(
      rows.map(async (row: any) => {
        const [[sections]]: any = await pool.query('select count(*) n from report_sections where report_id = ?', [row.id])
        return { ...shape(row), sectionCount: Number(sections.n) }
      }),
    )
    res.json({ data: withCounts, meta: { page: p, pageSize: n, total: Number(count.n) } })
  }),
)

/** The twelve sections, so the tick list and the server agree on the words. */
reportsRouter.get(
  '/reports/sections',
  need('report.write'),
  wrap(async (_req, res) => {
    res.json({ data: SECTION_DEFS.map((section) => ({ code: section.code, heading: section.heading, locked: Boolean(section.locked) })) })
  }),
)

reportsRouter.get(
  '/reports/preview',
  need('report.write'),
  wrap(async (req, res) => {
    const caseRef = String(req.query.caseRef ?? '')
    const code = String(req.query.code ?? '')
    if (!caseRef) return fail(res, 422, 'VALIDATION_FAILED', 'Choose a case first.', [{ field: 'caseRef', message: 'Required' }])
    const caseRow = await caseForUser(caseRef, res.locals.u.id)
    if (!caseRow) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    if (!SECTION_CODES.includes(code as SectionCode)) {
      return fail(res, 422, 'VALIDATION_FAILED', 'Unknown section.', [{ field: 'code', message: 'Unknown section' }])
    }
    const data = await loadReportData(caseRow.id)
    const section = buildSection(code as SectionCode, data, {
      reference: '',
      title: `${caseRow.reference} report`,
      author: res.locals.u.name,
      status: 'draft',
      createdAt: new Date().toISOString(),
    })
    res.json({ data: section })
  }),
)

reportsRouter.get(
  '/reports/:ref',
  need('report.write'),
  wrap(async (req, res) => {
    const [[row]]: any = await pool.query(RSELECT + ' and r.reference = ?', [res.locals.u.id, req.params.ref])
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No report with that reference.')
    res.json({ data: { ...shape(row), sections: await sectionsOf(row.id) } })
  }),
)

reportsRouter.post(
  '/reports',
  need('report.write'),
  wrap(async (req, res) => {
    const user = res.locals.u
    const body = req.body ?? {}
    const caseRef = String(body.caseRef ?? '').trim()
    const title = String(body.title ?? '').trim()
    const operationId = String(body.operationId ?? '').trim()
    const codes = cleanCodes(body.sections)

    const details: { field: string; message: string }[] = []
    if (!caseRef) details.push({ field: 'caseRef', message: 'Choose a case' })
    if (!title) details.push({ field: 'title', message: 'Give the report a title' })
    if (!operationId) details.push({ field: 'operationId', message: 'Required' })
    if (details.length) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    const caseRow = await caseForUser(caseRef, user.id)
    if (!caseRow) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

    const data = await loadReportData(caseRow.id)
    const id = crypto.randomUUID()
    let reference = ''

    await tx(async (connection) => {
      const [[max]]: any = await connection.query(
        'select coalesce(max(cast(substr(reference, 5) as unsigned)), 0) + 1 n from reports',
      )
      reference = `RPT-${String(max.n).padStart(4, '0')}`
      const createdAt = new Date().toISOString()
      const sections = buildSections(codes, data, {
        reference,
        title,
        author: user.name,
        status: 'draft',
        createdAt,
      })

      await connection.query(
        `insert into reports (id, reference, case_id, title, status, author_id, version) values (?,?,?,?, 'draft', ?, 1)`,
        [id, reference, caseRow.id, title, user.id],
      )

      let order = 1
      for (const section of sections) {
        await connection.query(
          `insert into report_sections (report_id, sort_order, section_code, heading, body, source_refs, is_generated, needs_human_input)
           values (?,?,?,?,?,?,1,?)`,
          [id, order, section.code, section.heading, section.body, JSON.stringify(section.sources), section.needsHumanInput ? 1 : 0],
        )
        order += 1
      }

      // Generating a report is a recordable event on the case timeline.
      const [[tl]]: any = await connection.query(
        'select coalesce(max(cast(substr(reference, 4) as unsigned)), 0) + 1 n from timeline_events',
      )
      await connection.query(
        `insert into timeline_events (reference, case_id, occurred_at, category, title, detail, timestamp_source, source_table, source_id, created_by)
         values (?,?,?, 'report', ?, ?, 'recorded', 'reports', ?, ?)`,
        [
          `TL-${String(tl.n).padStart(4, '0')}`,
          caseRow.id,
          createdAt.slice(0, 19).replace('T', ' '),
          `Report ${reference} drafted`,
          `${title} - ${sections.length} sections, built from stored records.`,
          id,
          user.id,
        ],
      )
    })

    const [[row]]: any = await pool.query(RSELECT + ' and r.reference = ?', [user.id, reference])
    res.status(201).json({ data: { ...shape(row), sections: await sectionsOf(row.id) } })
  }),
)

reportsRouter.patch(
  '/reports/:ref',
  need('report.write'),
  wrap(async (req, res) => {
    const user = res.locals.u
    const [[row]]: any = await pool.query(RSELECT + ' and r.reference = ?', [user.id, req.params.ref])
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No report with that reference.')
    if (row.status === 'final') {
      return fail(res, 409, 'CONFLICT', 'A final report cannot be edited. Create a new report instead.')
    }

    const body = req.body ?? {}
    const title = body.title === undefined ? row.title : String(body.title).trim()
    if (!title) return fail(res, 422, 'VALIDATION_FAILED', 'Give the report a title.', [{ field: 'title', message: 'Required' }])

    const regenerate = Array.isArray(body.sections)
    let sections: ReturnType<typeof buildSections> | null = null
    if (regenerate) {
      const data = await loadReportData(row.caseId)
      sections = buildSections(cleanCodes(body.sections), data, {
        reference: row.reference,
        title,
        author: row.author,
        status: row.status,
        createdAt: row.createdAt,
      })
    }

    await tx(async (connection) => {
      await connection.query('update reports set title = ?, version = version + 1 where id = ?', [title, row.id])
      if (sections) {
        await connection.query('delete from report_sections where report_id = ?', [row.id])
        let order = 1
        for (const section of sections) {
          await connection.query(
            `insert into report_sections (report_id, sort_order, section_code, heading, body, source_refs, is_generated, needs_human_input)
             values (?,?,?,?,?,?,1,?)`,
            [row.id, order, section.code, section.heading, section.body, JSON.stringify(section.sources), section.needsHumanInput ? 1 : 0],
          )
          order += 1
        }
      }
    })

    const [[fresh]]: any = await pool.query(RSELECT + ' and r.reference = ?', [user.id, row.reference])
    res.json({ data: { ...shape(fresh), sections: await sectionsOf(fresh.id) } })
  }),
)

reportsRouter.post(
  '/reports/:ref/finalise',
  need('report.finalise'),
  wrap(async (req, res) => {
    const user = res.locals.u
    const [[row]]: any = await pool.query(RSELECT + ' and r.reference = ?', [user.id, req.params.ref])
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No report with that reference.')
    if (row.status === 'final') return fail(res, 409, 'CONFLICT', 'This report is already final.')

    await tx(async (connection) => {
      await connection.query("update reports set status = 'final', finalised_by = ?, finalised_at = current_timestamp(6) where id = ?", [
        user.id,
        row.id,
      ])
      await appendAuditLog(connection, {
        userId: user.id,
        action: 'report.finalise',
        table: 'reports',
        targetId: row.id,
        caseId: row.caseId,
        metadata: { reference: row.reference },
      })
    })

    const [[fresh]]: any = await pool.query(RSELECT + ' and r.reference = ?', [user.id, row.reference])
    res.json({ data: { ...shape(fresh), sections: await sectionsOf(fresh.id) } })
  }),
)

export { sectionHeading }
