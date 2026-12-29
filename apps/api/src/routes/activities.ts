import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Activity, ActivityDetail, ActivityStatus, Submission } from '@engilab/shared'
import { formatNumber, getLab, normalizeText } from '@engilab/shared'
import {
  all,
  createNotification,
  get,
  logAudit,
  newId,
  nowIso,
  run,
  type Db,
} from '../db.js'
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
  parse,
  requireInstitution,
  type Account,
} from '../http.js'
import {
  ACTIVITY_SELECT,
  attachStudentSubmissions,
  getActivityById,
  getClassAccess,
  getSubmissionById,
  getSubmissionByActivityStudent,
  getSubmissionsForActivity,
  mapActivity,
} from '../queries.js'
import { isoDateSchema, nonEmptyText, optionalText } from '../validation.js'

type StaffAccount = Account & { institutionId: string }

interface ActivityAccessRow {
  id: string
  institutionId: string
  classId: string
  className: string
  authorId: string
  teacherId: string
  status: ActivityStatus
  maxGrade: number
}

function getActivityAccess(db: Db, activityId: string): ActivityAccessRow | undefined {
  return get<ActivityAccessRow>(
    db,
    `SELECT a.id, a.institution_id AS institutionId, a.class_id AS classId, c.name AS className,
            a.author_id AS authorId, c.teacher_id AS teacherId, a.status, a.max_grade AS maxGrade
     FROM activities a JOIN classes c ON c.id = a.class_id
     WHERE a.id = ?`,
    activityId,
  )
}

/** A administração da instituição ou o docente responsável pela turma/actividade podem geri-la. */
function assertCanManageActivity(account: StaffAccount, access: ActivityAccessRow): void {
  if (account.role === 'admin') return
  if (account.role === 'teacher' && (access.teacherId === account.id || access.authorId === account.id)) return
  throw forbidden('Apenas o docente responsável pela turma ou a administração pode gerir esta actividade.')
}

function notifyClassStudents(
  db: Db,
  activity: { id: string; institutionId: string; classId: string; title: string; className: string },
): number {
  const students = all<{ studentId: string }>(
    db,
    'SELECT student_id AS studentId FROM class_enrollments WHERE class_id = ?',
    activity.classId,
  )
  for (const student of students) {
    createNotification(db, {
      institutionId: activity.institutionId,
      userId: student.studentId,
      title: 'Nova actividade publicada',
      body: `Foi publicada a actividade «${activity.title}» na turma ${activity.className}.`,
      type: 'activity',
      link: `/actividades/${activity.id}`,
    })
  }
  return students.length
}

