import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, ClipboardCheck, ClipboardList, FlaskConical } from 'lucide-react'
import {
  ACTIVITY_STATUS_LABELS,
  SUBMISSION_STATUS_LABELS,
  daysUntil,
  formatDate,
  formatNumber,
  getLab,
  isOverdue,
  type Activity,
  type Role,
} from '@engilab/shared'
import { Badge, Card } from './ui'
import { ACTIVITY_STATUS_TONE } from '../lib/presentation'

function DueLabel({ dueDate }: { dueDate: string }) {
  const days = daysUntil(dueDate)
  if (isOverdue(dueDate)) return <Badge tone="rose">Prazo terminado · {formatDate(dueDate)}</Badge>
  if (days === 0) return <Badge tone="amber">Termina hoje</Badge>
  if (days === 1) return <Badge tone="amber">Termina amanhã</Badge>
  if (days !== null && days <= 7) return <Badge tone="blue">Termina em {days} dias</Badge>
  return <Badge tone="slate">{formatDate(dueDate)}</Badge>
}

export function ActivityCard({
  activity,
  role,
  showClass = true,
  actions,
}: {
  activity: Activity
  role: Role
  showClass?: boolean
  actions?: ReactNode
}) {
  const lab = activity.labId ? getLab(activity.labId) : undefined
  const isStudent = role === 'student'
  const submission = activity.mySubmission ?? null
  const isStaff = role === 'teacher' || role === 'admin'

  return (
    <Card className="p-5 transition hover:border-slate-300 hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={ACTIVITY_STATUS_TONE[activity.status]}>{ACTIVITY_STATUS_LABELS[activity.status]}</Badge>
            {showClass && (
              <span className="text-xs font-medium text-slate-500">
                {activity.className}
                {activity.courseName ? ` · ${activity.courseName}` : ''}
              </span>
            )}
            {lab && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                <FlaskConical size={11} aria-hidden="true" /> {lab.title}
              </span>
            )}
          </div>
          <Link
            to={`/actividades/${activity.id}`}
            className="mt-2 block text-base font-bold leading-snug text-slate-900 transition hover:text-emerald-700"
          >
            {activity.title}
          </Link>
          {activity.description && (
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-500">{activity.description}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {activity.dueDate ? <DueLabel dueDate={activity.dueDate} /> : <Badge tone="slate">Sem data-limite</Badge>}
          <span className="text-xs font-semibold text-slate-500">Vale {formatNumber(activity.maxGrade, 1)} valores</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {activity.dueDate && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock size={13} aria-hidden="true" /> Prazo: {formatDate(activity.dueDate)}
            </span>
          )}
          {isStaff && (
            <span className="inline-flex items-center gap-1.5">
              <ClipboardCheck size={13} aria-hidden="true" />
              {activity.submissionCount ?? 0} submissões
              {typeof activity.enrollmentCount === 'number' ? ` · ${activity.enrollmentCount} estudantes` : ''}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isStudent &&
            activity.status !== 'draft' &&
            (submission ? (
              <Badge tone={submission.status === 'graded' ? 'emerald' : submission.status === 'returned' ? 'rose' : 'blue'}>
                {submission.status === 'graded' && submission.grade !== null
                  ? `Avaliada: ${formatNumber(submission.grade, 1)}/${formatNumber(activity.maxGrade, 1)}`
                  : SUBMISSION_STATUS_LABELS[submission.status]}
              </Badge>
            ) : activity.status === 'published' ? (
              <Badge tone={isOverdue(activity.dueDate) ? 'rose' : 'amber'}>
                {isOverdue(activity.dueDate) ? 'Em falta' : 'Por submeter'}
              </Badge>
            ) : null)}
          {actions}
          <Link
            to={`/actividades/${activity.id}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <ClipboardList size={13} aria-hidden="true" /> Abrir actividade
          </Link>
        </div>
      </div>
    </Card>
  )
}
