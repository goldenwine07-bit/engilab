import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CircuitBoard,
  Clock,
  Cog,
  Cpu,
  ExternalLink,
  FileText,
  FlaskConical,
  GraduationCap,
  ListChecks,
  Play,
  Sigma,
  Target,
} from 'lucide-react'
import {
  AREA_MAP,
  LABS,
  MATERIAL_TYPE_LABELS,
  formatDate,
  getLab,
  type AreaId,
  type Material,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useApi } from '../lib/useApi'
import { AREA_THEME } from '../lib/areaTheme'
import { Badge, Card, Tabs } from '../components/ui'

const AREA_ICONS: Record<AreaId, typeof CircuitBoard> = {
  electronica: CircuitBoard,
  informatica: Cpu,
  mecanica: Cog,
}

type TabId = 'teoria' | 'objectivos' | 'formulas' | 'procedimento' | 'referencias' | 'materiais'

export function LabDetail() {
  const { labId } = useParams<{ labId: string }>()
  const { user } = useAuth()
  const lab = labId ? getLab(labId) : undefined
  const [tab, setTab] = useState<TabId>('teoria')

  const canLoadMaterials = Boolean(lab && user && user.institutionId && user.role !== 'superadmin')
  const materialsState = useApi<Material[]>(
    canLoadMaterials && lab ? `/api/materials?labId=${encodeURIComponent(lab.id)}` : null,
  )

  if (!lab) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <FlaskConical size={34} className="mx-auto text-slate-300" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-bold text-slate-900">Laboratório não encontrado</h1>
        <p className="mt-2 text-sm text-slate-500">O laboratório que procura não existe no catálogo do EngiLab.</p>
        <Link
          to="/laboratorios"
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <ArrowLeft size={16} /> Voltar aos laboratórios
        </Link>
      </div>
    )
  }

  const theme = AREA_THEME[lab.area]
  const area = AREA_MAP[lab.area]
  const AreaIcon = AREA_ICONS[lab.area]
  const related = LABS.filter((item) => item.area === lab.area && item.id !== lab.id)
  const materials = materialsState.data ?? []

  return (
    <div className="animate-fade-in">
      <Link
        to="/laboratorios"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-emerald-700"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Catálogo de laboratórios
      </Link>

      {/* Cabeçalho */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${theme.gradient}`} aria-hidden="true" />
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${theme.badge}`}>
                <AreaIcon size={13} aria-hidden="true" /> {area.shortLabel}
              </span>
              <Badge tone="slate">{lab.mode}</Badge>
              <Badge tone={lab.difficulty === 'Iniciante' ? 'emerald' : lab.difficulty === 'Intermédio' ? 'amber' : 'rose'}>
                {lab.difficulty}
              </Badge>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock size={13} aria-hidden="true" /> {lab.durationMinutes} min
              </span>
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{lab.title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 md:text-base">{lab.summary}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col">
            <Link
              to={`/laboratorios/${lab.id}/simulador`}
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white shadow-sm transition ${theme.button}`}
            >
              <Play size={17} aria-hidden="true" /> Abrir simulador
            </Link>
            <Link
              to={`/projectos`}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Os meus projectos
            </Link>
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Conteúdo principal */}
        <div className="min-w-0">
          <Tabs
            active={tab}
            onChange={(id) => setTab(id as TabId)}
            tabs={[
              { id: 'teoria', label: 'Teoria', icon: <BookOpen size={15} aria-hidden="true" /> },
              { id: 'objectivos', label: 'Objectivos', icon: <Target size={15} aria-hidden="true" /> },
              { id: 'formulas', label: 'Fórmulas', icon: <Sigma size={15} aria-hidden="true" /> },
              { id: 'procedimento', label: 'Procedimento', icon: <ListChecks size={15} aria-hidden="true" /> },
              { id: 'referencias', label: 'Referências', icon: <FileText size={15} aria-hidden="true" /> },
              {
                id: 'materiais',
                label: 'Materiais',
                icon: <GraduationCap size={15} aria-hidden="true" />,
                ...(canLoadMaterials ? { count: materials.length } : {}),
              },
            ]}
            className="mb-4"
          />

          <Card className="p-5 md:p-7">
            {tab === 'teoria' && (
              <div>
                <h2 className="text-lg font-bold text-slate-900">Fundamentos teóricos</h2>
                <div className="mt-4 space-y-4">
                  {lab.theory.map((paragraph, index) => (
                    <p key={index} className="text-sm leading-7 text-slate-600">
                      {paragraph}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {tab === 'objectivos' && (
              <div>
                <h2 className="text-lg font-bold text-slate-900">Objectivos de aprendizagem</h2>
                <p className="mt-1 text-sm text-slate-500">No final desta experiência deverá ser capaz de:</p>
                <ul className="mt-5 space-y-3">
                  {lab.objectives.map((objective, index) => (
                    <li key={index} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
                      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${theme.iconWrap}`}>
                        {index + 1}
                      </span>
                      <span className="text-sm leading-relaxed text-slate-700">{objective}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {tab === 'formulas' && (
              <div>
                <h2 className="text-lg font-bold text-slate-900">Fórmulas e relações</h2>
                <p className="mt-1 text-sm text-slate-500">Expressões utilizadas pelo modelo de simulação.</p>
                <div className="mt-5 space-y-3">
                  {lab.formulas.map((formula, index) => (
                    <div key={index} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <p className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-sm font-semibold text-slate-900">
                        {formula.expression}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{formula.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'procedimento' && (
              <div>
                <h2 className="text-lg font-bold text-slate-900">Procedimento experimental</h2>
                <ol className="mt-5 space-y-4">
                  {lab.procedure.map((step, index) => (
                    <li key={index} className="flex items-start gap-3.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                        {index + 1}
                      </span>
                      <p className="pt-0.5 text-sm leading-relaxed text-slate-700">{step}</p>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {tab === 'referencias' && (
              <div>
                <h2 className="text-lg font-bold text-slate-900">Referências bibliográficas</h2>
                <ul className="mt-4 space-y-3">
                  {lab.references.map((reference, index) => (
                    <li key={index} className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
                      <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${theme.dot}`} aria-hidden="true" />
                      {reference}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {tab === 'materiais' && (
              <div>
                <h2 className="text-lg font-bold text-slate-900">Materiais de estudo relacionados</h2>
                {!canLoadMaterials ? (
                  <p className="mt-3 text-sm text-slate-500">
                    Os materiais de estudo estão disponíveis para contas associadas a uma instituição.
                  </p>
                ) : materialsState.loading ? (
                  <p className="mt-3 text-sm text-slate-500">A carregar materiais…</p>
                ) : materialsState.error ? (
                  <p className="mt-3 text-sm text-rose-600">{materialsState.error}</p>
                ) : materials.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-sm text-slate-500">
                    Ainda não existem materiais associados a este laboratório na sua instituição.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {materials.map((material) => (
                      <li key={material.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={theme.badge.includes('emerald') ? 'emerald' : theme.badge.includes('blue') ? 'blue' : 'orange'}>
                            {MATERIAL_TYPE_LABELS[material.type]}
                          </Badge>
                          <span className="text-xs text-slate-400">{formatDate(material.createdAt)}</span>
                        </div>
                        <h3 className="mt-2 text-sm font-semibold text-slate-900">{material.title}</h3>
                        {material.description && <p className="mt-1 text-sm text-slate-600">{material.description}</p>}
                        {material.content && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">{material.content}</p>}
                        {material.url && (
                          <a
                            href={material.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                          >
                            Abrir recurso <ExternalLink size={14} aria-hidden="true" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* Barra lateral */}
        <aside className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Ficha do laboratório</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">Área</dt>
                <dd className="text-right font-medium text-slate-800">{area.shortLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Dificuldade</dt>
                <dd className="font-medium text-slate-800">{lab.difficulty}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Duração estimada</dt>
                <dd className="font-medium text-slate-800">{lab.durationMinutes} min</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Visualização</dt>
                <dd className="font-medium text-slate-800">{lab.mode}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Parâmetros</dt>
                <dd className="font-medium text-slate-800">{lab.parameters.length}</dd>
              </div>
            </dl>
            <Link
              to={`/laboratorios/${lab.id}/simulador`}
              className={`mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition ${theme.button}`}
            >
              <FlaskConical size={16} aria-hidden="true" /> Iniciar experiência
            </Link>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Outros laboratórios desta área</h2>
            <ul className="mt-3 space-y-2">
              {related.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/laboratorios/${item.id}`}
                    className="group flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 transition hover:border-slate-200 hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-slate-800 group-hover:text-slate-950">{item.title}</span>
                      <span className="mt-0.5 block text-xs text-slate-400">
                        {item.difficulty} · {item.durationMinutes} min
                      </span>
                    </span>
                    <ArrowRight size={15} className="shrink-0 text-slate-300 transition group-hover:text-slate-600" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  )
}

export default LabDetail
