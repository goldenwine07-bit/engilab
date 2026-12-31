import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Invitation } from '@engilab/shared'
import { logAudit, type Db } from '../db.js'
import { forbidden, getAccount, notFound, parse, requireInstitution, roleGuard } from '../http.js'
import {
  getInstitutionName,
  getInvitationById,
  listPendingInvitationsForInstitution,
  revokeInvitation,
} from '../accounts.js'
import { sendInvitationEmail } from '../emailFlows.js'
import type { MailContext } from '../mailer.js'

export function registerInvitationRoutes(app: FastifyInstance, db: Db, mail: MailContext): void {
  const { mailer, appUrl } = mail

  // Lista os convites pendentes da instituição (docentes/directores convidados e estudantes ainda sem conta).
  app.get(
    '/api/invitations',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request): Promise<Invitation[]> => {
      const account = requireInstitution(request)
      return listPendingInvitationsForInstitution(db, account.institutionId)
    },
  )

  async function findManageableInvitation(account: ReturnType<typeof getAccount>, invitationId: string): Promise<Invitation> {
    if (!account.institutionId) throw forbidden('Esta operação requer uma conta associada a uma instituição.')
    const invitation = await getInvitationById(db, invitationId)
    if (!invitation || invitation.institutionId !== account.institutionId) {
      throw notFound('Convite não encontrado.')
    }
    if (account.role === 'teacher') {
      if (invitation.role !== 'student' || !invitation.classId) {
        throw forbidden('Apenas o director institucional pode gerir convites de docentes ou administradores.')
      }
    }
    return invitation
  }

  app.delete(
    '/api/invitations/:id',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request): Promise<{ message: string }> => {
      const account = getAccount(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const invitation = await findManageableInvitation(account, id)
      await revokeInvitation(db, invitation, account.id)
      return { message: 'Convite revogado com sucesso.' }
    },
  )

  app.post(
    '/api/invitations/:id/resend',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request): Promise<{ message: string }> => {
      const account = getAccount(request)
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const invitation = await findManageableInvitation(account, id)
      if (invitation.status !== 'pending') {
        throw forbidden('Apenas convites pendentes podem ser reenviados.')
      }
      if (!invitation.institutionId) throw notFound('Convite não encontrado.')
      const institutionName = await getInstitutionName(db, invitation.institutionId)
      await sendInvitationEmail(
        db,
        mailer,
        appUrl,
        {
          email: invitation.email,
          name: invitation.name,
          role: invitation.role,
          className: invitation.className,
        },
        institutionName,
      )
      await logAudit(db, {
        institutionId: invitation.institutionId,
        actorId: account.id,
        action: 'invitation.resend',
        entity: 'invitation',
        entityId: invitation.id,
        details: { email: invitation.email, role: invitation.role },
      })
      return { message: `Convite reenviado para ${invitation.email}.` }
    },
  )
}
