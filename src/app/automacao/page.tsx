'use client'

import { useState, useEffect } from 'react'
import {
  Repeat,
  Plus,
  Play,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { formatBrDateTime, toBrazilDateTimeLocal } from '@/lib/date'

interface AutoRule {
  id: string
  name: string
  enabled: boolean
  sourceSiteId: string
  sourceSite: { id: string; name: string; baseUrl: string }
  targetSiteIds: string[]
  importToCentral: boolean
  defaultStatus: 'draft' | 'publish'
  defaultDateMode: 'now' | 'original'
  intervalMinutes: number
  lookbackHours: number
  durationPreset: string
  expiresAt: string | null
  lastRunAt: string | null
  lastStatus: string | null
  lastMessage: string | null
}

interface SiteRef {
  id: string
  name: string
}

const DURATION_OPTIONS = [
  { id: '24h', label: '24 horas' },
  { id: '3d', label: '3 dias' },
  { id: '7d', label: '7 dias' },
  { id: '15d', label: '15 dias' },
  { id: '30d', label: '30 dias' },
  { id: 'custom', label: 'Data personalizada' },
  { id: 'indefinite', label: 'Sem prazo' },
]

export default function AutomacaoPage() {
  const [rules, setRules] = useState<AutoRule[]>([])
  const [sourceSites, setSourceSites] = useState<SiteRef[]>([])
  const [targetSites, setTargetSites] = useState<SiteRef[]>([])
  const [logs, setLogs] = useState<any[]>([])
  const [syncedHistory, setSyncedHistory] = useState<any[]>([])
  const [tab, setTab] = useState<'rules' | 'history' | 'logs'>('rules')
  const [loading, setLoading] = useState(true)
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)

  // Modal Create/Edit Rule
  const [modalOpen, setModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<AutoRule | null>(null)
  const [formName, setFormName] = useState('')
  const [formSourceId, setFormSourceId] = useState('')
  const [formTargetIds, setFormTargetIds] = useState<string[]>([])
  const [formStatus, setFormStatus] = useState<'draft' | 'publish'>('draft')
  const [formDuration, setFormDuration] = useState('7d')
  const [formCustomUntil, setFormCustomUntil] = useState('')
  const [formInterval, setFormInterval] = useState(15)
  const [formLookback, setFormLookback] = useState(48)
  const [formImportCentral, setFormImportCentral] = useState(true)
  const [formEnabled, setFormEnabled] = useState(false)
  const [savingRule, setSavingRule] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [rulesRes, logsRes] = await Promise.all([
        fetch(apiUrl('/api/autosync'), { cache: 'no-store' }),
        fetch(apiUrl('/api/logs?limit=80'), { cache: 'no-store' }),
      ])
      if (rulesRes.ok) {
        const rd = await rulesRes.json()
        setRules(rd.rules || [])
        setSourceSites(rd.sourceSites || [])
        setTargetSites(rd.targetSites || [])
      }
      if (logsRes.ok) {
        const ld = await logsRes.json()
        setLogs(ld.logs || [])
        setSyncedHistory(ld.syncedExternal || [])
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const openNewRule = () => {
    setEditingRule(null)
    setFormName('')
    setFormSourceId(sourceSites[0]?.id || '')
    setFormTargetIds(targetSites[0] ? [targetSites[0].id] : [])
    setFormStatus('draft')
    setFormDuration('7d')
    setFormCustomUntil(toBrazilDateTimeLocal(new Date(Date.now() + 7 * 86400000)))
    setFormInterval(15)
    setFormLookback(48)
    setFormImportCentral(true)
    setFormEnabled(false)
    setModalOpen(true)
  }

  const openEditRule = (r: AutoRule) => {
    setEditingRule(r)
    setFormName(r.name)
    setFormSourceId(r.sourceSiteId)
    setFormTargetIds(r.targetSiteIds)
    setFormStatus(r.defaultStatus)
    setFormDuration(r.durationPreset || '7d')
    setFormCustomUntil(
      r.expiresAt
        ? toBrazilDateTimeLocal(r.expiresAt)
        : toBrazilDateTimeLocal(new Date(Date.now() + 7 * 86400000))
    )
    setFormInterval(r.intervalMinutes)
    setFormLookback(r.lookbackHours)
    setFormImportCentral(r.importToCentral)
    setFormEnabled(r.enabled)
    setModalOpen(true)
  }

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingRule(true)
    setFeedback(null)
    try {
      const payload = {
        name: formName,
        sourceSiteId: formSourceId,
        targetSiteIds: formTargetIds,
        defaultStatus: formStatus,
        durationPreset: formDuration,
        customUntil: formDuration === 'custom' ? formCustomUntil : null,
        intervalMinutes: formInterval,
        lookbackHours: formLookback,
        importToCentral: formImportCentral,
        enabled: formEnabled,
      }
      const url = editingRule
        ? apiUrl(`/api/autosync/${editingRule.id}`)
        : apiUrl('/api/autosync')
      const res = await fetch(url, {
        method: editingRule ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Erro ao salvar regra.')
      setModalOpen(false)
      setFeedback({ type: 'ok', msg: 'Regra de Auto-Sync salva.' })
      await loadAll()
      window.dispatchEvent(new Event('central-shell-refresh'))
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err?.message || 'Erro ao salvar.' })
    } finally {
      setSavingRule(false)
    }
  }

  const handleToggleRule = async (rule: AutoRule) => {
    const res = await fetch(apiUrl(`/api/autosync/${rule.id}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: !rule.enabled,
        durationPreset: rule.durationPreset || '7d',
      }),
    })
    if (res.ok) {
      await loadAll()
      window.dispatchEvent(new Event('central-shell-refresh'))
    }
  }

  const handleRunNow = async (rule: AutoRule) => {
    setRunningRuleId(rule.id)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl(`/api/autosync/${rule.id}`), { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao executar.')
      const s = data.summary
      setFeedback({
        type: s?.failed > 0 ? 'err' : 'ok',
        msg: `${rule.name}: ${s?.replicated ?? 0} replicado(s), ${s?.skipped ?? 0} já existente(s), ${s?.failed ?? 0} falha(s).`,
      })
      await loadAll()
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err?.message || 'Falha ao rodar regra.' })
    } finally {
      setRunningRuleId(null)
    }
  }

  const handleDeleteRule = async (rule: AutoRule) => {
    if (!confirm(`Remover a regra "${rule.name}"?`)) return
    const res = await fetch(apiUrl(`/api/autosync/${rule.id}`), { method: 'DELETE' })
    if (res.ok) {
      await loadAll()
      window.dispatchEvent(new Event('central-shell-refresh'))
    }
  }

  const targetNameMap = new Map(targetSites.map((s) => [s.id, s.name]))

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">
            Auto-Sync & Logs de Automação
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ative regras de captura automática de WordPress com prazo determinado e destino múltiplo.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewRule}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-white text-xs font-semibold"
        >
          <Plus size={14} />
          <span>Nova Regra Auto-Sync</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-border">
        {[
          { id: 'rules', label: `Regras (${rules.length})` },
          { id: 'history', label: `Histórico Replicado (${syncedHistory.length})` },
          { id: 'logs', label: `Logs do Sistema (${logs.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === t.id
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 size={15} className="animate-spin text-primary" />
          <span>Carregando automações...</span>
        </div>
      ) : tab === 'rules' ? (
        <div className="space-y-3">
          {rules.length === 0 ? (
            <div className="bg-white rounded-lg border border-border p-8 text-center text-xs text-slate-500">
              Nenhuma regra de Auto-Sync cadastrada ainda. Clique em <strong>Nova Regra Auto-Sync</strong> para começar.
            </div>
          ) : (
            rules.map((rule) => (
            <div
              key={rule.id}
              className="bg-white rounded-lg border border-border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Repeat size={15} className={rule.enabled ? 'text-emerald-600' : 'text-slate-400'} />
                  <h3 className="text-sm font-bold text-ink">{rule.name}</h3>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      rule.enabled
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {rule.enabled ? 'Ativo' : 'Pausado'}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Origem: <strong>{rule.sourceSite.name}</strong> → Destinos:{' '}
                  <strong>
                    {rule.targetSiteIds.map((id) => targetNameMap.get(id) || id).join(', ') ||
                      'Nenhum'}
                  </strong>
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  A cada {rule.intervalMinutes} min · Modo:{' '}
                  {rule.defaultStatus === 'publish' ? 'Publicar' : 'Rascunho'}
                  {rule.expiresAt ? ` · Expira em ${formatBrDateTime(rule.expiresAt)}` : ''}
                  {rule.lastRunAt ? ` · Última execução: ${formatBrDateTime(rule.lastRunAt)}` : ''}
                </p>
                {rule.lastMessage && (
                  <p className="text-[11px] text-slate-600 bg-slate-50 border border-border rounded px-2.5 py-1 inline-block">
                    {rule.lastMessage}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleRule(rule)}
                  className={`px-3 py-1.5 rounded text-xs font-semibold border ${
                    rule.enabled
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {rule.enabled ? 'Pausar' : 'Ativar'}
                </button>

                <button
                  type="button"
                  disabled={runningRuleId === rule.id}
                  onClick={() => handleRunNow(rule)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-primary text-white text-xs font-semibold disabled:opacity-50"
                >
                  {runningRuleId === rule.id ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Play size={12} />
                  )}
                  <span>Executar agora</span>
                </button>

                <button
                  type="button"
                  onClick={() => openEditRule(rule)}
                  className="px-2.5 py-1.5 rounded border border-border text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Editar
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteRule(rule)}
                  className="p-1.5 rounded text-slate-400 hover:text-rose-600"
                  title="Excluir regra"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))
          )}
        </div>
      ) : tab === 'history' ? (
        <div className="bg-white rounded-lg border border-border divide-y divide-border">
          {syncedHistory.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhuma replicação automática registrada ainda.
            </div>
          ) : (
            syncedHistory.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">{item.sourceTitle}</p>
                  <p className="text-[11px] text-slate-500">
                    {item.sourceSiteName} → {item.targetSiteName} · Modo:{' '}
                    {item.mode === 'AUTO'
                      ? 'Auto-Sync'
                      : item.mode === 'BATCH'
                      ? 'Lote'
                      : 'Manual'}{' '}
                    · {formatBrDateTime(item.updatedAt)}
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
                      className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
                    >
                      <ExternalLink size={11} /> Ver
                    </a>
                  )}
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      item.status === 'SYNCED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {item.status === 'SYNCED' ? 'Replicada' : 'Falhou'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-border divide-y divide-border">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhum evento registrado ainda.
            </div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="p-3 flex items-start justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 mr-2">
                    {l.type === 'DISPATCH'
                      ? 'Envio'
                      : l.type === 'AUTO_SYNC'
                      ? 'Auto-Sync'
                      : l.type === 'BATCH'
                      ? 'Lote'
                      : l.type === 'SITE'
                      ? 'Portal'
                      : 'Sistema'}
                  </span>
                  <span className="text-ink">{l.message}</span>
                </div>
                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                  {formatBrDateTime(l.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Rule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRule}
            className="bg-white rounded-lg border border-border w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="text-sm font-bold text-ink">
                {editingRule ? 'Editar Regra Auto-Sync' : 'Nova Regra Auto-Sync'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X size={16} className="text-slate-400" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome da Regra *
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ex: BRN → Portais Parceiros"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                WordPress de Origem *
              </label>
              <select
                required
                value={formSourceId}
                onChange={(e) => setFormSourceId(e.target.value)}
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Portais de Destino (1 ou mais)
              </label>
              <div className="space-y-1.5 max-h-36 overflow-y-auto border border-border rounded p-2">
                {targetSites.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formTargetIds.includes(s.id)}
                      onChange={() =>
                        setFormTargetIds((prev) =>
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
                  Enviar como
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as any)}
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
                >
                  <option value="draft">Rascunho (seguro)</option>
                  <option value="publish">Publicar direto</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Duração do Auto-Sync
                </label>
                <select
                  value={formDuration}
                  onChange={(e) => setFormDuration(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
                >
                  {DURATION_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {formDuration === 'custom' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Executar até (Brasília)
                </label>
                <input
                  type="datetime-local"
                  value={formCustomUntil}
                  onChange={(e) => setFormCustomUntil(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Intervalo (min)
                </label>
                <input
                  type="number"
                  min={2}
                  max={1440}
                  value={formInterval}
                  onChange={(e) => setFormInterval(Number(e.target.value) || 15)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Janela de busca (horas)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={formLookback}
                  onChange={(e) => setFormLookback(Number(e.target.value) || 48)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={formImportCentral}
                  onChange={(e) => setFormImportCentral(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Registrar matéria também no histórico da Central</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={formEnabled}
                  onChange={(e) => setFormEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Ativar regra imediatamente</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 rounded border border-border text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingRule}
                className="px-4 py-1.5 rounded bg-primary text-white text-xs font-semibold"
              >
                {savingRule ? 'Salvando...' : 'Salvar Regra'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
