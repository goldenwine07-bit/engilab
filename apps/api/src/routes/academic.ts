import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { ClassDetail, ClassRoom, ClassStudent, ClassStudentsResponse, Course, Role } from '@engilab/shared'
import { all, get, logAudit, newId, nowIso, run, type Db } from '../db.js'
import {
  badRequest,
  conflict,
  forbidden,
  getAccount,
  notFound,
  parse,
  requireInstitution,
  roleGuard,
  type Account,
} from '../http.js'
import { createInvitation, listPendingInvitationsForClass } from '../accounts.js'
import { getActivitiesForClass, getClassAccess } from '../queries.js'
import { emailSchema, nameSchema, nonEmptyText, optionalText } from '../validation.js'

const CLASS_SELECT_BASE = `
  SELECT c.id, c.institution_id AS institutionId, c.name, c.academic_year AS academicYear, c.semester, c.description,
         c.course_id AS courseId, co.name AS courseName, co.code AS courseCode,
         c.teacher_id AS teacherId, u.name AS teacherName, c.created_at AS createdAt,
         (SELECT COUNT(*) FROM class_enrollments e WHERE e.class_id = c.id) AS studentCount,
         (SELECT COUNT(*) FROM activities a WHERE a.class_id = c.id AND a.status != 'draft') AS activityCount
  FROM classes c
  JOIN courses co ON co.id = c.course_id
  JOIN users u ON u.id = c.teacher_id
`

interface ClassRow {
  id: string
  institutionId: string
  name: string
  academicYear: string
  semester: string | null
  description: string
  courseId: string
  courseName: string
  courseCode: string
  teacherId: string
  teacherName: string
  createdAt: string
  studentCount: number
  activityCount: number
}

function mapClass(row: ClassRow): ClassRoom {
  return {
    ...row,
    semester: row.semester ?? null,
    studentCount: Number(row.studentCount),
    activityCount: Number(row.activityCount),
  }
}

function getClassRoom(db: Db, classId: string, includeAllActivitiesForStaff = true): ClassRoom {
  const row = get<ClassRow>(db, `${CLASS_SELECT_BASE} WHERE c.id = ?`, classId)
  if (!row) throw notFound('Turma não encontrada.')
  const mapped = mapClass(row)
  if (includeAllActivitiesForStaff) {
    const count = get<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM activities WHERE class_id = ?', classId)
    mapped.activityCount = Number(count?.count ?? 0)
  }
  return mapped
}

/** Verifica se a conta pode Gerir (editar) a turma: administrador da instituição ou professor titular. */
function assertCanManageClass(db: Db, account: Account & { institutionId: string }, classId: string): ClassAccessRow {
  const cls = getClassAccess(db, classId)
  if (!cls || cls.institutionId !== account.institutionId) throw notFound('Turma não encontrada.')
  if (account.role === 'admin') return cls
  if (account.role === 'teacher' && cls.teacherId === account.id) return cls
  throw forbidden('Apenas o professor titular da turma ou a administração pode gerir esta turma.')
}

type ClassAccessRow = ReturnType<typeof getClassAccess> & object

function assertClassReadAccess(db: Db, account: Account, classId: string): { cls: ReturnType<typeof getClassAccess> & object; enrolled: boolean } {
  const cls = getClassAccess(db, classId)
  if (!cls || cls.institutionId !== account.institutionId) throw notFound('Turma não encontrada.')
  if (account.role === 'admin') return { cls, enrolled: false }
  if (account.role === 'teacher') {
    if (cls.teacherId !== account.id) throw forbidden('Esta turma pertence a outro docente.')
    return { cls, enrolled: false }
  }
  if (account.role === 'student') {
    const enrollment = get<{ studentId: string }>(
      db,
      'SELECT student_id AS studentId FROM class_enrollments WHERE class_id = ? AND student_id = ?',
      classId,
      account.id,
    )
    if (!enrollment) throw forbidden('Não está inscrito nesta turma.')
    return { cls, enrolled: true }
  }
  throw forbidden()
}

function listStudents(db: Db, classId: string): ClassStudent[] {
  return all<ClassStudent>(
    db,
    `SELECT u.id, u.name, u.email, u.avatar_url AS avatarUrl, u.status, e.enrolled_at AS enrolledAt
     FROM class_enrollments e JOIN users u ON u.id = e.student_id
     WHERE e.class_id = ? ORDER BY u.name`,
    classId,
  )
}

