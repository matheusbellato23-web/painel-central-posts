import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { syncBatchCounters, triggerBatchProcessing } from '@/lib/batch-runner'

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const [batch, sites] = await Promise.all([
    prisma.syncBatch.findUnique({
      where: { id: params.id },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
      },
    }),
    prisma.site.findMany({ select: { id: true, name: true, kind: true, baseUrl: true } }),
  ])

  if (!batch) return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })

  const siteMap = new Map(sites.map((s) => [s.id, s]))
  const enrichedItems = batch.items.map((item) => ({
    ...item,
    targetSiteName: siteMap.get(item.targetSiteId)?.name || 'Destino',
    targetSiteKind: siteMap.get(item.targetSiteId)?.kind || 'WORDPRESS',
    targetSiteBaseUrl: siteMap.get(item.targetSiteId)?.baseUrl || '',
  }))

  return NextResponse.json({
    batch: {
      ...batch,
      items: enrichedItems,
    },
  })
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batch = await prisma.syncBatch.findUnique({ where: { id: params.id } })
  if (!batch) return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })

  const body = await request.json().catch(() => ({}))
  const action = body.action === 'retry_failed' ? 'retry_failed' : 'resume'

  if (action === 'retry_failed') {
    await prisma.syncBatchItem.updateMany({
      where: { batchId: params.id, status: 'FAILED' },
      data: { status: 'PENDING', errorMessage: null },
    })
  } else {
    await prisma.syncBatchItem.updateMany({
      where: { batchId: params.id, status: 'PROCESSING' },
      data: { status: 'PENDING', errorMessage: null },
    })
  }

  await syncBatchCounters(params.id)
  await prisma.syncBatch.update({
    where: { id: params.id },
    data: { status: 'QUEUED', finishedAt: null },
  })

  triggerBatchProcessing(params.id)
  return NextResponse.json({ ok: true })
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batch = await prisma.syncBatch.findUnique({ where: { id: params.id } })
  if (!batch) return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })

  await prisma.syncBatch.update({
    where: { id: params.id },
    data: { status: 'CANCELLED', finishedAt: new Date() },
  })
  return NextResponse.json({ ok: true })
}
