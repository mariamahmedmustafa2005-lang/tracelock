import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  Empty,
  PageHead,
  StatusBadge,
  Table,
  toneForStatus,
  useToast,
  type Column,
  type Tone,
} from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { loadDashboard, type CaseRow, type DashboardData, type DayCount } from '../app/api/pack02'
import { demoUserByName, type CasePriority, type CaseStatus } from '../mock/pack02'

/**
 * Dashboard. The first screen after sign in: the six counts, cases opened per
 * day, the cases by status, the reviews waiting and the newest cases.
 *
 * The page reads one GET /api/dashboard answer, exactly the shape the build
 * pack gives. Until that server runs, the same shape is filled from the seed
 * records in src/mock/pack02.ts, and a line at the bottom says so.
 */

const STATUS_ORDER: CaseStatus[] = ['Open', 'In Progress', 'Under Review', 'Closed']

/** One colour per status, used by the ring and its legend. */
const STATUS_COLOR: Record<CaseStatus, string> = {
  Open: 'var(--tl-blue)',
  'In Progress': 'var(--tl-amber)',
  'Under Review': '#a78bfa',
  Closed: 'var(--tl-green)',
}

const PRIORITY_TONE: Record<CasePriority, Tone> = {
  Critical: 'danger',
  High: 'warn',
  Medium: 'warn',
  Low: 'success',
}

/* ------------------------------------------------------------------ pieces */

/** The ring: one arc per status, with the total in the middle. */
function StatusRing({ rows }: { rows: { status: CaseStatus; count: number }[] }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  const radius = 52
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={`Cases by status, ${total} in total`}>
      <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--tl-surface-2)" strokeWidth="16" />
      {total === 0
        ? null
        : rows.map((row) => {
            if (row.count === 0) return null
            const length = (row.count / total) * circumference
            const arc = (
              <circle
                key={row.status}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={STATUS_COLOR[row.status]}
                strokeWidth="16"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 70 70)"
              />
            )
            offset += length
            return arc
          })}
      <text x="70" y="66" textAnchor="middle" fill="var(--tl-text)" fontSize="26" fontWeight="600">
        {total}
      </text>
      <text x="70" y="86" textAnchor="middle" fill="var(--tl-muted)" fontSize="11">
        cases
      </text>
    </svg>
  )
}

