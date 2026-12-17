/**
 * PACK 02 data: /api/dashboard and /api/cases, plus the tabs of Case detail.
 *
 * The build pack says one request fills the dashboard, and that the demo data
 * has the same shape as the server answer. So every function here asks the
 * server first and falls back to the seed records in src/mock/pack02.ts when
 * the server is not running. The pages never change: they read the same shape
 * either way.
 */

import { api } from './apiClient'
import {
  DEMO_ALERTS,
  DEMO_CASES,
  DEMO_EVIDENCE,
  DEMO_NOTES,
  demoAlertsFor,
  demoCaseByRef,
  demoCasesFor,
  demoEvidenceFor,
  demoMembersFor,
  demoNotesFor,
  type CasePriority,
  type CaseStatus,
  type DemoCase,
  type DemoEvidence,
  type DemoMember,
  type DemoNote,
} from '../../mock/pack02'

export interface Counts {
  totalCases: number
  activeCases: number
  evidenceFiles: number
  filesAnalyzed: number
  pendingReviews: number
  criticalAlerts: number
}

export interface DayCount {
  day: string
  count: number
}

export interface StatusCount {
  status: CaseStatus
  count: number
}

export interface PendingReview {
  reference: string
  title: string
  severity: CasePriority
  caseRef: string
  raisedAt: string
}

export interface CaseRow {
  reference: string
  title: string
  caseType: string
  status: CaseStatus
  priority: CasePriority
  lead: string
  evidenceCount: number
  updatedAt: string
  /** The client columns on `cases`. Null on most cases; the form leaves them empty. */
  clientName?: string | null
  clientContact?: string | null
}

export interface DashboardActivity {
  caseRef: string
  body: string
  author: string
  at: string
}

/**
 * The five fields the build pack gives for GET /api/dashboard, plus two the
 * prototype shows (the processing count and the newest notes). The two extra
 * ones are optional: a server that returns only the five leaves those two
 * cards off the page instead of showing a wrong number.
 */
export interface DashboardData {
  counts: Counts
  casesPerDay: DayCount[]
  statusCounts: StatusCount[]
  pendingReviews: PendingReview[]
  recentCases: CaseRow[]
  waitingOnProcessing?: number
  recentActivity?: DashboardActivity[]
}

export interface CaseListQuery {
  q?: string
  status?: string
  priority?: string
  sort?: string
  page?: number
  pageSize?: number
}

export interface CaseListPage {
  rows: CaseRow[]
  page: number
  pageSize: number
  total: number
}

export interface CaseDetailData {
  case: DemoCase
  evidenceRecords: number
  openAlerts: number
}

/** Every answer says whether it came from the server or from the seed records. */
export interface Loaded<T> {
  data: T
  live: boolean
}

const STATUS_ORDER: CaseStatus[] = ['Open', 'In Progress', 'Under Review', 'Closed']
export const STATUSES: CaseStatus[] = STATUS_ORDER
export const PRIORITIES: CasePriority[] = ['Low', 'Medium', 'High', 'Critical']
export const CASE_TYPES = ['Ransomware', 'Data exfiltration', 'Phishing', 'Unauthorised access', 'Policy violation', 'Other']
export const PAGE_SIZE = 25

async function ask<T>(path: string, demo: () => T): Promise<Loaded<T>> {
  try {
    const data = await api.get<T>(path)
    // With no server the dev server answers with the app page, which is not JSON.
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // No server yet, or it refused. The demo records fill the same shape.
  }
  return { data: demo(), live: false }
}

/* ------------------------------------------------------------------- demo */

function dayLabel(value: string): string {
  const date = new Date(value.replace(' ', 'T'))
  return `${String(date.getDate()).padStart(2, '0')} ${date.toLocaleString('en-GB', { month: 'short' })}`
}

function demoRows(userId: string | undefined): CaseRow[] {
  return demoCasesFor(userId).map((row) => ({
    reference: row.reference,
    title: row.title,
    caseType: row.caseType,
    status: row.status,
    priority: row.priority,
    lead: row.leadName,
    evidenceCount: demoEvidenceFor(row.reference).length,
    updatedAt: row.updatedAt,
  }))
}

export function demoDashboard(userId: string | undefined): DashboardData {
  const mine = demoCasesFor(userId)
  const refs = new Set(mine.map((row) => row.reference))
  const evidence = DEMO_EVIDENCE.filter((row) => refs.has(row.caseRef))
  const alerts = DEMO_ALERTS.filter((row) => refs.has(row.caseRef))
  const openAlerts = alerts.filter((row) => !row.reviewed)

  // The seed has no clock, so the seven days end at the newest case in it.
  const newest = DEMO_CASES.reduce((latest, row) => (row.openedAt > latest ? row.openedAt : latest), '2026-01-01 00:00')
  const end = new Date(newest.replace(' ', 'T'))
  const casesPerDay: DayCount[] = []
  for (let back = 6; back >= 0; back -= 1) {
    const day = new Date(end)
    day.setDate(end.getDate() - back)
    const key = day.toISOString().slice(0, 10)
    casesPerDay.push({
      day: `${String(day.getDate()).padStart(2, '0')} ${day.toLocaleString('en-GB', { month: 'short' })}`,
      count: mine.filter((row) => row.openedAt.slice(0, 10) === key).length,
    })
  }

  return {
    counts: {
      totalCases: mine.length,
      activeCases: mine.filter((row) => row.status !== 'Closed').length,
      evidenceFiles: evidence.length,
      filesAnalyzed: evidence.filter((row) => row.status === 'Analyzed').length,
      pendingReviews: openAlerts.length,
      criticalAlerts: openAlerts.filter((row) => row.severity === 'Critical').length,
    },
    casesPerDay,
    statusCounts: STATUS_ORDER.map((status) => ({ status, count: mine.filter((row) => row.status === status).length })),
    pendingReviews: openAlerts.slice(0, 5).map((row) => ({
      reference: row.reference,
      title: row.title,
      severity: row.severity,
      caseRef: row.caseRef,
      raisedAt: row.raisedAt,
    })),
    recentCases: demoRows(userId)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .slice(0, 5),
    waitingOnProcessing: evidence.filter((row) => row.status === 'Queued' || row.status === 'Processing').length,
    recentActivity: DEMO_NOTES.filter((note) => refs.has(note.caseRef))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 4)
      .map((note) => ({ caseRef: note.caseRef, body: note.body, author: note.authorName, at: note.createdAt })),
  }
}

