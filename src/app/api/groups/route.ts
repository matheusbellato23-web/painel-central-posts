import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { slugify } from '@/lib/formatArticleHtml'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const groups = await prisma.portalGroup.findMany({
    include: { members: { select: { siteId: true } } },
    orderBy: { name: 'asc' },
  })
  return NextResponse.json({
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      slug: g.slug,
      description: g.description,
      siteIds: g.members.map((m) => m.siteId),
    })),
  })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const name = String(body.name || '').trim()
    const description = String(body.description || '').trim() || null
    const siteIds: string[] = Array.isArray(body.siteIds)
      ? Array.from(new Set((body.siteIds as unknown[]).map((x) => String(x))))
      : []

    if (!name) {
      return NextResponse.json({ error: 'Nome do grupo é obrigatório.' }, { status: 400 })
    }

    const baseSlug = slugify(name) || `grupo-${Date.now()}`
    let slug = baseSlug
    if (await prisma.portalGroup.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${Date.now().toString().slice(-4)}`
    }

    const group = await prisma.portalGroup.create({
      data: {
        name,
        slug,
        description,
        members: {
          create: siteIds.map((siteId) => ({ siteId })),
        },
      },
      include: { members: { select: { siteId: true } } },
    })

    return NextResponse.json({
      ok: true,
      group: {
        id: group.id,
        name: group.name,
        slug: group.slug,
        description: group.description,
        siteIds: group.members.map((m) => m.siteId),
      },
    })
  } catch (err) {
    console.error('Create group error:', err)
    return NextResponse.json({ error: 'Erro ao criar grupo.' }, { status: 500 })
  }
}
