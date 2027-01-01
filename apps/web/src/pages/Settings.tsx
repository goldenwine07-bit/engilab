import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Camera, KeyRound, Lock, Mail, ShieldCheck, Trash2, Upload, User as UserIcon } from 'lucide-react'
import {
  PLAN_LABELS,
  ROLE_LABELS,
  formatDateTime,
  type AuthUser,
  type ChangeEmailResponse,
  type ChangePasswordResponse,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage, setToken } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader } from '../components/ui'

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PHOTO_MAX_BYTES = 2 * 1024 * 1024

function PhotoForm({ user }: { user: AuthUser }) {
  const { updateUser } = useAuth()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = uploading || removing

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    if (!PHOTO_TYPES.includes(file.type)) {
      setError('Formato não suportado. Escolha uma imagem JPG, PNG ou WebP.')
      return
    }
    if (file.size === 0) {
      setError('O ficheiro seleccionado está vazio.')
      return
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setError('A imagem excede o tamanho máximo permitido de 2 MB.')
      return
    }
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('photo', file)
      const result = await api<{ user: AuthUser }>('/api/auth/me/photo', {
        method: 'POST',
        body: formData,
      })
      updateUser(result.user)
      toast.success('Foto de perfil actualizada.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível carregar a foto de perfil.'))
    } finally {
      setUploading(false)
    }
  }

  const removePhoto = async () => {
    setError(null)
    setRemoving(true)
    try {
      const result = await api<{ user: AuthUser }>('/api/auth/me/photo', { method: 'DELETE' })
      updateUser(result.user)
      toast.success('Foto de perfil removida.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível remover a foto de perfil.'))
    } finally {
      setRemoving(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader
        title="Foto de perfil"
        description="A sua foto é guardada na base de dados e apresentada na barra superior, nas listas de turma e na administração."
        icon={<Camera size={19} className="text-slate-400" aria-hidden="true" />}
      />
      <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center">
        <Avatar name={user.name} src={user.avatarUrl} size="xl" rounded="2xl" />
        <div className="min-w-0 flex-1 space-y-3">
          {error && <Alert tone="error">{error}</Alert>}
          <p className="text-sm leading-relaxed text-slate-600">
            Formatos aceites: JPG, PNG ou WebP, até 2 MB. A imagem é apresentada num enquadramento quadrado.
          </p>
          <input
            ref={inputRef}
            id="settings-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => void handleFile(event)}
            disabled={busy}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              loading={uploading}
              disabled={busy}
              icon={<Upload size={15} />}
              onClick={() => inputRef.current?.click()}
            >
              {user.avatarUrl ? 'Alterar foto' : 'Carregar foto'}
            </Button>
            {user.avatarUrl && (
              <Button
                type="button"
                variant="dangerSoft"
                loading={removing}
                disabled={busy}
                icon={<Trash2 size={15} />}
                onClick={() => void removePhoto()}
              >
                Remover foto
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}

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
      const result = await api<ChangePasswordResponse>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      })
      // A API revoga as restantes sessões e devolve um token novo para a sessão actual.
      setToken(result.token)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      toast.success(result.message)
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
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [newEmail, setNewEmail] = useState('')
  const [emailUnlocked, setEmailUnlocked] = useState(false)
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
      const result = await api<ChangeEmailResponse>('/api/auth/change-email', {
        method: 'POST',
        body: { newEmail: email, currentPassword },
      })
      // O novo endereço tem de ser confirmado; todas as sessões foram revogadas.
      logout()
      navigate('/login', {
        replace: true,
        state: {
          notice: result.message,
          devConfirmationUrl: result.devConfirmationUrl,
          email: result.email,
        },
      })
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível alterar o e-mail de acesso.'))
      setSaving(false)
    }
  }

  // O campo «Novo e-mail» só aceita edição depois de focado, para que o
  // autocompletar do browser nunca preencha aqui o e-mail guardado de outra conta.
  return (
    <Card className="p-5">
      <CardHeader
        title="E-mail de acesso"
        description="Altere o endereço de e-mail utilizado para iniciar sessão. A alteração exige a confirmação da palavra-passe actual, revoga todas as sessões e obriga à confirmação do novo e-mail."
        icon={<Mail size={19} className="text-slate-400" aria-hidden="true" />}
      />
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate autoComplete="off">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="E-mail actual" htmlFor="settings-current-email">
            <Input id="settings-current-email" name="email-actual" value={user.email} disabled readOnly autoComplete="off" />
          </Field>
          <Field label="Novo e-mail de acesso" htmlFor="settings-new-email" required hint="Passará a ser o e-mail utilizado no login.">
            <Input
              id="settings-new-email"
              name="novo-email-acesso"
              type="text"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              onFocus={() => setEmailUnlocked(true)}
              readOnly={!emailUnlocked}
              placeholder="nome@instituicao.ac.mz"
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

function SessionsCard() {
  const { logoutAll } = useAuth()
  const toast = useToast()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleLogoutAll = async () => {
    setWorking(true)
    setError(null)
    try {
      const message = await logoutAll()
      toast.success(message)
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível terminar as outras sessões.'))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader
        title="Sessões activas"
        description="Termine a sessão em todos os outros dispositivos onde a sua conta esteja aberta. A sessão actual mantém-se activa."
        icon={<ShieldCheck size={19} className="text-slate-400" aria-hidden="true" />}
      />
      <div className="mt-5 space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <Button
          type="button"
          variant="dangerSoft"
          loading={working}
          onClick={() => void handleLogoutAll()}
          icon={<Lock size={15} />}
        >
          Terminar outras sessões
        </Button>
      </div>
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
          <PhotoForm user={user} />
          <ProfileForm key={user.name} user={user} />
          <EmailForm key={user.id} user={user} />
          <PasswordForm />
          <SessionsCard />
        </div>

        <aside className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} src={user.avatarUrl} size="lg" rounded="2xl" />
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
            A sua sessão é válida durante 12 horas. Ao alterar a palavra-passe, mudar de e-mail ou terminar as outras
            sessões, as restantes ligações são encerradas de imediato.
          </Alert>
        </aside>
      </div>
    </div>
  )
}

export default Settings
