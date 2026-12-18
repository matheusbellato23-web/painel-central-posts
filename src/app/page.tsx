'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  PlusSquare,
  Radar,
  Globe,
  FileText,
  Send,
  AlertTriangle,
  Repeat,
  RefreshCw,
  ArrowRight,
  ExternalLink,
  CheckCircle2,
  XCircle,
  X,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { formatBrDateTime, getPostEditorialStatus } from '@/lib/date'
import { getSiteKindLabel, getSiteRoleLabel } from '@/lib/url-utils'

interface DashboardData {
  stats: {
    totalPosts: number
    publishedPosts: number
    scheduledPosts: number
    draftPosts: number
    totalSites: number
    targetSitesCount: number
    sourceSitesCount: number
    dispatchesOk: number
    dispatchesFailed: number
    activeAutoRules: number
    totalAutoRules: number
  }
  sites: Array<{
    id: string
    name: string
    baseUrl: string
    kind: string
    role: string
    active: boolean
    publishEnabled?: boolean
    hasCredentials: boolean
    lastTestOk: boolean | null
    lastTestedAt: string | null
  }>
  recentPosts: Array<{
    id: string
    title: string
    slug: string
    status: string
    publishedAt: string
    originType: string
    dispatches: Array<{
      id: string
      state: string
      remoteUrl: string | null
      site: { id: string; name: string; kind: string }
    }>
  }>
  recentLogs: Array<{
    id: string
    type: string
    level: string
    message: string
    createdAt: string
  }>
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [disablingSiteId, setDisablingSiteId] = useState<string | null>(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const res = await fetch(apiUrl('/api/dashboard'), { cache: 'no-store' })
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleDisablePublish = async (siteId: string) => {
    setDisablingSiteId(siteId)
    try {
      const res = await fetch(apiUrl(`/api/sites/${siteId}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publishEnabled: false }),
      })
      if (res.ok) {
        await loadData()
        window.dispatchEvent(new Event('central-shell-refresh'))
      }
    } finally {
      setDisablingSiteId(null)
    }
  }

  const sitesWithoutCreds = (data?.sites || []).filter(
    (s) =>
      s.active &&
      s.publishEnabled !== false &&
      (s.role === 'TARGET' || s.role === 'BOTH') &&
      !s.hasCredentials
  )

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Visão Geral</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Acompanhe suas matérias, entregas nos portais conectados e regras de automação.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Atualizar</span>
          </button>

          <Link
            href="/varredura"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Radar size={13} />
            <span>Varredura WP</span>
          </Link>

          <Link
            href="/posts/novo"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-white text-xs font-semibold"
          >
            <PlusSquare size={14} />
            <span>Nova Matéria</span>
          </Link>
        </div>
      </div>

      {/* Setup notice for portals without credentials */}
      {sitesWithoutCreds.length > 0 && (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {sitesWithoutCreds.length} portal(is) marcado(s) para publicação aguardando credenciais:{' '}
                  {sitesWithoutCreds.map((s) => s.name).join(', ')}.
                </p>
                <p className="text-amber-800 mt-0.5">
                  Configure as credenciais em Portais Conectados ou desative o envio caso não vá publicar pelo painel nesse portal.
                </p>
              </div>
            </div>
            <Link
              href="/portais"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 self-start sm:self-center"
            >
              <Globe size={13} />
              <span>Configurar Portais</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pl-6">
            <span className="text-[11px] font-medium text-amber-900 mr-1">
              Não publicar pelo painel (ocultar alerta):
            </span>
            {sitesWithoutCreds.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={disablingSiteId === s.id}
                onClick={() => handleDisablePublish(s.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300 bg-white/90 hover:bg-amber-100 text-[11px] font-medium text-amber-950 disabled:opacity-50"
              >
                <span>{s.name}</span>
                <X size={11} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg border border-border p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Matérias na Central</span>
            <FileText size={15} className="text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-ink tabular-nums mt-2">
            {loading && !data ? '—' : data?.stats.totalPosts ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {data?.stats.publishedPosts ?? 0} publicadas · {data?.stats.draftPosts ?? 0} rascunho(s)
          </p>
        </div>

        <div className="bg-white rounded-lg border border-border p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Envios Realizados</span>
            <Send size={15} className="text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-2">
            {loading && !data ? '—' : data?.stats.dispatchesOk ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {data?.stats.dispatchesFailed ?? 0} falha(s) pendente(s)
          </p>
        </div>

        <div className="bg-white rounded-lg border border-border p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Portais Conectados</span>
            <Globe size={15} className="text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-ink tabular-nums mt-2">
            {loading && !data ? '—' : data?.stats.totalSites ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {data?.stats.sourceSitesCount ?? 0} origem · {data?.stats.targetSitesCount ?? 0} destino(s)
          </p>
        </div>

        <div className="bg-white rounded-lg border border-border p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Regras de Auto-Sync</span>
            <Repeat size={15} className="text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-ink tabular-nums mt-2">
            {loading && !data ? '—' : data?.stats.activeAutoRules ?? 0}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {data?.stats.totalAutoRules ?? 0}
            </span>
          </p>
          <Link
            href="/automacao"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline mt-1"
          >
            <span>Gerenciar automações</span>
            <ArrowRight size={11} />
          </Link>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Central Posts */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-border overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink">Matérias Recentes</h2>
            <Link
              href="/posts"
              className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
            >
              <span>Ver todas</span>
              <ArrowRight size={12} />
            </Link>
          </div>

          {!data || data.recentPosts.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">
                Nenhuma matéria criada na Central ainda.
              </p>
              <p className="text-xs text-slate-500">
                Crie sua primeira matéria para distribuir simultaneamente ou importe de um portal WordPress.
              </p>
              <div className="pt-2 flex items-center justify-center gap-2">
                <Link
                  href="/posts/novo"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-white text-xs font-semibold"
                >
                  <PlusSquare size={13} /> Criar Matéria
                </Link>
                <Link
                  href="/varredura"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-white text-xs font-medium text-slate-700"
                >
                  <Radar size={13} /> Varrer WordPress
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {data.recentPosts.map((post) => {
                const edStatus = getPostEditorialStatus(post)
                return (
                  <div
                    key={post.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/posts/${post.id}`}
                        className="text-sm font-semibold text-ink hover:text-primary line-clamp-1"
                      >
                        {post.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                            edStatus === 'PUBLISHED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : edStatus === 'SCHEDULED'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {edStatus === 'PUBLISHED'
                            ? 'Publicada'
                            : edStatus === 'SCHEDULED'
                            ? 'Agendada'
                            : 'Rascunho'}
                        </span>
                        <span className="tabular-nums">{formatBrDateTime(post.publishedAt)}</span>
                        {post.originType === 'WP_IMPORT' && (
                          <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            Importada WP
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {post.dispatches.length === 0 ? (
                        <span className="text-[11px] text-slate-400">Sem destinos</span>
                      ) : (
                        post.dispatches.map((d) => (
                          <span
                            key={d.id}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium ${
                              d.state === 'PUBLISHED'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : d.state === 'SCHEDULED'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : d.state === 'DRAFT'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : d.state === 'FAILED'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {d.site.name}
                            {d.remoteUrl && (
                              <a
                                href={d.remoteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:opacity-75"
                              >
                                <ExternalLink size={10} />
                              </a>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Portals Health + Activity */}
        <div className="space-y-5">
          <div className="bg-white rounded-lg border border-border overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h2 className="text-sm font-bold text-ink">Portais</h2>
              <Link
                href="/portais"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Gerenciar
              </Link>
            </div>
            <div className="divide-y divide-border">
              {(data?.sites || []).map((site) => (
                <div
                  key={site.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">{site.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {getSiteKindLabel(site.kind)} · {getSiteRoleLabel(site.role)}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {(site.role === 'TARGET' || site.role === 'BOTH') &&
                    site.publishEnabled === false ? (
                      <span className="text-[10px] text-slate-400">Não publica</span>
                    ) : site.lastTestOk === true ? (
                      <CheckCircle2 size={14} className="text-emerald-600" />
                    ) : site.lastTestOk === false ? (
                      <XCircle size={14} className="text-rose-600" />
                    ) : (
                      <span className="text-[10px] text-slate-400">
                        {site.hasCredentials ? 'Pronto' : 'Configurar'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-lg border border-border overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h2 className="text-sm font-bold text-ink">Atividade Recente</h2>
              <Link
                href="/automacao"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Logs
              </Link>
            </div>
            <div className="divide-y divide-border max-h-64 overflow-y-auto">
              {(data?.recentLogs || []).slice(0, 6).map((log) => (
                <div key={log.id} className="px-4 py-2.5 text-xs">
                  <p className="text-slate-700 leading-snug">{log.message}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                    {formatBrDateTime(log.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
