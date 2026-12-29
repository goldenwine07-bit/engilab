import { useState, type FormEvent } from 'react'
import {
  Building2,
  BookOpen,
  KeyRound,
  Mail,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import {
  INVITATION_ROLE_LABELS,
  INVITATION_STATUS_LABELS,
  PLAN_LABELS,
  ROLE_LABELS,
  ROLE_SHORT_LABELS,
  formatDate,
  formatDateOnly,
  formatDateTime,
  initials,
  type Course,
  type EntityStatus,
  type InstitutionInfo,
  type Invitation,
  type Role,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import { ROLE_TONE, type UserRow } from '../lib/presentation'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Select,
  Tabs,
} from '../components/ui'

// ───────────────────────── Utilizadores ─────────────────────────

function UserFormModal({
  target,
  isSelf,
  onClose,
  onSaved,
  onInvited,
}: {
  target?: UserRow | null
  isSelf?: boolean
  onClose: () => void
  onSaved: (user: UserRow) => void
  onInvited?: (invitation: Invitation) => void
}) {
  const toast = useToast()
  const editing = Boolean(target)
  const [name, setName] = useState(target?.name ?? '')
  const [email, setEmail] = useState(target?.email ?? '')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'teacher' | 'admin'>('teacher')
  const [status, setStatus] = useState<EntityStatus>(target?.status ?? 'active')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('O nome deve ter pelo menos 2 caracteres.')
      return
    }
    if (!editing && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Informe um endereço de e-mail válido.')
      return
    }
    if (editing && password && password.length < 8) {
      setError('A palavra-passe deve ter pelo menos 8 caracteres.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (editing && target) {
        const body: Record<string, unknown> = { name: name.trim() }
        if (!isSelf) body.status = status
        if (password) body.password = password
        const saved = await api<UserRow>(`/api/users/${target.id}`, { method: 'PATCH', body })
        toast.success('Utilizador actualizado.')
        onSaved(saved)
      } else {
        const invitation = await api<Invitation>('/api/users', {
          method: 'POST',
          body: { name: name.trim(), email: email.trim(), role },
        })
        toast.success('Convite criado. O convidado deve criar a conta em /registo com este e-mail.')
        onInvited?.(invitation)
      }
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível guardar o utilizador.'))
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
      title={editing ? 'Editar utilizador' : 'Convidar utilizador'}
      description={
        editing
          ? 'Actualize os dados da conta. Deixe a palavra-passe em branco para a manter.'
          : 'Convide um professor ou director institucional. A conta só é criada quando o convidado se registar em /registo com este e-mail.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {editing ? 'Guardar alterações' : 'Criar convite'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone={error.includes('pendente') || error.includes('existe') ? 'warning' : 'error'}>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" htmlFor="user-name" required className="sm:col-span-2">
            <Input
              id="user-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              placeholder="Ex.: Ana Maria Cossa"
              autoFocus
            />
          </Field>
          <Field label="E-mail institucional" htmlFor="user-email" required className="sm:col-span-2">
            <Input
              id="user-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={editing}
              placeholder="nome@instituicao.ac.mz"
              autoComplete="off"
            />
          </Field>
          {editing && target ? (
            <>
              <Field
                label="Perfil"
                htmlFor="user-role"
                className="sm:col-span-2"
                hint="O perfil é definido pelo convite e não pode ser alterado após a criação da conta."
              >
                <Input id="user-role" value={ROLE_LABELS[target.role]} disabled readOnly />
              </Field>
              <Field label="Estado da conta" htmlFor="user-status">
                <Select
                  id="user-status"
                  value={status}
                  onChange={(event) => setStatus(event.target.value as EntityStatus)}
                  disabled={isSelf}
                >
                  <option value="active">Activa</option>
                  <option value="suspended">Suspensa</option>
                </Select>
              </Field>
            </>
          ) : (
            <Field
              label="Perfil do convite"
              htmlFor="user-role"
              required
              className="sm:col-span-2"
              hint="Estudantes são adicionados pelo professor na página da turma, não aqui."
            >
              <Select
                id="user-role"
                value={role}
                onChange={(event) => setRole(event.target.value as 'teacher' | 'admin')}
              >
                <option value="teacher">{ROLE_LABELS.teacher}</option>
                <option value="admin">{ROLE_LABELS.admin}</option>
              </Select>
            </Field>
          )}
          {editing && (
            <Field
              label="Nova palavra-passe"
              htmlFor="user-password"
              hint="Opcional. Mínimo 8 caracteres. Use para repor o acesso do utilizador."
              className="sm:col-span-2"
            >
              <Input
                id="user-password"
                type="text"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Deixe em branco para não alterar"
                autoComplete="new-password"
                maxLength={72}
              />
            </Field>
          )}
        </div>
        {editing && isSelf && (
          <Alert tone="info">
            Está a editar a sua própria conta: pode alterar o nome e a palavra-passe, mas não o perfil nem o estado.
          </Alert>
        )}
        {!editing && (
          <Alert tone="info">
            O convidado deve abrir a página de registo e usar exactamente este e-mail. O convite fica pendente até lá e
            pode ser revogado nesta página.
          </Alert>
        )}
      </div>
    </Modal>
  )
}

function UsersTab({
  users,
  invitations,
  currentUserId,
  reload,
  reloadInvitations,
}: {
  users: UserRow[]
  invitations: Invitation[]
  currentUserId: string
  reload: () => void
  reloadInvitations: () => void
}) {
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [suspending, setSuspending] = useState<UserRow | null>(null)
  const [revoking, setRevoking] = useState<Invitation | null>(null)
  const [busy, setBusy] = useState(false)
  const [revokeBusy, setRevokeBusy] = useState(false)

  const term = query.trim().toLowerCase()
  const visible = users.filter((item) => {
    if (roleFilter !== 'all' && item.role !== roleFilter) return false
    if (!term) return true
    return `${item.name} ${item.email}`.toLowerCase().includes(term)
  })

  const toggleStatus = async () => {
    if (!suspending) return
    setBusy(true)
    try {
      const next: EntityStatus = suspending.status === 'active' ? 'suspended' : 'active'
      await api<UserRow>(`/api/users/${suspending.id}`, { method: 'PATCH', body: { status: next } })
      toast.success(next === 'suspended' ? 'Conta suspensa. O utilizador deixa de poder iniciar sessão.' : 'Conta reactivada.')
      setSuspending(null)
      reload()
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível alterar o estado da conta.'))
    } finally {
      setBusy(false)
    }
  }

  const confirmRevoke = async () => {
    if (!revoking) return
    setRevokeBusy(true)
    try {
      await api<{ message: string }>(`/api/invitations/${revoking.id}`, { method: 'DELETE' })
      toast.success('Convite revogado.')
      setRevoking(null)
      reloadInvitations()
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível revogar o convite.'))
    } finally {
      setRevokeBusy(false)
    }
  }

  const counts = {
    all: users.length,
    admin: users.filter((item) => item.role === 'admin').length,
    teacher: users.filter((item) => item.role === 'teacher').length,
    student: users.filter((item) => item.role === 'student').length,
  }

  return (
    <div className="space-y-5">
      {invitations.length > 0 && (
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-100">
              <Mail size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Convites pendentes ({invitations.length})
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Estes utilizadores ainda não têm conta. Devem criar a conta em{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-700">/registo</code>{' '}
                com o e-mail convidado. Sem convite não é possível criar conta.
              </p>
            </div>
          </div>
          <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                    {invitation.name}
                    <Badge tone={invitation.role === 'teacher' ? 'blue' : 'violet'}>
                      {INVITATION_ROLE_LABELS[invitation.role]}
                    </Badge>
                    {invitation.className && <Badge tone="slate">{invitation.className}</Badge>}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {invitation.email} · convidado em {formatDate(invitation.createdAt)}
                    {invitation.invitedByName ? ` por ${invitation.invitedByName}` : ''}
                  </p>
                </div>
                <Badge tone="amber">{INVITATION_STATUS_LABELS[invitation.status]}</Badge>
                <button
                  type="button"
                  onClick={() => setRevoking(invitation)}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                  aria-label={`Revogar convite de ${invitation.name}`}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
          <div className="relative flex-1 sm:max-w-sm">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Pesquisar por nome ou e-mail…"
              className="pl-10"
              aria-label="Pesquisar utilizadores"
            />
          </div>
          <Select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as Role | 'all')}
            className="sm:w-60"
            aria-label="Filtrar por perfil"
          >
            <option value="all">Todos os perfis ({counts.all})</option>
            <option value="admin">Directores institucionais ({counts.admin})</option>
            <option value="teacher">Professores ({counts.teacher})</option>
            <option value="student">Estudantes ({counts.student})</option>
          </Select>
        </div>
        <Button onClick={() => setFormOpen(true)} icon={<UserPlus size={16} />}>
          Convidar utilizador
        </Button>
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
              }}
            >
              Limpar filtros
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Utilizador</th>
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
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-600">
                          {initials(item.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
                            {item.name}
                            {item.id === currentUserId && <Badge tone="emerald">Você</Badge>}
                          </p>
                          <p className="truncate text-xs text-slate-500">{item.email}</p>
                        </div>
                      </div>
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
                          aria-label={`Editar utilizador ${item.name}`}
                        >
                          <Pencil size={15} />
                        </button>
                        {item.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => setSuspending(item)}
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
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {formOpen && (
        <UserFormModal
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            reload()
          }}
          onInvited={() => {
            reload()
            reloadInvitations()
          }}
        />
      )}
      {editing && (
        <UserFormModal
          target={editing}
          isSelf={editing.id === currentUserId}
          onClose={() => setEditing(null)}
          onSaved={() => {
            reload()
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(revoking)}
        title="Revogar convite"
        description={
          <>
            Revogar o convite de <strong>{revoking?.name}</strong> ({revoking?.email})? O convidado deixa de poder criar a
            conta com este e-mail.
          </>
        }
        confirmLabel="Revogar convite"
        tone="danger"
        loading={revokeBusy}
        onConfirm={() => void confirmRevoke()}
        onClose={() => setRevoking(null)}
      />
      <ConfirmDialog
        open={Boolean(suspending)}
        title={suspending?.status === 'active' ? 'Suspender conta' : 'Reactivar conta'}
        description={
          suspending?.status === 'active' ? (
            <>
              Suspender a conta de <strong>{suspending?.name}</strong>? O utilizador deixa de conseguir iniciar sessão, mas
              os seus dados e trabalhos são preservados.
            </>
          ) : (
            <>
              Reactivar a conta de <strong>{suspending?.name}</strong>? O utilizador volta a poder iniciar sessão com as
              mesmas credenciais.
            </>
          )
        }
        confirmLabel={suspending?.status === 'active' ? 'Suspender conta' : 'Reactivar conta'}
        tone={suspending?.status === 'active' ? 'danger' : 'primary'}
        loading={busy}
        onConfirm={() => void toggleStatus()}
        onClose={() => setSuspending(null)}
      />
    </div>
  )
}

// ───────────────────────── Cursos ─────────────────────────

function CourseFormModal({
  course,
  onClose,
  onSaved,
}: {
  course?: Course | null
  onClose: () => void
  onSaved: (course: Course, created: boolean) => void
}) {
  const toast = useToast()
  const editing = Boolean(course)
  const [name, setName] = useState(course?.name ?? '')
  const [code, setCode] = useState(course?.code ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('Indique o nome do curso.')
      return
    }
    if (code.trim().length < 2) {
      setError('Indique o código do curso (ex.: LEE).')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const saved = course
        ? await api<Course>(`/api/courses/${course.id}`, {
            method: 'PATCH',
            body: { name: name.trim(), code: code.trim() },
          })
        : await api<Course>('/api/courses', {
            method: 'POST',
            body: { name: name.trim(), code: code.trim() },
          })
      toast.success(editing ? 'Curso actualizado.' : 'Curso criado com sucesso.')
      onSaved(saved, !editing)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível guardar o curso.'))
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
      title={editing ? 'Editar curso' : 'Novo curso'}
      description="Os cursos agrupam as turmas da instituição (ex.: Licenciatura em Engenharia Electrónica)."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {editing ? 'Guardar alterações' : 'Criar curso'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone={error.includes('Já existe') ? 'warning' : 'error'}>{error}</Alert>}
        <Field label="Nome do curso" htmlFor="course-name" required>
          <Input
            id="course-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={160}
            placeholder="Ex.: Licenciatura em Engenharia Informática"
            autoFocus
          />
        </Field>
        <Field label="Código" htmlFor="course-code" required hint="Sigla curta e única na instituição (2 a 12 caracteres).">
          <Input
            id="course-code"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            maxLength={12}
            placeholder="Ex.: LEI"
          />
        </Field>
      </div>
    </Modal>
  )
}

function CoursesTab({ courses, reload }: { courses: Course[]; reload: () => void }) {
  const toast = useToast()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Course | null>(null)
  const [deleting, setDeleting] = useState<Course | null>(null)
  const [busy, setBusy] = useState(false)

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await api<{ message: string }>(`/api/courses/${deleting.id}`, { method: 'DELETE' })
      toast.success('Curso eliminado.')
      setDeleting(null)
      reload()
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar o curso.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {courses.length} {courses.length === 1 ? 'curso registado' : 'cursos registados'} na instituição.
        </p>
        <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
          Novo curso
        </Button>
      </div>

      {courses.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={22} />}
          title="Ainda não existem cursos"
          description="Crie os cursos da instituição antes de criar turmas. Cada turma tem de estar associada a um curso."
          action={
            <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
              Criar curso
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <Card key={course.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Badge tone="blue">{course.code}</Badge>
                  <h3 className="mt-2 text-base font-bold leading-snug text-slate-900">{course.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {course.classCount ?? 0} {(course.classCount ?? 0) === 1 ? 'turma associada' : 'turmas associadas'} ·
                    criado em {formatDate(course.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(course)}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    aria-label={`Editar curso ${course.name}`}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(course)}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Eliminar curso ${course.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {formOpen && (
        <CourseFormModal
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            reload()
          }}
        />
      )}
      {editing && (
        <CourseFormModal
          course={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            reload()
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Eliminar curso"
        description={
          <>
            Tem a certeza de que pretende eliminar o curso <strong>{deleting?.name}</strong>? Só é possível eliminar cursos
            sem turmas associadas.
          </>
        }
        confirmLabel="Eliminar curso"
        loading={busy}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}

// ───────────────────────── Instituição ─────────────────────────

function InstitutionTab({
  institution,
  onUpdated,
}: {
  institution: InstitutionInfo
  onUpdated: (next: InstitutionInfo) => void
}) {
  const toast = useToast()
  const [name, setName] = useState(institution.name)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = name.trim() !== institution.name

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (name.trim().length < 2) {
      setError('O nome da instituição deve ter pelo menos 2 caracteres.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await api<InstitutionInfo>('/api/institution', {
        method: 'PATCH',
        body: { name: name.trim() },
      })
      onUpdated(updated)
      toast.success('Dados da instituição actualizados.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível actualizar a instituição.'))
    } finally {
      setSaving(false)
    }
  }

  const stats = institution.stats
  const licenseLabel = institution.licenseActive
    ? institution.licensedUntil
      ? `Activa até ${formatDateOnly(institution.licensedUntil)}`
      : 'Activa (sem prazo)'
    : institution.licenseStatus === 'active'
      ? `Expirada${institution.licensedUntil ? ` em ${formatDateOnly(institution.licensedUntil)}` : ''}`
      : 'Sem licença'

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="p-5">
        <CardHeader
          title="Identidade da instituição"
          description="O nome apresentado a estudantes, docentes e administradores em toda a plataforma."
          icon={<Building2 size={19} className="text-slate-400" aria-hidden="true" />}
        />
        <form onSubmit={submit} className="mt-5 space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Nome da instituição" htmlFor="institution-name" required>
            <Input
              id="institution-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              disabled={saving}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Identificador</p>
              <p className="mt-0.5 truncate font-mono text-sm text-slate-800">{institution.slug}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Plano</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-800">{PLAN_LABELS[institution.plan]}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Estado</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-800">
                {institution.status === 'active' ? 'Activa' : 'Suspensa'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Licença</p>
              <p
                className={`mt-0.5 text-sm font-semibold ${
                  institution.licenseActive ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {licenseLabel}
              </p>
            </div>
          </div>
          {!institution.licenseActive && (
            <Alert tone="warning">
              A instituição não tem uma licença activa. O superadministrador da plataforma tem de a disponibilizar para
              que a instituição possa ter contas e aceder à plataforma.
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={saving} disabled={!dirty}>
              Guardar alterações
            </Button>
            {dirty && (
              <Button variant="ghost" onClick={() => setName(institution.name)} disabled={saving}>
                Descartar
              </Button>
            )}
            <span className="text-xs text-slate-400">Instituição registada em {formatDate(institution.createdAt)}</span>
          </div>
        </form>
      </Card>

      <Card className="p-5">
        <CardHeader
          title="Resumo da plataforma"
          description="Dados agregados da instituição no EngiLab."
          icon={<ShieldCheck size={19} className="text-slate-400" aria-hidden="true" />}
        />
        <dl className="mt-4 grid grid-cols-2 gap-3">
          {[
            { label: 'Contas', value: stats?.users },
            { label: 'Turmas', value: stats?.classes },
            { label: 'Projectos', value: stats?.projects },
            { label: 'Experiências', value: stats?.experiments },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">{item.label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-slate-900">{item.value ?? 0}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          O plano, o estado e a licença institucional são geridos pelo superadministrador da plataforma. Sem licença
          activa, a instituição não pode ter contas nem aceder à plataforma.
        </p>
      </Card>
    </div>
  )
}

// ───────────────────────── Página ─────────────────────────

export function Administration() {
  const { user } = useAuth()
  const [tab, setTab] = useState<'users' | 'courses' | 'institution'>('users')
  const usersState = useApi<UserRow[]>('/api/users')
  const invitationsState = useApi<Invitation[]>('/api/invitations')
  const coursesState = useApi<Course[]>('/api/courses')
  const institutionState = useApi<InstitutionInfo>('/api/institution')

  if (!user) return null
  const initialLoading =
    (usersState.loading && !usersState.data) ||
    (invitationsState.loading && !invitationsState.data) ||
    (coursesState.loading && !coursesState.data) ||
    (institutionState.loading && !institutionState.data)
  if (initialLoading) return <PageLoader label="A carregar administração…" />

  const fatalError = !usersState.data
    ? usersState.error
    : !invitationsState.data
      ? invitationsState.error
      : !coursesState.data
        ? coursesState.error
        : !institutionState.data
          ? institutionState.error
          : null
  if (fatalError) {
    return (
      <ErrorState
        message={fatalError}
        onRetry={() => {
          usersState.reload()
          invitationsState.reload()
          coursesState.reload()
          institutionState.reload()
        }}
      />
    )
  }
  if (!usersState.data || !invitationsState.data || !coursesState.data || !institutionState.data) return null

  const users = usersState.data
  const invitations = invitationsState.data
  const courses = coursesState.data
  const institution = institutionState.data

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Administração institucional"
        title="Administração"
        subtitle={`Gestão de contas, convites, cursos e identidade de ${institution.name}.`}
      />

      <Tabs
        className="mb-5"
        active={tab}
        onChange={(next) => setTab(next as 'users' | 'courses' | 'institution')}
        tabs={[
          { id: 'users', label: 'Utilizadores', count: users.length, icon: <Users size={15} aria-hidden="true" /> },
          { id: 'courses', label: 'Cursos', count: courses.length, icon: <BookOpen size={15} aria-hidden="true" /> },
          { id: 'institution', label: 'Instituição', icon: <Building2 size={15} aria-hidden="true" /> },
        ]}
      />

      {tab === 'users' && (
        <UsersTab
          users={users}
          invitations={invitations}
          currentUserId={user.id}
          reload={usersState.reload}
          reloadInvitations={invitationsState.reload}
        />
      )}
      {tab === 'courses' && <CoursesTab courses={courses} reload={coursesState.reload} />}
      {tab === 'institution' && (
        <InstitutionTab
          key={institution.name}
          institution={institution}
          onUpdated={(next) => {
            institutionState.setData(next)
          }}
        />
      )}
    </div>
  )
}

export default Administration
