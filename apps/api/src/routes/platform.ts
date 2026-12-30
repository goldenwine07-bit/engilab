import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { normalizeText, type PlatformUser } from '@engilab/shared'
import { all, createNotification, get, logAudit, newId, nowIso, run, transaction, type Db } from '../db.js'
import { conflict, getAccount, notFound, parse, superadminOnly } from '../http.js'
import { assertInstitutionLicensed } from '../accounts.js'
import { hashPassword } from '../security.js'
import { emailSchema, manageableRoleSchema, nameSchema, passwordSchema } from '../validation.js'

const PLATFORM_USER_SELECT = `
  SELECT u.id, u.institution_id AS institutionId, i.name AS institutionName, i.slug AS institutionSlug,
         u.role, u.name, u.email, u.avatar_url AS avatarUrl, u.status,
         u.created_at AS createdAt, u.last_login_at AS lastLoginAt
  FROM users u
  JOIN institutions i ON i.id = u.institution_id
`

const PLATFORM_USER_FILTER = "u.institution_id IS NOT NULL AND u.role IN ('admin','teacher','student')"

const ROLE_TEXT = { admin: 'director institucional', teacher: 'professor', student: 'estudante' } as const

function getPlatformUser(db: Db, id: string): PlatformUser {
  const row = get<PlatformUser>(db, `${PLATFORM_USER_SELECT} WHERE u.id = ? AND ${PLATFORM_USER_FILTER}`, id)
  if (!row) throw notFound('Utilizador não encontrado.')
  return row
}

/**
 * Gestão da plataforma pelo superadministrador: contas de todas as instituições
 * (directores institucionais, professores e estudantes). Serve de via de recuperação
 * quando uma instituição perde o acesso às suas contas.
 */
export function registerPlatformRoutes(app: FastifyInstance, db: Db): void {
  app.get(
    '/api/platform/users',
    { preHandler: [app.authenticate, superadminOnly] },
    async (request): Promise<PlatformUser[]> => {
      const query = parse(
        z.object({
          institutionId: z.string().min(1).optional(),
          role: z.enum(['admin', 'teacher', 'student']).optional(),
          q: z.string().optional(),
        }),
        request.query,
      )
      const conditions = [PLATFORM_USER_FILTER]
      const params: string[] = []
      if (query.institutionId) {
        conditions.push('u.institution_id = ?')
        params.push(query.institutionId)
      }
      if (query.role) {
        conditions.push('u.role = ?')
        params.push(query.role)
      }
      let rows = all<PlatformUser>(
        db,
        `${PLATFORM_USER_SELECT}
         WHERE ${conditions.join(' AND ')}
         ORDER BY i.name COLLATE NOCASE,
                  CASE u.role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END,
                  u.name COLLATE NOCASE`,
        ...params,
      )
      const term = normalizeText(query.q ?? '')
      if (term) {
        rows = rows.filter((row) => normalizeText(`${row.name} ${row.email}`).includes(term))
      }
      return rows
    },
  )

  app.post(
    '/api/platform/users',
    { preHandler: [app.authenticate, superadminOnly] },
    async (request, reply): Promise<PlatformUser> => {
      const actor = getAccount(request)
      const body = parse(
        z.object({
          institutionId: z.string().min(1, 'Seleccione uma instituição.'),
          role: manageableRoleSchema,
          name: nameSchema,
          email: emailSchema,
          password: passwordSchema,
        }),
        request.body,
      )
      const institution = assertInstitutionLicensed(db, body.institutionId)
      const existing = get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ?', body.email)
      if (existing) throw conflict('Já existe uma conta registada com este e-mail.')

      const id = newId()
      const createdAt = nowIso()
      transaction(db, () => {
        // Uma conta directa substitui qualquer convite pendente para o mesmo e-mail.
        run(
          db,
          "UPDATE invitations SET status = 'revoked', revoked_at = ? WHERE email = ? AND status = 'pending'",
          createdAt,
          body.email,
        )
        run(
          db,
          `INSERT INTO users (id, institution_id, role, name, email, password_hash, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
          id,
          body.institutionId,
          body.role,
          body.name,
          body.email,
          hashPassword(body.password),
          createdAt,
        )
        createNotification(db, {
          institutionId: body.institutionId,
          userId: id,
          title: 'Bem-vindo ao EngiLab',
          body: `A sua conta de ${ROLE_TEXT[body.role]} em ${institution.name} foi criada pelo superadministrador da plataforma. Pode alterar a palavra-passe em Configurações.`,
          type: 'info',
          link: '/',
        })
        logAudit(db, {
          institutionId: body.institutionId,
          actorId: actor.id,
          action: 'platform.user.create',
          entity: 'user',
          entityId: id,
          details: { role: body.role, email: body.email, name: body.name },
        })
      })
      reply.code(201)
      return getPlatformUser(db, id)
    },
  )

  app.patch(
    '/api/platform/users/:id',
    { preHandler: [app.authenticate, superadminOnly] },
    async (request): Promise<PlatformUser> => {
      const actor = getAccount(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const body = parse(
        z.object({
          name: nameSchema.optional(),
          email: emailSchema.optional(),
          status: z.enum(['active', 'suspended']).optional(),
          password: passwordSchema.optional(),
        }),
        request.body,
      )
      const target = get<PlatformUser>(
        db,
        `${PLATFORM_USER_SELECT} WHERE u.id = ? AND ${PLATFORM_USER_FILTER}`,
        id,
      )
      if (!target) throw notFound('Utilizador não encontrado.')

      const nextName = body.name ?? target.name
      const nextEmail = body.email ?? target.email
      const nextStatus = body.status ?? target.status
      const emailChanged = nextEmail !== target.email

      if (emailChanged) {
        const duplicate = get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ? AND id != ?', nextEmail, target.id)
        if (duplicate) throw conflict('Já existe uma conta registada com este e-mail.')
      }

      const now = nowIso()
      transaction(db, () => {
        run(
          db,
          'UPDATE users SET name = ?, email = ?, status = ? WHERE id = ?',
          nextName,
          nextEmail,
          nextStatus,
          target.id,
        )
        if (body.password) {
          run(db, 'UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(body.password), target.id)
        }
        if (emailChanged || body.password) {
          // Invalida pedidos de reposição emitidos para o e-mail/palavra-passe anterior.
          run(db, 'DELETE FROM password_resets WHERE user_id = ?', target.id)
        }
        if (emailChanged) {
          run(
            db,
            "UPDATE invitations SET status = 'revoked', revoked_at = ? WHERE email = ? AND status = 'pending'",
            now,
            nextEmail,
          )
        }
        logAudit(db, {
          institutionId: target.institutionId,
          actorId: actor.id,
          action: 'platform.user.update',
          entity: 'user',
          entityId: target.id,
          details: {
            name: nextName !== target.name ? nextName : undefined,
            email:
              emailChanged
                ? { from: target.email, to: nextEmail }
                : undefined,
            status: nextStatus,
            passwordReset: Boolean(body.password),
          },
        })
      })
      return getPlatformUser(db, target.id)
    },
  )
}
