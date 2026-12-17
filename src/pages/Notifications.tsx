/**
 * PACK 06 page: Notifications (/notifications).
 *
 * Indicators raised by the log rules and the recent activity on the cases the
 * signed-in user can see, newest first. Read state is kept in the browser, so
 * marking things read works in demo mode and needs no table.
 */

import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Empty, PageHead, StatusBadge, Tabs } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { loadNotifications, type AppNotification } from '../app/api/pack06'
import { formatStamp, useCaseChoice } from './pack05Shared'

const READ_KEY = 'tracelock.notifications.read'
const FILTERS = ['All', 'Indicators', 'Evidence', 'Case'] as const
type Filter = (typeof FILTERS)[number]

function readSet(): string[] {
  try {
    const raw = localStorage.getItem(READ_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function toneFor(notification: AppNotification): 'neutral' | 'success' | 'warn' | 'danger' | 'info' {
  if (notification.kind === 'alert') return notification.severity === 'critical' || notification.severity === 'high' ? 'danger' : 'warn'
  if (notification.kind === 'evidence') return 'success'
  return 'info'
}

function NotificationsPage() {
  const choice = useCaseChoice()
  const [rows, setRows] = useState<AppNotification[]>([])
  const [live, setLive] = useState(true)
  const [filter, setFilter] = useState<Filter>('All')
  const [read, setRead] = useState<string[]>(() => readSet())

  const caseRefs = useMemo(
    () => (choice.cases.length > 0 ? choice.cases.map((row) => row.reference) : [choice.caseRef]),
    [choice.cases, choice.caseRef],
  )

  useEffect(() => {
    let alive = true
    loadNotifications(caseRefs)
      .then((answer) => {
        if (!alive) return
        setRows(answer.data)
        setLive(answer.live)
      })
      .catch(() => {
        if (alive) setRows([])
      })
    return () => {
      alive = false
    }
  }, [caseRefs])

  const saveRead = (next: string[]) => {
    setRead(next)
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(next))
    } catch {
      // A blocked storage does not break the page; the badge is just not remembered.
    }
  }

  const shown = rows.filter((row) => {
    if (filter === 'All') return true
    if (filter === 'Indicators') return row.kind === 'alert'
    if (filter === 'Evidence') return row.kind === 'evidence'
    return row.kind === 'case'
  })

  const unread = rows.filter((row) => !read.includes(row.id)).length

  return (
    <>
      <PageHead title={PAGES.notifications.name} sub="Indicators and case activity for the cases you can see">
        <StatusBadge tone={unread > 0 ? 'warn' : 'success'}>{unread > 0 ? `${unread} unread` : 'All read'}</StatusBadge>
        <button className="tl-btn small" onClick={() => saveRead(rows.map((row) => row.id))} disabled={unread === 0}>
          Mark all read
        </button>
      </PageHead>

      {!live ? (
        <p className="tl-hint">
          <StatusBadge tone="warn">Demo records</StatusBadge> The server is not answering, so these come from the demo cases.
        </p>
      ) : null}

      <Tabs tabs={[...FILTERS]} active={filter} onChange={(tab) => setFilter(tab as Filter)} />

      {shown.length === 0 ? (
        <Empty title="Nothing here" sub="New indicators and case activity will appear in this list." />
      ) : (
        <div className="tl-grid">
          {shown.map((row) => {
            const isRead = read.includes(row.id)
            return (
              <article
                className="tl-card"
                key={row.id}
                style={{ borderLeft: `3px solid ${isRead ? 'var(--tl-border)' : 'var(--tl-blue)'}`, opacity: isRead ? 0.75 : 1 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <strong>{row.title}</strong>
                  <span>
                    <StatusBadge tone={toneFor(row)}>{row.kind}</StatusBadge>{' '}
                    <StatusBadge tone="neutral">{row.caseRef}</StatusBadge>
                  </span>
                </div>
                <p className="tl-card-sub">{row.detail}</p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="tl-small tl-muted">{formatStamp(row.at)}</span>
                  {isRead ? (
                    <span className="tl-small tl-muted">Read</span>
                  ) : (
                    <button className="tl-btn small" onClick={() => saveRead([...read, row.id])}>
                      Mark read
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}

export function NotificationsRoute() {
  const { user } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.notifications.name }]}>
      <NotificationsPage />
    </AppShell>
  )
}
