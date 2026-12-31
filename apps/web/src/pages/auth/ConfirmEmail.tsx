import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, MailCheck, XCircle } from 'lucide-react'
import type { ResendConfirmationResponse, VerifyEmailResponse } from '@engilab/shared'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field, Input } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { localPathFromUrl } from '../../lib/urls'

type Status = 'checking' | 'success' | 'error'

export function ConfirmEmail() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const token = searchParams.get('token') ?? ''
  const [status, setStatus] = useState<Status>(token ? 'checking' : 'error')
  const [message, setMessage] = useState(token ? '' : 'A ligação não contém um código de confirmação.')
  const [confirmedEmail, setConfirmedEmail] = useState<string | null>(null)
  const requestRef = useRef<Promise<VerifyEmailResponse> | null>(null)

  const [resendEmail, setResendEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  const [resendResult, setResendResult] = useState<ResendConfirmationResponse | null>(null)

  useEffect(() => {
    if (!token) return
    let active = true
    if (!requestRef.current) {
      requestRef.current = api<VerifyEmailResponse>('/api/auth/verify-email', {
        method: 'POST',
        body: { token },
      })
    }
    requestRef.current
      .then((result) => {
        if (!active) return
        setStatus('success')
        setMessage(result.message)
        setConfirmedEmail(result.email)
        setResendEmail(result.email)
      })
      .catch((err: unknown) => {
        if (!active) return
        setStatus('error')
        setMessage(errorMessage(err, 'Não foi possível confirmar o endereço de e-mail.'))
      })
    return () => {
      active = false
    }
  }, [token])

  const handleResend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setResendError(null)
    setResendResult(null)
    if (!resendEmail.trim()) {
      setResendError('Informe o endereço de e-mail da conta.')
      return
    }
    setResending(true)
    try {
      const result = await api<ResendConfirmationResponse>('/api/auth/resend-confirmation', {
        method: 'POST',
        body: { email: resendEmail.trim() },
      })
      setResendResult(result)
    } catch (err) {
      setResendError(errorMessage(err, 'Não foi possível reenviar a confirmação.'))
    } finally {
      setResending(false)
    }
  }

  const resendPath = localPathFromUrl(resendResult?.devConfirmationUrl)

  if (status === 'checking') {
    return (
      <AuthShell
        title="A confirmar o e-mail"
        subtitle="A validar a ligação de confirmação da sua conta. Aguarde um momento."
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" aria-hidden="true" />
            A confirmar o endereço de e-mail…
          </div>
        </div>
      </AuthShell>
    )
  }

  if (status === 'success') {
    return (
      <AuthShell
        title="E-mail confirmado"
        subtitle="A sua conta está activa. Já pode iniciar sessão na plataforma."
        footer={
          <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
            Ir para o início de sessão
          </Link>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                {confirmedEmail ? `Endereço ${confirmedEmail} confirmado` : 'Endereço confirmado'}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-emerald-800">{message}</p>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Iniciar sessão
          </Link>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Ligação de confirmação inválida"
      subtitle="A ligação pode ter expirado ou já ter sido utilizada. Pode solicitar uma nova confirmação."
      footer={
        <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
          Voltar ao início de sessão
        </Link>
      }
    >
      <div className="space-y-4">
        <Alert tone="error" title="Não foi possível confirmar o e-mail">
          {message}
        </Alert>

        {resendResult ? (
          <div className="space-y-3">
            <Alert tone="success" title="Pedido registado">
              {resendResult.message}
            </Alert>
            {resendPath && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Ambiente de desenvolvimento</p>
                <p className="mt-1.5 text-sm leading-relaxed text-amber-900">
                  Não há e-mail real configurado neste ambiente. Utilize a nova ligação abaixo:
                </p>
                <Button
                  className="mt-3"
                  variant="dark"
                  size="sm"
                  icon={<MailCheck size={15} />}
                  onClick={() => navigate(resendPath)}
                >
                  Abrir ligação de confirmação
                </Button>
              </div>
            )}
            <Button variant="secondary" className="w-full" onClick={() => setResendResult(null)}>
              Enviar para outro e-mail
            </Button>
          </div>
        ) : (
          <form onSubmit={handleResend} className="space-y-4" noValidate>
            {resendError && <Alert tone="error">{resendError}</Alert>}
            <Field label="E-mail da conta" htmlFor="confirm-resend-email" required hint="Enviaremos uma nova ligação válida durante 24 horas.">
              <Input
                id="confirm-resend-email"
                type="email"
                autoComplete="email"
                value={resendEmail}
                onChange={(event) => setResendEmail(event.target.value)}
                placeholder="nome@instituicao.ac.mz"
                required
              />
            </Field>
            <Button type="submit" size="lg" loading={resending} className="w-full">
              Reenviar e-mail de confirmação
            </Button>
          </form>
        )}

        {status === 'error' && !resendResult && (
          <p className="text-center text-xs leading-relaxed text-slate-400">
            <XCircle size={13} className="mr-1 inline" aria-hidden="true" />
            Se já confirmou a conta, inicie sessão normalmente.
          </p>
        )}
      </div>
    </AuthShell>
  )
}

export default ConfirmEmail
