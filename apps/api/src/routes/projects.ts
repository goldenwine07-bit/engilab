import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { getLab, type ExperimentRecord, type ParamValues, type ProjectDetail, type ProjectSummary, type SummaryItem } from '@engilab/shared'
import { all, get, logAudit, newId, nowIso, parseJson, run, type Db } from '../db.js'
import { badRequest, forbidden, notFound, parse, requireInstitution, type Account } from '../http.js'
import { nonEmptyText, optionalText } from '../validation.js'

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

const PROJECT_SELECT = `
  SELECT p.id, p.institution_id AS "institutionId", p.owner_id AS "ownerId", u.name AS "ownerName",
         p.title, p.description, p.is_shared AS "isShared", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
         (SELECT COUNT(*) FROM experiments e WHERE e.project_id = p.id) AS "experimentCount"
  FROM projects p
  JOIN users u ON u.id = p.owner_id
`

function mapProject(row: ProjectRow): ProjectSummary {
  return {
    ...row,
    isShared: Boolean(row.isShared),
    experimentCount: Number(row.experimentCount),
  }
}

interface ExperimentRow {
  id: string
  institutionId: string
  userId: string
  userName: string
  projectId: string | null
  projectTitle: string | null
  labId: string
  title: string
  parametersJson: string
  resultsJson: string
  summaryJson: string
  notes: string
  createdAt: string
}

const EXPERIMENT_SELECT = `
  SELECT e.id, e.institution_id AS "institutionId", e.user_id AS "userId", u.name AS "userName",
         e.project_id AS "projectId", p.title AS "projectTitle", e.lab_id AS "labId", e.title,
         e.parameters_json AS "parametersJson", e.results_json AS "resultsJson", e.summary_json AS "summaryJson",
         e.notes, e.created_at AS "createdAt"
  FROM experiments e
  JOIN users u ON u.id = e.user_id
  LEFT JOIN projects p ON p.id = e.project_id
`

function mapExperiment(row: ExperimentRow): ExperimentRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    userId: row.userId,
    userName: row.userName,
    projectId: row.projectId,
    projectTitle: row.projectTitle,
    labId: row.labId,
    title: row.title,
    parameters: parseJson<ParamValues>(row.parametersJson, {}),
    results: parseJson<unknown>(row.resultsJson, null),
    summary: parseJson<SummaryItem[]>(row.summaryJson, []),
    notes: row.notes,
    createdAt: row.createdAt,
  }
}

async function getProjectRow(db: Db, projectId: string): Promise<ProjectRow | undefined> {
  return get<ProjectRow>(db, `${PROJECT_SELECT} WHERE p.id = ?`, projectId)
}

/** Devolve a linha do projecto se for visível para a conta; caso contrário lança 403/404. */
async function assertProjectVisible(
  db: Db,
  account: Account & { institutionId: string },
  projectId: string,
): Promise<ProjectRow> {
  const row = await getProjectRow(db, projectId)
  if (!row || row.institutionId !== account.institutionId) throw notFound('Projecto não encontrado.')
  if (account.role === 'admin') return row
  if (row.ownerId === account.id) return row
  if (account.role === 'teacher' && Boolean(row.isShared)) return row
  throw forbidden('Não tem permissão para aceder a este projecto.')
}

function assertProjectOwner(row: ProjectRow, account: Account): void {
  if (row.ownerId !== account.id) {
    throw forbidden('Apenas o autor do projecto pode alterá-lo ou eliminá-lo.')
  }
}

const experimentBodySchema = z.object({
  projectId: z.string().trim().min(1).nullable().optional(),
  labId: nonEmptyText('Laboratório', 80),
  title: nonEmptyText('Título da experiência', 160),
  parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  results: z.unknown(),
  summary: z.array(
    z.object({
      label: z.string(),
      value: z.string(),
      unit: z.string().optional(),
      highlight: z.boolean().optional(),
    }),
  ),
  notes: optionalText(4000).optional(),
})

