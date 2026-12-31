import type { Activity, ActivityStatus, Submission, SubmissionStatus } from '@engilab/shared'
import { all, get, type Db } from './db.js'

export interface ClassAccessRow {
  id: string
  institutionId: string
  teacherId: string
  name: string
}

export async function getClassAccess(db: Db, classId: string): Promise<ClassAccessRow | undefined> {
  return get<ClassAccessRow>(
    db,
    'SELECT id, institution_id AS "institutionId", teacher_id AS "teacherId", name FROM classes WHERE id = ?',
    classId,
  )
}

export interface ActivityRow {
  id: string
  institutionId: string
  classId: string
  className: string
  courseName: string
  title: string
  description: string
  labId: string | null
  maxGrade: number
  dueDate: string | null
  status: ActivityStatus
  authorId: string
  authorName: string
  createdAt: string
  updatedAt: string
  submissionCount: number
  gradedCount: number
  enrollmentCount: number
}

export const ACTIVITY_SELECT = `
  SELECT a.id, a.institution_id AS "institutionId", a.class_id AS "classId", c.name AS "className", co.name AS "courseName",
         a.title, a.description, a.lab_id AS "labId", a.max_grade AS "maxGrade", a.due_date AS "dueDate", a.status,
         a.author_id AS "authorId", u.name AS "authorName", a.created_at AS "createdAt", a.updated_at AS "updatedAt",
         (SELECT COUNT(*) FROM submissions s WHERE s.activity_id = a.id) AS "submissionCount",
         (SELECT COUNT(*) FROM submissions s WHERE s.activity_id = a.id AND s.status = 'graded') AS "gradedCount",
         (SELECT COUNT(*) FROM class_enrollments e WHERE e.class_id = a.class_id) AS "enrollmentCount"
  FROM activities a
  JOIN classes c ON c.id = a.class_id
  JOIN courses co ON co.id = c.course_id
  JOIN users u ON u.id = a.author_id
`

export function mapActivity(row: ActivityRow): Activity {
  return {
    ...row,
    maxGrade: Number(row.maxGrade),
    submissionCount: Number(row.submissionCount),
    gradedCount: Number(row.gradedCount),
    enrollmentCount: Number(row.enrollmentCount),
  }
}

export interface SubmissionRow {
  id: string
  activityId: string
  activityTitle: string
  className: string
  maxGrade: number
  studentId: string
  studentName: string
  studentEmail: string
  content: string
  projectId: string | null
  projectTitle: string | null
  status: SubmissionStatus
  grade: number | null
  feedback: string | null
  submittedAt: string
  gradedAt: string | null
}

export const SUBMISSION_SELECT = `
  SELECT s.id, s.activity_id AS "activityId", a.title AS "activityTitle", c.name AS "className", a.max_grade AS "maxGrade",
         s.student_id AS "studentId", u.name AS "studentName", u.email AS "studentEmail",
         s.content, s.project_id AS "projectId", p.title AS "projectTitle",
         s.status, s.grade, s.feedback, s.submitted_at AS "submittedAt", s.graded_at AS "gradedAt"
  FROM submissions s
  JOIN activities a ON a.id = s.activity_id
  JOIN classes c ON c.id = a.class_id
  JOIN users u ON u.id = s.student_id
  LEFT JOIN projects p ON p.id = s.project_id
`

export function mapSubmission(row: SubmissionRow): Submission {
  return {
    ...row,
    maxGrade: Number(row.maxGrade),
    grade: row.grade === null || row.grade === undefined ? null : Number(row.grade),
  }
}

export async function getSubmissionByActivityStudent(
  db: Db,
  activityId: string,
  studentId: string,
): Promise<Submission | null> {
  const row = await get<SubmissionRow>(
    db,
    `${SUBMISSION_SELECT} WHERE s.activity_id = ? AND s.student_id = ?`,
    activityId,
    studentId,
  )
  return row ? mapSubmission(row) : null
}

export async function getSubmissionById(db: Db, submissionId: string): Promise<Submission | null> {
  const row = await get<SubmissionRow>(db, `${SUBMISSION_SELECT} WHERE s.id = ?`, submissionId)
  return row ? mapSubmission(row) : null
}

export async function getSubmissionsForActivity(db: Db, activityId: string): Promise<Submission[]> {
  const rows = await all<SubmissionRow>(
    db,
    `${SUBMISSION_SELECT} WHERE s.activity_id = ? ORDER BY s.submitted_at DESC`,
    activityId,
  )
  return rows.map(mapSubmission)
}

export async function getActivityById(db: Db, activityId: string): Promise<Activity | null> {
  const row = await get<ActivityRow>(db, `${ACTIVITY_SELECT} WHERE a.id = ?`, activityId)
  return row ? mapActivity(row) : null
}

export async function attachStudentSubmissions(
  db: Db,
  activities: Activity[],
  studentId: string,
): Promise<Activity[]> {
  for (const activity of activities) {
    activity.mySubmission = await getSubmissionByActivityStudent(db, activity.id, studentId)
  }
  return activities
}

export async function getActivitiesForClass(
  db: Db,
  classId: string,
  options: { studentId?: string; includeDrafts: boolean },
): Promise<Activity[]> {
  const draftFilter = options.includeDrafts ? '' : "AND a.status != 'draft'"
  const rows = await all<ActivityRow>(
    db,
    `${ACTIVITY_SELECT} WHERE a.class_id = ? ${draftFilter}
     ORDER BY CASE a.status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, a.due_date IS NULL, a.due_date ASC, a.created_at DESC`,
    classId,
  )
  const activities = rows.map(mapActivity)
  if (options.studentId) {
    await attachStudentSubmissions(db, activities, options.studentId)
  }
  return activities
}

/**
 * Devolve as submissões mais recentes no âmbito da instituição (e, opcionalmente,
 * apenas das turmas de um docente). Usado no painel e nos relatórios.
 */
export async function getScopedSubmissions(
  db: Db,
  scope: { institutionId: string; teacherId?: string; status?: SubmissionStatus },
  limit = 8,
): Promise<Submission[]> {
  const conditions = ['a.institution_id = ?']
  const params: string[] = [scope.institutionId]
  if (scope.teacherId) {
    conditions.push('c.teacher_id = ?')
    params.push(scope.teacherId)
  }
  if (scope.status) {
    conditions.push('s.status = ?')
    params.push(scope.status)
  }
  const rows = await all<SubmissionRow>(
    db,
    `${SUBMISSION_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY s.submitted_at DESC LIMIT ${limit}`,
    ...params,
  )
  return rows.map(mapSubmission)
}
