const { EventEmitter } = require('node:events')
const { spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const readline = require('node:readline')
const os = require('node:os')

const ACTIVE = new Set(['queued', 'running'])
const CATALOG = new Set(['qwen', 'gpt-sovits', 'f5', 'csm'])
const MAX_CLIP_BYTES = 24 * 1024 * 1024
const MAX_AUDIO_BYTES = 192 * 1024 * 1024
const MAX_SCRIPT_CHARS = 20_000
const LOG_LIMIT = 100
const TERMINATE_AFTER_MS = 1500

const MODEL_ARTIFACTS = {
  qwen: { checkpoint: 'directory' },
  'gpt-sovits': { acoustic: 'file', semantic: 'file' },
  f5: { checkpoint: 'file', vocabulary: 'file' },
  csm: { base: 'file', adapter: 'directory' },
}

function clock() {
  return new Date().toISOString()
}

function privateDirectory(directory) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 })
  return directory
}

function atomicWrite(file, content) {
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    fs.writeFileSync(temporary, content, { flag: 'wx', mode: 0o600, flush: true })
    fs.renameSync(temporary, file)
  } finally {
    fs.rmSync(temporary, { force: true })
  }
}

function string(value, name, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength || value.includes('\0')) {
    throw new Error(`Enter a valid ${name}.`)
  }
  return value.trim()
}

function identifier(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) {
    throw new Error('Invalid item identifier.')
  }
  return value
}

function readWavDuration(bytes) {
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('The recording must be a PCM WAV file.')
  }
  if (bytes.readUInt32LE(4) !== bytes.length - 8) {
    throw new Error('The recording has an incomplete WAV header.')
  }
  let byteRate = 0
  let dataLength = 0
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4)
    const length = bytes.readUInt32LE(offset + 4)
    const start = offset + 8
    if (start + length > bytes.length) throw new Error('The recording contains a truncated WAV chunk.')
    if (type === 'fmt ' && length >= 16) {
      const format = bytes.readUInt16LE(start)
      const channels = bytes.readUInt16LE(start + 2)
      const sampleRate = bytes.readUInt32LE(start + 4)
      const bits = bytes.readUInt16LE(start + 14)
      if (format !== 1 || channels < 1 || channels > 2 || sampleRate < 8000 || sampleRate > 96000 || ![16, 24, 32].includes(bits)) {
        throw new Error('The recording must use 16-bit, 24-bit, or 32-bit PCM samples.')
      }
      byteRate = sampleRate * channels * bits / 8
    }
    if (type === 'data') dataLength = length
    offset = start + length + (length % 2)
  }
  if (!byteRate || !dataLength) throw new Error('The recording contains no audio.')
  return Math.round(dataLength / byteRate * 1000)
}

function pathInside(root, entry) {
  const resolvedRoot = fs.realpathSync(root)
  const resolvedEntry = fs.realpathSync(entry)
  const relative = path.relative(resolvedRoot, resolvedEntry)
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('The runner returned a file outside its job folder.')
  }
  return resolvedEntry
}

function validateModel(engine, descriptor, workDir, dataDir) {
  if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) {
    throw new Error('The trainer did not return a usable model.')
  }
  for (const [name, kind] of Object.entries(MODEL_ARTIFACTS[engine])) {
    const file = string(descriptor[name], `model ${name}`, 2000)
    if (!path.isAbsolute(file)) throw new Error(`The trainer returned an invalid ${name} path.`)
    const info = fs.statSync(pathInside(name === 'base' ? dataDir : workDir, file))
    if (kind === 'directory' ? !info.isDirectory() : !info.isFile() || info.size === 0) {
      throw new Error(`The trainer did not create a usable ${name}.`)
    }
  }
  for (const reference of Object.values(descriptor.references ?? {})) {
    const file = string(reference?.path, 'model reference path', 2000)
    if (!path.isAbsolute(file) || !fs.statSync(pathInside(workDir, file)).isFile()) {
      throw new Error('The trainer did not create a usable voice reference.')
    }
  }
}

