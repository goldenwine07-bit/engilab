import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  Award,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  FolderKanban,
  Pencil,
  Play,
  RotateCcw,
  Send,
  Trash2,
  User as UserIcon,
  Users,
} from 'lucide-react'
import {
  ACTIVITY_STATUS_LABELS,
  SUBMISSION_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatNumber,
  getLab,
  isOverdue,
  isStaff,
  type ActivityDetail as ActivityDetailType,
  type ActivityStatus,
  type ProjectSummary,
  type Submission,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import { ACTIVITY_STATUS_TONE, SUBMISSION_STATUS_TONE } from '../lib/presentation'
import {
  Alert,
  BackLink,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Field,
  Input,
  PageLoader,
  Select,
  Textarea,
} from '../components/ui'
import { ActivityFormModal } from '../components/ActivityFormModal'

function SubmissionGradingCard({
  submission,
  maxGrade,
  onGraded,
}: {
  submission: Submission
  maxGrade: number
  onGraded: (updated: Submission) => void
}) {
  const toast = useToast()
  const [grade, setGrade] = useState(submission.grade !== null ? String(submission.grade) : '')
  const [feedback, setFeedback] = useState(submission.feedback ?? '')
  const [busy, setBusy] = useState<'graded' | 'returned' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const submit = async (nextStatus: 'graded' | 'returned') => {
    setError(null)
    let numericGrade: number | null = null
    if (nextStatus === 'graded') {
      if (grade.trim() === '') {
        setError('Informe a nota atribuída antes de avaliar.')
        return
      }
      numericGrade = Number(grade)
      if (!Number.isFinite(numericGrade) || numericGrade < 0 || numericGrade > maxGrade) {
        setError(`A nota deve ser um número entre 0 e ${formatNumber(maxGrade, 1)}.`)
        return
      }
    }
    setBusy(nextStatus)
    try {
      const updated = await api<Submission>(`/api/submissions/${submission.id}/grade`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          grade: numericGrade,
          feedback: feedback.trim(),
        },
      })
      toast.success(nextStatus === 'graded' ? 'Submissão avaliada.' : 'Submissão devolvida para revisão.')
      onGraded(updated)
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível registar a avaliação.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-slate-900">{submission.studentName}</p>
            <Badge tone={SUBMISSION_STATUS_TONE[submission.status]}>{SUBMISSION_STATUS_LABELS[submission.status]}</Badge>
          </div>
          {submission.studentEmail && <p className="text-xs text-slate-500">{submission.studentEmail}</p>}
        </div>
        <div className="text-right text-xs text-slate-500">
          <p>Submetida em {formatDateTime(submission.submittedAt)}</p>
          {submission.gradedAt && <p>Avaliada em {formatDateTime(submission.gradedAt)}</p>}
        </div>
      </div>

      {submission.content ? (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{submission.content}</p>
        </div>
      ) : (
        <p className="mt-4 text-sm italic text-slate-400">O estudante não incluiu texto na submissão.</p>
      )}

      {submission.projectId && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-2.5 py-1.5 font-semibold text-violet-700 ring-1 ring-inset ring-violet-600/20">
            <FolderKanban size={13} aria-hidden="true" /> Projecto associado
          </span>
          <Link
            to={`/projectos/${submission.projectId}`}
            className="font-semibold text-emerald-700 hover:text-emerald-800"
          >
            {submission.projectTitle ?? 'Ver projecto'}
          </Link>
        </div>
      )}

      {submission.status === 'graded' && submission.grade !== null && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <Award size={18} className="text-emerald-600" aria-hidden="true" />
          <p className="text-sm font-semibold text-emerald-800">
            Nota atribuída: {formatNumber(submission.grade, 1)} / {formatNumber(maxGrade, 1)} valores
          </p>
        </div>
      )}

      <div className="mt-5 border-t border-slate-100 pt-4">
        <p className="text-sm font-bold text-slate-900">
          {submission.status === 'graded' ? 'Rever avaliação' : 'Avaliar submissão'}
        </p>
        {error && (
          <Alert tone="error" className="mt-3">
            {error}
          </Alert>
        )}
        <div className="mt-3 grid gap-3 md:grid-cols-[160px_minmax(0,1fr)]">
          <Field label="Nota" htmlFor={`grade-${submission.id}`} hint={`Entre 0 e ${formatNumber(maxGrade, 1)}`}>
            <Input
              id={`grade-${submission.id}`}
              type="number"
              min={0}
              max={maxGrade}
              step={0.1}
              value={grade}
              onChange={(event) => setGrade(event.target.value)}
              placeholder="Ex.: 16,5"
            />
          </Field>
          <Field label="Feedback para o estudante" htmlFor={`feedback-${submission.id}`}>
            <Textarea
              id={`feedback-${submission.id}`}
              rows={2}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              maxLength={4000}
              placeholder="Comentários sobre o trabalho, correcções ou sugestões de melhoria…"
            />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            loading={busy === 'graded'}
            disabled={busy !== null}
            onClick={() => void submit('graded')}
            icon={<CheckCircle2 size={15} />}
          >
            Atribuir nota
          </Button>
          <Button
            size="sm"
            variant="secondary"
            loading={busy === 'returned'}
            disabled={busy !== null}
            onClick={() => void submit('returned')}
            icon={<RotateCcw size={15} />}
          >
            Devolver para revisão
          </Button>
        </div>
      </div>
    </Card>
  )
}

