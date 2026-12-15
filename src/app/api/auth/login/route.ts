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
    const rawIdentifier = String(
      body.identifier ?? body.login ?? body.username ?? body.email ?? ''
    )
      .trim()
      .toLowerCase()
    const identifier =
      rawIdentifier.startsWith('@') && !rawIdentifier.slice(1).includes('@')
        ? rawIdentifier.slice(1)
        : rawIdentifier
    const password = String(body.password || '')

    if (!identifier || !password) {
      return NextResponse.json(
        { error: 'Informe login (ou e-mail) e senha para entrar.' },
        { status: 400 }
      )
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username: identifier }, { email: identifier }],
      },
    })
    if (!user) {
      return NextResponse.json(
        { error: 'Login ou senha inválidos.' },
        { status: 401 }
      )
    }

    const valid = await comparePassword(password, user.password)
    if (!valid) {
      return NextResponse.json(
        { error: 'Login ou senha inválidos.' },
        { status: 401 }
      )
    }

    const displayName = user.name || user.username || 'Shirlei'
    const token = await createSessionToken({
      userId: user.id,
      username: user.username,
      email: user.email,
      name: displayName,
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
        username: user.username,
        email: user.email,
        name: displayName,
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