export function registerActivityRoutes(app: FastifyInstance, db: Db): void {
  // ───────────────────────── Actividades ─────────────────────────
  app.get('/api/activities', { preHandler: [app.authenticate] }, async (request): Promise<Activity[]> => {
    const account = requireInstitution(request)
    const query = parse(
      z.object({
        classId: z.string().optional(),
        status: z.enum(['draft', 'published', 'closed']).optional(),
        labId: z.string().optional(),
        q: z.string().optional(),
      }),
      request.query,
    )
    const conditions = ['a.institution_id = ?']
    const params: string[] = [account.institutionId]

    if (account.role === 'student') {
      conditions.push("a.status != 'draft'")
      conditions.push(
        'EXISTS (SELECT 1 FROM class_enrollments e WHERE e.class_id = a.class_id AND e.student_id = ?)',
      )
      params.push(account.id)
    } else if (account.role === 'teacher') {
      conditions.push('(c.teacher_id = ? OR a.author_id = ?)')
      params.push(account.id, account.id)
    }

    if (query.classId) {
      conditions.push('a.class_id = ?')
      params.push(query.classId)
    }
    if (query.status && account.role !== 'student') {
      conditions.push('a.status = ?')
      params.push(query.status)
    }
    if (query.labId) {
      conditions.push('a.lab_id = ?')
      params.push(query.labId)
    }

    let activities = all<Parameters<typeof mapActivity>[0]>(
      db,
      `${ACTIVITY_SELECT} WHERE ${conditions.join(' AND ')}
       ORDER BY CASE a.status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, a.due_date IS NULL, a.due_date ASC, a.created_at DESC`,
      ...params,
    ).map(mapActivity)

    const term = normalizeText(query.q ?? '')
    if (term) {
      activities = activities.filter((activity) =>
        normalizeText(`${activity.title} ${activity.description} ${activity.className} ${activity.courseName ?? ''}`).includes(term),
      )
    }
    if (account.role === 'student') {
      attachStudentSubmissions(db, activities, account.id)
    }
    return activities
  })

  app.get('/api/activities/:id', { preHandler: [app.authenticate] }, async (request): Promise<ActivityDetail> => {
    const account = requireInstitution(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const activity = getActivityById(db, id)
    if (!activity || activity.institutionId !== account.institutionId) {
      throw notFound('Actividade não encontrada.')
    }
    const access = getActivityAccess(db, id)
    if (!access) throw notFound('Actividade não encontrada.')

    if (account.role === 'student') {
      if (access.status === 'draft') throw notFound('Actividade não encontrada.')
      const enrolled = get<{ studentId: string }>(
        db,
        'SELECT student_id AS studentId FROM class_enrollments WHERE class_id = ? AND student_id = ?',
        access.classId,
        account.id,
      )
      if (!enrolled) throw forbidden('Não está inscrito na turma desta actividade.')
      activity.mySubmission = getSubmissionByActivityStudent(db, id, account.id)
      return { ...activity, submissions: undefined }
    }

    assertCanManageActivity(account, access)
    return { ...activity, submissions: getSubmissionsForActivity(db, id) }
  })

  app.post('/api/activities', { preHandler: [app.authenticate] }, async (request, reply): Promise<ActivityDetail> => {
    const account = requireInstitution(request)
    if (account.role !== 'teacher' && account.role !== 'admin') {
      throw forbidden('Apenas docentes ou administradores podem criar actividades.')
    }
    const body = parse(
      z.object({
        classId: nonEmptyText('Turma', 80),
        title: nonEmptyText('Título da actividade', 180),
        description: optionalText(5000),
        labId: z.string().trim().nullable().optional(),
        maxGrade: z.number().min(0.1, 'A nota máxima deve ser superior a zero.').max(100, 'A nota máxima não pode exceder 100.').optional().default(20),
        dueDate: z.union([isoDateSchema, z.null()]).optional(),
        status: z.enum(['draft', 'published', 'closed']).optional().default('published'),
      }),
      request.body,
    )

    const cls = getClassAccess(db, body.classId)
    if (!cls || cls.institutionId !== account.institutionId) {
      throw badRequest('A turma seleccionada não existe nesta instituição.')
    }
    if (account.role === 'teacher' && cls.teacherId !== account.id) {
      throw forbidden('Só pode criar actividades nas suas próprias turmas.')
    }
    const labId = body.labId ? body.labId : null
    if (labId && !getLab(labId)) throw badRequest('Laboratório associado inválido.')

    const id = newId()
    const now = nowIso()
    const dueDate = body.dueDate ? new Date(body.dueDate).toISOString() : null
    run(
      db,
      `INSERT INTO activities (id, institution_id, class_id, author_id, title, description, lab_id, max_grade, due_date, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      account.institutionId,
      cls.id,
      account.id,
      body.title,
      body.description,
      labId,
      body.maxGrade,
      dueDate,
      body.status,
      now,
      now,
    )
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'activity.create',
      entity: 'activity',
      entityId: id,
      details: { classId: cls.id, status: body.status },
    })
    if (body.status === 'published') {
      notifyClassStudents(db, {
        id,
        institutionId: account.institutionId,
        classId: cls.id,
        title: body.title,
        className: cls.name,
      })
    }
    const created = getActivityById(db, id)
    if (!created) throw notFound()
    reply.code(201)
    return { ...created, submissions: [] }
  })

  app.patch('/api/activities/:id', { preHandler: [app.authenticate] }, async (request): Promise<ActivityDetail> => {
    const account = requireInstitution(request)
    if (account.role !== 'teacher' && account.role !== 'admin') {
      throw forbidden('Apenas docentes ou administradores podem alterar actividades.')
    }
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const access = getActivityAccess(db, id)
    if (!access || access.institutionId !== account.institutionId) {
      throw notFound('Actividade não encontrada.')
    }
    assertCanManageActivity(account, access)

    const body = parse(
      z.object({
        title: nonEmptyText('Título da actividade', 180).optional(),
        description: optionalText(5000).optional(),
        labId: z.string().trim().nullable().optional(),
        maxGrade: z.number().min(0.1).max(100).optional(),
        dueDate: z.union([isoDateSchema, z.null()]).optional(),
        status: z.enum(['draft', 'published', 'closed']).optional(),
      }),
      request.body,
    )

    const current = getActivityById(db, id)
    if (!current) throw notFound('Actividade não encontrada.')
    const nextLabId = body.labId === undefined ? current.labId : body.labId ? body.labId : null
    if (nextLabId && !getLab(nextLabId)) throw badRequest('Laboratório associado inválido.')
    const nextDueDate =
      body.dueDate === undefined ? current.dueDate : body.dueDate ? new Date(body.dueDate).toISOString() : null
    const nextStatus = body.status ?? current.status

    run(
      db,
      `UPDATE activities SET title = ?, description = ?, lab_id = ?, max_grade = ?, due_date = ?, status = ?, updated_at = ?
       WHERE id = ?`,
      body.title ?? current.title,
      body.description ?? current.description,
      nextLabId,
      body.maxGrade ?? current.maxGrade,
      nextDueDate,
      nextStatus,
      nowIso(),
      id,
    )
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'activity.update',
      entity: 'activity',
      entityId: id,
    })
    if (current.status !== 'published' && nextStatus === 'published') {
      notifyClassStudents(db, {
        id,
        institutionId: account.institutionId,
        classId: access.classId,
        title: body.title ?? current.title,
        className: access.className,
      })
    }
    const updated = getActivityById(db, id)
    if (!updated) throw notFound()
    return { ...updated, submissions: getSubmissionsForActivity(db, id) }
  })

  app.delete('/api/activities/:id', { preHandler: [app.authenticate] }, async (request) => {
    const account = requireInstitution(request)
    if (account.role !== 'teacher' && account.role !== 'admin') {
      throw forbidden('Apenas docentes ou administradores podem eliminar actividades.')
    }
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const access = getActivityAccess(db, id)
    if (!access || access.institutionId !== account.institutionId) {
      throw notFound('Actividade não encontrada.')
    }
    assertCanManageActivity(account, access)
    run(db, 'DELETE FROM activities WHERE id = ?', id)
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'activity.delete',
      entity: 'activity',
      entityId: id,
    })
    return { message: 'Actividade eliminada com sucesso.' }
  })

  // ───────────────────────── Submissões ─────────────────────────
  app.post('/api/activities/:id/submissions', { preHandler: [app.authenticate] }, async (request, reply): Promise<Submission> => {
    const account = requireInstitution(request)
    if (account.role !== 'student') {
      throw forbidden('Apenas estudantes podem submeter actividades.')
    }
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const activity = getActivityById(db, id)
    if (!activity || activity.institutionId !== account.institutionId) {
      throw notFound('Actividade não encontrada.')
    }
    if (activity.status !== 'published') {
      throw badRequest('Esta actividade não está aberta a submissões.')
    }
    const access = getActivityAccess(db, id)
    if (!access) throw notFound('Actividade não encontrada.')
    const enrolled = get<{ studentId: string }>(
      db,
      'SELECT student_id AS studentId FROM class_enrollments WHERE class_id = ? AND student_id = ?',
      access.classId,
      account.id,
    )
    if (!enrolled) throw forbidden('Não está inscrito na turma desta actividade.')

    const body = parse(
      z.object({
        content: z.string().trim().max(10000, 'O texto da submissão é demasiado longo.').optional().default(''),
        projectId: z.string().trim().min(1).nullable().optional(),
      }),
      request.body,
    )
    const projectId = body.projectId ? body.projectId : null
    if (!body.content && !projectId) {
      throw badRequest('Descreva o trabalho realizado ou associe um projecto à submissão.')
    }
    if (projectId) {
      const project = get<{ id: string; ownerId: string; institutionId: string }>(
        db,
        'SELECT id, owner_id AS ownerId, institution_id AS institutionId FROM projects WHERE id = ?',
        projectId,
      )
      if (!project || project.institutionId !== account.institutionId) {
        throw badRequest('O projecto seleccionado não existe.')
      }
      if (project.ownerId !== account.id) {
        throw forbidden('Só pode associar projectos próprios à submissão.')
      }
    }

    const existing = get<{ id: string; status: string }>(
      db,
      'SELECT id, status FROM submissions WHERE activity_id = ? AND student_id = ?',
      id,
      account.id,
    )
    if (existing && existing.status === 'graded') {
      throw conflict('A submissão já foi avaliada e não pode ser alterada.')
    }
    const now = nowIso()
    let submissionId: string
    if (existing) {
      submissionId = existing.id
      run(
        db,
        `UPDATE submissions SET content = ?, project_id = ?, status = 'submitted', grade = NULL, feedback = NULL,
                submitted_at = ?, graded_at = NULL, graded_by = NULL
         WHERE id = ?`,
        body.content,
        projectId,
        now,
        submissionId,
      )
    } else {
      submissionId = newId()
      run(
        db,
        `INSERT INTO submissions (id, institution_id, activity_id, student_id, content, project_id, status, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, 'submitted', ?)`,
        submissionId,
        account.institutionId,
        id,
        account.id,
        body.content,
        projectId,
        now,
      )
    }

    const student = get<{ name: string }>(db, 'SELECT name FROM users WHERE id = ?', account.id)
    createNotification(db, {
      institutionId: account.institutionId,
      userId: activity.authorId,
      title: existing ? 'Submissão actualizada' : 'Nova submissão',
      body: `${student?.name ?? 'Um estudante'} submeteu «${activity.title}» e aguarda avaliação.`,
      type: 'submission',
      link: `/actividades/${activity.id}`,
    })
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: existing ? 'submission.resubmit' : 'submission.create',
      entity: 'submission',
      entityId: submissionId,
      details: { activityId: id },
    })
    const created = getSubmissionById(db, submissionId)
    if (!created) throw notFound()
    reply.code(existing ? 200 : 201)
    return created
  })

  app.get('/api/activities/:id/submissions', { preHandler: [app.authenticate] }, async (request): Promise<Submission[]> => {
    const account = requireInstitution(request)
    if (account.role !== 'teacher' && account.role !== 'admin') {
      throw forbidden('Apenas docentes ou administradores podem consultar submissões.')
    }
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const access = getActivityAccess(db, id)
    if (!access || access.institutionId !== account.institutionId) {
      throw notFound('Actividade não encontrada.')
    }
    assertCanManageActivity(account, access)
    return getSubmissionsForActivity(db, id)
  })

  app.patch('/api/submissions/:id/grade', { preHandler: [app.authenticate] }, async (request): Promise<Submission> => {
    const account = requireInstitution(request)
    if (account.role !== 'teacher' && account.role !== 'admin') {
      throw forbidden('Apenas docentes ou administradores podem avaliar submissões.')
    }
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const row = get<{
      id: string
      institutionId: string
      activityId: string
      studentId: string
      status: string
    }>(
      db,
      `SELECT id, institution_id AS institutionId, activity_id AS activityId, student_id AS studentId, status
       FROM submissions WHERE id = ?`,
      id,
    )
    if (!row || row.institutionId !== account.institutionId) {
      throw notFound('Submissão não encontrada.')
    }
    const access = getActivityAccess(db, row.activityId)
    if (!access) throw notFound('Actividade não encontrada.')
    assertCanManageActivity(account, access)
    const activity = getActivityById(db, row.activityId)
    if (!activity) throw notFound('Actividade não encontrada.')

    const body = parse(
      z.object({
        status: z.enum(['graded', 'returned']).optional().default('graded'),
        grade: z.number().min(0, 'A nota não pode ser negativa.').max(access.maxGrade, `A nota não pode exceder ${access.maxGrade}.`).nullable().optional(),
        feedback: optionalText(4000).optional(),
      }),
      request.body,
    )
    if (body.status === 'graded' && (body.grade === undefined || body.grade === null)) {
      throw badRequest('Informe a nota atribuída (entre 0 e a nota máxima).')
    }
    const grade = body.status === 'graded' ? (body.grade ?? null) : null
    const feedback = body.feedback === undefined ? null : body.feedback || null
    const now = nowIso()
    run(
      db,
      `UPDATE submissions SET status = ?, grade = ?, feedback = ?, graded_at = ?, graded_by = ? WHERE id = ?`,
      body.status,
      grade,
      feedback,
      now,
      account.id,
      id,
    )

    if (body.status === 'graded') {
      createNotification(db, {
        institutionId: account.institutionId,
        userId: row.studentId,
        title: 'Actividade avaliada',
        body: `A sua submissão em «${activity.title}» foi avaliada com ${formatNumber(Number(grade ?? 0), 1)}/${activity.maxGrade}.`,
        type: 'grade',
        link: `/actividades/${activity.id}`,
      })
    } else {
      createNotification(db, {
        institutionId: account.institutionId,
        userId: row.studentId,
        title: 'Submissão devolvida para revisão',
        body: `A sua submissão em «${activity.title}» foi devolvida para revisão. Consulte o feedback e volte a submeter.`,
        type: 'grade',
        link: `/actividades/${activity.id}`,
      })
    }
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: body.status === 'graded' ? 'submission.grade' : 'submission.return',
      entity: 'submission',
      entityId: id,
      details: { grade, activityId: row.activityId },
    })
    const updated = getSubmissionById(db, id)
    if (!updated) throw notFound()
    return updated
  })
}
