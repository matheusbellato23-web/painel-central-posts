import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import {
  comparePassword,
  createSessionToken,
  setAdminSessionCookie,
} from '@/lib/auth'

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const email = String(body.email || '').trim().toLowerCase()
    const password = String(body.password || '')

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Informe e-mail e senha para entrar.' },
        { status: 400 }
      )
    }

    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) {
      return NextResponse.json(
        { error: 'E-mail ou senha inválidos.' },
        { status: 401 }
      )
    }

    const valid = await comparePassword(password, user.password)
    if (!valid) {
      return NextResponse.json(
        { error: 'E-mail ou senha inválidos.' },
        { status: 401 }
      )
    }

    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name || 'Shirlei',
      role: user.role,
    })

    const forwardedProto = request.headers.get('x-forwarded-proto') || ''
    const isHttps = forwardedProto
      ? forwardedProto.split(',')[0].trim() === 'https'
      : request.url.startsWith('https://')

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name || 'Shirlei',
        role: user.role,
        onboardingDismissed: user.onboardingDismissed,
      },
    })
    setAdminSessionCookie(res, token, isHttps)
    return res
  } catch (err) {
    console.error('Login error:', err)
    return NextResponse.json({ error: 'Erro interno ao autenticar.' }, { status: 500 })
  }
}
