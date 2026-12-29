import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type ProjectileParams = {
  v0: number
  angle: number
  h0: number
  g: number
  drag: boolean
  dragK: number
}

export interface TrajectoryPoint {
  x: number
  y: number
  t?: number
}

export interface ProjectileResult {
  v0: number
  angleDeg: number
  h0: number
  gravity: number
  dragEnabled: boolean
  dragK: number
  range: number
  maxHeight: number
  flightTime: number
  apexTime: number
  finalSpeed: number
  vx0: number
  vy0: number
  trajectory: TrajectoryPoint[]
}

export const PROJECTILE_LAB: LabMetadata = {
  id: 'movimento-projectil',
  area: 'mecanica',
  mode: '2D',
  difficulty: 'Intermédio',
  durationMinutes: 25,
  title: 'Movimento de Projécteis com Resistência do Ar',
  summary:
    'Simule o lançamento de um projéctil, comparando a solução analítica sem resistência do ar com a integração numérica com arrasto quadrático.',
  objectives: [
    'Decompor a velocidade inicial nas componentes horizontal e vertical.',
    'Determinar o alcance, a altura máxima e o tempo de voo sem resistência do ar.',
    'Compreender o efeito da resistência do ar no alcance e na trajectória.',
    'Aplicar métodos numéricos (Runge-Kutta de 4.ª ordem) à equação do movimento.',
  ],
  theory: [
    'Sem resistência do ar, o movimento de um projéctil é a composição de um movimento uniforme na horizontal (x = v0·cosθ·t) e de um movimento uniformemente variado na vertical (y = h0 + v0·sinθ·t − ½·g·t²). A trajectória é uma parábola e o alcance máximo, para uma dada velocidade, obtém-se a 45°.',
    'Quando se considera a resistência do ar, a força de arrasto opõe-se à velocidade e, no regime turbulento, o seu módulo é aproximadamente proporcional ao quadrado da velocidade: F_arrasto = m·k·|v|·v. O modelo deixa de ter solução analítica simples e é resolvido por integração numérica com Runge-Kutta de 4.ª ordem.',
    'O coeficiente k (em 1/m) agrupa ½·ρ·Cd·A/m. Valores típicos para uma bola de futebol ou de ténis rondam 0,005 a 0,02 1/m. Com arrasto, o alcance e a altura máxima diminuem e a trajectória deixa de ser simétrica.',
  ],
  procedure: [
    'Defina a velocidade inicial, o ângulo de lançamento, a altura inicial e a aceleração gravítica.',
    'Execute primeiro a simulação sem resistência do ar e confirme o alcance com a fórmula analítica.',
    'Active a resistência do ar e ajuste o coeficiente de arrasto k.',
    'Compare o alcance, a altura máxima e o tempo de voo com e sem arrasto.',
    'Registe as duas experiências no projecto para comparação no relatório.',
  ],
  formulas: [
    { expression: 'x(t) = v0·cosθ·t;  y(t) = h0 + v0·sinθ·t − ½·g·t²', description: 'Movimento sem resistência do ar.' },
    { expression: 't_voo = (v0·sinθ + √((v0·sinθ)² + 2·g·h0)) / g', description: 'Tempo de voo até y = 0.' },
    { expression: 'R = v0·cosθ·t_voo', description: 'Alcance horizontal.' },
    { expression: 'H_máx = h0 + (v0·sinθ)² / (2g)', description: 'Altura máxima.' },
    { expression: 'a = −g·ŷ − k·|v|·v', description: 'Equação do movimento com arrasto quadrático (resolvida por RK4).' },
  ],
  references: [
    'Halliday, D., Resnick, R. & Walker, J. — Fundamentals of Physics, 11.ª ed., Wiley, 2018.',
    'Hibbeler, R. C. — Engineering Mechanics: Dynamics, 15.ª ed., Pearson, 2022.',
    'Taylor, J. R. — Classical Mechanics, University Science Books, 2005.',
  ],
  parameters: [
    { kind: 'number', key: 'v0', label: 'Velocidade inicial', unit: 'm/s', min: 1, max: 120, step: 0.5, defaultValue: 25 },
    { kind: 'number', key: 'angle', label: 'Ângulo de lançamento', unit: '°', min: 5, max: 85, step: 1, defaultValue: 45 },
    { kind: 'number', key: 'h0', label: 'Altura inicial', unit: 'm', min: 0, max: 50, step: 0.5, defaultValue: 0 },
    { kind: 'number', key: 'g', label: 'Aceleração gravítica', unit: 'm/s²', min: 1.62, max: 24.79, step: 0.01, defaultValue: 9.81 },
    {
      kind: 'boolean',
      key: 'drag',
      label: 'Incluir resistência do ar (arrasto quadrático)',
      defaultValue: false,
    },
    {
      kind: 'number',
      key: 'dragK',
      label: 'Coeficiente de arrasto k',
      unit: '1/m',
      min: 0,
      max: 0.05,
      step: 0.001,
      defaultValue: 0.01,
      help: 'Usado apenas quando a resistência do ar está activa. k ≈ ½·ρ·Cd·A/m.',
    },
  ],
}

interface DragState {
  x: number
  y: number
  vx: number
  vy: number
}

function dragDerivative(state: DragState, g: number, k: number): DragState {
  const speed = Math.hypot(state.vx, state.vy)
  return {
    x: state.vx,
    y: state.vy,
    vx: -k * speed * state.vx,
    vy: -g - k * speed * state.vy,
  }
}

