import type { FastifyInstance } from 'fastify'
import type {
  ClassPerformanceRow,
  LabUsageItem,
  ReportsOverview,
  SubmissionStatus,
  SubmissionStatusCount,
} from '@engilab/shared'
import { all, get, type Db } from '../db.js'
import { requireInstitution, roleGuard } from '../http.js'
import { getScopedSubmissions } from '../queries.js'

function averageOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

export function registerReportRoutes(app: FastifyInstance, db: Db): void {
  app.get(
    '/api/reports/overview',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request): Promise<ReportsOverview> => {
      const account = requireInstitution(request)
      const teacherId = account.role === 'teacher' ? account.id : null

      const classCondition = teacherId ? 'c.institution_id = ? AND c.teacher_id = ?' : 'c.institution_id = ?'
      const classParams: string[] = teacherId ? [account.institutionId, teacherId] : [account.institutionId]

      const classStats = await get<{ classes: number; students: number; activities: number }>(
        db,
        `SELECT
           (SELECT COUNT(*) FROM classes c WHERE ${classCondition}) AS classes,
           (SELECT COUNT(DISTINCT e.student_id) FROM class_enrollments e JOIN classes c ON c.id = e.class_id WHERE ${classCondition}) AS students,
           (SELECT COUNT(*) FROM activities a JOIN classes c ON c.id = a.class_id WHERE ${classCondition}) AS activities`,
        ...classParams,
        ...classParams,
        ...classParams,
      )

      const submissionStats = await get<{
        total: number
        graded: number
        pending: number
        average: number | string | null
      }>(
        db,
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN s.status = 'graded' THEN 1 ELSE 0 END), 0) AS graded,
                COALESCE(SUM(CASE WHEN s.status = 'submitted' THEN 1 ELSE 0 END), 0) AS pending,
                AVG(CASE WHEN s.status = 'graded' THEN s.grade END) AS average
         FROM submissions s
         JOIN activities a ON a.id = s.activity_id
         JOIN classes c ON c.id = a.class_id
         WHERE ${classCondition}`,
        ...classParams,
      )

      const experimentCondition = teacherId
        ? 'e.institution_id = ? AND (e.user_id = ? OR p.is_shared = 1)'
        : 'e.institution_id = ?'
      const experimentParams: string[] = teacherId
        ? [account.institutionId, teacherId]
        : [account.institutionId]
      const experiments = await get<{ count: number }>(
        db,
        `SELECT COUNT(*) AS count FROM experiments e
         LEFT JOIN projects p ON p.id = e.project_id
         WHERE ${experimentCondition}`,
        ...experimentParams,
      )

      const statusRows = await all<{ status: SubmissionStatus; count: number }>(
        db,
        `SELECT s.status, COUNT(*) AS count
         FROM submissions s
         JOIN activities a ON a.id = s.activity_id
         JOIN classes c ON c.id = a.class_id
         WHERE ${classCondition}
         GROUP BY s.status`,
        ...classParams,
      )
      const statusCounts: SubmissionStatusCount[] = (['submitted', 'graded', 'returned'] as const).map((status) => ({
        status,
        count: Number(statusRows.find((row) => row.status === status)?.count ?? 0),
      }))

      const labUsageRows = await all<{ labId: string; count: number }>(
        db,
        `SELECT e.lab_id AS "labId", COUNT(*) AS count
         FROM experiments e
         LEFT JOIN projects p ON p.id = e.project_id
         WHERE ${experimentCondition}
         GROUP BY e.lab_id
         ORDER BY count DESC, e.lab_id ASC`,
        ...experimentParams,
      )
      const labUsage: LabUsageItem[] = labUsageRows.map((row) => ({
        labId: row.labId,
        count: Number(row.count),
      }))

      // Desempenho por turma (docente: apenas as suas turmas; administrador: toda a instituição).
      const classPerformanceRows = await all<{
        classId: string
        className: string
        courseName: string
        teacherName: string
        students: number
        activities: number
        submissions: number
        graded: number
        averageGrade: number | string | null
      }>(
        db,
        `SELECT c.id AS "classId", c.name AS "className", co.name AS "courseName", u.name AS "teacherName",
                (SELECT COUNT(*) FROM class_enrollments e WHERE e.class_id = c.id) AS students,
                (SELECT COUNT(*) FROM activities a WHERE a.class_id = c.id) AS activities,
                (SELECT COUNT(*) FROM submissions s JOIN activities a ON a.id = s.activity_id WHERE a.class_id = c.id) AS submissions,
                (SELECT COUNT(*) FROM submissions s JOIN activities a ON a.id = s.activity_id WHERE a.class_id = c.id AND s.status = 'graded') AS graded,
                (SELECT AVG(s.grade) FROM submissions s JOIN activities a ON a.id = s.activity_id WHERE a.class_id = c.id AND s.status = 'graded') AS "averageGrade"
         FROM classes c
         JOIN courses co ON co.id = c.course_id
         JOIN users u ON u.id = c.teacher_id
         WHERE ${classCondition}
         ORDER BY c.name ASC`,
        ...classParams,
      )
      const classPerformance: ClassPerformanceRow[] = classPerformanceRows.map((row) => ({
        classId: row.classId,
        className: row.className,
        courseName: row.courseName,
        teacherName: row.teacherName,
        students: Number(row.students),
        activities: Number(row.activities),
        submissions: Number(row.submissions),
        graded: Number(row.graded),
        averageGrade: averageOrNull(row.averageGrade),
      }))

      const recentSubmissions = await getScopedSubmissions(
        db,
        { institutionId: account.institutionId, teacherId: teacherId ?? undefined },
        8,
      )

      return {
        totals: {
          classes: Number(classStats?.classes ?? 0),
          students: Number(classStats?.students ?? 0),
          activities: Number(classStats?.activities ?? 0),
          submissions: Number(submissionStats?.total ?? 0),
          graded: Number(submissionStats?.graded ?? 0),
          pending: Number(submissionStats?.pending ?? 0),
          averageGrade: averageOrNull(submissionStats?.average),
          experiments: Number(experiments?.count ?? 0),
        },
        submissionsByStatus: statusCounts,
        labUsage,
        classPerformance,
        recentSubmissions,
      }
    },
  )
}
