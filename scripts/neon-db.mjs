#!/usr/bin/env node
// =============================================================================
// EngiLab — Migração e verificação da base de dados PostgreSQL na Neon
// =============================================================================
// Aplica `neon/schema.sql` (idempotente e aditivo) ao projecto Neon ligado em
// `.env.local`, preservando todos os dados existentes, e verifica o estado da
// base. Os dados da API vivem exclusivamente em PostgreSQL/Neon em runtime.
//
// Uso:
//   node scripts/neon-db.mjs                  # aplicar esquema (migração aditiva) + verificar
//   node scripts/neon-db.mjs init             # idem (aliases: migrate)
//   node scripts/neon-db.mjs --verify         # apenas contagens/estado
//   node scripts/neon-db.mjs --import-avatars # importar fotos legadas do disco (se existirem)
//
// A ligação é lida de NEON_DATABASE_URL, DATABASE_URL_UNPOOLED ou DATABASE_URL
// (ambiente ou `.env.local`/`.env`). Nenhuma credencial é impressa.
// =============================================================================

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import pg from 'pg'

const { Client } = pg
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// Ordem de dependências (pais antes de filhos).
const TABLES = [
  'institutions',
  'courses',
  'users',
  'class_enrollments',
  'classes',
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

// Colunas mínimas esperadas em tabelas-chave (garante migração aditiva aplicada).
const REQUIRED_COLUMNS = {
  users: ['avatar_url', 'email_verified_at', 'token_version'],
  user_avatars: ['user_id', 'mime_type', 'data', 'size_bytes', 'sha256', 'updated_at'],
  email_verifications: ['token_hash', 'user_id', 'email', 'expires_at', 'used_at', 'created_at'],
  email_outbox: ['id', 'to_email', 'subject', 'kind', 'provider', 'status', 'error', 'created_at'],
}

const args = process.argv.slice(2)
const hasFlag = (flag) => args.includes(flag) || args.includes(flag.replace(/^--/, ''))
const command = args.find((arg) => !arg.startsWith('-'))

if (hasFlag('--help') || hasFlag('-h')) {
  console.log('Uso: node scripts/neon-db.mjs [init|migrate|verify] [--verify] [--import-avatars]')
  process.exit(0)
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
    'Sem ligação à Neon: defina NEON_DATABASE_URL/DATABASE_URL ou gere `.env.local` com `neon init`.',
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

function printCounts(title, counts) {
  console.log(`\n${title}`)
  for (const table of TABLES) {
    const value = counts[table]
    console.log(`  ${table.padEnd(20)} ${value === null ? '(tabela ausente)' : value}`)
  }
}

async function existingTables(client) {
  const { rows } = await client.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`,
  )
  return new Set(rows.map((row) => row.table_name))
}

async function pgCounts(client) {
  const tables = await existingTables(client)
  const counts = {}
  for (const table of TABLES) {
    if (!tables.has(table)) {
      counts[table] = null
      continue
    }
    const { rows } = await client.query(`SELECT COUNT(*)::int AS c FROM ${table}`)
    counts[table] = rows[0].c
  }
  return counts
}

async function applySchema(client) {
  const schemaPath = join(repoRoot, 'neon', 'schema.sql')
  const sql = readFileSync(schemaPath, 'utf8')
  await client.query('BEGIN')
  try {
    await client.query(sql)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  }
  console.log(`Esquema aplicado a partir de neon/schema.sql (${TABLES.length} tabelas).`)
}

function detectImageKind(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' }
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: 'image/png', ext: 'png' }
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' }
  }
  return null
}

// Importa fotos de perfil legadas guardadas em disco (`apps/api/data/uploads/avatars`)
// para `user_avatars`. Só actua sobre contas cujo `avatar_url` ainda aponta para
// um ficheiro local e que ainda não tenham imagem na base de dados.
async function importLegacyAvatars(client) {
  const avatarsDir = join(repoRoot, 'apps', 'api', 'data', 'uploads', 'avatars')
  const { rows: users } = await client.query(
    `SELECT u.id, u.avatar_url AS "avatarUrl"
     FROM users u
     WHERE u.avatar_url IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM user_avatars a WHERE a.user_id = u.id)`,
  )
  let imported = 0
  let skipped = 0
  for (const user of users) {
    let pathname
    try {
      pathname = new URL(user.avatarUrl, 'http://local').pathname
    } catch {
      skipped += 1
      continue
    }
    if (!pathname.startsWith('/uploads/avatars/')) {
      skipped += 1
      continue
    }
    const filename = pathname.slice('/uploads/avatars/'.length)
    if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
      skipped += 1
      continue
    }
    const filePath = join(avatarsDir, filename)
    if (!existsSync(filePath)) {
      skipped += 1
      continue
    }
    const buffer = readFileSync(filePath)
    const kind = detectImageKind(buffer)
    if (!kind) {
      skipped += 1
      continue
    }
    const sha256 = createHash('sha256').update(buffer).digest('hex')
    const version = new Date().toISOString()
    const avatarUrl = `/uploads/avatars/${encodeURIComponent(user.id)}?v=${encodeURIComponent(version)}`
    await client.query(
      `INSERT INTO user_avatars (user_id, mime_type, data, size_bytes, sha256, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [user.id, kind.mime, buffer, buffer.length, sha256, version],
    )
    await client.query('UPDATE users SET avatar_url = $1 WHERE id = $2', [avatarUrl, user.id])
    imported += 1
  }
  console.log(
    `Fotos legadas importadas para a base de dados: ${imported}${skipped ? ` (${skipped} ignoradas/sem ficheiro)` : ''}.`,
  )
  return imported
}

