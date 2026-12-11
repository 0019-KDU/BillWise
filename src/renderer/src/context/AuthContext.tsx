import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import { api, setUnauthenticatedHandler } from '../api'
import type { AuthStatus, SessionUser } from '@shared/types'

interface AuthValue {
  status: AuthStatus | null
  user: SessionUser | null
  isOwner: boolean
  refresh: () => Promise<void>
  setUser: (user: SessionUser | null) => void
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }): JSX.Element {
  const [status, setStatus] = useState<AuthStatus | null>(null)

  const refresh = useCallback(async () => {
    setStatus(await api.auth.status())
  }, [])

  const setUser = useCallback((user: SessionUser | null) => {
    setStatus((s) => (s ? { ...s, needsSetup: false, user } : s))
  }, [])

  const logout = useCallback(async () => {
    await api.auth.logout()
    setUser(null)
  }, [setUser])

  useEffect(() => {
    void refresh()
    setUnauthenticatedHandler(() => setUser(null))
    return () => setUnauthenticatedHandler(null)
  }, [refresh, setUser])

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user: status?.user ?? null,
      isOwner: status?.user?.role === 'owner',
      refresh,
      setUser,
      logout
    }),
    [status, refresh, setUser, logout]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
