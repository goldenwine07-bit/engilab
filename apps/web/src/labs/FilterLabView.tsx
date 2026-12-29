import { PALETTE, drawPlot, formatTick } from '@engilab/simulation-2d'
import { formatNumber, type FilterResult } from '@engilab/shared'
import { LabCanvas, ViewCard } from './canvas'

function formatHz(value: number): string {
  if (value >= 1000) return `${formatTick(value / 1000)} kHz`
  return `${formatTick(value)} Hz`
}

export function FilterLabView({ result }: { result: FilterResult }) {
  const drawBode = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    const minDb = Math.min(-60, Math.floor(result.bode[result.bode.length - 1]?.gainDb ?? -50) - 4)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: result.bode.map((point) => ({ x: point.f, y: point.gainDb })),
          color: PALETTE.emerald,
          width: 2.6,
        },
      ],
      xScale: 'log',
      yRange: [minDb, 4],
      xLabel: 'Frequência (Hz)',
      yLabel: 'Ganho (dB)',
      xTickFormat: formatHz,
      markers: [{ x: result.cutoffFrequency, color: PALETTE.violet, label: `fc = ${formatHz(result.cutoffFrequency)}` }],
    })
  }

  const drawWaveform = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, w, h)
    drawPlot(ctx, w, h, {
      series: [
        {
          points: result.waveform.map((point) => ({ x: point.t * 1000, y: point.vin })),
          color: PALETTE.slate,
          width: 1.8,
          dashed: true,
        },
        {
          points: result.waveform.map((point) => ({ x: point.t * 1000, y: point.vout })),
          color: PALETTE.emerald,
          width: 2.6,
        },
      ],
      xLabel: 't (ms)',
      yLabel: 'Tensão (V)',
      showZeroLine: true,
    })
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title="Diagrama de Bode — magnitude"
        subtitle={`Frequência de corte fc = ${formatHz(result.cutoffFrequency)} · τ = ${formatNumber(result.tau * 1e6, 2)} µs`}
        legend={[
          { color: PALETTE.emerald, label: '|H(f)| em dB' },
          { color: PALETTE.violet, label: 'frequência de corte' },
        ]}
      >
        <LabCanvas height={310} draw={drawBode} ariaLabel="Diagrama de Bode do filtro RC" />
      </ViewCard>

      <ViewCard
        title="Forma de onda (dois períodos)"
        subtitle="Comparação entre o sinal de entrada e a resposta do filtro à frequência seleccionada."
        legend={[
          { color: PALETTE.slate, label: 'Vin' },
          { color: PALETTE.emerald, label: 'Vout' },
        ]}
      >
        <LabCanvas height={270} draw={drawWaveform} ariaLabel="Formas de onda de entrada e saída do filtro RC" />
        <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Amplitude de saída: <strong className="font-semibold text-slate-800">{formatNumber(result.voutAmplitude, 3)} V</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Valor eficaz de saída: <strong className="font-semibold text-slate-800">{formatNumber(result.voutRms, 3)} V</strong>
          </p>
          <p className="rounded-lg bg-slate-50 px-3 py-2">
            Amplitude da corrente: <strong className="font-semibold text-slate-800">{formatNumber(result.currentAmplitude * 1000, 3)} mA</strong>
          </p>
        </div>
      </ViewCard>
    </div>
  )
}
