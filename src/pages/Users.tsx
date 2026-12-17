/**
 * PACK 06 page: User Management (/users). Admin only.
 *
 * The people who can sign in, the role each one has, what that role may do
 * (the same matrix src/mock/users.ts uses for the whole app) and whether the
 * account is active. Demo mode lists the demo accounts; live mode reads the
 * users, roles and permissions tables.
 */

import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Empty, Modal, PageHead, StatusBadge, Table, type Column } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { loadUsers, type AppUser } from '../app/api/pack06'

function UsersPage() {
  const [users, setUsers] = useState<AppUser[]>([])
  const [live, setLive] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<AppUser | null>(null)

  useEffect(() => {
    let alive = true
    loadUsers()
      .then((answer) => {
        if (!alive) return
        setUsers(answer.data)
        setLive(answer.live)
      })
      .catch((problem) => {
        if (alive) setError(problem instanceof Error ? problem.message : 'The user list did not load.')
      })
    return () => {
      alive = false
    }
  }, [])

  const columns: Column<AppUser>[] = [
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Email' },
    {
      key: 'role',
      label: 'Role',
      render: (row) => <StatusBadge tone={row.role === 'Admin' ? 'danger' : row.role === 'Viewer' ? 'neutral' : 'info'}>{row.role}</StatusBadge>,
    },
    { key: 'permissions', label: 'Permissions', render: (row) => `${row.permissions.length} allowed` },
    {
      key: 'active',
      label: 'State',
      render: (row) => <StatusBadge tone={row.active ? 'success' : 'warn'}>{row.active ? 'Active' : 'Inactive'}</StatusBadge>,
    },
    {
      key: 'open',
      label: '',
      render: (row) => (
        <button className="tl-btn small" onClick={() => setDetail(row)}>
          Permissions
        </button>
      ),
    },
  ]

  return (
    <>
      <PageHead title={PAGES.users.name} sub="Who can sign in, and what their role may do">
        <StatusBadge tone="info">{users.length} accounts</StatusBadge>
      </PageHead>

      {!live ? (
        <p className="tl-hint">
          <StatusBadge tone="warn">Demo records</StatusBadge> These are the demo seed accounts, not rows from a users table.
        </p>
      ) : null}
      {error ? <p className="tl-error">{error}</p> : null}

      {users.length === 0 ? (
        <Empty title="No accounts to show" sub="Only an Admin can open this page." />
      ) : (
        <Table columns={columns} rows={users} getKey={(row) => row.id} />
      )}

      {detail ? (
        <Modal open title={`${detail.name} · ${detail.role}`} onClose={() => setDetail(null)}>
          <p className="tl-card-sub">{detail.email}</p>
          <p className="tl-small tl-muted">Permissions this role carries:</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {detail.permissions.map((permission) => (
              <StatusBadge key={permission} tone="neutral">
                {permission}
              </StatusBadge>
            ))}
          </div>
        </Modal>
      ) : null}
    </>
  )
}

export function UsersRoute() {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.users.name }]}>
      {can(PAGES.users.permission ?? 'user.manage') ? (
        <UsersPage />
      ) : (
        <Empty title="Admins only" sub="This page needs user.manage. Sign in as an Admin to see it." />
      )}
    </AppShell>
  )
}
