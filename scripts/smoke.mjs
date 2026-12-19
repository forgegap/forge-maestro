import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const result = spawnSync(require('electron'), ['.'], {
  stdio: 'inherit',
  env: { ...process.env, MAESTRO_SMOKE: '1' },
  timeout: 30_000,
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