function audioPath(root, file, limit) {
  const resolved = pathInside(root, file)
  const stats = fs.statSync(resolved)
  if (!stats.isFile() || stats.size > limit) throw new Error('This audio file cannot be opened.')
  return resolved
}

function readAudio(file) {
  const buffer = fs.readFileSync(file)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
}

function selectUv(resources, env = process.env, platform = process.platform) {
  const executable = platform === 'win32' ? 'uv.exe' : 'uv'
  const home = os.homedir()
  const candidates = [
    env.MAESTRO_UV && path.isAbsolute(env.MAESTRO_UV) ? env.MAESTRO_UV : null,
    path.join(resources, 'bin', executable),
    path.join(home, '.local', 'bin', executable),
    path.join(home, '.cargo', 'bin', executable),
    ...(platform === 'darwin' ? ['/opt/homebrew/bin/uv', '/usr/local/bin/uv'] : []),
    ...(env.PATH ?? '').split(path.delimiter).filter((item) => path.isAbsolute(item)).map((item) => path.join(item, executable)),
  ]
  for (const item of candidates) {
    if (!item) continue
    try {
      fs.accessSync(item, fs.constants.X_OK)
      if (fs.statSync(item).isFile()) return item
    } catch {
      // Try the next location.
    }
  }
  return executable
}

function terminate(child, force = false, platform = process.platform) {
  if (!child.pid || ((!force || platform === 'win32') && (child.exitCode !== null || child.signalCode))) return
  if (platform === 'win32') {
    const systemRoot = process.env.SystemRoot || 'C:\\Windows'
    const killer = spawn(path.join(systemRoot, 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    })
    killer.on('error', () => child.kill())
    killer.unref()
    return
  }
  try {
    process.kill(-child.pid, force ? 'SIGKILL' : 'SIGTERM')
  } catch (error) {
    if (error.code !== 'ESRCH') child.kill(force ? 'SIGKILL' : 'SIGTERM')
  }
}

function engineAvailable(engine, runtime) {
  if (engine === 'csm') {
    return runtime.platform === 'darwin' && runtime.arch === 'arm64'
  }
  return runtime.platform === 'darwin' || runtime.platform === 'win32' || runtime.platform === 'linux'
}

class Studio extends EventEmitter {
  #state
  #active = null
  #pendingPersist = null

  constructor({ directory, runner, resources, runtime = { platform: process.platform, arch: process.arch }, launch = spawn }) {
    super()
    this.directory = privateDirectory(path.resolve(directory))
    this.file = path.join(this.directory, 'studio.json')
    this.runner = runner
    this.runtime = runtime
    this.launch = launch
    this.uv = selectUv(resources)
    this.dataDir = privateDirectory(path.join(this.directory, 'engine-data'))
    try {
      this.#state = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('The MaestroAI library could not be read.', { cause: error })
      this.#state = { projects: [], jobs: [], models: [] }
    }
    let recovered = false
    for (const job of this.#state.jobs) {
      if (!ACTIVE.has(job.state)) continue
      Object.assign(job, {
        state: 'failed',
        stage: 'Interrupted',
        progress: null,
        error: 'MaestroAI closed before this job finished. Start it again to continue.',
        finishedAt: clock(),
      })
      recovered = true
    }
    if (recovered) this.#persist()
  }

  #persist() {
    clearTimeout(this.#pendingPersist)
    this.#pendingPersist = null
    atomicWrite(this.file, JSON.stringify(this.#state, null, 2))
    this.emit('change', this.getState())
  }

  #schedulePersist() {
    if (this.#pendingPersist) return
    this.#pendingPersist = setTimeout(() => {
      try {
        this.#persist()
      } catch (error) {
        this.emit('storage-error', error)
      }
    }, 250)
  }

