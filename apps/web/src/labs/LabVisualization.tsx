import type {
  BeamResult,
  BridgeResult,
  ConductionResult,
  FilterResult,
  InclineResult,
  IntegersResult,
  LogicResult,
  OhmResult,
  OscillatorResult,
  ParamValues,
  ProjectileResult,
  RcResult,
  SortingResult,
  SubnetResult,
} from '@engilab/shared'
import { OhmLabView } from './OhmLabView'
import { RcLabView } from './RcLabView'
import { BridgeLabView } from './BridgeLabView'
import { FilterLabView } from './FilterLabView'
import { LogicLabView } from './LogicLabView'
import { SubnettingLabView } from './SubnettingLabView'
import { SortingLabView } from './SortingLabView'
import { IntegersLabView } from './IntegersLabView'
import { InclineLabView } from './InclineLabView'
import { ProjectileLabView } from './ProjectileLabView'
import { OscillatorLabView } from './OscillatorLabView'
import { BeamLabView } from './BeamLabView'
import { ConductionLabView } from './ConductionLabView'

/** Selecciona a visualização específica de cada laboratório. */
export function LabVisualization({
  labId,
  result,
  values,
}: {
  labId: string
  result: unknown
  values: ParamValues
}) {
  switch (labId) {
    case 'lei-ohm-associacoes':
      return <OhmLabView result={result as OhmResult} values={values} />
    case 'circuito-rc':
      return <RcLabView result={result as RcResult} />
    case 'divisor-wheatstone':
      return <BridgeLabView result={result as BridgeResult} values={values} />
    case 'filtro-rc':
      return <FilterLabView result={result as FilterResult} />
    case 'portas-logicas':
      return <LogicLabView result={result as LogicResult} values={values} />
    case 'subnetting-ipv4':
      return <SubnettingLabView result={result as SubnetResult} />
    case 'ordenacao':
      return <SortingLabView result={result as SortingResult} />
    case 'representacao-inteiros':
      return <IntegersLabView result={result as IntegersResult} />
    case 'plano-inclinado':
      return <InclineLabView result={result as InclineResult} />
    case 'movimento-projectil':
      return <ProjectileLabView result={result as ProjectileResult} />
    case 'sistema-massa-mola':
      return <OscillatorLabView result={result as OscillatorResult} />
    case 'viga-biapoiada':
      return <BeamLabView result={result as BeamResult} />
    case 'conducao-calor':
      return <ConductionLabView result={result as ConductionResult} values={values} />
    default:
      return null
  }
}
