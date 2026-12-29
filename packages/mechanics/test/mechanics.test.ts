import test from 'node:test'
import assert from 'node:assert/strict'
import { SimulationValidationError } from '@engilab/simulation-core'
import {
  computeIncline,
  computeProjectile,
  computeOscillator,
  computeBeam,
  computeConduction,
} from '../src/index.ts'

const close = (actual: number, expected: number, tolerance = 1e-6) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `esperado ${expected}, obtido ${actual} (tolerância ${tolerance})`,
  )
}

test('Plano inclinado: deslizamento com atrito cinético', () => {
  const result = computeIncline({ mass: 5, angle: 30, muS: 0.3, muK: 0.2, length: 4 })
  assert.equal(result.willSlide, true)
  const a = 9.81 * (Math.sin(Math.PI / 6) - 0.2 * Math.cos(Math.PI / 6))
  close(result.acceleration, a, 1e-9)
  close(result.normalForce, 5 * 9.81 * Math.cos(Math.PI / 6), 1e-9)
  close(result.frictionForce, 0.2 * result.normalForce, 1e-9)
  close(result.timeToBottom!, Math.sqrt(8 / a), 1e-9)
  close(result.finalVelocity, a * result.timeToBottom!, 1e-9)
  close(result.netWork, 0.5 * 5 * result.finalVelocity ** 2, 1e-9)
})

test('Plano inclinado: repouso quando tanθ ≤ μs', () => {
  const result = computeIncline({ mass: 5, angle: 10, muS: 0.3, muK: 0.2, length: 4 })
  assert.equal(result.willSlide, false)
  assert.equal(result.regime, 'Repouso')
  assert.equal(result.acceleration, 0)
  assert.equal(result.timeToBottom, null)
  close(result.frictionForce, result.parallelForce, 1e-9)
  assert.ok(result.parallelForce <= result.maxStaticFriction)
  assert.throws(
    () => computeIncline({ mass: 5, angle: 30, muS: 0.2, muK: 0.3, length: 4 }),
    SimulationValidationError,
  )
})

test('Projéctil sem resistência do ar: solução analítica', () => {
  const result = computeProjectile({ v0: 20, angle: 45, h0: 0, g: 9.81, drag: false, dragK: 0.01 })
  close(result.range, 400 / 9.81, 1e-9)
  close(result.maxHeight, 200 / (2 * 9.81), 1e-9)
  close(result.flightTime, (2 * 20 * Math.SQRT1_2) / 9.81, 1e-9)
  close(result.finalSpeed, 20, 1e-9)
  close(result.trajectory[result.trajectory.length - 1]!.y, 0, 1e-9)
  close(result.trajectory[result.trajectory.length - 1]!.x, result.range, 1e-9)

  const height = computeProjectile({ v0: 20, angle: 45, h0: 10, g: 9.81, drag: false, dragK: 0 })
  assert.ok(height.range > result.range)
  close(height.maxHeight, 10 + 200 / (2 * 9.81), 1e-9)
})

test('Projéctil com arrasto: RK4 reduz alcance e altura', () => {
  const noDrag = computeProjectile({ v0: 30, angle: 45, h0: 0, g: 9.81, drag: false, dragK: 0.01 })
  const drag = computeProjectile({ v0: 30, angle: 45, h0: 0, g: 9.81, drag: true, dragK: 0.01 })
  assert.ok(drag.range < noDrag.range * 0.9, `alcance com arrasto (${drag.range}) deve ser menor`)
  assert.ok(drag.maxHeight < noDrag.maxHeight)
  assert.ok(drag.flightTime < noDrag.flightTime)
  assert.ok(drag.range > 0)
  const last = drag.trajectory[drag.trajectory.length - 1]!
  assert.ok(last.x > 0 && Math.abs(last.y) < 1e-6)
  // k = 0 com arrasto activo deve coincidir com a solução analítica (tolerância de integração)
  const zeroDrag = computeProjectile({ v0: 30, angle: 45, h0: 0, g: 9.81, drag: true, dragK: 0 })
  close(zeroDrag.range, noDrag.range, 0.05)
  close(zeroDrag.maxHeight, noDrag.maxHeight, 0.05)
})

