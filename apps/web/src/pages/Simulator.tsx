import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, FlaskConical, Save } from 'lucide-react'
import {
  AREA_MAP,
  defaultParams,
  formatDate,
  formatDateTime,
  getLab,
  type ExperimentRecord,
  type LabMetadata,
  type ParamValue,
  type ParamValues,
  type ProjectSummary,
  type SummaryItem,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import { AREA_THEME } from '../lib/areaTheme'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageLoader, Select, Textarea } from '../components/ui'
import { LabControls } from '../labs/LabControls'
import { LabVisualization } from '../labs/LabVisualization'
import { computeLab, summarizeLab } from '../labs/compute'

function SummaryGrid({ items }: { items: SummaryItem[] }) {
  if (items.length === 0) return null
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item, index) => (
        <div
          key={`${item.label}-${index}`}
          className={`rounded-2xl border p-4 shadow-sm ${
            item.highlight
              ? 'border-slate-900 bg-slate-950 text-white shadow-slate-900/10'
              : 'border-slate-200 bg-white'
          }`}
        >
          <p className={`text-[11px] font-semibold uppercase tracking-wide ${item.highlight ? 'text-slate-300' : 'text-slate-500'}`}>
            {item.label}
          </p>
          <p className={`mt-1 break-words text-lg font-bold tracking-tight ${item.highlight ? 'text-emerald-300' : 'text-slate-900'}`}>
            {item.value}
            {item.unit && (
              <span className={`ml-1 text-xs font-semibold ${item.highlight ? 'text-slate-300' : 'text-slate-500'}`}>
                {item.unit}
              </span>
            )}
          </p>
        </div>
      ))}
    </div>
  )
}

