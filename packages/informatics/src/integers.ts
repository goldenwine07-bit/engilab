import {
  assertValid,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type IntegerWidth = 4 | 8 | 16 | 32

export type IntegersParams = {
  value: number
  bits: string
  signed: boolean
}

export interface BitCell {
  position: number
  weight: number
  bit: 0 | 1
  isSign: boolean
}

export interface IntegersResult {
  value: number
  width: number
  signed: boolean
  binary: string
  hex: string
  octal: string
  rawUnsigned: number
  min: number
  max: number
  totalValues: number
  signBit: 0 | 1
  onesComplement: string | null
  bits: BitCell[]
}

export const INTEGERS_LAB: LabMetadata = {
  id: 'representacao-inteiros',
  area: 'informatica',
  mode: '2D',
  difficulty: 'Iniciante',
  durationMinutes: 20,
  title: 'Representação de Inteiros e Conversão de Bases',
  summary:
    'Represente números inteiros em binário, hexadecimal e octal, analise o complemento para dois e detecte valores fora do intervalo.',
  objectives: [
    'Converter números inteiros entre as bases decimal, binária, octal e hexadecimal.',
    'Representar números negativos em complemento para dois.',
    'Determinar o intervalo de valores representáveis com e sem sinal.',
    'Identificar situações de overflow aritmético numa dada largura de palavra.',
  ],
  theory: [
    'Um computador armazena inteiros em palavras de largura fixa (4, 8, 16 ou 32 bits). Sem sinal, todos os bits contribuem para a magnitude, pelo que uma palavra de w bits representa valores entre 0 e 2^w − 1.',
    'Com sinal, utiliza-se geralmente a representação em complemento para dois: o bit mais significativo tem peso negativo (−2^(w−1)) e os restantes têm os pesos habituais. O intervalo representável passa a ser [−2^(w−1), 2^(w−1) − 1].',
    'Para obter o complemento para dois de um número negativo, inverte-se bit a bit a representação do seu módulo (complemento para um) e soma-se 1. Se o valor introduzido não couber no intervalo da largura escolhida, ocorre overflow e a representação não é possível sem alterar a semântica.',
  ],
  procedure: [
    'Escolha a largura de palavra (4, 8, 16 ou 32 bits) e o tipo de representação (com ou sem sinal).',
    'Introduza um valor inteiro dentro ou fora do intervalo representável.',
    'Observe a representação binária, hexadecimal e octal e os pesos de cada bit.',
    'Para valores negativos, compare o binário com o complemento para um e o complemento para dois.',
    'Teste valores limite (por exemplo, −128 e 127 em 8 bits com sinal) e provoque situações de overflow.',
  ],
  formulas: [
    { expression: 'Sem sinal: 0 … 2^w − 1', description: 'Intervalo de representação.' },
    { expression: 'Com sinal: −2^(w−1) … 2^(w−1) − 1', description: 'Intervalo em complemento para dois.' },
    { expression: 'Valor = −b_{w−1}·2^(w−1) + Σ b_i·2^i', description: 'Valor de uma palavra em complemento para dois.' },
    { expression: 'Complemento para dois = NOT(bits) + 1', description: 'Obtido a partir do módulo do número negativo.' },
  ],
  references: [
    'Patterson, D. A. & Hennessy, J. L. — Computer Organization and Design: The Hardware/Software Interface, 5.ª ed., Morgan Kaufmann, 2014.',
    'Stallings, W. — Computer Organization and Architecture, 11.ª ed., Pearson, 2019.',
    'Tanenbaum, A. S. & Bos, H. — Modern Operating Systems, 5.ª ed., Pearson, 2023.',
  ],
  parameters: [
    {
      kind: 'number',
      key: 'value',
      label: 'Valor inteiro (decimal)',
      min: -2147483648,
      max: 2147483647,
      step: 1,
      defaultValue: 37,
    },
    {
      kind: 'select',
      key: 'bits',
      label: 'Largura da palavra',
      defaultValue: '8',
      options: [
        { label: '4 bits (nibble)', value: '4' },
        { label: '8 bits (byte)', value: '8' },
        { label: '16 bits', value: '16' },
        { label: '32 bits', value: '32' },
      ],
    },
    {
      kind: 'boolean',
      key: 'signed',
      label: 'Representação com sinal (complemento para dois)',
      defaultValue: true,
    },
  ],
}

export function computeIntegers(params: IntegersParams): IntegersResult {
  const width = Number(params.bits)
  assertValid(
    width === 4 || width === 8 || width === 16 || width === 32,
    'Largura de palavra inválida. Escolha 4, 8, 16 ou 32 bits.',
  )
  const value = params.value
  assertValid(typeof value === 'number' && Number.isFinite(value), 'Introduza um valor inteiro válido.')
  assertValid(Number.isInteger(value), 'O valor deve ser um número inteiro.')
  const signed = Boolean(params.signed)

  const totalValues = 2 ** width
  const min = signed ? -(2 ** (width - 1)) : 0
  const max = signed ? 2 ** (width - 1) - 1 : totalValues - 1
  assertValid(
    value >= min && value <= max,
    `O valor ${value} não é representável em ${width} bits ${signed ? 'com sinal' : 'sem sinal'} (intervalo: ${min} a ${max}). Ocorreria overflow.`,
  )

  const rawUnsigned = value < 0 ? totalValues + value : value
  const binary = rawUnsigned.toString(2).padStart(width, '0')
  const hexDigits = Math.ceil(width / 4)
  const hex = `0x${rawUnsigned.toString(16).toUpperCase().padStart(hexDigits, '0')}`
  const octal = `0o${rawUnsigned.toString(8)}`
  const signBit: 0 | 1 = binary[0] === '1' ? 1 : 0
  const onesComplement =
    signed && value < 0
      ? binary
          .split('')
          .map((bit) => (bit === '0' ? '1' : '0'))
          .join('')
      : null

  const bits: BitCell[] = []
  for (let position = width - 1; position >= 0; position -= 1) {
    const shift = width - 1 - position
    bits.push({
      position,
      weight: 2 ** position,
      bit: binary[shift] === '1' ? 1 : 0,
      isSign: signed && position === width - 1,
    })
  }

  return {
    value,
    width,
    signed,
    binary,
    hex,
    octal,
    rawUnsigned,
    min,
    max,
    totalValues,
    signBit,
    onesComplement,
    bits,
  }
}

export function summarizeIntegers(result: IntegersResult): SummaryItem[] {
  return [
    { label: 'Binário', value: result.binary, highlight: true },
    { label: 'Hexadecimal', value: result.hex },
    { label: 'Octal', value: result.octal },
    { label: 'Intervalo', value: `${result.min} a ${result.max}` },
  ]
}

export function integersParamsFrom(values: ParamValues): IntegersParams {
  return {
    value: Number(values.value),
    bits: String(values.bits),
    signed: Boolean(values.signed),
  }
}
