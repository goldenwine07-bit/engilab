import type { AreaId, LabMetadata, ParamValues, SummaryItem } from '@engilab/simulation-core'

export type Role = 'superadmin' | 'admin' | 'teacher' | 'student'
/** Perfis existentes dentro de uma instituição (o superadministrador é global). */
export type InstitutionalRole = 'admin' | 'teacher' | 'student'
export type Plan = 'free' | 'premium' | 'institutional'
export type EntityStatus = 'active' | 'suspended'
export type LicenseStatus = 'active' | 'inactive'
export type InvitationRole = 'admin' | 'teacher' | 'student'
export type InvitationStatus = 'pending' | 'accepted' | 'revoked'

export interface PublicInstitution {
  id: string
  name: string
  slug: string
  plan: Plan
}

export interface InstitutionInfo extends PublicInstitution {
  status: EntityStatus
  /** Licença institucional concedida pelo superadministrador (controla a criação de contas e o acesso). */
  licenseStatus: LicenseStatus
  /** Data-limite da licença (YYYY-MM-DD) ou null para licença sem prazo. */
  licensedUntil: string | null
  licensedAt: string | null
  /** Verdadeiro quando licenseStatus === 'active' e a validade não expirou. */
  licenseActive: boolean
  createdAt: string
  stats?: {
    users: number
    classes: number
    projects: number
    experiments: number
  }
}

