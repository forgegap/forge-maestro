import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import denoiser from '../desktop/denoise.cjs'

const version = '0.11.24'
const releases = {
  'darwin-arm64': {
    archive: 'uv-aarch64-apple-darwin.tar.gz',
    sha256: '7578c6087c5cd76981732b1f5d126248101faebdf81016ba780a65ce03653cdf',
    executable: 'uv',
  },
  'darwin-x64': {
    archive: 'uv-x86_64-apple-darwin.tar.gz',
    sha256: '8e026ec796a2760c33c832298b0910bf07fb369d00cc075761c321923ac37522',
    executable: 'uv',
  },
  'win32-x64': {
    archive: 'uv-x86_64-pc-windows-msvc.zip',
    sha256: 'af9573a2e36f7020b18ec5fdde20117aae74bbad3f4acb3dc3fc03319f1aa083',
    executable: 'uv.exe',
  },
}
const targetName = process.argv[2]
if (!Object.hasOwn(releases, targetName)) throw new Error('Choose darwin-arm64, darwin-x64 or win32-x64.')
const target = releases[targetName]

function download(url, output, seconds) {
  execFileSync(process.platform === 'win32' ? 'curl.exe' : 'curl', [
    '--fail', '--silent', '--show-error', '--location', '--retry', '2',
    '--max-time', String(seconds), '--output', output, url,
  ], { stdio: 'inherit' })
}

const output = resolve('build/runtime')
const scratch = await mkdtemp(join(tmpdir(), 'maestro-uv-'))
try {
  const archive = join(scratch, target.archive)
  download(`https://github.com/astral-sh/uv/releases/download/${version}/${target.archive}`, archive, 120)
  const digest = createHash('sha256').update(await readFile(archive)).digest('hex')
  if (digest !== target.sha256) throw new Error('The bundled uv checksum did not match.')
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
    download(`https://raw.githubusercontent.com/astral-sh/uv/${version}/${license}`, join(output, `uv-${license}.txt`), 30)
  }
  console.log(`Staged uv ${version} for ${targetName}`)
  await rm(join(output, targetName.startsWith('win32-') ? 'deep-filter' : 'deep-filter.exe'), { force: true })
  await denoiser.stageDenoiser(output, targetName)
  console.log(`Staged DeepFilterNet3 for ${targetName}`)
} finally {
  await rm(scratch, { recursive: true, force: true })
}
