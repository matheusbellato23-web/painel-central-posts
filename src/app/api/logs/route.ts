import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'

export async function GET(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const limit = Math.min(200, Math.max(10, Number(searchParams.get('limit') || '80') || 80))

  const [logs, syncedExternal] = await Promise.all([
    prisma.activityLog.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.syncedExternalPost.findMany({
      take: limit,
      orderBy: { updatedAt: 'desc' },
    }),
  ])

  const sites = await prisma.site.findMany({
    select: { id: true, name: true, baseUrl: true, kind: true },
  })
  const siteMap = new Map(sites.map((s) => [s.id, s]))

  const enrichedExternal = syncedExternal.map((item) => ({
    ...item,
    sourceSiteName: siteMap.get(item.sourceSiteId)?.name || 'Origem',
    targetSiteName: siteMap.get(item.targetSiteId)?.name || 'Destino',
    targetBaseUrl: siteMap.get(item.targetSiteId)?.baseUrl || '',
    targetKind: siteMap.get(item.targetSiteId)?.kind || 'WORDPRESS',
  }))

  return NextResponse.json({ logs, syncedExternal: enrichedExternal })
}
