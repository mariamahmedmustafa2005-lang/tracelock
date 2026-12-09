import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { MOCK_USERS, ROLE_PERMISSIONS, type MockUser } from '../../mock/users'

/**
 * MOCK SIGN-IN.
 *
 * There is no backend in this starter, so the "session" is just the id of the
 * chosen mock user, kept in localStorage. Replace signIn/signOut with calls to
 * the real auth endpoints when the backend exists; keep the shape of this hook
 * the same so no page has to change:
 *
 *   GET /api/me  ->  { id, name, email, role, permissions[] }
 */

interface MeState {
  user: MockUser | null
  permissions: string[]
  can: (permission: string) => boolean
  signIn: (email: string, password: string) => string | null
  signOut: () => void
}

const MeContext = createContext<MeState | null>(null)
const STORAGE_KEY = 'tracelock.session'

export function MeProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MockUser | null>(() => {
    const savedId = localStorage.getItem(STORAGE_KEY)
    return MOCK_USERS.find((candidate) => candidate.id === savedId) ?? null
  })

  useEffect(() => {
    if (user) localStorage.setItem(STORAGE_KEY, user.id)
    else localStorage.removeItem(STORAGE_KEY)
  }, [user])

  const permissions = useMemo(() => (user ? ROLE_PERMISSIONS[user.role] : []), [user])

  const can = useCallback((permission: string) => permissions.includes(permission), [permissions])

  /** Returns an error message, or null when the sign-in worked. */
  const signIn = useCallback((email: string, password: string): string | null => {
    const match = MOCK_USERS.find((candidate) => candidate.email.toLowerCase() === email.trim().toLowerCase())
    if (!match) return 'No account with that email. Try one of the demo accounts below.'
    if (match.password !== password) return 'That password does not match. The demo password is trace123.'
    setUser(match)
    return null
  }, [])

  const signOut = useCallback(() => setUser(null), [])

  const value = useMemo(() => ({ user, permissions, can, signIn, signOut }), [user, permissions, can, signIn, signOut])
  return <MeContext.Provider value={value}>{children}</MeContext.Provider>
}

export function useMe(): MeState {
  const context = useContext(MeContext)
  if (!context) throw new Error('useMe must be used inside MeProvider')
  return context
}
