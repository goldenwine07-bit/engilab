import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** directoria do pacote apps/api (independente de ser executado a partir de src/ ou dist/). */
const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const repoRoot = resolve(apiDir, '..', '..')

/** Carrega variáveis de um ficheiro .env sem sobrepor variáveis já definidas no ambiente. */
function loadEnvFile(path: string): void {
  if (!existsSync(path)) return
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    const key = match[1] as string
    if (process.env[key] !== undefined) continue
    let value = (match[2] ?? '').trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    process.env[key] = value
  }
}

// `.env.local` (credenciais Neon geradas por `neon init`) tem prioridade sobre `.env`.
loadEnvFile(join(repoRoot, '.env.local'))
loadEnvFile(join(repoRoot, '.env'))

export type MailTransportName = 'auto' | 'resend' | 'smtp' | 'console'

export interface MailSettings {
  transport: MailTransportName
  from: string
  resendApiKey?: string
  smtpHost?: string
  smtpPort: number
  smtpSecure: boolean
  smtpUser?: string
  smtpPass?: string
}

export interface AppConfig {
  port: number
  host: string
  jwtSecret: string
  databaseUrl: string
  appUrl: string
  webDist: string
  nodeEnv: string
  exposeResetTokens: boolean
  seedOnStart: boolean
  corsOrigin?: string
  mail: MailSettings
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback
  return ['1', 'true', 'yes', 'sim', 'on'].includes(value.toLowerCase())
}

function parseTransport(value: string | undefined): MailTransportName {
  const normalized = (value ?? '').trim().toLowerCase()
  if (normalized === 'resend' || normalized === 'smtp' || normalized === 'console') return normalized
  return 'auto'
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const rawWebDist = env.WEB_DIST?.trim()
  const webDist = rawWebDist
    ? isAbsolute(rawWebDist)
      ? rawWebDist
      : resolve(repoRoot, rawWebDist)
    : join(repoRoot, 'apps', 'web', 'dist')
  const smtpPort = Number(env.SMTP_PORT ?? 587) || 587

  return {
    port: Number(env.PORT ?? 3333),
    host: env.HOST ?? '0.0.0.0',
    jwtSecret: env.JWT_SECRET?.trim() || 'engilab-dev-secret-altere-em-producao',
    databaseUrl: env.DATABASE_URL?.trim() || env.NEON_DATABASE_URL?.trim() || '',
    appUrl: (env.APP_URL?.trim() || 'http://localhost:5173').replace(/\/+$/, ''),
    webDist,
    nodeEnv,
    exposeResetTokens: parseBoolean(env.EXPOSE_RESET_TOKENS, nodeEnv !== 'production'),
    seedOnStart: parseBoolean(env.SEED_ON_START, true),
    corsOrigin: env.CORS_ORIGIN?.trim() || undefined,
    mail: {
      transport: parseTransport(env.MAIL_TRANSPORT),
      from: env.MAIL_FROM?.trim() || 'EngiLab <no-reply@engilab.app>',
      resendApiKey: env.RESEND_API_KEY?.trim() || undefined,
      smtpHost: env.SMTP_HOST?.trim() || undefined,
      smtpPort,
      smtpSecure: parseBoolean(env.SMTP_SECURE, smtpPort === 465),
      smtpUser: env.SMTP_USER?.trim() || undefined,
      smtpPass: env.SMTP_PASS || undefined,
    },
  }
}
