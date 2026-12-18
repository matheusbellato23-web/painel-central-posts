'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import RichTextEditor from '@/components/RichTextEditor'
import { apiUrl } from '@/lib/base-path'
import {
  formatBrDateTime,
  fromBrazilDateTimeLocal,
  toBrazilDateTimeLocal,
} from '@/lib/date'
import { formatArticleHtml, slugify } from '@/lib/formatArticleHtml'
import { getSiteKindLabel, buildWpAdminEditUrl } from '@/lib/url-utils'
import {
  ArrowLeft,
  Save,
  Send,
  Eye,
  Clock,
  CalendarClock,
  FileEdit,
  Upload,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Globe,
  SlidersHorizontal,
  RefreshCw,
  Cloud,
  CloudOff,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
  User as UserIcon,
} from 'lucide-react'

const RECENT_AUTHORS_KEY = 'central_posts_recent_authors'

interface SiteTargetOption {
  id: string
  name: string
  slug: string
  baseUrl: string
  kind: string
  role: string
  active: boolean
  publishEnabled?: boolean
  defaultStatus: string
  hasWpAppPassword: boolean
  hasApiKey: boolean
  wpUsername: string
  cachedCategories: Array<{ id: string; name: string; slug: string }>
}

interface PortalGroupOption {
  id: string
  name: string
  siteIds: string[]
}

interface CentralCategoryOption {
  id: string
  name: string
  slug: string
}

interface ExistingDispatchInfo {
  id: string
  siteId: string
  targetStatus: string
  targetCategoryIdsJson: string
  featuredOnTarget: boolean
  scheduledFor: string | null
  state: string
  remotePostId: string | null
  remoteUrl: string | null
  errorMessage: string | null
  lastDispatchedAt: string | null
  site?: { id: string; name: string; kind: string; baseUrl: string }
}

interface PostEditorFormProps {
  initialData?: {
    id?: string
    title?: string
    slug?: string
    excerpt?: string | null
    contentHtml?: string
    coverImage?: string | null
    authorName?: string
    categories?: string[]
    tags?: string[]
    featured?: boolean
    status?: string
    publishedAt?: string
    dispatches?: ExistingDispatchInfo[]
  }
  isEditing?: boolean
}

type PublishMode = 'now' | 'schedule' | 'draft'

interface SiteOverrideState {
  selected: boolean
  targetStatus: 'default' | 'publish' | 'draft'
  targetCategoryIds: string[]
  featuredOnTarget: boolean
  expanded: boolean
}

function getNextFullHourBrLocal(): string {
  const nextHourMs = Math.ceil((Date.now() + 30 * 60 * 1000) / 3600000) * 3600000
  return toBrazilDateTimeLocal(new Date(nextHourMs))
}

function getPlusHoursBrLocal(hours: number): string {
  return toBrazilDateTimeLocal(new Date(Date.now() + hours * 3600000))
}

function getBrazilPresetDateTime(daysAhead: number, hour: number): string {
  const todayBr = toBrazilDateTimeLocal(new Date()).slice(0, 10)
  const midDay = new Date(`${todayBr}T12:00:00-03:00`)
  midDay.setUTCDate(midDay.getUTCDate() + daysAhead)
  const targetDayBr = toBrazilDateTimeLocal(midDay).slice(0, 10)
  return `${targetDayBr}T${String(hour).padStart(2, '0')}:00`
}

