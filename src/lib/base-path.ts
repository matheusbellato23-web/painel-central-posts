const rawBase = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim()

export const BASE_PATH =
  rawBase && rawBase !== '/'
    ? `/${rawBase.replace(/^\/+|\/+$/g, '')}`
    : ''

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${BASE_PATH}${normalized}`
}
