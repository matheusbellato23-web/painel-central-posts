'use client'

import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { apiUrl } from '@/lib/base-path'
import OnboardingTour, { dispatchStartOnboardingTour } from '@/components/OnboardingTour'
import {
  LayoutDashboard,
  FileText,
  PlusSquare,
  Globe,
  Radar,
  Layers,
  Repeat,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Loader2,
} from 'lucide-react'

const NAV_GROUPS = [
  {
    title: 'Redação',
    items: [
      { label: 'Visão Geral', href: '/', icon: LayoutDashboard },
      { label: 'Matérias', href: '/posts', icon: FileText },
      { label: 'Nova Matéria', href: '/posts/novo', icon: PlusSquare },
    ],
  },
  {
    title: 'Distribuição & Automação',
    items: [
      { label: 'Portais Conectados', href: '/portais', icon: Globe },
      { label: 'Varredura & Importação', href: '/varredura', icon: Radar },
      { label: 'Lotes & Fila', href: '/lotes', icon: Layers },
      { label: 'Auto-Sync & Logs', href: '/automacao', icon: Repeat },
    ],
  },
  {
    title: 'Sistema',
    items: [{ label: 'Configurações', href: '/configuracoes', icon: Settings }],
  },
]

interface CurrentUser {
  id: string
  username?: string | null
  email?: string | null
  name: string
  role: string
  onboardingDismissed?: boolean
}

