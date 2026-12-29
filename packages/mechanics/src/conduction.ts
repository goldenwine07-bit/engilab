import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type ConductionParams = {
  tHot: number
  tCold: number
  area: number
  k1: number
  l1: number
  k2: number
  l2: number
  k3: number
  l3: number
}

export interface TemperaturePoint {
  x: number
  temperature: number
}

export interface ConductionResult {
  tHot: number
  tCold: number
  area: number
  resistances: [number, number, number]
  totalResistance: number
  heatRate: number
  heatFlux: number
  uValue: number
  interfaceTemperatures: [number, number]
  totalThickness: number
  layerBoundaries: [number, number, number]
  series: TemperaturePoint[]
}

export const CONDUCTION_LAB: LabMetadata = {
  id: 'conducao-calor',
  area: 'mecanica',
  mode: '2D',
  difficulty: 'Intermédio',
  durationMinutes: 25,
  title: 'Condução de Calor em Parede Composta',
  summary:
    'Calcule o fluxo de calor em regime estacionário através de uma parede de três camadas e visualize o perfil de temperaturas.',
  objectives: [
    'Aplicar a Lei de Fourier à condução unidimensional em regime estacionário.',
    'Calcular resistências térmicas de condução em série e a resistência total.',
    'Determinar o fluxo de calor, o coeficiente global U e as temperaturas nas interfaces.',
    'Interpretar o efeito da condutividade térmica e da espessura de cada camada.',
  ],
  theory: [
    'Numa parede plana de espessura L e condutividade térmica k, sujeita a uma diferença de temperatura, o fluxo de calor por condução em regime estacionário é dado pela Lei de Fourier: q = k·A·ΔT/L. De forma análoga à Lei de Ohm, define-se a resistência térmica de condução R = L/(k·A).',
    'Numa parede composta por várias camadas em série, o calor atravessa todas as camadas com o mesmo caudal q e as resistências térmicas somam-se: R_total = Σ L_i/(k_i·A). O fluxo de calor é q = (T_quente − T_fria)/R_total e o coeficiente global de transferência é U = 1/(A·R_total).',
    'As temperaturas nas interfaces obtêm-se subtraindo sucessivamente as quedas de temperatura em cada camada: T_1 = T_quente − q·R_1; T_2 = T_1 − q·R_2. O perfil de temperatura é linear em cada camada, com inclinação tanto maior quanto menor for a condutividade térmica.',
  ],
  procedure: [
    'Defina as temperaturas das faces quente e fria, a área e as propriedades de cada camada.',
    'Observe as resistências térmicas individuais e a resistência total da parede.',
    'Analise o fluxo de calor, o coeficiente global U e as temperaturas nas interfaces.',
    'Verifique que a camada de menor condutividade térmica concentra a maior queda de temperatura.',
    'Registe a experiência com as propriedades usadas para discussão no relatório.',
  ],
  formulas: [
    { expression: 'R_i = L_i / (k_i · A)', description: 'Resistência térmica de condução de cada camada (K/W).' },
    { expression: 'R_total = R1 + R2 + R3', description: 'Resistências em série.' },
    { expression: 'q = (T_quente − T_fria) / R_total', description: 'Fluxo de calor (W).' },
    { expression: 'q″ = q / A;  U = 1 / (A · R_total)', description: 'Fluxo por unidade de área e coeficiente global (W/m²·K).' },
    { expression: 'T_1 = T_quente − q·R1;  T_2 = T_1 − q·R2', description: 'Temperaturas nas interfaces.' },
  ],
  references: [
    'Çengel, Y. A. & Ghajar, A. J. — Heat and Mass Transfer: Fundamentals and Applications, 6.ª ed., McGraw-Hill, 2020.',
    'Incropera, F. P., DeWitt, D. P., Bergman, T. L. & Lavine, A. S. — Fundamentals of Heat and Mass Transfer, 8.ª ed., Wiley, 2017.',
    'Moran, M. J., Shapiro, H. N., Boettner, D. D. & Bailey, M. B. — Fundamentals of Engineering Thermodynamics, 9.ª ed., Wiley, 2018.',
  ],
  parameters: [
    { kind: 'number', key: 'tHot', label: 'Temperatura da face quente', unit: '°C', min: 0, max: 500, step: 1, defaultValue: 120 },
    { kind: 'number', key: 'tCold', label: 'Temperatura da face fria', unit: '°C', min: -50, max: 100, step: 1, defaultValue: 25 },
    { kind: 'number', key: 'area', label: 'Área da parede', unit: 'm²', min: 0.1, max: 100, step: 0.1, defaultValue: 1 },
    {
      kind: 'number',
      key: 'k1',
      label: 'Condutividade k1 — Alvenaria',
      unit: 'W/(m·K)',
      min: 0.01,
      max: 400,
      step: 0.01,
      defaultValue: 0.7,
    },
    { kind: 'number', key: 'l1', label: 'Espessura L1 — Alvenaria', unit: 'm', min: 0.01, max: 1, step: 0.01, defaultValue: 0.1 },
    {
      kind: 'number',
      key: 'k2',
      label: 'Condutividade k2 — Isolamento',
      unit: 'W/(m·K)',
      min: 0.01,
      max: 400,
      step: 0.01,
      defaultValue: 0.04,
    },
    { kind: 'number', key: 'l2', label: 'Espessura L2 — Isolamento', unit: 'm', min: 0.01, max: 1, step: 0.01, defaultValue: 0.05 },
    {
      kind: 'number',
      key: 'k3',
      label: 'Condutividade k3 — Aço',
      unit: 'W/(m·K)',
      min: 0.01,
      max: 400,
      step: 0.01,
      defaultValue: 45,
    },
    { kind: 'number', key: 'l3', label: 'Espessura L3 — Aço', unit: 'm', min: 0.01, max: 1, step: 0.01, defaultValue: 0.1 },
  ],
}

