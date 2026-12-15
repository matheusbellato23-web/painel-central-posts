import { prisma } from '@/lib/prisma'
import { replicateExternalPostToTargets, safeJsonParse } from '@/lib/dispatcher'
import {
  buildWpAuthHeader,
  fetchSourcePostsPage,
  fetchTargetPostsIndex,
  findMatchInTargetIndex,
} from '@/lib/wp-client'

const globalAutoSync = globalThis as unknown as {
  __autoSyncRunning?: boolean
  __autoSyncTimer?: ReturnType<typeof setInterval>
}

export interface AutoSyncRunSummary {
  ran: boolean
  ruleId?: string
  reason?: string
  checked: number
  replicated: number
  skipped: number
  failed: number
  errors: string[]
}

export async function enforceAutoSyncExpirations() {
  const now = new Date()
  const expiredRules = await prisma.autoSyncRule.findMany({
    where: {
      enabled: true,
      expiresAt: { lte: now },
    },
  })

  for (const rule of expiredRules) {
    await prisma.autoSyncRule.update({
      where: { id: rule.id },
      data: {
        enabled: false,
        lastStatus: 'INFO',
        lastMessage: 'Auto-Sync encerrado automaticamente ao atingir o prazo definido.',
      },
    })
    await prisma.activityLog.create({
      data: {
        type: 'AUTO_SYNC',
        level: 'INFO',
        message: `Regra "${rule.name}" desativada automaticamente ao concluir o prazo programado.`,
      },
    })
  }
}

export async function runAutoSyncRule(
  ruleId: string,
  options: { force?: boolean } = {}
): Promise<AutoSyncRunSummary> {
  await enforceAutoSyncExpirations()

  const rule = await prisma.autoSyncRule.findUnique({
    where: { id: ruleId },
    include: { sourceSite: true },
  })
  if (!rule) {
    return {
      ran: false,
      ruleId,
      reason: 'Regra não encontrada.',
      checked: 0,
      replicated: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    }
  }

  if (!options.force && !rule.enabled) {
    return {
      ran: false,
      ruleId,
      reason: 'Regra desativada.',
      checked: 0,
      replicated: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    }
  }

  const targetSiteIds = safeJsonParse<string[]>(rule.targetSiteIdsJson, [])
  if (targetSiteIds.length === 0) {
    const msg = 'Nenhum portal de destino configurado nesta regra.'
    await prisma.autoSyncRule.update({
      where: { id: rule.id },
      data: { lastRunAt: new Date(), lastStatus: 'WARN', lastMessage: msg },
    })
    return {
      ran: false,
      ruleId,
      reason: msg,
      checked: 0,
      replicated: 0,
      skipped: 0,
      failed: 0,
      errors: [msg],
    }
  }

  const lookbackHours = Math.max(1, Math.min(720, rule.lookbackHours || 48))
  const afterDate = new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString()

  const { posts } = await fetchSourcePostsPage({
    sourceUrl: rule.sourceSite.baseUrl,
    after: afterDate,
    authorId: rule.sourceAuthorId || rule.sourceSite.wpDefaultAuthorId || undefined,
    categoryId: rule.sourceCategoryId || undefined,
    page: 1,
    perPage: 30,
  })

  const orderedPosts = [...posts].reverse()
  const targetSites = await prisma.site.findMany({
    where: { id: { in: targetSiteIds }, active: true, publishEnabled: true },
  })

  // Load existing synced records and live WP indexes per target
  const existingRows = await prisma.syncedExternalPost.findMany({
    where: {
      sourceSiteId: rule.sourceSiteId,
      targetSiteId: { in: targetSites.map((t) => t.id) },
      sourcePostId: { in: orderedPosts.map((p) => p.id) },
      status: 'SYNCED',
    },
    select: { sourcePostId: true, targetSiteId: true },
  })
  const syncedKeySet = new Set(
    existingRows.map((r) => `${r.sourcePostId}:${r.targetSiteId}`)
  )

  const wpTargetIndexes = new Map<string, Awaited<ReturnType<typeof fetchTargetPostsIndex>>>()
  for (const t of targetSites) {
    if (t.kind === 'WORDPRESS' && t.wpUsername && t.wpAppPassword) {
      try {
        const idx = await fetchTargetPostsIndex(t.baseUrl, {
          authHeader: buildWpAuthHeader(t.wpUsername, t.wpAppPassword),
          after: new Date(
            Date.now() - Math.max(lookbackHours + 72, 168) * 60 * 60 * 1000
          ).toISOString(),
          forceRefresh: true,
        })
        wpTargetIndexes.set(t.id, idx)
      } catch {
        // Continue with DB dedupe if index fetch fails
      }
    }
  }

  let replicated = 0
  let skipped = 0
  let failed = 0
  const errors: string[] = []

  for (const post of orderedPosts) {
    const missingTargetsForPost: string[] = []

    for (const t of targetSites) {
      if (syncedKeySet.has(`${post.id}:${t.id}`)) continue
      const idx = wpTargetIndexes.get(t.id)
      if (idx && findMatchInTargetIndex({ slug: post.slug, title: post.title }, idx)) {
        continue
      }
      missingTargetsForPost.push(t.id)
    }

    if (missingTargetsForPost.length === 0) {
      skipped++
      continue
    }

    try {
      const rep = await replicateExternalPostToTargets({
        sourceSiteId: rule.sourceSiteId,
        sourcePostId: post.id,
        targetSiteIds: missingTargetsForPost,
        targetStatus: rule.defaultStatus === 'publish' ? 'publish' : 'draft',
        dateMode: rule.defaultDateMode === 'original' ? 'original' : 'now',
        rehostInlineImages: rule.rehostInlineImages,
        importToCentral: rule.importToCentral,
        mode: 'AUTO',
      })

      const okCount = rep.results.filter((r) => r.ok).length
      const failItems = rep.results.filter((r) => !r.ok)
      replicated += okCount
      failed += failItems.length
      for (const fi of failItems) {
        errors.push(`#${post.id} → ${fi.targetName}: ${fi.error || 'erro'}`)
      }
    } catch (err: any) {
      failed++
      errors.push(`#${post.id}: ${err?.message || 'erro'}`)
    }
  }

  const summaryMsg =
    replicated > 0
      ? `${replicated} envio(s) replicado(s), ${skipped} já existente(s), ${failed} falha(s).`
      : failed > 0
      ? `${orderedPosts.length} verificada(s) com ${failed} falha(s).`
      : `Tudo em dia (${orderedPosts.length} verificada(s)).`

  await prisma.autoSyncRule.update({
    where: { id: rule.id },
    data: {
      lastRunAt: new Date(),
      lastStatus: failed > 0 ? 'WARN' : 'OK',
      lastMessage: summaryMsg,
    },
  })

  if (replicated > 0 || failed > 0 || options.force) {
    await prisma.activityLog.create({
      data: {
        type: 'AUTO_SYNC',
        level: failed > 0 ? 'WARN' : replicated > 0 ? 'SUCCESS' : 'INFO',
        message: `[${rule.name}] ${summaryMsg}`,
        details: errors.length > 0 ? JSON.stringify(errors) : null,
      },
    })
  }

  return {
    ran: true,
    ruleId: rule.id,
    checked: orderedPosts.length,
    replicated,
    skipped,
    failed,
    errors,
  }
}

