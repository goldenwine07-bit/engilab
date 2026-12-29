/**
 * @engilab/simulation-core
 * Contratos, validação e utilitários comuns a todos os laboratórios virtuais.
 * A matemática de cada simulador vive em módulos independentes (packages/electronics,
 * packages/informatics, packages/mechanics) e é testada com casos de referência.
 */

export type AreaId = 'electronica' | 'informatica' | 'mecanica'
export type LabMode = '2D' | '3D'
export type Difficulty = 'Iniciante' | 'Intermédio' | 'Avançado'

export type ParamValue = number | string | boolean
export type ParamValues = Record<string, ParamValue>

export type NumberParamSpec = {
  kind: 'number'
  key: string
  label: string
  unit?: string
  min: number
  max: number
  step: number
  defaultValue: number
  help?: string
}

export type SelectParamSpec = {
  kind: 'select'
  key: string
  label: string
  options: { label: string; value: string }[]
  defaultValue: string
  help?: string
}

export type BooleanParamSpec = {
  kind: 'boolean'
  key: string
  label: string
  defaultValue: boolean
  help?: string
}

export type ParamSpec = NumberParamSpec | SelectParamSpec | BooleanParamSpec

export interface Formula {
  expression: string
  description: string
}

export interface LabMetadata {
  id: string
  area: AreaId
  mode: LabMode
  difficulty: Difficulty
  durationMinutes: number
  title: string
  summary: string
  objectives: string[]
  theory: string[]
  procedure: string[]
  formulas: Formula[]
  references: string[]
  parameters: ParamSpec[]
}

export interface SummaryItem {
  label: string
  value: string
  unit?: string
  highlight?: boolean
}

export interface SavedExperimentPayload {
  labId: string
  title: string
  parameters: ParamValues
  results: unknown
  summary: SummaryItem[]
  notes: string
  projectId: string | null
}

export class SimulationValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SimulationValidationError'
  }
}

/** Garante uma condição válida; caso contrário lança um erro de validação do simulador. */
export function assertValid(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new SimulationValidationError(message)
  }
}

/** Valida que um parâmetro numérico é finito e está dentro do intervalo [min, max]. */
export function requireInRange(
  value: number,
  label: string,
  min: number,
  max: number,
): number {
  assertValid(
    typeof value === 'number' && Number.isFinite(value),
    `${label}: é necessário um valor numérico válido.`,
  )
  assertValid(
    value >= min && value <= max,
    `${label}: o valor deve estar entre ${min} e ${max}.`,
  )
  return value
}

/** Lê um parâmetro numérico de um objeto de parâmetros genérico. */
export function readNumber(params: ParamValues, key: string): number {
  const value = params[key]
  assertValid(typeof value === 'number' && Number.isFinite(value), `Parâmetro "${key}" inválido.`)
  return value
}

export function readString(params: ParamValues, key: string): string {
  const value = params[key]
  assertValid(typeof value === 'string', `Parâmetro "${key}" inválido.`)
  return value
}

export function readBoolean(params: ParamValues, key: string): boolean {
  const value = params[key]
  assertValid(typeof value === 'boolean', `Parâmetro "${key}" inválido.`)
  return value
}

/** Constrói o objeto de parâmetros predefinidos a partir das especificações do laboratório. */
export function defaultParams(parameters: ParamSpec[]): ParamValues {
  const values: ParamValues = {}
  for (const spec of parameters) {
    values[spec.key] = spec.defaultValue
  }
  return values
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Arredonda para um número fixo de casas decimais. */
export function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}

const numberFormatter = new Intl.NumberFormat('pt-PT', {
  maximumFractionDigits: 4,
})

const compactFormatter = new Intl.NumberFormat('pt-PT', {
  maximumFractionDigits: 2,
})

/**
 * Formata um número para apresentação. Usa notação científica quando o valor
 * é muito grande ou muito pequeno, mantendo a leitura legível.
 */
export function formatNumber(value: number, digits?: number): string {
  if (!Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (abs !== 0 && (abs >= 1e7 || abs < 1e-4)) {
    return value.toExponential(digits ?? 3).replace('.', ',')
  }
  if (digits !== undefined) {
    return new Intl.NumberFormat('pt-PT', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value)
  }
  return abs >= 10000 ? compactFormatter.format(value) : numberFormatter.format(value)
}

/** Normaliza texto para comparação de pesquisas (sem acentos, minúsculas). */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Verifica se um texto contém todos os termos de uma pesquisa. */
export function matchesSearch(text: string, query: string): boolean {
  const normalizedQuery = normalizeText(query)
  if (!normalizedQuery) return true
  const haystack = normalizeText(text)
  return normalizedQuery.split(/\s+/).every((term) => haystack.includes(term))
}
