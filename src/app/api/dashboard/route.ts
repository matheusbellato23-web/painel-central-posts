import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { enforceAutoSyncExpirations } from '@/lib/auto-sync'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  await enforceAutoSyncExpirations()

  const now = new Date()

  const [
    totalPosts,
    publishedPosts,
    scheduledPosts,
    draftPosts,
    sites,
    dispatchesOk,
    dispatchesFailed,
    autoRules,
    recentPosts,
    recentBatches,
    recentLogs,
  ] = await Promise.all([
    prisma.centralPost.count(),
    prisma.centralPost.count({
      where: { status: 'PUBLISHED', publishedAt: { lte: now } },
    }),
    prisma.centralPost.count({
      where: {
        OR: [
          { status: 'SCHEDULED' },
          { status: 'PUBLISHED', publishedAt: { gt: now } },
        ],
      },
    }),
    prisma.centralPost.count({ where: { status: 'DRAFT' } }),
    prisma.site.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        baseUrl: true,
        kind: true,
        role: true,
        active: true,
        wpUsername: true,
        wpAppPassword: true,
        apiKey: true,
        lastTestOk: true,
        lastTestedAt: true,
      },
    }),
    prisma.postDispatch.count({
      where: { state: { in: ['PUBLISHED', 'DRAFT', 'SCHEDULED'] } },
    }),
    prisma.postDispatch.count({ where: { state: 'FAILED' } }),
    prisma.autoSyncRule.findMany({
      include: { sourceSite: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.centralPost.findMany({
      take: 8,
      orderBy: [{ updatedAt: 'desc' }],
      include: {
        dispatches: {
          include: {
            site: { select: { id: true, name: true, slug: true, kind: true } },
          },
        },
      },
    }),
    prisma.syncBatch.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.activityLog.findMany({
      take: 10,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  const targetSites = sites.filter((s) => s.role === 'TARGET' || s.role === 'BOTH')
  const sourceSites = sites.filter((s) => s.role === 'SOURCE' || s.role === 'BOTH')

  const formattedSites = sites.map((s) => {
    const hasCredentials =
      s.kind === 'WORDPRESS' || s.kind === 'WEBCO_ADMIN'
        ? (s.kind === 'WORDPRESS' && s.role === 'SOURCE') ||
          (Boolean(s.wpUsername.trim()) && Boolean(s.wpAppPassword.trim()))
        : Boolean(s.apiKey.trim())
    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      baseUrl: s.baseUrl,
      kind: s.kind,
      role: s.role,
      active: s.active,
      hasCredentials,
      lastTestOk: s.lastTestOk,
      lastTestedAt: s.lastTestedAt,
    }
  })

  return NextResponse.json({
    stats: {
      totalPosts,
      publishedPosts,
      scheduledPosts,
      draftPosts,
      totalSites: sites.length,
      targetSitesCount: targetSites.length,
      sourceSitesCount: sourceSites.length,
      dispatchesOk,
      dispatchesFailed,
      activeAutoRules: autoRules.filter((r) => r.enabled).length,
      totalAutoRules: autoRules.length,
    },
    sites: formattedSites,
    autoRules,
    recentPosts,
    recentBatches,
    recentLogs,
  })
}
