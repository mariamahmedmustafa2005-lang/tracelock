import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './app/shell/AppShell'
import { Empty, PageHead } from './app/components'
import { PAGES, type PageDef } from './app/routes'
import { useMe } from './app/auth/useMe'
import { LoginPage } from './pages/Login'
import { PlaceholderPage } from './pages/Placeholder'
import { DashboardRoute } from './pages/Dashboard'
import { CasesRoute } from './pages/Cases'
import { CaseDetailRoute } from './pages/CaseDetail'
import { NotFoundPage } from './pages/NotFound'
import { LogsRoute } from './pages/Logs'
import { TimelineRoute } from './pages/Timeline'

/**
 * The route table. Each line ties one fixed path from src/app/routes.ts to a
 * component. When a real page is ready, swap PlaceholderPage for it here.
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

      <Route path={PAGES.dashboard.path} element={<DashboardRoute />} />
      <Route path={PAGES.cases.path} element={<CasesRoute />} />
      <Route path={PAGES.caseDetail.path} element={<CaseDetailRoute />} />
      <Route path={PAGES.evidence.path} element={<PageRoute page={PAGES.evidence} />} />
      <Route path={PAGES.evidenceRecord.path} element={<PageRoute page={PAGES.evidenceRecord} />} />
      <Route path={PAGES.compare.path} element={<PageRoute page={PAGES.compare} />} />
      <Route path={PAGES.custody.path} element={<PageRoute page={PAGES.custody} />} />
      <Route path={PAGES.logs.path} element={<LogsRoute />} />
      <Route path={PAGES.timeline.path} element={<TimelineRoute />} />
      <Route path={PAGES.map.path} element={<PageRoute page={PAGES.map} />} />
      <Route path={PAGES.reports.path} element={<PageRoute page={PAGES.reports} />} />
      <Route path={PAGES.traceMind.path} element={<PageRoute page={PAGES.traceMind} />} />
      <Route path={PAGES.notifications.path} element={<PageRoute page={PAGES.notifications} />} />
      <Route path={PAGES.settings.path} element={<PageRoute page={PAGES.settings} />} />
      <Route path={PAGES.users.path} element={<PageRoute page={PAGES.users} />} />
      <Route path={PAGES.help.path} element={<PageRoute page={PAGES.help} />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

