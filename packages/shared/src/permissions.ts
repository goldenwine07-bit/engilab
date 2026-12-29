import type { ActivityStatus, InvitationRole, InvitationStatus, LicenseStatus, MaterialType, Plan, Role, SubmissionStatus } from './types.js'

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: 'Superadministrador',
  admin: 'Director institucional',
  teacher: 'Professor',
  student: 'Estudante',
}

export const ROLE_SHORT_LABELS: Record<Role, string> = {
  superadmin: 'Superadmin',
  admin: 'Director',
  teacher: 'Professor',
  student: 'Estudante',
}

export const PLAN_LABELS: Record<Plan, string> = {
  free: 'Gratuito',
  premium: 'Premium',
  institutional: 'Institucional',
}

export const LICENSE_STATUS_LABELS: Record<LicenseStatus, string> = {
  active: 'Licença activa',
  inactive: 'Sem licença',
}

export const INVITATION_ROLE_LABELS: Record<InvitationRole, string> = {
  admin: 'Director institucional',
  teacher: 'Professor',
  student: 'Estudante',
}

export const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
  pending: 'Aguarda registo',
  accepted: 'Aceite',
  revoked: 'Revogado',
}

export const MATERIAL_TYPE_LABELS: Record<MaterialType, string> = {
  article: 'Artigo',
  video: 'Vídeo',
  pdf: 'Documento PDF',
  sheet: 'Ficha de exercícios',
  reference: 'Referência',
  slides: 'Apresentação',
}

export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicada',
  closed: 'Encerrada',
}

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  submitted: 'Submetida',
  graded: 'Avaliada',
  returned: 'Devolvida para revisão',
}

export function isStaff(role: Role | undefined | null): boolean {
  return role === 'teacher' || role === 'admin'
}

export function isAdmin(role: Role | undefined | null): boolean {
  return role === 'admin'
}

export function isSuperadmin(role: Role | undefined | null): boolean {
  return role === 'superadmin'
}

export function canCreateClass(role: Role | undefined | null): boolean {
  return role === 'teacher' || role === 'admin'
}

export function canManageMaterials(role: Role | undefined | null): boolean {
  return role === 'teacher' || role === 'admin'
}

export function canManageActivities(role: Role | undefined | null): boolean {
  return role === 'teacher' || role === 'admin'
}

export function canViewReports(role: Role | undefined | null): boolean {
  return role === 'teacher' || role === 'admin'
}

export function canManageUsers(role: Role | undefined | null): boolean {
  return role === 'admin'
}