function SimulatorWorkspace({ lab }: { lab: LabMetadata }) {
  const { user } = useAuth()
  const toast = useToast()
  const theme = AREA_THEME[lab.area]
  const area = AREA_MAP[lab.area]

  const [values, setValues] = useState<ParamValues>(() => defaultParams(lab.parameters))
  const [saveOpen, setSaveOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [projectId, setProjectId] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const computation = useMemo(() => {
    try {
      const result = computeLab(lab.id, values)
      return { ok: true as const, result, summary: summarizeLab(lab.id, result) }
    } catch (error) {
      return {
        ok: false as const,
        error: errorMessage(error, 'Não foi possível calcular a simulação com os parâmetros indicados.'),
      }
    }
  }, [lab.id, values])

  const experimentsState = useApi<ExperimentRecord[]>(
    user && user.institutionId ? `/api/experiments?labId=${encodeURIComponent(lab.id)}&limit=5` : null,
  )
  const projectsState = useApi<ProjectSummary[]>(saveOpen ? '/api/projects' : null)
  const ownProjects = (projectsState.data ?? []).filter((project) => project.ownerId === user?.id)

  const handleChange = (key: string, value: ParamValue) => {
    setValues((previous) => ({ ...previous, [key]: value }))
  }

  const resetValues = () => {
    setValues(defaultParams(lab.parameters))
  }

  const openSave = () => {
    setTitle(`${lab.title} — ${formatDate(new Date().toISOString())}`)
    setNotes('')
    setProjectId('')
    setSaveError(null)
    setSaveOpen(true)
  }

  const submitSave = async () => {
    if (!computation.ok) return
    const trimmed = title.trim()
    if (trimmed.length < 2) {
      setSaveError('Indique um título com pelo menos 2 caracteres.')
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      await api<ExperimentRecord>('/api/experiments', {
        method: 'POST',
        body: {
          projectId: projectId || null,
          labId: lab.id,
          title: trimmed,
          parameters: values,
          results: computation.result,
          summary: computation.summary,
          notes: notes.trim(),
        },
      })
      setSaveOpen(false)
      toast.success(
        projectId ? 'Experiência guardada no projecto seleccionado.' : 'Experiência guardada. Pode associá-la a um projecto mais tarde.',
      )
      experimentsState.reload()
    } catch (error) {
      setSaveError(errorMessage(error, 'Não foi possível guardar a experiência.'))
    } finally {
      setSaving(false)
    }
  }

  const canSave = Boolean(user && user.institutionId && user.role !== 'superadmin')

  return (
    <div className="animate-fade-in">
      <Link
        to={`/laboratorios/${lab.id}`}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-emerald-700"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Voltar ao laboratório
      </Link>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone={lab.area === 'electronica' ? 'emerald' : lab.area === 'informatica' ? 'blue' : 'orange'}>
              {area.label}
            </Badge>
            <Badge tone="slate">Simulador {lab.mode}</Badge>
            <Badge tone="slate">{lab.difficulty}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{lab.title}</h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-500">{lab.summary}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            to={`/laboratorios/${lab.id}`}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <BookOpen size={16} aria-hidden="true" /> Teoria e procedimento
          </Link>
          {canSave && (
            <Button onClick={openSave} disabled={!computation.ok} icon={<Save size={16} />}>
              Guardar experiência
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Card className={`p-5 ${theme.border}`}>
            <div className="mb-4 flex items-center gap-2">
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${theme.iconWrap}`}>
                <FlaskConical size={16} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Parâmetros de entrada</h2>
                <p className="text-xs text-slate-500">Os resultados actualizam-se automaticamente.</p>
              </div>
            </div>
            <LabControls parameters={lab.parameters} values={values} onChange={handleChange} onReset={resetValues} />
          </Card>

          {canSave && (
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">Experiências neste laboratório</h2>
                <Badge tone="slate">{experimentsState.data?.length ?? 0}</Badge>
              </div>
              {experimentsState.loading && !experimentsState.data ? (
                <p className="mt-3 text-xs text-slate-500">A carregar…</p>
              ) : (experimentsState.data ?? []).length === 0 ? (
                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  Ainda não guardou experiências neste laboratório. Use o botão «Guardar experiência» para registar os
                  parâmetros e os resultados obtidos.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {(experimentsState.data ?? []).map((experiment) => (
                    <li key={experiment.id} className="py-2.5">
                      <p className="truncate text-sm font-semibold text-slate-800">{experiment.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatDateTime(experiment.createdAt)}
                        {experiment.projectTitle ? ` · ${experiment.projectTitle}` : ' · sem projecto'}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          {!computation.ok ? (
            <Alert tone="error" title="Parâmetros inválidos">
              {computation.error}
            </Alert>
          ) : (
            <>
              <SummaryGrid items={computation.summary} />
              <LabVisualization labId={lab.id} result={computation.result} values={values} />
              {!canSave && (
                <Alert tone="info">
                  A conta de superadministrador não está associada a uma instituição, pelo que não pode guardar experiências.
                </Alert>
              )}
            </>
          )}
        </div>
      </div>

      <Modal
        open={saveOpen}
        onClose={() => {
          if (!saving) setSaveOpen(false)
        }}
        title="Guardar experiência"
        description="Registe os parâmetros e os resultados desta simulação num projecto próprio."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSaveOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={() => void submitSave()} loading={saving} icon={<Save size={16} />}>
              Guardar experiência
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {saveError && <Alert tone="error">{saveError}</Alert>}
          <Field label="Título da experiência" htmlFor="exp-title" required>
            <Input
              id="exp-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={160}
              placeholder="Ex.: Ensaio com R1 = 220 Ω"
            />
          </Field>
          <Field
            label="Projecto"
            htmlFor="exp-project"
            hint="Só pode guardar experiências em projectos próprios. Pode guardar sem projecto e associá-lo mais tarde."
          >
            <Select
              id="exp-project"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              disabled={projectsState.loading}
            >
              <option value="">Sem projecto associado</option>
              {ownProjects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </Select>
          </Field>
          {projectsState.error && <Alert tone="warning">{projectsState.error}</Alert>}
          {!projectsState.loading && ownProjects.length === 0 && !projectsState.error && (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
              Ainda não tem projectos próprios. Crie um na página{' '}
              <Link to="/projectos" className="font-semibold text-emerald-700 hover:underline">
                Projectos
              </Link>{' '}
              para organizar as suas experiências.
            </p>
          )}
          <Field label="Notas e observações" htmlFor="exp-notes">
            <Textarea
              id="exp-notes"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={4000}
              placeholder="Observações, conclusões ou comparações com valores teóricos…"
            />
          </Field>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <p>
              <strong className="font-semibold text-slate-800">Laboratório:</strong> {lab.title}
            </p>
            <p className="mt-1">
              <strong className="font-semibold text-slate-800">Parâmetros:</strong>{' '}
              {lab.parameters
                .map((spec) => {
                  const raw = values[spec.key] ?? spec.defaultValue
                  const text = typeof raw === 'boolean' ? (raw ? 'Sim' : 'Não') : String(raw)
                  const unit = spec.kind === 'number' && spec.unit ? ` ${spec.unit}` : ''
                  return `${spec.label} = ${text}${unit}`
                })
                .join(' · ')}
            </p>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export function Simulator() {
  const { labId } = useParams<{ labId: string }>()
  const lab = labId ? getLab(labId) : undefined

  if (!lab) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <FlaskConical size={34} className="mx-auto text-slate-300" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-bold text-slate-900">Simulador não encontrado</h1>
        <p className="mt-2 text-sm text-slate-500">O laboratório indicado não existe no catálogo do EngiLab.</p>
        <Link
          to="/laboratorios"
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <ArrowLeft size={16} /> Ver laboratórios
        </Link>
      </div>
    )
  }

  return <SimulatorWorkspace key={lab.id} lab={lab} />
}

export function SimulatorFallback() {
  return <PageLoader label="A preparar o simulador…" />
}

export default Simulator
