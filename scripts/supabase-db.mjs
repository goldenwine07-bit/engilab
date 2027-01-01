#!/usr/bin/env node
// =============================================================================
// EngiLab — Aplicação e verificação das migrações Supabase num Postgres real
// =============================================================================
// As migrações em `supabase/migrations/` foram escritas para o Supabase
// (usam `auth.users`, `auth.uid()`, papéis `anon`/`authenticated`/`service_role`
// e RLS). Este script aplica-as, e valida-as, num PostgreSQL gerido real (Neon)
// numa BASE DEDICADA (`engilab_supabase` por omissão), sem tocar na base
// operacional da API (`EngiLabdb`).
//
// Antes das migrações, cria uma camada mínima de compatibilidade Supabase:
//   • papéis anon / authenticated / service_role (NOLOGIN; service_role BYPASSRLS)
//   • esquema `auth` com `auth.users`, `auth.uid()`, `auth.jwt()`, `auth.role()`
//     e `auth.email()` baseados em `request.jwt.claims`
//   • privilégios padrão equivalentes ao Supabase para `service_role`
//
// Uso:
//   node scripts/supabase-db.mjs apply  [--database=engilab_supabase]
//   node scripts/supabase-db.mjs verify [--database=engilab_supabase]
//   node scripts/supabase-db.mjs apply --verify
//
// A ligação base é lida de DATABASE_URL_UNPOOLED, NEON_DATABASE_URL ou
// DATABASE_URL (ambiente ou `.env.local`/`.env`). Para outro servidor, defina
// SUPABASE_COMPAT_ADMIN_URL (ligação com privilégios de criação) ou
// --database para escolher a base. Nenhuma credencial é impressa.
// =============================================================================

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import pg from 'pg'

const { Client } = pg
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const migrationsDir = join(repoRoot, 'supabase', 'migrations')
const DEFAULT_DATABASE = 'engilab_supabase'

const args = process.argv.slice(2)
const hasFlag = (flag) => args.includes(flag) || args.includes(flag.replace(/^--/, ''))
const command = args.find((arg) => !arg.startsWith('-')) ?? 'apply'
const databaseArg = args.find((arg) => arg.startsWith('--database='))
const databaseName = databaseArg ? databaseArg.slice('--database='.length) : process.env.SUPABASE_DB_NAME || DEFAULT_DATABASE

if (hasFlag('--help') || hasFlag('-h')) {
  console.log('Uso: node scripts/supabase-db.mjs [apply|verify] [--database=<nome>] [--verify]')
  process.exit(0)
}

if (!['apply', 'verify'].includes(command)) {
  console.error(`Comando desconhecido: ${command}. Use apply ou verify.`)
  process.exit(1)
}

if (!/^[a-z_][a-z0-9_]{0,62}$/.test(databaseName)) {
  console.error('Nome de base inválido (use letras minúsculas, algarismos e _; máx. 63 caracteres).')
  process.exit(1)
}

