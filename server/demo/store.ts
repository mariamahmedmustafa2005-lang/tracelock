/**
 * DEMO STORE - the in-memory database for demo mode.
 *
 * The app runs with no database by default: this module holds the cases,
 * evidence and custody rows in memory, seeded from the same records as
 * db/seed.sql (src/mock/pack02.ts), so pack 02's screens and pack 03's screens
 * show one consistent workspace. Everything resets when the API restarts.
 *
 * It is a stand-in, not a second database: no SQL, no transactions, no hash
 * chain. Live mode uses the real routers in server/routes and server/pack02-api.mjs.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  DEMO_ALERTS,
  DEMO_CASES,
  DEMO_EVIDENCE,
  DEMO_MEMBERS,
  DEMO_NOTES,
  DEMO_USERS,
} from '../../src/mock/pack02.js'
import { MOCK_USERS, ROLE_PERMISSIONS } from '../../src/mock/users.js'

export type Role = 'Admin' | 'Investigator' | 'Analyst' | 'Viewer'
export type CaseStatus = 'Open' | 'In Progress' | 'Under Review' | 'Closed'
export type CasePriority = 'Low' | 'Medium' | 'High' | 'Critical'

export interface DemoUser {
  id: string
  name: string
  email: string
  role: Role
  permissions: string[]
}

export interface DemoCase {
  id: string
  reference: string
  title: string
  caseType: string
  priority: CasePriority
  status: CaseStatus
  leadId: string | null
  leadName: string
  summary: string
  clientName: string | null
  clientContact: string | null
  tags: string[]
  openedAt: string
  closedAt: string | null
  updatedAt: string
  deletedAt: string | null
}

export interface DemoMember {
  caseRef: string
  userId: string
  userName: string
  caseRole: 'lead' | 'member' | 'observer'
  workspaceRole: string
  access: 'Read and write' | 'Read only'
  addedAt: string
}

export interface DemoNote {
  id: string
  caseRef: string
  authorId: string
  authorName: string
  body: string
  pinned: boolean
  createdAt: string
}

export interface DemoAlert {
  reference: string
  caseRef: string
  severity: CasePriority
  title: string
  detail: string
  raisedAt: string
  reviewed: boolean
  decision: string | null
}

export interface DemoEvidence {
  id: string
  reference: string
  caseRef: string
  fileName: string
  kind: string
  mimeType: string
  sizeBytes: number
  status: 'queued' | 'processing' | 'analyzed' | 'integrity_flag'
  versionLabel: string
  versionGroup: string
  source: string
  description: string
  uploadedByName: string
  uploadedAt: string
  sha256: string
  storageKey: string
}

export interface DemoCustody {
  id: string
  reference: string
  caseRef: string
  evidenceRef: string
  action: string
  user: string
  userId: string
  at: string
  operationId: string
  notes: string
  correctsId: string | null
}

export const STORAGE_DIR = process.env.STORAGE_DIR ?? 'storage'

export const sha256 = (value: Buffer | string) => crypto.createHash('sha256').update(value).digest('hex')
export const uuid = () => crypto.randomUUID()

/** The pack's date format: 2026-12-12 09:40, in the server's time zone. */
export function stamp(value: Date | string = new Date()): string {
  const date = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 2026-11-12 07:40 (the seed's format) -> ISO, so the evidence pages format it. */
const isoFromSeed = (value: string) => new Date(value.replace(' ', 'T') + ':00').toISOString()

/* --------------------------------------------------------------------- users */

/** The four sign-in accounts, joined to the seed users by full name. */
export const users: DemoUser[] = MOCK_USERS.map((account) => {
  const seeded = DEMO_USERS.find((row) => row.name === account.name)
  return {
    id: seeded?.id ?? account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    permissions: ROLE_PERMISSIONS[account.role],
  }
})

export const userByEmail = (email: string | undefined): DemoUser | undefined =>
  users.find((user) => user.email.toLowerCase() === String(email ?? '').toLowerCase())

/* --------------------------------------------------------------------- cases */

export const cases: DemoCase[] = DEMO_CASES.map((row) => ({
  ...row,
  clientName: row.clientName ?? null,
  clientContact: row.clientContact ?? null,
  tags: [...row.tags],
}))

export const members: DemoMember[] = DEMO_MEMBERS.map((row) => ({ ...row }))

export const notes: DemoNote[] = DEMO_NOTES.map((row) => ({ ...row, id: uuid() }))

export const alerts: DemoAlert[] = DEMO_ALERTS.map((row) => ({ ...row }))

export const casesFor = (userId: string): DemoCase[] => {
  const refs = new Set(members.filter((row) => row.userId === userId).map((row) => row.caseRef))
  return cases.filter((row) => refs.has(row.reference) && !row.deletedAt)
}

export const isMember = (userId: string, reference: string) =>
  members.some((row) => row.userId === userId && row.caseRef === reference)

export const findCase = (reference: string) =>
  cases.find((row) => row.reference === reference && !row.deletedAt)

export const membersOf = (reference: string) => members.filter((row) => row.caseRef === reference)

export const notesOf = (reference: string) =>
  notes.filter((row) => row.caseRef === reference).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

export const alertsOf = (reference: string) => alerts.filter((row) => row.caseRef === reference)

export function addCase(input: {
  title: string
  caseType: string
  priority: CasePriority
  description: string
  clientName: string
  clientContact: string
  user: DemoUser
}): DemoCase {
  const year = new Date().getFullYear()
  const used = cases
    .filter((row) => row.reference.startsWith(`TRC-${year}-`))
    .map((row) => Number(row.reference.slice(-3)))
  const next = (used.length ? Math.max(...used) : 0) + 1
  const now = stamp()
  const created: DemoCase = {
    id: uuid(),
    reference: `TRC-${year}-${String(next).padStart(3, '0')}`,
    title: input.title,
    caseType: input.caseType,
    priority: input.priority,
    status: 'Open',
    leadId: input.user.id,
    leadName: input.user.name,
    summary: input.description,
    clientName: input.clientName || null,
    clientContact: input.clientContact || null,
    tags: [],
    openedAt: now,
    closedAt: null,
    updatedAt: now,
    deletedAt: null,
  }
  cases.unshift(created)
  members.push({
    caseRef: created.reference,
    userId: input.user.id,
    userName: input.user.name,
    caseRole: 'lead',
    workspaceRole: input.user.role,
    access: 'Read and write',
    addedAt: now,
  })
  return created
}

export function updateCase(
  reference: string,
  input: {
    title: string
    caseType: string
    priority: CasePriority
    status: CaseStatus
    description: string
    clientName: string
    clientContact: string
  },
): DemoCase | undefined {
  const row = findCase(reference)
  if (!row) return undefined
  row.title = input.title
  row.caseType = input.caseType
  row.priority = input.priority
  row.status = input.status
  row.summary = input.description
  row.clientName = input.clientName || null
  row.clientContact = input.clientContact || null
  row.closedAt = input.status === 'Closed' ? row.closedAt ?? stamp() : null
  row.updatedAt = stamp()
  return row
}

export function archiveCase(reference: string): DemoCase | undefined {
  const row = findCase(reference)
  if (!row) return undefined
  row.deletedAt = stamp()
  row.updatedAt = row.deletedAt
  return row
}

export function addNote(reference: string, body: string, user: DemoUser): DemoNote {
  const note: DemoNote = {
    id: uuid(),
    caseRef: reference,
    authorId: user.id,
    authorName: user.name,
    body,
    pinned: false,
    createdAt: stamp(),
  }
  notes.unshift(note)
  const row = findCase(reference)
  if (row) row.updatedAt = note.createdAt
  return note
}

/* ------------------------------------------------------------------ evidence */

export const evidence: DemoEvidence[] = []
export const custody: DemoCustody[] = []

/** File extension -> the database's `kind` word (evidence_files.kind). */
const EXT: Record<string, string> = {
  pdf: 'pdf', docx: 'docx', xlsx: 'xlsx', csv: 'csv', txt: 'txt', png: 'image', jpg: 'image',
  jpeg: 'image', gif: 'image', eml: 'email', msg: 'email', zip: 'archive', rar: 'archive',
  '7z': 'archive', bin: 'binary', exe: 'binary', json: 'other',
}

/** The words the pages show for a kind. */
const KIND_LABEL: Record<string, string> = {
  pdf: 'PDF', docx: 'DOCX', xlsx: 'XLSX', csv: 'CSV', txt: 'TXT', image: 'Image',
  email: 'Email', archive: 'Archive', binary: 'Binary', other: 'Other',
}

export const kindOf = (fileName: string): string =>
  EXT[fileName.split('.').pop()?.toLowerCase() ?? ''] ?? 'other'

export const kindLabel = (kind: string): string => KIND_LABEL[kind] ?? 'Other'

export const evidenceFor = (reference: string) => evidence.filter((row) => row.caseRef === reference)

export const findEvidence = (reference: string) => evidence.find((row) => row.reference === reference)

export const versionsOf = (row: DemoEvidence) =>
  evidence
    .filter((item) => item.versionGroup === row.versionGroup)
    .sort((a, b) => (a.uploadedAt < b.uploadedAt ? -1 : 1))

export function nextEvidenceRef(): string {
  const highest = evidence.reduce((max, row) => Math.max(max, Number(row.reference.slice(4)) || 0), 0)
  return `EVD-${String(highest + 1).padStart(4, '0')}`
}

/* ------------------------------------------------------------------- custody */

/** COC-NNNN counts per case, like chain_seq does in the database. */
export function appendCustody(input: {
  caseRef: string
  evidenceRef: string
  action: string
  user: string
  userId?: string
  notes?: string
  operationId: string
  at?: string
}): DemoCustody {
  const seq = custody.filter((row) => row.caseRef === input.caseRef).length + 1
  const row: DemoCustody = {
    id: uuid(),
    reference: `COC-${String(seq).padStart(4, '0')}`,
    caseRef: input.caseRef,
    evidenceRef: input.evidenceRef,
    action: input.action,
    user: input.user,
    userId: input.userId ?? '',
    at: input.at ?? new Date().toISOString(),
    operationId: input.operationId,
    notes: input.notes ?? '',
    correctsId: null,
  }
  custody.push(row)
  return row
}

export const custodyFor = (reference: string) =>
  custody.filter((row) => row.evidenceRef === reference).sort((a, b) => (a.at < b.at ? 1 : -1))

/* -------------------------------------------------------------------- seeding */

/**
 * Bytes for a seeded record, written once at startup so download, verify and
 * file comparison have real bytes to work with.
 *
 * The content is derived from the record's seed digest, not from its reference,
 * so two records that the seed gives the same digest (EVD-0027 and EVD-0029 are
 * one file stored twice) really do hold the same bytes. That is what makes the
 * seeded "identical" comparison an honest one.
 */
function writeSeedBytes(key: string, seedDigest: string): string {
  fs.mkdirSync(STORAGE_DIR, { recursive: true })
  const count = 6 + (parseInt(seedDigest.slice(0, 2), 16) % 5)
  const lines = ['TraceLock demo file', 'Generated at startup. It is not the original file.', '']
  for (let index = 1; index <= count; index += 1) {
    const from = (index * 4) % 48
    lines.push(`record ${String(index).padStart(2, '0')}: ${seedDigest.slice(from, from + 12)}`)
  }
  lines.push('end of file')
  const body = lines.join('\n') + '\n'
  fs.writeFileSync(path.join(STORAGE_DIR, key), body)
  return sha256(body)
}

let seeded = false

export function seedDemoStore(): void {
  if (seeded) return
  seeded = true
  for (const row of DEMO_EVIDENCE) {
    const key = `demo-${row.reference.toLowerCase()}.bin`
    const actual = writeSeedBytes(key, row.sha256)
    const stored = row.status === 'Integrity flag' ? sha256(`original ${row.reference} ${row.fileName}`) : actual
    const record: DemoEvidence = {
      id: uuid(),
      reference: row.reference,
      caseRef: row.caseRef,
      fileName: row.fileName,
      kind: row.kind,
      mimeType: row.mimeType,
      sizeBytes: fs.statSync(path.join(STORAGE_DIR, key)).size,
      status: row.status === 'Analyzed' ? 'analyzed' : row.status === 'Processing' ? 'processing' : row.status === 'Integrity flag' ? 'integrity_flag' : 'queued',
      versionLabel: row.versionLabel,
      versionGroup: `grp-${row.reference}`,
      source: 'Database seed',
      description: '',
      uploadedByName: row.uploadedByName,
      uploadedAt: isoFromSeed(row.uploadedAt),
      sha256: stored,
      storageKey: key,
    }
    evidence.push(record)
    appendCustody({
      caseRef: record.caseRef,
      evidenceRef: record.reference,
      action: 'upload',
      user: record.uploadedByName,
      userId: DEMO_USERS.find((user) => user.name === record.uploadedByName)?.id ?? '',
      notes: 'Evidence uploaded',
      operationId: uuid(),
      at: record.uploadedAt,
    })
    appendCustody({
      caseRef: record.caseRef,
      evidenceRef: record.reference,
      action: 'hash',
      user: 'TraceLock',
      notes: 'SHA-256 calculated and stored.',
      operationId: uuid(),
      at: new Date(new Date(record.uploadedAt).getTime() + 1000).toISOString(),
    })
    if (record.status === 'integrity_flag') {
      appendCustody({
        caseRef: record.caseRef,
        evidenceRef: record.reference,
        action: 'verify',
        user: 'TraceLock',
        notes: 'Different digest, needs review.',
        operationId: uuid(),
        at: new Date(new Date(record.uploadedAt).getTime() + 2000).toISOString(),
      })
    }
  }
}

seedDemoStore()

/* ===========================================================================
   PACK 04 - file comparison and reports, in memory.
   Same shapes the live routes answer, so the pages do not know the mode.
   =========================================================================== */

import { assertTwoDifferentFiles, compareBytes } from '../comparison.js'
import { buildSections, type ReportData, type SectionCode } from '../report-sections.js'

export interface DemoDiffLine {
  lineType: 'same' | 'added' | 'removed' | 'changed'
  aLineNo: number | null
  bLineNo: number | null
  aText: string | null
  bText: string | null
}

export interface DemoComparison {
  id: string
  reference: string
  caseRef: string
  evidenceAId: string
  evidenceBId: string
  evidenceARef: string
  evidenceBRef: string
  mode: 'text' | 'pdf' | 'binary'
  outcome: 'identical' | 'different' | 'not_comparable'
  hashMatch: boolean | null
  linesAdded: number
  linesRemoved: number
  linesChanged: number
  summary: string
  notes: string
  runById: string
  runByName: string
  runAt: string
  operationId: string
  diffs: DemoDiffLine[]
}

export interface DemoReportSection {
  code: SectionCode
  heading: string
  body: string
  sources: string[]
  needsHumanInput: boolean
  sortOrder: number
}

export interface DemoReport {
  id: string
  reference: string
  caseRef: string
  title: string
  status: 'draft' | 'final'
  version: number
  authorId: string
  authorName: string
  finalisedById: string | null
  finalisedByName: string | null
  finalisedAt: string | null
  createdAt: string
  updatedAt: string
  operationId: string
  sections: DemoReportSection[]
}

export interface DemoTimelineEvent {
  id: string
  reference: string
  caseRef: string
  occurredAt: string
  category: 'evidence' | 'comparison' | 'log' | 'custody' | 'note' | 'report'
  title: string
  detail: string
  timestampSource: 'recorded' | 'imported' | 'entered'
  sourceTable: string | null
  sourceId: string | null
  createdBy: string
}

export const comparisons: DemoComparison[] = []
export const reports: DemoReport[] = []
export const timeline: DemoTimelineEvent[] = []

export const comparisonsOf = (caseRef: string) =>
  comparisons.filter((row) => row.caseRef === caseRef).sort((a, b) => (a.runAt < b.runAt ? 1 : -1))

export const reportsOf = (caseRef: string) =>
  reports.filter((row) => row.caseRef === caseRef).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

export const findComparison = (reference: string) => comparisons.find((row) => row.reference === reference)

export const findReport = (reference: string) => reports.find((row) => row.reference === reference)

export const timelineOf = (caseRef: string) =>
  timeline.filter((row) => row.caseRef === caseRef).sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1))

