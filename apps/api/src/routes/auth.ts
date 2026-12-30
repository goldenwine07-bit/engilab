import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AuthUser, ForgotPasswordResponse, LoginResponse, Plan } from '@engilab/shared'
import { createNotification, get, logAudit, newId, nowIso, run, transaction, type Db } from '../db.js'
import { AppError, badRequest, conflict, forbidden, getAccount, parse, unauthorized } from '../http.js'
import {
  assertInstitutionLicensed,
  computeLicenseActive,
  findPendingInvitationByEmail,
} from '../accounts.js'
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from '../security.js'
import { emailSchema, nameSchema, passwordSchema } from '../validation.js'
import { deleteAvatarFile, detectAvatarImage, saveAvatarFile } from '../avatars.js'

interface UserWithInstitutionRow {
  id: string
  institutionId: string | null
  role: AuthUser['role']
  name: string
  email: string
  avatarUrl: string | null
  status: AuthUser['status']
  createdAt: string
  lastLoginAt: string | null
  passwordHash: string
  instName: string | null
  instSlug: string | null
  instPlan: Plan | null
}

export function loadAuthUser(db: Db, userId: string): AuthUser | null {
  const row = get<UserWithInstitutionRow>(
    db,
    `SELECT u.id, u.institution_id AS institutionId, u.role, u.name, u.email, u.avatar_url AS avatarUrl, u.status,
            u.created_at AS createdAt, u.last_login_at AS lastLoginAt,
            i.name AS instName, i.slug AS instSlug, i.plan AS instPlan
     FROM users u LEFT JOIN institutions i ON i.id = u.institution_id
     WHERE u.id = ?`,
    userId,
  )
  if (!row) return null
  return {
    id: row.id,
    institutionId: row.institutionId,
    institution:
      row.institutionId && row.instName && row.instSlug && row.instPlan
        ? {
            id: row.institutionId,
            name: row.instName,
            slug: row.instSlug,
            plan: row.instPlan,
          }
        : null,
    role: row.role,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl ?? null,
    status: row.status,
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
  }
}

function findCredentials(db: Db, email: string): UserWithInstitutionRow | undefined {
  return get<UserWithInstitutionRow>(
    db,
    `SELECT u.id, u.institution_id AS institutionId, u.role, u.name, u.email, u.avatar_url AS avatarUrl, u.status,
            u.created_at AS createdAt, u.last_login_at AS lastLoginAt, u.password_hash AS passwordHash,
            i.name AS instName, i.slug AS instSlug, i.plan AS instPlan
     FROM users u LEFT JOIN institutions i ON i.id = u.institution_id
     WHERE u.email = ?`,
    email,
  )
}