function loadEnvFile(path) {
  if (!existsSync(path)) return
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    const key = match[1]
    let value = match[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

loadEnvFile(join(repoRoot, '.env.local'))
loadEnvFile(join(repoRoot, '.env'))

const baseUrlRaw =
  process.env.SUPABASE_COMPAT_ADMIN_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.NEON_DATABASE_URL ||
  process.env.DATABASE_URL ||
  ''

if (!baseUrlRaw) {
  console.error(
    'Sem ligação PostgreSQL: defina DATABASE_URL_UNPOOLED/DATABASE_URL (ou SUPABASE_COMPAT_ADMIN_URL).',
  )
  process.exit(1)
}

function withDatabase(urlString, dbName) {
  const url = new URL(urlString)
  url.pathname = `/${encodeURIComponent(dbName)}`
  return url.toString()
}

function connectionOptions(urlString) {
  return {
    connectionString: urlString,
    ...(urlString.includes('sslmode=') ? {} : { ssl: { rejectUnauthorized: false } }),
  }
}

let baseDbName = ''
try {
  baseDbName = decodeURIComponent(new URL(baseUrlRaw).pathname.replace(/^\//, ''))
} catch {
  // a validação da URL será feita pelo driver
}

if (databaseName === baseDbName) {
  console.error(
    `Recusado: a base "${databaseName}" é a base operacional da API. Escolha outra (por omissão: ${DEFAULT_DATABASE}).`,
  )
  process.exit(1)
}

const targetUrl = withDatabase(baseUrlRaw, databaseName)

let targetLabel = databaseName
try {
  const parsed = new URL(targetUrl)
  targetLabel = `${parsed.hostname}/${parsed.pathname.replace(/^\//, '')}`
} catch {
  // será reportado pelo driver
}

function quoteIdent(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`
}

async function ensureRoles(client) {
  const roles = [
    ['anon', 'NOLOGIN NOINHERIT'],
    ['authenticated', 'NOLOGIN NOINHERIT'],
    ['service_role', 'NOLOGIN NOINHERIT BYPASSRLS'],
  ]
  for (const [name, attributes] of roles) {
    const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [name])
    if (rowCount === 0) {
      await client.query(`CREATE ROLE ${quoteIdent(name)} ${attributes}`)
      console.log(`  + papel criado: ${name}`)
    }
  }
  const { rows } = await client.query('SELECT current_user AS owner')
  const owner = rows[0].owner
  for (const [name] of roles) {
    // Permite à ligação administrativa fazer SET ROLE durante a verificação.
    await client.query(`GRANT ${quoteIdent(name)} TO ${quoteIdent(owner)}`)
  }
}

async function ensureDatabase(admin, dbName) {
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])
  if (rowCount === 0) {
    await admin.query(`CREATE DATABASE ${quoteIdent(dbName)}`)
    console.log(`  + base criada: ${dbName}`)
  }
}

// Camada mínima que emula o ambiente Supabase num PostgreSQL genérico (Neon).
function compatSql() {
  return `
    create schema if not exists auth;

    create table if not exists auth.users (
      id uuid primary key default gen_random_uuid(),
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      raw_app_meta_data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );

    create or replace function auth.jwt()
    returns jsonb
    language sql
    stable
    as $$
      select coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb,
        '{}'::jsonb
      );
    $$;

    create or replace function auth.uid()
    returns uuid
    language sql
    stable
    as $$
      select coalesce(
        nullif(current_setting('request.jwt.claim.sub', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
      )::uuid;
    $$;

    create or replace function auth.role()
    returns text
    language sql
    stable
    as $$
      select coalesce(
        nullif(current_setting('request.jwt.claim.role', true), ''),
        auth.jwt() ->> 'role',
        'anon'
      );
    $$;

    create or replace function auth.email()
    returns text
    language sql
    stable
    as $$
      select coalesce(
        nullif(current_setting('request.jwt.claim.email', true), ''),
        auth.jwt() ->> 'email'
      );
    $$;

    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.jwt() to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant execute on function auth.role() to anon, authenticated, service_role;
    grant execute on function auth.email() to anon, authenticated, service_role;

    grant usage on schema public to anon, authenticated, service_role;

    -- Equivalente aos privilégios padrão do Supabase para service_role.
    alter default privileges in schema public grant all on tables to service_role;
    alter default privileges in schema public grant all on sequences to service_role;
    alter default privileges in schema public grant execute on functions to service_role;
  `
}

async function applyServiceRoleGrants(client) {
  await client.query('GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role')
  await client.query('GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role')
  await client.query('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role')
}

function migrationFiles() {
  return readdirSync(migrationsDir)
    .filter((file) => /^\d+_.*\.sql$/.test(file))
    .sort()
    .map((file) => {
      const version = file.slice(0, file.indexOf('_'))
      const name = file.slice(0, -4)
      return { file, version, name, path: join(migrationsDir, file) }
    })
}

function describeSqlError(sql, error) {
  if (error.position) {
    const position = Number(error.position)
    if (Number.isFinite(position) && position > 0) {
      const before = sql.slice(0, position - 1)
      const line = before.split('\n').length
      const column = position - before.lastIndexOf('\n') - 1
      return `${error.message} (linha ${line}, coluna ${column})`
    }
  }
  return error.message
}

async function ensureMigrationTable(client) {
  await client.query('CREATE SCHEMA IF NOT EXISTS supabase_migrations')
  await client.query(`
    CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
      version text primary key,
      name text,
      statements text[],
      applied_at timestamptz not null default now()
    )
  `)
}

async function applyMigrations(client) {
  await ensureMigrationTable(client)
  const { rows } = await client.query('SELECT version FROM supabase_migrations.schema_migrations')
  const applied = new Set(rows.map((row) => row.version))
  const files = migrationFiles()
  let newlyApplied = 0
  for (const migration of files) {
    if (applied.has(migration.version)) {
      console.log(`  = ${migration.file} (já aplicada)`)
      continue
    }
    const sql = readFileSync(migration.path, 'utf8')
    const startedAt = Date.now()
    await client.query('BEGIN')
    try {
      await client.query(sql)
      await client.query(
        `INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
         VALUES ($1, $2, $3)`,
        [migration.version, migration.name, [sql]],
      )
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw new Error(`${migration.file}: ${describeSqlError(sql, error)}`)
    }
    newlyApplied += 1
    console.log(`  ✔ ${migration.file} aplicada em ${Date.now() - startedAt} ms`)
  }
  await applyServiceRoleGrants(client)
  return { total: files.length, newlyApplied }
}

const EXPECTED_TABLES = [
  'institutions',
  'profiles',
  'courses',
  'classes',
  'class_enrollments',
  'projects',
  'experiments',
  'materials',
  'activities',
  'submissions',
  'notifications',
  'audit_logs',
  'invitations',
]

async function verifyCatalog(client) {
  console.log(`\nLigação OK: ${targetLabel} (PostgreSQL ${(await client.query('SHOW server_version')).rows[0].server_version.split(' ')[0]})`)
  const tables = (
    await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
    )
  ).rows.map((row) => row.table_name)
  const missing = EXPECTED_TABLES.filter((table) => !tables.includes(table))
  if (missing.length > 0) {
    throw new Error(`Tabelas ausentes: ${missing.join(', ')}. Execute primeiro "node scripts/supabase-db.mjs apply".`)
  }

  const noRls = (
    await client.query(`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
      ORDER BY c.relname
    `)
  ).rows.map((row) => row.relname)
  if (noRls.length > 0) {
    throw new Error(`Tabelas sem RLS activo: ${noRls.join(', ')}`)
  }

  const meta = (
    await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM pg_policies WHERE schemaname = 'public') AS policies,
        (SELECT COUNT(*)::int FROM pg_trigger t
           JOIN pg_class c ON c.oid = t.tgrelid
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND NOT t.tgisinternal) AS triggers,
        (SELECT COUNT(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'private') AS private_functions,
        (SELECT COUNT(*)::int FROM supabase_migrations.schema_migrations) AS migrations,
        (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'service_role') AS service_role_bypassrls
    `)
  ).rows[0]

  console.log(
    `Catálogo: ${tables.length} tabelas (todas com RLS), ${meta.policies} políticas, ` +
      `${meta.triggers} triggers, ${meta.private_functions} funções auxiliares, ` +
      `${meta.migrations} migrações registadas, service_role BYPASSRLS=${meta.service_role_bypassrls}.`,
  )

  const expectedMigrations = migrationFiles().length
  if (meta.migrations < expectedMigrations) {
    throw new Error(`Faltam migrações aplicadas (esperadas ${expectedMigrations}).`)
  }
  return meta
}

// ───────────────────────── Verificação funcional (RLS + triggers) ─────────────────────────

async function verifyBehavior(client) {
  const passed = []
  const ok = (condition, label) => {
    if (!condition) throw new Error(`Verificação falhou: ${label}`)
    passed.push(label)
    console.log(`  ✔ ${label}`)
  }

  const expectError = async (label, sql, params, pattern) => {
    await client.query('SAVEPOINT expected_error')
    let error = null
    try {
      await client.query(sql, params)
    } catch (caught) {
      error = caught
    }
    await client.query('ROLLBACK TO SAVEPOINT expected_error')
    if (!error) throw new Error(`${label}: esperava um erro, mas a operação foi aceite.`)
    if (pattern && !pattern.test(error.message)) {
      throw new Error(`${label}: erro inesperado (${error.code ?? 'sem código'}): ${error.message}`)
    }
    ok(true, `${label} → ${error.code ?? 'erro'}: ${error.message}`)
  }

  const setClaims = async (userId) => {
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
      userId ? JSON.stringify({ sub: userId, role: 'authenticated' }) : '',
    ])
  }

  // Executa um bloco como `authenticated` (ou anon). As escritas válidas
  // persistem dentro da transacção global (revertida no fim da verificação).
  const withRole = async (role, userId, fn) => {
    await setClaims(userId)
    await client.query(`SET ROLE ${quoteIdent(role)}`)
    try {
      return await fn()
    } finally {
      try {
        await client.query('RESET ROLE')
        await setClaims(null)
      } catch {
        // Transacção já abortada por um erro inesperado; o erro original prevalece.
      }
    }
  }

  const count = async (sql, params = []) => {
    const { rows } = await client.query(sql, params)
    return Number(rows[0].c)
  }

  await client.query('BEGIN')
  try {
    const ids = {
      uem: randomUUID(),
      ispt: randomUUID(),
      unlicensed: randomUUID(),
      superadmin: randomUUID(),
      adminUem: randomUUID(),
      teacherUem: randomUUID(),
      teacher2Uem: randomUUID(),
      adminIspt: randomUUID(),
      teacherIspt: randomUUID(),
      studentUem: randomUUID(),
      studentIspt: randomUUID(),
      courseUem: randomUUID(),
      courseIspt: randomUUID(),
      classA: randomUUID(),
      classB: randomUUID(),
      classC: randomUUID(),
      activity: randomUUID(),
      submission: randomUUID(),
    }
    const emails = Object.fromEntries(Object.keys(ids).map((key) => [key, `${key}.teste@engilab.local`]))

    // 1. Instituições (duas licenciadas e uma sem licença).
    await client.query(
      `INSERT INTO public.institutions (id, name, slug, plan, status, license_status, licensed_at)
       VALUES
         ($1, 'Universidade de Teste A', 'teste-a', 'institutional', 'active', 'active', now()),
         ($2, 'Instituto de Teste B', 'teste-b', 'institutional', 'active', 'active', now()),
         ($3, 'Instituição Sem Licença', 'teste-sem-licenca', 'free', 'active', 'inactive', null)`,
      [ids.uem, ids.ispt, ids.unlicensed],
    )

    // 2. Superadmin global via raw_app_meta_data (sem instituição).
    await client.query(
      `INSERT INTO auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
       VALUES ($1, $2, '{"name":"Super Admin"}'::jsonb, '{"engilab_role":"superadmin"}'::jsonb)`,
      [ids.superadmin, emails.superadmin],
    )
    const superProfile = (
      await client.query('SELECT role, institution_id FROM public.profiles WHERE id = $1', [ids.superadmin])
    ).rows[0]
    ok(superProfile?.role === 'superadmin' && superProfile.institution_id === null, 'trigger handle_new_user: superadmin global sem instituição')

    // 3. Contas institucionais só por convite.
    const invite = async (id, email, name, role, institutionId, classId = null, invitedBy = ids.superadmin) => {
      await client.query(
        `INSERT INTO public.invitations (id, institution_id, class_id, email, name, role, invited_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, institutionId, classId, email, name, role, invitedBy],
      )
    }
    const createFromInvite = async (userId, email, name, extraMeta = {}) => {
      await client.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
         VALUES ($1, $2, $3::jsonb, $4::jsonb)`,
        [userId, email, JSON.stringify({ name }), JSON.stringify(extraMeta)],
      )
    }

    // Sem convite → rejeitado.
    await expectError(
      'registo sem convite é rejeitado',
      `INSERT INTO auth.users (id, email, raw_user_meta_data)
       VALUES ($1, 'sem-convite@engilab.local', '{"name":"Sem Convite"}'::jsonb)`,
      [randomUUID()],
      /sem convite/i,
    )

    const staff = [
      [ids.adminUem, 'adminUem', 'Admin UEM', 'admin', ids.uem],
      [ids.teacherUem, 'teacherUem', 'Docente UEM A', 'teacher', ids.uem],
      [ids.teacher2Uem, 'teacher2Uem', 'Docente UEM B', 'teacher', ids.uem],
      [ids.adminIspt, 'adminIspt', 'Admin ISPT', 'admin', ids.ispt],
      [ids.teacherIspt, 'teacherIspt', 'Docente ISPT', 'teacher', ids.ispt],
    ]
    for (const [id, key, name, role, institutionId] of staff) {
      await invite(randomUUID(), emails[key], name, role, institutionId)
      await createFromInvite(id, emails[key], name)
    }

    // Instituição sem licença activa → convite não cria conta.
    await invite(randomUUID(), 'sem-licenca@engilab.local', 'Sem Licença', 'teacher', ids.unlicensed)
    await expectError(
      'conta em instituição sem licença é rejeitada',
      `INSERT INTO auth.users (id, email, raw_user_meta_data)
       VALUES ($1, 'sem-licenca@engilab.local', '{"name":"Sem Licença"}'::jsonb)`,
      [randomUUID()],
      /licença activa/i,
    )

    // Cursos, turmas e estudantes.
    await client.query(
      `INSERT INTO public.courses (id, institution_id, name, code)
       VALUES ($1, $2, 'Engenharia de Teste', 'ET'), ($3, $4, 'Informática de Teste', 'IT')`,
      [ids.courseUem, ids.uem, ids.courseIspt, ids.ispt],
    )
    await client.query(
      `INSERT INTO public.classes (id, institution_id, course_id, teacher_id, name, academic_year)
       VALUES
         ($1, $2, $3, $4, 'Turma A', '2026'),
         ($5, $2, $3, $6, 'Turma B', '2026'),
         ($7, $8, $9, $10, 'Turma C', '2026')`,
      [
        ids.classA,
        ids.uem,
        ids.courseUem,
        ids.teacherUem,
        ids.classB,
        ids.teacher2Uem,
        ids.classC,
        ids.ispt,
        ids.courseIspt,
        ids.teacherIspt,
      ],
    )

    const studentUemInvite = randomUUID()
    await invite(studentUemInvite, emails.studentUem, 'Estudante UEM', 'student', ids.uem, ids.classA)
    await createFromInvite(ids.studentUem, emails.studentUem, 'Estudante UEM')
    const studentIsptInvite = randomUUID()
    await invite(studentIsptInvite, emails.studentIspt, 'Estudante ISPT', 'student', ids.ispt, ids.classC)
    await createFromInvite(ids.studentIspt, emails.studentIspt, 'Estudante ISPT')

    const acceptedInvite = (
      await client.query(
        'SELECT status, accepted_by, accepted_at FROM public.invitations WHERE id = $1',
        [studentUemInvite],
      )
    ).rows[0]
    ok(
      acceptedInvite.status === 'accepted' &&
        acceptedInvite.accepted_by === ids.studentUem &&
        acceptedInvite.accepted_at !== null,
      'convite aceite é marcado como accepted com accepted_by/accepted_at',
    )
    const enrollment = await count(
      'SELECT COUNT(*)::int AS c FROM public.class_enrollments WHERE class_id = $1 AND student_id = $2',
      [ids.classA, ids.studentUem],
    )
    ok(enrollment === 1, 'estudante convidado é inscrito automaticamente na turma do convite')
    const welcome = await count(
      "SELECT COUNT(*)::int AS c FROM public.notifications WHERE user_id = $1 AND title = 'Bem-vindo ao EngiLab'",
      [ids.studentUem],
    )
    ok(welcome === 1, 'notificação de boas-vindas é criada')

    // 4. Isolamento e RLS por perfil.
    await withRole('authenticated', ids.superadmin, async () => {
      const institutions = await count('SELECT COUNT(*)::int AS c FROM public.institutions')
      const profiles = await count('SELECT COUNT(*)::int AS c FROM public.profiles')
      ok(institutions === 3, 'RLS superadmin vê todas as instituições')
      ok(profiles === 8, 'RLS superadmin vê todos os perfis institucionais')
    })

    await withRole('authenticated', ids.adminUem, async () => {
      const profiles = await count('SELECT COUNT(*)::int AS c FROM public.profiles')
      const classes = await count('SELECT COUNT(*)::int AS c FROM public.classes')
      const institutions = await count('SELECT COUNT(*)::int AS c FROM public.institutions')
      const courses = await count('SELECT COUNT(*)::int AS c FROM public.courses')
      const invitations = await count('SELECT COUNT(*)::int AS c FROM public.invitations')
      ok(profiles === 4, 'RLS admin UEM vê apenas os 4 perfis da UEM')
      ok(classes === 2, 'RLS admin UEM vê apenas as 2 turmas da UEM')
      ok(institutions === 1, 'RLS admin UEM vê apenas a sua instituição')
      ok(courses === 1, 'RLS admin UEM vê apenas os cursos da UEM')
      ok(invitations === 4, 'RLS admin UEM vê apenas os 4 convites da UEM')

      // Alteração entre instituições (RLS filtra a linha) → 0 linhas.
      const cross = await client.query(
        'UPDATE public.profiles SET name = $1 WHERE id = $2',
        ['Hackeado', ids.adminIspt],
      )
      ok(cross.rowCount === 0, 'RLS admin UEM não consegue alterar perfil da ISPT')
    })

    await withRole('authenticated', ids.teacherUem, async () => {
      const classes = await count('SELECT COUNT(*)::int AS c FROM public.classes')
      const profiles = await count('SELECT COUNT(*)::int AS c FROM public.profiles')
      const invitations = await count('SELECT COUNT(*)::int AS c FROM public.invitations')
      ok(classes === 1, 'RLS docente UEM vê apenas a sua turma')
      ok(profiles === 2, 'RLS docente UEM vê o próprio perfil e o estudante da sua turma')
      ok(invitations === 1, 'RLS docente UEM vê apenas convites de estudante da sua turma')
    })

    await withRole('authenticated', ids.teacher2Uem, async () => {
      const classes = await count('SELECT COUNT(*)::int AS c FROM public.classes')
      const profiles = await count('SELECT COUNT(*)::int AS c FROM public.profiles')
      const invitations = await count('SELECT COUNT(*)::int AS c FROM public.invitations')
      ok(classes === 1, 'RLS docente UEM B vê apenas a sua turma')
      ok(profiles === 1, 'RLS docente UEM B vê apenas o próprio perfil')
      ok(invitations === 0, 'RLS docente UEM B não vê convites de outra turma')
    })

    await withRole('authenticated', ids.studentUem, async () => {
      const classes = await count('SELECT COUNT(*)::int AS c FROM public.classes')
      const profiles = await count('SELECT COUNT(*)::int AS c FROM public.profiles')
      const institutions = await count('SELECT COUNT(*)::int AS c FROM public.institutions')
      const invitations = await count('SELECT COUNT(*)::int AS c FROM public.invitations')
      ok(classes === 1, 'RLS estudante vê apenas a turma onde está inscrito')
      ok(profiles === 1, 'RLS estudante vê apenas o próprio perfil')
      ok(institutions === 1, 'RLS estudante vê apenas a sua instituição')
      ok(invitations === 0, 'RLS estudante não vê convites')
    })

    await withRole('authenticated', ids.adminIspt, async () => {
      const profiles = await count('SELECT COUNT(*)::int AS c FROM public.profiles')
      const classes = await count('SELECT COUNT(*)::int AS c FROM public.classes')
      const institutions = await count('SELECT COUNT(*)::int AS c FROM public.institutions')
      ok(profiles === 3, 'RLS admin ISPT vê apenas os 3 perfis da ISPT')
      ok(classes === 1, 'RLS admin ISPT vê apenas a turma da ISPT')
      ok(institutions === 1, 'RLS admin ISPT vê apenas a ISPT')
    })

    // 5. Escrita cross-tenant bloqueada pela política WITH CHECK.
    await withRole('authenticated', ids.adminUem, async () => {
      await expectError(
        'RLS bloqueia admin UEM a criar turma noutra instituição',
        `INSERT INTO public.classes (institution_id, course_id, teacher_id, name, academic_year)
         VALUES ($1, $2, $3, 'Turma ilegal', '2026')`,
        [ids.ispt, ids.courseIspt, ids.teacherIspt],
        /row-level security/i,
      )
    })

    // 6. Guard triggers (imutabilidade e escalada de privilégios).
    await withRole('authenticated', ids.studentUem, async () => {
      await expectError(
        'guarda impede estudante de alterar o próprio papel',
        "UPDATE public.profiles SET role = 'admin' WHERE id = $1",
        [ids.studentUem],
        /não podem ser alterados/i,
      )
      const rename = await client.query('UPDATE public.profiles SET name = $1 WHERE id = $2', [
        'Estudante UEM Renomeado',
        ids.studentUem,
      ])
      ok(rename.rowCount === 1, 'estudante consegue actualizar o próprio nome')
      const name = (
        await client.query('SELECT name FROM public.profiles WHERE id = $1', [ids.studentUem])
      ).rows[0].name
      ok(name === 'Estudante UEM Renomeado', 'nome actualizado pelo próprio estudante persiste')
    })

    await withRole('authenticated', ids.adminUem, async () => {
      await expectError(
        'guarda impede admin de alterar a licença da instituição',
        "UPDATE public.institutions SET license_status = 'inactive' WHERE id = $1",
        [ids.uem],
        /superadministrador.*licença/i,
      )
      const rename = await client.query('UPDATE public.profiles SET name = $1 WHERE id = $2', [
        'Docente UEM B Actualizado',
        ids.teacher2Uem,
      ])
      ok(rename.rowCount === 1, 'admin consegue actualizar o nome de um docente da sua instituição')
    })

    await withRole('authenticated', ids.teacherUem, async () => {
      await expectError(
        'guarda impede docente de transferir a titularidade da turma',
        'UPDATE public.classes SET teacher_id = $1 WHERE id = $2',
        [ids.teacher2Uem, ids.classA],
        /apenas a administração pode alterar o docente titular/i,
      )
    })

    await withRole('authenticated', ids.adminUem, async () => {
      await expectError(
        'guarda impede alterar o e-mail de um convite',
        "UPDATE public.invitations SET email = 'outro@engilab.local' WHERE id = $1",
        [studentUemInvite],
        /dados essenciais de um convite não podem ser alterados/i,
      )
    })

    // 7. Actividades, submissões e avaliação (RLS + triggers de nota).
    await withRole('authenticated', ids.teacherUem, async () => {
      const inserted = await client.query(
        `INSERT INTO public.activities (id, institution_id, class_id, author_id, title, max_grade, status)
         VALUES ($1, $2, $3, $4, 'Actividade de Teste', 20, 'published')
         RETURNING id`,
        [ids.activity, ids.uem, ids.classA, ids.teacherUem],
      )
      ok(inserted.rowCount === 1, 'docente titular cria actividade com RETURNING')
      const updated = await client.query(
        "UPDATE public.activities SET title = $1 WHERE id = $2 RETURNING title",
        ['Actividade de Teste (actualizada)', ids.activity],
      )
      ok(
        updated.rowCount === 1 && updated.rows[0].title === 'Actividade de Teste (actualizada)',
        'docente titular actualiza actividade com RETURNING',
      )
      const view = await count('SELECT COUNT(*)::int AS c FROM public.activities WHERE id = $1', [ids.activity])
      ok(view === 1, 'docente titular vê a actividade criada')
    })

    await withRole('authenticated', ids.studentIspt, async () => {
      const activities = await count('SELECT COUNT(*)::int AS c FROM public.activities')
      ok(activities === 0, 'estudante de outra instituição não vê a actividade')
    })

    await withRole('authenticated', ids.teacher2Uem, async () => {
      const activities = await count('SELECT COUNT(*)::int AS c FROM public.activities')
      const submissions = await count('SELECT COUNT(*)::int AS c FROM public.submissions')
      ok(activities === 0, 'docente de outra turma não vê a actividade')
      ok(submissions === 0, 'docente de outra turma não vê submissões')
    })

    await withRole('authenticated', ids.studentUem, async () => {
      const activities = await count('SELECT COUNT(*)::int AS c FROM public.activities')
      ok(activities === 1, 'estudante inscrito vê a actividade publicada')
      const inserted = await client.query(
        `INSERT INTO public.submissions (id, institution_id, activity_id, student_id, content, status)
         VALUES ($1, $2, $3, $4, 'Resposta do estudante', 'submitted')
         RETURNING id`,
        [ids.submission, ids.uem, ids.activity, ids.studentUem],
      )
      ok(inserted.rowCount === 1, 'estudante inscrito submete a actividade')
      const project = await client.query(
        `INSERT INTO public.projects (institution_id, owner_id, title)
         VALUES ($1, $2, 'Projecto de Teste')
         RETURNING id`,
        [ids.uem, ids.studentUem],
      )
      ok(project.rowCount === 1 && Boolean(project.rows[0].id), 'estudante cria projecto com RETURNING (RLS sem auto-consulta)')
      const projectView = await count('SELECT COUNT(*)::int AS c FROM public.projects WHERE owner_id = $1', [ids.studentUem])
      ok(projectView === 1, 'estudante vê o próprio projecto criado')
      await expectError(
        'estudante não consegue auto-avaliar (RLS/guarda)',
        "UPDATE public.submissions SET status = 'graded', grade = 20 WHERE id = $1",
        [ids.submission],
        /apenas docentes responsáveis podem avaliar submissões|row-level security/i,
      )
    })

    await withRole('authenticated', ids.studentIspt, async () => {
      const submissions = await count('SELECT COUNT(*)::int AS c FROM public.submissions')
      const projects = await count('SELECT COUNT(*)::int AS c FROM public.projects')
      ok(submissions === 0, 'estudante de outra instituição não vê a submissão')
      ok(projects === 0, 'estudante de outra instituição não vê projectos')
    })

    await withRole('authenticated', ids.adminUem, async () => {
      const submissions = await count('SELECT COUNT(*)::int AS c FROM public.submissions')
      ok(submissions === 1, 'admin da instituição vê a submissão')
    })

    await withRole('authenticated', ids.teacherUem, async () => {
      const graded = await client.query(
        `UPDATE public.submissions
         SET status = 'graded', grade = 18, feedback = 'Bom trabalho'
         WHERE id = $1
         RETURNING status, grade, graded_by, graded_at`,
        [ids.submission],
      )
      ok(
        graded.rowCount === 1 &&
          graded.rows[0].status === 'graded' &&
          graded.rows[0].graded_by === ids.teacherUem &&
          graded.rows[0].graded_at !== null,
        'docente titular avalia submissão e o trigger preenche graded_by/graded_at',
      )
      await expectError(
        'guarda rejeita nota acima da nota máxima',
        "UPDATE public.submissions SET status = 'graded', grade = 25 WHERE id = $1",
        [ids.submission],
        /nota.*nota máxima|entre 0 e a nota máxima/i,
      )
    })

    await withRole('authenticated', ids.studentUem, async () => {
      const mine = await count('SELECT COUNT(*)::int AS c FROM public.submissions WHERE id = $1', [ids.submission])
      ok(mine === 1, 'estudante vê a própria submissão avaliada')
      const mutate = await client.query(
        "UPDATE public.submissions SET grade = 20 WHERE id = $1",
        [ids.submission],
      )
      ok(mutate.rowCount === 0, 'estudante não consegue alterar submissão já avaliada')
    })

    // 8. Visitante anónimo: só vê instituições activas e licenciadas.
    await withRole('anon', null, async () => {
      const institutions = await count('SELECT COUNT(*)::int AS c FROM public.institutions')
      ok(institutions === 2, 'anon vê apenas as instituições activas e licenciadas')
      await expectError(
        'anon não tem acesso a perfis',
        'SELECT COUNT(*)::int AS c FROM public.profiles',
        [],
        /permission denied/i,
      )
    })

    // 9. Revogar a licença bloqueia imediatamente o acesso RLS da instituição.
    await client.query("UPDATE public.institutions SET license_status = 'inactive' WHERE id = $1", [ids.uem])
    await withRole('authenticated', ids.studentUem, async () => {
      const classes = await count('SELECT COUNT(*)::int AS c FROM public.classes')
      const institutions = await count('SELECT COUNT(*)::int AS c FROM public.institutions')
      ok(classes === 0, 'sem licença activa o estudante deixa de ver turmas via RLS')
      ok(institutions === 0, 'sem licença activa o estudante deixa de ver a instituição')
    })
    await withRole('anon', null, async () => {
      const institutions = await count('SELECT COUNT(*)::int AS c FROM public.institutions')
      ok(institutions === 1, 'anon deixa de ver a instituição sem licença activa')
    })
    await client.query("UPDATE public.institutions SET license_status = 'active' WHERE id = $1", [ids.uem])

    // 10. Superadmin: só ele altera a licença.
    await withRole('authenticated', ids.superadmin, async () => {
      const updated = await client.query(
        "UPDATE public.institutions SET license_status = 'inactive', licensed_until = current_date + 30 WHERE id = $1",
        [ids.ispt],
      )
      ok(updated.rowCount === 1, 'superadmin consegue alterar a licença da instituição')
    })

    await client.query('ROLLBACK')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  }

  console.log(`\nVerificação RLS/triggers: ${passed.length} verificações passaram (dados de teste revertidos).`)
  return passed.length
}

