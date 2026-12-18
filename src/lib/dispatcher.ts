import path from 'path'
import fs from 'fs/promises'
import { prisma } from '@/lib/prisma'
import { apiUrl } from '@/lib/base-path'
import { toWpBrazilDateTime } from '@/lib/date'
import { slugify } from '@/lib/formatArticleHtml'
import { isAllowedRemoteUrl, normalizeBaseUrl } from '@/lib/url-utils'
import {
  applyWpAuthorBylineHtml,
  buildWpAuthHeader,
  fetchSourcePostFull,
  fetchTargetPostsIndex,
  fetchWpCategories,
  resolveTargetTagIds,
  resolveWpAuthorTarget,
  uploadBufferToTargetWp,
  uploadRemoteImageToTargetWp,
  upsertTargetWpPost,
  type WpAuthorDisplayMode,
  type WpTargetPostIndexItem,
} from '@/lib/wp-client'
import { dispatchToInternalSite } from '@/lib/internal-client'
import {
  fetchWebcoAdminCategories,
  fetchWebcoAdminPostsIndex,
  loginWebcoAdmin,
  uploadBufferToWebcoAdmin,
  upsertWebcoAdminPost,
} from '@/lib/webco-admin-client'

export interface CachedSiteCategory {
  id: string
  name: string
  slug: string
}

/**
 * Loads an index of existing posts on a target site (WordPress or Webco Admin) for duplicate checks.
 */
export async function fetchTargetIndexForSite(
  site: {
    baseUrl: string
    kind: string
    wpUsername: string
    wpAppPassword: string
  },
  options: { after?: string; forceRefresh?: boolean } = {}
): Promise<WpTargetPostIndexItem[]> {
  if (site.kind === 'WORDPRESS') {
    const authHeader =
      site.wpUsername.trim() && site.wpAppPassword.trim()
        ? buildWpAuthHeader(site.wpUsername, site.wpAppPassword)
        : undefined
    return fetchTargetPostsIndex(site.baseUrl, {
      after: options.after,
      authHeader,
      forceRefresh: options.forceRefresh,
    }).catch(() => [])
  }

  if (site.kind === 'WEBCO_ADMIN' && site.wpUsername.trim() && site.wpAppPassword.trim()) {
    return fetchWebcoAdminPostsIndex(site.baseUrl, site.wpUsername, site.wpAppPassword, {
      forceRefresh: options.forceRefresh,
    }).catch(() => [])
  }

  return []
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function guessMimeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase()
  if (ext === '.png') return 'image/png'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.gif') return 'image/gif'
  return 'image/jpeg'
}

function isLocalUploadUrl(rawUrl: string): string | null {
  const clean = rawUrl.split('?')[0].split('#')[0].trim()
  const basePrefix = apiUrl('/api/uploads/')
  if (clean.startsWith('/api/uploads/') || clean.startsWith(basePrefix)) {
    const filename = path.basename(clean)
    if (filename && !filename.includes('..')) return filename
  }
  return null
}

async function loadMediaPayload(rawUrl: string): Promise<{
  buffer: Buffer
  filename: string
  mimeType: string
} | null> {
  const localFilename = isLocalUploadUrl(rawUrl)
  if (localFilename) {
    const localPath = path.join(process.cwd(), 'public', 'uploads', localFilename)
    const buffer = await fs.readFile(localPath)
    return {
      buffer,
      filename: localFilename,
      mimeType: guessMimeFromFilename(localFilename),
    }
  }

  if (/^https?:\/\//i.test(rawUrl) && isAllowedRemoteUrl(rawUrl)) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25000)
    try {
      const res = await fetch(rawUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; CentralPostsHub/1.0)',
          Accept: 'image/*,*/*;q=0.8',
        },
        signal: controller.signal,
      })
      if (!res.ok) return null
      const mimeType =
        res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg'
      const buffer = Buffer.from(await res.arrayBuffer())
      const rawName = path.basename(rawUrl.split('?')[0].split('#')[0]) || 'imagem.jpg'
      return {
        buffer,
        filename: rawName,
        mimeType: mimeType.startsWith('image/') ? mimeType : 'image/jpeg',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  return null
}

