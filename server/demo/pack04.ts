/**
 * DEMO API for pack 04 - File Comparison and Reports, answered from
 * server/demo/store.ts.
 *
 * The shapes are the same ones server/routes/comparisons.ts and
 * server/routes/reports.ts answer on TiDB, and the rules are the same functions
 * (server/comparison.ts, server/report-sections.ts), so a page cannot tell which
 * mode it is in. Only the storage differs: memory here, tables there.
 */
import { Router, type NextFunction, type Request, type Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import * as store from './store.js'
import { assertTwoDifferentFiles, compareBytes, toHunks, ComparisonError } from '../comparison.js'
import { SECTION_CODES, SECTION_DEFS, buildSection, buildSections, type SectionCode } from '../report-sections.js'

const ok = (res: Response, data: unknown, meta?: unknown) => res.json(meta ? { data, meta } : { data })

const fail = (res: Response, status: number, code: string, message: string, details: unknown[] = []) =>
  res.status(status).json({ error: { code, message, details } })

const paging = (query: Request['query']) => ({
  page: Math.max(1, Number(query.page ?? 1) || 1),
  pageSize: Math.min(100, Math.max(1, Number(query.pageSize ?? 25) || 25)),
})

const outcomeLabel = (outcome: string) =>
  outcome === 'identical' ? 'identical' : outcome === 'different' ? 'different hash' : 'not comparable'

export function demoPack04Router(): Router {
  const router = Router()
  const me = (res: Response): store.DemoUser => res.locals.u

  const need = (code: string) => (req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.u as store.DemoUser | undefined
    if (!user) return fail(res, 401, 'UNAUTHENTICATED', 'Sign in required.')
    if (!user.permissions.includes(code)) return fail(res, 403, 'FORBIDDEN', `This needs ${code}.`)
    next()
  }

  const caseForUser = (reference: string, user: store.DemoUser) =>
    store.findCase(reference) && store.isMember(user.id, reference) ? store.findCase(reference)! : null

  /* ----------------------------------------------------------- comparisons */

  const comparisonShape = (row: store.DemoComparison) => {
    const caseRow = store.findCase(row.caseRef)
    const a = store.findEvidence(row.evidenceARef)
    const b = store.findEvidence(row.evidenceBRef)
    return {
      id: row.id,
      reference: row.reference,
      caseRef: row.caseRef,
      caseTitle: caseRow?.title ?? '',
      evidenceA: { reference: row.evidenceARef, fileName: a?.fileName ?? '', digest: a?.sha256 ?? null },
      evidenceB: { reference: row.evidenceBRef, fileName: b?.fileName ?? '', digest: b?.sha256 ?? null },
      mode: row.mode,
      outcome: row.outcome,
      hashMatch: row.hashMatch,
      linesAdded: row.linesAdded,
      linesRemoved: row.linesRemoved,
      linesChanged: row.linesChanged,
      summary: row.summary,
      notes: row.notes,
      runBy: row.runByName,
      runAt: row.runAt,
    }
  }

  router.get('/comparisons', need('comparison.run'), (req, res) => {
    const user = me(res)
    const { page, pageSize } = paging(req.query)
    const caseRef = String(req.query.caseRef ?? '')
    const outcome = String(req.query.outcome ?? '')
    const rows = store.comparisons
      .filter((row) => store.isMember(user.id, row.caseRef))
      .filter((row) => (!caseRef || row.caseRef === caseRef) && (!outcome || row.outcome === outcome))
      .sort((a, b) => (a.runAt < b.runAt ? 1 : -1))
    ok(res, rows.slice((page - 1) * pageSize, page * pageSize).map(comparisonShape), {
      page,
      pageSize,
      total: rows.length,
    })
  })

  router.get('/comparisons/:ref', need('comparison.run'), (req, res) => {
    const row = store.findComparison(req.params.ref)
    if (!row || !store.isMember(me(res).id, row.caseRef)) {
      return fail(res, 404, 'NOT_FOUND', 'No comparison with that reference.')
    }
    ok(res, {
      ...comparisonShape(row),
      hunks: toHunks(row.diffs),
      diffLineCount: row.diffs.length,
    })
  })

  router.post('/comparisons', need('comparison.run'), (req, res) => {
    const user = me(res)
    const body = req.body ?? {}
    const caseRef = String(body.caseRef ?? '').trim()
    const refA = String(body.evidenceA ?? '').trim()
    const refB = String(body.evidenceB ?? '').trim()
    const operationId = String(body.operationId ?? '').trim()
    const save = body.save !== false

    const details: unknown[] = []
    if (!caseRef) details.push({ field: 'caseRef', message: 'Choose a case' })
    if (!refA) details.push({ field: 'evidenceA', message: 'Choose a file' })
    if (!refB) details.push({ field: 'evidenceB', message: 'Choose a file' })
    if (!operationId) details.push({ field: 'operationId', message: 'Required' })
    if (details.length) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    if (save && !user.permissions.includes('comparison.save')) {
      return fail(res, 403, 'FORBIDDEN', 'Saving a comparison needs comparison.save.')
    }

    const repeated = store.comparisons.find((row) => row.operationId === operationId)
    if (repeated) return ok(res, { ...comparisonShape(repeated), hunks: [], repeated: true })

    const caseRow = caseForUser(caseRef, user)
    if (!caseRow) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

    const read = (item: store.DemoEvidence | undefined) => {
      if (!item || item.caseRef !== caseRow.reference) return null
      const file = path.join(store.STORAGE_DIR, item.storageKey)
      return fs.existsSync(file) ? fs.readFileSync(file) : null
    }
    const inCase = (reference: string) => {
      const item = store.findEvidence(reference)
      return item && item.caseRef === caseRow.reference ? item : null
    }
    const a = inCase(refA)
    const b = inCase(refB)

    if ((refA && !a) || (refB && !b)) {
      const field = !a ? 'evidenceA' : 'evidenceB'
      return fail(res, 422, 'VALIDATION_FAILED', 'Choose two files from the same case.', [
        { field, message: 'This file is not in the chosen case' },
      ])
    }

    const sideA = { id: a!.id, reference: a!.reference, caseRef: a!.caseRef, fileName: a!.fileName, kind: a!.kind, digest: a!.sha256, bytes: read(a!) }
    const sideB = { id: b!.id, reference: b!.reference, caseRef: b!.caseRef, fileName: b!.fileName, kind: b!.kind, digest: b!.sha256, bytes: read(b!) }

    try {
      assertTwoDifferentFiles(sideA, sideB)
    } catch (error) {
      if (error instanceof ComparisonError) return fail(res, error.status, error.code, error.message, error.details)
      throw error
    }

    const result = compareBytes(sideA, sideB)

    // Compare only looks; Save stores. Same split as the live route.
    if (!save) {
      return ok(res, {
        id: '',
        reference: '',
        caseRef: caseRow.reference,
        caseTitle: caseRow.title,
        evidenceA: { reference: sideA.reference, fileName: sideA.fileName, digest: result.digestA },
        evidenceB: { reference: sideB.reference, fileName: sideB.fileName, digest: result.digestB },
        mode: result.mode,
        outcome: result.outcome,
        hashMatch: result.hashMatch,
        linesAdded: result.linesAdded,
        linesRemoved: result.linesRemoved,
        linesChanged: result.linesChanged,
        summary: result.summary,
        notes: result.notes.join('\n'),
        runBy: user.name,
        runAt: new Date().toISOString(),
        hunks: toHunks(result.diffs),
        diffLineCount: result.diffs.length,
        saved: false,
      })
    }

    const row: store.DemoComparison = {
      id: store.uuid(),
      reference: store.nextComparisonRef(),
      caseRef: caseRow.reference,
      evidenceAId: a!.id,
      evidenceBId: b!.id,
      evidenceARef: a!.reference,
      evidenceBRef: b!.reference,
      mode: result.mode,
      outcome: result.outcome,
      hashMatch: result.hashMatch,
      linesAdded: result.linesAdded,
      linesRemoved: result.linesRemoved,
      linesChanged: result.linesChanged,
      summary: result.summary,
      notes: result.notes.join('\n'),
      runById: user.id,
      runByName: user.name,
      runAt: new Date().toISOString(),
      operationId,
      diffs: result.diffs,
    }
    store.comparisons.push(row)
    store.appendCustody({
      caseRef: caseRow.reference,
      evidenceRef: a!.reference,
      action: 'compare',
      user: user.name,
      userId: user.id,
      notes: `Comparison ${row.reference}: ${a!.reference} vs ${b!.reference} (${outcomeLabel(row.outcome)})`,
      operationId,
      at: row.runAt,
    })

    res.status(201).json({
      data: { ...comparisonShape(row), hunks: toHunks(row.diffs), diffLineCount: row.diffs.length },
    })
  })

  /* --------------------------------------------------------------- reports */

  const reportShape = (row: store.DemoReport) => {
    const caseRow = store.findCase(row.caseRef)
    return {
      id: row.id,
      reference: row.reference,
      caseRef: row.caseRef,
      caseTitle: caseRow?.title ?? '',
      title: row.title,
      status: row.status,
      version: row.version,
      author: row.authorName,
      finalisedBy: row.finalisedByName,
      finalisedAt: row.finalisedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      sections: row.sections.map((section) => ({ ...section, sources: [...section.sources] })),
    }
  }

  router.get('/reports', need('report.write'), (req, res) => {
    const user = me(res)
    const { page, pageSize } = paging(req.query)
    const caseRef = String(req.query.caseRef ?? '')
    const status = String(req.query.status ?? '')
    const rows = store.reports
      .filter((row) => store.isMember(user.id, row.caseRef))
      .filter((row) => (!caseRef || row.caseRef === caseRef) && (!status || row.status === status))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    ok(
      res,
      rows.slice((page - 1) * pageSize, page * pageSize).map((row) => ({
        ...reportShape(row),
        sections: undefined,
        sectionCount: row.sections.length,
      })),
      { page, pageSize, total: rows.length },
    )
  })

  router.get('/reports/sections', need('report.write'), (_req, res) => {
    ok(
      res,
      SECTION_DEFS.map((section) => ({ code: section.code, heading: section.heading, locked: Boolean(section.locked) })),
    )
  })

  router.get('/reports/preview', need('report.write'), (req, res) => {
    const caseRef = String(req.query.caseRef ?? '')
    const code = String(req.query.code ?? '')
    if (!caseRef) return fail(res, 422, 'VALIDATION_FAILED', 'Choose a case first.', [{ field: 'caseRef', message: 'Required' }])
    const caseRow = caseForUser(caseRef, me(res))
    if (!caseRow) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    if (!SECTION_CODES.includes(code as SectionCode)) {
      return fail(res, 422, 'VALIDATION_FAILED', 'Unknown section.', [{ field: 'code', message: 'Unknown section' }])
    }
    const section = buildSection(code as SectionCode, store.reportDataFor(caseRow.reference), {
      reference: '',
      title: `${caseRow.reference} report`,
      author: me(res).name,
      status: 'draft',
      createdAt: new Date().toISOString(),
    })
    ok(res, section)
  })

  router.get('/reports/:ref', need('report.write'), (req, res) => {
    const row = store.findReport(req.params.ref)
    if (!row || !store.isMember(me(res).id, row.caseRef)) {
      return fail(res, 404, 'NOT_FOUND', 'No report with that reference.')
    }
    ok(res, reportShape(row))
  })

  router.post('/reports', need('report.write'), (req, res) => {
    const user = me(res)
    const body = req.body ?? {}
    const caseRef = String(body.caseRef ?? '').trim()
    const title = String(body.title ?? '').trim()
    const operationId = String(body.operationId ?? '').trim()
    const requested = Array.isArray(body.sections) ? body.sections.map(String) : []
    const codes = SECTION_CODES.filter((code) => requested.includes(code))

    const details: unknown[] = []
    if (!caseRef) details.push({ field: 'caseRef', message: 'Choose a case' })
    if (!title) details.push({ field: 'title', message: 'Give the report a title' })
    if (!operationId) details.push({ field: 'operationId', message: 'Required' })
    if (details.length) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    const repeated = store.reports.find((row) => row.operationId === operationId)
    if (repeated) return ok(res, reportShape(repeated))

    const caseRow = caseForUser(caseRef, user)
    if (!caseRow) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

    const createdAt = new Date().toISOString()
    const reference = store.nextReportRef()
    const sections = buildSections(codes, store.reportDataFor(caseRow.reference), {
      reference,
      title,
      author: user.name,
      status: 'draft',
      createdAt,
    })
    const row: store.DemoReport = {
      id: store.uuid(),
      reference,
      caseRef: caseRow.reference,
      title,
      status: 'draft',
      version: 1,
      authorId: user.id,
      authorName: user.name,
      finalisedById: null,
      finalisedByName: null,
      finalisedAt: null,
      createdAt,
      updatedAt: createdAt,
      operationId,
      sections: sections.map((section, index) => ({
        code: section.code,
        heading: section.heading,
        body: section.body,
        sources: [...section.sources],
        needsHumanInput: section.needsHumanInput,
        sortOrder: index + 1,
      })),
    }
    store.reports.push(row)
    store.addTimeline({
      caseRef: caseRow.reference,
      occurredAt: createdAt,
      category: 'report',
      title: `Report ${reference} drafted`,
      detail: `${title} - ${sections.length} sections, built from stored records.`,
      sourceTable: 'reports',
      sourceId: row.id,
      createdBy: user.id,
    })
    res.status(201).json({ data: reportShape(row) })
  })

  router.patch('/reports/:ref', need('report.write'), (req, res) => {
    const user = me(res)
    const row = store.findReport(req.params.ref)
    if (!row || !store.isMember(user.id, row.caseRef)) {
      return fail(res, 404, 'NOT_FOUND', 'No report with that reference.')
    }
    if (row.status === 'final') {
      return fail(res, 409, 'CONFLICT', 'A final report cannot be edited. Create a new report instead.')
    }
    const body = req.body ?? {}
    const title = body.title === undefined ? row.title : String(body.title).trim()
    if (!title) return fail(res, 422, 'VALIDATION_FAILED', 'Give the report a title.', [{ field: 'title', message: 'Required' }])

    if (Array.isArray(body.sections)) {
      const requested = body.sections.map(String)
      const codes = SECTION_CODES.filter((code) => requested.includes(code))
      const sections = buildSections(codes, store.reportDataFor(row.caseRef), {
        reference: row.reference,
        title,
        author: row.authorName,
        status: row.status,
        createdAt: row.createdAt,
      })
      row.sections = sections.map((section, index) => ({
        code: section.code,
        heading: section.heading,
        body: section.body,
        sources: [...section.sources],
        needsHumanInput: section.needsHumanInput,
        sortOrder: index + 1,
      }))
    }
    row.title = title
    row.version += 1
    row.updatedAt = new Date().toISOString()
    ok(res, reportShape(row))
  })

  router.post('/reports/:ref/finalise', need('report.finalise'), (req, res) => {
    const user = me(res)
    const row = store.findReport(req.params.ref)
    if (!row || !store.isMember(user.id, row.caseRef)) {
      return fail(res, 404, 'NOT_FOUND', 'No report with that reference.')
    }
    if (row.status === 'final') return fail(res, 409, 'CONFLICT', 'This report is already final.')
    row.status = 'final'
    row.finalisedById = user.id
    row.finalisedByName = user.name
    row.finalisedAt = new Date().toISOString()
    row.updatedAt = row.finalisedAt
    store.addTimeline({
      caseRef: row.caseRef,
      occurredAt: row.finalisedAt,
      category: 'report',
      title: `Report ${row.reference} finalised`,
      detail: `${row.title} - locked by ${user.name}.`,
      sourceTable: 'reports',
      sourceId: row.id,
      createdBy: user.id,
    })
    ok(res, reportShape(row))
  })

  return router
}
