import type { Db } from './db.js'
import { all, get, logAudit, newId, nowIso, run } from './db.js'
import { badRequest, conflict, forbidden, notFound } from './http.js'
import type { Invitation, InvitationRole, InvitationStatus } from '@engilab/shared'

// ───────────────────────── Licenças institucionais ─────────────────────────

export interface InstitutionLicenseRow {
  id: string
  name: string
  status: 'active' | 'suspended'
  licenseStatus: 'active' | 'inactive'
  licensedUntil: string | null
}

/** Data de hoje (UTC) no formato YYYY-MM-DD, comparável com `licensed_until`. */
export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Licença válida = estado `active` e sem validade ou com validade a partir de hoje. */
export function computeLicenseActive(licenseStatus: string, licensedUntil: string | null): boolean {
  if (licenseStatus !== 'active') return false
  if (!licensedUntil) return true
  return licensedUntil.slice(0, 10) >= todayIsoDate()
}

export async function getInstitutionName(db: Db, institutionId: string): Promise<string> {
  const row = await get<{ name: string }>(db, 'SELECT name FROM institutions WHERE id = ?', institutionId)
  return row?.name ?? 'Instituição'
}

export async function getInstitutionLicenseRow(
  db: Db,
  institutionId: string,
): Promise<InstitutionLicenseRow | undefined> {
  return get<InstitutionLicenseRow>(
    db,
    `SELECT id, name, status, license_status AS "licenseStatus", licensed_until AS "licensedUntil"
     FROM institutions WHERE id = ?`,
    institutionId,
  )
}

/** Garante que a instituição está activa e licenciada (condição necessária para criar contas/convites). */
export async function assertInstitutionLicensed(db: Db, institutionId: string): Promise<InstitutionLicenseRow> {
  const institution = await getInstitutionLicenseRow(db, institutionId)
  if (!institution) throw notFound('Instituição não encontrada.')
  if (institution.status !== 'active') {
    throw forbidden('A instituição encontra-se suspensa.')
  }
  if (!computeLicenseActive(institution.licenseStatus, institution.licensedUntil)) {
    throw forbidden(
      'A instituição não tem uma licença activa. O superadministrador da plataforma tem de disponibilizar uma licença antes de serem criadas contas.',
    )
  }
  return institution
}

// ───────────────────────── Convites / pré-registo ─────────────────────────

export interface InvitationRow {
  id: string
  institutionId: string
  classId: string | null
  className: string | null
  email: string
  name: string
  role: InvitationRole
  status: InvitationStatus
  invitedBy: string | null
  invitedByName: string | null
  createdAt: string
  acceptedAt: string | null
  revokedAt: string | null
}

const INVITATION_SELECT = `
  SELECT inv.id, inv.institution_id AS "institutionId", inv.class_id AS "classId", c.name AS "className",
         inv.email, inv.name, inv.role, inv.status, inv.invited_by AS "invitedBy", u.name AS "invitedByName",
         inv.created_at AS "createdAt", inv.accepted_at AS "acceptedAt", inv.revoked_at AS "revokedAt"
  FROM invitations inv
  LEFT JOIN classes c ON c.id = inv.class_id
  LEFT JOIN users u ON u.id = inv.invited_by
`

function mapInvitation(row: InvitationRow): Invitation {
  return { ...row }
}

export async function getInvitationById(db: Db, id: string): Promise<Invitation | null> {
  const row = await get<InvitationRow>(db, `${INVITATION_SELECT} WHERE inv.id = ?`, id)
  return row ? mapInvitation(row) : null
}

export async function findPendingInvitationByEmail(db: Db, email: string): Promise<InvitationRow | undefined> {
  return get<InvitationRow>(db, `${INVITATION_SELECT} WHERE inv.email = ? AND inv.status = 'pending'`, email)
}

export async function listPendingInvitationsForInstitution(db: Db, institutionId: string): Promise<Invitation[]> {
  const rows = await all<InvitationRow>(
    db,
    `${INVITATION_SELECT} WHERE inv.institution_id = ? AND inv.status = 'pending' ORDER BY inv.created_at DESC`,
    institutionId,
  )
  return rows.map(mapInvitation)
}

export async function listPendingInvitationsForClass(db: Db, classId: string): Promise<Invitation[]> {
  const rows = await all<InvitationRow>(
    db,
    `${INVITATION_SELECT} WHERE inv.class_id = ? AND inv.status = 'pending' ORDER BY inv.created_at ASC`,
    classId,
  )
  return rows.map(mapInvitation)
}

/**
 * Cria um convite (pré-registo). A conta só passa a existir quando o convidado concluir
 * o registo em `/registo` com o mesmo e-mail. Exige licença institucional activa.
 */
export async function createInvitation(
  db: Db,
  entry: {
    institutionId: string
    classId: string | null
    email: string
    name: string
    role: InvitationRole
    invitedBy: string
    auditAction?: string
  },
): Promise<Invitation> {
  await assertInstitutionLicensed(db, entry.institutionId)
  const existingUser = await get<{ id: string }>(db, 'SELECT id FROM users WHERE email = ?', entry.email)
  if (existingUser) throw conflict('Já existe uma conta registada com este e-mail.')
  const pending = await get<{ id: string }>(
    db,
    "SELECT id FROM invitations WHERE email = ? AND status = 'pending'",
    entry.email,
  )
  if (pending) {
    throw conflict(
      'Já existe um convite pendente para este e-mail. O convidado deve concluir o registo antes de ser adicionado novamente.',
    )
  }
  const id = newId()
  const createdAt = nowIso()
  await run(
    db,
    `INSERT INTO invitations (id, institution_id, class_id, email, name, role, status, invited_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    id,
    entry.institutionId,
    entry.classId,
    entry.email,
    entry.name,
    entry.role,
    entry.invitedBy,
    createdAt,
  )
  await logAudit(db, {
    institutionId: entry.institutionId,
    actorId: entry.invitedBy,
    action: entry.auditAction ?? 'invitation.create',
    entity: 'invitation',
    entityId: id,
    details: { email: entry.email, role: entry.role, classId: entry.classId },
  })
  const created = await getInvitationById(db, id)
  if (!created) throw notFound('Convite não encontrado.')
  return created
}

export async function revokeInvitation(db: Db, invitation: Invitation, actorId: string): Promise<void> {
  if (invitation.status !== 'pending') throw badRequest('Apenas convites pendentes podem ser revogados.')
  await run(db, "UPDATE invitations SET status = 'revoked', revoked_at = ? WHERE id = ?", nowIso(), invitation.id)
  await logAudit(db, {
    institutionId: invitation.institutionId,
    actorId,
    action: 'invitation.revoke',
    entity: 'invitation',
    entityId: invitation.id,
    details: { email: invitation.email, role: invitation.role, classId: invitation.classId },
  })
}
