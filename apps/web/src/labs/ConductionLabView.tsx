import { PALETTE, drawPill, formatTick, niceTicks } from '@engilab/simulation-2d'
import { formatNumber, type ConductionResult, type ParamValues } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

const LAYERS = [
  { name: 'Alvenaria', color: '#e2e8f0', stroke: '#cbd5e1', kKey: 'k1', lKey: 'l1' },
  { name: 'Isolamento', color: '#fef3c7', stroke: '#fde68a', kKey: 'k2', lKey: 'l2' },
  { name: 'Aço', color: '#dbeafe', stroke: '#bfdbfe', kKey: 'k3', lKey: 'l3' },
] as const

export function ConductionLabView({ result, values }: { result: ConductionResult; values: ParamValues }) {
  const thicknesses = [
    result.layerBoundaries[0],
    result.layerBoundaries[1] - result.layerBoundaries[0],
    result.layerBoundaries[2] - result.layerBoundaries[1],
  ]
  const ticksT = [result.interfaceTemperatures[0], result.interfaceTemperatures[1]]
  const drops = [
    result.tHot - ticksT[0],
    ticksT[0] - ticksT[1],
    ticksT[1] - result.tCold,
  ]

  const drawProfile = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)

    const left = 58
    const right = 24
    const top = 26
    const bottom = 46
    const plotW = w - left - right
    const plotH = h - top - bottom
    const total = Math.max(result.totalThickness, 1e-6)
    const tSpan = Math.max(result.tHot - result.tCold, 1e-6)
    const yMin = result.tCold - tSpan * 0.1
    const yMax = result.tHot + tSpan * 0.1

    const mapX = (x: number) => left + (x / total) * plotW
    const mapY = (t: number) => top + ((yMax - t) / (yMax - yMin)) * plotH

    // Camadas
    let previous = 0
    result.layerBoundaries.forEach((boundary, index) => {
      const layer = LAYERS[index] ?? LAYERS[0]
      const x1 = mapX(previous)
      const x2 = mapX(boundary)
      ctx.fillStyle = layer.color
      ctx.fillRect(x1, top, x2 - x1, plotH)
      ctx.strokeStyle = layer.stroke
      ctx.lineWidth = 1
      ctx.strokeRect(x1, top, x2 - x1, plotH)
      previous = boundary
    })

    // Grelha horizontal e rótulos do eixo Y
    const yTicks = niceTicks(yMin, yMax, 5).filter((tick) => tick >= yMin && tick <= yMax)
    ctx.font = '11px Inter, system-ui, sans-serif'
    for (const tick of yTicks) {
      const y = mapY(tick)
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(left, y)
      ctx.lineTo(left + plotW, y)
      ctx.stroke()
      ctx.fillStyle = PALETTE.slate
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${formatTick(tick)}`, left - 8, y)
    }

    // Eixo X (espessura)
    ctx.fillStyle = PALETTE.slate
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText('0', left, top + plotH + 8)
    result.layerBoundaries.forEach((boundary, index) => {
      const x = mapX(boundary)
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)'
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x, top + plotH)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = PALETTE.slate
      ctx.fillText(`${formatTick(boundary)}`, x, top + plotH + 8)
      void index
    })

    // Perfil de temperatura
    ctx.save()
    ctx.beginPath()
    ctx.rect(left, top, plotW, plotH)
    ctx.clip()
    ctx.beginPath()
    result.series.forEach((point, index) => {
      const x = mapX(point.x)
      const y = mapY(point.temperature)
      if (index === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.strokeStyle = PALETTE.emerald
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()
    ctx.restore()

    // Pontos das interfaces
    result.layerBoundaries.slice(0, 2).forEach((boundary, index) => {
      const x = mapX(boundary)
      const y = mapY(ticksT[index] ?? result.tCold)
      ctx.beginPath()
      ctx.arc(x, y, 4.5, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = PALETTE.emeraldDark
      ctx.lineWidth = 2.2
      ctx.stroke()
    })

    drawPill(ctx, `${formatNumber(result.tHot, 0)} °C`, left + 8, mapY(result.tHot), {
      align: 'left',
      background: '#fef2f2',
      color: '#b91c1c',
    })
    drawPill(ctx, `${formatNumber(result.tCold, 0)} °C`, left + plotW - 8, mapY(result.tCold), {
      align: 'right',
      background: '#eff6ff',
      color: '#1d4ed8',
    })

    // Títulos dos eixos
    ctx.fillStyle = PALETTE.slate
    ctx.font = '600 11px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText('x — espessura (m)', left + plotW / 2, h - 4)
    ctx.save()
    ctx.translate(13, top + plotH / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.textBaseline = 'top'
    ctx.fillText('Temperatura (°C)', 0, 0)
    ctx.restore()
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title="Perfil de temperatura na parede composta"
        subtitle="Cada faixa representa uma camada; a inclinação do perfil é tanto maior quanto menor for a condutividade térmica da camada."
        legend={LAYERS.map((layer) => ({ color: layer.color, label: layer.name }))}
      >
        <LabCanvas height={330} draw={drawProfile} ariaLabel="Perfil de temperatura através das três camadas da parede" />
        <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Fluxo de calor: <strong className="font-semibold text-slate-800">{formatNumber(result.heatRate, 2)} W</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Fluxo por área: <strong className="font-semibold text-slate-800">{formatNumber(result.heatFlux, 2)} W/m²</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Coeficiente global U: <strong className="font-semibold text-slate-800">{formatNumber(result.uValue, 3)} W/(m²·K)</strong>
          </p>
        </div>
      </ViewCard>

      <div className="grid gap-3 md:grid-cols-3">
        {LAYERS.map((layer, index) => {
          const k = Number(values[layer.kKey])
          const l = thicknesses[index] ?? 0
          const r = result.resistances[index] ?? 0
          return (
            <div key={layer.name} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full ring-1 ring-slate-300" style={{ backgroundColor: layer.color }} aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">
                  {index + 1}. {layer.name}
                </h3>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div>
                  <dt className="text-slate-500">Condutividade k</dt>
                  <dd className="font-semibold text-slate-800">{Number.isFinite(k) ? `${formatNumber(k, 3)} W/(m·K)` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Espessura L</dt>
                  <dd className="font-semibold text-slate-800">{formatNumber(l, 3)} m</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Resistência R</dt>
                  <dd className="font-semibold text-slate-800">{formatNumber(r, 4)} K/W</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Queda de temperatura</dt>
                  <dd className="font-semibold text-emerald-700">{formatNumber(drops[index] ?? 0, 1)} °C</dd>
                </div>
              </dl>
            </div>
          )
        })}
      </div>
    </div>
  )
}
