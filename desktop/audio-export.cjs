const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const path = require('node:path')
const { promisify } = require('node:util')

const run = promisify(execFile)
const FFMPEG_PACKAGE = 'imageio-ffmpeg==0.6.0'
const FFMPEG_LOCATION = 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'

const PRESETS = {
  wav: ['WAV (PCM)', 'wav'],
  mp3: ['MP3', 'mp3', '-c:a', 'libmp3lame', '-q:a', '2', '-f', 'mp3'],
  m4a: ['M4A (AAC)', 'm4a', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-f', 'ipod'],
  flac: ['FLAC', 'flac', '-c:a', 'flac', '-f', 'flac'],
  ogg: ['Ogg Vorbis', 'ogg', '-c:a', 'libvorbis', '-q:a', '5', '-f', 'ogg'],
  opus: ['Ogg Opus', 'opus', '-c:a', 'libopus', '-b:a', '96k', '-f', 'opus'],
  aiff: ['AIFF (PCM)', 'aiff', '-c:a', 'pcm_s16be', '-f', 'aiff'],
  webm: ['WebM (Opus)', 'webm', '-c:a', 'libopus', '-b:a', '96k', '-f', 'webm'],
  aac: ['AAC (ADTS)', 'aac', '-c:a', 'aac', '-b:a', '192k', '-f', 'adts'],
}

const AUDIO_FORMATS = Object.freeze(Object.fromEntries(
  Object.entries(PRESETS).map(([format, [label, extension]]) => [format, Object.freeze({ label, extension })]),
))

async function ffmpegFor(dataDir, uvPath) {
  if (typeof dataDir !== 'string' || !path.isAbsolute(dataDir)) throw new Error('Audio export needs a local runtime folder.')
  const uv = uvPath || (process.platform === 'win32' ? 'uv.exe' : 'uv')
  const cache = path.join(dataDir, 'runtimes', 'audio-export', 'uv-cache')
  await fs.mkdir(cache, { recursive: true, mode: 0o700 })
  const options = {
    env: { ...process.env, UV_CACHE_DIR: cache },
    maxBuffer: 64 * 1024,
    windowsHide: true,
  }
  const args = ['--no-project', '--python', '3.12', '--with', FFMPEG_PACKAGE, '--', 'python', '-c', FFMPEG_LOCATION]
  let result
  try {
    result = await run(uv, ['run', '--offline', ...args], options)
  } catch {
    try {
      result = await run(uv, ['run', ...args], options)
    } catch {
      throw new Error('ForgeMaestro could not prepare the local audio encoder.')
    }
  }
  const encoder = result.stdout.trim()
  if (!path.isAbsolute(encoder) || !(await fs.stat(encoder)).isFile()) {
    throw new Error('ForgeMaestro could not locate the local audio encoder.')
  }
  return encoder
}

async function verifyWav(sourcePath) {
  const source = await fs.open(sourcePath, 'r')
  try {
    const header = Buffer.alloc(12)
    const { bytesRead } = await source.read(header, 0, header.length, 0)
    const stat = await source.stat()
    if (!stat.isFile() || stat.size < 44 || bytesRead !== header.length ||
        header.toString('ascii', 0, 4) !== 'RIFF' || header.readUInt32LE(4) !== stat.size - 8 ||
        header.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('The generated WAV file is incomplete.')
    }
  } finally {
    await source.close()
  }
}

async function exportAudio({ sourcePath, destinationPath, format, dataDir, uvPath }) {
  if (typeof format !== 'string' || !Object.hasOwn(PRESETS, format)) throw new Error('Choose a supported audio format.')
  if ([sourcePath, destinationPath].some((file) => typeof file !== 'string' || !path.isAbsolute(file))) {
    throw new Error('Audio export requires local file paths.')
  }
  if (path.resolve(sourcePath) === path.resolve(destinationPath)) throw new Error('Choose a new location for the audio file.')
  await verifyWav(sourcePath)

  const [label, extension, ...encoding] = PRESETS[format]
  const directory = await fs.mkdtemp(path.join(path.dirname(destinationPath), '.maestro-export-'))
  const staged = path.join(directory, `audio.${extension}`)
  try {
    if (format === 'wav') {
      await fs.copyFile(sourcePath, staged, constants.COPYFILE_EXCL)
    } else {
      const ffmpeg = await ffmpegFor(dataDir, uvPath)
      try {
        await run(ffmpeg, [
          '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
          '-f', 'wav', '-protocol_whitelist', 'file', '-i', sourcePath,
          '-map', '0:a:0', '-map_metadata', '-1', ...encoding, staged,
        ], { maxBuffer: 64 * 1024, windowsHide: true })
      } catch {
        throw new Error(`ForgeMaestro could not encode the audio as ${label}.`)
      }
    }
    if (!(await fs.stat(staged)).size) throw new Error('The encoder returned an empty audio file.')
    await fs.chmod(staged, 0o600)
    await fs.rename(staged, destinationPath)
    return { path: destinationPath, format }
  } finally {
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 3 })
  }
}

module.exports = { AUDIO_FORMATS, exportAudio }
