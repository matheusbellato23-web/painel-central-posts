'use client'

import { useState, useEffect } from 'react'
import {
  Globe,
  Plus,
  PlugZap,
  CheckCircle2,
  XCircle,
  Loader2,
  Edit,
  Trash2,
  Code2,
  Copy,
  Check,
  X,
  FolderKanban,
  Sliders,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { getSiteKindLabel, getSiteRoleLabel } from '@/lib/url-utils'

interface SiteRecord {
  id: string
  name: string
  slug: string
  baseUrl: string
  kind: 'WORDPRESS' | 'WEBCO_ADMIN' | 'INTERNAL_NEXT' | 'CUSTOM_WEBHOOK'
  role: 'TARGET' | 'SOURCE' | 'BOTH'
  active: boolean
  publishEnabled: boolean
  wpUsername: string
  hasWpAppPassword: boolean
  wpDefaultAuthorId: number | null
  wpAuthorDisplay: 'CONTENT_TOP' | 'CONTENT_BOTTOM' | 'WP_USER_ONLY'
  apiEndpoint: string
  hasApiKey: boolean
  hasCredentials?: boolean
  defaultStatus: 'draft' | 'publish'
  defaultDateMode: 'now' | 'original'
  rehostImages: boolean
  syncTags: boolean
  fallbackCategoryId: string
  alwaysIncludeFallback: boolean
  categoryMapping: Record<string, string>
  cachedCategories: Array<{ id: string; name: string; slug: string }>
  lastTestedAt: string | null
  lastTestOk: boolean | null
  lastTestMessage: string | null
}

interface PortalGroup {
  id: string
  name: string
  description: string | null
  siteIds: string[]
}

interface CentralCat {
  id: string
  name: string
  slug: string
}

export default function PortaisPage() {
  const [sites, setSites] = useState<SiteRecord[]>([])
  const [groups, setGroups] = useState<PortalGroup[]>([])
  const [centralCats, setCentralCats] = useState<CentralCat[]>([])
  const [loading, setLoading] = useState(true)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [togglingPublishId, setTogglingPublishId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)

  // Site Modal
  const [siteModalOpen, setSiteModalOpen] = useState(false)
  const [editingSite, setEditingSite] = useState<SiteRecord | null>(null)
  const [formName, setFormName] = useState('')
  const [formBaseUrl, setFormBaseUrl] = useState('')
  const [formKind, setFormKind] = useState<'WORDPRESS' | 'WEBCO_ADMIN' | 'INTERNAL_NEXT' | 'CUSTOM_WEBHOOK'>('WORDPRESS')
  const [formRole, setFormRole] = useState<'TARGET' | 'SOURCE' | 'BOTH'>('TARGET')
  const [formPublishEnabled, setFormPublishEnabled] = useState(true)
  const [formWpUser, setFormWpUser] = useState('')
  const [formWpPass, setFormWpPass] = useState('')
  const [formWpAuthorId, setFormWpAuthorId] = useState('')
  const [formWpAuthorDisplay, setFormWpAuthorDisplay] = useState<
    'CONTENT_TOP' | 'CONTENT_BOTTOM' | 'WP_USER_ONLY'
  >('CONTENT_TOP')
  const [formApiEndpoint, setFormApiEndpoint] = useState('/api/integrations/central-posts')
  const [formApiKey, setFormApiKey] = useState('')
  const [formDefaultStatus, setFormDefaultStatus] = useState<'draft' | 'publish'>('draft')
  const [formRehost, setFormRehost] = useState(true)
  const [formFallbackCat, setFormFallbackCat] = useState('')
  const [savingSite, setSavingSite] = useState(false)

  // Mapping Modal
  const [mappingSite, setMappingSite] = useState<SiteRecord | null>(null)
  const [mappingDraft, setMappingDraft] = useState<Record<string, string>>({})
  const [savingMapping, setSavingMapping] = useState(false)

  // Snippet Modal
  const [snippetModal, setSnippetModal] = useState<{
    siteName: string
    apiKey: string
    snippet: string
  } | null>(null)
  const [copiedSnippet, setCopiedSnippet] = useState(false)

  // Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [groupSiteIds, setGroupSiteIds] = useState<string[]>([])
  const [savingGroup, setSavingGroup] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [sitesRes, catsRes] = await Promise.all([
        fetch(apiUrl('/api/sites'), { cache: 'no-store' }),
        fetch(apiUrl('/api/categories'), { cache: 'no-store' }),
      ])
      if (sitesRes.ok) {
        const sd = await sitesRes.json()
        setSites(sd.sites || [])
        setGroups(sd.groups || [])
      }
      if (catsRes.ok) {
        const cd = await catsRes.json()
        setCentralCats(cd.categories || [])
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const openNewSite = () => {
    setEditingSite(null)
    setFormName('')
    setFormBaseUrl('')
    setFormKind('WORDPRESS')
    setFormRole('TARGET')
    setFormPublishEnabled(true)
    setFormWpUser('')
    setFormWpPass('')
    setFormWpAuthorId('')
    setFormWpAuthorDisplay('CONTENT_TOP')
    setFormApiEndpoint('/api/integrations/central-posts')
    setFormApiKey('')
    setFormDefaultStatus('draft')
    setFormRehost(true)
    setFormFallbackCat('')
    setSiteModalOpen(true)
  }

  const openEditSite = (site: SiteRecord) => {
    setEditingSite(site)
    setFormName(site.name)
    setFormBaseUrl(site.baseUrl)
    setFormKind(site.kind)
    setFormRole(site.role)
    setFormPublishEnabled(site.publishEnabled !== false)
    setFormWpUser(site.wpUsername || '')
    setFormWpPass('')
    setFormWpAuthorId(site.wpDefaultAuthorId ? String(site.wpDefaultAuthorId) : '')
    setFormWpAuthorDisplay(site.wpAuthorDisplay || 'CONTENT_TOP')
    setFormApiEndpoint(site.apiEndpoint || '/api/integrations/central-posts')
    setFormApiKey('')
    setFormDefaultStatus(site.defaultStatus)
    setFormRehost(site.rehostImages)
    setFormFallbackCat(site.fallbackCategoryId || '')
    setSiteModalOpen(true)
  }

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingSite(true)
    setFeedback(null)
    try {
      const payload: Record<string, any> = {
        name: formName,
        baseUrl: formBaseUrl,
        kind: formKind,
        role: formRole,
        publishEnabled: formRole === 'SOURCE' ? false : formPublishEnabled,
        wpUsername: formWpUser,
        wpDefaultAuthorId: formWpAuthorId ? Number(formWpAuthorId) : null,
        wpAuthorDisplay: formWpAuthorDisplay,
        apiEndpoint: formApiEndpoint,
        defaultStatus: formDefaultStatus,
        rehostImages: formRehost,
        fallbackCategoryId: formFallbackCat,
      }
      if (formWpPass.trim()) payload.wpAppPassword = formWpPass.trim()
      if (formApiKey.trim()) payload.apiKey = formApiKey.trim()

      const url = editingSite
        ? apiUrl(`/api/sites/${editingSite.id}`)
        : apiUrl('/api/sites')
      const res = await fetch(url, {
        method: editingSite ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar portal.')

      const savedSite = data.site
      const shouldAutoTest =
        savedSite?.id &&
        (savedSite.role === 'SOURCE' || savedSite.hasCredentials)

      if (shouldAutoTest) {
        try {
          const testRes = await fetch(apiUrl(`/api/sites/${savedSite.id}/test`), {
            method: 'POST',
          })
          const testData = await testRes.json()
          setFeedback({
            type: testData.ok ? 'ok' : 'err',
            msg: testData.ok
              ? `Portal "${savedSite.name}" salvo e conectado (${testData.message || 'OK'}).`
              : `Portal "${savedSite.name}" salvo, mas a conexão falhou: ${testData.message || 'verifique URL e credenciais.'}`,
          })
        } catch {
          setFeedback({
            type: 'ok',
            msg: `Portal "${savedSite.name}" salvo. Clique em Testar para validar a conexão.`,
          })
        }
      } else {
        setFeedback({
          type: savedSite?.role !== 'SOURCE' ? 'err' : 'ok',
          msg:
            savedSite?.role !== 'SOURCE'
              ? `Portal "${savedSite.name}" salvo, mas ainda falta informar usuário e Senha de Aplicativo/API para enviar matérias.`
              : `Portal "${savedSite.name}" salvo.`,
        })
      }

      setSiteModalOpen(false)
      await loadAll()
      window.dispatchEvent(new Event('central-shell-refresh'))
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err?.message || 'Erro ao salvar.' })
    } finally {
      setSavingSite(false)
    }
  }

  const handleTestSite = async (site: SiteRecord) => {
    setTestingId(site.id)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl(`/api/sites/${site.id}/test`), { method: 'POST' })
      const data = await res.json()
      setFeedback({
        type: data.ok ? 'ok' : 'err',
        msg: `${site.name}: ${data.message || (data.ok ? 'Conexão OK' : 'Falha')}`,
      })
      await loadAll()
    } catch {
      setFeedback({ type: 'err', msg: `Erro de rede ao testar ${site.name}.` })
    } finally {
      setTestingId(null)
    }
  }

  const handleTogglePublish = async (site: SiteRecord) => {
    const nextVal = site.publishEnabled === false
    setTogglingPublishId(site.id)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl(`/api/sites/${site.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publishEnabled: nextVal }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar portal.')
      setFeedback({
        type: 'ok',
        msg: nextVal
          ? `Publicação pelo painel ativada para "${site.name}".`
          : `Publicação pelo painel desativada para "${site.name}" — alertas ocultados.`,
      })
      await loadAll()
      window.dispatchEvent(new Event('central-shell-refresh'))
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err?.message || 'Erro ao atualizar portal.' })
    } finally {
      setTogglingPublishId(null)
    }
  }

  const handleDeleteSite = async (site: SiteRecord) => {
    if (!confirm(`Remover o portal "${site.name}"?`)) return
    const res = await fetch(apiUrl(`/api/sites/${site.id}`), { method: 'DELETE' })
    if (res.ok) {
      await loadAll()
      window.dispatchEvent(new Event('central-shell-refresh'))
    }
  }

  const handleOpenSnippet = async (site: SiteRecord) => {
    const res = await fetch(apiUrl(`/api/sites/${site.id}/snippet`), { cache: 'no-store' })
    if (res.ok) {
      const data = await res.json()
      setSnippetModal({
        siteName: site.name,
        apiKey: data.apiKey,
        snippet: data.snippet,
      })
      setCopiedSnippet(false)
    }
  }

  const handleSaveMapping = async () => {
    if (!mappingSite) return
    setSavingMapping(true)
    try {
      const res = await fetch(apiUrl(`/api/sites/${mappingSite.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoryMapping: mappingDraft }),
      })
      if (res.ok) {
        setMappingSite(null)
        setFeedback({ type: 'ok', msg: `Mapeamento de editorias salvo para ${mappingSite.name}.` })
        await loadAll()
      }
    } finally {
      setSavingMapping(false)
    }
  }

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!groupName.trim()) return
    setSavingGroup(true)
    try {
      const res = await fetch(apiUrl('/api/groups'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: groupName.trim(), siteIds: groupSiteIds }),
      })
      if (res.ok) {
        setGroupModalOpen(false)
        setGroupName('')
        setGroupSiteIds([])
        await loadAll()
      }
    } finally {
      setSavingGroup(false)
    }
  }

  const handleDeleteGroup = async (id: string) => {
    if (!confirm('Remover este grupo de portais?')) return
    const res = await fetch(apiUrl(`/api/groups/${id}`), { method: 'DELETE' })
    if (res.ok) loadAll()
  }

  const targetSites = sites.filter((s) => s.role === 'TARGET' || s.role === 'BOTH')

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Portais Conectados</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Gerencie portais WordPress externos e sites em código interno conectados à Central.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setGroupName('')
              setGroupSiteIds([])
              setGroupModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FolderKanban size={14} />
            <span>Novo Grupo</span>
          </button>

          <button
            type="button"
            onClick={openNewSite}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-white text-xs font-semibold"
          >
            <Plus size={14} />
            <span>Adicionar Portal</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 size={15} className="shrink-0" />
          ) : (
            <XCircle size={15} className="shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Portal Groups */}
      {groups.length > 0 && (
        <div className="bg-white rounded-lg border border-border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Grupos de Portais (Seleção Rápida no Editor)
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <div
                key={g.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-border bg-slate-50 text-xs"
              >
                <span className="font-semibold text-ink">{g.name}</span>
                <span className="text-[11px] text-slate-500">
                  ({g.siteIds.length} portal(is))
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteGroup(g.id)}
                  className="text-slate-400 hover:text-rose-600"
                  title="Excluir grupo"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sites Grid */}
      {loading ? (
        <div className="p-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 size={15} className="animate-spin text-primary" />
          <span>Carregando portais...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sites.map((site) => {
            const hasCreds =
              site.kind === 'WORDPRESS' || site.kind === 'WEBCO_ADMIN'
                ? (site.kind === 'WORDPRESS' && site.role === 'SOURCE') ||
                  (Boolean(site.wpUsername) && site.hasWpAppPassword)
                : site.hasApiKey

            return (
              <div
                key={site.id}
                className="bg-white rounded-lg border border-border p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-ink truncate">{site.name}</h3>
                      <a
                        href={site.baseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-slate-500 hover:text-primary truncate block"
                      >
                        {site.baseUrl}
                      </a>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                        site.kind === 'WORDPRESS'
                          ? 'bg-slate-100 text-slate-700 border-slate-200'
                          : 'bg-blue-50 text-primary border-blue-200'
                      }`}
                    >
                      {getSiteKindLabel(site.kind)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      {getSiteRoleLabel(site.role)}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {site.cachedCategories.length} categoria(s)
                    </span>
                    {site.kind === 'WORDPRESS' && site.role === 'SOURCE' ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                        Leitura pública (sem senha)
                      </span>
                    ) : site.publishEnabled === false ? (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-medium">
                        Não publica pelo painel
                      </span>
                    ) : !hasCreds ? (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                        Sem credenciais
                      </span>
                    ) : null}
                  </div>

                  {(site.role === 'TARGET' || site.role === 'BOTH') && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-[11px] font-medium text-slate-700">
                        Publicar por este portal
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={site.publishEnabled !== false}
                        disabled={togglingPublishId === site.id}
                        onClick={() => handleTogglePublish(site)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors disabled:opacity-50 ${
                          site.publishEnabled !== false
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            site.publishEnabled !== false ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span>{site.publishEnabled !== false ? 'Sim' : 'Não'}</span>
                      </button>
                    </div>
                  )}

                  {site.lastTestMessage && (
                    <p
                      className={`text-[11px] px-2.5 py-1.5 rounded border ${
                        site.lastTestOk
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50/70 border-rose-200 text-rose-800'
                      }`}
                    >
                      {site.lastTestMessage}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-border flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={testingId === site.id}
                    onClick={() => handleTestSite(site)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-white hover:bg-slate-50 text-[11px] font-semibold text-ink disabled:opacity-50"
                  >
                    {testingId === site.id ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <PlugZap size={12} />
                    )}
                    <span>Testar</span>
                  </button>

                  {(site.role === 'TARGET' || site.role === 'BOTH') && (
                    <button
                      type="button"
                      onClick={() => {
                        setMappingSite(site)
                        setMappingDraft(site.categoryMapping || {})
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700"
                    >
                      <Sliders size={12} />
                      <span>Editorias</span>
                    </button>
                  )}

                  {site.kind === 'INTERNAL_NEXT' && (
                    <button
                      type="button"
                      onClick={() => handleOpenSnippet(site)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[11px] font-semibold text-primary"
                    >
                      <Code2 size={12} />
                      <span>Conector</span>
                    </button>
                  )}

                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditSite(site)}
                      className="p-1.5 rounded text-slate-500 hover:text-primary hover:bg-slate-100"
                      title="Editar portal"
                    >
                      <Edit size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSite(site)}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Remover portal"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add/Edit Site Modal */}
      {siteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSite}
            autoComplete="off"
            className="bg-white rounded-lg border border-border w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="text-sm font-bold text-ink">
                {editingSite ? `Editar: ${editingSite.name}` : 'Novo Portal'}
              </h3>
              <button type="button" onClick={() => setSiteModalOpen(false)}>
                <X size={16} className="text-slate-400" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome do Portal *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ex: Portal Guarulhos Hoje"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  URL Base *
                </label>
                <input
                  type="text"
                  required
                  value={formBaseUrl}
                  onChange={(e) => setFormBaseUrl(e.target.value)}
                  placeholder="https://www.seusite.com.br"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tecnologia
                </label>
                <select
                  value={formKind}
                  onChange={(e) => setFormKind(e.target.value as any)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="WORDPRESS">WordPress (REST API v2)</option>
                  <option value="WEBCO_ADMIN">Código Interno — Login Admin (ex.: Lavras Notícias)</option>
                  <option value="INTERNAL_NEXT">Código Interno — API Key (/api/integrations)</option>
                  <option value="CUSTOM_WEBHOOK">Webhook / API Customizada</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Função na Central
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as any)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="TARGET">Destino (recebe matérias)</option>
                  <option value="SOURCE">Origem (fornece matérias na varredura)</option>
                  <option value="BOTH">Origem e Destino</option>
                </select>
              </div>
            </div>

            {formKind === 'WORDPRESS' || formKind === 'WEBCO_ADMIN' ? (
              <div className="p-3 rounded bg-slate-50 border border-border space-y-3">
                <p className="text-[11px] font-semibold text-slate-700">
                  {formKind === 'WEBCO_ADMIN'
                    ? 'Acesso Administrativo do Portal Interno (usa as rotas /api/admin/login e /api/admin/posts já existentes no site)'
                    : formRole === 'SOURCE'
                    ? 'Origem WordPress (leitura pública via REST API — não exige usuário nem senha)'
                    : 'Credenciais WordPress (Application Password)'}
                </p>
                {(formKind === 'WEBCO_ADMIN' || formRole !== 'SOURCE') && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      {formKind === 'WEBCO_ADMIN' ? 'E-mail do Admin no Portal' : 'Usuário WP (para destino)'}
                    </label>
                    <input
                      type="text"
                      name="portal_wp_user"
                      autoComplete="off"
                      value={formWpUser}
                      onChange={(e) => setFormWpUser(e.target.value)}
                      placeholder={formKind === 'WEBCO_ADMIN' ? 'shirlei@lavrasnoticias.com' : 'admin'}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      {formKind === 'WEBCO_ADMIN' ? 'Senha do Admin' : 'Senha de Aplicativo'}{' '}
                      {editingSite?.hasWpAppPassword ? '(já salva — digite p/ trocar)' : ''}
                    </label>
                    <input
                      type="password"
                      name="portal_wp_app_pass"
                      autoComplete="new-password"
                      value={formWpPass}
                      onChange={(e) => setFormWpPass(e.target.value)}
                      placeholder={formKind === 'WEBCO_ADMIN' ? '••••••••' : 'xxxx xxxx xxxx xxxx'}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    {formKind === 'WORDPRESS' && (
                      <p className="text-[10px] text-slate-500 mt-1">
                        Não é a senha comum do login. Gere em <strong>Usuários → Perfil → Senhas de Aplicativo</strong> no WP-Admin.
                      </p>
                    )}
                  </div>
                </div>
                )}
                {formKind === 'WORDPRESS' && (formRole === 'SOURCE' || formRole === 'BOTH') && (
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      ID do Autor Padrão na Varredura (opcional)
                    </label>
                    <input
                      type="number"
                      value={formWpAuthorId}
                      onChange={(e) => setFormWpAuthorId(e.target.value)}
                      placeholder="Ex: 959"
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}
                {formKind === 'WORDPRESS' && formRole !== 'SOURCE' && (
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Exibição do autor variável no WordPress
                    </label>
                    <select
                      value={formWpAuthorDisplay}
                      onChange={(e) => setFormWpAuthorDisplay(e.target.value as any)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="CONTENT_TOP">
                        Usar usuário WP se existir; senão mostrar &quot;Por [Autor]&quot; no topo do texto
                      </option>
                      <option value="CONTENT_BOTTOM">
                        Usar usuário WP se existir; senão mostrar &quot;Por [Autor]&quot; no rodapé do texto
                      </option>
                      <option value="WP_USER_ONLY">
                        Somente usuário WP cadastrado (não inserir assinatura no texto)
                      </option>
                    </select>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded bg-slate-50 border border-border space-y-3">
                <p className="text-[11px] font-semibold text-slate-700">
                  Integração Código Interno / Webhook
                </p>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Rota do Endpoint
                  </label>
                  <input
                    type="text"
                    value={formApiEndpoint}
                    onChange={(e) => setFormApiEndpoint(e.target.value)}
                    placeholder="/api/integrations/central-posts"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    API Key (X-API-Key){' '}
                    {editingSite?.hasApiKey
                      ? '(já configurada — digite p/ alterar)'
                      : '(deixe vazio para gerar automaticamente)'}
                  </label>
                  <input
                    type="text"
                    value={formApiKey}
                    onChange={(e) => setFormApiKey(e.target.value)}
                    placeholder="webco_..."
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status Padrão ao Receber
                </label>
                <select
                  value={formDefaultStatus}
                  onChange={(e) => setFormDefaultStatus(e.target.value as any)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="draft">Rascunho (mais seguro)</option>
                  <option value="publish">Publicar direto</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Categoria Fallback (ID ou slug)
                </label>
                <input
                  type="text"
                  name="portal_fallback_category"
                  autoComplete="off"
                  value={formFallbackCat}
                  onChange={(e) => setFormFallbackCat(e.target.value)}
                  placeholder="1 ou todas-as-noticias"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            {formRole !== 'SOURCE' && (
              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer p-2.5 rounded bg-slate-50 border border-border">
                <input
                  type="checkbox"
                  checked={formPublishEnabled}
                  onChange={(e) => setFormPublishEnabled(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <div>
                  <span className="font-semibold text-ink block">
                    Publicar por este portal pelo painel
                  </span>
                  <span className="text-[11px] text-slate-500 block mt-0.5">
                    Se desmarcado, não aparece nos destinos nem exibe alertas de credenciais pendentes.
                  </span>
                </div>
              </label>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={formRehost}
                onChange={(e) => setFormRehost(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Re-hospedar imagens dentro deste portal (recomendado)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setSiteModalOpen(false)}
                className="px-3 py-1.5 rounded border border-border text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingSite}
                className="px-4 py-1.5 rounded bg-primary hover:bg-primary-dark text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingSite ? 'Salvando...' : 'Salvar Portal'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Category Mapping Modal */}
      {mappingSite && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-border w-full max-w-lg max-h-[85vh] flex flex-col p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Mapeamento de Editorias — {mappingSite.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Vincule as editorias da Central às categorias reais deste portal.
                </p>
              </div>
              <button type="button" onClick={() => setMappingSite(null)}>
                <X size={16} className="text-slate-400" />
              </button>
            </div>

            {mappingSite.cachedCategories.length === 0 ? (
              <div className="p-4 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Nenhuma categoria em cache ainda. Clique em <strong>Testar</strong> no card deste portal para carregar as categorias reais dele.
              </div>
            ) : (
              <div className="overflow-y-auto space-y-2 pr-1">
                {centralCats.map((cc) => (
                  <div
                    key={cc.id}
                    className="grid grid-cols-2 gap-3 items-center text-xs py-1.5 border-b border-slate-100"
                  >
                    <span className="font-medium text-ink">{cc.name}</span>
                    <select
                      value={mappingDraft[cc.slug] || ''}
                      onChange={(e) =>
                        setMappingDraft((prev) => ({
                          ...prev,
                          [cc.slug]: e.target.value,
                        }))
                      }
                      className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="">Automático (por slug/nome)</option>
                      {mappingSite.cachedCategories.map((tc) => (
                        <option key={tc.id} value={tc.id}>
                          {tc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setMappingSite(null)}
                className="px-3 py-1.5 rounded border border-border text-xs font-medium"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={savingMapping}
                onClick={handleSaveMapping}
                className="px-4 py-1.5 rounded bg-primary text-white text-xs font-semibold"
              >
                {savingMapping ? 'Salvando...' : 'Salvar Mapeamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Internal Connector Snippet Modal */}
      {snippetModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-border w-full max-w-2xl max-h-[88vh] flex flex-col p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Kit Conector — {snippetModal.siteName}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Cole estas duas rotas no projeto Next.js/Prisma (padrão Lavras Notícias) para receber matérias e imagens diretamente.
                </p>
              </div>
              <button type="button" onClick={() => setSnippetModal(null)}>
                <X size={16} className="text-slate-400" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-border rounded px-3 py-2 text-xs">
              <div>
                <span className="text-slate-500">CENTRAL_POSTS_API_KEY: </span>
                <code className="font-mono font-semibold text-ink">{snippetModal.apiKey}</code>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(snippetModal.snippet)
                  setCopiedSnippet(true)
                  setTimeout(() => setCopiedSnippet(false), 2000)
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-ink text-white text-[11px] font-semibold"
              >
                {copiedSnippet ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedSnippet ? 'Copiado' : 'Copiar código'}</span>
              </button>
            </div>

            <pre className="flex-1 overflow-auto bg-slate-900 text-slate-100 p-4 rounded text-[11px] font-mono leading-relaxed">
              {snippetModal.snippet}
            </pre>
          </div>
        </div>
      )}

      {/* Group Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="bg-white rounded-lg border border-border w-full max-w-md p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-bold text-ink">Novo Grupo de Portais</h3>
              <button type="button" onClick={() => setGroupModalOpen(false)}>
                <X size={16} className="text-slate-400" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome do Grupo *
              </label>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Ex: Portais Guarulhos"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Portais do grupo
              </label>
              <div className="space-y-1.5 max-h-44 overflow-y-auto border border-border rounded p-2">
                {targetSites.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groupSiteIds.includes(s.id)}
                      onChange={() =>
                        setGroupSiteIds((prev) =>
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

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="px-3 py-1.5 rounded border border-border text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingGroup}
                className="px-4 py-1.5 rounded bg-primary text-white text-xs font-semibold"
              >
                {savingGroup ? 'Criando...' : 'Criar Grupo'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
