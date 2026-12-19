const { execFile } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')
const { isIntelMac } = require('./device.cjs')

const run = promisify(execFile)
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite'
const MODEL_SIZE = 4_126_810
const MODEL_DIGEST = '4d8b4a53282dc83ef04e3e7dbc4fbc98082e34e44ed798e16c3a0cdd4c584faf'
const MAX_TAKES = 256
const REVIEW_TIMEOUT_MS = 120_000

function isExpectedModel(bytes) {
  return bytes.length === MODEL_SIZE && createHash('sha256').update(bytes).digest('hex') === MODEL_DIGEST
}

async function getModel(directory, signal) {
  const model = path.join(directory, 'yamnet-v1.tflite')
  const existing = await fs.stat(model).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (existing?.isFile() && existing.size === MODEL_SIZE && isExpectedModel(await fs.readFile(model))) return model

  const response = await fetch(MODEL_URL, { signal, redirect: 'error' })
  if (!response.ok || !response.body) throw new Error('Could not download the sound-detection model.')
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > MODEL_SIZE) throw new Error('The sound-detection model did not match the published file.')
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks, size)
  if (!isExpectedModel(bytes)) throw new Error('The sound-detection model did not match the published file.')

  const temporary = path.join(directory, `yamnet-${randomUUID()}.tmp`)
  try {
    await fs.writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' })
    await fs.rename(temporary, model)
    return model
  } finally {
    await fs.rm(temporary, { force: true })
  }
}

async function getInterpreter(uv, directory, settings) {
  const environment = path.join(directory, 'python312-v1')
  const interpreter = path.join(environment, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
  const packages = ['ai-edge-litert==2.5.0', 'numpy==2.2.6']
  const probe = [
    '-B', '-c',
    'from importlib.metadata import version; import ai_edge_litert.interpreter; import numpy; '
      + 'assert version("ai-edge-litert") == "2.5.0" and version("numpy") == "2.2.6"',
  ]
  try {
    await run(interpreter, probe, settings)
  } catch {
    settings.signal.throwIfAborted()
    try {
      await run(uv, ['venv', '--allow-existing', '--python', '3.12', environment], settings)
      await run(uv, ['pip', 'install', '--python', interpreter, ...packages], settings)
      await run(interpreter, probe, settings)
    } catch (error) {
      settings.signal.throwIfAborted()
      if (error.code === 'ENOENT') throw new Error('ForgeMaestro could not find its local runtime.')
      throw new Error('Could not prepare the local sound-detection runtime. Check your network and try again.')
    }
  }
  return interpreter
}

function reviewInputs(studio, input) {
  const { projectId, clipIds } = input ?? {}
  if (
    !Array.isArray(clipIds) || clipIds.length > MAX_TAKES
    || clipIds.some((id) => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id))
  ) {
    throw new Error(`Choose up to ${MAX_TAKES} saved takes to scan.`)
  }
  const takes = []
  for (const id of new Set(clipIds)) {
    try {
      takes.push({ id, file: studio.clipPath({ projectId, promptId: id }) })
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  return takes
}

async function runReview(studio, takes, signal) {
  const directory = path.join(studio.dataDir, 'runtimes', 'sound-review')
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })
  const env = {
    ...process.env,
    UV_CACHE_DIR: path.join(directory, 'uv-cache'),
    UV_NO_CONFIG: '1',
    PYTHONNOUSERSITE: '1',
    PYTHONDONTWRITEBYTECODE: '1',
  }
  delete env.PYTHONPATH
  const settings = { cwd: directory, env, signal, maxBuffer: 256 * 1024, windowsHide: true, killSignal: 'SIGKILL' }
  const model = await getModel(directory, signal)
  const python = await getInterpreter(studio.uv, directory, settings)
  signal.throwIfAborted()
  const request = path.join(directory, `review-${randomUUID()}.json`)
  const runner = path.join(path.dirname(studio.runner), 'sound_review.py')
  try {
    await fs.writeFile(request, JSON.stringify(takes), { mode: 0o600, flag: 'wx' })
    const { stdout } = await run(python, ['-B', runner, model, request], settings)
    return JSON.parse(stdout)
  } catch {
    signal.throwIfAborted()
    throw new Error('Could not check these takes for background sounds.')
  } finally {
    await fs.rm(request, { force: true })
  }
}

function createSoundReview(studio) {
  let active = null
  return {
    async check(input) {
      if (studio.runtime && isIntelMac(studio.runtime)) {
        throw new Error('Use Check saved takes to review recordings on an Intel Mac.')
      }
      if (active) throw new Error('A sound check is already running.')
      const takes = reviewInputs(studio, input)
      if (!takes.length) return {}
      const stop = new AbortController()
      const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(REVIEW_TIMEOUT_MS)])
      const done = runReview(studio, takes, signal)
      active = { stop, done }
      try {
        return await done
      } catch (error) {
        if (signal.aborted) {
          throw new Error(stop.signal.aborted ? 'Sound check canceled.' : 'The sound check took too long. Try again.')
        }
        throw error
      } finally {
        active = null
      }
    },

    async close() {
      const current = active
      if (!current) return
      current.stop.abort()
      await current.done.catch(() => {})
    },
  }
}

module.exports = { createSoundReview }
