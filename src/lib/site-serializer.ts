import { safeJsonParse } from '@/lib/dispatcher'

export function siteHasCredentials(site: {
  kind: string
  role: string
  wpUsername?: string | null
  wpAppPassword?: string | null
  hasWpAppPassword?: boolean
  apiKey?: string | null
  hasApiKey?: boolean
}): boolean {
  if (site.kind === 'WORDPRESS' && site.role === 'SOURCE') {
    return true
  }
  if (site.kind === 'WORDPRESS' || site.kind === 'WEBCO_ADMIN') {
    const hasPass =
      typeof site.hasWpAppPassword === 'boolean'
        ? site.hasWpAppPassword
        : Boolean(site.wpAppPassword?.trim())
    return Boolean(site.wpUsername?.trim()) && hasPass
  }
  return typeof site.hasApiKey === 'boolean'
    ? site.hasApiKey
    : Boolean(site.apiKey?.trim())
}

export function isPublishTargetEnabled(site: {
  role: string
  active: boolean
  publishEnabled?: boolean | null
}): boolean {
  return (
    site.active !== false &&
    site.publishEnabled !== false &&
    (site.role === 'TARGET' || site.role === 'BOTH')
  )
}

export function sanitizeSiteForClient(site: any) {
  return {
    id: site.id,
    name: site.name,
    slug: site.slug,
    baseUrl: site.baseUrl,
    kind: site.kind,
    role: site.role,
    active: site.active,
    publishEnabled: site.publishEnabled !== false,
    wpUsername: site.wpUsername,
    hasWpAppPassword: Boolean(site.wpAppPassword?.trim()),
    wpDefaultAuthorId: site.wpDefaultAuthorId,
    wpAuthorDisplay: site.wpAuthorDisplay || 'CONTENT_TOP',
    apiEndpoint: site.apiEndpoint,
    hasApiKey: Boolean(site.apiKey?.trim()),
    hasCredentials: siteHasCredentials(site),
    customHeaders: safeJsonParse<Record<string, string>>(site.customHeadersJson, {}),
    defaultStatus: site.defaultStatus,
    defaultDateMode: site.defaultDateMode,
    rehostImages: site.rehostImages,
    syncTags: site.syncTags,
    fallbackCategoryId: site.fallbackCategoryId,
    alwaysIncludeFallback: site.alwaysIncludeFallback,
    categoryMapping: safeJsonParse<Record<string, string>>(site.categoryMappingJson, {}),
    cachedCategories: safeJsonParse<Array<{ id: string; name: string; slug: string }>>(
      site.cachedCategoriesJson,
      []
    ),
    lastTestedAt: site.lastTestedAt,
    lastTestOk: site.lastTestOk,
    lastTestMessage: site.lastTestMessage,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  }
}
