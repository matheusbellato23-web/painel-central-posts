'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  PlusSquare,
  Search,
  Edit,
  Trash2,
  ExternalLink,
  Send,
  Layers,
  Loader2,
  X,
  Clock,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { formatBrDateTime, getPostEditorialStatus } from '@/lib/date'

interface CentralPostItem {
  id: string
  title: string
  slug: string
  excerpt: string | null
  coverImage: string | null
  authorName: string
  status: string
  publishedAt: string
  originType: string
  dispatches: Array<{
    id: string
    siteId: string
    state: string
    remoteUrl: string | null
    errorMessage: string | null
    site: { id: string; name: string; kind: string }
  }>
}

interface SiteOption {
  id: string
  name: string
  role: string
  active: boolean
  publishEnabled?: boolean
}

export default function PostsListPage() {
  const router = useRouter()
  const [posts, setPosts] = useState<CentralPostItem[]>([])
  const [scheduledCount, setScheduledCount] = useState(0)
  const [sites, setSites] = useState<SiteOption[]>([])
  const [loading, setLoading] = useState(true)
  const [publishingId, setPublishingId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'SCHEDULED' | 'DRAFT'>('ALL')
  const [siteFilter, setSiteFilter] = useState('')

  // Multi-select for batch dispatch
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [batchTargetIds, setBatchTargetIds] = useState<string[]>([])
  const [batchStatus, setBatchStatus] = useState<'draft' | 'publish'>('draft')
  const [submittingBatch, setSubmittingBatch] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (search.trim()) qs.set('search', search.trim())
      if (statusFilter !== 'ALL') qs.set('status', statusFilter)
      if (siteFilter) qs.set('siteId', siteFilter)

      const [postsRes, sitesRes] = await Promise.all([
        fetch(apiUrl(`/api/posts?${qs.toString()}`), { cache: 'no-store' }),
        fetch(apiUrl('/api/sites'), { cache: 'no-store' }),
      ])
      if (postsRes.ok) {
        const pd = await postsRes.json()
        setPosts(pd.posts || [])
        setScheduledCount(Number(pd.scheduledCount || 0))
      }
      if (sitesRes.ok) {
        const sd = await sitesRes.json()
        const targets = (sd.sites || []).filter(
          (s: SiteOption) =>
            s.active &&
            s.publishEnabled !== false &&
            (s.role === 'TARGET' || s.role === 'BOTH')
        )
        setSites(targets)
      }
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter, siteFilter])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Excluir a matéria "${title}" da Central?`)) return
    const res = await fetch(apiUrl(`/api/posts/${id}`), { method: 'DELETE' })
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== id))
      setSelectedIds((prev) => prev.filter((x) => x !== id))
    }
  }

  const handlePublishNow = async (post: CentralPostItem) => {
    if (!confirm(`Publicar a matéria agendada "${post.title}" imediatamente agora?`)) return
    setPublishingId(post.id)
    try {
      const res = await fetch(apiUrl(`/api/posts/${post.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publishNow: true }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Erro ao publicar agora.')
      }
      await loadData()
    } catch (err: any) {
      alert(err?.message || 'Erro ao publicar matéria agora.')
    } finally {
      setPublishingId(null)
    }
  }

  const renderStatusBadge = (st: 'PUBLISHED' | 'SCHEDULED' | 'DRAFT') => (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${
        st === 'PUBLISHED'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : st === 'SCHEDULED'
          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
          : 'bg-amber-50 text-amber-800 border-amber-200'
      }`}
    >
      {st === 'SCHEDULED' && <Clock size={10} />}
      <span>
        {st === 'PUBLISHED'
          ? 'Publicada'
          : st === 'SCHEDULED'
          ? 'Agendada'
          : 'Rascunho'}
      </span>
    </span>
  )

  const renderDispatchBadges = (dispatches: CentralPostItem['dispatches']) =>
    dispatches.length === 0 ? (
      <span className="text-slate-400">Não enviada</span>
    ) : (
      dispatches.map((d) => (
        <span
          key={d.id}
          title={d.errorMessage || d.state}
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium ${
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
            <a href={d.remoteUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={10} />
            </a>
          )}
        </span>
      ))
    )

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const handleBatchSubmit = async () => {
    if (batchTargetIds.length === 0 || selectedIds.length === 0) return
    setSubmittingBatch(true)
    try {
      const res = await fetch(apiUrl('/api/batches'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'CENTRAL_DISPATCH',
          centralPostIds: selectedIds,
          targetSiteIds: batchTargetIds,
          targetStatus: batchStatus,
          rehostInlineImages: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao criar lote.')
      setBatchModalOpen(false)
      setSelectedIds([])
      router.push(`/lotes?id=${data.batch.id}`)
    } catch (err: any) {
      alert(err?.message || 'Erro ao criar lote.')
    } finally {
      setSubmittingBatch(false)
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Matérias da Central</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Crie notícias uma única vez e acompanhe a entrega em cada portal conectado.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setBatchTargetIds(sites.map((s) => s.id))
                setBatchModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-primary text-primary bg-primary-light text-xs font-semibold"
            >
              <Layers size={14} />
              <span>Enviar selecionadas ({selectedIds.length})</span>
            </button>
          )}
          <Link
            href="/posts/novo"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-white text-xs font-semibold"
          >
            <PlusSquare size={14} />
            <span>Nova Matéria</span>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-3.5 rounded-lg border border-border flex flex-col lg:flex-row lg:flex-wrap gap-2.5 items-stretch lg:items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
          <input
            type="text"
            placeholder="Buscar por título ou resumo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-8 py-1.5 text-base sm:text-sm rounded-md border border-slate-300 focus:outline-none focus:border-primary"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <select
          value={siteFilter}
          onChange={(e) => setSiteFilter(e.target.value)}
          className="w-full lg:w-48 text-base sm:text-xs px-2.5 py-2 rounded-md border border-slate-300 bg-white shrink-0"
        >
          <option value="">Todos os destinos</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <div className="flex items-center border border-slate-300 rounded-md p-0.5 bg-slate-50 text-xs font-medium w-full lg:w-auto shrink-0 overflow-x-auto">
          {(['ALL', 'PUBLISHED', 'SCHEDULED', 'DRAFT'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`flex-1 lg:flex-initial px-2.5 py-1.5 sm:py-1 rounded inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-ink shadow-xs font-semibold' : 'text-slate-500'
              }`}
            >
              <span>
                {st === 'ALL'
                  ? 'Todas'
                  : st === 'PUBLISHED'
                  ? 'Publicadas'
                  : st === 'SCHEDULED'
                  ? 'Agendadas'
                  : 'Rascunhos'}
              </span>
              {st === 'SCHEDULED' && scheduledCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold leading-tight tabular-nums">
                  {scheduledCount}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Mobile Cards */}
      <div className="bg-white rounded-lg border border-border overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 size={15} className="animate-spin text-primary" />
            <span>Carregando matérias...</span>
          </div>
        ) : posts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">Nenhuma matéria encontrada.</p>
            <p className="text-xs text-slate-500">
              Escreva uma nova matéria ou importe de um portal WordPress em Varredura.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards View */}
            <div className="md:hidden divide-y divide-border">
              <div className="px-3.5 py-2 bg-slate-50 flex items-center justify-between text-[11px] text-slate-600">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === posts.length && posts.length > 0}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? posts.map((p) => p.id) : [])
                    }
                    className="rounded border-slate-300"
                  />
                  <span>Selecionar todas ({posts.length})</span>
                </label>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-primary font-semibold"
                  >
                    Limpar ({selectedIds.length})
                  </button>
                )}
              </div>

              {posts.map((post) => {
                const st = getPostEditorialStatus(post)
                return (
                  <div key={post.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(post.id)}
                        onChange={() => toggleSelect(post.id)}
                        className="mt-1 rounded border-slate-300 shrink-0"
                      />
                      {post.coverImage && (
                        <img
                          src={post.coverImage}
                          alt=""
                          className="w-14 h-10 object-cover rounded bg-slate-100 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/posts/${post.id}`}
                          className="font-semibold text-sm text-ink hover:text-primary line-clamp-2 block leading-snug"
                        >
                          {post.title}
                        </Link>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {post.authorName} · {formatBrDateTime(post.publishedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pl-6 text-xs">
                      {renderStatusBadge(st)}
                      {renderDispatchBadges(post.dispatches)}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
                      {st === 'SCHEDULED' && (
                        <button
                          type="button"
                          disabled={publishingId === post.id}
                          onClick={() => handlePublishNow(post)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold disabled:opacity-50"
                        >
                          <Send size={12} />
                          <span>Publicar agora</span>
                        </button>
                      )}
                      <Link
                        href={`/posts/${post.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-border bg-white text-slate-700 text-xs font-medium"
                      >
                        <Edit size={12} /> Editar / Enviar
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDelete(post.id, post.title)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50"
                        title="Excluir"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-border text-slate-500 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === posts.length && posts.length > 0}
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? posts.map((p) => p.id) : [])
                        }
                        className="rounded border-slate-300"
                      />
                    </th>
                    <th className="py-2.5 px-3">Matéria</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Entrega nos Portais</th>
                    <th className="py-2.5 px-3">Data</th>
                    <th className="py-2.5 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {posts.map((post) => {
                    const st = getPostEditorialStatus(post)
                    return (
                      <tr key={post.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(post.id)}
                            onChange={() => toggleSelect(post.id)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="py-3 px-3 max-w-sm">
                          <div className="flex items-start gap-2.5">
                            {post.coverImage && (
                              <img
                                src={post.coverImage}
                                alt=""
                                className="w-11 h-8 object-cover rounded bg-slate-100 shrink-0 hidden lg:block"
                              />
                            )}
                            <div className="min-w-0">
                              <Link
                                href={`/posts/${post.id}`}
                                className="font-semibold text-sm text-ink hover:text-primary line-clamp-1"
                              >
                                {post.title}
                              </Link>
                              <p className="text-[11px] text-slate-500 truncate">
                                {post.authorName}
                                {post.originType === 'WP_IMPORT' ? ' · Importada WP' : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">{renderStatusBadge(st)}</td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {renderDispatchBadges(post.dispatches)}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-500 tabular-nums">
                          {formatBrDateTime(post.publishedAt)}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {st === 'SCHEDULED' && (
                              <button
                                type="button"
                                disabled={publishingId === post.id}
                                onClick={() => handlePublishNow(post)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold disabled:opacity-50"
                                title="Publicar imediatamente agora"
                              >
                                <Send size={11} /> Publicar agora
                              </button>
                            )}
                            <Link
                              href={`/posts/${post.id}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-white hover:bg-slate-50 text-slate-700 font-medium"
                            >
                              <Edit size={12} /> Editar / Enviar
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleDelete(post.id, post.title)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50"
                              title="Excluir"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Batch Modal */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-border w-full max-w-md p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="text-sm font-bold text-ink">
                Enviar {selectedIds.length} matéria(s) em lote
              </h3>
              <button type="button" onClick={() => setBatchModalOpen(false)}>
                <X size={16} className="text-slate-400" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Portais de destino
              </label>
              <div className="space-y-1.5 max-h-48 overflow-y-auto border border-border rounded p-2">
                {sites.map((s) => (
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Status nos portais
              </label>
              <select
                value={batchStatus}
                onChange={(e) => setBatchStatus(e.target.value as 'draft' | 'publish')}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="draft">Enviar como Rascunho (seguro)</option>
                <option value="publish">Publicar imediatamente</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="px-3 py-1.5 rounded border border-border text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingBatch || batchTargetIds.length === 0}
                onClick={handleBatchSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-primary text-white text-xs font-semibold disabled:opacity-50"
              >
                <Send size={12} />
                <span>{submittingBatch ? 'Criando fila...' : 'Iniciar Lote'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
