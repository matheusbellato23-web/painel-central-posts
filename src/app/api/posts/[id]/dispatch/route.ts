import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { fromBrazilDateTimeLocal } from '@/lib/date'
import { dispatchCentralPostToSite } from '@/lib/dispatcher'

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const post = await prisma.centralPost.findUnique({ where: { id: params.id } })
    if (!post) {
      return NextResponse.json({ error: 'Matéria não encontrada.' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const requestedAuthor =
      typeof body.authorName === 'string' && body.authorName.trim()
        ? body.authorName.trim()
        : null
    if (requestedAuthor && requestedAuthor !== post.authorName) {
      await prisma.centralPost.update({
        where: { id: post.id },
        data: { authorName: requestedAuthor },
      })
    }

    const targets: Array<{
      siteId: string
      targetStatus?: 'publish' | 'draft' | 'future'
      targetCategoryIds?: string[]
      featuredOnTarget?: boolean
      scheduledFor?: string
    }> = Array.isArray(body.targets) ? body.targets : []

    if (targets.length === 0) {
      return NextResponse.json(
        { error: 'Selecione ao menos um portal de destino para envio.' },
        { status: 400 }
      )
    }

    const settled = await Promise.allSettled(
      targets.map((t) =>
        dispatchCentralPostToSite(post.id, String(t.siteId), {
          targetStatus: t.targetStatus,
          targetCategoryIds: t.targetCategoryIds,
          featuredOnTarget: t.featuredOnTarget,
          scheduledFor: t.scheduledFor
            ? fromBrazilDateTimeLocal(t.scheduledFor) || post.publishedAt
            : undefined,
          updateIfExisting: body.updateIfExisting !== false,
        })
      )
    )

    const results = settled.map((r, idx) =>
      r.status === 'fulfilled'
        ? r.value
        : {
            siteId: targets[idx].siteId,
            state: 'FAILED',
            errorMessage: (r.reason as Error)?.message || 'Erro ao enviar',
          }
    )

    return NextResponse.json({ ok: true, results })
  } catch (err: any) {
    console.error('Dispatch error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao enviar matéria para os portais.' },
      { status: 500 }
    )
  }
}
