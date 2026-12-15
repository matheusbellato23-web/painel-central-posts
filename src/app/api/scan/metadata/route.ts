import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { fetchWpCategories, fetchWpUsers } from '@/lib/wp-client'

export async function GET(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const sourceSiteId = (searchParams.get('sourceSiteId') || '').trim()

  const allSites = await prisma.site.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
  })

  const sourceSites = allSites.filter(
    (s) => s.kind === 'WORDPRESS' && (s.role === 'SOURCE' || s.role === 'BOTH')
  )
  const targetSites = allSites
    .filter((s) => s.role === 'TARGET' || s.role === 'BOTH')
    .map((s) => ({
      id: s.id,
      name: s.name,
      slug: s.slug,
      baseUrl: s.baseUrl,
      kind: s.kind,
      defaultStatus: s.defaultStatus,
      hasCredentials:
        s.kind === 'WORDPRESS' || s.kind === 'WEBCO_ADMIN'
          ? Boolean(s.wpUsername.trim() && s.wpAppPassword.trim())
          : Boolean(s.apiKey.trim()),
    }))

  const activeSource =
    sourceSites.find((s) => s.id === sourceSiteId) || sourceSites[0] || null

  let sourceUsers: Array<{ id: number; name: string; slug: string }> = []
  let sourceCategories: Array<{ id: number; name: string; slug: string; count: number }> = []

  if (activeSource) {
    const [users, cats] = await Promise.all([
      fetchWpUsers(activeSource.baseUrl),
      fetchWpCategories(activeSource.baseUrl),
    ])
    sourceUsers = users
    sourceCategories = cats.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      count: c.count,
    }))
  }

  return NextResponse.json({
    sourceSites: sourceSites.map((s) => ({
      id: s.id,
      name: s.name,
      baseUrl: s.baseUrl,
      wpDefaultAuthorId: s.wpDefaultAuthorId,
    })),
    targetSites,
    activeSourceId: activeSource?.id || null,
    sourceUsers,
    sourceCategories,
  })
}
