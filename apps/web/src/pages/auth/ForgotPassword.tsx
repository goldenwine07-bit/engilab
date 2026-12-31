import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, MailCheck } from 'lucide-react'
import type { ForgotPasswordResponse } from '@engilab/shared'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field, Input } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ForgotPasswordResponse | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    if (!email.trim()) {
      setError('Informe o endereço de e-mail associado à conta.')
      return
    }
    setSubmitting(true)
    try {
      const response = await api<ForgotPasswordResponse>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
      })
      setResult(response)
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível processar o pedido.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Recuperar palavra-passe"
      subtitle="Indique o e-mail da sua conta. Se existir uma conta activa, será gerado um link para redefinir a palavra-passe."
      footer={
        <Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800">
          <ArrowLeft size={15} /> Voltar ao início de sessão
        </Link>
      }
    >
      {result ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <MailCheck size={22} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">Pedido registado</p>
              <p className="mt-1 text-sm leading-relaxed text-emerald-800">{result.message}</p>
            </div>
          </div>

          {result.resetToken ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Ambiente de desenvolvimento</p>
              <p className="mt-1.5 text-sm leading-relaxed text-amber-900">
                O envio de e-mail não está configurado neste ambiente. Utilize o link abaixo para concluir a
                redefinição (válido durante 1 hora):
              </p>
              <Button
                className="mt-3"
                variant="dark"
                size="sm"
                onClick={() => {
                  window.location.assign(`/redefinir-password?token=${encodeURIComponent(result.resetToken ?? '')}`)
                }}
              >
                Redefinir palavra-passe agora
              </Button>
            </div>
          ) : (
            <Alert tone="info">
              Se existir uma conta activa com esse e-mail, receberá uma mensagem com as instruções para redefinir a
              palavra-passe. Verifique também a pasta de correio não desejado.
            </Alert>
          )}

          <Button variant="secondary" className="w-full" onClick={() => setResult(null)}>
            Enviar outro pedido
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Endereço de e-mail" htmlFor="forgot-email" required>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nome@instituicao.ac.mz"
              required
            />
          </Field>
          <Button type="submit" size="lg" loading={submitting} className="w-full">
            Enviar instruções de recuperação
          </Button>
        </form>
      )}
    </AuthShell>
  )
}

export default ForgotPassword
