import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BookOpen,
  ClipboardList,
  FlaskConical,
  FolderKanban,
  Search,
  SearchX,
} from 'lucide-react'
import {
  AREA_MAP,
  formatDate,
  type SearchResults,
} from '@engilab/shared'
import { useApi } from '../lib/useApi'
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Skeleton,
} from '../components/ui'
import { AREA_THEME } from '../lib/areaTheme'

function ResultSection({
  title,
  icon,
  count,
  children,
}: {
  title: string
  icon: ReactNode
  count: number
  children: ReactNode
}) {
  if (count === 0) return null
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">{icon}</span>
        <h2 className="text-base font-bold text-slate-900">{title}</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{count}</span>
      </div>
      {children}
    </section>
  )
}

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const q = (searchParams.get('q') ?? '').trim()
  const [input, setInput] = useState(q)
  const { data, loading, error, reload } = useApi<SearchResults>(
    q ? `/api/search?q=${encodeURIComponent(q)}` : null,
  )

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = input.trim()
    if (!trimmed) return
    setSearchParams({ q: trimmed })
  }

  const total = data ? data.labs.length + data.materials.length + data.activities.length + data.projects.length : 0

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Pesquisa global"
        title={q ? `Resultados para «${q}»` : 'Pesquisar na plataforma'}
        subtitle="Encontre laboratórios, materiais de estudo, actividades e projectos da sua instituição."
      />

      <Card className="mb-6 p-4">
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row" role="search">
          <div className="relative flex-1">
            <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ex.: resistências, subnetting, viga, relatório…"
              className="pl-10"
              aria-label="Termo de pesquisa"
              autoFocus={!q}
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Search size={16} aria-hidden="true" /> Pesquisar
          </button>
        </form>
      </Card>

      {!q ? (
        <EmptyState
          icon={<Search size={22} />}
          title="O que procura?"
          description="Introduza um termo para pesquisar em laboratórios, materiais, actividades e projectos. Por exemplo: «Ohm», «RC», «ordenação», «massa-mola» ou «relatório»."
        />
      ) : loading && !data ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data && total === 0 ? (
        <EmptyState
          icon={<SearchX size={22} />}
          title="Sem resultados"
          description={`Não encontrámos laboratórios, materiais, actividades ou projectos para «${q}». Experimente termos mais gerais ou verifique a ortografia.`}
        />
      ) : data ? (
        <div className="space-y-8">
          {data.labs.length > 0 && (
            <ResultSection title="Laboratórios" icon={<FlaskConical size={16} />} count={data.labs.length}>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {data.labs.map((lab) => {
                  const theme = AREA_THEME[lab.area]
                  return (
                    <Card key={lab.id} className={`flex flex-col p-5 transition hover:shadow-md ${theme.border}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={lab.area === 'electronica' ? 'emerald' : lab.area === 'informatica' ? 'blue' : 'orange'}>
                          {AREA_MAP[lab.area].shortLabel}
                        </Badge>
                        <Badge tone="slate">{lab.difficulty}</Badge>
                      </div>
                      <Link
                        to={`/laboratorios/${lab.id}`}
                        className="mt-2 text-base font-bold leading-snug text-slate-900 transition hover:text-emerald-700"
                      >
                        {lab.title}
                      </Link>
                      <p className="mt-1 line-clamp-2 flex-1 text-sm leading-relaxed text-slate-500">{lab.summary}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Link
                          to={`/laboratorios/${lab.id}/simulador`}
                          className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                        >
                          Abrir simulador
                        </Link>
                        <span className="text-slate-300">·</span>
                        <Link
                          to={`/laboratorios/${lab.id}`}
                          className="text-sm font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Teoria
                        </Link>
                      </div>
                    </Card>
                  )
                })}
              </div>
            </ResultSection>
          )}

          {data.activities.length > 0 && (
            <ResultSection title="Actividades" icon={<ClipboardList size={16} />} count={data.activities.length}>
              <div className="space-y-3">
                {data.activities.map((activity) => (
                  <Card key={activity.id} className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          to={`/actividades/${activity.id}`}
                          className="text-sm font-bold text-slate-900 transition hover:text-emerald-700"
                        >
                          {activity.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {activity.className}
                          {activity.courseName ? ` · ${activity.courseName}` : ''} · {formatDate(activity.createdAt)}
                        </p>
                      </div>
                      <Link
                        to={`/actividades/${activity.id}`}
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        Abrir actividade
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>
            </ResultSection>
          )}

          {data.materials.length > 0 && (
            <ResultSection title="Materiais de estudo" icon={<BookOpen size={16} />} count={data.materials.length}>
              <div className="grid gap-3 md:grid-cols-2">
                {data.materials.map((material) => (
                  <Card key={material.id} className="p-4">
                    <p className="text-sm font-bold text-slate-900">{material.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-500">
                      {material.description || material.content || 'Sem descrição.'}
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      {material.authorName} · {formatDate(material.createdAt)}
                    </p>
                    <Link
                      to={`/materiais?q=${encodeURIComponent(material.title)}`}
                      className="mt-2 inline-flex text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      Ver na biblioteca
                    </Link>
                  </Card>
                ))}
              </div>
            </ResultSection>
          )}

          {data.projects.length > 0 && (
            <ResultSection title="Projectos" icon={<FolderKanban size={16} />} count={data.projects.length}>
              <div className="grid gap-3 md:grid-cols-2">
                {data.projects.map((project) => (
                  <Card key={project.id} className="p-4">
                    <Link
                      to={`/projectos/${project.id}`}
                      className="text-sm font-bold text-slate-900 transition hover:text-emerald-700"
                    >
                      {project.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-500">
                      {project.description || 'Sem descrição.'}
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      {project.ownerName} · {project.experimentCount}{' '}
                      {project.experimentCount === 1 ? 'experiência' : 'experiências'}
                    </p>
                  </Card>
                ))}
              </div>
            </ResultSection>
          )}
        </div>
      ) : null}
    </div>
  )
}

export default SearchPage
