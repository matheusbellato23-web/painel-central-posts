import { cookies } from 'next/headers'
import type { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { BASE_PATH } from '@/lib/base-path'

const JWT_SECRET =
  process.env.JWT_SECRET || 'painel_central_posts_fallback_secret_2026'
export const SESSION_COOKIE_NAME = 'central_posts_token'

export interface SessionPayload {
  userId: string
  username: string | null
  email: string | null
  name: string
  role: string
  exp: number
}

export function normalizeUsername(raw: unknown): string {
  return String(raw || '').trim().replace(/^@+/, '').toLowerCase()
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,64}$/.test(username)
}

export function normalizeOptionalEmail(raw: unknown): string | null {
  const clean = String(raw || '').trim().toLowerCase()
  return clean || null
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export async function createSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  expiresInDays = 7
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + expiresInDays * 24 * 60 * 60
  const fullPayload: SessionPayload = { ...payload, exp }

  const header = { alg: 'HS256', typ: 'JWT' }
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url')
  const encodedPayload = Buffer.from(JSON.stringify(fullPayload)).toString('base64url')

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(JWT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )

  const data = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`)
  const signature = await crypto.subtle.sign('HMAC', key, data)
  const encodedSignature = Buffer.from(signature).toString('base64url')

  return `${encodedHeader}.${encodedPayload}.${encodedSignature}`
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [headerB64, payloadB64, signatureB64] = parts

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(JWT_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    )

    const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    const signature = Buffer.from(signatureB64, 'base64url')

    const isValid = await crypto.subtle.verify('HMAC', key, signature, data)
    if (!isValid) return null

    const payload: SessionPayload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8')
    )
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null
    }

    return payload
  } catch {
    return null
  }
}

export function setAdminSessionCookie(
  response: NextResponse,
  token: string,
  isHttps?: boolean
) {
  const secure =
    isHttps !== undefined
      ? isHttps
      : process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false'
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: BASE_PATH || '/',
    maxAge: 7 * 24 * 60 * 60,
  })
}

export async function getCurrentAdmin(): Promise<SessionPayload | null> {
  const cookieStore = cookies()
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value
  if (!token) return null

  const payload = await verifySessionToken(token)
  if (!payload) return null

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, username: true, email: true, name: true, role: true },
    })

    if (!dbUser) return null

    return {
      userId: dbUser.id,
      username: dbUser.username,
      email: dbUser.email,
      name: dbUser.name || dbUser.username || 'Redação',
      role: dbUser.role,
      exp: payload.exp,
    }
  } catch {
    return null
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10)
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}
