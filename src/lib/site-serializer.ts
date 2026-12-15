import { safeJsonParse } from '@/lib/dispatcher'

export function sanitizeSiteForClient(site: any) {
  return {
    id: site.id,
    name: site.name,
    slug: site.slug,
    baseUrl: site.baseUrl,
    kind: site.kind,
    role: site.role,
    active: site.active,
    wpUsername: site.wpUsername,
    hasWpAppPassword: Boolean(site.wpAppPassword?.trim()),
    wpDefaultAuthorId: site.wpDefaultAuthorId,
    wpAuthorDisplay: site.wpAuthorDisplay || 'CONTENT_TOP',
    apiEndpoint: site.apiEndpoint,
    hasApiKey: Boolean(site.apiKey?.trim()),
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