function classStudentsResponse(db: Db, classId: string): ClassStudentsResponse {
  return {
    students: listStudents(db, classId),
    invitations: listPendingInvitationsForClass(db, classId),
  }
}

export function registerAcademicRoutes(app: FastifyInstance, db: Db): void {
  // ───────────────────────── Cursos ─────────────────────────
  app.get('/api/courses', { preHandler: [app.authenticate] }, async (request): Promise<Course[]> => {
    const account = requireInstitution(request)
    return all<Course>(
      db,
      `SELECT co.id, co.name, co.code, co.created_at AS createdAt,
              (SELECT COUNT(*) FROM classes c WHERE c.course_id = co.id) AS classCount
       FROM courses co WHERE co.institution_id = ? ORDER BY co.name`,
      account.institutionId,
    )
  })

  app.post(
    '/api/courses',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request, reply): Promise<Course> => {
      const account = requireInstitution(request)
      const body = parse(
        z.object({
          name: nonEmptyText('Nome do curso', 160),
          code: z.string().trim().min(2, 'O código do curso deve ter pelo menos 2 caracteres.').max(12).transform((v) => v.toUpperCase()),
        }),
        request.body,
      )
      const existing = get<{ id: string }>(
        db,
        'SELECT id FROM courses WHERE institution_id = ? AND code = ?',
        account.institutionId,
        body.code,
      )
      if (existing) throw conflict('Já existe um curso com este código na instituição.')
      const id = newId()
      const createdAt = nowIso()
      run(
        db,
        'INSERT INTO courses (id, institution_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)',
        id,
        account.institutionId,
        body.name,
        body.code,
        createdAt,
      )
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'course.create',
        entity: 'course',
        entityId: id,
      })
      reply.code(201)
      return { id, name: body.name, code: body.code, createdAt, classCount: 0 }
    },
  )

  app.patch(
    '/api/courses/:id',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request): Promise<Course> => {
      const account = requireInstitution(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const body = parse(
        z.object({
          name: nonEmptyText('Nome do curso', 160).optional(),
          code: z.string().trim().min(2).max(12).transform((v) => v.toUpperCase()).optional(),
        }),
        request.body,
      )
      const current = get<{ id: string; name: string; code: string; createdAt: string }>(
        db,
        'SELECT id, name, code, created_at AS createdAt FROM courses WHERE id = ? AND institution_id = ?',
        id,
        account.institutionId,
      )
      if (!current) throw notFound('Curso não encontrado.')
      const nextCode = body.code ?? current.code
      if (nextCode !== current.code) {
        const duplicate = get<{ id: string }>(
          db,
          'SELECT id FROM courses WHERE institution_id = ? AND code = ? AND id != ?',
          account.institutionId,
          nextCode,
          id,
        )
        if (duplicate) throw conflict('Já existe um curso com este código na instituição.')
      }
      run(db, 'UPDATE courses SET name = ?, code = ? WHERE id = ?', body.name ?? current.name, nextCode, id)
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'course.update',
        entity: 'course',
        entityId: id,
      })
      const count = get<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM classes WHERE course_id = ?', id)
      return {
        id,
        name: body.name ?? current.name,
        code: nextCode,
        createdAt: current.createdAt,
        classCount: Number(count?.count ?? 0),
      }
    },
  )

  app.delete(
    '/api/courses/:id',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request) => {
      const account = requireInstitution(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const current = get<{ id: string }>(db, 'SELECT id FROM courses WHERE id = ? AND institution_id = ?', id, account.institutionId)
      if (!current) throw notFound('Curso não encontrado.')
      const classes = get<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM classes WHERE course_id = ?', id)
      if (Number(classes?.count ?? 0) > 0) {
        throw conflict('Não é possível eliminar um curso que possui turmas associadas.')
      }
      run(db, 'DELETE FROM courses WHERE id = ?', id)
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'course.delete',
        entity: 'course',
        entityId: id,
      })
      return { message: 'Curso eliminado com sucesso.' }
    },
  )

  // ───────────────────────── Turmas ─────────────────────────
  app.get('/api/classes', { preHandler: [app.authenticate] }, async (request): Promise<ClassRoom[]> => {
    const account = requireInstitution(request)
    if (account.role === 'admin') {
      return all<ClassRow>(db, `${CLASS_SELECT_BASE} WHERE c.institution_id = ? ORDER BY c.created_at DESC`, account.institutionId).map(
        (row) => mapClass(row),
      )
    }
    if (account.role === 'teacher') {
      const rows = all<ClassRow>(
        db,
        `${CLASS_SELECT_BASE} WHERE c.institution_id = ? AND c.teacher_id = ? ORDER BY c.created_at DESC`,
        account.institutionId,
        account.id,
      )
      return rows.map((row) => ({ ...mapClass(row), enrolled: false }))
    }
    const rows = all<ClassRow>(
      db,
      `${CLASS_SELECT_BASE}
       JOIN class_enrollments enr ON enr.class_id = c.id AND enr.student_id = ?
       WHERE c.institution_id = ? ORDER BY c.created_at DESC`,
      account.id,
      account.institutionId,
    )
    return rows.map((row) => ({ ...mapClass(row), enrolled: true }))
  })

  app.post(
    '/api/classes',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request, reply): Promise<ClassRoom> => {
      const account = requireInstitution(request)
      const body = parse(
        z.object({
          name: nonEmptyText('Nome da turma', 140),
          courseId: z.string().min(1, 'Seleccione um curso.'),
          academicYear: nonEmptyText('Ano académico', 20),
          semester: optionalText(40),
          description: optionalText(1000),
          teacherId: z.string().optional(),
        }),
        request.body,
      )
      const course = get<{ id: string }>(
        db,
        'SELECT id FROM courses WHERE id = ? AND institution_id = ?',
        body.courseId,
        account.institutionId,
      )
      if (!course) throw badRequest('O curso seleccionado não existe nesta instituição.')

      let teacherId = account.id
      if (account.role === 'admin' && body.teacherId) {
        const teacher = get<{ id: string; status: string }>(
          db,
          "SELECT id, status FROM users WHERE id = ? AND institution_id = ? AND role IN ('teacher','admin')",
          body.teacherId,
          account.institutionId,
        )
        if (!teacher || teacher.status !== 'active') throw badRequest('Docente inválido para esta instituição.')
        teacherId = teacher.id
      }

      const id = newId()
      run(
        db,
        `INSERT INTO classes (id, institution_id, course_id, teacher_id, name, academic_year, semester, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        account.institutionId,
        body.courseId,
        teacherId,
        body.name,
        body.academicYear,
        body.semester || null,
        body.description,
        nowIso(),
      )
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'class.create',
        entity: 'class',
        entityId: id,
      })
      reply.code(201)
      return getClassRoom(db, id)
    },
  )

  app.get('/api/classes/:id', { preHandler: [app.authenticate] }, async (request): Promise<ClassDetail> => {
    const account = getAccount(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const { enrolled } = assertClassReadAccess(db, account, id)
    const room = getClassRoom(db, id, account.role !== 'student')
    const students = listStudents(db, id)
    const activities = getActivitiesForClass(db, id, {
      includeDrafts: account.role !== 'student',
      studentId: account.role === 'student' ? account.id : undefined,
    })
    return {
      ...room,
      activityCount: activities.length,
      enrolled: account.role === 'student' ? enrolled : undefined,
      students,
      invitations: account.role === 'student' ? [] : listPendingInvitationsForClass(db, id),
      activities,
    }
  })

  app.patch(
    '/api/classes/:id',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request): Promise<ClassRoom> => {
      const account = requireInstitution(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      assertCanManageClass(db, account, id)
      const body = parse(
        z.object({
          name: nonEmptyText('Nome da turma', 140).optional(),
          courseId: z.string().optional(),
          academicYear: nonEmptyText('Ano académico', 20).optional(),
          semester: optionalText(40).optional(),
          description: optionalText(1000).optional(),
          teacherId: z.string().optional(),
        }),
        request.body,
      )
      const current = get<{
        name: string
        courseId: string
        academicYear: string
        semester: string | null
        description: string
        teacherId: string
      }>(
        db,
        `SELECT name, course_id AS courseId, academic_year AS academicYear, semester, description, teacher_id AS teacherId
         FROM classes WHERE id = ?`,
        id,
      )
      if (!current) throw notFound('Turma não encontrada.')
      let teacherId = current.teacherId
      if (body.teacherId && body.teacherId !== current.teacherId) {
        if (account.role !== 'admin') throw forbidden('Apenas a administração pode alterar o docente titular.')
        const teacher = get<{ id: string; status: string }>(
          db,
          "SELECT id, status FROM users WHERE id = ? AND institution_id = ? AND role IN ('teacher','admin') AND status = 'active'",
          body.teacherId,
          account.institutionId,
        )
        if (!teacher) throw badRequest('Docente inválido para esta instituição.')
        teacherId = teacher.id
      }
      if (body.courseId && body.courseId !== current.courseId) {
        const course = get<{ id: string }>(
          db,
          'SELECT id FROM courses WHERE id = ? AND institution_id = ?',
          body.courseId,
          account.institutionId,
        )
        if (!course) throw badRequest('O curso seleccionado não existe nesta instituição.')
      }
      run(
        db,
        `UPDATE classes SET name = ?, course_id = ?, academic_year = ?, semester = ?, description = ?, teacher_id = ? WHERE id = ?`,
        body.name ?? current.name,
        body.courseId ?? current.courseId,
        body.academicYear ?? current.academicYear,
        body.semester === undefined ? current.semester : body.semester || null,
        body.description ?? current.description,
        teacherId,
        id,
      )
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'class.update',
        entity: 'class',
        entityId: id,
      })
      return getClassRoom(db, id)
    },
  )

  app.delete(
    '/api/classes/:id',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request) => {
      const account = requireInstitution(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      assertCanManageClass(db, account, id)
      run(db, 'DELETE FROM classes WHERE id = ?', id)
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'class.delete',
        entity: 'class',
        entityId: id,
      })
      return { message: 'Turma eliminada com sucesso.' }
    },
  )

  // Adiciona um estudante à turma. Se já existir conta de estudante na instituição, inscreve-o;
  // caso contrário, cria um convite pré-registo — o estudante só terá conta depois de se registar com este e-mail.
  app.post(
    '/api/classes/:id/students',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request, reply): Promise<ClassStudentsResponse> => {
      const account = requireInstitution(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      assertCanManageClass(db, account, id)
      const body = parse(z.object({ email: emailSchema, name: nameSchema.optional() }), request.body)
      const existing = get<{ id: string; role: Role; status: string; institutionId: string }>(
        db,
        'SELECT id, role, status, institution_id AS institutionId FROM users WHERE email = ?',
        body.email,
      )
      if (existing) {
        if (existing.institutionId !== account.institutionId) {
          throw notFound('Não é possível adicionar este e-mail a uma turma desta instituição.')
        }
        if (existing.role !== 'student') {
          throw conflict('Este e-mail pertence a uma conta que não é de estudante.')
        }
        if (existing.status !== 'active') throw badRequest('A conta do estudante encontra-se suspensa.')
        const already = get<{ studentId: string }>(
          db,
          'SELECT student_id AS studentId FROM class_enrollments WHERE class_id = ? AND student_id = ?',
          id,
          existing.id,
        )
        if (already) throw conflict('O estudante já está inscrito nesta turma.')
        run(
          db,
          'INSERT INTO class_enrollments (class_id, student_id, enrolled_at) VALUES (?, ?, ?)',
          id,
          existing.id,
          nowIso(),
        )
        logAudit(db, {
          institutionId: account.institutionId,
          actorId: account.id,
          action: 'class.enroll',
          entity: 'class',
          entityId: id,
          details: { studentId: existing.id, email: body.email },
        })
        reply.code(201)
        return classStudentsResponse(db, id)
      }

      if (!body.name) {
        throw badRequest('Indique o nome do estudante para criar o convite de conta.')
      }
      createInvitation(db, {
        institutionId: account.institutionId,
        classId: id,
        email: body.email,
        name: body.name,
        role: 'student',
        invitedBy: account.id,
        auditAction: 'class.invite_student',
      })
      reply.code(201)
      return classStudentsResponse(db, id)
    },
  )

  app.delete(
    '/api/classes/:id/students/:studentId',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request): Promise<ClassStudentsResponse> => {
      const account = requireInstitution(request)
      const { id, studentId } = parse(z.object({ id: z.string().min(1), studentId: z.string().min(1) }), request.params)
      assertCanManageClass(db, account, id)
      const result = run(db, 'DELETE FROM class_enrollments WHERE class_id = ? AND student_id = ?', id, studentId)
      if (result.changes === 0) throw notFound('O estudante não está inscrito nesta turma.')
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'class.unenroll',
        entity: 'class',
        entityId: id,
        details: { studentId },
      })
      return classStudentsResponse(db, id)
    },
  )
}
