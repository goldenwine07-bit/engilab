import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  FlaskConical,
  FolderKanban,
  Pencil,
  Play,
  Trash2,
  User as UserIcon,
  Users,
} from 'lucide-react'
import {
  AREA_MAP,
  formatDate,
  formatDateTime,
  formatNumber,
  getLab,
  type ExperimentRecord,
  type ParamValues,
  type ProjectDetail as ProjectDetailType,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import { AREA_THEME } from '../lib/areaTheme'
import {
  Alert,
  Badge,
  BackLink,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageLoader,
} from '../components/ui'
import { ProjectFormModal } from '../components/ProjectFormModal'

function formatParameters(labId: string, parameters: ParamValues): string {
  const lab = getLab(labId)
  const entries = Object.entries(parameters)
  return entries
    .map(([key, value]) => {
      const spec = lab?.parameters.find((item) => item.key === key)
      const label = spec?.label ?? key
      const text = typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : typeof value === 'number' ? formatNumber(value, 4) : String(value)
      const unit = spec && spec.kind === 'number' && spec.unit ? ` ${spec.unit}` : ''
      return `${label}: ${text}${unit}`
    })
    .join(' · ')
}

function ExperimentCard({
  experiment,
  canDelete,
  onDelete,
}: {
  experiment: ExperimentRecord
  canDelete: boolean
  onDelete: (experiment: ExperimentRecord) => void
}) {
  const lab = getLab(experiment.labId)
  const theme = lab ? AREA_THEME[lab.area] : AREA_THEME.electronica
  const areaLabel = lab ? AREA_MAP[lab.area].shortLabel : experiment.labId

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={lab?.area === 'informatica' ? 'blue' : lab?.area === 'mecanica' ? 'orange' : 'emerald'}>{areaLabel}</Badge>
            <span className="text-xs text-slate-400">{formatDateTime(experiment.createdAt)}</span>
            {experiment.userName && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <UserIcon size={12} aria-hidden="true" /> {experiment.userName}
              </span>
            )}
          </div>
          <h3 className="mt-2 text-base font-bold text-slate-900">{experiment.title}</h3>
          <p className="mt-0.5 text-sm text-slate-500">{lab?.title ?? experiment.labId}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {lab && (
            <Link
              to={`/laboratorios/${lab.id}/simulador`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Play size={13} aria-hidden="true" /> Simulador
            </Link>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(experiment)}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              aria-label={`Eliminar experiência ${experiment.title}`}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {experiment.summary.length > 0 && (
        <dl className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {experiment.summary.map((item, index) => (
            <div
              key={`${item.label}-${index}`}
              className={`rounded-xl border px-3 py-2 ${
                item.highlight ? `${theme.soft} ${theme.border}` : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{item.label}</dt>
              <dd className={`mt-0.5 text-sm font-bold ${item.highlight ? theme.text : 'text-slate-800'}`}>
                {item.value}
                {item.unit && <span className="ml-1 text-xs font-semibold text-slate-500">{item.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {experiment.notes && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Notas</p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{experiment.notes}</p>
        </div>
      )}

      {Object.keys(experiment.parameters).length > 0 && (
        <details className="group mt-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600 transition hover:text-slate-900">
            Parâmetros utilizados
          </summary>
          <p className="mt-2 break-words text-xs leading-relaxed text-slate-600">
            {formatParameters(experiment.labId, experiment.parameters)}
          </p>
        </details>
      )}
    </Card>
  )
}

export function ProjectDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload, setData } = useApi<ProjectDetailType>(id ? `/api/projects/${id}` : null)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false)
  const [deletingProject, setDeletingProject] = useState(false)
  const [experimentToDelete, setExperimentToDelete] = useState<ExperimentRecord | null>(null)
  const [deletingExperiment, setDeletingExperiment] = useState(false)

  if (loading && !data) return <PageLoader label="A carregar projecto…" />
  if (error && !data) {
    return (
      <div className="space-y-4">
        <BackLink to="/projectos">
          <ArrowLeft size={15} /> Voltar aos projectos
        </BackLink>
        <ErrorState message={error} onRetry={reload} />
      </div>
    )
  }
  if (!data || !user) return null

  const isOwner = data.ownerId === user.id
  const labTitles = new Set(data.experiments.map((experiment) => experiment.labId))

  const confirmDeleteProject = async () => {
    setDeletingProject(true)
    try {
      await api<{ message: string }>(`/api/projects/${data.id}`, { method: 'DELETE' })
      toast.success('Projecto eliminado.')
      navigate('/projectos')
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar o projecto.'))
      setDeletingProject(false)
    }
  }

  const confirmDeleteExperiment = async () => {
    if (!experimentToDelete) return
    setDeletingExperiment(true)
    try {
      await api<{ message: string }>(`/api/experiments/${experimentToDelete.id}`, { method: 'DELETE' })
      setData((previous) =>
        previous
          ? {
              ...previous,
              experiments: previous.experiments.filter((experiment) => experiment.id !== experimentToDelete.id),
              experimentCount: Math.max(0, previous.experimentCount - 1),
            }
          : previous,
      )
      toast.success('Experiência eliminada.')
      setExperimentToDelete(null)
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar a experiência.'))
    } finally {
      setDeletingExperiment(false)
    }
  }

  return (
    <div className="animate-fade-in">
      <BackLink to="/projectos">
        <ArrowLeft size={15} /> Voltar aos projectos
      </BackLink>

      <div className="mt-4 mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone="violet">
              <FolderKanban size={12} aria-hidden="true" /> Projecto
            </Badge>
            {data.isShared && (
              <Badge tone="cyan">
                <Users size={12} aria-hidden="true" /> Partilhado com a instituição
              </Badge>
            )}
            {!isOwner && <Badge tone="slate">Somente leitura</Badge>}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{data.title}</h1>
          {data.description ? (
            <p className="mt-2 max-w-3xl whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{data.description}</p>
          ) : (
            <p className="mt-2 text-sm italic text-slate-400">Sem descrição.</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <UserIcon size={13} aria-hidden="true" /> {data.ownerName}
              {isOwner && ' (você)'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar size={13} aria-hidden="true" /> Criado em {formatDate(data.createdAt)}
            </span>
            <span>Actualizado em {formatDateTime(data.updatedAt)}</span>
          </div>
        </div>
        {isOwner && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(true)} icon={<Pencil size={15} />}>
              Editar
            </Button>
            <Button variant="dangerSoft" onClick={() => setDeleteProjectOpen(true)} icon={<Trash2 size={15} />}>
              Eliminar
            </Button>
          </div>
        )}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
          <FlaskConical size={14} aria-hidden="true" /> {data.experiments.length}{' '}
          {data.experiments.length === 1 ? 'experiência' : 'experiências'}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
          {labTitles.size} {labTitles.size === 1 ? 'laboratório' : 'laboratórios'} utilizados
        </span>
        {isOwner && (
          <Link
            to="/laboratorios"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <Play size={13} aria-hidden="true" /> Nova experiência num laboratório
          </Link>
        )}
      </div>

      {!isOwner && data.isShared && (
        <Alert tone="info" className="mb-5">
          Este projecto foi partilhado por {data.ownerName}. Pode consultar as experiências e abrir os simuladores, mas
          apenas o autor pode editar ou eliminar o projecto e as suas experiências.
        </Alert>
      )}

      {data.experiments.length === 0 ? (
        <EmptyState
          icon={<FlaskConical size={22} />}
          title="Ainda não há experiências neste projecto"
          description={
            isOwner
              ? 'Abra um simulador, ajuste os parâmetros e use «Guardar experiência» para registar os resultados neste projecto.'
              : 'O autor ainda não guardou experiências neste projecto.'
          }
          action={
            isOwner ? (
              <Link
                to="/laboratorios"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                <FlaskConical size={16} aria-hidden="true" /> Explorar laboratórios
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {data.experiments.map((experiment) => (
            <ExperimentCard
              key={experiment.id}
              experiment={experiment}
              canDelete={experiment.userId === user.id}
              onDelete={setExperimentToDelete}
            />
          ))}
        </div>
      )}

      {editOpen && (
        <ProjectFormModal
          project={data}
          onClose={() => setEditOpen(false)}
          onSaved={(saved) => {
            setData((previous) => (previous ? { ...previous, ...saved } : previous))
          }}
        />
      )}

      <ConfirmDialog
        open={deleteProjectOpen}
        title="Eliminar projecto"
        description={
          <>
            Tem a certeza de que pretende eliminar <strong>{data.title}</strong>? As {data.experiments.length}{' '}
            experiências associadas serão também eliminadas. Esta acção não pode ser revertida.
          </>
        }
        confirmLabel="Eliminar projecto"
        loading={deletingProject}
        onConfirm={() => void confirmDeleteProject()}
        onClose={() => setDeleteProjectOpen(false)}
      />
      <ConfirmDialog
        open={Boolean(experimentToDelete)}
        title="Eliminar experiência"
        description={
          <>
            Eliminar a experiência <strong>{experimentToDelete?.title}</strong>? Esta acção não pode ser revertida.
          </>
        }
        confirmLabel="Eliminar experiência"
        loading={deletingExperiment}
        onConfirm={() => void confirmDeleteExperiment()}
        onClose={() => setExperimentToDelete(null)}
      />
    </div>
  )
}

export default ProjectDetail
