import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import {
  getCurrentAdmin,
  hashPassword,
  isValidEmail,
  isValidUsername,
  normalizeOptionalEmail,
  normalizeUsername,
} from '@/lib/auth'

const TEAM_USER_SELECT = {
  id: true,
  username: true,
  email: true,
  name: true,
  role: true,
  createdAt: true,
}

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const users = await prisma.user.findMany({
    select: TEAM_USER_SELECT,
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json({ users })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const username = normalizeUsername(body.username ?? body.login)
    const email = normalizeOptionalEmail(body.email)
    const rawName = String(body.name || '').trim()
    const password = String(body.password || '')
    const role = body.role === 'ADMIN' ? 'ADMIN' : 'EDITOR'

    if (!username && !email) {
      return NextResponse.json(
        { error: 'Informe um login de acesso para criar o usuário.' },
        { status: 400 }
      )
    }

    if (username && !isValidUsername(username)) {
      return NextResponse.json(
        {
          error:
            'O login deve ter de 3 a 64 caracteres (letras, números, ponto, hífen ou underline, sem espaços).',
        },
        { status: 400 }
      )
    }

    if (email && !isValidEmail(email)) {
      return NextResponse.json(
        { error: 'Informe um e-mail válido ou deixe o campo em branco.' },
        { status: 400 }
      )
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'A senha inicial deve ter pelo menos 6 caracteres.' },
        { status: 400 }
      )
    }

    if (username) {
      const existingUsername = await prisma.user.findUnique({
        where: { username },
        select: { id: true },
      })
      if (existingUsername) {
        return NextResponse.json({ error: 'Este login já está em uso.' }, { status: 409 })
      }
    }

    if (email) {
      const existingEmail = await prisma.user.findUnique({
        where: { email },
        select: { id: true },
      })
      if (existingEmail) {
        return NextResponse.json({ error: 'Este e-mail já está cadastrado.' }, { status: 409 })
      }
    }

    const name = (rawName || username || (email ? email.split('@')[0] : 'Editor')).slice(0, 80)
    const hashedPassword = await hashPassword(password)

    const user = await prisma.user.create({
      data: {
        username: username || null,
        email,
        name,
        password: hashedPassword,
        role,
        onboardingDismissed: false,
      },
      select: TEAM_USER_SELECT,
    })

    return NextResponse.json({ ok: true, user })
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return NextResponse.json(
        { error: 'Login ou e-mail já cadastrado.' },
        { status: 409 }
      )
    }
    return NextResponse.json({ error: 'Erro ao criar usuário.' }, { status: 500 })
  }
}
