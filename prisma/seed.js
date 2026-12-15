const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')

const prisma = new PrismaClient()

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'shirlei@centralposts.com.br').trim().toLowerCase()
  const adminPassword = process.env.ADMIN_PASSWORD || 'Shirlei@2026'
  const adminName = process.env.ADMIN_NAME || 'Shirlei'

  const existingUser = await prisma.user.findUnique({ where: { email: adminEmail } })
  if (!existingUser) {
    const hashedPassword = await bcrypt.hash(adminPassword, 10)
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: adminName,
        password: hashedPassword,
        role: 'ADMIN',
        onboardingDismissed: false,
      },
    })
    console.log(`[seed] Created admin user: ${adminEmail} (${adminName})`)
  }

  // Seed default central editorial categories
  const defaultCategories = [
    { name: 'Todas as Notícias', slug: 'todas-as-noticias', order: 0 },
    { name: 'Cidade & Bairro', slug: 'cidade', order: 1 },
    { name: 'Segurança', slug: 'seguranca', order: 2 },
    { name: 'Trânsito', slug: 'transito', order: 3 },
    { name: 'Obras & Serviços', slug: 'obras', order: 4 },
    { name: 'Saúde', slug: 'saude', order: 5 },
    { name: 'Educação', slug: 'educacao', order: 6 },
    { name: 'Prefeitura & Política', slug: 'politica', order: 7 },
    { name: 'Comércio & Economia', slug: 'economia', order: 8 },
    { name: 'Esporte', slug: 'esporte', order: 9 },
    { name: 'Cultura & Eventos', slug: 'cultura', order: 10 },
    { name: 'Empregos', slug: 'empregos', order: 11 },
  ]

  for (const cat of defaultCategories) {
    await prisma.centralCategory.upsert({
      where: { slug: cat.slug },
      update: {},
      create: cat,
    })
  }

  // Seed initial portals only when database has zero sites
  const siteCount = await prisma.site.count()
  if (siteCount === 0) {
    const brn = await prisma.site.create({
      data: {
        name: 'Brasil Real News (BRN)',
        slug: 'brasil-real-news',
        baseUrl: 'https://www.brasilrealnews.com.br',
        kind: 'WORDPRESS',
        role: 'SOURCE',
        active: true,
        wpDefaultAuthorId: 959,
        defaultStatus: 'draft',
        defaultDateMode: 'now',
        rehostImages: true,
      },
    })

    const rabih = await prisma.site.create({
      data: {
        name: 'Rabih News (RN)',
        slug: 'rabih-news',
        baseUrl: 'https://www.rabihnews.com.br',
        kind: 'WORDPRESS',
        role: 'TARGET',
        active: true,
        defaultStatus: 'draft',
        defaultDateMode: 'now',
        rehostImages: true,
        fallbackCategoryId: '1',
        alwaysIncludeFallback: true,
      },
    })

    const lavras = await prisma.site.create({
      data: {
        name: 'Lavras Notícias',
        slug: 'lavras-noticias',
        baseUrl: 'https://lavrasnoticias.com.br',
        kind: 'INTERNAL_NEXT',
        role: 'TARGET',
        active: true,
        apiEndpoint: '/api/integrations/central-posts',
        apiKey: `webco_${crypto.randomBytes(16).toString('hex')}`,
        defaultStatus: 'draft',
        defaultDateMode: 'now',
        rehostImages: true,
        fallbackCategoryId: 'todas-as-noticias',
        alwaysIncludeFallback: true,
        cachedCategoriesJson: JSON.stringify([
          { id: 'todas-as-noticias', name: 'Todas as Notícias', slug: 'todas-as-noticias' },
          { id: 'bairro', name: 'Bairro', slug: 'bairro' },
          { id: 'seguranca', name: 'Segurança', slug: 'seguranca' },
          { id: 'transito', name: 'Trânsito', slug: 'transito' },
          { id: 'obras', name: 'Obras', slug: 'obras' },
          { id: 'saude', name: 'Saúde', slug: 'saude' },
          { id: 'educacao', name: 'Educação', slug: 'educacao' },
          { id: 'prefeitura', name: 'Prefeitura', slug: 'prefeitura' },
          { id: 'comercio', name: 'Comércio', slug: 'comercio' },
          { id: 'eventos', name: 'Eventos', slug: 'eventos' },
        ]),
      },
    })

    const group = await prisma.portalGroup.create({
      data: {
        name: 'Rede Principal',
        slug: 'rede-principal',
        description: 'Portais de notícias principais conectados para distribuição simultânea',
      },
    })

    await prisma.portalGroupSite.createMany({
      data: [
        { groupId: group.id, siteId: rabih.id },
        { groupId: group.id, siteId: lavras.id },
      ],
    })

    await prisma.autoSyncRule.create({
      data: {
        name: 'BRN → Rede Principal (Rascunho Seguro)',
        enabled: false,
        sourceSiteId: brn.id,
        sourceAuthorId: 959,
        targetSiteIdsJson: JSON.stringify([rabih.id]),
        importToCentral: true,
        defaultStatus: 'draft',
        defaultDateMode: 'now',
        rehostInlineImages: true,
        intervalMinutes: 15,
        lookbackHours: 48,
        durationPreset: '7d',
      },
    })

    await prisma.activityLog.create({
      data: {
        type: 'SYSTEM',
        level: 'INFO',
        message: 'Painel Central inicializado com portais base (BRN, Rabih News e Lavras Notícias).',
      },
    })

    console.log('[seed] Created default portals, group, and safe Auto-Sync template')
  }

  // Recover any batches interrupted by restart
  const staleBatches = await prisma.syncBatch.findMany({
    where: { status: { in: ['RUNNING', 'QUEUED'] } },
    select: { id: true },
  })
  if (staleBatches.length > 0) {
    const staleIds = staleBatches.map((b) => b.id)
    await prisma.syncBatchItem.updateMany({
      where: { batchId: { in: staleIds }, status: 'PROCESSING' },
      data: { status: 'PENDING', errorMessage: null },
    })
    await prisma.syncBatch.updateMany({
      where: { id: { in: staleIds } },
      data: { status: 'PAUSED' },
    })
  }
}

main()
  .catch((e) => {
    console.error('[seed] Error:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
