import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  CircuitBoard,
  Clock,
  Cog,
  Cpu,
  FlaskConical,
  Play,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import {
  AREAS,
  AREA_MAP,
  LABS,
  LAB_DIFFICULTIES,
  type AreaId,
  type Difficulty,
  searchLabs,
} from '@engilab/shared'
import { AREA_THEME, areaTheme } from '../lib/areaTheme'
import { Badge, Button, PageHeader, inputClass } from '../components/ui'

const AREA_ICONS: Record<AreaId, typeof CircuitBoard> = {
  electronica: CircuitBoard,
  informatica: Cpu,
  mecanica: Cog,
}

const DIFFICULTY_TONES: Record<Difficulty, 'emerald' | 'amber' | 'rose'> = {
  Iniciante: 'emerald',
  Intermédio: 'amber',
  Avançado: 'rose',
}

export function Laboratories() {
  const [searchParams, setSearchParams] = useSearchParams()

  const rawArea = searchParams.get('area') ?? ''
  const area = AREAS.some((item) => item.id === rawArea) ? (rawArea as AreaId) : null
  const rawDifficulty = searchParams.get('difficulty') ?? ''
  const difficulty = LAB_DIFFICULTIES.includes(rawDifficulty as Difficulty) ? (rawDifficulty as Difficulty) : null
  const query = searchParams.get('q') ?? ''

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const clearFilters = () => setSearchParams(new URLSearchParams(), { replace: true })

  const filtered = searchLabs(query, LABS).filter(
    (lab) => (!area || lab.area === area) && (!difficulty || lab.difficulty === difficulty),
  )
  const hasFilters = Boolean(area || difficulty || query)

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Catálogo"
        title="Laboratórios virtuais"
        subtitle="Explore os 13 simuladores interactivos. Cada laboratório inclui fundamentos teóricos, procedimento experimental e um ambiente de simulação validado."
        actions={
          <Badge tone="emerald" className="h-8 px-3 text-xs">
            <FlaskConical size={14} aria-hidden="true" /> {LABS.length} laboratórios · 3 áreas
          </Badge>
        }
      />

      {/* Filtros */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Pesquisar por título, tópico ou objectivo…"
              aria-label="Pesquisar laboratórios"
              className={`${inputClass} pl-10`}
            />
            {query && (
              <button
                type="button"
                onClick={() => updateParam('q', '')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Limpar pesquisa"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal size={16} className="hidden text-slate-400 sm:block" aria-hidden="true" />
            <select
              value={area ?? ''}
              onChange={(event) => updateParam('area', event.target.value)}
              aria-label="Filtrar por área"
              className={`${inputClass} w-auto min-w-44 py-2`}
            >
              <option value="">Todas as áreas</option>
              {AREAS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.shortLabel}
                </option>
              ))}
            </select>
            <select
              value={difficulty ?? ''}
              onChange={(event) => updateParam('difficulty', event.target.value)}
              aria-label="Filtrar por dificuldade"
              className={`${inputClass} w-auto min-w-36 py-2`}
            >
              <option value="">Todos os níveis</option>
              {LAB_DIFFICULTIES.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} icon={<X size={14} />}>
                Limpar
              </Button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs font-medium text-slate-400">Áreas:</span>
          <button
            type="button"
            onClick={() => updateParam('area', '')}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              !area ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todas ({LABS.length})
          </button>
          {AREAS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => updateParam('area', item.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                area === item.id
                  ? `${AREA_THEME[item.id].button} text-white`
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${area === item.id ? 'bg-white' : AREA_THEME[item.id].dot}`} aria-hidden="true" />
              {item.shortLabel} ({LABS.filter((lab) => lab.area === item.id).length})
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {filtered.length === 1 ? '1 laboratório encontrado' : `${filtered.length} laboratórios encontrados`}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Search size={28} className="text-slate-300" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-800">Nenhum laboratório corresponde aos filtros</h2>
          <p className="mt-1.5 max-w-md text-sm text-slate-500">
            Tente outra palavra-chave ou remova alguns filtros para ver mais resultados.
          </p>
          <Button variant="secondary" className="mt-5" onClick={clearFilters}>
            Limpar filtros
          </Button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((lab) => {
            const theme = areaTheme(lab.area)
            const Icon = AREA_ICONS[lab.area]
            const areaInfo = AREA_MAP[lab.area]
            return (
              <article
                key={lab.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-900/[0.06]"
              >
                <div className={`h-1.5 w-full bg-gradient-to-r ${theme.gradient}`} aria-hidden="true" />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${theme.iconWrap}`}>
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Badge tone={lab.area === 'electronica' ? 'emerald' : lab.area === 'informatica' ? 'blue' : 'orange'}>
                        {areaInfo.shortLabel.split(' ').slice(-1)[0]}
                      </Badge>
                      <Badge tone="slate">{lab.mode}</Badge>
                    </div>
                  </div>

                  <h2 className="mt-4 text-base font-bold leading-snug text-slate-900">{lab.title}</h2>
                  <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-500">{lab.summary}</p>

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${theme.dot}`} aria-hidden="true" />
                      {areaInfo.shortLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock size={13} aria-hidden="true" /> {lab.durationMinutes} min
                    </span>
                    <Badge tone={DIFFICULTY_TONES[lab.difficulty]}>{lab.difficulty}</Badge>
                  </div>

                  <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4">
                    <Link
                      to={`/laboratorios/${lab.id}/simulador`}
                      className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition ${theme.button}`}
                    >
                      <Play size={15} aria-hidden="true" /> Abrir simulador
                    </Link>
                    <Link
                      to={`/laboratorios/${lab.id}`}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      Teoria <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default Laboratories
