const BLOCK_TAG_START =
  /^<(h[1-6]|p|div|figure|blockquote|ul|ol|table|section|article|aside|hr|video|iframe)\b/i

export function formatArticleHtml(raw: string): string {
  if (!raw || !raw.trim()) return ''

  const normalized = raw.replace(/\r\n/g, '\n').trim()
  const blocks = normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  return blocks
    .map((block) => {
      if (BLOCK_TAG_START.test(block)) {
        return block
      }
      return `<p>${block.replace(/\n/g, '<br />')}</p>`
    })
    .join('\n')
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  reg: '®',
  ordm: 'º',
  ordf: 'ª',
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return ''
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16)
      return Number.isNaN(code) ? _ : String.fromCodePoint(code)
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10)
      return Number.isNaN(code) ? _ : String.fromCodePoint(code)
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name] ?? full)
}

export function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function slugify(input: string): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
}

export function normalizeTitleForMatch(title: string): string {
  return stripHtmlTags(title)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitleForMatch(a)
  const nb = normalizeTitleForMatch(b)
  if (!na || !nb) return 0
  if (na === nb) return 1

  const tokensA = new Set(na.split(' ').filter((w) => w.length > 2))
  const tokensB = new Set(nb.split(' ').filter((w) => w.length > 2))
  if (tokensA.size === 0 || tokensB.size === 0) return 0

  let intersection = 0
  for (const t of Array.from(tokensA)) {
    if (tokensB.has(t)) intersection++
  }

  return (2 * intersection) / (tokensA.size + tokensB.size)
}
