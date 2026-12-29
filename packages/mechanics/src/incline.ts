import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type InclineParams = {
  mass: number
  angle: number
  muS: number
  muK: number
  length: number
}

export interface InclineResult {
  mass: number
  angleDeg: number
  length: number
  gravity: number
  weight: number
  normalForce: number
  parallelForce: number
  maxStaticFriction: number
  frictionForce: number
  willSlide: boolean
  regime: 'Deslizamento' | 'Repouso'
  acceleration: number
  timeToBottom: number | null
  finalVelocity: number
  netWork: number
  gravityWork: number
  frictionWork: number
}

export const GRAVITY = 9.81

export const INCLINE_LAB: LabMetadata = {
  id: 'plano-inclinado',
  area: 'mecanica',
  mode: '2D',
  difficulty: 'Iniciante',
  durationMinutes: 25,
  title: 'Plano Inclinado com Atrito',
  summary:
    'Determine se um bloco desliza num plano inclinado, calcule a aceleração, o tempo de descida e as forças intervenientes.',
  objectives: [
    'Decompor o peso nas direcções paralela e perpendicular ao plano inclinado.',
    'Distinguir atrito estático de atrito cinético e identificar a condição de movimento.',
    'Aplicar a Segunda Lei de Newton para determinar a aceleração do bloco.',
    'Relacionar o trabalho das forças com a variação de energia cinética.',
  ],
  theory: [
    'Considere um bloco de massa m apoiado num plano inclinado de ângulo θ. O peso mg decompõe-se numa componente paralela ao plano, mg·sinθ, que tende a fazer descer o bloco, e numa componente perpendicular, mg·cosθ, equilibrada pela reacção normal N.',
    'Enquanto o bloco está em repouso, a força de atrito estático ajusta-se até ao máximo μs·N. O movimento inicia-se apenas quando mg·sinθ > μs·mg·cosθ, isto é, quando tanθ > μs. Uma vez em movimento, a força de atrito opõe-se ao deslizamento com módulo μk·N.',
    'Havendo deslizamento, a Segunda Lei de Newton ao longo do plano dá a = g·(sinθ − μk·cosθ). Se a aceleração for positiva, o tempo para percorrer a distância L a partir do repouso é t = √(2L/a) e a velocidade final é v = a·t. O trabalho resultante é igual à variação da energia cinética (Teorema da Energia Cinética).',
  ],
  procedure: [
    'Ajuste a massa do bloco, o ângulo do plano e a distância a percorrer.',
    'Defina os coeficientes de atrito estático (μs) e cinético (μk), garantindo μk ≤ μs.',
    'Verifique se a condição de deslizamento é satisfeita e observe o regime indicado.',
    'Quando o bloco desliza, analise a aceleração, o tempo de descida e a velocidade final.',
    'Use o botão de animação para visualizar o movimento ao longo do plano e registe a experiência.',
  ],
  formulas: [
    { expression: 'N = m · g · cos θ', description: 'Reacção normal do plano.' },
    { expression: 'F_atrito,estático,máx = μs · N', description: 'Atrito estático máximo.' },
    { expression: 'Desliza se m·g·sin θ > μs·m·g·cos θ  ⇔  tan θ > μs', description: 'Condição de movimento.' },
    { expression: 'a = g · (sin θ − μk · cos θ)', description: 'Aceleração durante o deslizamento.' },
    { expression: 't = √(2L / a);  v = a · t', description: 'Tempo e velocidade final a partir do repouso.' },
  ],
  references: [
    'Hibbeler, R. C. — Engineering Mechanics: Dynamics, 15.ª ed., Pearson, 2022.',
    'Halliday, D., Resnick, R. & Walker, J. — Fundamentals of Physics, 11.ª ed., Wiley, 2018.',
    'Beer, F. P., Johnston, E. R. & Mazurek, D. F. — Vector Mechanics for Engineers: Statics and Dynamics, 12.ª ed., McGraw-Hill, 2019.',
  ],
  parameters: [
    { kind: 'number', key: 'mass', label: 'Massa do bloco', unit: 'kg', min: 0.5, max: 50, step: 0.1, defaultValue: 5 },
    { kind: 'number', key: 'angle', label: 'Ângulo do plano', unit: '°', min: 0, max: 60, step: 1, defaultValue: 30 },
    { kind: 'number', key: 'muS', label: 'Coeficiente de atrito estático (μs)', min: 0, max: 1, step: 0.01, defaultValue: 0.3 },
    { kind: 'number', key: 'muK', label: 'Coeficiente de atrito cinético (μk)', min: 0, max: 1, step: 0.01, defaultValue: 0.2 },
    { kind: 'number', key: 'length', label: 'Distância a percorrer no plano', unit: 'm', min: 1, max: 10, step: 0.5, defaultValue: 4 },
  ],
}

