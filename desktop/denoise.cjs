const { spawn } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')

const VERSION = '0.5.6'
const REVISION = '978576aa8400552a4ce9730838c635aa30db5e61'
const RELEASE_URL = `https://github.com/Rikorose/DeepFilterNet/releases/download/v${VERSION}`
const SOURCE_URL = `https://raw.githubusercontent.com/Rikorose/DeepFilterNet/${REVISION}`
const ATTENUATION_DB = 18
const MAX_WAV_BYTES = 24 * 1024 * 1024
const RUN_TIMEOUT_MS = 90_000
const assets = {
  'darwin-arm64': ['aarch64-apple-darwin', 27877081, '4601e7f4e4c03e59a4c5b5000216ef3add3e808799cfccd95e14e83ea4611081'],
  'darwin-x64': ['x86_64-apple-darwin', 29933512, 'd3be84003acb7c23e738ad7f70a158ec779a8d233a82e7fa3e717d112eb5b50f'],
  'win32-x64': ['x86_64-pc-windows-msvc.exe', 26912256, '75e11fa16445f560cb6b021521ddb89e89270d13b83089705d98776f58fd7915'],
  'linux-x64': ['x86_64-unknown-linux-musl', 36417296, '70775e251eee44c0f2451a1e833326cf8bcbbe304d3e7cd12851e6fce72ef7da'],
  'linux-arm64': ['aarch64-unknown-linux-gnu', 39238496, '14e02a1c0028f3ca0bdf83b62b3336e56ba0556894ef295a95e8573f06557166'],
}
const licenseAssets = [
  ['LICENSE-APACHE', 10837, '1eaee808c5fb6b4e895ba30425285a5cdc5dd25bba2cd230f264c2200c331aec'],
  ['LICENSE-MIT', 1083, '24e6bb09c928af8d8e56268082f87413247ce36b39dd5d33add2f9893968065e'],
]

function binaryAsset(target) {
  if (!Object.hasOwn(assets, target)) throw new Error('Noise removal is unavailable on this computer.')
  const [suffix, size, sha256] = assets[target]
  return {
    url: `${RELEASE_URL}/deep-filter-${VERSION}-${suffix}`,
    filename: target.startsWith('win32-') ? 'deep-filter.exe' : 'deep-filter',
    size,
    sha256,
  }
}

async function hasDigest(file, { size, sha256 }) {
  try {
    const info = await fs.stat(file)
    if (!info.isFile() || info.size !== size) return false
    return createHash('sha256').update(await fs.readFile(file)).digest('hex') === sha256
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return false
  }
}

