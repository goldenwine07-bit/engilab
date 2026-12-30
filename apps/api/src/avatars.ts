import { createReadStream, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { newId } from './db.js'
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

const AVATAR_FILENAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i

const MIME_BY_EXT: Record<string, AvatarImageKind['mime']> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

export function avatarsDirectory(uploadsDir: string): string {
  return join(uploadsDir, 'avatars')
}

/** Guarda a imagem com um nome único e devolve o URL público correspondente. */
export function saveAvatarFile(uploadsDir: string, kind: AvatarImageKind, buffer: Buffer): string {
  const directory = avatarsDirectory(uploadsDir)
  mkdirSync(directory, { recursive: true })
  const filename = `${newId()}.${kind.ext}`
  writeFileSync(join(directory, filename), buffer)
  return `${AVATAR_URL_PREFIX}${filename}`
}

/** Resolve o caminho em disco de um URL de foto de perfil, ignorando valores inválidos. */
function avatarPathFromUrl(uploadsDir: string, avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl || !avatarUrl.startsWith(AVATAR_URL_PREFIX)) return null
  const filename = avatarUrl.slice(AVATAR_URL_PREFIX.length)
  if (!AVATAR_FILENAME_PATTERN.test(filename)) return null
  return join(avatarsDirectory(uploadsDir), filename)
}

/** Remove o ficheiro de uma foto antiga; falhas de disco não impedem a operação na base de dados. */
export function deleteAvatarFile(uploadsDir: string, avatarUrl: string | null | undefined): void {
  const path = avatarPathFromUrl(uploadsDir, avatarUrl)
  if (!path || !existsSync(path)) return
  try {
    unlinkSync(path)
  } catch {
    // ficheiro já removido ou inacessível: o registo na BD é a fonte de verdade
  }
}

/** Rota pública (sem sessão) para servir as imagens de perfil referenciadas por URL. */
export function registerAvatarFileRoute(app: FastifyInstance, uploadsDir: string): void {
  app.get('/uploads/avatars/:filename', async (request, reply) => {
    const params = request.params as { filename?: unknown }
    const filename = typeof params.filename === 'string' ? params.filename : ''
    if (!AVATAR_FILENAME_PATTERN.test(filename)) throw notFound('Imagem não encontrada.')
    const path = join(avatarsDirectory(uploadsDir), filename)
    if (!existsSync(path)) throw notFound('Imagem não encontrada.')
    const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase()
    return reply
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      .type(MIME_BY_EXT[ext] ?? 'application/octet-stream')
      .send(createReadStream(path))
  })
}
