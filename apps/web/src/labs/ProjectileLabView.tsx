import { PALETTE, drawPlot } from '@engilab/simulation-2d'
import { formatNumber, type ProjectileResult } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

interface Analytic {
  points: { x: number; y: number }[]
  range: number
  maxHeight: number
  flightTime: number
}

function analyticTrajectory(result: ProjectileResult): Analytic {
  const { vx0, vy0, h0, gravity } = result
  const flightTime = (vy0 + Math.sqrt(Math.max(0, vy0 * vy0 + 2 * gravity * h0))) / gravity
  const range = vx0 * flightTime
  const maxHeight = h0 + (vy0 > 0 ? (vy0 * vy0) / (2 * gravity) : 0)
  const steps = 90
  const points: { x: number; y: number }[] = []
  for (let index = 0; index <= steps; index += 1) {
    const t = (flightTime * index) / steps
    points.push({ x: vx0 * t, y: h0 + vy0 * t - 0.5 * gravity * t * t })
  }
  return { points, range, maxHeight, flightTime }
}

export function ProjectileLabView({ result }: { result: ProjectileResult }) {
  const analytic = analyticTrajectory(result)
  const actual = result.trajectory
  const apexPoint = actual.reduce(
    (best, point) => (point.y > best.y ? point : best),
    actual[0] ?? { x: 0, y: result.h0, t: 0 },
  )

  const xMax = Math.max(result.range, analytic.range, 1) * 1.06
  const yMax = Math.max(result.maxHeight, analytic.maxHeight, result.h0, 1) * 1.1

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    const series = []
    if (result.dragEnabled) {
      series.push({
        points: analytic.points,
        color: PALETTE.slateLight,
        width: 2,
        dashed: true,
      })
    }
    series.push({
      points: actual.map((point) => ({ x: point.x, y: point.y })),
      color: PALETTE.emerald,
      width: 2.8,
    })
    drawPlot(ctx, w, h, {
      series,
      xRange: [0, xMax],
      yRange: [0, yMax],
      xLabel: 'x (m)',
      yLabel: 'y (m)',
      markers: [{ x: apexPoint.x, color: PALETTE.violet, label: `altura máx. ${formatNumber(apexPoint.y, 2)} m` }],
    })
  }

  const reduction =
    result.dragEnabled && analytic.range > 0 ? ((analytic.range - result.range) / analytic.range) * 100 : null

  return (
    <div className="space-y-4">
      <ViewCard
        title="Trajectória do projéctil"
        subtitle={
          result.dragEnabled
            ? `Com resistência do ar (k = ${result.dragK} 1/m) — a curva tracejada mostra a trajectória sem arrasto para comparação.`
            : 'Sem resistência do ar: a trajectória é uma parábola perfeita.'
        }
        legend={
          result.dragEnabled
            ? [
                { color: PALETTE.emerald, label: 'Com arrasto' },
                { color: PALETTE.slateLight, label: 'Sem arrasto (analítica)' },
              ]
            : [{ color: PALETTE.emerald, label: 'Trajectória' }]
        }
      >
        <LabCanvas height={340} draw={draw} ariaLabel="Gráfico da trajectória do projéctil" />
        <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Alcance: <strong className="font-semibold text-slate-800">{formatNumber(result.range, 2)} m</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Altura máxima: <strong className="font-semibold text-slate-800">{formatNumber(result.maxHeight, 2)} m</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Tempo de voo: <strong className="font-semibold text-slate-800">{formatNumber(result.flightTime, 2)} s</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Velocidade final: <strong className="font-semibold text-slate-800">{formatNumber(result.finalSpeed, 2)} m/s</strong>
          </p>
        </div>
      </ViewCard>

      {reduction !== null && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Alcance sem arrasto</p>
            <p className="mt-1 text-base font-bold text-slate-800">{formatNumber(analytic.range, 2)} m</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Redução do alcance</p>
            <p className="mt-1 text-base font-bold text-rose-600">{formatNumber(reduction, 1)} %</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Tempo de voo sem arrasto</p>
            <p className="mt-1 text-base font-bold text-slate-800">{formatNumber(analytic.flightTime, 2)} s</p>
          </div>
        </div>
      )}
    </div>
  )
}