async function queryTargetCounts(client) {
  const counts = {}
  for (const table of EXPECTED_TABLES) {
    const { rows } = await client.query(`SELECT COUNT(*)::int AS c FROM public.${quoteIdent(table)}`)
    counts[table] = rows[0].c
  }
  return counts
}

async function main() {
  if (command === 'apply') {
    console.log(`A preparar base de compatibilidade Supabase em ${targetLabel}...`)
    const admin = new Client(connectionOptions(baseUrlRaw))
    await admin.connect()
    try {
      await ensureRoles(admin)
      await ensureDatabase(admin, databaseName)
    } finally {
      await admin.end()
    }

    const client = new Client(connectionOptions(targetUrl))
    await client.connect()
    try {
      await client.query('BEGIN')
      try {
        await client.query(compatSql())
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw new Error(`Bootstrap de compatibilidade: ${error.message}`)
      }
      console.log('Camada de compatibilidade Supabase criada (auth.users, auth.uid(), papéis).')
      console.log('A aplicar migrações:')
      const result = await applyMigrations(client)
      console.log(`Migrações: ${result.newlyApplied} nova(s) aplicada(s) de ${result.total} ficheiro(s).`)
      await verifyCatalog(client)
      if (hasFlag('--verify')) {
        await verifyBehavior(client)
      }
      const counts = await queryTargetCounts(client)
      console.log('\nContagens na base de compatibilidade:', JSON.stringify(counts))
    } finally {
      await client.end()
    }
    return
  }

  const client = new Client(connectionOptions(targetUrl))
  await client.connect()
  try {
    await verifyCatalog(client)
    await verifyBehavior(client)
    const counts = await queryTargetCounts(client)
    console.log('\nContagens na base de compatibilidade:', JSON.stringify(counts))
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(`\nFalha: ${error.message}`)
  process.exit(1)
})