/** Convite/pré-registo criado por um director institucional (docentes) ou professor (estudantes de uma turma). */
export interface Invitation {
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

export interface AuthUser {
  id: string
  institutionId: string | null
  institution: PublicInstitution | null
  role: Role
  name: string
  email: string
  /** URL da foto de perfil (/uploads/avatars/...) ou null quando não tem foto. */
  avatarUrl: string | null
  status: EntityStatus
  createdAt: string
  lastLoginAt: string | null
}

export interface LoginResponse {
  token: string
  user: AuthUser
}

/** Resultado do envio de um e-mail (transporte usado e estado do envio). */
export interface EmailDeliveryInfo {
  provider: 'resend' | 'smtp' | 'console'
  status: 'sent' | 'logged' | 'failed'
}

/** Resposta do registo: a conta é criada mas o acesso só é activado após confirmação do e-mail. */
export interface RegisterResponse {
  message: string
  email: string
  requiresEmailVerification: boolean
  emailDelivery?: EmailDeliveryInfo
  /** Devolvido apenas em desenvolvimento/testes para permitir confirmar sem servidor de e-mail. */
  devConfirmationUrl?: string
}

export interface VerifyEmailResponse {
  message: string
  email: string
}

export interface ResendConfirmationResponse {
  message: string
  devConfirmationUrl?: string
}

export interface ChangePasswordResponse {
  message: string
  /** Novo token de sessão (as restantes sessões foram encerradas). */
  token: string
}

export interface ChangeEmailResponse {
  message: string
  email: string
  requiresEmailVerification: boolean
  emailDelivery?: EmailDeliveryInfo
  devConfirmationUrl?: string
}

export interface LogoutAllResponse {
  message: string
  token: string
}

/** Utilizador institucional visto pela superadministração da plataforma. */
export interface PlatformUser {
  id: string
  institutionId: string
  institutionName: string
  institutionSlug: string
  role: InstitutionalRole
  name: string
  email: string
  avatarUrl: string | null
  status: EntityStatus
  createdAt: string
  lastLoginAt: string | null
}

export interface ForgotPasswordResponse {
  message: string
  /** Devolvido apenas em ambiente de desenvolvimento para permitir testar o fluxo sem servidor de e-mail. */
  resetToken?: string
}

export interface Course {
  id: string
  name: string
  code: string
  createdAt: string
  classCount?: number
}

export interface ClassRoom {
  id: string
  institutionId: string
  name: string
  academicYear: string
  semester: string | null
  description: string
  courseId: string
  courseName: string
  courseCode: string
  teacherId: string
  teacherName: string
  createdAt: string
  studentCount: number
  activityCount: number
  enrolled?: boolean
}

export interface PersonSummary {
  id: string
  name: string
  email: string
  avatarUrl?: string | null
  status?: EntityStatus
}

export interface ClassStudent extends PersonSummary {
  enrolledAt: string
}

export interface ClassDetail extends ClassRoom {
  students: ClassStudent[]
  /** Convites de estudante ainda pendentes (aceites após o registo em /registo). */
  invitations: Invitation[]
  activities: Activity[]
}

/** Resposta de adição/remoção de estudantes numa turma. */
export interface ClassStudentsResponse {
  students: ClassStudent[]
  invitations: Invitation[]
}

export interface ProjectSummary {
  id: string
  institutionId: string
  ownerId: string
  ownerName: string
  title: string
  description: string
  isShared: boolean
  experimentCount: number
  createdAt: string
  updatedAt: string
}

export interface ExperimentRecord {
  id: string
  institutionId: string
  userId: string
  userName?: string
  projectId: string | null
  projectTitle?: string | null
  labId: string
  title: string
  parameters: ParamValues
  results: unknown
  summary: SummaryItem[]
  notes: string
  createdAt: string
}

export interface ProjectDetail extends ProjectSummary {
  experiments: ExperimentRecord[]
}

export type MaterialType = 'article' | 'video' | 'pdf' | 'sheet' | 'reference' | 'slides'

export interface Material {
  id: string
  institutionId: string
  authorId: string
  authorName: string
  title: string
  description: string
  type: MaterialType
  area: AreaId | 'geral'
  labId: string | null
  url: string | null
  content: string
  createdAt: string
  updatedAt: string
}

export type ActivityStatus = 'draft' | 'published' | 'closed'
export type SubmissionStatus = 'submitted' | 'graded' | 'returned'

export interface Submission {
  id: string
  activityId: string
  activityTitle?: string
  className?: string
  maxGrade?: number
  studentId: string
  studentName: string
  studentEmail?: string
  content: string
  projectId: string | null
  projectTitle?: string | null
  status: SubmissionStatus
  grade: number | null
  feedback: string | null
  submittedAt: string
  gradedAt: string | null
}

export interface Activity {
  id: string
  institutionId: string
  classId: string
  className: string
  courseName?: string
  title: string
  description: string
  labId: string | null
  maxGrade: number
  dueDate: string | null
  status: ActivityStatus
  authorId: string
  authorName: string
  createdAt: string
  updatedAt: string
  submissionCount?: number
  gradedCount?: number
  enrollmentCount?: number
  mySubmission?: Submission | null
}

export interface ActivityDetail extends Activity {
  submissions?: Submission[]
}

export interface NotificationsResponse {
  items: NotificationItem[]
  unreadCount: number
}

export interface NotificationItem {
  id: string
  title: string
  body: string
  type: string
  link: string | null
  readAt: string | null
  createdAt: string
}

export interface DashboardStat {
  key: string
  label: string
  value: string
  hint: string
}

export interface DashboardDeadline {
  id: string
  title: string
  dueDate: string
  className: string
  activityId: string
  submitted?: boolean
}

export interface DashboardRecent {
  id: string
  title: string
  subtitle: string
  date: string
  link: string
  kind: 'activity' | 'submission' | 'project' | 'experiment' | 'material' | 'grade' | 'user' | 'institution'
}

export interface DashboardData {
  role: Role
  stats: DashboardStat[]
  deadlines: DashboardDeadline[]
  recent: DashboardRecent[]
}

export interface SubmissionStatusCount {
  status: SubmissionStatus | 'pending'
  count: number
}

export interface LabUsageItem {
  labId: string
  count: number
}

export interface ClassPerformanceRow {
  classId: string
  className: string
  courseName: string
  teacherName: string
  students: number
  activities: number
  submissions: number
  graded: number
  averageGrade: number | null
}

export interface ReportsOverview {
  totals: {
    classes: number
    students: number
    activities: number
    submissions: number
    graded: number
    pending: number
    averageGrade: number | null
    experiments: number
  }
  submissionsByStatus: SubmissionStatusCount[]
  labUsage: LabUsageItem[]
  classPerformance: ClassPerformanceRow[]
  recentSubmissions: Submission[]
}

export interface SearchResults {
  labs: LabMetadata[]
  materials: Material[]
  activities: Activity[]
  projects: ProjectSummary[]
}

export interface ApiErrorBody {
  message: string
  details?: string[]
  /** Código legível para tratamento específico no cliente (ex.: EMAIL_NOT_VERIFIED). */
  code?: string
}

export const AREA_IDS: AreaId[] = ['electronica', 'informatica', 'mecanica']
export const MATERIAL_TYPES: MaterialType[] = ['article', 'video', 'pdf', 'sheet', 'reference', 'slides']
export const ROLES: Role[] = ['superadmin', 'admin', 'teacher', 'student']
export const PLANS: Plan[] = ['free', 'premium', 'institutional']
