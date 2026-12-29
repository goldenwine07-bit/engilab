import { PALETTE, drawArrow, drawPill, drawResistor } from '@engilab/simulation-2d'
import type { BridgeResult, ParamValues } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

function wire(ctx: CanvasRenderingContext2D, points: [number, number][]) {
  ctx.save()
  ctx.beginPath()
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.strokeStyle = PALETTE.slate
  ctx.lineWidth = 2.3
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke()
  ctx.restore()
}

function node(ctx: CanvasRenderingContext2D, x: number, y: number, color: string = PALETTE.ink): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, 4, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function sourceCircle(ctx: CanvasRenderingContext2D, x: number, y: number, label: string) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, 22, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = PALETTE.ink
  ctx.lineWidth = 2.2
  ctx.stroke()
  ctx.fillStyle = PALETTE.rose
  ctx.font = '700 15px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('+', x, y - 9)
  ctx.fillStyle = PALETTE.blue
  ctx.fillText('−', x, y + 9)
  ctx.restore()
  drawPill(ctx, label, x + 28, y, { align: 'left', background: '#0f172a' })
}

function ground(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save()
  ctx.strokeStyle = PALETTE.slate
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x, y + 10)
  ctx.moveTo(x - 12, y + 10)
  ctx.lineTo(x + 12, y + 10)
  ctx.moveTo(x - 8, y + 15)
  ctx.lineTo(x + 8, y + 15)
  ctx.moveTo(x - 4, y + 20)
  ctx.lineTo(x + 4, y + 20)
  ctx.stroke()
  ctx.restore()
}

