/**
 * @engilab/simulation-2d
 * Utilitários de desenho em Canvas 2D partilhados pelos simuladores:
 * preparação de canvas com alta densidade de píxeis, eixos, grelhas, gráficos
 * de linhas (lineares e logarítmicos), setas e etiquetas.
 */

export const PALETTE = {
  emerald: '#10b981',
  emeraldDark: '#047857',
  blue: '#3b82f6',
  amber: '#f59e0b',
  rose: '#f43f5e',
  violet: '#8b5cf6',
  cyan: '#06b6d4',
  slate: '#64748b',
  slateLight: '#cbd5e1',
  grid: '#e2e8f0',
  ink: '#0f172a',
  muted: '#94a3b8',
  white: '#ffffff',
} as const

export interface CanvasContext {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
}

/**
 * Prepara um canvas para desenho nítido em ecrãs de alta densidade.
 * O canvas ocupa a largura do elemento pai; a altura é indicada em píxeis CSS.
 */
export function setupCanvas(canvas: HTMLCanvasElement, cssHeight: number): CanvasContext | null {
  const parent = canvas.parentElement
  const width = Math.max(300, Math.floor(parent?.clientWidth ?? canvas.clientWidth ?? 640))
  const height = cssHeight
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.floor(width * dpr)
  canvas.height = Math.floor(height * dpr)
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  return { ctx, width, height }
}

/** Gera marcas "agradáveis" para um eixo entre min e max. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1]
  if (min === max) {
    const delta = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1
    min -= delta
    max += delta
  }
  const span = max - min
  const rawStep = span / Math.max(1, count)
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const normalized = rawStep / magnitude
  let step = magnitude
  if (normalized >= 7.5) step = 10 * magnitude
  else if (normalized >= 3.5) step = 5 * magnitude
  else if (normalized >= 1.5) step = 2 * magnitude
  const start = Math.ceil(min / step - 1e-9) * step
  const ticks: number[] = []
  for (let value = start; value <= max + step * 1e-6; value += step) {
    ticks.push(Math.abs(value) < step * 1e-9 ? 0 : Number(value.toPrecision(12)))
  }
  return ticks
}

/** Formata um valor de marca de eixo de forma compacta. */
export function formatTick(value: number): string {
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 100000 || abs < 0.001) return value.toExponential(1).replace('.', ',')
  if (abs >= 1000) return `${Number((value / 1000).toFixed(1)).toLocaleString('pt-PT')}k`
  return Number(value.toFixed(abs < 1 ? 3 : abs < 10 ? 2 : 1)).toLocaleString('pt-PT')
}

export interface PlotPoint {
  x: number
  y: number
}

export interface PlotSeries {
  points: PlotPoint[]
  color?: string
  width?: number
  dashed?: boolean
  label?: string
}

export interface PlotMarker {
  x: number
  y?: number
  color?: string
  label?: string
}

export interface PlotOptions {
  series: PlotSeries[]
  xRange?: [number, number]
  yRange?: [number, number]
  xLabel?: string
  yLabel?: string
  xTicks?: number
  yTicks?: number
  xScale?: 'linear' | 'log'
  showZeroLine?: boolean
  markers?: PlotMarker[]
  padding?: { top?: number; right?: number; bottom?: number; left?: number }
  xTickFormat?: (value: number) => string
  yTickFormat?: (value: number) => string
  backgroundColor?: string
}

function extent(values: number[]): [number, number] {
  let min = Infinity
  let max = -Infinity
  for (const value of values) {
    if (!Number.isFinite(value)) continue
    if (value < min) min = value
    if (value > max) max = value
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1]
  return [min, max]
}

/**
 * Desenha um gráfico de linhas num canvas já preparado com setupCanvas().
 * Suporta escala logarítmica no eixo X (útil para diagramas de Bode).
 */