async function rehostInlineHtmlForWp(params: {
  html: string
  targetUrl: string
  authHeader: string
  warnings: string[]
}): Promise<{ html: string; count: number }> {
  const cleanTarget = normalizeBaseUrl(params.targetUrl)
  const targetHost = (() => {
    try {
      return new URL(cleanTarget).hostname.toLowerCase()
    } catch {
      return ''
    }
  })()

  const matches = params.html.match(/<img\b[^>]*>/gi)
  if (!matches || matches.length === 0) return { html: params.html, count: 0 }

  const uploadedMap = new Map<string, { id: number; sourceUrl: string }>()
  let resultHtml = params.html
  let count = 0

  for (const imgTag of matches) {
    const srcMatch = imgTag.match(/\bsrc=["']([^"']+)["']/i)
    if (!srcMatch) continue
    const originalSrc = srcMatch[1].trim()
    if (!originalSrc || originalSrc.startsWith('data:')) continue

    try {
      if (
        originalSrc.startsWith('http') &&
        new URL(originalSrc).hostname.toLowerCase() === targetHost
      ) {
        continue
      }
    } catch {}

    const altMatch = imgTag.match(/\balt=["']([^"']*)["']/i)
    const altText = altMatch ? altMatch[1] : ''

    let uploaded = uploadedMap.get(originalSrc)
    if (!uploaded) {
      try {
        const localFile = isLocalUploadUrl(originalSrc)
        if (localFile) {
          const media = await loadMediaPayload(originalSrc)
          if (media) {
            uploaded = await uploadBufferToTargetWp({
              buffer: media.buffer,
              filename: media.filename,
              contentType: media.mimeType,
              targetUrl: cleanTarget,
              authHeader: params.authHeader,
              altText,
            })
          }
        } else if (/^https?:\/\//i.test(originalSrc)) {
          uploaded = await uploadRemoteImageToTargetWp({
            imageUrl: originalSrc,
            targetUrl: cleanTarget,
            authHeader: params.authHeader,
            altText,
          })
        }
        if (uploaded) {
          uploadedMap.set(originalSrc, uploaded)
          count++
        }
      } catch (err: any) {
        params.warnings.push(`Imagem inline mantida na origem: ${err?.message || 'erro'}`)
        continue
      }
    }

    if (uploaded?.sourceUrl) {
      const updatedTag = imgTag
        .replace(/\bsrc=["'][^"']+["']/i, `src="${uploaded.sourceUrl}"`)
        .replace(/\s+srcset=["'][^"']*["']/gi, '')
        .replace(/\s+sizes=["'][^"']*["']/gi, '')
        .replace(/\bwp-image-\d+\b/gi, `wp-image-${uploaded.id}`)
      resultHtml = resultHtml.replace(imgTag, updatedTag)
    }
  }

  return { html: resultHtml, count }
}

export function resolveCategoriesForTargetSite(params: {
  centralCategorySlugs: string[]
  siteCachedCategories: CachedSiteCategory[]
  manualMapping: Record<string, string>
  fallbackCategoryId: string
  alwaysIncludeFallback: boolean
  explicitOverrideIds?: string[]
}): string[] {
  if (params.explicitOverrideIds && params.explicitOverrideIds.length > 0) {
    return Array.from(new Set(params.explicitOverrideIds.map(String)))
  }

  const byId = new Map(params.siteCachedCategories.map((c) => [String(c.id), String(c.id)]))
  const bySlug = new Map(
    params.siteCachedCategories.map((c) => [c.slug.toLowerCase(), String(c.id)])
  )
  const byName = new Map(
    params.siteCachedCategories.map((c) => [slugify(c.name), String(c.id)])
  )

  const resolved = new Set<string>()

  for (const centralSlug of params.centralCategorySlugs) {
    const mapped = params.manualMapping[centralSlug]
    if (mapped) {
      resolved.add(String(mapped))
      continue
    }
    const norm = slugify(centralSlug)
    const slugMatch = bySlug.get(centralSlug.toLowerCase()) || bySlug.get(norm)
    if (slugMatch) {
      resolved.add(slugMatch)
      continue
    }
    const nameMatch = byName.get(norm)
    if (nameMatch) {
      resolved.add(nameMatch)
    }
  }

  const resolvedFallback = params.fallbackCategoryId
    ? byId.get(params.fallbackCategoryId) ||
      bySlug.get(params.fallbackCategoryId.toLowerCase()) ||
      params.fallbackCategoryId
    : ''

  if (params.alwaysIncludeFallback && resolvedFallback) {
    resolved.add(resolvedFallback)
  }

  if (resolved.size === 0) {
    if (resolvedFallback) {
      resolved.add(resolvedFallback)
    } else if (params.siteCachedCategories[0]) {
      resolved.add(String(params.siteCachedCategories[0].id))
    } else if (params.centralCategorySlugs.length > 0) {
      // Useful for INTERNAL_NEXT where slugs work directly even before category cache refresh
      return params.centralCategorySlugs
    }
  }

  return Array.from(resolved)
    .map((id) => byId.get(id) || id)
    .filter(Boolean)
}

