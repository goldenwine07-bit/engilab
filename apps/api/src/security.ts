import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

/** Gera o hash de uma palavra-passe com scrypt e sal aleatório. Formato: scrypt$sal$hash. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(password, salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

/** Compara uma palavra-passe em texto simples com o hash armazenado, em tempo constante. */
export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const salt = parts[1] as string
  const hash = parts[2] as string
  const derived = scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  if (derived.length !== expected.length) return false
  return timingSafeEqual(derived, expected)
}

/** Gera um token aleatório opaco (usado na recuperação de palavra-passe). */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString('hex')
}

/** Calcula o hash SHA-256 de um token para armazenamento seguro na base de dados. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
