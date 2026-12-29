import { PALETTE, drawArrow, drawPill, drawResistor } from '@engilab/simulation-2d'
import { formatNumber, type OhmResult, type ParamValues } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string = PALETTE.ink) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, 3.5, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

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

function smallLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string = PALETTE.slate,
  weight = '600',
) {
  ctx.save()
  ctx.fillStyle = color
  ctx.font = `${weight} 11px Inter, system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y)
  ctx.restore()
}

export function OhmLabView({ result, values }: { result: OhmResult; values: ParamValues }) {
  const vs = Number(values.vs)
  const height = 348

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    const midY = h / 2

    if (result.topology === 'serie') {
      const left = 44
      const right = w - 44
      const top = 96
      const bottom = h - 74
      wire(ctx, [
        [left, top],
        [right, top],
        [right, bottom],
        [left, bottom],
        [left, top],
      ])

      const start = left + 10
      const end = right - 10
      const span = (end - start) / 3
      result.resistors.forEach((resistor, index) => {
        const x1 = start + span * index
        const x2 = x1 + span
        drawResistor(ctx, x1, top, x2, top, PALETTE.emerald, `${resistor.id} · ${resistor.resistance} Ω`)
        smallLabel(ctx, `V = ${resistor.voltage.toFixed(2)} V`, (x1 + x2) / 2, top - 42, PALETTE.emeraldDark)
      })

      // Círculo da fonte desenhado sobre o fio
      ctx.save()
      ctx.beginPath()
      ctx.arc(left, midY, 22, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = PALETTE.ink
      ctx.lineWidth = 2.2
      ctx.stroke()
      ctx.fillStyle = PALETTE.rose
      ctx.font = '700 15px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('+', left, midY - 9)
      ctx.fillStyle = PALETTE.blue
      ctx.fillText('−', left, midY + 9)
      ctx.restore()
      drawPill(ctx, `Vs = ${vs} V`, left + 30, midY, { align: 'left', background: '#0f172a' })

      const bottomMid = (left + right) / 2
      drawArrow(ctx, bottomMid + 32, bottom, bottomMid - 32, bottom, PALETTE.blue, 2.6, 9)
      drawPill(ctx, `I = ${result.totalCurrent.toFixed(3)} A`, bottomMid, bottom - 24, {
        align: 'center',
        background: '#eff6ff',
        color: '#1d4ed8',
      })
    } else if (result.topology === 'paralelo') {
      const srcX = 46
      const railL = srcX + 70
      const railR = w - 34
      const ys = [midY - 92, midY, midY + 92]

      wire(ctx, [
        [srcX, ys[0] ?? midY],
        [railL, ys[0] ?? midY],
      ])
      wire(ctx, [
        [srcX, ys[2] ?? midY],
        [railL, ys[2] ?? midY],
      ])
      wire(ctx, [
        [srcX, ys[0] ?? midY],
        [srcX, ys[2] ?? midY],
      ])
      wire(ctx, [
        [railL, ys[0] ?? midY],
        [railL, ys[2] ?? midY],
      ])
      wire(ctx, [
        [railR, ys[0] ?? midY],
        [railR, ys[2] ?? midY],
      ])

      result.resistors.forEach((resistor, index) => {
        const y = ys[index] ?? midY
        drawResistor(ctx, railL, y, railR, y, PALETTE.emerald, `${resistor.id} · ${resistor.resistance} Ω`)
        smallLabel(
          ctx,
          `V = ${resistor.voltage.toFixed(2)} V · I = ${(resistor.current * 1000).toFixed(2)} mA`,
          (railL + railR) / 2,
          y + 22,
          PALETTE.emeraldDark,
        )
      })

      ctx.save()
      ctx.beginPath()
      ctx.arc(srcX, midY, 21, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = PALETTE.ink
      ctx.lineWidth = 2.2
      ctx.stroke()
      ctx.fillStyle = PALETTE.rose
      ctx.font = '700 15px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('+', srcX, midY - 9)
      ctx.fillStyle = PALETTE.blue
      ctx.fillText('−', srcX, midY + 9)
      ctx.restore()
      drawPill(ctx, `Vs = ${vs} V`, railL + 6, ys[0] === undefined ? midY : (ys[0] ?? midY) + 26, {
        align: 'left',
        background: '#0f172a',
      })
      drawPill(ctx, `IT = ${result.totalCurrent.toFixed(3)} A`, srcX + 26, midY - 36, {
        align: 'left',
        background: '#eff6ff',
        color: '#1d4ed8',
      })
    } else {
      const sx = 46
      const right = w - 36
      const top = 92
      const bottom = h - 70
      const splitX = Math.max(200, w * 0.42)
      const midBranch = top + (bottom - top) * 0.58

      // Ramo principal (fonte + R1)
      wire(ctx, [
        [sx, top],
        [splitX, top],
      ])
      wire(ctx, [
        [sx, top],
        [sx, bottom],
      ])
      wire(ctx, [
        [sx, bottom],
        [right, bottom],
      ])
      wire(ctx, [
        [right, top],
        [right, bottom],
      ])
      // Ligação do nó superior ao ramo inferior (R3)
      wire(ctx, [
        [splitX, top],
        [splitX, midBranch],
      ])

      drawResistor(ctx, sx + 14, top, splitX - 2, top, PALETTE.emerald, `R1 · ${result.resistors[0]?.resistance ?? 0} Ω`)
      drawResistor(ctx, splitX, top, right, top, PALETTE.emerald, `R2 · ${result.resistors[1]?.resistance ?? 0} Ω`)
      drawResistor(ctx, splitX, midBranch, right, midBranch, PALETTE.emerald, `R3 · ${result.resistors[2]?.resistance ?? 0} Ω`)
      dot(ctx, splitX, top)

      const r2 = result.resistors[1]
      const r3 = result.resistors[2]
      if (r2) smallLabel(ctx, `I2 = ${(r2.current * 1000).toFixed(2)} mA`, (splitX + right) / 2, top - 42, PALETTE.emeraldDark)
      if (r3) smallLabel(ctx, `I3 = ${(r3.current * 1000).toFixed(2)} mA`, (splitX + right) / 2, midBranch + 22, PALETTE.emeraldDark)

      ctx.save()
      ctx.beginPath()
      ctx.arc(sx, midY, 21, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = PALETTE.ink
      ctx.lineWidth = 2.2
      ctx.stroke()
      ctx.fillStyle = PALETTE.rose
      ctx.font = '700 15px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('+', sx, midY - 9)
      ctx.fillStyle = PALETTE.blue
      ctx.fillText('−', sx, midY + 9)
      ctx.restore()
      drawPill(ctx, `Vs = ${vs} V`, sx + 28, midY, { align: 'left', background: '#0f172a' })

      const bMid = (sx + right) / 2
      drawArrow(ctx, bMid + 30, bottom, bMid - 30, bottom, PALETTE.blue, 2.6, 9)
      drawPill(ctx, `I = ${result.totalCurrent.toFixed(3)} A`, bMid, bottom - 24, {
        align: 'center',
        background: '#eff6ff',
        color: '#1d4ed8',
      })
    }
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title="Esquema do circuito"
        subtitle="Os valores junto aos componentes actualizam-se em tempo real."
      >
        <LabCanvas height={height} draw={draw} ariaLabel={`Circuito em ${result.topology}`} />
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs font-semibold text-slate-700">
          {result.formula}
        </p>
      </ViewCard>

      <ViewCard title="Leituras por resistência">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400">
                <th className="py-2 pr-3 font-semibold">Resistência</th>
                <th className="py-2 pr-3 text-right font-semibold">R (Ω)</th>
                <th className="py-2 pr-3 text-right font-semibold">V (V)</th>
                <th className="py-2 pr-3 text-right font-semibold">I (mA)</th>
                <th className="py-2 text-right font-semibold">P (W)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.resistors.map((resistor) => (
                <tr key={resistor.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-800">{resistor.id}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-slate-600">{resistor.resistance}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-slate-600">{resistor.voltage.toFixed(3)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-slate-600">
                    {(resistor.current * 1000).toFixed(3)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-600">{formatNumber(resistor.power, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ViewCard>
    </div>
  )
}
