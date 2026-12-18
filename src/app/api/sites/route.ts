import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { slugify } from '@/lib/formatArticleHtml'
import { normalizeBaseUrl } from '@/lib/url-utils'
import { sanitizeSiteForClient } from '@/lib/site-serializer'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const [sites, groups] = await Promise.all([
    prisma.site.findMany({ orderBy: { name: 'asc' } }),
    prisma.portalGroup.findMany({
      include: { members: { select: { siteId: true } } },
      orderBy: { name: 'asc' },
    }),
  ])

  return NextResponse.json({
    sites: sites.map(sanitizeSiteForClient),
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      slug: g.slug,
      description: g.description,
      siteIds: g.members.map((m) => m.siteId),
    })),
  })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const name = String(body.name || '').trim()
    const baseUrl = normalizeBaseUrl(String(body.baseUrl || ''))
    const kind = ['WORDPRESS', 'WEBCO_ADMIN', 'INTERNAL_NEXT', 'CUSTOM_WEBHOOK'].includes(body.kind)
      ? String(body.kind)
      : 'WORDPRESS'
    const role = ['TARGET', 'SOURCE', 'BOTH'].includes(body.role)
      ? String(body.role)
      : 'TARGET'

    if (!name || !baseUrl) {
      return NextResponse.json(
        { error: 'Informe o nome do portal e a URL base.' },
        { status: 400 }
      )
    }

    const baseSlug = slugify(body.slug || name) || `portal-${Date.now()}`
    let finalSlug = baseSlug
    const exists = await prisma.site.findUnique({ where: { slug: finalSlug } })
    if (exists) {
      finalSlug = `${baseSlug}-${Date.now().toString().slice(-4)}`
    }

    const apiKey =
      String(body.apiKey || '').trim() ||
      (kind === 'INTERNAL_NEXT' ? `webco_${crypto.randomBytes(16).toString('hex')}` : '')

    const site = await prisma.site.create({
      data: {
        name,
        slug: finalSlug,
        baseUrl,
        kind,
        role,
        active: body.active !== false,
        publishEnabled: body.publishEnabled !== false,
        wpUsername: String(body.wpUsername || '').trim(),
        wpAppPassword: String(body.wpAppPassword || '').trim(),
        wpDefaultAuthorId: body.wpDefaultAuthorId ? Number(body.wpDefaultAuthorId) : null,
        wpAuthorDisplay: ['CONTENT_TOP', 'CONTENT_BOTTOM', 'WP_USER_ONLY'].includes(
          body.wpAuthorDisplay
        )
          ? String(body.wpAuthorDisplay)
          : 'CONTENT_TOP',
        apiEndpoint:
          String(body.apiEndpoint || '').trim() || '/api/integrations/central-posts',
        apiKey,
        customHeadersJson: JSON.stringify(body.customHeaders || {}),
        defaultStatus: body.defaultStatus === 'publish' ? 'publish' : 'draft',
        defaultDateMode: body.defaultDateMode === 'original' ? 'original' : 'now',
        rehostImages: body.rehostImages !== false,
        syncTags: body.syncTags !== false,
        fallbackCategoryId: String(body.fallbackCategoryId || '').includes('@')
          ? ''
          : String(body.fallbackCategoryId || '').trim(),
        alwaysIncludeFallback: body.alwaysIncludeFallback !== false,
        categoryMappingJson: JSON.stringify(body.categoryMapping || {}),
      },
    })

    await prisma.activityLog.create({
      data: {
        type: 'SITE',
        level: 'INFO',
        message: `Portal "${site.name}" (${site.kind}) adicionado como ${site.role}.`,
      },
    })

    return NextResponse.json({ ok: true, site: sanitizeSiteForClient(site) })
  } catch (err: any) {
    console.error('Create site error:', err)
    return NextResponse.json({ error: 'Erro ao cadastrar portal.' }, { status: 500 })
  }
}