function addScaled(state: DragState, deriv: DragState, scale: number): DragState {
  return {
    x: state.x + deriv.x * scale,
    y: state.y + deriv.y * scale,
    vx: state.vx + deriv.vx * scale,
    vy: state.vy + deriv.vy * scale,
  }
}

function simulateWithDrag(
  vx0: number,
  vy0: number,
  h0: number,
  g: number,
  k: number,
): { range: number; maxHeight: number; flightTime: number; apexTime: number; finalSpeed: number; trajectory: TrajectoryPoint[] } {
  const dt = 0.002
  let state: DragState = { x: 0, y: h0, vx: vx0, vy: vy0 }
  let t = 0
  let maxHeight = h0
  let apexTime = 0
  const trajectory: TrajectoryPoint[] = [{ x: 0, y: h0, t: 0 }]

  for (let step = 0; step < 60000; step += 1) {
    const k1 = dragDerivative(state, g, k)
    const k2 = dragDerivative(addScaled(state, k1, dt / 2), g, k)
    const k3 = dragDerivative(addScaled(state, k2, dt / 2), g, k)
    const k4 = dragDerivative(addScaled(state, k3, dt), g, k)
    const next: DragState = {
      x: state.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x),
      y: state.y + (dt / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y),
      vx: state.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx),
      vy: state.vy + (dt / 6) * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy),
    }

    if (next.y <= 0 && next.vy < 0 && t > 0.01) {
      // Interpolação linear para o instante exacto de impacto.
      const frac = state.y / (state.y - next.y)
      const landX = state.x + (next.x - state.x) * frac
      const landVx = state.vx + (next.vx - state.vx) * frac
      const landVy = state.vy + (next.vy - state.vy) * frac
      const flightTime = t + frac * dt
      trajectory.push({ x: landX, y: 0, t: flightTime })
      return {
        range: landX,
        maxHeight,
        flightTime,
        apexTime,
        finalSpeed: Math.hypot(landVx, landVy),
        trajectory,
      }
    }

    state = next
    t += dt
    if (state.y > maxHeight) {
      maxHeight = state.y
      apexTime = t
    }
    if (step % 10 === 0) {
      trajectory.push({ x: state.x, y: state.y, t })
    }
  }

  return {
    range: state.x,
    maxHeight,
    flightTime: t,
    apexTime,
    finalSpeed: Math.hypot(state.vx, state.vy),
    trajectory,
  }
}

export function computeProjectile(params: ProjectileParams): ProjectileResult {
  const v0 = requireInRange(params.v0, 'Velocidade inicial', 1, 120)
  const angleDeg = requireInRange(params.angle, 'Ângulo de lançamento', 5, 85)
  const h0 = requireInRange(params.h0, 'Altura inicial', 0, 50)
  const g = requireInRange(params.g, 'Aceleração gravítica', 1.62, 24.79)
  const dragK = requireInRange(params.dragK, 'Coeficiente de arrasto', 0, 0.05)
  assertValid(typeof params.drag === 'boolean', 'Parâmetro de resistência do ar inválido.')

  const rad = (angleDeg * Math.PI) / 180
  const vx0 = v0 * Math.cos(rad)
  const vy0 = v0 * Math.sin(rad)

  if (params.drag) {
    const sim = simulateWithDrag(vx0, vy0, h0, g, dragK)
    return {
      v0,
      angleDeg,
      h0,
      gravity: g,
      dragEnabled: true,
      dragK,
      range: sim.range,
      maxHeight: sim.maxHeight,
      flightTime: sim.flightTime,
      apexTime: sim.apexTime,
      finalSpeed: sim.finalSpeed,
      vx0,
      vy0,
      trajectory: sim.trajectory,
    }
  }

  const flightTime = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g
  const range = vx0 * flightTime
  const maxHeight = h0 + (vy0 * vy0) / (2 * g)
  const apexTime = vy0 / g
  const finalSpeed = Math.hypot(vx0, vy0 - g * flightTime)
  const trajectory: TrajectoryPoint[] = []
  for (let index = 0; index <= 200; index += 1) {
    const t = (flightTime * index) / 200
    trajectory.push({
      x: vx0 * t,
      y: Math.max(0, h0 + vy0 * t - 0.5 * g * t * t),
      t,
    })
  }

  return {
    v0,
    angleDeg,
    h0,
    gravity: g,
    dragEnabled: false,
    dragK,
    range,
    maxHeight,
    flightTime,
    apexTime,
    finalSpeed,
    vx0,
    vy0,
    trajectory,
  }
}

export function summarizeProjectile(result: ProjectileResult): SummaryItem[] {
  return [
    { label: 'Alcance horizontal', value: result.range.toFixed(2), unit: 'm', highlight: true },
    { label: 'Altura máxima', value: result.maxHeight.toFixed(2), unit: 'm' },
    { label: 'Tempo de voo', value: result.flightTime.toFixed(3), unit: 's' },
    { label: 'Velocidade de impacto', value: result.finalSpeed.toFixed(2), unit: 'm/s' },
    { label: 'Modelo', value: result.dragEnabled ? 'Com arrasto (RK4)' : 'Analítico (sem arrasto)' },
  ]
}

export function projectileParamsFrom(values: ParamValues): ProjectileParams {
  return {
    v0: Number(values.v0),
    angle: Number(values.angle),
    h0: Number(values.h0),
    g: Number(values.g),
    drag: Boolean(values.drag),
    dragK: Number(values.dragK),
  }
}
