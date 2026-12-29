import { PALETTE, drawPlot } from '@engilab/simulation-2d'
import { formatNumber, type RcResult } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

export function RcLabView({ result }: { result: RcResult }) {
  const isCharge = result.mode === 'carga'
  const xMaxMs = result.fiveTauTime * 1000
  const vTop = Math.max(result.steadyVoltage, result.initialVoltage, 1) * 1.08
  const tauMs = result.tau * 1000

  const drawVoltage = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: [
            { x: 0, y: result.steadyVoltage },
            { x: xMaxMs, y: result.steadyVoltage },
          ],
          color: PALETTE.amber,
          width: 1.6,
          dashed: true,
        },
        {
          points: result.series.map((point) => ({ x: point.t * 1000, y: point.vc })),
          color: PALETTE.emerald,
          width: 2.6,
        },
      ],
      xRange: [0, xMaxMs],
      yRange: [0, vTop],
      xLabel: 't (ms)',
      yLabel: 'Vc (V)',
      markers: [{ x: tauMs, color: PALETTE.violet, label: 'τ' }],
    })
  }

  const drawCurrent = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: result.series.map((point) => ({ x: point.t * 1000, y: point.i * 1000 })),
          color: PALETTE.blue,
          width: 2.6,
        },
      ],
      xRange: [0, xMaxMs],
      xLabel: 't (ms)',
      yLabel: 'i (mA)',
      showZeroLine: true,
      markers: [{ x: tauMs, color: PALETTE.violet, label: 'τ' }],
    })
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title={`Tensão no condensador — ${isCharge ? 'carga' : 'descarga'}`}
        subtitle={`τ = ${formatNumber(tauMs, 1)} ms · 5τ = ${formatNumber(xMaxMs, 1)} ms`}
        legend={[
          { color: PALETTE.emerald, label: 'Vc(t)' },
          { color: PALETTE.amber, label: 'Valor final' },
          { color: PALETTE.violet, label: 't = τ' },
        ]}
      >
        <LabCanvas height={300} draw={drawVoltage} ariaLabel="Gráfico da tensão no condensador ao longo do tempo" />
      </ViewCard>

      <ViewCard
        title="Corrente no circuito"
        subtitle="A corrente decai exponencialmente com a mesma constante de tempo τ."
        legend={[{ color: PALETTE.blue, label: 'i(t)' }]}
      >
        <LabCanvas height={250} draw={drawCurrent} ariaLabel="Gráfico da corrente no circuito RC ao longo do tempo" />
        <div className="mt-3 grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Energia armazenada no condensador (regime permanente):{' '}
            <strong className="font-semibold text-slate-700">{formatNumber(result.finalEnergy, 5)} J</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Corrente inicial: <strong className="font-semibold text-slate-700">{formatNumber(result.initialCurrent * 1000, 2)} mA</strong>
          </p>
        </div>
      </ViewCard>
    </div>
  )
}
