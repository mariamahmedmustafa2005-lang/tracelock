/**
 * PACK 05 data: /api/logs, /api/alerts and /api/timeline.
 *
 * Same contract as pack 02: every function asks the server first and falls back
 * to the demo records in src/mock/pack05.ts when the server is not running, so
 * the pages read one shape either way and say whether the answer was live.
 *
 * The column names the server uses come from db/schema.sql, not from the pack
 * sketch: log_events.occurred_at / actor_name / actor_ip / event_code, and
 * timeline_events.occurred_at / title / detail / timestamp_source.
 */

import { api } from './apiClient'
import type { Loaded } from './pack02'
import {
  DEMO_INDICATORS,
  demoAddEventToTimeline,
  demoAddTimelineNote,
  demoEventsFor,
  demoImportLog,
  demoReview,
  demoSaveNote,
  demoTimelineFor,
  type DemoImportResult,
  type DemoIndicator,
  type DemoLogEvent,
  type DemoTimelineEntry,
  type IndicatorState,
  type LogStatus,
  type Severity,
  type TimelineCategory,
  type TimestampSource,
} from '../../mock/pack05'

export type LogEvent = DemoLogEvent
export type Indicator = DemoIndicator
export type TimelineEntry = DemoTimelineEntry
export type { DemoImportResult, IndicatorState, LogStatus, Severity, TimelineCategory, TimestampSource }

export interface LogSummary {
  totalEvents: number
  parsedRows: number
  rejectedRows: number
  successfulLogins: number
  failedLogins: number
  uniqueIpAddresses: number
  indicatorsRaised: number
}

export interface LogEventPage {
  rows: LogEvent[]
  page: number
  pageSize: number
  total: number
}

export interface LogEventQuery {
  q?: string
  status?: LogStatus | ''
  sort?: 'newest' | 'oldest'
  page?: number
  pageSize?: number
}

export interface TimelineQuery {
  category?: TimelineCategory | 'all'
  q?: string
}

async function ask<T>(path: string, demo: () => T): Promise<Loaded<T>> {
  try {
    const data = await api.get<T>(path)
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // No server yet, or it refused. The demo records fill the same shape.
  }
  return { data: demo(), live: false }
}

/* ------------------------------------------------------------------- demo */

function demoSummary(caseRef: string): LogSummary {
  const events = demoEventsFor(caseRef)
  const ipAddresses = new Set(events.map((row) => row.actorIp).filter((ip): ip is string => Boolean(ip)))
  return {
    totalEvents: events.length,
    parsedRows: events.length,
    rejectedRows: 0,
    successfulLogins: events.filter((row) => row.status === 'success').length,
    failedLogins: events.filter((row) => row.status === 'failure').length,
    uniqueIpAddresses: ipAddresses.size,
    indicatorsRaised: DEMO_INDICATORS.filter((row) => row.caseRef === caseRef).length,
  }
}

function demoEventPage(caseRef: string, query: LogEventQuery): LogEventPage {
  const pageSize = query.pageSize ?? 25
  const page = Math.max(1, query.page ?? 1)
  const needle = (query.q ?? '').trim().toLowerCase()
  let rows = demoEventsFor(caseRef)
  if (needle) {
    rows = rows.filter((row) =>
      [row.description, row.actor, row.actorIp ?? '', row.eventLabel].some((value) => value.toLowerCase().includes(needle)),
    )
  }
  if (query.status) rows = rows.filter((row) => row.status === query.status)
  rows = [...rows].sort((a, b) =>
    query.sort === 'oldest' ? a.occurredAt.localeCompare(b.occurredAt) : b.occurredAt.localeCompare(a.occurredAt),
  )
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: rows.length }
}

function demoEntries(caseRef: string, query: TimelineQuery): TimelineEntry[] {
  const needle = (query.q ?? '').trim().toLowerCase()
  return demoTimelineFor(caseRef).filter((row) => {
    if (row.caseRef !== caseRef) return false
    if (query.category && query.category !== 'all' && row.category !== query.category) return false
    if (needle && !`${row.title} ${row.detail ?? ''}`.toLowerCase().includes(needle)) return false
    return true
  }).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
}

/* --------------------------------------------------------------- requests */

export function loadLogSummary(caseRef: string): Promise<Loaded<LogSummary>> {
  return ask(`/logs/summary?caseRef=${encodeURIComponent(caseRef)}`, () => demoSummary(caseRef))
}

export function loadLogEvents(caseRef: string, query: LogEventQuery = {}): Promise<Loaded<LogEventPage>> {
  const search = new URLSearchParams({ caseRef })
  if (query.q) search.set('q', query.q)
  if (query.status) search.set('status', query.status)
  if (query.sort) search.set('sort', query.sort)
  search.set('page', String(query.page ?? 1))
  search.set('pageSize', String(query.pageSize ?? 25))
  return ask(`/logs/events?${search.toString()}`, () => demoEventPage(caseRef, query))
}

export function loadIndicators(caseRef: string): Promise<Loaded<Indicator[]>> {
  return ask(`/alerts?caseRef=${encodeURIComponent(caseRef)}`, () =>
    DEMO_INDICATORS.filter((row) => row.caseRef === caseRef),
  )
}

export function loadTimeline(caseRef: string, query: TimelineQuery = {}): Promise<Loaded<TimelineEntry[]>> {
  const search = new URLSearchParams({ caseRef })
  if (query.category && query.category !== 'all') search.set('category', query.category)
  if (query.q) search.set('q', query.q)
  return ask(`/timeline?${search.toString()}`, () => demoEntries(caseRef, query))
}

/* ------------------------------------------------------------------ writes */

export async function importLogFile(input: {
  caseRef: string
  fileName: string
  content: string
  columnMapping?: Record<string, string>
}): Promise<Loaded<DemoImportResult>> {
  try {
    const data = await api.post<DemoImportResult>('/logs/imports', input)
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // fall through to the demo import
  }
  return { data: demoImportLog(input), live: false }
}

export async function saveLogNote(eventId: string, note: string): Promise<Loaded<{ note: string }>> {
  try {
    const data = await api.post<{ note: string }>(`/logs/events/${encodeURIComponent(eventId)}/note`, { note })
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // fall through
  }
  demoSaveNote(eventId, note)
  return { data: { note }, live: false }
}

export async function reviewIndicator(
  reference: string,
  decision: IndicatorState,
  rationale: string,
): Promise<Loaded<Indicator | null>> {
  try {
    const data = await api.post<Indicator>(`/alerts/${encodeURIComponent(reference)}/reviews`, { decision, rationale })
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // fall through
  }
  return { data: demoReview(reference, decision, rationale), live: false }
}

export async function addTimelineNote(caseRef: string, text: string): Promise<Loaded<TimelineEntry>> {
  try {
    const data = await api.post<TimelineEntry>('/timeline/notes', { caseRef, text })
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // fall through
  }
  return { data: demoAddTimelineNote(caseRef, text), live: false }
}

export async function addLogEventToTimeline(caseRef: string, eventId: string): Promise<Loaded<TimelineEntry | null>> {
  try {
    const data = await api.post<TimelineEntry>('/timeline/events', { caseRef, logEventId: eventId })
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // fall through
  }
  return { data: demoAddEventToTimeline(caseRef, eventId), live: false }
}
