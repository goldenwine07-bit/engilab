import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, MailCheck } from 'lucide-react'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field, Input } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { errorMessage } from '../../lib/api'

export function Register() {
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (user) navigate('/', { replace: true })
  }, [user, navigate])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    if (name.trim().length < 2) return setError('Informe o seu nome completo.')
    if (!email.trim()) return setError('Informe o seu endereço de e-mail.')
    if (password.length < 8) return setError('A palavra-passe deve ter pelo menos 8 caracteres.')
    if (password !== confirm) return setError('As palavras-passe não coincidem.')
    setSubmitting(true)
    try {
      await register({ name: name.trim(), email: email.trim(), password })
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível criar a conta.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Criar conta com convite"
      subtitle="A conta é criada com o e-mail que o professor adicionou à turma (estudantes) ou que o director institucional adicionou à instituição (professores e directores)."
      footer={
        <>
          Já tem conta?{' '}
          <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
            Iniciar sessão
          </Link>
        </>
      }
    >
      <div className="mb-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
        <MailCheck size={18} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
        <p className="text-xs leading-relaxed text-emerald-900">
          Não há auto-registo livre: utilize exactamente o e-mail que foi adicionado pela instituição. Se ainda não foi
          adicionado, peça ao seu professor (estudantes) ou ao director institucional (professores).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

        <Field label="Nome completo" htmlFor="reg-name" required>
          <Input
            id="reg-name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex.: Maria da Conceição"
            required
          />
        </Field>

        <Field label="E-mail convidado" htmlFor="reg-email" required hint="Use o mesmo e-mail que o professor ou o director institucional adicionou.">
          <Input
            id="reg-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nome@instituicao.ac.mz"
            required
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Palavra-passe" htmlFor="reg-password" required hint="Mínimo de 8 caracteres.">
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              required
            />
          </Field>
          <Field label="Confirmar palavra-passe" htmlFor="reg-confirm" required>
            <Input
              id="reg-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder="••••••••"
              required
            />
          </Field>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full" icon={<ArrowRight size={17} />}>
          Criar conta
        </Button>
        <p className="text-center text-xs leading-relaxed text-slate-400">
          O perfil (estudante, professor ou director institucional) e a instituição são definidos pelo convite. A
          instituição tem de ter uma licença activa concedida pelo superadministrador da plataforma.
        </p>
      </form>
    </AuthShell>
  )
}

export default Register
