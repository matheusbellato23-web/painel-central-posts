import {
  decodeHtmlEntities,
  normalizeTitleForMatch,
  stripHtmlTags,
  titleSimilarity,
} from '@/lib/formatArticleHtml'
import { isAllowedRemoteUrl, normalizeBaseUrl } from '@/lib/url-utils'

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; CentralPostsHub/1.0)',
  Accept: 'application/json',
}

export interface WpUser {
  id: number
  name: string
  slug: string
  username?: string
}

export type WpAuthorDisplayMode = 'CONTENT_TOP' | 'CONTENT_BOTTOM' | 'WP_USER_ONLY'

export interface WpCategory {
  id: number
  name: string
  slug: string
  count: number
  parent: number
}

export interface WpSourcePostSummary {
  id: number
  date: string
  dateGmt: string
  slug: string
  link: string
  title: string
  excerpt: string
  authorId: number
  authorName: string
  categories: number[]
  categoryNames: string[]
  tags: number[]
  featuredMediaId: number
  featuredImageUrl: string | null
}

export interface WpSourcePostFull extends WpSourcePostSummary {
  contentHtml: string
  tagNames: string[]
  inlineImageCount: number
}

export interface WpTargetPostIndexItem {
  id: number
  remoteId?: string
  date: string
  slug: string
  link: string
  title: string
  normalizedTitle: string
  status: string
}

export function buildWpAuthHeader(username: string, appPassword: string): string {
  const cleanUser = (username || '').trim()
  const cleanPass = (appPassword || '').trim()
  const encoded = Buffer.from(`${cleanUser}:${cleanPass}`, 'utf-8').toString('base64')
  return `Basic ${encoded}`
}

async function wpFetchJson<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 25000
): Promise<{ data: T; headers: Headers; status: number }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        ...DEFAULT_HEADERS,
        ...(options.headers || {}),
      },
      cache: 'no-store',
      signal: controller.signal,
    })

    const text = await res.text()
    let parsed: any = null
    try {
      parsed = text ? JSON.parse(text) : null
    } catch {
      parsed = { raw: text.slice(0, 400) }
    }

    if (!res.ok) {
      const wpMsg = parsed?.message || parsed?.code || `HTTP ${res.status}`
      const err: any = new Error(wpMsg)
      err.status = res.status
      err.code = parsed?.code
      err.details = parsed
      throw err
    }

    return { data: parsed as T, headers: res.headers, status: res.status }
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchWpSiteInfo(baseUrl: string) {
  const clean = normalizeBaseUrl(baseUrl)
  const { data } = await wpFetchJson<any>(`${clean}/wp-json`, {}, 15000)
  const namespaces: string[] = Array.isArray(data?.namespaces) ? data.namespaces : []
  return {
    name: decodeHtmlEntities(data?.name || clean),
    description: decodeHtmlEntities(data?.description || ''),
    url: data?.url || clean,
    hasWpV2: namespaces.includes('wp/v2'),
    hasAppPasswords: Boolean(data?.authentication?.['application-passwords']),
    hasWordfence: namespaces.some((n) => String(n).startsWith('wordfence')),
  }
}

export async function fetchWpUsers(
  baseUrl: string,
  authHeader?: string
): Promise<WpUser[]> {
  const clean = normalizeBaseUrl(baseUrl)
  if (authHeader) {
    try {
      const { data } = await wpFetchJson<any[]>(
        `${clean}/wp-json/wp/v2/users?per_page=100&context=edit&_fields=id,name,slug,username`,
        { headers: { Authorization: authHeader } },
        15000
      )
      if (Array.isArray(data)) {
        return data.map((u) => ({
          id: Number(u.id),
          name: decodeHtmlEntities(u.name || `Usuário ${u.id}`),
          slug: String(u.slug || ''),
          username: u.username ? String(u.username) : undefined,
        }))
      }
    } catch {
      // Fallback to public users list when account lacks list_users capability
    }
  }

  try {
    const { data } = await wpFetchJson<any[]>(
      `${clean}/wp-json/wp/v2/users?per_page=100&_fields=id,name,slug`,
      authHeader ? { headers: { Authorization: authHeader } } : {},
      15000
    )
    return (Array.isArray(data) ? data : []).map((u) => ({
      id: Number(u.id),
      name: decodeHtmlEntities(u.name || `Usuário ${u.id}`),
      slug: String(u.slug || ''),
    }))
  } catch {
    return []
  }
}

