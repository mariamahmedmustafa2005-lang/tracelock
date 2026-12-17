/**
 * PACK 04 data: File Comparison and Reports.
 *
 * Every call goes to the server (live: server/routes/comparisons.ts and
 * server/routes/reports.ts; demo: server/demo/pack04.ts) and gets the same
 * shapes back, so the pages do not know which mode they are in.
 */
import { api, queryString } from './apiClient'

/* --------------------------------------------------------------- comparison */

export interface ComparisonSide {
  reference: string
  fileName: string
  digest: string | null
}

export interface ComparisonRow {
  id: string
  reference: string
  caseRef: string
  caseTitle: string
  evidenceA: ComparisonSide
  evidenceB: ComparisonSide
  mode: 'text' | 'pdf' | 'binary'
  outcome: 'identical' | 'different' | 'not_comparable'
  hashMatch: boolean | null
  linesAdded: number
  linesRemoved: number
  linesChanged: number
  summary: string
  notes: string
  runBy: string
  runAt: string
}

export interface DiffLine {
  lineType: 'same' | 'added' | 'removed' | 'changed'
  aLineNo: number | null
  bLineNo: number | null
  aText: string | null
  bText: string | null
}

export interface Hunk {
  index: number
  aStart: number | null
  bStart: number | null
  aCount: number
  bCount: number
  lines: DiffLine[]
}

export interface ComparisonDetail extends ComparisonRow {
  hunks: Hunk[]
  diffLineCount?: number
  repeated?: boolean
}

export interface ComparisonQuery {
  caseRef?: string
  outcome?: string
  page?: number
  pageSize?: number
}

export const OUTCOME_LABEL: Record<string, string> = {
  identical: 'Identical',
  different: 'Different',
  not_comparable: 'Not comparable',
}

export const outcomeLabel = (outcome: string): string => OUTCOME_LABEL[outcome] ?? outcome

/** The one sentence the page keeps, because it is the honest one. */
export const DIGEST_RULE = 'SHA-256 comparison is exact: it tells you whether the bytes are identical.'

export const comparisonApi = {
  list: (query: ComparisonQuery) => api.page<ComparisonRow>(`/comparisons?${queryString({ ...query })}`),
  get: (reference: string) => api.get<ComparisonDetail>(`/comparisons/${encodeURIComponent(reference)}`),
  run: (payload: { caseRef: string; evidenceA: string; evidenceB: string; operationId: string; save: boolean }) =>
    api.post<ComparisonDetail>('/comparisons', payload),
}

/* ------------------------------------------------------------------ reports */

export interface SectionDef {
  code: string
  heading: string
  locked: boolean
}

export interface SectionPreview {
  code: string
  heading: string
  body: string
  sources: string[]
  needsHumanInput: boolean
}

export interface ReportSection extends SectionPreview {
  sortOrder: number
}

export interface ReportRow {
  id: string
  reference: string
  caseRef: string
  caseTitle: string
  title: string
  status: 'draft' | 'final'
  version: number
  author: string
  finalisedBy: string | null
  finalisedAt: string | null
  createdAt: string
  updatedAt: string
  sectionCount?: number
}

export interface ReportDetail extends ReportRow {
  sections: ReportSection[]
}

export const reportApi = {
  sections: () => api.get<SectionDef[]>('/reports/sections'),
  list: (query: { caseRef?: string; status?: string; page?: number; pageSize?: number }) =>
    api.page<ReportRow>(`/reports?${queryString({ ...query })}`),
  preview: (caseRef: string, code: string) =>
    api.get<SectionPreview>(`/reports/preview?${queryString({ caseRef, code })}`),
  get: (reference: string) => api.get<ReportDetail>(`/reports/${encodeURIComponent(reference)}`),
  create: (payload: { caseRef: string; title: string; sections: string[]; operationId: string }) =>
    api.post<ReportDetail>('/reports', payload),
  update: (reference: string, payload: { title?: string; sections?: string[] }) =>
    api.patch<ReportDetail>(`/reports/${encodeURIComponent(reference)}`, payload),
  finalise: (reference: string) => api.post<ReportDetail>(`/reports/${encodeURIComponent(reference)}/finalise`),
}
