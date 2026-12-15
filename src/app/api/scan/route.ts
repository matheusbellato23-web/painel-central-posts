import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import {
  buildWpAuthHeader,
  fetchSourcePostsPage,
  fetchTargetPostsIndex,
  findMatchInTargetIndex,
} from '@/lib/wp-client'

export async function GET(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const { searchParams } = new URL(request.url)
    const sourceSiteId = (searchParams.get('sourceSiteId') || '').trim()
    const targetSiteId = (searchParams.get('targetSiteId') || '').trim()
    const after = searchParams.get('after') || undefined
    const before = searchParams.get('before') || undefined
    const authorParam = searchParams.get('author')
    const categoryParam = searchParams.get('category')
    const search = searchParams.get('search') || undefined
    const statusFilter = searchParams.get('status') || 'all'
    const page = Math.max(1, Number(searchParams.get('page') || '1') || 1)
    const perPage = Math.min(50, Math.max(5, Number(searchParams.get('perPage') || '20') || 20))
    const refresh = searchParams.get('refresh') === '1'

    const sourceSite = sourceSiteId
      ? await prisma.site.findUnique({ where: { id: sourceSiteId } })
      : await prisma.site.findFirst({
          where: { kind: 'WORDPRESS', role: { in: ['SOURCE', 'BOTH'] }, active: true },
        })

    if (!sourceSite) {
      return NextResponse.json(
        { error: 'Nenhum portal WordPress de origem cadastrado.' },
        { status: 400 }
      )
    }

    const targetSite = targetSiteId
      ? await prisma.site.findUnique({ where: { id: targetSiteId } })
      : null

    const authorId =
      authorParam === 'all'
        ? null
        : authorParam
        ? Number(authorParam)
        : sourceSite.wpDefaultAuthorId

    const categoryId = categoryParam && categoryParam !== 'all' ? Number(categoryParam) : null

    const targetAuthHeader =
      targetSite &&
      targetSite.kind === 'WORDPRESS' &&
      targetSite.wpUsername &&
      targetSite.wpAppPassword
        ? buildWpAuthHeader(targetSite.wpUsername, targetSite.wpAppPassword)
        : undefined

    const [scanResult, targetIndex] = await Promise.all([
      fetchSourcePostsPage({
        sourceUrl: sourceSite.baseUrl,
        after,
        before,
        authorId: authorId && !Number.isNaN(authorId) ? authorId : null,
        categoryId: categoryId && !Number.isNaN(categoryId) ? categoryId : null,
        search,
        page,
        perPage,
      }),
      targetSite && targetSite.kind === 'WORDPRESS'
        ? fetchTargetPostsIndex(targetSite.baseUrl, {
            after,
            authHeader: targetAuthHeader,
            forceRefresh: refresh,
          }).catch(() => [])
        : Promise.resolve([]),
    ])

    const sourceIds = scanResult.posts.map((p) => p.id)

    const [syncedRows, importedRows] =
      sourceIds.length > 0
        ? await Promise.all([
            targetSite
              ? prisma.syncedExternalPost.findMany({
                  where: {
                    sourceSiteId: sourceSite.id,
                    targetSiteId: targetSite.id,
                    sourcePostId: { in: sourceIds },
                  },
                })
              : Promise.resolve([]),
            prisma.centralPost.findMany({
              where: {
                originSiteId: sourceSite.id,
                originPostId: { in: sourceIds },
              },
              select: { id: true, originPostId: true, status: true },
            }),
          ])
        : [[], []]

    const syncedMap = new Map(syncedRows.map((r) => [r.sourcePostId, r]))
    const importedMap = new Map(importedRows.map((r) => [r.originPostId, r]))

    const enriched = scanResult.posts.map((post) => {
      const dbSync = syncedMap.get(post.id)
      const centralRef = importedMap.get(post.id)

      if (dbSync && dbSync.status === 'SYNCED') {
        return {
          ...post,
          centralPostId: centralRef?.id || dbSync.centralPostId || null,
          syncState: 'SYNCED_PORTAL' as const,
          remotePostId: dbSync.remotePostId,
          remoteUrl: dbSync.remoteUrl,
          targetStatus: dbSync.targetStatus,
          syncedAt: dbSync.updatedAt.toISOString(),
          errorMessage: dbSync.errorMessage,
        }
      }

      if (targetIndex.length > 0) {
        const match = findMatchInTargetIndex(
          { slug: post.slug, title: post.title },
          targetIndex
        )
        if (match) {
          return {
            ...post,
            centralPostId: centralRef?.id || null,
            syncState: 'EXISTS_TARGET' as const,
            remotePostId: String(match.id),
            remoteUrl: match.link,
            targetStatus: match.status,
            syncedAt: match.date,
            errorMessage: null,
          }
        }
      }

      if (dbSync && dbSync.status === 'FAILED') {
        return {
          ...post,
          centralPostId: centralRef?.id || null,
          syncState: 'FAILED' as const,
          remotePostId: null,
          remoteUrl: null,
          targetStatus: null,
          syncedAt: dbSync.updatedAt.toISOString(),
          errorMessage: dbSync.errorMessage,
        }
      }

      return {
        ...post,
        centralPostId: centralRef?.id || null,
        syncState: 'PENDING' as const,
        remotePostId: null,
        remoteUrl: null,
        targetStatus: null,
        syncedAt: null,
        errorMessage: null,
      }
    })

    const filtered = enriched.filter((item) => {
      if (statusFilter === 'pending') {
        return item.syncState === 'PENDING' || item.syncState === 'FAILED'
      }
      if (statusFilter === 'synced') {
        return item.syncState === 'SYNCED_PORTAL' || item.syncState === 'EXISTS_TARGET'
      }
      return true
    })

    return NextResponse.json({
      posts: filtered,
      page: scanResult.page,
      perPage,
      total: scanResult.total,
      totalPages: scanResult.totalPages,
      pageSummary: {
        pending: enriched.filter(
          (p) => p.syncState === 'PENDING' || p.syncState === 'FAILED'
        ).length,
        synced: enriched.filter(
          (p) => p.syncState === 'SYNCED_PORTAL' || p.syncState === 'EXISTS_TARGET'
        ).length,
      },
    })
  } catch (err: any) {
    console.error('Scan error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao varrer WordPress origem.' },
      { status: 500 }
    )
  }
}
