import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { InstitutionInfo, PublicInstitution } from '@engilab/shared'
import { all, createNotification, get, logAudit, newId, nowIso, run, transaction, type Db } from '../db.js'
import { badRequest, conflict, forbidden, getAccount, notFound, parse, requireInstitution, superadminOnly } from '../http.js'
import { computeLicenseActive, todayIsoDate } from '../accounts.js'
import { hashPassword } from '../security.js'
import { emailSchema, licenseDateSchema, nameSchema, passwordSchema, planSchema } from '../validation.js'

interface InstitutionRow {
  id: string
  name: string
  slug: string
  plan: InstitutionInfo['plan']
  status: InstitutionInfo['status']
  licenseStatus: InstitutionInfo['licenseStatus']
  licensedUntil: string | null
  licensedAt: string | null
  createdAt: string
  userCount: number
  classCount: number
  projectCount: number
  experimentCount: number
}

const INSTITUTION_SELECT = `
  SELECT i.id, i.name, i.slug, i.plan, i.status,
         i.license_status AS "licenseStatus", i.licensed_until AS "licensedUntil", i.licensed_at AS "licensedAt",
         i.created_at AS "createdAt",
    (SELECT COUNT(*) FROM users u WHERE u.institution_id = i.id) AS "userCount",
    (SELECT COUNT(*) FROM classes c WHERE c.institution_id = i.id) AS "classCount",
    (SELECT COUNT(*) FROM projects p WHERE p.institution_id = i.id) AS "projectCount",
    (SELECT COUNT(*) FROM experiments e WHERE e.institution_id = i.id) AS "experimentCount"
  FROM institutions i
`

function mapInstitution(row: InstitutionRow): InstitutionInfo {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    plan: row.plan,
    status: row.status,
    licenseStatus: row.licenseStatus,
    licensedUntil: row.licensedUntil,
    licensedAt: row.licensedAt,
    licenseActive: computeLicenseActive(row.licenseStatus, row.licensedUntil),
    createdAt: row.createdAt,
    stats: {
      users: Number(row.userCount),
      classes: Number(row.classCount),
      projects: Number(row.projectCount),
      experiments: Number(row.experimentCount),
    },
  }
}

async function getInstitution(db: Db, id: string): Promise<InstitutionInfo> {
  const row = await get<InstitutionRow>(db, `${INSTITUTION_SELECT} WHERE i.id = ?`, id)
  if (!row) throw notFound('Instituição não encontrada.')
  return mapInstitution(row)
}

