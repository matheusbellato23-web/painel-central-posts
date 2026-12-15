const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')

const prisma = new PrismaClient()

async function main() {
  const rawAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase()
  const rawAdminUsername = (process.env.ADMIN_USERNAME || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
  const derivedUsername = rawAdminEmail
    ? rawAdminEmail.split('@')[0].replace(/[^a-z0-9._-]/g, '')
    : ''
  const adminUsername = rawAdminUsername || derivedUsername || 'shirlei'
  const adminEmail = rawAdminEmail || null
  const adminPassword = process.env.ADMIN_PASSWORD || 'Shirlei@2026'
  const adminName = process.env.ADMIN_NAME || 'Shirlei'

  const orConditions = [{ username: adminUsername }]
  if (adminEmail) orConditions.push({ email: adminEmail })

  const existingUser = await prisma.user.findFirst({
    where: { OR: orConditions },
  })

  if (!existingUser) {
    const hashedPassword = await bcrypt.hash(adminPassword, 10)
    await prisma.user.create({
      data: {
        username: adminUsername,
        email: adminEmail,
        name: adminName,
        password: hashedPassword,
        role: 'ADMIN',
        onboardingDismissed: false,
      },
    })
    console.log(
      `[seed] Created admin user: @${adminUsername}${adminEmail ? ` (${adminEmail})` : ''} (${adminName})`
    )
  } else if (!existingUser.username) {
    const taken = await prisma.user.findUnique({ where: { username: adminUsername } })
    if (!taken) {
      await prisma.user.update({
        where: { id: existingUser.id },
        data: { username: adminUsername },
      })
      console.log(
        `[seed] Backfilled username @${adminUsername} for ${existingUser.email || existingUser.id}`
      )
    }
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
        baseUrl: 'https://lavrasnoticias.com',
        kind: 'WEBCO_ADMIN',
        role: 'TARGET',
        active: true,
        wpUsername: 'shirlei@lavrasnoticias.com',
        wpAppPassword: '',
        defaultStatus: 'draft',
        defaultDateMode: 'now',
        rehostImages: true,
        fallbackCategoryId: 'todas-as-noticias',
        alwaysIncludeFallback: true,
        cachedCategoriesJson: JSON.stringify([
          { id: 'todas-as-noticias', name: 'Todas as Notícias', slug: 'todas-as-noticias' },
          { id: 'lavras', name: 'Lavras', slug: 'lavras' },
          { id: 'sp-e-brasil', name: 'SP e Brasil', slug: 'sp-e-brasil' },
          { id: 'seguranca-e-defesa-civil', name: 'Segurança e Defesa Civil', slug: 'seguranca-e-defesa-civil' },
          { id: 'guarulhos-e-alto-tiete', name: 'Guarulhos e Alto Tietê', slug: 'guarulhos-e-alto-tiete' },
          { id: 'obras-e-zeladoria', name: 'Obras e Zeladoria', slug: 'obras-e-zeladoria' },
          { id: 'saude', name: 'Saúde', slug: 'saude' },
          { id: 'educacao', name: 'Educação', slug: 'educacao' },
          { id: 'turismo-e-gastronomia', name: 'Turismo e Gastronomia', slug: 'turismo-e-gastronomia' },
          { id: 'meio-ambiente', name: 'Meio Ambiente', slug: 'meio-ambiente' },
          { id: 'social', name: 'Social', slug: 'social' },
          { id: 'lazer-e-eventos', name: 'Lazer e Eventos', slug: 'lazer-e-eventos' },
          { id: 'esporte', name: 'Esporte', slug: 'esporte' },
          { id: 'arte-e-cultura', name: 'Arte e Cultura', slug: 'arte-e-cultura' },
          { id: 'denuncias', name: 'Denúncias', slug: 'denuncias' },
          { id: 'mundo', name: 'Mundo', slug: 'mundo' },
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