export function computeIncline(params: InclineParams): InclineResult {
  const mass = requireInRange(params.mass, 'Massa do bloco', 0.5, 50)
  const angleDeg = requireInRange(params.angle, 'Ângulo do plano', 0, 60)
  const muS = requireInRange(params.muS, 'Coeficiente de atrito estático', 0, 1)
  const muK = requireInRange(params.muK, 'Coeficiente de atrito cinético', 0, 1)
  const length = requireInRange(params.length, 'Distância no plano', 1, 10)
  assertValid(muK <= muS + 1e-12, 'O coeficiente de atrito cinético (μk) não pode exceder o coeficiente estático (μs).')

  const g = GRAVITY
  const rad = (angleDeg * Math.PI) / 180
  const sin = Math.sin(rad)
  const cos = Math.cos(rad)
  const weight = mass * g
  const normalForce = weight * cos
  const parallelForce = weight * sin
  const maxStaticFriction = muS * normalForce
  const willSlide = parallelForce > maxStaticFriction + 1e-9

  if (!willSlide) {
    return {
      mass,
      angleDeg,
      length,
      gravity: g,
      weight,
      normalForce,
      parallelForce,
      maxStaticFriction,
      frictionForce: parallelForce,
      willSlide: false,
      regime: 'Repouso',
      acceleration: 0,
      timeToBottom: null,
      finalVelocity: 0,
      netWork: 0,
      gravityWork: 0,
      frictionWork: 0,
    }
  }

  const frictionForce = muK * normalForce
  const acceleration = g * (sin - muK * cos)
  const timeToBottom = Math.sqrt((2 * length) / acceleration)
  const finalVelocity = acceleration * timeToBottom
  const gravityWork = parallelForce * length
  const frictionWork = -frictionForce * length
  const netWork = gravityWork + frictionWork

  return {
    mass,
    angleDeg,
    length,
    gravity: g,
    weight,
    normalForce,
    parallelForce,
    maxStaticFriction,
    frictionForce,
    willSlide: true,
    regime: 'Deslizamento',
    acceleration,
    timeToBottom,
    finalVelocity,
    netWork,
    gravityWork,
    frictionWork,
  }
}

export function summarizeIncline(result: InclineResult): SummaryItem[] {
  return [
    { label: 'Regime', value: result.regime, highlight: true },
    { label: 'Aceleração', value: result.acceleration.toFixed(3), unit: 'm/s²' },
    {
      label: 'Tempo de descida',
      value: result.timeToBottom === null ? '—' : result.timeToBottom.toFixed(3),
      unit: result.timeToBottom === null ? undefined : 's',
    },
    { label: 'Velocidade final', value: result.finalVelocity.toFixed(2), unit: 'm/s' },
    { label: 'Força de atrito', value: result.frictionForce.toFixed(2), unit: 'N' },
  ]
}

export function inclineParamsFrom(values: ParamValues): InclineParams {
  return {
    mass: Number(values.mass),
    angle: Number(values.angle),
    muS: Number(values.muS),
    muK: Number(values.muK),
    length: Number(values.length),
  }
}