export function computeConduction(params: ConductionParams): ConductionResult {
  const tHot = requireInRange(params.tHot, 'Temperatura da face quente', 0, 500)
  const tCold = requireInRange(params.tCold, 'Temperatura da face fria', -50, 100)
  const area = requireInRange(params.area, 'Área da parede', 0.1, 100)
  const k1 = requireInRange(params.k1, 'Condutividade k1', 0.01, 400)
  const l1 = requireInRange(params.l1, 'Espessura L1', 0.01, 1)
  const k2 = requireInRange(params.k2, 'Condutividade k2', 0.01, 400)
  const l2 = requireInRange(params.l2, 'Espessura L2', 0.01, 1)
  const k3 = requireInRange(params.k3, 'Condutividade k3', 0.01, 400)
  const l3 = requireInRange(params.l3, 'Espessura L3', 0.01, 1)
  assertValid(tHot > tCold, 'A temperatura da face quente deve ser superior à da face fria (ou use o sentido inverso).')

  const r1 = l1 / (k1 * area)
  const r2 = l2 / (k2 * area)
  const r3 = l3 / (k3 * area)
  const totalResistance = r1 + r2 + r3
  const heatRate = (tHot - tCold) / totalResistance
  const heatFlux = heatRate / area
  const uValue = 1 / (area * totalResistance)
  const tInterface1 = tHot - heatRate * r1
  const tInterface2 = tInterface1 - heatRate * r2
  const check = tInterface2 - heatRate * r3

  // Perfil de temperaturas (linear em cada camada).
  const series: TemperaturePoint[] = []
  const layers: Array<{ xStart: number; length: number; r: number; tStart: number }> = [
    { xStart: 0, length: l1, r: r1, tStart: tHot },
    { xStart: l1, length: l2, r: r2, tStart: tInterface1 },
    { xStart: l1 + l2, length: l3, r: r3, tStart: tInterface2 },
  ]
  for (const layer of layers) {
    const steps = 30
    for (let index = 0; index <= steps; index += 1) {
      const fraction = index / steps
      series.push({
        x: layer.xStart + layer.length * fraction,
        temperature: layer.tStart - heatRate * layer.r * fraction,
      })
    }
  }
  // Garante o valor exacto na face fria (evita ruído de vírgula flutuante).
  const last = series[series.length - 1]
  if (last) last.temperature = check

  return {
    tHot,
    tCold,
    area,
    resistances: [r1, r2, r3],
    totalResistance,
    heatRate,
    heatFlux,
    uValue,
    interfaceTemperatures: [tInterface1, tInterface2],
    totalThickness: l1 + l2 + l3,
    layerBoundaries: [l1, l1 + l2, l1 + l2 + l3],
    series,
  }
}

export function summarizeConduction(result: ConductionResult): SummaryItem[] {
  return [
    { label: 'Fluxo de calor', value: result.heatRate.toFixed(1), unit: 'W', highlight: true },
    { label: 'Fluxo por área (q″)', value: result.heatFlux.toFixed(1), unit: 'W/m²' },
    { label: 'Coeficiente global U', value: result.uValue.toFixed(3), unit: 'W/(m²·K)' },
    { label: 'Resistência total', value: result.totalResistance.toFixed(3), unit: 'K/W' },
    { label: 'Temperaturas nas interfaces', value: `${result.interfaceTemperatures[0].toFixed(1)} °C / ${result.interfaceTemperatures[1].toFixed(1)} °C` },
  ]
}

export function conductionParamsFrom(values: ParamValues): ConductionParams {
  return {
    tHot: Number(values.tHot),
    tCold: Number(values.tCold),
    area: Number(values.area),
    k1: Number(values.k1),
    l1: Number(values.l1),
    k2: Number(values.k2),
    l2: Number(values.l2),
    k3: Number(values.k3),
    l3: Number(values.l3),
  }
}
