import { existsSync, mkdirSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import jwt from '@fastify/jwt'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { AVATAR_MAX_BYTES, avatarsDirectory, registerAvatarFileRoute } from './avatars.js'
import { get, type Db } from './db.js'
import { migrate, openDatabase } from './db.js'
import { seedDemoData } from './seed.js'
import { AppError, forbidden, unauthorized } from './http.js'
import { computeLicenseActive } from './accounts.js'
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
  dbPath?: string
  uploadsDir?: string
  jwtSecret?: string
  logger?: boolean
  serveWeb?: boolean
  webDist?: string
  exposeResetTokens?: boolean
  seed?: boolean
  corsOrigin?: string
}

export interface BuiltApp {
  app: FastifyInstance
  db: Db
}

const DEFAULT_JWT_SECRET = 'engilab-dev-secret-altere-em-producao'

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const db = openDatabase(options.dbPath ?? ':memory:')
  migrate(db)
  if (options.seed) seedDemoData(db)

  const uploadsDir =
    options.uploadsDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'uploads')
  mkdirSync(avatarsDirectory(uploadsDir), { recursive: true })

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
    const payload = request.user as { sub?: unknown } | undefined
    if (!payload || typeof payload.sub !== 'string') {
      throw unauthorized('Sessão inválida. Inicie sessão novamente.')
    }
    const row = get<{
      id: string
      institutionId: string | null
      role: 'superadmin' | 'admin' | 'teacher' | 'student'
      name: string
      email: string
      status: 'active' | 'suspended'
      instStatus: 'active' | 'suspended' | null
      instLicenseStatus: 'active' | 'inactive' | null
      instLicensedUntil: string | null
    }>(
      db,
      `SELECT u.id, u.institution_id AS institutionId, u.role, u.name, u.email, u.status,
              i.status AS instStatus, i.license_status AS instLicenseStatus, i.licensed_until AS instLicensedUntil
       FROM users u LEFT JOIN institutions i ON i.id = u.institution_id
       WHERE u.id = ?`,
      payload.sub,
    )
    if (!row) throw unauthorized('A conta associada a esta sessão já não existe.')
    if (row.status !== 'active') throw unauthorized('A sua conta está suspensa.')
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

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.status).send({
        message: error.message,
        ...(error.details && error.details.length > 0 ? { details: error.details } : {}),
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
    get(db, 'SELECT 1 AS ok')
    return { status: 'ok', timestamp: new Date().toISOString() }
  })

  registerAvatarFileRoute(app, uploadsDir)
  registerAuthRoutes(app, db, {
    exposeResetTokens: options.exposeResetTokens ?? true,
    uploadsDir,
  })
  registerInstitutionRoutes(app, db)
  registerPlatformRoutes(app, db)
  registerUserRoutes(app, db)
  registerInvitationRoutes(app, db)
  registerAcademicRoutes(app, db)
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
    db.close()
  })

  return { app, db }
}
