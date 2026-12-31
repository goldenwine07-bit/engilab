import type { FastifyInstance } from 'fastify'
import {
  LABS,
  PLAN_LABELS,
  ROLE_LABELS,
  SUBMISSION_STATUS_LABELS,
  formatNumber,
  getLab,
  type ActivityStatus,
  type DashboardData,
  type DashboardDeadline,
  type DashboardRecent,
  type DashboardStat,
  type Role,
  type SubmissionStatus,
} from '@engilab/shared'
import { all, get, type Db } from '../db.js'
import { getAccount } from '../http.js'
import { getScopedSubmissions } from '../queries.js'

const DEADLINE_LOOKBACK_DAYS = 14
const RECENT_LIMIT = 8

function deadlineCutoff(): string {
  return new Date(Date.now() - DEADLINE_LOOKBACK_DAYS * 86400000).toISOString()
}

function sortRecent(items: DashboardRecent[]): DashboardRecent[] {
  return items
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, RECENT_LIMIT)
}

async function mapDeadlines(
  db: Db,
  sql: string,
  params: (string | number)[],
): Promise<DashboardDeadline[]> {
  const rows = await all<{
    id: string
    title: string
    dueDate: string
    className: string
    submissionId: string | null
    submissionStatus: SubmissionStatus | null
  }>(db, sql, ...params)
  return rows.map((row) => ({
    id: row.id,
    activityId: row.id,
    title: row.title,
    dueDate: row.dueDate,
    className: row.className,
    submitted: Boolean(row.submissionId && row.submissionStatus !== 'returned'),
  }))
}

async function getAverageGrade(db: Db, sql: string, ...params: (string | number)[]): Promise<number | null> {
  const row = await get<{ average: number | string | null; count: number }>(db, sql, ...params)
  if (!row || Number(row.count) === 0 || row.average === null) return null
  return Number(row.average)
}

function formatAverage(average: number | null, hintWhenEmpty: string): DashboardStat {
  return {
    key: 'media',
    label: 'Média das avaliações',
    value: average === null ? '—' : `${formatNumber(average, 1)} valores`,
    hint: average === null ? hintWhenEmpty : 'Média das submissões já avaliadas',
  }
}

