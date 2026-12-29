import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type RcMode = 'carga' | 'descarga'

export type RcParams = {
  mode: RcMode
  vs: number
  r: number
  c: number
  v0: number
}

export interface RcPoint {
  t: number
  vc: number
  i: number
}

export interface RcResult {
  mode: RcMode
  tau: number
  steadyVoltage: number
  initialVoltage: number
  vcAtTau: number
  vcAt5Tau: number
  initialCurrent: number
  fiveTauTime: number
  finalEnergy: number
  series: RcPoint[]
}

export const RC_LAB: LabMetadata = {
  id: 'circuito-rc',
  area: 'electronica',
  mode: '2D',
  difficulty: 'Intermédio',
  durationMinutes: 25,
  title: 'Circuito RC: Carga e Descarga do Condensador',
  summary:
    'Estude a evolução temporal da tensão e da corrente num circuito RC e determine a constante de tempo.',
  objectives: [
    'Interpretar a constante de tempo τ = R·C num circuito de primeira ordem.',
    'Descrever a resposta exponencial do condensador durante a carga e a descarga.',
    'Relacionar a tensão, a corrente e a energia armazenada no condensador.',
    'Verificar que, após 5τ, o regime transitório está praticamente concluído.',
  ],
  theory: [
    'Ao aplicar uma tensão contínua a um circuito formado por uma resistência R e um condensador C em série, a corrente inicial é limitada apenas pela resistência. À medida que o condensador acumula carga, a sua tensão aumenta e a corrente diminui exponencialmente.',
    'A constante de tempo τ = R·C caracteriza a velocidade do transitório: ao fim de τ, o condensador atinge 63,2% da variação total; ao fim de 5τ, atinge mais de 99,3%. Durante a descarga, a tensão inicial decai exponencialmente para zero com a mesma constante de tempo.',
    'A energia electrostática armazenada no condensador é W = ½·C·V². A resolução usa a solução analítica exacta da equação diferencial do circuito, pelo que os valores apresentados coincidem com a teoria.',
  ],
  procedure: [
    'Escolha o modo de operação: carga ou descarga do condensador.',
    'Defina a tensão da fonte, a resistência R, a capacidade C e a tensão inicial do condensador.',
    'Identifique a constante de tempo τ e observe os marcadores em τ e 5τ no gráfico.',
    'Compare a evolução da tensão Vc(t) com a corrente i(t) e estime o tempo de carga/descarga.',
    'Guarde a experiência com os parâmetros utilizados para discussão no relatório.',
  ],
  formulas: [
    { expression: 'τ = R · C', description: 'Constante de tempo do circuito RC (segundos).' },
    {
      expression: 'Vc(t) = V∞ + (V0 − V∞) · e^(−t/τ)',
      description: 'Tensão no condensador; V∞ = Vs na carga e 0 na descarga.',
    },
    {
      expression: 'i(t) = ((V∞ − V0) / R) · e^(−t/τ)',
      description: 'Corrente no circuito (sinal positivo na carga).',
    },
    { expression: 'W = ½ · C · V²', description: 'Energia electrostática armazenada no condensador.' },
  ],
  references: [
    'Nilsson, J. W. & Riedel, S. A. — Electric Circuits, 11.ª ed., Pearson, 2019.',
    'Alexander, C. K. & Sadiku, M. N. O. — Fundamentals of Electric Circuits, 7.ª ed., McGraw-Hill, 2021.',
    'Boylestad, R. L. — Introductory Circuit Analysis, 13.ª ed., Pearson, 2016.',
  ],
  parameters: [
    {
      kind: 'select',
      key: 'mode',
      label: 'Modo de operação',
      defaultValue: 'carga',
      options: [
        { label: 'Carga do condensador', value: 'carga' },
        { label: 'Descarga do condensador', value: 'descarga' },
      ],
    },
    { kind: 'number', key: 'vs', label: 'Tensão da fonte', unit: 'V', min: 1, max: 24, step: 0.5, defaultValue: 12 },
    { kind: 'number', key: 'r', label: 'Resistência', unit: 'Ω', min: 100, max: 10000, step: 100, defaultValue: 1000 },
    { kind: 'number', key: 'c', label: 'Capacidade', unit: 'µF', min: 1, max: 1000, step: 1, defaultValue: 100 },
    {
      kind: 'number',
      key: 'v0',
      label: 'Tensão inicial no condensador',
      unit: 'V',
      min: 0,
      max: 24,
      step: 0.5,
      defaultValue: 0,
      help: 'Na carga use 0 V; na descarga use a tensão a que o condensador foi carregado.',
    },
  ],
}

export function computeRc(params: RcParams): RcResult {
  assertValid(params.mode === 'carga' || params.mode === 'descarga', 'Modo de operação inválido.')
  const vs = requireInRange(params.vs, 'Tensão da fonte', 1, 24)
  const r = requireInRange(params.r, 'Resistência', 100, 10000)
  const cMicro = requireInRange(params.c, 'Capacidade', 1, 1000)
  const v0 = requireInRange(params.v0, 'Tensão inicial', 0, 24)

  const c = cMicro * 1e-6
  const tau = r * c
  const steady = params.mode === 'carga' ? vs : 0
  const initialCurrent = (steady - v0) / r
  const voltageAt = (t: number) => steady + (v0 - steady) * Math.exp(-t / tau)
  const currentAt = (t: number) => initialCurrent * Math.exp(-t / tau)

  const series: RcPoint[] = []
  const fiveTau = 5 * tau
  for (let index = 0; index <= 200; index += 1) {
    const t = (fiveTau * index) / 200
    series.push({ t, vc: voltageAt(t), i: currentAt(t) })
  }

  return {
    mode: params.mode,
    tau,
    steadyVoltage: steady,
    initialVoltage: v0,
    vcAtTau: voltageAt(tau),
    vcAt5Tau: voltageAt(fiveTau),
    initialCurrent,
    fiveTauTime: fiveTau,
    finalEnergy: 0.5 * c * steady * steady,
    series,
  }
}

export function summarizeRc(result: RcResult): SummaryItem[] {
  return [
    { label: 'Constante de tempo τ', value: (result.tau * 1000).toFixed(1), unit: 'ms', highlight: true },
    { label: 'Vc(τ)', value: result.vcAtTau.toFixed(2), unit: 'V' },
    { label: 'Vc(5τ)', value: result.vcAt5Tau.toFixed(2), unit: 'V' },
    { label: 'Corrente inicial', value: (result.initialCurrent * 1000).toFixed(2), unit: 'mA' },
    { label: 'Tempo de carga/descarga (5τ)', value: result.fiveTauTime.toFixed(3), unit: 's' },
  ]
}

export function rcParamsFrom(values: ParamValues): RcParams {
  return {
    mode: values.mode as RcMode,
    vs: Number(values.vs),
    r: Number(values.r),
    c: Number(values.c),
    v0: Number(values.v0),
  }
}
