import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FlaskConical, FolderKanban, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { formatDateTime, type ProjectSummary } from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  Tabs,
} from '../components/ui'
import { ProjectFormModal } from '../components/ProjectFormModal'

export function Projects() {
  const { user } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload, setData } = useApi<ProjectSummary[]>('/api/projects')
  const [tab, setTab] = useState<'mine' | 'shared'>('mine')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ProjectSummary | null>(null)
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  if (loading && !data) return <PageLoader label="A carregar projectos…" />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  if (!data || !user) return null

  const mine = data.filter((project) => project.ownerId === user.id)
  const shared = data.filter((project) => project.ownerId !== user.id)
  const visible = tab === 'mine' ? mine : shared

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await api<{ message: string }>(`/api/projects/${deleting.id}`, { method: 'DELETE' })
      setData((previous) => (previous ?? []).filter((project) => project.id !== deleting.id))
      toast.success('Projecto eliminado.')
      setDeleting(null)
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar o projecto.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  const upsert = (saved: ProjectSummary) => {
    setData((previous) => {
      const list = previous ?? []
      const exists = list.some((project) => project.id === saved.id)
      return exists ? list.map((project) => (project.id === saved.id ? { ...project, ...saved } : project)) : [saved, ...list]
    })
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Trabalho laboratorial"
        title="Projectos"
        subtitle="Organize as suas experiências dos laboratórios em projectos. Cada experiência guarda os parâmetros usados, os resultados calculados e as suas notas."
        actions={
          <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
            Novo projecto
          </Button>
        }
      />

      <Tabs
        className="mb-5"
        active={tab}
        onChange={(id) => setTab(id as 'mine' | 'shared')}
        tabs={[
          { id: 'mine', label: 'Os meus projectos', count: mine.length },
          { id: 'shared', label: 'Partilhados comigo', count: shared.length },
        ]}
      />

      {visible.length === 0 ? (
        <EmptyState
          icon={<FolderKanban size={22} />}
          title={tab === 'mine' ? 'Ainda não tem projectos' : 'Sem projectos partilhados'}
          description={
            tab === 'mine'
              ? 'Crie o primeiro projecto para começar a guardar experiências dos simuladores.'
              : 'Quando docentes ou colegas partilharem projectos consigo, estes aparecerão aqui.'
          }
          action={
            tab === 'mine' ? (
              <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
                Criar projecto
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((project) => {
            const owner = project.ownerId === user.id
            return (
              <Card key={project.id} className="flex flex-col p-5 transition hover:border-emerald-200 hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    to={`/projectos/${project.id}`}
                    className="min-w-0 text-base font-bold leading-snug text-slate-900 transition hover:text-emerald-700"
                  >
                    {project.title}
                  </Link>
                  {project.isShared && (
                    <Badge tone="cyan" className="shrink-0">
                      <Users size={11} aria-hidden="true" /> Partilhado
                    </Badge>
                  )}
                </div>
                <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-500">
                  {project.description || 'Sem descrição.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 font-semibold text-slate-700">
                    <FlaskConical size={12} aria-hidden="true" /> {project.experimentCount}{' '}
                    {project.experimentCount === 1 ? 'experiência' : 'experiências'}
                  </span>
                  <span>{owner ? 'Actualizado' : `Por ${project.ownerName}`} · {formatDateTime(project.updatedAt)}</span>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <Link
                    to={`/projectos/${project.id}`}
                    className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    Abrir projecto
                  </Link>
                  {owner && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(project)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        aria-label={`Editar projecto ${project.title}`}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(project)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Eliminar projecto ${project.title}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {formOpen && (
        <ProjectFormModal
          onClose={() => setFormOpen(false)}
          onSaved={(saved) => {
            upsert(saved)
            setTab('mine')
          }}
        />
      )}
      {editing && (
        <ProjectFormModal
          project={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => upsert(saved)}
        />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Eliminar projecto"
        description={
          <>
            Tem a certeza de que pretende eliminar <strong>{deleting?.title}</strong>? As experiências associadas serão
            também eliminadas. Esta acção não pode ser revertida.
          </>
        }
        confirmLabel="Eliminar projecto"
        loading={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}

export default Projects
