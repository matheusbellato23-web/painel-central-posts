const http = require('http')
const crypto = require('crypto')
const next = require('next')

const dev = process.env.NODE_ENV !== 'production'
const port = parseInt(process.env.PORT || '3000', 10)
const hostname = process.env.BIND_HOST || '0.0.0.0'

const rawBase =
  process.env.NEXT_PUBLIC_BASE_PATH !== undefined
    ? process.env.NEXT_PUBLIC_BASE_PATH
    : !dev
    ? '/portal/admin'
    : ''

const BASE_PATH =
  rawBase && rawBase.trim() !== '/'
    ? `/${rawBase.trim().replace(/^\/+|\/+$/g, '')}`
    : ''

if (!process.env.__INTERNAL_CRON_TOKEN) {
  process.env.__INTERNAL_CRON_TOKEN = crypto.randomBytes(24).toString('hex')
}
const INTERNAL_CRON_TOKEN = process.env.__INTERNAL_CRON_TOKEN

const app = next({ dev, hostname, port })
const handle = app.getRequestHandler()

function normalizeIncomingUrl(rawUrl) {
  if (!BASE_PATH) return rawUrl || '/'
  const url = rawUrl || '/'
  if (
    url === BASE_PATH ||
    url.startsWith(`${BASE_PATH}/`) ||
    url.startsWith(`${BASE_PATH}?`)
  ) {
    return url
  }
  if (url === '/') return BASE_PATH
  if (url.startsWith('?')) return `${BASE_PATH}${url}`
  return `${BASE_PATH}${url.startsWith('/') ? url : `/${url}`}`
}

function triggerInternalCronTick() {
  const req = http.request(
    {
      hostname: '127.0.0.1',
      port,
      path: `${BASE_PATH}/api/cron/sync?tick=1`,
      method: 'POST',
      headers: {
        'x-internal-cron': INTERNAL_CRON_TOKEN,
      },
      timeout: 25_000,
    },
    (res) => {
      res.resume()
    }
  )
  req.on('error', () => {})
  req.end()
}

app
  .prepare()
  .then(() => {
    const server = http.createServer((req, res) => {
      req.url = normalizeIncomingUrl(req.url)
      handle(req, res)
    })

    let cronTimer = null

    server.listen(port, hostname, () => {
      console.log(
        `[server] Ready on http://${hostname}:${port} (basePath=${BASE_PATH || '/'}, stripPrefixCompatible=true)`
      )

      if (!globalThis.__autoSyncTimer) {
        const bootTimer = setTimeout(triggerInternalCronTick, 8_000)
        if (typeof bootTimer.unref === 'function') bootTimer.unref()

        cronTimer = setInterval(triggerInternalCronTick, 60_000)
        if (typeof cronTimer.unref === 'function') cronTimer.unref()
      }
    })

    const shutdown = () => {
      if (cronTimer) clearInterval(cronTimer)
      server.close(() => process.exit(0))
      setTimeout(() => process.exit(0), 5000).unref()
    }
    process.on('SIGTERM', shutdown)
    process.on('SIGINT', shutdown)
  })
  .catch((err) => {
    console.error('[server] Fatal startup error:', err)
    process.exit(1)
  })
