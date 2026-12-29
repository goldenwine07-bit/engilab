import test from 'node:test'
import assert from 'node:assert/strict'
import { SimulationValidationError } from '@engilab/simulation-core'
import {
  computeLogic,
  computeSubnetting,
  computeSorting,
  computeIntegers,
} from '../src/index.ts'

test('Portas lógicas: meio somador, somador completo e multiplexador', () => {
  const half = computeLogic({ circuit: 'meio-somador', a: '1', b: '1', sel: '0' })
  assert.deepEqual(
    half.outputs.map((o) => [o.key, o.value]),
    [
      ['s', 0],
      ['cout', 1],
    ],
  )
  assert.equal(half.truthTable.length, 4)
  assert.deepEqual(
    computeLogic({ circuit: 'meio-somador', a: '1', b: '0', sel: '0' }).outputs.map((o) => o.value),
    [1, 0],
  )

  const full = computeLogic({ circuit: 'somador-completo', a: '1', b: '1', sel: '1' })
  assert.deepEqual(full.outputs.map((o) => o.value), [1, 1])
  assert.equal(full.truthTable.length, 8)
  const fullTable = computeLogic({ circuit: 'somador-completo', a: '0', b: '0', sel: '0' }).truthTable
  assert.equal(
    fullTable.filter((row) => row.outputs.s === 1).length,
    4,
    'metade das linhas têm soma 1 num somador completo',
  )

  assert.equal(computeLogic({ circuit: 'multiplexador', a: '1', b: '0', sel: '0' }).outputs[0]!.value, 1)
  assert.equal(computeLogic({ circuit: 'multiplexador', a: '1', b: '0', sel: '1' }).outputs[0]!.value, 0)
  assert.equal(computeLogic({ circuit: 'multiplexador', a: '0', b: '1', sel: '1' }).truthTable.length, 8)
})

test('Subnetting IPv4: rede /24 e divisão em /26', () => {
  const result = computeSubnetting({ o1: 192, o2: 168, o3: 1, o4: 10, prefix: 24, newPrefix: 26 })
  assert.equal(result.mask, '255.255.255.0')
  assert.equal(result.newMask, '255.255.255.192')
  assert.equal(result.network, '192.168.1.0')
  assert.equal(result.broadcast, '192.168.1.255')
  assert.equal(result.firstHost, '192.168.1.1')
  assert.equal(result.lastHost, '192.168.1.254')
  assert.equal(result.usableHosts, 254)
  assert.equal(result.ipClass, 'C')
  assert.equal(result.scope, 'Privado')
  assert.equal(result.totalSubnets, 4)
  assert.equal(result.bitsBorrowed, 2)
  assert.equal(result.usablePerSubnet, 62)
  assert.equal(result.subnets.length, 4)
  assert.deepEqual(result.subnets[0], {
    index: 1,
    network: '192.168.1.0',
    broadcast: '192.168.1.63',
    firstHost: '192.168.1.1',
    lastHost: '192.168.1.62',
    usableHosts: 62,
  })
  assert.equal(result.subnets[1]!.network, '192.168.1.64')
  assert.equal(result.subnets[2]!.broadcast, '192.168.1.191')
  assert.equal(result.subnets[3]!.network, '192.168.1.192')
  assert.equal(result.subnets[3]!.broadcast, '192.168.1.255')
})

test('Subnetting IPv4: /8 dividido em /10 e validações', () => {
  const result = computeSubnetting({ o1: 10, o2: 0, o3: 0, o4: 5, prefix: 8, newPrefix: 10 })
  assert.equal(result.network, '10.0.0.0')
  assert.equal(result.broadcast, '10.255.255.255')
  assert.equal(result.usableHosts, 2 ** 24 - 2)
  assert.equal(result.totalSubnets, 4)
  assert.equal(result.subnets[0]!.network, '10.0.0.0')
  assert.equal(result.subnets[0]!.broadcast, '10.63.255.255')
  assert.equal(result.subnets[1]!.network, '10.64.0.0')
  assert.equal(result.usablePerSubnet, 2 ** 22 - 2)
  assert.throws(
    () => computeSubnetting({ o1: 192, o2: 168, o3: 1, o4: 10, prefix: 26, newPrefix: 24 }),
    SimulationValidationError,
  )
  assert.throws(
    () => computeSubnetting({ o1: 300, o2: 168, o3: 1, o4: 10, prefix: 24, newPrefix: 24 }),
    SimulationValidationError,
  )
})

test('Algoritmos de ordenação: todos ordenam correctamente', () => {
  const algorithms = ['bubble', 'insertion', 'selection', 'quick'] as const
  for (const algorithm of algorithms) {
    const result = computeSorting({ algorithm, size: 12, seed: 42 })
    assert.equal(result.initial.length, 12)
    assert.deepEqual(result.sorted, [...result.initial].sort((a, b) => a - b), algorithm)
    assert.deepEqual(
      result.steps[result.steps.length - 1]!.array,
      result.sorted,
      `${algorithm}: último passo deve estar ordenado`,
    )
    assert.ok(result.comparisons > 0)
    assert.ok(result.steps.length > 2)
    assert.deepEqual(result.steps[0]!.array, result.initial)
    assert.equal(result.steps[result.steps.length - 1]!.sorted.length, 12)
  }
  // Determinismo da semente
  const a = computeSorting({ algorithm: 'bubble', size: 8, seed: 7 })
  const b = computeSorting({ algorithm: 'bubble', size: 8, seed: 7 })
  assert.deepEqual(a.initial, b.initial)
  assert.equal(a.comparisons, b.comparisons)
  assert.throws(() => computeSorting({ algorithm: 'bubble', size: 2, seed: 7 }), SimulationValidationError)
})

test('Representação de inteiros: complemento para dois e overflow', () => {
  const value = computeIntegers({ value: 37, bits: '8', signed: true })
  assert.equal(value.binary, '00100101')
  assert.equal(value.hex, '0x25')
  assert.equal(value.signBit, 0)
  assert.equal(value.bits.length, 8)
  assert.equal(value.bits[0]!.weight, 128)
  assert.equal(value.bits[0]!.isSign, true)

  const minusOne = computeIntegers({ value: -1, bits: '8', signed: true })
  assert.equal(minusOne.binary, '11111111')
  assert.equal(minusOne.hex, '0xFF')
  assert.equal(minusOne.rawUnsigned, 255)
  assert.equal(minusOne.onesComplement, '00000000')
  assert.equal(minusOne.signBit, 1)

  const min8 = computeIntegers({ value: -128, bits: '8', signed: true })
  assert.equal(min8.binary, '10000000')
  assert.equal(min8.min, -128)
  assert.equal(min8.max, 127)

  assert.throws(() => computeIntegers({ value: 128, bits: '8', signed: true }), SimulationValidationError)
  assert.throws(() => computeIntegers({ value: -129, bits: '8', signed: true }), SimulationValidationError)

  const unsigned = computeIntegers({ value: 200, bits: '8', signed: false })
  assert.equal(unsigned.binary, '11001000')
  assert.equal(unsigned.hex, '0xC8')
  assert.equal(unsigned.signBit, 1)

  assert.throws(() => computeIntegers({ value: -1, bits: '8', signed: false }), SimulationValidationError)
  assert.equal(computeIntegers({ value: -1, bits: '4', signed: true }).binary, '1111')
})