function StudentSubmissionPanel({
  activity,
  onSubmitted,
}: {
  activity: ActivityDetailType
  onSubmitted: (submission: Submission) => void
}) {
  const toast = useToast()
  const existing = activity.mySubmission ?? null
  const [content, setContent] = useState(existing?.status === 'returned' ? existing.content : '')
  const [projectId, setProjectId] = useState(existing?.projectId ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const projectsState = useApi<ProjectSummary[]>(activity.status === 'published' ? '/api/projects' : null)
  const projects = projectsState.data ?? []

  const submit = async () => {
    setError(null)
    const trimmed = content.trim()
    if (!trimmed && !projectId) {
      setError('Descreva o trabalho realizado ou associe um projecto seu à submissão.')
      return
    }
    setSaving(true)
    try {
      const submission = await api<Submission>(`/api/activities/${activity.id}/submissions`, {
        method: 'POST',
        body: { content: trimmed, projectId: projectId || null },
      })
      toast.success(existing ? 'Submissão actualizada.' : 'Trabalho submetido com sucesso.')
      onSubmitted(submission)
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível submeter o trabalho.'))
    } finally {
      setSaving(false)
    }
  }

  if (existing?.status === 'graded') {
    return (
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Award size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Avaliação da submissão</h2>
              <p className="text-xs text-slate-500">Submetida em {formatDateTime(existing.submittedAt)}</p>
            </div>
          </div>
          <Badge tone="emerald">{SUBMISSION_STATUS_LABELS.graded}</Badge>
        </div>
        <div className="mt-4 flex flex-wrap items-baseline gap-2 rounded-2xl bg-slate-950 px-5 py-4 text-white">
          <span className="text-3xl font-bold tracking-tight text-emerald-300">{formatNumber(existing.grade ?? 0, 1)}</span>
          <span className="text-sm text-slate-300">/ {formatNumber(activity.maxGrade, 1)} valores</span>
          <span className="ml-auto text-xs text-slate-400">Avaliada em {formatDateTime(existing.gradedAt)}</span>
        </div>
        {existing.feedback ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Feedback do docente</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{existing.feedback}</p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-500">O docente não deixou comentários adicionais.</p>
        )}
        {existing.content && (
          <details className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <summary className="cursor-pointer text-xs font-semibold text-slate-600 hover:text-slate-900">
              Ver o texto que submeteu
            </summary>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{existing.content}</p>
          </details>
        )}
        {existing.projectId && (
          <Link
            to={`/projectos/${existing.projectId}`}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            <FolderKanban size={15} aria-hidden="true" /> {existing.projectTitle ?? 'Projecto associado'}
          </Link>
        )}
      </Card>
    )
  }

  if (activity.status !== 'published') {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <ClipboardList size={18} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {existing ? 'Submissão registada' : 'Submissões encerradas'}
            </h2>
            <p className="text-xs text-slate-500">
              {existing
                ? `A sua submissão de ${formatDateTime(existing.submittedAt)} aguarda revisão pelo docente.`
                : 'Esta actividade foi encerrada e já não aceita novas submissões.'}
            </p>
          </div>
        </div>
        {existing && existing.content && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{existing.content}</p>
          </div>
        )}
      </Card>
    )
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {existing ? 'Reenviar trabalho' : 'Submeter trabalho'}
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            {existing
              ? 'A sua submissão foi devolvida para revisão. Corrija o trabalho e volte a submeter.'
              : 'Descreva o trabalho realizado e, se aplicável, associe um projecto com as experiências dos laboratórios.'}
          </p>
        </div>
        {existing && <Badge tone={SUBMISSION_STATUS_TONE[existing.status]}>{SUBMISSION_STATUS_LABELS[existing.status]}</Badge>}
      </div>

      {existing?.status === 'returned' && existing.feedback && (
        <Alert tone="warning" title="Feedback do docente" className="mt-4">
          <span className="whitespace-pre-wrap">{existing.feedback}</span>
        </Alert>
      )}

      {existing?.status === 'submitted' && (
        <Alert tone="info" className="mt-4">
          Já submeteu este trabalho em {formatDateTime(existing.submittedAt)}. Pode actualizar a submissão enquanto não for
          avaliada.
        </Alert>
      )}

      <div className="mt-4 space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Descrição do trabalho" htmlFor="submission-content" hint="Resumo do que fez, resultados obtidos e conclusões.">
          <Textarea
            id="submission-content"
            rows={5}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={10000}
            placeholder="Descreva o trabalho realizado…"
          />
        </Field>
        <Field
          label="Projecto do EngiLab"
          htmlFor="submission-project"
          hint="Opcional. Só pode associar projectos próprios; as experiências guardadas no projecto ficam disponíveis para o docente consultar."
        >
          <Select
            id="submission-project"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            disabled={projectsState.loading}
          >
            <option value="">Sem projecto associado</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title} ({project.experimentCount}{' '}
                {project.experimentCount === 1 ? 'experiência' : 'experiências'})
              </option>
            ))}
          </Select>
        </Field>
        {projectsState.loading && <p className="text-xs text-slate-500">A carregar projectos…</p>}
        {!projectsState.loading && projects.length === 0 && !projectsState.error && (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
            Ainda não tem projectos próprios. Pode criar um em{' '}
            <Link to="/projectos" className="font-semibold text-emerald-700 hover:underline">
              Projectos
            </Link>{' '}
            e guardar lá as experiências dos simuladores.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {existing?.projectId ? (
            <span className="text-xs text-slate-500">
              Projecto actualmente associado:{' '}
              <Link to={`/projectos/${existing.projectId}`} className="font-semibold text-emerald-700 hover:underline">
                {existing.projectTitle ?? 'Ver projecto'}
              </Link>
            </span>
          ) : (
            <span />
          )}
          <Button onClick={() => void submit()} loading={saving} icon={<Send size={16} />}>
            {existing ? 'Actualizar submissão' : 'Submeter trabalho'}
          </Button>
        </div>
      </div>
    </Card>
  )
}

