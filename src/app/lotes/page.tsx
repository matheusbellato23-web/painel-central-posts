'use client'

import { useState, useEffect, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  Layers,
  RefreshCw,
  StopCircle,
  RotateCcw,
  Play,
  ExternalLink,
  Loader2,
  Radar,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { formatBrDateTime } from '@/lib/date'
import { getBatchStatusMeta } from '@/lib/url-utils'

interface BatchSummary {
  id: string
  name: string
  kind: string
  status: string
  totalItems: number
  processedItems: number
  successItems: number
  skippedItems: number
  failedItems: number
  targetStatus: string
  createdAt: string
}

interface BatchItem {
  id: string
  centralPostId: string | null
  sourcePostId: number | null
  targetSiteId: string
  targetSiteName: string
  sourceTitle: string
  status: string
  remotePostId: string | null
  remoteUrl: string | null
  errorMessage: string | null
  processedAt: string | null
}

interface BatchDetail extends BatchSummary {
  items: BatchItem[]
}

function LotesContent() {
  const searchParams = useSearchParams()
  const initialId = searchParams.get('id')

  const [batches, setBatches] = useState<BatchSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(initialId)
  const [detail, setDetail] = useState<BatchDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionBusy, setActionBusy] = useState(false)

  const loadBatches = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/batches'), { cache: 'no-store' })
      if (res.ok) {
        const d = await res.json()
        const list: BatchSummary[] = d.batches || []
        setBatches(list)
        if (!selectedId && list.length > 0) setSelectedId(list[0].id)
      }
    } finally {
      setLoading(false)
    }
  }, [selectedId])

  const loadDetail = useCallback(async (id: string) => {
    const res = await fetch(apiUrl(`/api/batches/${id}`), { cache: 'no-store' })
    if (res.ok) {
      const d = await res.json()
      setDetail(d.batch || null)
    }
  }, [])

  useEffect(() => {
    loadBatches()
  }, [loadBatches])

  useEffect(() => {
    if (selectedId) loadDetail(selectedId)
  }, [selectedId, loadDetail])

  useEffect(() => {
    const running =
      detail?.status === 'RUNNING' ||
      detail?.status === 'QUEUED' ||
      batches.some((b) => b.status === 'RUNNING' || b.status === 'QUEUED')
    if (!running) return

    const timer = setInterval(() => {
      loadBatches()
      if (selectedId) loadDetail(selectedId)
    }, 2500)
    return () => clearInterval(timer)
  }, [detail?.status, batches, selectedId, loadBatches, loadDetail])

  const handleBatchAction = async (id: string, action: 'retry_failed' | 'resume') => {
    setActionBusy(true)
    try {
      await fetch(apiUrl(`/api/batches/${id}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      await Promise.all([loadBatches(), loadDetail(id)])
    } finally {
      setActionBusy(false)
    }
  }

  const handleCancel = async (id: string) => {
    if (!confirm('Cancelar o restante deste lote?')) return
    setActionBusy(true)
    try {
      await fetch(apiUrl(`/api/batches/${id}`), { method: 'DELETE' })
      await Promise.all([loadBatches(), loadDetail(id)])
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Lotes & Fila de Envio</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Acompanhe envios em massa para múltiplos portais com retomada e reenvio de falhas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadBatches()
              if (selectedId) loadDetail(selectedId)
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-white text-xs font-medium"
          >
            <RefreshCw size={13} />
            <span>Atualizar</span>
          </button>
          <Link
            href="/varredura"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-white text-xs font-semibold"
          >
            <Radar size={13} />
            <span>Nova Varredura</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 size={15} className="animate-spin text-primary" />
          <span>Carregando fila de lotes...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="bg-white rounded-lg border border-border p-10 text-center space-y-2">
          <Layers className="mx-auto text-slate-300" size={26} />
          <p className="text-sm font-medium text-slate-700">Nenhum lote criado ainda.</p>
          <p className="text-xs text-slate-500">
            Selecione matérias em Matérias ou na Varredura WordPress para disparar em lote.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Batch History List */}
          <div className="bg-white rounded-lg border border-border overflow-hidden divide-y divide-border h-fit">
            {batches.map((b) => {
              const meta = getBatchStatusMeta(b.status)
              const active = selectedId === b.id
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedId(b.id)}
                  className={`w-full text-left p-3.5 transition-colors ${
                    active ? 'bg-primary-light/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-ink line-clamp-1">{b.name}</p>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>
                      {b.processedItems}/{b.totalItems} processado(s)
                    </span>
                    <span>{formatBrDateTime(b.createdAt)}</span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Selected Batch Detail */}
          <div className="lg:col-span-2 bg-white rounded-lg border border-border overflow-hidden">
            {!detail ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Selecione um lote ao lado para ver os detalhes.
              </div>
            ) : (
              <div>
                <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-ink">{detail.name}</h2>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      Sucesso: {detail.successItems} · Ignorado(s): {detail.skippedItems} · Falha(s):{' '}
                      {detail.failedItems} · Total: {detail.totalItems}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {(detail.status === 'RUNNING' || detail.status === 'QUEUED') && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleCancel(detail.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold"
                      >
                        <StopCircle size={13} /> Cancelar
                      </button>
                    )}
                    {detail.status === 'PAUSED' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleBatchAction(detail.id, 'resume')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-primary text-white text-xs font-semibold"
                      >
                        <Play size={13} /> Retomar
                      </button>
                    )}
                    {detail.failedItems > 0 && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleBatchAction(detail.id, 'retry_failed')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-border bg-white text-ink text-xs font-semibold"
                      >
                        <RotateCcw size={13} /> Reenviar falhas
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
                  {detail.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-ink truncate">
                          {item.sourceTitle || `Item #${item.sourcePostId || ''}`}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Destino: <strong>{item.targetSiteName}</strong>
                        </p>
                        {item.errorMessage && (
                          <p className="text-[11px] text-rose-700 mt-0.5">{item.errorMessage}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.remoteUrl && (
                          <a
                            href={item.remoteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                          >
                            <ExternalLink size={11} /> Abrir
                          </a>
                        )}
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                            item.status === 'SUCCESS'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : item.status === 'FAILED'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : item.status === 'SKIPPED'
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {item.status === 'SUCCESS'
                            ? 'Enviada'
                            : item.status === 'FAILED'
                            ? 'Falhou'
                            : item.status === 'SKIPPED'
                            ? 'Ignorada'
                            : item.status === 'PROCESSING'
                            ? 'Enviando...'
                            : 'Na fila'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function LotesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-xs text-slate-500">Carregando lotes...</div>
      }
    >
      <LotesContent />
    </Suspense>
  )
}
