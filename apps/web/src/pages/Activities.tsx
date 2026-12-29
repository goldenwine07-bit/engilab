import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Archive,
  ClipboardList,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import {
  ACTIVITY_STATUS_LABELS,
  isStaff,
  type Activity,
  type ActivityDetail,
  type ActivityStatus,
  type ClassRoom,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, buildQuery, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  PageLoader,
  Select,
  Tabs,
} from '../components/ui'
import { ActivityCard } from '../components/ActivityCard'
import { ActivityFormModal } from '../components/ActivityFormModal'

export function Activities() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const classId = searchParams.get('classId') ?? ''
  const newRequested = searchParams.get('nova') === '1'
  const initialStatus = searchParams.get('status') ?? 'all'

  const [status, setStatus] = useState(initialStatus)
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [submittedQuery, setSubmittedQuery] = useState(searchParams.get('q') ?? '')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Activity | null>(null)
  const [deleting, setDeleting] = useState<Activity | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const staff = user ? isStaff(user.role) : false
  const isStudent = user?.role === 'student'

  const listPath = `/api/activities${buildQuery({
    status: staff && status !== 'all' ? status : undefined,
    q: submittedQuery || undefined,
    classId: classId || undefined,
  })}`
  const { data, loading, error, reload, setData } = useApi<Activity[]>(listPath)
  const classesState = useApi<ClassRoom[]>(staff ? '/api/classes' : null)

  const clearNewParam = () => {
    if (!searchParams.has('nova')) return
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('nova')
        return next
      },
      { replace: true },
    )
  }

  const setClassFilter = (value: string) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value) next.set('classId', value)
        else next.delete('classId')
        return next
      },
      { replace: true },
    )
  }

  const showNewForm = staff && (formOpen || newRequested)
  const closeNewForm = () => {
    setFormOpen(false)
    clearNewParam()
  }

  if (loading && !data) return <PageLoader label="A carregar actividades…" />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  if (!data || !user) return null

  const classes = classesState.data ?? []
  const selectedClass = classId ? classes.find((room) => room.id === classId) : undefined
  const canCreate = staff && (classesState.loading || classes.length > 0)

  const statusTabs = staff
    ? [
        { id: 'all', label: 'Todas' },
        { id: 'published', label: ACTIVITY_STATUS_LABELS.published },
        { id: 'draft', label: ACTIVITY_STATUS_LABELS.draft },
        { id: 'closed', label: ACTIVITY_STATUS_LABELS.closed },
      ]
    : [
        { id: 'all', label: 'Todas' },
        { id: 'published', label: ACTIVITY_STATUS_LABELS.published },
        { id: 'closed', label: ACTIVITY_STATUS_LABELS.closed },
      ]

  const upsert = (saved: Activity) => {
    setData((previous) => {
      const list = previous ?? []
      const exists = list.some((item) => item.id === saved.id)
      if (!exists) {
        if (staff && status !== 'all' && saved.status !== status) return list
        return [saved, ...list]
      }
      if (staff && status !== 'all' && saved.status !== status) {
        return list.filter((item) => item.id !== saved.id)
      }
      return list.map((item) => (item.id === saved.id ? { ...item, ...saved } : item))
    })
  }

  const changeStatus = async (activity: Activity, next: ActivityStatus) => {
    setBusyId(activity.id)
    try {
      const saved = await api<ActivityDetail>(`/api/activities/${activity.id}`, {
        method: 'PATCH',
        body: { status: next },
      })
      upsert(saved)
      toast.success(
        next === 'published'
          ? 'Actividade publicada. Os estudantes da turma foram notificados.'
          : next === 'closed'
            ? 'Actividade encerrada.'
            : 'Actividade movida para rascunho.',
      )
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível alterar o estado da actividade.'))
    } finally {
      setBusyId(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await api<{ message: string }>(`/api/activities/${deleting.id}`, { method: 'DELETE' })
      setData((previous) => (previous ?? []).filter((item) => item.id !== deleting.id))
      toast.success('Actividade eliminada.')
      setDeleting(null)
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar a actividade.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  const hasFilters = Boolean(submittedQuery || classId || (staff && status !== 'all'))

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Trabalho académico"
        title="Actividades"
        subtitle={
          isStudent
            ? 'Actividades publicadas nas suas turmas. Consulte os prazos, submeta o seu trabalho e acompanhe as avaliações.'
            : 'Crie, publique e avalie actividades das suas turmas, opcionalmente associadas a um laboratório do EngiLab.'
        }
        actions={
          staff ? (
            <Button
              onClick={() => setFormOpen(true)}
              icon={<Plus size={16} />}
              disabled={!canCreate}
              title={!canCreate ? 'Crie primeiro uma turma para poder publicar actividades.' : undefined}
            >
              Nova actividade
            </Button>
          ) : undefined
        }
      />

      {staff && !classesState.loading && classes.length === 0 && (
        <Alert tone="info" className="mb-5">
          Ainda não tem turmas disponíveis. Crie uma turma na área «Turmas» para começar a publicar actividades.
        </Alert>
      )}

      {selectedClass && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
            Turma: {selectedClass.name}
            <button
              type="button"
              onClick={() => setClassFilter('')}
              className="ml-1 rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Remover filtro de turma"
            >
              <X size={13} />
            </button>
          </span>
        </div>
      )}

      <div className="mb-5 flex flex-col gap-3">
        <Tabs
          tabs={statusTabs}
          active={status}
          onChange={setStatus}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setSubmittedQuery(query.trim())
            }}
            className="flex flex-1 gap-2"
          >
            <div className="relative flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Pesquisar por título, descrição ou turma…"
                className="pl-10"
                aria-label="Pesquisar actividades"
              />
            </div>
            <Button type="submit" variant="secondary" icon={<Search size={15} />}>
              Pesquisar
            </Button>
          </form>
          {staff && classes.length > 0 && (
            <Select
              value={classId}
              onChange={(event) => setClassFilter(event.target.value)}
              className="sm:w-64"
              aria-label="Filtrar por turma"
            >
              <option value="">Todas as turmas</option>
              {classes.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={22} />}
          title={
            hasFilters
              ? 'Nenhuma actividade encontrada'
              : isStudent
                ? 'Sem actividades por agora'
                : 'Ainda não criou actividades'
          }
          description={
            hasFilters
              ? 'Não há actividades que correspondam aos filtros seleccionados. Experimente outro estado, turma ou termo de pesquisa.'
              : isStudent
                ? 'Quando os seus docentes publicarem actividades nas turmas em que está inscrito, estas aparecerão aqui.'
                : 'Crie a primeira actividade para uma das suas turmas. Pode associá-la a um laboratório e definir prazo e nota máxima.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSubmittedQuery('')
                  setQuery('')
                  setStatus('all')
                  setSearchParams({}, { replace: true })
                }}
              >
                Limpar filtros
              </Button>
            ) : staff && canCreate ? (
              <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
                Nova actividade
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {data.map((activity) => (
            <ActivityCard
              key={activity.id}
              activity={activity}
              role={user.role}
              actions={
                staff ? (
                  <div className="flex items-center gap-1">
                    {activity.status === 'draft' && (
                      <button
                        type="button"
                        disabled={busyId === activity.id}
                        onClick={() => void changeStatus(activity, 'published')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        aria-label={`Publicar actividade ${activity.title}`}
                      >
                        <Send size={13} aria-hidden="true" /> Publicar
                      </button>
                    )}
                    {activity.status === 'published' && (
                      <button
                        type="button"
                        disabled={busyId === activity.id}
                        onClick={() => void changeStatus(activity, 'closed')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                        aria-label={`Encerrar actividade ${activity.title}`}
                      >
                        <Archive size={13} aria-hidden="true" /> Encerrar
                      </button>
                    )}
                    {activity.status === 'closed' && (
                      <button
                        type="button"
                        disabled={busyId === activity.id}
                        onClick={() => void changeStatus(activity, 'published')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                        aria-label={`Reabrir actividade ${activity.title}`}
                      >
                        <Send size={13} aria-hidden="true" /> Reabrir
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditing(activity)}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      aria-label={`Editar actividade ${activity.title}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(activity)}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Eliminar actividade ${activity.title}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ) : undefined
              }
            />
          ))}
        </div>
      )}

      {showNewForm && (
        <ActivityFormModal
          classes={classes}
          defaultClassId={classId || undefined}
          onClose={closeNewForm}
          onSaved={(saved) => {
            upsert(saved)
            if (saved.status !== 'draft' && classId && saved.classId !== classId) setClassFilter('')
          }}
        />
      )}
      {editing && (
        <ActivityFormModal
          activity={editing}
          classes={classes}
          onClose={() => setEditing(null)}
          onSaved={(saved) => upsert(saved)}
        />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Eliminar actividade"
        description={
          <>
            Tem a certeza de que pretende eliminar <strong>{deleting?.title}</strong>? Todas as submissões e avaliações
            associadas serão também eliminadas. Esta acção não pode ser revertida.
          </>
        }
        confirmLabel="Eliminar actividade"
        loading={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}

export default Activities