export default function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [summaryBadge, setSummaryBadge] = useState<{
    targetSites: number
    activeAuto: number
  } | null>(null)

  const isLoginPage = pathname === '/login'
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname

  useEffect(() => {
    try {
      const saved = localStorage.getItem('central_posts_sidebar_collapsed')
      if (saved !== null) setCollapsed(saved === 'true')
    } catch {}
  }, [])

  useEffect(() => {
    if (isLoginPage) {
      setCheckingAuth(false)
      return
    }

    let active = true
    let redirectingToLogin = false
    let lastCheckAt = 0

    const goToLoginExpired = () => {
      if (!active || redirectingToLogin) return
      redirectingToLogin = true
      setCheckingAuth(false)
      const currentPath = pathnameRef.current
      const nextParam =
        currentPath && currentPath !== '/login' && currentPath.startsWith('/')
          ? `&next=${encodeURIComponent(currentPath)}`
          : ''
      router.replace(`/login?motivo=sessao${nextParam}`)
    }

    const origFetch = window.fetch.bind(window)
    const apiPrefix = apiUrl('/api/')
    const loginApiUrl = apiUrl('/api/auth/login')

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await origFetch(input, init)
      if (res.status === 401) {
        const reqUrl =
          typeof input === 'string'
            ? input
            : input instanceof Request
            ? input.url
            : String(input)
        const isSameOriginApi =
          reqUrl.startsWith(apiPrefix) ||
          reqUrl.startsWith(`${window.location.origin}${apiPrefix}`)
        if (isSameOriginApi && !reqUrl.includes(loginApiUrl)) {
          goToLoginExpired()
        }
      }
      return res
    }

    const loadSession = async () => {
      try {
        lastCheckAt = Date.now()
        const res = await origFetch(apiUrl('/api/auth/me'), { cache: 'no-store' })
        if (res.status === 401) {
          if (active) {
            setCheckingAuth(false)
            router.replace('/login')
          }
          return
        }
        if (res.ok) {
          const data = await res.json()
          if (active) setUser(data.user)
        }

        const dashRes = await origFetch(apiUrl('/api/dashboard'), { cache: 'no-store' })
        if (dashRes.ok) {
          const d = await dashRes.json()
          if (active && d.stats) {
            setSummaryBadge({
              targetSites: d.stats.targetSitesCount ?? 0,
              activeAuto: d.stats.activeAutoRules ?? 0,
            })
          }
        }
      } catch {
        // Ignore transient network errors
      } finally {
        if (active) setCheckingAuth(false)
      }
    }

    const verifyOnReturn = () => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastCheckAt < 20_000) return
      lastCheckAt = now
      origFetch(apiUrl('/api/auth/me'), { cache: 'no-store' })
        .then((res) => {
          if (res.status === 401) goToLoginExpired()
        })
        .catch(() => {})
    }

    loadSession()
    const onRefresh = () => loadSession()
    const onTourDismissed = () => {
      setUser((prev) => (prev ? { ...prev, onboardingDismissed: true } : prev))
    }
    window.addEventListener('central-shell-refresh', onRefresh)
    window.addEventListener('central-tour-dismissed', onTourDismissed)
    window.addEventListener('focus', verifyOnReturn)
    document.addEventListener('visibilitychange', verifyOnReturn)
    return () => {
      active = false
      window.fetch = origFetch
      window.removeEventListener('central-shell-refresh', onRefresh)
      window.removeEventListener('central-tour-dismissed', onTourDismissed)
      window.removeEventListener('focus', verifyOnReturn)
      document.removeEventListener('visibilitychange', verifyOnReturn)
    }
  }, [isLoginPage, router])

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('central_posts_sidebar_collapsed', String(next))
      } catch {}
      return next
    })
  }

  const handleLogout = async () => {
    try {
      await fetch(apiUrl('/api/auth/logout'), { method: 'POST' })
    } finally {
      router.replace('/login')
      router.refresh()
    }
  }

  if (isLoginPage) return <>{children}</>

  if (checkingAuth || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f7f9] text-slate-600 text-sm gap-2.5">
        <Loader2 size={16} className="animate-spin text-primary" />
        <span>Carregando Central de Redação...</span>
      </div>
    )
  }

  const isNavItemActive = (href: string) => {
    if (href === '/') return pathname === '/'
    if (href === '/posts') {
      return (
        pathname === '/posts' ||
        (pathname.startsWith('/posts/') && pathname !== '/posts/novo')
      )
    }
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const userInitial = (user.name || 'S').trim().charAt(0).toUpperCase()

  return (
    <div className="min-h-screen bg-[#f6f7f9] flex flex-col md:flex-row overflow-x-clip">
      {/* Mobile Header */}
      <header className="md:hidden h-14 bg-slate-900 text-white px-4 flex items-center justify-between sticky top-0 z-40 border-b border-slate-800 shrink-0">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-primary text-white flex items-center justify-center font-bold text-xs">
            CR
          </div>
          <span className="font-bold text-sm tracking-tight text-white">
            Central de Redação
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-tour="tour-reopen-mobile"
            onClick={() => dispatchStartOnboardingTour()}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Guia de uso"
          >
            <HelpCircle size={17} />
          </button>
          <button
            type="button"
            data-tour="mobile-menu-btn"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-slate-900 text-slate-300 flex flex-col justify-between border-r border-slate-800 transition-all duration-200 md:static md:z-auto shrink-0 ${
          collapsed ? 'md:w-16' : 'md:w-60'
        } ${
          mobileOpen
            ? 'translate-x-0 w-64 shadow-xl'
            : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="overflow-y-auto flex-1">
          {/* Brand */}
          <div
            className={`h-14 px-4 border-b border-slate-800 flex items-center ${
              collapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 min-w-0"
              title="Central de Redação"
            >
              <div className="w-7 h-7 rounded bg-primary text-white flex items-center justify-center font-bold text-xs shrink-0">
                CR
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white leading-tight truncate">
                    Central de Redação
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    Publicação Multi-Portal
                  </div>
                </div>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="md:hidden p-1 rounded text-slate-400 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>

          {/* Navigation Groups */}
          <nav data-tour="sidebar-nav" className="p-2.5 space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.title}>
                {!collapsed && (
                  <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {group.title}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const active = isNavItemActive(item.href)
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        title={collapsed ? item.label : undefined}
                        className={`flex items-center rounded-md text-[13px] font-medium transition-colors ${
                          collapsed ? 'justify-center p-2.5' : 'gap-2.5 px-2.5 py-2'
                        } ${
                          active
                            ? 'bg-primary text-white'
                            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <Icon size={16} className="shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-2.5 border-t border-slate-800 space-y-1">
          <Link
            href="/configuracoes"
            onClick={() => setMobileOpen(false)}
            title={
              collapsed
                ? `${user.name} (${user.username ? `@${user.username}` : user.email || user.role})`
                : undefined
            }
            className={`flex items-center rounded-md text-xs text-slate-200 hover:bg-slate-800 transition-colors ${
              collapsed ? 'justify-center p-2' : 'gap-2.5 px-2.5 py-2'
            }`}
          >
            <div className="w-6 h-6 rounded bg-slate-700 text-white font-bold text-[11px] flex items-center justify-center shrink-0">
              {userInitial}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-semibold text-white truncate">{user.name}</p>
                <p className="text-[10px] text-slate-400 truncate">
                  {user.username ? `@${user.username}` : user.email || user.role}
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false)
              dispatchStartOnboardingTour()
            }}
            title={collapsed ? 'Ver guia rápido' : undefined}
            className={`w-full flex items-center rounded-md text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition-colors ${
              collapsed ? 'justify-center p-2' : 'gap-2.5 px-2.5 py-1.5 text-left'
            }`}
          >
            <HelpCircle size={15} className="shrink-0" />
            {!collapsed && <span>Guia rápido</span>}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sair' : undefined}
            className={`w-full flex items-center rounded-md text-xs text-rose-400 hover:bg-rose-950/40 hover:text-rose-300 transition-colors ${
              collapsed ? 'justify-center p-2' : 'gap-2.5 px-2.5 py-1.5 text-left'
            }`}
          >
            <LogOut size={15} className="shrink-0" />
            {!collapsed && <span>Encerrar sessão</span>}
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            className={`hidden md:flex w-full items-center rounded-md text-xs text-slate-400 hover:bg-slate-800 hover:text-white transition-colors pt-1.5 mt-1 border-t border-slate-800 ${
              collapsed ? 'justify-center p-2' : 'gap-2 px-2.5 py-1.5 text-left'
            }`}
          >
            {collapsed ? (
              <ChevronRight size={15} />
            ) : (
              <>
                <ChevronLeft size={15} />
                <span>Recolher menu</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Desktop Topbar */}
        <div className="hidden md:flex items-center justify-between h-14 bg-white border-b border-border px-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="font-semibold text-ink uppercase tracking-wider text-[11px]">
              Painel Editorial Central
            </span>
            {summaryBadge && (
              <>
                <span className="text-slate-300">·</span>
                <Link
                  href="/portais"
                  className="hover:text-primary transition-colors tabular-nums"
                >
                  {summaryBadge.targetSites} portal(is) de destino
                </Link>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {summaryBadge && (
              <Link
                href="/automacao"
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap ${
                  summaryBadge.activeAuto > 0
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    summaryBadge.activeAuto > 0 ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                <span>
                  Auto-Sync:{' '}
                  {summaryBadge.activeAuto > 0
                    ? `${summaryBadge.activeAuto} regra(s) ativa(s)`
                    : 'Pausado'}
                </span>
              </Link>
            )}

            <button
              type="button"
              data-tour="tour-reopen-btn"
              onClick={() => dispatchStartOnboardingTour()}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border border-border bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <HelpCircle size={13} />
              <span>Guia rápido</span>
            </button>

            <Link
              href="/posts/novo"
              className="inline-flex items-center gap-1.5 bg-primary hover:bg-primary-dark text-white text-xs font-semibold px-3 py-1.5 rounded-md transition-colors whitespace-nowrap"
            >
              <PlusSquare size={14} />
              <span>Nova Matéria</span>
            </Link>
          </div>
        </div>

        <div className="p-4 sm:p-6 flex-1">{children}</div>
      </main>

      <OnboardingTour
        userName={user?.name}
        initialDismissed={Boolean(user?.onboardingDismissed)}
        ready={!checkingAuth && Boolean(user)}
      />
    </div>
  )
}
