/**
 * PACK 06 page: Settings (/settings).
 *
 * The signed-in user's own profile and the display preferences that really do
 * something: the light/dark theme the shell already uses, and the read state of
 * notifications. Nothing here pretends to be a server setting.
 */

import { Navigate } from 'react-router-dom'
import { PageHead, StatusBadge } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { useTheme } from '../app/theme'
import { AppShell } from '../app/shell/AppShell'

function SettingsPage() {
  const { user, permissions, signOut } = useMe()
  const { theme, toggle } = useTheme()

  if (!user) return null

  return (
    <>
      <PageHead title={PAGES.settings.name} sub="Your profile and how the app looks on this device" />

      <div className="tl-grid cols-2">
        <div className="tl-card">
          <p className="tl-card-title">Profile</p>
          <p className="tl-card-sub">From the signed-in session. Live mode reads this from the users table.</p>
          <dl className="tl-grid" style={{ gap: 8 }}>
            <div>
              <dt className="tl-small tl-muted">Name</dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt className="tl-small tl-muted">Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt className="tl-small tl-muted">Role</dt>
              <dd>
                <StatusBadge tone={user.role === 'Admin' ? 'danger' : user.role === 'Viewer' ? 'neutral' : 'info'}>{user.role}</StatusBadge>
              </dd>
            </div>
          </dl>
          <button className="tl-btn" style={{ marginTop: 12 }} onClick={signOut}>
            Sign out
          </button>
        </div>

        <div className="tl-card">
          <p className="tl-card-title">Display</p>
          <p className="tl-card-sub">Saved in this browser. The shell reads it on every page.</p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <StatusBadge tone="neutral">{theme === 'dark' ? 'Dark theme' : 'Light theme'}</StatusBadge>
            <button className="tl-btn small" onClick={toggle}>
              Switch to {theme === 'dark' ? 'light' : 'dark'}
            </button>
          </div>
        </div>

        <div className="tl-card">
          <p className="tl-card-title">What your role may do</p>
          <p className="tl-card-sub">{permissions.length} permissions. The server checks the same list on every request.</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {permissions.map((permission) => (
              <StatusBadge key={permission} tone="neutral">
                {permission}
              </StatusBadge>
            ))}
          </div>
        </div>

        <div className="tl-card">
          <p className="tl-card-title">Data</p>
          <p className="tl-card-sub">
            This build runs in demo mode unless a database is configured: every record comes from the app's own demo
            files, and nothing leaves the machine. Set DATABASE_URL in .env to run against TiDB.
          </p>
        </div>
      </div>
    </>
  )
}

export function SettingsRoute() {
  const { user } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.settings.name }]}>
      <SettingsPage />
    </AppShell>
  )
}
