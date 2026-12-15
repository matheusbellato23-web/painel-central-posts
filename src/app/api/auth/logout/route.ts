import { NextResponse } from 'next/server'
import { SESSION_COOKIE_NAME } from '@/lib/auth'
import { BASE_PATH } from '@/lib/base-path'

export async function POST() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: BASE_PATH || '/',
    maxAge: 0,
  })
  return res
}
