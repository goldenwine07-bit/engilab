import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Invitation } from '@engilab/shared'
import { type Db } from '../db.js'
import { forbidden, getAccount, notFound, parse, requireInstitution, roleGuard } from '../http.js'
import { getInvitationById, listPendingInvitationsForInstitution, revokeInvitation } from '../accounts.js'
import { getClassAccess } from '../queries.js'

export function registerInvitationRoutes(app: FastifyInstance, db: Db): void {
  // Lista os convites pendentes da instituição (docentes/directores convidados e estudantes ainda sem conta).
  app.get(
    '/api/invitations',
    { preHandler: [app.authenticate, roleGuard('admin')] },
    async (request): Promise<Invitation[]> => {
      const account = requireInstitution(request)
      return listPendingInvitationsForInstitution(db, account.institutionId)
    },
  )

  app.delete(
    '/api/invitations/:id',
    { preHandler: [app.authenticate, roleGuard('teacher', 'admin')] },
    async (request): Promise<{ message: string }> => {
      const account = getAccount(request)
      if (!account.institutionId) throw forbidden('Esta operação requer uma conta associada a uma instituição.')
      const { id } = parse(z.object({ id: z.string().min(1) }), request.params)
      const invitation = getInvitationById(db, id)
      if (!invitation || invitation.institutionId !== account.institutionId) {
        throw notFound('Convite não encontrado.')
      }
      if (account.role === 'teacher') {
        if (invitation.role !== 'student' || !invitation.classId) {
          throw forbidden('Apenas o director institucional pode revogar convites de docentes ou administradores.')
        }
        const cls = getClassAccess(db, invitation.classId)
        if (!cls || cls.teacherId !== account.id) {
          throw forbidden('Apenas o professor titular da turma pode revogar este convite.')
        }
      }
      revokeInvitation(db, invitation, account.id)
      return { message: 'Convite revogado com sucesso.' }
    },
  )
}
