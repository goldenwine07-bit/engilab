import { Link } from 'react-router-dom'
import { Atom, Compass, Home } from 'lucide-react'

export function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
        <Atom size={30} aria-hidden="true" />
      </div>
      <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-emerald-600">Erro 404</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Página não encontrada</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">
        O endereço que indicou não existe ou foi movido. Verifique a ligação ou utilize a navegação para continuar a
        explorar o EngiLab.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link
          to="/"
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
        >
          <Home size={16} aria-hidden="true" /> Ir para o painel principal
        </Link>
        <Link
          to="/laboratorios"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          <Compass size={16} aria-hidden="true" /> Explorar laboratórios
        </Link>
      </div>
    </div>
  )
}

export default NotFound