export function BridgeLabView({ result, values }: { result: BridgeResult; values: ParamValues }) {
  const vs = Number(values.vs)
  const r1 = Number(values.r1)
  const r2 = Number(values.r2)
  const r3 = Number(values.r3)
  const r4 = Number(values.r4)

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)

    if (result.mode === 'divisor') {
      const sx = 64
      const railX = Math.round(w * 0.4)
      const top = 64
      const bottom = h - 64
      const mid = (top + bottom) / 2

      wire(ctx, [
        [sx, top],
        [railX, top],
        [railX, bottom],
        [sx, bottom],
        [sx, top],
      ])
      drawResistor(ctx, railX, top, railX, mid, PALETTE.emerald, `R1 = ${r1} Ω`)
      drawResistor(ctx, railX, mid, railX, bottom, PALETTE.emerald, `R2 = ${r2} Ω`)
      node(ctx, railX, mid)

      // Saída
      const outX = Math.min(w - 130, railX + Math.max(120, (w - railX) * 0.45))
      wire(ctx, [
        [railX, mid],
        [outX, mid],
      ])
      ctx.save()
      ctx.beginPath()
      ctx.arc(outX, mid, 5, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = PALETTE.emeraldDark
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.restore()
      drawPill(ctx, `Vout = ${result.dividerVoltage.toFixed(3)} V`, outX + 12, mid, {
        align: 'left',
        background: '#ecfdf5',
        color: '#047857',
      })

      // Fonte
      ctx.save()
      ctx.beginPath()
      ctx.arc(sx, mid, 22, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = PALETTE.ink
      ctx.lineWidth = 2.2
      ctx.stroke()
      ctx.fillStyle = PALETTE.rose
      ctx.font = '700 15px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('+', sx, mid - 9)
      ctx.fillStyle = PALETTE.blue
      ctx.fillText('−', sx, mid + 9)
      ctx.restore()
      drawPill(ctx, `Vs = ${vs} V`, sx + 30, mid, { align: 'left', background: '#0f172a' })
      ground(ctx, sx, bottom)

      const compact = railX < 200
      const vLabelX = compact ? railX + 82 : railX - 96
      ctx.save()
      ctx.fillStyle = PALETTE.slate
      ctx.font = '600 11px Inter, system-ui, sans-serif'
      ctx.textAlign = compact ? 'left' : 'center'
      ctx.fillText(`V1 = ${(vs - result.dividerVoltage).toFixed(3)} V`, vLabelX, top + (mid - top) / 2)
      ctx.fillText(`V2 = ${result.dividerVoltage.toFixed(3)} V`, vLabelX, mid + (bottom - mid) / 2)
      ctx.restore()
      return
    }

    // Ponte de Wheatstone
    const srcX = 38
    const cx = w / 2 + 22
    const rx = Math.max(64, Math.min(150, (w - 160) / 2))
    const cy = (h - 20) / 2 + 4
    const ry = 92
    const topX = cx
    const topY = cy - ry
    const botX = cx
    const botY = cy + ry
    const leftX = cx - rx
    const rightX = cx + rx

    // Fonte externa entre o nó superior e o inferior
    wire(ctx, [
      [topX, topY],
      [srcX, topY],
      [srcX, botY],
      [botX, botY],
    ])
    const midY = (topY + botY) / 2
    sourceCircle(ctx, srcX, midY, `Vs = ${vs} V`)
    ground(ctx, srcX, botY)

    // Lados da ponte
    drawResistor(ctx, topX, topY, leftX, cy, PALETTE.emerald, `R1=${r1}Ω`)
    drawResistor(ctx, leftX, cy, botX, botY, PALETTE.emerald, `R2=${r2}Ω`)
    drawResistor(ctx, topX, topY, rightX, cy, PALETTE.blue, `R3=${r3}Ω`)
    drawResistor(ctx, rightX, cy, botX, botY, PALETTE.blue, `R4=${r4}Ω`)
    node(ctx, topX, topY)
    node(ctx, botX, botY)
    node(ctx, leftX, cy, PALETTE.emeraldDark)
    node(ctx, rightX, cy, PALETTE.blue)

    // Detector / tensão de desequilíbrio entre os pontos médios
    const color = result.balanced ? PALETTE.emeraldDark : PALETTE.amber
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.setLineDash([5, 4])
    ctx.beginPath()
    ctx.moveTo(leftX + 8, cy)
    ctx.lineTo(rightX - 8, cy)
    ctx.stroke()
    ctx.restore()
    drawArrow(ctx, cx, cy, cx + 36, cy, color, 2.4, 9)

    drawPill(ctx, `Va = ${result.va.toFixed(3)} V`, leftX - 8, cy - 22, {
      align: 'right',
      background: '#ecfdf5',
      color: '#047857',
    })
    drawPill(ctx, `Vb = ${result.vb.toFixed(3)} V`, rightX + 8, cy - 22, {
      align: 'left',
      background: '#eff6ff',
      color: '#1d4ed8',
    })
    drawPill(ctx, `ΔV = ${result.deltaV.toFixed(3)} V`, cx, cy + 26, {
      align: 'center',
      background: result.balanced ? '#ecfdf5' : '#fffbeb',
      color: result.balanced ? '#047857' : '#b45309',
    })
    drawPill(ctx, result.balanced ? 'Ponte equilibrada' : 'Ponte desequilibrada', cx, 22, {
      align: 'center',
      background: result.balanced ? '#047857' : '#0f172a',
      color: '#ffffff',
    })
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title={result.mode === 'divisor' ? 'Divisor de tensão' : 'Ponte de Wheatstone'}
        subtitle={
          result.mode === 'divisor'
            ? 'A tensão de saída obtém-se na ligação entre R1 e R2.'
            : 'A tensão ΔV entre os pontos médios indica o desequilíbrio da ponte.'
        }
      >
        <LabCanvas
          height={result.mode === 'divisor' ? 320 : 340}
          draw={draw}
          ariaLabel={result.mode === 'divisor' ? 'Esquema do divisor de tensão' : 'Esquema da ponte de Wheatstone'}
        />
        <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Razão R1/R2: <strong className="font-semibold text-slate-800">{result.ratioA.toFixed(3)}</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Razão R3/R4: <strong className="font-semibold text-slate-800">{result.ratioB.toFixed(3)}</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Resistência de Thévenin:{' '}
            <strong className="font-semibold text-slate-800">{result.rThevenin.toFixed(1)} Ω</strong>
          </p>
        </div>
      </ViewCard>
    </div>
  )
}
