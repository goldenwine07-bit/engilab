import { z } from 'zod'

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Informe o endereço de e-mail.')
  .transform((value) => value.toLowerCase())
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Endereço de e-mail inválido.')

export const passwordSchema = z
  .string()
  .min(8, 'A palavra-passe deve ter pelo menos 8 caracteres.')
  .max(72, 'A palavra-passe é demasiado longa.')

export const nameSchema = z
  .string()
  .trim()
  .min(2, 'O nome deve ter pelo menos 2 caracteres.')
  .max(120, 'O nome é demasiado longo.')

export const nonEmptyText = (label: string, max = 200) =>
  z
    .string()
    .trim()
    .min(1, `${label} é obrigatório.`)
    .max(max, `${label} é demasiado longo.`)

export const optionalText = (max = 5000) => z.string().trim().max(max).optional().default('')

export const isoDateSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Data inválida.')

/** Data de calendário no formato AAAA-MM-DD (usada na validade das licenças institucionais). */
export const licenseDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida. Use o formato AAAA-MM-DD.')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, 'Data inválida.')

export const roleSchema = z.enum(['superadmin', 'admin', 'teacher', 'student'])
export const manageableRoleSchema = z.enum(['admin', 'teacher', 'student'])
export const planSchema = z.enum(['free', 'premium', 'institutional'])
export const areaSchema = z.enum(['electronica', 'informatica', 'mecanica'])
export const materialTypeSchema = z.enum(['article', 'video', 'pdf', 'sheet', 'reference', 'slides'])
