import { useState, type FormEvent } from 'react'
import { Building2, KeyRound, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react'
import {
  PLAN_LABELS,
  ROLE_LABELS,
  formatDateTime,
  initials,
  type AuthUser,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader } from '../components/ui'

function ProfileForm({ user }: { user: AuthUser }) {
  const { updateUser } = useAuth()
  const toast = useToast()
  const [name, setName] = useState(user.name)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = name.trim() !== user.name

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (name.trim().length < 2) {
      setError('O nome deve ter pelo menos 2 caracteres.')
      return
    }
    if (!dirty) return
    setSaving(true)
    setError(null)
    try {
      const result = await api<{ user: AuthUser }>('/api/auth/me', {
        method: 'PATCH',
        body: { name: name.trim() },
      })
      updateUser(result.user)
      setName(result.user.name)
      toast.success('Perfil actualizado.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível actualizar o perfil.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader
        title="Dados pessoais"
        description="O nome é apresentado nas submissões, projectos e actividades."
        icon={<UserIcon size={19} className="text-slate-400" aria-hidden="true" />}
      />
      <form onSubmit={submit} className="mt-5 space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" htmlFor="settings-name" required>
            <Input
              id="settings-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              disabled={saving}
              autoComplete="name"
            />
          </Field>
          <Field label="Endereço de e-mail" htmlFor="settings-email" hint="Para alterar o e-mail de acesso, utilize o bloco «E-mail de acesso», abaixo.">
            <Input id="settings-email" value={user.email} disabled readOnly />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={saving} disabled={!dirty}>
            Guardar alterações
          </Button>
          {dirty && (
            <Button variant="ghost" onClick={() => setName(user.name)} disabled={saving}>
              Descartar
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}

function PasswordForm() {
  const toast = useToast()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!currentPassword) {
      setError('Informe a palavra-passe actual.')
      return
    }
    if (newPassword.length < 8) {
      setError('A nova palavra-passe deve ter pelo menos 8 caracteres.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('A confirmação não coincide com a nova palavra-passe.')
      return
    }
    if (newPassword === currentPassword) {
      setError('A nova palavra-passe deve ser diferente da actual.')
      return
    }
    setSaving(true)
    try {
      await api<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      toast.success('Palavra-passe actualizada com sucesso.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível alterar a palavra-passe.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader
        title="Palavra-passe"
        description="Escolha uma palavra-passe com pelo menos 8 caracteres que não utilize noutros serviços."
        icon={<KeyRound size={19} className="text-slate-400" aria-hidden="true" />}
      />
      <form onSubmit={submit} className="mt-5 space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Palavra-passe actual" htmlFor="settings-current" required>
          <Input
            id="settings-current"
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            disabled={saving}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nova palavra-passe" htmlFor="settings-new" required hint="Mínimo 8 caracteres.">
            <Input
              id="settings-new"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              disabled={saving}
              maxLength={72}
            />
          </Field>
          <Field label="Confirmar nova palavra-passe" htmlFor="settings-confirm" required>
            <Input
              id="settings-confirm"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              disabled={saving}
              maxLength={72}
            />
          </Field>
        </div>
        <Button type="submit" loading={saving} icon={<Lock size={15} />}>
          Alterar palavra-passe
        </Button>
      </form>
    </Card>
  )
}

function EmailForm({ user }: { user: AuthUser }) {
  const { updateUser } = useAuth()
  const toast = useToast()
  const [newEmail, setNewEmail] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const email = newEmail.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Informe um endereço de e-mail válido.')
      return
    }
    if (email === user.email) {
      setError('O novo e-mail deve ser diferente do e-mail actual.')
      return
    }
    if (!currentPassword) {
      setError('Informe a palavra-passe actual para confirmar a alteração.')
      return
    }
    setSaving(true)
    try {
      const result = await api<{ user: AuthUser }>('/api/auth/change-email', {
        method: 'POST',
        body: { newEmail: email, currentPassword },
      })
      updateUser(result.user)
      setNewEmail('')
      setCurrentPassword('')
      toast.success('E-mail de acesso actualizado. Utilize o novo e-mail nos próximos inícios de sessão.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível alterar o e-mail de acesso.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader
        title="E-mail de acesso"
        description="Altere o endereço de e-mail utilizado para iniciar sessão. A alteração exige a confirmação da palavra-passe actual."
        icon={<Mail size={19} className="text-slate-400" aria-hidden="true" />}
      />
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="E-mail actual" htmlFor="settings-current-email">
            <Input id="settings-current-email" value={user.email} disabled readOnly />
          </Field>
          <Field label="Novo e-mail de acesso" htmlFor="settings-new-email" required hint="Passará a ser o e-mail utilizado no login.">
            <Input
              id="settings-new-email"
              type="email"
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              placeholder="nome@instituicao.ac.mz"
              autoComplete="email"
              disabled={saving}
              maxLength={254}
            />
          </Field>
        </div>
        <Field label="Palavra-passe actual" htmlFor="settings-email-password" required hint="Confirma que a alteração é feita por si.">
          <Input
            id="settings-email-password"
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            disabled={saving}
          />
        </Field>
        <Button
          type="submit"
          loading={saving}
          disabled={!newEmail.trim() || !currentPassword}
          icon={<Mail size={15} />}
        >
          Alterar e-mail
        </Button>
      </form>
    </Card>
  )
}

export function Settings() {
  const { user } = useAuth()
  if (!user) return null

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Conta pessoal"
        title="Configurações"
        subtitle="Gerir os seus dados pessoais, a segurança da conta e consultar a informação associada ao seu perfil."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <ProfileForm key={user.name} user={user} />
          <EmailForm user={user} />
          <PasswordForm />
        </div>

        <aside className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-lg font-bold text-emerald-700">
                {initials(user.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-slate-900">{user.name}</p>
                <p className="truncate text-sm text-slate-500">{user.email}</p>
              </div>
            </div>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-slate-500">Perfil</dt>
                  <dd className="font-semibold text-slate-800">{ROLE_LABELS[user.role]}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Building2 size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-slate-500">Instituição</dt>
                  <dd className="font-semibold text-slate-800">
                    {user.institution ? user.institution.name : 'Sem instituição associada'}
                  </dd>
                  {user.institution && (
                    <dd className="text-xs text-slate-500">Plano {PLAN_LABELS[user.institution.plan]}</dd>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Mail size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-slate-500">Conta criada em</dt>
                  <dd className="font-semibold text-slate-800">{formatDateTime(user.createdAt)}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-slate-500">Último início de sessão</dt>
                  <dd className="font-semibold text-slate-800">
                    {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : '—'}
                  </dd>
                </div>
              </div>
            </dl>
          </Card>

          <Alert tone="info">
            A sua sessão é válida durante 12 horas. Ao terminar sessão neste dispositivo, a ligação é encerrada de imediato.
          </Alert>
        </aside>
      </div>
    </div>
  )
}

export default Settings
