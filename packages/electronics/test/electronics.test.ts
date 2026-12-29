import test from 'node:test'
import assert from 'node:assert/strict'
import { SimulationValidationError } from '@engilab/simulation-core'
import { computeOhm, computeRc, computeBridge, computeFilter, OHM_LAB } from '../src/index.ts'

const close = (actual: number, expected: number, tolerance = 1e-6) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `esperado ${expected}, obtido ${actual} (tolerância ${tolerance})`,
  )
}

test('Lei de Ohm: associação em série', () => {
  const result = computeOhm({ topology: 'serie', vs: 12, r1: 100, r2: 220, r3: 330 })
  close(result.equivalentResistance, 650)
  close(result.totalCurrent, 12 / 650)
  const voltageSum = result.resistors.reduce((sum, r) => sum + r.voltage, 0)
  const powerSum = result.resistors.reduce((sum, r) => sum + r.power, 0)
  close(voltageSum, 12)
  close(powerSum, result.totalPower)
  assert.equal(OHM_LAB.parameters.length, 5)
})

test('Lei de Ohm: associação em paralelo e mista', () => {
  const parallel = computeOhm({ topology: 'paralelo', vs: 12, r1: 100, r2: 200, r3: 300 })
  const expectedEq = 1 / (1 / 100 + 1 / 200 + 1 / 300)
  close(parallel.equivalentResistance, expectedEq)
  const currentSum = parallel.resistors.reduce((sum, r) => sum + r.current, 0)
  close(currentSum, parallel.totalCurrent)
  parallel.resistors.forEach((r) => close(r.voltage, 12))

  const mixed = computeOhm({ topology: 'mista', vs: 12, r1: 100, r2: 220, r3: 330 })
  close(mixed.equivalentResistance, 100 + (220 * 330) / 550)
  close(mixed.resistors[0]!.current, mixed.totalCurrent)
  close(mixed.resistors[1]!.current + mixed.resistors[2]!.current, mixed.totalCurrent)
  close(mixed.resistors[1]!.voltage, mixed.resistors[2]!.voltage)
})

test('Lei de Ohm: valida parâmetros inválidos', () => {
  assert.throws(
    () => computeOhm({ topology: 'serie', vs: -5, r1: 100, r2: 100, r3: 100 }),
    SimulationValidationError,
  )
  assert.throws(
    () => computeOhm({ topology: 'serie', vs: 12, r1: 0, r2: 100, r3: 100 }),
    SimulationValidationError,
  )
})

test('Circuito RC: carga e descarga exponenciais', () => {
  const charge = computeRc({ mode: 'carga', vs: 12, r: 1000, c: 100, v0: 0 })
  close(charge.tau, 0.1)
  close(charge.vcAtTau, 12 * (1 - Math.exp(-1)))
  close(charge.vcAt5Tau, 12 * (1 - Math.exp(-5)))
  close(charge.initialCurrent, 0.012)
  close(charge.finalEnergy, 0.5 * 100e-6 * 144)
  assert.equal(charge.series.length, 201)
  close(charge.series[0]!.vc, 0)

  const discharge = computeRc({ mode: 'descarga', vs: 12, r: 1000, c: 100, v0: 12 })
  close(discharge.vcAtTau, 12 * Math.exp(-1))
  close(discharge.initialCurrent, -0.012)
  close(discharge.vcAt5Tau, 12 * Math.exp(-5))
})

test('Ponte de Wheatstone: equilíbrio e desequilíbrio', () => {
  const balanced = computeBridge({ mode: 'ponte', vs: 12, r1: 100, r2: 200, r3: 150, r4: 300 })
  assert.equal(balanced.balanced, true)
  close(balanced.deltaV, 0, 1e-9)
  close(balanced.va, 8)
  close(balanced.vb, 8)

  const unbalanced = computeBridge({ mode: 'ponte', vs: 12, r1: 100, r2: 200, r3: 150, r4: 350 })
  close(unbalanced.va, 8)
  close(unbalanced.vb, 12 * 350 / 500)
  close(unbalanced.deltaV, 8 - 8.4)
  assert.equal(unbalanced.balanced, false)

  const divider = computeBridge({ mode: 'divisor', vs: 12, r1: 100, r2: 200, r3: 150, r4: 300 })
  close(divider.dividerVoltage, 8)
  close(divider.dividerCurrent, 0.04)
})

test('Filtro RC: frequência de corte, ganho e fase', () => {
  const fc = 1 / (2 * Math.PI * 1000 * 1e-6)
  const atCutoff = computeFilter({ r: 1000, c: 1, f: fc, vin: 10 })
  close(atCutoff.cutoffFrequency, fc, 1e-6)
  close(atCutoff.gain, Math.SQRT1_2, 1e-9)
  close(atCutoff.gainDb, -3.0102999566, 1e-6)
  close(atCutoff.phaseDeg, -45, 1e-6)
  close(atCutoff.voutAmplitude, 10 * Math.SQRT1_2, 1e-9)

  const decadeAbove = computeFilter({ r: 1000, c: 1, f: fc * 100, vin: 10 })
  close(decadeAbove.gainDb, -40.0004, 0.01)
  assert.ok(decadeAbove.phaseDeg < -89 && decadeAbove.phaseDeg > -90)
  assert.equal(atCutoff.bode.length, 181)
  assert.equal(atCutoff.waveform.length, 161)
})
