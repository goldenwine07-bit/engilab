import type { FastifyReply, FastifyRequest } from 'fastify'
import type { ZodType } from 'zod'
import type { Role } from '@engilab/shared'

export class AppError extends Error {
  status: number
  details?: string[]
  code?: string

  constructor(status: number, message: string, details?: string[], code?: string) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.details = details
    this.code = code
  }
}

/** Erro específico para indicar que a conta existe mas o e-mail ainda não foi confirmado. */
export function emailNotVerified(message: string): AppError {
  return new AppError(403, message, undefined, 'EMAIL_NOT_VERIFIED')
}

export function badRequest(message: string, details?: string[]): AppError {
  return new AppError(400, message, details)
}

export function unauthorized(message = 'É necessário iniciar sessão para continuar.'): AppError {
  return new AppError(401, message)
}

export function forbidden(message = 'Não tem permissão para realizar esta operação.'): AppError {
  return new AppError(403, message)
}

export function notFound(message = 'Recurso não encontrado.'): AppError {
  return new AppError(404, message)
}

export function conflict(message: string): AppError {
  return new AppError(409, message)
}

/** Valida dados com um esquema Zod e lança AppError(400) com mensagens legíveis. */
export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) {
    const details = result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''
      return `${path}${issue.message}`
    })
    throw new AppError(400, details[0] ?? 'Dados inválidos.', details)
  }
  return result.data
}

export interface Account {
  id: string
  institutionId: string | null
  role: Role
  name: string
  email: string
  status: 'active' | 'suspended'
}

declare module 'fastify' {
  interface FastifyRequest {
    account?: Account
  }
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>
  }
}

/** Garante que o pedido foi autenticado e devolve a conta actual. */
export function getAccount(request: FastifyRequest): Account {
  if (!request.account) throw unauthorized('Sessão inválida. Inicie sessão novamente.')
  return request.account
}

/** Guarda de permissões por perfil; deve ser usada depois de `authenticate`. */
export function roleGuard(...roles: Role[]) {
  return async function guard(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    const account = getAccount(request)
    if (!roles.includes(account.role)) {
      throw forbidden()
    }
  }
}

/** Middleware para operações exclusivas do superadministrador da plataforma. */
export async function superadminOnly(request: FastifyRequest): Promise<void> {
  if (getAccount(request).role !== 'superadmin') throw forbidden()
}

/** Garante que a conta pertence a uma instituição e devolve o identificador. */
export function requireInstitution(request: FastifyRequest): Account & { institutionId: string } {
  const account = getAccount(request)
  if (!account.institutionId) {
    throw forbidden('Esta operação requer uma conta associada a uma instituição.')
  }
  return account as Account & { institutionId: string }
}