export function nextComparisonRef(): string {
  const highest = comparisons.reduce((max, row) => Math.max(max, Number(row.reference.slice(4)) || 0), 0)
  return `CMP-${String(highest + 1).padStart(4, '0')}`
}

export function nextReportRef(): string {
  const highest = reports.reduce((max, row) => Math.max(max, Number(row.reference.slice(4)) || 0), 0)
  return `RPT-${String(highest + 1).padStart(4, '0')}`
}

export function nextTimelineRef(): string {
  const highest = timeline.reduce((max, row) => Math.max(max, Number(row.reference.slice(3)) || 0), 0)
  return `TL-${String(highest + 1).padStart(4, '0')}`
}

export function addTimeline(input: {
  caseRef: string
  occurredAt: string
  category: DemoTimelineEvent['category']
  title: string
  detail: string
  sourceTable: string | null
  sourceId: string | null
  createdBy: string
}): DemoTimelineEvent {
  const row: DemoTimelineEvent = {
    id: uuid(),
    reference: nextTimelineRef(),
    caseRef: input.caseRef,
    occurredAt: input.occurredAt,
    category: input.category,
    title: input.title,
    detail: input.detail,
    timestampSource: 'recorded',
    sourceTable: input.sourceTable,
    sourceId: input.sourceId,
    createdBy: input.createdBy,
  }
  timeline.push(row)
  return row
}

