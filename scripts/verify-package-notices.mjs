import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = fileURLToPath(new URL('../', import.meta.url))
const { version, build: { productName } } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const release = join(root, 'release')
const macOS = process.platform === 'darwin'
if (!macOS && process.platform !== 'win32') {
  throw new Error('Run package notice verification on macOS or Windows.')
}
const { values } = parseArgs({ options: { 'dmg-only': { type: 'boolean' }, arch: { type: 'string' } } })
const dmgOnly = values['dmg-only'] ?? false
const macArch = values.arch ?? process.arch
if ((!macOS && (dmgOnly || values.arch)) || (macOS && !['arm64', 'x64'].includes(macArch))) {
  throw new Error('Usage: node scripts/verify-package-notices.mjs [--arch arm64|x64] [--dmg-only] (options are macOS only)')
}

function run(command, args) {
  execFileSync(command, args, { stdio: ['ignore', 'ignore', 'inherit'] })
}

async function requireMatchingFile(resources, source, target = source) {
  const sourceFile = await readFile(join(root, source))
  const targetFile = await readFile(join(resources, target))
  if (!sourceFile.length || !targetFile.equals(sourceFile)) {
    throw new Error(`Packaged ${target} differs from ${source}.`)
  }
}

async function verify(resources, electronNotices) {
  const files = [
    ['LICENSE'],
    ['THIRD_PARTY_NOTICES.md'],
    ['public/fonts/Geist-OFL.txt', 'licenses/Geist-OFL.txt'],
    ['public/fonts/OFL-inter.txt', 'licenses/OFL-inter.txt'],
    ['public/fonts/OFL-bricolage-grotesque.txt', 'licenses/OFL-bricolage-grotesque.txt'],
    ['build/runtime/uv-LICENSE-APACHE.txt', 'bin/uv-LICENSE-APACHE.txt'],
    ['build/runtime/uv-LICENSE-MIT.txt', 'bin/uv-LICENSE-MIT.txt'],
    ['build/runtime/deep-filter-LICENSE-APACHE.txt', 'bin/deep-filter-LICENSE-APACHE.txt'],
    ['build/runtime/deep-filter-LICENSE-MIT.txt', 'bin/deep-filter-LICENSE-MIT.txt'],
  ]
  for (const [source, target] of files) await requireMatchingFile(resources, source, target)
  for (const file of ['LICENSE.electron.txt', 'LICENSES.chromium.html']) {
    if (!(await stat(join(electronNotices, file))).size) {
      throw new Error(`Packaged ${file} is empty.`)
    }
  }
}

const scratch = await mkdtemp(join(tmpdir(), 'maestro-package-notices-'))
try {
  const unpacked = join(scratch, 'zip')
  await mkdir(unpacked)
  if (macOS) {
    const resources = join(`${productName}.app`, 'Contents', 'Resources')
    const archive = `${productName}-${version}-mac-${macArch}`
    if (!dmgOnly) {
      run('ditto', ['-x', '-k', join(release, `${archive}.zip`), unpacked])
      await verify(join(unpacked, resources), join(unpacked, resources))
      console.log(`Verified license files in ${archive}.zip`)
    }

    const mount = join(scratch, 'dmg')
    await mkdir(mount)
    run('hdiutil', ['attach', join(release, `${archive}.dmg`), '-readonly', '-nobrowse', '-mountpoint', mount])
    try {
      await verify(join(mount, resources), join(mount, resources))
      console.log(`Verified license files in ${archive}.dmg`)
    } finally {
      run('hdiutil', ['detach', mount])
    }
  } else {
    const archive = `${productName}-${version}-win-x64.zip`
    run('tar.exe', ['-xf', join(release, archive), '-C', unpacked])
    await verify(join(unpacked, 'resources'), unpacked)
    console.log(`Verified license files in ${archive}`)
  }
} finally {
  await rm(scratch, { recursive: true, force: true })
}
