import { useState } from 'react'
import { ChevronDown, Network } from 'lucide-react'
import type { SubnetResult } from '@engilab/shared'
import { Button, Card } from '../components/ui'
import { ViewCard } from './canvas'

export function SubnettingLabView({ result }: { result: SubnetResult }) {
  const [visible, setVisible] = useState(8)
  const octets = result.binaryIp.split('.')

  const info: { label: string; value: string; tone?: 'emerald' | 'blue' }[] = [
    { label: 'Endereço IP', value: result.ip },
    { label: 'Máscara actual', value: `/${result.prefix} · ${result.mask}` },
    { label: 'Nova máscara', value: `/${result.newPrefix} · ${result.newMask}`, tone: 'emerald' },
    { label: 'Endereço de rede', value: result.network, tone: 'emerald' },
    { label: 'Endereço de broadcast', value: result.broadcast },
    { label: 'Primeiro host utilizável', value: result.firstHost },
    { label: 'Último host utilizável', value: result.lastHost },
    { label: 'Wildcard (máscara inversa)', value: result.wildcard },
    { label: 'Classe do endereço', value: `Classe ${result.ipClass} · ${result.scope}` },
    { label: 'Total de endereços da rede', value: result.totalAddresses.toLocaleString('pt-PT') },
    { label: 'Hosts utilizáveis (rede original)', value: result.usableHosts.toLocaleString('pt-PT') },
    { label: 'Bits de sub-rede emprestados', value: `${result.bitsBorrowed} bits · ${result.totalSubnets.toLocaleString('pt-PT')} sub-redes` },
  ]

  return (
    <div className="space-y-4">
      <ViewCard
        title="Mapa de bits do endereço"
        subtitle={`${result.binaryIp} — rede /${result.prefix}, sub-redes /${result.newPrefix}`}
        legend={[
          { color: '#0f172a', label: `Rede (${result.prefix} bits)` },
          { color: '#10b981', label: `Sub-rede (${result.bitsBorrowed} bits)` },
          { color: '#cbd5e1', label: `Host (${32 - result.newPrefix} bits)` },
        ]}
      >
        <div className="flex gap-2 sm:gap-4">
          {octets.map((octet, octetIndex) => (
            <div key={octetIndex} className="min-w-0 flex-1">
              <div className="flex gap-px sm:gap-0.5">
                {octet.split('').map((bit, bitIndex) => {
                  const position = octetIndex * 8 + bitIndex
                  const isNetwork = position < result.prefix
                  const isSubnet = !isNetwork && position < result.newPrefix
                  return (
                    <span
                      key={bitIndex}
                      className={`flex h-6 min-w-0 flex-1 items-center justify-center rounded-[3px] font-mono text-[8px] font-bold sm:h-8 sm:rounded-md sm:text-[11px] ${
                        isNetwork
                          ? 'bg-slate-900 text-white'
                          : isSubnet
                            ? 'bg-emerald-500 text-white'
                            : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200'
                      }`}
                    >
                      {bit}
                    </span>
                  )
                })}
              </div>
              <p className="mt-1 text-center text-[10px] font-medium text-slate-400">Octeto {octetIndex + 1}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-500">IP em binário</p>
            <p className="mt-0.5 break-all font-mono text-slate-800">{result.binaryIp}</p>
          </div>
          <div>
            <p className="font-semibold text-slate-500">Rede em binário</p>
            <p className="mt-0.5 break-all font-mono text-slate-800">{result.binaryNetwork}</p>
          </div>
        </div>
      </ViewCard>

      <Card className="p-5">
        <h3 className="text-sm font-bold text-slate-900">Resultados do cálculo</h3>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {info.map((item) => (
            <div
              key={item.label}
              className={`rounded-xl border p-3 ${
                item.tone === 'emerald'
                  ? 'border-emerald-200 bg-emerald-50'
                  : item.tone === 'blue'
                    ? 'border-blue-200 bg-blue-50'
                    : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{item.label}</dt>
              <dd
                className={`mt-1 break-words font-mono text-sm font-bold ${
                  item.tone === 'emerald' ? 'text-emerald-800' : 'text-slate-900'
                }`}
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <ViewCard
        title="Sub-redes geradas"
        subtitle={
          result.totalSubnets > result.listedSubnets
            ? `A mostrar as primeiras ${result.listedSubnets} de ${result.totalSubnets.toLocaleString('pt-PT')} sub-redes (limite do simulador).`
            : `${result.totalSubnets} ${result.totalSubnets === 1 ? 'sub-rede' : 'sub-redes'} de /${result.newPrefix}, com ${result.usablePerSubnet.toLocaleString('pt-PT')} hosts utilizáveis cada.`
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400">
                <th className="py-2 pr-3 font-semibold">#</th>
                <th className="py-2 pr-3 font-semibold">Endereço de rede</th>
                <th className="py-2 pr-3 font-semibold">1.º host</th>
                <th className="py-2 pr-3 font-semibold">Último host</th>
                <th className="py-2 pr-3 font-semibold">Broadcast</th>
                <th className="py-2 text-right font-semibold">Hosts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs text-slate-700">
              {result.subnets.slice(0, visible).map((subnet) => (
                <tr key={subnet.index} className="hover:bg-slate-50">
                  <td className="py-2 pr-3 text-slate-400">{subnet.index}</td>
                  <td className="py-2 pr-3 font-semibold text-emerald-800">{subnet.network}</td>
                  <td className="py-2 pr-3">{subnet.firstHost}</td>
                  <td className="py-2 pr-3">{subnet.lastHost}</td>
                  <td className="py-2 pr-3">{subnet.broadcast}</td>
                  <td className="py-2 text-right">{subnet.usableHosts.toLocaleString('pt-PT')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {result.listedSubnets > visible && (
          <div className="mt-4 flex justify-center">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setVisible((value) => value + 16)}
              icon={<ChevronDown size={15} />}
            >
              Mostrar mais sub-redes
            </Button>
          </div>
        )}
        {result.totalSubnets === 1 && (
          <p className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            <Network size={14} aria-hidden="true" /> O novo prefixo é igual ao prefixo actual: não há divisão em sub-redes.
          </p>
        )}
      </ViewCard>
    </div>
  )
}
