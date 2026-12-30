import type { Tone } from '../components/ui'
import type { ActivityStatus, EntityStatus, Role, SubmissionStatus } from '@engilab/shared'

/** Linha de utilizador devolvida por GET /api/users (área administrativa). */
export interface UserRow {
  id: string
  institutionId: string | null
  role: Role
  name: string
  email: string
  avatarUrl: string | null
  status: EntityStatus
  createdAt: string
  lastLoginAt: string | null
}

export const ACTIVITY_STATUS_TONE: Record<ActivityStatus, Tone> = {
  draft: 'amber',
  published: 'emerald',
  closed: 'slate',
}

export const SUBMISSION_STATUS_TONE: Record<SubmissionStatus, Tone> = {
  submitted: 'blue',
  graded: 'emerald',
  returned: 'rose',
}

export const ROLE_TONE: Record<Role, Tone> = {
  superadmin: 'violet',
  admin: 'violet',
  teacher: 'blue',
  student: 'emerald',
}
