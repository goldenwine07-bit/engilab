import { RotateCcw } from 'lucide-react'
import type { ParamSpec, ParamValue, ParamValues } from '@engilab/shared'
import { Button } from '../components/ui'

function NumberControl({
  spec,
  value,
  onChange,
}: {
  spec: Extract<ParamSpec, { kind: 'number' }>
  value: number | undefined
  onChange: (value: number) => void
}) {
  const numeric = typeof value === 'number' ? value : spec.defaultValue
  const finite = Number.isFinite(numeric)
  const sliderValue = finite ? Math.min(spec.max, Math.max(spec.min, numeric)) : spec.defaultValue
  const outOfRange = finite && (numeric < spec.min || numeric > spec.max)
  const showSlider = spec.max - spec.min <= 5000

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={`param-${spec.key}`} className="text-sm font-medium text-slate-700">
          {spec.label}
        </label>
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            id={`param-${spec.key}`}
            type="number"
            inputMode="decimal"
            value={finite ? String(numeric) : ''}
            step={spec.step}
            onChange={(event) => {
              const next = event.target.value === '' ? Number.NaN : Number(event.target.value)
              onChange(next)
            }}
            className={`w-24 rounded-lg border bg-white px-2 py-1 text-right text-sm font-semibold tabular-nums text-slate-900 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 ${
              outOfRange ? 'border-rose-300' : 'border-slate-200'
            }`}
            aria-invalid={outOfRange || !finite}
          />
          {spec.unit && <span className="w-12 truncate text-xs font-medium text-slate-500">{spec.unit}</span>}
        </div>
      </div>
      {showSlider && (
        <input
          type="range"
          min={spec.min}
          max={spec.max}
          step={spec.step}
          value={sliderValue}
          onChange={(event) => onChange(Number(event.target.value))}
          className="mt-2 h-1.5 w-full"
          aria-label={`${spec.label} (controlo deslizante)`}
        />
      )}
      <div className="mt-0.5 flex justify-between gap-2 text-[10px] tabular-nums text-slate-400">
        {showSlider ? (
          <>
            <span>
              {spec.min} {spec.unit}
            </span>
            <span>
              {spec.max} {spec.unit}
            </span>
          </>
        ) : (
          <span>
            Valores admissíveis: {spec.min.toLocaleString('pt-PT')} a {spec.max.toLocaleString('pt-PT')} {spec.unit}
          </span>
        )}
      </div>
      {spec.help && <p className="mt-1 text-xs leading-relaxed text-slate-500">{spec.help}</p>}
    </div>
  )
}

function SelectControl({
  spec,
  value,
  onChange,
}: {
  spec: Extract<ParamSpec, { kind: 'select' }>
  value: string | undefined
  onChange: (value: string) => void
}) {
  const current = value === undefined ? spec.defaultValue : String(value)
  return (
    <div>
      <p id={`param-${spec.key}-label`} className="text-sm font-medium text-slate-700">
        {spec.label}
      </p>
      <div
        role="group"
        aria-labelledby={`param-${spec.key}-label`}
        className="mt-2 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1"
      >
        {spec.options.map((option) => {
          const active = option.value === current
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                active ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              {option.label}
            </button>
          )
        })}
      </div>
      {spec.help && <p className="mt-1 text-xs leading-relaxed text-slate-500">{spec.help}</p>}
    </div>
  )
}

function BooleanControl({
  spec,
  value,
  onChange,
}: {
  spec: Extract<ParamSpec, { kind: 'boolean' }>
  value: boolean | undefined
  onChange: (value: boolean) => void
}) {
  const checked = value === undefined ? spec.defaultValue : Boolean(value)
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left shadow-sm transition hover:border-slate-300"
      >
        <span className="text-sm font-medium text-slate-700">{spec.label}</span>
        <span
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
            checked ? 'bg-emerald-600' : 'bg-slate-300'
          }`}
          aria-hidden="true"
        >
          <span
            className="inline-block transform rounded-full bg-white shadow transition"
            style={{ width: 18, height: 18, transform: `translateX(${checked ? 22 : 4}px)` }}
          />
        </span>
      </button>
      {spec.help && <p className="mt-1 text-xs leading-relaxed text-slate-500">{spec.help}</p>}
    </div>
  )
}

export function LabControls({
  parameters,
  values,
  onChange,
  onReset,
}: {
  parameters: ParamSpec[]
  values: ParamValues
  onChange: (key: string, value: ParamValue) => void
  onReset: () => void
}) {
  return (
    <div className="space-y-5">
      {parameters.map((spec) => {
        if (spec.kind === 'number') {
          return (
            <NumberControl
              key={spec.key}
              spec={spec}
              value={typeof values[spec.key] === 'number' ? (values[spec.key] as number) : undefined}
              onChange={(next) => onChange(spec.key, next)}
            />
          )
        }
        if (spec.kind === 'select') {
          return (
            <SelectControl
              key={spec.key}
              spec={spec}
              value={typeof values[spec.key] === 'string' ? (values[spec.key] as string) : undefined}
              onChange={(next) => onChange(spec.key, next)}
            />
          )
        }
        return (
          <BooleanControl
            key={spec.key}
            spec={spec}
            value={typeof values[spec.key] === 'boolean' ? (values[spec.key] as boolean) : undefined}
            onChange={(next) => onChange(spec.key, next)}
          />
        )
      })}

      <Button variant="secondary" size="sm" className="w-full" onClick={onReset} icon={<RotateCcw size={14} />}>
        Restaurar valores predefinidos
      </Button>
    </div>
  )
}