const projectBodySchema = z.object({
  title: nonEmptyText('Título do projecto', 160),
  description: optionalText(2000),
  isShared: z.boolean().optional(),
})

export function registerProjectRoutes(app: FastifyInstance, db: Db): void {
  // ───────────────────────── Projectos ─────────────────────────
  app.get('/api/projects', { preHandler: [app.authenticate] }, async (request): Promise<ProjectSummary[]> => {
    const account = requireInstitution(request)
    if (account.role === 'admin') {
      const rows = await all<ProjectRow>(
        db,
        `${PROJECT_SELECT} WHERE p.institution_id = ? ORDER BY p.updated_at DESC`,
        account.institutionId,
      )
      return rows.map(mapProject)
    }
    if (account.role === 'teacher') {
      const rows = await all<ProjectRow>(
        db,
        `${PROJECT_SELECT} WHERE p.institution_id = ? AND (p.owner_id = ? OR p.is_shared = 1) ORDER BY p.updated_at DESC`,
        account.institutionId,
        account.id,
      )
      return rows.map(mapProject)
    }
    const rows = await all<ProjectRow>(
      db,
      `${PROJECT_SELECT} WHERE p.institution_id = ? AND p.owner_id = ? ORDER BY p.updated_at DESC`,
      account.institutionId,
      account.id,
    )
    return rows.map(mapProject)
  })

  app.get('/api/projects/:id', { preHandler: [app.authenticate] }, async (request): Promise<ProjectDetail> => {
    const account = requireInstitution(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const row = await assertProjectVisible(db, account, id)
    const experiments = (
      await all<ExperimentRow>(
        db,
        `${EXPERIMENT_SELECT} WHERE e.project_id = ? ORDER BY e.created_at DESC`,
        id,
      )
    ).map(mapExperiment)
    return { ...mapProject(row), experiments }
  })

  app.post('/api/projects', { preHandler: [app.authenticate] }, async (request, reply): Promise<ProjectSummary> => {
    const account = requireInstitution(request)
    const body = parse(projectBodySchema, request.body)
    const id = newId()
    const now = nowIso()
    await run(
      db,
      `INSERT INTO projects (id, institution_id, owner_id, title, description, is_shared, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      account.institutionId,
      account.id,
      body.title,
      body.description,
      body.isShared ? 1 : 0,
      now,
      now,
    )
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'project.create',
      entity: 'project',
      entityId: id,
    })
    const row = await getProjectRow(db, id)
    if (!row) throw notFound()
    reply.code(201)
    return mapProject(row)
  })

  app.patch('/api/projects/:id', { preHandler: [app.authenticate] }, async (request): Promise<ProjectSummary> => {
    const account = requireInstitution(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const body = parse(
      z.object({
        title: nonEmptyText('Título do projecto', 160).optional(),
        description: optionalText(2000).optional(),
        isShared: z.boolean().optional(),
      }),
      request.body,
    )
    const row = await getProjectRow(db, id)
    if (!row || row.institutionId !== account.institutionId) throw notFound('Projecto não encontrado.')
    assertProjectOwner(row, account)
    await run(
      db,
      'UPDATE projects SET title = ?, description = ?, is_shared = ?, updated_at = ? WHERE id = ?',
      body.title ?? row.title,
      body.description ?? row.description,
      body.isShared === undefined ? row.isShared : body.isShared ? 1 : 0,
      nowIso(),
      id,
    )
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'project.update',
      entity: 'project',
      entityId: id,
    })
    const updated = await getProjectRow(db, id)
    if (!updated) throw notFound()
    return mapProject(updated)
  })

  app.delete('/api/projects/:id', { preHandler: [app.authenticate] }, async (request) => {
    const account = requireInstitution(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const row = await getProjectRow(db, id)
    if (!row || row.institutionId !== account.institutionId) throw notFound('Projecto não encontrado.')
    assertProjectOwner(row, account)
    await run(db, 'DELETE FROM projects WHERE id = ?', id)
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'project.delete',
      entity: 'project',
      entityId: id,
    })
    return { message: 'Projecto eliminado com sucesso.' }
  })

  // ───────────────────────── Experiências ─────────────────────────
  app.get('/api/experiments', { preHandler: [app.authenticate] }, async (request): Promise<ExperimentRecord[]> => {
    const account = requireInstitution(request)
    const query = parse(
      z.object({
        projectId: z.string().optional(),
        labId: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
      }),
      request.query,
    )
    const conditions: string[] = ['e.institution_id = ?']
    const params: (string | number)[] = [account.institutionId]

    if (query.projectId) {
      await assertProjectVisible(db, account, query.projectId)
      conditions.push('e.project_id = ?')
      params.push(query.projectId)
    }
    if (account.role === 'student') {
      conditions.push('e.user_id = ?')
      params.push(account.id)
    } else if (account.role === 'teacher') {
      conditions.push('(e.user_id = ? OR (p.is_shared = 1 AND p.institution_id = ?))')
      params.push(account.id, account.institutionId)
    }
    if (query.labId) {
      conditions.push('e.lab_id = ?')
      params.push(query.labId)
    }
    const limit = query.limit ?? 100
    const rows = await all<ExperimentRow>(
      db,
      `${EXPERIMENT_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY e.created_at DESC LIMIT ${limit}`,
      ...params,
    )
    return rows.map(mapExperiment)
  })

  app.post('/api/experiments', { preHandler: [app.authenticate] }, async (request, reply): Promise<ExperimentRecord> => {
    const account = requireInstitution(request)
    const body = parse(experimentBodySchema, request.body)
    const lab = getLab(body.labId)
    if (!lab) throw badRequest('Laboratório desconhecido.')

    let projectId: string | null = null
    if (body.projectId) {
      const project = await getProjectRow(db, body.projectId)
      if (!project || project.institutionId !== account.institutionId) {
        throw notFound('Projecto não encontrado.')
      }
      if (project.ownerId !== account.id) {
        throw forbidden('Só é possível guardar experiências em projectos próprios.')
      }
      projectId = project.id
    }

    const id = newId()
    const now = nowIso()
    await run(
      db,
      `INSERT INTO experiments (id, institution_id, user_id, project_id, lab_id, title, parameters_json, results_json, summary_json, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      account.institutionId,
      account.id,
      projectId,
      lab.id,
      body.title,
      JSON.stringify(body.parameters),
      JSON.stringify(body.results ?? null),
      JSON.stringify(body.summary),
      body.notes ?? '',
      now,
    )
    if (projectId) {
      await run(db, 'UPDATE projects SET updated_at = ? WHERE id = ?', now, projectId)
    }
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'experiment.create',
      entity: 'experiment',
      entityId: id,
      details: { labId: lab.id, projectId },
    })
    const row = await get<ExperimentRow>(db, `${EXPERIMENT_SELECT} WHERE e.id = ?`, id)
    if (!row) throw notFound()
    reply.code(201)
    return mapExperiment(row)
  })

  app.delete('/api/experiments/:id', { preHandler: [app.authenticate] }, async (request) => {
    const account = requireInstitution(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const row = await get<{ id: string; institutionId: string; userId: string; projectId: string | null }>(
      db,
      'SELECT id, institution_id AS "institutionId", user_id AS "userId", project_id AS "projectId" FROM experiments WHERE id = ?',
      id,
    )
    if (!row || row.institutionId !== account.institutionId) throw notFound('Experiência não encontrada.')
    if (row.userId !== account.id) throw forbidden('Apenas o autor pode eliminar esta experiência.')
    await run(db, 'DELETE FROM experiments WHERE id = ?', id)
    if (row.projectId) {
      await run(db, 'UPDATE projects SET updated_at = ? WHERE id = ?', nowIso(), row.projectId)
    }
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'experiment.delete',
      entity: 'experiment',
      entityId: id,
    })
    return { message: 'Experiência eliminada com sucesso.' }
  })
}
