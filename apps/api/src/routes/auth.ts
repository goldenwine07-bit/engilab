import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type {
  AuthUser,
  ChangeEmailResponse,
  ChangePasswordResponse,
  ForgotPasswordResponse,
  LoginResponse,
  LogoutAllResponse,
  Plan,
  RegisterResponse,
  ResendConfirmationResponse,
  VerifyEmailResponse,
} from '@engilab/shared'
import { createNotification, get, logAudit, newId, nowIso, run, transaction, type Db } from '../db.js'
import { badRequest, conflict, emailNotVerified, forbidden, getAccount, parse, unauthorized } from '../http.js'
import {
  assertInstitutionLicensed,
  computeLicenseActive,
  findPendingInvitationByEmail,
} from '../accounts.js'
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from '../security.js'
import { emailSchema, nameSchema, passwordSchema } from '../validation.js'
import { detectAvatarImage, removeAvatar, saveAvatar } from '../avatars.js'
import { issueEmailVerification, sendPasswordResetEmail } from '../emailFlows.js'
import type { Mailer } from '../mailer.js'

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
  emailVerifiedAt: string | null
  tokenVersion: number
  instName: string | null
  instSlug: string | null
  instPlan: Plan | null
}

function signSessionToken(app: FastifyInstance, userId: string, tokenVersion: number): string {
  return app.jwt.sign({ sub: userId, ver: tokenVersion })
}

