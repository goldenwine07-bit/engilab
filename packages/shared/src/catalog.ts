import type { AreaId, LabMetadata, LabMode, Difficulty } from '@engilab/simulation-core'
import { normalizeText } from '@engilab/simulation-core'
import { OHM_LAB, RC_LAB, BRIDGE_LAB, FILTER_LAB } from '@engilab/electronics'
import { LOGIC_LAB, SUBNETTING_LAB, SORTING_LAB, INTEGERS_LAB } from '@engilab/informatics'
import { INCLINE_LAB, PROJECTILE_LAB, OSCILLATOR_LAB, BEAM_LAB, CONDUCTION_LAB } from '@engilab/mechanics'

export interface AreaInfo {
  id: AreaId
  label: string
  shortLabel: string
  description: string
  disciplines: string[]
  topics: string[]
}

export const AREAS: AreaInfo[] = [
  {
    id: 'electronica',
    label: 'Engenharia Electrónica e Electrotécnica',
    shortLabel: 'Electrónica e Electrotécnica',
    description: 'Circuitos, sistemas eléctricos, electrónica aplicada e instrumentação virtual.',
    disciplines: [
      'Circuitos Eléctricos',
      'Electrónica Analógica',
      'Electrónica Digital',
      'Máquinas e Sistemas Eléctricos',
    ],
    topics: [
      'Corrente contínua e alternada',
      'Lei de Ohm e leis de Kirchhoff',
      'Associações de resistências',
      'Circuitos RC e filtros',
      'Medições com instrumentos virtuais',
    ],
  },
  {
    id: 'informatica',
    label: 'Engenharia Informática',
    shortLabel: 'Engenharia Informática',
    description: 'Lógica digital, redes, arquitectura de computadores, algoritmos e programação.',
    disciplines: [
      'Sistemas Digitais',
      'Redes de Computadores',
      'Arquitectura de Computadores',
      'Algoritmos e Estruturas de Dados',
    ],
    topics: [
      'Portas e circuitos lógicos',
      'Endereçamento e subnetting IPv4',
      'Representação de dados',
      'Algoritmos de ordenação',
      'Sistemas operativos e computação',
    ],
  },
  {
    id: 'mecanica',
    label: 'Engenharia Mecânica',
    shortLabel: 'Engenharia Mecânica',
    description: 'Cinemática, dinâmica, forças, mecanismos, termodinâmica e transferência de calor.',
    disciplines: [
      'Mecânica Geral',
      'Cinemática e Dinâmica',
      'Resistência dos Materiais',
      'Termodinâmica e Transferência de Calor',
    ],
    topics: [
      'Forças, momentos e equilíbrio',
      'Cinemática e dinâmica',
      'Movimento oscilatório e amortecimento',
      'Vigas e esforços internos',
      'Condução de calor em paredes compostas',
    ],
  },
]

export const AREA_MAP: Record<AreaId, AreaInfo> = {
  electronica: AREAS[0] as AreaInfo,
  informatica: AREAS[1] as AreaInfo,
  mecanica: AREAS[2] as AreaInfo,
}

export const LABS: LabMetadata[] = [
  OHM_LAB,
  RC_LAB,
  BRIDGE_LAB,
  FILTER_LAB,
  LOGIC_LAB,
  SUBNETTING_LAB,
  SORTING_LAB,
  INTEGERS_LAB,
  INCLINE_LAB,
  PROJECTILE_LAB,
  OSCILLATOR_LAB,
  BEAM_LAB,
  CONDUCTION_LAB,
]

export function getLab(labId: string): LabMetadata | undefined {
  return LABS.find((lab) => lab.id === labId)
}

export function labsByArea(area: AreaId): LabMetadata[] {
  return LABS.filter((lab) => lab.area === area)
}

export function countLabsByArea(area: AreaId): number {
  return labsByArea(area).length
}

export function labSearchText(lab: LabMetadata): string {
  return [
    lab.title,
    lab.summary,
    AREA_MAP[lab.area].label,
    lab.difficulty,
    lab.mode,
    ...lab.objectives,
  ].join(' ')
}

export function searchLabs(query: string, labs: LabMetadata[] = LABS): LabMetadata[] {
  const normalized = normalizeText(query)
  if (!normalized) return labs
  const terms = normalized.split(/\s+/)
  return labs.filter((lab) => {
    const haystack = normalizeText(labSearchText(lab))
    return terms.every((term) => haystack.includes(term))
  })
}

export const LAB_MODES: LabMode[] = ['2D', '3D']
export const LAB_DIFFICULTIES: Difficulty[] = ['Iniciante', 'Intermédio', 'Avançado']

export const LAB_COUNT_BY_AREA: Record<AreaId, number> = {
  electronica: labsByArea('electronica').length,
  informatica: labsByArea('informatica').length,
  mecanica: labsByArea('mecanica').length,
}