/** Every record the twelve section builders read, for one case, from memory. */
export function reportDataFor(caseRef: string): ReportData {
  const row = findCase(caseRef)
  const caseEvidence = evidenceFor(caseRef)
  const caseCustody = custody.filter((item) => item.caseRef === caseRef)
  const byAction = new Map<string, { count: number; first: string; last: string }>()
  for (const item of caseCustody) {
    const current = byAction.get(item.action)
    if (!current) byAction.set(item.action, { count: 1, first: item.at, last: item.at })
    else {
      current.count += 1
      if (item.at < current.first) current.first = item.at
      if (item.at > current.last) current.last = item.at
    }
  }
  return {
    case: {
      reference: row?.reference ?? caseRef,
      title: row?.title ?? '',
      caseType: row?.caseType ?? '',
      status: row?.status ?? '',
      priority: row?.priority ?? '',
      lead: row?.leadName ?? '',
      summary: row?.summary ?? '',
      tags: row?.tags ?? [],
      openedAt: row?.openedAt ?? '',
      closedAt: row?.closedAt ?? null,
    },
    members: membersOf(caseRef).map((member) => ({ name: member.userName, caseRole: member.caseRole })),
    evidence: caseEvidence.map((item) => ({
      reference: item.reference,
      fileName: item.fileName,
      kind: item.kind,
      sizeBytes: item.sizeBytes,
      status: item.status,
      uploadedAt: item.uploadedAt,
      uploader: item.uploadedByName,
      digest: item.sha256,
    })),
    comparisons: comparisonsOf(caseRef).map((item) => ({
      reference: item.reference,
      evidenceA: item.evidenceARef,
      evidenceB: item.evidenceBRef,
      outcome: item.outcome,
      hashMatch: item.hashMatch,
      digestA: evidence.find((file) => file.reference === item.evidenceARef)?.sha256 ?? null,
      digestB: evidence.find((file) => file.reference === item.evidenceBRef)?.sha256 ?? null,
      linesAdded: item.linesAdded,
      linesRemoved: item.linesRemoved,
      linesChanged: item.linesChanged,
      runAt: item.runAt,
      runBy: item.runByName,
    })),
    alerts: alertsOf(caseRef).map((alert) => ({
      reference: alert.reference,
      title: alert.title,
      severity: alert.severity,
      raisedAt: alert.raisedAt,
      reviewed: alert.reviewed,
    })),
    // The log module (pack 05) is not merged, so demo mode holds no log events.
    logEventCount: 0,
    timeline: timelineOf(caseRef).map((item) => ({
      reference: item.reference,
      occurredAt: item.occurredAt,
      category: item.category,
      title: item.title,
      detail: item.detail,
      timestampSource: item.timestampSource,
    })),
    custody: [...byAction].map(([action, value]) => ({ action, ...value })),
    custodyTotal: caseCustody.length,
    notes: notesOf(caseRef).map((note) => ({
      author: note.authorName,
      body: note.body,
      createdAt: note.createdAt,
      pinned: note.pinned,
    })),
    traceMindEnabled: Boolean(process.env.GEMINI_API_KEY),
  }
}

