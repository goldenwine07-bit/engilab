import { existsSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** directoria do pacote apps/api (independente de ser executado a partir de src/ ou dist/). */
const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const repoRoot = resolve(apiDir, '..', '..')

/** Carrega variáveis de um ficheiro .env na raiz do projecto, se existir. */
function loadDotEnv(): void {
  const envPath = join(repoRoot, '.env')
  if (!existsSync(envPath)) return
  const loader = (process as unknown as { loadEnvFile?: (path: string) => void }).loadEnvFile
  if (typeof loader === 'function') {
    try {
      loader.call(process, envPath)
    } catch {
      // Ficheiro .env inválido ou ilegível: ignorar e usar variáveis de ambiente existentes.
    }
  }
}

loadDotEnv()

export interface AppConfig {
  port: number
  host: string
  jwtSecret: string
  dbPath: string
  uploadsDir: string
  webDist: string
  nodeEnv: string
  exposeResetTokens: boolean
  seedOnStart: boolean
  corsOrigin?: string
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback
  return ['1', 'true', 'yes', 'sim', 'on'].includes(value.toLowerCase())
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const rawDbPath = env.DB_PATH?.trim()
  const dbPath = rawDbPath
    ? isAbsolute(rawDbPath)
      ? rawDbPath
      : resolve(repoRoot, rawDbPath)
    : join(apiDir, 'data', 'engilab.db')
  const rawWebDist = env.WEB_DIST?.trim()
  const webDist = rawWebDist
    ? isAbsolute(rawWebDist)
      ? rawWebDist
      : resolve(repoRoot, rawWebDist)
    : join(repoRoot, 'apps', 'web', 'dist')
  const rawUploadsDir = env.UPLOADS_DIR?.trim()
  const uploadsDir = rawUploadsDir
    ? isAbsolute(rawUploadsDir)
      ? rawUploadsDir
      : resolve(repoRoot, rawUploadsDir)
    : join(apiDir, 'data', 'uploads')

  return {
    port: Number(env.PORT ?? 3333),
    host: env.HOST ?? '0.0.0.0',
    jwtSecret: env.JWT_SECRET?.trim() || 'engilab-dev-secret-altere-em-producao',
    dbPath,
    uploadsDir,
    webDist,
    nodeEnv,
    exposeResetTokens: parseBoolean(env.EXPOSE_RESET_TOKENS, nodeEnv !== 'production'),
    seedOnStart: parseBoolean(env.SEED_ON_START, true),
    corsOrigin: env.CORS_ORIGIN?.trim() || undefined,
  }
}
