import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  normalizeText,
  searchLabs,
  type Material,
  type MaterialType,
  type ProjectSummary,
  type SearchResults,
} from '@engilab/shared'
import { all, type Db } from '../db.js'
import { parse, requireInstitution } from '../http.js'
import { ACTIVITY_SELECT, mapActivity, type ActivityRow } from '../queries.js'

interface MaterialRow {
  id: string
  institutionId: string
  authorId: string
  authorName: string
  title: string
  description: string
  type: MaterialType
  area: Material['area']
  labId: string | null
  url: string | null
  content: string
  createdAt: string
  updatedAt: string
}

interface ProjectRow {
  id: string
  institutionId: string
  ownerId: string
  ownerName: string
  title: string
  description: string
  isShared: number
  experimentCount: number
  createdAt: string
  updatedAt: string
}

export function registerSearchRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/search', { preHandler: [app.authenticate] }, async (request): Promise<SearchResults> => {
    const account = requireInstitution(request)
    const { q } = parse(z.object({ q: z.string().optional().default('') }), request.query)
    const term = normalizeText(q)
    if (!term) {
      return { labs: [], materials: [], activities: [], projects: [] }
    }

    const labs = searchLabs(q).slice(0, 6)

    const materialRows = await all<MaterialRow>(
      db,
      `SELECT m.id, m.institution_id AS "institutionId", m.author_id AS "authorId", u.name AS "authorName",
              m.title, m.description, m.type, m.area, m.lab_id AS "labId", m.url, m.content,
              m.created_at AS "createdAt", m.updated_at AS "updatedAt"
       FROM materials m JOIN users u ON u.id = m.author_id
       WHERE m.institution_id = ?
       ORDER BY m.created_at DESC`,
      account.institutionId,
    )
    const materials = materialRows
      .filter((material) =>
        normalizeText(`${material.title} ${material.description} ${material.content} ${material.authorName} ${material.type} ${material.area}`).includes(term),
      )
      .slice(0, 6)

    const activityConditions = ['a.institution_id = ?']
    const activityParams: string[] = [account.institutionId]
    if (account.role === 'student') {
      activityConditions.push("a.status != 'draft'")
      activityConditions.push(
        'EXISTS (SELECT 1 FROM class_enrollments e WHERE e.class_id = a.class_id AND e.student_id = ?)',
      )
      activityParams.push(account.id)
    } else if (account.role === 'teacher') {
      activityConditions.push('(c.teacher_id = ? OR a.author_id = ?)')
      activityParams.push(account.id, account.id)
    }
    const activities = (
      await all<ActivityRow>(
        db,
        `${ACTIVITY_SELECT} WHERE ${activityConditions.join(' AND ')} ORDER BY a.created_at DESC LIMIT 60`,
        ...activityParams,
      )
    )
      .map(mapActivity)
      .filter((activity) =>
        normalizeText(`${activity.title} ${activity.description} ${activity.className} ${activity.courseName ?? ''}`).includes(term),
      )
      .slice(0, 6)

    const projectConditions = ['p.institution_id = ?']
    const projectParams: string[] = [account.institutionId]
    if (account.role === 'student') {
      projectConditions.push('p.owner_id = ?')
      projectParams.push(account.id)
    } else if (account.role === 'teacher') {
      projectConditions.push('(p.owner_id = ? OR p.is_shared = 1)')
      projectParams.push(account.id)
    }
    const projects: ProjectSummary[] = (
      await all<ProjectRow>(
        db,
        `SELECT p.id, p.institution_id AS "institutionId", p.owner_id AS "ownerId", u.name AS "ownerName",
                p.title, p.description, p.is_shared AS "isShared", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
                (SELECT COUNT(*) FROM experiments e WHERE e.project_id = p.id) AS "experimentCount"
         FROM projects p JOIN users u ON u.id = p.owner_id
         WHERE ${projectConditions.join(' AND ')}
         ORDER BY p.updated_at DESC LIMIT 60`,
        ...projectParams,
      )
    )
      .filter((project) =>
        normalizeText(`${project.title} ${project.description} ${project.ownerName}`).includes(term),
      )
      .slice(0, 6)
      .map((project) => ({ ...project, isShared: Boolean(project.isShared), experimentCount: Number(project.experimentCount) }))

    return { labs, materials, activities, projects }
  })
}
