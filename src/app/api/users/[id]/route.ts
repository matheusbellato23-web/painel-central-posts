import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  if (params.id === admin.userId) {
    return NextResponse.json(
      { error: 'Você não pode excluir o usuário atualmente conectado.' },
      { status: 400 }
    )
  }

  try {
    await prisma.user.delete({ where: { id: params.id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 })
  }
}
