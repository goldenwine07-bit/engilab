import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type OhmTopology = 'serie' | 'paralelo' | 'mista'

export type OhmParams = {
  topology: OhmTopology
  vs: number
  r1: number
  r2: number
  r3: number
}

export interface ResistorReading {
  id: 'R1' | 'R2' | 'R3'
  resistance: number
  voltage: number
  current: number
  power: number
}

export interface OhmResult {
  topology: OhmTopology
  equivalentResistance: number
  totalCurrent: number
  totalPower: number
  parallelEquivalent: number | null
  resistors: ResistorReading[]
  formula: string
}

export const OHM_LAB: LabMetadata = {
  id: 'lei-ohm-associacoes',
  area: 'electronica',
  mode: '2D',
  difficulty: 'Iniciante',
  durationMinutes: 20,
  title: 'Lei de Ohm e Associações de Resistências',
  summary:
    'Analise circuitos em série, em paralelo e mistos, medindo tensão, corrente e potência em cada resistência.',
  objectives: [
    'Aplicar a Lei de Ohm e as leis de Kirchhoff a associações de resistências.',
    'Determinar a resistência equivalente em montagens em série, em paralelo e mistas.',
    'Relacionar a tensão, a corrente e a potência dissipada em cada componente.',
    'Verificar a conservação da energia num circuito resistivo de corrente contínua.',
  ],
  theory: [
    'Num circuito resistivo de corrente contínua, a Lei de Ohm estabelece que a diferença de potencial V entre os terminais de uma resistência é directamente proporcional à corrente I que a percorre: V = R·I. A potência dissipada por efeito de Joule é P = V·I = R·I².',
    'Numa associação em série, a corrente é comum a todos os resistores e a resistência equivalente é a soma das resistências individuais. Numa associação em paralelo, todos os resistores suportam a mesma tensão e o inverso da resistência equivalente é a soma dos inversos das resistências.',
    'Numa associação mista, simplifica-se o circuito por partes: calcula-se primeiro a resistência equivalente do grupo em paralelo e soma-se depois a resistência que está em série com esse grupo. A Lei de Kirchhoff das tensões garante que a soma das quedas de tensão ao longo da malha é igual à tensão da fonte.',
  ],
  procedure: [
    'Seleccione a topologia do circuito: série, paralelo ou mista.',
    'Ajuste a tensão da fonte e os valores das resistências R1, R2 e R3.',
    'Observe a resistência equivalente e a corrente total fornecida pela fonte.',
    'Compare a tensão e a corrente em cada resistor e confirme que a soma das potências é igual à potência total.',
    'Registe uma experiência no projecto com os parâmetros usados, para reproduzir os cálculos.',
  ],
  formulas: [
    { expression: 'V = R · I', description: 'Lei de Ohm para cada resistência.' },
    { expression: 'R_série = R1 + R2 + R3', description: 'Resistência equivalente em série.' },
    {
      expression: '1 / R_paralelo = 1/R1 + 1/R2 + 1/R3',
      description: 'Resistência equivalente em paralelo.',
    },
    {
      expression: 'R_mista = R1 + (R2 · R3) / (R2 + R3)',
      description: 'R2 em paralelo com R3, em série com R1.',
    },
    { expression: 'P = V · I = R · I²', description: 'Potência dissipada por efeito de Joule.' },
  ],
  references: [
    'Halliday, D., Resnick, R. & Walker, J. — Fundamentals of Physics, 11.ª ed., Wiley, 2018.',
    'Nilsson, J. W. & Riedel, S. A. — Electric Circuits, 11.ª ed., Pearson, 2019.',
    'Alexander, C. K. & Sadiku, M. N. O. — Fundamentals of Electric Circuits, 7.ª ed., McGraw-Hill, 2021.',
  ],
  parameters: [
    {
      kind: 'select',
      key: 'topology',
      label: 'Topologia do circuito',
      defaultValue: 'serie',
      options: [
        { label: 'Série', value: 'serie' },
        { label: 'Paralelo', value: 'paralelo' },
        { label: 'Mista (R1 + R2//R3)', value: 'mista' },
      ],
    },
    { kind: 'number', key: 'vs', label: 'Tensão da fonte', unit: 'V', min: 1, max: 24, step: 0.5, defaultValue: 12 },
    { kind: 'number', key: 'r1', label: 'Resistência R1', unit: 'Ω', min: 10, max: 1000, step: 10, defaultValue: 100 },
    { kind: 'number', key: 'r2', label: 'Resistência R2', unit: 'Ω', min: 10, max: 1000, step: 10, defaultValue: 220 },
    { kind: 'number', key: 'r3', label: 'Resistência R3', unit: 'Ω', min: 10, max: 1000, step: 10, defaultValue: 330 },
  ],
}

