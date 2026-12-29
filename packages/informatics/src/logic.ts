import {
  assertValid,
  type LabMetadata,
  type ParamValue,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type LogicCircuit = 'meio-somador' | 'somador-completo' | 'multiplexador'
export type LogicBit = '0' | '1'

export type LogicParams = {
  circuit: LogicCircuit
  a: LogicBit
  b: LogicBit
  sel: LogicBit
}

export type Bit = 0 | 1

export interface LogicOutput {
  key: 's' | 'cout' | 'y'
  label: string
  value: Bit
}

export interface TruthRow {
  a: Bit
  b: Bit
  sel: Bit
  outputs: Partial<Record<'s' | 'cout' | 'y', Bit>>
}

export interface LogicResult {
  circuit: LogicCircuit
  circuitLabel: string
  outputs: LogicOutput[]
  truthTable: TruthRow[]
  expression: string
  inputLabels: { sel: string }
}

export const LOGIC_CIRCUIT_LABELS: Record<LogicCircuit, string> = {
  'meio-somador': 'Meio somador',
  'somador-completo': 'Somador completo',
  multiplexador: 'Multiplexador 2:1',
}

export const LOGIC_LAB: LabMetadata = {
  id: 'portas-logicas',
  area: 'informatica',
  mode: '2D',
  difficulty: 'Iniciante',
  durationMinutes: 20,
  title: 'Circuitos de Portas Lógicas',
  summary:
    'Simule circuitos combinatórios (meio somador, somador completo e multiplexador) e gere automaticamente a tabela de verdade.',
  objectives: [
    'Identificar as portas lógicas AND, OR, NOT e XOR e as suas tabelas de verdade.',
    'Analisar circuitos combinatórios através da propagação de sinais.',
    'Construir a tabela de verdade de um somador e de um multiplexador.',
    'Relacionar expressões booleanas com a implementação em portas lógicas.',
  ],
  theory: [
    'Os circuitos combinatórios produzem saídas que dependem apenas das entradas actuais. As portas lógicas elementares implementam operações booleanas: AND (conjunção), OR (disjunção), NOT (negação) e XOR (disjunção exclusiva).',
    'O meio somador soma dois bits A e B, produzindo a soma S = A ⊕ B e o transporte Cout = A·B. O somador completo acrescenta uma entrada de transporte Cin: combina um primeiro meio somador (A, B) com um segundo (S1, Cin), e o transporte final é a disjunção dos transportes intermédios.',
    'O multiplexador 2:1 selecciona uma de duas entradas de dados: Y = A quando o sinal de selecção S = 0 e Y = B quando S = 1, ou seja, Y = (A·S̄) + (B·S). A tabela de verdade é gerada automaticamente para todas as combinações de entrada.',
  ],
  procedure: [
    'Escolha o circuito combinatório a analisar.',
    'Alterne as entradas entre 0 e 1 e observe a propagação do sinal até às saídas.',
    'Confirme cada linha do circuito na tabela de verdade apresentada.',
    'No multiplexador, varie o sinal de selecção S e verifique qual das entradas chega à saída.',
    'Registe a experiência com os valores de entrada testados.',
  ],
  formulas: [
    { expression: 'S = A ⊕ B;  Cout = A · B', description: 'Meio somador.' },
    { expression: 'S = A ⊕ B ⊕ Cin', description: 'Soma do somador completo.' },
    { expression: 'Cout = A·B + Cin·(A ⊕ B)', description: 'Transporte do somador completo.' },
    { expression: 'Y = A·S̄ + B·S', description: 'Multiplexador 2:1 com selecção S.' },
  ],
  references: [
    'Mano, M. M. & Ciletti, M. D. — Digital Design, 6.ª ed., Pearson, 2018.',
    'Floyd, T. L. — Digital Fundamentals, 11.ª ed., Pearson, 2015.',
    'Wakerly, J. F. — Digital Design: Principles and Practices, 5.ª ed., Pearson, 2018.',
  ],
  parameters: [
    {
      kind: 'select',
      key: 'circuit',
      label: 'Circuito combinatório',
      defaultValue: 'meio-somador',
      options: [
        { label: 'Meio somador', value: 'meio-somador' },
        { label: 'Somador completo', value: 'somador-completo' },
        { label: 'Multiplexador 2:1', value: 'multiplexador' },
      ],
    },
    {
      kind: 'select',
      key: 'a',
      label: 'Entrada A',
      defaultValue: '1',
      options: [
        { label: '0 (baixo)', value: '0' },
        { label: '1 (alto)', value: '1' },
      ],
    },
    {
      kind: 'select',
      key: 'b',
      label: 'Entrada B',
      defaultValue: '0',
      options: [
        { label: '0 (baixo)', value: '0' },
        { label: '1 (alto)', value: '1' },
      ],
    },
    {
      kind: 'select',
      key: 'sel',
      label: 'Entrada C / Selecção (Cin ou S)',
      defaultValue: '0',
      options: [
        { label: '0 (baixo)', value: '0' },
        { label: '1 (alto)', value: '1' },
      ],
      help: 'Usada como transporte de entrada (Cin) no somador completo e como selecção (S) no multiplexador.',
    },
  ],
}

function bitOf(value: LogicBit): Bit {
  return value === '1' ? 1 : 0
}

function toBit(value: boolean): Bit {
  return value ? 1 : 0
}

function evaluate(circuit: LogicCircuit, a: Bit, b: Bit, sel: Bit): LogicOutput[] {
  if (circuit === 'meio-somador') {
    return [
      { key: 's', label: 'Soma (S)', value: toBit(a !== b) },
      { key: 'cout', label: 'Transporte (Cout)', value: toBit(a === 1 && b === 1) },
    ]
  }
  if (circuit === 'somador-completo') {
    const s1 = a ^ b
    const c1 = a & b
    const sum = s1 ^ sel
    const c2 = s1 & sel
    const cout = c1 | c2
    return [
      { key: 's', label: 'Soma (S)', value: sum as Bit },
      { key: 'cout', label: 'Transporte (Cout)', value: cout as Bit },
    ]
  }
  return [{ key: 'y', label: 'Saída (Y)', value: (sel === 1 ? b : a) }]
}

const EXPRESSIONS: Record<LogicCircuit, string> = {
  'meio-somador': 'S = A ⊕ B ;  Cout = A · B',
  'somador-completo': 'S = A ⊕ B ⊕ Cin ;  Cout = A·B + Cin·(A ⊕ B)',
  multiplexador: 'Y = A·S̄ + B·S',
}

export function computeLogic(params: LogicParams): LogicResult {
  const { circuit } = params
  assertValid(
    circuit === 'meio-somador' || circuit === 'somador-completo' || circuit === 'multiplexador',
    'Circuito lógico inválido.',
  )
  assertValid(params.a === '0' || params.a === '1', 'A entrada A deve ser 0 ou 1.')
  assertValid(params.b === '0' || params.b === '1', 'A entrada B deve ser 0 ou 1.')
  assertValid(params.sel === '0' || params.sel === '1', 'A entrada C/Selecção deve ser 0 ou 1.')

  const a = bitOf(params.a)
  const b = bitOf(params.b)
  const sel = bitOf(params.sel)
  const outputs = evaluate(circuit, a, b, sel)

  const truthTable: TruthRow[] = []
  if (circuit === 'meio-somador') {
    for (const ai of [0, 1] as Bit[]) {
      for (const bi of [0, 1] as Bit[]) {
        const rowOutputs = evaluate(circuit, ai, bi, 0)
        truthTable.push({
          a: ai,
          b: bi,
          sel: 0,
          outputs: Object.fromEntries(rowOutputs.map((o) => [o.key, o.value])),
        })
      }
    }
  } else if (circuit === 'somador-completo') {
    for (const ai of [0, 1] as Bit[]) {
      for (const bi of [0, 1] as Bit[]) {
        for (const ci of [0, 1] as Bit[]) {
          const rowOutputs = evaluate(circuit, ai, bi, ci)
          truthTable.push({
            a: ai,
            b: bi,
            sel: ci,
            outputs: Object.fromEntries(rowOutputs.map((o) => [o.key, o.value])),
          })
        }
      }
    }
  } else {
    for (const si of [0, 1] as Bit[]) {
      for (const ai of [0, 1] as Bit[]) {
        for (const bi of [0, 1] as Bit[]) {
          const rowOutputs = evaluate(circuit, ai, bi, si)
          truthTable.push({
            a: ai,
            b: bi,
            sel: si,
            outputs: Object.fromEntries(rowOutputs.map((o) => [o.key, o.value])),
          })
        }
      }
    }
  }

  return {
    circuit,
    circuitLabel: LOGIC_CIRCUIT_LABELS[circuit],
    outputs,
    truthTable,
    expression: EXPRESSIONS[circuit],
    inputLabels: { sel: circuit === 'multiplexador' ? 'S' : 'Cin' },
  }
}

export function summarizeLogic(result: LogicResult): SummaryItem[] {
  return result.outputs.map((output) => ({
    label: output.label,
    value: String(output.value),
    highlight: output.value === 1,
  }))
}

function toBitValue(value: ParamValue): LogicBit {
  return value === '1' || value === 1 ? '1' : '0'
}

export function logicParamsFrom(values: ParamValues): LogicParams {
  return {
    circuit: values.circuit as LogicCircuit,
    a: toBitValue(values.a),
    b: toBitValue(values.b),
    sel: toBitValue(values.sel),
  }
}
