import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, MailCheck } from 'lucide-react'
import type { RegisterResponse } from '@engilab/shared'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field, Input } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { errorMessage } from '../../lib/api'
import { localPathFromUrl } from '../../lib/urls'

export function Register() {
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RegisterResponse | null>(null)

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
      const response = await register({ name: name.trim(), email: email.trim(), password })
      setResult(response)
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível criar a conta.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (result) {
    const confirmationPath = localPathFromUrl(result.devConfirmationUrl)
    const failed = result.emailDelivery?.status === 'failed'
    return (
      <AuthShell
        title="Confirme o seu e-mail"
        subtitle="A conta foi criada, mas o acesso só fica activo depois de confirmar o endereço de e-mail."
        footer={
          <>
            Já confirmou o e-mail?{' '}
            <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
              Iniciar sessão
            </Link>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">Conta criada para {result.email}</p>
              <p className="mt-1 text-sm leading-relaxed text-emerald-800">{result.message}</p>
            </div>
          </div>

          {failed ? (
            <Alert tone="warning" title="Não foi possível enviar o e-mail agora">
              O serviço de e-mail não respondeu. Pode pedir um novo envio na página de confirmação ou tentar novamente
              mais tarde.
            </Alert>
          ) : result.emailDelivery?.status === 'logged' ? (
            <Alert tone="info" title="Envio de e-mail em modo de desenvolvimento">
              Não existe um fornecedor de e-mail configurado neste ambiente. O pedido ficou registado no servidor; em
              produção configure SMTP ou Resend para receber o e-mail real.
            </Alert>
          ) : (
            <Alert tone="info" title="Verifique a sua caixa de entrada">
              A ligação de confirmação é válida durante 24 horas. Se não a encontrar, verifique a pasta de correio não
              desejado.
            </Alert>
          )}

          {confirmationPath && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Ambiente de desenvolvimento</p>
              <p className="mt-1.5 text-sm leading-relaxed text-amber-900">
                Como não há e-mail real configurado, use a ligação abaixo para confirmar a conta:
              </p>
              <Button
                className="mt-3"
                variant="dark"
                size="sm"
                onClick={() => navigate(confirmationPath)}
                icon={<MailCheck size={15} />}
              >
                Confirmar e-mail agora
              </Button>
            </div>
          )}

          <Link
            to="/login"
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Ir para o início de sessão
          </Link>
        </div>
      </AuthShell>
    )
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
          O perfil (estudante, professor ou director institucional) e a instituição são definidos pelo convite. Após o
          registo receberá um e-mail de confirmação para activar o acesso. A instituição tem de ter uma licença activa
          concedida pelo superadministrador da plataforma.
        </p>
      </form>
    </AuthShell>
  )
}

export default Register