test('Oscilador massa-mola: regimes e energia', () => {
  const under = computeOscillator({ m: 1, k: 4, c: 0, x0: 0.5, v0: 0 })
  close(under.omega0, 2)
  close(under.dampingRatio, 0)
  close(under.period!, Math.PI)
  assert.equal(under.regime, 'Subamortecido')
  // x(t) = 0.5·cos(2t) anula-se em t = π/4 e vale −0.5 em t = π/2.
  // A amostragem tem 601 pontos em 4T; o ponto mais próximo de π/4 dista meio passo (≈0,0105 s).
  const zero = under.series.reduce((best, p) => (Math.abs(p.t - Math.PI / 4) < Math.abs(best.t - Math.PI / 4) ? p : best))
  close(zero.x, 0, 0.02)
  const halfPeriod = under.series.reduce((best, p) => (Math.abs(p.t - Math.PI / 2) < Math.abs(best.t - Math.PI / 2) ? p : best))
  close(halfPeriod.x, -0.5, 1e-3)
  close(under.initialEnergy, 0.5 * 4 * 0.25)
  close(under.finalEnergy, under.initialEnergy, 1e-6)

  const critical = computeOscillator({ m: 1, k: 4, c: 4, x0: 0.5, v0: 0 })
  close(critical.dampingRatio, 1)
  assert.equal(critical.regime, 'Criticamente amortecido')
  assert.equal(critical.period, null)

  const over = computeOscillator({ m: 1, k: 4, c: 8, x0: 0.5, v0: 0 })
  close(over.dampingRatio, 2)
  assert.equal(over.regime, 'Sobreamortecido')
  assert.ok(over.series.every((p) => p.x >= 0), 'sobreamortecido não deve oscilar')
  assert.ok(over.finalEnergy < over.initialEnergy)

  const damped = computeOscillator({ m: 1, k: 20, c: 0.5, x0: 0.5, v0: 0 })
  close(damped.dampingRatio, 0.5 / (2 * Math.sqrt(20)))
  assert.ok(damped.energyRatio < 1)
  assert.equal(damped.series.length, 601)
})

test('Viga biapoiada: reacções e momento flector', () => {
  const beam = computeBeam({ length: 6, p1: 10, x1: 0.25, p2: 15, x2: 0.75, q: 0 })
  close(beam.reactionB, 13.75, 1e-9)
  close(beam.reactionA, 11.25, 1e-9)
  close(beam.totalLoad, 25, 1e-9)
  close(beam.criticalMoment, 20.625, 0.02)
  close(beam.xCritical, 4.5, 0.02)
  const atLoad = beam.series.reduce((best, p) => (Math.abs(p.x - 1.5) < Math.abs(best.x - 1.5) ? p : best))
  close(atLoad.moment, 16.875, 0.02)

  const distributed = computeBeam({ length: 6, p1: 10, x1: 0.25, p2: 15, x2: 0.75, q: 10 })
  close(distributed.reactionB, 43.75, 1e-9)
  close(distributed.reactionA, 41.25, 1e-9)
  close(distributed.totalLoad, 85, 1e-9)
  const first = distributed.series[0]!
  const last = distributed.series[distributed.series.length - 1]!
  close(first.moment, 0, 1e-9)
  close(last.moment, 0, 1e-6)
  assert.ok(distributed.criticalMoment > 0)
})

test('Condução de calor: parede composta de três camadas', () => {
  const symmetric = computeConduction({
    tHot: 100,
    tCold: 0,
    area: 1,
    k1: 1,
    l1: 0.1,
    k2: 1,
    l2: 0.1,
    k3: 1,
    l3: 0.1,
  })
  close(symmetric.totalResistance, 0.3, 1e-12)
  close(symmetric.heatRate, 100 / 0.3, 1e-9)
  close(symmetric.heatFlux, 100 / 0.3, 1e-9)
  close(symmetric.uValue, 1 / 0.3, 1e-9)
  close(symmetric.interfaceTemperatures[0], 200 / 3, 1e-9)
  close(symmetric.interfaceTemperatures[1], 100 / 3, 1e-9)
  close(symmetric.series[symmetric.series.length - 1]!.temperature, 0, 1e-9)

  const wall = computeConduction({
    tHot: 120,
    tCold: 25,
    area: 1,
    k1: 0.7,
    l1: 0.1,
    k2: 0.04,
    l2: 0.05,
    k3: 45,
    l3: 0.1,
  })
  close(wall.heatRate, (wall.tHot - wall.tCold) / wall.totalResistance, 1e-9)
  assert.ok(wall.interfaceTemperatures[0] > wall.interfaceTemperatures[1])
  assert.ok(wall.resistances[1] > wall.resistances[0], 'isolamento deve ter maior resistência')
  assert.throws(
    () =>
      computeConduction({
        tHot: 20,
        tCold: 40,
        area: 1,
        k1: 1,
        l1: 0.1,
        k2: 1,
        l2: 0.1,
        k3: 1,
        l3: 0.1,
      }),
    SimulationValidationError,
  )
})
