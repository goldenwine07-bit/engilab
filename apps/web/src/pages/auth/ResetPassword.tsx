import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field, Input } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'

export function ResetPassword() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    if (password.length < 8) {
      setError('A nova palavra-passe deve ter pelo menos 8 caracteres.')
      return
    }
    if (password !== confirm) {
      setError('As palavras-passe não coincidem.')
      return
    }
    setSubmitting(true)
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword: password },
      })
      setDone(true)
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível redefinir a palavra-passe.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Definir nova palavra-passe"
      subtitle="Escolha uma nova palavra-passe com pelo menos 8 caracteres."
      footer={
        <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
          Voltar ao início de sessão
        </Link>
      }
    >
      {done ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">Palavra-passe redefinida</p>
              <p className="mt-1 text-sm leading-relaxed text-emerald-800">
                A sua palavra-passe foi actualizada com sucesso. Já pode iniciar sessão com as novas credenciais.
              </p>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Ir para o início de sessão
          </Link>
        </div>
      ) : !token ? (
        <div className="space-y-4">
          <Alert tone="warning" title="Ligação inválida">
            O endereço não contém um código de recuperação. Solicite um novo pedido de recuperação.
          </Alert>
          <Link
            to="/recuperar-password"
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Pedir nova recuperação
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Nova palavra-passe" htmlFor="reset-password" required hint="Mínimo de 8 caracteres.">
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              required
            />
          </Field>
          <Field label="Confirmar nova palavra-passe" htmlFor="reset-confirm" required>
            <Input
              id="reset-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder="••••••••"
              required
            />
          </Field>
          <Button type="submit" size="lg" loading={submitting} className="w-full">
            Guardar nova palavra-passe
          </Button>
        </form>
      )}
    </AuthShell>
  )
}

export default ResetPassword
