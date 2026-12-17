/**
 * DEMO API - every route the merged app uses, answered from server/demo/store.ts.
 *
 * The response shapes are the same as the two real server paths:
 *   pack 02 (server/pack02-api.mjs)      -> /dashboard, /cases...
 *   pack 03 (server/routes/*.ts)         -> /evidence, /custody...
 * so the pages do not know which mode they are in. The only difference is where
 * the records live: memory here, TiDB in live mode.
 */
import { Router, type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import * as store from './store.js'

const ok = (res: Response, data: unknown, meta?: unknown) =>
  res.json(meta ? { data, meta } : { data })

const fail = (res: Response, status: number, code: string, message: string, details: unknown[] = []) =>
  res.status(status).json({ error: { code, message, details } })

const paging = (query: Request['query']) => ({
  page: Math.max(1, Number(query.page ?? 1) || 1),
  pageSize: Math.min(100, Math.max(1, Number(query.pageSize ?? 25) || 25)),
})

const STATUS_LABEL: Record<string, string> = {
  analyzed: 'Analyzed',
  processing: 'Processing',
  queued: 'Queued',
  integrity_flag: 'Integrity flag',
}

/**
 * The two client columns on `cases` (db/schema.sql): varchar(160) and
 * varchar(180), both nullable. Both are optional on the forms, so an empty
 * string is stored as null.
 */
const CLIENT_NAME_MAX = 160
const CLIENT_CONTACT_MAX = 180

/** The field errors the two client fields share between create and edit. */
const clientFieldErrors = (clientName: string, clientContact: string) => {
  const details: { field: string; message: string }[] = []
  if (clientName.length > CLIENT_NAME_MAX) {
    details.push({ field: 'clientName', message: `Keep the client name to ${CLIENT_NAME_MAX} characters or fewer.` })
  }
  if (clientContact.length > CLIENT_CONTACT_MAX) {
    details.push({ field: 'clientContact', message: `Keep the client contact to ${CLIENT_CONTACT_MAX} characters or fewer.` })
  }
  return details
}

export function demoRouter(): Router {
  const router = Router()
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } })
  const me = (res: Response): store.DemoUser => res.locals.u

  /** The permission check both packs use on every route. */
  const need = (code: string) => (req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.u as store.DemoUser | undefined
    if (!user) return fail(res, 401, 'UNAUTHENTICATED', 'Sign in required.')
    if (!user.permissions.includes(code)) {
      return fail(res, 403, 'FORBIDDEN', `This needs ${code}.`)
    }
    next()
  }

  const requireCase = (reference: string, user: store.DemoUser) => {
    const row = store.findCase(reference)
    if (!row || !store.isMember(user.id, reference)) return null
    return row
  }

  /* ------------------------------------------------------------------- me */

  router.get('/me', (req, res) => {
    const user = me(res)
    ok(res, {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      permissions: user.permissions,
      mode: 'demo',
    })
  })

  /* -------------------------------------------------------------- dashboard */

  router.get('/dashboard', need('case.read'), (req, res) => {
    const user = me(res)
    const mine = store.casesFor(user.id)
    const refs = new Set(mine.map((row) => row.reference))
    const evidence = store.evidence.filter((row) => refs.has(row.caseRef))
    const alerts = store.alerts.filter((row) => refs.has(row.caseRef))
    const openAlerts = alerts.filter((row) => !row.reviewed)

    // The seed has no clock, so the seven days end at the newest case in it.
    const newest = mine.reduce((latest, row) => (row.openedAt > latest ? row.openedAt : latest), '2026-01-01 00:00')
    const end = new Date(newest.replace(' ', 'T'))
    const casesPerDay: { day: string; count: number }[] = []
    for (let back = 6; back >= 0; back -= 1) {
      const day = new Date(end)
      day.setDate(end.getDate() - back)
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
      casesPerDay.push({
        day: `${String(day.getDate()).padStart(2, '0')} ${day.toLocaleString('en-GB', { month: 'short' })}`,
        count: mine.filter((row) => row.openedAt.slice(0, 10) === key).length,
      })
    }

    ok(res, {
      counts: {
        totalCases: mine.length,
        activeCases: mine.filter((row) => row.status !== 'Closed').length,
        evidenceFiles: evidence.length,
        filesAnalyzed: evidence.filter((row) => row.status === 'analyzed').length,
        pendingReviews: openAlerts.length,
        criticalAlerts: openAlerts.filter((row) => row.severity === 'Critical').length,
      },
      casesPerDay,
      statusCounts: (['Open', 'In Progress', 'Under Review', 'Closed'] as const).map((status) => ({
        status,
        count: mine.filter((row) => row.status === status).length,
      })),
      pendingReviews: openAlerts.slice(0, 5).map((row) => ({
        reference: row.reference,
        title: row.title,
        severity: row.severity,
        caseRef: row.caseRef,
        raisedAt: row.raisedAt,
      })),
      recentCases: mine
        .slice()
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
        .slice(0, 5)
        .map((row) => ({
          reference: row.reference,
          title: row.title,
          caseType: row.caseType,
          status: row.status,
          priority: row.priority,
          lead: row.leadName,
          evidenceCount: store.evidenceFor(row.reference).length,
          updatedAt: row.updatedAt,
        })),
      waitingOnProcessing: evidence.filter((row) => row.status === 'queued' || row.status === 'processing').length,
      recentActivity: store.notes
        .filter((row) => refs.has(row.caseRef))
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .slice(0, 4)
        .map((row) => ({ caseRef: row.caseRef, body: row.body, author: row.authorName, at: row.createdAt })),
    })
  })

  /* ------------------------------------------------------------------ cases */

  const rowShape = (row: store.DemoCase) => ({
    reference: row.reference,
    title: row.title,
    caseType: row.caseType,
    status: row.status,
    priority: row.priority,
    lead: row.leadName,
    evidenceCount: store.evidenceFor(row.reference).length,
    updatedAt: row.updatedAt,
    // Carried on the row so the Edit case modal opens with the client filled in.
    clientName: row.clientName,
    clientContact: row.clientContact,
  })

  router.get('/cases', need('case.read'), (req, res) => {
    const user = me(res)
    const { page, pageSize } = paging(req.query)
    const text = String(req.query.q ?? '').trim().toLowerCase()
    const status = String(req.query.status ?? '')
    const priority = String(req.query.priority ?? '')
    const sort = String(req.query.sort ?? 'Updated newest')

    let rows = store.casesFor(user.id).filter((row) => {
      if (status && row.status !== status) return false
      if (priority && row.priority !== priority) return false
      if (!text) return true
      return [row.reference, row.title, row.caseType, row.leadName].some((value) => value.toLowerCase().includes(text))
    })

    rows = rows.sort((a, b) => {
      if (sort === 'Created newest') return a.openedAt < b.openedAt ? 1 : -1
      if (sort === 'Case id') return a.reference < b.reference ? -1 : 1
      return a.updatedAt < b.updatedAt ? 1 : -1
    })

    ok(res, rows.slice((page - 1) * pageSize, page * pageSize).map(rowShape), {
      page,
      pageSize,
      total: rows.length,
    })
  })

  /** The case picker on the evidence pages: only the cases this user is in. */
  router.get('/case-options', need('evidence.read'), (req, res) => {
    ok(res, store.casesFor(me(res).id).map((row) => ({ reference: row.reference, title: row.title })))
  })

  router.post('/cases', need('case.create'), (req, res) => {
    const body = req.body ?? {}
    const title = String(body.title ?? '').trim()
    const caseType = String(body.caseType ?? '').trim()
    const priority = String(body.priority ?? 'Medium').trim()
    const description = String(body.description ?? '').trim()
    const clientName = String(body.clientName ?? '').trim()
    const clientContact = String(body.clientContact ?? '').trim()
    const details: unknown[] = []
    if (!title) details.push({ field: 'title', message: 'Give the case a title.' })
    details.push(...clientFieldErrors(clientName, clientContact))
    if (!['Ransomware', 'Data exfiltration', 'Phishing', 'Unauthorised access', 'Policy violation', 'Other'].includes(caseType)) {
      details.push({ field: 'caseType', message: 'Pick one of the case types.' })
    }
    if (!['Low', 'Medium', 'High', 'Critical'].includes(priority)) {
      details.push({ field: 'priority', message: 'Pick one of the four priorities.' })
    }
    if (details.length) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    const created = store.addCase({
      title,
      caseType,
      priority: priority as store.CasePriority,
      description,
      clientName,
      clientContact,
      user: me(res),
    })
    ok(res, { id: created.id, reference: created.reference })
  })

  router.get('/cases/:ref', need('case.read'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    ok(res, {
      case: {
        id: row.id,
        reference: row.reference,
        title: row.title,
        caseType: row.caseType,
        priority: row.priority,
        status: row.status,
        leadId: row.leadId,
        leadName: row.leadName,
        summary: row.summary,
        clientName: row.clientName,
        clientContact: row.clientContact,
        tags: row.tags,
        openedAt: row.openedAt,
        closedAt: row.closedAt,
        updatedAt: row.updatedAt,
        deletedAt: null,
      },
      evidenceRecords: store.evidenceFor(row.reference).length,
      openAlerts: store.alertsOf(row.reference).filter((item) => !item.reviewed).length,
    })
  })

  router.patch('/cases/:ref', need('case.update'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    const body = req.body ?? {}
    const title = String(body.title ?? '').trim()
    const caseType = String(body.caseType ?? '').trim()
    const priority = String(body.priority ?? '').trim()
    const status = String(body.status ?? '').trim()
    const description = String(body.description ?? '').trim()
    const clientName = String(body.clientName ?? '').trim()
    const clientContact = String(body.clientContact ?? '').trim()
    const details: unknown[] = []
    if (!title) details.push({ field: 'title', message: 'Give the case a title.' })
    details.push(...clientFieldErrors(clientName, clientContact))
    if (!['Ransomware', 'Data exfiltration', 'Phishing', 'Unauthorised access', 'Policy violation', 'Other'].includes(caseType)) {
      details.push({ field: 'caseType', message: 'Pick one of the case types.' })
    }
    if (!['Low', 'Medium', 'High', 'Critical'].includes(priority)) {
      details.push({ field: 'priority', message: 'Pick one of the four priorities.' })
    }
    if (!['Open', 'In Progress', 'Under Review', 'Closed'].includes(status)) {
      details.push({ field: 'status', message: 'Pick one of the four statuses.' })
    }
    if (details.length) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    const updated = store.updateCase(row.reference, {
      title,
      caseType,
      priority: priority as store.CasePriority,
      status: status as store.CaseStatus,
      description,
      clientName,
      clientContact,
    })
    ok(res, { reference: updated?.reference ?? row.reference })
  })

  router.post('/cases/:ref/archive', need('case.close'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    store.archiveCase(row.reference)
    ok(res, { reference: row.reference })
  })

  router.get('/cases/:ref/notes', need('case.read'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    ok(
      res,
      store.notesOf(row.reference).map((note) => ({
        caseRef: note.caseRef,
        authorId: note.authorId,
        authorName: note.authorName,
        body: note.body,
        pinned: note.pinned,
        createdAt: note.createdAt,
      })),
    )
  })

  router.post('/cases/:ref/notes', need('case.update'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    const body = String(req.body?.body ?? '').trim()
    if (!body) return fail(res, 422, 'VALIDATION_FAILED', 'Write the note first.', [{ field: 'body', message: 'Write the note first.' }])
    const note = store.addNote(row.reference, body, user)
    ok(res, { id: note.id })
  })

  router.get('/cases/:ref/members', need('case.read'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    ok(res, store.membersOf(row.reference).map((member) => ({ ...member })))
  })

  /** The evidence module owns the rows; this is the pass-through its pages read. */
  router.get('/cases/:ref/evidence', need('evidence.read'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    ok(
      res,
      store
        .evidenceFor(row.reference)
        .slice()
        .sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1))
        .map((item) => ({
          reference: item.reference,
          caseRef: item.caseRef,
          fileName: item.fileName,
          kind: item.kind,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          status: STATUS_LABEL[item.status],
          versionLabel: item.versionLabel,
          uploadedByName: item.uploadedByName,
          uploadedAt: item.uploadedAt,
          sha256: item.sha256,
        })),
    )
  })

  router.get('/cases/:ref/alerts', need('logs.read'), (req, res) => {
    const user = me(res)
    const row = requireCase(req.params.ref, user)
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')
    ok(res, store.alertsOf(row.reference).map((alert) => ({ ...alert })))
  })

  /* --------------------------------------------------------------- evidence */

  const evidenceShape = (row: store.DemoEvidence) => ({
    id: row.id,
    reference: row.reference,
    caseRef: row.caseRef,
    fileName: row.fileName,
    kind: store.kindLabel(row.kind),
    sizeBytes: row.sizeBytes,
    status: row.status,
    versionLabel: row.versionLabel,
    source: row.source,
    description: row.description,
    uploadedAt: row.uploadedAt,
    uploader: row.uploadedByName,
    sha256: row.sha256,
  })

  const recorded = (operationId: string) => store.custody.some((row) => row.operationId === operationId)

  router.get('/evidence', need('evidence.read'), (req, res) => {
    const user = me(res)
    const { page, pageSize } = paging(req.query)
    const mine = new Set(store.casesFor(user.id).map((row) => row.reference))
    const text = String(req.query.q ?? '').toLowerCase()
    const caseRef = String(req.query.caseRef ?? '')
    const kind = String(req.query.kind ?? '').toLowerCase()
    const status = String(req.query.status ?? '')

    const rows = store.evidence
      .filter((row) => mine.has(row.caseRef))
      .filter((row) => (!caseRef || row.caseRef === caseRef) && (!kind || row.kind === kind) && (!status || row.status === status))
      .filter((row) => !text || [row.reference, row.fileName, row.uploadedByName].some((value) => value.toLowerCase().includes(text)))
      .sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1))

    ok(res, rows.slice((page - 1) * pageSize, page * pageSize).map(evidenceShape), {
      page,
      pageSize,
      total: rows.length,
    })
  })

  /** One handler for a new upload and for a new version: bytes, digest, record, custody rows. */
  function ingest(req: Request, res: Response, base?: store.DemoEvidence) {
    const user = me(res)
    const file = req.file
    const body = req.body ?? {}
    const operationId = String(body.operationId ?? '')
    const details: unknown[] = []

    if (!file) details.push({ field: 'file', message: 'Choose a file' })
    if (!operationId) details.push({ field: 'operationId', message: 'Required' })

    let caseRef = base?.caseRef ?? ''
    if (!base) {
      const wanted = String(body.caseRef ?? '')
      const found = wanted ? requireCase(wanted, user) : null
      if (!found) details.push({ field: 'caseRef', message: 'Choose one of your cases' })
      else caseRef = found.reference
    }
    if (details.length) return fail(res, 422, 'VALIDATION_FAILED', 'Please fix the highlighted fields.', details)
    if (recorded(operationId)) return fail(res, 409, 'CONFLICT', 'This operation was already recorded.')

    const buffer = file!.buffer
    const digest = store.sha256(buffer)
    const mismatch = Boolean(body.clientSha256) && body.clientSha256 !== digest
    const key = store.uuid()
    fs.mkdirSync(store.STORAGE_DIR, { recursive: true })
    fs.writeFileSync(path.join(store.STORAGE_DIR, key), buffer)

    const versions = base ? store.versionsOf(base) : []
    const record: store.DemoEvidence = {
      id: store.uuid(),
      reference: store.nextEvidenceRef(),
      caseRef,
      fileName: file!.originalname,
      kind: store.kindOf(file!.originalname),
      mimeType: file!.mimetype || 'application/octet-stream',
      sizeBytes: file!.size,
      status: mismatch ? 'integrity_flag' : 'queued',
      versionLabel: `v${versions.length + 1}`,
      versionGroup: base?.versionGroup ?? store.uuid(),
      source: String(body.source ?? ''),
      description: String(body.description ?? ''),
      uploadedByName: user.name,
      uploadedAt: new Date().toISOString(),
      sha256: digest,
      storageKey: key,
    }
    store.evidence.push(record)
    store.appendCustody({
      caseRef,
      evidenceRef: record.reference,
      action: 'upload',
      user: user.name,
      userId: user.id,
      notes: base ? `New version of ${base.reference}` : 'Evidence uploaded',
      operationId,
      at: record.uploadedAt,
    })
    store.appendCustody({
      caseRef,
      evidenceRef: record.reference,
      action: 'hash',
      user: 'TraceLock',
      notes: 'SHA-256 calculated and stored.',
      operationId: store.uuid(),
      at: new Date(new Date(record.uploadedAt).getTime() + 1).toISOString(),
    })

    res.status(201).json({
      data: {
        ...evidenceShape(record),
        digestMismatch: mismatch ? { browser: body.clientSha256, server: digest } : null,
      },
    })
  }

  router.post('/evidence', need('evidence.upload'), upload.single('file'), (req, res) => ingest(req, res))

  router.post('/evidence/:ref/versions', need('evidence.upload'), upload.single('file'), (req, res) => {
    const row = store.findEvidence(req.params.ref)
    if (!row || !requireCase(row.caseRef, me(res))) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.')
    return ingest(req, res, row)
  })

  router.get('/evidence/:ref', need('evidence.read'), (req, res) => {
    const user = me(res)
    const row = store.findEvidence(req.params.ref)
    if (!row || !requireCase(row.caseRef, user)) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.')
    const operationId = String(req.query.operationId ?? '')
    if (operationId && !recorded(operationId)) {
      store.appendCustody({
        caseRef: row.caseRef,
        evidenceRef: row.reference,
        action: 'view',
        user: user.name,
        userId: user.id,
        notes: 'Evidence record opened',
        operationId,
      })
    }
    ok(res, {
      ...evidenceShape(row),
      versions: store.versionsOf(row).map((item) => ({ reference: item.reference, versionLabel: item.versionLabel })),
    })
  })

  router.get('/evidence/:ref/download', need('evidence.read'), (req, res) => {
    const user = me(res)
    const row = store.findEvidence(req.params.ref)
    const operationId = String(req.query.operationId ?? '')
    if (!row || !requireCase(row.caseRef, user)) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.')
    if (!operationId) return fail(res, 422, 'VALIDATION_FAILED', 'operationId is required.')
    const file = path.join(store.STORAGE_DIR, row.storageKey)
    if (!fs.existsSync(file)) return fail(res, 404, 'NOT_FOUND', 'The stored file is not available.')
    if (recorded(operationId)) return fail(res, 409, 'CONFLICT', 'This download was already recorded.')
    store.appendCustody({
      caseRef: row.caseRef,
      evidenceRef: row.reference,
      action: 'download',
      user: user.name,
      userId: user.id,
      notes: 'Downloaded from the vault',
      operationId,
    })
    res.attachment(row.fileName)
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })

  router.post('/evidence/:ref/verify', need('evidence.read'), (req, res) => {
    const user = me(res)
    const row = store.findEvidence(req.params.ref)
    const operationId = String(req.body?.operationId ?? '')
    if (!row || !requireCase(row.caseRef, user)) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.')
    if (!operationId) return fail(res, 422, 'VALIDATION_FAILED', 'operationId is required.')
    const file = path.join(store.STORAGE_DIR, row.storageKey)
    if (!fs.existsSync(file)) return fail(res, 404, 'NOT_FOUND', 'The stored file is not available.')
    if (recorded(operationId)) return fail(res, 409, 'CONFLICT', 'This check was already recorded.')

    const actual = store.sha256(fs.readFileSync(file))
    const expected = row.sha256
    const match = expected === actual
    store.appendCustody({
      caseRef: row.caseRef,
      evidenceRef: row.reference,
      action: 'verify',
      user: user.name,
      userId: user.id,
      notes: match ? 'Digest matches the stored value.' : 'Different digest, needs review.',
      operationId,
    })
    ok(res, { match, expected, actual, checkedAt: new Date().toISOString() })
  })

  /* ---------------------------------------------------------------- custody */

  const custodyShape = (row: store.DemoCustody) => ({ ...row })

  const filterCustody = (query: Record<string, unknown>, userId: string) => {
    const mine = new Set(store.casesFor(userId).map((row) => row.reference))
    const text = (value: unknown) => String(value ?? '')
    return store.custody
      .filter((row) => mine.has(row.caseRef))
      .filter((row) => {
        if (text(query.evidenceRef) && row.evidenceRef !== text(query.evidenceRef)) return false
        if (text(query.userId) && row.userId !== text(query.userId)) return false
        if (text(query.user) && row.user !== text(query.user)) return false
        if (text(query.action) && row.action !== text(query.action)) return false
        if (text(query.from) && row.at.slice(0, 10) < text(query.from)) return false
        if (text(query.to) && row.at.slice(0, 10) > text(query.to).slice(0, 10)) return false
        return true
      })
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.reference < a.reference ? -1 : 1))
  }

  router.get('/custody', need('custody.read'), (req, res) => {
    const { page, pageSize } = paging(req.query)
    const rows = filterCustody(req.query as Record<string, unknown>, me(res).id)
    ok(res, rows.slice((page - 1) * pageSize, page * pageSize).map(custodyShape), {
      page,
      pageSize,
      total: rows.length,
    })
  })

  router.post('/custody/export', need('custody.export'), (req, res) => {
    const user = me(res)
    const body = req.body ?? {}
    const operationId = String(body.operationId ?? '')
    if (!operationId) return fail(res, 422, 'VALIDATION_FAILED', 'operationId is required.')
    if (recorded(operationId)) return fail(res, 409, 'CONFLICT', 'This export was already recorded.')

    const rows = filterCustody(body, user.id).slice(0, 5000)
    const seen = new Set<string>()
    for (const row of rows) {
      if (seen.has(row.evidenceRef)) continue
      seen.add(row.evidenceRef)
      store.appendCustody({
        caseRef: row.caseRef,
        evidenceRef: row.evidenceRef,
        action: 'export',
        user: user.name,
        userId: user.id,
        notes: `Included in a CSV export of ${rows.length} rows`,
        operationId: `${operationId}-${row.evidenceRef}`,
      })
    }

    const quote = (value: string) => `"${String(value).replace(/"/g, '""')}"`
    const head = ['Record', 'Evidence', 'Action', 'User', 'Timestamp', 'Operation', ...(body.includeNotes ? ['Notes'] : [])]
    const csv = [
      head.join(','),
      ...rows.map((row) =>
        [row.reference, row.evidenceRef, row.action, row.user, row.at, row.operationId, ...(body.includeNotes ? [row.notes] : [])]
          .map(quote)
          .join(','),
      ),
    ].join('\n')
    res.setHeader('X-Row-Count', String(rows.length)).type('text/csv').send(csv)
  })

  return router
}
