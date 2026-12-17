import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, setSessionEmail } from '../api/apiClient'
import { MOCK_USERS, ROLE_PERMISSIONS, type MockUser } from '../../mock/users'

/**
 * TEMPORARY SIGN-IN.
 *
 * There is no real session yet: the browser keeps the id of the chosen demo
 * account in localStorage, and tells the API who it is on every request (the
 * X-TraceLock-User header, see src/app/api/apiClient.ts).
 *
 * The role matrix below only decides what the pages offer. The server checks
 * every request itself, and once it answers GET /api/me its permissions replace
 * the local ones - so a page never shows a button the API would refuse.
 *
 * PLACEHOLDER: replace signIn/signOut with POST /api/auth/login and
 * GET /api/me when Mariam's session middleware exists. Keep the shape of this
 * hook the same so no page has to change. See MERGE-NOTES.md.
 */

interface ServerMe {
  id: string
  name: string
  email?: string
  role?: string
  permissions: string[]
  mode: 'demo' | 'live'
}

interface MeState {
  user: MockUser | null
  permissions: string[]
  can: (permission: string) => boolean
  signIn: (email: string, password: string) => string | null
  signOut: () => void
  /** Where the API keeps its records. 'unknown' means it did not answer. */
  mode: 'demo' | 'live' | 'unknown'
  /** True when the permissions came from the server rather than the mock matrix. */
  fromServer: boolean
  /** The name the server knows this account by, when it answered. */
  serverName: string
}

const MeContext = createContext<MeState | null>(null)
const STORAGE_KEY = 'tracelock.session'

export function MeProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MockUser | null>(() => {
    const savedId = localStorage.getItem(STORAGE_KEY)
    return MOCK_USERS.find((candidate) => candidate.id === savedId) ?? null
  })
  const [serverMe, setServerMe] = useState<ServerMe | null>(null)

  useEffect(() => {
    if (user) {
      localStorage.setItem(STORAGE_KEY, user.id)
      setSessionEmail(user.email)
    } else {
      localStorage.removeItem(STORAGE_KEY)
      setSessionEmail(null)
    }
  }, [user])

  // Ask the server who it thinks we are: its answer carries the mode and the
  // permissions the API will actually enforce.
  useEffect(() => {
    let alive = true
    if (!user) {
      setServerMe(null)
      return
    }
    api
      .get<ServerMe>('/me')
      .then((me) => {
        if (alive) setServerMe(me)
      })
      .catch(() => {
        if (alive) setServerMe(null)
      })
    return () => {
      alive = false
    }
  }, [user])

  const permissions = useMemo(() => {
    if (!user) return []
    if (serverMe?.permissions?.length) return serverMe.permissions
    return ROLE_PERMISSIONS[user.role]
  }, [user, serverMe])

  const can = useCallback((permission: string) => permissions.includes(permission), [permissions])

  /** Returns an error message, or null when the sign-in worked. */
  const signIn = useCallback((email: string, password: string): string | null => {
    const match = MOCK_USERS.find((candidate) => candidate.email.toLowerCase() === email.trim().toLowerCase())
    if (!match) return 'No account with that email. Try one of the demo accounts below.'
    if (match.password !== password) return 'That password does not match. The demo password is trace123.'
    // Written before the pages mount, so the first request already carries it.
    localStorage.setItem(STORAGE_KEY, match.id)
    setSessionEmail(match.email)
    setServerMe(null)
    setUser(match)
    return null
  }, [])

  const signOut = useCallback(() => {
    setServerMe(null)
    setUser(null)
  }, [])

  const mode: 'demo' | 'live' | 'unknown' = serverMe?.mode ?? 'unknown'

  const value = useMemo(
    () => ({
      user,
      permissions,
      can,
      signIn,
      signOut,
      mode,
      fromServer: Boolean(serverMe),
      serverName: serverMe?.name ?? user?.name ?? '',
    }),
    [user, permissions, can, signIn, signOut, mode, serverMe],
  )
  return <MeContext.Provider value={value}>{children}</MeContext.Provider>
}

export function useMe(): MeState {
  const context = useContext(MeContext)
  if (!context) throw new Error('useMe must be used inside MeProvider')
  return context
}
