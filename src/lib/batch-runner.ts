import { prisma } from '@/lib/prisma'
import { fromBrazilDateTimeLocal, toWpBrazilDateTime } from '@/lib/date'
import {
  dispatchCentralPostToSite,
  replicateExternalPostToTargets,
  safeJsonParse,
} from '@/lib/dispatcher'
import {
  buildWpAuthHeader,
  fetchSourcePostFull,
  fetchTargetPostsIndex,
  findMatchInTargetIndex,
} from '@/lib/wp-client'

const globalRunner = globalThis as unknown as {
  __centralActiveBatchIds?: Set<string>
}

function getActiveSet(): Set<string> {
  if (!globalRunner.__centralActiveBatchIds) {
    globalRunner.__centralActiveBatchIds = new Set<string>()
  }
  return globalRunner.__centralActiveBatchIds
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function triggerBatchProcessing(batchId: string) {
  const active = getActiveSet()
  if (active.has(batchId)) return
  active.add(batchId)

  runBatchWorker(batchId)
    .catch((err) => {
      console.error(`[BatchRunner] Fatal error on batch ${batchId}:`, err)
    })
    .finally(() => {
      active.delete(batchId)
    })
}

async function runBatchWorker(batchId: string) {
  const batch = await prisma.syncBatch.findUnique({
    where: { id: batchId },
    include: { items: { where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' } } },
  })
  if (!batch) return

  await prisma.syncBatch.update({
    where: { id: batchId },
    data: { status: 'RUNNING', startedAt: batch.startedAt || new Date() },
  })

  const baseCustomDate =
    batch.dateMode === 'custom' && batch.customStartDate
      ? fromBrazilDateTimeLocal(batch.customStartDate)
      : null

  const sourceSite = batch.sourceSiteId
    ? await prisma.site.findUnique({ where: { id: batch.sourceSiteId } })
    : null

  // Cache target WP indexes per siteId so batch checks duplicates fast
  const wpIndexCache = new Map<string, Awaited<ReturnType<typeof fetchTargetPostsIndex>>>()

  let successOffsetIndex = 0

  for (const item of batch.items) {
    const fresh = await prisma.syncBatch.findUnique({
      where: { id: batchId },
      select: { status: true },
    })
    if (!fresh || fresh.status === 'CANCELLED') break

    await prisma.syncBatchItem.update({
      where: { id: item.id },
      data: { status: 'PROCESSING', errorMessage: null },
    })

    try {
      const targetSite = await prisma.site.findUnique({
        where: { id: item.targetSiteId },
      })
      if (!targetSite) {
        throw new Error('Portal de destino removido.')
      }

      if (batch.kind === 'CENTRAL_DISPATCH' && item.centralPostId) {
        let scheduledFor: Date | undefined
        if (batch.dateMode === 'custom' && baseCustomDate) {
          scheduledFor = new Date(
            baseCustomDate.getTime() + successOffsetIndex * (batch.staggerMinutes || 0) * 60_000
          )
        } else if ((batch.staggerMinutes || 0) > 0) {
          scheduledFor = new Date(
            Date.now() + successOffsetIndex * batch.staggerMinutes * 60_000
          )
        }

        const dispatch = await dispatchCentralPostToSite(item.centralPostId, item.targetSiteId, {
          targetStatus: batch.targetStatus === 'publish' ? 'publish' : 'draft',
          scheduledFor,
          rehostImages: batch.rehostInlineImages,
        })

        if (dispatch.state === 'FAILED') {
          throw new Error(dispatch.errorMessage || 'Falha ao enviar para o portal.')
        }

        successOffsetIndex++
        await prisma.syncBatchItem.update({
          where: { id: item.id },
          data: {
            status: 'SUCCESS',
            remotePostId: dispatch.remotePostId,
            remoteUrl: dispatch.remoteUrl,
            scheduledDate: dispatch.scheduledFor ? toWpBrazilDateTime(dispatch.scheduledFor) : null,
            errorMessage: dispatch.errorMessage,
            processedAt: new Date(),
          },
        })
      } else if (sourceSite && item.sourcePostId) {
        // WP_REPLICATION
        const alreadySynced = await prisma.syncedExternalPost.findUnique({
          where: {
            sourceSiteId_sourcePostId_targetSiteId: {
              sourceSiteId: sourceSite.id,
              sourcePostId: item.sourcePostId,
              targetSiteId: targetSite.id,
            },
          },
        })

        if (alreadySynced && alreadySynced.status === 'SYNCED' && alreadySynced.remotePostId) {
          await prisma.syncBatchItem.update({
            where: { id: item.id },
            data: {
              status: 'SKIPPED',
              remotePostId: alreadySynced.remotePostId,
              remoteUrl: alreadySynced.remoteUrl,
              errorMessage: 'Já replicada anteriormente para este portal.',
              processedAt: new Date(),
            },
          })
          await syncBatchCounters(batchId)
          continue
        }

        const wpPreview = await fetchSourcePostFull(sourceSite.baseUrl, item.sourcePostId)

        if (targetSite.kind === 'WORDPRESS' && targetSite.wpUsername && targetSite.wpAppPassword) {
          let targetIndex = wpIndexCache.get(targetSite.id)
          if (!targetIndex) {
            const auth = buildWpAuthHeader(targetSite.wpUsername, targetSite.wpAppPassword)
            targetIndex = await fetchTargetPostsIndex(targetSite.baseUrl, {
              authHeader: auth,
              forceRefresh: true,
            })
            wpIndexCache.set(targetSite.id, targetIndex)
          }
          const match = findMatchInTargetIndex(
            { slug: wpPreview.slug, title: wpPreview.title },
            targetIndex
          )
          if (match) {
            await prisma.syncBatchItem.update({
              where: { id: item.id },
              data: {
                sourceTitle: wpPreview.title,
                sourceDate: wpPreview.date,
                status: 'SKIPPED',
                remotePostId: String(match.id),
                remoteUrl: match.link,
                errorMessage: 'Matéria já encontrada no WordPress destino.',
                processedAt: new Date(),
              },
            })
            await syncBatchCounters(batchId)
            continue
          }
        }

        let dateMode: 'now' | 'original' | 'custom' = 'now'
        let customDate: Date | null = null
        if (batch.dateMode === 'original') {
          dateMode = 'original'
        } else if (batch.dateMode === 'custom' && baseCustomDate) {
          dateMode = 'custom'
          customDate = new Date(
            baseCustomDate.getTime() + successOffsetIndex * (batch.staggerMinutes || 0) * 60_000
          )
        } else if ((batch.staggerMinutes || 0) > 0) {
          dateMode = 'custom'
          customDate = new Date(Date.now() + successOffsetIndex * batch.staggerMinutes * 60_000)
        }

        const rep = await replicateExternalPostToTargets({
          sourceSiteId: sourceSite.id,
          sourcePostId: item.sourcePostId,
          targetSiteIds: [targetSite.id],
          targetStatus: batch.targetStatus === 'publish' ? 'publish' : 'draft',
          dateMode,
          customDate,
          rehostInlineImages: batch.rehostInlineImages,
          importToCentral: true,
          mode: 'BATCH',
        })

        const targetRes = rep.results[0]
        if (!targetRes || !targetRes.ok) {
          throw new Error(targetRes?.error || 'Falha ao replicar matéria.')
        }

        successOffsetIndex++
        await prisma.syncBatchItem.update({
          where: { id: item.id },
          data: {
            sourceTitle: wpPreview.title,
            sourceDate: wpPreview.date,
            status: 'SUCCESS',
            remotePostId: targetRes.remotePostId || null,
            remoteUrl: targetRes.remoteUrl || null,
            errorMessage: targetRes.error || null,
            processedAt: new Date(),
          },
        })
      } else {
        throw new Error('Item de lote sem referência válida.')
      }
    } catch (err: any) {
      await prisma.syncBatchItem.update({
        where: { id: item.id },
        data: {
          status: 'FAILED',
          errorMessage: err?.message || 'Erro ao processar item.',
          processedAt: new Date(),
        },
      })
    }

    await syncBatchCounters(batchId)
    await sleep(450)
  }

  const finalBatch = await prisma.syncBatch.findUnique({ where: { id: batchId } })
  if (finalBatch && finalBatch.status !== 'CANCELLED') {
    await syncBatchCounters(batchId)
    await prisma.syncBatch.update({
      where: { id: batchId },
      data: { status: 'COMPLETED', finishedAt: new Date() },
    })

    const updated = await prisma.syncBatch.findUnique({ where: { id: batchId } })
    await prisma.activityLog.create({
      data: {
        type: 'BATCH',
        level: (updated?.failedItems || 0) > 0 ? 'WARN' : 'SUCCESS',
        message: `Lote "${finalBatch.name}" concluído: ${updated?.successItems || 0} sucesso, ${updated?.skippedItems || 0} ignorado(s), ${updated?.failedItems || 0} falha(s).`,
        details: JSON.stringify({
          batchId,
          targetSiteIds: safeJsonParse<string[]>(finalBatch.targetSiteIdsJson, []),
        }),
      },
    })
  }
}

export async function syncBatchCounters(batchId: string) {
  const counts = await prisma.syncBatchItem.groupBy({
    by: ['status'],
    where: { batchId },
    _count: { _all: true },
  })

  let successItems = 0
  let skippedItems = 0
  let failedItems = 0
  let totalItems = 0

  for (const row of counts) {
    totalItems += row._count._all
    if (row.status === 'SUCCESS') successItems = row._count._all
    if (row.status === 'SKIPPED') skippedItems = row._count._all
    if (row.status === 'FAILED') failedItems = row._count._all
  }

  const processedItems = successItems + skippedItems + failedItems

  await prisma.syncBatch.update({
    where: { id: batchId },
    data: { totalItems, processedItems, successItems, skippedItems, failedItems },
  })
}
