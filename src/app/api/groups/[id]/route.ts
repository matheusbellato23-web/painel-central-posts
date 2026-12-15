import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const siteIds: string[] | null = Array.isArray(body.siteIds)
      ? Array.from(new Set((body.siteIds as unknown[]).map((x) => String(x))))
      : null

    const group = await prisma.portalGroup.update({
      where: { id: params.id },
      data: {
        ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description || null } : {}),
        ...(siteIds
          ? {
              members: {
                deleteMany: {},
                create: siteIds.map((siteId) => ({ siteId })),
              },
            }
          : {}),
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
  } catch {
    return NextResponse.json({ error: 'Grupo não encontrado.' }, { status: 404 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    await prisma.portalGroup.delete({ where: { id: params.id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Grupo não encontrado.' }, { status: 404 })
  }
}
