/** Converte uma ligação absoluta devolvida pela API num caminho interno da aplicação. */
export function localPathFromUrl(url: string | undefined | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url, 'http://local')
    return `${parsed.pathname}${parsed.search}`
  } catch {
    return null
  }
}
