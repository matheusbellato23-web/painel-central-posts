export const BRAZIL_TIMEZONE = 'America/Sao_Paulo'

function getBrazilParts(dateInput: Date | string = new Date()) {
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return null
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: BRAZIL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  }
}

export function formatBrDate(dateInput: Date | string): string {
  const p = getBrazilParts(dateInput)
  if (!p) return ''
  return `${p.day}/${p.month}/${p.year}`
}

export function formatBrDateTime(dateInput: Date | string): string {
  const p = getBrazilParts(dateInput)
  if (!p) return ''
  return `${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`
}

export function toBrazilDateOnly(dateInput: Date | string = new Date()): string {
  const p = getBrazilParts(dateInput)
  if (!p) return ''
  return `${p.year}-${p.month}-${p.day}`
}

export function toBrazilDateTimeLocal(dateInput: Date | string = new Date()): string {
  const p = getBrazilParts(dateInput)
  if (!p) return ''
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

export function toWpBrazilDateTime(dateInput: Date | string = new Date()): string {
  const p = getBrazilParts(dateInput)
  if (!p) return ''
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`
}

export function fromBrazilDateTimeLocal(raw?: string | null): Date | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  let iso = trimmed
  if (!/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
      iso = `${trimmed}:00-03:00`
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
      iso = `${trimmed}-03:00`
    } else {
      iso = `${trimmed}-03:00`
    }
  }

  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

export function getLastDaysRange(days = 7): { startDate: string; endDate: string } {
  const end = new Date()
  const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  return {
    startDate: toBrazilDateOnly(start),
    endDate: toBrazilDateOnly(end),
  }
}

export function getPostEditorialStatus(post: {
  status?: string
  published?: boolean
  publishedAt?: Date | string
}): 'PUBLISHED' | 'SCHEDULED' | 'DRAFT' {
  if (post.status === 'DRAFT' || post.published === false) return 'DRAFT'
  if (post.status === 'SCHEDULED') {
    if (post.publishedAt && new Date(post.publishedAt).getTime() <= Date.now()) {
      return 'PUBLISHED'
    }
    return 'SCHEDULED'
  }
  if (post.publishedAt && new Date(post.publishedAt).getTime() > Date.now()) {
    return 'SCHEDULED'
  }
  return 'PUBLISHED'
}
