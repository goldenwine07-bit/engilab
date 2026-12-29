import type { LogicResult, ParamValues } from '@engilab/shared'
import { ViewCard } from './canvas'

const ON = '#10b981'
const OFF = '#cbd5e1'

function shortOutput(key: string): string {
  if (key === 's') return 'S'
  if (key === 'cout') return 'Cout'
  if (key === 'y') return 'Y'
  return key.toUpperCase()
}

export function LogicLabView({ result, values }: { result: LogicResult; values: ParamValues }) {
  const a = String(values.a ?? '0')
  const b = String(values.b ?? '0')
  const sel = String(values.sel ?? '0')
  const isHalf = result.circuit === 'meio-somador'
  const isMux = result.circuit === 'multiplexador'

  const inputs: { key: string; label: string; value: string }[] = [
    { key: 'a', label: 'A', value: a },
    { key: 'b', label: 'B', value: b },
  ]
  if (!isHalf) {
    inputs.push({ key: 'sel', label: result.inputLabels.sel, value: sel })
  }

  const outputs = result.outputs.map((output) => ({
    key: output.key,
    short: shortOutput(output.key),
    label: output.label,
    value: String(output.value),
  }))

  const inY = (index: number, count: number) => {
    if (count === 2) return index === 0 ? 78 : 152
    return [56, 115, 174][index] ?? 115
  }
  const outY = (index: number, count: number) => {
    if (count === 1) return 115
    return index === 0 ? 84 : 146
  }

  const titleParts = result.circuitLabel.split(' ')
  const titleLine1 = titleParts[0] ?? result.circuitLabel
  const titleLine2 = titleParts.slice(1).join(' ')

  const aVal = Number(a)
  const bVal = Number(b)
  const selVal = Number(sel)

  return (
    <div className="space-y-4">
      <ViewCard title="Diagrama lógico" subtitle="Ligações activas (1) a verde; ligações inactivas (0) a cinzento.">
        <div className="overflow-hidden rounded-xl border border-slate-100 bg-slate-50/80 p-2">
          <svg viewBox="0 0 640 230" className="h-auto w-full" role="img" aria-label={`Diagrama do circuito ${result.circuitLabel}`}>
            {/* Ligações de entrada */}
            {inputs.map((input, index) => {
              const y = inY(index, inputs.length)
              const on = input.value === '1'
              return (
                <g key={`in-${input.key}`}>
                  <line x1="66" y1={y} x2="262" y2={y} stroke={on ? ON : OFF} strokeWidth={on ? 3.5 : 2.5} strokeLinecap="round" />
                  <text x="62" y={y - 34} textAnchor="middle" className="fill-slate-500" fontSize="12" fontWeight="700">
                    {input.label}
                  </text>
                  <circle cx="62" cy={y} r="25" fill={on ? ON : '#ffffff'} stroke={on ? ON : '#94a3b8'} strokeWidth="2.5" />
                  <text
                    x="62"
                    y={y + 7}
                    textAnchor="middle"
                    fontSize="20"
                    fontWeight="800"
                    fill={on ? '#ffffff' : '#334155'}
                  >
                    {input.value}
                  </text>
                </g>
              )
            })}

            {/* Ligações de saída */}
            {outputs.map((output, index) => {
              const y = outY(index, outputs.length)
              const on = output.value === '1'
              return (
                <g key={`out-${output.key}`}>
                  <line x1="378" y1={y} x2="574" y2={y} stroke={on ? ON : OFF} strokeWidth={on ? 3.5 : 2.5} strokeLinecap="round" />
                  <text x="578" y={y - 34} textAnchor="middle" className="fill-slate-500" fontSize="12" fontWeight="700">
                    {output.short}
                  </text>
                  <circle cx="578" cy={y} r="25" fill={on ? ON : '#ffffff'} stroke={on ? ON : '#94a3b8'} strokeWidth="2.5" />
                  <text
                    x="578"
                    y={y + 7}
                    textAnchor="middle"
                    fontSize="20"
                    fontWeight="800"
                    fill={on ? '#ffffff' : '#334155'}
                  >
                    {output.value}
                  </text>
                  <text x="578" y={y + 42} textAnchor="middle" className="fill-slate-400" fontSize="10" fontWeight="600">
                    {output.label.replace(/\s*\(.*\)$/, '')}
                  </text>
                </g>
              )
            })}

            {/* Bloco do circuito */}
            <rect x="262" y="42" width="116" height="146" rx="18" fill="#0f172a" />
            <text x="320" y="76" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700" letterSpacing="1.5">
              CIRCUITO
            </text>
            <text x="320" y="104" textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="800">
              {titleLine1}
            </text>
            {titleLine2 && (
              <text x="320" y="124" textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="800">
                {titleLine2}
              </text>
            )}
            <text x="320" y="150" textAnchor="middle" fill="#34d399" fontSize="10" fontWeight="700">
              {result.circuit === 'meio-somador' ? '2 entradas · 2 saídas' : result.circuit === 'somador-completo' ? '3 entradas · 2 saídas' : '3 entradas · 1 saída'}
            </text>
          </svg>
        </div>
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs font-semibold text-slate-700">{result.expression}</p>
      </ViewCard>

      <ViewCard
        title="Tabela de verdade"
        subtitle="A linha em destaque corresponde à combinação de entradas seleccionada."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[320px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-400">
                {isMux ? (
                  <>
                    <th className="py-2 pr-4 text-center font-semibold">S</th>
                    <th className="py-2 pr-4 text-center font-semibold">A</th>
                    <th className="py-2 pr-4 text-center font-semibold">B</th>
                  </>
                ) : (
                  <>
                    <th className="py-2 pr-4 text-center font-semibold">A</th>
                    <th className="py-2 pr-4 text-center font-semibold">B</th>
                    {!isHalf && <th className="py-2 pr-4 text-center font-semibold">Cin</th>}
                  </>
                )}
                {outputs.map((output) => (
                  <th key={output.key} className="py-2 pl-4 text-center font-semibold text-emerald-700">
                    {output.short}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.truthTable.map((row, index) => {
                const active =
                  row.a === aVal &&
                  row.b === bVal &&
                  (isHalf || row.sel === selVal)
                return (
                  <tr key={index} className={active ? 'bg-emerald-50' : 'transition hover:bg-slate-50'}>
                    {isMux ? (
                      <>
                        <td className="py-2 pr-4 text-center font-mono font-semibold text-slate-700">{row.sel}</td>
                        <td className="py-2 pr-4 text-center font-mono font-semibold text-slate-700">{row.a}</td>
                        <td className="py-2 pr-4 text-center font-mono font-semibold text-slate-700">{row.b}</td>
                      </>
                    ) : (
                      <>
                        <td className="py-2 pr-4 text-center font-mono font-semibold text-slate-700">{row.a}</td>
                        <td className="py-2 pr-4 text-center font-mono font-semibold text-slate-700">{row.b}</td>
                        {!isHalf && <td className="py-2 pr-4 text-center font-mono font-semibold text-slate-700">{row.sel}</td>}
                      </>
                    )}
                    {outputs.map((output) => {
                      const bit = row.outputs[output.key]
                      return (
                        <td
                          key={output.key}
                          className={`py-2 pl-4 text-center font-mono font-bold ${
                            bit === 1 ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {bit}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </ViewCard>
    </div>
  )
}
