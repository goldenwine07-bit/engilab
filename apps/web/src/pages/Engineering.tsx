import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, CircuitBoard, Cog, Cpu, FlaskConical, GraduationCap } from 'lucide-react'
import { AREAS, AREA_MAP, labsByArea, type AreaId } from '@engilab/shared'
import { AREA_THEME } from '../lib/areaTheme'
import { Badge, PageHeader } from '../components/ui'

const AREA_ICONS: Record<AreaId, typeof CircuitBoard> = {
  electronica: CircuitBoard,
  informatica: Cpu,
  mecanica: Cog,
}

export function Engineering() {
  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Áreas de engenharia"
        title="Engenharias"
        subtitle="Três domínios fundamentais da engenharia, cada um com laboratórios virtuais interactivos, teoria estruturada e actividades académicas."
      />

      <div className="space-y-6">
        {AREAS.map((area) => {
          const theme = AREA_THEME[area.id]
          const Icon = AREA_ICONS[area.id]
          const labs = labsByArea(area.id)
          return (
            <section key={area.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="grid lg:grid-cols-[1.05fr_0.95fr]">
                <div className="p-6 md:p-8">
                  <div className="flex items-start gap-4">
                    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg ${theme.gradient}`}>
                      <Icon size={24} aria-hidden="true" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={area.id === 'electronica' ? 'emerald' : area.id === 'informatica' ? 'blue' : 'orange'}>
                          {labs.length} laboratórios
                        </Badge>
                        <span className="text-xs text-slate-400">Área de especialização</span>
                      </div>
                      <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 md:text-2xl">{area.label}</h2>
                    </div>
                  </div>

                  <p className="mt-4 text-sm leading-relaxed text-slate-600">{area.description}</p>

                  <div className="mt-6">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                      <GraduationCap size={14} aria-hidden="true" /> Disciplinas
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {area.disciplines.map((discipline) => (
                        <span key={discipline} className={`rounded-lg px-2.5 py-1 text-xs font-medium ${theme.soft} ${theme.text}`}>
                          {discipline}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                      <BookOpen size={14} aria-hidden="true" /> Tópicos abordados
                    </h3>
                    <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm text-slate-600 sm:grid-cols-2">
                      {area.topics.map((topic) => (
                        <li key={topic} className="flex items-start gap-2">
                          <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${theme.dot}`} aria-hidden="true" />
                          {topic}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-7 flex flex-wrap gap-2">
                    <Link
                      to={`/laboratorios?area=${area.id}`}
                      className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition ${theme.button}`}
                    >
                      <FlaskConical size={16} aria-hidden="true" /> Explorar laboratórios
                    </Link>
                    <Link
                      to={`/materiais?area=${area.id}`}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      Materiais de estudo
                    </Link>
                  </div>
                </div>

                <div className="border-t border-slate-100 bg-slate-50/70 p-6 md:p-8 lg:border-l lg:border-t-0">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Laboratórios desta área</h3>
                  <ul className="mt-3 space-y-2.5">
                    {labs.map((lab) => (
                      <li key={lab.id}>
                        <Link
                          to={`/laboratorios/${lab.id}`}
                          className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-slate-300 hover:shadow-md hover:shadow-slate-900/[0.04]"
                        >
                          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${theme.iconWrap}`}>
                            <Icon size={18} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-slate-800 group-hover:text-slate-950">{lab.title}</span>
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {lab.difficulty} · {lab.durationMinutes} min · {lab.mode}
                            </span>
                          </span>
                          <ArrowRight size={16} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-600" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-xs leading-relaxed text-slate-400">
                    Área: {AREA_MAP[area.id].shortLabel}. Todos os laboratórios incluem teoria, objectivos, fórmulas, procedimento e referências.
                  </p>
                </div>
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export default Engineering
