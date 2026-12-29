import { Link } from 'react-router-dom'
import {
  Award,
  BarChart3,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  GraduationCap,
  Users,
} from 'lucide-react'
import {
  SUBMISSION_STATUS_LABELS,
  formatDateTime,
  formatNumber,
  getLab,
  type ClassPerformanceRow,
  type ReportsOverview,
  type SubmissionStatus,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useApi } from '../lib/useApi'
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  StatCard,
  type Tone,
} from '../components/ui'
import { SUBMISSION_STATUS_TONE } from '../lib/presentation'

const STATUS_BAR: Record<SubmissionStatus, string> = {
  submitted: 'bg-blue-500',
  graded: 'bg-emerald-500',
  returned: 'bg-rose-400',
}

const STATUS_TONES: Record<SubmissionStatus, Tone> = {
  submitted: 'blue',
  graded: 'emerald',
  returned: 'rose',
}

const LAB_AREA_BAR: Record<string, string> = {
  electronica: 'bg-emerald-500',
  informatica: 'bg-blue-500',
  mecanica: 'bg-orange-500',
}

function ClassPerformanceTable({ rows }: { rows: ClassPerformanceRow[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Users size={22} />}
        title="Sem turmas para analisar"
        description="Quando existirem turmas com estudantes e submissões, o desempenho por turma aparecerá aqui."
      />
    )
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-3">Turma</th>
            <th className="px-4 py-3">Curso</th>
            <th className="px-4 py-3">Docente</th>
            <th className="px-4 py-3 text-right">Estudantes</th>
            <th className="px-4 py-3 text-right">Actividades</th>
            <th className="px-4 py-3 text-right">Submissões</th>
            <th className="px-4 py-3 text-right">Avaliadas</th>
            <th className="px-4 py-3 text-right">Média</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.classId} className="transition hover:bg-slate-50/70">
              <td className="px-4 py-3">
                <Link to={`/turmas/${row.classId}`} className="font-semibold text-slate-900 transition hover:text-emerald-700">
                  {row.className}
                </Link>
              </td>
              <td className="px-4 py-3 text-slate-600">{row.courseName}</td>
              <td className="px-4 py-3 text-slate-600">{row.teacherName}</td>
              <td className="px-4 py-3 text-right tabular-nums text-slate-700">{row.students}</td>
              <td className="px-4 py-3 text-right tabular-nums text-slate-700">{row.activities}</td>
              <td className="px-4 py-3 text-right tabular-nums text-slate-700">{row.submissions}</td>
              <td className="px-4 py-3 text-right tabular-nums text-slate-700">{row.graded}</td>
              <td className="px-4 py-3 text-right">
                {row.averageGrade === null ? (
                  <span className="text-slate-400">—</span>
                ) : (
                  <span className="inline-flex rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-700">
                    {formatNumber(row.averageGrade, 1)}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Reports() {
  const { user } = useAuth()
  const { data, loading, error, reload } = useApi<ReportsOverview>('/api/reports/overview')

  if (loading && !data) return <PageLoader label="A calcular indicadores…" />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  if (!data) return null

  const { totals } = data
  const totalStatus = data.submissionsByStatus.reduce((sum, item) => sum + item.count, 0)
  const maxLab = Math.max(1, ...data.labUsage.map((item) => item.count))

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Indicadores institucionais"
        title="Relatórios"
        subtitle={
          user?.role === 'admin'
            ? 'Visão global do envolvimento dos estudantes, submissões, utilização dos laboratórios e desempenho por turma na instituição.'
            : 'Envolvimento dos estudantes das suas turmas, submissões, utilização dos laboratórios e desempenho por turma.'
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Turmas" value={totals.classes} hint="Turmas visíveis no seu âmbito" icon={Users} tone="blue" />
        <StatCard label="Estudantes" value={totals.students} hint="Estudantes inscritos nessas turmas" icon={GraduationCap} tone="emerald" />
        <StatCard label="Actividades" value={totals.activities} hint="Incluindo rascunhos e encerradas" icon={ClipboardList} tone="orange" />
        <StatCard
          label="Média global"
          value={totals.averageGrade === null ? '—' : formatNumber(totals.averageGrade, 1)}
          hint={totals.averageGrade === null ? 'Ainda sem avaliações' : 'Média das submissões avaliadas'}
          icon={Award}
          tone="violet"
        />
        <StatCard
          label="Submissões"
          value={totals.submissions}
          hint={`${totals.graded} avaliadas · ${totals.pending} por avaliar`}
          icon={ClipboardCheck}
          tone="cyan"
        />
        <StatCard
          label="Por avaliar"
          value={totals.pending}
          hint="Submissões à espera de avaliação"
          icon={ClipboardCheck}
          tone="amber"
        />
        <StatCard
          label="Submissões avaliadas"
          value={totals.graded}
          hint="Com nota atribuída pelo docente"
          icon={Award}
          tone="emerald"
        />
        <StatCard
          label="Experiências guardadas"
          value={totals.experiments}
          hint="Simulações registadas em projectos"
          icon={FlaskConical}
          tone="rose"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5">
          <CardHeader
            title="Estado das submissões"
            description="Distribuição das submissões das actividades no âmbito seleccionado."
            icon={<ClipboardCheck size={19} className="text-slate-400" aria-hidden="true" />}
          />
          {totalStatus === 0 ? (
            <p className="mt-6 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              Ainda não existem submissões para analisar.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Distribuição das submissões por estado">
                {data.submissionsByStatus.map((item) =>
                  item.count > 0 ? (
                    <div
                      key={item.status}
                      className={STATUS_BAR[item.status as SubmissionStatus] ?? 'bg-slate-400'}
                      style={{ width: `${(item.count / totalStatus) * 100}%` }}
                      title={`${SUBMISSION_STATUS_LABELS[item.status as SubmissionStatus] ?? item.status}: ${item.count}`}
                    />
                  ) : null,
                )}
              </div>
              <ul className="space-y-2.5">
                {data.submissionsByStatus.map((item) => {
                  const key = item.status as SubmissionStatus
                  const label = SUBMISSION_STATUS_LABELS[key] ?? item.status
                  const percent = totalStatus > 0 ? (item.count / totalStatus) * 100 : 0
                  return (
                    <li key={item.status} className="flex items-center justify-between gap-3 text-sm">
                      <span className="inline-flex items-center gap-2 text-slate-600">
                        <span className={`h-2.5 w-2.5 rounded-full ${STATUS_BAR[key] ?? 'bg-slate-400'}`} aria-hidden="true" />
                        {label}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="text-xs tabular-nums text-slate-400">{formatNumber(percent, 0)}%</span>
                        <Badge tone={STATUS_TONES[key] ?? 'slate'}>{item.count}</Badge>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader
            title="Utilização dos laboratórios"
            description="Número de experiências guardadas por laboratório."
            icon={<FlaskConical size={19} className="text-slate-400" aria-hidden="true" />}
          />
          {data.labUsage.length === 0 ? (
            <p className="mt-6 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              Ainda não foram guardadas experiências nos simuladores.
            </p>
          ) : (
            <ul className="mt-5 space-y-3.5">
              {data.labUsage.map((item) => {
                const lab = getLab(item.labId)
                return (
                  <li key={item.labId}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <Link
                        to={`/laboratorios/${item.labId}`}
                        className="truncate font-medium text-slate-700 transition hover:text-emerald-700"
                      >
                        {lab?.title ?? item.labId}
                      </Link>
                      <span className="shrink-0 text-xs font-bold tabular-nums text-slate-600">
                        {item.count} {item.count === 1 ? 'experiência' : 'experiências'}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${LAB_AREA_BAR[lab?.area ?? ''] ?? 'bg-slate-400'}`}
                        style={{ width: `${Math.max(4, (item.count / maxLab) * 100)}%` }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-slate-100 px-5 pt-5">
          <CardHeader
            title="Desempenho por turma"
            description="Estudantes inscritos, actividades, submissões e média das avaliações em cada turma."
            icon={<BarChart3 size={19} className="text-slate-400" aria-hidden="true" />}
            className="pb-4"
          />
        </div>
        <ClassPerformanceTable rows={data.classPerformance} />
      </Card>

      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-slate-100 px-5 pt-5">
          <CardHeader
            title="Submissões recentes"
            description="Últimas submissões recebidas, da mais recente para a mais antiga."
            icon={<ClipboardList size={19} className="text-slate-400" aria-hidden="true" />}
            className="pb-4"
          />
        </div>
        {data.recentSubmissions.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Ainda não existem submissões recentes.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.recentSubmissions.map((submission) => (
              <li key={submission.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                    {submission.studentName}
                    <span className="font-normal text-slate-400">·</span>
                    <Link
                      to={`/actividades/${submission.activityId}`}
                      className="font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      {submission.activityTitle ?? 'Actividade'}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {submission.className}
                    {submission.className ? ' · ' : ''}
                    {formatDateTime(submission.submittedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {submission.status === 'graded' && submission.grade !== null && (
                    <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-700">
                      {formatNumber(submission.grade, 1)}
                      {typeof submission.maxGrade === 'number' ? ` / ${formatNumber(submission.maxGrade, 1)}` : ''}
                    </span>
                  )}
                  <Badge tone={SUBMISSION_STATUS_TONE[submission.status]}>{SUBMISSION_STATUS_LABELS[submission.status]}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

export default Reports
