import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { AuthResult, PublicUser } from '@sellerscope/shared'
import { api, ApiFailure, rotateSession } from './api'
import type { RequestOptions } from './api'

type AuthContextValue = {
  user: PublicUser | null
  loading: boolean
  error: string | null
  signIn: (session: AuthResult) => void
  clear: () => void
  request: <T>(path: string, options?: RequestOptions) => Promise<T>
}
const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const signIn = useCallback((next: AuthResult) => {
    setSession(next)
    setError(null)
  }, [])
  const clear = useCallback(() => setSession(null), [])

  useEffect(() => {
    let cancelled = false
    void rotateSession()
      .then((next) => {
        if (!cancelled) signIn(next)
      })
      .catch((failure: unknown) => {
        if (
          !cancelled &&
          (!(failure instanceof ApiFailure) || failure.status !== 401)
        )
          setError('Could not restore your session.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [signIn])

  useEffect(() => {
    if (!session) return
    const refresh = window.setTimeout(
      () => {
        void rotateSession()
          .then(signIn)
          .catch((failure: unknown) => {
            if (failure instanceof ApiFailure && failure.status === 401) clear()
          })
      },
      Math.max(1, session.expiresIn - 60) * 1000,
    )
    return () => window.clearTimeout(refresh)
  }, [session, signIn, clear])

  const request: AuthContextValue['request'] = useCallback(
    async <T,>(path: string, options?: RequestOptions) => {
      try {
        return await api<T>(path, { ...options, token: session?.accessToken })
      } catch (failure) {
        if (
          !(failure instanceof ApiFailure) ||
          failure.status !== 401 ||
          !session
        )
          throw failure
        let refreshed
        try {
          refreshed = await rotateSession()
        } catch (error) {
          if (error instanceof ApiFailure && error.status === 401) clear()
          throw error
        }
        signIn(refreshed)
        return api<T>(path, { ...options, token: refreshed.accessToken })
      }
    },
    [session, signIn, clear],
  )

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      loading,
      error,
      signIn,
      clear,
      request,
    }),
    [session, loading, error, signIn, clear, request],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider is missing')
  return auth
}
