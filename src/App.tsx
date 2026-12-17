import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './app/shell/AppShell'
import { Empty, PageHead } from './app/components'
import { PAGES, type PageDef } from './app/routes'
import { useMe } from './app/auth/useMe'
import { LoginPage } from './pages/Login'
import { PlaceholderPage } from './pages/Placeholder'
import { LogsRoute } from './pages/Logs'
import { TimelineRoute } from './pages/Timeline'
import { DashboardRoute } from './pages/Dashboard'
import { CasesRoute } from './pages/Cases'
import { CaseDetailRoute } from './pages/CaseDetail'
import { EvidenceVaultRoute } from './pages/EvidenceVault'
import { EvidenceRecordRoute } from './pages/EvidenceRecord'
import { CustodyRoute } from './pages/Custody'
import { CompareRoute } from './pages/Compare'
import { ReportsRoute } from './pages/Reports'
import { TraceMindRoute } from './pages/TraceMind'
import { NotFoundPage } from './pages/NotFound'

/**
 * The route table. Each line ties one fixed path from src/app/routes.ts to a
 * component.
 *
 * Merged so far: Dashboard, Cases, Case detail (pack 02); Evidence Vault,
 * Evidence record, Chain of Custody (pack 03); File Comparison and Reports
 * (pack 04); TraceMind. Everything else is still the shared PlaceholderPage, so
 * the paths and names are reserved and reachable before pack 05 and 06 land.
 */

function NoAccess({ page }: { page: PageDef }) {
  return (
    <>
      <PageHead title={page.name} sub="Your role does not include this page." />
      <Empty
        title="You need another permission"
        sub={`This page needs ${page.permission}. Sign in as an Admin to see it, and remember the real server refuses the request too, whatever the page shows.`}
      />
    </>
  )
}

function PageRoute({ page, mockTable = false }: { page: PageDef; mockTable?: boolean }) {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  const allowed = !page.permission || can(page.permission)

  return (
    <AppShell crumbs={[{ label: page.name }]}>
      {allowed ? <PlaceholderPage page={page} showMockTable={mockTable} /> : <NoAccess page={page} />}
    </AppShell>
  )
}

export function App() {
  return (
    <Routes>
      <Route path={PAGES.login.path} element={<LoginPage />} />

      {/* pack 02: dashboard, cases, case detail */}
      <Route path={PAGES.dashboard.path} element={<DashboardRoute />} />
      <Route path={PAGES.cases.path} element={<CasesRoute />} />
      <Route path={PAGES.caseDetail.path} element={<CaseDetailRoute />} />

      {/* pack 03: evidence vault, evidence record, chain of custody */}
      <Route path={PAGES.evidence.path} element={<EvidenceVaultRoute />} />
      <Route path={PAGES.evidenceRecord.path} element={<EvidenceRecordRoute />} />
      <Route path={PAGES.custody.path} element={<CustodyRoute />} />

      {/* pack 04: file comparison, reports */}
      <Route path={PAGES.compare.path} element={<CompareRoute />} />
      <Route path={PAGES.reports.path} element={<ReportsRoute />} />

      {/* TraceMind: Mariam's assistant, mounted from tracemind/ */}
      <Route path={PAGES.traceMind.path} element={<TraceMindRoute />} />

      {/* not merged yet */}
      <Route path={PAGES.logs.path} element={<LogsRoute />} />
      <Route path={PAGES.timeline.path} element={<TimelineRoute />} />
      <Route path={PAGES.map.path} element={<PageRoute page={PAGES.map} />} />
      <Route path={PAGES.notifications.path} element={<PageRoute page={PAGES.notifications} />} />
      <Route path={PAGES.settings.path} element={<PageRoute page={PAGES.settings} />} />
      <Route path={PAGES.users.path} element={<PageRoute page={PAGES.users} />} />
      <Route path={PAGES.help.path} element={<PageRoute page={PAGES.help} />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
