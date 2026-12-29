import type { ReactNode } from 'react'
import { Atom, FlaskConical, Layers, ShieldCheck } from 'lucide-react'

const HIGHLIGHTS = [
  {
    icon: FlaskConical,
    title: '13 laboratórios virtuais',
    description: 'Simuladores validados de electrónica, informática e mecânica, com modelos físicos e matemáticos reais.',
  },
  {
    icon: Layers,
    title: 'Três áreas de engenharia',
    description: 'Circuitos, redes e algoritmos, mecânica, oscilações, estruturas e transferência de calor.',
  },
  {
    icon: ShieldCheck,
    title: 'Gestão académica completa',
    description: 'Turmas, actividades, submissões, avaliação, projectos e relatórios num ambiente multi-instituição.',
  },
]

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="relative hidden w-[46%] max-w-2xl flex-col justify-between overflow-hidden bg-slate-950 p-10 text-white lg:flex xl:p-14">
        <div className="auth-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -right-32 top-1/4 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950 shadow-lg shadow-emerald-950/40">
              <Atom size={27} aria-hidden="true" />
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight">EngiLab</p>
              <p className="text-xs text-slate-400">Laboratório Virtual de Engenharia</p>
            </div>
          </div>

          <div className="mt-16 max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-emerald-400">Aprender · Experimentar · Inovar</p>
            <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
              A engenharia acontece quando se experimenta.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-300">
              Simule circuitos, redes, algoritmos, movimentos, estruturas e transferência de calor num único ambiente
              académico pensado para instituições de ensino superior.
            </p>
          </div>
        </div>

        <div className="relative mt-12 space-y-4">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon
            return (
              <div key={item.title} className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{item.description}</p>
                </div>
              </div>
            )
          })}
        </div>

        <p className="relative mt-10 text-xs text-slate-500">© {new Date().getFullYear()} EngiLab · Plataforma educativa multidisciplinar</p>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-4 lg:hidden">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-emerald-400">
            <Atom size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-bold leading-tight text-slate-900">EngiLab</p>
            <p className="text-[11px] text-slate-500">Laboratório Virtual de Engenharia</p>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-7">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h2>
              {subtitle && <p className="mt-2 text-sm leading-relaxed text-slate-500">{subtitle}</p>}
            </div>
            {children}
            {footer && <div className="mt-6 text-center text-sm text-slate-500">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  )
}

export default AuthShell
