import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { AuthUser, LoginResponse, LogoutAllResponse, RegisterResponse } from '@engilab/shared'
import { api, getToken, setToken } from '../lib/api'

export interface RegisterInput {
  name: string
  email: string
  password: string
}

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  login: (email: string, password: string) => Promise<AuthUser>
  /** Cria a conta (sem sessão). O acesso só é activado após confirmação do e-mail. */
  register: (input: RegisterInput) => Promise<RegisterResponse>
  logout: () => void
  /** Termina todas as outras sessões e mantém a sessão actual com um token novo. */
  logoutAll: () => Promise<string>
  updateUser: (user: AuthUser) => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState<boolean>(Boolean(getToken()))

  useEffect(() => {
    let active = true
    if (!getToken()) return
    api<{ user: AuthUser }>('/api/auth/me')
      .then((result) => {
        if (!active) return
        setUser(result.user)
      })
      .catch(() => {
        if (!active) return
        setToken(null)
        setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null)
    }
    window.addEventListener('engilab:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('engilab:unauthorized', handleUnauthorized)
  }, [])

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const result = await api<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    setToken(result.token)
    setUser(result.user)
    return result.user
  }, [])

  const register = useCallback(async (input: RegisterInput): Promise<RegisterResponse> => {
    return api<RegisterResponse>('/api/auth/register', {
      method: 'POST',
      body: input,
    })
  }, [])

  const logout = useCallback(() => {
    setToken(null)
    setUser(null)
  }, [])

  const logoutAll = useCallback(async (): Promise<string> => {
    const result = await api<LogoutAllResponse>('/api/auth/logout-all', { method: 'POST' })
    setToken(result.token)
    return result.message
  }, [])

  const updateUser = useCallback((next: AuthUser) => {
    setUser(next)
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      const result = await api<{ user: AuthUser }>('/api/auth/me')
      setUser(result.user)
    } catch {
      // sessão inválida tratada pelo evento global de 401
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, register, logout, logoutAll, updateUser, refreshUser }),
    [user, loading, login, register, logout, logoutAll, updateUser, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider.')
  return context
}
