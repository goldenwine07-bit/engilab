import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Building2,
  KeyRound,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import {
  ROLE_LABELS,
  ROLE_SHORT_LABELS,
  formatDate,
  formatDateTime,
  normalizeText,
  type EntityStatus,
  type InstitutionInfo,
  type InstitutionalRole,
  type PlatformUser,
} from '@engilab/shared'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import { ROLE_TONE } from '../lib/presentation'
import { Avatar } from '../components/Avatar'
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Select,
} from '../components/ui'

const ROLE_OPTIONS: InstitutionalRole[] = ['admin', 'teacher', 'student']

function NewUserModal({
  institutions,
  initialInstitutionId,
  onClose,
  onCreated,
}: {
  institutions: InstitutionInfo[]
  initialInstitutionId: string
  onClose: () => void
  onCreated: () => void
}) {
  const toast = useToast()
  const preferred = institutions.find((item) => item.id === initialInstitutionId)
  const [institutionId, setInstitutionId] = useState(preferred?.id ?? institutions[0]?.id ?? '')
  const [role, setRole] = useState<InstitutionalRole>('admin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!institutionId) {
      setError('Seleccione a instituição da nova conta.')
      return
    }
    if (name.trim().length < 2) {
      setError('O nome deve ter pelo menos 2 caracteres.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Informe um endereço de e-mail válido.')
      return
    }
    if (password.length < 8) {
      setError('A palavra-passe deve ter pelo menos 8 caracteres.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await api<PlatformUser>('/api/platform/users', {
        method: 'POST',
        body: {
          institutionId,
          role,
          name: name.trim(),
          email: email.trim(),
          password,
        },
      })
      toast.success('Conta criada. O utilizador já pode iniciar sessão com estas credenciais.')
      onCreated()
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível criar a conta.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose()
      }}
      title="Nova conta de utilizador"
      description="Cria a conta directamente numa instituição, sem convite. Use para recuperar o acesso de uma instituição ou repor uma conta cujo registo não é possível concluir."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            Criar conta
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone={error.includes('existe') ? 'warning' : 'error'}>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Instituição" htmlFor="platform-user-institution" required>
            <Select
              id="platform-user-institution"
              value={institutionId}
              onChange={(event) => setInstitutionId(event.target.value)}
              autoFocus
            >
              {institutions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Perfil"
            htmlFor="platform-user-role"
            required
            hint="O perfil não pode ser alterado depois de criada a conta."
          >
            <Select
              id="platform-user-role"
              value={role}
              onChange={(event) => setRole(event.target.value as InstitutionalRole)}
            >
              {ROLE_OPTIONS.map((item) => (
                <option key={item} value={item}>
                  {ROLE_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nome completo" htmlFor="platform-user-name" required className="sm:col-span-2">
            <Input
              id="platform-user-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              placeholder="Ex.: Prof. Doutor João Machava"
              autoComplete="off"
            />
          </Field>
          <Field label="E-mail de acesso" htmlFor="platform-user-email" required className="sm:col-span-2">
            <Input
              id="platform-user-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nome@instituicao.ac.mz"
              autoComplete="off"
            />
          </Field>
          <Field
            label="Palavra-passe inicial"
            htmlFor="platform-user-password"
            required
            hint="Mínimo 8 caracteres. Comunique-a ao utilizador por um canal seguro."
            className="sm:col-span-2"
          >
            <Input
              id="platform-user-password"
              type="text"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              maxLength={72}
              placeholder="Ex.: EngiLab#2026"
              autoComplete="new-password"
            />
          </Field>
        </div>
        <Alert tone="info">
          A instituição tem de estar activa e com licença válida para criar contas. Se o problema for a licença ou a
          suspensão, regularize primeiro em{' '}
          <Link to="/instituicoes" className="font-semibold underline decoration-emerald-300 underline-offset-2">
            Instituições
          </Link>
          . Para estudantes que já têm conta, o professor pode inscrevê-los na turma usando este e-mail.
        </Alert>
      </div>
    </Modal>
  )
}

function EditUserModal({
  user,
  onClose,
  onSaved,
}: {
  user: PlatformUser
  onClose: () => void
  onSaved: (user: PlatformUser) => void
}) {
  const toast = useToast()
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [status, setStatus] = useState<EntityStatus>(user.status)
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('O nome deve ter pelo menos 2 caracteres.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Informe um endereço de e-mail válido.')
      return
    }
    if (password && password.length < 8) {
      setError('A palavra-passe deve ter pelo menos 8 caracteres.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const body: Record<string, unknown> = {
        name: name.trim(),
        email: email.trim(),
        status,
      }
      if (password) body.password = password
      const saved = await api<PlatformUser>(`/api/platform/users/${user.id}`, {
        method: 'PATCH',
        body,
      })
      toast.success('Utilizador actualizado.')
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível actualizar o utilizador.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose()
      }}
      title="Gerir utilizador"
      description={`${user.institutionName} · ${ROLE_LABELS[user.role]}`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            Guardar alterações
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone={error.includes('existe') ? 'warning' : 'error'}>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" htmlFor="platform-edit-name" required className="sm:col-span-2">
            <Input
              id="platform-edit-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              autoFocus
            />
          </Field>
          <Field
            label="E-mail de acesso"
            htmlFor="platform-edit-email"
            required
            hint="É o identificador de login. Alterá-lo substitui o e-mail usado para entrar."
            className="sm:col-span-2"
          >
            <Input
              id="platform-edit-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field
            label="Instituição"
            htmlFor="platform-edit-institution"
            hint="A conta não pode ser transferida para outra instituição."
          >
            <Input id="platform-edit-institution" value={user.institutionName} disabled readOnly />
          </Field>
          <Field
            label="Perfil"
            htmlFor="platform-edit-role"
            hint="O perfil definido na criação não pode ser alterado."
          >
            <Input id="platform-edit-role" value={ROLE_LABELS[user.role]} disabled readOnly />
          </Field>
          <Field
            label="Estado da conta"
            htmlFor="platform-edit-status"
            hint="Contas suspensas não conseguem iniciar sessão nem usar a API."
            className="sm:col-span-2"
          >
            <Select
              id="platform-edit-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as EntityStatus)}
            >
              <option value="active">Activa</option>
              <option value="suspended">Suspensa</option>
            </Select>
          </Field>
          <Field
            label="Nova palavra-passe"
            htmlFor="platform-edit-password"
            hint="Opcional. Mínimo 8 caracteres. Preencha para repor o acesso do utilizador."
            className="sm:col-span-2"
          >
            <Input
              id="platform-edit-password"
              type="text"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              maxLength={72}
              placeholder="Deixe em branco para manter a palavra-passe actual"
              autoComplete="new-password"
            />
          </Field>
        </div>
        <Alert tone="info">
          Último acesso: {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'nunca'} · Conta criada em{' '}
          {formatDate(user.createdAt)}. A alteração de dados fica registada na auditoria da instituição.
        </Alert>
      </div>
    </Modal>
  )
}

export function PlatformUsers() {
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const usersState = useApi<PlatformUser[]>('/api/platform/users')
  const institutionsState = useApi<InstitutionInfo[]>('/api/institutions')
  const [institutionFilter, setInstitutionFilter] = useState(searchParams.get('instituicao') ?? 'all')
  const [roleFilter, setRoleFilter] = useState<InstitutionalRole | 'all'>('all')
  const [query, setQuery] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<PlatformUser | null>(null)
  const [toggling, setToggling] = useState<PlatformUser | null>(null)
  const [toggleBusy, setToggleBusy] = useState(false)

  if ((usersState.loading && !usersState.data) || (institutionsState.loading && !institutionsState.data)) {
    return <PageLoader label="A carregar utilizadores da plataforma…" />
  }
  const fatalError = !usersState.data ? usersState.error : !institutionsState.data ? institutionsState.error : null
  if (fatalError) {
    return (
      <ErrorState
        message={fatalError}
        onRetry={() => {
          usersState.reload()
          institutionsState.reload()
        }}
      />
    )
  }
  if (!usersState.data || !institutionsState.data) return null

  const users = usersState.data
  const institutions = institutionsState.data
  const selectedInstitution = institutionFilter === 'all' ? null : institutions.find((item) => item.id === institutionFilter) ?? null
  const selectedUnavailable =
    selectedInstitution && (selectedInstitution.status !== 'active' || !selectedInstitution.licenseActive)

  const term = normalizeText(query.trim())
  const visible = users.filter((item) => {
    if (institutionFilter !== 'all' && item.institutionId !== institutionFilter) return false
    if (roleFilter !== 'all' && item.role !== roleFilter) return false
    if (!term) return true
    return normalizeText(`${item.name} ${item.email} ${item.institutionName}`).includes(term)
  })

  const activeCount = users.filter((item) => item.status === 'active').length
  const roleCount = (role: InstitutionalRole) => users.filter((item) => item.role === role).length

  const toggleStatus = async () => {
    if (!toggling) return
    setToggleBusy(true)
    try {
      const next: EntityStatus = toggling.status === 'active' ? 'suspended' : 'active'
      await api<PlatformUser>(`/api/platform/users/${toggling.id}`, { method: 'PATCH', body: { status: next } })
      toast.success(
        next === 'suspended'
          ? 'Conta suspensa. O utilizador deixa de poder iniciar sessão.'
          : 'Conta reactivada. O utilizador volta a poder iniciar sessão.',
      )
      setToggling(null)
      usersState.reload()
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível alterar o estado da conta.'))
    } finally {
      setToggleBusy(false)
    }
  }

  const upsert = (saved: PlatformUser) => {
    usersState.setData((previous) => {
      const list = previous ?? []
      return list.some((item) => item.id === saved.id)
        ? list.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...list]
    })
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Superadministração da plataforma"
        title="Utilizadores"
        subtitle="Gestão de todas as contas das instituições — directores institucionais, professores e estudantes. Use para repor acessos, alterar e-mails ou palavras-passe, suspender contas e criar contas de recuperação quando uma instituição perde o acesso."
        actions={
          <Button onClick={() => setCreateOpen(true)} icon={<UserPlus size={16} />} disabled={institutions.length === 0}>
            Nova conta
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Contas institucionais</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{users.length}</p>
          <p className="mt-1 text-xs text-slate-400">
            {activeCount} activas · {users.length - activeCount} suspensas
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Directores institucionais</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-violet-700">{roleCount('admin')}</p>
          <p className="mt-1 text-xs text-slate-400">Contas com gestão da instituição</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Professores</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-blue-700">{roleCount('teacher')}</p>
          <p className="mt-1 text-xs text-slate-400">Docentes nas instituições</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Estudantes</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700">{roleCount('student')}</p>
          <p className="mt-1 text-xs text-slate-400">Contas de estudante registadas</p>
        </div>
      </div>

      {institutions.length === 0 ? (
        <EmptyState
          icon={<Building2 size={22} />}
          title="Ainda não existem instituições"
          description="Crie primeiro uma instituição e a respectiva conta de director institucional para poder gerir utilizadores."
          action={
            <Link
              to="/instituicoes"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Building2 size={16} aria-hidden="true" /> Ir para Instituições
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          {selectedUnavailable && selectedInstitution && (
            <Alert tone="warning">
              {selectedInstitution.status !== 'active'
                ? `${selectedInstitution.name} está suspensa.`
                : `${selectedInstitution.name} não tem licença activa.`}{' '}
              Os utilizadores desta instituição não conseguem iniciar sessão.{' '}
              <Link to="/instituicoes" className="font-semibold underline underline-offset-2">
                Regularizar em Instituições
              </Link>
              .
            </Alert>
          )}

          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap">
              <div className="relative min-w-0 flex-1 sm:min-w-56 sm:max-w-sm">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Pesquisar por nome ou e-mail…"
                  className="pl-10"
                  aria-label="Pesquisar utilizadores"
                />
              </div>
              <Select
                value={institutionFilter}
                onChange={(event) => setInstitutionFilter(event.target.value)}
                className="sm:w-64"
                aria-label="Filtrar por instituição"
              >
                <option value="all">Todas as instituições ({institutions.length})</option>
                {institutions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
              <Select
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value as InstitutionalRole | 'all')}
                className="sm:w-56"
                aria-label="Filtrar por perfil"
              >
                <option value="all">Todos os perfis ({users.length})</option>
                {ROLE_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {ROLE_LABELS[item]} ({roleCount(item)})
                  </option>
                ))}
              </Select>
            </div>
            <p className="text-xs text-slate-500">
              {visible.length} {visible.length === 1 ? 'conta visível' : 'contas visíveis'}
            </p>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title="Nenhum utilizador encontrado"
              description="Não há contas que correspondam aos filtros seleccionados."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('')
                    setRoleFilter('all')
                    setInstitutionFilter('all')
                  }}
                >
                  Limpar filtros
                </Button>
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Utilizador</th>
                      <th className="px-4 py-3">Instituição</th>
                      <th className="px-4 py-3">Perfil</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3">Último acesso</th>
                      <th className="px-4 py-3 text-right">Acções</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visible.map((item) => (
                      <tr key={item.id} className="transition hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={item.name} src={item.avatarUrl} size="sm" tone="slate" rounded="xl" />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800">{item.name}</p>
                              <p className="truncate text-xs text-slate-500">{item.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-700">{item.institutionName}</p>
                          <p className="font-mono text-[11px] text-slate-400">{item.institutionSlug}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={ROLE_TONE[item.role]}>{ROLE_SHORT_LABELS[item.role]}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={item.status === 'active' ? 'emerald' : 'rose'}>
                            {item.status === 'active' ? 'Activa' : 'Suspensa'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {item.lastLoginAt ? formatDateTime(item.lastLoginAt) : 'Nunca'}
                          <span className="block text-[11px] text-slate-400">Criada em {formatDate(item.createdAt)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setEditing(item)}
                              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              aria-label={`Gerir utilizador ${item.name}`}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setToggling(item)}
                              className={`rounded-lg p-2 transition ${
                                item.status === 'active'
                                  ? 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                                  : 'text-emerald-600 hover:bg-emerald-50'
                              }`}
                              aria-label={
                                item.status === 'active'
                                  ? `Suspender conta de ${item.name}`
                                  : `Reactivar conta de ${item.name}`
                              }
                            >
                              {item.status === 'active' ? <Trash2 size={15} /> : <KeyRound size={15} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <div className="flex flex-wrap items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs leading-relaxed text-slate-500">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              Todas as acções do superadministrador ficam registadas na auditoria da instituição. A licença, o plano e o
              estado das instituições são geridos em <Link to="/instituicoes" className="font-semibold text-emerald-700 hover:underline">Instituições</Link>.
              Para uma instituição bloqueada, reactive primeiro a licença ou o estado e só depois reponha as contas.
            </span>
          </div>
        </div>
      )}

      {createOpen && (
        <NewUserModal
          institutions={institutions}
          initialInstitutionId={institutionFilter !== 'all' ? institutionFilter : ''}
          onClose={() => setCreateOpen(false)}
          onCreated={() => usersState.reload()}
        />
      )}
      {editing && (
        <EditUserModal
          key={editing.id}
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={upsert}
        />
      )}
      <ConfirmDialog
        open={Boolean(toggling)}
        title={toggling?.status === 'active' ? 'Suspender conta' : 'Reactivar conta'}
        description={
          toggling?.status === 'active' ? (
            <>
              Suspender a conta de <strong>{toggling?.name}</strong> ({toggling?.email})? O utilizador deixa de conseguir
              iniciar sessão e as sessões activas são invalidadas de imediato; os dados e trabalhos são preservados.
            </>
          ) : (
            <>
              Reactivar a conta de <strong>{toggling?.name}</strong> ({toggling?.email})? O utilizador volta a poder
              iniciar sessão com as mesmas credenciais.
            </>
          )
        }
        confirmLabel={toggling?.status === 'active' ? 'Suspender conta' : 'Reactivar conta'}
        tone={toggling?.status === 'active' ? 'danger' : 'primary'}
        loading={toggleBusy}
        onConfirm={() => void toggleStatus()}
        onClose={() => setToggling(null)}
      />
    </div>
  )
}

export default PlatformUsers
