/**
 * TRACEMIND IN DEMO MODE - the same rows, read from memory instead of TiDB.
 *
 * TraceMind's own retrieval (tracemind/server/retrieval.mjs) is SQL, and demo
 * mode has no database. This module answers the same three shapes of question
 * from server/demo/store.ts, and returns the same object the SQL version
 * returns, so prompt.mjs, llm.mjs and the page cannot tell the difference:
 *
 *   { intent, reference, bundle, sources, counts, filters?, search?, near? }
 *
 * The row keys are the database's snake_case keys on purpose: the prompt is
 * written against those keys.
 */
import * as store from '../demo/store.js'

const CASE_REF = /\bTRC-\d{4}-\d{3}\b/i
const LIMITS = { evidence: 12, custody: 15, comparisons: 5, alerts: 5, logs: 8, notes: 5 }

const DB_STATUS: Record<string, string> = {
  Open: 'open',
  'In Progress': 'in_progress',
  'Under Review': 'under_review',
  Closed: 'closed',
}

const DB_ACTION: Record<string, string> = {
  upload: 'uploaded',
  hash: 'hashed',
  view: 'viewed',
  download: 'downloaded',
  compare: 'compared',
  export: 'exported',
  delete: 'deleted',
  verify: 'hash_reverified',
  analyse: 'analysed',
}

const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }

export function caseRefIn(question: string): string | null {
  const match = String(question || '').match(CASE_REF)
  return match ? match[0].toUpperCase() : null
}

const live = () => store.cases.filter((row) => !row.deletedAt)

function caseRow(row: store.DemoCase) {
  return {
    id: row.id,
    reference: row.reference,
    slug: row.reference.toLowerCase(),
    title: row.title,
    case_type: row.caseType,
    priority: row.priority.toLowerCase(),
    status: DB_STATUS[row.status] ?? row.status.toLowerCase(),
    summary: row.summary,
    opened_at: row.openedAt,
    closed_at: row.closedAt,
    findings: '[]',
    tags: JSON.stringify(row.tags ?? []),
    lead_name: row.leadName || null,
  }
}

function listRow(row: store.DemoCase) {
  return {
    reference: row.reference,
    title: row.title,
    case_type: row.caseType,
    priority: row.priority.toLowerCase(),
    status: DB_STATUS[row.status] ?? row.status.toLowerCase(),
    opened_at: row.openedAt,
    closed_at: row.closedAt,
    lead_name: row.leadName || null,
    evidence_count: store.evidenceFor(row.reference).length,
    alert_count: store.alertsOf(row.reference).length,
  }
}

function listCases({ status, priority, text }: { status?: string | null; priority?: string | null; text?: string }) {
  let rows = live()
  if (status) rows = rows.filter((row) => (DB_STATUS[row.status] ?? '') === status)
  if (priority) rows = rows.filter((row) => row.priority.toLowerCase() === priority)
  if (text) {
    const words = String(text)
      .toLowerCase()
      .split(/\s+/)
      .filter((word) => word.length > 2)
      .slice(0, 5)
    for (const word of words) {
      rows = rows.filter((row) =>
        [row.title, row.summary, row.caseType, (row.tags ?? []).join(' ')].some((value) =>
          String(value ?? '').toLowerCase().includes(word),
        ),
      )
    }
  }
  const cases = rows
    .slice()
    .sort((a, b) => {
      const rank = (PRIORITY_RANK[a.priority.toLowerCase()] ?? 9) - (PRIORITY_RANK[b.priority.toLowerCase()] ?? 9)
      return rank !== 0 ? rank : a.openedAt < b.openedAt ? 1 : -1
    })
    .slice(0, 20)
    .map(listRow)

  const groups = new Map<string, { status: string; priority: string; n: number }>()
  for (const row of live()) {
    const status = DB_STATUS[row.status] ?? row.status.toLowerCase()
    const priority = row.priority.toLowerCase()
    const key = `${status}|${priority}`
    const found = groups.get(key)
    if (found) found.n += 1
    else groups.set(key, { status, priority, n: 1 })
  }
  const totals = [...groups.values()].sort((a, b) =>
    a.status === b.status ? a.priority.localeCompare(b.priority) : a.status.localeCompare(b.status),
  )
  return { cases, totals }
}