// ───────────────────────── Aluno ─────────────────────────
async function studentDashboard(db: Db, userId: string, institutionId: string): Promise<DashboardData> {
  const [projects, experiments, classes, pending, average] = await Promise.all([
    get<{ count: number }>(db, 'SELECT COUNT(*) AS "count" FROM projects WHERE owner_id = ? AND institution_id = ?', userId, institutionId),
    get<{ count: number }>(db, 'SELECT COUNT(*) AS "count" FROM experiments WHERE user_id = ? AND institution_id = ?', userId, institutionId),
    get<{ count: number }>(
      db,
      `SELECT COUNT(*) AS "count" FROM class_enrollments e JOIN classes c ON c.id = e.class_id
       WHERE e.student_id = ? AND c.institution_id = ?`,
      userId,
      institutionId,
    ),
    get<{ count: number }>(
      db,
      `SELECT COUNT(*) AS "count" FROM activities a
       JOIN class_enrollments e ON e.class_id = a.class_id AND e.student_id = ?
       LEFT JOIN submissions s ON s.activity_id = a.id AND s.student_id = e.student_id
       WHERE a.institution_id = ? AND a.status = 'published' AND (s.id IS NULL OR s.status = 'returned')`,
      userId,
      institutionId,
    ),
    getAverageGrade(
      db,
      `SELECT AVG(s.grade) AS average, COUNT(*) AS "count" FROM submissions s
       JOIN activities a ON a.id = s.activity_id
       JOIN class_enrollments e ON e.class_id = a.class_id AND e.student_id = s.student_id
       WHERE s.student_id = ? AND a.institution_id = ? AND s.status = 'graded' AND a.status != 'draft'`,
      userId,
      institutionId,
    ),
  ])

  const stats: DashboardStat[] = [
    { key: 'laboratorios', label: 'Laboratórios disponíveis', value: String(LABS.length), hint: 'Simuladores em 3 áreas de engenharia' },
    { key: 'turmas', label: 'Turmas inscritas', value: String(Number(classes?.count ?? 0)), hint: 'Turmas em que está inscrito' },
    { key: 'projectos', label: 'Projectos de trabalho', value: String(Number(projects?.count ?? 0)), hint: 'Projectos pessoais de estudo' },
    { key: 'experiencias', label: 'Experiências guardadas', value: String(Number(experiments?.count ?? 0)), hint: 'Ensaios registados no simulador' },
    { key: 'actividades-pendentes', label: 'Actividades pendentes', value: String(Number(pending?.count ?? 0)), hint: 'Por submeter ou devolvidas para revisão' },
    formatAverage(average, 'Ainda não há avaliações'),
  ]

  const [deadlines, ownExperiments, ownSubmissions] = await Promise.all([
    mapDeadlines(
      db,
      `SELECT a.id, a.title, a.due_date AS "dueDate", c.name AS "className",
              s.id AS "submissionId", s.status AS "submissionStatus"
       FROM activities a
       JOIN classes c ON c.id = a.class_id
       JOIN class_enrollments e ON e.class_id = a.class_id AND e.student_id = ?
       LEFT JOIN submissions s ON s.activity_id = a.id AND s.student_id = e.student_id
       WHERE a.institution_id = ? AND a.status = 'published' AND a.due_date IS NOT NULL
         AND a.due_date >= ? AND (s.id IS NULL OR s.status = 'returned')
       ORDER BY a.due_date ASC LIMIT 6`,
      [userId, institutionId, deadlineCutoff()],
    ),
    all<{ id: string; title: string; labId: string; projectId: string | null; createdAt: string }>(
      db,
      `SELECT id, title, lab_id AS "labId", project_id AS "projectId", created_at AS "createdAt"
       FROM experiments WHERE user_id = ? AND institution_id = ? ORDER BY created_at DESC LIMIT 4`,
      userId,
      institutionId,
    ),
    all<{
      id: string
      activityId: string
      activityTitle: string
      className: string
      status: SubmissionStatus
      grade: number | null
      submittedAt: string
    }>(
      db,
      `SELECT s.id, s.activity_id AS "activityId", a.title AS "activityTitle", c.name AS "className",
              s.status, s.grade, s.submitted_at AS "submittedAt"
       FROM submissions s
       JOIN activities a ON a.id = s.activity_id
       JOIN classes c ON c.id = a.class_id
       WHERE s.student_id = ? AND s.institution_id = ? AND a.status != 'draft'
       ORDER BY s.submitted_at DESC LIMIT 4`,
      userId,
      institutionId,
    ),
  ])

  const recentItems: DashboardRecent[] = []
  for (const experiment of ownExperiments) {
    const lab = getLab(experiment.labId)
    recentItems.push({
      id: `exp-${experiment.id}`,
      kind: 'experiment',
      title: experiment.title,
      subtitle: `Experiência · ${lab?.title ?? experiment.labId}`,
      date: experiment.createdAt,
      link: experiment.projectId ? `/projectos/${experiment.projectId}` : `/laboratorios/${experiment.labId}/simulador`,
    })
  }
  for (const submission of ownSubmissions) {
    const graded = submission.status === 'graded'
    recentItems.push({
      id: `sub-${submission.id}`,
      kind: graded ? 'grade' : 'submission',
      title: graded
        ? `«${submission.activityTitle}» avaliada com ${formatNumber(Number(submission.grade ?? 0), 1)}`
        : `Submissão em «${submission.activityTitle}»`,
      subtitle: `${submission.className} · ${SUBMISSION_STATUS_LABELS[submission.status]}`,
      date: submission.submittedAt,
      link: `/actividades/${submission.activityId}`,
    })
  }

  return { role: 'student', stats, deadlines, recent: sortRecent(recentItems) }
}

