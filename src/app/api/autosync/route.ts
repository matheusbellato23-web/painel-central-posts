import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { fromBrazilDateTimeLocal } from '@/lib/date'
import { enforceAutoSyncExpirations } from '@/lib/auto-sync'
import { safeJsonParse } from '@/lib/dispatcher'
import { isPublishTargetEnabled } from '@/lib/site-serializer'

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

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  await enforceAutoSyncExpirations()

  const [rules, sites] = await Promise.all([
    prisma.autoSyncRule.findMany({
      include: {
        sourceSite: { select: { id: true, name: true, baseUrl: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.site.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        kind: true,
        role: true,
        active: true,
        publishEnabled: true,
        baseUrl: true,
      },
    }),
  ])

  return NextResponse.json({
    rules: rules.map((r) => ({
      ...r,
      targetSiteIds: safeJsonParse<string[]>(r.targetSiteIdsJson, []),
    })),
    sourceSites: sites.filter(
      (s) => s.kind === 'WORDPRESS' && (s.role === 'SOURCE' || s.role === 'BOTH')
    ),
    targetSites: sites.filter((s) => isPublishTargetEnabled(s)),
  })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const name = String(body.name || '').trim()
    const sourceSiteId = String(body.sourceSiteId || '').trim()
    const targetSiteIds: string[] = Array.isArray(body.targetSiteIds)
      ? Array.from(new Set(body.targetSiteIds.map(String)))
      : []

    if (!name || !sourceSiteId) {
      return NextResponse.json(
        { error: 'Informe o nome da regra e o portal WordPress de origem.' },
        { status: 400 }
      )
    }

    const durationPreset = String(body.durationPreset || '7d')
    const enabled = Boolean(body.enabled)
    const expiresAt = enabled
      ? computeExpiresAt(durationPreset, body.customUntil)
      : null

    const rule = await prisma.autoSyncRule.create({
      data: {
        name,
        enabled,
        sourceSiteId,
        sourceAuthorId: body.sourceAuthorId ? Number(body.sourceAuthorId) : null,
        sourceCategoryId: body.sourceCategoryId ? Number(body.sourceCategoryId) : null,
        targetSiteIdsJson: JSON.stringify(targetSiteIds),
        importToCentral: body.importToCentral !== false,
        defaultStatus: body.defaultStatus === 'publish' ? 'publish' : 'draft',
        defaultDateMode: body.defaultDateMode === 'original' ? 'original' : 'now',
        rehostInlineImages: body.rehostInlineImages !== false,
        intervalMinutes: Math.max(2, Math.min(1440, Number(body.intervalMinutes || 15) || 15)),
        lookbackHours: Math.max(1, Math.min(720, Number(body.lookbackHours || 48) || 48)),
        durationPreset,
        expiresAt,
      },
      include: {
        sourceSite: { select: { id: true, name: true, baseUrl: true } },
      },
    })

    return NextResponse.json({
      ok: true,
      rule: {
        ...rule,
        targetSiteIds: safeJsonParse<string[]>(rule.targetSiteIdsJson, []),
      },
    })
  } catch (err: any) {
    console.error('Create autosync rule error:', err)
    return NextResponse.json({ error: 'Erro ao criar regra.' }, { status: 500 })
  }
}
