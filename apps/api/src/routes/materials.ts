import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { getLab, normalizeText, type Material, type MaterialType } from '@engilab/shared'
import { all, get, logAudit, newId, nowIso, run, type Db } from '../db.js'
import { badRequest, forbidden, notFound, parse, requireInstitution, roleGuard, type Account } from '../http.js'
import { materialTypeSchema, nonEmptyText, optionalText } from '../validation.js'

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

const MATERIAL_SELECT = `
  SELECT m.id, m.institution_id AS "institutionId", m.author_id AS "authorId", u.name AS "authorName",
         m.title, m.description, m.type, m.area, m.lab_id AS "labId", m.url, m.content,
         m.created_at AS "createdAt", m.updated_at AS "updatedAt"
  FROM materials m
  JOIN users u ON u.id = m.author_id
`

const materialAreaSchema = z.enum(['electronica', 'informatica', 'mecanica', 'geral'])

const urlSchema = z
  .string()
  .trim()
  .max(600)
  .refine((value) => value === '' || /^https?:\/\/\S+$/i.test(value), 'O endereço deve começar por http:// ou https://.')

async function getMaterialRow(db: Db, id: string): Promise<MaterialRow | undefined> {
  return get<MaterialRow>(db, `${MATERIAL_SELECT} WHERE m.id = ?`, id)
}

function assertCanEdit(row: MaterialRow, account: Account): void {
  if (account.role === 'admin') return
  if (account.role === 'teacher' && row.authorId === account.id) return
  throw forbidden('Apenas o autor do material ou a administração pode alterá-lo.')
}

export function registerMaterialRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/materials', { preHandler: [app.authenticate] }, async (request): Promise<Material[]> => {
    const account = requireInstitution(request)
    const query = parse(
      z.object({
        area: materialAreaSchema.optional(),
        type: materialTypeSchema.optional(),
        labId: z.string().optional(),
        q: z.string().optional(),
      }),
      request.query,
    )
    const conditions = ['m.institution_id = ?']
    const params: string[] = [account.institutionId]
    if (query.area) {
      conditions.push('m.area = ?')
      params.push(query.area)
    }
    if (query.type) {
      conditions.push('m.type = ?')
      params.push(query.type)
    }
    if (query.labId) {
      conditions.push('m.lab_id = ?')
      params.push(query.labId)
    }
    let rows = await all<MaterialRow>(
      db,
      `${MATERIAL_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY m.created_at DESC`,
      ...params,
    )
    const term = normalizeText(query.q ?? '')
    if (term) {
      rows = rows.filter((row) =>
        normalizeText(`${row.title} ${row.description} ${row.content} ${row.authorName}`).includes(term),
      )
    }
    return rows
  })

  app.get('/api/materials/:id', { preHandler: [app.authenticate] }, async (request): Promise<Material> => {
    const account = requireInstitution(request)
    const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
    const row = await getMaterialRow(db, id)
    if (!row || row.institutionId !== account.institutionId) throw notFound('Material não encontrado.')
    return row
  })

  app.post(
    '/api/materials',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request, reply): Promise<Material> => {
      const account = requireInstitution(request)
      const body = parse(
        z.object({
          title: nonEmptyText('Título do material', 180),
          description: optionalText(1000),
          type: materialTypeSchema,
          area: materialAreaSchema,
          labId: z.string().trim().nullable().optional(),
          url: urlSchema.nullable().optional(),
          content: optionalText(20000),
        }),
        request.body,
      )
      const labId = body.labId ? body.labId : null
      if (labId && !getLab(labId)) throw badRequest('Laboratório associado inválido.')
      if (body.type === 'reference' && !labId && !body.url && !body.content.trim()) {
        throw badRequest('Uma referência deve incluir um endereço ou conteúdo de texto.')
      }
      const id = newId()
      const now = nowIso()
      await run(
        db,
        `INSERT INTO materials (id, institution_id, author_id, title, description, type, area, lab_id, url, content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        account.institutionId,
        account.id,
        body.title,
        body.description,
        body.type,
        body.area,
        labId,
        body.url ? body.url : null,
        body.content,
        now,
        now,
      )
      await logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'material.create',
        entity: 'material',
        entityId: id,
      })
      const row = await getMaterialRow(db, id)
      if (!row) throw notFound()
      reply.code(201)
      return row
    },
  )

  app.patch(
    '/api/materials/:id',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request): Promise<Material> => {
      const account = requireInstitution(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const body = parse(
        z.object({
          title: nonEmptyText('Título do material', 180).optional(),
          description: optionalText(1000).optional(),
          type: materialTypeSchema.optional(),
          area: materialAreaSchema.optional(),
          labId: z.string().trim().nullable().optional(),
          url: urlSchema.nullable().optional(),
          content: optionalText(20000).optional(),
        }),
        request.body,
      )
      const row = await getMaterialRow(db, id)
      if (!row || row.institutionId !== account.institutionId) throw notFound('Material não encontrado.')
      assertCanEdit(row, account)
      const nextLabId = body.labId === undefined ? row.labId : body.labId ? body.labId : null
      if (nextLabId && !getLab(nextLabId)) throw badRequest('Laboratório associado inválido.')
      const nextUrl = body.url === undefined ? row.url : body.url ? body.url : null
      await run(
        db,
        `UPDATE materials SET title = ?, description = ?, type = ?, area = ?, lab_id = ?, url = ?, content = ?, updated_at = ?
         WHERE id = ?`,
        body.title ?? row.title,
        body.description ?? row.description,
        body.type ?? row.type,
        body.area ?? row.area,
        nextLabId,
        nextUrl,
        body.content ?? row.content,
        nowIso(),
        id,
      )
      await logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'material.update',
        entity: 'material',
        entityId: id,
      })
      const updated = await getMaterialRow(db, id)
      if (!updated) throw notFound()
      return updated
    },
  )

  app.delete(
    '/api/materials/:id',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request) => {
      const account = requireInstitution(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const row = await getMaterialRow(db, id)
      if (!row || row.institutionId !== account.institutionId) throw notFound('Material não encontrado.')
      assertCanEdit(row, account)
      await run(db, 'DELETE FROM materials WHERE id = ?', id)
      await logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'material.delete',
        entity: 'material',
        entityId: id,
      })
      return { message: 'Material eliminado com sucesso.' }
    },
  )
}
