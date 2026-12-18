export function normalizeBaseUrl(raw: string): string {
  const trimmed = (raw || '').trim()
  if (!trimmed) return ''
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return withProto
    .replace(/\/(wp-admin|wp-login\.php|wp-json)(\/.*)?$/i, '')
    .replace(/\/+$/, '')
}

export function isAllowedRemoteUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:')
    ) {
      return false
    }
    return true
  } catch {
    return false
  }
}

export function buildWpAdminEditUrl(
  baseUrl: string,
  postId?: string | number | null
): string | null {
  if (!baseUrl || !postId) return null
  const clean = baseUrl.replace(/\/+$/, '')
  return `${clean}/wp-admin/post.php?post=${postId}&action=edit`
}

export function getWpStatusLabel(status?: string | null): string {
  if (!status) return '—'
  const s = status.toLowerCase()
  if (s === 'publish' || s === 'published') return 'Publicado'
  if (s === 'draft') return 'Rascunho'
  if (s === 'future' || s === 'scheduled') return 'Agendado'
  if (s === 'pending') return 'Pendente'
  if (s === 'private') return 'Privado'
  return status
}

export function getSiteKindLabel(kind: string): string {
  if (kind === 'WORDPRESS') return 'WordPress'
  if (kind === 'WEBCO_ADMIN') return 'Código Interno (Admin)'
  if (kind === 'INTERNAL_NEXT') return 'Código Interno (API Key)'
  if (kind === 'CUSTOM_WEBHOOK') return 'Webhook / API'
  return kind
}

export function getSiteRoleLabel(role: string): string {
  if (role === 'SOURCE') return 'Origem'
  if (role === 'TARGET') return 'Destino'
  if (role === 'BOTH') return 'Origem e Destino'
  return role
}

export function getBatchStatusMeta(status: string): {
  label: string
  badgeClass: string
} {
  switch (status) {
    case 'COMPLETED':
      return {
        label: 'Concluído',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      }
    case 'RUNNING':
      return {
        label: 'Processando',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      }
    case 'QUEUED':
      return {
        label: 'Na fila',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      }
    case 'PAUSED':
      return {
        label: 'Pausado',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      }
    case 'CANCELLED':
      return {
        label: 'Cancelado',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
      }
    case 'FAILED':
      return {
        label: 'Falhou',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      }
    default:
      return {
        label: status,
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      }
  }
}