export async function loadAuthUser(db: Db, userId: string): Promise<AuthUser | null> {
  const row = await get<UserWithInstitutionRow>(
    db,
    `SELECT u.id, u.institution_id AS "institutionId", u.role, u.name, u.email, u.avatar_url AS "avatarUrl", u.status,
            u.created_at AS "createdAt", u.last_login_at AS "lastLoginAt",
            u.password_hash AS "passwordHash", u.email_verified_at AS "emailVerifiedAt", u.token_version AS "tokenVersion",
            i.name AS "instName", i.slug AS "instSlug", i.plan AS "instPlan"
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

async function findCredentials(db: Db, email: string): Promise<UserWithInstitutionRow | undefined> {
  return get<UserWithInstitutionRow>(
    db,
    `SELECT u.id, u.institution_id AS "institutionId", u.role, u.name, u.email, u.avatar_url AS "avatarUrl", u.status,
            u.created_at AS "createdAt", u.last_login_at AS "lastLoginAt", u.password_hash AS "passwordHash",
            u.email_verified_at AS "emailVerifiedAt", u.token_version AS "tokenVersion",
            i.name AS "instName", i.slug AS "instSlug", i.plan AS "instPlan"
     FROM users u LEFT JOIN institutions i ON i.id = u.institution_id
     WHERE u.email = ?`,
    email,
  )
}

export function registerAuthRoutes(
  app: FastifyInstance,
  db: Db,
  options: { exposeResetTokens: boolean; mailer: Mailer; appUrl: string },
): void {
  const { mailer, appUrl, exposeResetTokens } = options

  app.post('/api/auth/register', async (request, reply): Promise<RegisterResponse> => {
    const body = parse(
      z.object({
        name: nameSchema,
        email: emailSchema,
        password: passwordSchema,
      }),
      request.body,
    )

    const existing = await get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ?', body.email)
    if (existing) throw conflict('Já existe uma conta registada com este e-mail.')

    // Sem convite/pré-registo não há criação de conta: o perfil e a instituição vêm do convite.
    const invitation = await findPendingInvitationByEmail(db, body.email)
    if (!invitation) {
      throw forbidden(
        'Não é possível criar uma conta sem convite. Os estudantes são adicionados a uma turma pelo professor e os docentes são adicionados à instituição pelo director institucional.',
      )
    }
    const institution = await assertInstitutionLicensed(db, invitation.institutionId)

    const id = newId()
    const createdAt = nowIso()
    const roleLabel =
      invitation.role === 'student' ? 'estudante' : invitation.role === 'teacher' ? 'professor' : 'director institucional'
    const classLabel = invitation.className ? ` na turma ${invitation.className}` : ''

    await transaction(db, async () => {
      await run(
        db,
        `INSERT INTO users (id, institution_id, role, name, email, password_hash, status, created_at, email_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, NULL)`,
        id,
        invitation.institutionId,
        invitation.role,
        body.name,
        body.email,
        hashPassword(body.password),
        createdAt,
      )
      if (invitation.role === 'student' && invitation.classId) {
        await run(
          db,
          'INSERT INTO class_enrollments (class_id, student_id, enrolled_at) VALUES (?, ?, ?)',
          invitation.classId,
          id,
          createdAt,
        )
      }
      await run(
        db,
        "UPDATE invitations SET status = 'accepted', accepted_at = ?, accepted_by = ? WHERE id = ?",
        createdAt,
        id,
        invitation.id,
      )
      await createNotification(db, {
        institutionId: invitation.institutionId,
        userId: id,
        title: 'Bem-vindo ao EngiLab',
        body: `A sua conta de ${roleLabel} em ${institution.name} foi criada${invitation.role === 'student' ? classLabel : ''}. Confirme o seu e-mail para activar o acesso e explorar os laboratórios virtuais.`,
        type: 'info',
        link: invitation.role === 'student' && invitation.classId ? `/turmas/${invitation.classId}` : '/laboratorios',
      })
      if (invitation.invitedBy && invitation.invitedBy !== id) {
        await createNotification(db, {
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
      await logAudit(db, {
        institutionId: invitation.institutionId,
        actorId: id,
        action: 'auth.register',
        entity: 'user',
        entityId: id,
        details: { role: invitation.role, invitationId: invitation.id, email: body.email },
      })
    })

    const verification = await issueEmailVerification(db, mailer, appUrl, {
      id,
      email: body.email,
      name: body.name,
    })

    reply.code(201)
    return {
      message:
        'Conta criada com sucesso. Enviámos um e-mail de confirmação para o seu endereço; abra a ligação recebida para activar o acesso.',
      email: body.email,
      requiresEmailVerification: true,
      emailDelivery: { provider: verification.delivery.provider, status: verification.delivery.status },
      ...(exposeResetTokens ? { devConfirmationUrl: verification.url } : {}),
    }
  })

  app.post('/api/auth/login', async (request): Promise<LoginResponse> => {
    const body = parse(z.object({ email: emailSchema, password: z.string().min(1, 'Informe a palavra-passe.') }), request.body)
    const row = await findCredentials(db, body.email)
    if (!row || !verifyPassword(body.password, row.passwordHash)) {
      throw unauthorized('E-mail ou palavra-passe incorrectos.')
    }
    if (row.status !== 'active') {
      throw forbidden('A sua conta está suspensa. Contacte a administração da instituição.')
    }
    if (row.institutionId) {
      const institution = await get<{ status: string; licenseStatus: 'active' | 'inactive'; licensedUntil: string | null }>(
        db,
        'SELECT status, license_status AS "licenseStatus", licensed_until AS "licensedUntil" FROM institutions WHERE id = ?',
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
    if (!row.emailVerifiedAt) {
      throw emailNotVerified(
        'O seu endereço de e-mail ainda não foi confirmado. Abra a ligação enviada por e-mail ou solicite um novo e-mail de confirmação.',
      )
    }
    const loginAt = nowIso()
    await run(db, 'UPDATE users SET last_login_at = ? WHERE id = ?', loginAt, row.id)
    await logAudit(db, {
      institutionId: row.institutionId,
      actorId: row.id,
      action: 'auth.login',
      entity: 'user',
      entityId: row.id,
    })
    const user = await loadAuthUser(db, row.id)
    if (!user) throw unauthorized()
    return { token: signSessionToken(app, row.id, row.tokenVersion), user }
  })

  app.get('/api/auth/me', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const user = await loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.patch('/api/auth/me', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const body = parse(z.object({ name: nameSchema }), request.body)
    await run(db, 'UPDATE users SET name = ? WHERE id = ?', body.name, account.id)
    const user = await loadAuthUser(db, account.id)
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
    const previous = await get<{ avatarUrl: string | null }>(
      db,
      'SELECT avatar_url AS "avatarUrl" FROM users WHERE id = ?',
      account.id,
    )
    await saveAvatar(db, account.id, kind, buffer)
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'auth.change_avatar',
      entity: 'user',
      entityId: account.id,
      details: { replaced: Boolean(previous?.avatarUrl) },
    })
    const user = await loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.delete('/api/auth/me/photo', { preHandler: [app.authenticate] }, async (request) => {
    const account = getAccount(request)
    const previous = await get<{ avatarUrl: string | null }>(
      db,
      'SELECT avatar_url AS "avatarUrl" FROM users WHERE id = ?',
      account.id,
    )
    if (previous?.avatarUrl) {
      await removeAvatar(db, account.id)
      await logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'auth.remove_avatar',
        entity: 'user',
        entityId: account.id,
      })
    }
    const user = await loadAuthUser(db, account.id)
    if (!user) throw unauthorized()
    return { user }
  })

  app.post('/api/auth/change-password', { preHandler: [app.authenticate] }, async (request): Promise<ChangePasswordResponse> => {
    const account = getAccount(request)
    const body = parse(
      z.object({
        currentPassword: z.string().min(1, 'Informe a palavra-passe actual.'),
        newPassword: passwordSchema,
      }),
      request.body,
    )
    const row = await get<{ passwordHash: string }>(
      db,
      'SELECT password_hash AS "passwordHash" FROM users WHERE id = ?',
      account.id,
    )
    if (!row || !verifyPassword(body.currentPassword, row.passwordHash)) {
      throw badRequest('A palavra-passe actual não está correcta.')
    }
    const updated = await get<{ tokenVersion: number }>(
      db,
      `UPDATE users SET password_hash = ?, token_version = token_version + 1
       WHERE id = ? RETURNING token_version AS "tokenVersion"`,
      hashPassword(body.newPassword),
      account.id,
    )
    if (!updated) throw unauthorized()
    await run(db, 'DELETE FROM password_resets WHERE user_id = ?', account.id)
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'auth.change_password',
      entity: 'user',
      entityId: account.id,
      details: { otherSessionsRevoked: true },
    })
    return {
      message: 'Palavra-passe actualizada com sucesso. As restantes sessões foram terminadas.',
      token: signSessionToken(app, account.id, updated.tokenVersion),
    }
  })

  app.post('/api/auth/change-email', { preHandler: [app.authenticate] }, async (request): Promise<ChangeEmailResponse> => {
    const account = getAccount(request)
    const body = parse(
      z.object({
        newEmail: emailSchema,
        currentPassword: z.string().min(1, 'Informe a palavra-passe actual.'),
      }),
      request.body,
    )
    const row = await get<{ email: string; passwordHash: string; name: string }>(
      db,
      'SELECT email, password_hash AS "passwordHash", name FROM users WHERE id = ?',
      account.id,
    )
    if (!row || !verifyPassword(body.currentPassword, row.passwordHash)) {
      throw badRequest('A palavra-passe actual não está correcta.')
    }
    if (body.newEmail === row.email.toLowerCase()) {
      throw badRequest('O novo e-mail deve ser diferente do e-mail actual.')
    }
    const existing = await get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ? AND id <> ?', body.newEmail, account.id)
    if (existing) {
      throw conflict('Já existe uma conta registada com este e-mail.')
    }

    await transaction(db, async () => {
      // O novo endereço tem de ser confirmado e as sessões existentes são revogadas.
      await run(
        db,
        'UPDATE users SET email = ?, email_verified_at = NULL, token_version = token_version + 1 WHERE id = ?',
        body.newEmail,
        account.id,
      )
      await run(db, 'DELETE FROM password_resets WHERE user_id = ?', account.id)
      await logAudit(db, {
        institutionId: account.institutionId,
        actorId: account.id,
        action: 'auth.change_email',
        entity: 'user',
        entityId: account.id,
        // A conta global de superadministrador não pertence a nenhuma instituição:
        // o seu e-mail privado nunca deve ficar registado para outros utilizadores.
        details: account.role === 'superadmin' ? { emailChanged: true } : { from: row.email, to: body.newEmail },
      })
    })

    const verification = await issueEmailVerification(db, mailer, appUrl, {
      id: account.id,
      email: body.newEmail,
      name: row.name,
    })
    return {
      message:
        'Endereço de e-mail actualizado. Enviámos uma nova ligação de confirmação para o novo endereço; até confirmar, a conta fica sem acesso.',
      email: body.newEmail,
      requiresEmailVerification: true,
      emailDelivery: { provider: verification.delivery.provider, status: verification.delivery.status },
      ...(exposeResetTokens ? { devConfirmationUrl: verification.url } : {}),
    }
  })

  app.post('/api/auth/logout-all', { preHandler: [app.authenticate] }, async (request): Promise<LogoutAllResponse> => {
    const account = getAccount(request)
    const updated = await get<{ tokenVersion: number }>(
      db,
      'UPDATE users SET token_version = token_version + 1 WHERE id = ? RETURNING token_version AS "tokenVersion"',
      account.id,
    )
    if (!updated) throw unauthorized()
    await logAudit(db, {
      institutionId: account.institutionId,
      actorId: account.id,
      action: 'auth.logout_all',
      entity: 'user',
      entityId: account.id,
    })
    return {
      message: 'As outras sessões foram terminadas com sucesso.',
      token: signSessionToken(app, account.id, updated.tokenVersion),
    }
  })

  app.post('/api/auth/verify-email', async (request): Promise<VerifyEmailResponse> => {
    const body = parse(z.object({ token: z.string().trim().min(10, 'Token de confirmação inválido.') }), request.body)
    const tokenHash = hashToken(body.token)
    const row = await get<{
      userId: string
      email: string
      expiresAt: string
      usedAt: string | null
      userEmail: string
      userStatus: string
      institutionId: string | null
    }>(
      db,
      `SELECT v.user_id AS "userId", v.email, v.expires_at AS "expiresAt", v.used_at AS "usedAt",
              u.email AS "userEmail", u.status AS "userStatus", u.institution_id AS "institutionId"
       FROM email_verifications v
       JOIN users u ON u.id = v.user_id
       WHERE v.token_hash = ?`,
      tokenHash,
    )
    if (
      !row ||
      row.usedAt ||
      Date.parse(row.expiresAt) < Date.now() ||
      row.userEmail.toLowerCase() !== row.email.toLowerCase()
    ) {
      throw badRequest(
        'A ligação de confirmação é inválida ou expirou. Solicite um novo e-mail de confirmação para activar a conta.',
      )
    }
    if (row.userStatus !== 'active') {
      throw forbidden('A sua conta está suspensa. Contacte a administração da instituição.')
    }
    const verifiedAt = nowIso()
    await transaction(db, async () => {
      await run(db, 'UPDATE users SET email_verified_at = ? WHERE id = ?', verifiedAt, row.userId)
      await run(db, 'UPDATE email_verifications SET used_at = ? WHERE token_hash = ?', verifiedAt, tokenHash)
      await logAudit(db, {
        institutionId: row.institutionId,
        actorId: row.userId,
        action: 'auth.verify_email',
        entity: 'user',
        entityId: row.userId,
        details: { email: row.userEmail },
      })
    })
    return {
      message: 'Endereço de e-mail confirmado com sucesso. Já pode iniciar sessão.',
      email: row.userEmail,
    }
  })

  app.post('/api/auth/resend-confirmation', async (request): Promise<ResendConfirmationResponse> => {
    const body = parse(z.object({ email: emailSchema }), request.body)
    const message =
      'Se existir uma conta por confirmar com esse e-mail, enviaremos uma nova ligação de confirmação. Verifique também a pasta de correio não desejado.'
    const user = await get<{ id: string; name: string; email: string; status: string; emailVerifiedAt: string | null }>(
      db,
      `SELECT id, name, email, status, email_verified_at AS "emailVerifiedAt" FROM users WHERE email = ?`,
      body.email,
    )
    if (!user || user.status !== 'active' || user.emailVerifiedAt) {
      return { message }
    }
    const verification = await issueEmailVerification(db, mailer, appUrl, {
      id: user.id,
      email: user.email,
      name: user.name,
    })
    return {
      message,
      ...(exposeResetTokens ? { devConfirmationUrl: verification.url } : {}),
    }
  })

  app.post('/api/auth/forgot-password', async (request): Promise<ForgotPasswordResponse> => {
    const body = parse(z.object({ email: emailSchema }), request.body)
    const message = 'Se existir uma conta com esse e-mail, receberá instruções para redefinir a palavra-passe.'
    const user = await get<{ id: string; name: string; email: string; status: string }>(
      db,
      'SELECT id, name, email, status FROM users WHERE email = ?',
      body.email,
    )
    if (!user || user.status !== 'active') {
      return { message }
    }
    const token = generateOpaqueToken()
    await run(db, 'DELETE FROM password_resets WHERE user_id = ?', user.id)
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    await run(
      db,
      'INSERT INTO password_resets (token_hash, user_id, expires_at, used_at) VALUES (?, ?, ?, NULL)',
      hashToken(token),
      user.id,
      expiresAt,
    )
    await sendPasswordResetEmail(db, mailer, appUrl, { email: user.email, name: user.name }, token)
    const response: ForgotPasswordResponse = { message }
    if (exposeResetTokens) {
      response.resetToken = token
    }
    return response
  })

  app.post('/api/auth/reset-password', async (request) => {
    const body = parse(z.object({ token: z.string().min(10, 'Token inválido.'), newPassword: passwordSchema }), request.body)
    const tokenHash = hashToken(body.token)
    const reset = await get<{ userId: string; expiresAt: string; usedAt: string | null }>(
      db,
      'SELECT user_id AS "userId", expires_at AS "expiresAt", used_at AS "usedAt" FROM password_resets WHERE token_hash = ?',
      tokenHash,
    )
    if (!reset || reset.usedAt || Date.parse(reset.expiresAt) < Date.now()) {
      throw badRequest('O link de recuperação é inválido ou expirou. Solicite um novo.')
    }
    const user = await get<{ institutionId: string | null }>(
      db,
      'SELECT institution_id AS "institutionId" FROM users WHERE id = ?',
      reset.userId,
    )
    const now = nowIso()
    await transaction(db, async () => {
      await run(
        db,
        'UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?',
        hashPassword(body.newPassword),
        reset.userId,
      )
      await run(db, 'UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', now, reset.userId)
      await logAudit(db, {
        institutionId: user?.institutionId ?? null,
        actorId: reset.userId,
        action: 'auth.reset_password',
        entity: 'user',
        entityId: reset.userId,
      })
    })
    return { message: 'Palavra-passe redefinida com sucesso. Já pode iniciar sessão.' }
  })
}
