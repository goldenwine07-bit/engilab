import type { ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import type { Role } from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { PageLoader } from './ui'

export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <PageLoader label="A validar a sessão…" />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  if (!roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-200">
          <ShieldAlert size={26} aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">Acesso restrito</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          A sua conta não tem permissão para aceder a esta área. Se acredita que se trata de um erro, contacte a
          administração da sua instituição.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-10 items-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Voltar ao painel principal
        </Link>
      </div>
    )
  }
  return <>{children}</>
}