function caseBundle(row: store.DemoCase) {
  const evidence = store
    .evidenceFor(row.reference)
    .slice()
    .sort((a, b) => (a.uploadedAt < b.uploadedAt ? -1 : 1))
    .slice(0, LIMITS.evidence)
    .map((item) => ({
      reference: item.reference,
      file_name: item.fileName,
      kind: item.kind,
      size_bytes: item.sizeBytes,
      status: item.status,
      uploaded_at: store.stamp(item.uploadedAt),
      sha256: item.sha256 || null,
    }))

  // custodyFor() takes an evidence reference, so the case's rows are picked here.
  const custody = store.custody
    .filter((item) => item.caseRef === row.reference)
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, LIMITS.custody)
    .map((item) => ({
      chain_seq: Number(item.reference.slice(4)) || 0,
      occurred_at: store.stamp(item.at),
      action: DB_ACTION[item.action] ?? item.action,
      actor_label: item.user,
      evidence_ref: item.evidenceRef,
    }))

  const comparisons = store.comparisonsOf(row.reference).slice(0, LIMITS.comparisons).map((item) => ({
    reference: item.reference,
    outcome: item.outcome,
    mode: item.mode,
    lines_added: item.linesAdded,
    lines_removed: item.linesRemoved,
    lines_changed: item.linesChanged,
    summary: item.summary,
    evidence_a: item.evidenceARef,
    evidence_b: item.evidenceBRef,
  }))

  const alerts = store.alertsOf(row.reference).slice(0, LIMITS.alerts).map((item) => ({
    reference: item.reference,
    severity: item.severity.toLowerCase(),
    title: item.title,
    raised_at: item.raisedAt,
    rule_code: null,
    review_count: item.reviewed ? 1 : 0,
  }))

  // The log module (pack 05) is not merged, so demo mode holds no log events.
  const logs: { event_code: string; event_label: string; status: string; n: number; first_seen: string; last_seen: string }[] = []

  const notes = store.notesOf(row.reference).slice(0, LIMITS.notes).map((item) => ({
    body: item.body,
    pinned: item.pinned,
    created_at: store.stamp(item.createdAt),
    author: item.authorName,
  }))

  const members = store.membersOf(row.reference).map((item) => ({ full_name: item.userName, case_role: item.caseRole }))

  const counts = {
    evidence: evidence.length,
    custody: custody.length,
    comparisons: comparisons.length,
    alerts: alerts.length,
    log_shapes: logs.length,
    notes: notes.length,
  }

  return { kase: caseRow(row), evidence, custody, comparisons, alerts, logs, notes, members, counts }
}

function statusWord(text: string): string | null {
  const value = text.toLowerCase()
  if (value.includes('in progress') || value.includes('in_progress')) return 'in_progress'
  if (value.includes('under review') || value.includes('under_review')) return 'under_review'
  if (value.includes('closed')) return 'closed'
  if (value.includes('open')) return 'open'
  return null
}

function priorityWord(text: string): string | null {
  const value = text.toLowerCase()
  for (const word of ['critical', 'high', 'medium', 'low']) if (value.includes(word)) return word
  return null
}

/** The same entry point as retrieve(), answered from memory. */
export function retrieveFromDemo(question: string, caseReference?: string | null) {
  const reference = (caseReference || caseRefIn(question) || '').trim()
  const sources: { table: string; reference: string | null; label: string }[] = []

  if (reference) {
    const row = store.cases.find((item) => item.reference.toUpperCase() === reference.toUpperCase() && !item.deletedAt)
    if (!row) {
      const near = live()
        .slice()
        .sort(
          (a, b) =>
            Math.abs(Number(a.reference.slice(-3)) - Number(reference.slice(-3))) -
            Math.abs(Number(b.reference.slice(-3)) - Number(reference.slice(-3))),
        )
        .slice(0, 3)
        .map((item) => ({ reference: item.reference, title: item.title }))
      return { intent: 'missing_case', reference, bundle: null, sources: [], counts: {}, near }
    }
    const bundle = caseBundle(row)
    sources.push({ table: 'cases', reference: row.reference, label: row.title })
    for (const item of bundle.evidence) sources.push({ table: 'evidence_files', reference: item.reference, label: item.file_name })
    for (const item of bundle.alerts) sources.push({ table: 'alerts', reference: item.reference, label: item.title })
    for (const item of bundle.comparisons) sources.push({ table: 'comparisons', reference: item.reference, label: item.outcome })
    for (const item of bundle.notes) sources.push({ table: 'case_notes', reference: null, label: 'note by ' + item.author })
    return { intent: 'case', reference: row.reference, bundle, sources, counts: bundle.counts }
  }

  const status = statusWord(question)
  const priority = priorityWord(question)
  const wantsList = Boolean(status || priority) || /how many|which|list|show|cases?\b/i.test(question)

  if (wantsList) {
    const { cases, totals } = listCases({ status, priority })
    for (const item of cases) sources.push({ table: 'cases', reference: item.reference, label: item.title })
    return {
      intent: 'list',
      bundle: { cases, totals },
      sources,
      counts: { cases: cases.length },
      filters: { status, priority },
    }
  }

  const words = question.replace(/[^\p{L}\p{N} ]+/gu, ' ').trim()
  const { cases, totals } = listCases({ text: words })
  for (const item of cases) sources.push({ table: 'cases', reference: item.reference, label: item.title })
  return { intent: 'search', bundle: { cases, totals }, sources, counts: { cases: cases.length }, search: words }
}

/** The case list the page puts in its dropdown, from memory. */
export function demoCaseList() {
  return live()
    .slice()
    .sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1))
    .slice(0, 100)
    .map((row) => ({
      reference: row.reference,
      title: row.title,
      status: DB_STATUS[row.status] ?? row.status.toLowerCase(),
      priority: row.priority.toLowerCase(),
    }))
}
