import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  CheckCheck,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Settings,
  X,
} from 'lucide-react'
import { PLAN_LABELS, ROLE_LABELS, timeAgo, type NotificationsResponse } from '@engilab/shared'
import { useAuth } from '../../contexts/AuthContext'
import { api } from '../../lib/api'
import { Avatar } from '../Avatar'
import { Spinner } from '../ui'

const PAGE_TITLES: { prefix: string; section: string; title: string }[] = [
  { prefix: '/laboratorios/', section: 'Laboratórios', title: 'Laboratório' },
  { prefix: '/projectos/', section: 'Projectos', title: 'Projecto' },
  { prefix: '/turmas/', section: 'Turmas', title: 'Turma' },
  { prefix: '/actividades/', section: 'Actividades', title: 'Actividade' },
]

const EXACT_TITLES: Record<string, string> = {
  '/': 'Painel principal',
  '/engenharias': 'Engenharias',
  '/laboratorios': 'Laboratórios',
  '/projectos': 'Projectos',
  '/turmas': 'Turmas',
  '/estudantes': 'Turmas e estudantes',
  '/actividades': 'Actividades',
  '/materiais': 'Materiais de estudo',
  '/relatorios': 'Relatórios',
  '/administracao': 'Administração',
  '/instituicoes': 'Instituições',
  '/configuracoes': 'Configurações',
  '/pesquisa': 'Pesquisa',
}

function titleFor(pathname: string): { section: string; title: string } {
  const exact = EXACT_TITLES[pathname]
  if (exact) return { section: 'EngiLab', title: exact }
  const match = PAGE_TITLES.find((item) => pathname.startsWith(item.prefix))
  if (match) return { section: match.section, title: match.title }
  return { section: 'EngiLab', title: 'Página' }
}

