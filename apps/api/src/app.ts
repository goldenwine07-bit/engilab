import { existsSync } from 'node:fs'
import { extname, join } from 'node:path'
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import jwt from '@fastify/jwt'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { AVATAR_MAX_BYTES, registerAvatarFileRoute } from './avatars.js'
import { get, migrate, openDatabase, type Db } from './db.js'
import { seedDemoData } from './seed.js'
import { AppError, forbidden, unauthorized } from './http.js'
import { computeLicenseActive } from './accounts.js'
import { loadConfig, type MailSettings } from './config.js'
import { createMailer, type Mailer } from './mailer.js'
import { registerAuthRoutes } from './routes/auth.js'
import { registerInstitutionRoutes } from './routes/institutions.js'
import { registerPlatformRoutes } from './routes/platform.js'
import { registerUserRoutes } from './routes/users.js'
import { registerInvitationRoutes } from './routes/invitations.js'
import { registerAcademicRoutes } from './routes/academic.js'
import { registerProjectRoutes } from './routes/projects.js'
import { registerMaterialRoutes } from './routes/materials.js'
import { registerLabRoutes } from './routes/labs.js'
import { registerActivityRoutes } from './routes/activities.js'
import { registerDashboardRoutes } from './routes/dashboard.js'
import { registerReportRoutes } from './routes/reports.js'
import { registerSearchRoutes } from './routes/search.js'
import { registerNotificationRoutes } from './routes/notifications.js'

export interface BuildAppOptions {
  /** Ligação PostgreSQL/Neon. Por omissão usa DATABASE_URL (config.ts). */
  databaseUrl?: string
  /** Schema alternativo (usado pelos testes); por omissão `public`. */
  dbSchema?: string
  /** Não executar a migração do esquema (os testes criam o esquema a partir de um modelo). */
  skipMigrate?: boolean
  jwtSecret?: string
  logger?: boolean
  serveWeb?: boolean
  webDist?: string
  exposeResetTokens?: boolean
  seed?: boolean
  corsOrigin?: string
  appUrl?: string
  mail?: Partial<MailSettings>
  mailer?: Mailer
}

export interface BuiltApp {
  app: FastifyInstance
  db: Db
  mailer: Mailer
}

