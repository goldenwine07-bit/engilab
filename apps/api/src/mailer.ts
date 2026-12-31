import nodemailer from 'nodemailer'
import type { InvitationRole } from '@engilab/shared'
import type { MailSettings } from './config.js'
import { newId, nowIso, run, type Db } from './db.js'

export type MailKind = 'email_verification' | 'password_reset' | 'invitation'

export interface MailMessage {
  to: string
  subject: string
  html: string
  text: string
  kind: MailKind
}

export interface MailSendResult {
  provider: 'resend' | 'smtp' | 'console'
  status: 'sent' | 'logged' | 'failed'
  error?: string
}

export interface Mailer {
  provider: 'resend' | 'smtp' | 'console'
  send(message: MailMessage): Promise<MailSendResult>
}

/** Contexto de envio de e-mail disponibilizado às rotas que emitem convites/confirmações. */
export interface MailContext {
  mailer: Mailer
  appUrl: string
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function absoluteUrl(appUrl: string, path: string): string {
  const base = appUrl.replace(/\/+$/, '')
  const suffix = path.startsWith('/') ? path : `/${path}`
  return `${base}${suffix}`
}

function emailLayout(title: string, paragraphs: string[], action?: { label: string; url: string }): string {
  const body = paragraphs.map((paragraph) => `<p style="margin:0 0 14px;line-height:1.6">${paragraph}</p>`).join('')
  const button = action
    ? `<p style="margin:22px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${escapeHtml(action.label)}</a></p>
       <p style="margin:0 0 14px;font-size:13px;color:#64748b">Se o botão não funcionar, copie e cole este endereço no navegador:<br><span style="word-break:break-all">${escapeHtml(action.url)}</span></p>`
    : ''
  return `<!doctype html><html lang="pt"><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px">
      <p style="margin:0 0 18px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#059669">EngiLab</p>
      <h1 style="margin:0 0 18px;font-size:22px;line-height:1.3">${escapeHtml(title)}</h1>
      ${body}
      ${button}
      <p style="margin:22px 0 0;font-size:12px;color:#94a3b8">Laboratório Virtual Multidisciplinar de Engenharia</p>
    </div>
  </body></html>`
}

export function buildVerificationMessage(to: string, name: string, url: string): MailMessage {
  const subject = 'Confirme o seu endereço de e-mail — EngiLab'
  const paragraphs = [
    `Olá, ${escapeHtml(name)}.`,
    'A sua conta no EngiLab foi criada. Para activar o acesso, confirme o seu endereço de e-mail através do botão abaixo.',
    'O link é válido durante 24 horas. Se não criou esta conta, pode ignorar esta mensagem.',
  ]
  return {
    to,
    subject,
    kind: 'email_verification',
    html: emailLayout('Confirme o seu e-mail', paragraphs, { label: 'Confirmar e-mail', url }),
    text: `Olá, ${name}.\n\nConfirme o seu endereço de e-mail para activar a conta no EngiLab:\n${url}\n\nO link é válido durante 24 horas. Se não criou esta conta, ignore esta mensagem.`,
  }
}

export function buildPasswordResetMessage(to: string, name: string, url: string): MailMessage {
  const subject = 'Redefinir palavra-passe — EngiLab'
  const paragraphs = [
    `Olá, ${escapeHtml(name)}.`,
    'Recebemos um pedido para redefinir a palavra-passe da sua conta EngiLab.',
    'O link é válido durante 1 hora e só pode ser utilizado uma vez. Se não pediu esta alteração, ignore esta mensagem.',
  ]
  return {
    to,
    subject,
    kind: 'password_reset',
    html: emailLayout('Redefinir palavra-passe', paragraphs, { label: 'Redefinir palavra-passe', url }),
    text: `Olá, ${name}.\n\nRecebemos um pedido para redefinir a palavra-passe da sua conta EngiLab.\n${url}\n\nO link é válido durante 1 hora e só pode ser utilizado uma vez.`,
  }
}

const ROLE_EMAIL_TEXT: Record<InvitationRole, string> = {
  admin: 'director institucional',
  teacher: 'professor',
  student: 'estudante',
}

export function buildInvitationMessage(
  to: string,
  name: string,
  options: { role: InvitationRole; institutionName: string; className?: string | null; registerUrl: string; appUrl: string },
): MailMessage {
  const roleText = ROLE_EMAIL_TEXT[options.role]
  const classText = options.className ? ` na turma ${options.className}` : ''
  const subject = `Convite para o EngiLab — ${options.institutionName}`
  const paragraphs = [
    `Olá, ${escapeHtml(name)}.`,
    `Foi adicionado(a) como ${escapeHtml(roleText)}${escapeHtml(classText)} em <strong>${escapeHtml(options.institutionName)}</strong> no EngiLab.`,
    `Para criar a sua conta, aceda ao registo e utilize exactamente este endereço de e-mail (${escapeHtml(to)}).`,
    'Depois do registo receberá um e-mail de confirmação para activar o acesso.',
  ]
  return {
    to,
    subject,
    kind: 'invitation',
    html: emailLayout(`Convite para ${options.institutionName}`, paragraphs, {
      label: 'Criar conta com convite',
      url: options.registerUrl,
    }),
    text: `Olá, ${name}.\n\nFoi adicionado(a) como ${roleText}${classText} em ${options.institutionName} no EngiLab.\n\nCrie a sua conta em ${options.registerUrl} utilizando exactamente o e-mail ${to}.\nDepois do registo receberá um e-mail de confirmação para activar o acesso.`,
  }
}

function createConsoleMailer(quiet: boolean): Mailer {
  return {
    provider: 'console',
    async send(message) {
      if (!quiet) {
        console.info(`[email:console] Para: ${message.to} | Assunto: ${message.subject}\n${message.text}`)
      }
      return { provider: 'console', status: 'logged' }
    },
  }
}

function createResendMailer(apiKey: string, from: string): Mailer {
  return {
    provider: 'resend',
    async send(message) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
          }),
        })
        if (!response.ok) {
          const detail = (await response.text()).slice(0, 500)
          return {
            provider: 'resend',
            status: 'failed',
            error: `Resend respondeu ${response.status}${detail ? `: ${detail}` : ''}`,
          }
        }
        return { provider: 'resend', status: 'sent' }
      } catch (error) {
        return {
          provider: 'resend',
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
        }
      }
    },
  }
}

