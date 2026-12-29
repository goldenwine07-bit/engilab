import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type SortAlgorithm = 'bubble' | 'insertion' | 'selection' | 'quick'

export type SortingParams = {
  algorithm: SortAlgorithm
  size: number
  seed: number
}

export interface SortStep {
  array: number[]
  comparing: number[]
  swapping: number[]
  sorted: number[]
  pivot: number | null
  description: string
}

export interface SortingResult {
  algorithm: SortAlgorithm
  algorithmLabel: string
  initial: number[]
  sorted: number[]
  steps: SortStep[]
  comparisons: number
  swaps: number
  stepCount: number
  timeComplexity: string
  spaceComplexity: string
  stable: boolean
}

export const SORT_ALGORITHM_INFO: Record<
  SortAlgorithm,
  { label: string; timeComplexity: string; spaceComplexity: string; stable: boolean }
> = {
  bubble: {
    label: 'Bubble Sort',
    timeComplexity: 'O(n²) — melhor caso O(n) com paragem antecipada',
    spaceComplexity: 'O(1)',
    stable: true,
  },
  insertion: {
    label: 'Insertion Sort',
    timeComplexity: 'O(n²) — melhor caso O(n)',
    spaceComplexity: 'O(1)',
    stable: true,
  },
  selection: {
    label: 'Selection Sort',
    timeComplexity: 'O(n²) em todos os casos',
    spaceComplexity: 'O(1)',
    stable: false,
  },
  quick: {
    label: 'Quick Sort (Lomuto)',
    timeComplexity: 'O(n log n) em média; O(n²) no pior caso',
    spaceComplexity: 'O(log n) — pilha de recursão',
    stable: false,
  },
}

export const SORTING_LAB: LabMetadata = {
  id: 'ordenacao',
  area: 'informatica',
  mode: '2D',
  difficulty: 'Intermédio',
  durationMinutes: 25,
  title: 'Algoritmos de Ordenação — Visualizador Passo a Passo',
  summary:
    'Compare algoritmos de ordenação clássicos, execute cada passo da execução e conte comparações e trocas.',
  objectives: [
    'Compreender o funcionamento dos algoritmos Bubble, Insertion, Selection e Quick Sort.',
    'Relacionar o número de comparações e trocas com a complexidade temporal.',
    'Interpretar a partição do Quick Sort e a noção de estabilidade.',
    'Comparar o desempenho dos algoritmos em diferentes entradas.',
  ],
  theory: [
    'A ordenação é um dos problemas fundamentais da computação: dada uma sequência de elementos, pretende-se dispô-los por ordem crescente. Os algoritmos elementares (Bubble, Insertion e Selection Sort) comparam pares de elementos sucessivamente e executam O(n²) comparações no pior caso.',
    'O Quick Sort aplica a estratégia de divisão e conquista: escolhe um pivô (aqui o último elemento do segmento, segundo o esquema de Lomuto), particiona o segmento colocando à esquerda os elementos menores que o pivô e à direita os maiores, e ordena recursivamente as duas partições.',
    'A animação mostra, em cada passo, os índices comparados (âmbar), os índices trocados (vermelho), o pivô (violeta) e os elementos já na posição final (verde). O contador de comparações e trocas permite comparar experimentalmente o comportamento dos algoritmos.',
  ],
  procedure: [
    'Escolha o algoritmo de ordenação e as dimensões do conjunto de dados.',
    'Altere a semente aleatória para gerar diferentes permutações iniciais.',
    'Execute a animação usando reproduzir/pausar ou avance passo a passo.',
    'Observe as cores, as comparações e as trocas registadas em cada operação.',
    'Compare os contadores obtidos com a complexidade teórica de cada algoritmo.',
  ],
  formulas: [
    { expression: 'Bubble/Insertion/Selection: O(n²)', description: 'Complexidade temporal no pior caso.' },
    { expression: 'Quick Sort: O(n log n) médio, O(n²) pior caso', description: 'Divisão e conquista com partição de Lomuto.' },
    { expression: 'Comparações máximas de Bubble = n·(n−1)/2', description: 'Pior caso para uma entrada em ordem inversa.' },
  ],
  references: [
    'Cormen, T. H., Leiserson, C. E., Rivest, R. L. & Stein, C. — Introduction to Algorithms, 4.ª ed., MIT Press, 2022.',
    'Sedgewick, R. & Wayne, K. — Algorithms, 4.ª ed., Addison-Wesley, 2011.',
    'Knuth, D. E. — The Art of Computer Programming, Vol. 3: Sorting and Searching, 2.ª ed., Addison-Wesley, 1998.',
  ],
  parameters: [
    {
      kind: 'select',
      key: 'algorithm',
      label: 'Algoritmo',
      defaultValue: 'bubble',
      options: [
        { label: 'Bubble Sort', value: 'bubble' },
        { label: 'Insertion Sort', value: 'insertion' },
        { label: 'Selection Sort', value: 'selection' },
        { label: 'Quick Sort (Lomuto)', value: 'quick' },
      ],
    },
    { kind: 'number', key: 'size', label: 'Número de elementos', min: 5, max: 20, step: 1, defaultValue: 10 },
    { kind: 'number', key: 'seed', label: 'Semente aleatória', min: 1, max: 999, step: 1, defaultValue: 42 },
  ],
}

