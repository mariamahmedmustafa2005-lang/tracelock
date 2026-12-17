import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { PAGE_ICONS, PAGES, SIDEBAR_BOTTOM, SIDEBAR_MAIN } from '../routes'
import { useMe } from '../auth/useMe'
import { useTheme } from '../theme'
import { useToast } from '../components/Toast'
import { MOCK_NOTIFICATIONS } from '../../mock/data'

export interface Crumb {
  label: string
  to?: string
}

/**
 * The shell every page renders inside: sidebar, top bar, breadcrumbs,
 * notifications bell, user menu and theme switch.
 *
 * A page never builds its own sidebar. It renders <AppShell crumbs={[...]}>.
 */
export function AppShell({ crumbs = [], children }: { crumbs?: Crumb[]; children: ReactNode }) {
  const { user, can, signOut, mode } = useMe()
  const { theme, toggle } = useTheme()
  const toast = useToast()
  const navigate = useNavigate()

  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 900)
  const [menu, setMenu] = useState<'none' | 'bell' | 'user'>('none')
  const [readIds, setReadIds] = useState<string[]>([])

  // On a narrow screen the sidebar starts as icons only, so the page keeps its width.
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 900) setCollapsed(true)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const mainItems = SIDEBAR_MAIN.filter((page) => !page.permission || can(page.permission))
  const bottomItems = SIDEBAR_BOTTOM.filter((page) => !page.permission || can(page.permission))
  const unread = MOCK_NOTIFICATIONS.filter((item) => !item.read && !readIds.includes(item.id)).length

  const handleSignOut = () => {
    setMenu('none')
    signOut()
    navigate(PAGES.login.path, { replace: true })
  }

  return (
    <div className="tl-shell">
      <aside className={`tl-sidebar${collapsed ? ' collapsed' : ''}`}>
        <div className="tl-brand">
          <span className="tl-brand-mark">TL</span>
          {collapsed ? null : (
            <span>
              <span className="tl-brand-name">TraceLock</span>
              <span className="tl-brand-sub">Evidence intelligence</span>
            </span>
          )}
        </div>

        <nav className="tl-nav" aria-label="Main">
          {mainItems.map((page) => (
            <NavLink
              key={page.key}
              to={page.path}
              end={page.path === '/'}
              className={({ isActive }) => `tl-nav-item${isActive ? ' active' : ''}`}
              title={page.name}
            >
              <span className="tl-nav-ico" aria-hidden="true">
                {PAGE_ICONS[page.key] ?? '•'}
              </span>
              {collapsed ? null : page.name}
            </NavLink>
          ))}
        </nav>

        <div className="tl-nav-bottom">
          {bottomItems.map((page) => (
            <NavLink
              key={page.key}
              to={page.path}
              className={({ isActive }) => `tl-nav-item${isActive ? ' active' : ''}`}
              title={page.name}
            >
              <span className="tl-nav-ico" aria-hidden="true">
                {PAGE_ICONS[page.key] ?? '•'}
              </span>
              {collapsed ? null : page.name}
            </NavLink>
          ))}
          <button type="button" className="tl-nav-item" onClick={() => setCollapsed((value) => !value)}>
            <span className="tl-nav-ico" aria-hidden="true">
              {collapsed ? '»' : '«'}
            </span>
            {collapsed ? null : 'Collapse'}
          </button>
        </div>
      </aside>

      <div className="tl-main">
        <header className="tl-topbar">
          <div className="tl-crumb">
            {crumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {index > 0 ? <span aria-hidden="true">/</span> : null}
                {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <strong>{crumb.label}</strong>}
              </span>
            ))}
          </div>

          <div className="tl-search">
            <span aria-hidden="true" className="tl-muted">
              ⌕
            </span>
            <input
              type="search"
              placeholder="Search cases and evidence"
              aria-label="Search cases and evidence"
              onKeyDown={(event) => {
                if (event.key === 'Enter') toast.show('Search is not built yet in this starter.', 'info')
              }}
            />
          </div>

          {mode === 'demo' ? (
            <span
              className="tl-chip-mode demo"
              title="Demo mode: the API keeps every record in memory and resets it when it restarts."
            >
              Demo mode
            </span>
          ) : mode === 'live' ? (
            <span className="tl-chip-mode" title="Reading the real database.">
              Live database
            </span>
          ) : null}

          <button type="button" className="tl-icon-btn" onClick={toggle} aria-label="Switch theme" title="Switch theme">
            {theme === 'dark' ? '☀' : '☾'}
          </button>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="tl-icon-btn"
              aria-label={`Notifications, ${unread} unread`}
              onClick={() => setMenu(menu === 'bell' ? 'none' : 'bell')}
            >
              ✉
              {unread > 0 ? <span className="tl-dot" /> : null}
            </button>
            {menu === 'bell' ? (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 25 }} onClick={() => setMenu('none')} />
                <div className="tl-pop" style={{ zIndex: 30 }}>
                  <p className="tl-pop-head">Notifications</p>
                  {MOCK_NOTIFICATIONS.map((item) => (
                    <div key={item.id} className="tl-pop-item" style={{ cursor: 'default' }}>
                      <strong style={{ display: 'block', fontSize: 12.5 }}>{item.title}</strong>
                      <span className="tl-small tl-muted">{item.body}</span>
                      <span className="tl-small tl-muted" style={{ display: 'block' }}>
                        {item.at}
                      </span>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="tl-pop-item"
                    onClick={() => {
                      setReadIds(MOCK_NOTIFICATIONS.map((item) => item.id))
                      toast.show('All notifications marked as read.', 'success')
                    }}
                  >
                    Mark all read
                  </button>
                  <Link className="tl-pop-item" to={PAGES.notifications.path} onClick={() => setMenu('none')}>
                    Open all notifications
                  </Link>
                </div>
              </>
            ) : null}
          </div>

          <div style={{ position: 'relative' }}>
            <button type="button" className="tl-user" onClick={() => setMenu(menu === 'user' ? 'none' : 'user')}>
              <span className="tl-avatar">{user ? user.name.slice(0, 2).toUpperCase() : '??'}</span>
              <span className="tl-user-text" style={{ textAlign: 'left' }}>
                <span style={{ display: 'block', fontSize: 12.5 }}>{user?.name ?? 'Not signed in'}</span>
                <span className="tl-user-role">{user?.role ?? ''}</span>
              </span>
            </button>
            {menu === 'user' ? (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 25 }} onClick={() => setMenu('none')} />
                <div className="tl-pop" style={{ zIndex: 30 }}>
                  <p className="tl-pop-head">Signed in as</p>
                  <div style={{ padding: '0 8px 8px' }}>
                    <div style={{ fontSize: 13 }}>{user?.name}</div>
                    <div className="tl-small tl-muted">{user?.email}</div>
                  </div>
                  <Link className="tl-pop-item" to={PAGES.settings.path} onClick={() => setMenu('none')}>
                    Settings
                  </Link>
                  <Link className="tl-pop-item" to={PAGES.help.path} onClick={() => setMenu('none')}>
                    Help and Support
                  </Link>
                  <button type="button" className="tl-pop-item" onClick={handleSignOut}>
                    Sign out
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </header>

        <main className="tl-content">{children}</main>
      </div>
    </div>
  )
}
