import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  Play,
  Sparkles,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react'
import {
  AREAS,
  LABS,
  ROLE_LABELS,
  daysUntil,
  formatDate,
  formatLongDate,
  isOverdue,
  timeAgo,
  type DashboardData,
  type DashboardRecent,
  type DashboardStat,
  type Role,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useApi } from '../lib/useApi'
import { Alert, Badge, Card, ErrorState, PageLoader, StatCard, type Tone } from '../components/ui'

const STAT_ICONS: Record<string, LucideIcon> = {
  laboratorios: FlaskConical,
  turmas: Users,
  projectos: FolderKanban,
  projectos_partilhados: FolderOpen,
  'projectos-partilhados': FolderOpen,
  experiencias: FlaskConical,
  'actividades-pendentes': ClipboardList,
  media: Award,
  estudantes: GraduationCap,
  actividades: BookOpen,
  'submissoes-pendentes': ClipboardCheck,
  utilizadores: Users,
  instituicoes: Building2,
  contas: User,
}

const STAT_TONES: Record<string, Tone> = {
  laboratorios: 'emerald',
  turmas: 'blue',
  projectos: 'violet',
  'projectos-partilhados': 'violet',
  experiencias: 'cyan',
  'actividades-pendentes': 'amber',
  media: 'emerald',
  estudantes: 'blue',
  actividades: 'orange',
  'submissoes-pendentes': 'rose',
  utilizadores: 'blue',
  instituicoes: 'emerald',
  contas: 'violet',
}

const RECENT_ICONS: Record<DashboardRecent['kind'], LucideIcon> = {
  activity: ClipboardList,
  submission: ClipboardCheck,
  project: FolderKanban,
  experiment: FlaskConical,
  material: BookOpen,
  grade: Award,
  user: User,
  institution: Building2,
}

const RECENT_STYLES: Record<DashboardRecent['kind'], string> = {
  activity: 'bg-orange-50 text-orange-600',
  submission: 'bg-blue-50 text-blue-600',
  project: 'bg-violet-50 text-violet-600',
  experiment: 'bg-emerald-50 text-emerald-600',
  material: 'bg-cyan-50 text-cyan-600',
  grade: 'bg-emerald-50 text-emerald-600',
  user: 'bg-slate-100 text-slate-600',
  institution: 'bg-slate-100 text-slate-600',
}

interface QuickAction {
  to: string
  label: string
  description: string
  icon: LucideIcon
}

const QUICK_ACTIONS: Record<Role, QuickAction[]> = {
  student: [
    { to: '/laboratorios', label: 'Explorar laboratórios', description: '13 simuladores em 3 áreas', icon: FlaskConical },
    { to: '/projectos', label: 'Os meus projectos', description: 'Guarde e organize experiências', icon: FolderKanban },
    { to: '/actividades', label: 'Actividades', description: 'Consulte prazos e submeta', icon: ClipboardList },
    { to: '/turmas', label: 'As minhas turmas', description: 'Turmas em que está inscrito', icon: Users },
  ],
  teacher: [
    { to: '/actividades?nova=1', label: 'Nova actividade', description: 'Publique numa das suas turmas', icon: ClipboardList },
    { to: '/turmas', label: 'Minhas turmas', description: 'Estudantes e actividades', icon: Users },
    { to: '/relatorios', label: 'Relatórios', description: 'Desempenho e submissões', icon: Award },
    { to: '/materiais', label: 'Materiais', description: 'Partilhe recursos de estudo', icon: BookOpen },
  ],
  admin: [
    { to: '/administracao', label: 'Administração', description: 'Utilizadores, cursos e instituição', icon: LayoutDashboard },
    { to: '/relatorios', label: 'Relatórios', description: 'Visão global da instituição', icon: Award },
    { to: '/turmas', label: 'Turmas', description: 'Gestão académica', icon: Users },
    { to: '/materiais', label: 'Materiais', description: 'Biblioteca da instituição', icon: BookOpen },
  ],
  superadmin: [
    { to: '/instituicoes', label: 'Instituições', description: 'Registar, licenciar e gerir instituições', icon: Building2 },
    { to: '/utilizadores', label: 'Utilizadores', description: 'Gerir e recuperar contas de todas as instituições', icon: Users },
    { to: '/laboratorios', label: 'Catálogo de laboratórios', description: '13 simuladores disponíveis', icon: FlaskConical },
    { to: '/configuracoes', label: 'Configurações', description: 'Perfil e segurança da conta', icon: User },
  ],
}

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Bom dia'
  if (hour < 19) return 'Boa tarde'
  return 'Boa noite'
}

function statHint(stat: DashboardStat): string {
  return stat.hint
}

function DeadlineBadge({ dueDate, submitted, studentView }: { dueDate: string; submitted?: boolean; studentView: boolean }) {
  if (studentView && submitted) {
    return <Badge tone="emerald">Submetida</Badge>
  }
  const days = daysUntil(dueDate)
  if (isOverdue(dueDate)) return <Badge tone="rose">Atrasada</Badge>
  if (days === null) return null
  if (days <= 0) return <Badge tone="amber">Hoje</Badge>
  if (days === 1) return <Badge tone="amber">Amanhã</Badge>
  if (days <= 7) return <Badge tone="blue">Em {days} dias</Badge>
  return <Badge tone="slate">Em {days} dias</Badge>
}

