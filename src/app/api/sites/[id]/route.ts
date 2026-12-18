import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { normalizeBaseUrl } from '@/lib/url-utils'
import { sanitizeSiteForClient } from '@/lib/site-serializer'

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const existing = await prisma.site.findUnique({ where: { id: params.id } })
    if (!existing) {
      return NextResponse.json({ error: 'Portal não encontrado.' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const data: Record<string, any> = {}

    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (typeof body.baseUrl === 'string' && body.baseUrl.trim()) {
      data.baseUrl = normalizeBaseUrl(body.baseUrl)
    }
    if (['WORDPRESS', 'WEBCO_ADMIN', 'INTERNAL_NEXT', 'CUSTOM_WEBHOOK'].includes(body.kind)) {
      data.kind = body.kind
    }
    if (['TARGET', 'SOURCE', 'BOTH'].includes(body.role)) {
      data.role = body.role
    }
    if (typeof body.active === 'boolean') data.active = body.active
    if (typeof body.publishEnabled === 'boolean') {
      data.publishEnabled = body.publishEnabled
    }
    if (typeof body.wpUsername === 'string') data.wpUsername = body.wpUsername.trim()
    if (typeof body.wpAppPassword === 'string' && body.wpAppPassword.trim()) {
      data.wpAppPassword = body.wpAppPassword.trim()
    }
    if (body.wpDefaultAuthorId !== undefined) {
      data.wpDefaultAuthorId = body.wpDefaultAuthorId
        ? Number(body.wpDefaultAuthorId)
        : null
    }
    if (['CONTENT_TOP', 'CONTENT_BOTTOM', 'WP_USER_ONLY'].includes(body.wpAuthorDisplay)) {
      data.wpAuthorDisplay = String(body.wpAuthorDisplay)
    }
    if (typeof body.apiEndpoint === 'string') {
      data.apiEndpoint = body.apiEndpoint.trim() || '/api/integrations/central-posts'
    }
    if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
      data.apiKey = body.apiKey.trim()
    }
    if (body.customHeaders && typeof body.customHeaders === 'object') {
      data.customHeadersJson = JSON.stringify(body.customHeaders)
    }
    if (body.defaultStatus === 'publish' || body.defaultStatus === 'draft') {
      data.defaultStatus = body.defaultStatus
    }
    if (body.defaultDateMode === 'now' || body.defaultDateMode === 'original') {
      data.defaultDateMode = body.defaultDateMode
    }
    if (typeof body.rehostImages === 'boolean') data.rehostImages = body.rehostImages
    if (typeof body.syncTags === 'boolean') data.syncTags = body.syncTags
    if (body.fallbackCategoryId !== undefined) {
      const fb = String(body.fallbackCategoryId || '').trim()
      data.fallbackCategoryId = fb.includes('@') ? '' : fb
    }
    if (typeof body.alwaysIncludeFallback === 'boolean') {
      data.alwaysIncludeFallback = body.alwaysIncludeFallback
    }
    if (body.categoryMapping && typeof body.categoryMapping === 'object') {
      data.categoryMappingJson = JSON.stringify(body.categoryMapping)
    }

    const updated = await prisma.site.update({
      where: { id: params.id },
      data,
    })

    return NextResponse.json({ ok: true, site: sanitizeSiteForClient(updated) })
  } catch (err) {
    console.error('Update site error:', err)
    return NextResponse.json({ error: 'Erro ao atualizar portal.' }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const deleted = await prisma.site.delete({ where: { id: params.id } })
    await prisma.activityLog.create({
      data: {
        type: 'SITE',
        level: 'WARN',
        message: `Portal "${deleted.name}" removido do painel.`,
      },
    })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Portal não encontrado.' }, { status: 404 })
  }
}