/**
 * Three saved comparisons and two reports, built at startup by the same
 * functions the API uses, so the demo data is honest data.
 *
 * The identical pair is the seed's own duplicate upload: EVD-0027 and EVD-0029
 * are the same file stored twice in TRC-2026-010, so their digests really match.
 */
export function seedPack04(): void {
  if (seededPack04) return
  seededPack04 = true
  const dana = users.find((user) => user.name === 'Dana Reyes') ?? users[0]
  const lina = users.find((user) => user.name === 'Lina Farouk') ?? users[0]

  const run = (
    caseRef: string,
    refA: string,
    refB: string,
    by: DemoUser,
    at: string,
    operationId: string,
  ): DemoComparison | null => {
    const a = findEvidence(refA)
    const b = findEvidence(refB)
    if (!a || !b) return null
    const read = (item: DemoEvidence) => {
      const file = path.join(STORAGE_DIR, item.storageKey)
      return fs.existsSync(file) ? fs.readFileSync(file) : null
    }
    const sideA = { id: a.id, reference: a.reference, caseRef: a.caseRef, fileName: a.fileName, kind: a.kind, digest: a.sha256, bytes: read(a) }
    const sideB = { id: b.id, reference: b.reference, caseRef: b.caseRef, fileName: b.fileName, kind: b.kind, digest: b.sha256, bytes: read(b) }
    assertTwoDifferentFiles(sideA, sideB)
    const result = compareBytes(sideA, sideB)
    const comparison: DemoComparison = {
      id: uuid(),
      reference: nextComparisonRef(),
      caseRef,
      evidenceAId: a.id,
      evidenceBId: b.id,
      evidenceARef: a.reference,
      evidenceBRef: b.reference,
      mode: result.mode,
      outcome: result.outcome,
      hashMatch: result.hashMatch,
      linesAdded: result.linesAdded,
      linesRemoved: result.linesRemoved,
      linesChanged: result.linesChanged,
      summary: result.summary,
      notes: result.notes.join('\n'),
      runById: by.id,
      runByName: by.name,
      runAt: at,
      operationId,
      diffs: result.diffs,
    }
    comparisons.push(comparison)
    appendCustody({
      caseRef,
      evidenceRef: a.reference,
      action: 'compare',
      user: by.name,
      userId: by.id,
      notes: `Comparison ${comparison.reference}: ${a.reference} vs ${b.reference} (${
        result.outcome === 'identical' ? 'identical' : result.outcome === 'different' ? 'different hash' : 'not comparable'
      })`,
      operationId,
      at,
    })
    return comparison
  }

  run('TRC-2026-001', 'EVD-0001', 'EVD-0004', dana, '2026-11-14T09:20:00.000Z', uuid())
  run('TRC-2026-001', 'EVD-0002', 'EVD-0003', dana, '2026-11-15T14:05:00.000Z', uuid())
  run('TRC-2026-010', 'EVD-0027', 'EVD-0029', lina, '2026-06-10T09:40:00.000Z', uuid())

  const draft = makeReport('TRC-2026-001', dana, 'draft', ['cover', 'case_information', 'evidence_inventory', 'file_integrity', 'limitations'], '2026-11-16T08:00:00.000Z')
  const final = makeReport(
    'TRC-2026-001',
    dana,
    'final',
    ['cover', 'case_information', 'investigation_summary', 'evidence_inventory', 'file_integrity', 'comparison_results', 'log_findings', 'custody_summary', 'investigator_notes', 'limitations'],
    '2026-11-18T10:30:00.000Z',
  )
  if (final) {
    final.finalisedById = dana.id
    final.finalisedByName = dana.name
    final.finalisedAt = '2026-11-19T07:15:00.000Z'
    final.updatedAt = final.finalisedAt
  }
  void draft
}