const DEFAULT_JWT_SECRET = 'engilab-dev-secret-altere-em-producao'

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const config = loadConfig()
  const databaseUrl = options.databaseUrl ?? config.databaseUrl
  const db = openDatabase({ connectionString: databaseUrl, schema: options.dbSchema })
  if (!options.skipMigrate) await migrate(db)
  if (options.seed) await seedDemoData(db)

  const appUrl = (options.appUrl ?? config.appUrl).replace(/\/+$/, '')
  const mailer =
    options.mailer ??
    createMailer({ ...config.mail, ...options.mail }, { quiet: config.nodeEnv === 'test' || process.env.NODE_ENV === 'test' })
  const exposeResetTokens = options.exposeResetTokens ?? config.exposeResetTokens

  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  })

  const configuredOrigin = options.corsOrigin
  await app.register(cors, {
    origin: configuredOrigin
      ? configuredOrigin.split(',').map((item) => item.trim()).filter(Boolean)
      : [/^https?:\/\/localhost(:\d+)?$/, /^https?:\/\/127\.0\.0\.1(:\d+)?$/],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })

  await app.register(jwt, {
    secret: options.jwtSecret || DEFAULT_JWT_SECRET,
    sign: { expiresIn: '12h' },
  })

  await app.register(multipart, {
    limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 4, parts: 8 },
  })

  app.decorate('authenticate', async function authenticate(request, _reply): Promise<void> {
    try {
      await request.jwtVerify()
    } catch {
      throw unauthorized('Sessão inválida ou expirada. Inicie sessão novamente.')
    }
    const payload = request.user as { sub?: unknown; ver?: unknown } | undefined
    if (!payload || typeof payload.sub !== 'string' || typeof payload.ver !== 'number') {
      throw unauthorized('Sessão inválida. Inicie sessão novamente.')
    }
    const row = await get<{
      id: string
      institutionId: string | null
      role: 'superadmin' | 'admin' | 'teacher' | 'student'
      name: string
      email: string
      status: 'active' | 'suspended'
      tokenVersion: number
      emailVerifiedAt: string | null
      instStatus: 'active' | 'suspended' | null
      instLicenseStatus: 'active' | 'inactive' | null
      instLicensedUntil: string | null
    }>(
      db,
      `SELECT u.id, u.institution_id AS "institutionId", u.role, u.name, u.email, u.status,
              u.token_version AS "tokenVersion", u.email_verified_at AS "emailVerifiedAt",
              i.status AS "instStatus", i.license_status AS "instLicenseStatus", i.licensed_until AS "instLicensedUntil"
       FROM users u LEFT JOIN institutions i ON i.id = u.institution_id
       WHERE u.id = ?`,
      payload.sub,
    )
    if (!row) throw unauthorized('A conta associada a esta sessão já não existe.')
    if (row.status !== 'active') throw unauthorized('A sua conta está suspensa.')
    if (row.tokenVersion !== payload.ver) {
      throw unauthorized('A sua sessão foi encerrada. Inicie sessão novamente.')
    }
    if (!row.emailVerifiedAt) {
      throw new AppError(403, 'Confirme o seu endereço de e-mail para continuar.', undefined, 'EMAIL_NOT_VERIFIED')
    }
    if (row.institutionId && row.instStatus !== 'active') {
      throw forbidden('A instituição associada à sua conta encontra-se suspensa.')
    }
    if (
      row.institutionId &&
      !computeLicenseActive(row.instLicenseStatus ?? 'inactive', row.instLicensedUntil)
    ) {
      throw forbidden(
        'A licença da instituição não está activa. Contacte o superadministrador da plataforma para regularizar a licença.',
      )
    }
    request.account = {
      id: row.id,
      institutionId: row.institutionId,
      role: row.role,
      name: row.name,
      email: row.email,
      status: row.status,
    }
  })

  const databaseUnavailableCodes = new Set([
    'ETIMEDOUT',
    'ECONNREFUSED',
    'ECONNRESET',
    'ENOTFOUND',
    'EHOSTUNREACH',
    'ENETUNREACH',
    '57P01',
    '57P02',
    '57P03',
    '53300',
  ])
  const isDatabaseUnavailable = (value: unknown): boolean => {
    if (!value || typeof value !== 'object') return false
    const candidate = value as { code?: unknown; aggregateErrors?: unknown }
    if (typeof candidate.code === 'string' && databaseUnavailableCodes.has(candidate.code)) return true
    return Array.isArray(candidate.aggregateErrors) && candidate.aggregateErrors.some(isDatabaseUnavailable)
  }

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.status).send({
        message: error.message,
        ...(error.code ? { code: error.code } : {}),
        ...(error.details && error.details.length > 0 ? { details: error.details } : {}),
      })
    }
    if (isDatabaseUnavailable(error)) {
      request.log.error(error)
      return reply.status(503).send({
        message: 'Base de dados temporariamente indisponível. Tente novamente dentro de momentos.',
      })
    }
    const code = (error as { code?: string }).code
    if (typeof code === 'string' && code.startsWith('FST_JWT')) {
      return reply.status(401).send({ message: 'Sessão inválida ou expirada. Inicie sessão novamente.' })
    }
    if (code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.status(413).send({ message: 'A imagem excede o tamanho máximo permitido de 2 MB.' })
    }
    if (code === 'FST_FILES_LIMIT' || code === 'FST_PARTS_LIMIT' || code === 'FST_FIELDS_LIMIT') {
      return reply.status(400).send({ message: 'Envie apenas uma imagem por pedido.' })
    }
    if (code === 'FST_INVALID_MULTIPART_CONTENT_TYPE') {
      return reply.status(400).send({ message: 'Pedido inválido. Envie a imagem como formulário multipart.' })
    }
    const statusCode = (error as { statusCode?: number }).statusCode
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      const message =
        statusCode === 400
          ? 'Pedido inválido. Verifique os dados enviados.'
          : statusCode === 413
            ? 'O conteúdo enviado excede o tamanho máximo permitido.'
            : error.message || 'Pedido inválido.'
      return reply.status(statusCode).send({ message })
    }
    request.log.error(error)
    return reply.status(500).send({ message: 'Ocorreu um erro inesperado no servidor. Tente novamente.' })
  })

  // ───────────────────────── Rotas da API ─────────────────────────
  app.get('/api/health', async () => {
    await get(db, 'SELECT 1 AS ok')
    return { status: 'ok', timestamp: new Date().toISOString() }
  })

  registerAvatarFileRoute(app, db)
  registerAuthRoutes(app, db, { mailer, appUrl, exposeResetTokens })
  registerInstitutionRoutes(app, db)
  registerPlatformRoutes(app, db)
  registerUserRoutes(app, db, { mailer, appUrl })
  registerInvitationRoutes(app, db, { mailer, appUrl })
  registerAcademicRoutes(app, db, { mailer, appUrl })
  registerProjectRoutes(app, db)
  registerMaterialRoutes(app, db)
  registerLabRoutes(app)
  registerActivityRoutes(app, db)
  registerDashboardRoutes(app, db)
  registerReportRoutes(app, db)
  registerSearchRoutes(app, db)
  registerNotificationRoutes(app, db)

  // ───────────────────────── Aplicação web (produção) ─────────────────────────
  const webDist = options.webDist
  const webEnabled = Boolean(options.serveWeb && webDist && existsSync(join(webDist, 'index.html')))
  if (webEnabled && webDist) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: false,
      cacheControl: true,
      maxAge: 0,
    })
  }

  app.setNotFoundHandler((request, reply) => {
    const url = request.url.split('?')[0] ?? ''
    const isApi = url.startsWith('/api')
    if (request.method === 'GET' && !isApi && webEnabled && !extname(url)) {
      return reply.type('text/html; charset=utf-8').sendFile('index.html')
    }
    return reply.status(404).send({ message: 'Recurso não encontrado.' })
  })

  app.addHook('onClose', async () => {
    await db.end()
  })

  return { app, db, mailer }
}