// ───────────────────────── Docente ─────────────────────────
async function teacherDashboard(db: Db, userId: string, institutionId: string): Promise<DashboardData> {
  const [classes, students, published, pending, shared] = await Promise.all([
    get<{ count: number }>(db, 'SELECT COUNT(*) AS "count" FROM classes WHERE teacher_id = ? AND institution_id = ?', userId, institutionId),
    get<{ count: number }>(
      db,
      `SELECT COUNT(DISTINCT e.student_id) AS "count" FROM class_enrollments e
       JOIN classes c ON c.id = e.class_id WHERE c.teacher_id = ? AND c.institution_id = ?`,
      userId,
      institutionId,
    ),
    get<{ count: number }>(
      db,
      `SELECT COUNT(*) AS "count" FROM activities a JOIN classes c ON c.id = a.class_id
       WHERE a.institution_id = ? AND (c.teacher_id = ? OR a.author_id = ?) AND a.status = 'published'`,
      institutionId,
      userId,
      userId,
    ),
    get<{ count: number }>(
      db,
      `SELECT COUNT(*) AS "count" FROM submissions s
       JOIN activities a ON a.id = s.activity_id
       JOIN classes c ON c.id = a.class_id
       WHERE a.institution_id = ? AND (c.teacher_id = ? OR a.author_id = ?) AND s.status = 'submitted'`,
      institutionId,
      userId,
      userId,
    ),
    get<{ count: number }>(
      db,
      'SELECT COUNT(*) AS "count" FROM projects WHERE institution_id = ? AND is_shared = 1',
      institutionId,
    ),
  ])

  const stats: DashboardStat[] = [
    { key: 'turmas', label: 'Turmas', value: String(Number(classes?.count ?? 0)), hint: 'Turmas sob a sua responsabilidade' },
    { key: 'estudantes', label: 'Estudantes', value: String(Number(students?.count ?? 0)), hint: 'Estudantes inscritos nas suas turmas' },
    { key: 'actividades', label: 'Actividades publicadas', value: String(Number(published?.count ?? 0)), hint: 'Actividades activas nas suas turmas' },
    { key: 'submissoes-pendentes', label: 'Submissões por avaliar', value: String(Number(pending?.count ?? 0)), hint: 'Aguardam avaliação ou feedback' },
    { key: 'projectos-partilhados', label: 'Projectos partilhados', value: String(Number(shared?.count ?? 0)), hint: 'Projectos visíveis na instituição' },
  ]

  const [deadlines, pendingSubmissions, ownActivities] = await Promise.all([
    mapDeadlines(
      db,
      `SELECT a.id, a.title, a.due_date AS "dueDate", c.name AS "className",
              NULL AS "submissionId", NULL AS "submissionStatus"
       FROM activities a JOIN classes c ON c.id = a.class_id
       WHERE a.institution_id = ? AND (c.teacher_id = ? OR a.author_id = ?)
         AND a.status = 'published' AND a.due_date IS NOT NULL AND a.due_date >= ?
       ORDER BY a.due_date ASC LIMIT 6`,
      [institutionId, userId, userId, deadlineCutoff()],
    ),
    getScopedSubmissions(db, { institutionId, teacherId: userId, status: 'submitted' }, 5),
    all<{ id: string; title: string; className: string; status: ActivityStatus; updatedAt: string }>(
      db,
      `SELECT a.id, a.title, c.name AS "className", a.status, a.updated_at AS "updatedAt"
       FROM activities a JOIN classes c ON c.id = a.class_id
       WHERE a.institution_id = ? AND (c.teacher_id = ? OR a.author_id = ?)
       ORDER BY a.updated_at DESC LIMIT 4`,
      institutionId,
      userId,
      userId,
    ),
  ])

  const recentItems: DashboardRecent[] = []
  for (const submission of pendingSubmissions) {
    recentItems.push({
      id: `sub-${submission.id}`,
      kind: 'submission',
      title: `${submission.studentName} submeteu «${submission.activityTitle ?? 'actividade'}»`,
      subtitle: `${submission.className ?? ''} · aguarda avaliação`,
      date: submission.submittedAt,
      link: `/actividades/${submission.activityId}`,
    })
  }
  for (const activity of ownActivities) {
    recentItems.push({
      id: `act-${activity.id}`,
      kind: 'activity',
      title: `Actividade «${activity.title}»`,
      subtitle: `${activity.className} · ${activity.status === 'draft' ? 'Rascunho' : activity.status === 'published' ? 'Publicada' : 'Encerrada'}`,
      date: activity.updatedAt,
      link: `/actividades/${activity.id}`,
    })
  }

  return { role: 'teacher', stats, deadlines, recent: sortRecent(recentItems) }
}

