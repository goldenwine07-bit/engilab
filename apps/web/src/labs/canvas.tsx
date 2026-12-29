import { useEffect, useRef, type ReactNode } from 'react'
import { setupCanvas } from '@engilab/simulation-2d'

export type CanvasDrawFn = (ctx: CanvasRenderingContext2D, width: number, height: number) => void

/**
 * Prepara um canvas em alta densidade e redesenha sempre que o componente
 * é re-renderizado (novos parâmetros) ou o contentor muda de largura.
 */
export function LabCanvas({
  height,
  draw,
  ariaLabel,
  className = '',
}: {
  height: number
  draw: CanvasDrawFn
  ariaLabel: string
  className?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawRef = useRef(draw)

  // Redesenha após cada renderização (novos parâmetros) e mantém a função actual.
  useEffect(() => {
    drawRef.current = draw
    const canvas = canvasRef.current
    if (!canvas) return
    const prepared = setupCanvas(canvas, height)
    if (!prepared) return
    drawRef.current(prepared.ctx, prepared.width, prepared.height)
  })

  // Redesenha quando o contentor muda de largura.
  useEffect(() => {
    const canvas = canvasRef.current
    const parent = canvas?.parentElement
    if (!parent || typeof ResizeObserver === 'undefined') return
    let frame = 0
    const redraw = () => {
      const target = canvasRef.current
      if (!target) return
      const prepared = setupCanvas(target, height)
      if (!prepared) return
      drawRef.current(prepared.ctx, prepared.width, prepared.height)
    }
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(redraw)
    })
    observer.observe(parent)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [height])

  return (
    <div className={`relative w-full overflow-hidden rounded-xl bg-slate-50/80 ${className}`}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel} className="block" />
    </div>
  )
}

/** Caixa de visualização com título e legenda opcional. */
export function ViewCard({
  title,
  subtitle,
  legend,
  children,
  className = '',
}: {
  title: string
  subtitle?: string
  legend?: { color: string; label: string }[]
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {legend && legend.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {legend.map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                {item.label}
              </span>
            ))}
          </div>
        )}
      </div>
      {children}
    </section>
  )
}
