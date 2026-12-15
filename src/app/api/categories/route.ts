import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { slugify } from '@/lib/formatArticleHtml'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const categories = await prisma.centralCategory.findMany({
    orderBy: [{ order: 'asc' }, { name: 'asc' }],
  })
  return NextResponse.json({ categories })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const name = String(body.name || '').trim()
    const slug = slugify(String(body.slug || name))
    if (!name || !slug) {
      return NextResponse.json({ error: 'Nome da categoria é obrigatório.' }, { status: 400 })
    }

    const maxOrder = await prisma.centralCategory.aggregate({ _max: { order: true } })
    const category = await prisma.centralCategory.create({
      data: {
        name,
        slug,
        order: (maxOrder._max.order ?? 0) + 1,
      },
    })
    return NextResponse.json({ ok: true, category })
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return NextResponse.json({ error: 'Já existe uma categoria com esse slug.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Erro ao criar categoria.' }, { status: 500 })
  }
}