// ───────────────────────── Administrador ─────────────────────────
async function adminDashboard(db: Db, institutionId: string): Promise<DashboardData> {
  const count = async (sql: string): Promise<number> => Number((await get<{ count: number }>(db, sql, institutionId))?.count ?? 0)
  const [usersCount, classesCount, projectsCount, experimentsCount, pendingCount] = await Promise.all([
    count('SELECT COUNT(*) AS "count" FROM users WHERE institution_id = ?'),
    count('SELECT COUNT(*) AS "count" FROM classes WHERE institution_id = ?'),
    count('SELECT COUNT(*) AS "count" FROM projects WHERE institution_id = ?'),
    count('SELECT COUNT(*) AS "count" FROM experiments WHERE institution_id = ?'),
    count("SELECT COUNT(*) AS \"count\" FROM submissions WHERE institution_id = ? AND status = 'submitted'"),
  ])
  const stats: DashboardStat[] = [
    { key: 'utilizadores', label: 'Utilizadores', value: String(usersCount), hint: 'Contas activas e suspensas da instituição' },
    { key: 'turmas', label: 'Turmas', value: String(classesCount), hint: 'Turmas em funcionamento' },
    { key: 'projectos', label: 'Projectos', value: String(projectsCount), hint: 'Projectos de trabalho registados' },
    { key: 'experiencias', label: 'Experiências', value: String(experimentsCount), hint: 'Ensaios guardados nos laboratórios' },
    { key: 'submissoes-pendentes', label: 'Submissões por avaliar', value: String(pendingCount), hint: 'Aguardam avaliação dos docentes' },
  ]

  const [deadlines, scopedSubmissions, latestActivities, latestProjects] = await Promise.all([
    mapDeadlines(
      db,
      `SELECT a.id, a.title, a.due_date AS "dueDate", c.name AS "className",
              NULL AS "submissionId", NULL AS "submissionStatus"
       FROM activities a JOIN classes c ON c.id = a.class_id
       WHERE a.institution_id = ? AND a.status = 'published' AND a.due_date IS NOT NULL AND a.due_date >= ?
       ORDER BY a.due_date ASC LIMIT 6`,
      [institutionId, deadlineCutoff()],
    ),
    getScopedSubmissions(db, { institutionId }, 5),
    all<{ id: string; title: string; className: string; status: ActivityStatus; updatedAt: string }>(
      db,
      `SELECT a.id, a.title, c.name AS "className", a.status, a.updated_at AS "updatedAt"
       FROM activities a JOIN classes c ON c.id = a.class_id
       WHERE a.institution_id = ? ORDER BY a.updated_at DESC LIMIT 4`,
      institutionId,
    ),
    all<{ id: string; title: string; ownerName: string; updatedAt: string }>(
      db,
      `SELECT p.id, p.title, u.name AS "ownerName", p.updated_at AS "updatedAt"
       FROM projects p JOIN users u ON u.id = p.owner_id
       WHERE p.institution_id = ? ORDER BY p.updated_at DESC LIMIT 3`,
      institutionId,
    ),
  ])

  const recentItems: DashboardRecent[] = []
  for (const submission of scopedSubmissions) {
    const graded = submission.status === 'graded'
    recentItems.push({
      id: `sub-${submission.id}`,
      kind: graded ? 'grade' : 'submission',
      title: graded
        ? `«${submission.activityTitle ?? 'Actividade'}» avaliada com ${formatNumber(Number(submission.grade ?? 0), 1)}`
        : `${submission.studentName} submeteu «${submission.activityTitle ?? 'actividade'}»`,
      subtitle: `${submission.className ?? ''} · ${SUBMISSION_STATUS_LABELS[submission.status]}`,
      date: submission.gradedAt ?? submission.submittedAt,
      link: `/actividades/${submission.activityId}`,
    })
  }
  for (const activity of latestActivities) {
    recentItems.push({
      id: `act-${activity.id}`,
      kind: 'activity',
      title: `Actividade «${activity.title}»`,
      subtitle: `${activity.className} · ${activity.status === 'draft' ? 'Rascunho' : activity.status === 'published' ? 'Publicada' : 'Encerrada'}`,
      date: activity.updatedAt,
      link: `/actividades/${activity.id}`,
    })
  }
  for (const project of latestProjects) {
    recentItems.push({
      id: `proj-${project.id}`,
      kind: 'project',
      title: `Projecto «${project.title}»`,
      subtitle: `Actualizado por ${project.ownerName}`,
      date: project.updatedAt,
      link: `/projectos/${project.id}`,
    })
  }

  return { role: 'admin', stats, deadlines, recent: sortRecent(recentItems) }
}

