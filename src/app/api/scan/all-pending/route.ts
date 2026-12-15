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

    const sourceSite = await prisma.site.findUnique({ where: { id: sourceSiteId } })
    if (!sourceSite) {
      return NextResponse.json({ error: 'Portal de origem não encontrado.' }, { status: 400 })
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

    const targetIndex =
      targetSite && targetSite.kind === 'WORDPRESS'
        ? await fetchTargetPostsIndex(targetSite.baseUrl, {
            after,
            authHeader: targetAuthHeader,
            forceRefresh: true,
          }).catch(() => [])
        : []

    const syncedSet = new Set(
      targetSite
        ? (
            await prisma.syncedExternalPost.findMany({
              where: {
                sourceSiteId: sourceSite.id,
                targetSiteId: targetSite.id,
                status: 'SYNCED',
              },
              select: { sourcePostId: true },
            })
          ).map((r) => r.sourcePostId)
        : []
    )

    const items: Array<{ id: number; title: string; date: string }> = []
    let page = 1
    while (page <= 10) {
      const res = await fetchSourcePostsPage({
        sourceUrl: sourceSite.baseUrl,
        after,
        before,
        authorId: authorId && !Number.isNaN(authorId) ? authorId : null,
        categoryId: categoryId && !Number.isNaN(categoryId) ? categoryId : null,
        search,
        page,
        perPage: 100,
      })

      if (res.posts.length === 0) break
      for (const p of res.posts) {
        if (syncedSet.has(p.id)) continue
        if (
          targetIndex.length > 0 &&
          findMatchInTargetIndex({ slug: p.slug, title: p.title }, targetIndex)
        ) {
          continue
        }
        items.push({ id: p.id, title: p.title, date: p.date })
      }
      if (page >= res.totalPages) break
      page++
    }

    return NextResponse.json({ items, totalPending: items.length })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao coletar matérias pendentes.' },
      { status: 500 }
    )
  }
}