export async function fetchWpCurrentUser(
  baseUrl: string,
  authHeader: string
): Promise<WpUser | null> {
  const clean = normalizeBaseUrl(baseUrl)
  try {
    const { data } = await wpFetchJson<any>(
      `${clean}/wp-json/wp/v2/users/me?context=edit&_fields=id,name,slug,username`,
      { headers: { Authorization: authHeader } },
      12000
    )
    if (!data?.id) return null
    return {
      id: Number(data.id),
      name: decodeHtmlEntities(data.name || ''),
      slug: String(data.slug || ''),
      username: data.username ? String(data.username) : undefined,
    }
  } catch {
    return null
  }
}

export function normalizePersonName(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^por\s+/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export async function resolveWpAuthorTarget(params: {
  baseUrl: string
  authHeader: string
  desiredAuthorName: string
  fallbackAuthorId?: number | null
}): Promise<{
  matchedUserId?: number
  matchedUserName?: string
  meId: number | null
  meName: string
  exactNameMatch: boolean
}> {
  const [me, users] = await Promise.all([
    fetchWpCurrentUser(params.baseUrl, params.authHeader),
    fetchWpUsers(params.baseUrl, params.authHeader),
  ])

  const candidates: WpUser[] = me
    ? [me, ...users.filter((u) => u.id !== me.id)]
    : users

  const desiredNorm = normalizePersonName(params.desiredAuthorName)
  if (desiredNorm) {
    const exact = candidates.find((u) => {
      const nName = normalizePersonName(u.name)
      const nSlug = normalizePersonName(u.slug.replace(/-/g, ' '))
      const nUser = u.username ? normalizePersonName(u.username) : ''
      return nName === desiredNorm || nSlug === desiredNorm || (nUser && nUser === desiredNorm)
    })
    if (exact) {
      return {
        matchedUserId: exact.id,
        matchedUserName: exact.name,
        meId: me?.id ?? null,
        meName: me?.name ?? '',
        exactNameMatch: true,
      }
    }
  }

  const fbId =
    params.fallbackAuthorId && params.fallbackAuthorId > 0
      ? Number(params.fallbackAuthorId)
      : undefined
  const fbUser = fbId ? candidates.find((u) => u.id === fbId) : undefined

  return {
    matchedUserId: fbId,
    matchedUserName: fbUser?.name,
    meId: me?.id ?? null,
    meName: me?.name ?? '',
    exactNameMatch:
      Boolean(desiredNorm) &&
      Boolean(fbUser && normalizePersonName(fbUser.name) === desiredNorm),
  }
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function applyWpAuthorBylineHtml(params: {
  html: string
  authorName: string
  position: 'CONTENT_TOP' | 'CONTENT_BOTTOM'
}): string {
  const cleanAuthor = params.authorName.trim()
  if (!cleanAuthor) return params.html

  const strippedHtml = String(params.html || '')
    .replace(/<p[^>]*data-central-byline=["']1["'][^>]*>[\s\S]*?<\/p>\s*/gi, '')
    .trim()

  const displayText = /^por\s+/i.test(cleanAuthor)
    ? cleanAuthor
    : `Por ${cleanAuthor}`
  const escaped = escapeHtmlText(displayText)

  const block =
    params.position === 'CONTENT_BOTTOM'
      ? `<p class="central-post-byline" data-central-byline="1" style="margin:1.25rem 0 0 0;padding-top:0.75rem;border-top:1px solid #e2e8f0;font-size:0.9rem;color:#475569;"><strong>${escaped}</strong></p>`
      : `<p class="central-post-byline" data-central-byline="1" style="margin:0 0 1rem 0;padding-bottom:0.65rem;border-bottom:1px solid #e2e8f0;font-size:0.9rem;color:#475569;"><strong>${escaped}</strong></p>`

  if (!strippedHtml) return block
  return params.position === 'CONTENT_BOTTOM'
    ? `${strippedHtml}\n${block}`
    : `${block}\n${strippedHtml}`
}

export async function fetchWpCategories(
  baseUrl: string,
  authHeader?: string
): Promise<WpCategory[]> {
  const clean = normalizeBaseUrl(baseUrl)
  const all: WpCategory[] = []
  let page = 1

  while (page <= 5) {
    try {
      const { data, headers } = await wpFetchJson<any[]>(
        `${clean}/wp-json/wp/v2/categories?per_page=100&page=${page}&_fields=id,name,slug,count,parent`,
        authHeader ? { headers: { Authorization: authHeader } } : {},
        15000
      )
      if (!Array.isArray(data) || data.length === 0) break
      for (const c of data) {
        all.push({
          id: Number(c.id),
          name: decodeHtmlEntities(c.name || ''),
          slug: String(c.slug || ''),
          count: Number(c.count || 0),
          parent: Number(c.parent || 0),
        })
      }
      const totalPages = Number(headers.get('x-wp-totalpages') || '1')
      if (page >= totalPages) break
      page++
    } catch {
      break
    }
  }

  return all.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

function extractEmbeddedSummary(raw: any): WpSourcePostSummary {
  const embedded = raw?._embedded || {}
  const authorObj = Array.isArray(embedded.author) ? embedded.author[0] : null
  const mediaObj = Array.isArray(embedded['wp:featuredmedia'])
    ? embedded['wp:featuredmedia'][0]
    : null
  const termGroups = Array.isArray(embedded['wp:term']) ? embedded['wp:term'] : []
  const catTerms = Array.isArray(termGroups[0]) ? termGroups[0] : []

  const featuredImageUrl =
    mediaObj?.source_url ||
    mediaObj?.media_details?.sizes?.medium_large?.source_url ||
    mediaObj?.media_details?.sizes?.large?.source_url ||
    null

  return {
    id: Number(raw.id),
    date: String(raw.date || ''),
    dateGmt: String(raw.date_gmt || ''),
    slug: String(raw.slug || ''),
    link: String(raw.link || ''),
    title: decodeHtmlEntities(raw.title?.rendered || ''),
    excerpt: stripHtmlTags(raw.excerpt?.rendered || ''),
    authorId: Number(raw.author || 0),
    authorName: decodeHtmlEntities(authorObj?.name || `Autor #${raw.author || '?'}`),
    categories: Array.isArray(raw.categories) ? raw.categories.map(Number) : [],
    categoryNames: catTerms
      .filter((t: any) => t?.taxonomy === 'category')
      .map((t: any) => decodeHtmlEntities(t.name || '')),
    tags: Array.isArray(raw.tags) ? raw.tags.map(Number) : [],
    featuredMediaId: Number(raw.featured_media || 0),
    featuredImageUrl: typeof featuredImageUrl === 'string' ? featuredImageUrl : null,
  }
}

export interface ScanSourcePostsParams {
  sourceUrl: string
  after?: string
  before?: string
  authorId?: number | null
  categoryId?: number | null
  search?: string
  page?: number
  perPage?: number
}

export async function fetchSourcePostsPage(params: ScanSourcePostsParams): Promise<{
  posts: WpSourcePostSummary[]
  total: number
  totalPages: number
  page: number
}> {
  const clean = normalizeBaseUrl(params.sourceUrl)
  const page = Math.max(1, params.page || 1)
  const perPage = Math.min(100, Math.max(1, params.perPage || 20))

  const qs = new URLSearchParams()
  qs.set('page', String(page))
  qs.set('per_page', String(perPage))
  qs.set('orderby', 'date')
  qs.set('order', 'desc')
  qs.set('_embed', 'author,wp:featuredmedia,wp:term')

  if (params.after) {
    const afterIso = params.after.includes('T')
      ? params.after
      : `${params.after}T00:00:00-03:00`
    qs.set('after', afterIso)
  }
  if (params.before) {
    const beforeIso = params.before.includes('T')
      ? params.before
      : `${params.before}T23:59:59-03:00`
    qs.set('before', beforeIso)
  }
  if (params.authorId && params.authorId > 0) {
    qs.set('author', String(params.authorId))
  }
  if (params.categoryId && params.categoryId > 0) {
    qs.set('categories', String(params.categoryId))
  }
  if (params.search && params.search.trim()) {
    qs.set('search', params.search.trim())
  }

  try {
    const { data, headers } = await wpFetchJson<any[]>(
      `${clean}/wp-json/wp/v2/posts?${qs.toString()}`,
      {},
      25000
    )
    const total = Number(headers.get('x-wp-total') || '0')
    const totalPages = Number(headers.get('x-wp-totalpages') || '0')
    return {
      posts: (Array.isArray(data) ? data : []).map(extractEmbeddedSummary),
      total,
      totalPages,
      page,
    }
  } catch (err: any) {
    if (err?.code === 'rest_post_invalid_page_number' || err?.status === 400) {
      return { posts: [], total: 0, totalPages: 0, page }
    }
    throw err
  }
}

export async function fetchSourcePostFull(
  sourceUrl: string,
  postId: number
): Promise<WpSourcePostFull> {
  const clean = normalizeBaseUrl(sourceUrl)
  const { data } = await wpFetchJson<any>(
    `${clean}/wp-json/wp/v2/posts/${postId}?_embed=author,wp:featuredmedia,wp:term`,
    {},
    25000
  )

  const summary = extractEmbeddedSummary(data)
  const embedded = data?._embedded || {}
  const termGroups = Array.isArray(embedded['wp:term']) ? embedded['wp:term'] : []
  const tagTerms = Array.isArray(termGroups[1]) ? termGroups[1] : []
  const contentHtml = String(data?.content?.rendered || '')
  const imgMatches = contentHtml.match(/<img\b[^>]+src=["'][^"']+["']/gi) || []

  return {
    ...summary,
    contentHtml,
    tagNames: tagTerms
      .filter((t: any) => t?.taxonomy === 'post_tag')
      .map((t: any) => decodeHtmlEntities(t.name || ''))
      .filter(Boolean),
    inlineImageCount: imgMatches.length,
  }
}

// Per-target-URL cache for fast duplicate detection
interface TargetIndexCacheEntry {
  fetchedAt: number
  items: WpTargetPostIndexItem[]
}

const globalTargetCache = globalThis as unknown as {
  __centralWpTargetCacheMap?: Map<string, TargetIndexCacheEntry>
}

function getCacheMap() {
  if (!globalTargetCache.__centralWpTargetCacheMap) {
    globalTargetCache.__centralWpTargetCacheMap = new Map()
  }
  return globalTargetCache.__centralWpTargetCacheMap
}

export function invalidateTargetIndexCache(targetUrl?: string) {
  const map = getCacheMap()
  if (!targetUrl) {
    map.clear()
    return
  }
  const clean = normalizeBaseUrl(targetUrl)
  for (const key of Array.from(map.keys())) {
    if (key.startsWith(`${clean}|`)) {
      map.delete(key)
    }
  }
}

export async function fetchTargetPostsIndex(
  targetUrl: string,
  options: { after?: string; authHeader?: string; forceRefresh?: boolean } = {}
): Promise<WpTargetPostIndexItem[]> {
  const clean = normalizeBaseUrl(targetUrl)
  const cacheKey = `${clean}|${options.after || 'all'}|${Boolean(options.authHeader)}`
  const cacheMap = getCacheMap()
  const cached = cacheMap.get(cacheKey)

  if (!options.forceRefresh && cached && Date.now() - cached.fetchedAt < 90_000) {
    return cached.items
  }

  const items: WpTargetPostIndexItem[] = []
  let page = 1
  const maxPages = 15

  while (page <= maxPages) {
    const qs = new URLSearchParams()
    qs.set('page', String(page))
    qs.set('per_page', '100')
    qs.set('_fields', 'id,date,slug,link,title,status')
    if (options.after) {
      const afterIso = options.after.includes('T')
        ? options.after
        : `${options.after}T00:00:00-03:00`
      qs.set('after', afterIso)
    }
    if (options.authHeader) {
      qs.set('status', 'publish,draft,future,pending,private')
    }

    try {
      const { data, headers } = await wpFetchJson<any[]>(
        `${clean}/wp-json/wp/v2/posts?${qs.toString()}`,
        options.authHeader ? { headers: { Authorization: options.authHeader } } : {},
        20000
      )
      if (!Array.isArray(data) || data.length === 0) break

      for (const p of data) {
        const title = decodeHtmlEntities(p.title?.rendered || '')
        items.push({
          id: Number(p.id),
          date: String(p.date || ''),
          slug: String(p.slug || ''),
          link: String(p.link || ''),
          title,
          normalizedTitle: normalizeTitleForMatch(title),
          status: String(p.status || 'publish'),
        })
      }

      const totalPages = Number(headers.get('x-wp-totalpages') || '1')
      if (page >= totalPages) break
      page++
    } catch {
      break
    }
  }

  cacheMap.set(cacheKey, { fetchedAt: Date.now(), items })
  return items
}

export function findMatchInTargetIndex(
  source: { slug: string; title: string },
  targetIndex: WpTargetPostIndexItem[]
): WpTargetPostIndexItem | null {
  const srcSlug = (source.slug || '').trim().toLowerCase()
  const srcNorm = normalizeTitleForMatch(source.title)

  for (const t of targetIndex) {
    if (srcSlug && t.slug.toLowerCase() === srcSlug) return t
    if (srcNorm && t.normalizedTitle === srcNorm) return t
  }

  if (srcNorm.length >= 18) {
    let bestMatch: WpTargetPostIndexItem | null = null
    let bestScore = 0
    for (const t of targetIndex) {
      const score = titleSimilarity(srcNorm, t.normalizedTitle)
      if (score >= 0.88 && score > bestScore) {
        bestScore = score
        bestMatch = t
      }
    }
    if (bestMatch) return bestMatch
  }

  return null
}

export async function testWpConnection(
  baseUrl: string,
  username: string,
  appPassword: string,
  requireWriteAuth = true
) {
  const clean = normalizeBaseUrl(baseUrl)
  const siteInfo = await fetchWpSiteInfo(clean)

  if (!requireWriteAuth || (!username.trim() && !appPassword.trim())) {
    if (!requireWriteAuth) {
      return {
        ok: siteInfo.hasWpV2,
        siteInfo,
        authenticated: false,
        error: siteInfo.hasWpV2
          ? undefined
          : 'REST API wp/v2 não encontrada neste WordPress.',
      }
    }
    return {
      ok: false,
      siteInfo,
      authenticated: false,
      error:
        'Portal alcançado, mas falta informar usuário e Senha de Aplicativo (Application Password).',
    }
  }

  const authHeader = buildWpAuthHeader(username, appPassword)
  try {
    const { data } = await wpFetchJson<any>(
      `${clean}/wp-json/wp/v2/users/me?context=edit`,
      { headers: { Authorization: authHeader } },
      15000
    )

    const caps = data?.capabilities || {}
    const canPublish = Boolean(caps.publish_posts || caps.edit_posts || caps.administrator)
    const canUpload = Boolean(caps.upload_files || caps.administrator)

    if (!canPublish) {
      return {
        ok: false,
        siteInfo,
        authenticated: true,
        error: `Conectado como "${decodeHtmlEntities(data.name || username)}", mas este usuário não tem permissão no WordPress para criar/publicar posts (mude o perfil dele para Autor, Editor ou Administrador).`,
      }
    }

    return {
      ok: true,
      siteInfo,
      authenticated: true,
      user: {
        id: Number(data.id),
        name: decodeHtmlEntities(data.name || ''),
        username: String(data.username || username),
        roles: Array.isArray(data.roles) ? data.roles : [],
        canPublish,
        canUpload,
      },
    }
  } catch (err: any) {
    let friendly = err.message || 'Falha de autenticação no WordPress.'
    if (err.status === 401 || err.status === 403) {
      if (!siteInfo.hasAppPasswords) {
        friendly = siteInfo.hasWordfence
          ? 'As Senhas de Aplicativo estão desativadas neste WordPress (Wordfence detectado). No WP-Admin do site, vá em Wordfence → Login Security → Settings, desative "Disable WordPress application passwords" e gere a senha em Usuários → Perfil.'
          : 'As Senhas de Aplicativo estão desativadas na REST API deste WordPress. Habilite Application Passwords (verifique plugins de segurança ou HTTPS) e gere a senha em Usuários → Perfil.'
      } else {
        friendly =
          'Credenciais rejeitadas (401/403). Use uma Senha de Aplicativo gerada em Usuários → Perfil → Senhas de Aplicativo no WordPress (em servidor Apache, confirme também se o cabeçalho HTTP Authorization não está bloqueado no .htaccess).'
      }
    }
    return {
      ok: false,
      siteInfo,
      authenticated: false,
      error: friendly,
    }
  }
}

function guessExtensionFromMime(mime: string): string {
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('gif')) return 'gif'
  if (mime.includes('svg')) return 'svg'
  return 'jpg'
}

function sanitizeFilename(rawName: string, mime: string): string {
  const base =
    rawName.split('?')[0].split('#')[0].split('/').pop() || 'imagem'

  const cleaned = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  if (/\.[a-zA-Z0-9]{2,5}$/.test(cleaned)) {
    return cleaned.slice(0, 120)
  }
  return `${cleaned || 'imagem'}.${guessExtensionFromMime(mime)}`
}

export async function uploadRemoteImageToTargetWp(params: {
  imageUrl: string
  targetUrl: string
  authHeader: string
  altText?: string
}): Promise<{ id: number; sourceUrl: string }> {
  if (!isAllowedRemoteUrl(params.imageUrl)) {
    throw new Error(`URL de imagem não permitida: ${params.imageUrl}`)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30000)
  let buffer: ArrayBuffer
  let contentType = 'image/jpeg'

  try {
    const downloadRes = await fetch(params.imageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CentralPostsHub/1.0)',
        Accept: 'image/*,*/*;q=0.8',
      },
      signal: controller.signal,
    })

    if (!downloadRes.ok) {
      throw new Error(`Falha ao baixar imagem (${downloadRes.status})`)
    }

    contentType =
      downloadRes.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg'
    if (!contentType.startsWith('image/')) {
      contentType = 'image/jpeg'
    }
    buffer = await downloadRes.arrayBuffer()
  } finally {
    clearTimeout(timer)
  }

  return uploadBufferToTargetWp({
    buffer: Buffer.from(buffer),
    filename: sanitizeFilename(params.imageUrl, contentType),
    contentType,
    targetUrl: params.targetUrl,
    authHeader: params.authHeader,
    altText: params.altText,
  })
}

export async function uploadBufferToTargetWp(params: {
  buffer: Buffer
  filename: string
  contentType: string
  targetUrl: string
  authHeader: string
  altText?: string
}): Promise<{ id: number; sourceUrl: string }> {
  const cleanTarget = normalizeBaseUrl(params.targetUrl)
  const safeName = sanitizeFilename(params.filename, params.contentType)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45000)

  const sendMultipart = () => {
    const fd = new FormData()
    const blob = new Blob([new Uint8Array(params.buffer)], {
      type: params.contentType || 'application/octet-stream',
    })
    fd.append('file', blob, safeName)
    return fetch(`${cleanTarget}/wp-json/wp/v2/media`, {
      method: 'POST',
      headers: {
        ...DEFAULT_HEADERS,
        Authorization: params.authHeader,
      },
      body: fd,
      signal: controller.signal,
    })
  }

  const sendRawBinary = () =>
    fetch(`${cleanTarget}/wp-json/wp/v2/media`, {
      method: 'POST',
      headers: {
        ...DEFAULT_HEADERS,
        Authorization: params.authHeader,
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Content-Type': params.contentType,
      },
      body: new Uint8Array(params.buffer),
      signal: controller.signal,
    })

  try {
    // Multipart avoids Apache/ModSecurity HTTP 406 blocks on raw binary WebP/image bodies
    let uploadRes = await sendMultipart()
    if (!uploadRes.ok && (uploadRes.status === 400 || uploadRes.status === 415)) {
      uploadRes = await sendRawBinary()
    }

    const text = await uploadRes.text()
    let data: any = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }

    if (!uploadRes.ok || !data?.id) {
      throw new Error(
        data?.message || `Erro ao enviar imagem ao WordPress destino (HTTP ${uploadRes.status})`
      )
    }

    if (params.altText && params.altText.trim()) {
      fetch(`${cleanTarget}/wp-json/wp/v2/media/${data.id}`, {
        method: 'POST',
        headers: {
          ...DEFAULT_HEADERS,
          Authorization: params.authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ alt_text: params.altText.trim().slice(0, 200) }),
      }).catch(() => {})
    }

    return {
      id: Number(data.id),
      sourceUrl: String(data.source_url || ''),
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function resolveTargetTagIds(
  targetUrl: string,
  authHeader: string,
  tagNames: string[]
): Promise<number[]> {
  const cleanTarget = normalizeBaseUrl(targetUrl)
  const ids: number[] = []
  const uniqueNames = Array.from(
    new Set(tagNames.map((t) => t.trim()).filter(Boolean))
  ).slice(0, 15)

  for (const name of uniqueNames) {
    try {
      const { data: found } = await wpFetchJson<any[]>(
        `${cleanTarget}/wp-json/wp/v2/tags?search=${encodeURIComponent(name)}&per_page=10`,
        { headers: { Authorization: authHeader } },
        10000
      )
      const exact = (Array.isArray(found) ? found : []).find(
        (t) => decodeHtmlEntities(t.name || '').toLowerCase() === name.toLowerCase()
      )
      if (exact?.id) {
        ids.push(Number(exact.id))
        continue
      }

      const { data: created } = await wpFetchJson<any>(
        `${cleanTarget}/wp-json/wp/v2/tags`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name }),
        },
        10000
      )
      if (created?.id) {
        ids.push(Number(created.id))
      }
    } catch {
      // Ignore tag creation permission errors
    }
  }

  return ids
}

