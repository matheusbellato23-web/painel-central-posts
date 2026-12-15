'use client'

import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowRight, ArrowLeft, X, CheckCircle2, EyeOff } from 'lucide-react'
import { apiUrl } from '@/lib/base-path'

export interface TourStep {
  id: string
  route: string
  selector?: string
  mobileSelector?: string
  tag: string
  title: string
  description: string
  tip?: string
}

interface Rect {
  top: number
  left: number
  width: number
  height: number
}

interface OnboardingTourProps {
  userName?: string | null
  initialDismissed?: boolean
  ready: boolean
}

const SESSION_SKIP_KEY = 'central_posts_tour_skipped'

export function dispatchStartOnboardingTour() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('central-start-tour'))
  }
}

function isElementVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false
  }
  const r = el.getBoundingClientRect()
  if (r.width < 4 || r.height < 4) return false
  if (r.right <= 8 || r.left >= window.innerWidth - 8) return false
  return true
}

export default function OnboardingTour({
  userName,
  initialDismissed = false,
  ready,
}: OnboardingTourProps) {
  const pathname = usePathname()
  const router = useRouter()

  const firstName = (() => {
    const raw = (userName || '').trim()
    if (!raw || raw.toLowerCase() === 'administrador' || raw.toLowerCase() === 'redação') {
      return 'Shirlei'
    }
    return raw.split(' ')[0]
  })()

  const steps = useMemo<TourStep[]>(() => [
    {
      id: 'welcome',
      route: '/',
      tag: 'Primeiro Acesso',
      title: `Bem-vinda, ${firstName}`,
      description:
        'Aqui você centraliza a criação das matérias e escolhe exatamente para quais portais (WordPress ou sites internos) cada notícia será enviada — ou importa matérias de um WordPress de origem.',
      tip: 'Por segurança, você sempre escolhe os destinos e define se quer enviar como Rascunho, Publicar agora ou Agendar.',
    },
    {
      id: 'sidebar',
      route: '/',
      selector: '[data-tour="sidebar-nav"]',
      mobileSelector: '[data-tour="mobile-menu-btn"]',
      tag: 'Navegação',
      title: 'Redação e Automação no mesmo lugar',
      description:
        'Em Redação você escreve e gerencia suas matérias. Em Distribuição & Automação você conecta seus portais, varre matérias de outros WordPress e configura regras de Auto-Sync.',
    },
    {
      id: 'portals',
      route: '/portais',
      tag: 'Passo 1 · Portais',
      title: 'Conecte os seus portais',
      description:
        'Cadastre cada portal de notícias uma única vez (WordPress com Senha de Aplicativo ou Sites Internos com chave de API), teste a conexão e organize em grupos como "Rede Principal".',
    },
    {
      id: 'editor',
      route: '/posts/novo',
      tag: 'Passo 2 · Criação 1 → N',
      title: 'Escreva uma vez e marque os destinos',
      description:
        'No editor de matérias você monta o texto, fotos, capa e agenda no horário de Brasília. Na lateral direita, basta marcar os sites de destino (ou um grupo inteiro) e clicar em Salvar e Enviar.',
    },
    {
      id: 'scan',
      route: '/varredura',
      tag: 'Passo 3 · Automação Posts',
      title: 'Puxe matérias de um WordPress existente',
      description:
        'Precisa replicar matérias de um portal como o BRN para outros sites? Use a Varredura para importar para a Central, enviar em lote ou ativar o Auto-Sync com prazo determinado.',
    },
    {
      id: 'done',
      route: '/',
      selector: '[data-tour="tour-reopen-btn"]',
      mobileSelector: '[data-tour="tour-reopen-mobile"]',
      tag: 'Pronto',
      title: `Tudo pronto para começar, ${firstName}`,
      description:
        'Sempre que quiser rever este guia rápido, clique no botão "Guia rápido" na barra superior.',
    },
  ], [firstName])

  const [open, setOpen] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [dontShowAgain, setDontShowAgain] = useState(false)
  const [targetRect, setTargetRect] = useState<Rect | null>(null)
  const [viewport, setViewport] = useState({ w: 1280, h: 800 })
  const autoOpenedRef = useRef(false)

  const currentStep = steps[stepIndex] || steps[0]

  useEffect(() => {
    if (!ready || autoOpenedRef.current) return
    autoOpenedRef.current = true
    let skipped = false
    try {
      skipped = sessionStorage.getItem(SESSION_SKIP_KEY) === '1'
    } catch {}
    if (!initialDismissed && !skipped) {
      setStepIndex(0)
      setOpen(true)
    }
  }, [ready, initialDismissed])

  useEffect(() => {
    const handler = () => {
      setStepIndex(0)
      setDontShowAgain(false)
      setOpen(true)
    }
    window.addEventListener('central-start-tour', handler)
    return () => window.removeEventListener('central-start-tour', handler)
  }, [])

  useEffect(() => {
    if (!open || !currentStep) return
    if (pathname !== currentStep.route) {
      router.push(currentStep.route)
    }
  }, [open, currentStep, pathname, router])

  const measureTarget = useCallback(() => {
    if (!open || !currentStep) return
    const nextW = window.innerWidth
    const nextH = window.innerHeight
    setViewport((prev) =>
      prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }
    )

    const isMobile = nextW < 768
    const sel =
      isMobile && currentStep.mobileSelector
        ? currentStep.mobileSelector
        : currentStep.selector

    if (!sel || pathname !== currentStep.route) {
      setTargetRect((prev) => (prev === null ? prev : null))
      return
    }

    const el = document.querySelector(sel) as HTMLElement | null
    if (!el || !isElementVisible(el)) {
      setTargetRect((prev) => (prev === null ? prev : null))
      return
    }
    const r = el.getBoundingClientRect()
    const nextRect: Rect = {
      top: Math.max(4, r.top - 6),
      left: Math.max(4, r.left - 6),
      width: Math.min(nextW - 8, r.width + 12),
      height: Math.min(nextH - 8, r.height + 12),
    }
    setTargetRect((prev) =>
      prev &&
      prev.top === nextRect.top &&
      prev.left === nextRect.left &&
      prev.width === nextRect.width &&
      prev.height === nextRect.height
        ? prev
        : nextRect
    )
  }, [open, currentStep, pathname])

  useLayoutEffect(() => {
    if (!open) return
    measureTarget()
    const t1 = setTimeout(measureTarget, 200)
    const t2 = setTimeout(measureTarget, 500)
    window.addEventListener('resize', measureTarget)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      window.removeEventListener('resize', measureTarget)
    }
  }, [open, stepIndex, pathname, measureTarget])

  const closeTour = async (persistDismiss: boolean) => {
    setOpen(false)
    try {
      sessionStorage.setItem(SESSION_SKIP_KEY, '1')
    } catch {}
    if (persistDismiss) {
      try {
        await fetch(apiUrl('/api/auth/me'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ onboardingDismissed: true }),
        })
        window.dispatchEvent(new Event('central-tour-dismissed'))
      } catch {}
    }
  }

  if (!open || !currentStep) return null

  const isLast = stepIndex === steps.length - 1
  const cardWidth = Math.min(410, viewport.w - 24)
  const cardStyle: React.CSSProperties = !targetRect
    ? {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: cardWidth,
      }
    : {
        position: 'fixed',
        top: Math.min(
          viewport.h - 290,
          Math.max(12, targetRect.top + targetRect.height + 14)
        ),
        left: Math.min(
          viewport.w - cardWidth - 12,
          Math.max(12, targetRect.left)
        ),
        width: cardWidth,
      }

  return (
    <div className="fixed inset-0 z-[100]">
      {!targetRect ? (
        <div
          className="fixed inset-0 bg-slate-950/60"
          onClick={() => closeTour(dontShowAgain)}
        />
      ) : (
        <>
          <div
            className="fixed inset-0 bg-slate-950/55 pointer-events-auto"
            style={{
              clipPath: `polygon(0% 0%, 0% 100%, ${targetRect.left}px 100%, ${targetRect.left}px ${targetRect.top}px, ${targetRect.left + targetRect.width}px ${targetRect.top}px, ${targetRect.left + targetRect.width}px ${targetRect.top + targetRect.height}px, ${targetRect.left}px ${targetRect.top + targetRect.height}px, ${targetRect.left}px 100%, 100% 100%, 100% 0%)`,
            }}
            onClick={() => closeTour(dontShowAgain)}
          />
          <div
            className="fixed pointer-events-none rounded-md border-2 border-primary"
            style={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
            }}
          />
        </>
      )}

      <div
        style={cardStyle}
        className="bg-white rounded-lg border border-border shadow-xl p-5 z-[101]"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary bg-primary-light px-2 py-0.5 rounded">
            {currentStep.tag} · {stepIndex + 1}/{steps.length}
          </span>
          <button
            type="button"
            onClick={() => closeTour(dontShowAgain)}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            title="Fechar guia"
          >
            <X size={16} />
          </button>
        </div>

        <h3 className="text-base font-bold text-ink">{currentStep.title}</h3>
        <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed mt-1.5">
          {currentStep.description}
        </p>

        {currentStep.tip && (
          <div className="mt-3 p-2.5 rounded bg-slate-50 border border-border text-[11px] text-slate-700">
            {currentStep.tip}
          </div>
        )}

        <label className="mt-4 flex items-center gap-2 text-[11px] text-slate-500 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
            className="rounded border-slate-300 text-primary focus:ring-primary"
          />
          <EyeOff size={12} />
          <span>Não mostrar automaticamente nos próximos acessos</span>
        </label>

        <div className="mt-4 pt-3 border-t border-border flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => closeTour(dontShowAgain)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Pular guia
          </button>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-border text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft size={13} />
                <span>Voltar</span>
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={() => closeTour(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-white text-xs font-semibold"
              >
                <CheckCircle2 size={13} />
                <span>Concluir</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-white text-xs font-semibold"
              >
                <span>Avançar</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
