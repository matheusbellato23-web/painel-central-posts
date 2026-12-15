import { NextResponse } from 'next/server'
import { tickAllAutoSyncRules } from '@/lib/auto-sync'

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url)
  const internalToken = request.headers.get('x-internal-cron') || ''
  const expectedInternal = process.env.__INTERNAL_CRON_TOKEN || ''
  const externalToken = searchParams.get('token') || ''
  const expectedExternal = process.env.CRON_SECRET || ''

  const internalOk = Boolean(expectedInternal && internalToken === expectedInternal)
  const externalOk = Boolean(expectedExternal && externalToken === expectedExternal)

  if (!internalOk && !externalOk) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  const summaries = await tickAllAutoSyncRules()
  return NextResponse.json({ ok: true, summaries })
}
