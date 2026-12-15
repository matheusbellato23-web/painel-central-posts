import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { fromBrazilDateTimeLocal } from '@/lib/date'
import { runAutoSyncRule } from '@/lib/auto-sync'
import { safeJsonParse } from '@/lib/dispatcher'

function computeExpiresAt(preset: string, customUntil?: string | null): Date | null {
  const now = Date.now()
  if (preset === '24h') return new Date(now + 24 * 3600_000)
  if (preset === '3d') return new Date(now + 3 * 24 * 3600_000)
  if (preset === '7d') return new Date(now + 7 * 24 * 3600_000)
  if (preset === '15d') return new Date(now + 15 * 24 * 3600_000)
  if (preset === '30d') return new Date(now + 30 * 24 * 3600_000)
  if (preset === 'custom' && customUntil) {
    return fromBrazilDateTimeLocal(customUntil)
  }
  return null
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const existing = await prisma.autoSyncRule.findUnique({ where: { id: params.id } })
    if (!existing) return NextResponse.json({ error: 'Regra não encontrada.' }, { status: 404 })

    const body = await request.json().catch(() => ({}))
    const data: Record<string, any> = {}

    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (typeof body.sourceSiteId === 'string' && body.sourceSiteId.trim()) {
      data.sourceSiteId = body.sourceSiteId.trim()
    }
    if (body.sourceAuthorId !== undefined) {
      data.sourceAuthorId = body.sourceAuthorId ? Number(body.sourceAuthorId) : null
    }
    if (body.sourceCategoryId !== undefined) {
      data.sourceCategoryId = body.sourceCategoryId ? Number(body.sourceCategoryId) : null
    }
    if (Array.isArray(body.targetSiteIds)) {
      data.targetSiteIdsJson = JSON.stringify(
        Array.from(new Set(body.targetSiteIds.map(String)))
      )
    }
    if (typeof body.importToCentral === 'boolean') {
      data.importToCentral = body.importToCentral
    }
    if (body.defaultStatus === 'publish' || body.defaultStatus === 'draft') {
      data.defaultStatus = body.defaultStatus
    }
    if (body.defaultDateMode === 'now' || body.defaultDateMode === 'original') {
      data.defaultDateMode = body.defaultDateMode
    }
    if (typeof body.rehostInlineImages === 'boolean') {
      data.rehostInlineImages = body.rehostInlineImages
    }
    if (body.intervalMinutes !== undefined) {
      data.intervalMinutes = Math.max(
        2,
        Math.min(1440, Number(body.intervalMinutes || 15) || 15)
      )
    }
    if (body.lookbackHours !== undefined) {
      data.lookbackHours = Math.max(
        1,
        Math.min(720, Number(body.lookbackHours || 48) || 48)
      )
    }

    const durationPreset =
      typeof body.durationPreset === 'string'
        ? body.durationPreset
        : existing.durationPreset
    data.durationPreset = durationPreset

    const nextEnabled =
      typeof body.enabled === 'boolean' ? body.enabled : existing.enabled
    data.enabled = nextEnabled

    if (!nextEnabled) {
      data.expiresAt = null
    } else if (
      body.enabled === true ||
      body.durationPreset !== undefined ||
      body.customUntil !== undefined
    ) {
      data.expiresAt = computeExpiresAt(durationPreset, body.customUntil)
    }

    const updated = await prisma.autoSyncRule.update({
      where: { id: params.id },
      data,
      include: {
        sourceSite: { select: { id: true, name: true, baseUrl: true } },
      },
    })

    return NextResponse.json({
      ok: true,
      rule: {
        ...updated,
        targetSiteIds: safeJsonParse<string[]>(updated.targetSiteIdsJson, []),
      },
    })
  } catch (err) {
    console.error('Update autosync error:', err)
    return NextResponse.json({ error: 'Erro ao atualizar regra.' }, { status: 500 })
  }
}

export async function POST(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const summary = await runAutoSyncRule(params.id, { force: true })
    return NextResponse.json({ ok: true, summary })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao executar regra.' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    await prisma.autoSyncRule.delete({ where: { id: params.id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Regra não encontrada.' }, { status: 404 })
  }
}