/** Cases opened per day. Hover a bar for the exact count; days with zero still show. */
function DayChart({ data }: { data: DayCount[] }) {
  const [hovered, setHovered] = useState<string | null>(null)
  const highest = Math.max(1, ...data.map((item) => item.count))

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 150 }}>
        {data.map((item) => (
          <div
            key={item.day}
            style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}
          >
            <span className="tl-small" style={{ opacity: hovered === item.day ? 1 : 0, transition: 'opacity .15s' }}>
              {item.count}
            </span>
            <div
              title={`${item.day}: ${item.count} ${item.count === 1 ? 'case' : 'cases'} opened`}
              onMouseEnter={() => setHovered(item.day)}
              onMouseLeave={() => setHovered(null)}
              style={{
                width: '100%',
                height: `${(item.count / highest) * 100}%`,
                minHeight: 4,
                borderRadius: '6px 6px 0 0',
                background: hovered === item.day ? 'var(--tl-blue-2)' : 'var(--tl-blue)',
                transition: 'background .15s',
              }}
            />
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        {data.map((item) => (
          <span key={item.day} className="tl-small tl-muted" style={{ flex: 1, textAlign: 'center' }}>
            {item.day}
          </span>
        ))}
      </div>

      {/* The same numbers as a table, for anyone who cannot hover a bar. */}
      <details style={{ marginTop: 10 }}>
        <summary className="tl-small tl-muted" style={{ cursor: 'pointer' }}>
          Show the same numbers as a table
        </summary>
        <div className="tl-table-wrap" style={{ marginTop: 8 }}>
          <table className="tl-table">
            <thead>
              <tr>
                <th>Day</th>
                <th>Cases opened</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.day}>
                  <td>{item.day}</td>
                  <td>{item.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

/** A card header: title, one line under it, and the one link that belongs to it. */
function CardHead({ title, sub, action }: { title: string; sub: string; action?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
      <div style={{ flex: 1 }}>
        <h2 className="tl-card-title">{title}</h2>
        <p className="tl-card-sub">{sub}</p>
      </div>
      {action}
    </div>
  )
}

const recentColumns: Column<CaseRow>[] = [
  {
    key: 'reference',
    label: 'Case',
    render: (row) => (
      <div>
        <Link to={`${PAGES.cases.path}/${row.reference}`} style={{ color: 'var(--tl-blue-2)', fontWeight: 600 }}>
          {row.reference}
        </Link>
        <div className="tl-small tl-muted">{row.title}</div>
      </div>
    ),
  },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge tone={toneForStatus(row.status)}>{row.status}</StatusBadge> },
  { key: 'priority', label: 'Priority', render: (row) => <StatusBadge tone={PRIORITY_TONE[row.priority]}>{row.priority}</StatusBadge> },
  { key: 'lead', label: 'Lead' },
  { key: 'evidenceCount', label: 'Evidence' },
  { key: 'updatedAt', label: 'Updated' },
]

/* ------------------------------------------------------------------- page */

export function DashboardPage() {
  const { user, can } = useMe()
  const toast = useToast()
  const [state, setState] = useState<{ data: DashboardData | null; live: boolean }>({ data: null, live: false })

  // The seed id of the signed-in person, so the demo shows their own cases.
  const seedUserId = useMemo(() => (user ? demoUserByName(user.name)?.id : undefined), [user])

  useEffect(() => {
    let alive = true
    loadDashboard(seedUserId).then((loaded) => {
      if (alive) setState(loaded)
    })
    return () => {
      alive = false
    }
  }, [seedUserId])

  const data = state.data

  /** A button for a page another pack owns: the fixed name only, no link yet. */
  const nameOnly = (pageName: string) => () =>
    toast.show(`${pageName} belongs to another pack, so this is the name only until integration.`, 'success')

  if (!data) {
    return (
      <PageHead title={PAGES.dashboard.name} sub="Loading the workspace overview.">
        <span />
      </PageHead>
    )
  }

  const { counts } = data

  const cards = [
    { key: 'total', label: 'Total cases', value: counts.totalCases, note: 'Cases you may see', permission: 'case.read' },
    { key: 'active', label: 'Active cases', value: counts.activeCases, note: 'Not closed yet', permission: 'case.read' },
    { key: 'evidence', label: 'Evidence files', value: counts.evidenceFiles, note: 'In your cases', permission: 'evidence.read' },
    { key: 'analyzed', label: 'Files analyzed', value: counts.filesAnalyzed, note: 'Status analyzed', permission: 'evidence.read' },
    { key: 'reviews', label: 'Pending reviews', value: counts.pendingReviews, note: 'Alerts not reviewed', permission: 'logs.read' },
    { key: 'critical', label: 'Critical alerts', value: counts.criticalAlerts, note: 'Needs an investigator', permission: 'logs.read' },
  ].filter((card) => can(card.permission))

  const waiting = data.waitingOnProcessing
  const recentActivity = data.recentActivity ?? []

  return (
    <>
      <PageHead
        title={PAGES.dashboard.name}
        sub="Workspace overview for the Ghost Byte team."
      >
        <Link className="tl-btn primary" to={`${PAGES.cases.path}?new=1`}>
          + New case
        </Link>
        <button type="button" className="tl-btn" onClick={nameOnly(PAGES.evidence.name)}>
          ↑ Upload evidence
        </button>
      </PageHead>

      {/* Six counts. A card the user may not read is hidden, not shown as zero. */}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginBottom: 12 }}>
        {cards.map((card) => (
          <section key={card.key} className="tl-card" style={{ padding: 12 }}>
            <p className="tl-label" style={{ margin: 0 }}>
              {card.label}
            </p>
            <p style={{ fontSize: 26, fontWeight: 600, margin: '6px 0 2px', lineHeight: 1 }}>{card.value}</p>
            <p className="tl-small tl-muted" style={{ margin: 0 }}>
              {card.note}
            </p>
          </section>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start' }}>
        {/* left column */}
        <div style={{ flex: '1 1 560px', display: 'grid', gap: 12, minWidth: 0 }}>
          <section className="tl-card">
            <CardHead
              title="Cases by status"
              sub="All cases in the workspace"
              action={
                <Link className="tl-small" to={PAGES.cases.path} style={{ color: 'var(--tl-blue-2)' }}>
                  Open cases
                </Link>
              }
            />
            <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
              <StatusRing rows={data.statusCounts} />
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                {STATUS_ORDER.map((status) => {
                  const row = data.statusCounts.find((item) => item.status === status) ?? { status, count: 0 }
                  return (
                    <li key={row.status} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: STATUS_COLOR[row.status] }} />
                      <Link
                        className="tl-small"
                        to={`${PAGES.cases.path}?status=${encodeURIComponent(row.status)}`}
                        style={{ color: 'var(--tl-text)', textDecoration: 'none' }}
                      >
                        {row.status}
                      </Link>
                      <span className="tl-small tl-muted">{row.count}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          <section className="tl-card">
            <CardHead title="Cases opened per day" sub="Last 7 days. Hover a bar for the exact count." />
            <DayChart data={data.casesPerDay} />
          </section>

          <section className="tl-card">
            <CardHead
              title="Recent cases"
              sub="Most recently updated first"
              action={
                <Link className="tl-small" to={PAGES.cases.path} style={{ color: 'var(--tl-blue-2)' }}>
                  All cases
                </Link>
              }
            />
            {data.recentCases.length === 0 ? (
              <Empty title="No cases yet" sub="Cases you are a member of show up here." />
            ) : (
              <Table columns={recentColumns} rows={data.recentCases} getKey={(row) => row.reference} />
            )}
          </section>
        </div>

        {/* right column */}
        <div style={{ flex: '1 1 300px', display: 'grid', gap: 12, minWidth: 0 }}>
          <section className="tl-card">
            <CardHead
              title="Alerts to review"
              sub={`${data.pendingReviews.length} waiting`}
              action={
                <button type="button" className="tl-small tl-btn" style={{ padding: '2px 8px' }} onClick={nameOnly(PAGES.logs.name)}>
                  {PAGES.logs.name}
                </button>
              }
            />
            {data.pendingReviews.length === 0 ? (
              <Empty title="Nothing waiting" sub="No alerts need a review right now." />
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                {data.pendingReviews.slice(0, 5).map((review) => (
                  <li key={review.reference} style={{ borderTop: '1px solid var(--tl-border)', paddingTop: 10 }}>
                    <p style={{ margin: 0, fontWeight: 600, fontSize: 13.5 }}>{review.title}</p>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
                      <StatusBadge tone={PRIORITY_TONE[review.severity]}>{review.severity}</StatusBadge>
                      <span className="tl-small tl-muted tl-mono">
                        {review.reference} · {review.caseRef} · {review.raisedAt}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {typeof waiting === 'number' ? (
            <section className="tl-card">
              <CardHead
                title="Waiting on processing"
                sub="Evidence not analyzed yet"
                action={
                  <button type="button" className="tl-small tl-btn" style={{ padding: '2px 8px' }} onClick={nameOnly(PAGES.evidence.name)}>
                    Open vault
                  </button>
                }
              />
              <p style={{ fontSize: 26, fontWeight: 600, margin: '6px 0 2px', lineHeight: 1 }}>{waiting}</p>
              <p className="tl-small tl-muted" style={{ margin: 0 }}>
                Files queued or processing
              </p>
            </section>
          ) : null}

          <section className="tl-card">
            <CardHead
              title="Recent activity"
              sub="Newest notes on your cases"
              action={
                <button type="button" className="tl-small tl-btn" style={{ padding: '2px 8px' }} onClick={nameOnly(PAGES.timeline.name)}>
                  {PAGES.timeline.name}
                </button>
              }
            />
            {recentActivity.length === 0 ? (
              <Empty title="No activity yet" sub="Notes entered by an investigator show up here." />
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                {recentActivity.map((note) => (
                  <li key={`${note.caseRef}-${note.at}-${note.author}`} style={{ borderTop: '1px solid var(--tl-border)', paddingTop: 8 }}>
                    <p className="tl-small" style={{ margin: 0 }}>
                      {note.body}
                    </p>
                    <p className="tl-small tl-muted tl-mono" style={{ margin: '4px 0 0' }}>
                      {note.caseRef} · {note.author} · {note.at}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="tl-card">
            <CardHead title="Quick actions" sub="Each one opens its own page" />
            <div style={{ display: 'grid', gap: 8 }}>
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.compare.name)}>
                ⇄ {PAGES.compare.name}
              </button>
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.logs.name)}>
                ≣ {PAGES.logs.name}
              </button>
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.reports.name)}>
                ▭ {PAGES.reports.name}
              </button>
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.traceMind.name)}>
                ✦ Ask {PAGES.traceMind.name}
              </button>
            </div>
          </section>
        </div>
      </div>

      <p className="tl-small tl-muted" style={{ marginTop: 12 }}>
        {state.live
          ? 'Reading GET /api/dashboard.'
          : 'Demo records from the database seed. Start the API and the same screen reads GET /api/dashboard.'}
      </p>
    </>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function DashboardRoute() {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.dashboard.name }]}>
      {can(PAGES.dashboard.permission ?? 'case.read') ? (
        <DashboardPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.dashboard.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}