export function registerInstitutionRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/public/institutions', async (): Promise<PublicInstitution[]> => {
    const rows = await all<{
      id: string
      name: string
      slug: string
      plan: PublicInstitution['plan']
      status: string
      licenseStatus: string
      licensedUntil: string | null
    }>(
      db,
      `SELECT id, name, slug, plan, status, license_status AS "licenseStatus", licensed_until AS "licensedUntil"
       FROM institutions ORDER BY LOWER(name)`,
    )
    return rows
      .filter((row) => row.status === 'active' && computeLicenseActive(row.licenseStatus, row.licensedUntil))
      .map((row) => ({ id: row.id, name: row.name, slug: row.slug, plan: row.plan }))
  })

  app.get('/api/institution', { preHandler: [app.authenticate] }, async (request): Promise<InstitutionInfo> => {
    const account = requireInstitution(request)
    return getInstitution(db, account.institutionId)
  })

  app.patch('/api/institution', { preHandler: [app.authenticate] }, async (request): Promise<InstitutionInfo> => {
    const account = getAccount(request)
    if (account.role !== 'admin' || !account.institutionId) throw forbidden()
    const body = parse(z.object({ name: nameSchema }), request.body)
    await run(db, 'UPDATE institutions SET name = ? WHERE id = ?', body.name, account.institutionId)
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'institution.update',
      entity: 'institution',
      entityId: account.institutionId,
      details: { name: body.name },
    })
    return getInstitution(db, account.institutionId)
  })

  app.get(
    '/api/institutions',
    { preHandler: [app.authenticate, superadminOnly] },
    async (): Promise<InstitutionInfo[]> => {
      const rows = await all<InstitutionRow>(db, `${INSTITUTION_SELECT} ORDER BY i.created_at DESC`)
      return rows.map(mapInstitution)
    },
  )

  app.post(
    '/api/institutions',
    { preHandler: [app.authenticate, superadminOnly] },
    async (request, reply): Promise<InstitutionInfo> => {
      const actor = getAccount(request)
      const body = parse(
        z.object({
          name: nameSchema,
          slug: z
            .string()
            .trim()
            .toLowerCase()
            .min(2, 'O identificador deve ter pelo menos 2 caracteres.')
            .max(40)
            .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífenes.'),
          plan: planSchema.default('free'),
          licensedUntil: licenseDateSchema.nullable().optional(),
          adminName: nameSchema,
          adminEmail: emailSchema,
          adminPassword: passwordSchema,
        }),
        request.body,
      )

      const licensedUntil = body.licensedUntil ?? null
      if (licensedUntil && licensedUntil < todayIsoDate()) {
        throw badRequest('A data de validade da licença tem de ser hoje ou uma data futura.')
      }

      const slugExists = await get<{ id: string }>(db, 'SELECT id FROM institutions WHERE slug = ?', body.slug)
      if (slugExists) throw conflict('Já existe uma instituição com esse identificador.')
      const emailExists = await get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ?', body.adminEmail)
      if (emailExists) throw conflict('Já existe um utilizador com esse e-mail.')

      const institutionId = newId()
      const adminId = newId()
      const now = nowIso()
      await transaction(db, async () => {
        // A criação pelo superadministrador concede automaticamente a licença institucional.
        await run(
          db,
          `INSERT INTO institutions (id, name, slug, plan, status, license_status, licensed_until, licensed_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
          institutionId,
          body.name,
          body.slug,
          body.plan,
          'active',
          licensedUntil,
          now,
          now,
        )
        await run(
          db,
          `INSERT INTO users (id, institution_id, role, name, email, password_hash, status, created_at, email_verified_at)
           VALUES (?, ?, 'admin', ?, ?, ?, 'active', ?, ?)`,
          adminId,
          institutionId,
          body.adminName,
          body.adminEmail,
          hashPassword(body.adminPassword),
          now,
          now,
        )
        await createNotification(db, {
          institutionId,
          userId: adminId,
          title: 'Instituição criada no EngiLab',
          body: `A instituição ${body.name} foi registada na plataforma. Configure os cursos, docentes e turmas para começar.`,
          type: 'info',
          link: '/administracao',
        })
        await logAudit(db, {
          institutionId,
          actorId: actor.id,
          action: 'institution.create',
          entity: 'institution',
          entityId: institutionId,
          details: { name: body.name, plan: body.plan, licensedUntil },
        })
      })
      reply.code(201)
      return getInstitution(db, institutionId)
    },
  )

  app.patch(
    '/api/institutions/:id',
    { preHandler: [app.authenticate, superadminOnly] },
    async (request): Promise<InstitutionInfo> => {
      const actor = getAccount(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const body = parse(
        z.object({
          name: nameSchema.optional(),
          plan: planSchema.optional(),
          status: z.enum(['active', 'suspended']).optional(),
          licenseStatus: z.enum(['active', 'inactive']).optional(),
          licensedUntil: licenseDateSchema.nullable().optional(),
        }),
        request.body,
      )
      const current = await getInstitution(db, id)
      const name = body.name ?? current.name
      const plan = body.plan ?? current.plan
      const status = body.status ?? current.status
      const licenseStatus = body.licenseStatus ?? current.licenseStatus
      const licensedUntil = body.licensedUntil === undefined ? current.licensedUntil : body.licensedUntil
      if (status === 'suspended' && actor.institutionId === id) {
        throw badRequest('Não é possível suspender a própria instituição.')
      }
      const touchesLicense = body.licenseStatus !== undefined || body.licensedUntil !== undefined
      if (
        touchesLicense &&
        licenseStatus === 'active' &&
        licensedUntil &&
        licensedUntil < todayIsoDate()
      ) {
        throw badRequest('A data de validade da licença tem de ser hoje ou uma data futura.')
      }
      let licensedAt = current.licensedAt
      if (
        licenseStatus === 'active' &&
        (current.licenseStatus !== 'active' || body.licenseStatus === 'active' || body.licensedUntil !== undefined)
      ) {
        licensedAt = nowIso()
      }
      await run(
        db,
        `UPDATE institutions
         SET name = ?, plan = ?, status = ?, license_status = ?, licensed_until = ?, licensed_at = ?
         WHERE id = ?`,
        name,
        plan,
        status,
        licenseStatus,
        licensedUntil,
        licensedAt,
        id,
      )
      await logAudit(db, {
        institutionId: id,
        actorId: actor.id,
        action: body.licenseStatus !== undefined || body.licensedUntil !== undefined ? 'institution.license' : 'institution.update',
        entity: 'institution',
        entityId: id,
        details: body,
      })
      return getInstitution(db, id)
    },
  )
}