export async function upsertTargetWpPost(params: {
  targetUrl: string
  authHeader: string
  existingPostId?: number | null
  title: string
  content: string
  excerpt?: string
  slug?: string
  status: 'publish' | 'draft' | 'future' | 'pending'
  date?: string
  categories?: number[]
  tags?: number[]
  featuredMediaId?: number
  author?: number
}) {
  const cleanTarget = normalizeBaseUrl(params.targetUrl)
  const payload: Record<string, any> = {
    title: params.title,
    content: params.content,
    status: params.status,
  }

  if (params.excerpt !== undefined) payload.excerpt = params.excerpt
  if (params.slug && params.slug.trim()) payload.slug = params.slug.trim()
  if (params.date) payload.date = params.date
  if (params.categories && params.categories.length > 0) {
    payload.categories = Array.from(new Set(params.categories))
  }
  if (params.tags && params.tags.length > 0) {
    payload.tags = Array.from(new Set(params.tags))
  }
  if (params.featuredMediaId && params.featuredMediaId > 0) {
    payload.featured_media = params.featuredMediaId
  }
  const requestedAuthor = Boolean(params.author && params.author > 0)
  if (requestedAuthor) {
    payload.author = params.author
  }

  const endpoint =
    params.existingPostId && params.existingPostId > 0
      ? `${cleanTarget}/wp-json/wp/v2/posts/${params.existingPostId}`
      : `${cleanTarget}/wp-json/wp/v2/posts`

  const sendPost = (bodyObj: Record<string, any>) =>
    wpFetchJson<any>(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: params.authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyObj),
      },
      30000
    )

  let data: any
  let authorAssigned = requestedAuthor

  try {
    ;({ data } = await sendPost(payload))
  } catch (err: any) {
    const isAuthorPermErr =
      requestedAuthor &&
      (err?.status === 401 ||
        err?.status === 403 ||
        err?.code === 'rest_cannot_edit_others' ||
        /author|outros/i.test(String(err?.message || '')))
    if (isAuthorPermErr) {
      try {
        delete payload.author
        authorAssigned = false
        ;({ data } = await sendPost(payload))
      } catch (retryErr: any) {
        if (retryErr?.code === 'rest_cannot_create' || retryErr?.status === 401) {
          throw new Error(
            'Credenciais rejeitadas ou usuário sem permissão para criar posts (401). Em Portais Conectados, use uma Senha de Aplicativo válida e usuário com perfil Autor, Editor ou Administrador.'
          )
        }
        throw retryErr
      }
    } else {
      if (err?.code === 'rest_cannot_create' || err?.status === 401) {
        throw new Error(
          'Credenciais rejeitadas ou usuário sem permissão para criar posts (401). Em Portais Conectados, use uma Senha de Aplicativo válida e usuário com perfil Autor, Editor ou Administrador.'
        )
      }
      throw err
    }
  }

  invalidateTargetIndexCache(cleanTarget)

  return {
    id: Number(data.id),
    slug: String(data.slug || ''),
    link: String(data.link || ''),
    status: String(data.status || params.status),
    date: String(data.date || ''),
    authorAssigned,
  }
}
