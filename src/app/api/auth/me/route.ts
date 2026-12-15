import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { comparePassword, getCurrentAdmin, hashPassword } from '@/lib/auth'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const user = await prisma.user.findUnique({
    where: { id: admin.userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      onboardingDismissed: true,
    },
  })

  if (!user) {
    return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 401 })
  }

  return NextResponse.json({ user })
}

export async function PUT(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const data: Record<string, any> = {}

    if (typeof body.name === 'string' && body.name.trim()) {
      data.name = body.name.trim().slice(0, 80)
    }

    if (typeof body.onboardingDismissed === 'boolean') {
      data.onboardingDismissed = body.onboardingDismissed
    }

    if (body.newPassword) {
      const currentPassword = String(body.currentPassword || '')
      const newPassword = String(body.newPassword || '')
      if (!currentPassword) {
        return NextResponse.json(
          { error: 'Informe a senha atual para definir uma nova senha.' },
          { status: 400 }
        )
      }
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: 'A nova senha deve ter pelo menos 6 caracteres.' },
          { status: 400 }
        )
      }
      const user = await prisma.user.findUnique({ where: { id: admin.userId } })
      if (!user || !(await comparePassword(currentPassword, user.password))) {
        return NextResponse.json({ error: 'Senha atual incorreta.' }, { status: 400 })
      }
      data.password = await hashPassword(newPassword)
    }

    const updated = await prisma.user.update({
      where: { id: admin.userId },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        onboardingDismissed: true,
      },
    })

    return NextResponse.json({ ok: true, user: updated })
  } catch (err) {
    console.error('Update profile error:', err)
    return NextResponse.json({ error: 'Erro ao atualizar perfil.' }, { status: 500 })
  }
}
