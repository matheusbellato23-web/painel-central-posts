'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  Radar,
  Search,
  RefreshCw,
  Download,
  Send,
  Layers,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { formatBrDateTime, getLastDaysRange, toBrazilDateTimeLocal } from '@/lib/date'

interface SiteOption {
  id: string
  name: string
  baseUrl: string
  kind?: string
  wpDefaultAuthorId?: number | null
}

interface WpUser {
  id: number
  name: string
}

interface WpCategory {
  id: number
  name: string
  count: number
}

interface ScannedPost {
  id: number
  date: string
  slug: string
  link: string
  title: string
  excerpt: string
  authorName: string
  categoryNames: string[]
  featuredImageUrl: string | null
  centralPostId: string | null
  syncState: 'PENDING' | 'SYNCED_PORTAL' | 'EXISTS_TARGET' | 'FAILED'
  remoteUrl: string | null
  errorMessage: string | null
}

export default function VarreduraPage() {
  const router = useRouter()
  const defaultRange = getLastDaysRange(15)

  const [sourceSites, setSourceSites] = useState<SiteOption[]>([])
  const [targetSites, setTargetSites] = useState<SiteOption[]>([])
  const [sourceSiteId, setSourceSiteId] = useState('')
  const [checkTargetId, setCheckTargetId] = useState('')
  const [authors, setAuthors] = useState<WpUser[]>([])
  const [categories, setCategories] = useState<WpCategory[]>([])

  // Filters
  const [after, setAfter] = useState(defaultRange.startDate)
  const [before, setBefore] = useState(defaultRange.endDate)
  const [author, setAuthor] = useState('all')
  const [category, setCategory] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'synced'>('all')
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [page, setPage] = useState(1)

  const [posts, setPosts] = useState<ScannedPost[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)

  const [selectedMap, setSelectedMap] = useState<
    Record<number, { id: number; title: string; date: string }>
  >({})
  const [busyId, setBusyId] = useState<number | null>(null)
  const [collectingAll, setCollectingAll] = useState(false)

  // Batch Modal
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [batchItems, setBatchItems] = useState<Array<{ id: number; title: string; date: string }>>([])
  const [batchTargetIds, setBatchTargetIds] = useState<string[]>([])
  const [batchStatus, setBatchStatus] = useState<'draft' | 'publish'>('draft')
  const [batchDateMode, setBatchDateMode] = useState<'now' | 'original' | 'custom'>('now')
  const [batchCustomDate, setBatchCustomDate] = useState('')
  const [batchStagger, setBatchStagger] = useState(0)
  const [submittingBatch, setSubmittingBatch] = useState(false)

  // Load source & target sites metadata
  useEffect(() => {
    setBatchCustomDate(toBrazilDateTimeLocal(new Date()))
    fetch(apiUrl('/api/scan/metadata'), { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const srcs: SiteOption[] = d.sourceSites || []
        const tgts: SiteOption[] = d.targetSites || []
        setSourceSites(srcs)
        setTargetSites(tgts)
        if (d.activeSourceId) {
          setSourceSiteId(d.activeSourceId)
          const srcObj = srcs.find((s) => s.id === d.activeSourceId)
          if (srcObj?.wpDefaultAuthorId) setAuthor(String(srcObj.wpDefaultAuthorId))
        }
        if (tgts[0]) {
          setCheckTargetId(tgts[0].id)
          setBatchTargetIds([tgts[0].id])
        }
        setAuthors(d.sourceUsers || [])
        setCategories(d.sourceCategories || [])
      })
      .catch(() => {})
  }, [])

  // Reload authors/categories when sourceSiteId changes
  const handleChangeSource = async (newId: string) => {
    setSourceSiteId(newId)
    setPage(1)
    setSelectedMap({})
    const res = await fetch(
      apiUrl(`/api/scan/metadata?sourceSiteId=${encodeURIComponent(newId)}`),
      { cache: 'no-store' }
    )
    if (res.ok) {
      const d = await res.json()
      setAuthors(d.sourceUsers || [])
      setCategories(d.sourceCategories || [])
      const srcObj = (d.sourceSites || []).find((s: SiteOption) => s.id === newId)
      setAuthor(srcObj?.wpDefaultAuthorId ? String(srcObj.wpDefaultAuthorId) : 'all')
      setCategory('all')
    }
  }

  const runScan = useCallback(
    async (pageNum: number, forceRefresh = false) => {
      if (!sourceSiteId) {
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')
      try {
        const qs = new URLSearchParams()
        qs.set('sourceSiteId', sourceSiteId)
        if (checkTargetId) qs.set('targetSiteId', checkTargetId)
        if (after) qs.set('after', after)
        if (before) qs.set('before', before)
        if (author) qs.set('author', author)
        if (category && category !== 'all') qs.set('category', category)
        if (statusFilter !== 'all') qs.set('status', statusFilter)
        if (appliedSearch.trim()) qs.set('search', appliedSearch.trim())
        qs.set('page', String(pageNum))
        if (forceRefresh) qs.set('refresh', '1')

        const res = await fetch(apiUrl(`/api/scan?${qs.toString()}`), {
          cache: 'no-store',
        })
        const data = await res.json()
        if (res.status === 401) {
          throw new Error('Sua sessão expirou ou o painel foi atualizado. Redirecionando para o login...')
        }
        if (!res.ok) throw new Error(data.error || 'Falha na varredura.')
        setPosts(data.posts || [])
        setTotal(data.total || 0)
        setTotalPages(data.totalPages || 1)
      } catch (err: any) {
        setError(err?.message || 'Erro ao consultar WordPress origem.')
      } finally {
        setLoading(false)
      }
    },
    [sourceSiteId, checkTargetId, after, before, author, category, statusFilter, appliedSearch]
  )

  useEffect(() => {
    if (sourceSiteId) runScan(page)
  }, [sourceSiteId, page, runScan])

  const handleImportToCentral = async (post: ScannedPost) => {
    setBusyId(post.id)
    setToast(null)
    try {
      const res = await fetch(apiUrl('/api/scan/import'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import',
          sourceSiteId,
          sourcePostId: post.id,
        }),
      })
      const data = await res.json()
      if (res.status === 401) {
        throw new Error('Sua sessão expirou ou o painel foi atualizado. Redirecionando para o login...')
      }
      if (!res.ok) throw new Error(data.error || 'Erro ao importar.')
      router.push(`/posts/${data.centralPostId}`)
    } catch (err: any) {
      setToast({ type: 'err', msg: err?.message || 'Erro ao importar matéria.' })
    } finally {
      setBusyId(null)
    }
  }

  const handleQuickReplicate = async (post: ScannedPost) => {
    if (!checkTargetId) {
      setToast({ type: 'err', msg: 'Selecione um portal de destino acima.' })
      return
    }
    setBusyId(post.id)
    setToast(null)
    try {
      const res = await fetch(apiUrl('/api/scan/import'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'replicate',
          sourceSiteId,
          sourcePostId: post.id,
          targetSiteIds: [checkTargetId],
          targetStatus: 'draft',
          dateMode: 'now',
          importToCentral: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao replicar.')
      const r = data.results?.[0]
      if (r && !r.ok) throw new Error(r.error || 'Falha no destino.')
      setToast({
        type: 'ok',
        msg: `Matéria #${post.id} enviada como Rascunho para ${r?.targetName || 'destino'} e salva na Central.`,
      })
      runScan(page, true)
    } catch (err: any) {
      setToast({ type: 'err', msg: err?.message || 'Erro ao replicar.' })
    } finally {
      setBusyId(null)
    }
  }

  const handleCollectAllPending = async () => {
    setCollectingAll(true)
    try {
      const qs = new URLSearchParams()
      qs.set('sourceSiteId', sourceSiteId)
      if (checkTargetId) qs.set('targetSiteId', checkTargetId)
      if (after) qs.set('after', after)
      if (before) qs.set('before', before)
      if (author) qs.set('author', author)
      if (category && category !== 'all') qs.set('category', category)
      if (appliedSearch.trim()) qs.set('search', appliedSearch.trim())

      const res = await fetch(apiUrl(`/api/scan/all-pending?${qs.toString()}`), {
        cache: 'no-store',
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao coletar pendentes.')
      if (!data.items?.length) {
        setToast({ type: 'ok', msg: 'Nenhuma matéria não replicada neste filtro.' })
        return
      }
      setBatchItems(data.items)
      setBatchModalOpen(true)
    } catch (err: any) {
      setToast({ type: 'err', msg: err?.message || 'Erro ao coletar.' })
    } finally {
      setCollectingAll(false)
    }
  }

  const handleCreateBatch = async () => {
    if (batchItems.length === 0 || batchTargetIds.length === 0) return
    setSubmittingBatch(true)
    try {
      const res = await fetch(apiUrl('/api/batches'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'WP_REPLICATION',
          sourceSiteId,
          targetSiteIds: batchTargetIds,
          items: batchItems,
          targetStatus: batchStatus,
          dateMode: batchDateMode,
          customStartDate: batchDateMode === 'custom' ? batchCustomDate : undefined,
          staggerMinutes: batchStagger,
          rehostInlineImages: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao iniciar lote.')
      setBatchModalOpen(false)
      router.push(`/lotes?id=${data.batch.id}`)
    } catch (err: any) {
      setToast({ type: 'err', msg: err?.message || 'Erro ao criar lote.' })
    } finally {
      setSubmittingBatch(false)
    }
  }

  const selectedItems = Object.values(selectedMap)

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">
            Varredura & Importação WordPress
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Puxe matérias de um WordPress de origem para editar na Central ou replicar em lote para vários portais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setBatchItems(selectedItems)
                setBatchModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-white text-xs font-semibold"
            >
              <Layers size={13} />
              <span>Replicar Selecionadas ({selectedItems.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={!sourceSiteId || collectingAll}
            onClick={handleCollectAllPending}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-white hover:bg-slate-50 text-xs font-semibold text-ink disabled:opacity-50"
          >
            {collectingAll ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Layers size={13} />
            )}
            <span>Lote com Não Replicadas</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-lg border border-border p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              WordPress Origem
            </label>
            <select
              value={sourceSiteId}
              onChange={(e) => handleChangeSource(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              {sourceSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Comparar duplicados com
            </label>
            <select
              value={checkTargetId}
              onChange={(e) => {
                setCheckTargetId(e.target.value)
                setPage(1)
              }}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="">Sem verificação de destino</option>
              {targetSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              De
            </label>
            <input
              type="date"
              value={after}
              onChange={(e) => {
                setAfter(e.target.value)
                setPage(1)
              }}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Até
            </label>
            <input
              type="date"
              value={before}
              onChange={(e) => {
                setBefore(e.target.value)
                setPage(1)
              }}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Autor na Origem
            </label>
            <select
              value={author}
              onChange={(e) => {
                setAuthor(e.target.value)
                setPage(1)
              }}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="all">Todos os autores</option>
              {authors.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name} (#{a.id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Categoria
            </label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(1)
              }}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="all">Todas as categorias</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Situação no Destino
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any)
                setPage(1)
              }}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="all">Todas (publicadas na origem)</option>
              <option value="pending">Ainda não replicadas no destino</option>
              <option value="synced">Já replicadas / existentes no destino</option>
            </select>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              setAppliedSearch(searchInput)
              setPage(1)
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative flex-1">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                placeholder="Buscar termo..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 rounded border border-slate-300 text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded bg-ink text-white text-xs font-semibold"
            >
              Filtrar
            </button>
            <button
              type="button"
              onClick={() => runScan(page, true)}
              className="p-1.5 rounded border border-border bg-white text-slate-600 hover:text-primary"
              title="Recarregar"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </form>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Results List */}
      <div className="bg-white rounded-lg border border-border overflow-hidden">
        <div className="px-4 py-2 bg-sky-50/80 border-b border-sky-100 text-[11px] text-sky-900">
          A varredura lê automaticamente as matérias já <strong>publicadas</strong> no WordPress de origem. Rascunhos e revisões pendentes do site original não entram nesta lista.
        </div>
        <div className="px-4 py-2.5 border-b border-border bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="tabular-nums">
            {statusFilter === 'all'
              ? `${total} matéria(s) publicada(s) na origem`
              : `${posts.length} nesta página (${total} publicada(s) na origem)`}{' '}
            · Página {page} de {Math.max(1, totalPages)}
          </span>
          <div className="flex items-center gap-3">
            {selectedItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setBatchItems(selectedItems)
                  setBatchModalOpen(true)
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-white text-[11px] font-semibold"
              >
                <Layers size={12} />
                <span>Replicar Selecionadas ({selectedItems.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const allVisibleSelected = posts.every((p) => selectedMap[p.id])
                if (allVisibleSelected) {
                  const next = { ...selectedMap }
                  for (const p of posts) delete next[p.id]
                  setSelectedMap(next)
                } else {
                  const next = { ...selectedMap }
                  for (const p of posts) next[p.id] = { id: p.id, title: p.title, date: p.date }
                  setSelectedMap(next)
                }
              }}
              className="text-primary font-semibold hover:underline"
            >
              Marcar/desmarcar página
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 size={15} className="animate-spin text-primary" />
            <span>Consultando WordPress origem...</span>
          </div>
        ) : posts.length === 0 ? (
          <div className="p-10 text-center space-y-2 text-xs text-slate-500">
            {statusFilter === 'synced' ? (
              <>
                <p className="font-semibold text-slate-700">
                  Nenhuma matéria deste período foi replicada para o destino ainda.
                </p>
                <p>
                  As matérias já publicadas no portal de origem aparecem em{' '}
                  <strong>Todas (publicadas na origem)</strong> ou{' '}
                  <strong>Ainda não replicadas no destino</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all')
                    setPage(1)
                  }}
                  className="inline-flex items-center px-3 py-1.5 rounded bg-primary text-white font-semibold mt-1"
                >
                  Mostrar publicadas na origem
                </button>
              </>
            ) : (
              <p>Nenhuma matéria encontrada para os filtros selecionados.</p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {posts.map((post) => {
              const checked = Boolean(selectedMap[post.id])
              const isBusy = busyId === post.id
              return (
                <div
                  key={post.id}
                  className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setSelectedMap((prev) => {
                          const next = { ...prev }
                          if (next[post.id]) delete next[post.id]
                          else next[post.id] = { id: post.id, title: post.title, date: post.date }
                          return next
                        })
                      }}
                      className="mt-1 rounded border-slate-300 shrink-0"
                    />
                    {post.featuredImageUrl && (
                      <img
                        src={post.featuredImageUrl}
                        alt=""
                        className="w-16 h-12 object-cover rounded bg-slate-100 shrink-0 hidden sm:block"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={post.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-semibold text-ink hover:text-primary line-clamp-1"
                        >
                          {post.title}
                        </a>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                          Publicada na origem
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                            post.syncState === 'PENDING'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : post.syncState === 'FAILED'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-sky-50 text-sky-700 border-sky-200'
                          }`}
                        >
                          {post.syncState === 'PENDING'
                            ? 'Não replicada'
                            : post.syncState === 'FAILED'
                            ? 'Falhou no envio'
                            : post.syncState === 'EXISTS_TARGET'
                            ? 'Já existe no destino'
                            : 'Já replicada'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        #{post.id} · {formatBrDateTime(post.date)} · {post.authorName}
                        {post.categoryNames.length > 0
                          ? ` · ${post.categoryNames.join(', ')}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {post.remoteUrl && (
                      <a
                        href={post.remoteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-border text-[11px] font-medium text-slate-600 hover:text-primary"
                      >
                        <ExternalLink size={11} /> Ver destino
                      </a>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleImportToCentral(post)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-border bg-white hover:bg-slate-50 text-[11px] font-semibold text-ink disabled:opacity-50"
                      title="Traz para o Editor Central para editar e marcar múltiplos portais"
                    >
                      {isBusy ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Download size={12} />
                      )}
                      <span>{post.centralPostId ? 'Abrir na Central' : 'Importar p/ Central'}</span>
                    </button>

                    {checkTargetId && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuickReplicate(post)}
                        title={`Enviar rascunho somente para ${
                          targetSites.find((s) => s.id === checkTargetId)?.name || 'este destino'
                        }`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-primary hover:bg-primary-dark text-white text-[11px] font-semibold disabled:opacity-50"
                      >
                        <Send size={11} />
                        <span>
                          Rascunho →{' '}
                          {targetSites.find((s) => s.id === checkTargetId)?.name || 'Destino'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-2.5 border-t border-border bg-slate-50 flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-border bg-white disabled:opacity-40"
            >
              Anterior
            </button>
            <span className="tabular-nums text-slate-600">
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded border border-border bg-white disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        )}
      </div>

      {/* Batch Replication Modal */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-border w-full max-w-md p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="text-sm font-bold text-ink">
                Replicar {batchItems.length} matéria(s) em lote
              </h3>
              <button type="button" onClick={() => setBatchModalOpen(false)}>
                <X size={16} className="text-slate-400" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Portais de destino
              </label>
              <div className="space-y-1.5 max-h-40 overflow-y-auto border border-border rounded p-2">
                {targetSites.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={batchTargetIds.includes(s.id)}
                      onChange={() =>
                        setBatchTargetIds((prev) =>
                          prev.includes(s.id)
                            ? prev.filter((x) => x !== s.id)
                            : [...prev, s.id]
                        )
                      }
                      className="rounded border-slate-300"
                    />
                    <span>{s.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status no destino
                </label>
                <select
                  value={batchStatus}
                  onChange={(e) => setBatchStatus(e.target.value as any)}
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
                >
                  <option value="draft">Rascunho</option>
                  <option value="publish">Publicar</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Data de publicação
                </label>
                <select
                  value={batchDateMode}
                  onChange={(e) => setBatchDateMode(e.target.value as any)}
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
                >
                  <option value="now">Agora</option>
                  <option value="original">Data original</option>
                  <option value="custom">Data personalizada</option>
                </select>
              </div>
            </div>

            {batchDateMode === 'custom' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Início (Brasília)
                </label>
                <input
                  type="datetime-local"
                  value={batchCustomDate}
                  onChange={(e) => setBatchCustomDate(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Intervalo entre publicações (minutos)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={batchStagger}
                onChange={(e) => setBatchStagger(Number(e.target.value) || 0)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="px-3 py-1.5 rounded border border-border text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingBatch || batchTargetIds.length === 0}
                onClick={handleCreateBatch}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-primary text-white text-xs font-semibold disabled:opacity-50"
              >
                <Radar size={13} />
                <span>{submittingBatch ? 'Criando...' : 'Iniciar Lote'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
