import { normalizeBaseUrl } from '@/lib/url-utils'

export interface InternalCategoryItem {
  id: string
  name: string
  slug: string
}

export interface InternalDispatchPayload {
  action: 'upsert'
  externalId: string
  remotePostId?: string | null
  title: string
  slug: string
  excerpt: string
  contentHtml: string
  coverImageUrl?: string | null
  coverImageBase64?: {
    filename: string
    mimeType: string
    base64: string
  } | null
  inlineImages?: Array<{
    originalUrl: string
    filename: string
    mimeType: string
    base64: string
  }>
  authorName: string
  categories: string[] // category IDs or slugs on target site
  tags: string[]
  featured: boolean
  status: 'publish' | 'draft' | 'future'
  publishedAt: string // ISO string
}

export interface InternalDispatchResponse {
  ok: boolean
  remotePostId: string
  remoteSlug: string
  remoteUrl: string
  status: string
}

function joinEndpoint(baseUrl: string, endpoint: string): string {
  const cleanBase = normalizeBaseUrl(baseUrl)
  if (!endpoint) return `${cleanBase}/api/integrations/central-posts`
  if (/^https?:\/\//i.test(endpoint)) return endpoint
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
  return `${cleanBase}${path}`
}

function buildAuthHeaders(apiKey: string, customHeadersJson?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (apiKey && apiKey.trim()) {
    headers['X-API-Key'] = apiKey.trim()
    headers['Authorization'] = `Bearer ${apiKey.trim()}`
  }
  if (customHeadersJson) {
    try {
      const parsed = JSON.parse(customHeadersJson)
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && k.trim()) {
            headers[k.trim()] = v
          }
        }
      }
    } catch {
      // Ignore malformed custom headers
    }
  }
  return headers
}

export async function testInternalSiteConnection(params: {
  baseUrl: string
  apiEndpoint: string
  apiKey: string
  customHeadersJson?: string
}): Promise<{
  ok: boolean
  siteName?: string
  categories: InternalCategoryItem[]
  error?: string
}> {
  const endpoint = joinEndpoint(params.baseUrl, params.apiEndpoint)
  const metaUrl = endpoint.endsWith('/meta') ? endpoint : `${endpoint.replace(/\/+$/, '')}/meta`
  const headers = buildAuthHeaders(params.apiKey, params.customHeadersJson)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)

  try {
    const res = await fetch(metaUrl, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: controller.signal,
    })

    const text = await res.text()
    let data: any = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }

    if (!res.ok) {
      return {
        ok: false,
        categories: [],
        error:
          data?.error ||
          data?.message ||
          `Endpoint respondeu HTTP ${res.status}. Verifique se o conector foi instalado no site interno e se a API Key confere.`,
      }
    }

    const categories: InternalCategoryItem[] = Array.isArray(data?.categories)
      ? data.categories.map((c: any) => ({
          id: String(c.id || c.slug || ''),
          name: String(c.name || c.slug || ''),
          slug: String(c.slug || c.id || ''),
        }))
      : []

    return {
      ok: true,
      siteName: data?.siteName || undefined,
      categories,
    }
  } catch (err: any) {
    return {
      ok: false,
      categories: [],
      error:
        err?.name === 'AbortError'
          ? 'Tempo esgotado ao conectar ao site interno.'
          : err?.message || 'Não foi possível alcançar o endpoint do site interno.',
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function dispatchToInternalSite(params: {
  baseUrl: string
  apiEndpoint: string
  apiKey: string
  customHeadersJson?: string
  payload: InternalDispatchPayload
}): Promise<InternalDispatchResponse> {
  const endpoint = joinEndpoint(params.baseUrl, params.apiEndpoint)
  const headers = buildAuthHeaders(params.apiKey, params.customHeadersJson)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 35000)

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(params.payload),
      cache: 'no-store',
      signal: controller.signal,
    })

    const text = await res.text()
    let data: any = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }

    if (!res.ok) {
      throw new Error(
        data?.error || data?.message || `Site interno retornou erro HTTP ${res.status}`
      )
    }

    const remotePostId = String(data?.post?.id || data?.remotePostId || data?.id || '')
    const remoteSlug = String(data?.post?.slug || data?.remoteSlug || params.payload.slug)
    const cleanBase = normalizeBaseUrl(params.baseUrl)
    const remoteUrl = String(
      data?.remoteUrl ||
        data?.url ||
        data?.post?.url ||
        (remoteSlug ? `${cleanBase}/noticia/${remoteSlug}` : cleanBase)
    )

    return {
      ok: true,
      remotePostId,
      remoteSlug,
      remoteUrl,
      status: String(data?.status || params.payload.status),
    }
  } finally {
    clearTimeout(timer)
  }
}