export function Header({ onMenuClick }: { onMenuClick: () => void }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [query, setQuery] = useState('')
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationsResponse | null>(null)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifLoading, setNotifLoading] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement | null>(null)

  const { section, title } = titleFor(location.pathname)

  const loadNotifications = useCallback(async (showSpinner = false) => {
    if (!user) return
    if (showSpinner) setNotifLoading(true)
    try {
      const result = await api<NotificationsResponse>('/api/notifications')
      setNotifications(result)
    } catch {
      // silencioso: o indicador volta a tentar na próxima abertura
    } finally {
      if (showSpinner) setNotifLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    let active = true
    api<NotificationsResponse>('/api/notifications')
      .then((result) => {
        if (active) setNotifications(result)
      })
      .catch(() => {
        // silencioso: o indicador volta a tentar na próxima abertura
      })
    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (!headerRef.current) return
      if (!headerRef.current.contains(event.target as Node)) {
        setNotifOpen(false)
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocumentClick)
    return () => document.removeEventListener('mousedown', onDocumentClick)
  }, [])

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    setMobileSearchOpen(false)
    navigate(`/pesquisa?q=${encodeURIComponent(trimmed)}`)
  }

  const toggleNotifications = () => {
    const next = !notifOpen
    setNotifOpen(next)
    setUserMenuOpen(false)
    if (next) void loadNotifications(true)
  }

  const markRead = async (id: string) => {
    try {
      await api(`/api/notifications/${id}/read`, { method: 'PATCH' })
      setNotifications((current) => {
        if (!current) return current
        const items = current.items.map((item) =>
          item.id === id && !item.readAt ? { ...item, readAt: new Date().toISOString() } : item,
        )
        return { items, unreadCount: items.filter((item) => !item.readAt).length }
      })
    } catch {
      // ignorar falha pontual
    }
  }

  const openNotification = async (id: string, link: string | null, readAt: string | null) => {
    if (!readAt) await markRead(id)
    setNotifOpen(false)
    if (link) navigate(link)
  }

  const markAllRead = async () => {
    try {
      await api('/api/notifications/read-all', { method: 'POST' })
      await loadNotifications()
    } catch {
      // ignorar
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const unread = notifications?.unreadCount ?? 0

  return (
    <header ref={headerRef} className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="flex h-16 items-center justify-between gap-3 px-4 md:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 lg:hidden"
            onClick={onMenuClick}
            aria-label="Abrir menu"
          >
            <Menu size={21} />
          </button>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-slate-400">{section}</p>
            <h2 className="truncate text-base font-bold text-slate-900 md:text-lg">{title}</h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 md:gap-2.5">
          <form
            onSubmit={submitSearch}
            className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 transition focus-within:border-emerald-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-emerald-500/10 md:flex"
            role="search"
          >
            <Search size={16} className="text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Pesquisar laboratórios, materiais…"
              aria-label="Pesquisar na plataforma"
              className="w-44 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 lg:w-56"
            />
          </form>

          <button
            type="button"
            className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 md:hidden"
            onClick={() => setMobileSearchOpen((value) => !value)}
            aria-label={mobileSearchOpen ? 'Fechar pesquisa' : 'Abrir pesquisa'}
            aria-expanded={mobileSearchOpen}
          >
            {mobileSearchOpen ? <X size={19} /> : <Search size={19} />}
          </button>

          <div className="relative">
            <button
              type="button"
              className="relative rounded-xl p-2 text-slate-600 transition hover:bg-slate-100"
              onClick={toggleNotifications}
              aria-label={`Notificações${unread > 0 ? ` (${unread} por ler)` : ''}`}
              aria-expanded={notifOpen}
            >
              <Bell size={19} />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="animate-scale-in absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-900">Notificações</p>
                  {unread > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllRead()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      <CheckCheck size={14} /> Marcar todas como lidas
                    </button>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto">
                  {notifLoading && !notifications ? (
                    <div className="flex justify-center py-8">
                      <Spinner className="text-emerald-600" />
                    </div>
                  ) : notifications && notifications.items.length > 0 ? (
                    <ul className="divide-y divide-slate-100">
                      {notifications.items.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => void openNotification(item.id, item.link, item.readAt)}
                            className={`block w-full px-4 py-3 text-left transition hover:bg-slate-50 ${
                              item.readAt ? '' : 'bg-emerald-50/50'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <span
                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                  item.readAt ? 'bg-slate-200' : 'bg-emerald-500'
                                }`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-800">{item.title}</p>
                                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{item.body}</p>
                                <p className="mt-1 text-[11px] text-slate-400">{timeAgo(item.createdAt)}</p>
                              </div>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-4 py-8 text-center text-sm text-slate-500">Sem notificações por agora.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen((value) => !value)
                setNotifOpen(false)
              }}
              className="flex items-center gap-2 rounded-xl border-l border-slate-200 py-1 pl-2.5 pr-1.5 transition hover:bg-slate-50 sm:pl-3"
              aria-label="Menu do utilizador"
              aria-expanded={userMenuOpen}
            >
              <Avatar name={user?.name ?? 'Utilizador'} src={user?.avatarUrl} size="sm" />
              <span className="hidden text-left sm:block">
                <span className="block max-w-36 truncate text-sm font-semibold text-slate-800">{user?.name}</span>
                <span className="block text-[11px] text-slate-400">{user ? ROLE_LABELS[user.role] : ''}</span>
              </span>
              <ChevronDown size={15} className="hidden text-slate-400 sm:block" aria-hidden="true" />
            </button>

            {userMenuOpen && (
              <div className="animate-scale-in absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
                <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
                  <Avatar name={user?.name ?? 'Utilizador'} src={user?.avatarUrl} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{user?.name}</p>
                    <p className="truncate text-xs text-slate-500">{user?.email}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {user?.institution?.name ?? 'Sem instituição'}
                      {user?.institution ? ` · ${PLAN_LABELS[user.institution.plan]}` : ''}
                    </p>
                  </div>
                </div>
                <div className="p-1.5">
                  <Link
                    to="/configuracoes"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-100"
                  >
                    <Settings size={16} /> Configurações da conta
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    <LogOut size={16} /> Terminar sessão
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {mobileSearchOpen && (
        <form onSubmit={submitSearch} className="flex gap-2 border-t border-slate-100 bg-white p-3 md:hidden" role="search">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar laboratórios, materiais…"
            aria-label="Pesquisar na plataforma"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-emerald-500 focus:bg-white"
          />
          <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Pesquisar
          </button>
        </form>
      )}
    </header>
  )
}

export default Header
