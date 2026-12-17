/**
 * TRACEMIND data - the assistant's own three endpoints.
 *
 * The bodies are TraceMind's documented shapes (see tracemind/README.md), not
 * the { data, meta } envelope the rest of the app uses, because this is her
 * module's contract and its own smoke test reads it that way:
 *
 *   GET  /api/tracemind/health  { ok, database, cases, problem, provider, model, mode }
 *   GET  /api/tracemind/cases   { cases: [...] }
 *   POST /api/tracemind/chat    { answer, sources, intent, case, meta }
 */
import { api } from './apiClient'

export interface TraceMindProblem {
  error: string
  hint: string
}

export interface TraceMindHealth {
  ok: boolean
  database: 'up' | 'empty' | 'no-tables' | 'down'
  cases: number | null
  problem: TraceMindProblem | null
  provider: 'gemini' | 'offline'
  model: string | null
  mode: 'demo' | 'live'
}

export interface TraceMindCase {
  reference: string
  title: string
  status: string
  priority: string
}

export interface TraceMindSource {
  table: string
  reference: string | null
  label: string
}

export interface TraceMindAnswer {
  answer: string
  sources: TraceMindSource[]
  intent: 'case' | 'list' | 'search' | 'missing_case'
  case: string | null
  meta: {
    provider: 'gemini' | 'offline'
    model: string | null
    note: string | null
    mode: 'demo' | 'live'
    rows_read: Record<string, number>
    latency_ms: number
    timestamp: string
  }
}

export const traceMindApi = {
  health: () => api.get<TraceMindHealth>('/tracemind/health'),
  cases: () => api.get<{ cases: TraceMindCase[] }>('/tracemind/cases'),
  chat: (payload: { question: string; case?: string }) => api.post<TraceMindAnswer>('/tracemind/chat', payload),
}
