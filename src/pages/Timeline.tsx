/**
 * PACK 05 page 2: Investigation Timeline (/timeline).
 *
 * One case, every recorded event in order, grouped by day, each entry carrying
 * where its timestamp came from: Recorded by TraceLock, Imported from a log
 * file, or Entered by an investigator. Notes can be added without reloading.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Empty, Modal, PageHead, StatusBadge, Tabs } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { addTimelineNote, loadTimeline, type TimelineCategory, type TimelineEntry } from '../app/api/pack05'
import { CaseSelect, formatDay, formatStamp, useCaseChoice } from './pack05Shared'

const CATEGORIES: (TimelineCategory | 'all')[] = ['all', 'evidence', 'comparison', 'log', 'custody', 'note', 'report']

const CATEGORY_LABEL: Record<TimelineCategory, string> = {
  evidence: 'Evidence',
  comparison: 'Comparison',
  log: 'Log',
  custody: 'Chain of custody',
  note: 'Note',
  report: 'Report',
}

function sourceLabel(entry: TimelineEntry): string {
  if (entry.timestampSource === 'imported') return 'Imported from a log file'
  if (entry.timestampSource === 'entered') return 'Entered by an investigator'
  return 'Recorded by TraceLock'
}

function sourceTone(entry: TimelineEntry): 'neutral' | 'info' | 'warn' {
  if (entry.timestampSource === 'imported') return 'info'
  if (entry.timestampSource === 'entered') return 'warn'
  return 'neutral'
}

function AddNote({ caseRef, onClose, onAdded }: { caseRef: string; onClose: () => void; onAdded: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const submit = async () => {
    if (!text.trim()) return
    setBusy(true)
    setMessage(null)
    try {
      const answer = await addTimelineNote(caseRef, text.trim())
      setMessage(answer.live ? 'Note added.' : 'Note added to the demo records.')
      setText('')
      onAdded()
      onClose()
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : 'The note did not save.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title="Add an investigator note" onClose={onClose}>
      <div className="tl-grid">
        <label className="tl-small tl-muted">
          Note
          <textarea
            className="tl-input"
            rows={4}
            value={text}
            placeholder="What happened, and where you saw it."
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <p className="tl-small tl-muted">This is saved as an investigator-entered event, not as recorded evidence.</p>
        {message ? <p className="tl-hint">{message}</p> : null}
        <div>
          <button className="tl-btn" onClick={onClose}>
            Cancel
          </button>{' '}
          <button className="tl-btn primary" onClick={submit} disabled={busy || !text.trim()}>
            Add note
          </button>
        </div>
      </div>
    </Modal>
  )
}

function TimelinePage() {
  const { can } = useMe()
  const choice = useCaseChoice()
  const caseRef = choice.caseRef

  const [category, setCategory] = useState<TimelineCategory | 'all'>('all')
  const [q, setQ] = useState('')
  const [entries, setEntries] = useState<TimelineEntry[]>([])
  const [live, setLive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const answer = await loadTimeline(caseRef, { category, q })
      setEntries(answer.data)
      setLive(answer.live)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The timeline did not load.')
    } finally {
      setBusy(false)
    }
  }, [caseRef, category, q])

  useEffect(() => {
    void load()
  }, [load])

  const grouped = useMemo(() => {
    const days = new Map<string, TimelineEntry[]>()
    for (const entry of entries) {
      const day = formatDay(entry.occurredAt)
      const bucket = days.get(day)
      if (bucket) bucket.push(entry)
      else days.set(day, [entry])
    }
    return [...days.entries()]
  }, [entries])

  return (
    <>
      <PageHead title={PAGES.timeline.name} sub="Every recorded event in order, with where its timestamp came from">
        <CaseSelect choice={choice} />
        {can('timeline.write') ? (
          <button className="tl-btn primary" onClick={() => setNoteOpen(true)}>
            Add note
          </button>
        ) : null}
      </PageHead>

      {!live && !busy ? (
        <p className="tl-hint">
          <StatusBadge tone="warn">Demo records</StatusBadge> These come from the demo seed records, not from a database.
        </p>
      ) : null}
      {error ? <p className="tl-error">{error}</p> : null}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <Tabs
          tabs={CATEGORIES.map((option) => (option === 'all' ? 'All' : CATEGORY_LABEL[option]))}
          active={category === 'all' ? 'All' : CATEGORY_LABEL[category]}
          onChange={(label) => {
            const found = CATEGORIES.find((option) => (option === 'all' ? 'All' : CATEGORY_LABEL[option]) === label)
            setCategory(found ?? 'all')
          }}
        />
        <input
          className="tl-input"
          style={{ maxWidth: 260 }}
          value={q}
          placeholder="Search the timeline…"
          onChange={(event) => setQ(event.target.value)}
        />
      </div>

      {grouped.length === 0 && !busy ? (
        <Empty title="Nothing on this case yet" sub="Log events, evidence and notes appear here as they happen." />
      ) : (
        grouped.map(([day, items]) => (
          <section key={day} style={{ marginBottom: 24 }}>
            <h2 className="tl-small tl-muted" style={{ marginBottom: 8 }}>
              {day}
            </h2>
            <div className="tl-grid">
              {items.map((entry) => (
                <article className="tl-card" key={entry.id} style={{ borderLeft: '3px solid var(--tl-border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <strong>{entry.title}</strong>
                    <span>
                      <StatusBadge tone="neutral">{CATEGORY_LABEL[entry.category]}</StatusBadge>{' '}
                      <StatusBadge tone={sourceTone(entry)}>{sourceLabel(entry)}</StatusBadge>
                    </span>
                  </div>
                  {entry.detail ? <p className="tl-card-sub">{entry.detail}</p> : null}
                  <p className="tl-small tl-muted">
                    <span className="tl-mono">{entry.reference}</span> · {formatStamp(entry.occurredAt)}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ))
      )}

      {noteOpen ? (
        <AddNote
          caseRef={caseRef}
          onClose={() => setNoteOpen(false)}
          onAdded={() => {
            void load()
          }}
        />
      ) : null}
    </>
  )
}

export function TimelineRoute() {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.timeline.name }]}>
      {can(PAGES.timeline.permission ?? 'timeline.read') ? (
        <TimelinePage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.timeline.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
