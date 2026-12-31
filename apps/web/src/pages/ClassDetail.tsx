import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  ClipboardList,
  Clock,
  Mail,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  User as UserIcon,
  Users,
} from 'lucide-react'
import {
  INVITATION_STATUS_LABELS,
  ROLE_LABELS,
  formatDate,
  type ClassDetail as ClassDetailType,
  type ClassStudent,
  type ClassStudentsResponse,
  type Course,
  type Invitation,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import type { UserRow } from '../lib/presentation'
import {
  Alert,
  BackLink,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  PageLoader,
  Tabs,
} from '../components/ui'
import { ClassFormModal } from '../components/ClassFormModal'
import { ActivityCard } from '../components/ActivityCard'
import { Avatar } from '../components/Avatar'

export function ClassDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload, setData } = useApi<ClassDetailType>(id ? `/api/classes/${id}` : null)
  const [tab, setTab] = useState<'students' | 'activities'>('students')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [enrolling, setEnrolling] = useState(false)
  const [enrollError, setEnrollError] = useState<string | null>(null)
  const [studentToRemove, setStudentToRemove] = useState<ClassStudent | null>(null)
  const [removing, setRemoving] = useState(false)
  const [invitationToRevoke, setInvitationToRevoke] = useState<Invitation | null>(null)
  const [revoking, setRevoking] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const canManage = Boolean(data && user && (user.role === 'admin' || (user.role === 'teacher' && data.teacherId === user.id)))
  // Qualquer professor da instituição pode adicionar/remover estudantes e gerir convites de estudante.
  const canManageStudents = Boolean(user && (user.role === 'admin' || user.role === 'teacher'))
  const isAdmin = user?.role === 'admin'
  const coursesState = useApi<Course[]>(canManage ? '/api/courses' : null)
  const usersState = useApi<UserRow[]>(isAdmin ? '/api/users' : null)

  if (loading && !data) return <PageLoader label="A carregar turma…" />
  if (error && !data) {
    return (
      <div className="space-y-4">
        <BackLink to="/turmas">
          <ArrowLeft size={15} /> Voltar às turmas
        </BackLink>
        <ErrorState message={error} onRetry={reload} />
      </div>
    )
  }
  if (!data || !user) return null

  const handleEnroll = async (event: FormEvent) => {
    event.preventDefault()
    if (!email.trim()) {
      setEnrollError('Indique o e-mail do estudante.')
      return
    }
    if (name.trim().length < 2) {
      setEnrollError('Indique o nome completo do estudante.')
      return
    }
    setEnrolling(true)
    setEnrollError(null)
    try {
      const result = await api<ClassStudentsResponse>(`/api/classes/${data.id}/students`, {
        method: 'POST',
        body: { email: email.trim(), name: name.trim() },
      })
      const enrolled = result.students.length > data.students.length
      setData((previous) =>
        previous
          ? {
              ...previous,
              students: result.students,
              invitations: result.invitations,
              studentCount: result.students.length,
            }
          : previous,
      )
      setEmail('')
      setName('')
      if (enrolled) {
        toast.success('Estudante inscrito na turma.')
      } else {
        toast.success('Convite criado. O estudante deve criar a conta em /registo com este e-mail.')
      }
    } catch (err) {
      setEnrollError(errorMessage(err, 'Não foi possível adicionar o estudante.'))
    } finally {
      setEnrolling(false)
    }
  }

  const handleRemove = async () => {
    if (!studentToRemove) return
    setRemoving(true)
    try {
      const result = await api<ClassStudentsResponse>(
        `/api/classes/${data.id}/students/${studentToRemove.id}`,
        { method: 'DELETE' },
      )
      setData((previous) =>
        previous
          ? {
              ...previous,
              students: result.students,
              invitations: result.invitations,
              studentCount: result.students.length,
            }
          : previous,
      )
      toast.success('Estudante removido da turma.')
      setStudentToRemove(null)
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível remover o estudante.'))
    } finally {
      setRemoving(false)
    }
  }

  const handleRevokeInvitation = async () => {
    if (!invitationToRevoke) return
    setRevoking(true)
    try {
      await api<{ message: string }>(`/api/invitations/${invitationToRevoke.id}`, { method: 'DELETE' })
      setData((previous) =>
        previous
          ? { ...previous, invitations: previous.invitations.filter((item) => item.id !== invitationToRevoke.id) }
          : previous,
      )
      toast.success('Convite revogado.')
      setInvitationToRevoke(null)
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível revogar o convite.'))
    } finally {
      setRevoking(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await api<{ message: string }>(`/api/classes/${data.id}`, { method: 'DELETE' })
      toast.success('Turma eliminada.')
      navigate('/turmas')
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar a turma.'))
      setDeleting(false)
    }
  }

  const teachers = (usersState.data ?? [])
    .filter((item) => (item.role === 'teacher' || item.role === 'admin') && item.status === 'active')
    .map((item) => ({ id: item.id, name: item.name }))

  const activities = data.activities ?? []
  const invitations = data.invitations ?? []

  return (
    <div className="animate-fade-in">
      <BackLink to="/turmas">
        <ArrowLeft size={15} /> Voltar às turmas
      </BackLink>

      <div className="mt-4 mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone="blue">{data.courseCode}</Badge>
            <Badge tone="slate">{data.academicYear}</Badge>
            {data.semester && <Badge tone="slate">{data.semester}</Badge>}
            {data.enrolled && <Badge tone="emerald">Inscrito</Badge>}
            {canManage && <Badge tone="violet">Gestão da turma</Badge>}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{data.name}</h1>
          <p className="mt-1 text-sm font-medium text-slate-500">{data.courseName}</p>
          {data.description && (
            <p className="mt-2 max-w-3xl whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{data.description}</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <UserIcon size={13} aria-hidden="true" /> Docente: {data.teacherName}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar size={13} aria-hidden="true" /> Criada em {formatDate(data.createdAt)}
            </span>
          </div>
        </div>
        {canManage && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(true)} icon={<Pencil size={15} />}>
              Editar
            </Button>
            <Button variant="dangerSoft" onClick={() => setDeleteOpen(true)} icon={<Trash2 size={15} />}>
              Eliminar
            </Button>
          </div>
        )}
      </div>

      <Tabs
        className="mb-5"
        active={tab}
        onChange={(next) => setTab(next as 'students' | 'activities')}
        tabs={[
          {
            id: 'students',
            label: 'Estudantes',
            count: data.students.length + invitations.length,
            icon: <Users size={15} aria-hidden="true" />,
          },
          { id: 'activities', label: 'Actividades', count: activities.length, icon: <ClipboardList size={15} aria-hidden="true" /> },
        ]}
      />

      {tab === 'students' && (
        <div className="space-y-5">
          {canManageStudents && (
            <Card className="p-5">
              <h2 className="text-sm font-bold text-slate-900">Adicionar estudante</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Se o estudante já tiver conta na instituição, é inscrito imediatamente. Caso contrário, é criado um
                convite: o estudante só terá conta depois de concluir o registo em{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-700">/registo</code>{' '}
                com este e-mail.
              </p>
              <form onSubmit={handleEnroll} className="mt-3 grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]">
                <div className="relative">
                  <UserIcon size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <Input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Nome completo do estudante"
                    className="pl-10"
                    aria-label="Nome do estudante"
                    autoComplete="off"
                    maxLength={120}
                  />
                </div>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <Input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="estudante@instituicao.ac.mz"
                    className="pl-10"
                    aria-label="E-mail do estudante"
                    autoComplete="off"
                  />
                </div>
                <Button type="submit" loading={enrolling} icon={<UserPlus size={16} />}>
                  Adicionar estudante
                </Button>
              </form>
              {enrollError && (
                <Alert tone="error" className="mt-3">
                  {enrollError}
                </Alert>
              )}
            </Card>
          )}

          {invitations.length > 0 && (
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2.5 border-b border-slate-100 bg-amber-50/50 px-4 py-3 sm:px-5">
                <Clock size={16} className="shrink-0 text-amber-600" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Convites pendentes ({invitations.length})</h2>
                  <p className="text-xs text-slate-500">
                    Ainda não têm conta. Entram na turma automaticamente quando concluírem o registo com o e-mail convidado.
                  </p>
                </div>
              </div>
              <ul className="divide-y divide-slate-100">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-100">
                      <Mail size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                        {invitation.name}
                        <Badge tone="amber">{INVITATION_STATUS_LABELS[invitation.status]}</Badge>
                        <Badge tone="slate">{ROLE_LABELS[invitation.role]}</Badge>
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {invitation.email} · convidado em {formatDate(invitation.createdAt)}
                        {invitation.invitedByName ? ` por ${invitation.invitedByName}` : ''}
                      </p>
                    </div>
                    {canManageStudents && (
                      <button
                        type="button"
                        onClick={() => setInvitationToRevoke(invitation)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Revogar convite de ${invitation.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {data.students.length === 0 && invitations.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title="Nenhum estudante inscrito"
              description={
                canManageStudents
                  ? 'Adicione estudantes com nome e e-mail. Sem conta prévia, será criado um convite de registo.'
                  : 'Ainda não há colegas inscritos nesta turma.'
              }
            />
          ) : data.students.length === 0 ? null : (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-slate-100">
                {data.students.map((student) => (
                  <li key={student.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                    <Avatar name={student.name} src={student.avatarUrl} size="md" rounded="xl" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                        {student.name}
                        {student.id === user.id && <Badge tone="emerald">Você</Badge>}
                        {student.status === 'suspended' && <Badge tone="rose">Suspenso</Badge>}
                      </p>
                      <p className="truncate text-xs text-slate-500">{student.email}</p>
                    </div>
                    <span className="hidden text-xs text-slate-400 sm:block">Inscrito em {formatDate(student.enrolledAt)}</span>
                    {canManageStudents && (
                      <button
                        type="button"
                        onClick={() => setStudentToRemove(student)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Remover ${student.name} da turma`}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {tab === 'activities' && (
        <div className="space-y-4">
          {canManage && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                {activities.length === 0
                  ? 'Ainda não existem actividades nesta turma.'
                  : `${activities.length} ${activities.length === 1 ? 'actividade' : 'actividades'} nesta turma.`}
              </p>
              <Link
                to={`/actividades?nova=1&classId=${data.id}`}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <Plus size={16} aria-hidden="true" /> Nova actividade
              </Link>
            </div>
          )}
          {activities.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={22} />}
              title="Sem actividades"
              description={
                canManage
                  ? 'Crie uma actividade para os estudantes desta turma, opcionalmente associada a um laboratório.'
                  : 'O docente ainda não publicou actividades para esta turma.'
              }
            />
          ) : (
            <div className="space-y-3">
              {activities.map((activity) => (
                <ActivityCard key={activity.id} activity={activity} role={user.role} showClass={false} />
              ))}
            </div>
          )}
        </div>
      )}

      {editOpen && (
        <ClassFormModal
          room={data}
          courses={coursesState.data ?? []}
          teachers={isAdmin ? teachers : undefined}
          onClose={() => setEditOpen(false)}
          onSaved={(saved) =>
            setData((previous) =>
              previous
                ? {
                    ...previous,
                    ...saved,
                    students: previous.students,
                    invitations: previous.invitations,
                    activities: previous.activities,
                  }
                : previous,
            )
          }
        />
      )}

      <ConfirmDialog
        open={Boolean(studentToRemove)}
        title="Remover estudante"
        description={
          <>
            Remover <strong>{studentToRemove?.name}</strong> da turma <strong>{data.name}</strong>? O estudante deixa de
            ter acesso às actividades desta turma.
          </>
        }
        confirmLabel="Remover estudante"
        loading={removing}
        onConfirm={() => void handleRemove()}
        onClose={() => setStudentToRemove(null)}
      />
      <ConfirmDialog
        open={Boolean(invitationToRevoke)}
        title="Revogar convite"
        description={
          <>
            Revogar o convite de <strong>{invitationToRevoke?.name}</strong> ({invitationToRevoke?.email})? Deixa de ser
            possível criar a conta com este e-mail para entrar nesta turma.
          </>
        }
        confirmLabel="Revogar convite"
        loading={revoking}
        onConfirm={() => void handleRevokeInvitation()}
        onClose={() => setInvitationToRevoke(null)}
      />
      <ConfirmDialog
        open={deleteOpen}
        title="Eliminar turma"
        description={
          <>
            Tem a certeza de que pretende eliminar a turma <strong>{data.name}</strong>? As actividades e submissões
            associadas serão também eliminadas. Esta acção não pode ser revertida.
          </>
        }
        confirmLabel="Eliminar turma"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  )
}

export default ClassDetail