export function demoCaseList(userId: string | undefined, query: CaseListQuery): CaseListPage {
  const text = (query.q ?? '').trim().toLowerCase()
  let rows = demoRows(userId).filter((row) => {
    if (query.status && query.status !== 'All statuses' && row.status !== query.status) return false
    if (query.priority && query.priority !== 'All priorities' && row.priority !== query.priority) return false
    if (!text) return true
    return [row.reference, row.title, row.caseType, row.lead].some((value) => value.toLowerCase().includes(text))
  })

  const sort = query.sort ?? 'Updated newest'
  rows = rows.sort((a, b) => {
    if (sort === 'Created newest') return a.reference < b.reference ? 1 : -1
    if (sort === 'Case id') return a.reference < b.reference ? -1 : 1
    return a.updatedAt < b.updatedAt ? 1 : -1
  })

  const pageSize = query.pageSize ?? PAGE_SIZE
  const page = query.page ?? 1
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: rows.length }
}

/* --------------------------------------------------------------- requests */

export function loadDashboard(userId: string | undefined): Promise<Loaded<DashboardData>> {
  return ask('/dashboard', () => demoDashboard(userId))
}

export function loadCases(userId: string | undefined, query: CaseListQuery): Promise<Loaded<CaseListPage>> {
  const search = new URLSearchParams()
  if (query.q) search.set('q', query.q)
  if (query.status && query.status !== 'All statuses') search.set('status', query.status)
  if (query.priority && query.priority !== 'All priorities') search.set('priority', query.priority)
  if (query.sort) search.set('sort', query.sort)
  search.set('page', String(query.page ?? 1))
  search.set('pageSize', String(query.pageSize ?? PAGE_SIZE))

  // A list answer is { data: rows, meta: { page, pageSize, total } }: the rows
  // and the counts arrive together, so both are read here. With no server the
  // seed records fill the same shape.
  return api
    .page<CaseRow>(`/cases?${search.toString()}`)
    .then((page) => ({
      data: {
        rows: page.data,
        page: page.meta.page,
        pageSize: page.meta.pageSize,
        total: page.meta.total,
      },
      live: true,
    }))
    .catch(() => ({ data: demoCaseList(userId, query), live: false }))
}

export function loadCase(userId: string | undefined, reference: string): Promise<Loaded<CaseDetailData | null>> {
  const demo = (): CaseDetailData | null => {
    const found = demoCaseByRef(reference)
    if (!found) return null
    const allowed = demoCasesFor(userId).some((row) => row.reference === reference)
    if (!allowed) return null
    return {
      case: found,
      evidenceRecords: demoEvidenceFor(reference).length,
      openAlerts: demoAlertsFor(reference).filter((row) => !row.reviewed).length,
    }
  }
  return ask(`/cases/${encodeURIComponent(reference)}`, demo)
}

export function loadCaseEvidence(reference: string): Promise<Loaded<DemoEvidence[]>> {
  return ask(`/cases/${encodeURIComponent(reference)}/evidence`, () => demoEvidenceFor(reference))
}

export function loadCaseNotes(reference: string): Promise<Loaded<DemoNote[]>> {
  return ask(`/cases/${encodeURIComponent(reference)}/notes`, () =>
    demoNotesFor(reference).slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
  )
}

export function loadCaseMembers(reference: string): Promise<Loaded<DemoMember[]>> {
  return ask(`/cases/${encodeURIComponent(reference)}/members`, () => demoMembersFor(reference))
}

export function loadCaseAlerts(reference: string) {
  return ask(`/cases/${encodeURIComponent(reference)}/alerts`, () => demoAlertsFor(reference))
}

/** Writes go to the server only. Without one they throw, and the page says so. */
export const createCase = (payload: {
  title: string
  caseType: string
  priority: CasePriority
  description: string
  clientName: string
  clientContact: string
}) => api.post<{ reference: string }>('/cases', payload)

export const updateCase = (reference: string, payload: Record<string, unknown>) =>
  api.patch<{ reference: string }>(`/cases/${encodeURIComponent(reference)}`, payload)

export const archiveCase = (reference: string) =>
  api.post<{ reference: string }>(`/cases/${encodeURIComponent(reference)}/archive`)

export const addCaseNote = (reference: string, body: string) =>
  api.post<DemoNote>(`/cases/${encodeURIComponent(reference)}/notes`, { body })
