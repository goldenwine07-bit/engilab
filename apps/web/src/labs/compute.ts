import {
  beamParamsFrom,
  bridgeParamsFrom,
  computeBeam,
  computeBridge,
  computeConduction,
  computeFilter,
  computeIncline,
  computeIntegers,
  computeLogic,
  computeOhm,
  computeOscillator,
  computeProjectile,
  computeRc,
  computeSorting,
  computeSubnetting,
  conductionParamsFrom,
  filterParamsFrom,
  inclineParamsFrom,
  integersParamsFrom,
  logicParamsFrom,
  ohmParamsFrom,
  oscillatorParamsFrom,
  projectileParamsFrom,
  rcParamsFrom,
  sortingParamsFrom,
  subnettingParamsFrom,
  summarizeBeam,
  summarizeBridge,
  summarizeConduction,
  summarizeFilter,
  summarizeIncline,
  summarizeIntegers,
  summarizeLogic,
  summarizeOhm,
  summarizeOscillator,
  summarizeProjectile,
  summarizeRc,
  summarizeSorting,
  summarizeSubnetting,
  type ParamValues,
  type SummaryItem,
} from '@engilab/shared'

/** Executa o modelo de simulação correspondente ao laboratório seleccionado. */
export function computeLab(labId: string, values: ParamValues): unknown {
  switch (labId) {
    case 'lei-ohm-associacoes':
      return computeOhm(ohmParamsFrom(values))
    case 'circuito-rc':
      return computeRc(rcParamsFrom(values))
    case 'divisor-wheatstone':
      return computeBridge(bridgeParamsFrom(values))
    case 'filtro-rc':
      return computeFilter(filterParamsFrom(values))
    case 'portas-logicas':
      return computeLogic(logicParamsFrom(values))
    case 'subnetting-ipv4':
      return computeSubnetting(subnettingParamsFrom(values))
    case 'ordenacao':
      return computeSorting(sortingParamsFrom(values))
    case 'representacao-inteiros':
      return computeIntegers(integersParamsFrom(values))
    case 'plano-inclinado':
      return computeIncline(inclineParamsFrom(values))
    case 'movimento-projectil':
      return computeProjectile(projectileParamsFrom(values))
    case 'sistema-massa-mola':
      return computeOscillator(oscillatorParamsFrom(values))
    case 'viga-biapoiada':
      return computeBeam(beamParamsFrom(values))
    case 'conducao-calor':
      return computeConduction(conductionParamsFrom(values))
    default:
      throw new Error('Laboratório desconhecido.')
  }
}

/** Constrói a lista de indicadores resumidos (valores prontos a apresentar) para um resultado. */
export function summarizeLab(labId: string, result: unknown): SummaryItem[] {
  switch (labId) {
    case 'lei-ohm-associacoes':
      return summarizeOhm(result as ReturnType<typeof computeOhm>)
    case 'circuito-rc':
      return summarizeRc(result as ReturnType<typeof computeRc>)
    case 'divisor-wheatstone':
      return summarizeBridge(result as ReturnType<typeof computeBridge>)
    case 'filtro-rc':
      return summarizeFilter(result as ReturnType<typeof computeFilter>)
    case 'portas-logicas':
      return summarizeLogic(result as ReturnType<typeof computeLogic>)
    case 'subnetting-ipv4':
      return summarizeSubnetting(result as ReturnType<typeof computeSubnetting>)
    case 'ordenacao':
      return summarizeSorting(result as ReturnType<typeof computeSorting>)
    case 'representacao-inteiros':
      return summarizeIntegers(result as ReturnType<typeof computeIntegers>)
    case 'plano-inclinado':
      return summarizeIncline(result as ReturnType<typeof computeIncline>)
    case 'movimento-projectil':
      return summarizeProjectile(result as ReturnType<typeof computeProjectile>)
    case 'sistema-massa-mola':
      return summarizeOscillator(result as ReturnType<typeof computeOscillator>)
    case 'viga-biapoiada':
      return summarizeBeam(result as ReturnType<typeof computeBeam>)
    case 'conducao-calor':
      return summarizeConduction(result as ReturnType<typeof computeConduction>)
    default:
      return []
  }
}