export function drawPlot(ctx: CanvasRenderingContext2D, width: number, height: number, options: PlotOptions): void {
  const padding = {
    top: options.padding?.top ?? 22,
    right: options.padding?.right ?? 18,
    bottom: options.padding?.bottom ?? 40,
    left: options.padding?.left ?? 56,
  }
  const plotLeft = padding.left
  const plotRight = width - padding.right
  const plotTop = padding.top
  const plotBottom = height - padding.bottom
  const plotWidth = plotRight - plotLeft
  const plotHeight = plotBottom - plotTop
  const isLog = options.xScale === 'log'

  if (options.backgroundColor) {
    ctx.fillStyle = options.backgroundColor
    ctx.fillRect(0, 0, width, height)
  }

  const allX = options.series.flatMap((s) => s.points.map((p) => p.x))
  const allY = options.series.flatMap((s) => s.points.map((p) => p.y))

  const [rawXMin, rawXMax] = options.xRange ?? extent(allX)
  const [rawYMin, rawYMax] = options.yRange ?? extent(allY)
  const xMin = rawXMin === rawXMax ? rawXMin - 1 : rawXMin
  const xMax = rawXMin === rawXMax ? rawXMax + 1 : rawXMax
  let yMin = rawYMin
  let yMax = rawYMax
  if (yMin === yMax) {
    yMin -= 1
    yMax += 1
  }
  if (!isLog) {
    const yPad = (yMax - yMin) * 0.06
    if (options.yRange === undefined) {
      yMin -= yPad
      yMax += yPad
    }
  } else {
    const yPad = (yMax - yMin) * 0.06
    if (options.yRange === undefined) {
      yMin -= yPad
      yMax += yPad
    }
  }

  const xForward = (x: number) => (isLog ? Math.log10(Math.max(x, 1e-12)) : x)
  const logXMin = xForward(xMin)
  const logXMax = xForward(xMax)
  const mapX = (x: number) => plotLeft + ((xForward(x) - logXMin) / (logXMax - logXMin)) * plotWidth
  const mapY = (y: number) => plotBottom - ((y - yMin) / (yMax - yMin)) * plotHeight

  // Fundo da área de desenho
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(plotLeft, plotTop, plotWidth, plotHeight, 10)
  ctx.fill()
  ctx.clip()

  // Grelha vertical
  ctx.lineWidth = 1
  ctx.strokeStyle = PALETTE.grid
  ctx.fillStyle = PALETTE.slate
  ctx.font = '11px Inter, system-ui, sans-serif'

  const xTicks: number[] = []
  if (isLog) {
    const startExp = Math.ceil(logXMin - 1e-9)
    const endExp = Math.floor(logXMax + 1e-9)
    for (let exponent = startExp; exponent <= endExp; exponent += 1) {
      xTicks.push(10 ** exponent)
    }
  }

  const yTickValues = niceTicks(yMin, yMax, options.yTicks ?? 5)
  for (const tick of yTickValues) {
    const y = mapY(tick)
    if (y < plotTop - 1 || y > plotBottom + 1) continue
    ctx.beginPath()
    ctx.moveTo(plotLeft, y)
    ctx.lineTo(plotRight, y)
    ctx.stroke()
  }
  const gridStroke = ctx.strokeStyle

  // Marcas verticais
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  if (isLog) {
    for (const tick of xTicks) {
      const x = mapX(tick)
      ctx.beginPath()
      ctx.moveTo(x, plotTop)
      ctx.lineTo(x, plotBottom)
      ctx.strokeStyle = gridStroke
      ctx.stroke()
      ctx.fillStyle = PALETTE.slate
      const label = options.xTickFormat ? options.xTickFormat(tick) : formatTick(tick)
      ctx.fillText(label, x, plotBottom + 8)
    }
  } else {
    const ticks = niceTicks(xMin, xMax, options.xTicks ?? 6)
    ctx.textAlign = 'center'
    for (const tick of ticks) {
      const x = mapX(tick)
      if (x < plotLeft - 1 || x > plotRight + 1) continue
      ctx.beginPath()
      ctx.moveTo(x, plotTop)
      ctx.lineTo(x, plotBottom)
      ctx.strokeStyle = gridStroke
      ctx.stroke()
      ctx.fillStyle = PALETTE.slate
      const label = options.xTickFormat ? options.xTickFormat(tick) : formatTick(tick)
      ctx.fillText(label, x, plotBottom + 8)
    }
  }

  // Linha do zero
  if (options.showZeroLine && yMin < 0 && yMax > 0) {
    ctx.strokeStyle = PALETTE.slateLight
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(plotLeft, mapY(0))
    ctx.lineTo(plotRight, mapY(0))
    ctx.stroke()
    ctx.setLineDash([])
  }

  // Marcadores verticais
  for (const marker of options.markers ?? []) {
    if (!Number.isFinite(marker.x)) continue
    const x = mapX(marker.x)
    if (x < plotLeft || x > plotRight) continue
    ctx.strokeStyle = marker.color ?? PALETTE.violet
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(x, plotTop)
    ctx.lineTo(x, plotBottom)
    ctx.stroke()
    ctx.setLineDash([])
    if (marker.label) {
      ctx.fillStyle = marker.color ?? PALETTE.violet
      ctx.font = '600 10px Inter, system-ui, sans-serif'
      ctx.textAlign = x > plotRight - 70 ? 'right' : 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(marker.label, x + (x > plotRight - 70 ? -5 : 5), plotTop + 4)
    }
  }

  // Séries
  for (const series of options.series) {
    if (series.points.length === 0) continue
    ctx.strokeStyle = series.color ?? PALETTE.emerald
    ctx.lineWidth = series.width ?? 2.2
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.setLineDash(series.dashed ? [6, 5] : [])
    ctx.beginPath()
    let started = false
    for (const point of series.points) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue
      const x = mapX(point.x)
      const y = mapY(point.y)
      if (!started) {
        ctx.moveTo(x, y)
        started = true
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()
    ctx.setLineDash([])
    if (series.label) {
      void series.label
    }
  }
  ctx.restore()

  // Moldura
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(plotLeft, plotTop, plotWidth, plotHeight, 10)
  ctx.stroke()

  // Rótulos dos eixos Y
  ctx.fillStyle = PALETTE.slate
  ctx.font = '11px Inter, system-ui, sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const tick of yTickValues) {
    const y = mapY(tick)
    if (y < plotTop - 1 || y > plotBottom + 1) continue
    const label = options.yTickFormat ? options.yTickFormat(tick) : formatTick(tick)
    ctx.fillText(label, plotLeft - 8, y)
  }

  // Títulos dos eixos
  ctx.fillStyle = PALETTE.slate
  ctx.font = '600 11px Inter, system-ui, sans-serif'
  if (options.xLabel) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(options.xLabel, plotLeft + plotWidth / 2, height - 4)
  }
  if (options.yLabel) {
    ctx.save()
    ctx.translate(13, plotTop + plotHeight / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(options.yLabel, 0, 0)
    ctx.restore()
  }
}

