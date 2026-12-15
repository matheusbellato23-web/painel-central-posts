import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import {
  comparePassword,
  getCurrentAdmin,
  hashPassword,
  isValidEmail,
  isValidUsername,
  normalizeOptionalEmail,
  normalizeUsername,
} from '@/lib/auth'

const USER_SELECT = {
  id: true,
  username: true,
  email: true,
  name: true,
  role: true,
  onboardingDismissed: true,
}

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const user = await prisma.user.findUnique({
    where: { id: admin.userId },
    select: USER_SELECT,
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
    const currentUser = await prisma.user.findUnique({
      where: { id: admin.userId },
    })
    if (!currentUser) {
      return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 })
    }

    const data: Record<string, any> = {}

    if (typeof body.name === 'string' && body.name.trim()) {
      data.name = body.name.trim().slice(0, 80)
    }

    if (body.username !== undefined) {
      const nextUsername = normalizeUsername(body.username)
      if (nextUsername) {
        if (!isValidUsername(nextUsername)) {
          return NextResponse.json(
            {
              error:
                'O login deve ter de 3 a 64 caracteres (letras, números, ponto, hífen ou underline, sem espaços).',
            },
            { status: 400 }
          )
        }
        const conflict = await prisma.user.findFirst({
          where: { username: nextUsername, id: { not: admin.userId } },
          select: { id: true },
        })
        if (conflict) {
          return NextResponse.json({ error: 'Este login já está em uso.' }, { status: 409 })
        }
        data.username = nextUsername
      } else {
        data.username = null
      }
    }

    if (body.email !== undefined) {
      const nextEmail = normalizeOptionalEmail(body.email)
      if (nextEmail) {
        if (!isValidEmail(nextEmail)) {
          return NextResponse.json(
            { error: 'Informe um e-mail válido ou deixe o campo em branco.' },
            { status: 400 }
          )
        }
        const conflict = await prisma.user.findFirst({
          where: { email: nextEmail, id: { not: admin.userId } },
          select: { id: true },
        })
        if (conflict) {
          return NextResponse.json({ error: 'Este e-mail já está em uso.' }, { status: 409 })
        }
        data.email = nextEmail
      } else {
        data.email = null
      }
    }

    const effectiveUsername =
      data.username !== undefined ? data.username : currentUser.username
    const effectiveEmail =
      data.email !== undefined ? data.email : currentUser.email
    if (!effectiveUsername && !effectiveEmail) {
      return NextResponse.json(
        { error: 'Mantenha ao menos um login ou e-mail para acessar a conta.' },
        { status: 400 }
      )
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
      if (!(await comparePassword(currentPassword, currentUser.password))) {
        return NextResponse.json({ error: 'Senha atual incorreta.' }, { status: 400 })
      }
      data.password = await hashPassword(newPassword)
    }

    const updated = await prisma.user.update({
      where: { id: admin.userId },
      data,
      select: USER_SELECT,
    })

    return NextResponse.json({ ok: true, user: updated })
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return NextResponse.json(
        { error: 'Login ou e-mail já está em uso por outro usuário.' },
        { status: 409 }
      )
    }
    console.error('Update profile error:', err)
    return NextResponse.json({ error: 'Erro ao atualizar perfil.' }, { status: 500 })
  }
}