export interface DispatchOptions {
  targetStatus?: 'publish' | 'draft' | 'future'
  targetCategoryIds?: string[]
  featuredOnTarget?: boolean
  scheduledFor?: Date | null
  rehostImages?: boolean
  updateIfExisting?: boolean
}

export async function dispatchCentralPostToSite(
  postId: string,
  siteId: string,
  options: DispatchOptions = {}
) {
  const [post, site] = await Promise.all([
    prisma.centralPost.findUnique({ where: { id: postId } }),
    prisma.site.findUnique({ where: { id: siteId } }),
  ])

  if (!post) throw new Error('Matéria não encontrada na Central.')
  if (!site) throw new Error('Portal de destino não encontrado.')

  const existingDispatch = await prisma.postDispatch.findUnique({
    where: { postId_siteId: { postId, siteId } },
  })

  const postCategories = safeJsonParse<string[]>(post.categoriesJson, [])
  const postTags = safeJsonParse<string[]>(post.tagsJson, [])
  const explicitCategories =
    options.targetCategoryIds ??
    safeJsonParse<string[]>(existingDispatch?.targetCategoryIdsJson, [])

  const effectiveDate =
    options.scheduledFor ?? existingDispatch?.scheduledFor ?? post.publishedAt
  const baseRequestedStatus =
    options.targetStatus ??
    (existingDispatch?.targetStatus as 'publish' | 'draft' | 'future' | undefined) ??
    (post.status === 'DRAFT' ? 'draft' : 'publish')

  let wpStatus: 'publish' | 'draft' | 'future' =
    baseRequestedStatus === 'draft' ? 'draft' : 'publish'
  if (wpStatus === 'publish' && effectiveDate.getTime() > Date.now() + 60_000) {
    wpStatus = 'future'
  }

  const featuredOnTarget =
    options.featuredOnTarget ?? existingDispatch?.featuredOnTarget ?? post.featured

  // Mark as PROCESSING
  await prisma.postDispatch.upsert({
    where: { postId_siteId: { postId, siteId } },
    create: {
      postId,
      siteId,
      targetStatus: wpStatus,
      targetCategoryIdsJson: JSON.stringify(explicitCategories),
      featuredOnTarget,
      scheduledFor: effectiveDate,
      state: 'PROCESSING',
      errorMessage: null,
    },
    update: {
      targetStatus: wpStatus,
      targetCategoryIdsJson: JSON.stringify(explicitCategories),
      featuredOnTarget,
      scheduledFor: effectiveDate,
      state: 'PROCESSING',
      errorMessage: null,
    },
  })

  const warnings: string[] = []

  try {
    let remotePostId = ''
    let remoteSlug = post.slug
    let remoteUrl = ''
    let rehostedCount = 0

    let cachedCategories = safeJsonParse<CachedSiteCategory[]>(site.cachedCategoriesJson, [])
    const manualMapping = safeJsonParse<Record<string, string>>(site.categoryMappingJson, {})

    if (site.kind === 'WORDPRESS') {
      if (!site.wpUsername.trim() || !site.wpAppPassword.trim()) {
        throw new Error(
          `Portal "${site.name}" está sem usuário ou Senha de Aplicativo configurada.`
        )
      }

      const authHeader = buildWpAuthHeader(site.wpUsername, site.wpAppPassword)
      const cleanTarget = normalizeBaseUrl(site.baseUrl)

      // Refresh WP categories if cache empty
      if (cachedCategories.length === 0) {
        const fetched = await fetchWpCategories(cleanTarget, authHeader)
        cachedCategories = fetched.map((c) => ({
          id: String(c.id),
          name: c.name,
          slug: c.slug,
        }))
        if (cachedCategories.length > 0) {
          await prisma.site.update({
            where: { id: site.id },
            data: { cachedCategoriesJson: JSON.stringify(cachedCategories) },
          })
        }
      }

      const resolvedCatStrings = resolveCategoriesForTargetSite({
        centralCategorySlugs: postCategories,
        siteCachedCategories: cachedCategories,
        manualMapping,
        fallbackCategoryId: site.fallbackCategoryId,
        alwaysIncludeFallback: site.alwaysIncludeFallback,
        explicitOverrideIds: explicitCategories,
      })
      const wpCatIds = resolvedCatStrings
        .map((id) => Number(id))
        .filter((n) => !Number.isNaN(n) && n > 0)

      // Upload cover image
      let featuredMediaId: number | undefined
      if (post.coverImage) {
        try {
          const media = await loadMediaPayload(post.coverImage)
          if (media) {
            const uploaded = await uploadBufferToTargetWp({
              buffer: media.buffer,
              filename: media.filename,
              contentType: media.mimeType,
              targetUrl: cleanTarget,
              authHeader,
              altText: post.title,
            })
            featuredMediaId = uploaded.id
            rehostedCount++
          }
        } catch (err: any) {
          warnings.push(`Capa não re-hospedada: ${err?.message || 'erro'}`)
        }
      }

      // Re-host inline images
      let finalHtml = post.contentHtml
      if ((options.rehostImages ?? site.rehostImages) && finalHtml) {
        const resInline = await rehostInlineHtmlForWp({
          html: finalHtml,
          targetUrl: cleanTarget,
          authHeader,
          warnings,
        })
        finalHtml = resInline.html
        rehostedCount += resInline.count
      }

      // Tags
      let wpTagIds: number[] = []
      if (site.syncTags && postTags.length > 0) {
        wpTagIds = await resolveTargetTagIds(cleanTarget, authHeader, postTags)
      }

      const existingWpId =
        options.updateIfExisting !== false && existingDispatch?.remotePostId
          ? Number(existingDispatch.remotePostId)
          : undefined

      const wpAuthorDisplay: WpAuthorDisplayMode =
        site.wpAuthorDisplay === 'CONTENT_BOTTOM' || site.wpAuthorDisplay === 'WP_USER_ONLY'
          ? site.wpAuthorDisplay
          : 'CONTENT_TOP'

      const desiredAuthor = (post.authorName || '').trim()
      const authorTarget = await resolveWpAuthorTarget({
        baseUrl: cleanTarget,
        authHeader,
        desiredAuthorName: desiredAuthor,
        fallbackAuthorId: site.wpDefaultAuthorId,
      })

      let wpHtmlToSend = finalHtml
      if (
        desiredAuthor &&
        !authorTarget.exactNameMatch &&
        wpAuthorDisplay !== 'WP_USER_ONLY'
      ) {
        wpHtmlToSend = applyWpAuthorBylineHtml({
          html: wpHtmlToSend,
          authorName: desiredAuthor,
          position: wpAuthorDisplay,
        })
      }

      let wpResult = await upsertTargetWpPost({
        targetUrl: cleanTarget,
        authHeader,
        existingPostId:
          existingWpId && !Number.isNaN(existingWpId) ? existingWpId : undefined,
        title: post.title,
        content: wpHtmlToSend,
        excerpt: post.excerpt || '',
        slug: post.slug,
        status: wpStatus,
        date: toWpBrazilDateTime(effectiveDate),
        categories: wpCatIds,
        tags: wpTagIds,
        featuredMediaId,
        author: authorTarget.matchedUserId,
      })

      // If matched another WP user ID but account lacked permission to assign author, add editorial byline fallback
      if (
        desiredAuthor &&
        authorTarget.exactNameMatch &&
        authorTarget.matchedUserId &&
        !wpResult.authorAssigned
      ) {
        if (wpAuthorDisplay !== 'WP_USER_ONLY') {
          wpHtmlToSend = applyWpAuthorBylineHtml({
            html: finalHtml,
            authorName: desiredAuthor,
            position: wpAuthorDisplay,
          })
          wpResult = await upsertTargetWpPost({
            targetUrl: cleanTarget,
            authHeader,
            existingPostId: wpResult.id,
            title: post.title,
            content: wpHtmlToSend,
            excerpt: post.excerpt || '',
            slug: post.slug,
            status: wpStatus,
            date: toWpBrazilDateTime(effectiveDate),
            categories: wpCatIds,
            tags: wpTagIds,
            featuredMediaId,
          })
        } else {
          warnings.push(
            `Conta WP sem permissão para atribuir post a "${desiredAuthor}"; mantido no autor padrão do WordPress.`
          )
        }
      } else if (
        desiredAuthor &&
        !authorTarget.exactNameMatch &&
        wpAuthorDisplay === 'WP_USER_ONLY'
      ) {
        warnings.push(
          `Autor "${desiredAuthor}" não corresponde a usuário cadastrado no WordPress; mantido o autor padrão da conta.`
        )
      }

      remotePostId = String(wpResult.id)
      remoteSlug = wpResult.slug
      remoteUrl = wpResult.link
    } else if (site.kind === 'WEBCO_ADMIN') {
      if (!site.wpUsername.trim() || !site.wpAppPassword.trim()) {
        throw new Error(
          `Portal "${site.name}" está sem e-mail ou senha administrativa configurada.`
        )
      }

      const cookieHeader = await loginWebcoAdmin(
        site.baseUrl,
        site.wpUsername,
        site.wpAppPassword
      )

      if (cachedCategories.length === 0) {
        cachedCategories = await fetchWebcoAdminCategories(site.baseUrl, cookieHeader)
        if (cachedCategories.length > 0) {
          await prisma.site.update({
            where: { id: site.id },
            data: { cachedCategoriesJson: JSON.stringify(cachedCategories) },
          })
        }
      }

      const resolvedCategoryIds = resolveCategoriesForTargetSite({
        centralCategorySlugs: postCategories,
        siteCachedCategories: cachedCategories,
        manualMapping,
        fallbackCategoryId: site.fallbackCategoryId,
        alwaysIncludeFallback: site.alwaysIncludeFallback,
        explicitOverrideIds: explicitCategories,
      })

      let finalCover = post.coverImage
      if (post.coverImage && (options.rehostImages ?? site.rehostImages)) {
        try {
          const media = await loadMediaPayload(post.coverImage)
          if (media) {
            finalCover = await uploadBufferToWebcoAdmin({
              baseUrl: site.baseUrl,
              cookieHeader,
              buffer: media.buffer,
              filename: media.filename,
              mimeType: media.mimeType,
            })
            rehostedCount++
          }
        } catch (err: any) {
          warnings.push(`Capa mantida na URL original: ${err?.message || 'erro'}`)
        }
      }

      let finalHtml = post.contentHtml
      if ((options.rehostImages ?? site.rehostImages) && finalHtml) {
        const matches = finalHtml.match(/<img\b[^>]*>/gi) || []
        const uploadedUrlMap = new Map<string, string>()
        for (const tag of matches) {
          const m = tag.match(/\bsrc=["']([^"']+)["']/i)
          if (!m) continue
          const src = m[1].trim()
          if (!src || src.startsWith('data:')) continue
          let uploadedUrl = uploadedUrlMap.get(src)
          if (!uploadedUrl) {
            const media = await loadMediaPayload(src).catch(() => null)
            if (media) {
              try {
                uploadedUrl = await uploadBufferToWebcoAdmin({
                  baseUrl: site.baseUrl,
                  cookieHeader,
                  buffer: media.buffer,
                  filename: media.filename,
                  mimeType: media.mimeType,
                })
                uploadedUrlMap.set(src, uploadedUrl)
                rehostedCount++
              } catch (err: any) {
                warnings.push(`Imagem inline mantida na origem: ${err?.message || 'erro'}`)
              }
            }
          }
          if (uploadedUrl) {
            finalHtml = finalHtml.split(src).join(uploadedUrl)
          }
        }
      }

      const webcoRes = await upsertWebcoAdminPost({
        baseUrl: site.baseUrl,
        cookieHeader,
        existingPostId:
          options.updateIfExisting !== false ? existingDispatch?.remotePostId : null,
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt || '',
        content: finalHtml,
        coverImage: finalCover,
        authorName: post.authorName,
        categoryIds: resolvedCategoryIds,
        featured: featuredOnTarget,
        status: wpStatus,
        publishedAt: effectiveDate,
      })

      remotePostId = webcoRes.remotePostId
      remoteSlug = webcoRes.remoteSlug
      remoteUrl = webcoRes.remoteUrl
    } else {
      // INTERNAL_NEXT or CUSTOM_WEBHOOK
      const resolvedCategories = resolveCategoriesForTargetSite({
        centralCategorySlugs: postCategories,
        siteCachedCategories: cachedCategories,
        manualMapping,
        fallbackCategoryId: site.fallbackCategoryId,
        alwaysIncludeFallback: site.alwaysIncludeFallback,
        explicitOverrideIds: explicitCategories,
      })

      let coverImageBase64: {
        filename: string
        mimeType: string
        base64: string
      } | null = null

      if (post.coverImage && (options.rehostImages ?? site.rehostImages)) {
        const media = await loadMediaPayload(post.coverImage)
        if (media) {
          coverImageBase64 = {
            filename: media.filename,
            mimeType: media.mimeType,
            base64: media.buffer.toString('base64'),
          }
          rehostedCount++
        }
      }

      const inlineImages: Array<{
        originalUrl: string
        filename: string
        mimeType: string
        base64: string
      }> = []

      if ((options.rehostImages ?? site.rehostImages) && post.contentHtml) {
        const matches = post.contentHtml.match(/<img\b[^>]*>/gi) || []
        const seenUrls = new Set<string>()
        for (const tag of matches) {
          const m = tag.match(/\bsrc=["']([^"']+)["']/i)
          if (!m) continue
          const src = m[1].trim()
          if (!src || src.startsWith('data:') || seenUrls.has(src)) continue
          seenUrls.add(src)
          const media = await loadMediaPayload(src).catch(() => null)
          if (media) {
            inlineImages.push({
              originalUrl: src,
              filename: media.filename,
              mimeType: media.mimeType,
              base64: media.buffer.toString('base64'),
            })
            rehostedCount++
          }
        }
      }

      const result = await dispatchToInternalSite({
        baseUrl: site.baseUrl,
        apiEndpoint: site.apiEndpoint,
        apiKey: site.apiKey,
        customHeadersJson: site.customHeadersJson,
        payload: {
          action: 'upsert',
          externalId: post.id,
          remotePostId:
            options.updateIfExisting !== false ? existingDispatch?.remotePostId : null,
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt || '',
          contentHtml: post.contentHtml,
          coverImageUrl: post.coverImage,
          coverImageBase64,
          inlineImages,
          authorName: post.authorName,
          categories: resolvedCategories,
          tags: postTags,
          featured: featuredOnTarget,
          status: wpStatus,
          publishedAt: effectiveDate.toISOString(),
        },
      })

      remotePostId = result.remotePostId
      remoteSlug = result.remoteSlug
      remoteUrl = result.remoteUrl
    }

    const finalState =
      wpStatus === 'draft'
        ? 'DRAFT'
        : wpStatus === 'future'
        ? 'SCHEDULED'
        : 'PUBLISHED'

    const updated = await prisma.postDispatch.update({
      where: { postId_siteId: { postId, siteId } },
      data: {
        state: finalState,
        remotePostId,
        remoteSlug,
        remoteUrl,
        rehostedImagesCount: rehostedCount,
        errorMessage: warnings.length > 0 ? warnings.join(' | ') : null,
        lastDispatchedAt: new Date(),
      },
      include: { site: true },
    })

    await prisma.activityLog.create({
      data: {
        type: 'DISPATCH',
        level: warnings.length > 0 ? 'WARN' : 'SUCCESS',
        message: `"${post.title}" enviada para ${site.name} (${finalState})`,
        details: JSON.stringify({
          postId: post.id,
          siteId: site.id,
          remotePostId,
          remoteUrl,
          warnings,
        }),
      },
    })

    return updated
  } catch (err: any) {
    const errMsg = err?.message || 'Falha desconhecida ao enviar para o portal.'
    const failed = await prisma.postDispatch.update({
      where: { postId_siteId: { postId, siteId } },
      data: {
        state: 'FAILED',
        errorMessage: errMsg,
        lastDispatchedAt: new Date(),
      },
      include: { site: true },
    })

    await prisma.activityLog.create({
      data: {
        type: 'DISPATCH',
        level: 'ERROR',
        message: `Erro ao enviar "${post.title}" para ${site.name}: ${errMsg}`,
        details: JSON.stringify({ postId: post.id, siteId: site.id }),
      },
    })

    return failed
  }
}

