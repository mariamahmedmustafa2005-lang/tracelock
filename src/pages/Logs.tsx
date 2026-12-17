/**
 * PACK 05 page 1: Log Analysis (/logs).
 *
 * What the pack asks for: import a CSV/TXT log with column mapping and a
 * preview, show the six counts, search and filter the events, and list the
 * indicators the rules raised — always labelled as patterns to review, never as
 * proof of wrongdoing. Every number on this page comes from the server or from
 * the demo records; nothing is invented in the component.
 *
 * Wired to the shared shell: kit components, the shell api client through
 * src/app/api/pack05.ts, permissions from useMe(), and a real case chooser.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  Empty,
  Modal,
  PageHead,
  Pager,
  StatusBadge,
  Table,
  type Column,
} from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import {
  addLogEventToTimeline,
  importLogFile,
  loadIndicators,
  loadLogEvents,
  loadLogSummary,
  reviewIndicator,
  saveLogNote,
  type DemoImportResult,
  type Indicator,
  type IndicatorState,
  type LogEvent,
  type LogSummary,
} from '../app/api/pack05'
import { CaseSelect, formatStamp, useCaseChoice } from './pack05Shared'

const PAGE_SIZE = 25
const FIELDS = ['timestamp', 'user', 'address', 'event', 'status', 'description'] as const
type FieldName = (typeof FIELDS)[number]

const FIELD_HELP: Record<FieldName, string> = {
  timestamp: 'when it happened',
  user: 'the account',
  address: 'the IP address',
  event: 'what happened',
  status: 'success or failure',
  description: 'the message',
}

const DECISIONS: { value: IndicatorState; label: string }[] = [
  { value: 'confirmed', label: 'True positive' },
  { value: 'dismissed', label: 'False positive' },
  { value: 'needs_more_data', label: 'Needs more data' },
]

function stateLabel(state: IndicatorState): string {
  if (state === 'confirmed') return 'True positive'
  if (state === 'dismissed') return 'False positive'
  if (state === 'needs_more_data') return 'Needs more data'
  return 'Open'
}

function stateTone(state: IndicatorState): 'neutral' | 'success' | 'warn' | 'danger' | 'info' {
  if (state === 'confirmed') return 'danger'
  if (state === 'dismissed') return 'success'
  if (state === 'needs_more_data') return 'warn'
  return 'info'
}

/* ------------------------------------------------------------------- import */

