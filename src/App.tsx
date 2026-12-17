import { Route, Routes } from 'react-router-dom'
import { LoginPage } from './pages/Login'
import { LogsRoute } from './pages/Logs'
import { MapRoute } from './pages/Map'
import { UsersRoute } from './pages/Users'
import { SettingsRoute } from './pages/Settings'
import { HelpRoute } from './pages/Help'
import { NotificationsRoute } from './pages/Notifications'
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
import { PAGES } from './app/routes'

/**
 * The route table. Each line ties one fixed path from src/app/routes.ts to a
 * component.
 *
 * Every page in the sidebar is a real page now: Dashboard, Cases and Case detail
 * (pack 02); Evidence Vault, Evidence record and Chain of Custody (pack 03);
 * File Comparison and Reports (pack 04); Log Analysis and Investigation
 * Timeline (pack 05); Relationship Map, Notifications, Settings, User
 * Management and Help (pack 06); TraceMind. No path falls through to the
 * placeholder any more.
 */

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
      <Route path={PAGES.map.path} element={<MapRoute />} />
      <Route path={PAGES.notifications.path} element={<NotificationsRoute />} />
      <Route path={PAGES.settings.path} element={<SettingsRoute />} />
      <Route path={PAGES.users.path} element={<UsersRoute />} />
      <Route path={PAGES.help.path} element={<HelpRoute />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
