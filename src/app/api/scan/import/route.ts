import { NextResponse } from 'next/server'
import { getCurrentAdmin } from '@/lib/auth'
import {
  importWpPostToCentral,
  replicateExternalPostToTargets,
} from '@/lib/dispatcher'

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const sourceSiteId = String(body.sourceSiteId || '').trim()
    const sourcePostId = Number(body.sourcePostId)
    const mode = body.action === 'replicate' ? 'replicate' : 'import'

    if (!sourceSiteId || !sourcePostId || Number.isNaN(sourcePostId)) {
      return NextResponse.json(
        { error: 'Informe o portal de origem e o ID da matéria.' },
        { status: 400 }
      )
    }

    if (mode === 'import') {
      const res = await importWpPostToCentral({
        sourceSiteId,
        sourcePostId,
        status: 'DRAFT',
        userId: admin.userId,
      })
      return NextResponse.json({
        ok: true,
        centralPostId: res.centralPost.id,
        created: res.created,
      })
    }

    const targetSiteIds: string[] = Array.isArray(body.targetSiteIds)
      ? body.targetSiteIds.map(String)
      : []
    if (targetSiteIds.length === 0) {
      return NextResponse.json(
        { error: 'Selecione ao menos um portal de destino.' },
        { status: 400 }
      )
    }

    const rep = await replicateExternalPostToTargets({
      sourceSiteId,
      sourcePostId,
      targetSiteIds,
      targetStatus: body.targetStatus === 'publish' ? 'publish' : 'draft',
      dateMode: body.dateMode === 'original' ? 'original' : 'now',
      rehostInlineImages: body.rehostInlineImages !== false,
      importToCentral: body.importToCentral !== false,
      mode: 'MANUAL',
    })

    return NextResponse.json({
      ok: true,
      centralPostId: rep.centralPostId,
      results: rep.results,
    })
  } catch (err: any) {
    console.error('Import/Replicate error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao processar matéria.' },
      { status: 500 }
    )
  }
}
