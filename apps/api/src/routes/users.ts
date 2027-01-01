import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { normalizeText } from '@engilab/shared'
import type { EntityStatus, Invitation, Role } from '@engilab/shared'
import { all, get, logAudit, run, transaction, type Db } from '../db.js'
import { badRequest, getAccount, notFound, parse, roleGuard } from '../http.js'
import { createInvitation, getInstitutionName } from '../accounts.js'
import { hashPassword } from '../security.js'
import { emailSchema, nameSchema, passwordSchema } from '../validation.js'
import { sendInvitationEmail } from '../emailFlows.js'
import type { MailContext } from '../mailer.js'

export interface UserRow {
  id: string
  institutionId: string | null
  role: Role
  name: string
  email: string
  avatarUrl: string | null
  status: EntityStatus
  createdAt: string
  lastLoginAt: string | null
}

const USER_SELECT = `
  SELECT id, institution_id AS "institutionId", role, name, email, avatar_url AS "avatarUrl", status,
         created_at AS "createdAt", last_login_at AS "lastLoginAt"
  FROM users
`

export function registerUserRoutes(app: FastifyInstance, db: Db, mail: MailContext): void {
  const { mailer, appUrl } = mail

  app.get(
    '/api/users',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request): Promise<UserRow[]> => {
      const account = getAccount(request)
      if (!account.institutionId) throw badRequest('Conta sem instituição associada.')
      const query = parse(
        z.object({
          role: z.enum(['admin', 'teacher', 'student']).optional(),
          q: z.string().optional(),
        }),
        request.query,
      )
      let rows = await all<UserRow>(
        db,
        `${USER_SELECT} WHERE institution_id = ? AND role <> 'superadmin'
         ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END, LOWER(name)`,
        account.institutionId,
      )
      if (query.role) rows = rows.filter((row) => row.role === query.role)
      const term = normalizeText(query.q ?? '')
      if (term) {
        rows = rows.filter((row) => normalizeText(`${row.name} ${row.email}`).includes(term))
      }
      return rows
    },
  )

  // O director institucional não cria contas directamente: convida docentes/directores,
  // que depois criam a conta em /registo com o e-mail convidado (exige licença activa).
  app.post(
    '/api/users',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request, reply): Promise<Invitation> => {
      const account = getAccount(request)
      if (!account.institutionId) throw badRequest('Conta sem instituição associada.')
      const body = parse(
        z.object({
          name: nameSchema,
          email: emailSchema,
          role: z.string(),
        }),
        request.body,
      )
      if (body.role === 'student') {
        throw badRequest(
          'Os estudantes são adicionados a uma turma pelo professor. Use a página da turma para os adicionar.',
        )
      }
      if (body.role !== 'teacher' && body.role !== 'admin') {
        throw badRequest('Perfil inválido. Escolha professor ou director institucional.')
      }
      const invitation = await createInvitation(db, {
        institutionId: account.institutionId,
        classId: null,
        email: body.email,
        name: body.name,
        role: body.role,
        invitedBy: account.id,
        auditAction: 'invitation.create',
      })
      const institutionName = await getInstitutionName(db, account.institutionId)
      await sendInvitationEmail(
        db,
        mailer,
        appUrl,
        { email: invitation.email, name: invitation.name, role: invitation.role, className: invitation.className },
        institutionName,
      )
      reply.code(201)
      return invitation
    },
  )

  app.patch(
    '/api/users/:id',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request): Promise<UserRow> => {
      const account = getAccount(request)
      if (!account.institutionId) throw badRequest('Conta sem instituição associada.')
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const body = parse(
        z.object({
          name: nameSchema.optional(),
          role: z.string().optional(),
          status: z.enum(['active', 'suspended']).optional(),
          password: passwordSchema.optional(),
        }),
        request.body,
      )
      const target = await get<UserRow & { passwordHash: string }>(
        db,
        `SELECT id, institution_id AS "institutionId", role, name, email, avatar_url AS "avatarUrl", status,
                created_at AS "createdAt", last_login_at AS "lastLoginAt", password_hash AS "passwordHash"
         FROM users WHERE id = ? AND institution_id = ? AND role <> 'superadmin'`,
        id,
        account.institutionId,
      )
      if (!target) throw notFound('Utilizador não encontrado nesta instituição.')

      if (body.role !== undefined && body.role !== target.role) {
        throw badRequest('O perfil de uma conta não pode ser alterado após a criação.')
      }
      const nextStatus = body.status ?? target.status

      if (target.id === account.id && nextStatus !== target.status) {
        throw badRequest('Não pode alterar o seu próprio perfil ou suspender a sua própria conta.')
      }
      if (target.role === 'admin' && nextStatus !== 'active' && target.status === 'active') {
        const otherAdmins = await get<{ count: number }>(
          db,
          "SELECT COUNT(*) AS \"count\" FROM users WHERE institution_id = ? AND role = 'admin' AND status = 'active' AND id != ?",
          account.institutionId,
          target.id,
        )
        if (!otherAdmins || Number(otherAdmins.count) === 0) {
          throw badRequest('A instituição deve manter pelo menos um director institucional activo.')
        }
      }

      let sessionBump = 0
      if (body.password) sessionBump += 1
      if (nextStatus === 'suspended' && target.status === 'active') sessionBump += 1

      await transaction(db, async () => {
        await run(
          db,
          `UPDATE users
           SET name = ?, status = ?, password_hash = COALESCE(?, password_hash), token_version = token_version + ?
           WHERE id = ?`,
          body.name ?? target.name,
          nextStatus,
          body.password ? hashPassword(body.password) : null,
          sessionBump,
          target.id,
        )
        if (body.password) {
          await run(db, 'DELETE FROM password_resets WHERE user_id = ?', target.id)
        }
        await logAudit(db, {
          institutionId: account.institutionId,
          actorId: account.id,
          action: 'user.update',
          entity: 'user',
          entityId: target.id,
          details: { status: nextStatus, passwordReset: Boolean(body.password), sessionsRevoked: sessionBump > 0 },
        })
      })
      const updated = await get<UserRow>(db, `${USER_SELECT} WHERE id = ?`, target.id)
      if (!updated) throw notFound()
      return updated
    },
  )
}
