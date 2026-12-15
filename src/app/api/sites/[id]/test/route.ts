import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import {
  buildWpAuthHeader,
  fetchWpCategories,
  fetchWpUsers,
  testWpConnection,
} from '@/lib/wp-client'
import { testInternalSiteConnection } from '@/lib/internal-client'
import { testWebcoAdminConnection } from '@/lib/webco-admin-client'
import { sanitizeSiteForClient } from '@/lib/site-serializer'

export async function POST(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const site = await prisma.site.findUnique({ where: { id: params.id } })
  if (!site) return NextResponse.json({ error: 'Portal não encontrado.' }, { status: 404 })

  try {
    let ok = false
    let message = ''
    let categories: Array<{ id: string; name: string; slug: string }> = []
    let users: Array<{ id: number; name: string; slug: string }> = []

    if (site.kind === 'WORDPRESS') {
      const needAuth = site.role === 'TARGET' || site.role === 'BOTH'
      const test = await testWpConnection(
        site.baseUrl,
        site.wpUsername,
        site.wpAppPassword,
        needAuth
      )
      ok = test.ok
      message = test.ok
        ? needAuth
          ? `Conectado como ${test.user?.name || site.wpUsername}`
          : `REST API disponível (${test.siteInfo.name})`
        : test.error || 'Falha na conexão WordPress.'

      const authHeader =
        site.wpUsername && site.wpAppPassword
          ? buildWpAuthHeader(site.wpUsername, site.wpAppPassword)
          : undefined

      const [wpCats, wpUsers] = await Promise.all([
        fetchWpCategories(site.baseUrl, authHeader),
        fetchWpUsers(site.baseUrl),
      ])
      categories = wpCats.map((c) => ({
        id: String(c.id),
        name: c.name,
        slug: c.slug,
      }))
      users = wpUsers
    } else if (site.kind === 'WEBCO_ADMIN') {
      const test = await testWebcoAdminConnection(
        site.baseUrl,
        site.wpUsername,
        site.wpAppPassword
      )
      ok = test.ok
      message = test.message
      categories = test.categories
    } else {
      const test = await testInternalSiteConnection({
        baseUrl: site.baseUrl,
        apiEndpoint: site.apiEndpoint,
        apiKey: site.apiKey,
        customHeadersJson: site.customHeadersJson,
      })
      ok = test.ok
      message = test.ok
        ? `Endpoint ativo${test.siteName ? ` (${test.siteName})` : ''}`
        : test.error || 'Falha no endpoint interno.'
      categories = test.categories
    }

    const updated = await prisma.site.update({
      where: { id: site.id },
      data: {
        lastTestedAt: new Date(),
        lastTestOk: ok,
        lastTestMessage: message,
        ...(categories.length > 0
          ? { cachedCategoriesJson: JSON.stringify(categories) }
          : {}),
      },
    })

    return NextResponse.json({
      ok,
      message,
      categories,
      users,
      site: sanitizeSiteForClient(updated),
    })
  } catch (err: any) {
    const errMsg = err?.message || 'Erro ao testar conexão.'
    const updated = await prisma.site.update({
      where: { id: site.id },
      data: {
        lastTestedAt: new Date(),
        lastTestOk: false,
        lastTestMessage: errMsg,
      },
    })
    return NextResponse.json({
      ok: false,
      message: errMsg,
      categories: [],
      users: [],
      site: sanitizeSiteForClient(updated),
    })
  }
}
