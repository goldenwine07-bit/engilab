import { NavLink } from 'react-router-dom'
import {
  Atom,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardList,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { PLAN_LABELS, ROLE_LABELS, type Role } from '@engilab/shared'
import { useAuth } from '../../contexts/AuthContext'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  roles?: Role[]
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Painel principal', icon: LayoutDashboard, end: true },
  { to: '/laboratorios', label: 'Laboratórios', icon: FlaskConical },
  { to: '/engenharias', label: 'Engenharias', icon: Atom },
  { to: '/projectos', label: 'Projectos', icon: FolderKanban, roles: ['admin', 'teacher', 'student'] },
  { to: '/turmas', label: 'Turmas', icon: Users, roles: ['admin', 'teacher', 'student'] },
  { to: '/actividades', label: 'Actividades', icon: ClipboardList, roles: ['admin', 'teacher', 'student'] },
  { to: '/materiais', label: 'Materiais de estudo', icon: BookOpen, roles: ['admin', 'teacher', 'student'] },
  { to: '/relatorios', label: 'Relatórios', icon: BarChart3, roles: ['admin', 'teacher'] },
  { to: '/administracao', label: 'Administração', icon: ShieldCheck, roles: ['admin'] },
  { to: '/instituicoes', label: 'Instituições', icon: Building2, roles: ['superadmin'] },
  { to: '/utilizadores', label: 'Utilizadores', icon: Users, roles: ['superadmin'] },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

interface SidebarProps {
  menuOpen: boolean
  onClose: () => void
}

export function Sidebar({ menuOpen, onClose }: SidebarProps) {
  const { user } = useAuth()
  const role = user?.role
  const items = NAV_ITEMS.filter((item) => !item.roles || (role && item.roles.includes(role)))
  const primary = items.filter(
    (item) => !['/relatorios', '/administracao', '/instituicoes', '/utilizadores', '/configuracoes'].includes(item.to),
  )
  const management = items.filter((item) => ['/relatorios', '/administracao', '/instituicoes', '/utilizadores'].includes(item.to))

  const renderLink = (item: NavItem) => {
    const Icon = item.icon
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={onClose}
        className={({ isActive }) =>
          `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
            isActive
              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-950/30'
              : 'text-slate-400 hover:bg-white/5 hover:text-white'
          }`
        }
      >
        <Icon size={18} aria-hidden="true" />
        {item.label}
      </NavLink>
    )
  }

  return (
    <>
      {menuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col bg-slate-950 text-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Navegação principal"
      >
        <div className="flex h-20 items-center gap-3 border-b border-white/10 px-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950 shadow-lg shadow-emerald-950/40">
            <Atom size={25} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-bold tracking-tight">EngiLab</p>
            <p className="truncate text-[11px] text-slate-400">Laboratório Virtual de Engenharia</p>
          </div>
          <button
            type="button"
            className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={onClose}
            aria-label="Fechar menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-6">
          <div>
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Explorar</p>
            <div className="space-y-1">{primary.map(renderLink)}</div>
          </div>

          {management.length > 0 && (
            <div>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Gestão</p>
              <div className="space-y-1">{management.map(renderLink)}</div>
            </div>
          )}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="rounded-2xl bg-white/5 p-4">
            <div className="flex items-center gap-2 text-emerald-400">
              <GraduationCap size={18} aria-hidden="true" />
              <span className="truncate text-sm font-semibold">
                {user?.institution?.name ?? 'Plataforma EngiLab'}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              {user ? ROLE_LABELS[user.role] : ''}
              {user?.institution ? ` · Plano ${PLAN_LABELS[user.institution.plan]}` : ''}
            </p>
          </div>
        </div>
      </aside>
    </>
  )
}

export default Sidebar
