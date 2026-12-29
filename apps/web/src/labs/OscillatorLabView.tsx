import { lazy, Suspense, useState } from 'react'
import { Box, LineChart } from 'lucide-react'
import { PALETTE, drawPlot } from '@engilab/simulation-2d'
import { formatNumber, type OscillatorResult } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

const OscillatorScene3D = lazy(() => import('./OscillatorScene3D'))

function Loading3D() {
  return (
    <div className="flex h-[360px] items-center justify-center rounded-2xl bg-slate-950 text-sm text-slate-300">
      A carregar a visualização 3D…
    </div>
  )
}

export function OscillatorLabView({ result }: { result: OscillatorResult }) {
  const [view, setView] = useState<'3d' | '2d'>('3d')
  const series = result.series

  const drawPosition = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: series.map((point) => ({ x: point.t, y: point.x })),
          color: PALETTE.emerald,
          width: 2.6,
        },
      ],
      xRange: [0, result.duration],
      xLabel: 't (s)',
      yLabel: 'x (m)',
      showZeroLine: true,
    })
  }

  const drawEnergy = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: [
            { x: 0, y: result.initialEnergy },
            { x: result.duration, y: result.initialEnergy },
          ],
          color: PALETTE.amber,
          width: 1.6,
          dashed: true,
        },
        {
          points: series.map((point) => ({ x: point.t, y: point.energy })),
          color: PALETTE.blue,
          width: 2.6,
        },
      ],
      xRange: [0, result.duration],
      xLabel: 't (s)',
      yLabel: 'E (J)',
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <span className="font-semibold text-slate-800">Regime:</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
              result.regime === 'Subamortecido'
                ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                : result.regime === 'Criticamente amortecido'
                  ? 'bg-amber-50 text-amber-800 ring-amber-600/20'
                  : 'bg-blue-50 text-blue-700 ring-blue-600/20'
            }`}
          >
            {result.regime}
          </span>
          <span className="text-xs text-slate-500">ζ = {formatNumber(result.dampingRatio, 3)}</span>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm" role="group" aria-label="Modo de visualização">
          <button
            type="button"
            aria-pressed={view === '3d'}
            onClick={() => setView('3d')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              view === '3d' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Box size={14} aria-hidden="true" /> 3D
          </button>
          <button
            type="button"
            aria-pressed={view === '2d'}
            onClick={() => setView('2d')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              view === '2d' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <LineChart size={14} aria-hidden="true" /> Gráficos 2D
          </button>
        </div>
      </div>

      {view === '3d' ? (
        <ViewCard
          title="Simulação 3D do oscilador"
          subtitle="Arraste para rodar a câmara e use a roda do rato para aproximar. A animação acompanha a solução exacta da equação do movimento."
        >
          <Suspense fallback={<Loading3D />}>
            <OscillatorScene3D result={result} />
          </Suspense>
          <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
            <p className="rounded-lg bg-slate-50 px-3 py-2">
              ω₀ = <strong className="font-semibold text-slate-800">{formatNumber(result.omega0, 3)} rad/s</strong>
            </p>
            <p className="rounded-lg bg-slate-50 px-3 py-2">
              Período: <strong className="font-semibold text-slate-800">{result.period === null ? '—' : `${formatNumber(result.period, 3)} s`}</strong>
            </p>
            <p className="rounded-lg bg-slate-50 px-3 py-2">
              Energia final: <strong className="font-semibold text-slate-800">{formatNumber(result.energyRatio * 100, 1)} % da inicial</strong>
            </p>
          </div>
        </ViewCard>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <ViewCard
            title="Posição x(t)"
            subtitle={`Duração simulada: ${formatNumber(result.duration, 1)} s · deslocamento máximo: ${formatNumber(result.maxDisplacement, 4)} m`}
          >
            <LabCanvas height={300} draw={drawPosition} ariaLabel="Gráfico da posição do oscilador ao longo do tempo" />
          </ViewCard>
          <ViewCard
            title="Energia mecânica E(t)"
            subtitle={`Energia inicial: ${formatNumber(result.initialEnergy, 4)} J · final: ${formatNumber(result.finalEnergy, 4)} J`}
            legend={[
              { color: PALETTE.blue, label: 'E(t)' },
              { color: PALETTE.amber, label: 'Energia inicial' },
            ]}
          >
            <LabCanvas height={300} draw={drawEnergy} ariaLabel="Gráfico da energia mecânica do oscilador ao longo do tempo" />
          </ViewCard>
        </div>
      )}
    </div>
  )
}
