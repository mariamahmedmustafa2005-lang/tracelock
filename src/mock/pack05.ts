/**
 * PACK 05 demo records: Log Analysis and the Investigation Timeline.
 *
 * The build pack says the demo data has the same shape as the server answer, so
 * these records are what src/app/api/pack05.ts falls back to when the server is
 * not running. They mirror the seed rows in db/seed.sql (one imported auth log,
 * a burst of failures from one address, an alert raised by the rule) so the two
 * pages can be shown without a database.
 *
 * Writes work here too: importing, saving a note and reviewing an indicator
 * change these arrays, so a demo is not read-only.
 */

export type LogStatus = 'success' | 'failure'
export type TimestampSource = 'recorded' | 'imported' | 'entered'
export type IndicatorState = 'open' | 'confirmed' | 'dismissed' | 'needs_more_data'
export type TimelineCategory = 'evidence' | 'comparison' | 'log' | 'custody' | 'note' | 'report'
export type Severity = 'low' | 'medium' | 'high' | 'critical'

export interface DemoLogEvent {
  id: string
  reference: string
  caseRef: string
  occurredAt: string
  actor: string
  actorIp: string | null
  eventCode: string
  eventLabel: string
  status: LogStatus
  description: string
  sourceFile: string
  note: string | null
}

export interface DemoIndicator {
  id: string
  reference: string
  caseRef: string
  severity: Severity
  title: string
  detail: string
  ruleCode: string
  ruleName: string
  state: IndicatorState
  raisedAt: string
  supportingEventIds: string[]
}

export interface DemoTimelineEntry {
  id: string
  reference: string
  caseRef: string
  category: TimelineCategory
  occurredAt: string
  title: string
  detail: string | null
  timestampSource: TimestampSource
  sourceTable: string | null
  sourceId: string | null
}

/* ------------------------------------------------------------------ records */

