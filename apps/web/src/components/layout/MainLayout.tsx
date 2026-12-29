import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Header } from './Header'

export function MainLayout() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-800">
      <Sidebar menuOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenuClick={() => setMenuOpen(true)} />
        <main className="flex-1">
          <div className="mx-auto w-full max-w-7xl p-4 md:p-8">
            <Outlet />
          </div>
        </main>
        <footer className="border-t border-slate-200/70 px-4 py-4 text-center text-xs text-slate-400 md:px-8">
          EngiLab · Laboratório Virtual de Engenharia · Electrónica, Informática e Mecânica
        </footer>
      </div>
    </div>
  )
}

export default MainLayout
