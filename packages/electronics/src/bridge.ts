import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type BridgeMode = 'divisor' | 'ponte'

export type BridgeParams = {
  mode: BridgeMode
  vs: number
  r1: number
  r2: number
  r3: number
  r4: number
}

export interface BridgeResult {
  mode: BridgeMode
  dividerVoltage: number
  dividerCurrent: number
  dividerPower: number
  va: number
  vb: number
  deltaV: number
  balanced: boolean
  ratioA: number
  ratioB: number
  rThevenin: number
}

export const BRIDGE_LAB: LabMetadata = {
  id: 'divisor-wheatstone',
  area: 'electronica',
  mode: '2D',
  difficulty: 'Intermédio',
  durationMinutes: 25,
  title: 'Divisor de Tensão e Ponte de Wheatstone',
  summary:
    'Calcule a tensão de saída de um divisor resistivo e avalie o equilíbrio de uma ponte de Wheatstone.',
  objectives: [
    'Aplicar a regra do divisor de tensão a duas resistências em série.',
    'Determinar as tensões nos pontos médios de uma ponte de Wheatstone.',
    'Reconhecer a condição de equilíbrio da ponte (R1/R2 = R3/R4).',
    'Interpretar a tensão de desequilíbrio e a resistência de Thévenin vista pela carga.',
  ],
  theory: [
    'Um divisor de tensão é formado por duas resistências em série ligadas a uma fonte. A tensão aos terminais de R2 é uma fracção da tensão da fonte determinada pela razão entre R2 e a resistência total: Vout = Vs · R2 / (R1 + R2).',
    'A ponte de Wheatstone é constituída por dois ramos em paralelo, cada um com um divisor resistivo (R1–R2 e R3–R4). A tensão de desequilíbrio ΔV = Va − Vb é nula quando as relações entre as resistências dos dois ramos são iguais: R1/R2 = R3/R4, ou seja, R1·R4 = R2·R3.',
    'Quando a ponte está em equilíbrio, não circula corrente num eventual galvanómetro ligado entre os pontos médios. Fora do equilíbrio, a tensão ΔV indica o sentido do desequilíbrio e é usada em instrumentação para medir resistências desconhecidas.',
  ],
  procedure: [
    'Seleccione o modo divisor de tensão ou ponte de Wheatstone.',
    'Ajuste a tensão da fonte e as quatro resistências da montagem.',
    'No modo divisor, compare Vout com o valor previsto pela fórmula.',
    'No modo ponte, procure a condição de equilíbrio alterando R4 e observe ΔV e as razões R1/R2 e R3/R4.',
    'Registe a experiência com os valores que colocam a ponte em equilíbrio.',
  ],
  formulas: [
    { expression: 'Vout = Vs · R2 / (R1 + R2)', description: 'Regra do divisor de tensão.' },
    { expression: 'Va = Vs · R2 / (R1 + R2);  Vb = Vs · R4 / (R3 + R4)', description: 'Tensões nos pontos médios da ponte.' },
    { expression: 'ΔV = Va − Vb', description: 'Tensão de desequilíbrio da ponte.' },
    { expression: 'R1 / R2 = R3 / R4', description: 'Condição de equilíbrio da ponte de Wheatstone.' },
    { expression: 'RTh = (R1 // R2) + (R3 // R4)', description: 'Resistência de Thévenin entre os pontos médios (fonte curto-circuitada).' },
  ],
  references: [
    'Nilsson, J. W. & Riedel, S. A. — Electric Circuits, 11.ª ed., Pearson, 2019.',
    'Boylestad, R. L. — Introductory Circuit Analysis, 13.ª ed., Pearson, 2016.',
    'Northrop, R. B. — Introduction to Instrumentation and Measurements, 3.ª ed., CRC Press, 2014.',
  ],
  parameters: [
    {
      kind: 'select',
      key: 'mode',
      label: 'Montagem',
      defaultValue: 'ponte',
      options: [
        { label: 'Divisor de tensão', value: 'divisor' },
        { label: 'Ponte de Wheatstone', value: 'ponte' },
      ],
    },
    { kind: 'number', key: 'vs', label: 'Tensão da fonte', unit: 'V', min: 1, max: 24, step: 0.5, defaultValue: 12 },
    { kind: 'number', key: 'r1', label: 'Resistência R1', unit: 'Ω', min: 10, max: 1000, step: 10, defaultValue: 100 },
    { kind: 'number', key: 'r2', label: 'Resistência R2', unit: 'Ω', min: 10, max: 1000, step: 10, defaultValue: 200 },
    { kind: 'number', key: 'r3', label: 'Resistência R3', unit: 'Ω', min: 10, max: 1000, step: 10, defaultValue: 150 },
    { kind: 'number', key: 'r4', label: 'Resistência R4', unit: 'Ω', min: 10, max: 1000, step: 10, defaultValue: 300 },
  ],
}

export function computeBridge(params: BridgeParams): BridgeResult {
  assertValid(params.mode === 'divisor' || params.mode === 'ponte', 'Montagem inválida.')
  const vs = requireInRange(params.vs, 'Tensão da fonte', 1, 24)
  const r1 = requireInRange(params.r1, 'Resistência R1', 10, 1000)
  const r2 = requireInRange(params.r2, 'Resistência R2', 10, 1000)
  const r3 = requireInRange(params.r3, 'Resistência R3', 10, 1000)
  const r4 = requireInRange(params.r4, 'Resistência R4', 10, 1000)

  const dividerVoltage = (vs * r2) / (r1 + r2)
  const dividerCurrent = vs / (r1 + r2)
  const dividerPower = vs * dividerCurrent
  const va = dividerVoltage
  const vb = (vs * r4) / (r3 + r4)
  const deltaV = va - vb
  const parallel12 = (r1 * r2) / (r1 + r2)
  const parallel34 = (r3 * r4) / (r3 + r4)
  const rThevenin = parallel12 + parallel34
  const ratioA = r1 / r2
  const ratioB = r3 / r4
  const balanced = Math.abs(deltaV) < 1e-9

  return {
    mode: params.mode,
    dividerVoltage,
    dividerCurrent,
    dividerPower,
    va,
    vb,
    deltaV,
    balanced,
    ratioA,
    ratioB,
    rThevenin,
  }
}

export function summarizeBridge(result: BridgeResult): SummaryItem[] {
  if (result.mode === 'divisor') {
    return [
      { label: 'Tensão de saída Vout', value: result.dividerVoltage.toFixed(3), unit: 'V', highlight: true },
      { label: 'Corrente no divisor', value: (result.dividerCurrent * 1000).toFixed(2), unit: 'mA' },
      { label: 'Potência total', value: result.dividerPower.toFixed(3), unit: 'W' },
    ]
  }
  return [
    { label: 'Tensão de desequilíbrio ΔV', value: result.deltaV.toFixed(3), unit: 'V', highlight: true },
    { label: 'Va', value: result.va.toFixed(3), unit: 'V' },
    { label: 'Vb', value: result.vb.toFixed(3), unit: 'V' },
    { label: 'Equilíbrio', value: result.balanced ? 'Sim' : 'Não', highlight: result.balanced },
  ]
}

export function bridgeParamsFrom(values: ParamValues): BridgeParams {
  return {
    mode: values.mode as BridgeMode,
    vs: Number(values.vs),
    r1: Number(values.r1),
    r2: Number(values.r2),
    r3: Number(values.r3),
    r4: Number(values.r4),
  }
}