function ImportPanel({ caseRef, onClose, onDone }: { caseRef: string; onClose: () => void; onDone: () => void }) {
  const [fileName, setFileName] = useState('')
  const [content, setContent] = useState('')
  const [headers, setHeaders] = useState<string[]>([])
  const [preview, setPreview] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<DemoImportResult | null>(null)

  const guess = (field: FieldName, columns: string[]): string => {
    const aliases: Record<FieldName, string[]> = {
      timestamp: ['timestamp', 'time', 'date', 'created_at', 'ts'],
      user: ['user', 'username', 'actor', 'account'],
      address: ['address', 'ip', 'ip_address', 'source_ip'],
      event: ['event', 'event_type', 'action', 'type'],
      status: ['status', 'result', 'outcome'],
      description: ['description', 'message', 'msg', 'details'],
    }
    const match = columns.find((column) => aliases[field].some((alias) => column.toLowerCase().includes(alias)))
    return match ?? ''
  }

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setError(null)
    setResult(null)
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 20 * 1024 * 1024) {
      setError('The file must be 20 MB or smaller.')
      return
    }
    const text = await file.text()
    const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0)
    if (lines.length < 2) {
      setError('The file needs a header row and at least one data row.')
      return
    }
    const columns = lines[0].split(',').map((column) => column.trim())
    setFileName(file.name)
    setContent(text)
    setHeaders(columns)
    setPreview(lines.slice(1, 6).map((line) => line.split(',').map((cell) => cell.trim())))
    const guessed: Record<string, string> = {}
    for (const field of FIELDS) guessed[field] = guess(field, columns)
    setMapping(guessed)
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const answer = await importLogFile({ caseRef, fileName, content, columnMapping: mapping })
      setResult(answer.data)
      if (answer.data.storedCount > 0) onDone()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The import did not go through.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title="Import a log file" onClose={onClose}>
      {result ? (
        <div className="tl-grid">
          <p>
            <strong>{result.storedCount}</strong> rows stored, <strong>{result.rejectedCount}</strong> rejected, from{' '}
            {result.fileName}.
          </p>
          {result.rejectedRows.length > 0 ? (
            <div className="tl-card">
              <p className="tl-card-title">Rejected rows</p>
              <ul className="tl-small">
                {result.rejectedRows.slice(0, 20).map((row) => (
                  <li key={`${row.line}-${row.reason}`}>
                    Line {row.line}: {row.reason}
                  </li>
                ))}
              </ul>
              {result.rejectedRows.length > 20 ? (
                <p className="tl-small tl-muted">…and {result.rejectedRows.length - 20} more.</p>
              ) : null}
            </div>
          ) : null}
          <div>
            <button className="tl-btn primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="tl-grid">
          <label className="tl-small tl-muted">
            CSV or TXT file, up to 20 MB
            <input className="tl-input" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={onFile} />
          </label>

          {headers.length > 0 ? (
            <>
              <div className="tl-card">
                <p className="tl-card-title">Which column is which</p>
                <p className="tl-card-sub">Guessed from the header row. Change any of them.</p>
                <div className="tl-grid cols-2">
                  {FIELDS.map((field) => (
                    <label key={field} className="tl-small tl-muted">
                      {field} — {FIELD_HELP[field]}
                      <select
                        className="tl-select"
                        value={mapping[field] ?? ''}
                        onChange={(event) => setMapping({ ...mapping, [field]: event.target.value })}
                      >
                        <option value="">(not in the file)</option>
                        {headers.map((column) => (
                          <option key={column} value={column}>
                            {column}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>

              <div className="tl-card">
                <p className="tl-card-title">First five rows</p>
                <div className="tl-table-wrap">
                  <table className="tl-table">
                    <thead>
                      <tr>
                        {headers.map((column) => (
                          <th key={column}>{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.map((row, index) => (
                        <tr key={index}>
                          {row.map((cell, cellIndex) => (
                            <td key={cellIndex}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          {error ? <p className="tl-error">{error}</p> : null}

          <div>
            <button className="tl-btn" onClick={onClose}>
              Cancel
            </button>{' '}
            <button className="tl-btn primary" disabled={!content || busy} onClick={submit}>
              {busy ? 'Importing…' : 'Import'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}

/* ------------------------------------------------------------ event detail */

function EventDetail({
  event,
  caseRef,
  onClose,
  onChanged,
}: {
  event: LogEvent
  caseRef: string
  onClose: () => void
  onChanged: () => void
}) {
  const [note, setNote] = useState(event.note ?? '')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!note.trim()) return
    setBusy(true)
    setMessage(null)
    try {
      const answer = await saveLogNote(event.id, note.trim())
      setMessage(answer.live ? 'Note saved.' : 'Note saved in the demo records.')
      onChanged()
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : 'The note did not save.')
    } finally {
      setBusy(false)
    }
  }

  const toTimeline = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const answer = await addLogEventToTimeline(caseRef, event.id)
      setMessage(answer.live ? 'Added to the Investigation Timeline.' : 'Added to the demo timeline.')
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : 'Could not add it to the timeline.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title={`Log event ${event.reference}`} onClose={onClose}>
      <div className="tl-grid">
        <dl className="tl-grid cols-2">
          <div>
            <dt className="tl-small tl-muted">Time</dt>
            <dd>
              {formatStamp(event.occurredAt)} <StatusBadge tone="info">Imported from a log file</StatusBadge>
            </dd>
          </div>
          <div>
            <dt className="tl-small tl-muted">Account</dt>
            <dd>{event.actor}</dd>
          </div>
          <div>
            <dt className="tl-small tl-muted">IP address</dt>
            <dd className="tl-mono">{event.actorIp ?? '—'}</dd>
          </div>
          <div>
            <dt className="tl-small tl-muted">Status</dt>
            <dd>
              <StatusBadge tone={event.status === 'success' ? 'success' : 'danger'}>
                {event.status === 'success' ? 'Success' : 'Failure'}
              </StatusBadge>
            </dd>
          </div>
          <div>
            <dt className="tl-small tl-muted">Event</dt>
            <dd>{event.eventLabel}</dd>
          </div>
          <div>
            <dt className="tl-small tl-muted">Source file</dt>
            <dd>{event.sourceFile}</dd>
          </div>
        </dl>

        <p>{event.description}</p>

        <label className="tl-small tl-muted">
          Investigator note <StatusBadge tone="neutral">Entered by an investigator</StatusBadge>
          <textarea
            className="tl-input"
            rows={4}
            value={note}
            placeholder="What you checked, and what you concluded."
            onChange={(change) => setNote(change.target.value)}
          />
        </label>

        {message ? <p className="tl-hint">{message}</p> : null}

        <div>
          <button className="tl-btn" onClick={toTimeline} disabled={busy}>
            Add to timeline
          </button>{' '}
          <button className="tl-btn primary" onClick={save} disabled={busy || !note.trim()}>
            Save note
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------ review panel */

function ReviewPanel({
  indicator,
  onClose,
  onChanged,
}: {
  indicator: Indicator
  onClose: () => void
  onChanged: () => void
}) {
  const [decision, setDecision] = useState<IndicatorState>('confirmed')
  const [rationale, setRationale] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const submit = async () => {
    if (!rationale.trim()) {
      setMessage('A reason is required, so the next person knows why.')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const answer = await reviewIndicator(indicator.reference, decision, rationale.trim())
      setMessage(answer.live ? 'Review recorded.' : 'Review recorded in the demo records.')
      onChanged()
      onClose()
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : 'The review did not save.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title={`Review ${indicator.reference}`} onClose={onClose}>
      <div className="tl-grid">
        <p className="tl-small tl-muted">{indicator.detail}</p>
        <label className="tl-small tl-muted">
          Decision
          <select className="tl-select" value={decision} onChange={(event) => setDecision(event.target.value as IndicatorState)}>
            {DECISIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="tl-small tl-muted">
          Reason
          <textarea
            className="tl-input"
            rows={3}
            value={rationale}
            onChange={(event) => setRationale(event.target.value)}
            placeholder="Why this decision is right."
          />
        </label>
        {message ? <p className="tl-hint">{message}</p> : null}
        <div>
          <button className="tl-btn" onClick={onClose}>
            Cancel
          </button>{' '}
          <button className="tl-btn primary" onClick={submit} disabled={busy}>
            Save review
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* -------------------------------------------------------------------- page */

function LogsPage() {
  const { can } = useMe()
  const choice = useCaseChoice()
  const caseRef = choice.caseRef

  const [summary, setSummary] = useState<LogSummary | null>(null)
  const [events, setEvents] = useState<LogEvent[]>([])
  const [total, setTotal] = useState(0)
  const [indicators, setIndicators] = useState<Indicator[]>([])
  const [live, setLive] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'' | 'success' | 'failure'>('')
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const [page, setPage] = useState(1)

  const [selected, setSelected] = useState<LogEvent | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [reviewing, setReviewing] = useState<Indicator | null>(null)

  const load = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const [summaryAnswer, eventsAnswer, indicatorsAnswer] = await Promise.all([
        loadLogSummary(caseRef),
        loadLogEvents(caseRef, { q, status, sort, page, pageSize: PAGE_SIZE }),
        loadIndicators(caseRef),
      ])
      setSummary(summaryAnswer.data)
      setEvents(eventsAnswer.data.rows)
      setTotal(eventsAnswer.data.total)
      setIndicators(indicatorsAnswer.data)
      setLive(summaryAnswer.live && eventsAnswer.live && indicatorsAnswer.live)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The log records did not load.')
    } finally {
      setBusy(false)
    }
  }, [caseRef, q, status, sort, page])

  useEffect(() => {
    void load()
  }, [load])

  const columns = useMemo<Column<LogEvent>[]>(
    () => [
      { key: 'occurredAt', label: 'Time', render: (row) => <span className="tl-small">{formatStamp(row.occurredAt)}</span> },
      {
        key: 'actor',
        label: 'Account',
        render: (row) => (
          <>
            {row.actor}
            {row.actorIp ? <span className="tl-small tl-muted tl-mono"> {row.actorIp}</span> : null}
          </>
        ),
      },
      { key: 'eventLabel', label: 'Event' },
      {
        key: 'status',
        label: 'Status',
        render: (row) => (
          <StatusBadge tone={row.status === 'success' ? 'success' : 'danger'}>
            {row.status === 'success' ? 'Success' : 'Failure'}
          </StatusBadge>
        ),
      },
      { key: 'description', label: 'Description' },
      {
        key: 'open',
        label: '',
        render: (row) => (
          <button className="tl-btn small" onClick={() => setSelected(row)}>
            Open
          </button>
        ),
      },
    ],
    [],
  )

  const counts: [string, string | number][] = summary
    ? [
        ['Total events', summary.totalEvents],
        ['Parsed rows', summary.parsedRows],
        ['Rejected rows', summary.rejectedRows],
        ['Successful logins', summary.successfulLogins],
        ['Failed logins', summary.failedLogins],
        ['Unique IP addresses', summary.uniqueIpAddresses],
        ['Indicators raised', summary.indicatorsRaised],
      ]
    : []

  return (
    <>
      <PageHead title={PAGES.logs.name} sub="Imported log records, counts and rule-flagged indicators">
        <CaseSelect choice={choice} />
        {can('logs.import') ? (
          <button className="tl-btn primary" onClick={() => setImportOpen(true)}>
            Import log file
          </button>
        ) : null}
      </PageHead>

      {!live && !busy ? (
        <p className="tl-hint">
          <StatusBadge tone="warn">Demo records</StatusBadge> These come from the demo seed records, not from a database.
        </p>
      ) : null}
      {error ? <p className="tl-error">{error}</p> : null}

      {counts.length > 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 16 }}>
          {counts.map(([label, value]) => (
            <div className="tl-card" key={label}>
              <p className="tl-small tl-muted">{label}</p>
              <p style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>{value}</p>
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <input
          className="tl-input"
          style={{ maxWidth: 280 }}
          value={q}
          placeholder="Search description, account, IP…"
          onChange={(event) => {
            setPage(1)
            setQ(event.target.value)
          }}
        />
        <select
          className="tl-select"
          style={{ width: 'auto', minWidth: 160 }}
          value={status}
          onChange={(event) => {
            setPage(1)
            setStatus(event.target.value as '' | 'success' | 'failure')
          }}
        >
          <option value="">Any status</option>
          <option value="success">Success</option>
          <option value="failure">Failure</option>
        </select>
        <select
          className="tl-select"
          style={{ width: 'auto', minWidth: 160 }}
          value={sort}
          onChange={(event) => setSort(event.target.value as 'newest' | 'oldest')}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <button
          className="tl-btn"
          style={{ width: 'auto' }}
          onClick={() => {
            setQ('')
            setStatus('')
            setSort('newest')
            setPage(1)
          }}
        >
          Reset filters
        </button>
      </div>

      {events.length === 0 && !busy ? (
        <Empty title="No events match these filters" sub="Import a log file, or clear the filters." />
      ) : (
        <>
          <Table columns={columns} rows={events} getKey={(row) => row.id} />
          <Pager page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />
        </>
      )}

      <h2 className="tl-page-title" style={{ fontSize: 18, marginTop: 28 }}>
        Indicators
      </h2>
      <p className="tl-small tl-muted">
        Raised by the rules in alert_rules. Each one is a pattern that needs a person to look at it, not proof of
        wrongdoing.
      </p>

      {indicators.length === 0 ? (
        <Empty title="No indicators on this case" sub="A rule raises one when the imported events match it." />
      ) : (
        <div className="tl-grid">
          {indicators.map((indicator) => (
            <div className="tl-card" key={indicator.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <strong>
                  {indicator.reference}: {indicator.title}
                </strong>
                <span>
                  <StatusBadge tone={indicator.severity === 'critical' || indicator.severity === 'high' ? 'danger' : 'warn'}>
                    {indicator.severity}
                  </StatusBadge>{' '}
                  <StatusBadge tone={stateTone(indicator.state)}>{stateLabel(indicator.state)}</StatusBadge>
                </span>
              </div>
              <p className="tl-card-sub">{indicator.detail}</p>
              <p className="tl-small tl-muted">
                Rule {indicator.ruleCode} · raised {formatStamp(indicator.raisedAt)}
              </p>
              {can('alert.review') && indicator.state === 'open' ? (
                <button className="tl-btn small" onClick={() => setReviewing(indicator)}>
                  Review indicator
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {importOpen ? (
        <ImportPanel
          caseRef={caseRef}
          onClose={() => setImportOpen(false)}
          onDone={() => {
            void load()
          }}
        />
      ) : null}

      {selected ? (
        <EventDetail
          event={selected}
          caseRef={caseRef}
          onClose={() => setSelected(null)}
          onChanged={() => {
            void load()
          }}
        />
      ) : null}

      {reviewing ? (
        <ReviewPanel
          indicator={reviewing}
          onClose={() => setReviewing(null)}
          onChanged={() => {
            void load()
          }}
        />
      ) : null}
    </>
  )
}

export function LogsRoute() {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.logs.name }]}>
      {can(PAGES.logs.permission ?? 'logs.read') ? (
        <LogsPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.logs.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
