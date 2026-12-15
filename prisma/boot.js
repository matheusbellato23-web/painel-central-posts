const fs = require('fs')
const path = require('path')
const { spawnSync, spawn } = require('child_process')

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'file:../data/central.db'
  console.log(`[boot] DATABASE_URL not set; using default: ${process.env.DATABASE_URL}`)
}

if (process.env.DATABASE_URL.startsWith('file:')) {
  let filePath = process.env.DATABASE_URL.slice(5)
  if (!path.isAbsolute(filePath)) {
    filePath = path.resolve(process.cwd(), 'prisma', filePath)
  }
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
}

function runSync(scriptPath, args = []) {
  const res = spawnSync(process.execPath, [scriptPath, ...args], {
    stdio: 'inherit',
    env: process.env,
  })
  if (res.error || res.status !== 0) {
    console.error(`[boot] Failed: ${scriptPath}`, res.error)
    process.exit(res.status || 1)
  }
}

const prismaCli = path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js')
const seedScript = path.join(process.cwd(), 'prisma', 'seed.js')
const serverScript = path.join(process.cwd(), 'server.js')

runSync(prismaCli, ['db', 'push', '--skip-generate'])
runSync(seedScript)

const child = spawn(process.execPath, [serverScript], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    BIND_HOST: process.env.BIND_HOST || '0.0.0.0',
  },
})

process.on('SIGTERM', () => child.kill('SIGTERM'))
process.on('SIGINT', () => child.kill('SIGINT'))
child.on('exit', (code) => process.exit(code ?? 0))
