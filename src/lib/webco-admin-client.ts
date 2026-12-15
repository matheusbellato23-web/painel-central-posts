import { normalizeBaseUrl } from '@/lib/url-utils'
import { toBrazilDateTimeLocal } from '@/lib/date'

export interface WebcoAdminCategory {
  id: string
  name: string
  slug: string
}

function extractCookieHeader(headers: Headers): string {
  const anyHeaders = headers as any
  const rawCookies: string[] =
    typeof anyHeaders.getSetCookie === 'function'
      ? anyHeaders.getSetCookie()
      : headers.get('set-cookie')
      ? [headers.get('set-cookie') as string]
      : []

  const pairs: string[] = []
  for (const raw of rawCookies) {
    const firstPart = String(raw || '').split(';')[0]?.trim()
    if (firstPart && firstPart.includes('=')) {
      pairs.push(firstPart)
    }
  }
  return pairs.join('; ')
}

export async function loginWebcoAdmin(
  baseUrl: string,
  email: string,
  password: string
): Promise<string> {
  const clean = normalizeBaseUrl(baseUrl)
  if (!email.trim() || !password.trim()) {
    throw new Error('Informe o e-mail e a senha administrativa do portal interno.')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)

  try {
    const res = await fetch(`${clean}/api/admin/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        email: email.trim(),
        password: password.trim(),
      }),
      cache: 'no-store',
      signal: controller.signal,
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(
        data?.error || `Falha no login do portal interno (HTTP ${res.status}).`
      )
    }

    const cookieHeader = extractCookieHeader(res.headers)
    if (!cookieHeader) {
      throw new Error('Login aceito, mas o portal não retornou cookie de sessão.')
    }
    return cookieHeader
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchWebcoAdminCategories(
  baseUrl: string,
  cookieHeader: string
): Promise<WebcoAdminCategory[]> {
  const clean = normalizeBaseUrl(baseUrl)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)

  try {
    const res = await fetch(`${clean}/api/admin/categories`, {
      headers: {
        Cookie: cookieHeader,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!res.ok) return []
    const data = await res.json().catch(() => [])
    if (!Array.isArray(data)) return []
    return data.map((c: any) => ({
      id: String(c.id),
      name: String(c.name || ''),
      slug: String(c.slug || ''),
    }))
  } finally {
    clearTimeout(timer)
  }
}

export async function testWebcoAdminConnection(
  baseUrl: string,
  email: string,
  password: string
) {
  try {
    const cookie = await loginWebcoAdmin(baseUrl, email, password)
    const categories = await fetchWebcoAdminCategories(baseUrl, cookie)
    return {
      ok: true,
      categories,
      message: `Autenticado no painel admin (${categories.length} editoria(s) carregada(s))`,
    }
  } catch (err: any) {
    return {
      ok: false,
      categories: [] as WebcoAdminCategory[],
      message: err?.message || 'Falha ao conectar no painel admin do site interno.',
    }
  }
}

export async function uploadBufferToWebcoAdmin(params: {
  baseUrl: string
  cookieHeader: string
  buffer: Buffer
  filename: string
  mimeType: string
}): Promise<string> {
  const clean = normalizeBaseUrl(params.baseUrl)
  const fd = new FormData()
  const blob = new Blob([new Uint8Array(params.buffer)], { type: params.mimeType })
  fd.append('file', blob, params.filename)
  fd.append('folder', 'media')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 40000)

  try {
    const res = await fetch(`${clean}/api/admin/upload`, {
      method: 'POST',
      headers: {
        Cookie: params.cookieHeader,
      },
      body: fd,
      signal: controller.signal,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.url) {
      throw new Error(data?.error || `Erro no upload para o portal interno (HTTP ${res.status})`)
    }
    return String(data.url)
  } finally {
    clearTimeout(timer)
  }
}

export async function upsertWebcoAdminPost(params: {
  baseUrl: string
  cookieHeader: string
  existingPostId?: string | null
  title: string
  slug: string
  excerpt: string
  content: string
  coverImage?: string | null
  authorName: string
  categoryIds: string[]
  featured: boolean
  status: 'publish' | 'draft' | 'future'
  publishedAt: Date
}) {
  const clean = normalizeBaseUrl(params.baseUrl)
  const isUpdate = Boolean(params.existingPostId && params.existingPostId.trim())

  const scheduleMode =
    params.status === 'draft'
      ? 'draft'
      : params.status === 'future' || params.publishedAt.getTime() > Date.now() + 60_000
      ? 'schedule'
      : 'now'

  const payload = {
    title: params.title,
    slug: params.slug,
    excerpt: params.excerpt || '',
    content: params.content,
    coverImage: params.coverImage || null,
    authorName: params.authorName,
    categoryId: params.categoryIds[0] || null,
    categoryIds: params.categoryIds,
    featured: params.featured,
    published: scheduleMode !== 'draft',
    scheduleMode,
    publishedAt: toBrazilDateTimeLocal(params.publishedAt),
  }

  const endpoint = isUpdate
    ? `${clean}/api/admin/posts/${encodeURIComponent(params.existingPostId!)}`
    : `${clean}/api/admin/posts`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30000)

  try {
    let res = await fetch(endpoint, {
      method: isUpdate ? 'PUT' : 'POST',
      headers: {
        Cookie: params.cookieHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: controller.signal,
    })

    // If update failed with 404 (post deleted on target), retry as new POST
    if (isUpdate && res.status === 404) {
      res = await fetch(`${clean}/api/admin/posts`, {
        method: 'POST',
        headers: {
          Cookie: params.cookieHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: controller.signal,
      })
    }

    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.post?.id) {
      throw new Error(
        data?.error || `Erro ao publicar no portal interno (HTTP ${res.status}).`
      )
    }

    const post = data.post
    return {
      remotePostId: String(post.id),
      remoteSlug: String(post.slug || params.slug),
      remoteUrl: `${clean}/noticia/${post.slug || params.slug}`,
    }
  } finally {
    clearTimeout(timer)
  }
}
