import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'

export async function verifyAndSaveArchive(body, path, expectedDigest) {
  const file = await open(path, 'wx', 0o600)
  const hash = createHash('sha256')
  const hashing = new Transform({
    transform(chunk, _encoding, done) {
      hash.update(chunk)
      done(null, chunk)
    },
  })
  try {
    await pipeline(body, hashing, file.createWriteStream())
    if (`sha256:${hash.digest('hex')}` !== expectedDigest) {
      throw new Error('Desktop artifact ZIP digest does not match the verified Desktop run.')
    }
  } catch (error) {
    await rm(path, { force: true })
    throw error
  }
}

function run(command, args, stdio = 'inherit') {
  return execFileSync(command, args, { stdio, encoding: 'utf8' })
}

async function stageApp(archive, scratch, arch, version, output) {
  const basename = `ForgeMaestro-${version}-mac-${arch}`
  const expected = [`${basename}.dmg`, `${basename}.zip`].sort()
  const entries = run('unzip', ['-Z1', archive], 'pipe').trim().split('\n').sort()
  if (entries.length !== expected.length || entries.some((entry, index) => entry !== expected[index])) {
    throw new Error('Desktop artifact ZIP must contain exactly the versioned macOS DMG and ZIP.')
  }

  run('unzip', ['-q', archive, `${basename}.dmg`, '-d', scratch])
  const mount = join(scratch, 'mounted')
  await mkdir(mount)
  run('hdiutil', ['attach', join(scratch, `${basename}.dmg`), '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount])
  try {
    const app = join(mount, 'ForgeMaestro.app')
    const info = join(app, 'Contents', 'Info.plist')
    const bundleVersion = run('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', info], 'pipe').trim()
    if (bundleVersion !== version) throw new Error('The packaged app version does not match the release version.')
    run('codesign', ['--verify', '--deep', '--strict', app])
    await mkdir(output)
    run('ditto', [app, join(output, 'ForgeMaestro.app')])
  } finally {
    run('hdiutil', ['detach', mount])
  }
}

async function main() {
  const { GITHUB_REPOSITORY, GITHUB_TOKEN, ARTIFACT_ID, ARTIFACT_DIGEST, RELEASE_VERSION } = process.env
  delete process.env.GITHUB_TOKEN
  const [arch, output] = process.argv.slice(2)
  if (GITHUB_REPOSITORY !== 'forgegap/forge-maestro' || !GITHUB_TOKEN ||
      !/^[1-9][0-9]*$/.test(ARTIFACT_ID ?? '') || !/^sha256:[0-9a-f]{64}$/.test(ARTIFACT_DIGEST ?? '') ||
      !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(RELEASE_VERSION ?? '') ||
      !['arm64', 'x64'].includes(arch) || !output) {
    throw new Error('Missing verified artifact metadata or invalid macOS staging arguments.')
  }
  if (process.arch !== arch) throw new Error(`Staging requires a native ${arch} runner.`)

  const scratch = await mkdtemp(join(tmpdir(), 'maestro-desktop-'))
  const archive = join(scratch, 'desktop.zip')
  try {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/artifacts/${ARTIFACT_ID}/zip`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(180_000),
    })
    if (!response.ok) throw new Error(`Desktop artifact download failed (${response.status}).`)
    await verifyAndSaveArchive(response.body, archive, ARTIFACT_DIGEST)
    await stageApp(archive, scratch, arch, RELEASE_VERSION, output)
    console.log(`Staged ${arch} app from verified Desktop artifact ${ARTIFACT_ID} with digest ${ARTIFACT_DIGEST}.`)
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
