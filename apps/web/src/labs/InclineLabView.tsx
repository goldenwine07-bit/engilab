import { PALETTE, drawArrow, drawPill } from '@engilab/simulation-2d'
import { formatNumber, type InclineResult } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

export function InclineLabView({ result }: { result: InclineResult }) {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)

    const rad = (result.angleDeg * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const tan = Math.max(Math.tan(rad), 0.07)
    const x0 = 48
    const yBase = h - 46
    const run = Math.min(w - 120, (h - 112) / tan)
    const rise = run * tan
    const x1 = x0 + run
    const y1 = yBase - rise

    // Plano inclinado
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(x0, yBase)
    ctx.lineTo(x1, yBase)
    ctx.lineTo(x1, y1)
    ctx.closePath()
    ctx.fillStyle = '#e2e8f0'
    ctx.fill()
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 2.2
    ctx.lineJoin = 'round'
    ctx.stroke()
    // Chão
    ctx.beginPath()
    ctx.moveTo(18, yBase)
    ctx.lineTo(w - 18, yBase)
    ctx.strokeStyle = PALETTE.slate
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()

    // Ângulo
    if (result.angleDeg > 0.5) {
      const arc = 40
      ctx.save()
      ctx.beginPath()
      ctx.arc(x0, yBase, arc, -rad, 0)
      ctx.strokeStyle = PALETTE.amber
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = PALETTE.ink
      ctx.font = '700 12px Inter, system-ui, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(`θ = ${formatNumber(result.angleDeg, 1)}°`, x0 + (arc + 10) * Math.cos(rad / 2), yBase - (arc + 10) * Math.sin(rad / 2) + 2)
      ctx.restore()
    }

    // Comprimento do plano
    drawPill(ctx, `L = ${formatNumber(result.length, 2)} m`, (x0 + x1) / 2 - 44 * sin, (yBase + y1) / 2 + 22 * cos + 10, {
      align: 'center',
      background: '#ffffff',
      color: '#475569',
    })

    // Bloco
    const block = Math.min(42, Math.max(26, run * 0.16))
    const t = 0.5
    const sx = x0 + run * t
    const sy = yBase - rise * t
    const nx = -sin
    const ny = -cos
    const bx = sx + nx * (block / 2 + 1)
    const by = sy + ny * (block / 2 + 1)

    ctx.save()
    ctx.translate(bx, by)
    ctx.rotate(-rad)
    ctx.beginPath()
    ctx.roundRect(-block / 2, -block / 2, block, block, 6)
    ctx.fillStyle = '#a7f3d0'
    ctx.fill()
    ctx.strokeStyle = PALETTE.emeraldDark
    ctx.lineWidth = 2.4
    ctx.stroke()
    ctx.restore()

    const scale = 78 / Math.max(result.weight, 1e-6)
    const label = (text: string, x: number, y: number, color: string, align: 'left' | 'center' | 'right') => {
      ctx.save()
      ctx.fillStyle = color
      ctx.font = '700 11px Inter, system-ui, sans-serif'
      ctx.textAlign = align
      ctx.textBaseline = 'middle'
      ctx.fillText(text, x, y)
      ctx.restore()
    }

    // Peso
    const wLen = result.weight * scale
    drawArrow(ctx, bx, by, bx, by + wLen, PALETTE.rose, 2.6, 9)
    label(`P = ${formatNumber(result.weight, 2)} N`, bx + 8, by + wLen - 4, PALETTE.rose, bx > w - 140 ? 'right' : 'left')

    // Força normal
    const nLen = result.normalForce * scale
    drawArrow(ctx, bx, by, bx + nx * nLen, by + ny * nLen, PALETTE.blue, 2.6, 9)
    const nTipX = bx + nx * nLen
    const nTipY = by + ny * nLen
    label(`N = ${formatNumber(result.normalForce, 2)} N`, nTipX - 4, nTipY - 10, PALETTE.blue, 'right')

    // Componente paralela do peso
    const pLen = result.parallelForce * scale
    if (pLen > 3) {
      drawArrow(ctx, bx, by, bx - cos * pLen, by + sin * pLen, PALETTE.amber, 2.4, 8)
      label(`P∥ = ${formatNumber(result.parallelForce, 2)} N`, bx - cos * pLen - 4, by + sin * pLen + 12, '#b45309', 'center')
    }

    // Atrito
    const fLen = result.frictionForce * scale
    if (fLen > 3) {
      drawArrow(ctx, bx, by, bx + cos * fLen, by - sin * fLen, PALETTE.violet, 2.4, 8)
      drawPill(ctx, `Fat = ${formatNumber(result.frictionForce, 2)} N`, bx + cos * fLen + 6, by - sin * fLen - 12, {
        align: 'left',
        background: '#f5f3ff',
        color: '#6d28d9',
      })
    }

    // Estado
    drawPill(ctx, result.willSlide ? 'Deslizamento' : 'Repouso (atrito estático)', w - 14, 20, {
      align: 'right',
      background: result.willSlide ? '#047857' : '#b45309',
      color: '#ffffff',
    })
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title="Diagrama de forças no plano inclinado"
        subtitle="As setas representam o peso, a reacção normal, a componente paralela do peso e a força de atrito."
        legend={[
          { color: PALETTE.rose, label: 'Peso (P)' },
          { color: PALETTE.blue, label: 'Normal (N)' },
          { color: PALETTE.amber, label: 'P∥' },
          { color: PALETTE.violet, label: 'Atrito (Fat)' },
        ]}
      >
        <LabCanvas height={330} draw={draw} ariaLabel={`Plano inclinado a ${result.angleDeg} graus com bloco em ${result.regime.toLowerCase()}`} />
        <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Aceleração: <strong className="font-semibold text-slate-800">{formatNumber(result.acceleration, 3)} m/s²</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Tempo de descida:{' '}
            <strong className="font-semibold text-slate-800">
              {result.timeToBottom === null ? '—' : `${formatNumber(result.timeToBottom, 3)} s`}
            </strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Velocidade final: <strong className="font-semibold text-slate-800">{formatNumber(result.finalVelocity, 3)} m/s</strong>
          </p>
        </div>
      </ViewCard>
    </div>
  )
}
