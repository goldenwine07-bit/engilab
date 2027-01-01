import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type {
  ActivityDetail,
  AuthUser,
  ChangeEmailResponse,
  ChangePasswordResponse,
  ClassDetail,
  ClassRoom,
  ClassStudentsResponse,
  DashboardData,
  ForgotPasswordResponse,
  InstitutionInfo,
  Invitation,
  LoginResponse,
  LogoutAllResponse,
  Material,
  NotificationsResponse,
  PlatformUser,
  ProjectDetail,
  RegisterResponse,
  ReportsOverview,
  ResendConfirmationResponse,
  SearchResults,
  VerifyEmailResponse,
} from '@engilab/shared'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { SCHEMA_SQL, get, openDatabase, type Db } from '../src/db.ts'
import { seedDemoData } from '../src/seed.ts'

const DEMO_PASSWORD = 'EngiLab#2026'

// A suite corre contra PostgreSQL (Neon) num schema temporário por teste. Um
// schema-modelo é semeado uma única vez e clonado (estrutura + dados) para
// cada teste, mantendo isolamento total sem repetir o seed em cada cenário.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  loadConfig().databaseUrl

const COPY_TABLES = [
  'institutions',
  'courses',
  'users',
  'classes',
  'class_enrollments',
  'invitations',
  'projects',
  'experiments',
  'materials',
  'activities',
  'submissions',
  'notifications',
  'password_resets',
  'audit_logs',
  'user_avatars',
  'email_verifications',
  'email_outbox',
]

let adminPool: Db | null = null
let templatePromise: Promise<string> | null = null
let schemaCounter = 0
const liveSchemas = new Set<string>()
const schemaByApp = new WeakMap<FastifyInstance, string>()

function admin(): Db {
  if (!TEST_DATABASE_URL) {
    throw new Error(
      'Os testes precisam de uma base PostgreSQL/Neon (DATABASE_URL ou DATABASE_URL_UNPOOLED em .env.local).',
    )
  }
  if (!adminPool) adminPool = openDatabase({ connectionString: TEST_DATABASE_URL })
  return adminPool
}

async function ensureTemplate(): Promise<string> {
  if (templatePromise) return templatePromise
  templatePromise = (async () => {
    const schema = `engilab_tpl_${process.pid}_${randomUUID().slice(0, 8)}`
    liveSchemas.add(schema)
    await admin().query(`CREATE SCHEMA ${schema}`)
    const db = openDatabase({ connectionString: TEST_DATABASE_URL, schema })
    try {
      await db.query(SCHEMA_SQL)
      await seedDemoData(db)
    } finally {
      await db.end()
    }
    return schema
  })()
  return templatePromise
}

