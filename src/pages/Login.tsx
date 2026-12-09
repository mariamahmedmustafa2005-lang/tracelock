import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Field } from '../app/components/Field'
import { useMe } from '../app/auth/useMe'
import { PAGES } from '../app/routes'
import { MOCK_USERS } from '../mock/users'

/**
 * MOCK SIGN-IN PAGE.
 * There is no server: the four demo accounts are in src/mock/users.ts and the
 * password is trace123 for all of them, printed on the page on purpose.
 */
export function LoginPage() {
  const { user, signIn } = useMe()
  const navigate = useNavigate()
  const [email, setEmail] = useState('dana@ghostbyte.demo')
  const [password, setPassword] = useState('trace123')
  const [error, setError] = useState<string | null>(null)

  if (user) return <Navigate to={PAGES.dashboard.path} replace />

  const submit = () => {
    const message = signIn(email, password)
    if (message) {
      setError(message)
      return
    }
    setError(null)
    navigate(PAGES.dashboard.path, { replace: true })
  }

  return (
    <div className="tl-auth">
      <div className="tl-auth-card">
        <div className="tl-auth-brand">
          <span className="tl-brand-mark">TL</span>
          <span>
            <span className="tl-brand-name">TraceLock</span>
            <span className="tl-brand-sub">Evidence intelligence</span>
          </span>
        </div>

        <h1 className="tl-auth-title">Sign in to your workspace</h1>
        <p className="tl-auth-sub">Digital forensics workspace for the Ghost Byte team.</p>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Field label="Email" htmlFor="email">
            <input
              id="email"
              className="tl-input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>

          <Field label="Password" htmlFor="password" hint="The demo password is trace123.">
            <input
              id="password"
              className="tl-input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>

          {error ? (
            <p className="tl-error" style={{ marginBottom: 10 }}>
              {error}
            </p>
          ) : null}

          <button type="submit" className="tl-btn primary" style={{ width: '100%', justifyContent: 'center' }}>
            Continue
          </button>
        </form>

        <p className="tl-pop-head" style={{ padding: '14px 0 4px' }}>
          Demo accounts, one per role
        </p>
        <div className="tl-demo">
          {MOCK_USERS.map((account) => (
            <button
              key={account.id}
              type="button"
              className="tl-demo-btn"
              onClick={() => {
                setEmail(account.email)
                setPassword(account.password)
                setError(null)
              }}
            >
              <span>
                {account.name} · {account.role}
              </span>
              <span className="tl-mono tl-muted">{account.email}</span>
            </button>
          ))}
        </div>

        <p className="tl-hint" style={{ marginTop: 14 }}>
          This is a mock sign-in. Nothing is sent anywhere, and no password is checked by a server. The real sign-in will
          call POST /api/auth/login and then GET /api/me.
        </p>
      </div>
    </div>
  )
}
