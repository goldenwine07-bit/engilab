#!/usr/bin/env node
// =============================================================================
// EngiLab — Provisionamento da base de dados PostgreSQL na Neon
// =============================================================================
// Aplica `neon/schema.sql` ao projecto Neon ligado em `.env.local` e, quando a
// base de dados ainda está vazia, importa os dados da base SQLite local
// (`apps/api/data/engilab.db`) — instituições, contas, turmas, projectos,
// experiências, materiais, actividades, submissões, notificações e auditoria.
//
// Uso:
//   node scripts/neon-db.mjs                 # aplicar esquema + importar se vazio
//   node scripts/neon-db.mjs --replace       # limpar e reimportar tudo do SQLite
//   node scripts/neon-db.mjs --schema-only   # apenas esquema
//   node scripts/neon-db.mjs --verify        # apenas contagens/estado
//   node scripts/neon-db.mjs --sqlite <db>   # outra base SQLite de origem
//
// A ligação é lida de NEON_DATABASE_URL, DATABASE_URL_UNPOOLED ou DATABASE_URL
// (ambiente ou `.env.local`/`.env`). Nenhuma credencial é impressa.
// =============================================================================

import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import pg from 'pg'

const { Client } = pg
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// Ordem de dependências (pais antes de filhos).
const TABLES = [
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
]

const args = process.argv.slice(2)
const hasFlag = (flag) => args.includes(flag)
const option = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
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

const connectionString =
  process.env.NEON_DATABASE_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  ''
if (!connectionString) {
  console.error(
    'Sem ligação à Neon: defina NEON_DATABASE_URL/DATABASE_URL ou gere `.env.local` com `npx neon init`.',
  )
  process.exit(1)
}

let targetLabel = '(ligação Neon)'
try {
  const parsed = new URL(connectionString)
  targetLabel = `${parsed.hostname}${parsed.pathname}`
} catch {
  // ligação inválida será reportada pelo driver
}

const sqlitePathArg = option('--sqlite')
const sqlitePath = sqlitePathArg
  ? isAbsolute(sqlitePathArg)
    ? sqlitePathArg
    : resolve(repoRoot, sqlitePathArg)
  : join(repoRoot, 'apps', 'api', 'data', 'engilab.db')

function readSqliteCounts(path) {
  if (!existsSync(path)) return null
  const db = new DatabaseSync(path, { readOnly: true })
  const counts = {}
  for (const table of TABLES) {
    const exists = db
      .prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table)
    counts[table] = exists ? Number(db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c) : 0
  }
  db.close()
  return counts
}

async function pgCounts(client) {
  const counts = {}
  for (const table of TABLES) {
    const { rows } = await client.query(`SELECT COUNT(*)::int AS c FROM ${table}`)
    counts[table] = rows[0].c
  }
  return counts
}

function printCounts(title, counts) {
  console.log(`\n${title}`)
  for (const table of TABLES) {
    console.log(`  ${table.padEnd(20)} ${counts[table]}`)
  }
}

async function applySchema(client) {
  const schemaPath = join(repoRoot, 'neon', 'schema.sql')
  const sql = readFileSync(schemaPath, 'utf8')
  await client.query(sql)
  console.log(`Esquema aplicado a partir de neon/schema.sql (${TABLES.length} tabelas).`)
}

async function importFromSqlite(client) {
  if (!existsSync(sqlitePath)) {
    console.warn(`Base SQLite de origem não encontrada: ${sqlitePath} — importação ignorada.`)
    return null
  }
  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true })
  const sourceCounts = readSqliteCounts(sqlitePath)

  // Colunas existentes no Postgres, para validar compatibilidade.
  const { rows: columnRows } = await client.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
  )
  const pgColumns = new Map()
  for (const row of columnRows) {
    if (!pgColumns.has(row.table_name)) pgColumns.set(row.table_name, new Set())
    pgColumns.get(row.table_name).add(row.column_name)
  }

  await client.query('BEGIN')
  try {
    for (const table of TABLES) {
      const sqliteColumns = sqlite
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map((column) => column.name)
      if (sqliteColumns.length === 0) continue
      for (const column of sqliteColumns) {
        if (!pgColumns.get(table)?.has(column)) {
          throw new Error(`Coluna ${table}.${column} existe no SQLite mas não no esquema Neon.`)
        }
      }

      const rows = sqlite.prepare(`SELECT ${sqliteColumns.join(', ')} FROM ${table}`).all()
      if (rows.length === 0) continue

      // Inserção em lotes com parâmetros posicionais ($1..$n).
      const chunkSize = 100
      for (let offset = 0; offset < rows.length; offset += chunkSize) {
        const chunk = rows.slice(offset, offset + chunkSize)
        const values = []
        const placeholders = chunk.map((row) => {
          const slots = sqliteColumns.map((column) => {
            values.push(row[column])
            return `$${values.length}`
          })
          return `(${slots.join(', ')})`
        })
        await client.query(
          `INSERT INTO ${table} (${sqliteColumns.join(', ')}) VALUES ${placeholders.join(', ')}`,
          values,
        )
      }
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    sqlite.close()
    throw error
  }

  sqlite.close()
  console.log(
    `Dados importados de ${sqlitePath.replace(repoRoot, '.')} (${TABLES.reduce((sum, t) => sum + sourceCounts[t], 0)} registos).`,
  )
  return sourceCounts
}