export function computeOhm(params: OhmParams): OhmResult {
  const { topology } = params
  assertValid(
    topology === 'serie' || topology === 'paralelo' || topology === 'mista',
    'Topologia inválida. Escolha série, paralelo ou mista.',
  )
  const vs = requireInRange(params.vs, 'Tensão da fonte', 1, 24)
  const r1 = requireInRange(params.r1, 'Resistência R1', 10, 1000)
  const r2 = requireInRange(params.r2, 'Resistência R2', 10, 1000)
  const r3 = requireInRange(params.r3, 'Resistência R3', 10, 1000)

  if (topology === 'serie') {
    const eq = r1 + r2 + r3
    const current = vs / eq
    const resistors: ResistorReading[] = [
      { id: 'R1', resistance: r1, voltage: current * r1, current, power: current * current * r1 },
      { id: 'R2', resistance: r2, voltage: current * r2, current, power: current * current * r2 },
      { id: 'R3', resistance: r3, voltage: current * r3, current, power: current * current * r3 },
    ]
    return {
      topology,
      equivalentResistance: eq,
      totalCurrent: current,
      totalPower: vs * current,
      parallelEquivalent: null,
      resistors,
      formula: 'Req = R1 + R2 + R3',
    }
  }

  if (topology === 'paralelo') {
    const eq = 1 / (1 / r1 + 1 / r2 + 1 / r3)
    const totalCurrent = vs / eq
    const resistors: ResistorReading[] = [
      { id: 'R1', resistance: r1, voltage: vs, current: vs / r1, power: (vs * vs) / r1 },
      { id: 'R2', resistance: r2, voltage: vs, current: vs / r2, power: (vs * vs) / r2 },
      { id: 'R3', resistance: r3, voltage: vs, current: vs / r3, power: (vs * vs) / r3 },
    ]
    return {
      topology,
      equivalentResistance: eq,
      totalCurrent,
      totalPower: vs * totalCurrent,
      parallelEquivalent: eq,
      resistors,
      formula: '1/Req = 1/R1 + 1/R2 + 1/R3',
    }
  }

  const parallel = (r2 * r3) / (r2 + r3)
  const eq = r1 + parallel
  const current = vs / eq
  const v1 = current * r1
  const vParallel = current * parallel
  const i2 = vParallel / r2
  const i3 = vParallel / r3
  const resistors: ResistorReading[] = [
    { id: 'R1', resistance: r1, voltage: v1, current, power: current * current * r1 },
    { id: 'R2', resistance: r2, voltage: vParallel, current: i2, power: i2 * i2 * r2 },
    { id: 'R3', resistance: r3, voltage: vParallel, current: i3, power: i3 * i3 * r3 },
  ]
  return {
    topology,
    equivalentResistance: eq,
    totalCurrent: current,
    totalPower: vs * current,
    parallelEquivalent: parallel,
    resistors,
    formula: 'Req = R1 + (R2·R3)/(R2 + R3)',
  }
}

export function summarizeOhm(result: OhmResult): SummaryItem[] {
  return [
    { label: 'Resistência equivalente', value: result.equivalentResistance.toFixed(1), unit: 'Ω', highlight: true },
    { label: 'Corrente total', value: result.totalCurrent.toFixed(3), unit: 'A' },
    { label: 'Potência total', value: result.totalPower.toFixed(2), unit: 'W' },
  ]
}

/** Converte parâmetros genéricos (ex.: vindos da interface) para o tipo do simulador. */
export function ohmParamsFrom(values: ParamValues): OhmParams {
  return {
    topology: values.topology as OhmTopology,
    vs: Number(values.vs),
    r1: Number(values.r1),
    r2: Number(values.r2),
    r3: Number(values.r3),
  }
}
