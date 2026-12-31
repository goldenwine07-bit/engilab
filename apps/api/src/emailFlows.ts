import type { InvitationRole } from '@engilab/shared'
import { newId, nowIso, run, type Db } from './db.js'
import { generateOpaqueToken, hashToken } from './security.js'
import {
  absoluteUrl,
  buildInvitationMessage,
  buildPasswordResetMessage,
  buildVerificationMessage,
  deliverMail,
  type MailSendResult,
  type Mailer,
} from './mailer.js'

export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000

export async function issueEmailVerification(
  db: Db,
  mailer: Mailer,
  appUrl: string,
  user: { id: string; email: string; name: string },
): Promise<{ token: string; url: string; delivery: MailSendResult }> {
  const token = generateOpaqueToken()
  const createdAt = nowIso()
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS).toISOString()
  await run(
    db,
    'UPDATE email_verifications SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
    createdAt,
    user.id,
  )
  await run(
    db,
    `INSERT INTO email_verifications (token_hash, user_id, email, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, NULL, ?)`,
    hashToken(token),
    user.id,
    user.email,
    expiresAt,
    createdAt,
  )
  const url = absoluteUrl(appUrl, `/confirmar-email?token=${encodeURIComponent(token)}`)
  const delivery = await deliverMail(db, mailer, buildVerificationMessage(user.email, user.name, url))
  return { token, url, delivery }
}

export async function sendInvitationEmail(
  db: Db,
  mailer: Mailer,
  appUrl: string,
  invitation: {
    email: string
    name: string
    role: InvitationRole
    className?: string | null
  },
  institutionName: string,
): Promise<MailSendResult> {
  const message = buildInvitationMessage(invitation.email, invitation.name, {
    role: invitation.role,
    institutionName,
    className: invitation.className,
    registerUrl: absoluteUrl(appUrl, '/registo'),
    appUrl,
  })
  return deliverMail(db, mailer, message)
}

export async function sendPasswordResetEmail(
  db: Db,
  mailer: Mailer,
  appUrl: string,
  user: { email: string; name: string },
  token: string,
): Promise<MailSendResult> {
  const url = absoluteUrl(appUrl, `/redefinir-password?token=${encodeURIComponent(token)}`)
  return deliverMail(db, mailer, buildPasswordResetMessage(user.email, user.name, url))
}

export async function recordOutboxOnly(
  db: Db,
  entry: {
    to: string
    subject: string
    kind: string
    provider: string
    status: 'sent' | 'logged' | 'failed'
    error?: string | null
  },
): Promise<void> {
  await run(
    db,
    `INSERT INTO email_outbox (id, to_email, subject, kind, provider, status, error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    entry.to,
    entry.subject,
    entry.kind,
    entry.provider,
    entry.status,
    entry.error ?? null,
    nowIso(),
  )
}
