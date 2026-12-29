import { PALETTE, drawArrow, drawPill, drawPlot } from '@engilab/simulation-2d'
import { formatNumber, type BeamResult } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

export function BeamLabView({ result }: { result: BeamResult }) {
  const drawBeam = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)

    const xA = 58
    const xB = w - 58
    const span = xB - xA
    const beamY = 92
    const supportH = 24
    const at = (fraction: number) => xA + span * Math.min(1, Math.max(0, fraction))

    // Carga distribuída
    if (result.q > 0) {
      const top = beamY - 52
      ctx.save()
      ctx.strokeStyle = PALETTE.violet
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(xA, top)
      ctx.lineTo(xB, top)
      ctx.stroke()
      const count = Math.max(3, Math.floor(span / 26))
      for (let index = 0; index <= count; index += 1) {
        const x = xA + (span * index) / count
        drawArrow(ctx, x, top, x, beamY - 9, PALETTE.violet, 1.6, 6)
      }
      ctx.fillStyle = '#6d28d9'
      ctx.font = '700 11px Inter, system-ui, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText(`q = ${formatNumber(result.q, 2)} kN/m`, xA, top - 4)
      ctx.restore()
    }

    // Cargas concentradas
    const pointLoads = [
      { value: result.p1, fraction: result.x1, label: 'P1' },
      { value: result.p2, fraction: result.x2, label: 'P2' },
    ]
    for (const load of pointLoads) {
      if (load.value <= 0) continue
      const x = at(load.fraction)
      const top = beamY - 50
      drawArrow(ctx, x, top, x, beamY - 8, PALETTE.rose, 2.8, 9)
      ctx.save()
      ctx.fillStyle = '#be123c'
      ctx.font = '700 11px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.fillText(`${load.label} = ${formatNumber(load.value, 1)} kN`, Math.min(w - 42, Math.max(42, x)), top - 6)
      ctx.restore()
    }

    // Viga
    ctx.save()
    ctx.fillStyle = '#334155'
    ctx.beginPath()
    ctx.roundRect(xA, beamY - 6, span, 12, 3)
    ctx.fill()
    ctx.restore()

    // Apoio A (articulado)
    ctx.save()
    ctx.fillStyle = '#94a3b8'
    ctx.strokeStyle = '#475569'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(xA, beamY + 6)
    ctx.lineTo(xA - 13, beamY + 6 + supportH)
    ctx.lineTo(xA + 13, beamY + 6 + supportH)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(xA - 20, beamY + 6 + supportH + 6)
    ctx.lineTo(xA + 20, beamY + 6 + supportH + 6)
    ctx.stroke()
    ctx.restore()

    // Apoio B (rolos)
    ctx.save()
    ctx.fillStyle = '#94a3b8'
    ctx.strokeStyle = '#475569'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(xB, beamY + 6)
    ctx.lineTo(xB - 13, beamY + 6 + supportH - 6)
    ctx.lineTo(xB + 13, beamY + 6 + supportH - 6)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    for (const dx of [-8, 8]) {
      ctx.beginPath()
      ctx.arc(xB + dx, beamY + 6 + supportH - 1, 4.2, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(xB - 20, beamY + 6 + supportH + 6)
    ctx.lineTo(xB + 20, beamY + 6 + supportH + 6)
    ctx.stroke()
    ctx.restore()

    // Reacções
    const reactionTop = beamY + 6 + supportH + 42
    drawArrow(ctx, xA, reactionTop + 34, xA, reactionTop - 6, PALETTE.blue, 2.6, 9)
    drawArrow(ctx, xB, reactionTop + 34, xB, reactionTop - 6, PALETTE.blue, 2.6, 9)
    drawPill(ctx, `Ra = ${formatNumber(result.reactionA, 2)} kN`, xA + 10, reactionTop + 16, {
      align: 'left',
      background: '#eff6ff',
      color: '#1d4ed8',
    })
    drawPill(ctx, `Rb = ${formatNumber(result.reactionB, 2)} kN`, xB - 10, reactionTop + 16, {
      align: 'right',
      background: '#eff6ff',
      color: '#1d4ed8',
    })

    // Cota do vão
    const dimY = h - 16
    ctx.save()
    ctx.strokeStyle = PALETTE.slate
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(xA, dimY)
    ctx.lineTo(xB, dimY)
    ctx.moveTo(xA, dimY - 5)
    ctx.lineTo(xA, dimY + 5)
    ctx.moveTo(xB, dimY - 5)
    ctx.lineTo(xB, dimY + 5)
    ctx.stroke()
    ctx.fillStyle = PALETTE.slate
    ctx.font = '600 11px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(`L = ${formatNumber(result.length, 2)} m`, (xA + xB) / 2, dimY - 3)
    ctx.restore()
  }

  const drawShear = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: result.series.map((point) => ({ x: point.x, y: point.shear })),
          color: PALETTE.blue,
          width: 2.4,
        },
      ],
      xRange: [0, result.length],
      xLabel: 'x (m)',
      yLabel: 'V (kN)',
      showZeroLine: true,
    })
  }

  const drawMoment = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: result.series.map((point) => ({ x: point.x, y: point.moment })),
          color: PALETTE.emerald,
          width: 2.6,
        },
      ],
      xRange: [0, result.length],
      xLabel: 'x (m)',
      yLabel: 'M (kN·m)',
      showZeroLine: true,
      markers: [
        {
          x: result.xCritical,
          color: PALETTE.violet,
          label: `x = ${formatNumber(result.xCritical, 2)} m · M = ${formatNumber(result.criticalMoment, 2)} kN·m`,
        },
      ],
    })
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title="Esquema estático da viga"
        subtitle="Cargas aplicadas (a vermelho e violeta), apoios e reacções calculadas pelo equilíbrio estático (azul)."
      >
        <LabCanvas height={236} draw={drawBeam} ariaLabel="Esquema da viga biapoiada com cargas e reacções" />
        <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-4">
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Ra: <strong className="font-semibold text-slate-800">{formatNumber(result.reactionA, 2)} kN</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Rb: <strong className="font-semibold text-slate-800">{formatNumber(result.reactionB, 2)} kN</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Carga total: <strong className="font-semibold text-slate-800">{formatNumber(result.totalLoad, 2)} kN</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            M máximo: <strong className="font-semibold text-slate-800">{formatNumber(result.criticalMoment, 2)} kN·m</strong>
          </p>
        </div>
      </ViewCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <ViewCard
          title="Diagrama de esforço transverso V(x)"
          subtitle={`Variação do esforço transverso ao longo do vão · ${result.series.length} pontos amostrados`}
          legend={[{ color: PALETTE.blue, label: 'V(x)' }]}
        >
          <LabCanvas height={280} draw={drawShear} ariaLabel="Diagrama de esforço transverso da viga" />
        </ViewCard>
        <ViewCard
          title="Diagrama de momento flector M(x)"
          subtitle={`Secção crítica em x = ${formatNumber(result.xCritical, 2)} m (${formatNumber((result.xCritical / result.length) * 100, 0)} % do vão)`}
          legend={[{ color: PALETTE.emerald, label: 'M(x)' }]}
        >
          <LabCanvas height={280} draw={drawMoment} ariaLabel="Diagrama de momento flector da viga" />
        </ViewCard>
      </div>
    </div>
  )
}
