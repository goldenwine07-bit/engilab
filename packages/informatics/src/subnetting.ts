import {
  assertValid,
  requireInRange,
  type LabMetadata,
  type ParamValues,
  type SummaryItem,
} from '@engilab/simulation-core'

export type SubnetParams = {
  o1: number
  o2: number
  o3: number
  o4: number
  prefix: number
  newPrefix: number
}

export interface SubnetEntry {
  index: number
  network: string
  broadcast: string
  firstHost: string
  lastHost: string
  usableHosts: number
}

export interface SubnetResult {
  ip: string
  prefix: number
  newPrefix: number
  mask: string
  newMask: string
  wildcard: string
  network: string
  broadcast: string
  firstHost: string
  lastHost: string
  totalAddresses: number
  usableHosts: number
  ipClass: 'A' | 'B' | 'C' | 'D' | 'E'
  scope: 'Privado' | 'Público' | 'Loopback'
  binaryIp: string
  binaryNetwork: string
  totalSubnets: number
  bitsBorrowed: number
  usablePerSubnet: number
  listedSubnets: number
  subnets: SubnetEntry[]
}

export const SUBNETTING_LAB: LabMetadata = {
  id: 'subnetting-ipv4',
  area: 'informatica',
  mode: '2D',
  difficulty: 'Intermédio',
  durationMinutes: 30,
  title: 'Subnetting IPv4 e Máscaras de Rede',
  summary:
    'Calcule endereços de rede, broadcast, intervalos de hosts e divida blocos IPv4 em sub-redes com prefixos variáveis.',
  objectives: [
    'Converter endereços IPv4 entre notação decimal e binária.',
    'Determinar o endereço de rede e de broadcast a partir do prefixo CIDR.',
    'Calcular o número de hosts utilizáveis e o intervalo válido de endereços.',
    'Planear a divisão de uma rede em sub-redes (VLSM/FLSM) e interpretar os bits emprestados.',
  ],
  theory: [
    'Um endereço IPv4 tem 32 bits, divididos em quatro octetos. A máscara de rede identifica quantos bits iniciais pertencem à rede (prefixo /n) e quantos identificam o host. O endereço de rede obtém-se aplicando a operação AND bit a bit entre o IP e a máscara.',
    'O endereço de broadcast tem todos os bits de host iguais a 1. Numa rede com h bits de host, existem 2^h endereços: o primeiro identifica a rede e o último o broadcast, pelo que ficam 2^h − 2 endereços utilizáveis para hosts (excepto /31 e /32, com regras próprias).',
    'Para dividir uma rede em sub-redes iguais, tomam-se emprestados b bits ao campo de host: obtêm-se 2^b sub-redes, cada uma com 2^(h−b) endereços. O novo prefixo é n + b e cada sub-rede tem o seu próprio endereço de rede e de broadcast.',
  ],
  procedure: [
    'Introduza os quatro octetos do endereço IPv4 e o prefixo actual da rede.',
    'Observe a máscara, o endereço de rede, o broadcast e o intervalo de hosts utilizáveis.',
    'Analise a representação binária e identifique a fronteira entre a parte de rede e a parte de host.',
    'Defina um novo prefixo para dividir a rede e examine a lista de sub-redes geradas.',
    'Registe a experiência com o plano de endereçamento obtido.',
  ],
  formulas: [
    { expression: 'Rede = IP AND Máscara', description: 'Endereço de rede (bits de host a zero).' },
    { expression: 'Broadcast = Rede OR (NOT Máscara)', description: 'Endereço de broadcast (bits de host a um).' },
    { expression: 'Hosts utilizáveis = 2^h − 2', description: 'h = 32 − prefixo (para prefixos ≤ 30).' },
    { expression: 'Sub-redes = 2^(novo prefixo − prefixo)', description: 'Número de sub-redes de igual tamanho.' },
    { expression: 'Endereços por sub-rede = 2^(32 − novo prefixo)', description: 'Tamanho de cada bloco de endereçamento.' },
  ],
  references: [
    'Tanenbaum, A. S., Feamster, N. & Wetherall, D. J. — Computer Networks, 6.ª ed., Pearson, 2021.',
    'Kurose, J. F. & Ross, K. W. — Computer Networking: A Top-Down Approach, 8.ª ed., Pearson, 2021.',
    'Forouzan, B. A. — Data Communications and Networking, 5.ª ed., McGraw-Hill, 2013.',
    'RFC 950 — Internet Standard Subnetting Procedure, IETF, 1985.',
  ],
  parameters: [
    { kind: 'number', key: 'o1', label: 'Octeto 1', min: 0, max: 255, step: 1, defaultValue: 192 },
    { kind: 'number', key: 'o2', label: 'Octeto 2', min: 0, max: 255, step: 1, defaultValue: 168 },
    { kind: 'number', key: 'o3', label: 'Octeto 3', min: 0, max: 255, step: 1, defaultValue: 1 },
    { kind: 'number', key: 'o4', label: 'Octeto 4', min: 0, max: 255, step: 1, defaultValue: 10 },
    { kind: 'number', key: 'prefix', label: 'Prefixo actual (CIDR)', unit: '/', min: 0, max: 32, step: 1, defaultValue: 24 },
    {
      kind: 'number',
      key: 'newPrefix',
      label: 'Novo prefixo (sub-redes)',
      unit: '/',
      min: 0,
      max: 32,
      step: 1,
      defaultValue: 26,
      help: 'Deve ser maior ou igual ao prefixo actual.',
    },
  ],
}

