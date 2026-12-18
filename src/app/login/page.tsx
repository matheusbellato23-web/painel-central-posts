'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  AlertTriangle,
  ChevronDown,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'

const REMEMBER_LOGIN_KEY = 'central_posts_remembered_login'
const LEGACY_REMEMBER_EMAIL_KEY = 'central_posts_remembered_email'

const WORKFLOW_ITEMS = [
  {
    num: '01',
    title: 'Redação única e agendamento',
    desc: 'Escreva a matéria, insira fotos ou vídeos e programe a publicação no horário de Brasília.',
  },
  {
    num: '02',
    title: 'Distribuição simultânea 1 → N',
    desc: 'Selecione os portais WordPress ou sites internos que receberão cada matéria com um clique.',
  },
  {
    num: '03',
    title: 'Automação e importação integradas',
    desc: 'Puxe notícias de portais de origem, dispare em lote ou ative o Auto-Sync por prazo definido.',
  },
]

export default function LoginPage() {
  const router = useRouter()
  const identifierRef = useRef<HTMLInputElement | null>(null)
  const passwordRef = useRef<HTMLInputElement | null>(null)

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [rememberLogin, setRememberLogin] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sessionNotice, setSessionNotice] = useState('')
  const [nextPath, setNextPath] = useState('/')

  useEffect(() => {
    let active = true
    let resolvedNext = '/'
    try {
      const params = new URLSearchParams(window.location.search)
      if (params.get('motivo') === 'sessao') {
        setSessionNotice(
          'Sua sessão expirou ou o painel foi atualizado. Entre novamente com seu login e senha para continuar.'
        )
      }
      const next = params.get('next') || ''
      if (next.startsWith('/') && !next.startsWith('//') && next !== '/login') {
        resolvedNext = next
        setNextPath(next)
      }
    } catch {}

    fetch(apiUrl('/api/auth/me'), { cache: 'no-store' })
      .then((res) => {
        if (active && res.ok) router.replace(resolvedNext)
      })
      .catch(() => {})

    try {
      const saved =
        localStorage.getItem(REMEMBER_LOGIN_KEY) ||
        localStorage.getItem(LEGACY_REMEMBER_EMAIL_KEY)
      if (saved) {
        setIdentifier(saved)
        setRememberLogin(true)
        setTimeout(() => passwordRef.current?.focus(), 60)
      } else {
        setTimeout(() => identifierRef.current?.focus(), 60)
      }
    } catch {}

    return () => {
      active = false
    }
  }, [router])

  const handlePasswordKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const cleanIdentifier = identifier.trim()
    try {
      if (rememberLogin && cleanIdentifier) {
        localStorage.setItem(REMEMBER_LOGIN_KEY, cleanIdentifier)
      } else {
        localStorage.removeItem(REMEMBER_LOGIN_KEY)
      }
      localStorage.removeItem(LEGACY_REMEMBER_EMAIL_KEY)
    } catch {}

    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanIdentifier, password }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Login ou senha incorretos.')
        setLoading(false)
        return
      }
      router.replace(nextPath || '/')
      router.refresh()
    } catch {
      setError('Não foi possível conectar ao servidor. Tente novamente.')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f7f9] flex flex-col lg:grid lg:grid-cols-12">
      {/* Left Editorial Column (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-7 bg-[#0b1220] text-slate-200 flex-col justify-between p-10 xl:p-14 border-r border-slate-800">
        {/* Top Masthead */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded bg-primary text-white font-bold text-sm flex items-center justify-center tracking-tight">
              CR
            </div>
            <div>
              <span className="text-sm font-bold text-white tracking-tight block">
                Central de Redação
              </span>
              <span className="text-[11px] text-slate-400 block">
                Publicação & Distribuição Multi-Portal
              </span>
            </div>
          </div>
          <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
            Acesso Editorial
          </span>
        </div>

        {/* Center Editorial Statement */}
        <div className="max-w-xl my-auto py-8 space-y-8">
          <div className="space-y-3">
            <div className="inline-block border-b-2 border-primary pb-1 text-[11px] font-semibold uppercase tracking-widest text-slate-300">
              Mesa Central de Notícias
            </div>
            <h1 className="font-serif text-3xl xl:text-[38px] font-bold text-white leading-[1.18] tracking-tight">
              Uma única redação para publicar em toda a sua rede de portais.
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-lg">
              Centralize a criação, o agendamento e a replicação automática de matérias entre sites WordPress e portais internos sem retrabalho.
            </p>
          </div>

          <div className="border-t border-slate-800 divide-y divide-slate-800/90">
            {WORKFLOW_ITEMS.map((item) => (
              <div key={item.num} className="py-4 flex items-start gap-4">
                <span className="font-mono text-xs font-semibold text-blue-400 pt-0.5 tabular-nums shrink-0">
                  {item.num}
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-white">{item.title}</h2>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Metadata */}
        <div className="border-t border-slate-800 pt-4 flex items-center justify-between text-[11px] text-slate-500">
          <span>Compatível com WordPress REST API e Portais Internos</span>
          <span>Fuso: América/São Paulo (BRT)</span>
        </div>
      </aside>

      {/* Mobile Top Masthead */}
      <header className="lg:hidden bg-[#0b1220] text-white px-5 py-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded bg-primary text-white font-bold text-xs flex items-center justify-center">
            CR
          </div>
          <div>
            <span className="text-sm font-bold block leading-tight">
              Central de Redação
            </span>
            <span className="text-[10px] text-slate-400 block">
              Publicação Multi-Portal
            </span>
          </div>
        </div>
      </header>

      {/* Right Sign-In Column */}
      <main className="flex-1 lg:col-span-5 flex items-center justify-center p-5 sm:p-8 lg:p-12 bg-white lg:bg-white">
        <div className="w-full max-w-[380px] space-y-6">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              Login da Redação
            </p>
            <h2 className="font-serif text-2xl font-bold text-ink tracking-tight">
              Acessar painel
            </h2>
            <p className="text-xs text-slate-500">
              Informe suas credenciais para gerenciar matérias e portais.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {sessionNotice && !error && (
              <div
                role="status"
                className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2"
              >
                <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
              >
                <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="login-identifier"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Login ou e-mail
              </label>
              <div className="relative">
                <User
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  ref={identifierRef}
                  id="login-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ex: shirlei ou seu@email.com.br"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-md border border-slate-300 bg-white text-ink placeholder:text-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-shadow"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Senha
                </label>
                {capsLockOn && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                    <AlertTriangle size={11} /> Caps Lock ativado
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  ref={passwordRef}
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={handlePasswordKey}
                  onKeyDown={handlePasswordKey}
                  placeholder="Digite sua senha"
                  className="w-full pl-9 pr-10 py-2.5 text-sm rounded-md border border-slate-300 bg-white text-ink placeholder:text-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-shadow"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700"
                  title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                checked={rememberLogin}
                onChange={(e) => setRememberLogin(e.target.checked)}
                className="rounded border-slate-300 text-primary focus:ring-primary"
              />
              <span>Lembrar meu login neste navegador</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary-dark text-white text-xs font-semibold py-3 rounded-md transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Validando acesso...</span>
                </>
              ) : (
                <>
                  <span>Entrar na Central</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>

          {/* Subtle Help Disclosure */}
          <div className="pt-4 border-t border-border">
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-ink"
            >
              <span>Problemas para entrar ou esqueceu a senha?</span>
              <ChevronDown
                size={13}
                className={`transition-transform ${showHelp ? 'rotate-180' : ''}`}
              />
            </button>
            {showHelp && (
              <div className="mt-2.5 p-3 rounded-md bg-slate-50 border border-border text-[11px] text-slate-600 leading-relaxed">
                Caso ainda não tenha sua senha ou precise redefinir o acesso, solicite ao administrador da plataforma em{' '}
                <strong className="text-ink">Configurações → Equipe</strong> (não é necessário informar e-mail ao criar novos usuários). No primeiro acesso em servidor novo, o usuário inicial é criado pelas variáveis{' '}
                <code className="font-mono text-[10px]">ADMIN_USERNAME</code> (ou{' '}
                <code className="font-mono text-[10px]">ADMIN_EMAIL</code>) e{' '}
                <code className="font-mono text-[10px]">ADMIN_PASSWORD</code>.
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
