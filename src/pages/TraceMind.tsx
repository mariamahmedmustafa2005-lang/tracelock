import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Empty, PageHead, StatusBadge, useToast } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { errorMessage } from '../app/api/apiClient'
import {
  traceMindApi,
  type TraceMindAnswer,
  type TraceMindCase,
  type TraceMindHealth,
  type TraceMindSource,
} from '../app/api/tracemind'

/**
 * TraceMind (/tracemind).
 *
 * Mariam's assistant, inside the same shell as everything else. The page asks
 * her service three things: is it up, which cases are there, and the answer to
 * one question. Nothing is written in the browser: every answer comes back with
 * the rows it was built from, and the page shows them under the answer.
 */

const SUGGESTIONS = [
  'What is the status of TRC-2026-001 and what evidence is on it?',
  'Which cases are critical?',
  'What alerts were raised on TRC-2026-012?',
  'Tell me about TRC-2026-099',
]

interface Message {
  id: number
  role: 'user' | 'assistant'
  text: string
  sources?: TraceMindSource[]
  meta?: TraceMindAnswer['meta']
  problem?: string
}

const opening = (): Message => ({
  id: 1,
  role: 'assistant',
  text: 'Ask about a case, for example "what evidence is on TRC-2026-001?". Every answer lists the rows it was built from.',
})