export function ActivityDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload, setData } = useApi<ActivityDetailType>(id ? `/api/activities/${id}` : null)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [statusBusy, setStatusBusy] = useState(false)

  if (loading && !data) return <PageLoader label="A carregar actividade…" />
  if (error && !data) {
    return (
      <div className="space-y-4">
        <BackLink to="/actividades">
          <ArrowLeft size={15} /> Voltar às actividades
        </BackLink>
        <ErrorState message={error} onRetry={reload} />
      </div>
    )
  }
  if (!data || !user) return null

  const staff = isStaff(user.role)
  const lab = data.labId ? getLab(data.labId) : undefined
  const overdue = isOverdue(data.dueDate)
  const submissions = data.submissions ?? []
  const pendingReview = submissions.filter((submission) => submission.status === 'submitted').length
  const gradedCount = submissions.filter((submission) => submission.status === 'graded').length
  const activeStudents = data.enrollmentCount ?? submissions.length

  const changeStatus = async (next: ActivityStatus) => {
    setStatusBusy(true)
    try {
      const updated = await api<ActivityDetailType>(`/api/activities/${data.id}`, {
        method: 'PATCH',
        body: { status: next },
      })
      setData((previous) => (previous ? { ...previous, ...updated } : previous))
      toast.success(
        next === 'published'
          ? 'Actividade publicada. Os estudantes da turma foram notificados.'
          : next === 'closed'
            ? 'Actividade encerrada. Já não aceita novas submissões.'
            : 'Actividade movida para rascunho.',
      )
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível alterar o estado da actividade.'))
    } finally {
      setStatusBusy(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await api<{ message: string }>(`/api/activities/${data.id}`, { method: 'DELETE' })
      toast.success('Actividade eliminada.')
      navigate('/actividades')
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar a actividade.'))
      setDeleting(false)
    }
  }

  const replaceSubmission = (updated: Submission) => {
    setData((previous) => {
      if (!previous) return previous
      const list = previous.submissions ?? []
      const exists = list.some((item) => item.id === updated.id)
      return {
        ...previous,
        submissions: exists ? list.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) : [updated, ...list],
      }
    })
  }

  return (
    <div className="animate-fade-in">
      <BackLink to="/actividades">
        <ArrowLeft size={15} /> Voltar às actividades
      </BackLink>

      <div className="mt-4 mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone={ACTIVITY_STATUS_TONE[data.status]}>{ACTIVITY_STATUS_LABELS[data.status]}</Badge>
            {data.dueDate ? (
              overdue && data.status === 'published' ? (
                <Badge tone="rose">Prazo terminado em {formatDate(data.dueDate)}</Badge>
              ) : (
                <Badge tone="slate">Prazo: {formatDateTime(data.dueDate)}</Badge>
              )
            ) : (
              <Badge tone="slate">Sem data-limite</Badge>
            )}
            <Badge tone="violet">Vale {formatNumber(data.maxGrade, 1)} valores</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{data.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
            <Link to={`/turmas/${data.classId}`} className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800">
              <Users size={15} aria-hidden="true" /> {data.className}
            </Link>
            {data.courseName && <span>{data.courseName}</span>}
            <span className="inline-flex items-center gap-1.5">
              <UserIcon size={14} aria-hidden="true" /> {data.authorName}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock size={14} aria-hidden="true" /> Publicada em {formatDate(data.createdAt)}
            </span>
          </div>
        </div>

        {staff && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {data.status === 'draft' && (
              <Button loading={statusBusy} onClick={() => void changeStatus('published')} icon={<Send size={15} />}>
                Publicar
              </Button>
            )}
            {data.status === 'published' && (
              <Button
                variant="secondary"
                loading={statusBusy}
                onClick={() => void changeStatus('closed')}
                icon={<Archive size={15} />}
              >
                Encerrar
              </Button>
            )}
            {data.status === 'closed' && (
              <Button
                variant="secondary"
                loading={statusBusy}
                onClick={() => void changeStatus('published')}
                icon={<Send size={15} />}
              >
                Reabrir
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditOpen(true)} icon={<Pencil size={15} />}>
              Editar
            </Button>
            <Button variant="dangerSoft" onClick={() => setDeleteOpen(true)} icon={<Trash2 size={15} />}>
              Eliminar
            </Button>
          </div>
        )}
      </div>

      {data.status === 'draft' && staff && (
        <Alert tone="warning" className="mb-5">
          Esta actividade está em rascunho: apenas docentes e administração a podem ver. Publique-a para que os estudantes
          da turma possam consultá-la e submeter trabalho.
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {!staff && (
            <StudentSubmissionPanel
              key={data.id}
              activity={data}
              onSubmitted={(submission) =>
                setData((previous) => (previous ? { ...previous, mySubmission: submission } : previous))
              }
            />
          )}

          {staff && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <ClipboardCheck size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Submissões dos estudantes</h2>
                    <p className="text-xs text-slate-500">
                      {submissions.length} {submissions.length === 1 ? 'submissão' : 'submissões'} · {pendingReview} por
                      avaliar · {gradedCount} {gradedCount === 1 ? 'avaliada' : 'avaliadas'}
                    </p>
                  </div>
                </div>
                {typeof data.enrollmentCount === 'number' && (
                  <Badge tone="slate">
                    {data.enrollmentCount} {data.enrollmentCount === 1 ? 'estudante inscrito' : 'estudantes inscritos'}
                  </Badge>
                )}
              </div>
            </Card>
          )}

          {staff &&
            (submissions.length === 0 ? (
              <Card className="p-8 text-center">
                <ClipboardCheck size={26} className="mx-auto text-slate-300" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-slate-700">Ainda não há submissões</p>
                <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-slate-500">
                  {data.status === 'published'
                    ? 'Os estudantes da turma ainda não submeteram trabalho a esta actividade.'
                    : 'Publique a actividade para que os estudantes possam submeter trabalho.'}
                </p>
              </Card>
            ) : (
              <div className="space-y-4">
                {submissions.map((submission) => (
                  <SubmissionGradingCard
                    key={`${submission.id}-${submission.status}-${submission.grade ?? 'none'}-${submission.gradedAt ?? ''}-${submission.feedback ?? ''}`}
                    submission={submission}
                    maxGrade={data.maxGrade}
                    onGraded={replaceSubmission}
                  />
                ))}
              </div>
            ))}

          <Card className="p-5">
            <h2 className="text-sm font-bold text-slate-900">Descrição e instruções</h2>
            {data.description ? (
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{data.description}</p>
            ) : (
              <p className="mt-2 text-sm italic text-slate-400">O docente não incluiu instruções adicionais.</p>
            )}
          </Card>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          {lab ? (
            <Card className="p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <FlaskConical size={18} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Laboratório associado</p>
                  <h3 className="text-sm font-bold text-slate-900">{lab.title}</h3>
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">{lab.summary}</p>
              <div className="mt-4 flex flex-col gap-2">
                <Link
                  to={`/laboratorios/${lab.id}/simulador`}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <Play size={15} aria-hidden="true" /> Abrir simulador
                </Link>
                <Link
                  to={`/laboratorios/${lab.id}`}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Teoria e procedimento
                </Link>
              </div>
            </Card>
          ) : (
            <Card className="p-5">
              <div className="flex items-center gap-2 text-slate-600">
                <FlaskConical size={18} aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">Sem laboratório associado</h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                Esta actividade não requer um laboratório específico. Pode explorar livremente o catálogo de simuladores.
              </p>
              <Link
                to="/laboratorios"
                className="mt-3 inline-flex text-sm font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Ver laboratórios
              </Link>
            </Card>
          )}

          {staff && (
            <Card className="p-5">
              <h3 className="text-sm font-bold text-slate-900">Resumo da turma</h3>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Estudantes inscritos</dt>
                  <dd className="font-semibold text-slate-800">{activeStudents}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Submissões recebidas</dt>
                  <dd className="font-semibold text-slate-800">{submissions.length}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Por avaliar</dt>
                  <dd className="font-semibold text-amber-700">{pendingReview}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Avaliadas</dt>
                  <dd className="font-semibold text-emerald-700">{gradedCount}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Devolvidas</dt>
                  <dd className="font-semibold text-rose-700">
                    {submissions.filter((submission) => submission.status === 'returned').length}
                  </dd>
                </div>
              </dl>
              <Link
                to={`/turmas/${data.classId}`}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
              >
                <Users size={15} aria-hidden="true" /> Gerir turma e estudantes
              </Link>
            </Card>
          )}
        </aside>
      </div>

      {editOpen && (
        <ActivityFormModal
          activity={data}
          classes={[]}
          onClose={() => setEditOpen(false)}
          onSaved={(saved) =>
            setData((previous) =>
              previous ? { ...previous, ...saved, submissions: previous.submissions, mySubmission: previous.mySubmission } : previous,
            )
          }
        />
      )}
      <ConfirmDialog
        open={deleteOpen}
        title="Eliminar actividade"
        description={
          <>
            Tem a certeza de que pretende eliminar <strong>{data.title}</strong>? Todas as submissões e avaliações
            associadas serão também eliminadas. Esta acção não pode ser revertida.
          </>
        }
        confirmLabel="Eliminar actividade"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  )
}

export default ActivityDetail