function makeReport(
  caseRef: string,
  author: DemoUser,
  status: 'draft' | 'final',
  codes: SectionCode[],
  createdAt: string,
): DemoReport | null {
  if (!findCase(caseRef)) return null
  const reference = nextReportRef()
  const title = `${caseRef} investigation report`
  const sections = buildSections(codes, reportDataFor(caseRef), {
    reference,
    title,
    author: author.name,
    status,
    createdAt,
  })
  const report: DemoReport = {
    id: uuid(),
    reference,
    caseRef,
    title,
    status,
    version: 1,
    authorId: author.id,
    authorName: author.name,
    finalisedById: null,
    finalisedByName: null,
    finalisedAt: null,
    createdAt,
    updatedAt: createdAt,
    operationId: uuid(),
    sections: sections.map((section, index) => ({
      code: section.code,
      heading: section.heading,
      body: section.body,
      sources: section.sources,
      needsHumanInput: section.needsHumanInput,
      sortOrder: index + 1,
    })),
  }
  reports.push(report)
  addTimeline({
    caseRef,
    occurredAt: createdAt,
    category: 'report',
    title: `Report ${reference} ${status === 'final' ? 'finalised' : 'drafted'}`,
    detail: `${title} - ${sections.length} sections, built from stored records.`,
    sourceTable: 'reports',
    sourceId: report.id,
    createdBy: author.id,
  })
  return report
}

let seededPack04 = false

seedPack04()