/** Gerador pseudo-aleatório determinístico (mulberry32). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createInitialArray(size: number, seed: number): number[] {
  const rng = mulberry32(seed)
  const base: number[] = []
  for (let index = 0; index < size; index += 1) {
    base.push(Math.round(8 + (index * 90) / Math.max(1, size - 1)))
  }
  for (let index = base.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1))
    const current = base[index] as number
    base[index] = base[swapIndex] as number
    base[swapIndex] = current
  }
  return base
}

export function computeSorting(params: SortingParams): SortingResult {
  const { algorithm } = params
  assertValid(
    algorithm === 'bubble' || algorithm === 'insertion' || algorithm === 'selection' || algorithm === 'quick',
    'Algoritmo de ordenação inválido.',
  )
  const size = requireInRange(params.size, 'Número de elementos', 5, 20)
  assertValid(Number.isInteger(size), 'O número de elementos deve ser inteiro.')
  const seed = requireInRange(params.seed, 'Semente aleatória', 1, 999)
  assertValid(Number.isInteger(seed), 'A semente deve ser inteira.')

  const array = createInitialArray(size, seed)
  const initial = [...array]
  const steps: SortStep[] = []
  const sorted = new Set<number>()
  let comparisons = 0
  let swaps = 0

  const sortedList = () => Array.from(sorted).sort((a, b) => a - b)
  const record = (
    description: string,
    comparing: number[] = [],
    swapping: number[] = [],
    pivot: number | null = null,
    final = false,
  ) => {
    steps.push({
      array: [...array],
      comparing: final ? [] : comparing,
      swapping: final ? [] : swapping,
      sorted: final ? Array.from({ length: size }, (_, i) => i) : sortedList(),
      pivot: final ? null : pivot,
      description,
    })
  }

  record('Array inicial antes da ordenação.')

  if (algorithm === 'bubble') {
    for (let pass = 0; pass < size - 1; pass += 1) {
      let swappedInPass = false
      for (let j = 0; j < size - 1 - pass; j += 1) {
        const left = array[j] as number
        const right = array[j + 1] as number
        comparisons += 1
        record(`Comparar ${left} com ${right}.`, [j, j + 1])
        if (left > right) {
          array[j] = right
          array[j + 1] = left
          swaps += 1
          swappedInPass = true
          record(`Trocar ${left} e ${right}.`, [], [j, j + 1])
        }
      }
      sorted.add(size - 1 - pass)
      if (!swappedInPass) {
        for (let k = 0; k < size; k += 1) sorted.add(k)
        break
      }
    }
  } else if (algorithm === 'insertion') {
    for (let i = 1; i < size; i += 1) {
      let j = i
      while (j > 0) {
        const previous = array[j - 1] as number
        const current = array[j] as number
        comparisons += 1
        record(`Comparar ${previous} com ${current}.`, [j - 1, j])
        if (previous > current) {
          array[j - 1] = current
          array[j] = previous
          swaps += 1
          record(`Trocar ${previous} e ${current}.`, [], [j - 1, j])
          j -= 1
        } else {
          break
        }
      }
    }
  } else if (algorithm === 'selection') {
    for (let i = 0; i < size - 1; i += 1) {
      let minIndex = i
      for (let j = i + 1; j < size; j += 1) {
        comparisons += 1
        record(`Comparar ${array[minIndex]} (mínimo actual) com ${array[j]}.`, [minIndex, j])
        if ((array[j] as number) < (array[minIndex] as number)) {
          minIndex = j
        }
      }
      if (minIndex !== i) {
        const a = array[i] as number
        const b = array[minIndex] as number
        array[i] = b
        array[minIndex] = a
        swaps += 1
        record(`Colocar ${b} na posição ${i} (troca com ${a}).`, [], [i, minIndex])
      }
      sorted.add(i)
    }
    sorted.add(size - 1)
  } else {
    const quickSort = (lo: number, hi: number) => {
      if (lo > hi) return
      if (lo === hi) {
        sorted.add(lo)
        record(`O elemento ${array[lo]} já está na posição final.`)
        return
      }
      const pivot = array[hi] as number
      record(`Iniciar partição de [${lo}..${hi}] com pivô ${pivot}.`, [], [], hi)
      let i = lo
      for (let j = lo; j < hi; j += 1) {
        comparisons += 1
        record(`Comparar ${array[j]} com o pivô ${pivot}.`, [j, hi], [], hi)
        if ((array[j] as number) < pivot) {
          if (i !== j) {
            const a = array[i] as number
            const b = array[j] as number
            array[i] = b
            array[j] = a
            swaps += 1
            record(`Trocar ${a} e ${b} para manter os menores à esquerda.`, [], [i, j], hi)
          }
          i += 1
        }
      }
      if (i !== hi) {
        const a = array[i] as number
        const b = array[hi] as number
        array[i] = b
        array[hi] = a
        swaps += 1
      }
      sorted.add(i)
      record(`Pivô ${pivot} colocado na posição final ${i}.`, [], i === hi ? [] : [i, hi])
      quickSort(lo, i - 1)
      quickSort(i + 1, hi)
    }
    quickSort(0, size - 1)
  }

  // Passo final: todos os elementos ordenados.
  record('Ordenação concluída — todos os elementos estão nas posições finais.', [], [], null, true)

  const info = SORT_ALGORITHM_INFO[algorithm]
  return {
    algorithm,
    algorithmLabel: info.label,
    initial,
    sorted: [...array].sort((a, b) => a - b),
    steps,
    comparisons,
    swaps,
    stepCount: steps.length,
    timeComplexity: info.timeComplexity,
    spaceComplexity: info.spaceComplexity,
    stable: info.stable,
  }
}

export function summarizeSorting(result: SortingResult): SummaryItem[] {
  return [
    { label: 'Algoritmo', value: result.algorithmLabel, highlight: true },
    { label: 'Comparações', value: String(result.comparisons) },
    { label: 'Trocas', value: String(result.swaps) },
    { label: 'Passos registados', value: String(result.stepCount) },
    { label: 'Complexidade', value: result.timeComplexity.split('—')[0]?.trim() ?? result.timeComplexity },
  ]
}

export function sortingParamsFrom(values: ParamValues): SortingParams {
  return {
    algorithm: values.algorithm as SortAlgorithm,
    size: Number(values.size),
    seed: Number(values.seed),
  }
}
