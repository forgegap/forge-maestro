import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'

const require = createRequire(import.meta.url)
const url = 'http://127.0.0.1:5173'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' })
let electron

function stop() {
  electron?.kill()
  server.kill()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

try {
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) break
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(500) })
      if (response.ok) { ready = true; break }
    } catch {
      await delay(150)
    }
  }
  if (!ready) throw new Error('The local Vite server did not start.')
  electron = spawn(require('electron'), ['.'], { stdio: 'inherit', env: { ...process.env, MAESTRO_DEV_URL: url } })
  process.exitCode = await new Promise((resolve, reject) => {
    electron.once('error', reject)
    electron.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)))
  })
} finally {
  stop()
}
