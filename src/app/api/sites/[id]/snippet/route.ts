import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { generateLavrasConnectorSnippet } from '@/lib/internal-client'

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const site = await prisma.site.findUnique({ where: { id: params.id } })
  if (!site) return NextResponse.json({ error: 'Portal não encontrado.' }, { status: 404 })

  return NextResponse.json({
    apiKey: site.apiKey,
    apiEndpoint: site.apiEndpoint,
    snippet: generateLavrasConnectorSnippet(site.apiKey),
  })
}
