import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { triggerBatchProcessing } from '@/lib/batch-runner'
import { formatBrDateTime } from '@/lib/date'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batches = await prisma.syncBatch.findMany({
    orderBy: { createdAt: 'desc' },
    take: 40,
  })
  return NextResponse.json({ batches })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const kind = body.kind === 'CENTRAL_DISPATCH' ? 'CENTRAL_DISPATCH' : 'WP_REPLICATION'
    const targetSiteIds: string[] = Array.isArray(body.targetSiteIds)
      ? Array.from(new Set(body.targetSiteIds.map(String)))
      : []

    if (targetSiteIds.length === 0) {
      return NextResponse.json(
        { error: 'Selecione ao menos um portal de destino para o lote.' },
        { status: 400 }
      )
    }

    const targetStatus = body.targetStatus === 'publish' ? 'publish' : 'draft'
    const dateMode = ['now', 'original', 'custom'].includes(body.dateMode)
      ? body.dateMode
      : 'now'
    const staggerMinutes = Math.max(0, Math.min(1440, Number(body.staggerMinutes || 0) || 0))
    const rehostInlineImages = body.rehostInlineImages !== false

    const batchItemsData: Array<{
      centralPostId?: string
      sourcePostId?: number
      targetSiteId: string
      sourceTitle: string
      sourceDate: string
      status: string
    }> = []

    if (kind === 'CENTRAL_DISPATCH') {
      const centralPostIds: string[] = Array.isArray(body.centralPostIds)
        ? body.centralPostIds.map(String)
        : []
      if (centralPostIds.length === 0) {
        return NextResponse.json(
          { error: 'Selecione ao menos uma matéria da Central.' },
          { status: 400 }
        )
      }
      const posts = await prisma.centralPost.findMany({
        where: { id: { in: centralPostIds } },
      })
      for (const p of posts) {
        for (const siteId of targetSiteIds) {
          batchItemsData.push({
            centralPostId: p.id,
            targetSiteId: siteId,
            sourceTitle: p.title,
            sourceDate: p.publishedAt.toISOString(),
            status: 'PENDING',
          })
        }
      }
    } else {
      const sourceSiteId = String(body.sourceSiteId || '').trim()
      const items: Array<{ id: number; title?: string; date?: string }> = Array.isArray(
        body.items
      )
        ? body.items
        : []
      if (!sourceSiteId || items.length === 0) {
        return NextResponse.json(
          { error: 'Informe a origem e selecione ao menos uma matéria.' },
          { status: 400 }
        )
      }
      // Chronological oldest -> newest
      const ordered = [...items].sort((a, b) =>
        String(a.date || '').localeCompare(String(b.date || ''))
      )
      for (const item of ordered) {
        for (const siteId of targetSiteIds) {
          batchItemsData.push({
            sourcePostId: Number(item.id),
            targetSiteId: siteId,
            sourceTitle: String(item.title || `Matéria #${item.id}`),
            sourceDate: String(item.date || ''),
            status: 'PENDING',
          })
        }
      }
    }

    const batchName =
      String(body.name || '').trim() ||
      `Lote ${formatBrDateTime(new Date())} (${batchItemsData.length} envio(s))`

    const batch = await prisma.syncBatch.create({
      data: {
        name: batchName,
        kind,
        status: 'QUEUED',
        sourceSiteId: body.sourceSiteId ? String(body.sourceSiteId) : null,
        targetSiteIdsJson: JSON.stringify(targetSiteIds),
        totalItems: batchItemsData.length,
        targetStatus,
        dateMode,
        customStartDate: body.customStartDate ? String(body.customStartDate) : null,
        staggerMinutes,
        rehostInlineImages,
        items: {
          create: batchItemsData,
        },
      },
    })

    triggerBatchProcessing(batch.id)

    return NextResponse.json({ ok: true, batch })
  } catch (err: any) {
    console.error('Create batch error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao criar lote.' },
      { status: 500 }
    )
  }
}
