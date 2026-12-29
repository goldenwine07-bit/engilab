import type { IntegersResult } from '@engilab/shared'
import { ViewCard } from './canvas'

function formatWeight(weight: number): string {
  if (weight === 1) return '1'
  const abs = Math.abs(weight)
  const power = Math.round(Math.log2(abs))
  return weight < 0 ? `-2^${power}` : `2^${power}`
}

function formatCount(value: number): string {
  if (value > 1e12) return value.toExponential(3).replace('.', ',').replace('e+', ' × 10^')
  return value.toLocaleString('pt-PT')
}

function bytesHex(result: IntegersResult): string | null {
  if (result.width < 8) return null
  const bits = result.binary.padStart(result.width, '0')
  const groups: string[] = []
  for (let index = 0; index < bits.length; index += 8) {
    const byte = parseInt(bits.slice(index, index + 8), 2)
    groups.push(byte.toString(16).toUpperCase().padStart(2, '0'))
  }
  return groups.join(' ')
}

export function IntegersLabView({ result }: { result: IntegersResult }) {
  const rows: typeof result.bits[] = []
  for (let index = 0; index < result.bits.length; index += 8) {
    rows.push(result.bits.slice(index, index + 8))
  }
  const groupedHex = bytesHex(result)

  const facts: { label: string; value: string; mono?: boolean; tone?: 'emerald' | 'amber' }[] = [
    { label: 'Decimal', value: result.value.toLocaleString('pt-PT'), tone: 'emerald' },
    { label: 'Binário', value: result.binary, mono: true },
    { label: 'Hexadecimal', value: `0x${result.hex}`, mono: true },
    { label: 'Octal', value: `0o${result.octal}`, mono: true },
    { label: 'Valor não assinado equivalente', value: result.rawUnsigned.toLocaleString('pt-PT') },
    { label: 'Intervalo representável', value: `${formatCount(result.min)} a ${formatCount(result.max)}` },
    { label: 'Total de valores distintos', value: formatCount(result.totalValues) },
    { label: 'Bit de sinal (mais significativo)', value: result.signed ? `${result.signBit} — ${result.signBit === 1 ? 'negativo' : 'não negativo'}` : 'não se aplica (sem sinal)' },
  ]

  return (
    <div className="space-y-4">
      <ViewCard
        title="Palavra de bits"
        subtitle={`${result.width} bits · ${result.signed ? 'com sinal (complemento para dois)' : 'sem sinal'} · cada célula mostra o peso posicional`}
        legend={[
          { color: '#0f172a', label: 'Bits de magnitude' },
          { color: '#10b981', label: 'Bits activos (1)' },
          { color: '#8b5cf6', label: 'Bit de sinal' },
        ]}
      >
        <div className="space-y-2">
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} className="grid grid-cols-8 gap-1 sm:gap-1.5">
              {row.map((cell) => {
                const on = cell.bit === 1
                return (
                  <div
                    key={cell.position}
                    className={`flex flex-col items-center rounded-lg border px-0.5 py-1.5 sm:rounded-xl sm:py-2 ${
                      cell.isSign
                        ? 'border-violet-200 bg-violet-50'
                        : on
                          ? 'border-emerald-300 bg-emerald-500 text-white'
                          : 'border-slate-200 bg-white text-slate-600'
                    }`}
                    title={`Posição ${cell.position} · peso ${formatWeight(cell.weight)} · bit ${cell.bit}`}
                  >
                    <span className="text-[8px] font-semibold text-slate-400 sm:text-[10px]">b{cell.position}</span>
                    <span
                      className={`font-mono text-sm font-bold leading-tight sm:text-lg ${
                        cell.isSign ? (on ? 'text-violet-700' : 'text-violet-400') : on ? 'text-white' : 'text-slate-500'
                      }`}
                    >
                      {cell.bit}
                    </span>
                    <span
                      className={`hidden text-[8px] font-medium sm:block sm:text-[9px] ${
                        cell.isSign ? 'text-violet-500' : on ? 'text-emerald-50' : 'text-slate-400'
                      }`}
                    >
                      {formatWeight(cell.weight)}
                    </span>
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        {result.onesComplement && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-slate-600">Valor negativo em complemento para dois</p>
            <div className="mt-1.5 grid gap-1 font-mono text-slate-800 sm:grid-cols-2">
              <p>Magnitude (módulo): {Math.abs(result.value).toString(2).padStart(result.width, '0')}</p>
              <p>Complemento para um: {result.onesComplement}</p>
              <p>Complemento para dois: {result.binary}</p>
              {groupedHex && <p>Bytes (hex): {groupedHex}</p>}
            </div>
          </div>
        )}
        {!result.onesComplement && groupedHex && (
          <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">
            Bytes (hexadecimal): {groupedHex}
          </p>
        )}
      </ViewCard>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map((fact) => (
          <div
            key={fact.label}
            className={`rounded-2xl border p-4 shadow-sm ${
              fact.tone === 'emerald' ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{fact.label}</p>
            <p
              className={`mt-1 break-all text-sm font-bold ${
                fact.mono ? 'font-mono' : ''
              } ${fact.tone === 'emerald' ? 'text-emerald-800' : 'text-slate-800'}`}
            >
              {fact.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