function createSmtpMailer(settings: MailSettings): Mailer {
  const transporter = nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    ...(settings.smtpUser
      ? { auth: { user: settings.smtpUser, pass: settings.smtpPass ?? '' } }
      : {}),
  })
  return {
    provider: 'smtp',
    async send(message) {
      try {
        await transporter.sendMail({
          from: settings.from,
          to: message.to,
          subject: message.subject,
          html: message.html,
          text: message.text,
        })
        return { provider: 'smtp', status: 'sent' }
      } catch (error) {
        return {
          provider: 'smtp',
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
        }
      }
    },
  }
}

export function createMailer(
  settings: MailSettings,
  options: { quiet?: boolean } = {},
): Mailer {
  const quiet = options.quiet ?? process.env.NODE_ENV === 'test'
  let transport = settings.transport
  if (transport === 'auto') {
    transport = settings.resendApiKey ? 'resend' : settings.smtpHost ? 'smtp' : 'console'
  }
  if (transport === 'resend') {
    if (!settings.resendApiKey) {
      if (!quiet) console.warn('[email] RESEND_API_KEY ausente; a usar o transporte de consola.')
      return createConsoleMailer(quiet)
    }
    return createResendMailer(settings.resendApiKey, settings.from)
  }
  if (transport === 'smtp') {
    if (!settings.smtpHost) {
      if (!quiet) console.warn('[email] SMTP_HOST ausente; a usar o transporte de consola.')
      return createConsoleMailer(quiet)
    }
    return createSmtpMailer(settings)
  }
  return createConsoleMailer(quiet)
}

/** Regista o envio no outbox (sem guardar o corpo/token) e devolve o resultado do transporte. */
export async function deliverMail(db: Db, mailer: Mailer, message: MailMessage): Promise<MailSendResult> {
  const result = await mailer.send(message)
  try {
    await run(
      db,
      `INSERT INTO email_outbox (id, to_email, subject, kind, provider, status, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      message.to,
      message.subject,
      message.kind,
      result.provider,
      result.status,
      result.error ? result.error.slice(0, 1000) : null,
      nowIso(),
    )
  } catch (error) {
    console.error('[email] não foi possível registar o envio no outbox:', error instanceof Error ? error.message : error)
  }
  return result
}