  getState() {
    const projects = this.#state.projects.map(({ clips, ...project }) => ({
      ...project,
      clips: clips.map(({ ...clip }) => clip),
    }))
    const jobs = this.#state.jobs.map(({ audioPath, logs, ...job }) => ({ ...job, logs: logs.slice() }))
    const models = this.#state.models.map(({ descriptor, jobId, ...model }) => ({
      ...model,
      styles: Object.keys(descriptor.references ?? {}),
    }))
    return { projects, jobs, models, runtime: { ...this.runtime } }
  }

  #project(projectId) {
    projectId = identifier(projectId)
    const project = this.#state.projects.find(({ id }) => id === projectId)
    if (!project) throw new Error('This project could not be found.')
    return project
  }

  #job(jobId) {
    jobId = identifier(jobId)
    const job = this.#state.jobs.find(({ id }) => id === jobId)
    if (!job) throw new Error('This job could not be found.')
    return job
  }

  #model(modelId) {
    modelId = identifier(modelId)
    const model = this.#state.models.find(({ id }) => id === modelId)
    if (!model) throw new Error('This model could not be found.')
    return model
  }

  #jobDirectory(jobId) {
    return path.join(this.directory, 'jobs', identifier(jobId))
  }

  #clipDirectory(projectId) {
    return path.join(this.directory, 'projects', identifier(projectId), 'clips')
  }

  createProject({ name, use, engine }) {
    if (!['personal', 'commercial'].includes(use) || !CATALOG.has(engine)) {
      throw new Error('Choose a valid use and model.')
    }
    if (use === 'commercial' && engine === 'f5') {
      throw new Error('F5-TTS v1 Base is available for personal use only.')
    }
    const project = { id: randomUUID(), name: string(name, 'project name', 80), use, engine, createdAt: clock(), clips: [] }
    this.#state.projects.unshift(project)
    this.#persist()
    return this.getState().projects[0]
  }

  saveClip({ projectId, promptId, text, style, wav }) {
    const project = this.#project(projectId)
    const id = identifier(promptId)
    if (!(wav instanceof ArrayBuffer) && !ArrayBuffer.isView(wav)) throw new Error('Record a WAV file before saving.')
    if (wav.byteLength > MAX_CLIP_BYTES) throw new Error('This recording is too large to save as one take.')
    const bytes = wav instanceof ArrayBuffer ? Buffer.from(wav) : Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength)
    const clip = {
      id,
      text: string(text, 'transcript', 4000),
      style: string(style, 'style', 120),
      durationMs: readWavDuration(bytes),
    }
    const directory = privateDirectory(this.#clipDirectory(project.id))
    atomicWrite(path.join(directory, `${id}.wav`), bytes)
    const oldIndex = project.clips.findIndex((record) => record.id === id)
    if (oldIndex < 0) project.clips.push(clip)
    else project.clips[oldIndex] = clip
    this.#persist()
    return { ...clip }
  }

  getClip({ projectId, promptId }) {
    const project = this.#project(projectId)
    const id = identifier(promptId)
    if (!project.clips.some((clip) => clip.id === id)) throw new Error('This take has not been recorded.')
    const directory = this.#clipDirectory(project.id)
    return readAudio(audioPath(directory, path.join(directory, `${id}.wav`), MAX_CLIP_BYTES))
  }

  #prepareJob(projectId, kind, modelId) {
    if (this.#active) throw new Error('Finish or cancel the current job before starting another.')
    const job = {
      id: randomUUID(),
      projectId,
      ...(modelId ? { modelId } : {}),
      kind,
      state: 'queued',
      stage: 'Preparing runtime',
      progress: null,
      logs: [],
      createdAt: clock(),
    }
    const workDir = privateDirectory(this.#jobDirectory(job.id))
    return { job, workDir }
  }

  projectEngine(projectId) {
    return this.#project(projectId).engine
  }

  startTraining({ projectId, epochs }) {
    const project = this.#project(projectId)
    if (!engineAvailable(project.engine, this.runtime)) {
      throw new Error('This trainer is available on Apple Silicon Macs.')
    }
    if (!Number.isInteger(epochs) || epochs < 1 || epochs > 1000) throw new Error('Choose between 1 and 1,000 epochs.')
    const clips = project.clips.filter(({ id }) => !/^T\d/i.test(id))
    if (clips.length === 0) throw new Error('Record a take outside the held-out listening test before training.')
    const { job, workDir } = this.#prepareJob(project.id, 'training')
    const clipDir = this.#clipDirectory(project.id)
    const snapshot = privateDirectory(path.join(workDir, 'recordings'))
    const trainingClips = clips.map((clip) => {
      const source = pathInside(clipDir, path.join(clipDir, `${identifier(clip.id)}.wav`))
      const destination = path.join(snapshot, `${clip.id}.wav`)
      try {
        fs.linkSync(source, destination)
      } catch (error) {
        if (!['EXDEV', 'EPERM', 'ENOSYS', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error
        fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL)
      }
      return { ...clip, path: destination }
    })
    this.#run(job, 'train', workDir, {
      engine: project.engine,
      dataDir: this.dataDir,
      workDir,
      speakerName: `maestro_${project.id.replaceAll('-', '').slice(0, 12)}`,
      epochs,
      clips: trainingClips,
    })
    return this.getState().jobs.find(({ id }) => id === job.id)
  }

  startSynthesis({ modelId, text, style }) {
    const model = this.#model(modelId)
    const requestedText = string(text, 'script of at most 20,000 characters', MAX_SCRIPT_CHARS)
    const requestedStyle = style ? string(style, 'style', 120) : undefined
    const { job, workDir } = this.#prepareJob(model.projectId, 'synthesis', model.id)
    this.#run(job, 'synthesize', workDir, {
      engine: model.engine,
      dataDir: this.dataDir,
      workDir,
      text: requestedText,
      ...(requestedStyle ? { style: requestedStyle } : {}),
      model: model.descriptor,
    })
    return this.getState().jobs.find(({ id }) => id === job.id)
  }

  #appendLog(job, line) {
    const cleaned = String(line).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').trim()
    if (!cleaned) return
    job.logs.push(cleaned.slice(0, 2000))
    if (job.logs.length > LOG_LIMIT) job.logs.shift()
    this.#schedulePersist()
  }

  #run(job, command, workDir, request) {
    const requestFile = path.join(workDir, 'request.json')
    atomicWrite(requestFile, JSON.stringify(request))
    this.#state.jobs.unshift(job)
    this.#persist()
    let child
    try {
      if (!fs.existsSync(this.runner)) throw new Error('The trainer is missing from this installation.')
      const env = { ...process.env, PYTHONUNBUFFERED: '1', HF_HUB_DISABLE_TELEMETRY: '1' }
      if (path.isAbsolute(this.uv)) {
        env.MAESTRO_UV = this.uv
        env.PATH = [path.dirname(this.uv), env.PATH].filter(Boolean).join(path.delimiter)
      }
      delete env.NODE_OPTIONS
      delete env.ELECTRON_RUN_AS_NODE
      delete env.PYTHONPATH
      child = this.launch(this.uv, ['run', '--no-project', '--python', '3.12', 'python', this.runner, command, '--request', requestFile], {
        cwd: workDir,
        windowsHide: true,
        detached: this.runtime.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
        env,
      })
    } catch (error) {
      this.#finish(job, 'failed', error.message)
      return
    }

    const active = { job, child, result: null, failure: null, timer: null, closed: null }
    this.#active = active
    active.closed = new Promise((resolve) => child.once('close', resolve))
    child.once('spawn', () => {
      if (job.state !== 'queued') return
      job.state = 'running'
      this.#persist()
    })
    child.once('error', (error) => {
      active.failure = error.code === 'ENOENT'
        ? 'MaestroAI could not start uv. Install uv or use a build that includes it.'
        : error.message
    })
    readline.createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
      if (!ACTIVE.has(job.state)) return
      let event
      try {
        event = JSON.parse(line)
      } catch {
        this.#appendLog(job, line)
        return
      }
      if (event?.type === 'progress' && typeof event.stage === 'string' && event.stage.trim()) {
        job.stage = event.stage.trim().slice(0, 200)
        job.progress = typeof event.progress === 'number' && Number.isFinite(event.progress)
          ? Math.max(0, Math.min(1, event.progress))
          : null
        this.#schedulePersist()
      } else if (event?.type === 'result') {
        active.result = event
      } else if (event?.type === 'error' && typeof event.message === 'string') {
        active.failure = event.message.slice(0, 4000)
      } else {
        this.#appendLog(job, line)
      }
    })
    readline.createInterface({ input: child.stderr, crlfDelay: Infinity }).on('line', (line) => this.#appendLog(job, line))
    child.once('close', (code, signal) => {
      clearTimeout(active.timer)
      this.#active = null
      if (job.state === 'cancelled') {
        terminate(child, true, this.runtime.platform)
        return
      }
      if (active.failure || code !== 0 || !active.result) {
        const fallback = code === 0
          ? 'The runner finished without producing a result.'
          : `The runner stopped (${signal ?? `exit ${code}`}). See the activity log for details.`
        this.#finish(job, 'failed', active.failure || fallback)
        return
      }
      try {
        if (job.kind === 'training') {
          const descriptor = active.result.model
          const project = this.#project(job.projectId)
          validateModel(project.engine, descriptor, workDir, this.dataDir)
          const model = { id: randomUUID(), projectId: project.id, engine: project.engine, name: project.name, createdAt: clock(), jobId: job.id, descriptor }
          job.modelId = model.id
          this.#state.models.unshift(model)
        } else {
          job.audioPath = pathInside(workDir, path.resolve(workDir, string(active.result.audioPath, 'audio path', 2000)))
          const audio = fs.statSync(job.audioPath)
          if (!audio.isFile() || audio.size === 0 || audio.size > MAX_AUDIO_BYTES) {
            throw new Error('The runner did not produce a playable audio file.')
          }
        }
        this.#finish(job, 'succeeded')
      } catch (error) {
        this.#finish(job, 'failed', error.message)
      }
    })
  }

  #finish(job, state, error) {
    Object.assign(job, {
      state,
      stage: { succeeded: 'Complete', failed: 'Failed', cancelled: 'Cancelled' }[state],
      progress: state === 'succeeded' ? 1 : null,
      finishedAt: clock(),
      ...(error ? { error } : {}),
    })
    this.#persist()
  }

  cancelJob({ jobId }) {
    const job = this.#job(jobId)
    if (!ACTIVE.has(job.state) || this.#active?.job !== job) throw new Error('This job is no longer running.')
    const active = this.#active
    this.#finish(job, 'cancelled')
    terminate(active.child, false, this.runtime.platform)
    active.timer = setTimeout(() => terminate(active.child, true, this.runtime.platform), TERMINATE_AFTER_MS)
    active.timer.unref()
  }

  audioFile({ jobId }) {
    const job = this.#job(jobId)
    if (job.kind !== 'synthesis' || job.state !== 'succeeded' || !job.audioPath) {
      throw new Error('This job does not have a finished preview.')
    }
    return audioPath(this.#jobDirectory(job.id), job.audioPath, MAX_AUDIO_BYTES)
  }

  getAudio({ jobId }) {
    return readAudio(this.audioFile({ jobId }))
  }

  modelDirectory({ modelId }) {
    return pathInside(this.directory, this.#jobDirectory(this.#model(modelId).jobId))
  }

  async close() {
    const active = this.#active
    if (active) {
      if (ACTIVE.has(active.job.state)) this.cancelJob({ jobId: active.job.id })
      let timer
      try {
        await Promise.race([
          active.closed,
          new Promise((resolve) => { timer = setTimeout(resolve, TERMINATE_AFTER_MS + 500) }),
        ])
      } finally {
        clearTimeout(timer)
      }
    }
    if (this.#pendingPersist) this.#persist()
  }

  get hasActiveJob() {
    return this.#active !== null
  }
}

module.exports = { Studio, readWavDuration }