export function TraceMindPage() {
  const { can } = useMe()
  const toast = useToast()
  const [health, setHealth] = useState<TraceMindHealth | null>(null)
  const [cases, setCases] = useState<TraceMindCase[]>([])
  const [messages, setMessages] = useState<Message[]>([opening()])
  const [question, setQuestion] = useState('')
  const [caseRef, setCaseRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nextId = useRef(2)
  const bottom = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    traceMindApi
      .health()
      .then(setHealth)
      .catch((problem) => setError(errorMessage(problem)))
    traceMindApi
      .cases()
      .then((answer) => setCases(answer.cases))
      .catch(() => setCases([]))
  }, [])

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const ask = async (text: string) => {
    const asked = text.trim()
    if (!asked || busy) return
    setQuestion('')
    setError('')
    setBusy(true)
    setMessages((current) => [...current, { id: nextId.current++, role: 'user', text: asked }])

    try {
      const answer = await traceMindApi.chat({ question: asked, case: caseRef || undefined })
      setMessages((current) => [
        ...current,
        {
          id: nextId.current++,
          role: 'assistant',
          text: answer.answer,
          sources: answer.sources,
          meta: answer.meta,
        },
      ])
    } catch (problem) {
      const detail = health?.problem ? `${health.problem.error} ${health.problem.hint}` : errorMessage(problem)
      setMessages((current) => [
        ...current,
        { id: nextId.current++, role: 'assistant', text: 'I could not read the case file.', problem: detail },
      ])
      toast.show(detail, 'error')
    } finally {
      setBusy(false)
    }
  }

  const providerLabel = health
    ? health.provider === 'gemini'
      ? `Gemini · ${health.model}`
      : 'Offline mode · no API key'
    : 'Checking...'

  return (
    <>
      <PageHead
        title={PAGES.traceMind.name}
        sub="The assistant that reads the case file. It answers only from the rows it read, and lists them under every answer."
      >
        <StatusBadge tone={health?.provider === 'gemini' ? 'success' : 'warn'}>{providerLabel}</StatusBadge>
        <StatusBadge tone={health?.mode === 'demo' ? 'warn' : 'info'}>
          {health?.mode === 'demo' ? 'Demo data' : health?.mode === 'live' ? 'Database' : 'Connecting'}
        </StatusBadge>
      </PageHead>

      {health?.problem ? (
        <p className="tl-note warn" style={{ marginBottom: 12 }}>
          {health.problem.error} {health.problem.hint}
        </p>
      ) : null}

      {health && !health.problem ? (
        <p className="tl-small tl-muted" style={{ margin: '0 0 10px' }}>
          Reading {health.cases ?? 0} cases. {health.provider === 'gemini' ? 'Answers come from the model, grounded in the rows below it.' : 'Answers are written from the rows without a model; set GEMINI_API_KEY to use Gemini.'}
        </p>
      ) : null}

      {error ? <p className="tl-error">{error}</p> : null}

      <section className="tl-card tl-tm-card">
        <div className="tl-tm-chat" aria-live="polite">
          {messages.map((message) => (
            <article key={message.id} className={`tl-tm-msg ${message.role}`}>
              <div className="tl-tm-who">{message.role === 'user' ? 'You' : 'TraceMind'}</div>
              <p className="tl-tm-text">{message.text}</p>
              {message.problem ? <p className="tl-note warn">{message.problem}</p> : null}
              {message.sources ? <Sources sources={message.sources} /> : null}
              {message.meta ? <Meta meta={message.meta} /> : null}
            </article>
          ))}
          {busy ? (
            <article className="tl-tm-msg assistant">
              <div className="tl-tm-who">TraceMind</div>
              <p className="tl-tm-text tl-muted">Reading the case file...</p>
            </article>
          ) : null}
          <div ref={bottom} />
        </div>

        {messages.length === 1 ? (
          <div className="tl-tm-suggestions">
            {SUGGESTIONS.map((suggestion) => (
              <button key={suggestion} type="button" className="tl-btn small" onClick={() => ask(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        ) : null}

        <form
          className="tl-tm-composer"
          onSubmit={(event) => {
            event.preventDefault()
            ask(question)
          }}
        >
          <select
            className="tl-select"
            aria-label="Case"
            value={caseRef}
            onChange={(event) => setCaseRef(event.target.value)}
          >
            <option value="">Any case</option>
            {cases.map((row) => (
              <option key={row.reference} value={row.reference}>
                {row.reference} - {row.title}
              </option>
            ))}
          </select>
          <textarea
            className="tl-input"
            rows={1}
            aria-label="Ask TraceMind"
            placeholder="Ask TraceMind..."
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                ask(question)
              }
            }}
          />
          <button type="submit" className="tl-btn primary" disabled={busy || !question.trim()}>
            {busy ? 'Reading...' : 'Send'}
          </button>
        </form>
        <p className="tl-hint" style={{ marginTop: 8 }}>
          Enter sends, Shift+Enter makes a new line. TraceMind answers only from the case file, and says when the file
          does not contain the answer.
        </p>
      </section>
    </>
  )
}

/** The rows the answer was built from. A case reference opens the case. */
function Sources({ sources }: { sources: TraceMindSource[] }) {
  const seen = new Set<string>()
  const unique = sources.filter((source) => {
    const key = `${source.table}:${source.reference ?? source.label}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  if (unique.length === 0) {
    return <p className="tl-small tl-muted">No rows were read for this answer.</p>
  }

  return (
    <div className="tl-tm-sources">
      <span className="tl-label" style={{ margin: 0 }}>
        Read from
      </span>
      {unique.map((source) => (
        <span key={`${source.table}:${source.reference ?? source.label}`} className="tl-tm-chip">
          {source.table} ·{' '}
          {source.table === 'cases' && source.reference ? (
            <Link to={`${PAGES.cases.path}/${source.reference}`}>{source.reference}</Link>
          ) : (
            source.reference ?? source.label
          )}
        </span>
      ))}
    </div>
  )
}

function Meta({ meta }: { meta: TraceMindAnswer['meta'] }) {
  const counts = Object.entries(meta.rows_read ?? {})
    .map(([key, value]) => `${value} ${key.replace('_', ' ')}`)
    .join(', ')
  return (
    <p className="tl-tm-meta">
      {meta.provider === 'gemini' ? `Gemini ${meta.model ?? ''}` : 'Offline answer'}
      {counts ? ` · ${counts} read` : ''} · {meta.latency_ms} ms
      {meta.note ? <span className="tl-tm-note"> {meta.note}</span> : null}
    </p>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function TraceMindRoute() {
  const { user, can } = useMe()
  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.traceMind.name }]}>
      {can(PAGES.traceMind.permission ?? 'ai.ask') ? (
        <TraceMindPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.traceMind.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
