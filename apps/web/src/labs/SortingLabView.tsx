import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'
import type { SortingResult } from '@engilab/shared'
import { Button } from '../components/ui'
import { ViewCard } from './canvas'

const SPEEDS = [
  { label: '0,5×', ms: 1100 },
  { label: '1×', ms: 600 },
  { label: '2×', ms: 300 },
  { label: '4×', ms: 140 },
]

function barClass(index: number, step: SortingResult['steps'][number]): string {
  if (step.swapping.includes(index)) return 'bg-rose-500'
  if (step.comparing.includes(index)) return 'bg-amber-400'
  if (step.pivot === index) return 'bg-violet-500'
  if (step.sorted.includes(index)) return 'bg-emerald-500'
  return 'bg-slate-300'
}

function SortingPlayer({ result }: { result: SortingResult }) {
  const last = Math.max(0, result.steps.length - 1)
  const [stepIndex, setStepIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const indexRef = useRef(0)

  const goTo = (next: number) => {
    const clamped = Math.min(last, Math.max(0, next))
    indexRef.current = clamped
    setStepIndex(clamped)
  }

  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => {
      const next = indexRef.current + 1
      if (next >= last) {
        indexRef.current = last
        setStepIndex(last)
        setPlaying(false)
        return
      }
      indexRef.current = next
      setStepIndex(next)
    }, SPEEDS[speed]?.ms ?? 600)
    return () => window.clearInterval(id)
  }, [playing, speed, last])

  const step = result.steps[stepIndex] ?? result.steps[0]
  if (!step) return null
  const maxValue = Math.max(...result.initial, 1)
  const values = result.steps.map((item) => item.array)

  const togglePlay = () => {
    if (!playing && indexRef.current >= last) goTo(0)
    setPlaying((value) => !value)
  }

  return (
    <div className="space-y-4">
      <ViewCard
        title={`${result.algorithmLabel} — execução passo a passo`}
        subtitle="Cada barra representa um elemento do array; a altura é proporcional ao valor."
        legend={[
          { color: '#fbbf24', label: 'Comparação' },
          { color: '#f43f5e', label: 'Troca' },
          { color: '#8b5cf6', label: 'Pivô' },
          { color: '#10b981', label: 'Ordenado' },
        ]}
      >
        <div className="flex h-56 items-end gap-1 rounded-xl border border-slate-100 bg-slate-50/80 px-3 pb-3 pt-8 sm:gap-1.5 sm:px-4" aria-hidden="true">
          {step.array.map((value, index) => (
            <div key={index} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <span className={`text-[9px] font-bold tabular-nums text-slate-500 sm:text-[10px] ${values.length > 14 ? 'hidden sm:inline' : ''}`}>
                {value}
              </span>
              <div
                className={`w-full rounded-t-md transition-all duration-200 ${barClass(index, step)}`}
                style={{ height: `${Math.max(8, (value / maxValue) * 100)}%` }}
                title={`Posição ${index}: ${value}`}
              />
            </div>
          ))}
        </div>

        <div className="mt-4 flex min-h-[52px] flex-col gap-2 rounded-xl bg-slate-950 px-4 py-3 text-white sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium">
            <span className="mr-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {stepIndex + 1}/{result.steps.length}
            </span>
            {step.description}
          </p>
        </div>

        <div className="mt-4 space-y-3">
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={stepIndex}
            onChange={(event) => {
              setPlaying(false)
              goTo(Number(event.target.value))
            }}
            className="h-1.5 w-full"
            aria-label="Passo da ordenação"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPlaying(false)
                  goTo(stepIndex - 1)
                }}
                disabled={stepIndex === 0}
                icon={<ChevronLeft size={15} />}
              >
                Anterior
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={togglePlay}
                icon={playing ? <Pause size={14} /> : <Play size={14} />}
              >
                {playing ? 'Pausar' : 'Reproduzir'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPlaying(false)
                  goTo(stepIndex + 1)
                }}
                disabled={stepIndex >= last}
              >
                Seguinte <ChevronRight size={15} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPlaying(false)
                  goTo(0)
                }}
                icon={<RotateCcw size={14} />}
                aria-label="Reiniciar animação"
              >
                Reiniciar
              </Button>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1" role="group" aria-label="Velocidade da animação">
              {SPEEDS.map((item, index) => (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={speed === index}
                  onClick={() => setSpeed(index)}
                  className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                    speed === index ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ViewCard>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Array inicial</p>
          <p className="mt-1 break-words font-mono text-sm font-semibold text-slate-800">[{result.initial.join(', ')}]</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Array ordenado</p>
          <p className="mt-1 break-words font-mono text-sm font-semibold text-emerald-700">[{result.sorted.join(', ')}]</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Operações</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            {result.comparisons} comparações · {result.swaps} trocas · {result.stepCount} passos
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-2">
          <p className="text-xs font-medium text-slate-500">Complexidade temporal</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">{result.timeComplexity}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Complexidade espacial</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            {result.spaceComplexity} · {result.stable ? 'estável' : 'não estável'}
          </p>
        </div>
      </div>
    </div>
  )
}

export function SortingLabView({ result }: { result: SortingResult }) {
  return <SortingPlayer key={`${result.algorithm}:${result.initial.join(',')}`} result={result} />
}
