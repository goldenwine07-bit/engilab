import {
  clamp,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type OscillatorParams = {
  m: number
  k: number
  c: number
  x0: number
  v0: number
}

export interface OscillatorPoint {
  t: number
  x: number
  v: number
  energy: number
}

export interface OscillatorResult {
  m: number
  k: number
  c: number
  x0: number
  v0: number
  omega0: number
  dampingRatio: number
  regime: 'Subamortecido' | 'Criticamente amortecido' | 'Sobreamortecido'
  dampedOmega: number | null
  period: number | null
  duration: number
  initialEnergy: number
  finalEnergy: number
  energyRatio: number
  maxDisplacement: number
  series: OscillatorPoint[]
}

export const OSCILLATOR_LAB: LabMetadata = {
  id: 'sistema-massa-mola',
  area: 'mecanica',
  mode: '3D',
  difficulty: 'Avançado',
  durationMinutes: 30,
  title: 'Sistema Massa-Mola Amortecido',
  summary:
    'Explore oscilações livres com amortecimento viscoso, identifique o regime de amortecimento e analise a dissipação de energia.',
  objectives: [
    'Determinar a frequência natural e o factor de amortecimento de um sistema massa-mola.',
    'Distinguir os regimes subamortecido, criticamente amortecido e sobreamortecido.',
    'Interpretar a evolução da posição, velocidade e energia mecânica ao longo do tempo.',
    'Observar a resposta do sistema em visualização 2D e 3D.',
  ],
  theory: [
    'Um bloco de massa m ligado a uma mola de rigidez k e sujeito a uma força de amortecimento viscoso proporcional à velocidade (F = −c·v) obedece à equação diferencial m·x″ + c·x′ + k·x = 0.',
    'A frequência natural não amortecida é ω0 = √(k/m) e o factor de amortecimento é ζ = c/(2·√(k·m)). Quando ζ < 1 o sistema é subamortecido e oscila com frequência amortecida ωd = ω0·√(1 − ζ²) e período T = 2π/ωd, com amplitude a decair exponencialmente. Quando ζ = 1 o sistema é criticamente amortecido (regresso mais rápido sem oscilar); quando ζ > 1 é sobreamortecido.',
    'A energia mecânica é E(t) = ½·k·x² + ½·m·v². Com amortecimento, a energia diminui ao longo do tempo, convertida em calor. A solução aqui apresentada é exacta para cada regime e é amostrada em 600 pontos.',
  ],
  procedure: [
    'Defina a massa, a rigidez da mola, o coeficiente de amortecimento e as condições iniciais x0 e v0.',
    'Observe o factor de amortecimento ζ e o regime identificado pelo simulador.',
    'Analise o gráfico de x(t) e a diminuição da energia mecânica ao longo do tempo.',
    'Varie c até atingir o amortecimento crítico (ζ = 1) e compare com os regimes vizinhos.',
    'Active a vista 3D para visualizar o oscilador e registe a experiência.',
  ],
  formulas: [
    { expression: 'ω0 = √(k / m)', description: 'Frequência angular natural.' },
    { expression: 'ζ = c / (2·√(k·m))', description: 'Factor de amortecimento.' },
    { expression: 'ωd = ω0·√(1 − ζ²);  T = 2π / ωd', description: 'Frequência e período no regime subamortecido.' },
    { expression: 'm·x″ + c·x′ + k·x = 0', description: 'Equação do movimento do oscilador amortecido.' },
    { expression: 'E(t) = ½·k·x² + ½·m·v²', description: 'Energia mecânica total.' },
  ],
  references: [
    'Hibbeler, R. C. — Engineering Mechanics: Dynamics, 15.ª ed., Pearson, 2022.',
    'Rao, S. S. — Mechanical Vibrations, 6.ª ed., Pearson, 2018.',
    'Taylor, J. R. — Classical Mechanics, University Science Books, 2005.',
  ],
  parameters: [
    { kind: 'number', key: 'm', label: 'Massa', unit: 'kg', min: 0.1, max: 20, step: 0.1, defaultValue: 1 },
    { kind: 'number', key: 'k', label: 'Rigidez da mola', unit: 'N/m', min: 1, max: 500, step: 1, defaultValue: 20 },
    { kind: 'number', key: 'c', label: 'Coeficiente de amortecimento', unit: 'N·s/m', min: 0, max: 50, step: 0.1, defaultValue: 0.5 },
    { kind: 'number', key: 'x0', label: 'Deslocamento inicial', unit: 'm', min: 0.05, max: 2, step: 0.05, defaultValue: 0.5 },
    { kind: 'number', key: 'v0', label: 'Velocidade inicial', unit: 'm/s', min: -2, max: 2, step: 0.1, defaultValue: 0 },
  ],
}

interface Motion {
  x: (t: number) => number
  v: (t: number) => number
}

function buildMotion(m: number, k: number, c: number, x0: number, v0: number): {
  motion: Motion
  omega0: number
  zeta: number
  omegaD: number | null
  period: number | null
  regime: OscillatorResult['regime']
  duration: number
} {
  const omega0 = Math.sqrt(k / m)
  const zeta = c / (2 * Math.sqrt(k * m))

  if (zeta < 1 - 1e-9) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta)
    const a = zeta * omega0
    const A = x0
    const B = (v0 + a * x0) / omegaD
    const period = (2 * Math.PI) / omegaD
    const duration = clamp(4 * period, 1, 60)
    return {
      omega0,
      zeta,
      omegaD,
      period,
      regime: 'Subamortecido',
      duration,
      motion: {
        x: (t) => Math.exp(-a * t) * (A * Math.cos(omegaD * t) + B * Math.sin(omegaD * t)),
        v: (t) =>
          Math.exp(-a * t) * (v0 * Math.cos(omegaD * t) - ((a * v0 + omega0 * omega0 * x0) / omegaD) * Math.sin(omegaD * t)),
      },
    }
  }

  if (zeta <= 1 + 1e-9) {
    const A = x0
    const B = v0 + omega0 * x0
    const duration = clamp(10 / omega0, 1, 60)
    return {
      omega0,
      zeta: 1,
      omegaD: null,
      period: null,
      regime: 'Criticamente amortecido',
      duration,
      motion: {
        x: (t) => (A + B * t) * Math.exp(-omega0 * t),
        v: (t) => (B - omega0 * (A + B * t)) * Math.exp(-omega0 * t),
      },
    }
  }

  const root = Math.sqrt(zeta * zeta - 1)
  const r1 = -omega0 * (zeta - root)
  const r2 = -omega0 * (zeta + root)
  const C1 = (v0 - r2 * x0) / (r1 - r2)
  const C2 = x0 - C1
  const slowTau = -1 / r1
  const duration = clamp(8 * slowTau, 1, 120)
  return {
    omega0,
    zeta,
    omegaD: null,
    period: null,
    regime: 'Sobreamortecido',
    duration,
    motion: {
      x: (t) => C1 * Math.exp(r1 * t) + C2 * Math.exp(r2 * t),
      v: (t) => C1 * r1 * Math.exp(r1 * t) + C2 * r2 * Math.exp(r2 * t),
    },
  }
}

