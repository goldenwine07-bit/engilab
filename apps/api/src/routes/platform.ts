import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { normalizeText, type PlatformUser } from '@engilab/shared'
import { all, createNotification, get, logAudit, newId, nowIso, run, transaction, type Db } from '../db.js'
import { conflict, getAccount, notFound, parse, superadminOnly } from '../http.js'
import { assertInstitutionLicensed } from '../accounts.js'
import { hashPassword } from '../security.js'
import { emailSchema, manageableRoleSchema, nameSchema, passwordSchema } from '../validation.js'

const PLATFORM_USER_SELECT = `
  SELECT u.id, u.institution_id AS "institutionId", i.name AS "institutionName", i.slug AS "institutionSlug",
         u.role, u.name, u.email, u.avatar_url AS "avatarUrl", u.status,
         u.created_at AS "createdAt", u.last_login_at AS "lastLoginAt"
  FROM users u
  JOIN institutions i ON i.id = u.institution_id
`

const PLATFORM_USER_FILTER = "u.institution_id IS NOT NULL AND u.role IN ('admin','teacher','student')"

const ROLE_TEXT = { admin: 'director institucional', teacher: 'professor', student: 'estudante' } as const

async function getPlatformUser(db: Db, id: string): Promise<PlatformUser> {
  const row = await get<PlatformUser>(db, `${PLATFORM_USER_SELECT} WHERE u.id = ? AND ${PLATFORM_USER_FILTER}`, id)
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
      let rows = await all<PlatformUser>(
        db,
        `${PLATFORM_USER_SELECT}
         WHERE ${conditions.join(' AND ')}
         ORDER BY LOWER(i.name),
                  CASE u.role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END,
                  LOWER(u.name)`,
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
      const institution = await assertInstitutionLicensed(db, body.institutionId)
      const existing = await get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ?', body.email)
      if (existing) throw conflict('Já existe uma conta registada com este e-mail.')

      const id = newId()
      const createdAt = nowIso()
      await transaction(db, async () => {
        // Uma conta directa substitui qualquer convite pendente para o mesmo e-mail.
        await run(
          db,
          "UPDATE invitations SET status = 'revoked', revoked_at = ? WHERE email = ? AND status = 'pending'",
          createdAt,
          body.email,
        )
        await run(
          db,
          `INSERT INTO users (id, institution_id, role, name, email, password_hash, status, created_at, email_verified_at)
           VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          id,
          body.institutionId,
          body.role,
          body.name,
          body.email,
          hashPassword(body.password),
          createdAt,
          createdAt,
        )
        await createNotification(db, {
          institutionId: body.institutionId,
          userId: id,
          title: 'Bem-vindo ao EngiLab',
          body: `A sua conta de ${ROLE_TEXT[body.role]} em ${institution.name} foi criada pelo superadministrador da plataforma. Pode alterar a palavra-passe em Configurações.`,
          type: 'info',
          link: '/',
        })
        await logAudit(db, {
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
      const target = await get<PlatformUser>(
        db,
        `${PLATFORM_USER_SELECT} WHERE u.id = ? AND ${PLATFORM_USER_FILTER}`,
        id,
      )
      if (!target) throw notFound('Utilizador não encontrado.')

      const nextName = body.name ?? target.name
      const nextEmail = body.email ?? target.email
      const nextStatus = body.status ?? target.status
      const emailChanged = nextEmail !== target.email
      const passwordChanged = Boolean(body.password)
      const nowSuspended = nextStatus === 'suspended' && target.status === 'active'
      const revokeSessions = emailChanged || passwordChanged || nowSuspended

      if (emailChanged) {
        const duplicate = await get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ? AND id != ?', nextEmail, target.id)
        if (duplicate) throw conflict('Já existe uma conta registada com este e-mail.')
      }

      const now = nowIso()
      const sessionBump = revokeSessions ? 1 : 0
      await transaction(db, async () => {
        await run(
          db,
          `UPDATE users
           SET name = ?, email = ?, status = ?,
               email_verified_at = CASE WHEN ? THEN ? ELSE email_verified_at END,
               password_hash = COALESCE(?, password_hash),
               token_version = token_version + ?
           WHERE id = ?`,
          nextName,
          nextEmail,
          nextStatus,
          emailChanged,
          now,
          passwordChanged ? hashPassword(body.password as string) : null,
          sessionBump,
          target.id,
        )
        if (emailChanged || passwordChanged) {
          // Invalida pedidos de reposição emitidos para o e-mail/palavra-passe anterior.
          await run(db, 'DELETE FROM password_resets WHERE user_id = ?', target.id)
        }
        if (emailChanged) {
          await run(db, 'UPDATE email_verifications SET used_at = ? WHERE user_id = ? AND used_at IS NULL', now, target.id)
          await run(
            db,
            "UPDATE invitations SET status = 'revoked', revoked_at = ? WHERE email = ? AND status = 'pending'",
            now,
            nextEmail,
          )
        }
        await logAudit(db, {
          institutionId: target.institutionId,
          actorId: actor.id,
          action: 'platform.user.update',
          entity: 'user',
          entityId: target.id,
          details: {
            name: nextName !== target.name ? nextName : undefined,
            email: emailChanged ? { from: target.email, to: nextEmail } : undefined,
            status: nextStatus,
            passwordReset: passwordChanged,
            sessionsRevoked: revokeSessions,
          },
        })
      })
      return getPlatformUser(db, target.id)
    },
  )
}