function ipToNumber(o1: number, o2: number, o3: number, o4: number): number {
  return (((o1 * 256 + o2) * 256 + o3) * 256 + o4) >>> 0
}

export function numberToIp(value: number): string {
  const n = value >>> 0
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

export function maskFromPrefix(prefix: number): number {
  if (prefix <= 0) return 0
  if (prefix >= 32) return 0xffffffff
  return (0xffffffff << (32 - prefix)) >>> 0
}

function toBinaryOctets(value: number): string {
  return numberToIp(value)
    .split('.')
    .map((octet) => Number(octet).toString(2).padStart(8, '0'))
    .join('.')
}

function classifyScope(o1: number, o2: number): 'Privado' | 'Público' | 'Loopback' {
  if (o1 === 127) return 'Loopback'
  if (o1 === 10) return 'Privado'
  if (o1 === 172 && o2 >= 16 && o2 <= 31) return 'Privado'
  if (o1 === 192 && o2 === 168) return 'Privado'
  return 'Público'
}

function classifyIp(o1: number): 'A' | 'B' | 'C' | 'D' | 'E' {
  if (o1 < 128) return 'A'
  if (o1 < 192) return 'B'
  if (o1 < 224) return 'C'
  if (o1 < 240) return 'D'
  return 'E'
}

export function computeSubnetting(params: SubnetParams): SubnetResult {
  const octets = [params.o1, params.o2, params.o3, params.o4]
  octets.forEach((octet, index) => {
    requireInRange(octet, `Octeto ${index + 1}`, 0, 255)
    assertValid(Number.isInteger(octet), `O octeto ${index + 1} deve ser um número inteiro.`)
  })
  const prefix = requireInRange(params.prefix, 'Prefixo actual', 0, 32)
  const newPrefix = requireInRange(params.newPrefix, 'Novo prefixo', 0, 32)
  assertValid(Number.isInteger(prefix), 'O prefixo actual deve ser inteiro.')
  assertValid(Number.isInteger(newPrefix), 'O novo prefixo deve ser inteiro.')
  assertValid(
    newPrefix >= prefix,
    'O novo prefixo deve ser maior ou igual ao prefixo actual para dividir a rede em sub-redes.',
  )

  const [o1, o2, o3, o4] = octets as [number, number, number, number]
  const ipNumber = ipToNumber(o1, o2, o3, o4)
  const mask = maskFromPrefix(prefix)
  const network = (ipNumber & mask) >>> 0
  const hostBits = 32 - prefix
  const broadcastMask = (~mask) >>> 0
  const broadcast = (network | broadcastMask) >>> 0
  const totalAddresses = 2 ** hostBits
  const usableHosts = prefix >= 31 ? totalAddresses : totalAddresses - 2
  const firstHost = prefix >= 31 ? network : network + 1
  const lastHost = prefix >= 31 ? broadcast : broadcast - 1

  const bitsBorrowed = newPrefix - prefix
  const totalSubnets = 2 ** bitsBorrowed
  const subnetSize = 2 ** (32 - newPrefix)
  const usablePerSubnet = newPrefix >= 31 ? subnetSize : subnetSize - 2
  const newMask = maskFromPrefix(newPrefix)
  const maxListed = 64
  const listedSubnets = Math.min(totalSubnets, maxListed)
  const subnets: SubnetEntry[] = []
  for (let index = 0; index < listedSubnets; index += 1) {
    const base = (network + index * subnetSize) >>> 0
    const broadcastAddress = (base + subnetSize - 1) >>> 0
    subnets.push({
      index: index + 1,
      network: numberToIp(base),
      broadcast: numberToIp(broadcastAddress),
      firstHost: numberToIp(newPrefix >= 31 ? base : base + 1),
      lastHost: numberToIp(newPrefix >= 31 ? broadcastAddress : broadcastAddress - 1),
      usableHosts: usablePerSubnet,
    })
  }

  return {
    ip: numberToIp(ipNumber),
    prefix,
    newPrefix,
    mask: numberToIp(mask),
    newMask: numberToIp(newMask),
    wildcard: numberToIp(broadcastMask),
    network: numberToIp(network),
    broadcast: numberToIp(broadcast),
    firstHost: numberToIp(firstHost),
    lastHost: numberToIp(lastHost),
    totalAddresses,
    usableHosts,
    ipClass: classifyIp(o1),
    scope: classifyScope(o1, o2),
    binaryIp: toBinaryOctets(ipNumber),
    binaryNetwork: toBinaryOctets(network),
    totalSubnets,
    bitsBorrowed,
    usablePerSubnet,
    listedSubnets,
    subnets,
  }
}

export function summarizeSubnetting(result: SubnetResult): SummaryItem[] {
  return [
    { label: 'Endereço de rede', value: result.network, highlight: true },
    { label: 'Broadcast', value: result.broadcast },
    { label: 'Hosts utilizáveis', value: String(result.usableHosts) },
    { label: 'Sub-redes (/ ' + result.newPrefix + ')', value: String(result.totalSubnets) },
  ]
}

export function subnettingParamsFrom(values: ParamValues): SubnetParams {
  return {
    o1: Number(values.o1),
    o2: Number(values.o2),
    o3: Number(values.o3),
    o4: Number(values.o4),
    prefix: Number(values.prefix),
    newPrefix: Number(values.newPrefix),
  }
}
