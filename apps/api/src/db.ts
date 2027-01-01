import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import pg from 'pg'

const { Pool, types } = pg

// O PostgreSQL devolve BIGINT (ex.: COUNT(*)) como string; neste domínio os
// valores cabem com folga num número JavaScript e a API usa números.
types.setTypeParser(20, (value) => Number.parseInt(value, 10))

export type Db = pg.Pool
export type SqlParam = string | number | boolean | null | bigint | Uint8Array | Buffer | Date

export const nowIso = (): string => new Date().toISOString()
export const newId = (): string => randomUUID()

export const SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','premium','institutional')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  license_status TEXT NOT NULL DEFAULT 'inactive' CHECK (license_status IN ('active','inactive')),
  licensed_until TEXT,
  licensed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (institution_id, code)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('superadmin','admin','teacher','student')),
  name TEXT NOT NULL,
  email CITEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL,
  last_login_at TEXT,
  avatar_url TEXT,
  email_verified_at TEXT,
  token_version INTEGER NOT NULL DEFAULT 0
);

-- Migração aditiva para bases criadas antes da confirmação de e-mail/sessões.
-- Numa base já existente, as contas actuais passam a constar como verificadas;
-- numa base nova a coluna já existe e o bloco não altera nada.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'email_verified_at'
  ) THEN
    ALTER TABLE users ADD COLUMN email_verified_at TEXT;
    UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'token_version'
  ) THEN
    ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS user_avatars (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  data BYTEA NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_verifications (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email CITEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY,
  to_email CITEXT NOT NULL,
  subject TEXT NOT NULL,
  kind TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent','logged','failed')),
  error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS classes (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  semester TEXT,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS class_enrollments (
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrolled_at TEXT NOT NULL,
  PRIMARY KEY (class_id, student_id)
);

-- Pré-registo/convite: única forma de criar contas de estudante (via turma) ou de professor/director (via instituição).
CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES classes(id) ON DELETE CASCADE,
  email CITEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','teacher','student')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked')),
  invited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  accepted_at TEXT,
  accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TEXT,
  CHECK ((role = 'student' AND class_id IS NOT NULL) OR (role <> 'student' AND class_id IS NULL))
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_shared INTEGER NOT NULL DEFAULT 0 CHECK (is_shared IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  lab_id TEXT NOT NULL,
  title TEXT NOT NULL,
  parameters_json TEXT NOT NULL,
  results_json TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('article','video','pdf','sheet','reference','slides')),
  area TEXT NOT NULL CHECK (area IN ('electronica','informatica','mecanica','geral')),
  lab_id TEXT,
  url TEXT,
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  lab_id TEXT,
  max_grade DOUBLE PRECISION NOT NULL DEFAULT 20,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','graded','returned')),
  grade DOUBLE PRECISION,
  feedback TEXT,
  submitted_at TEXT NOT NULL,
  graded_at TEXT,
  graded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (activity_id, student_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  institution_id TEXT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'info',
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  institution_id TEXT,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_institution ON users(institution_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_pending_email ON invitations(email) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_invitations_institution ON invitations(institution_id);
CREATE INDEX IF NOT EXISTS idx_invitations_class ON invitations(class_id);
CREATE INDEX IF NOT EXISTS idx_classes_institution ON classes(institution_id);
CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON class_enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_projects_institution ON projects(institution_id);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_experiments_institution ON experiments(institution_id);
CREATE INDEX IF NOT EXISTS idx_experiments_user ON experiments(user_id);
CREATE INDEX IF NOT EXISTS idx_materials_institution ON materials(institution_id);
CREATE INDEX IF NOT EXISTS idx_activities_institution ON activities(institution_id);
CREATE INDEX IF NOT EXISTS idx_activities_class ON activities(class_id);
CREATE INDEX IF NOT EXISTS idx_submissions_activity ON submissions(activity_id);
CREATE INDEX IF NOT EXISTS idx_submissions_student ON submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_email_verifications_user ON email_verifications(user_id);
CREATE INDEX IF NOT EXISTS idx_email_outbox_created ON email_outbox(created_at);
`

const TABLES_IN_DELETE_ORDER = [
  'email_outbox',
  'email_verifications',
  'user_avatars',
  'audit_logs',
  'password_resets',
  'notifications',
  'submissions',
  'activities',
  'materials',
  'experiments',
  'projects',
  'class_enrollments',
  'invitations',
  'classes',
  'courses',
  'users',
  'institutions',
]

const txStorage = new AsyncLocalStorage<pg.PoolClient>()

export interface OpenDatabaseOptions {
  connectionString: string
  /** Schema alternativo (usado nos testes); por omissão usa `public`. */
  schema?: string
}

export function openDatabase(options: OpenDatabaseOptions): Db {
  const connectionString = options.connectionString.trim()
  if (!connectionString) {
    throw new Error('DATABASE_URL não está definido. Configure a ligação PostgreSQL/Neon.')
  }
  let needsSsl = false
  try {
    const parsed = new URL(connectionString)
    const sslMode = parsed.searchParams.get('sslmode')
    needsSsl = !sslMode && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1'
  } catch {
    // A validação final fica a cargo do driver.
  }
  const pool = new Pool({
    connectionString,
    max: options.schema ? 4 : 10,
    idleTimeoutMillis: 30_000,
    // Evita pedidos pendurados indefinidamente quando a rede/Neon oscila ou acorda.
    connectionTimeoutMillis: 15_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    ...(options.schema ? { options: `-c search_path=${options.schema},public` } : {}),
  })
  pool.on('error', (error) => {
    console.error('[db] erro inesperado numa ligação PostgreSQL:', error.message)
  })
  return pool
}

/** Traduz os marcadores `?` (estilo SQLite) para `$1..$n` (PostgreSQL). */
export function toPgPlaceholders(sql: string): string {
  let output = ''
  let index = 1
  let inString = false
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i]
    if (char === "'") {
      if (inString && sql[i + 1] === "'") {
        output += "''"
        i += 1
        continue
      }
      inString = !inString
      output += char
      continue
    }
    if (char === '?' && !inString) {
      output += `$${index}`
      index += 1
      continue
    }
    output += char
  }
  return output
}

function normalizeParams(params: SqlParam[]): unknown[] {
  return params.map((value) => {
    if (typeof value === 'bigint') return value.toString()
    if (value instanceof Uint8Array && !Buffer.isBuffer(value)) return Buffer.from(value)
    return value
  })
}

function executor(db: Db): Db | pg.PoolClient {
  return txStorage.getStore() ?? db
}

async function execute<T extends pg.QueryResultRow>(
  db: Db,
  sql: string,
  params: SqlParam[],
): Promise<pg.QueryResult<T>> {
  try {
    return await executor(db).query<T>(toPgPlaceholders(sql), normalizeParams(params))
  } catch (error) {
    const wrapped = error instanceof Error ? error : new Error(String(error))
    ;(wrapped as Error & { sql?: string }).sql = sql
    throw wrapped
  }
}

export async function migrate(db: Db): Promise<void> {
  await db.query(SCHEMA_SQL)
}

export async function clearAllTables(db: Db): Promise<void> {
  await db.query(`TRUNCATE TABLE ${TABLES_IN_DELETE_ORDER.join(', ')} CASCADE`)
}

export async function all<T>(db: Db, sql: string, ...params: SqlParam[]): Promise<T[]> {
  const result = await execute<T & pg.QueryResultRow>(db, sql, params)
  return result.rows as T[]
}

export async function get<T>(db: Db, sql: string, ...params: SqlParam[]): Promise<T | undefined> {
  const result = await execute<T & pg.QueryResultRow>(db, sql, params)
  return result.rows[0] as T | undefined
}

export async function run(
  db: Db,
  sql: string,
  ...params: SqlParam[]
): Promise<{ changes: number; lastInsertRowid: number }> {
  const result = await execute<pg.QueryResultRow>(db, sql, params)
  return { changes: result.rowCount ?? 0, lastInsertRowid: 0 }
}

export async function transaction<T>(db: Db, fn: () => Promise<T> | T): Promise<T> {
  if (txStorage.getStore()) return fn()
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const result = await txStorage.run(client, fn)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      // A ligação pode já ter sido encerrada; prevalece o erro original.
    }
    throw error
  } finally {
    client.release()
  }
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (value === null || value === undefined) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

export async function logAudit(
  db: Db,
  entry: {
    institutionId: string | null
    actorId: string | null
    action: string
    entity: string
    entityId?: string | null
    details?: unknown
  },
): Promise<void> {
  await run(
    db,
    `INSERT INTO audit_logs (id, institution_id, actor_id, action, entity, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    entry.institutionId,
    entry.actorId,
    entry.action,
    entry.entity,
    entry.entityId ?? null,
    entry.details === undefined ? null : JSON.stringify(entry.details),
    nowIso(),
  )
}

export async function createNotification(
  db: Db,
  entry: {
    institutionId: string | null
    userId: string
    title: string
    body: string
    type?: string
    link?: string | null
  },
): Promise<void> {
  await run(
    db,
    `INSERT INTO notifications (id, institution_id, user_id, title, body, type, link, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    entry.institutionId,
    entry.userId,
    entry.title,
    entry.body,
    entry.type ?? 'info',
    entry.link ?? null,
    nowIso(),
  )
}