export function registerAuthRoutes(
  app: FastifyInstance,
  db: Db,
  options: { exposeResetTokens: boolean; uploadsDir: string },
): void {
  app.post('/api/auth/register', async (request, reply): Promise<LoginResponse> => {
    const body = parse(
      z.object({
        name: nameSchema,
        email: emailSchema,
        password: passwordSchema,
      }),
      request.body,
    )

    const existing = get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ?', body.email)
    if (existing) throw conflict('Já existe uma conta registada com este e-mail.')

    // Sem convite/pré-registo não há criação de conta: o perfil e a instituição vêm do convite.
    const invitation = findPendingInvitationByEmail(db, body.email)
    if (!invitation) {
      throw forbidden(
        'Não é possível criar uma conta sem convite. Os estudantes são adicionados a uma turma pelo professor e os docentes são adicionados à instituição pelo director institucional.',
      )
    }
    const institution = assertInstitutionLicensed(db, invitation.institutionId)

    const id = newId()
    const createdAt = nowIso()
    const roleLabel =
      invitation.role === 'student' ? 'estudante' : invitation.role === 'teacher' ? 'professor' : 'director institucional'
    const classLabel = invitation.className ? ` na turma ${invitation.className}` : ''

    transaction(db, () => {
      run(
        db,
        `INSERT INTO users (id, institution_id, role, name, email, password_hash, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
        id,
        invitation.institutionId,
        invitation.role,
        body.name,
        body.email,
        hashPassword(body.password),
        createdAt,
      )
      if (invitation.role === 'student' && invitation.classId) {
        run(
          db,
          'INSERT INTO class_enrollments (class_id, student_id, enrolled_at) VALUES (?, ?, ?)',
          invitation.classId,
          id,
          createdAt,
        )
      }
      run(
        db,
        "UPDATE invitations SET status = 'accepted', accepted_at = ?, accepted_by = ? WHERE id = ?",
        createdAt,
        id,
        invitation.id,
      )
      createNotification(db, {
        institutionId: invitation.institutionId,
        userId: id,
        title: 'Bem-vindo ao EngiLab',
        body: `A sua conta de ${roleLabel} em ${institution.name} foi criada${invitation.role === 'student' ? classLabel : ''}. Explore os laboratórios virtuais e crie o seu primeiro projecto.`,
        type: 'info',
        link: invitation.role === 'student' && invitation.classId ? `/turmas/${invitation.classId}` : '/laboratorios',
      })
      if (invitation.invitedBy && invitation.invitedBy !== id) {
        createNotification(db, {
          institutionId: invitation.institutionId,
          userId: invitation.invitedBy,
          title: 'Convite aceite',
          body: `${body.name} concluiu o registo${classLabel} como ${roleLabel}.`,
          type: 'info',
          link:
            invitation.role === 'student' && invitation.classId
              ? `/turmas/${invitation.classId}`
              : '/administracao',
        })
      }
      logAudit(db, {
        institutionId: invitation.institutionId,
        actorId: id,
        action: 'auth.register',
        entity: 'user',
        entityId: id,
        details: { role: invitation.role, invitationId: invitation.id, email: body.email },
      })
    })

    const user = loadAuthUser(db, id)
    if (!user) throw new AppError(500, 'Não foi possível concluir o registo.')
    reply.code(201)
    return { token: app.jwt.sign({ sub: id }), user }
  })

  app.post('/api/auth/login', async (request): Promise<LoginResponse> => {
    const body = parse(z.object({ email: emailSchema, password: z.string().min(1, 'Informe a palavra-passe.') }), request.body)
    const row = findCredentials(db, body.email)
    if (!row || !verifyPassword(body.password, row.passwordHash)) {
      throw unauthorized('E-mail ou palavra-passe incorrectos.')
    }
    if (row.status !== 'active') {
      throw forbidden('A sua conta está suspensa. Contacte a administração da instituição.')
    }
    if (row.institutionId) {
      const institution = get<{ status: string; licenseStatus: 'active' | 'inactive'; licensedUntil: string | null }>(
        db,
        'SELECT status, license_status AS licenseStatus, licensed_until AS licensedUntil FROM institutions WHERE id = ?',
        row.institutionId,
      )
      if (institution && institution.status !== 'active') {
        throw forbidden('A instituição associada à sua conta encontra-se suspensa.')
      }
      if (institution && !computeLicenseActive(institution.licenseStatus, institution.licensedUntil)) {
        throw forbidden(
          'A licença da instituição não está activa. Contacte o superadministrador da plataforma para regularizar a licença.',
        )
      }
    }
    const loginAt = nowIso()
    run(db, 'UPDATE users SET last_login_at = ? WHERE id = ?', loginAt, row.id)
    logAudit(db, {
      institutionId: row.institutionId,
      actorId: row.id,
      action: 'auth.login',
      entity: 'user',
      entityId: row.id,
    })
    const user = loadAuthUser(db, row.id)
    if (!user) throw unauthorized()
    return { token: app.jwt.sign({ sub: row.id }), user }
  })

  app.get('/api/auth/me', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const user = loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.patch('/api/auth/me', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const body = parse(z.object({ name: nameSchema }), request.body)
    run(db, 'UPDATE users SET name = ? WHERE id = ?', body.name, account.id)
    const user = loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.post('/api/auth/me/photo', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const file = await request.file()
    if (!file) throw badRequest('Seleccione uma imagem para carregar como foto de perfil.')
    const buffer = await file.toBuffer()
    if (buffer.length === 0) throw badRequest('O ficheiro seleccionado está vazio.')
    const kind = detectAvatarImage(buffer)
    if (!kind) {
      throw badRequest('Formato de imagem não suportado. Utilize uma imagem JPG, PNG ou WebP.')
    }
    const previous = get<{ avatarUrl: string | null }>(
      db,
      'SELECT avatar_url AS avatarUrl FROM users WHERE id = ?',
      account.id,
    )
    const avatarUrl = saveAvatarFile(options.uploadsDir, kind, buffer)
    try {
      run(db, 'UPDATE users SET avatar_url = ? WHERE id = ?', avatarUrl, account.id)
    } catch (error) {
      deleteAvatarFile(options.uploadsDir, avatarUrl)
      throw error
    }
    deleteAvatarFile(options.uploadsDir, previous?.avatarUrl)
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'auth.change_avatar',
      entity: 'user',
      entityId: account.id,
      details: { replaced: Boolean(previous?.avatarUrl) },
    })
    const user = loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.delete('/api/auth/me/photo', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const previous = get<{ avatarUrl: string | null }>(
      db,
      'SELECT avatar_url AS avatarUrl FROM users WHERE id = ?',
      account.id,
    )
    if (previous?.avatarUrl) {
      run(db, 'UPDATE users SET avatar_url = NULL WHERE id = ?', account.id)
      deleteAvatarFile(options.uploadsDir, previous.avatarUrl)
      logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'auth.remove_avatar',
        entity: 'user',
        entityId: account.id,
      })
    }
    const user = loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.post('/api/auth/change-password', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const body = parse(
      z.object({
        currentPassword: z.string().min(1, 'Informe a palavra-passe actual.'),
        newPassword: passwordSchema,
      }),
      request.body,
    )
    const row = get<{ passwordHash: string }>(db, 'SELECT password_hash AS passwordHash FROM users WHERE id = ?', account.id)
    if (!row || !verifyPassword(body.currentPassword, row.passwordHash)) {
      throw badRequest('A palavra-passe actual não está correcta.')
    }
    run(db, 'UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(body.newPassword), account.id)
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'auth.change_password',
      entity: 'user',
      entityId: account.id,
    })
    return { message: 'Palavra-passe actualizada com sucesso.' }
  })

  app.post('/api/auth/change-email', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const body = parse(
      z.object({
        newEmail: emailSchema,
        currentPassword: z.string().min(1, 'Informe a palavra-passe actual.'),
      }),
      request.body,
    )
    const row = get<{ email: string; passwordHash: string }>(
      db,
      'SELECT email, password_hash AS passwordHash FROM users WHERE id = ?',
      account.id,
    )
    if (!row || !verifyPassword(body.currentPassword, row.passwordHash)) {
      throw badRequest('A palavra-passe actual não está correcta.')
    }
    if (body.newEmail === row.email) {
      throw badRequest('O novo e-mail deve ser diferente do e-mail actual.')
    }
    const existing = get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ? AND id <> ?', body.newEmail, account.id)
    if (existing) {
      throw conflict('Já existe uma conta registada com este e-mail.')
    }
    run(db, 'UPDATE users SET email = ? WHERE id = ?', body.newEmail, account.id)
    // Invalida eventuais pedidos de reposição de palavra-passe emitidos para o e-mail anterior.
    run(db, 'DELETE FROM password_resets WHERE user_id = ?', account.id)
    logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'auth.change_email',
      entity: 'user',
      entityId: account.id,
      details: { from: row.email, to: body.newEmail },
    })
    const user = loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.post('/api/auth/forgot-password', async (request): Promise<ForgotPasswordResponse> => {
    const body = parse(z.object({ email: emailSchema }), request.body)
    const message = 'Se existir uma conta com esse e-mail, receberá instruções para redefinir a palavra-passe.'
    const user = get<{ id: string; status: string }>(db, 'SELECT id, status FROM users WHERE email = ?', body.email)
    if (!user || user.status !== 'active') {
      return { message }
    }
    const token = generateOpaqueToken()
    run(db, 'DELETE FROM password_resets WHERE user_id = ?', user.id)
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    run(
      db,
      'INSERT INTO password_resets (token_hash, user_id, expires_at, used_at) VALUES (?, ?, ?, NULL)',
      hashToken(token),
      user.id,
      expiresAt,
    )
    const response: ForgotPasswordResponse = { message }
    if (options.exposeResetTokens) {
      response.resetToken = token
    }
    return response
  })

  app.post('/api/auth/reset-password', async (request) => {
    const body = parse(z.object({ token: z.string().min(10, 'Token inválido.'), newPassword: passwordSchema }), request.body)
    const tokenHash = hashToken(body.token)
    const reset = get<{ userId: string; expiresAt: string; usedAt: string | null }>(
      db,
      'SELECT user_id AS userId, expires_at AS expiresAt, used_at AS usedAt FROM password_resets WHERE token_hash = ?',
      tokenHash,
    )
    if (!reset || reset.usedAt || Date.parse(reset.expiresAt) < Date.now()) {
      throw badRequest('O link de recuperação é inválido ou expirou. Solicite um novo.')
    }
    run(db, 'UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(body.newPassword), reset.userId)
    run(db, 'UPDATE password_resets SET used_at = ? WHERE token_hash = ?', nowIso(), tokenHash)
    const user = get<{ institutionId: string | null }>(db, 'SELECT institution_id AS institutionId FROM users WHERE id = ?', reset.userId)
    logAudit(db, {
      institutionId: user?.institutionId ?? null,
      actorId: reset.userId,
      action: 'auth.reset_password',
      entity: 'user',
      entityId: reset.userId,
    })
    return { message: 'Palavra-passe redefinida com sucesso. Já pode iniciar sessão.' }
  })
}