async function verify(client) {
  const { rows: meta } = await client.query(
    "SELECT current_database() AS db, current_setting('server_version') AS version",
  )
  console.log(`\nLigação OK: ${targetLabel} (PostgreSQL ${meta[0].version.split(' ')[0]}, base ${meta[0].db}).`)

  let ok = true
  const tables = await existingTables(client)
  const counts = await pgCounts(client)
  printCounts('Contagens na Neon:', counts)

  const missingTables = TABLES.filter((table) => !tables.has(table))
  if (missingTables.length > 0) {
    ok = false
    console.error(`  TABELAS AUSENTES: ${missingTables.join(', ')}`)
  }

  const { rows: columnRows } = await client.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()`,
  )
  const columns = new Map()
  for (const row of columnRows) {
    if (!columns.has(row.table_name)) columns.set(row.table_name, new Set())
    columns.get(row.table_name).add(row.column_name)
  }
  for (const [table, expected] of Object.entries(REQUIRED_COLUMNS)) {
    if (!tables.has(table)) continue
    const present = columns.get(table) ?? new Set()
    const missing = expected.filter((column) => !present.has(column))
    if (missing.length > 0) {
      ok = false
      console.error(`  COLUNAS AUSENTES em ${table}: ${missing.join(', ')}`)
    }
  }

  if (missingTables.length === 0) {
    const { rows: integrity } = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE role = 'superadmin' AND institution_id IS NULL) AS superadmins,
        (SELECT COUNT(*)::int FROM institutions WHERE license_status = 'active') AS licensed_institutions,
        (SELECT COUNT(*)::int FROM pg_constraint WHERE contype = 'f' AND connamespace = current_schema()::regnamespace) AS foreign_keys,
        (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE') AS tables,
        (SELECT COUNT(*)::int FROM pg_indexes WHERE schemaname = current_schema()) AS indexes,
        (SELECT COUNT(*)::int FROM users WHERE email_verified_at IS NULL) AS unverified_users,
        (SELECT COUNT(*)::int FROM user_avatars) AS avatars,
        (SELECT COUNT(*)::int FROM users u WHERE u.avatar_url IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM user_avatars a WHERE a.user_id = u.id)) AS legacy_avatars,
        (SELECT COUNT(*)::int FROM email_outbox WHERE status = 'failed') AS failed_emails
    `)
    const info = integrity[0]
    console.log(
      `Integridade: ${info.tables} tabelas, ${info.indexes} índices, ${info.foreign_keys} chaves estrangeiras, ` +
        `${info.superadmins} superadmin global, ${info.licensed_institutions} instituições licenciadas.`,
    )
    console.log(
      `Dados sensíveis: ${info.avatars} fotos na base, ${info.legacy_avatars} avatar(es) legado(s) fora da base, ` +
        `${info.unverified_users} conta(s) por verificar, ${info.failed_emails} e-mail(s) falhado(s).`,
    )
    if (info.legacy_avatars > 0) {
      console.warn(
        '  Aviso: existem fotos de perfil legadas em disco; use --import-avatars para as guardar na base.',
      )
    }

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
    const verifyOnly = hasFlag('--verify') || command === 'verify'
    if (!verifyOnly) {
      await applySchema(client)
      if (hasFlag('--import-avatars')) {
        await importLegacyAvatars(client)
      }
    } else if (hasFlag('--import-avatars')) {
      await importLegacyAvatars(client)
    }
    const ok = await verify(client)
    if (!ok) process.exitCode = 1
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error('Falha ao preparar a base de dados Neon:', error.message)
  process.exit(1)
})
