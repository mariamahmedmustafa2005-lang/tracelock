/**
 * The fixed page names and paths for the whole product.
 *
 * Every page in the app has exactly one name and one path, and they are written
 * here once. Use PAGES.cases.name instead of typing "Cases" in a component, and
 * PAGES.cases.path instead of typing "/cases". That is how six people keep the
 * same words on the same screens.
 *
 * `permission` is the permission code a user needs to open the page. The sidebar
 * hides a page the signed-in user may not open, and the real backend refuses it
 * as well. Hiding a link is not security.
 */

export interface PageDef {
  key: string
  name: string
  path: string
  permission: string | null
  /** shown in the sidebar */
  inSidebar: boolean
  /** 'main' sits at the top of the sidebar, 'bottom' above the sign-out row */
  group: 'main' | 'bottom' | 'hidden'
}

export const PAGES: Record<string, PageDef> = {
  dashboard: { key: 'dashboard', name: 'Dashboard', path: '/', permission: 'case.read', inSidebar: true, group: 'main' },
  cases: { key: 'cases', name: 'Cases', path: '/cases', permission: 'case.read', inSidebar: true, group: 'main' },
  caseDetail: { key: 'caseDetail', name: 'Case detail', path: '/cases/:caseRef', permission: 'case.read', inSidebar: false, group: 'hidden' },
  evidence: { key: 'evidence', name: 'Evidence Vault', path: '/evidence', permission: 'evidence.read', inSidebar: true, group: 'main' },
  evidenceRecord: { key: 'evidenceRecord', name: 'Evidence record', path: '/evidence/:evidenceRef', permission: 'evidence.read', inSidebar: false, group: 'hidden' },
  compare: { key: 'compare', name: 'File Comparison', path: '/compare', permission: 'comparison.run', inSidebar: true, group: 'main' },
  custody: { key: 'custody', name: 'Chain of Custody', path: '/custody', permission: 'custody.read', inSidebar: true, group: 'main' },
  logs: { key: 'logs', name: 'Log Analysis', path: '/logs', permission: 'logs.read', inSidebar: true, group: 'main' },
  timeline: { key: 'timeline', name: 'Investigation Timeline', path: '/timeline', permission: 'timeline.read', inSidebar: true, group: 'main' },
  map: { key: 'map', name: 'Relationship Map', path: '/map', permission: 'case.read', inSidebar: true, group: 'main' },
  reports: { key: 'reports', name: 'Reports', path: '/reports', permission: 'report.write', inSidebar: true, group: 'main' },
  traceMind: { key: 'traceMind', name: 'TraceMind', path: '/tracemind', permission: 'ai.ask', inSidebar: true, group: 'main' },
  notifications: { key: 'notifications', name: 'Notifications', path: '/notifications', permission: null, inSidebar: false, group: 'hidden' },
  settings: { key: 'settings', name: 'Settings', path: '/settings', permission: null, inSidebar: true, group: 'bottom' },
  users: { key: 'users', name: 'User Management', path: '/users', permission: 'user.manage', inSidebar: true, group: 'bottom' },
  help: { key: 'help', name: 'Help and Support', path: '/help', permission: null, inSidebar: true, group: 'bottom' },
  login: { key: 'login', name: 'Sign in', path: '/login', permission: null, inSidebar: false, group: 'hidden' },
  notFound: { key: 'notFound', name: 'Not found', path: '/404', permission: null, inSidebar: false, group: 'hidden' },
}

/** The order of the sidebar, top to bottom. */
export const SIDEBAR_MAIN: PageDef[] = [
  PAGES.dashboard,
  PAGES.cases,
  PAGES.evidence,
  PAGES.compare,
  PAGES.custody,
  PAGES.logs,
  PAGES.timeline,
  PAGES.map,
  PAGES.reports,
  PAGES.traceMind,
]

export const SIDEBAR_BOTTOM: PageDef[] = [PAGES.users, PAGES.settings, PAGES.help]

/** A small icon per page, so the sidebar reads like the prototype. */
export const PAGE_ICONS: Record<string, string> = {
  dashboard: '▦',
  cases: '▤',
  evidence: '▣',
  compare: '⇄',
  custody: '⛓',
  logs: '≣',
  timeline: '≡',
  map: '⬡',
  reports: '▭',
  traceMind: '✦',
  users: '☰',
  settings: '⚙',
  help: '?',
}
