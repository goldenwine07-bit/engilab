import {
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type FilterParams = {
  r: number
  c: number
  f: number
  vin: number
}

export interface BodePoint {
  f: number
  gain: number
  gainDb: number
  phaseDeg: number
}

export interface WavePoint {
  t: number
  vin: number
  vout: number
}

export interface FilterResult {
  cutoffFrequency: number
  gain: number
  gainDb: number
  phaseDeg: number
  voutAmplitude: number
  voutRms: number
  vinRms: number
  currentAmplitude: number
  tau: number
  bode: BodePoint[]
  waveform: WavePoint[]
}

export const FILTER_LAB: LabMetadata = {
  id: 'filtro-rc',
  area: 'electronica',
  mode: '2D',
  difficulty: 'Avançado',
  durationMinutes: 30,
  title: 'Filtro RC Passa-Baixo em Corrente Alternada',
  summary:
    'Analise a resposta em frequência de um filtro RC passa-baixo e compare o sinal de entrada com o de saída no domínio do tempo.',
  objectives: [
    'Determinar a frequência de corte de um filtro RC passa-baixo.',
    'Calcular o ganho e a fase em função da frequência.',
    'Interpretar diagramas de Bode (magnitude em dB e fase).',
    'Relacionar o desfasamento no domínio do tempo com a resposta em frequência.',
  ],
  theory: [
    'Num filtro RC passa-baixo, a saída é recolhida aos terminais do condensador. Em corrente alternada sinusoidal, a impedância do condensador é Zc = 1/(jωC), pelo que a função de transferência é H(jω) = 1 / (1 + jωRC).',
    'A frequência de corte fc = 1/(2πRC) é o ponto em que o módulo do ganho vale 1/√2 (aproximadamente −3 dB) e a fase é −45°. Para frequências muito abaixo de fc, o sinal passa praticamente inalterado; para frequências muito acima, é fortemente atenuado (−20 dB por década).',
    'No domínio do tempo, a sinusóide de saída tem amplitude igual ao ganho vezes a amplitude de entrada e está atrasada em relação à entrada de um ângulo φ = −arctan(f/fc). O osciloscópio virtual mostra as duas formas de onda sobrepostas.',
  ],
  procedure: [
    'Ajuste os valores de R e C e observe o deslocamento da frequência de corte.',
    'Seleccione uma frequência de teste e compare-a com fc.',
    'Analise o diagrama de Bode e localize o ponto de −3 dB e o desfasamento de −45°.',
    'Alterne para o osciloscópio virtual e meça a amplitude e o atraso do sinal de saída.',
    'Registe a experiência num projecto para documentar a análise em frequência.',
  ],
  formulas: [
    { expression: 'fc = 1 / (2π · R · C)', description: 'Frequência de corte do filtro RC.' },
    { expression: '|H(f)| = 1 / √(1 + (f/fc)²)', description: 'Ganho de tensão em função da frequência.' },
    { expression: 'Ganho (dB) = 20 · log10 |H(f)|', description: 'Magnitude no diagrama de Bode.' },
    { expression: 'φ = −arctan(f / fc)', description: 'Desfasamento entre a saída e a entrada.' },
    { expression: 'Vout = Vin · |H(f)|', description: 'Amplitude da tensão de saída.' },
  ],
  references: [
    'Sedra, A. S. & Smith, K. C. — Microelectronic Circuits, 8.ª ed., Oxford University Press, 2019.',
    'Nilsson, J. W. & Riedel, S. A. — Electric Circuits, 11.ª ed., Pearson, 2019.',
    'Horowitz, P. & Hill, W. — The Art of Electronics, 3.ª ed., Cambridge University Press, 2015.',
  ],
  parameters: [
    { kind: 'number', key: 'r', label: 'Resistência R', unit: 'Ω', min: 100, max: 100000, step: 100, defaultValue: 1000 },
    { kind: 'number', key: 'c', label: 'Capacidade C', unit: 'µF', min: 0.01, max: 100, step: 0.01, defaultValue: 1 },
    { kind: 'number', key: 'f', label: 'Frequência do sinal', unit: 'Hz', min: 1, max: 100000, step: 1, defaultValue: 1000 },
    { kind: 'number', key: 'vin', label: 'Amplitude de entrada', unit: 'V', min: 0.1, max: 20, step: 0.1, defaultValue: 10 },
  ],
}

export function computeFilter(params: FilterParams): FilterResult {
  const r = requireInRange(params.r, 'Resistência R', 100, 100000)
  const cMicro = requireInRange(params.c, 'Capacidade C', 0.01, 100)
  const f = requireInRange(params.f, 'Frequência', 1, 100000)
  const vin = requireInRange(params.vin, 'Amplitude de entrada', 0.1, 20)

  const c = cMicro * 1e-6
  const tau = r * c
  const fc = 1 / (2 * Math.PI * tau)
  const ratio = f / fc
  const gain = 1 / Math.sqrt(1 + ratio * ratio)
  const gainDb = 20 * Math.log10(gain)
  const phaseRad = -Math.atan(ratio)
  const phaseDeg = (phaseRad * 180) / Math.PI
  const voutAmplitude = vin * gain
  // |Z| = R / gain  =>  I = Vin / |Z| = Vin * gain / R
  const currentAmplitude = (vin * gain) / r

  const bode: BodePoint[] = []
  const samples = 180
  for (let index = 0; index <= samples; index += 1) {
    const frequency = fc * 10 ** (-3 + (6 * index) / samples)
    const rho = frequency / fc
    const magnitude = 1 / Math.sqrt(1 + rho * rho)
    bode.push({
      f: frequency,
      gain: magnitude,
      gainDb: 20 * Math.log10(magnitude),
      phaseDeg: (-Math.atan(rho) * 180) / Math.PI,
    })
  }

  const waveform: WavePoint[] = []
  const points = 160
  for (let index = 0; index <= points; index += 1) {
    const t = (2 / f) * (index / points)
    const angle = 2 * Math.PI * f * t
    waveform.push({
      t,
      vin: vin * Math.sin(angle),
      vout: voutAmplitude * Math.sin(angle + phaseRad),
    })
  }

  return {
    cutoffFrequency: fc,
    gain,
    gainDb,
    phaseDeg,
    voutAmplitude,
    voutRms: voutAmplitude / Math.SQRT2,
    vinRms: vin / Math.SQRT2,
    currentAmplitude,
    tau,
    bode,
    waveform,
  }
}

function formatFrequency(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 1 : 2)} kHz`
  return `${value.toFixed(value >= 100 ? 1 : 2)} Hz`
}

export function summarizeFilter(result: FilterResult): SummaryItem[] {
  return [
    { label: 'Frequência de corte fc', value: formatFrequency(result.cutoffFrequency), highlight: true },
    { label: 'Ganho', value: result.gain.toFixed(4), unit: `(${result.gainDb.toFixed(2)} dB)` },
    { label: 'Desfasamento', value: result.phaseDeg.toFixed(1), unit: '°' },
    { label: 'Amplitude de saída', value: result.voutAmplitude.toFixed(2), unit: 'V' },
  ]
}

export function filterParamsFrom(values: ParamValues): FilterParams {
  return {
    r: Number(values.r),
    c: Number(values.c),
    f: Number(values.f),
    vin: Number(values.vin),
  }
}