let counter = 0
function nextId(prefix: string): string {
  counter += 1
  return `${prefix}-${String(counter).padStart(6, '0')}`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function stamp(day: string, minutes: number): string {
  const hour = Math.floor(minutes / 60)
  const minute = minutes % 60
  return `${day} ${pad(hour)}:${pad(minute)}`
}

/** 24 events: a burst of failures from one address, a success after it, routine logins. */
function buildEvents(caseRef: string, day: string, externalIp: string, sourceFile: string): DemoLogEvent[] {
  const rows: DemoLogEvent[] = []
  const add = (
    minutes: number,
    actor: string,
    ip: string | null,
    eventCode: string,
    eventLabel: string,
    status: LogStatus,
    description: string,
  ) => {
    rows.push({
      id: nextId('ev'),
      reference: `LOG-${caseRef.slice(-3)}${String(rows.length + 1).padStart(4, '0')}`,
      caseRef,
      occurredAt: stamp(day, minutes),
      actor,
      actorIp: ip,
      eventCode,
      eventLabel,
      status,
      description,
      sourceFile,
      note: null,
    })
  }

  for (let i = 0; i < 6; i += 1) {
    add(120 + i, 'admin_ops', externalIp, 'login.failed', 'Login failed', 'failure', 'Failed SSH password attempt')
  }
  add(126, 'admin_ops', externalIp, 'login.success', 'Login succeeded', 'success', 'SSH login accepted after repeated failures')

  const actors = ['dana.reyes', 'omar.haddad', 'lina.farouk', 'svc_backup', 'samir.khoury']
  for (let i = 0; i < 17; i += 1) {
    const actor = actors[i % actors.length]
    add(200 + i * 7, actor, `10.0.1.${10 + (i % 8)}`, 'login.success', 'Login succeeded', 'success', 'Routine interactive login')
  }

  return rows
}

export const DEMO_LOG_EVENTS: DemoLogEvent[] = [
  ...buildEvents('TRC-2026-014', '2026-11-27', '185.220.101.4', 'auth_server_2026-11.csv'),
  ...buildEvents('TRC-2026-001', '2026-11-12', '45.155.205.233', 'fs01_security_2026-11.log'),
]

export const DEMO_INDICATORS: DemoIndicator[] = [
  {
    id: nextId('ind'),
    reference: 'ALT-1042',
    caseRef: 'TRC-2026-014',
    severity: 'high',
    title: 'Repeated failures from 185.220.101.4 (6 in 60m)',
    detail: 'Rule REPEATED_FAILURES: 5 or more failed logins from one address within an hour. A pattern to review, not proof of wrongdoing.',
    ruleCode: 'REPEATED_FAILURES',
    ruleName: 'Repeated failures',
    state: 'open',
    raisedAt: '2026-11-27 02:06',
    supportingEventIds: [],
  },
  {
    id: nextId('ind'),
    reference: 'ALT-1043',
    caseRef: 'TRC-2026-014',
    severity: 'critical',
    title: 'Success after repeated failures from 185.220.101.4',
    detail: 'Rule SUCCESS_AFTER_FAILURES: a successful login following repeated failures from the same address. A pattern to review, not proof of wrongdoing.',
    ruleCode: 'SUCCESS_AFTER_FAILURES',
    ruleName: 'Success after repeated failures',
    state: 'open',
    raisedAt: '2026-11-27 02:06',
    supportingEventIds: [],
  },
  {
    id: nextId('ind'),
    reference: 'ALT-1038',
    caseRef: 'TRC-2026-001',
    severity: 'high',
    title: 'Repeated failures from 45.155.205.233 (6 in 60m)',
    detail: 'Rule REPEATED_FAILURES: 5 or more failed logins from one address within an hour. A pattern to review, not proof of wrongdoing.',
    ruleCode: 'REPEATED_FAILURES',
    ruleName: 'Repeated failures',
    state: 'open',
    raisedAt: '2026-11-12 02:06',
    supportingEventIds: [],
  },
]

export const DEMO_TIMELINE: DemoTimelineEntry[] = [
  {
    id: nextId('tl'),
    reference: 'TL-1001',
    caseRef: 'TRC-2026-014',
    category: 'note',
    occurredAt: '2026-11-27 03:15',
    title: 'Initial review started',
    detail: 'Initial review started on the suspicious SSH burst.',
    timestampSource: 'entered',
    sourceTable: null,
    sourceId: null,
  },
  {
    id: nextId('tl'),
    reference: 'TL-1002',
    caseRef: 'TRC-2026-014',
    category: 'log',
    occurredAt: '2026-11-27 02:06',
    title: 'Login succeeded (admin_ops, 185.220.101.4)',
    detail: 'Imported from auth_server_2026-11.csv.',
    timestampSource: 'imported',
    sourceTable: 'log_events',
    sourceId: null,
  },
  {
    id: nextId('tl'),
    reference: 'TL-1003',
    caseRef: 'TRC-2026-014',
    category: 'evidence',
    occurredAt: '2026-11-26 16:40',
    title: 'auth_server_2026-11.csv added to the evidence vault',
    detail: 'Uploaded by Dana Reyes.',
    timestampSource: 'recorded',
    sourceTable: 'evidence_files',
    sourceId: null,
  },
  {
    id: nextId('tl'),
    reference: 'TL-1004',
    caseRef: 'TRC-2026-014',
    category: 'custody',
    occurredAt: '2026-11-26 16:41',
    title: 'Evidence hashed',
    detail: 'SHA-256 recorded for auth_server_2026-11.csv.',
    timestampSource: 'recorded',
    sourceTable: 'custody_events',
    sourceId: null,
  },
  {
    id: nextId('tl'),
    reference: 'TL-1005',
    caseRef: 'TRC-2026-001',
    category: 'note',
    occurredAt: '2026-11-12 07:10',
    title: 'Initial review started',
    detail: 'Backups were reachable from the same server account. Pulling the security log next.',
    timestampSource: 'entered',
    sourceTable: null,
    sourceId: null,
  },
]

/* ------------------------------------------------------------- demo writes */

const generatedTimeline = new Map<string, DemoTimelineEntry[]>()

/**
 * Same idea for the timeline: a case with no seeded entries gets a short one
 * built from its own demo log rows, so the page shows the three timestamp
 * sources instead of an empty screen.
 */
export function demoTimelineFor(caseRef: string): DemoTimelineEntry[] {
  const seeded = DEMO_TIMELINE.filter((row) => row.caseRef === caseRef)
  if (seeded.length > 0) return seeded
  const cached = generatedTimeline.get(caseRef)
  if (cached) return cached

  const events = demoEventsFor(caseRef)
  const failures = events.filter((row) => row.status === 'failure')
  const built: DemoTimelineEntry[] = []
  const addEntry = (entry: Omit<DemoTimelineEntry, 'id' | 'reference'>) => {
    built.push({ ...entry, id: nextId('tl'), reference: `TL-${3000 + built.length}` })
  }

  if (failures.length > 0) {
    const first = failures[0]
    const last = failures[failures.length - 1]
    addEntry({
      caseRef,
      category: 'log',
      occurredAt: first.occurredAt,
      title: `${first.eventLabel} (${first.actor})`,
      detail: first.description,
      timestampSource: 'imported',
      sourceTable: 'log_events',
      sourceId: first.id,
    })
    addEntry({
      caseRef,
      category: 'log',
      occurredAt: last.occurredAt,
      title: `${last.eventLabel} (${last.actor})`,
      detail: last.description,
      timestampSource: 'imported',
      sourceTable: 'log_events',
      sourceId: last.id,
    })
  }

  const newest = events[events.length - 1]
  addEntry({
    caseRef,
    category: 'note',
    occurredAt: newest ? newest.occurredAt : '2026-11-20 04:30',
    title: 'Initial review started',
    detail: 'Opened the imported log and started with the failed logins.',
    timestampSource: 'entered',
    sourceTable: null,
    sourceId: null,
  })

  generatedTimeline.set(caseRef, built)
  DEMO_TIMELINE.push(...built)
  return built
}

const generated = new Map<string, DemoLogEvent[]>()

/**
 * Any case can be shown in demo mode: a case without seeded rows gets the same
 * auth-log pattern built from its own reference, so the page is never a dead end
 * when no server is running. Seeded cases keep their rows.
 */
export function demoEventsFor(caseRef: string): DemoLogEvent[] {
  const seeded = DEMO_LOG_EVENTS.filter((row) => row.caseRef === caseRef)
  if (seeded.length > 0) return seeded
  const cached = generated.get(caseRef)
  if (cached) return cached
  const built = buildEvents(caseRef, '2026-11-20', '203.0.113.47', 'auth_server_demo.csv')
  generated.set(caseRef, built)
  DEMO_LOG_EVENTS.push(...built)
  return built
}

export function demoEventById(id: string): DemoLogEvent | undefined {
  return DEMO_LOG_EVENTS.find((row) => row.id === id)
}

export function demoSaveNote(eventId: string, note: string): DemoLogEvent | null {
  const row = demoEventById(eventId)
  if (!row) return null
  row.note = note
  DEMO_TIMELINE.unshift({
    id: nextId('tl'),
    reference: `TL-${2000 + DEMO_TIMELINE.length}`,
    caseRef: row.caseRef,
    category: 'note',
    occurredAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    title: `Investigator note on ${row.reference}`,
    detail: note,
    timestampSource: 'entered',
    sourceTable: 'log_events',
    sourceId: row.id,
  })
  return row
}

export function demoReview(reference: string, decision: IndicatorState, rationale: string): DemoIndicator | null {
  const row = DEMO_INDICATORS.find((candidate) => candidate.reference === reference)
  if (!row) return null
  row.state = decision
  row.detail = `${row.detail} Review: ${rationale}`
  return row
}

export function demoAddTimelineNote(caseRef: string, text: string): DemoTimelineEntry {
  const entry: DemoTimelineEntry = {
    id: nextId('tl'),
    reference: `TL-${2000 + DEMO_TIMELINE.length}`,
    caseRef,
    category: 'note',
    occurredAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    title: 'Investigator note',
    detail: text,
    timestampSource: 'entered',
    sourceTable: null,
    sourceId: null,
  }
  DEMO_TIMELINE.unshift(entry)
  return entry
}

export function demoAddEventToTimeline(caseRef: string, eventId: string): DemoTimelineEntry | null {
  const event = demoEventById(eventId)
  if (!event) return null
  const entry: DemoTimelineEntry = {
    id: nextId('tl'),
    reference: `TL-${2000 + DEMO_TIMELINE.length}`,
    caseRef,
    category: 'log',
    occurredAt: event.occurredAt,
    title: `${event.eventLabel} (${event.actor})`,
    detail: event.description,
    timestampSource: 'imported',
    sourceTable: 'log_events',
    sourceId: event.id,
  }
  DEMO_TIMELINE.unshift(entry)
  return entry
}

export interface DemoImportInput {
  caseRef: string
  fileName: string
  content: string
  columnMapping?: Record<string, string>
}

export interface DemoImportResult {
  importId: string
  fileName: string
  storedCount: number
  rejectedCount: number
  rejectedRows: { line: number; reason: string }[]
}

/** Same rules as the server: a bad row is reported with its line number, never dropped silently. */
export function demoImportLog(input: DemoImportInput): DemoImportResult {
  const lines = input.content.split(/\r?\n/).filter((line) => line.trim().length > 0)
  const rejectedRows: { line: number; reason: string }[] = []
  if (lines.length < 2) return { importId: nextId('imp'), fileName: input.fileName, storedCount: 0, rejectedCount: 0, rejectedRows }

  const headers = lines[0].split(',').map((header) => header.trim().toLowerCase())
  const indexOf = (key: string) => {
    const wanted = (input.columnMapping?.[key] ?? key).toLowerCase()
    return headers.indexOf(wanted)
  }
  const tsIdx = indexOf('timestamp')
  const actorIdx = indexOf('user')
  const ipIdx = indexOf('address')
  const eventIdx = indexOf('event')
  const statusIdx = indexOf('status')
  const descIdx = indexOf('description')

  let stored = 0
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((col) => col.trim())
    const rawTs = tsIdx >= 0 ? cols[tsIdx] : ''
    const parsed = rawTs ? new Date(rawTs.replace(' ', 'T')) : null
    if (!parsed || Number.isNaN(parsed.getTime())) {
      rejectedRows.push({ line: i + 1, reason: 'Invalid or missing timestamp' })
      continue
    }
    const status = (statusIdx >= 0 ? cols[statusIdx] : '').toLowerCase()
    if (status !== 'success' && status !== 'failure') {
      rejectedRows.push({ line: i + 1, reason: 'Status must be "success" or "failure"' })
      continue
    }
    const minutes = parsed.getHours() * 60 + parsed.getMinutes()
    const day = `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`
    DEMO_LOG_EVENTS.push({
      id: nextId('ev'),
      reference: `LOG-IMP${String(DEMO_LOG_EVENTS.length + 1).padStart(4, '0')}`,
      caseRef: input.caseRef,
      occurredAt: stamp(day, minutes),
      actor: actorIdx >= 0 ? cols[actorIdx] || 'unknown' : 'unknown',
      actorIp: ipIdx >= 0 ? cols[ipIdx] || null : null,
      eventCode: eventIdx >= 0 ? cols[eventIdx] || 'log_entry' : 'log_entry',
      eventLabel: eventIdx >= 0 ? cols[eventIdx] || 'Log entry' : 'Log entry',
      status: status as LogStatus,
      description: descIdx >= 0 ? cols[descIdx] || '' : '',
      sourceFile: input.fileName,
      note: null,
    })
    stored += 1
  }

  return {
    importId: nextId('imp'),
    fileName: input.fileName,
    storedCount: stored,
    rejectedCount: rejectedRows.length,
    rejectedRows,
  }
}
