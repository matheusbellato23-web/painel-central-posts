import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { fromBrazilDateTimeLocal } from '@/lib/date'
import { slugify } from '@/lib/formatArticleHtml'
import { dispatchCentralPostToSite } from '@/lib/dispatcher'

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const post = await prisma.centralPost.findUnique({
    where: { id: params.id },
    include: {
      dispatches: {
        include: {
          site: {
            select: {
              id: true,
              name: true,
              slug: true,
              kind: true,
              baseUrl: true,
              cachedCategoriesJson: true,
            },
          },
        },
      },
    },
  })

  if (!post) return NextResponse.json({ error: 'Matéria não encontrada.' }, { status: 404 })
  return NextResponse.json({ post })
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const existing = await prisma.centralPost.findUnique({ where: { id: params.id } })
    if (!existing) {
      return NextResponse.json({ error: 'Matéria não encontrada.' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const data: Record<string, any> = {}

    if (typeof body.title === 'string' && body.title.trim()) data.title = body.title.trim()
    if (typeof body.slug === 'string' && body.slug.trim()) {
      data.slug = slugify(body.slug) || existing.slug
    }
    if (body.excerpt !== undefined) data.excerpt = body.excerpt ? String(body.excerpt).trim() : null
    if (body.contentHtml !== undefined || body.content !== undefined) {
      data.contentHtml = String(body.contentHtml ?? body.content ?? '')
    }
    if (body.coverImage !== undefined) {
      data.coverImage = body.coverImage ? String(body.coverImage).trim() : null
    }
    if (typeof body.authorName === 'string' && body.authorName.trim()) {
      data.authorName = body.authorName.trim()
    }
    if (Array.isArray(body.categories)) {
      data.categoriesJson = JSON.stringify(body.categories.map(String))
    }
    if (Array.isArray(body.tags)) {
      data.tagsJson = JSON.stringify(body.tags.map(String).filter(Boolean))
    }
    if (typeof body.featured === 'boolean') data.featured = body.featured

    const now = new Date()
    const parsedDate = fromBrazilDateTimeLocal(body.publishedAt)

    if (body.publishNow === true) {
      data.status = 'PUBLISHED'
      data.publishedAt = now
    } else if (body.scheduleMode === 'draft') {
      data.status = 'DRAFT'
      if (parsedDate) data.publishedAt = parsedDate
    } else if (body.scheduleMode === 'schedule') {
      const sched = parsedDate || existing.publishedAt
      if (!sched || sched.getTime() <= now.getTime()) {
        return NextResponse.json(
          { error: 'Para agendar, selecione data e hora futura (Horário de Brasília).' },
          { status: 400 }
        )
      }
      data.status = 'SCHEDULED'
      data.publishedAt = sched
    } else if (body.scheduleMode === 'now') {
      const dt = parsedDate || (existing.publishedAt > now ? now : existing.publishedAt)
      data.publishedAt = dt
      data.status = dt.getTime() > now.getTime() + 60_000 ? 'SCHEDULED' : 'PUBLISHED'
    } else if (parsedDate) {
      data.publishedAt = parsedDate
    }

    const updated = await prisma.centralPost.update({
      where: { id: params.id },
      data,
    })

    const dispatchTargets = Array.isArray(body.dispatchTargets) ? body.dispatchTargets : null
    const sendNow = Boolean(body.dispatchNow)
    const dispatchResults: any[] = []

    if (dispatchTargets) {
      for (const t of dispatchTargets) {
        if (!t?.siteId) continue
        const targetScheduled = t.scheduledFor
          ? fromBrazilDateTimeLocal(t.scheduledFor) || updated.publishedAt
          : updated.publishedAt
        const targetStatus =
          t.targetStatus === 'draft'
            ? 'draft'
            : targetScheduled.getTime() > Date.now() + 60_000
            ? 'future'
            : 'publish'

        await prisma.postDispatch.upsert({
          where: { postId_siteId: { postId: updated.id, siteId: String(t.siteId) } },
          create: {
            postId: updated.id,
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

      if (sendNow && dispatchTargets.length > 0) {
        const settled = await Promise.allSettled(
          dispatchTargets
            .filter((t: any) => t?.siteId)
            .map((t: any) => {
              const targetScheduled = t.scheduledFor
                ? fromBrazilDateTimeLocal(t.scheduledFor) || updated.publishedAt
                : updated.publishedAt
              return dispatchCentralPostToSite(updated.id, String(t.siteId), {
                targetStatus: t.targetStatus === 'draft' ? 'draft' : 'publish',
                targetCategoryIds: Array.isArray(t.targetCategoryIds)
                  ? t.targetCategoryIds.map(String)
                  : undefined,
                featuredOnTarget: Boolean(t.featuredOnTarget),
                scheduledFor: targetScheduled,
                updateIfExisting: true,
              })
            })
        )
        for (const r of settled) {
          if (r.status === 'fulfilled') dispatchResults.push(r.value)
        }
      }
    } else if (body.publishNow === true) {
      const existingDispatches = await prisma.postDispatch.findMany({
        where: {
          postId: updated.id,
          state: { in: ['SCHEDULED', 'DRAFT', 'PENDING'] },
        },
        select: { siteId: true, featuredOnTarget: true, targetCategoryIdsJson: true },
      })
      if (existingDispatches.length > 0) {
        const settled = await Promise.allSettled(
          existingDispatches.map((d) => {
            let catIds: string[] | undefined
            try {
              const parsed = JSON.parse(d.targetCategoryIdsJson || '[]')
              if (Array.isArray(parsed) && parsed.length > 0) catIds = parsed.map(String)
            } catch {}
            return dispatchCentralPostToSite(updated.id, d.siteId, {
              targetStatus: 'publish',
              targetCategoryIds: catIds,
              featuredOnTarget: d.featuredOnTarget,
              scheduledFor: now,
              updateIfExisting: true,
            })
          })
        )
        for (const r of settled) {
          if (r.status === 'fulfilled') dispatchResults.push(r.value)
        }
      }
    }

    const fullPost = await prisma.centralPost.findUnique({
      where: { id: updated.id },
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
    console.error('Update post error:', err)
    if (err?.code === 'P2002') {
      return NextResponse.json({ error: 'Slug já em uso por outra matéria.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Erro ao atualizar matéria.' }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    await prisma.centralPost.delete({ where: { id: params.id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Matéria não encontrada.' }, { status: 404 })
  }
}