async function downloadVerified(asset, destination, { signal, mode = 0o600 } = {}) {
  signal?.throwIfAborted()
  if (await hasDigest(destination, asset)) return
  const temporary = `${destination}.${randomUUID()}.tmp`
  try {
    const timeout = AbortSignal.timeout(120_000)
    const response = await fetch(asset.url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    if (!response.ok) throw new Error(`DeepFilterNet download failed (HTTP ${response.status}).`)
    let size = 0
    const chunks = []
    const hash = createHash('sha256')
    for await (const chunk of response.body) {
      size += chunk.byteLength
      if (size > asset.size) throw new Error('The DeepFilterNet download exceeded its expected size.')
      hash.update(chunk)
      chunks.push(chunk)
    }
    if (size !== asset.size || hash.digest('hex') !== asset.sha256) {
      throw new Error('The DeepFilterNet download checksum did not match.')
    }
    await fs.writeFile(temporary, Buffer.concat(chunks, size), { mode, flag: 'wx' })
    try {
      await fs.rename(temporary, destination)
    } catch (error) {
      // Another process may have installed the same verified asset on Windows.
      if (!await hasDigest(destination, asset)) throw error
    }
  } finally {
    await fs.rm(temporary, { force: true })
  }
}

async function stageDenoiser(output, target, { signal } = {}) {
  const asset = binaryAsset(target)
  await fs.mkdir(output, { recursive: true, mode: 0o700 })
  const binary = path.join(output, asset.filename)
  await Promise.all([
    downloadVerified(asset, binary, { signal, mode: 0o755 }),
    ...licenseAssets.map(([name, size, sha256]) => downloadVerified({
      url: `${SOURCE_URL}/${name}`, size, sha256,
    }, path.join(output, `deep-filter-${name}.txt`), { signal, mode: 0o644 })),
  ])
  if (process.platform !== 'win32') await fs.chmod(binary, 0o755)
  return binary
}

async function findExecutable(root, resources, signal) {
  const target = `${process.platform}-${process.arch}`
  const asset = binaryAsset(target)
  // Packaged executables are verified at build time and signed with the Mac app.
  // The signature changes their digest, so a packaged executable is not compared
  // to the original upstream artifact on each recording.
  if (resources && process.resourcesPath && path.resolve(resources) === path.resolve(process.resourcesPath)) {
    const binary = path.join(resources, 'bin', asset.filename)
    try {
      if ((await fs.stat(binary)).isFile()) return binary
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    throw new Error('The packaged DeepFilterNet runtime is missing. Reinstall ForgeMaestro to restore noise removal.')
  }
  // In development, accept only the pinned native build. The first recording
  // can install it in a private cache when the dev checkout has not been staged.
  if (resources) {
    const staged = path.join(resources, 'build', 'runtime', asset.filename)
    if (await hasDigest(staged, asset)) return staged
  }
  const cache = path.join(root, 'deepfilternet', `v${VERSION}`, target)
  return stageDenoiser(cache, target, { signal })
}

function readWav(wav) {
  if (!Buffer.isBuffer(wav) || wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' ||
      wav.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Noise removal requires a valid PCM WAV recording.')
  const end = wav.readUInt32LE(4) + 8
  if (end > wav.length) throw new Error('The WAV recording is truncated.')
  let format
  let pcm
  for (let offset = 12; offset + 8 <= end;) {
    const type = wav.toString('ascii', offset, offset + 4)
    const length = wav.readUInt32LE(offset + 4)
    const start = offset + 8
    if (start + length > end) throw new Error('The WAV recording contains a truncated chunk.')
    if (type === 'fmt ' && !format && length >= 16) {
      const encoding = wav.readUInt16LE(start)
      const channels = wav.readUInt16LE(start + 2)
      const rate = wav.readUInt32LE(start + 4)
      const bits = wav.readUInt16LE(start + 14)
      const block = wav.readUInt16LE(start + 12)
      if (encoding !== 1 || channels < 1 || channels > 2 || rate < 8000 || rate > 96000 ||
          ![16, 24, 32].includes(bits) || block !== channels * bits / 8) {
        throw new Error('Noise removal requires 16-bit, 24-bit or 32-bit PCM audio.')
      }
      format = { rate, channels, bits, block }
    }
    if (type === 'data' && !pcm) pcm = wav.subarray(start, start + length)
    offset = start + length + length % 2
  }
  if (!format || !pcm?.length || pcm.length % format.block) throw new Error('The WAV recording contains no valid audio.')
  return { ...format, pcm, frames: pcm.length / format.block }
}

function pcm16Wav(pcm, rate, channels) {
  const wav = Buffer.allocUnsafe(44 + pcm.length)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(channels, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * channels * 2, 28)
  wav.writeUInt16LE(channels * 2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(pcm.length, 40)
  pcm.copy(wav, 44)
  return wav
}

function prepareAudio(input) {
  // Upstream resamples to 48 kHz internally. Appended silence lets its
  // compensated-delay output retain every original frame, including the end.
  const padding = Math.ceil(input.rate / 4)
  const pcm = Buffer.alloc((input.frames + padding) * input.channels * 2)
  if (input.bits === 16) input.pcm.copy(pcm)
  else {
    const bytes = input.bits / 8
    for (let offset = 0, output = 0; offset < input.pcm.length; offset += bytes, output += 2) {
      // The high 16 bits preserve the signed PCM amplitude without clipping.
      pcm.writeInt16LE(input.pcm.readInt16LE(offset + bytes - 2), output)
    }
  }
  return pcm16Wav(pcm, input.rate, input.channels)
}

function runFilter(executable, args, directory, signal) {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd: directory, stdio: 'ignore', windowsHide: true })
    let failure
    const abort = () => {
      failure = new Error('Background noise removal was interrupted.')
      child.kill('SIGKILL')
    }
    const timer = setTimeout(() => {
      failure = new Error('Background noise removal took too long. Try again.')
      child.kill('SIGKILL')
    }, RUN_TIMEOUT_MS)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
    child.once('error', () => { failure ??= new Error('DeepFilterNet could not start on this computer.') })
    child.once('close', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      if (failure || code !== 0) reject(failure ?? new Error('DeepFilterNet could not enhance this recording.'))
      else resolve()
    })
  })
}

async function enhanceRecording({ wav, root, resources, signal, executable, run = runFilter }) {
  signal?.throwIfAborted()
  if (!(wav instanceof ArrayBuffer) && !ArrayBuffer.isView(wav)) throw new Error('Noise removal requires WAV audio.')
  if (wav.byteLength > MAX_WAV_BYTES) throw new Error('This recording is too large for noise removal.')
  const bytes = wav instanceof ArrayBuffer ? Buffer.from(wav) : Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength)
  const input = readWav(bytes)
  const binary = executable ?? await findExecutable(root, resources, signal)
  signal?.throwIfAborted()
  await fs.mkdir(root, { recursive: true, mode: 0o700 })
  const temporary = await fs.mkdtemp(path.join(root, 'denoise-'))
  try {
    const source = path.join(temporary, 'recording.wav')
    const destination = path.join(temporary, 'enhanced')
    await fs.mkdir(destination, { mode: 0o700 })
    await fs.writeFile(source, prepareAudio(input), { mode: 0o600 })
    await run(binary, ['--compensate-delay', '--atten-lim-db', String(ATTENUATION_DB),
      '--output-dir', destination, source], temporary, signal)
    signal?.throwIfAborted()
    const outputPath = path.join(destination, 'recording.wav')
    const info = await fs.stat(outputPath).catch(error => {
      if (error.code === 'ENOENT') throw new Error('DeepFilterNet did not return enhanced audio.')
      throw error
    })
    if (!info.isFile() || info.size > MAX_WAV_BYTES * 2) throw new Error('DeepFilterNet returned an oversized recording.')
    const result = readWav(await fs.readFile(outputPath))
    if (result.rate !== input.rate || result.channels !== input.channels || result.bits !== 16 || result.frames < input.frames) {
      throw new Error('DeepFilterNet returned audio with an unexpected format or duration.')
    }
    return pcm16Wav(result.pcm.subarray(0, input.frames * input.channels * 2), input.rate, input.channels)
  } finally {
    await fs.rm(temporary, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  }
}

module.exports = { enhanceRecording, stageDenoiser }
