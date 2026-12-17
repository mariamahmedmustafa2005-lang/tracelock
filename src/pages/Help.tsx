/**
 * PACK 06 page: Help and Support (/help).
 *
 * What each page is for, which permission opens it, and the demo accounts, so
 * someone opening the project for the first time can sign in and walk the whole
 * app without asking.
 */

import { Navigate } from 'react-router-dom'
import { PageHead, StatusBadge, Table, type Column } from '../app/components'
import { PAGES, SIDEBAR_BOTTOM, SIDEBAR_MAIN, type PageDef } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { MOCK_USERS } from '../mock/users'

const WHAT_IT_DOES: Record<string, string> = {
  dashboard: 'Counts, recent activity and the cases that need attention.',
  cases: 'Every case you are a member of, with filters, create, edit and archive.',
  caseDetail: 'One case: its evidence, notes, members, indicators and reports.',
  evidence: 'The evidence vault: upload a file, hash it, verify it, download it.',
  evidenceRecord: 'One evidence record with its versions, hashes and custody trail.',
  compare: 'Compare two evidence files and save the result to the case.',
  custody: 'The append-only chain of custody for the case, exportable as CSV.',
  logs: 'Import a log file, read the events, and review the indicators the rules raise.',
  timeline: 'Every recorded event in order, labelled with where its timestamp came from.',
  map: 'The people, accounts, addresses and evidence on a case, and what links them.',
  reports: 'Build a report from the case and export it as a PDF.',
  traceMind: 'Ask the case database a question and get an answer with its sources.',
  notifications: 'Indicators and case activity for the cases you can see.',
  settings: 'Your profile and the display preferences for this device.',
  users: 'Who can sign in, and what their role may do.',
  help: 'This page.',
}

const PAGE_ROWS: PageDef[] = [...SIDEBAR_MAIN, ...SIDEBAR_BOTTOM, PAGES.caseDetail, PAGES.evidenceRecord, PAGES.notifications]

function HelpPage() {
  const columns: Column<PageDef>[] = [
    { key: 'name', label: 'Page' },
    { key: 'path', label: 'Address', render: (row) => <span className="tl-mono">{row.path}</span> },
    {
      key: 'permission',
      label: 'Needs',
      render: (row) => (row.permission ? <StatusBadge tone="neutral">{row.permission}</StatusBadge> : <span className="tl-small tl-muted">anyone signed in</span>),
    },
    { key: 'what', label: 'What it does', render: (row) => WHAT_IT_DOES[row.key] ?? '' },
  ]

  return (
    <>
      <PageHead title={PAGES.help.name} sub="What each page is for, and how to sign in" />

      <div className="tl-card" style={{ marginBottom: 16 }}>
        <p className="tl-card-title">Demo sign-in</p>
        <p className="tl-card-sub">
          The sign-in page lists one account per role. Pick one, press Continue, and the password is the same for all of
          them: <span className="tl-mono">trace123</span>. In live mode the same page posts to the real sign-in.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {MOCK_USERS.map((account) => (
            <StatusBadge key={account.id} tone={account.role === 'Admin' ? 'danger' : 'neutral'}>
              {account.name} · {account.role} · {account.email}
            </StatusBadge>
          ))}
        </div>
      </div>

      <Table columns={columns} rows={PAGE_ROWS} getKey={(row) => row.key} />

      <div className="tl-card" style={{ marginTop: 16 }}>
        <p className="tl-card-title">Running it</p>
        <p className="tl-card-sub">
          <span className="tl-mono">npm install</span>, then <span className="tl-mono">npm run dev</span> starts the API
          and the app together. With no database configured the app runs in demo mode; set DATABASE_URL in .env and run{' '}
          <span className="tl-mono">npm run db:load</span> to use TiDB. <span className="tl-mono">npm run build</span>{' '}
          checks the types, builds the front end and type-checks the server.
        </p>
      </div>
    </>
  )
}

export function HelpRoute() {
  const { user } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.help.name }]}>
      <HelpPage />
    </AppShell>
  )
}