export function computeOscillator(params: OscillatorParams): OscillatorResult {
  const m = requireInRange(params.m, 'Massa', 0.1, 20)
  const k = requireInRange(params.k, 'Rigidez da mola', 1, 500)
  const c = requireInRange(params.c, 'Coeficiente de amortecimento', 0, 50)
  const x0 = requireInRange(params.x0, 'Deslocamento inicial', 0.05, 2)
  const v0 = requireInRange(params.v0, 'Velocidade inicial', -2, 2)

  const built = buildMotion(m, k, c, x0, v0)
  const { motion, duration } = built
  const samples = 600
  const series: OscillatorPoint[] = []
  let maxDisplacement = 0
  for (let index = 0; index <= samples; index += 1) {
    const t = (duration * index) / samples
    const x = motion.x(t)
    const v = motion.v(t)
    const energy = 0.5 * k * x * x + 0.5 * m * v * v
    maxDisplacement = Math.max(maxDisplacement, Math.abs(x))
    series.push({ t, x, v, energy })
  }

  const initialEnergy = 0.5 * k * x0 * x0 + 0.5 * m * v0 * v0
  const finalEnergy = series[series.length - 1]?.energy ?? initialEnergy

  return {
    m,
    k,
    c,
    x0,
    v0,
    omega0: built.omega0,
    dampingRatio: built.zeta,
    regime: built.regime,
    dampedOmega: built.omegaD,
    period: built.period,
    duration,
    initialEnergy,
    finalEnergy,
    energyRatio: initialEnergy > 0 ? finalEnergy / initialEnergy : 1,
    maxDisplacement,
    series,
  }
}

export function summarizeOscillator(result: OscillatorResult): SummaryItem[] {
  return [
    { label: 'Regime', value: result.regime, highlight: true },
    { label: 'Factor de amortecimento ζ', value: result.dampingRatio.toFixed(3) },
    { label: 'Frequência natural ω0', value: result.omega0.toFixed(3), unit: 'rad/s' },
    {
      label: 'Período amortecido',
      value: result.period === null ? '—' : result.period.toFixed(3),
      unit: result.period === null ? undefined : 's',
    },
    { label: 'Energia final / inicial', value: `${(result.energyRatio * 100).toFixed(1)} %` },
  ]
}

export function oscillatorParamsFrom(values: ParamValues): OscillatorParams {
  return {
    m: Number(values.m),
    k: Number(values.k),
    c: Number(values.c),
    x0: Number(values.x0),
    v0: Number(values.v0),
  }
}