// ───────────────────────── Superadministrador ─────────────────────────
async function superadminDashboard(db: Db): Promise<DashboardData> {
  const count = async (table: string): Promise<number> =>
    Number((await get<{ count: number }>(db, `SELECT COUNT(*) AS "count" FROM ${table}`))?.count ?? 0)
  const [institutionsCount, activeUsers, classesCount, projectsCount, experimentsCount] = await Promise.all([
    count('institutions'),
    get<{ count: number }>(db, "SELECT COUNT(*) AS \"count\" FROM users WHERE status = 'active'"),
    count('classes'),
    count('projects'),
    count('experiments'),
  ])
  const stats: DashboardStat[] = [
    { key: 'instituicoes', label: 'Instituições', value: String(institutionsCount), hint: 'Instituições registadas na plataforma' },
    { key: 'contas', label: 'Contas activas', value: String(Number(activeUsers?.count ?? 0)), hint: 'Utilizadores com acesso activo' },
    { key: 'turmas', label: 'Turmas', value: String(classesCount), hint: 'Turmas em todas as instituições' },
    { key: 'projectos', label: 'Projectos', value: String(projectsCount), hint: 'Projectos de trabalho registados' },
    { key: 'experiencias', label: 'Experiências', value: String(experimentsCount), hint: 'Ensaios guardados nos laboratórios' },
  ]

  const [institutions, users] = await Promise.all([
    all<{ id: string; name: string; slug: string; plan: keyof typeof PLAN_LABELS; createdAt: string; users: number }>(
      db,
      `SELECT i.id, i.name, i.slug, i.plan, i.created_at AS "createdAt",
              (SELECT COUNT(*) FROM users u WHERE u.institution_id = i.id) AS users
       FROM institutions i ORDER BY i.created_at DESC LIMIT 5`,
    ),
    all<{ id: string; name: string; email: string; role: Role; institutionName: string | null; createdAt: string }>(
      db,
      `SELECT u.id, u.name, u.email, u.role, i.name AS "institutionName", u.created_at AS "createdAt"
       FROM users u LEFT JOIN institutions i ON i.id = u.institution_id
       ORDER BY u.created_at DESC LIMIT 5`,
    ),
  ])

  const recentItems: DashboardRecent[] = []
  for (const institution of institutions) {
    recentItems.push({
      id: `inst-${institution.id}`,
      kind: 'institution',
      title: institution.name,
      subtitle: `${PLAN_LABELS[institution.plan]} · ${Number(institution.users)} utilizador(es)`,
      date: institution.createdAt,
      link: '/instituicoes',
    })
  }
  for (const user of users) {
    recentItems.push({
      id: `usr-${user.id}`,
      kind: 'user',
      title: `Conta criada: ${user.name}`,
      subtitle: `${ROLE_LABELS[user.role]}${user.institutionName ? ` · ${user.institutionName}` : ''}`,
      date: user.createdAt,
      link: user.role === 'superadmin' ? '/configuracoes' : '/utilizadores',
    })
  }

  return { role: 'superadmin', stats, deadlines: [], recent: sortRecent(recentItems) }
}

export function registerDashboardRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/dashboard', { preHandler: [app.authenticate] }, async (request): Promise<DashboardData> => {
    const account = getAccount(request)
    if (account.role === 'superadmin') return superadminDashboard(db)
    if (!account.institutionId) {
      return { role: account.role, stats: [], deadlines: [], recent: [] }
    }
    if (account.role === 'student') return studentDashboard(db, account.id, account.institutionId)
    if (account.role === 'teacher') return teacherDashboard(db, account.id, account.institutionId)
    return adminDashboard(db, account.institutionId)
  })
}
