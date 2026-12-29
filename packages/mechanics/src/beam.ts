import {
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type BeamParams = {
  length: number
  p1: number
  x1: number
  p2: number
  x2: number
  q: number
}

export interface BeamPoint {
  x: number
  shear: number
  moment: number
}

export interface BeamResult {
  length: number
  p1: number
  x1: number
  p2: number
  x2: number
  q: number
  reactionA: number
  reactionB: number
  totalLoad: number
  maxMoment: number
  minMoment: number
  criticalMoment: number
  xCritical: number
  series: BeamPoint[]
}

export const BEAM_LAB: LabMetadata = {
  id: 'viga-biapoiada',
  area: 'mecanica',
  mode: '2D',
  difficulty: 'Avançado',
  durationMinutes: 30,
  title: 'Viga Biapoiada: Reacções e Diagramas de Esforços',
  summary:
    'Calcule as reacções de apoio de uma viga simplesmente apoiada com cargas concentradas e distribuída, e trace os diagramas de esforço transverso e momento flector.',
  objectives: [
    'Aplicar as equações de equilíbrio estático (ΣF e ΣM) a uma viga biapoiada.',
    'Determinar as reacções nos apoios para cargas concentradas e uniformemente distribuídas.',
    'Relacionar o esforço transverso com a inclinação do diagrama de momento flector.',
    'Identificar a secção crítica e o momento flector máximo.',
  ],
  theory: [
    'Uma viga biapoiada com apoios simples em A (x = 0) e B (x = L) está em equilíbrio sob a acção de cargas concentradas P1 e P2 aplicadas nas posições x1·L e x2·L, e de uma carga uniformemente distribuída q ao longo de todo o vão.',
    'A reacção em B obtém-se somando momentos em relação a A: Rb·L = P1·(x1·L) + P2·(x2·L) + q·L·(L/2), donde Rb = P1·x1 + P2·x2 + q·L/2. A reacção em A resulta do equilíbrio vertical: Ra = P_total − Rb, com P_total = P1 + P2 + q·L.',
    'O esforço transverso numa secção x é V(x) = Ra − ΣP_i (para x > x_i) − q·x. O momento flector é M(x) = Ra·x − ΣP_i·(x − x_i) − q·x²/2. Nas cargas concentradas o esforço transverso sofre descontinuidades iguais ao valor da carga, enquanto o momento flector é contínuo e atinge os seus extremos onde V(x) = 0.',
  ],
  procedure: [
    'Defina o vão L, as cargas concentradas P1 e P2 e as respectivas posições relativas (fracção do vão).',
    'Ajuste a carga uniformemente distribuída q e observe as reacções nos apoios.',
    'Analise os diagramas de esforço transverso V(x) e de momento flector M(x).',
    'Localize a secção de momento flector máximo e verifique o equilíbrio global.',
    'Registe a experiência para incluir os diagramas no relatório.',
  ],
  formulas: [
    { expression: 'ΣM_A = 0 ⇒ Rb = P1·x1 + P2·x2 + q·L / 2', description: 'Reacção no apoio B (x1, x2 em fracção de L).' },
    { expression: 'Ra = P1 + P2 + q·L − Rb', description: 'Reacção no apoio A por equilíbrio vertical.' },
    { expression: 'V(x) = Ra − Σ P_i [x > x_i·L] − q·x', description: 'Esforço transverso.' },
    { expression: 'M(x) = Ra·x − Σ P_i·(x − x_i·L) − q·x² / 2', description: 'Momento flector (positivo = fibras inferiores traccionadas).' },
  ],
  references: [
    'Hibbeler, R. C. — Structural Analysis, 10.ª ed., Pearson, 2018.',
    'Beer, F. P., Johnston, E. R. & Mazurek, D. F. — Vector Mechanics for Engineers: Statics, 12.ª ed., McGraw-Hill, 2019.',
    'Gere, J. M. & Goodno, B. J. — Mechanics of Materials, 9.ª ed., Cengage Learning, 2018.',
  ],
  parameters: [
    { kind: 'number', key: 'length', label: 'Vão da viga (L)', unit: 'm', min: 1, max: 20, step: 0.5, defaultValue: 6 },
    { kind: 'number', key: 'p1', label: 'Carga concentrada P1', unit: 'kN', min: 0, max: 100, step: 1, defaultValue: 10 },
    { kind: 'number', key: 'x1', label: 'Posição de P1 (fracção do vão)', min: 0, max: 1, step: 0.05, defaultValue: 0.25 },
    { kind: 'number', key: 'p2', label: 'Carga concentrada P2', unit: 'kN', min: 0, max: 100, step: 1, defaultValue: 15 },
    { kind: 'number', key: 'x2', label: 'Posição de P2 (fracção do vão)', min: 0, max: 1, step: 0.05, defaultValue: 0.75 },
    { kind: 'number', key: 'q', label: 'Carga distribuída q', unit: 'kN/m', min: 0, max: 50, step: 0.5, defaultValue: 0 },
  ],
}

export function computeBeam(params: BeamParams): BeamResult {
  const length = requireInRange(params.length, 'Vão da viga', 1, 20)
  const p1 = requireInRange(params.p1, 'Carga P1', 0, 100)
  const x1 = requireInRange(params.x1, 'Posição de P1', 0, 1)
  const p2 = requireInRange(params.p2, 'Carga P2', 0, 100)
  const x2 = requireInRange(params.x2, 'Posição de P2', 0, 1)
  const q = requireInRange(params.q, 'Carga distribuída', 0, 50)

  const totalPoint = p1 + p2
  const totalLoad = totalPoint + q * length
  const reactionB = p1 * x1 + p2 * x2 + (q * length) / 2
  const reactionA = totalLoad - reactionB
  const a1 = x1 * length
  const a2 = x2 * length

  const samples = 480
  const series: BeamPoint[] = []
  let maxMoment = -Infinity
  let minMoment = Infinity
  let criticalMoment = 0
  let xCritical = 0
  let maxAbs = -1

  for (let index = 0; index <= samples; index += 1) {
    const x = (length * index) / samples
    let shear = reactionA - q * x
    if (x >= a1 - 1e-9) shear -= p1
    if (x >= a2 - 1e-9) shear -= p2
    const moment =
      reactionA * x -
      (x > a1 ? p1 * (x - a1) : 0) -
      (x > a2 ? p2 * (x - a2) : 0) -
      (q * x * x) / 2
    series.push({ x, shear, moment })
    if (moment > maxMoment) maxMoment = moment
    if (moment < minMoment) minMoment = moment
    if (Math.abs(moment) > maxAbs) {
      maxAbs = Math.abs(moment)
      criticalMoment = moment
      xCritical = x
    }
  }

  return {
    length,
    p1,
    x1,
    p2,
    x2,
    q,
    reactionA,
    reactionB,
    totalLoad,
    maxMoment,
    minMoment,
    criticalMoment,
    xCritical,
    series,
  }
}

export function summarizeBeam(result: BeamResult): SummaryItem[] {
  return [
    { label: 'Reacção em A', value: result.reactionA.toFixed(2), unit: 'kN' },
    { label: 'Reacção em B', value: result.reactionB.toFixed(2), unit: 'kN' },
    {
      label: 'Momento flector máximo',
      value: result.criticalMoment.toFixed(2),
      unit: `kN·m (x = ${result.xCritical.toFixed(2)} m)`,
      highlight: true,
    },
    { label: 'Carga total', value: result.totalLoad.toFixed(2), unit: 'kN' },
  ]
}

export function beamParamsFrom(values: ParamValues): BeamParams {
  return {
    length: Number(values.length),
    p1: Number(values.p1),
    x1: Number(values.x1),
    p2: Number(values.p2),
    x2: Number(values.x2),
    q: Number(values.q),
  }
}
