import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, KeyRound, Lock, Mail, MailCheck } from 'lucide-react'
import type { ResendConfirmationResponse } from '@engilab/shared'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field, Input } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { ApiError, api, errorMessage } from '../../lib/api'
import { localPathFromUrl } from '../../lib/urls'

const DEMO_PASSWORD = 'EngiLab#2026'

// Apenas as três contas de demonstração visíveis na página inicial.
// A conta de superadministrador existe na base de dados (para licenciar instituições),
// mas não é apresentada aqui.
const DEMO_ACCOUNTS = [
  { label: 'Estudante', email: 'estudante@uem.ac.mz', role: 'Estudante · UEM' },
  { label: 'Professor', email: 'docente@uem.ac.mz', role: 'Professor · UEM' },
  { label: 'Director institucional', email: 'admin@uem.ac.mz', role: 'Director institucional · UEM' },
]

interface LoginLocationState {
  from?: { pathname?: string; search?: string }
  notice?: string
  devConfirmationUrl?: string
  email?: string
}

export function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = location.state as LoginLocationState | null
  const [email, setEmail] = useState(locationState?.email ?? 'estudante@uem.ac.mz')
  const [password, setPassword] = useState(DEMO_PASSWORD)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice] = useState<string | null>(locationState?.notice ?? null)
  const [noticeDevPath] = useState<string | null>(localPathFromUrl(locationState?.devConfirmationUrl))

  const [emailNotVerified, setEmailNotVerified] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const [resendDevPath, setResendDevPath] = useState<string | null>(null)

  const from = locationState?.from
  const destination = from ? `${from.pathname ?? '/'}${from.search ?? ''}` : '/'

  useEffect(() => {
    if (user) navigate(destination, { replace: true })
  }, [user, navigate, destination])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setEmailNotVerified(false)
    setResendError(null)
    setResendMessage(null)
    setResendDevPath(null)
    if (!email.trim() || !password) {
      setError('Informe o e-mail e a palavra-passe.')
      return
    }
    setSubmitting(true)
    try {
      await login(email.trim(), password)
      navigate(destination, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setEmailNotVerified(true)
      }
      setError(errorMessage(err, 'Não foi possível iniciar sessão.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleResend = async () => {
    setResendError(null)
    setResendMessage(null)
    setResendDevPath(null)
    if (!email.trim()) {
      setResendError('Informe o seu endereço de e-mail.')
      return
    }
    setResending(true)
    try {
      const result = await api<ResendConfirmationResponse>('/api/auth/resend-confirmation', {
        method: 'POST',
        body: { email: email.trim() },
      })
      setResendMessage(result.message)
      setResendDevPath(localPathFromUrl(result.devConfirmationUrl))
    } catch (err) {
      setResendError(errorMessage(err, 'Não foi possível reenviar a confirmação.'))
    } finally {
      setResending(false)
    }
  }

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail)
    setPassword(DEMO_PASSWORD)
    setError(null)
    setEmailNotVerified(false)
    setResendError(null)
    setResendMessage(null)
    setResendDevPath(null)
  }

  return (
    <AuthShell
      title="Bem-vindo de volta"
      subtitle="Inicie sessão para aceder aos laboratórios virtuais, projectos e actividades da sua instituição."
      footer={
        <>
          Recebeu um convite?{' '}
          <Link to="/registo" className="font-semibold text-emerald-700 hover:text-emerald-800">
            Criar conta com convite
          </Link>
        </>
      }
    >
      {notice && (
        <div className="mb-4 space-y-3">
          <Alert tone="success" title="Confirme o novo e-mail">
            {notice}
          </Alert>
          {noticeDevPath && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Ambiente de desenvolvimento</p>
              <p className="mt-1.5 text-sm leading-relaxed text-amber-900">
                Não há e-mail real configurado; utilize a ligação abaixo para confirmar o novo endereço:
              </p>
              <Button
                className="mt-3"
                variant="dark"
                size="sm"
                icon={<MailCheck size={15} />}
                onClick={() => navigate(noticeDevPath)}
              >
                Confirmar novo e-mail
              </Button>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        {emailNotVerified && (
          <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-xs leading-relaxed text-amber-900">
              A sua conta existe mas ainda não confirmou o e-mail. Pode pedir uma nova ligação de confirmação.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={resending}
              icon={<MailCheck size={15} />}
              onClick={() => void handleResend()}
            >
              Reenviar e-mail de confirmação
            </Button>
            {resendError && <Alert tone="error">{resendError}</Alert>}
            {resendMessage && <Alert tone="info">{resendMessage}</Alert>}
            {resendDevPath && (
              <div className="rounded-xl border border-amber-300 bg-white/70 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Ambiente de desenvolvimento</p>
                <Button
                  className="mt-2"
                  variant="dark"
                  size="sm"
                  icon={<MailCheck size={15} />}
                  onClick={() => navigate(resendDevPath)}
                >
                  Confirmar e-mail agora
                </Button>
              </div>
            )}
          </div>
        )}

        <Field label="Endereço de e-mail" htmlFor="login-email" required>
          <div className="relative">
            <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nome@instituicao.ac.mz"
              className="pl-10"
              required
            />
          </div>
        </Field>

        <Field label="Palavra-passe" htmlFor="login-password" required>
          <div className="relative">
            <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              className="pl-10 pr-16"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              {showPassword ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
        </Field>

        <div className="flex justify-end">
          <Link to="/recuperar-password" className="text-xs font-semibold text-emerald-700 hover:text-emerald-800">
            Esqueceu-se da palavra-passe?
          </Link>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full" icon={<ArrowRight size={17} />}>
          Entrar na plataforma
        </Button>
      </form>

      <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <KeyRound size={16} className="text-emerald-600" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-800">Contas de demonstração</p>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Clique numa conta para preencher as credenciais. A palavra-passe é{' '}
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-700">{DEMO_PASSWORD}</code> para
          todas.
        </p>
        <div className="mt-3 grid gap-2">
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              onClick={() => fillDemo(account.email)}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition ${
                email === account.email
                  ? 'border-emerald-300 bg-emerald-50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-emerald-200 hover:bg-emerald-50/60'
              }`}
            >
              <span className="block text-xs font-semibold text-slate-800">{account.label}</span>
              <span className="block truncate text-[11px] text-slate-500">{account.role}</span>
            </button>
          ))}
        </div>
      </div>
    </AuthShell>
  )
}

export default Login
