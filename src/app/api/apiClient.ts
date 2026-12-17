/**
 * The one place that talks to the server.
 *
 * Contract, from the build pack, and the same in both packs:
 *   success: { "data": ..., "meta": { page, pageSize, total } }
 *   error:   { "error": { "code", "message", "details" } }
 *
 * An error becomes a thrown ApiError carrying `code`, `status` and `message`,
 * so a page can show error.message and never a stack trace.
 *
 * The signed-in account is a temporary mock sign-in (src/app/auth/useMe.tsx):
 * the browser tells the demo API who it is with the X-TraceLock-User header.
 * Live mode ignores that header and uses DEV_USER_EMAIL / Mariam's session
 * middleware instead - see MERGE-NOTES.md.
 */

import { MOCK_USERS } from '../../mock/users'

export interface ApiErrorDetail {
  field: string
  message: string
}

export class ApiError extends Error {
  code: string
  status: number
  details: ApiErrorDetail[]

  constructor(status: number, code: string, message: string, details: ApiErrorDetail[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface PageMeta {
  page: number
  pageSize: number
  total: number
}

interface Envelope<T> {
  data?: T
  meta?: PageMeta
}

const BASE_URL = '/api'
const EMAIL_KEY = 'tracelock.session.email'

/** The temporary sign-in: which demo account this browser is acting as. */
export function setSessionEmail(email: string | null) {
  if (email) localStorage.setItem(EMAIL_KEY, email)
  else localStorage.removeItem(EMAIL_KEY)
}

export function sessionEmail(): string {
  const saved = localStorage.getItem(EMAIL_KEY)
  if (saved) return saved
  // Before the sign-in effect has run, the stored account id still tells us who
  // this browser is acting as, so the first request already carries it.
  const id = localStorage.getItem('tracelock.session')
  const account = id ? MOCK_USERS.find((candidate) => candidate.id === id) : undefined
  return account?.email ?? ''
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const email = sessionEmail()
  return {
    Accept: 'application/json',
    ...(email ? { 'X-TraceLock-User': email } : {}),
    ...extra,
  }
}

function toError(status: number, body: unknown): ApiError {
  const envelope = body as { error?: { code?: string; message?: string; details?: ApiErrorDetail[] } } | null
  const error = envelope?.error
  return new ApiError(
    status,
    error?.code ?? 'SERVER_ERROR',
    error?.message ?? 'Something went wrong. Please try again.',
    error?.details ?? [],
  )
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: headers({
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...((init.headers as Record<string, string>) ?? {}),
    }),
  })

  if (response.status === 204) return undefined as T

  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }

  if (!response.ok) throw toError(response.status, body)

  const envelope = body as Envelope<T> | null
  return (envelope && 'data' in envelope ? (envelope.data as T) : (body as T)) as T
}

/** The same call, but the whole envelope: pages that paginate need meta. */
async function requestPage<T>(path: string): Promise<{ data: T[]; meta: PageMeta }> {
  const response = await fetch(`${BASE_URL}${path}`, { credentials: 'include', headers: headers() })
  let body: any = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) throw toError(response.status, body)
  return {
    data: (body?.data ?? []) as T[],
    meta: (body?.meta ?? { page: 1, pageSize: 0, total: (body?.data ?? []).length }) as PageMeta,
  }
}

/** Upload a form with real progress (XHR, because fetch cannot report it). */
function upload<T>(path: string, form: FormData, onProgress?: (percent: number) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${BASE_URL}${path}`)
    const email = sessionEmail()
    if (email) xhr.setRequestHeader('X-TraceLock-User', email)
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      let body: any = null
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        body = null
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve((body?.data ?? body) as T)
      else reject(toError(xhr.status, body))
    }
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', 'Network error. Try again.'))
    xhr.send(form)
  })
}

/** A GET that answers a file (evidence download): the blob, or a thrown ApiError. */
async function getBlob(path: string): Promise<{ blob: Blob; filename: string | null }> {
  const response = await fetch(`${BASE_URL}${path}`, { credentials: 'include', headers: headers() })
  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }
    throw toError(response.status, body)
  }
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
  return { blob: await response.blob(), filename: match ? decodeURIComponent(match[1]) : null }
}

/** A POST that answers a file (custody CSV export), with the row count header. */
async function postBlob(
  path: string,
  payload: unknown,
): Promise<{ blob: Blob; filename: string | null; rowCount: number | null }> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }
    throw toError(response.status, body)
  }
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
  const rows = response.headers.get('X-Row-Count')
  return {
    blob: await response.blob(),
    filename: match ? decodeURIComponent(match[1]) : null,
    rowCount: rows === null ? null : Number(rows),
  }
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),
  page: <T>(path: string) => requestPage<T>(path),
  post: <T>(path: string, payload?: unknown) =>
    request<T>(path, { method: 'POST', body: payload === undefined ? undefined : JSON.stringify(payload) }),
  patch: <T>(path: string, payload?: unknown) =>
    request<T>(path, { method: 'PATCH', body: payload === undefined ? undefined : JSON.stringify(payload) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload,
  getBlob,
  postBlob,
}

/** A uuid for a write that must not happen twice if it is retried. */
export function newOperationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `op-${Date.now()}-${Math.round(Math.random() * 1e9)}`
}

/** SHA-256 of a file, calculated in the browser; the server calculates it again. */
export async function sha256File(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The message a page should show for any thrown error. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}

/** Turn a query object into a query string, dropping empty values. */
export function queryString(values: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === '' || value === null) continue
    search.set(key, String(value))
  }
  return search.toString()
}