/**
 * Imports a post from an external WordPress source into CentralPost (deduped by originSiteId + originPostId).
 */
export async function importWpPostToCentral(params: {
  sourceSiteId: string
  sourcePostId: number
  status?: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED'
  publishedAt?: Date
  userId?: string | null
}) {
  const sourceSite = await prisma.site.findUnique({
    where: { id: params.sourceSiteId },
  })
  if (!sourceSite) throw new Error('Portal de origem não encontrado.')

  const wpPost = await fetchSourcePostFull(sourceSite.baseUrl, params.sourcePostId)

  const existing = await prisma.centralPost.findFirst({
    where: {
      originSiteId: sourceSite.id,
      originPostId: wpPost.id,
    },
  })

  if (existing) {
    return { centralPost: existing, wpPost, created: false }
  }

  // Ensure unique slug in central DB
  const baseSlug = slugify(wpPost.slug || wpPost.title) || `materia-${wpPost.id}`
  let finalSlug = baseSlug
  const slugConflict = await prisma.centralPost.findUnique({
    where: { slug: finalSlug },
    select: { id: true },
  })
  if (slugConflict) {
    finalSlug = `${baseSlug}-${wpPost.id}`
  }

  // Match WP category names/slugs to central category slugs if possible
  const centralCats = await prisma.centralCategory.findMany()
  const matchedCentralSlugs = new Set<string>(['todas-as-noticias'])
  for (const name of wpPost.categoryNames) {
    const s = slugify(name)
    const found = centralCats.find((c) => c.slug === s || slugify(c.name) === s)
    if (found) matchedCentralSlugs.add(found.slug)
  }

  const centralPost = await prisma.centralPost.create({
    data: {
      title: wpPost.title,
      slug: finalSlug,
      excerpt: wpPost.excerpt || null,
      contentHtml: wpPost.contentHtml,
      coverImage: wpPost.featuredImageUrl,
      authorName: wpPost.authorName || sourceSite.name,
      categoriesJson: JSON.stringify(Array.from(matchedCentralSlugs)),
      tagsJson: JSON.stringify(wpPost.tagNames || []),
      status: params.status || 'DRAFT',
      publishedAt: params.publishedAt || new Date(),
      originType: 'WP_IMPORT',
      originSiteId: sourceSite.id,
      originPostId: wpPost.id,
      originUrl: wpPost.link,
      userId: params.userId || null,
    },
  })

  return { centralPost, wpPost, created: true }
}

