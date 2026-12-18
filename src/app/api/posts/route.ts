import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { fromBrazilDateTimeLocal } from '@/lib/date'
import { slugify } from '@/lib/formatArticleHtml'
import { dispatchCentralPostToSite } from '@/lib/dispatcher'

export async function GET(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const search = (searchParams.get('search') || '').trim()
  const status = (searchParams.get('status') || 'ALL').toUpperCase()
  const siteId = (searchParams.get('siteId') || '').trim()
  const now = new Date()

  const where: any = {}
  if (search) {
    where.OR = [
      { title: { contains: search } },
      { excerpt: { contains: search } },
    ]
  }
  if (status === 'DRAFT') {
    where.status = 'DRAFT'
  } else if (status === 'PUBLISHED') {
    where.status = { in: ['PUBLISHED', 'SCHEDULED'] }
    where.publishedAt = { lte: now }
  } else if (status === 'SCHEDULED') {
    where.status = { in: ['PUBLISHED', 'SCHEDULED'] }
    where.publishedAt = { gt: now }
  }
  if (siteId) {
    where.dispatches = { some: { siteId } }
  }

  const [posts, scheduledCount] = await Promise.all([
    prisma.centralPost.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        dispatches: {
          include: {
            site: {
              select: { id: true, name: true, slug: true, kind: true, baseUrl: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
    prisma.centralPost.count({
      where: {
        status: { in: ['PUBLISHED', 'SCHEDULED'] },
        publishedAt: { gt: now },
      },
    }),
  ])

  return NextResponse.json({ posts, scheduledCount })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const title = String(body.title || '').trim()
    const contentHtml = String(body.contentHtml || body.content || '')
    const excerpt = body.excerpt ? String(body.excerpt).trim() : null
    const coverImage = body.coverImage ? String(body.coverImage).trim() : null
    const authorName = String(body.authorName || admin.name || 'Redação').trim()
    const categories = Array.isArray(body.categories) ? body.categories.map(String) : []
    const tags = Array.isArray(body.tags) ? body.tags.map(String).filter(Boolean) : []
    const featured = Boolean(body.featured)
    const scheduleMode = String(body.scheduleMode || 'now')

    if (!title) {
      return NextResponse.json({ error: 'Título da matéria é obrigatório.' }, { status: 400 })
    }

    const plainText = contentHtml.replace(/<[^>]+>/g, '').trim()
    const hasMedia = /<(img|video|iframe)\b/i.test(contentHtml)
    if (!plainText && !hasMedia && scheduleMode !== 'draft') {
      return NextResponse.json(
        { error: 'Escreva o conteúdo ou adicione mídia antes de publicar.' },
        { status: 400 }
      )
    }

    const now = new Date()
    const parsedDate = fromBrazilDateTimeLocal(body.publishedAt)
    let status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' = 'PUBLISHED'
    let publishedAt = parsedDate || now

    if (scheduleMode === 'draft' || body.published === false) {
      status = 'DRAFT'
    } else if (scheduleMode === 'schedule') {
      if (!parsedDate || parsedDate.getTime() <= now.getTime()) {
        return NextResponse.json(
          { error: 'Para agendar, selecione uma data e hora futura (Horário de Brasília).' },
          { status: 400 }
        )
      }
      status = 'SCHEDULED'
      publishedAt = parsedDate
    } else {
      status = publishedAt.getTime() > now.getTime() + 60_000 ? 'SCHEDULED' : 'PUBLISHED'
    }

    const finalSlug = slugify(String(body.slug || title)) || `materia-${Date.now()}`

    const dbUser = await prisma.user.findUnique({
      where: { id: admin.userId },
      select: { id: true },
    })

    const post = await prisma.centralPost.create({
      data: {
        title,
        slug: finalSlug,
        excerpt,
        contentHtml,
        coverImage,
        authorName,
        categoriesJson: JSON.stringify(categories),
        tagsJson: JSON.stringify(tags),
        featured,
        status,
        publishedAt,
        originType: 'MANUAL',
        userId: dbUser?.id || null,
      },
    })

    // Save selected target sites or run immediate dispatch if requested
    const dispatchTargets = Array.isArray(body.dispatchTargets) ? body.dispatchTargets : []
    const sendNow = Boolean(body.dispatchNow)
    const dispatchResults: any[] = []

    if (dispatchTargets.length > 0) {
      for (const t of dispatchTargets) {
        if (!t?.siteId) continue
        const targetScheduled = t.scheduledFor
          ? fromBrazilDateTimeLocal(t.scheduledFor) || publishedAt
          : publishedAt
        const targetStatus =
          t.targetStatus === 'draft'
            ? 'draft'
            : targetScheduled.getTime() > Date.now() + 60_000
            ? 'future'
            : 'publish'

        await prisma.postDispatch.upsert({
          where: { postId_siteId: { postId: post.id, siteId: String(t.siteId) } },
          create: {
            postId: post.id,
            siteId: String(t.siteId),
            targetStatus,
            targetCategoryIdsJson: JSON.stringify(
              Array.isArray(t.targetCategoryIds) ? t.targetCategoryIds.map(String) : []
            ),
            featuredOnTarget: Boolean(t.featuredOnTarget),
            scheduledFor: targetScheduled,
            state: 'PENDING',
          },
          update: {
            targetStatus,
            targetCategoryIdsJson: JSON.stringify(
              Array.isArray(t.targetCategoryIds) ? t.targetCategoryIds.map(String) : []
            ),
            featuredOnTarget: Boolean(t.featuredOnTarget),
            scheduledFor: targetScheduled,
          },
        })
      }

      if (sendNow) {
        const settled = await Promise.allSettled(
          dispatchTargets
            .filter((t: any) => t?.siteId)
            .map((t: any) => {
              const targetScheduled = t.scheduledFor
                ? fromBrazilDateTimeLocal(t.scheduledFor) || publishedAt
                : publishedAt
              return dispatchCentralPostToSite(post.id, String(t.siteId), {
                targetStatus: t.targetStatus === 'draft' ? 'draft' : 'publish',
                targetCategoryIds: Array.isArray(t.targetCategoryIds)
                  ? t.targetCategoryIds.map(String)
                  : undefined,
                featuredOnTarget: Boolean(t.featuredOnTarget),
                scheduledFor: targetScheduled,
              })
            })
        )
        for (const r of settled) {
          if (r.status === 'fulfilled') dispatchResults.push(r.value)
        }
      }
    }

    const fullPost = await prisma.centralPost.findUnique({
      where: { id: post.id },
      include: {
        dispatches: {
          include: {
            site: { select: { id: true, name: true, slug: true, kind: true, baseUrl: true } },
          },
        },
      },
    })

    return NextResponse.json({
      ok: true,
      post: fullPost,
      dispatchResults,
    })
  } catch (err: any) {
    console.error('Create post error:', err)
    if (err?.code === 'P2002') {
      return NextResponse.json(
        { error: 'Já existe uma matéria com esse slug. Altere o slug.' },
        { status: 409 }
      )
    }
    return NextResponse.json({ error: 'Erro ao salvar matéria.' }, { status: 500 })
  }
}