export function Dashboard() {
  const { user } = useAuth()
  const { data, loading, error, reload } = useApi<DashboardData>('/api/dashboard')

  if (loading && !data) return <PageLoader label="A preparar o painel…" />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  if (!data || !user) return null

  const actions = QUICK_ACTIONS[user.role]
  const isStudent = user.role === 'student'
  const StatIcon = Sparkles

  return (
    <div className="space-y-6">
      {/* Cabeçalho de boas-vindas */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 p-6 text-white md:p-8">
        <div className="auth-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-emerald-500/25 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
                <StatIcon size={13} aria-hidden="true" /> {ROLE_LABELS[user.role]}
              </span>
              {user.institution && (
                <span className="rounded-full bg-white/5 px-2.5 py-1 font-medium text-slate-300 ring-1 ring-inset ring-white/10">
                  {user.institution.name}
                </span>
              )}
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight md:text-3xl">
              {greeting()}, {user.name.split(' ')[0]}.
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
              {isStudent
                ? 'Continue a explorar os laboratórios virtuais, registe experiências nos seus projectos e mantenha as actividades em dia.'
                : user.role === 'superadmin'
                  ? 'Acompanhe as instituições registadas, gerir contas e recuperar acessos em toda a plataforma EngiLab.'
                  : 'Acompanhe turmas, submissões e o progresso dos estudantes num só lugar.'}
            </p>
            <p className="mt-3 text-xs text-slate-400">{formatLongDate(new Date().toISOString())}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/laboratorios"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Play size={16} aria-hidden="true" /> Abrir laboratórios
            </Link>
            {user.role !== 'superadmin' && (
              <Link
                to="/projectos"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                <FolderKanban size={16} aria-hidden="true" /> Projectos
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Indicadores reais */}
      <section aria-label="Indicadores">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.stats.map((stat) => (
            <StatCard
              key={stat.key}
              label={stat.label}
              value={stat.value}
              hint={statHint(stat)}
              icon={STAT_ICONS[stat.key] ?? LayoutDashboard}
              tone={STAT_TONES[stat.key] ?? 'emerald'}
            />
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Prazos */}
          <Card className="p-5 md:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <CalendarClock size={18} className="text-emerald-600" aria-hidden="true" />
                  {isStudent ? 'Próximos prazos' : 'Prazos das actividades'}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {isStudent ? 'Actividades por submeter ou devolvidas para revisão.' : 'Actividades publicadas com data-limite.'}
                </p>
              </div>
            </div>
            {data.deadlines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
                {isStudent ? 'Não tem prazos pendentes. Bom trabalho!' : 'Sem prazos definidos nas próximas actividades.'}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.deadlines.map((deadline) => (
                  <li key={deadline.id}>
                    <Link
                      to={`/actividades/${deadline.activityId}`}
                      className="-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-xl px-2 py-3 transition hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-800">{deadline.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {deadline.className} · {formatDate(deadline.dueDate)}
                        </p>
                      </div>
                      <DeadlineBadge dueDate={deadline.dueDate} submitted={deadline.submitted} studentView={isStudent} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Actividade recente */}
          <Card className="p-5 md:p-6">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900">Actividade recente</h2>
              <p className="mt-0.5 text-sm text-slate-500">Os últimos acontecimentos relevantes para a sua conta.</p>
            </div>
            {data.recent.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
                Ainda não há actividade registada.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.recent.map((item) => {
                  const Icon = RECENT_ICONS[item.kind] ?? LayoutDashboard
                  return (
                    <li key={item.id}>
                      <Link
                        to={item.link}
                        className="-mx-2 flex items-start gap-3 rounded-xl px-2 py-3 transition hover:bg-slate-50"
                      >
                        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${RECENT_STYLES[item.kind] ?? RECENT_STYLES.activity}`}>
                          <Icon size={17} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-800">{item.title}</span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">{item.subtitle}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(item.date)}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {/* Acesso rápido */}
          <Card className="p-5 md:p-6">
            <h2 className="text-base font-semibold text-slate-900">Acesso rápido</h2>
            <p className="mt-0.5 text-sm text-slate-500">Atalhos para as tarefas mais frequentes.</p>
            <div className="mt-4 space-y-2">
              {actions.map((action) => {
                const Icon = action.icon
                return (
                  <Link
                    key={action.to + action.label}
                    to={action.to}
                    className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-emerald-200 hover:bg-emerald-50/40"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition group-hover:bg-emerald-100">
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-800">{action.label}</span>
                      <span className="block truncate text-xs text-slate-500">{action.description}</span>
                    </span>
                    <ArrowUpRight size={16} className="shrink-0 text-slate-300 transition group-hover:text-emerald-600" aria-hidden="true" />
                  </Link>
                )
              })}
            </div>
          </Card>

          {/* Catálogo resumido */}
          <Card className="overflow-hidden">
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 p-5 text-white">
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <FlaskConical size={20} aria-hidden="true" />
                </span>
                <Badge tone="emerald" className="!bg-emerald-500/15 !text-emerald-300 !ring-emerald-400/25">
                  {LABS.length} laboratórios
                </Badge>
              </div>
              <h3 className="mt-4 text-lg font-bold">Simuladores disponíveis</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">
                Modelos físicos e matemáticos validados, executados no navegador e prontos para guardar nos projectos.
              </p>
            </div>
            <ul className="divide-y divide-slate-100 px-5">
              {AREAS.map((area) => (
                <li key={area.id} className="flex items-center justify-between gap-2 py-3">
                  <span className="text-sm text-slate-600">{area.shortLabel}</span>
                  <Link to={`/laboratorios?area=${area.id}`} className="text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                    {LABS.filter((lab) => lab.area === area.id).length} labs
                  </Link>
                </li>
              ))}
            </ul>
            <div className="p-5 pt-3">
              <Link
                to="/laboratorios"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Ver catálogo completo <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </div>
      </div>

      {error && <Alert tone="warning">Não foi possível actualizar os dados: {error}</Alert>}
    </div>
  )
}

export default Dashboard
