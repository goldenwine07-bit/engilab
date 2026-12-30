import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Db = DatabaseSync
export type SqlParam = string | number | null | bigint | Uint8Array

export const nowIso = (): string => new Date().toISOString()
export const newId = (): string => randomUUID()

export const SCHEMA_SQL = `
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
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL,
  last_login_at TEXT,
  avatar_url TEXT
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
  email TEXT NOT NULL COLLATE NOCASE,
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
  is_shared INTEGER NOT NULL DEFAULT 0,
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
  max_grade REAL NOT NULL DEFAULT 20,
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
  grade REAL,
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
`

const TABLES_IN_DELETE_ORDER = [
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

export function openDatabase(path: string): Db {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true })
  }
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON;')
  if (path !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;')
  }
  return db
}

export function migrate(db: Db): void {
  db.exec(SCHEMA_SQL)
  // Migração aditiva para bases de dados criadas antes do modelo de licenças/convites.
  const institutionColumns = all<{ name: string }>(db, 'PRAGMA table_info(institutions)').map((column) => column.name)
  if (!institutionColumns.includes('license_status')) {
    db.exec("ALTER TABLE institutions ADD COLUMN license_status TEXT NOT NULL DEFAULT 'inactive'")
    db.exec('ALTER TABLE institutions ADD COLUMN licensed_until TEXT')
    db.exec('ALTER TABLE institutions ADD COLUMN licensed_at TEXT')
    // As instituições já existentes recebem licença activa sem prazo para não perderem acesso.
    db.exec("UPDATE institutions SET license_status = 'active', licensed_at = created_at WHERE license_status = 'inactive'")
  }
  // Migração aditiva para bases de dados criadas antes das fotos de perfil.
  const userColumns = all<{ name: string }>(db, 'PRAGMA table_info(users)').map((column) => column.name)
  if (!userColumns.includes('avatar_url')) {
    db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT')
  }
}

export function clearAllTables(db: Db): void {
  db.exec('PRAGMA foreign_keys = OFF;')
  for (const table of TABLES_IN_DELETE_ORDER) {
    db.exec(`DELETE FROM ${table};`)
  }
  db.exec('PRAGMA foreign_keys = ON;')
}

export function all<T>(db: Db, sql: string, ...params: SqlParam[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[]
}

export function get<T>(db: Db, sql: string, ...params: SqlParam[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined
}

export function run(
  db: Db,
  sql: string,
  ...params: SqlParam[]
): { changes: number; lastInsertRowid: number | bigint } {
  const result = db.prepare(sql).run(...params)
  return { changes: Number(result.changes), lastInsertRowid: result.lastInsertRowid }
}

export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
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

export function logAudit(
  db: Db,
  entry: {
    institutionId: string | null
    actorId: string | null
    action: string
    entity: string
    entityId?: string | null
    details?: unknown
  },
): void {
  run(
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

export function createNotification(
  db: Db,
  entry: {
    institutionId: string | null
    userId: string
    title: string
    body: string
    type?: string
    link?: string | null
  },
): void {
  run(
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