export async function tickAllAutoSyncRules(): Promise<AutoSyncRunSummary[]> {
  if (globalAutoSync.__autoSyncRunning) return []
  globalAutoSync.__autoSyncRunning = true

  const summaries: AutoSyncRunSummary[] = []
  try {
    await enforceAutoSyncExpirations()

    const enabledRules = await prisma.autoSyncRule.findMany({
      where: { enabled: true },
    })

    for (const rule of enabledRules) {
      const intervalMs = Math.max(2, rule.intervalMinutes || 15) * 60_000
      const lastRunMs = rule.lastRunAt ? rule.lastRunAt.getTime() : 0
      if (Date.now() - lastRunMs < intervalMs) continue

      const res = await runAutoSyncRule(rule.id, { force: false }).catch((err: any) => ({
        ran: true,
        ruleId: rule.id,
        checked: 0,
        replicated: 0,
        skipped: 0,
        failed: 1,
        errors: [err?.message || 'Erro no Auto-Sync'],
      }))
      summaries.push(res)
    }
  } finally {
    globalAutoSync.__autoSyncRunning = false
  }

  return summaries
}

export function startAutoSyncScheduler() {
  if (globalAutoSync.__autoSyncTimer) return
  console.log('[AutoSync] Multi-rule scheduler started (60s tick)')

  globalAutoSync.__autoSyncTimer = setInterval(() => {
    tickAllAutoSyncRules().catch(() => {})
  }, 60_000)

  if (typeof globalAutoSync.__autoSyncTimer.unref === 'function') {
    globalAutoSync.__autoSyncTimer.unref()
  }
}