export function generateLavrasConnectorSnippet(apiKey: string): string {
  return `// 1) No .env do portal interno (ex.: Lavras Notícias), adicione:
// CENTRAL_POSTS_API_KEY="${apiKey || 'gere-uma-chave-secreta-aqui'}"

// 2) Crie: src/app/api/integrations/central-posts/meta/route.ts
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(request: Request) {
  const key = request.headers.get('x-api-key') || request.headers.get('authorization')?.replace(/^Bearer\\s+/i, '')
  if (!process.env.CENTRAL_POSTS_API_KEY || key !== process.env.CENTRAL_POSTS_API_KEY) {
    return NextResponse.json({ error: 'API Key inválida' }, { status: 401 })
  }
  const categories = await prisma.category.findMany({
    select: { id: true, name: true, slug: true },
    orderBy: { order: 'asc' },
  })
  return NextResponse.json({ ok: true, siteName: process.env.NEXT_PUBLIC_SITE_URL || 'Portal Interno', categories })
}

// 3) Crie: src/app/api/integrations/central-posts/route.ts
import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import { prisma } from '@/lib/prisma'

async function saveBase64Media(media: { filename: string; mimeType: string; base64: string }) {
  const dir = path.join(process.cwd(), 'public', 'uploads', 'media')
  await mkdir(dir, { recursive: true })
  const safeName = \`\${Date.now()}-\${media.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}\`
  await writeFile(path.join(dir, safeName), Buffer.from(media.base64, 'base64'))
  return \`/api/uploads/media/\${safeName}\`
}

export async function POST(request: Request) {
  const key = request.headers.get('x-api-key') || request.headers.get('authorization')?.replace(/^Bearer\\s+/i, '')
  if (!process.env.CENTRAL_POSTS_API_KEY || key !== process.env.CENTRAL_POSTS_API_KEY) {
    return NextResponse.json({ error: 'API Key inválida' }, { status: 401 })
  }

  const body = await request.json()
  let coverImage = body.coverImageUrl || null
  if (body.coverImageBase64?.base64) {
    coverImage = await saveBase64Media(body.coverImageBase64)
  }

  let content = String(body.contentHtml || '')
  if (Array.isArray(body.inlineImages)) {
    for (const img of body.inlineImages) {
      if (img?.base64 && img?.originalUrl) {
        const localUrl = await saveBase64Media(img)
        content = content.split(img.originalUrl).join(localUrl)
      }
    }
  }

  const allCats = await prisma.category.findMany()
  const requested = Array.isArray(body.categories) ? body.categories.map(String) : []
  const matchedCats = allCats.filter((c) => requested.includes(c.id) || requested.includes(c.slug))
  const primaryCat = matchedCats[0] || allCats.find((c) => c.slug === 'todas-as-noticias') || allCats[0]

  const published = body.status !== 'draft'
  const publishedAt = body.publishedAt ? new Date(body.publishedAt) : new Date()

  const existing = body.remotePostId
    ? await prisma.post.findUnique({ where: { id: String(body.remotePostId) } })
    : await prisma.post.findUnique({ where: { slug: String(body.slug) } })

  const post = existing
    ? await prisma.post.update({
        where: { id: existing.id },
        data: {
          title: body.title,
          excerpt: body.excerpt || null,
          content,
          coverImage,
          authorName: body.authorName || 'Redação',
          featured: Boolean(body.featured),
          published,
          publishedAt,
          categoryId: primaryCat?.id || null,
          categories: { set: matchedCats.map((c) => ({ id: c.id })) },
        },
      })
    : await prisma.post.create({
        data: {
          title: body.title,
          slug: body.slug,
          excerpt: body.excerpt || null,
          content,
          coverImage,
          authorName: body.authorName || 'Redação',
          featured: Boolean(body.featured),
          published,
          publishedAt,
          categoryId: primaryCat?.id || null,
          categories: { connect: matchedCats.map((c) => ({ id: c.id })) },
        },
      })

  revalidatePath('/')
  revalidatePath(\`/noticia/\${post.slug}\`)
  return NextResponse.json({
    ok: true,
    remotePostId: post.id,
    remoteSlug: post.slug,
    remoteUrl: \`\${(process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\\/+$/, '')}/noticia/\${post.slug}\`,
    status: published ? 'publish' : 'draft',
  })
}`
}
