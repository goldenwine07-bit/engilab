import { createHash } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { get, nowIso, run, transaction, type Db } from './db.js'
import { notFound } from './http.js'

/** Tamanho máximo aceite para uma foto de perfil (2 MB). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024

export const AVATAR_URL_PREFIX = '/uploads/avatars/'

export interface AvatarImageKind {
  ext: 'jpg' | 'png' | 'webp'
  mime: 'image/jpeg' | 'image/png' | 'image/webp'
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Identifica o formato real da imagem pelos primeiros bytes (não confia no nome/MIME enviado). */
export function detectAvatarImage(buffer: Buffer): AvatarImageKind | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' }
  }
  if (buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return { ext: 'png', mime: 'image/png' }
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' }
  }
  return null
}

export function avatarUrlFor(userId: string, version: string): string {
  return `${AVATAR_URL_PREFIX}${encodeURIComponent(userId)}?v=${encodeURIComponent(version)}`
}

/**
 * Guarda (ou substitui) a foto de perfil na tabela `user_avatars` e actualiza
 * `users.avatar_url` com um URL versionado. A versão nunca se repete para o
 * mesmo utilizador, garantindo que URLs antigos deixam de ser válidos.
 */
export async function saveAvatar(
  db: Db,
  userId: string,
  kind: AvatarImageKind,
  buffer: Buffer,
): Promise<string> {
  const previous = await get<{ updatedAt: string }>(
    db,
    'SELECT updated_at AS "updatedAt" FROM user_avatars WHERE user_id = ?',
    userId,
  )
  let version = nowIso()
  while (previous?.updatedAt === version) {
    version = new Date(Date.parse(version) + 1).toISOString()
  }
  const sha256 = createHash('sha256').update(buffer).digest('hex')
  const avatarUrl = avatarUrlFor(userId, version)
  await transaction(db, async () => {
    await run(
      db,
      `INSERT INTO user_avatars (user_id, mime_type, data, size_bytes, sha256, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         mime_type = EXCLUDED.mime_type,
         data = EXCLUDED.data,
         size_bytes = EXCLUDED.size_bytes,
         sha256 = EXCLUDED.sha256,
         updated_at = EXCLUDED.updated_at`,
      userId,
      kind.mime,
      buffer,
      buffer.length,
      sha256,
      version,
    )
    await run(db, 'UPDATE users SET avatar_url = ? WHERE id = ?', avatarUrl, userId)
  })
  return avatarUrl
}

/** Remove a foto de perfil da base de dados e limpa o URL no utilizador. */
export async function removeAvatar(db: Db, userId: string): Promise<void> {
  await transaction(db, async () => {
    await run(db, 'DELETE FROM user_avatars WHERE user_id = ?', userId)
    await run(db, 'UPDATE users SET avatar_url = NULL WHERE id = ?', userId)
  })
}

/** Rota pública (sem sessão) que serve as imagens de perfil guardadas na base de dados. */
export function registerAvatarFileRoute(app: FastifyInstance, db: Db): void {
  app.get('/uploads/avatars/:userId', async (request, reply) => {
    const params = request.params as { userId?: unknown }
    const userId = typeof params.userId === 'string' ? params.userId : ''
    if (!userId || userId.length > 160) throw notFound('Imagem não encontrada.')
    const query = request.query as { v?: unknown }
    const requestedVersion = typeof query.v === 'string' ? query.v : null
    const row = await get<{
      mimeType: string
      data: Buffer
      sha256: string
      updatedAt: string
    }>(
      db,
      `SELECT mime_type AS "mimeType", data, sha256, updated_at AS "updatedAt"
       FROM user_avatars WHERE user_id = ?`,
      userId,
    )
    if (!row) throw notFound('Imagem não encontrada.')
    if (requestedVersion && requestedVersion !== row.updatedAt) {
      throw notFound('Imagem não encontrada.')
    }
    return reply
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      .header('ETag', `"${row.sha256}"`)
      .type(row.mimeType)
      .send(row.data)
  })
}