/** Desenha uma seta (por exemplo, um vector de força). */
export function drawArrow(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  lineWidth = 2.5,
  headSize = 8,
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX)
  const length = Math.hypot(toX - fromX, toY - fromY)
  if (length < 1) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(fromX, fromY)
  ctx.lineTo(toX - Math.cos(angle) * headSize * 0.8, toY - Math.sin(angle) * headSize * 0.8)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(toX, toY)
  ctx.lineTo(toX - Math.cos(angle - 0.42) * headSize, toY - Math.sin(angle - 0.42) * headSize)
  ctx.lineTo(toX - Math.cos(angle + 0.42) * headSize, toY - Math.sin(angle + 0.42) * headSize)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** Desenha uma etiqueta com fundo arredondado. */
export function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: { background?: string; color?: string; font?: string; align?: 'left' | 'center' | 'right'; paddingX?: number; paddingY?: number } = {},
): void {
  const font = options.font ?? '600 11px Inter, system-ui, sans-serif'
  const padX = options.paddingX ?? 7
  const padY = options.paddingY ?? 4
  ctx.save()
  ctx.font = font
  const textWidth = ctx.measureText(text).width
  const boxWidth = textWidth + padX * 2
  const boxHeight = 16 + padY * 2 - 4
  let boxX = x
  if (options.align === 'center') boxX = x - boxWidth / 2
  else if (options.align === 'right') boxX = x - boxWidth
  const boxY = y - boxHeight / 2
  ctx.fillStyle = options.background ?? 'rgba(15, 23, 42, 0.85)'
  ctx.beginPath()
  ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 6)
  ctx.fill()
  ctx.fillStyle = options.color ?? '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, boxX + padX, boxY + boxHeight / 2 + 0.5)
  ctx.restore()
}

/** Desenha uma resistência (símbolo europeu em rectângulo) entre dois pontos. */
export function drawResistor(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string = PALETTE.ink,
  label?: string,
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const length = Math.hypot(x2 - x1, y2 - y1)
  if (length < 2) return
  const bodyLength = Math.min(56, length * 0.55)
  const bodyWidth = 18
  const ux = Math.cos(angle)
  const uy = Math.sin(angle)
  const startX = x1 + ux * (length - bodyLength) * 0.5
  const startY = y1 + uy * (length - bodyLength) * 0.5
  const endX = x2 - ux * (length - bodyLength) * 0.5
  const endY = y2 - uy * (length - bodyLength) * 0.5
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(startX, startY)
  ctx.moveTo(endX, endY)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.translate((startX + endX) / 2, (startY + endY) / 2)
  ctx.rotate(angle)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(-bodyLength / 2, -bodyWidth / 2, bodyLength, bodyWidth, 3)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
  if (label) {
    const midX = (x1 + x2) / 2
    const midY = (y1 + y2) / 2
    const offsetX = Math.abs(uy) > 0.5 ? 34 * Math.sign(ux || 1) : 0
    const offsetY = Math.abs(uy) > 0.5 ? 0 : -20
    ctx.save()
    ctx.fillStyle = PALETTE.ink
    ctx.font = '600 11px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, midX + offsetX, midY + offsetY)
    ctx.restore()
  }
}
