/**
 * The one place that talks to the server.
 *
 * Nothing calls it yet: every screen in this starter uses mock data. When the
 * backend exists, point the paths at it and the rest of the app keeps working.
 *
 * The contract, from the build pack:
 *   success: { "data": ..., "meta": { page, pageSize, total } }
 *   error:   { "error": { "code", "message", "details" } }
 *
 * An error becomes a thrown ApiError carrying `code` and `message`, so a page
 * can show error.message and never a stack trace.
 */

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

interface Envelope<T> {
  data?: T
  meta?: { page: number; pageSize: number; total: number }
}

const BASE_URL = '/api'

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
    ...init,
  })

  if (response.status === 204) return undefined as T

  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }

  if (!response.ok) {
    const envelope = body as { error?: { code?: string; message?: string; details?: ApiErrorDetail[] } } | null
    const error = envelope?.error
    throw new ApiError(
      response.status,
      error?.code ?? 'SERVER_ERROR',
      error?.message ?? 'Something went wrong. Please try again.',
      error?.details ?? [],
    )
  }

  const envelope = body as Envelope<T> | null
  return (envelope && 'data' in envelope ? (envelope.data as T) : (body as T))
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T>(path: string, payload?: unknown) =>
    request<T>(path, { method: 'POST', body: payload === undefined ? undefined : JSON.stringify(payload) }),
  patch: <T>(path: string, payload?: unknown) =>
    request<T>(path, { method: 'PATCH', body: payload === undefined ? undefined : JSON.stringify(payload) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
}

/** A uuid for a write that must not happen twice if it is retried. */
export function newOperationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `op-${Date.now()}-${Math.round(Math.random() * 1e9)}`
}

/** The message a page should show for any thrown error. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