/**
 * Replicates an external WordPress post to one or more target sites (and optionally creates a CentralPost).
 */
export async function replicateExternalPostToTargets(params: {
  sourceSiteId: string
  sourcePostId: number
  targetSiteIds: string[]
  targetStatus?: 'draft' | 'publish'
  dateMode?: 'now' | 'original' | 'custom'
  customDate?: Date | null
  rehostInlineImages?: boolean
  importToCentral?: boolean
  mode?: 'MANUAL' | 'BATCH' | 'AUTO'
}) {
  const sourceSite = await prisma.site.findUnique({ where: { id: params.sourceSiteId } })
  if (!sourceSite) throw new Error('Portal de origem não encontrado.')

  const wpPost = await fetchSourcePostFull(sourceSite.baseUrl, params.sourcePostId)
  const targetStatus = params.targetStatus || 'draft'

  let effectiveDate = new Date()
  if (params.dateMode === 'custom' && params.customDate) {
    effectiveDate = params.customDate
  } else if (params.dateMode === 'original' && wpPost.date) {
    const d = new Date(wpPost.date)
    if (!Number.isNaN(d.getTime())) effectiveDate = d
  }

  // Always maintain a CentralPost if importToCentral is true (default true so everything is unified!)
  const shouldImport = params.importToCentral !== false
  let centralPostId: string | null = null

  if (shouldImport) {
    const imported = await importWpPostToCentral({
      sourceSiteId: sourceSite.id,
      sourcePostId: wpPost.id,
      status: targetStatus === 'draft' ? 'DRAFT' : 'PUBLISHED',
      publishedAt: effectiveDate,
    })
    centralPostId = imported.centralPost.id
  }

  const results: Array<{
    targetSiteId: string
    targetName: string
    ok: boolean
    remotePostId?: string | null
    remoteUrl?: string | null
    error?: string | null
  }> = []

  for (const targetSiteId of params.targetSiteIds) {
    const targetSite = await prisma.site.findUnique({ where: { id: targetSiteId } })
    if (!targetSite) continue

    let dispatchOk = false
    let remotePostId: string | null = null
    let remoteSlug: string | null = null
    let remoteUrl: string | null = null
    let rehostedImagesCount = 0
    let errorMessage: string | null = null

    if (centralPostId) {
      const dispatch = await dispatchCentralPostToSite(centralPostId, targetSiteId, {
        targetStatus,
        scheduledFor: effectiveDate,
        rehostImages: params.rehostInlineImages ?? targetSite.rehostImages,
        updateIfExisting: false,
      })
      dispatchOk = dispatch.state !== 'FAILED'
      remotePostId = dispatch.remotePostId
      remoteSlug = dispatch.remoteSlug
      remoteUrl = dispatch.remoteUrl
      rehostedImagesCount = dispatch.rehostedImagesCount
      errorMessage = dispatch.errorMessage
    } else {
      // Fallback direct dispatch without saving CentralPost
      const tempPost = await importWpPostToCentral({
        sourceSiteId: sourceSite.id,
        sourcePostId: wpPost.id,
        status: targetStatus === 'draft' ? 'DRAFT' : 'PUBLISHED',
        publishedAt: effectiveDate,
      })
      const dispatch = await dispatchCentralPostToSite(
        tempPost.centralPost.id,
        targetSiteId,
        {
          targetStatus,
          scheduledFor: effectiveDate,
          rehostImages: params.rehostInlineImages ?? targetSite.rehostImages,
          updateIfExisting: false,
        }
      )
      dispatchOk = dispatch.state !== 'FAILED'
      remotePostId = dispatch.remotePostId
      remoteSlug = dispatch.remoteSlug
      remoteUrl = dispatch.remoteUrl
      rehostedImagesCount = dispatch.rehostedImagesCount
      errorMessage = dispatch.errorMessage
    }

    await prisma.syncedExternalPost.upsert({
      where: {
        sourceSiteId_sourcePostId_targetSiteId: {
          sourceSiteId: sourceSite.id,
          sourcePostId: wpPost.id,
          targetSiteId: targetSite.id,
        },
      },
      create: {
        sourceSiteId: sourceSite.id,
        sourcePostId: wpPost.id,
        sourceSlug: wpPost.slug,
        sourceTitle: wpPost.title,
        sourceDate: wpPost.date,
        targetSiteId: targetSite.id,
        centralPostId,
        remotePostId,
        remoteSlug,
        remoteUrl,
        targetStatus,
        publishedAt: effectiveDate.toISOString(),
        status: dispatchOk ? 'SYNCED' : 'FAILED',
        mode: params.mode || 'MANUAL',
        rehostedImagesCount,
        errorMessage,
      },
      update: {
        sourceTitle: wpPost.title,
        centralPostId,
        remotePostId,
        remoteSlug,
        remoteUrl,
        targetStatus,
        publishedAt: effectiveDate.toISOString(),
        status: dispatchOk ? 'SYNCED' : 'FAILED',
        mode: params.mode || 'MANUAL',
        rehostedImagesCount,
        errorMessage,
      },
    })

    results.push({
      targetSiteId: targetSite.id,
      targetName: targetSite.name,
      ok: dispatchOk,
      remotePostId,
      remoteUrl,
      error: errorMessage,
    })
  }

  return {
    centralPostId,
    sourcePost: wpPost,
    results,
  }
}