export default function PostEditorForm({
  initialData = {},
  isEditing = false,
}: PostEditorFormProps) {
  const router = useRouter()

  const [postId, setPostId] = useState<string | null>(initialData.id || null)
  const [title, setTitle] = useState(initialData.title || '')
  const [slug, setSlug] = useState(initialData.slug || '')
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(initialData.slug))
  const [excerpt, setExcerpt] = useState(initialData.excerpt || '')
  const [contentHtml, setContentHtml] = useState(initialData.contentHtml || '')
  const [coverImage, setCoverImage] = useState(initialData.coverImage || '')
  const [authorName, setAuthorName] = useState(initialData.authorName || 'Redação')
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    initialData.categories && initialData.categories.length > 0
      ? initialData.categories
      : ['todas-as-noticias']
  )
  const [tagsInput, setTagsInput] = useState((initialData.tags || []).join(', '))
  const [featured, setFeatured] = useState(Boolean(initialData.featured))
  const [publishMode, setPublishMode] = useState<PublishMode>(() => {
    if (isEditing && initialData.status === 'DRAFT') return 'draft'
    if (
      initialData.status === 'SCHEDULED' ||
      (initialData.publishedAt && new Date(initialData.publishedAt).getTime() > Date.now())
    ) {
      return 'schedule'
    }
    return isEditing ? 'now' : 'now'
  })
  const [publishedAt, setPublishedAt] = useState(
    initialData.publishedAt ? toBrazilDateTimeLocal(initialData.publishedAt) : ''
  )
  const [minScheduleDateTime, setMinScheduleDateTime] = useState('')

  // Metadata lists
  const [centralCategories, setCentralCategories] = useState<CentralCategoryOption[]>([])
  const [targetSites, setTargetSites] = useState<SiteTargetOption[]>([])
  const [groups, setGroups] = useState<PortalGroupOption[]>([])
  const [siteOverrides, setSiteOverrides] = useState<Record<string, SiteOverrideState>>({})
  const [dispatches, setDispatches] = useState<ExistingDispatchInfo[]>(
    initialData.dispatches || []
  )

  // UI state
  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit')
  const [uploadingCover, setUploadingCover] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dispatchingSiteId, setDispatchingSiteId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [isOnline, setIsOnline] = useState(true)
  const [localBackupTime, setLocalBackupTime] = useState<string | null>(null)
  const [recoveredDraft, setRecoveredDraft] = useState<{
    title: string
    slug: string
    excerpt: string
    authorName?: string
    contentHtml: string
    coverImage: string
    categories?: string[]
    tagsInput?: string
    featured?: boolean
    publishMode?: PublishMode
    publishedAt?: string
    serverDraftId?: string | null
    savedAt: string
  } | null>(null)
  const [authorPresets, setAuthorPresets] = useState<string[]>(['Redação'])

  const storageKey = `central_post_draft_${initialData.id || 'new'}`
  const isMountedRef = useRef(false)
  const isSubmittingRef = useRef(false)

  // Server auto-save (rascunho) + aviso de alterações não salvas
  const [autoSaveStatus, setAutoSaveStatus] = useState<
    'idle' | 'saving' | 'saved_server' | 'error'
  >('idle')
  const [lastServerSavedAt, setLastServerSavedAt] = useState<string | null>(null)
  const postIdRef = useRef<string | null>(initialData.id || null)
  const serverStatusRef = useRef<string | null>(initialData.status || null)
  const autoSavePromiseRef = useRef<Promise<void> | null>(null)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastServerSnapshotRef = useRef<string>('')
  const baselineSnapshotRef = useRef<string>('')
  const mountedAtRef = useRef<number>(Date.now())
  const isDirtyRef = useRef(false)

  useEffect(() => {
    const nowLocal = toBrazilDateTimeLocal(new Date())
    setMinScheduleDateTime(nowLocal)
    if (!initialData.publishedAt) {
      setPublishedAt((prev) => prev || nowLocal)
    }
  }, [initialData.publishedAt])

  // Load central categories, target sites, portal groups, and recent author suggestions
  useEffect(() => {
    Promise.all([
      fetch(apiUrl('/api/categories'), { cache: 'no-store' }).then((r) => r.json()),
      fetch(apiUrl('/api/sites'), { cache: 'no-store' }).then((r) => r.json()),
      fetch(apiUrl('/api/auth/me'), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([catData, siteData, meData]) => {
        if (Array.isArray(catData.categories)) setCentralCategories(catData.categories)
        const allSites: SiteTargetOption[] = Array.isArray(siteData.sites) ? siteData.sites : []
        const targets = allSites.filter(
          (s) =>
            s.active &&
            s.publishEnabled !== false &&
            (s.role === 'TARGET' || s.role === 'BOTH')
        )
        setTargetSites(targets)
        if (Array.isArray(siteData.groups)) setGroups(siteData.groups)

        let recent: string[] = []
        try {
          const rawRecent = localStorage.getItem(RECENT_AUTHORS_KEY)
          const parsedRecent = rawRecent ? JSON.parse(rawRecent) : []
          if (Array.isArray(parsedRecent)) {
            recent = parsedRecent.map(String).filter((s) => s.trim().length > 0)
          }
        } catch {}

        const combined = Array.from(
          new Set(
            [
              'Redação',
              meData?.user?.name ? String(meData.user.name).trim() : '',
              ...recent,
            ].filter(Boolean)
          )
        ).slice(0, 6)
        if (combined.length > 0) setAuthorPresets(combined)

        const initialOverrides: Record<string, SiteOverrideState> = {}
        const existingMap = new Map((initialData.dispatches || []).map((d) => [d.siteId, d]))

        for (const site of targets) {
          const ex = existingMap.get(site.id)
          let parsedCats: string[] = []
          try {
            parsedCats = ex?.targetCategoryIdsJson ? JSON.parse(ex.targetCategoryIdsJson) : []
          } catch {}
          initialOverrides[site.id] = {
            selected: Boolean(ex),
            targetStatus: ex
              ? ex.targetStatus === 'draft'
                ? 'draft'
                : 'publish'
              : 'default',
            targetCategoryIds: parsedCats,
            featuredOnTarget: Boolean(ex?.featuredOnTarget),
            expanded: false,
          }
        }
        setSiteOverrides(initialOverrides)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    setIsOnline(navigator.onLine)
    const on = () => setIsOnline(true)
    const off = () => setIsOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  // Check recoverable local draft
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) return
      const parsed = JSON.parse(raw)
      const hasContent =
        Boolean(parsed.title?.trim()) ||
        Boolean(parsed.contentHtml?.replace(/<[^>]+>/g, '').trim())
      if (!hasContent) return
      const differs =
        !isEditing ||
        parsed.title !== (initialData.title || '') ||
        parsed.contentHtml !== (initialData.contentHtml || '') ||
        (parsed.excerpt || '') !== (initialData.excerpt || '')
      if (differs) setRecoveredDraft(parsed)
    } catch {}
  }, [storageKey, isEditing, initialData.title, initialData.contentHtml])

  // Auto-save local backup
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true
      return
    }
    if (isSubmittingRef.current) return
    if (!title.trim() && !contentHtml.replace(/<[^>]+>/g, '').trim()) return

    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          title,
          slug,
          excerpt,
          authorName,
          contentHtml,
          coverImage,
          categories: selectedCategories,
          tagsInput,
          featured,
          publishMode,
          publishedAt,
          serverDraftId: postIdRef.current,
          savedAt: new Date().toISOString(),
        })
      )
      setLocalBackupTime(
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      )
    } catch {}
  }, [
    title,
    slug,
    excerpt,
    authorName,
    contentHtml,
    coverImage,
    selectedCategories,
    tagsInput,
    featured,
    publishMode,
    publishedAt,
    storageKey,
  ])

  const buildDraftSnapshot = useCallback(
    () =>
      JSON.stringify({
        title: title.trim(),
        slug: slug.trim(),
        excerpt: excerpt.trim(),
        contentHtml,
        coverImage: coverImage.trim(),
        authorName: authorName.trim(),
        selectedCategories,
        tagsInput,
        featured,
      }),
    [title, slug, excerpt, contentHtml, coverImage, authorName, selectedCategories, tagsInput, featured]
  )

  const runServerAutoSave = useCallback(async () => {
    if (isSubmittingRef.current || autoSavePromiseRef.current) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    // Só salva automaticamente matérias novas ou rascunhos — nunca rebaixa publicadas/agendadas
    if (serverStatusRef.current && serverStatusRef.current !== 'DRAFT') return

    const plain = contentHtml.replace(/<[^>]+>/g, '').trim()
    const hasMedia = /<(img|video|iframe)\b/i.test(contentHtml)
    if (title.trim().length < 3 || (!plain && !hasMedia)) return

    const snapshot = buildDraftSnapshot()
    if (snapshot === lastServerSnapshotRef.current) return

    const run = async () => {
      setAutoSaveStatus('saving')
      try {
        const tags = tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
        const targetId = postIdRef.current
        const baseBody = {
          title: title.trim(),
          slug: slug.trim() || slugify(title),
          excerpt: excerpt.trim() || null,
          contentHtml,
          coverImage: coverImage.trim() || null,
          authorName: authorName.trim() || 'Redação',
          categories: selectedCategories,
          tags,
          featured,
          scheduleMode: 'draft',
          publishedAt,
        }
        const url = targetId ? apiUrl(`/api/posts/${targetId}`) : apiUrl('/api/posts')
        const method = targetId ? 'PUT' : 'POST'

        let res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(baseBody),
        })

        if (res.status === 409 && !targetId) {
          const uniqueSlug = `${baseBody.slug || 'rascunho'}-${Date.now().toString().slice(-4)}`
          res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...baseBody, slug: uniqueSlug }),
          })
          if (res.ok) {
            setSlug(uniqueSlug)
            setSlugManuallyEdited(true)
          }
        }

        if (!res.ok) {
          setAutoSaveStatus('error')
          return
        }

        const data = await res.json()
        const saved = data?.post
        if (saved?.id) {
          if (!postIdRef.current) {
            postIdRef.current = saved.id
            setPostId(saved.id)
            if (typeof window !== 'undefined') {
              window.history.replaceState(null, '', apiUrl(`/posts/${saved.id}`))
            }
          }
          serverStatusRef.current = saved.status || 'DRAFT'
        }
        lastServerSnapshotRef.current = snapshot
        baselineSnapshotRef.current = snapshot
        isDirtyRef.current = false
        setAutoSaveStatus('saved_server')
        setLastServerSavedAt(
          new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        )
      } catch {
        setAutoSaveStatus('error')
      }
    }

    const promise = run().finally(() => {
      autoSavePromiseRef.current = null
    })
    autoSavePromiseRef.current = promise
    await promise
  }, [
    buildDraftSnapshot,
    contentHtml,
    title,
    slug,
    excerpt,
    coverImage,
    authorName,
    selectedCategories,
    tagsInput,
    featured,
    publishedAt,
  ])

  // Marca alterações e agenda o auto-salvamento (4s após parar de digitar)
  useEffect(() => {
    const snapshot = buildDraftSnapshot()
    // Primeiros instantes: o editor normaliza o HTML — usar como linha de base
    if (Date.now() - mountedAtRef.current < 1500) {
      baselineSnapshotRef.current = snapshot
      if (!lastServerSnapshotRef.current && postIdRef.current) {
        lastServerSnapshotRef.current = snapshot
      }
      return
    }
    if (snapshot === baselineSnapshotRef.current) return
    isDirtyRef.current = true

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    autoSaveTimerRef.current = setTimeout(() => {
      runServerAutoSave()
    }, 4000)
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    }
  }, [buildDraftSnapshot, runServerAutoSave])

  // Reenvia o rascunho assim que a internet voltar
  useEffect(() => {
    if (isOnline && isDirtyRef.current) {
      runServerAutoSave()
    }
  }, [isOnline, runServerAutoSave])

  // Avisa antes de fechar/recarregar a aba com alterações não salvas
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirtyRef.current || isSubmittingRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  const handleTitleChange = (val: string) => {
    setTitle(val)
    if (!isEditing && !postId && !slugManuallyEdited) {
      setSlug(slugify(val))
    }
  }

  const toggleCategory = (slugVal: string) => {
    setSelectedCategories((prev) =>
      prev.includes(slugVal) ? prev.filter((c) => c !== slugVal) : [...prev, slugVal]
    )
  }

  const toggleSiteSelected = (siteId: string) => {
    setSiteOverrides((prev) => ({
      ...prev,
      [siteId]: {
        ...(prev[siteId] || {
          targetStatus: 'default',
          targetCategoryIds: [],
          featuredOnTarget: false,
          expanded: false,
        }),
        selected: !(prev[siteId]?.selected),
      },
    }))
  }

  const applyPortalGroup = (siteIds: string[]) => {
    setSiteOverrides((prev) => {
      const next = { ...prev }
      for (const site of targetSites) {
        next[site.id] = {
          ...(next[site.id] || {
            targetStatus: 'default',
            targetCategoryIds: [],
            featuredOnTarget: false,
            expanded: false,
          }),
          selected: siteIds.includes(site.id),
        }
      }
      return next
    })
  }

  const updateSiteOverride = (siteId: string, patch: Partial<SiteOverrideState>) => {
    setSiteOverrides((prev) => ({
      ...prev,
      [siteId]: {
        ...(prev[siteId] || {
          selected: true,
          targetStatus: 'default',
          targetCategoryIds: [],
          featuredOnTarget: false,
          expanded: true,
        }),
        ...patch,
      },
    }))
  }

  const handleCoverUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadingCover(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch(apiUrl('/api/upload'), { method: 'POST', body: fd })
      const data = await res.json()
      if (res.ok && data.url) {
        setCoverImage(data.url)
      } else {
        setError(data.error || 'Erro ao enviar foto de capa.')
      }
    } catch {
      setError('Erro de conexão ao enviar foto de capa.')
    } finally {
      setUploadingCover(false)
    }
  }

  const handleSelectPublishMode = (mode: PublishMode) => {
    setPublishMode(mode)
    setError('')
    const nowLocal = toBrazilDateTimeLocal(new Date())
    if (mode === 'schedule') {
      const parsed = fromBrazilDateTimeLocal(publishedAt)
      if (!parsed || parsed.getTime() <= Date.now()) {
        setPublishedAt(getNextFullHourBrLocal())
      }
    } else if (mode === 'now') {
      const parsed = fromBrazilDateTimeLocal(publishedAt)
      if (parsed && parsed.getTime() > Date.now()) {
        setPublishedAt(nowLocal)
      }
    }
  }

  const selectedTargetsPayload = useCallback(
    (forceDraftAll = false) => {
      return targetSites
        .filter((s) => siteOverrides[s.id]?.selected)
        .map((s) => {
          const ov = siteOverrides[s.id]
          let statusVal: 'publish' | 'draft' = 'publish'
          if (forceDraftAll) {
            statusVal = 'draft'
          } else if (ov.targetStatus === 'draft') {
            statusVal = 'draft'
          } else if (ov.targetStatus === 'publish') {
            statusVal = 'publish'
          } else {
            statusVal = publishMode === 'draft' ? 'draft' : 'publish'
          }

          return {
            siteId: s.id,
            targetStatus: statusVal,
            targetCategoryIds: ov.targetCategoryIds,
            featuredOnTarget: ov.featuredOnTarget || featured,
            scheduledFor: publishedAt || undefined,
          }
        })
    },
    [targetSites, siteOverrides, publishMode, featured, publishedAt]
  )

  const savePost = async (options: { mode: PublishMode; dispatchNow: boolean }) => {
    setError('')
    setSuccess('')

    if (!title.trim()) {
      setError('Informe o título da matéria.')
      return
    }

    const plainText = contentHtml.replace(/<[^>]+>/g, '').trim()
    const hasMedia = /<(img|video|iframe)\b/i.test(contentHtml)
    if (options.mode !== 'draft' && !plainText && !hasMedia) {
      setError('Escreva o conteúdo da matéria antes de publicar.')
      return
    }

    let effectivePublishedAt = publishedAt
    if (options.mode === 'schedule') {
      const d = fromBrazilDateTimeLocal(publishedAt)
      if (!d || d.getTime() <= Date.now()) {
        setError('Escolha uma data e hora futura (Horário de Brasília) para agendar.')
        return
      }
    } else if (options.mode === 'now') {
      const d = fromBrazilDateTimeLocal(publishedAt)
      if (d && d.getTime() > Date.now()) {
        effectivePublishedAt = toBrazilDateTimeLocal(new Date())
        setPublishedAt(effectivePublishedAt)
      }
    }

    const dispatchTargets = selectedTargetsPayload(options.mode === 'draft')
    if (options.dispatchNow && dispatchTargets.length === 0) {
      setError('Marque pelo menos um portal de destino na barra lateral antes de enviar.')
      return
    }

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = null
    }

    setSaving(true)
    isSubmittingRef.current = true
    try {
      // Evita race condition com o rascunho automático em andamento
      if (autoSavePromiseRef.current) {
        await autoSavePromiseRef.current
      }

      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)

      const targetId = postIdRef.current || postId
      const url = targetId ? apiUrl(`/api/posts/${targetId}`) : apiUrl('/api/posts')
      const method = targetId ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          slug: slug.trim() || slugify(title),
          excerpt: excerpt.trim() || null,
          contentHtml,
          coverImage: coverImage.trim() || null,
          authorName: authorName.trim() || 'Redação',
          categories: selectedCategories,
          tags,
          featured,
          scheduleMode: options.mode,
          publishedAt: effectivePublishedAt,
          dispatchTargets,
          dispatchNow: options.dispatchNow,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao salvar matéria.')
      }

      try {
        localStorage.removeItem(storageKey)
        localStorage.removeItem('central_post_draft_new')
        const usedAuthor = authorName.trim()
        if (usedAuthor) {
          const prevRaw = localStorage.getItem(RECENT_AUTHORS_KEY)
          const prevList = prevRaw ? JSON.parse(prevRaw) : []
          const nextRecent = [
            usedAuthor,
            ...(Array.isArray(prevList) ? prevList.map(String) : []).filter(
              (a) => a.toLowerCase() !== usedAuthor.toLowerCase()
            ),
          ].slice(0, 6)
          localStorage.setItem(RECENT_AUTHORS_KEY, JSON.stringify(nextRecent))
          setAuthorPresets((cur) =>
            Array.from(new Set(['Redação', usedAuthor, ...cur])).slice(0, 6)
          )
        }
      } catch {}

      const savedPost = data.post
      if (savedPost?.id) {
        postIdRef.current = savedPost.id
        serverStatusRef.current =
          savedPost.status ||
          (options.mode === 'draft'
            ? 'DRAFT'
            : options.mode === 'schedule'
            ? 'SCHEDULED'
            : 'PUBLISHED')
        setPostId(savedPost.id)
        if (Array.isArray(savedPost.dispatches)) {
          setDispatches(savedPost.dispatches)
        }
        if (!isEditing && typeof window !== 'undefined') {
          window.history.replaceState(null, '', apiUrl(`/posts/${savedPost.id}`))
        }
      }

      const cleanSnap = buildDraftSnapshot()
      lastServerSnapshotRef.current = cleanSnap
      baselineSnapshotRef.current = cleanSnap
      isDirtyRef.current = false
      setAutoSaveStatus('saved_server')
      setLastServerSavedAt(
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      )

      if (options.dispatchNow) {
        const results = Array.isArray(data.dispatchResults) ? data.dispatchResults : []
        const okResults = results.filter((r: any) => r.state !== 'FAILED')
        const failResults = results.filter((r: any) => r.state === 'FAILED')
        if (failResults.length > 0) {
          const failSummary = failResults
            .map((r: any) => {
              const sName =
                r.site?.name ||
                targetSites.find((s) => s.id === r.siteId)?.name ||
                'Portal'
              return `${sName}: ${r.errorMessage || 'falha no envio'}`
            })
            .join(' | ')
          setError(
            okResults.length > 0
              ? `Salva e enviada para ${okResults.length} portal(is), mas falhou em ${failResults.length}: ${failSummary}`
              : `Falha ao enviar para ${failResults.length} portal(is): ${failSummary}`
          )
        } else {
          setSuccess(`Matéria salva e enviada para ${okResults.length} portal(is) com sucesso.`)
        }
      } else {
        setSuccess(
          options.mode === 'draft'
            ? 'Rascunho salvo na Central.'
            : 'Matéria salva na Central.'
        )
      }
      window.dispatchEvent(new Event('central-shell-refresh'))
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar matéria.')
    } finally {
      setSaving(false)
      isSubmittingRef.current = false
    }
  }

  const handleRetrySite = async (siteId: string) => {
    if (!postId) return
    setDispatchingSiteId(siteId)
    setError('')
    try {
      const ov = siteOverrides[siteId]
      const res = await fetch(apiUrl(`/api/posts/${postId}/dispatch`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: authorName.trim() || 'Redação',
          targets: [
            {
              siteId,
              targetStatus:
                ov?.targetStatus === 'draft'
                  ? 'draft'
                  : ov?.targetStatus === 'publish'
                  ? 'publish'
                  : publishMode === 'draft'
                  ? 'draft'
                  : 'publish',
              targetCategoryIds: ov?.targetCategoryIds || [],
              featuredOnTarget: ov?.featuredOnTarget || featured,
              scheduledFor: publishedAt || undefined,
            },
          ],
          updateIfExisting: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Falha ao reenviar.')
      const updatedOne = data.results?.[0]
      if (updatedOne) {
        setDispatches((prev) => {
          const rest = prev.filter((d) => d.siteId !== siteId)
          return [...rest, updatedOne]
        })
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao reenviar para o portal.')
    } finally {
      setDispatchingSiteId(null)
    }
  }

  const selectedCount = targetSites.filter((s) => siteOverrides[s.id]?.selected).length
  const dispatchBySite = new Map(dispatches.map((d) => [d.siteId, d]))

  const parsedScheduleDate = fromBrazilDateTimeLocal(publishedAt)
  const hasMounted = Boolean(minScheduleDateTime)
  const isScheduledFuture = Boolean(
    hasMounted && parsedScheduleDate && parsedScheduleDate.getTime() > Date.now()
  )
  const scheduledLabel = parsedScheduleDate ? formatBrDateTime(parsedScheduleDate) : ''
  const todayAt18Br = hasMounted ? getBrazilPresetDateTime(0, 18) : ''
  const isToday18Future = Boolean(
    hasMounted &&
      fromBrazilDateTimeLocal(todayAt18Br) &&
      fromBrazilDateTimeLocal(todayAt18Br)!.getTime() > Date.now()
  )

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 md:pb-6">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Link
            href="/posts"
            className="p-2 text-slate-500 hover:text-ink rounded-md border border-border bg-white hover:bg-slate-50 shrink-0"
            title="Voltar para Matérias"
          >
            <ArrowLeft size={16} />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-ink tracking-tight">
                {postId ? 'Editar Matéria' : 'Nova Matéria'}
              </h1>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  publishMode === 'draft'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : publishMode === 'schedule'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {publishMode === 'draft'
                  ? 'Rascunho'
                  : publishMode === 'schedule'
                  ? 'Agendada'
                  : 'Publicação'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              {!isOnline ? (
                <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                  <CloudOff size={12} /> Sem conexão — rascunho protegido neste aparelho
                </span>
              ) : autoSaveStatus === 'saving' ? (
                <span className="inline-flex items-center gap-1 text-primary font-medium">
                  <Loader2 size={12} className="animate-spin" /> Salvando rascunho automático...
                </span>
              ) : autoSaveStatus === 'saved_server' ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <Cloud size={12} /> Salvo automaticamente{lastServerSavedAt ? ` às ${lastServerSavedAt}` : ''}
                </span>
              ) : autoSaveStatus === 'error' ? (
                <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                  <Cloud size={12} /> Falha na nuvem — backup local ativo
                  {localBackupTime ? ` (${localBackupTime})` : ''}
                </span>
              ) : localBackupTime ? (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Cloud size={12} /> Backup local às {localBackupTime}
                </span>
              ) : (
                <span>Crie uma única vez e distribua para os portais marcados</span>
              )}
            </div>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => savePost({ mode: 'draft', dispatchNow: false })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-border bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <FileEdit size={14} />
            <span>Salvar Rascunho</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => savePost({ mode: publishMode, dispatchNow: false })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-ink disabled:opacity-50"
          >
            <Save size={14} />
            <span>Salvar na Central</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => savePost({ mode: publishMode, dispatchNow: true })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary hover:bg-primary-dark text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Send size={14} />
            )}
            <span>
              {saving
                ? 'Enviando...'
                : selectedCount > 0
                ? `Salvar e Enviar (${selectedCount})`
                : 'Salvar e Enviar'}
            </span>
          </button>
        </div>
      </div>

      {/* Recoverable draft banner */}
      {recoveredDraft && (
        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-800">
            <p className="font-semibold text-primary">
              Backup local encontrado neste aparelho ({formatBrDateTime(recoveredDraft.savedAt)})
            </p>
            {recoveredDraft.title && (
              <p className="text-slate-600 mt-0.5 truncate">“{recoveredDraft.title}”</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTitle(recoveredDraft.title || '')
                setSlug(recoveredDraft.slug || '')
                setExcerpt(recoveredDraft.excerpt || '')
                if (recoveredDraft.authorName) setAuthorName(recoveredDraft.authorName)
                setContentHtml(recoveredDraft.contentHtml || '')
                setCoverImage(recoveredDraft.coverImage || '')
                if (Array.isArray(recoveredDraft.categories) && recoveredDraft.categories.length > 0) {
                  setSelectedCategories(recoveredDraft.categories)
                }
                if (typeof recoveredDraft.tagsInput === 'string') {
                  setTagsInput(recoveredDraft.tagsInput)
                }
                if (typeof recoveredDraft.featured === 'boolean') {
                  setFeatured(recoveredDraft.featured)
                }
                if (recoveredDraft.publishMode) setPublishMode(recoveredDraft.publishMode)
                if (recoveredDraft.publishedAt) setPublishedAt(recoveredDraft.publishedAt)
                if (recoveredDraft.serverDraftId && !postIdRef.current) {
                  postIdRef.current = recoveredDraft.serverDraftId
                  setPostId(recoveredDraft.serverDraftId)
                }
                isDirtyRef.current = true
                setRecoveredDraft(null)
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-primary text-white text-xs font-semibold"
            >
              <RotateCcw size={12} /> Restaurar
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem(storageKey)
                } catch {}
                setRecoveredDraft(null)
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-border bg-white text-slate-600 text-xs font-medium"
            >
              <Trash2 size={12} /> Descartar
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs flex items-center gap-2">
          <AlertCircle size={15} className="text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Dispatches summary after saving/sending */}
      {dispatches.length > 0 && (
        <div className="bg-white rounded-lg border border-border p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Status de Distribuição por Portal
            </h2>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {dispatches.length} destino(s) vinculado(s)
            </span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {dispatches.map((d) => {
              const siteName =
                d.site?.name ||
                targetSites.find((s) => s.id === d.siteId)?.name ||
                'Portal'
              const siteBase =
                d.site?.baseUrl ||
                targetSites.find((s) => s.id === d.siteId)?.baseUrl ||
                ''
              const siteKind =
                d.site?.kind ||
                targetSites.find((s) => s.id === d.siteId)?.kind ||
                'WORDPRESS'
              const wpEdit =
                siteKind === 'WORDPRESS'
                  ? buildWpAdminEditUrl(siteBase, d.remotePostId)
                  : null

              return (
                <div
                  key={d.id || d.siteId}
                  className="p-3 rounded-md border border-border bg-slate-50/70 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink truncate">{siteName}</p>
                      <p className="text-[10px] text-slate-500">
                        {getSiteKindLabel(siteKind)}
                        {d.lastDispatchedAt ? ` · ${formatBrDateTime(d.lastDispatchedAt)}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                        d.state === 'PUBLISHED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : d.state === 'DRAFT'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : d.state === 'SCHEDULED'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : d.state === 'FAILED'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {d.state === 'PUBLISHED'
                        ? 'Publicado'
                        : d.state === 'DRAFT'
                        ? 'Rascunho'
                        : d.state === 'SCHEDULED'
                        ? 'Agendado'
                        : d.state === 'FAILED'
                        ? 'Erro'
                        : 'Pendente'}
                    </span>
                  </div>

                  {d.errorMessage && (
                    <p
                      className={`text-[11px] border rounded px-2 py-1 ${
                        d.state === 'FAILED'
                          ? 'text-rose-700 bg-rose-50/80 border-rose-200/80'
                          : 'text-amber-800 bg-amber-50/80 border-amber-200/80'
                      }`}
                    >
                      {d.errorMessage}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/80">
                    {d.remoteUrl && (
                      <a
                        href={d.remoteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                      >
                        <ExternalLink size={11} /> Ver no site
                      </a>
                    )}
                    {wpEdit && (
                      <a
                        href={wpEdit}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:underline"
                      >
                        WP-Admin
                      </a>
                    )}
                    {postId && (
                      <button
                        type="button"
                        disabled={dispatchingSiteId === d.siteId}
                        onClick={() => handleRetrySite(d.siteId)}
                        className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-primary disabled:opacity-50"
                      >
                        <RefreshCw
                          size={11}
                          className={dispatchingSiteId === d.siteId ? 'animate-spin' : ''}
                        />
                        <span>{d.state === 'FAILED' ? 'Reenviar' : 'Atualizar lá'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Main 2/3 + 1/3 Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left 2 cols */}
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <div className="bg-white p-4 sm:p-5 rounded-lg border border-border space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Título da Matéria *
              </label>
              <input
                type="text"
                placeholder="Digite a manchete principal da notícia"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                className="w-full text-lg font-serif font-bold px-3 py-2.5 rounded-md border border-slate-300 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Slug (URL)
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlugManuallyEdited(true)
                    setSlug(e.target.value)
                  }}
                  placeholder="url-da-materia"
                  className="w-full text-base sm:text-xs font-mono px-3 py-2 rounded-md border border-slate-300 bg-slate-50 focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Autor / Assinatura
                </label>
                <input
                  type="text"
                  list="central-author-suggestions"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Redação"
                  className="w-full text-base sm:text-xs px-3 py-2 rounded-md border border-slate-300 focus:outline-none focus:border-primary"
                />
                <datalist id="central-author-suggestions">
                  {authorPresets.map((preset) => (
                    <option key={preset} value={preset} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Resumo / Subtítulo (Lead)
              </label>
              <textarea
                rows={2}
                placeholder="Resumo curto exibido na capa dos portais..."
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                className="w-full text-base sm:text-sm px-3 py-2 rounded-md border border-slate-300 focus:outline-none focus:border-primary resize-y"
              />
            </div>
          </div>

          {/* Visual Editor & Preview */}
          <div className="bg-white p-4 sm:p-5 rounded-lg border border-border">
            <div className="flex items-center gap-1.5 border-b border-border pb-3 mb-4">
              <button
                type="button"
                onClick={() => setActiveTab('edit')}
                className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors ${
                  activeTab === 'edit'
                    ? 'bg-ink text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Editor Visual
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
                  activeTab === 'preview'
                    ? 'bg-ink text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Eye size={13} />
                <span>Pré-visualização</span>
              </button>
            </div>

            {activeTab === 'edit' ? (
              <RichTextEditor value={contentHtml} onChange={setContentHtml} />
            ) : (
              <div className="p-4 sm:p-5 bg-slate-50 border border-border rounded-md min-h-[380px]">
                {selectedCategories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {selectedCategories.map((slugItem) => {
                      const cat = centralCategories.find((c) => c.slug === slugItem)
                      return (
                        <span
                          key={slugItem}
                          className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-primary text-white"
                        >
                          {cat?.name || slugItem}
                        </span>
                      )
                    })}
                  </div>
                )}
                <h2 className="font-serif font-bold text-2xl text-ink mb-2">
                  {title || 'Título da Matéria'}
                </h2>
                {excerpt && (
                  <p className="text-slate-600 font-serif italic text-sm mb-3">
                    {excerpt}
                  </p>
                )}
                <p className="text-xs text-slate-500 mb-4 pb-3 border-b border-border">
                  Por <strong className="text-ink">{authorName.trim() || 'Redação'}</strong>
                  {scheduledLabel ? ` · ${scheduledLabel} (Brasília)` : ''}
                </p>
                {coverImage && (
                  <img
                    src={coverImage}
                    alt={title}
                    className="w-full max-h-[360px] object-cover rounded mb-4"
                  />
                )}
                <div
                  className="article-prose"
                  dangerouslySetInnerHTML={{
                    __html: contentHtml
                      ? formatArticleHtml(contentHtml)
                      : '<p class="text-slate-400 italic">Nenhum conteúdo escrito ainda.</p>',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Column (1/3): Target Portals + Scheduling + Categories + Cover */}
        <div className="space-y-4 min-w-0">
          {/* Target Portals Selector */}
          <div className="bg-white p-4 rounded-lg border border-border space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div className="flex items-center gap-1.5">
                <Globe size={15} className="text-primary" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                  Portais de Destino
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-primary tabular-nums">
                {selectedCount} selecionado(s)
              </span>
            </div>

            {groups.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => applyPortalGroup(g.siteIds)}
                    className="px-2 py-1 rounded text-[11px] font-medium border border-border bg-slate-50 hover:bg-primary-light hover:border-primary/40 hover:text-primary transition-colors"
                  >
                    Grupo: {g.name}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => applyPortalGroup(targetSites.map((s) => s.id))}
                  className="px-2 py-1 rounded text-[11px] font-medium text-slate-600 hover:text-primary"
                >
                  Marcar todos
                </button>
              </div>
            )}

            {targetSites.length === 0 ? (
              <div className="p-3 rounded bg-slate-50 border border-border text-xs text-slate-600">
                Nenhum portal marcado para publicar pelo painel.{' '}
                <Link href="/portais" className="font-semibold text-primary underline">
                  Gerenciar em Portais
                </Link>
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                {targetSites.map((site) => {
                  const ov = siteOverrides[site.id] || {
                    selected: false,
                    targetStatus: 'default',
                    targetCategoryIds: [],
                    featuredOnTarget: false,
                    expanded: false,
                  }
                  const hasCreds =
                    site.kind === 'WORDPRESS' || site.kind === 'WEBCO_ADMIN'
                      ? Boolean(site.wpUsername && site.hasWpAppPassword)
                      : Boolean(site.hasApiKey)
                  const existingDisp = dispatchBySite.get(site.id)

                  return (
                    <div
                      key={site.id}
                      className={`rounded-md border p-2.5 transition-colors ${
                        ov.selected
                          ? 'border-primary/50 bg-primary-light/40'
                          : 'border-border bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={ov.selected}
                          onChange={() => toggleSiteSelected(site.id)}
                          className="mt-0.5 rounded border-slate-300 text-primary focus:ring-primary shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleSiteSelected(site.id)}
                              className="text-xs font-semibold text-ink text-left truncate"
                            >
                              {site.name}
                            </button>
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                              {getSiteKindLabel(site.kind)}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 truncate mt-0.5">
                            {site.baseUrl}
                          </p>
                          {!hasCreds && (
                            <p className="text-[10px] text-amber-700 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                Credenciais pendentes em{' '}
                                <Link href="/portais" className="underline font-semibold">
                                  Portais
                                </Link>
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await fetch(apiUrl(`/api/sites/${site.id}`), {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ publishEnabled: false }),
                                  })
                                  if (res.ok) {
                                    setTargetSites((prev) =>
                                      prev.filter((item) => item.id !== site.id)
                                    )
                                    window.dispatchEvent(new Event('central-shell-refresh'))
                                  }
                                }}
                                className="text-slate-500 hover:text-ink underline"
                              >
                                Não publicar por aqui
                              </button>
                            </p>
                          )}
                          {existingDisp && (
                            <p className="text-[10px] text-slate-600 mt-1">
                              Atual:{' '}
                              <strong>
                                {existingDisp.state === 'PUBLISHED'
                                  ? 'Publicado'
                                  : existingDisp.state === 'DRAFT'
                                  ? 'Rascunho'
                                  : existingDisp.state === 'FAILED'
                                  ? 'Falha'
                                  : existingDisp.state}
                              </strong>
                            </p>
                          )}
                        </div>
                      </div>

                      {ov.selected && (
                        <div className="mt-2 pt-2 border-t border-slate-200/70">
                          <button
                            type="button"
                            onClick={() =>
                              updateSiteOverride(site.id, { expanded: !ov.expanded })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-primary"
                          >
                            <SlidersHorizontal size={11} />
                            <span>
                              {ov.expanded
                                ? 'Ocultar ajustes do portal'
                                : 'Personalizar status/editoria'}
                            </span>
                          </button>

                          {ov.expanded && (
                            <div className="mt-2 space-y-2 text-xs">
                              <div>
                                <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                                  Status neste site
                                </label>
                                <select
                                  value={ov.targetStatus}
                                  onChange={(e) =>
                                    updateSiteOverride(site.id, {
                                      targetStatus: e.target.value as any,
                                    })
                                  }
                                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                >
                                  <option value="default">Seguir opção geral da matéria</option>
                                  <option value="publish">Publicar</option>
                                  <option value="draft">Enviar como Rascunho</option>
                                </select>
                              </div>

                              {site.cachedCategories.length > 0 && (
                                <div>
                                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                                    Editorias em {site.name} (opcional)
                                  </label>
                                  <div className="max-h-28 overflow-y-auto rounded border border-slate-200 bg-white p-1.5 space-y-1">
                                    {site.cachedCategories.map((cat) => {
                                      const checked = ov.targetCategoryIds.includes(cat.id)
                                      return (
                                        <label
                                          key={cat.id}
                                          className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer"
                                        >
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => {
                                              const next = checked
                                                ? ov.targetCategoryIds.filter((x) => x !== cat.id)
                                                : [...ov.targetCategoryIds, cat.id]
                                              updateSiteOverride(site.id, {
                                                targetCategoryIds: next,
                                              })
                                            }}
                                            className="rounded border-slate-300 text-primary"
                                          />
                                          <span className="truncate">{cat.name}</span>
                                        </label>
                                      )
                                    })}
                                  </div>
                                </div>
                              )}

                              {site.kind !== 'WORDPRESS' && (
                                <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={ov.featuredOnTarget}
                                    onChange={(e) =>
                                      updateSiteOverride(site.id, {
                                        featuredOnTarget: e.target.checked,
                                      })
                                    }
                                    className="rounded border-slate-300 text-primary"
                                  />
                                  <span>Destaque principal na capa deste portal</span>
                                </label>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Publication Timing & Pre-Publish Author */}
          <div className="bg-white p-4 rounded-lg border border-border space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink border-b border-border pb-2">
              Publicação & Agendamento
            </h3>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="publish-author-name"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700"
                >
                  <UserIcon size={12} className="text-primary" />
                  <span>Autor exibido nos portais</span>
                </label>
                {authorName.trim() !== 'Redação' && (
                  <button
                    type="button"
                    onClick={() => setAuthorName('Redação')}
                    className="text-[10px] font-medium text-slate-500 hover:text-primary"
                  >
                    Voltar p/ Redação
                  </button>
                )}
              </div>
              <input
                id="publish-author-name"
                type="text"
                list="central-author-suggestions"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="Digite o autor desta matéria (ex: Redação)"
                className="w-full text-base sm:text-xs px-2.5 py-2 rounded-md border border-slate-300 bg-white focus:outline-none focus:border-primary"
              />
              {authorPresets.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {authorPresets.map((preset) => {
                    const isActive =
                      authorName.trim().toLowerCase() === preset.toLowerCase()
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAuthorName(preset)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                          isActive
                            ? 'bg-primary-light border-primary/40 text-primary font-semibold'
                            : 'bg-slate-50 border-border text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {preset}
                      </button>
                    )
                  })}
                </div>
              )}
              <p className="text-[10px] text-slate-500 leading-snug">
                Vai para o campo de autor nos sites internos e aparece também no WordPress.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-md border border-border">
              <button
                type="button"
                onClick={() => handleSelectPublishMode('now')}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-semibold transition-colors ${
                  publishMode === 'now'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                <Send size={11} />
                <span>Agora</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectPublishMode('schedule')}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-semibold transition-colors ${
                  publishMode === 'schedule'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                <CalendarClock size={11} />
                <span>Agendar</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectPublishMode('draft')}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-semibold transition-colors ${
                  publishMode === 'draft'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                <FileEdit size={11} />
                <span>Rascunho</span>
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-600">
                  Data/Hora (Brasília)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPublishedAt(toBrazilDateTimeLocal(new Date()))
                    if (publishMode === 'schedule') setPublishMode('now')
                  }}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Usar agora
                </button>
              </div>
              <input
                type="datetime-local"
                min={publishMode === 'schedule' ? minScheduleDateTime : undefined}
                value={publishedAt}
                onChange={(e) => {
                  setPublishedAt(e.target.value)
                  const parsed = fromBrazilDateTimeLocal(e.target.value)
                  if (parsed && parsed.getTime() > Date.now() && publishMode === 'now') {
                    setPublishMode('schedule')
                  }
                }}
                className="w-full text-base sm:text-xs px-2.5 py-2 rounded-md border border-slate-300 bg-white focus:outline-none focus:border-primary"
              />
              {publishMode === 'schedule' && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={() => setPublishedAt(getPlusHoursBrLocal(1))}
                    className="px-2 py-1 rounded border border-indigo-200 bg-indigo-50/70 text-[11px] font-medium text-indigo-700"
                  >
                    +1 hora
                  </button>
                  <button
                    type="button"
                    disabled={!isToday18Future}
                    title={
                      isToday18Future
                        ? 'Agendar para hoje às 18h (Brasília)'
                        : 'O horário de hoje às 18h já passou'
                    }
                    onClick={() => setPublishedAt(getBrazilPresetDateTime(0, 18))}
                    className="px-2 py-1 rounded border border-indigo-200 bg-indigo-50/70 text-[11px] font-medium text-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Hoje 18h
                  </button>
                  <button
                    type="button"
                    onClick={() => setPublishedAt(getBrazilPresetDateTime(1, 8))}
                    className="px-2 py-1 rounded border border-indigo-200 bg-indigo-50/70 text-[11px] font-medium text-indigo-700"
                  >
                    Amanhã 08h
                  </button>
                  <button
                    type="button"
                    onClick={() => setPublishedAt(getBrazilPresetDateTime(1, 12))}
                    className="px-2 py-1 rounded border border-indigo-200 bg-indigo-50/70 text-[11px] font-medium text-indigo-700"
                  >
                    Amanhã 12h
                  </button>
                </div>
              )}
              {publishMode === 'schedule' && hasMounted && (
                isScheduledFuture ? (
                  <p className="mt-2 p-2 rounded-md bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-950 leading-snug">
                    Agendada para <strong>{scheduledLabel}</strong> (Brasília). Fica oculta até esse horário e entra no ar sozinha nos portais.
                  </p>
                ) : (
                  <p className="mt-2 p-2 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-snug">
                    Escolha uma data e hora futura para agendar.
                  </p>
                )
              )}
              {publishMode === 'now' && (
                <p className="mt-1.5 text-[10px] text-slate-500 leading-snug">
                  Se escolher um horário futuro, muda sozinho para Agendar.
                </p>
              )}
              {publishMode === 'draft' && (
                <p className="mt-1.5 text-[10px] text-amber-800 leading-snug">
                  Fica salva só na Central, sem aparecer nos portais.
                </p>
              )}
            </div>

            <label className="flex items-start gap-2 pt-2 border-t border-border cursor-pointer select-none">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-primary focus:ring-primary"
              />
              <span className="text-xs text-slate-700">
                <strong>Destaque de capa</strong> nos portais internos compatíveis
              </span>
            </label>
          </div>

          {/* Central Categories & Tags */}
          <div className="bg-white p-4 rounded-lg border border-border space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Editorias & Tags
              </h3>
              <span className="text-[11px] text-slate-500">
                {selectedCategories.length} marcada(s)
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Marque <strong>Todas as Notícias</strong> + o tema principal (pode escolher mais de uma).
            </p>

            <div className="max-h-48 overflow-y-auto rounded border border-border bg-slate-50/60 p-2 space-y-1">
              {centralCategories.map((c) => {
                const checked = selectedCategories.includes(c.slug)
                const isMaster = c.slug === 'todas-as-noticias'
                return (
                  <label
                    key={c.id}
                    className={`flex items-center gap-2 px-2 py-1.5 sm:py-1 rounded text-xs cursor-pointer ${
                      checked ? 'bg-primary-light text-primary font-semibold' : 'text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCategory(c.slug)}
                      className="rounded border-slate-300 text-primary focus:ring-primary"
                    />
                    <span className="truncate">{c.name}</span>
                    {isMaster && (
                      <span className="ml-auto text-[9px] font-semibold uppercase bg-primary/15 text-primary px-1.5 py-0.5 rounded shrink-0">
                        Geral
                      </span>
                    )}
                  </label>
                )
              })}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tags (separadas por vírgula)
              </label>
              <input
                type="text"
                placeholder="guarulhos, trânsito, obras"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                className="w-full text-base sm:text-xs px-2.5 py-1.5 rounded-md border border-slate-300 focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Cover Image */}
          <div className="bg-white p-4 rounded-lg border border-border space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink border-b border-border pb-2">
              Foto de Capa
            </h3>

            <label className="flex items-center justify-center gap-2 cursor-pointer rounded-md bg-slate-50 border border-dashed border-slate-300 hover:border-primary hover:text-primary px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors">
              {uploadingCover ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Enviando foto...</span>
                </>
              ) : (
                <>
                  <Upload size={14} />
                  <span>Selecionar foto do dispositivo</span>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                disabled={uploadingCover}
                onChange={(e) => {
                  handleCoverUpload(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>

            <input
              type="text"
              placeholder="Ou cole a URL da imagem (https://...)"
              value={coverImage}
              onChange={(e) => setCoverImage(e.target.value)}
              className="w-full text-base sm:text-xs px-2.5 py-1.5 rounded-md border border-slate-300 focus:outline-none focus:border-primary"
            />

            {coverImage ? (
              <div className="rounded overflow-hidden border border-border aspect-[16/10] bg-slate-100 relative">
                <img src={coverImage} alt="Capa" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setCoverImage('')}
                  className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[10px]"
                >
                  Remover
                </button>
              </div>
            ) : (
              <div className="p-4 border border-dashed border-border rounded text-center text-slate-400 text-xs">
                <ImageIcon className="mx-auto text-slate-300 mb-1" size={20} />
                <span>Sem foto de capa</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Fixed Bar */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-30 bg-white border-t border-border px-3 py-2.5 flex items-center gap-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <button
          type="button"
          disabled={saving}
          onClick={() => savePost({ mode: 'draft', dispatchNow: false })}
          className="px-2.5 py-2 rounded-md border border-border bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
        >
          Rascunho
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => savePost({ mode: publishMode, dispatchNow: false })}
          className="px-3 py-2 rounded-md border border-slate-300 bg-white text-xs font-semibold text-ink disabled:opacity-50"
        >
          Salvar
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => savePost({ mode: publishMode, dispatchNow: true })}
          className="flex-1 inline-flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-dark text-white text-xs font-semibold px-3 py-2 rounded-md disabled:opacity-50"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          <span>
            {publishMode === 'schedule'
              ? `Agendar (${selectedCount})`
              : `Enviar (${selectedCount})`}
          </span>
        </button>
      </div>
    </div>
  )
}
