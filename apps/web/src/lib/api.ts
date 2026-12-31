import type { ApiErrorBody } from '@engilab/shared'

const TOKEN_KEY = 'engilab_token'

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // localStorage indisponível (ex.: modo privado restrito)
  }
}

export class ApiError extends Error {
  status: number
  details: string[]
  /** Código legível devolvido pela API (ex.: EMAIL_NOT_VERIFIED). */
  code?: string

  constructor(status: number, message: string, details: string[] = [], code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
    this.code = code
  }
}

type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  query?: Record<string, QueryValue>
  signal?: AbortSignal
}

export function buildQuery(query: Record<string, QueryValue> | undefined): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    params.set(key, String(value))
  }
  const serialized = params.toString()
  return serialized ? `?${serialized}` : ''
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = { Accept: 'application/json' }
  const isMultipart = typeof FormData !== 'undefined' && options.body instanceof FormData
  if (options.body !== undefined && !isMultipart) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body === undefined
          ? undefined
          : isMultipart
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(
      0,
      'Não foi possível contactar o servidor. Verifique se a API está em execução (npm run dev).',
    )
  }

  if (!response.ok) {
    let message = `O pedido falhou (código ${response.status}).`
    let details: string[] = []
    let code: string | undefined
    try {
      const data = (await response.json()) as Partial<ApiErrorBody>
      if (typeof data.message === 'string' && data.message.trim()) message = data.message
      if (Array.isArray(data.details)) details = data.details.filter((item): item is string => typeof item === 'string')
      if (typeof data.code === 'string') code = data.code
    } catch {
      // corpo não JSON
    }
    if (response.status === 401 && token) {
      setToken(null)
      window.dispatchEvent(new Event('engilab:unauthorized'))
    }
    throw new ApiError(response.status, message, details, code)
  }

  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

export function errorMessage(error: unknown, fallback = 'Ocorreu um erro inesperado.'): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return fallback
}
