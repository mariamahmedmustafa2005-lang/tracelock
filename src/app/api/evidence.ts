/**
 * PACK 03 data: the Evidence Vault, the Evidence record and the Chain of Custody.
 *
 * Every call here goes to the server (live mode: server/routes/*.ts; demo mode:
 * server/demo/router.ts) and gets the same shapes back, so the pages do not
 * care which mode they are in.
 */
import { api, queryString } from './apiClient'

export interface EvidenceRow {
  id: string
  reference: string
  caseRef: string
  fileName: string
  kind: string
  sizeBytes: number
  status: string
  versionLabel: string
  source: string
  description: string
  uploadedAt: string
  uploader: string
  sha256: string | null
}

export interface EvidenceVersion {
  reference: string
  versionLabel: string
}

export interface EvidenceRecord extends EvidenceRow {
  versions: EvidenceVersion[]
  digestMismatch?: { browser: string; server: string } | null
}

export interface CustodyRow {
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

export interface VerifyResult {
  match: boolean
  expected: string
  actual: string
  checkedAt: string
}

export interface CaseOption {
  reference: string
  title: string
}

export interface EvidenceQuery {
  q?: string
  caseRef?: string
  kind?: string
  status?: string
  page?: number
  pageSize?: number
  sort?: string
}

export interface CustodyQuery {
  evidenceRef?: string
  userId?: string
  action?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

/** The database's kind words and the labels the pages show. */
export const EVIDENCE_KINDS: { value: string; label: string }[] = [
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'xlsx', label: 'XLSX' },
  { value: 'csv', label: 'CSV' },
  { value: 'txt', label: 'TXT' },
  { value: 'image', label: 'Image' },
  { value: 'email', label: 'Email' },
  { value: 'archive', label: 'Archive' },
  { value: 'binary', label: 'Binary' },
  { value: 'other', label: 'Other' },
]

export const EVIDENCE_STATUSES: { value: string; label: string }[] = [
  { value: 'analyzed', label: 'Analyzed' },
  { value: 'processing', label: 'Processing' },
  { value: 'queued', label: 'Queued' },
  { value: 'integrity_flag', label: 'Integrity flag' },
]

export const CUSTODY_ACTIONS = ['upload', 'view', 'download', 'compare', 'export', 'delete', 'verify']

export const evidenceApi = {
  list: (query: EvidenceQuery) => api.page<EvidenceRow>(`/evidence?${queryString({ ...query })}`),
  get: (reference: string, operationId?: string) =>
    api.get<EvidenceRecord>(
      `/evidence/${encodeURIComponent(reference)}${operationId ? `?operationId=${operationId}` : ''}`,
    ),
  upload: (form: FormData, onProgress?: (percent: number) => void) =>
    api.upload<EvidenceRecord>('/evidence', form, onProgress),
  uploadVersion: (reference: string, form: FormData, onProgress?: (percent: number) => void) =>
    api.upload<EvidenceRecord>(`/evidence/${encodeURIComponent(reference)}/versions`, form, onProgress),
  verify: (reference: string, operationId: string) =>
    api.post<VerifyResult>(`/evidence/${encodeURIComponent(reference)}/verify`, { operationId }),
  download: (reference: string, operationId: string) =>
    api.getBlob(`/evidence/${encodeURIComponent(reference)}/download?operationId=${operationId}`),
  custody: (query: CustodyQuery) => api.page<CustodyRow>(`/custody?${queryString({ ...query })}`),
  exportCustody: (payload: CustodyQuery & { includeNotes: boolean; operationId: string }) =>
    api.postBlob('/custody/export', payload),
  caseOptions: () => api.get<CaseOption[]>('/case-options'),
}