async function truncateAll(client) {
  await client.query(`TRUNCATE TABLE ${TABLES.join(', ')} CASCADE`)
  console.log('Tabelas esvaziadas antes da reimportação (--replace).')
}

async function verify(client, sourceCounts) {
  const { rows: meta } = await client.query(
    "SELECT current_database() AS db, current_setting('server_version') AS version",
  )
  console.log(`\nLigação OK: ${targetLabel} (PostgreSQL ${meta[0].version.split(' ')[0]}, base ${meta[0].db}).`)

  const counts = await pgCounts(client)
  printCounts('Contagens na Neon:', counts)

  let ok = true
  if (sourceCounts) {
    for (const table of TABLES) {
      if (counts[table] !== sourceCounts[table]) {
        ok = false
        console.error(`  DIVERGÊNCIA em ${table}: Neon=${counts[table]} vs SQLite=${sourceCounts[table]}`)
      }
    }
    console.log(
      ok
        ? 'Contagens coincidem com a base SQLite de origem.'
        : 'Aviso: há divergências entre a Neon e a base SQLite.',
    )
  }

  // Verificações de integridade e modelo de contas.
  const { rows: integrity } = await client.query(`
    SELECT
      (SELECT COUNT(*)::int FROM users WHERE role = 'superadmin' AND institution_id IS NULL) AS superadmins,
      (SELECT COUNT(*)::int FROM institutions WHERE license_status = 'active') AS licensed_institutions,
      (SELECT COUNT(*)::int FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace) AS foreign_keys,
      (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tables,
      (SELECT COUNT(*)::int FROM pg_indexes WHERE schemaname = 'public') AS indexes
  `)
  const info = integrity[0]
  console.log(
    `Integridade: ${info.tables} tabelas, ${info.indexes} índices, ${info.foreign_keys} chaves estrangeiras, ` +
      `${info.superadmins} superadmin global, ${info.licensed_institutions} instituições licenciadas.`,
  )

  // Caso o modelo de contas esteja presente, confirma que não há convites pendentes duplicados.
  const { rows: duplicateInvites } = await client.query(`
    SELECT COUNT(*)::int AS c FROM (
      SELECT lower(email::text) FROM invitations WHERE status = 'pending'
      GROUP BY lower(email::text) HAVING COUNT(*) > 1
    ) dup
  `)
  if (duplicateInvites[0].c > 0) {
    ok = false
    console.error('  DIVERGÊNCIA: existem convites pendentes duplicados para o mesmo e-mail.')
  }
  return ok
}

async function main() {
  const client = new Client({
    connectionString,
    ...(connectionString.includes('sslmode=') ? {} : { ssl: { rejectUnauthorized: false } }),
  })
  await client.connect()
  try {
    if (!hasFlag('--verify')) {
      await applySchema(client)
    }

    const sourceCounts = readSqliteCounts(sqlitePath)
    if (!hasFlag('--verify') && !hasFlag('--schema-only')) {
      const existing = await pgCounts(client)
      if (hasFlag('--replace')) {
        await truncateAll(client)
        await importFromSqlite(client)
      } else if (existing.users === 0) {
        await importFromSqlite(client)
      } else {
        console.log(
          `Base já contém ${existing.users} utilizadores; importação ignorada (use --replace para reimportar).`,
        )
      }
    }

    const ok = await verify(client, hasFlag('--replace') || sourceCounts ? readSqliteCounts(sqlitePath) : null)
    if (!ok) process.exitCode = 1
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error('Falha ao preparar a base de dados Neon:', error.message)
  process.exit(1)
})