async function setup(): Promise<FastifyInstance> {
  const template = await ensureTemplate()
  const schema = `engilab_test_${process.pid}_${++schemaCounter}_${randomUUID().slice(0, 8)}`
  liveSchemas.add(schema)
  const copies = COPY_TABLES.map((table) => `INSERT INTO ${table} SELECT * FROM ${template}.${table};`).join('\n')
  const client = await admin().connect()
  try {
    await client.query('BEGIN')
    await client.query(`CREATE SCHEMA ${schema}`)
    await client.query(`SET LOCAL search_path TO ${schema}, public`)
    await client.query(`${SCHEMA_SQL}\n${copies}`)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  const { app } = await buildApp({
    databaseUrl: TEST_DATABASE_URL,
    dbSchema: schema,
    skipMigrate: true,
    seed: false,
    exposeResetTokens: true,
    mail: { transport: 'console' },
  })
  app.addHook('onClose', async () => {
    liveSchemas.delete(schema)
    await admin().query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
  })
  await app.ready()
  schemaByApp.set(app, schema)
  return app
}

after(async () => {
  if (!adminPool) return
  try {
    for (const schema of liveSchemas) {
      await adminPool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
    }
  } finally {
    await adminPool.end()
    adminPool = null
  }
})

/** Extrai o token de uma ligação de confirmação devolvida em desenvolvimento/testes. */
function tokenFromUrl(url: string | undefined): string {
  assert.ok(url, 'deve ser devolvida uma ligação de confirmação em testes')
  const token = new URL(url).searchParams.get('token')
  assert.ok(token && token.length >= 32, 'token de confirmação inválido')
  return token
}

async function verifyEmail(app: FastifyInstance, url: string | undefined): Promise<void> {
  const token = tokenFromUrl(url)
  const res = await call(app, 'POST', '/api/auth/verify-email', { payload: { token } })
  assert.equal(res.statusCode, 200, `verify-email: ${res.body}`)
  assert.ok((res.json() as VerifyEmailResponse).message.length > 10)
}

/** Registo de um convidado: cria a conta (sem sessão), confirma o e-mail e devolve o login. */
async function registerAndVerify(
  app: FastifyInstance,
  payload: { name: string; email: string; password: string },
): Promise<{ token: string; user: AuthUser }> {
  const register = await call(app, 'POST', '/api/auth/register', { payload })
  assert.equal(register.statusCode, 201, register.body)
  const body = register.json() as RegisterResponse
  assert.equal(body.requiresEmailVerification, true)
  assert.equal(body.email, payload.email)
  await verifyEmail(app, body.devConfirmationUrl)
  return login(app, payload.email, payload.password)
}

function multipartFile(field: string, filename: string, contentType: string, data: Buffer) {
  const boundary = `----engilab${Math.random().toString(16).slice(2)}`
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  )
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`)
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([header, data, footer]),
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

async function call(
  app: FastifyInstance,
  method: Method,
  url: string,
  options: { token?: string; payload?: unknown } = {},
) {
  const headers: Record<string, string> = {}
  if (options.token) headers.authorization = `Bearer ${options.token}`
  return app.inject({
    method,
    url,
    headers,
    ...(options.payload !== undefined ? { payload: options.payload as object } : {}),
  })
}

async function login(app: FastifyInstance, email: string, password = DEMO_PASSWORD): Promise<LoginResponse> {
  const res = await call(app, 'POST', '/api/auth/login', { payload: { email, password } })
  assert.equal(res.statusCode, 200, `login ${email}: ${res.body}`)
  return res.json() as LoginResponse
}

test('saúde, instituições públicas, catálogo de laboratórios e autenticação obrigatória', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const health = await call(app, 'GET', '/api/health')
  assert.equal(health.statusCode, 200)
  assert.equal((health.json() as { status: string }).status, 'ok')

  const institutions = await call(app, 'GET', '/api/public/institutions')
  assert.equal(institutions.statusCode, 200)
  const list = institutions.json() as { id: string; slug: string; plan: string; name: string }[]
  assert.deepEqual(list.map((item) => item.slug).sort(), ['ispt', 'uem'])
  assert.ok(list.every((item) => !('email' in item)))

  const labs = await call(app, 'GET', '/api/labs')
  assert.equal(labs.statusCode, 200)
  const labList = labs.json() as { id: string; area: string; title: string }[]
  assert.equal(labList.length, 13)
  assert.deepEqual([...new Set(labList.map((lab) => lab.area))].sort(), ['electronica', 'informatica', 'mecanica'])

  const lab = await call(app, 'GET', '/api/labs/lei-ohm-associacoes')
  assert.equal(lab.statusCode, 200)
  assert.equal((lab.json() as { title: string }).title, 'Lei de Ohm e Associações de Resistências')
  assert.equal((await call(app, 'GET', '/api/labs/nao-existe')).statusCode, 404)

  for (const url of ['/api/auth/me', '/api/dashboard', '/api/classes', '/api/projects', '/api/materials', '/api/activities', '/api/notifications']) {
    const res = await call(app, 'GET', url)
    assert.equal(res.statusCode, 401, `${url} deve exigir autenticação`)
  }

  const badToken = await call(app, 'GET', '/api/auth/me', { token: 'token-invalido' })
  assert.equal(badToken.statusCode, 401)

  const missing = await call(app, 'GET', '/api/rota-inexistente')
  assert.equal(missing.statusCode, 404)
  assert.equal(typeof (missing.json() as { message: string }).message, 'string')
})

test('autenticação: login, perfil, registo, alteração e recuperação de palavra-passe', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const wrong = await call(app, 'POST', '/api/auth/login', { payload: { email: 'estudante@uem.ac.mz', password: 'errada' } })
  assert.equal(wrong.statusCode, 401)

  const student = await login(app, 'estudante@uem.ac.mz')
  assert.equal(student.user.role, 'student')
  assert.equal(student.user.institution?.slug, 'uem')
  assert.equal(student.token.length > 20, true)

  const me = await call(app, 'GET', '/api/auth/me', { token: student.token })
  assert.equal(me.statusCode, 200)
  assert.equal((me.json() as { user: AuthUser }).user.email, 'estudante@uem.ac.mz')

  const renamed = await call(app, 'PATCH', '/api/auth/me', { token: student.token, payload: { name: 'Carlos Mabunda Júnior' } })
  assert.equal(renamed.statusCode, 200)
  assert.equal((renamed.json() as { user: AuthUser }).user.name, 'Carlos Mabunda Júnior')

  // Registo fechado: sem convite/pré-registo não é possível criar conta
  const noInvite = await call(app, 'POST', '/api/auth/register', {
    payload: { name: 'Sem Convite', email: 'sem.convite@ispt.ac.mz', password: 'Password#2026' },
  })
  assert.equal(noInvite.statusCode, 403, noInvite.body)
  assert.equal(
    (await call(app, 'POST', '/api/auth/login', { payload: { email: 'sem.convite@ispt.ac.mz', password: 'Password#2026' } })).statusCode,
    401,
  )

  const isptAdmin = await login(app, 'admin@ispt.ac.mz')
  const isptTeacher = await login(app, 'docente@ispt.ac.mz')

  // O professor adiciona um estudante (nome + e-mail) que ainda não tem conta → convite de pré-registo
  const inviteStudent = await call(app, 'POST', '/api/classes/class-ispt-redes/students', {
    token: isptTeacher.token,
    payload: { name: 'Novo Estudante', email: 'novo@ispt.ac.mz' },
  })
  assert.equal(inviteStudent.statusCode, 201, inviteStudent.body)
  const afterInvite = inviteStudent.json() as ClassStudentsResponse
  assert.equal(afterInvite.students.length, 1)
  assert.equal(afterInvite.invitations.length, 1)
  assert.equal(afterInvite.invitations[0]?.email, 'novo@ispt.ac.mz')
  assert.equal(afterInvite.invitations[0]?.role, 'student')
  assert.equal(afterInvite.invitations[0]?.status, 'pending')
  assert.equal(afterInvite.invitations[0]?.classId, 'class-ispt-redes')

  // Uma palavra-passe fraca é rejeitada sem consumir o convite
  const weak = await call(app, 'POST', '/api/auth/register', {
    payload: { name: 'Outro', email: 'novo@ispt.ac.mz', password: '123' },
  })
  assert.equal(weak.statusCode, 400)

  // O registo com o e-mail convidado cria a conta (sem sessão) e inscreve-o automaticamente na turma
  const register = await call(app, 'POST', '/api/auth/register', {
    payload: { name: 'Novo Estudante', email: 'novo@ispt.ac.mz', password: 'Password#2026' },
  })
  assert.equal(register.statusCode, 201, register.body)
  const registerBody = register.json() as RegisterResponse
  assert.equal(registerBody.email, 'novo@ispt.ac.mz')
  assert.equal(registerBody.requiresEmailVerification, true)
  assert.equal(registerBody.emailDelivery?.provider, 'console')
  assert.equal(registerBody.emailDelivery?.status, 'logged')
  const firstConfirmationUrl = registerBody.devConfirmationUrl
  assert.ok(firstConfirmationUrl?.includes('/confirmar-email?token='))
  assert.equal('token' in registerBody, false)

  // Enquanto o e-mail não for confirmado, o login é recusado com o código próprio
  const blockedLogin = await call(app, 'POST', '/api/auth/login', {
    payload: { email: 'novo@ispt.ac.mz', password: 'Password#2026' },
  })
  assert.equal(blockedLogin.statusCode, 403, blockedLogin.body)
  assert.equal((blockedLogin.json() as { code?: string }).code, 'EMAIL_NOT_VERIFIED')

  const classAfterRegister = (await call(app, 'GET', '/api/classes/class-ispt-redes', { token: isptTeacher.token })).json() as ClassDetail
  assert.ok(classAfterRegister.students.some((item) => item.email === 'novo@ispt.ac.mz'))
  assert.equal(classAfterRegister.invitations.length, 0)
  assert.equal((await call(app, 'GET', '/api/invitations', { token: isptAdmin.token })).json().length, 0)

  // Reenvio de confirmação: resposta genérica para e-mails desconhecidos, novo link válido para contas por confirmar
  const resendUnknown = await call(app, 'POST', '/api/auth/resend-confirmation', {
    payload: { email: 'nao.existe@ispt.ac.mz' },
  })
  assert.equal(resendUnknown.statusCode, 200)
  assert.equal((resendUnknown.json() as ResendConfirmationResponse).devConfirmationUrl, undefined)
  const resend = await call(app, 'POST', '/api/auth/resend-confirmation', {
    payload: { email: 'Novo@ISPT.ac.mz' },
  })
  assert.equal(resend.statusCode, 200)
  const resentUrl = (resend.json() as ResendConfirmationResponse).devConfirmationUrl
  assert.ok(resentUrl && resentUrl !== firstConfirmationUrl)
  // O link anterior deixa de ser válido após o reenvio
  assert.equal(
    (await call(app, 'POST', '/api/auth/verify-email', { payload: { token: tokenFromUrl(firstConfirmationUrl) } })).statusCode,
    400,
  )
  await verifyEmail(app, resentUrl)
  // O link confirmado não pode ser reutilizado
  assert.equal(
    (await call(app, 'POST', '/api/auth/verify-email', { payload: { token: tokenFromUrl(resentUrl) } })).statusCode,
    400,
  )

  const registered = await login(app, 'novo@ispt.ac.mz', 'Password#2026')
  assert.equal(registered.user.role, 'student')
  assert.equal(registered.user.institution?.slug, 'ispt')
  assert.equal((await call(app, 'GET', '/api/classes/class-ispt-redes', { token: registered.token })).statusCode, 200)

  const duplicate = await call(app, 'POST', '/api/auth/register', {
    payload: { name: 'Outro', email: 'novo@ispt.ac.mz', password: 'Password#2026' },
  })
  assert.equal(duplicate.statusCode, 409)

  const invalidEmail = await call(app, 'POST', '/api/auth/register', {
    payload: { name: 'Outro', email: 'outro-invalido', password: 'Password#2026' },
  })
  assert.equal(invalidEmail.statusCode, 400)

  // Alteração de palavra-passe
  const wrongCurrent = await call(app, 'POST', '/api/auth/change-password', {
    token: registered.token,
    payload: { currentPassword: 'Errada#2026', newPassword: 'NovaPassword#2026' },
  })
  assert.equal(wrongCurrent.statusCode, 400)

  const changed = await call(app, 'POST', '/api/auth/change-password', {
    token: registered.token,
    payload: { currentPassword: 'Password#2026', newPassword: 'NovaPassword#2026' },
  })
  assert.equal(changed.statusCode, 200)
  const changedBody = changed.json() as ChangePasswordResponse
  assert.ok(changedBody.token.length > 20)
  // A sessão anterior é revogada; o token devolvido mantém a sessão actual
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: registered.token })).statusCode, 401)
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: changedBody.token })).statusCode, 200)
  assert.equal((await call(app, 'POST', '/api/auth/login', { payload: { email: 'novo@ispt.ac.mz', password: 'Password#2026' } })).statusCode, 401)
  await login(app, 'novo@ispt.ac.mz', 'NovaPassword#2026')

  // Recuperação de palavra-passe
  const forgotUnknown = await call(app, 'POST', '/api/auth/forgot-password', { payload: { email: 'nao-existe@uem.ac.mz' } })
  assert.equal(forgotUnknown.statusCode, 200)
  assert.equal((forgotUnknown.json() as ForgotPasswordResponse).resetToken, undefined)
  assert.ok((forgotUnknown.json() as ForgotPasswordResponse).message.length > 10)

  const forgot = await call(app, 'POST', '/api/auth/forgot-password', { payload: { email: 'novo@ispt.ac.mz' } })
  assert.equal(forgot.statusCode, 200)
  const resetToken = (forgot.json() as ForgotPasswordResponse).resetToken
  assert.ok(resetToken && resetToken.length >= 32)

  const reset = await call(app, 'POST', '/api/auth/reset-password', {
    payload: { token: resetToken, newPassword: 'OutraPassword#2026' },
  })
  assert.equal(reset.statusCode, 200)
  const reused = await call(app, 'POST', '/api/auth/reset-password', {
    payload: { token: resetToken, newPassword: 'MaisUma#2026' },
  })
  assert.equal(reused.statusCode, 400)
  // Redefinir a palavra-passe revoga todas as sessões existentes
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: changedBody.token })).statusCode, 401)
  const afterReset = await login(app, 'novo@ispt.ac.mz', 'OutraPassword#2026')

  // Alteração do e-mail de acesso (exige a palavra-passe actual)
  const wrongEmailPassword = await call(app, 'POST', '/api/auth/change-email', {
    token: afterReset.token,
    payload: { newEmail: 'novo.alterado@ispt.ac.mz', currentPassword: 'Errada#2026' },
  })
  assert.equal(wrongEmailPassword.statusCode, 400)

  const sameEmail = await call(app, 'POST', '/api/auth/change-email', {
    token: afterReset.token,
    payload: { newEmail: 'novo@ispt.ac.mz', currentPassword: 'OutraPassword#2026' },
  })
  assert.equal(sameEmail.statusCode, 400)

  const duplicateEmail = await call(app, 'POST', '/api/auth/change-email', {
    token: afterReset.token,
    payload: { newEmail: 'estudante@uem.ac.mz', currentPassword: 'OutraPassword#2026' },
  })
  assert.equal(duplicateEmail.statusCode, 409)

  const changedEmail = await call(app, 'POST', '/api/auth/change-email', {
    token: afterReset.token,
    payload: { newEmail: 'Novo.Alterado@ISPT.ac.mz', currentPassword: 'OutraPassword#2026' },
  })
  assert.equal(changedEmail.statusCode, 200, changedEmail.body)
  const changedEmailBody = changedEmail.json() as ChangeEmailResponse
  assert.equal(changedEmailBody.email, 'novo.alterado@ispt.ac.mz')
  assert.equal(changedEmailBody.requiresEmailVerification, true)
  assert.ok(changedEmailBody.devConfirmationUrl)
  // A sessão existente é revogada e o novo endereço tem de ser confirmado antes de entrar
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: afterReset.token })).statusCode, 401)
  assert.equal(
    (await call(app, 'POST', '/api/auth/login', { payload: { email: 'novo@ispt.ac.mz', password: 'OutraPassword#2026' } })).statusCode,
    401,
  )
  const unconfirmedLogin = await call(app, 'POST', '/api/auth/login', {
    payload: { email: 'novo.alterado@ispt.ac.mz', password: 'OutraPassword#2026' },
  })
  assert.equal(unconfirmedLogin.statusCode, 403)
  assert.equal((unconfirmedLogin.json() as { code?: string }).code, 'EMAIL_NOT_VERIFIED')
  await verifyEmail(app, changedEmailBody.devConfirmationUrl)
  const afterEmailChange = await login(app, 'novo.alterado@ispt.ac.mz', 'OutraPassword#2026')
  const meAfterEmail = await call(app, 'GET', '/api/auth/me', { token: afterEmailChange.token })
  assert.equal(meAfterEmail.statusCode, 200)
  assert.equal((meAfterEmail.json() as { user: AuthUser }).user.email, 'novo.alterado@ispt.ac.mz')

  // Terminar as outras sessões mantém apenas a sessão actual (token novo)
  const secondSession = await login(app, 'novo.alterado@ispt.ac.mz', 'OutraPassword#2026')
  const logoutAll = await call(app, 'POST', '/api/auth/logout-all', { token: afterEmailChange.token })
  assert.equal(logoutAll.statusCode, 200, logoutAll.body)
  const logoutBody = logoutAll.json() as LogoutAllResponse
  assert.ok(logoutBody.token.length > 20)
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: afterEmailChange.token })).statusCode, 401)
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: secondSession.token })).statusCode, 401)
  const currentSession = await call(app, 'GET', '/api/auth/me', { token: logoutBody.token })
  assert.equal(currentSession.statusCode, 200)

  // Conta suspensa não pode iniciar sessão e as sessões activas são revogadas
  const suspend = await call(app, 'PATCH', `/api/users/${afterEmailChange.user.id}`, {
    token: isptAdmin.token,
    payload: { status: 'suspended' },
  })
  assert.equal(suspend.statusCode, 200)
  const suspendedLogin = await call(app, 'POST', '/api/auth/login', {
    payload: { email: 'novo.alterado@ispt.ac.mz', password: 'OutraPassword#2026' },
  })
  assert.equal(suspendedLogin.statusCode, 403)
  const suspendedSession = await call(app, 'GET', '/api/auth/me', { token: logoutBody.token })
  assert.equal(suspendedSession.statusCode, 401)
})

test('foto de perfil: carregar, substituir, servir, listar e remover', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const student = await login(app, 'estudante@uem.ac.mz')
  const teacher = await login(app, 'docente@uem.ac.mz')
  const admin = await login(app, 'admin@uem.ac.mz')
  assert.equal(student.user.avatarUrl, null)

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )

  // Sem sessão não é possível carregar
  const unauthForm = multipartFile('photo', 'avatar.png', 'image/png', png)
  const unauth = await app.inject({
    method: 'POST',
    url: '/api/auth/me/photo',
    headers: unauthForm.headers,
    payload: unauthForm.payload,
  })
  assert.equal(unauth.statusCode, 401)

  // Conteúdo que não é imagem é rejeitado, mesmo com nome/MIME de PNG
  const fakeForm = multipartFile('photo', 'avatar.png', 'image/png', Buffer.from('isto nao e uma imagem'))
  const fake = await app.inject({
    method: 'POST',
    url: '/api/auth/me/photo',
    headers: { ...fakeForm.headers, authorization: `Bearer ${student.token}` },
    payload: fakeForm.payload,
  })
  assert.equal(fake.statusCode, 400, fake.body)
  assert.match((fake.json() as { message: string }).message, /JPG, PNG ou WebP/)

  // Carregar PNG válido
  const uploadForm = multipartFile('photo', 'avatar.png', 'image/png', png)
  const uploaded = await app.inject({
    method: 'POST',
    url: '/api/auth/me/photo',
    headers: { ...uploadForm.headers, authorization: `Bearer ${student.token}` },
    payload: uploadForm.payload,
  })
  assert.equal(uploaded.statusCode, 200, uploaded.body)
  const uploadedUser = (uploaded.json() as { user: AuthUser }).user
  assert.ok(uploadedUser.avatarUrl)
  assert.match(uploadedUser.avatarUrl, /^\/uploads\/avatars\/usr-student-uem\?v=/)

  // A imagem é servida publicamente com o tipo e os bytes correctos
  const served = await call(app, 'GET', uploadedUser.avatarUrl)
  assert.equal(served.statusCode, 200)
  assert.equal(served.headers['content-type'], 'image/png')
  assert.equal(served.headers['x-content-type-options'], 'nosniff')
  assert.deepEqual(served.rawPayload, png)

  // /api/auth/me e novo login devolvem o URL da foto
  const me = await call(app, 'GET', '/api/auth/me', { token: student.token })
  assert.equal((me.json() as { user: AuthUser }).user.avatarUrl, uploadedUser.avatarUrl)
  assert.equal((await login(app, 'estudante@uem.ac.mz')).user.avatarUrl, uploadedUser.avatarUrl)

  // Visível para a administração e para o docente da turma
  const users = await call(app, 'GET', '/api/users', { token: admin.token })
  const listed = (users.json() as { id: string; avatarUrl: string | null }[]).find((item) => item.id === student.user.id)
  assert.equal(listed?.avatarUrl, uploadedUser.avatarUrl)
  const classDetail = await call(app, 'GET', '/api/classes/class-uem-circuitos', { token: teacher.token })
  const enrolled = (classDetail.json() as ClassDetail).students.find((item) => item.id === student.user.id)
  assert.equal(enrolled?.avatarUrl, uploadedUser.avatarUrl)

  // Substituir por JPEG invalida o URL anterior
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('engilab-jpeg')])
  const replaceForm = multipartFile('photo', 'avatar.jpg', 'image/jpeg', jpeg)
  const replaced = await app.inject({
    method: 'POST',
    url: '/api/auth/me/photo',
    headers: { ...replaceForm.headers, authorization: `Bearer ${student.token}` },
    payload: replaceForm.payload,
  })
  assert.equal(replaced.statusCode, 200, replaced.body)
  const replacedUrl = (replaced.json() as { user: AuthUser }).user.avatarUrl
  assert.ok(replacedUrl)
  assert.notEqual(replacedUrl, uploadedUser.avatarUrl)
  assert.match(replacedUrl, /^\/uploads\/avatars\/usr-student-uem\?v=/)
  assert.equal((await call(app, 'GET', uploadedUser.avatarUrl)).statusCode, 404)
  assert.equal((await call(app, 'GET', '/uploads/avatars/usr-student-uem')).statusCode, 200)
  const servedJpeg = await call(app, 'GET', replacedUrl)
  assert.equal(servedJpeg.statusCode, 200)
  assert.equal(servedJpeg.headers['content-type'], 'image/jpeg')

  // Acima de 2 MB é rejeitado com 413 e a foto anterior mantém-se
  const big = Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)])
  const bigForm = multipartFile('photo', 'grande.png', 'image/png', big)
  const tooBig = await app.inject({
    method: 'POST',
    url: '/api/auth/me/photo',
    headers: { ...bigForm.headers, authorization: `Bearer ${student.token}` },
    payload: bigForm.payload,
  })
  assert.equal(tooBig.statusCode, 413, tooBig.body)
  assert.match((tooBig.json() as { message: string }).message, /2 MB/)
  const meAfterBig = await call(app, 'GET', '/api/auth/me', { token: student.token })
  assert.equal((meAfterBig.json() as { user: AuthUser }).user.avatarUrl, replacedUrl)

  // Remover foto apaga a imagem da base de dados e limpa o perfil
  const removed = await call(app, 'DELETE', '/api/auth/me/photo', { token: student.token })
  assert.equal(removed.statusCode, 200)
  assert.equal((removed.json() as { user: AuthUser }).user.avatarUrl, null)
  assert.equal((await call(app, 'GET', replacedUrl)).statusCode, 404)
  // Repetir a remoção é inofensivo
  const removedAgain = await call(app, 'DELETE', '/api/auth/me/photo', { token: student.token })
  assert.equal(removedAgain.statusCode, 200)
})

test('permissões por perfil e gestão de instituições pelo superadministrador', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const student = await login(app, 'estudante@uem.ac.mz')
  const teacher = await login(app, 'docente@uem.ac.mz')
  const admin = await login(app, 'admin@uem.ac.mz')
  const superadmin = await login(app, 'superadmin@engilab.app')

  // Guardas de perfil
  assert.equal((await call(app, 'POST', '/api/courses', { token: student.token, payload: { name: 'X', code: 'X1' } })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/users', { token: student.token })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/users', { token: teacher.token })).statusCode, 403)
  assert.equal((await call(app, 'POST', '/api/users', { token: teacher.token, payload: { name: 'X', email: 'x@uem.ac.mz', password: 'Password#2026', role: 'student' } })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/reports/overview', { token: student.token })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/institutions', { token: admin.token })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/institutions', { token: teacher.token })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/institutions', { token: superadmin.token })).statusCode, 200)
  assert.equal((await call(app, 'POST', '/api/activities', { token: student.token, payload: { classId: 'class-uem-circuitos', title: 'X' } })).statusCode, 403)
  assert.equal((await call(app, 'POST', '/api/materials', { token: student.token, payload: { title: 'X', type: 'article', area: 'geral' } })).statusCode, 403)
  assert.equal((await call(app, 'POST', '/api/projects', { token: superadmin.token, payload: { title: 'X' } })).statusCode, 403)

  // Superadmin cria instituição com administrador inicial
  const created = await call(app, 'POST', '/api/institutions', {
    token: superadmin.token,
    payload: {
      name: 'Universidade Pedagógica de Maputo',
      slug: 'up-maputo',
      plan: 'premium',
      adminName: 'Gestor UP',
      adminEmail: 'admin@up.ac.mz',
      adminPassword: 'Password#2026',
    },
  })
  assert.equal(created.statusCode, 201, created.body)
  const institution = created.json() as InstitutionInfo
  assert.equal(institution.slug, 'up-maputo')
  assert.equal(institution.stats?.users, 1)
  assert.equal(institution.licenseStatus, 'active')
  assert.equal(institution.licenseActive, true)
  assert.equal(institution.licensedUntil, null)
  assert.ok(institution.licensedAt)

  const duplicate = await call(app, 'POST', '/api/institutions', {
    token: superadmin.token,
    payload: {
      name: 'Duplicada',
      slug: 'up-maputo',
      plan: 'free',
      adminName: 'Outro',
      adminEmail: 'outro@up.ac.mz',
      adminPassword: 'Password#2026',
    },
  })
  assert.equal(duplicate.statusCode, 409)

  const newAdmin = await login(app, 'admin@up.ac.mz', 'Password#2026')
  assert.equal(newAdmin.user.role, 'admin')
  assert.equal(newAdmin.user.institutionId, institution.id)

  // Público já lista a nova instituição
  const publicList = await call(app, 'GET', '/api/public/institutions')
  assert.ok((publicList.json() as { slug: string }[]).some((item) => item.slug === 'up-maputo'))

  const ownInstitution = await call(app, 'GET', '/api/institution', { token: newAdmin.token })
  assert.equal((ownInstitution.json() as InstitutionInfo).name, 'Universidade Pedagógica de Maputo')
  const patched = await call(app, 'PATCH', '/api/institution', {
    token: newAdmin.token,
    payload: { name: 'Universidade Pedagógica — Maputo' },
  })
  assert.equal(patched.statusCode, 200)
  assert.equal((patched.json() as InstitutionInfo).name, 'Universidade Pedagógica — Maputo')

  // Administrador institucional não pode gerir a lista global de instituições
  assert.equal((await call(app, 'GET', '/api/institutions', { token: newAdmin.token })).statusCode, 403)

  // Superadmin actualiza plano/estado
  const update = await call(app, 'PATCH', `/api/institutions/${institution.id}`, {
    token: superadmin.token,
    payload: { plan: 'institutional' },
  })
  assert.equal(update.statusCode, 200)
  assert.equal((update.json() as InstitutionInfo).plan, 'institutional')

  // Suspender instituição bloqueia login dos seus utilizadores
  const suspend = await call(app, 'PATCH', `/api/institutions/${institution.id}`, {
    token: superadmin.token,
    payload: { status: 'suspended' },
  })
  assert.equal(suspend.statusCode, 200)
  const blocked = await call(app, 'POST', '/api/auth/login', { payload: { email: 'admin@up.ac.mz', password: 'Password#2026' } })
  assert.equal(blocked.statusCode, 403)
  const blockedSession = await call(app, 'GET', '/api/auth/me', { token: newAdmin.token })
  assert.equal(blockedSession.statusCode, 403)

  // Instituição suspensa não aparece nas públicas
  const publicAfter = await call(app, 'GET', '/api/public/institutions')
  assert.ok(!(publicAfter.json() as { slug: string }[]).some((item) => item.slug === 'up-maputo'))
})

test('superadministrador gere contas de todas as instituições e recupera acessos', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const superadmin = await login(app, 'superadmin@engilab.app')
  const uemAdmin = await login(app, 'admin@uem.ac.mz')
  const uemTeacher = await login(app, 'docente@uem.ac.mz')
  const uemStudent = await login(app, 'estudante@uem.ac.mz')
  const isptStudent = await login(app, 'estudante@ispt.ac.mz')

  // A gestão global de utilizadores está reservada ao superadministrador
  for (const token of [uemAdmin.token, uemTeacher.token, uemStudent.token]) {
    assert.equal((await call(app, 'GET', '/api/platform/users', { token })).statusCode, 403)
    assert.equal(
      (await call(app, 'PATCH', '/api/platform/users/usr-teacher-uem', { token, payload: { name: 'Alterado' } })).statusCode,
      403,
    )
    assert.equal(
      (
        await call(app, 'POST', '/api/platform/users', {
          token,
          payload: {
            institutionId: 'inst-uem',
            role: 'teacher',
            name: 'Intruso',
            email: 'intruso@uem.ac.mz',
            password: 'Password#2026',
          },
        })
      ).statusCode,
      403,
    )
  }
  assert.equal((await call(app, 'GET', '/api/platform/users')).statusCode, 401)

  // Lista todas as contas institucionais (UEM e ISPT), sem o próprio superadmin
  const allRes = await call(app, 'GET', '/api/platform/users', { token: superadmin.token })
  assert.equal(allRes.statusCode, 200, allRes.body)
  const allUsers = allRes.json() as PlatformUser[]
  assert.equal(allUsers.length, 9)
  assert.equal(allUsers.filter((item) => item.institutionSlug === 'uem').length, 6)
  assert.equal(allUsers.filter((item) => item.institutionSlug === 'ispt').length, 3)
  assert.ok(allUsers.every((item) => item.role !== 'superadmin'))
  assert.ok(allUsers.every((item) => item.institutionName.length > 0))

  // Filtros por instituição, perfil e pesquisa
  const isptUsers = await call(app, 'GET', '/api/platform/users?institutionId=inst-ispt', { token: superadmin.token })
  assert.equal((isptUsers.json() as PlatformUser[]).length, 3)
  assert.ok((isptUsers.json() as PlatformUser[]).every((item) => item.institutionId === 'inst-ispt'))
  const teachers = await call(app, 'GET', '/api/platform/users?role=teacher', { token: superadmin.token })
  assert.equal((teachers.json() as PlatformUser[]).length, 3)
  const search = await call(app, 'GET', '/api/platform/users?q=sofia', { token: superadmin.token })
  const sofia = search.json() as PlatformUser[]
  assert.equal(sofia.length, 1)
  assert.equal(sofia[0]?.email, 'docente@ispt.ac.mz')
  assert.equal(
    (await call(app, 'GET', '/api/platform/users?role=superadmin', { token: superadmin.token })).statusCode,
    400,
  )

  // Recuperar o acesso de uma instituição: criar directamente uma nova directora institucional no ISPT
  const created = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-ispt',
      role: 'admin',
      name: 'Nova Directora ISPT',
      email: 'nova.diretora@ispt.ac.mz',
      password: 'Recuperar#2026',
    },
  })
  assert.equal(created.statusCode, 201, created.body)
  const newAdmin = created.json() as PlatformUser
  assert.equal(newAdmin.institutionId, 'inst-ispt')
  assert.equal(newAdmin.institutionSlug, 'ispt')
  assert.equal(newAdmin.role, 'admin')
  assert.equal(newAdmin.status, 'active')
  assert.equal(newAdmin.avatarUrl, null)

  const newAdminLogin = await login(app, 'nova.diretora@ispt.ac.mz', 'Recuperar#2026')
  assert.equal(newAdminLogin.user.role, 'admin')
  assert.equal(newAdminLogin.user.institution?.slug, 'ispt')
  const isptList = await call(app, 'GET', '/api/users', { token: newAdminLogin.token })
  assert.equal(isptList.statusCode, 200)
  const isptListed = isptList.json() as { id: string; email: string }[]
  assert.ok(isptListed.some((item) => item.email === 'nova.diretora@ispt.ac.mz'))
  assert.ok(isptListed.every((item) => item.id !== 'usr-admin-uem' && item.id !== 'usr-teacher-uem'))
  assert.equal((await call(app, 'GET', '/api/institutions', { token: newAdminLogin.token })).statusCode, 403)

  // Também pode criar professores e estudantes directamente (ex.: conta antiga perdida)
  const studentCreated = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-uem',
      role: 'student',
      name: 'Estudante Recuperado',
      email: 'recuperado@uem.ac.mz',
      password: 'Student#2026',
    },
  })
  assert.equal(studentCreated.statusCode, 201, studentCreated.body)
  assert.equal((await login(app, 'recuperado@uem.ac.mz', 'Student#2026')).user.role, 'student')
  const updatedList = (await call(app, 'GET', '/api/platform/users', { token: superadmin.token })).json() as PlatformUser[]
  assert.equal(updatedList.length, 11)

  // E-mail duplicado, instituição inexistente e perfil superadmin são rejeitados
  const duplicate = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-ispt',
      role: 'teacher',
      name: 'Duplicado',
      email: 'docente@ispt.ac.mz',
      password: 'Password#2026',
    },
  })
  assert.equal(duplicate.statusCode, 409)
  const missingInstitution = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-inexistente',
      role: 'teacher',
      name: 'Sem Instituição',
      email: 'sem.instituicao@ispt.ac.mz',
      password: 'Password#2026',
    },
  })
  assert.equal(missingInstitution.statusCode, 404)
  const superRole = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-ispt',
      role: 'superadmin',
      name: 'Outro Super',
      email: 'outro.super@ispt.ac.mz',
      password: 'Password#2026',
    },
  })
  assert.equal(superRole.statusCode, 400)

  // Criar a conta directamente revoga convites pendentes para o mesmo e-mail
  const invitation = await call(app, 'POST', '/api/users', {
    token: uemAdmin.token,
    payload: { name: 'Professor Convidado', email: 'convite@uem.ac.mz', role: 'teacher' },
  })
  assert.equal(invitation.statusCode, 201, invitation.body)
  const direct = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-uem',
      role: 'teacher',
      name: 'Professor Directo',
      email: 'convite@uem.ac.mz',
      password: 'Directo#2026',
    },
  })
  assert.equal(direct.statusCode, 201, direct.body)
  const pending = await call(app, 'GET', '/api/invitations', { token: uemAdmin.token })
  assert.ok(!(pending.json() as Invitation[]).some((item) => item.email === 'convite@uem.ac.mz'))
  assert.equal((await login(app, 'convite@uem.ac.mz', 'Directo#2026')).user.role, 'teacher')

  // Repor palavra-passe e alterar e-mail de um professor de outra instituição
  const patched = await call(app, 'PATCH', '/api/platform/users/usr-teacher-ispt', {
    token: superadmin.token,
    payload: {
      name: 'Eng.ª Sofia Langa Reposta',
      email: 'sofia.nova@ispt.ac.mz',
      password: 'NovaSenha#2026',
    },
  })
  assert.equal(patched.statusCode, 200, patched.body)
  const patchedUser = patched.json() as PlatformUser
  assert.equal(patchedUser.email, 'sofia.nova@ispt.ac.mz')
  assert.equal(patchedUser.name, 'Eng.ª Sofia Langa Reposta')
  assert.equal((await call(app, 'POST', '/api/auth/login', { payload: { email: 'docente@ispt.ac.mz', password: DEMO_PASSWORD } })).statusCode, 401)
  assert.equal((await call(app, 'POST', '/api/auth/login', { payload: { email: 'sofia.nova@ispt.ac.mz', password: DEMO_PASSWORD } })).statusCode, 401)
  assert.equal((await login(app, 'sofia.nova@ispt.ac.mz', 'NovaSenha#2026')).user.id, 'usr-teacher-ispt')

  // E-mail duplicado e perfil/instituição imutáveis
  assert.equal(
    (
      await call(app, 'PATCH', '/api/platform/users/usr-student-ispt', {
        token: superadmin.token,
        payload: { email: 'estudante@uem.ac.mz' },
      })
    ).statusCode,
    409,
  )
  const roleAttempt = await call(app, 'PATCH', '/api/platform/users/usr-student-ispt', {
    token: superadmin.token,
    payload: { role: 'admin' },
  })
  assert.equal((roleAttempt.json() as PlatformUser).role, 'student')
  assert.equal(
    (await call(app, 'PATCH', '/api/platform/users/usr-super', { token: superadmin.token, payload: { name: 'Global' } })).statusCode,
    404,
  )

  // Suspender invalida login e sessões activas; reactivar repõe o acesso
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: isptStudent.token })).statusCode, 200)
  const suspended = await call(app, 'PATCH', '/api/platform/users/usr-student-ispt', {
    token: superadmin.token,
    payload: { status: 'suspended' },
  })
  assert.equal(suspended.statusCode, 200)
  assert.equal((suspended.json() as PlatformUser).status, 'suspended')
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: isptStudent.token })).statusCode, 401)
  assert.equal(
    (await call(app, 'POST', '/api/auth/login', { payload: { email: 'estudante@ispt.ac.mz', password: DEMO_PASSWORD } })).statusCode,
    403,
  )
  const reactivated = await call(app, 'PATCH', '/api/platform/users/usr-student-ispt', {
    token: superadmin.token,
    payload: { status: 'active' },
  })
  assert.equal(reactivated.statusCode, 200)
  assert.equal((await login(app, 'estudante@ispt.ac.mz')).user.status, 'active')

  // Instituição sem licença activa não aceita novas contas até ser regularizada
  const revoke = await call(app, 'PATCH', '/api/institutions/inst-ispt', {
    token: superadmin.token,
    payload: { licenseStatus: 'inactive' },
  })
  assert.equal(revoke.statusCode, 200)
  const blocked = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-ispt',
      role: 'teacher',
      name: 'Bloqueado',
      email: 'bloqueado@ispt.ac.mz',
      password: 'Password#2026',
    },
  })
  assert.equal(blocked.statusCode, 403)
  const restore = await call(app, 'PATCH', '/api/institutions/inst-ispt', {
    token: superadmin.token,
    payload: { licenseStatus: 'active', licensedUntil: null },
  })
  assert.equal(restore.statusCode, 200)
  const allowed = await call(app, 'POST', '/api/platform/users', {
    token: superadmin.token,
    payload: {
      institutionId: 'inst-ispt',
      role: 'teacher',
      name: 'Depois Da Licença',
      email: 'depois@ispt.ac.mz',
      password: 'Password#2026',
    },
  })
  assert.equal(allowed.statusCode, 201, allowed.body)
})

test('isolamento entre instituições: UEM e ISPT não acedem a dados uma da outra', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const isptAdmin = await login(app, 'admin@ispt.ac.mz')
  const isptTeacher = await login(app, 'docente@ispt.ac.mz')
  const isptStudent = await login(app, 'estudante@ispt.ac.mz')
  const uemAdmin = await login(app, 'admin@uem.ac.mz')
  const uemStudent = await login(app, 'estudante@uem.ac.mz')

  // Turmas
  const isptClasses = (await call(app, 'GET', '/api/classes', { token: isptAdmin.token })).json() as ClassRoom[]
  assert.deepEqual(isptClasses.map((c) => c.id), ['class-ispt-redes'])
  assert.equal((await call(app, 'GET', '/api/classes/class-uem-circuitos', { token: isptAdmin.token })).statusCode, 404)
  assert.equal((await call(app, 'PATCH', '/api/classes/class-uem-circuitos', { token: isptAdmin.token, payload: { name: 'Hackeada' } })).statusCode, 404)
  assert.equal((await call(app, 'DELETE', '/api/classes/class-uem-circuitos', { token: isptAdmin.token })).statusCode, 404)
  assert.equal((await call(app, 'POST', '/api/classes/class-ispt-redes/students', { token: isptAdmin.token, payload: { email: 'estudante@uem.ac.mz' } })).statusCode, 404)
  // Professor do ISPT não pode gerir turma que não é sua, mesmo na sua instituição
  assert.equal((await call(app, 'POST', '/api/classes/class-uem-circuitos/students', { token: isptTeacher.token, payload: { email: 'estudante@ispt.ac.mz' } })).statusCode, 404)

  // Aluno UEM não vê turma do ISPT
  const uemClasses = (await call(app, 'GET', '/api/classes', { token: uemStudent.token })).json() as ClassRoom[]
  assert.ok(uemClasses.every((c) => c.institutionId === 'inst-uem'))
  assert.ok(!uemClasses.some((c) => c.id === 'class-ispt-redes'))
  assert.equal((await call(app, 'GET', '/api/classes/class-ispt-redes', { token: uemStudent.token })).statusCode, 404)

  // Materiais
  const isptMaterials = (await call(app, 'GET', '/api/materials', { token: isptAdmin.token })).json() as Material[]
  assert.deepEqual(isptMaterials.map((m) => m.id), ['mat-ispt-guia-ip'])
  assert.equal((await call(app, 'GET', '/api/materials/mat-kirchhoff', { token: isptAdmin.token })).statusCode, 404)
  assert.equal((await call(app, 'PATCH', '/api/materials/mat-kirchhoff', { token: isptAdmin.token, payload: { title: 'Alterado' } })).statusCode, 404)
  assert.equal((await call(app, 'DELETE', '/api/materials/mat-kirchhoff', { token: isptAdmin.token })).statusCode, 404)

  // Projectos e experiências
  assert.equal((await call(app, 'GET', '/api/projects/proj-carlos-ohm', { token: isptAdmin.token })).statusCode, 404)
  assert.equal((await call(app, 'PATCH', '/api/projects/proj-carlos-ohm', { token: isptAdmin.token, payload: { title: 'X' } })).statusCode, 404)
  const isptProjects = (await call(app, 'GET', '/api/projects', { token: isptAdmin.token })).json() as { id: string }[]
  assert.deepEqual(isptProjects.map((p) => p.id), ['proj-ispt-subredes'])
  const isptExperiments = (await call(app, 'GET', '/api/experiments', { token: isptStudent.token })).json() as { id: string }[]
  assert.deepEqual(isptExperiments.map((e) => e.id), ['exp-subredes-ispt'])
  // Aluno ISPT tenta guardar experiência num projecto UEM → 404
  const crossExperiment = await call(app, 'POST', '/api/experiments', {
    token: isptStudent.token,
    payload: {
      projectId: 'proj-carlos-ohm',
      labId: 'subnetting-ipv4',
      title: 'Tentativa',
      parameters: {},
      results: {},
      summary: [],
    },
  })
  assert.equal(crossExperiment.statusCode, 404)

  // Actividades
  const isptActivities = (await call(app, 'GET', '/api/activities', { token: isptAdmin.token })).json() as { id: string }[]
  assert.deepEqual(isptActivities.map((a) => a.id), ['act-ispt-redes'])
  assert.equal((await call(app, 'GET', '/api/activities/act-uem-ohm', { token: isptAdmin.token })).statusCode, 404)
  assert.equal((await call(app, 'GET', '/api/activities/act-uem-ohm', { token: isptStudent.token })).statusCode, 404)
  assert.equal((await call(app, 'PATCH', '/api/activities/act-uem-ohm', { token: isptAdmin.token, payload: { title: 'X' } })).statusCode, 404)
  assert.equal((await call(app, 'DELETE', '/api/activities/act-uem-ohm', { token: isptAdmin.token })).statusCode, 404)
  assert.equal((await call(app, 'GET', '/api/activities/act-uem-ohm/submissions', { token: isptTeacher.token })).statusCode, 404)
  const crossSubmit = await call(app, 'POST', '/api/activities/act-uem-ohm/submissions', {
    token: isptStudent.token,
    payload: { content: 'Tentativa de submissão cruzada' },
  })
  assert.equal(crossSubmit.statusCode, 404)

  // Submissões e avaliação
  assert.equal((await call(app, 'PATCH', '/api/submissions/sub-uem-ohm-dina/grade', { token: isptTeacher.token, payload: { grade: 10 } })).statusCode, 404)
  assert.equal((await call(app, 'PATCH', '/api/users/usr-student-uem', { token: isptAdmin.token, payload: { status: 'suspended' } })).statusCode, 404)
  // Admin UEM não avalia submissão do ISPT
  assert.equal((await call(app, 'PATCH', '/api/submissions/sub-ispt-redes-helio/grade', { token: uemAdmin.token, payload: { grade: 10 } })).statusCode, 404)

  // Cursos: mesmo código permitido em instituições diferentes
  const uemCourse = await call(app, 'POST', '/api/courses', { token: uemAdmin.token, payload: { name: 'Curso UEM', code: 'LRS' } })
  assert.equal(uemCourse.statusCode, 201)
  const isptCourseDup = await call(app, 'POST', '/api/courses', { token: isptAdmin.token, payload: { name: 'Repetido', code: 'LRS' } })
  assert.equal(isptCourseDup.statusCode, 409)

  // Pesquisa e relatórios ficam no âmbito da instituição
  const isptSearch = (await call(app, 'GET', '/api/search?q=sub-redes', { token: isptTeacher.token })).json() as SearchResults
  assert.ok(isptSearch.activities.every((a) => a.id !== 'act-uem-subnet'))
  assert.ok(isptSearch.materials.every((m) => m.id !== 'mat-subnetting-guia'))
  assert.ok(isptSearch.projects.every((p) => p.id !== 'proj-dina-filtro'))

  const isptReports = (await call(app, 'GET', '/api/reports/overview', { token: isptAdmin.token })).json() as ReportsOverview
  assert.equal(isptReports.totals.classes, 1)
  assert.equal(isptReports.totals.students, 1)
  assert.equal(isptReports.totals.submissions, 1)
  assert.ok(isptReports.classPerformance.every((row) => row.classId === 'class-ispt-redes'))
  assert.ok(isptReports.recentSubmissions.every((sub) => sub.studentId === 'usr-student-ispt'))

  const uemReports = (await call(app, 'GET', '/api/reports/overview', { token: uemAdmin.token })).json() as ReportsOverview
  assert.equal(uemReports.totals.classes, 3)
  assert.ok(uemReports.recentSubmissions.every((sub) => sub.studentId !== 'usr-student-ispt'))

  // Notificações de outro utilizador não são acessíveis
  assert.equal((await call(app, 'PATCH', '/api/notifications/notif-carlos-grade/read', { token: isptStudent.token })).statusCode, 404)
})

test('fluxo académico completo: turma, matrícula, actividade, submissão, avaliação e notificações', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const teacher = await login(app, 'docente@uem.ac.mz')
  const otherTeacher = await login(app, 'docente2@uem.ac.mz')
  const student = await login(app, 'estudante@uem.ac.mz')
  const admin = await login(app, 'admin@uem.ac.mz')

  // Docente cria turma no seu curso
  const classRes = await call(app, 'POST', '/api/classes', {
    token: teacher.token,
    payload: { name: 'Electrónica Aplicada — Turma B', courseId: 'course-uem-lee', academicYear: '2026/2027', semester: '2.º Semestre' },
  })
  assert.equal(classRes.statusCode, 201, classRes.body)
  const createdClass = classRes.json() as ClassRoom
  assert.equal(createdClass.teacherId, teacher.user.id)
  assert.equal(createdClass.studentCount, 0)
  assert.equal(createdClass.activityCount, 0)

  // Outro docente não pode gerir a turma (editar/eliminar), mas pode consultá-la
  assert.equal((await call(app, 'PATCH', `/api/classes/${createdClass.id}`, { token: otherTeacher.token, payload: { name: 'X' } })).statusCode, 403)
  assert.equal((await call(app, 'DELETE', `/api/classes/${createdClass.id}`, { token: otherTeacher.token })).statusCode, 403)
  assert.equal((await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: otherTeacher.token })).statusCode, 200)
  // A docente titular actualiza a turma
  const classPatch = await call(app, 'PATCH', `/api/classes/${createdClass.id}`, { token: teacher.token, payload: { description: 'Turma prática de electrónica.' } })
  assert.equal(classPatch.statusCode, 200)
  assert.equal((classPatch.json() as ClassRoom).description, 'Turma prática de electrónica.')
  // Curso de outra instituição é rejeitado
  assert.equal((await call(app, 'POST', '/api/classes', { token: teacher.token, payload: { name: 'Turma', courseId: 'course-ispt-lrs', academicYear: '2026/2027' } })).statusCode, 400)

  // Matrícula de estudantes: conta existente na instituição é inscrita directamente
  const enroll = await call(app, 'POST', `/api/classes/${createdClass.id}/students`, {
    token: teacher.token,
    payload: { email: 'estudante@uem.ac.mz' },
  })
  assert.equal(enroll.statusCode, 201, enroll.body)
  const enrollBody = enroll.json() as ClassStudentsResponse
  assert.equal(enrollBody.students.length, 1)
  assert.equal(enrollBody.invitations.length, 0)
  assert.equal((await call(app, 'POST', `/api/classes/${createdClass.id}/students`, { token: teacher.token, payload: { email: 'estudante@uem.ac.mz' } })).statusCode, 409)
  // E-mail sem conta: exige nome e cria convite (pré-registo) ligado à turma
  assert.equal((await call(app, 'POST', `/api/classes/${createdClass.id}/students`, { token: teacher.token, payload: { email: 'inexistente@uem.ac.mz' } })).statusCode, 400)
  const inviteRes = await call(app, 'POST', `/api/classes/${createdClass.id}/students`, {
    token: teacher.token,
    payload: { email: 'inexistente@uem.ac.mz', name: 'Estudante Convidado' },
  })
  assert.equal(inviteRes.statusCode, 201, inviteRes.body)
  const invitedBody = inviteRes.json() as ClassStudentsResponse
  assert.equal(invitedBody.students.length, 1)
  assert.equal(invitedBody.invitations.length, 1)
  assert.equal(invitedBody.invitations[0]?.email, 'inexistente@uem.ac.mz')
  assert.equal(invitedBody.invitations[0]?.classId, createdClass.id)
  const teacherClassBefore = (await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: teacher.token })).json() as ClassDetail
  assert.equal(teacherClassBefore.students.length, 1)
  assert.equal(teacherClassBefore.invitations.length, 1)
  // Conta com outro papel não pode ser adicionada como estudante
  assert.equal((await call(app, 'POST', `/api/classes/${createdClass.id}/students`, { token: teacher.token, payload: { email: 'docente@uem.ac.mz' } })).statusCode, 409)
  // Qualquer docente da instituição pode adicionar e remover estudantes numa turma alheia
  const otherAdds = await call(app, 'POST', `/api/classes/${createdClass.id}/students`, {
    token: otherTeacher.token,
    payload: { email: 'eduardo@uem.ac.mz' },
  })
  assert.equal(otherAdds.statusCode, 201, otherAdds.body)
  assert.ok((otherAdds.json() as ClassStudentsResponse).students.some((item) => item.email === 'eduardo@uem.ac.mz'))
  const eduardoClass = await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: (await login(app, 'eduardo@uem.ac.mz')).token })
  assert.equal(eduardoClass.statusCode, 200)
  const otherRemoves = await call(app, 'DELETE', `/api/classes/${createdClass.id}/students/usr-student-uem-3`, { token: otherTeacher.token })
  assert.equal(otherRemoves.statusCode, 200, otherRemoves.body)
  assert.equal((await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: (await login(app, 'eduardo@uem.ac.mz')).token })).statusCode, 403)

  // O convidado inscreve-se em /registo → conta criada com o perfil do convite e inscrição automática na turma
  const invitedUser = await registerAndVerify(app, {
    name: 'Estudante Convidado',
    email: 'inexistente@uem.ac.mz',
    password: 'Password#2026',
  })
  assert.equal(invitedUser.user.role, 'student')
  assert.equal(invitedUser.user.institutionId, 'inst-uem')
  const classAfterInvite = (await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: teacher.token })).json() as ClassDetail
  assert.equal(classAfterInvite.students.length, 2)
  assert.equal(classAfterInvite.invitations.length, 0)
  // O professor recebeu notificação de convite aceite
  const teacherInviteNotifications = (await call(app, 'GET', '/api/notifications', { token: teacher.token })).json() as NotificationsResponse
  assert.ok(teacherInviteNotifications.items.some((item) => item.title === 'Convite aceite'))

  // Aluno inscrito vê a turma; aluno não inscrito não
  const studentClass = await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: student.token })
  assert.equal(studentClass.statusCode, 200)
  const classDetail = studentClass.json() as ClassDetail
  assert.equal(classDetail.enrolled, true)
  assert.equal(classDetail.students.length, 2)
  assert.equal(classDetail.invitations.length, 0)
  assert.equal((await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: (await login(app, 'dina@uem.ac.mz')).token })).statusCode, 403)

  // Actividade em rascunho
  assert.equal(
    (await call(app, 'POST', '/api/activities', {
      token: teacher.token,
      payload: { classId: 'class-uem-mecanica', title: 'Actividade em turma alheia', status: 'draft' },
    })).statusCode,
    403,
  )
  const draftRes = await call(app, 'POST', '/api/activities', {
    token: teacher.token,
    payload: {
      classId: createdClass.id,
      title: 'Relatório — Filtro RC',
      description: 'Determine a frequência de corte e o ganho a 1 kHz.',
      labId: 'filtro-rc',
      maxGrade: 20,
      dueDate: new Date(Date.now() + 5 * 86400000).toISOString(),
      status: 'draft',
    },
  })
  assert.equal(draftRes.statusCode, 201, draftRes.body)
  const draft = draftRes.json() as ActivityDetail
  assert.equal(draft.status, 'draft')
  assert.equal(draft.labId, 'filtro-rc')

  // Aluno não vê rascunhos nem consegue submeter
  const studentListBefore = (await call(app, 'GET', '/api/activities', { token: student.token })).json() as { id: string }[]
  assert.ok(!studentListBefore.some((a) => a.id === draft.id))
  assert.equal((await call(app, 'GET', `/api/activities/${draft.id}`, { token: student.token })).statusCode, 404)
  const submitDraft = await call(app, 'POST', `/api/activities/${draft.id}/submissions`, { token: student.token, payload: { content: 'Tentativa antes de publicar' } })
  assert.equal(submitDraft.statusCode, 400)

  // Publicação gera notificação para os alunos inscritos
  const publish = await call(app, 'PATCH', `/api/activities/${draft.id}`, { token: teacher.token, payload: { status: 'published' } })
  assert.equal(publish.statusCode, 200)
  assert.equal((publish.json() as ActivityDetail).status, 'published')

  const notificationsBefore = (await call(app, 'GET', '/api/notifications', { token: student.token })).json() as NotificationsResponse
  const publishedNotification = notificationsBefore.items.find((item) => item.link === `/actividades/${draft.id}`)
  assert.ok(publishedNotification, 'aluno deve receber notificação da nova actividade')
  assert.ok(notificationsBefore.unreadCount >= 1)

  const activityView = await call(app, 'GET', `/api/activities/${draft.id}`, { token: student.token })
  assert.equal(activityView.statusCode, 200)
  const activityDetail = activityView.json() as ActivityDetail
  assert.equal(activityDetail.mySubmission, null)
  assert.equal(activityDetail.submissions, undefined)

  // Submissão do aluno
  const emptySubmit = await call(app, 'POST', `/api/activities/${draft.id}/submissions`, { token: student.token, payload: { content: '   ' } })
  assert.equal(emptySubmit.statusCode, 400)
  assert.equal((await call(app, 'POST', `/api/activities/${draft.id}/submissions`, { token: teacher.token, payload: { content: 'Não sou aluno' } })).statusCode, 403)
  // Projecto de outro aluno não pode ser associado
  const foreignProject = await call(app, 'POST', `/api/activities/${draft.id}/submissions`, {
    token: student.token,
    payload: { content: 'Relatório', projectId: 'proj-dina-filtro' },
  })
  assert.equal(foreignProject.statusCode, 403)

  const submit = await call(app, 'POST', `/api/activities/${draft.id}/submissions`, {
    token: student.token,
    payload: { content: 'Frequência de corte calculada e confirmada no simulador.', projectId: 'proj-carlos-ohm' },
  })
  assert.equal(submit.statusCode, 201, submit.body)
  const submission = submit.json() as { id: string; status: string; projectTitle: string }
  assert.equal(submission.status, 'submitted')
  assert.equal(submission.projectTitle, 'Estudo da Lei de Ohm')

  // Aluno pode actualizar antes da avaliação (mesma submissão)
  const resubmit = await call(app, 'POST', `/api/activities/${draft.id}/submissions`, {
    token: student.token,
    payload: { content: 'Versão actualizada do relatório.' },
  })
  assert.equal(resubmit.statusCode, 200)
  assert.equal((resubmit.json() as { id: string }).id, submission.id)

  // Docente recebe notificação de nova submissão
  const teacherNotifications = (await call(app, 'GET', '/api/notifications', { token: teacher.token })).json() as NotificationsResponse
  assert.ok(teacherNotifications.items.some((item) => item.title === 'Submissão actualizada' && item.link === `/actividades/${draft.id}`))

  // Detalhe para o docente inclui submissões
  const teacherDetail = (await call(app, 'GET', `/api/activities/${draft.id}`, { token: teacher.token })).json() as ActivityDetail
  assert.equal(teacherDetail.submissions?.length, 1)
  assert.equal(teacherDetail.submissions?.[0]?.id, submission.id)
  // Outro docente pode consultar a actividade publicada em modo leitura, sem submissões nem poderes de edição
  const otherTeacherView = await call(app, 'GET', `/api/activities/${draft.id}`, { token: otherTeacher.token })
  assert.equal(otherTeacherView.statusCode, 200)
  assert.equal((otherTeacherView.json() as ActivityDetail).submissions, undefined)
  assert.equal((await call(app, 'PATCH', `/api/activities/${draft.id}`, { token: otherTeacher.token, payload: { title: 'X' } })).statusCode, 403)
  // Administrador acede a toda a instituição
  assert.equal((await call(app, 'GET', `/api/activities/${draft.id}`, { token: admin.token })).statusCode, 200)

  // Avaliação
  assert.equal((await call(app, 'PATCH', `/api/submissions/${submission.id}/grade`, { token: student.token, payload: { grade: 20 } })).statusCode, 403)
  assert.equal((await call(app, 'PATCH', `/api/submissions/${submission.id}/grade`, { token: otherTeacher.token, payload: { grade: 20 } })).statusCode, 403)
  assert.equal((await call(app, 'PATCH', `/api/submissions/${submission.id}/grade`, { token: teacher.token, payload: { grade: 25 } })).statusCode, 400)
  assert.equal((await call(app, 'PATCH', `/api/submissions/${submission.id}/grade`, { token: teacher.token, payload: { grade: -1 } })).statusCode, 400)
  assert.equal((await call(app, 'PATCH', `/api/submissions/${submission.id}/grade`, { token: teacher.token, payload: { status: 'graded' } })).statusCode, 400)

  // Devolver para revisão
  const returned = await call(app, 'PATCH', `/api/submissions/${submission.id}/grade`, {
    token: teacher.token,
    payload: { status: 'returned', feedback: 'Apresente os cálculos detalhados.' },
  })
  assert.equal(returned.statusCode, 200)
  const returnedBody = returned.json() as { status: string; grade: number | null; feedback: string | null }
  assert.equal(returnedBody.status, 'returned')
  assert.equal(returnedBody.grade, null)
  assert.equal(returnedBody.feedback, 'Apresente os cálculos detalhados.')

  // Aluno revê feedback e volta a submeter
  const afterReturn = await call(app, 'GET', `/api/activities/${draft.id}`, { token: student.token })
  const returnedDetail = afterReturn.json() as ActivityDetail
  assert.equal(returnedDetail.mySubmission?.status, 'returned')
  const resubmitAfterReturn = await call(app, 'POST', `/api/activities/${draft.id}/submissions`, {
    token: student.token,
    payload: { content: 'Relatório revisto com os cálculos detalhados.' },
  })
  assert.equal(resubmitAfterReturn.statusCode, 200)
  assert.equal((resubmitAfterReturn.json() as { status: string }).status, 'submitted')

  // Avaliação final
  const graded = await call(app, 'PATCH', `/api/submissions/${submission.id}/grade`, {
    token: teacher.token,
    payload: { status: 'graded', grade: 18.5, feedback: 'Muito bom trabalho.' },
  })
  assert.equal(graded.statusCode, 200)
  const gradedBody = graded.json() as { status: string; grade: number; feedback: string }
  assert.equal(gradedBody.status, 'graded')
  assert.equal(gradedBody.grade, 18.5)

  // Aluno vê a nota e recebe notificação; não pode voltar a submeter
  const gradedView = (await call(app, 'GET', `/api/activities/${draft.id}`, { token: student.token })).json() as ActivityDetail
  assert.equal(gradedView.mySubmission?.status, 'graded')
  assert.equal(gradedView.mySubmission?.grade, 18.5)
  const gradeNotification = ((await call(app, 'GET', '/api/notifications', { token: student.token })).json() as NotificationsResponse).items.find(
    (item) => item.title === 'Actividade avaliada' && item.link === `/actividades/${draft.id}`,
  )
  assert.ok(gradeNotification)
  assert.match(gradeNotification.body, /18,5\/20/)
  const blockedResubmit = await call(app, 'POST', `/api/activities/${draft.id}/submissions`, {
    token: student.token,
    payload: { content: 'Tentativa após avaliação' },
  })
  assert.equal(blockedResubmit.statusCode, 409)

  // Notificações: marcar como lida e todas como lidas
  const marked = await call(app, 'PATCH', `/api/notifications/${gradeNotification.id}/read`, { token: student.token })
  assert.equal(marked.statusCode, 200)
  assert.ok((marked.json() as { readAt: string | null }).readAt)
  const readAll = await call(app, 'POST', '/api/notifications/read-all', { token: student.token })
  assert.equal(readAll.statusCode, 200)
  const finalNotifications = (await call(app, 'GET', '/api/notifications', { token: student.token })).json() as NotificationsResponse
  assert.equal(finalNotifications.unreadCount, 0)

  // Relatórios e painel do docente incluem a nova turma
  const teacherReports = (await call(app, 'GET', '/api/reports/overview', { token: teacher.token })).json() as ReportsOverview
  assert.ok(teacherReports.classPerformance.some((row) => row.classId === createdClass.id))
  assert.ok(teacherReports.classPerformance.every((row) => row.teacherName === 'Eng.ª Ana Mucavele'))
  assert.ok(teacherReports.totals.experiments >= 0)
  assert.equal(teacherReports.submissionsByStatus.length, 3)
  assert.equal(teacherReports.submissionsByStatus.find((row) => row.status === 'graded')?.count, 2)

  const dashboard = (await call(app, 'GET', '/api/dashboard', { token: student.token })).json() as DashboardData
  assert.equal(dashboard.role, 'student')
  assert.ok(dashboard.stats.find((stat) => stat.key === 'turmas')?.value === '3')
  const deadlineTitles = dashboard.deadlines.map((deadline) => deadline.activityId)
  assert.ok(deadlineTitles.includes('act-uem-subnet'), 'actividade pendente deve constar nos prazos')
  assert.ok(!deadlineTitles.includes(draft.id), 'actividade já avaliada não deve constar como prazo pendente')
  assert.ok(!deadlineTitles.includes('act-uem-ohm'), 'actividade já avaliada não deve constar como prazo pendente')

  // Eliminar actividade
  assert.equal((await call(app, 'DELETE', `/api/activities/${draft.id}`, { token: otherTeacher.token })).statusCode, 403)
  assert.equal((await call(app, 'DELETE', `/api/activities/${draft.id}`, { token: teacher.token })).statusCode, 200)
  assert.equal((await call(app, 'GET', `/api/activities/${draft.id}`, { token: teacher.token })).statusCode, 404)

  // Remover estudante da turma
  const unenroll = await call(app, 'DELETE', `/api/classes/${createdClass.id}/students/${student.user.id}`, { token: teacher.token })
  assert.equal(unenroll.statusCode, 200)
  const unenrollBody = unenroll.json() as ClassStudentsResponse
  assert.equal(unenrollBody.students.length, 1)
  assert.ok(unenrollBody.students.every((item) => item.id !== student.user.id))
  assert.equal(unenrollBody.invitations.length, 0)
  assert.equal((await call(app, 'DELETE', `/api/classes/${createdClass.id}/students/${student.user.id}`, { token: teacher.token })).statusCode, 404)

  // Eliminar turma
  assert.equal((await call(app, 'DELETE', `/api/classes/${createdClass.id}`, { token: teacher.token })).statusCode, 200)
  assert.equal((await call(app, 'GET', `/api/classes/${createdClass.id}`, { token: admin.token })).statusCode, 404)
})

test('projectos, experiências, materiais, pesquisa e painéis por perfil', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const student = await login(app, 'estudante@uem.ac.mz')
  const dina = await login(app, 'dina@uem.ac.mz')
  const teacher = await login(app, 'docente@uem.ac.mz')
  const admin = await login(app, 'admin@uem.ac.mz')
  const superadmin = await login(app, 'superadmin@engilab.app')

  // Projectos: visibilidade
  const studentProjects = (await call(app, 'GET', '/api/projects', { token: student.token })).json() as { id: string }[]
  assert.deepEqual(studentProjects.map((p) => p.id), ['proj-carlos-ohm'])
  const teacherProjects = (await call(app, 'GET', '/api/projects', { token: teacher.token })).json() as { id: string; isShared: boolean }[]
  assert.ok(teacherProjects.some((p) => p.id === 'proj-dina-filtro' && p.isShared))
  assert.ok(!teacherProjects.some((p) => p.id === 'proj-carlos-ohm'), 'projecto não partilhado não deve aparecer ao docente')
  const adminProjects = (await call(app, 'GET', '/api/projects', { token: admin.token })).json() as { id: string }[]
  assert.equal(adminProjects.length, 2)

  assert.equal((await call(app, 'GET', '/api/projects/proj-carlos-ohm', { token: teacher.token })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/projects/proj-dina-filtro', { token: teacher.token })).statusCode, 200)
  assert.equal((await call(app, 'GET', '/api/projects/proj-dina-filtro', { token: student.token })).statusCode, 403)

  const createdProject = await call(app, 'POST', '/api/projects', { token: student.token, payload: { title: 'Projecto de Filtros', description: 'Ensaios RC' } })
  assert.equal(createdProject.statusCode, 201)
  const project = createdProject.json() as { id: string; isShared: boolean }
  assert.equal(project.isShared, false)
  assert.equal((await call(app, 'PATCH', `/api/projects/${project.id}`, { token: dina.token, payload: { title: 'X' } })).statusCode, 403)
  assert.equal((await call(app, 'POST', '/api/projects', { token: student.token, payload: { title: '' } })).statusCode, 400)

  // Experiências
  const validPayload = {
    projectId: project.id,
    labId: 'lei-ohm-associacoes',
    title: 'Ensaio em série',
    parameters: { topology: 'serie', vs: 12, r1: 100, r2: 220, r3: 330 },
    results: { equivalentResistance: 650 },
    summary: [{ label: 'Resistência equivalente', value: '650', unit: 'Ω', highlight: true }],
    notes: 'Ensaio inicial',
  }
  assert.equal((await call(app, 'POST', '/api/experiments', { token: student.token, payload: { ...validPayload, labId: 'nao-existe' } })).statusCode, 400)
  assert.equal((await call(app, 'POST', '/api/experiments', { token: student.token, payload: { ...validPayload, projectId: 'proj-dina-filtro' } })).statusCode, 403)
  const experimentRes = await call(app, 'POST', '/api/experiments', { token: student.token, payload: validPayload })
  assert.equal(experimentRes.statusCode, 201, experimentRes.body)
  const experiment = experimentRes.json() as { id: string; summary: { label: string }[]; parameters: Record<string, unknown> }
  assert.equal(experiment.summary[0]?.label, 'Resistência equivalente')
  assert.equal(experiment.parameters.topology, 'serie')

  const projectDetail = (await call(app, 'GET', `/api/projects/${project.id}`, { token: student.token })).json() as ProjectDetail
  assert.equal(projectDetail.experiments.length, 1)
  assert.equal(projectDetail.experimentCount, 1)
  assert.ok(Date.parse(projectDetail.updatedAt) >= Date.parse(project.updatedAt) - 1000)

  // Partilhar projecto torna-o visível ao docente (leitura), mas não editável
  const shared = await call(app, 'PATCH', `/api/projects/${project.id}`, { token: student.token, payload: { isShared: true } })
  assert.equal(shared.statusCode, 200)
  assert.equal((await call(app, 'GET', `/api/projects/${project.id}`, { token: teacher.token })).statusCode, 200)
  assert.equal((await call(app, 'PATCH', `/api/projects/${project.id}`, { token: teacher.token, payload: { title: 'X' } })).statusCode, 403)
  const teacherExperiments = (await call(app, 'GET', `/api/experiments?projectId=${project.id}`, { token: teacher.token })).json() as { id: string }[]
  assert.equal(teacherExperiments.length, 1)

  // Experiência sem projecto
  const standalone = await call(app, 'POST', '/api/experiments', {
    token: student.token,
    payload: { ...validPayload, projectId: null, title: 'Ensaio avulso' },
  })
  assert.equal(standalone.statusCode, 201)
  const standaloneId = (standalone.json() as { id: string }).id

  // Eliminação: só o autor
  assert.equal((await call(app, 'DELETE', `/api/experiments/${experiment.id}`, { token: dina.token })).statusCode, 403)
  assert.equal((await call(app, 'DELETE', `/api/experiments/${experiment.id}`, { token: teacher.token })).statusCode, 403)
  assert.equal((await call(app, 'DELETE', `/api/experiments/${experiment.id}`, { token: student.token })).statusCode, 200)
  assert.equal((await call(app, 'DELETE', `/api/experiments/${standaloneId}`, { token: student.token })).statusCode, 200)
  const afterDelete = (await call(app, 'GET', `/api/projects/${project.id}`, { token: student.token })).json() as ProjectDetail
  assert.equal(afterDelete.experiments.length, 0)

  // Eliminar projecto (autor)
  const toDelete = await call(app, 'POST', '/api/projects', { token: student.token, payload: { title: 'Projecto temporário' } })
  const tempId = (toDelete.json() as { id: string }).id
  assert.equal((await call(app, 'DELETE', `/api/projects/${tempId}`, { token: dina.token })).statusCode, 403)
  assert.equal((await call(app, 'DELETE', `/api/projects/${tempId}`, { token: student.token })).statusCode, 200)
  assert.equal((await call(app, 'GET', `/api/projects/${tempId}`, { token: student.token })).statusCode, 404)

  // Materiais
  const materialRes = await call(app, 'POST', '/api/materials', {
    token: teacher.token,
    payload: {
      title: 'Vídeo — Montagem de circuitos RC',
      description: 'Demonstração prática',
      type: 'video',
      area: 'electronica',
      labId: 'circuito-rc',
      url: 'https://example.com/video-rc',
      content: 'Ligação do condensador e da resistência em série com a fonte.',
    },
  })
  assert.equal(materialRes.statusCode, 201, materialRes.body)
  const material = materialRes.json() as Material
  assert.equal(material.authorName, 'Eng.ª Ana Mucavele')
  assert.equal((await call(app, 'POST', '/api/materials', { token: teacher.token, payload: { title: 'X', type: 'video', area: 'electronica', labId: 'inexistente' } })).statusCode, 400)
  assert.equal((await call(app, 'PATCH', `/api/materials/${material.id}`, { token: (await login(app, 'docente2@uem.ac.mz')).token, payload: { title: 'X' } })).statusCode, 403)
  const materialPatch = await call(app, 'PATCH', `/api/materials/${material.id}`, { token: teacher.token, payload: { description: 'Descrição actualizada' } })
  assert.equal(materialPatch.statusCode, 200)
  assert.equal((materialPatch.json() as Material).description, 'Descrição actualizada')
  // Aluno lê materiais mas não edita
  assert.equal((await call(app, 'GET', `/api/materials/${material.id}`, { token: student.token })).statusCode, 200)
  assert.equal((await call(app, 'PATCH', `/api/materials/${material.id}`, { token: student.token, payload: { title: 'X' } })).statusCode, 403)
  const filteredMaterials = (await call(app, 'GET', '/api/materials?area=electronica&type=video', { token: student.token })).json() as Material[]
  assert.ok(filteredMaterials.some((item) => item.id === material.id))
  assert.ok(filteredMaterials.every((item) => item.area === 'electronica' && item.type === 'video'))
  // Administrador pode editar/eliminar materiais de qualquer docente
  assert.equal((await call(app, 'DELETE', `/api/materials/${material.id}`, { token: admin.token })).statusCode, 200)

  // Pesquisa
  const emptySearch = (await call(app, 'GET', '/api/search?q=', { token: student.token })).json() as SearchResults
  assert.deepEqual(emptySearch, { labs: [], materials: [], activities: [], projects: [] })
  const search = (await call(app, 'GET', '/api/search?q=filtro', { token: student.token })).json() as SearchResults
  assert.ok(search.labs.some((lab) => lab.id === 'filtro-rc'))
  assert.ok(search.materials.some((item) => item.id === 'mat-filtros-rc'))
  assert.ok(search.materials.every((item) => item.id !== 'mat-ispt-guia-ip'))
  // Dina partilhou o projecto de filtro, mas o aluno só vê os seus projectos
  assert.ok(search.projects.every((item) => item.id !== 'proj-dina-filtro'))
  assert.ok(search.activities.every((activity) => activity.id !== 'act-uem-sorting'), 'rascunhos não aparecem ao aluno')
  const teacherSearch = (await call(app, 'GET', '/api/search?q=projecto', { token: teacher.token })).json() as SearchResults
  assert.ok(teacherSearch.projects.some((item) => item.id === 'proj-dina-filtro'))
  assert.ok(teacherSearch.projects.every((item) => item.id !== 'proj-carlos-ohm'))

  // Painéis
  const studentDash = (await call(app, 'GET', '/api/dashboard', { token: student.token })).json() as DashboardData
  assert.equal(studentDash.role, 'student')
  assert.ok(studentDash.stats.length >= 5)
  assert.ok(studentDash.stats.every((stat) => typeof stat.value === 'string' && stat.value.length > 0))
  assert.equal(studentDash.stats.find((stat) => stat.key === 'laboratorios')?.value, '13')
  assert.ok(studentDash.stats.find((stat) => stat.key === 'media')?.value.includes('17,5'))
  assert.ok(studentDash.deadlines.some((deadline) => deadline.activityId === 'act-uem-subnet'))
  assert.ok(!studentDash.deadlines.some((deadline) => deadline.activityId === 'act-uem-ohm'))
  assert.ok(studentDash.recent.some((item) => item.kind === 'experiment'))

  const teacherDash = (await call(app, 'GET', '/api/dashboard', { token: teacher.token })).json() as DashboardData
  assert.equal(teacherDash.role, 'teacher')
  assert.equal(teacherDash.stats.find((stat) => stat.key === 'turmas')?.value, '2')
  assert.equal(teacherDash.stats.find((stat) => stat.key === 'submissoes-pendentes')?.value, '1')
  assert.ok(teacherDash.recent.some((item) => item.kind === 'submission'))
  assert.ok(teacherDash.deadlines.some((deadline) => deadline.activityId === 'act-uem-subnet'))

  const adminDash = (await call(app, 'GET', '/api/dashboard', { token: admin.token })).json() as DashboardData
  assert.equal(adminDash.role, 'admin')
  assert.equal(adminDash.stats.find((stat) => stat.key === 'turmas')?.value, '3')
  assert.ok(adminDash.recent.length > 0)

  const superDash = (await call(app, 'GET', '/api/dashboard', { token: superadmin.token })).json() as DashboardData
  assert.equal(superDash.role, 'superadmin')
  assert.equal(superDash.stats.find((stat) => stat.key === 'instituicoes')?.value, '2')
  assert.ok(superDash.recent.some((item) => item.kind === 'institution'))
})

test('administração institucional: utilizadores, cursos e regras de protecção', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const admin = await login(app, 'admin@uem.ac.mz')

  // Utilizadores
  const users = (await call(app, 'GET', '/api/users', { token: admin.token })).json() as { email: string; institutionId: string }[]
  assert.ok(users.length >= 6)
  assert.ok(users.every((user) => user.institutionId === 'inst-uem'))
  assert.ok(!users.some((user) => user.email === 'admin@ispt.ac.mz'))

  const students = (await call(app, 'GET', '/api/users?role=student', { token: admin.token })).json() as { role: string }[]
  assert.ok(students.length >= 3 && students.every((user) => user.role === 'student'))
  const search = (await call(app, 'GET', '/api/users?q=ANA', { token: admin.token })).json() as { email: string }[]
  assert.ok(search.some((user) => user.email === 'docente@uem.ac.mz'))

  // O director institucional já não cria contas directamente: convida professores/directores
  const invited = await call(app, 'POST', '/api/users', {
    token: admin.token,
    payload: { name: 'Novo Docente', email: 'novo.docente@uem.ac.mz', role: 'teacher' },
  })
  assert.equal(invited.statusCode, 201, invited.body)
  const invitation = invited.json() as Invitation
  assert.equal(invitation.email, 'novo.docente@uem.ac.mz')
  assert.equal(invitation.name, 'Novo Docente')
  assert.equal(invitation.role, 'teacher')
  assert.equal(invitation.status, 'pending')
  assert.equal(invitation.invitedBy, admin.user.id)
  assert.equal(invitation.classId, null)

  // A conta ainda não existe: não é possível iniciar sessão nem aparece na lista de utilizadores
  assert.equal(
    (await call(app, 'POST', '/api/auth/login', { payload: { email: 'novo.docente@uem.ac.mz', password: 'Password#2026' } })).statusCode,
    401,
  )
  const usersAfterInvite = (await call(app, 'GET', '/api/users', { token: admin.token })).json() as { email: string }[]
  assert.ok(!usersAfterInvite.some((user) => user.email === 'novo.docente@uem.ac.mz'))

  // Convites pendentes visíveis para o director institucional (e apenas para ele)
  const pending = (await call(app, 'GET', '/api/invitations', { token: admin.token })).json() as Invitation[]
  assert.ok(pending.some((item) => item.id === invitation.id && item.status === 'pending'))
  const uemTeacher = await login(app, 'docente@uem.ac.mz')
  assert.equal((await call(app, 'GET', '/api/invitations', { token: uemTeacher.token })).statusCode, 403)

  // O convidado cria a conta em /registo com o e-mail convidado e confirma-o → perfil de professor atribuído pelo convite
  const registeredTeacher = await registerAndVerify(app, {
    name: 'Novo Docente',
    email: 'novo.docente@uem.ac.mz',
    password: 'Password#2026',
  })
  const createdUser = registeredTeacher.user
  assert.equal(createdUser.role, 'teacher')
  assert.equal(createdUser.institutionId, 'inst-uem')
  const pendingAfterAccept = (await call(app, 'GET', '/api/invitations', { token: admin.token })).json() as Invitation[]
  assert.ok(!pendingAfterAccept.some((item) => item.id === invitation.id))

  // Contas existentes, perfis inválidos e estudantes não podem ser convidados por esta via
  assert.equal((await call(app, 'POST', '/api/users', { token: admin.token, payload: { name: 'Dup', email: 'novo.docente@uem.ac.mz', role: 'teacher' } })).statusCode, 409)
  assert.equal((await call(app, 'POST', '/api/users', { token: admin.token, payload: { name: 'Super', email: 'super@uem.ac.mz', role: 'superadmin' } })).statusCode, 400)
  assert.equal((await call(app, 'POST', '/api/users', { token: admin.token, payload: { name: 'Aluno', email: 'aluno@uem.ac.mz', role: 'student' } })).statusCode, 400)

  // O perfil de uma conta existente não pode ser alterado
  const roleChange = await call(app, 'PATCH', `/api/users/${createdUser.id}`, {
    token: admin.token,
    payload: { name: 'Docente Actualizado', role: 'student' },
  })
  assert.equal(roleChange.statusCode, 400)
  const updated = await call(app, 'PATCH', `/api/users/${createdUser.id}`, {
    token: admin.token,
    payload: { name: 'Docente Actualizado' },
  })
  assert.equal(updated.statusCode, 200)
  assert.equal((updated.json() as { role: string; name: string }).role, 'teacher')
  assert.equal((updated.json() as { name: string }).name, 'Docente Actualizado')

  // Revogar convite: deixa de ser possível registar com esse e-mail
  const secondInviteRes = await call(app, 'POST', '/api/users', {
    token: admin.token,
    payload: { name: 'Directora Adjunta', email: 'adjunta@uem.ac.mz', role: 'admin' },
  })
  assert.equal(secondInviteRes.statusCode, 201, secondInviteRes.body)
  const secondInvite = secondInviteRes.json() as Invitation
  assert.equal(secondInvite.role, 'admin')
  // Professor não pode revogar convites de docentes/directores
  assert.equal((await call(app, 'DELETE', `/api/invitations/${secondInvite.id}`, { token: uemTeacher.token })).statusCode, 403)
  // Director institucional revoga
  assert.equal((await call(app, 'DELETE', `/api/invitations/${secondInvite.id}`, { token: admin.token })).statusCode, 200)
  const pendingAfterRevoke = (await call(app, 'GET', '/api/invitations', { token: admin.token })).json() as Invitation[]
  assert.ok(!pendingAfterRevoke.some((item) => item.id === secondInvite.id))
  const revokedRegister = await call(app, 'POST', '/api/auth/register', {
    payload: { name: 'Directora Adjunta', email: 'adjunta@uem.ac.mz', password: 'Password#2026' },
  })
  assert.equal(revokedRegister.statusCode, 403)
  // Revogar duas vezes → 400
  assert.equal((await call(app, 'DELETE', `/api/invitations/${secondInvite.id}`, { token: admin.token })).statusCode, 400)

  // Administrador não pode alterar o seu próprio perfil/estado
  assert.equal((await call(app, 'PATCH', `/api/users/${admin.user.id}`, { token: admin.token, payload: { role: 'teacher' } })).statusCode, 400)
  assert.equal((await call(app, 'PATCH', `/api/users/${admin.user.id}`, { token: admin.token, payload: { status: 'suspended' } })).statusCode, 400)
  // Mas pode alterar o próprio nome via perfil
  assert.equal((await call(app, 'PATCH', '/api/auth/me', { token: admin.token, payload: { name: 'Marta Sitoe' } })).statusCode, 200)

  // Cursos
  const courseRes = await call(app, 'POST', '/api/courses', { token: admin.token, payload: { name: 'Licenciatura em Engenharia Civil', code: 'lec' } })
  assert.equal(courseRes.statusCode, 201)
  const course = courseRes.json() as { id: string; code: string }
  assert.equal(course.code, 'LEC')
  assert.equal((await call(app, 'POST', '/api/courses', { token: admin.token, payload: { name: 'Duplicado', code: 'LEC' } })).statusCode, 409)
  const coursePatch = await call(app, 'PATCH', `/api/courses/${course.id}`, { token: admin.token, payload: { name: 'Licenciatura em Engenharia Civil e Ambiente' } })
  assert.equal(coursePatch.statusCode, 200)
  // Curso com turmas não pode ser eliminado
  assert.equal((await call(app, 'DELETE', '/api/courses/course-uem-lee', { token: admin.token })).statusCode, 409)
  assert.equal((await call(app, 'DELETE', `/api/courses/${course.id}`, { token: admin.token })).statusCode, 200)

  // Administrador cria turma atribuída a um docente
  assert.equal((await call(app, 'POST', '/api/classes', { token: admin.token, payload: { name: 'Turma XP', courseId: 'course-uem-lee', academicYear: '2026/2027', teacherId: 'usr-student-uem' } })).statusCode, 400)
  const adminClass = await call(app, 'POST', '/api/classes', {
    token: admin.token,
    payload: { name: 'Turma de Electronica II', courseId: 'course-uem-lee', academicYear: '2026/2027', teacherId: 'usr-teacher2-uem' },
  })
  assert.equal(adminClass.statusCode, 201)
  assert.equal((adminClass.json() as ClassRoom).teacherId, 'usr-teacher2-uem')
  // Docente titular não pode reatribuir a turma a outro docente
  const teacher2 = await login(app, 'docente2@uem.ac.mz')
  assert.equal((await call(app, 'PATCH', `/api/classes/${(adminClass.json() as ClassRoom).id}`, { token: teacher2.token, payload: { teacherId: 'usr-teacher-uem' } })).statusCode, 403)
  // Administrador pode
  const reassign = await call(app, 'PATCH', `/api/classes/${(adminClass.json() as ClassRoom).id}`, { token: admin.token, payload: { teacherId: 'usr-teacher-uem' } })
  assert.equal(reassign.statusCode, 200)
  assert.equal((reassign.json() as ClassRoom).teacherId, 'usr-teacher-uem')

  // Docente não pode criar turma num curso inexistente
  assert.equal((await call(app, 'POST', '/api/classes', { token: teacher2.token, payload: { name: 'Turma', courseId: 'course-inexistente', academicYear: '2026/2027' } })).statusCode, 400)
})

test('licenças institucionais: sem licença activa não há login, contas, convites nem registo', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const superadmin = await login(app, 'superadmin@engilab.app')
  const uemAdmin = await login(app, 'admin@uem.ac.mz')
  const teacher = await login(app, 'docente@uem.ac.mz')
  const isptAdmin = await login(app, 'admin@ispt.ac.mz')

  // Instituições do seed têm licença activa sem prazo
  const institutions = (await call(app, 'GET', '/api/institutions', { token: superadmin.token })).json() as InstitutionInfo[]
  assert.equal(institutions.length, 2)
  assert.ok(institutions.every((item) => item.licenseActive && item.licenseStatus === 'active' && item.licensedUntil === null))

  // Director institucional não pode alterar a licença (nem pela rota da própria instituição)
  const ownPatch = await call(app, 'PATCH', '/api/institution', {
    token: uemAdmin.token,
    payload: { name: 'UEM', licenseStatus: 'inactive' },
  })
  assert.equal(ownPatch.statusCode, 200)
  assert.equal((ownPatch.json() as InstitutionInfo).licenseStatus, 'active')
  assert.equal((await call(app, 'PATCH', '/api/institutions/inst-uem', { token: uemAdmin.token, payload: { licenseStatus: 'inactive' } })).statusCode, 403)

  // Professor adiciona um estudante à turma enquanto a licença está activa → convite pendente
  const inviteRes = await call(app, 'POST', '/api/classes/class-uem-circuitos/students', {
    token: teacher.token,
    payload: { name: 'Aluna Bloqueada', email: 'bloqueada@uem.ac.mz' },
  })
  assert.equal(inviteRes.statusCode, 201, inviteRes.body)
  const invitation = (inviteRes.json() as ClassStudentsResponse).invitations[0]
  assert.ok(invitation)

  // Superadmin revoga a licença da UEM
  const revoked = await call(app, 'PATCH', '/api/institutions/inst-uem', {
    token: superadmin.token,
    payload: { licenseStatus: 'inactive' },
  })
  assert.equal(revoked.statusCode, 200)
  const revokedBody = revoked.json() as InstitutionInfo
  assert.equal(revokedBody.licenseStatus, 'inactive')
  assert.equal(revokedBody.licenseActive, false)

  // Login e sessões existentes da UEM ficam bloqueados; ISPT continua a funcionar
  assert.equal((await call(app, 'POST', '/api/auth/login', { payload: { email: 'admin@uem.ac.mz', password: DEMO_PASSWORD } })).statusCode, 403)
  assert.equal((await call(app, 'POST', '/api/auth/login', { payload: { email: 'estudante@uem.ac.mz', password: DEMO_PASSWORD } })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: uemAdmin.token })).statusCode, 403)
  assert.equal((await call(app, 'GET', '/api/classes', { token: teacher.token })).statusCode, 403)
  // Criar contas/convites também fica bloqueado
  assert.equal((await call(app, 'POST', '/api/users', { token: uemAdmin.token, payload: { name: 'X', email: 'x@uem.ac.mz', role: 'teacher' } })).statusCode, 403)
  const registerBlocked = await call(app, 'POST', '/api/auth/register', {
    payload: { name: 'Aluna Bloqueada', email: 'bloqueada@uem.ac.mz', password: 'Password#2026' },
  })
  assert.equal(registerBlocked.statusCode, 403, registerBlocked.body)
  assert.equal((await call(app, 'POST', '/api/auth/login', { payload: { email: 'bloqueada@uem.ac.mz', password: 'Password#2026' } })).statusCode, 401)
  // Instituição sem licença não aparece na lista pública
  const publicList = (await call(app, 'GET', '/api/public/institutions')).json() as { slug: string }[]
  assert.deepEqual(publicList.map((item) => item.slug), ['ispt'])
  // O superadministrador é uma conta global (sem instituição): não depende de licenças
  const superNoLicense = await login(app, 'superadmin@engilab.app')
  assert.equal(superNoLicense.user.institutionId, null)
  assert.equal(superNoLicense.user.institution, null)
  assert.equal((await call(app, 'GET', '/api/institutions', { token: superNoLicense.token })).statusCode, 200)
  // O superadministrador pode alterar o seu próprio e-mail de acesso; a sessão é revogada
  // e o novo endereço tem de ser confirmado antes de entrar com ele
  const superNewEmail = await call(app, 'POST', '/api/auth/change-email', {
    token: superNoLicense.token,
    payload: { newEmail: 'dono@engilab.app', currentPassword: DEMO_PASSWORD },
  })
  assert.equal(superNewEmail.statusCode, 200, superNewEmail.body)
  const superEmailBody = superNewEmail.json() as ChangeEmailResponse
  assert.equal(superEmailBody.email, 'dono@engilab.app')
  assert.equal(superEmailBody.requiresEmailVerification, true)
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: superNoLicense.token })).statusCode, 401)
  assert.equal(
    (await call(app, 'POST', '/api/auth/login', { payload: { email: 'dono@engilab.app', password: DEMO_PASSWORD } })).statusCode,
    403,
  )
  await verifyEmail(app, superEmailBody.devConfirmationUrl)
  const superNewSession = await login(app, 'dono@engilab.app', DEMO_PASSWORD)
  assert.equal(
    (await call(app, 'POST', '/api/auth/login', { payload: { email: 'superadmin@engilab.app', password: DEMO_PASSWORD } })).statusCode,
    401,
  )
  // ISPT não é afectada
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: isptAdmin.token })).statusCode, 200)
  assert.equal((await call(app, 'POST', '/api/users', { token: isptAdmin.token, payload: { name: 'Docente ISPT', email: 'novo.docente@ispt.ac.mz', role: 'teacher' } })).statusCode, 201)

  // Data de validade inválida ou no passado é rejeitada
  assert.equal((await call(app, 'PATCH', '/api/institutions/inst-uem', { token: superNewSession.token, payload: { licenseStatus: 'active', licensedUntil: '2020-01-01' } })).statusCode, 400)
  assert.equal((await call(app, 'PATCH', '/api/institutions/inst-uem', { token: superNewSession.token, payload: { licensedUntil: '31/12/2030' } })).statusCode, 400)

  // Conceder licença válida (até hoje) reactiva o acesso e o convite pendente pode ser aceite
  const today = new Date().toISOString().slice(0, 10)
  const granted = await call(app, 'PATCH', '/api/institutions/inst-uem', {
    token: superNewSession.token,
    payload: { licenseStatus: 'active', licensedUntil: today },
  })
  assert.equal(granted.statusCode, 200, granted.body)
  const grantedBody = granted.json() as InstitutionInfo
  assert.equal(grantedBody.licenseActive, true)
  assert.equal(grantedBody.licensedUntil, today)
  assert.ok(grantedBody.licensedAt)
  const reactivated = await login(app, 'admin@uem.ac.mz')
  assert.equal(reactivated.user.institutionId, 'inst-uem')
  const registerOk = await registerAndVerify(app, {
    name: 'Aluna Bloqueada',
    email: 'bloqueada@uem.ac.mz',
    password: 'Password#2026',
  })
  assert.equal(registerOk.user.role, 'student')

  // Nova instituição sem data de validade no passado e com licença activa
  const pastInstitution = await call(app, 'POST', '/api/institutions', {
    token: superNewSession.token,
    payload: {
      name: 'Instituição Sem Licença',
      slug: 'sem-licenca',
      plan: 'free',
      licensedUntil: '2020-01-01',
      adminName: 'Admin Sem Licença',
      adminEmail: 'admin@semlicenca.ac.mz',
      adminPassword: 'Password#2026',
    },
  })
  assert.equal(pastInstitution.statusCode, 400)
  const created = await call(app, 'POST', '/api/institutions', {
    token: superNewSession.token,
    payload: {
      name: 'Academia de Engenharia',
      slug: 'academia-eng',
      plan: 'premium',
      licensedUntil: today,
      adminName: 'Admin Academia',
      adminEmail: 'admin@academia.ac.mz',
      adminPassword: 'Password#2026',
    },
  })
  assert.equal(created.statusCode, 201, created.body)
  const newInstitution = created.json() as InstitutionInfo
  assert.equal(newInstitution.licenseActive, true)
  assert.equal(newInstitution.licensedUntil, today)
  const newAdmin = await login(app, 'admin@academia.ac.mz', 'Password#2026')
  assert.equal(newAdmin.user.role, 'admin')
  // Revogar licença da nova instituição bloqueia de imediato o seu director
  const revokeNew = await call(app, 'PATCH', `/api/institutions/${newInstitution.id}`, {
    token: superNewSession.token,
    payload: { licenseStatus: 'inactive' },
  })
  assert.equal(revokeNew.statusCode, 200)
  assert.equal((revokeNew.json() as InstitutionInfo).licenseActive, false)
  assert.equal((await call(app, 'GET', '/api/auth/me', { token: newAdmin.token })).statusCode, 403)
  assert.equal((await call(app, 'POST', '/api/auth/login', { payload: { email: 'admin@academia.ac.mz', password: 'Password#2026' } })).statusCode, 403)
})

test('o e-mail do superadministrador nunca é visível para os restantes utilizadores', async (t) => {
  const app = await setup()
  t.after(() => app.close())

  const superadminEmail = 'superadmin@engilab.app'
  const adminSession = await login(app, 'admin@uem.ac.mz')
  const teacher = await login(app, 'docente@uem.ac.mz')
  const student = await login(app, 'estudante@uem.ac.mz')
  const isptAdmin = await login(app, 'admin@ispt.ac.mz')

  const endpoints = [
    '/api/auth/me',
    '/api/dashboard',
    '/api/users',
    '/api/users?q=super',
    '/api/invitations',
    '/api/courses',
    '/api/classes',
    '/api/activities',
    '/api/materials',
    '/api/projects',
    '/api/experiments',
    '/api/notifications',
    '/api/institution',
    '/api/reports/overview',
    '/api/search?q=superadmin',
    '/api/search?q=engilab',
  ]
  for (const session of [adminSession, teacher, student, isptAdmin]) {
    for (const url of endpoints) {
      const res = await call(app, 'GET', url, { token: session.token })
      assert.equal(
        res.body.toLowerCase().includes(superadminEmail.toLowerCase()),
        false,
        `${url} expôs o e-mail do superadministrador (${res.statusCode})`,
      )
    }
  }

  // A listagem de utilizadores do director institucional só contém a sua instituição.
  const adminUsers = (await call(app, 'GET', '/api/users', { token: adminSession.token })).json() as {
    email: string
    role: string
    institutionId: string | null
  }[]
  assert.ok(adminUsers.length > 0)
  assert.ok(adminUsers.every((item) => item.role !== 'superadmin' && item.institutionId === 'inst-uem'))
  assert.equal(adminUsers.some((item) => item.email === superadminEmail), false)

  // Quando o superadministrador altera o seu e-mail, a auditoria não guarda os endereços.
  const superadmin = await login(app, superadminEmail)
  const newEmail = 'privado.super@engilab.app'
  const changed = await call(app, 'POST', '/api/auth/change-email', {
    token: superadmin.token,
    payload: { newEmail, currentPassword: DEMO_PASSWORD },
  })
  assert.equal(changed.statusCode, 200, changed.body)

  const schema = schemaByApp.get(app)
  assert.ok(schema)
  const oldEmailRows = await get<{ count: number }>(
    admin(),
    `SELECT COUNT(*) AS "count" FROM "${schema}".audit_logs WHERE details ILIKE ?`,
    `%${superadminEmail}%`,
  )
  const newEmailRows = await get<{ count: number }>(
    admin(),
    `SELECT COUNT(*) AS "count" FROM "${schema}".audit_logs WHERE details ILIKE ?`,
    `%${newEmail}%`,
  )
  assert.equal(Number(oldEmailRows?.count ?? 0), 0)
  assert.equal(Number(newEmailRows?.count ?? 0), 0)
  const audit = await get<{ details: string }>(
    admin(),
    `SELECT details FROM "${schema}".audit_logs WHERE action = 'auth.change_email' AND actor_id = 'usr-super' ORDER BY created_at DESC LIMIT 1`,
  )
  assert.deepEqual(JSON.parse(audit?.details ?? '{}'), { emailChanged: true })
})
