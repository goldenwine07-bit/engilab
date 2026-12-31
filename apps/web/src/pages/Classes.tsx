import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, ClipboardList, Plus, Search, User as UserIcon, Users } from 'lucide-react'
import { isStaff, type ClassRoom, type Course } from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useApi } from '../lib/useApi'
import type { UserRow } from '../lib/presentation'
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, PageLoader } from '../components/ui'
import { ClassFormModal } from '../components/ClassFormModal'

export function Classes() {
  const { user } = useAuth()
  const { data, loading, error, reload, setData } = useApi<ClassRoom[]>('/api/classes')
  const staff = user ? isStaff(user.role) : false
  const isAdmin = user?.role === 'admin'
  const coursesState = useApi<Course[]>(staff ? '/api/courses' : null)
  const usersState = useApi<UserRow[]>(isAdmin ? '/api/users' : null)
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)

  if (loading && !data) return <PageLoader label="A carregar turmas…" />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  if (!data || !user) return null

  const term = query.trim().toLowerCase()
  const rooms = term
    ? data.filter((room) =>
        `${room.name} ${room.courseName} ${room.courseCode} ${room.teacherName} ${room.academicYear}`.toLowerCase().includes(term),
      )
    : data
  const mayCreate = staff && (user.role === 'teacher' || coursesState.data !== null)

  const teachers = (usersState.data ?? [])
    .filter((item) => (item.role === 'teacher' || item.role === 'admin') && item.status === 'active')
    .map((item) => ({ id: item.id, name: item.name }))

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Gestão académica"
        title={user.role === 'student' ? 'As minhas turmas' : 'Turmas'}
        subtitle={
          user.role === 'student'
            ? 'Turmas em que está inscrito, com acesso às actividades e materiais de cada unidade curricular.'
            : user.role === 'admin'
              ? 'Todas as turmas da instituição: estudantes inscritos, docente titular e actividades associadas.'
              : 'Todas as turmas da instituição. Pode adicionar estudantes a qualquer turma; a edição e eliminação ficam reservadas ao docente titular e à administração.'
        }
        actions={
          staff ? (
            <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />} disabled={coursesState.loading}>
              Nova turma
            </Button>
          ) : undefined
        }
      />

      {data.length > 0 && (
        <div className="relative mb-5 max-w-md">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar por turma, curso ou docente…"
            className="pl-10"
            aria-label="Pesquisar turmas"
          />
        </div>
      )}

      {data.length === 0 ? (
        <EmptyState
          icon={<Users size={22} />}
          title={user.role === 'student' ? 'Ainda não está inscrito em nenhuma turma' : 'Ainda não existem turmas'}
          description={
            user.role === 'student'
              ? 'Peça ao docente ou à administração da instituição para o inscrever numa turma. Assim que estiver inscrito, as actividades aparecerão aqui.'
              : 'Crie a primeira turma para começar a inscrever estudantes e publicar actividades.'
          }
          action={
            staff ? (
              <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
                Criar turma
              </Button>
            ) : undefined
          }
        />
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={<Search size={22} />}
          title="Nenhuma turma encontrada"
          description={`Não há turmas que correspondam a «${query}». Tente outro termo de pesquisa.`}
          action={
            <Button variant="secondary" onClick={() => setQuery('')}>
              Limpar pesquisa
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => (
            <Card key={room.id} className="flex flex-col p-5 transition hover:border-emerald-200 hover:shadow-md">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="blue">{room.courseCode}</Badge>
                <Badge tone="slate">{room.academicYear}</Badge>
                {room.semester && <Badge tone="slate">{room.semester}</Badge>}
                {room.enrolled && <Badge tone="emerald">Inscrito</Badge>}
              </div>
              <Link
                to={`/turmas/${room.id}`}
                className="mt-3 text-base font-bold leading-snug text-slate-900 transition hover:text-emerald-700"
              >
                {room.name}
              </Link>
              <p className="mt-0.5 text-sm font-medium text-slate-500">{room.courseName}</p>
              {room.description && <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-slate-500">{room.description}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <UserIcon size={13} aria-hidden="true" /> {room.teacherName}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users size={13} aria-hidden="true" /> {room.studentCount} {room.studentCount === 1 ? 'estudante' : 'estudantes'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ClipboardList size={13} aria-hidden="true" /> {room.activityCount} {room.activityCount === 1 ? 'actividade' : 'actividades'}
                </span>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <Link to={`/turmas/${room.id}`} className="text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                  Abrir turma
                </Link>
                {room.activityCount > 0 && (
                  <Link
                    to={`/actividades?classId=${room.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-800"
                  >
                    <BookOpen size={13} aria-hidden="true" /> Ver actividades
                  </Link>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {formOpen && mayCreate && (
        <ClassFormModal
          courses={coursesState.data ?? []}
          teachers={isAdmin ? teachers : undefined}
          onClose={() => setFormOpen(false)}
          onSaved={(saved) => setData((previous) => [saved, ...(previous ?? [])])}
        />
      )}
    </div>
  )
}

export default Classes
