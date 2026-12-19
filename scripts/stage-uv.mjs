import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { chmod, copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const version = '0.11.24'
const releases = {
  'darwin-arm64': {
    archive: 'uv-aarch64-apple-darwin.tar.gz',
    sha256: '7578c6087c5cd76981732b1f5d126248101faebdf81016ba780a65ce03653cdf',
    executable: 'uv',
  },
  'win32-x64': {
    archive: 'uv-x86_64-pc-windows-msvc.zip',
    sha256: 'af9573a2e36f7020b18ec5fdde20117aae74bbad3f4acb3dc3fc03319f1aa083',
    executable: 'uv.exe',
  },
}
const target = releases[process.argv[2]]
if (!target) throw new Error('Choose darwin-arm64 or win32-x64.')

const output = resolve('build/runtime')
const scratch = await mkdtemp(join(tmpdir(), 'maestro-uv-'))
try {
  const response = await fetch(`https://github.com/astral-sh/uv/releases/download/${version}/${target.archive}`, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok) throw new Error(`Could not download uv: HTTP ${response.status}.`)
  const bytes = Buffer.from(await response.arrayBuffer())
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (digest !== target.sha256) throw new Error('The bundled uv checksum did not match.')
  const archive = join(scratch, target.archive)
  await writeFile(archive, bytes)
  execFileSync('tar', ['-xf', archive, '-C', scratch])
  const files = await readdir(scratch, { recursive: true, encoding: 'utf8' })
  const executable = files.find(path => basename(path) === target.executable)
  if (!executable) throw new Error(`The uv archive did not contain ${target.executable}.`)
  await mkdir(output, { recursive: true })
  await Promise.all(['uv', 'uv.exe'].map(path => rm(join(output, path), { force: true })))
  const staged = join(output, target.executable)
  await copyFile(join(scratch, executable), staged)
  if (process.platform !== 'win32') await chmod(staged, 0o755)
  for (const license of ['LICENSE-APACHE', 'LICENSE-MIT']) {
    const response = await fetch(`https://raw.githubusercontent.com/astral-sh/uv/${version}/${license}`, { signal: AbortSignal.timeout(30_000) })
    if (!response.ok) throw new Error(`Could not download uv license: HTTP ${response.status}.`)
    await writeFile(join(output, `uv-${license}.txt`), await response.text())
  }
  console.log(`Staged uv ${version} for ${process.argv[2]}`)
} finally {
  await rm(scratch, { recursive: true, force: true })
}
