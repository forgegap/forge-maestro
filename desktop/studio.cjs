const { EventEmitter } = require('node:events')
const { spawn } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const readline = require('node:readline')
const os = require('node:os')
const { engineSupportIssue, trainingModeFor } = require('./device.cjs')

const ACTIVE = new Set(['queued', 'running'])
const CATALOG = new Set(['voxcpm2', 'qwen', 'gpt-sovits', 'f5', 'csm'])
const KOKORO_VOICES = new Map([
  ['af_sarah', 'Sarah'], ['af_heart', 'Heart'], ['am_michael', 'Michael'],
  ['am_adam', 'Adam'], ['bf_emma', 'Emma'], ['bm_george', 'George'],
].map(([voice, name]) => [`kokoro-${voice}`, { name: `Kokoro ${name}`, voice }]))
const MAX_CLIP_BYTES = 24 * 1024 * 1024
const MAX_PENDING_ENHANCEMENTS = 256
const MAX_AUDIO_BYTES = 192 * 1024 * 1024
const MAX_SCRIPT_CHARS = 20_000
const MAX_INSTRUCTION_CHARS = 500
const MAX_TURNS = 40
const MAX_SCENE_PARTS = 200
const MAX_EFFECT_BYTES = 8 * 1024 * 1024
const SCRIPT_CUE = /\[([^\[\]\r\n]+)\]/g
const LANGUAGES = new Map([
  'Auto', 'English', 'Chinese', 'Japanese', 'Korean', 'German', 'French',
  'Russian', 'Portuguese', 'Spanish', 'Italian',
].map((language) => [language.toLowerCase(), language]))
const LOG_LIMIT = 100
const TERMINATE_AFTER_MS = 1500

const MODEL_ARTIFACTS = {
  voxcpm2: {},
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

function voiceLabels(input) {
  if (!Array.isArray(input) || input.length > 8) throw new Error('Add at most 8 voice labels.')
  const labels = input.map((entry) => ({
    label: string(entry?.label, 'label name', 40),
    value: string(entry?.value, 'label value', 80),
  }))
  if (new Set(labels.map(({ label }) => label.toLowerCase())).size !== labels.length) {
    throw new Error('Give each voice label a different name.')
  }
  return labels
}

function wavBytes(wav, maxBytes) {
  if (!(wav instanceof ArrayBuffer) && !ArrayBuffer.isView(wav)) throw new Error('Record or import a WAV file before saving.')
  if (wav.byteLength > maxBytes) throw new Error('This recording is too large to save as one take.')
  return wav instanceof ArrayBuffer ? Buffer.from(wav) : Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength)
}

function engineLanguages(engine) {
  if (engine === 'qwen') return [...LANGUAGES.values()]
  return engine === 'voxcpm2' ? ['Auto', 'English'] : ['English']
}

function languageFor(engine, input = engine === 'voxcpm2' ? 'Auto' : 'English') {
  const language = LANGUAGES.get(string(input, 'language', 20).toLowerCase())
  if (!engineLanguages(engine).includes(language)) {
    throw new Error('Choose a language supported by this voice.')
  }
  return language
}

function instructionFor(engine, input) {
  if (input === undefined) return undefined
  if (engine !== 'voxcpm2') throw new Error('Emotion instructions are only available for VoxCPM2.')
  return string(input, 'emotion instruction of at most 500 characters', MAX_INSTRUCTION_CHARS)
}

function styleFor(model, input) {
  const style = string(input, 'delivery cue', 120).toLowerCase().replace(/\s+/g, ' ')
  if (style === 'default') return undefined
  const references = model.descriptor.references ?? {}
  if (Object.hasOwn(references, style)) return style
  if (style === 'neutral') return undefined
  throw new Error(`${model.name} has no saved delivery for [${style}]. Choose one of its recorded deliveries.`)
}

function narrationFor(input) {
  if (input === undefined) return undefined
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['speed', 'energy', 'pauseMs'].includes(key))) {
    throw new Error('Choose valid narration settings.')
  }
  const { speed = 1, energy = 0, pauseMs = 0 } = input
  if (!Number.isFinite(speed) || speed < 0.75 || speed > 1.5) {
    throw new Error('Set narration speed between 0.75× and 1.5×.')
  }
  if (!Number.isInteger(energy) || energy < -2 || energy > 2) {
    throw new Error('Choose a valid narration energy level.')
  }
  if (!Number.isInteger(pauseMs) || pauseMs < 0 || pauseMs > 1000) {
    throw new Error('Set sentence pauses between 0 and 1,000 milliseconds.')
  }
  if (speed === 1 && energy === 0 && pauseMs === 0) return undefined
  return {
    ...(speed !== 1 ? { speed } : {}),
    ...(energy !== 0 ? { energy } : {}),
    ...(pauseMs !== 0 ? { pauseMs } : {}),
  }
}

function parseTurn(model, text, language, initialStyle, narration, instruction) {
  const cues = text.matchAll(SCRIPT_CUE)
  const parts = []
  let style = initialStyle
  let position = 0
  function speak(words) {
    if (!words.trim()) return
    parts.push({
      kind: 'speech',
      text: words.trim(),
      engine: model.engine,
      model: model.descriptor,
      language,
      ...(style ? { style } : {}),
      ...(narration ? { narration } : {}),
      ...(instruction ? { instruction } : {}),
    })
  }
  for (const cue of cues) {
    speak(text.slice(position, cue.index))
    position = cue.index + cue[0].length
    const name = string(cue[1], 'script cue', 120).toLowerCase().replace(/\s+/g, ' ')
    if (name === 'pause') parts.push({ kind: 'pause' })
    else if (name === 'laughs') {
      if (!model.effects?.includes(name)) throw new Error(`Import a laugh WAV for ${model.name} before using [laughs].`)
      parts.push({ kind: 'effect', model, effect: name })
    } else style = styleFor(model, name)
  }
  speak(text.slice(position))
  return parts
}

function identifier(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) {
    throw new Error('Invalid item identifier.')
  }
  return value
}

function readWavInfo(bytes) {
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('The recording must be a PCM WAV file.')
  }
  if (bytes.readUInt32LE(4) !== bytes.length - 8) {
    throw new Error('The recording has an incomplete WAV header.')
  }
  let formatInfo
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
      formatInfo = { sampleRate, channels, bits, frameBytes: channels * bits / 8 }
    }
    if (type === 'data') dataLength = length
    offset = start + length + (length % 2)
  }
  if (!formatInfo || !dataLength) throw new Error('The recording contains no audio.')
  const frames = dataLength / formatInfo.frameBytes
  if (!Number.isInteger(frames)) throw new Error('The recording contains an incomplete PCM sample frame.')
  return { ...formatInfo, frames, durationMs: Math.round(frames / formatInfo.sampleRate * 1000) }
}

function readWavDuration(bytes) {
  return readWavInfo(bytes).durationMs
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

function validateModel(engine, descriptor, workDir, dataDir, trainingMode) {
  if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) {
    throw new Error('The trainer did not return a usable model.')
  }
  let artifacts = MODEL_ARTIFACTS[engine]
  if (engine === 'voxcpm2') {
    if (descriptor.trainingMode !== trainingMode || !descriptor.references ||
        typeof descriptor.references !== 'object' || Array.isArray(descriptor.references) ||
        !Object.keys(descriptor.references).length) {
      throw new Error('VoxCPM2 did not create a usable voice with saved references.')
    }
    if (trainingMode === 'finetune') artifacts = { adapter: 'directory' }
    else if (Object.hasOwn(descriptor, 'adapter')) throw new Error('The clone returned an unexpected adapter.')
  }
  for (const [name, kind] of Object.entries(artifacts)) {
    const file = string(descriptor[name], `model ${name}`, 2000)
    if (!path.isAbsolute(file)) throw new Error(`The trainer returned an invalid ${name} path.`)
    const resolved = pathInside(name === 'base' ? dataDir : workDir, file)
    const info = fs.statSync(resolved)
    if (kind === 'directory' ? !info.isDirectory() : !info.isFile() || info.size === 0) {
      throw new Error(`The trainer did not create a usable ${name}.`)
    }
    if (engine === 'voxcpm2' && name === 'adapter') {
      for (const filename of ['lora_weights.safetensors', 'lora_config.json']) {
        const entry = path.join(resolved, filename)
        if (!fs.existsSync(entry)) throw new Error('VoxCPM2 did not create a complete LoRA adapter.')
        const artifact = fs.statSync(pathInside(resolved, entry))
        if (!artifact.isFile() || artifact.size === 0) throw new Error('VoxCPM2 did not create a complete LoRA adapter.')
      }
    }
  }
  for (const reference of Object.values(descriptor.references ?? {})) {
    const file = string(reference?.path, 'model reference path', 2000)
    if (!path.isAbsolute(file) || !fs.statSync(pathInside(workDir, file)).isFile()) {
      throw new Error('The trainer did not create a usable voice reference.')
    }
    if (engine === 'voxcpm2') {
      string(reference.text, 'reference transcript', 4000)
      if (readWavDuration(fs.readFileSync(audioPath(workDir, file, MAX_CLIP_BYTES))) < 1000) {
        throw new Error('VoxCPM2 did not create a voice reference of at least one second.')
      }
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

class Studio extends EventEmitter {
  #state
  #active = null
  #pendingPersist = null
  #enhancementJobs = new Map()
  #enhancementTail = Promise.resolve()
  #enhancementStop = new AbortController()

  constructor({ directory, runner, resources, runtime = { platform: process.platform, arch: process.arch }, launch = spawn, enhanceRecording }) {
    super()
    this.directory = privateDirectory(path.resolve(directory))
    this.file = path.join(this.directory, 'studio.json')
    this.runner = runner
    this.runtime = runtime
    this.launch = launch
    this.resources = resources
    this.enhanceRecording = enhanceRecording
    this.uv = selectUv(resources)
    this.kokoroSeed = resources && path.join(resources, 'bin', 'kokoro.zip')
    this.dataDir = privateDirectory(path.join(this.directory, 'engine-data'))
    try {
      this.#state = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('The ForgeMaestro library could not be read.', { cause: error })
      this.#state = { projects: [], jobs: [], models: [] }
    }
    let recovered = false
    for (const job of this.#state.jobs) {
      if (!ACTIVE.has(job.state)) continue
      Object.assign(job, {
        state: 'failed',
        stage: 'Interrupted',
        progress: null,
        error: 'ForgeMaestro closed before this job finished. Start it again to continue.',
        finishedAt: clock(),
      })
      recovered = true
    }
    for (const project of this.#state.projects) {
      for (const clip of project.clips) {
        if (clip.enhancement !== 'pending') continue
        clip.enhancement = 'failed'
        clip.audioVariant = 'original'
        recovered = true
      }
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
      labels: (project.labels ?? []).map((label) => ({ ...label })),
      clips: clips.map(({ ...clip }) => clip),
    }))
    const jobs = this.#state.jobs.map(({ audioPath, logs, ...job }) => ({ ...job, logs: logs.slice() }))
    const models = this.#state.models.map(({ descriptor, jobId, ...model }) => ({
      ...model,
      labels: (model.labels ?? []).map((label) => ({ ...label })),
      effects: (model.effects ?? []).slice(),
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

  createProject({ name, use, engine, labels = [] }) {
    if (!['personal', 'commercial'].includes(use) || !CATALOG.has(engine)) {
      throw new Error('Choose a valid use and model.')
    }
    if (use === 'commercial' && engine === 'f5') {
      throw new Error('F5-TTS v1 Base is available for personal use only.')
    }
    const project = { id: randomUUID(), name: string(name, 'project name', 80), use, engine, labels: voiceLabels(labels), createdAt: clock(), clips: [] }
    this.#state.projects.unshift(project)
    this.#persist()
    return this.getState().projects[0]
  }

  setRecordingLevel({ projectId, level }) {
    if (!['quick', 'balanced', 'quality', 'professional'].includes(level)) {
      throw new Error('Choose a valid recording level.')
    }
    const project = this.#project(projectId)
    project.recordingLevel = level
    this.#persist()
    return this.getState().projects.find(({ id }) => id === project.id)
  }

  #clip(project, promptId) {
    const id = identifier(promptId)
    const clip = project.clips.find((record) => record.id === id)
    if (!clip) throw new Error('This take has not been recorded.')
    return clip
  }

  #clipFile(directory, clip, variant) {
    const stem = identifier(clip.id) + (clip.recordingId ? `.${identifier(clip.recordingId)}` : '')
    return path.join(directory, stem + (variant === 'enhanced' ? '.enhanced.wav' : '.wav'))
  }

  #removeClipFiles(directory, clip) {
    try {
      fs.rmSync(this.#clipFile(directory, clip, 'original'), { force: true })
      fs.rmSync(this.#clipFile(directory, clip, 'enhanced'), { force: true })
    } catch (error) {
      this.emit('storage-error', error)
    }
  }

  saveClip({ projectId, promptId, text, style, wav }) {
    const project = this.#project(projectId)
    const id = identifier(promptId)
    const bytes = wavBytes(wav, MAX_CLIP_BYTES)
    const clip = {
      id,
      text: string(text, 'transcript', 4000),
      style: string(style, 'style', 120),
      durationMs: readWavDuration(bytes),
      recordingId: randomUUID(),
    }
    if (project.engine === 'voxcpm2' && clip.durationMs > 30_000) {
      throw new Error('Keep VoxCPM2 recordings within 30 seconds per take.')
    }
    if (this.enhanceRecording) {
      clip.enhancement = this.#enhancementJobs.size < MAX_PENDING_ENHANCEMENTS ? 'pending' : 'failed'
      if (clip.enhancement === 'failed') clip.audioVariant = 'original'
    }
    const directory = privateDirectory(this.#clipDirectory(project.id))
    atomicWrite(this.#clipFile(directory, clip, 'original'), bytes)
    const oldIndex = project.clips.findIndex((record) => record.id === id)
    const previous = project.clips[oldIndex]
    if (oldIndex < 0) project.clips.push(clip)
    else project.clips[oldIndex] = clip
    try {
      this.#persist()
    } catch (error) {
      if (previous) project.clips[oldIndex] = previous
      else project.clips.pop()
      this.#removeClipFiles(directory, clip)
      throw error
    }
    if (previous) this.#removeClipFiles(directory, previous)
    if (clip.enhancement === 'pending') this.#queueEnhancement(project, clip)
    return { ...clip }
  }

  clipPath({ projectId, promptId, variant }) {
    const project = this.#project(projectId)
    const clip = this.#clip(project, promptId)
    const selected = variant === undefined ? clip.audioVariant ?? 'original' : variant
    if (!['original', 'enhanced'].includes(selected)) throw new Error('Choose an available recording version.')
    if (selected === 'enhanced' && clip.enhancement !== 'ready') {
      throw new Error('Background noise removal has not finished for this take.')
    }
    const directory = this.#clipDirectory(project.id)
    return audioPath(directory, this.#clipFile(directory, clip, selected), MAX_CLIP_BYTES)
  }

  getClip(input) {
    return readAudio(this.clipPath(input))
  }

  selectClipVariant({ projectId, promptId, variant }) {
    const project = this.#project(projectId)
    const clip = this.#clip(project, promptId)
    if (!['original', 'enhanced'].includes(variant)) throw new Error('Choose an available recording version.')
    this.clipPath({ projectId, promptId, variant })
    const previous = clip.audioVariant
    clip.audioVariant = variant
    try {
      this.#persist()
    } catch (error) {
      if (previous === undefined) delete clip.audioVariant
      else clip.audioVariant = previous
      throw error
    }
    return { ...clip }
  }

  enhanceClip({ projectId, promptId }) {
    const project = this.#project(projectId)
    const clip = this.#clip(project, promptId)
    if (clip.enhancement === 'ready') return Promise.resolve({ ...clip })
    const pending = this.#enhancementJobs.get(clip)
    if (pending) return pending
    if (!this.enhanceRecording || this.#enhancementStop.signal.aborted) throw new Error('Background noise removal is unavailable.')
    if (this.#enhancementJobs.size >= MAX_PENDING_ENHANCEMENTS) {
      throw new Error('Wait for pending background noise removal before trying another take.')
    }
    this.clipPath({ projectId, promptId, variant: 'original' })
    const previous = { enhancement: clip.enhancement, audioVariant: clip.audioVariant }
    clip.enhancement = 'pending'
    delete clip.audioVariant
    try {
      this.#persist()
    } catch (error) {
      if (previous.enhancement === undefined) delete clip.enhancement
      else clip.enhancement = previous.enhancement
      if (previous.audioVariant !== undefined) clip.audioVariant = previous.audioVariant
      throw error
    }
    return this.#queueEnhancement(project, clip)
  }

  #queueEnhancement(project, clip) {
    const signal = this.#enhancementStop.signal
    const current = () => project.clips.find((record) => record.id === clip.id)
    const operation = this.#enhancementTail.then(async () => {
      if (current() !== clip) return { ...current() }
      try {
        signal.throwIfAborted()
        const wav = fs.readFileSync(this.clipPath({ projectId: project.id, promptId: clip.id, variant: 'original' }))
        const result = await this.enhanceRecording({ wav, root: this.dataDir, resources: this.resources, signal })
        signal.throwIfAborted()
        if (current() !== clip) return { ...current() }
        const enhanced = wavBytes(result, MAX_CLIP_BYTES)
        const originalInfo = readWavInfo(wav)
        const enhancedInfo = readWavInfo(enhanced)
        if (enhancedInfo.frames !== originalInfo.frames || enhancedInfo.sampleRate !== originalInfo.sampleRate ||
            enhancedInfo.channels !== originalInfo.channels || enhancedInfo.bits !== 16) {
          throw new Error('The enhanced recording has a different format or duration.')
        }
        atomicWrite(this.#clipFile(this.#clipDirectory(project.id), clip, 'enhanced'), enhanced)
        clip.enhancement = 'ready'
        clip.audioVariant ??= 'enhanced'
      } catch {
        if (current() !== clip) return { ...current() }
        clip.enhancement = 'failed'
        clip.audioVariant = 'original'
      }
      try {
        this.#persist()
      } catch (error) {
        clip.enhancement = 'failed'
        clip.audioVariant = 'original'
        this.emit('change', this.getState())
        throw error
      }
      return { ...clip }
    })
    this.#enhancementJobs.set(clip, operation)
    this.#enhancementTail = operation.catch((error) => this.emit('storage-error', error))
    const finished = () => this.#enhancementJobs.delete(clip)
    void operation.then(finished, finished)
    return operation
  }

  saveVoiceProfile({ modelId, name, labels }) {
    const model = this.#model(modelId)
    const profile = { name: string(name, 'voice name', 80), labels: voiceLabels(labels) }
    Object.assign(model, profile)
    this.#persist()
    return { id: model.id, ...profile }
  }

  #effectFile(model, effect, create = false) {
    if (effect !== 'laughs') throw new Error('Choose a supported sound cue.')
    const jobRoot = this.#jobDirectory(model.jobId)
    const directory = path.join(jobRoot, 'voice-effects')
    if (create) privateDirectory(directory)
    const resolved = pathInside(jobRoot, directory)
    return { directory: resolved, file: path.join(resolved, `${effect}.wav`) }
  }

  saveVoiceEffect({ modelId, effect, wav }) {
    const model = this.#model(modelId)
    const bytes = wavBytes(wav, MAX_EFFECT_BYTES)
    const durationMs = readWavDuration(bytes)
    if (durationMs < 100 || durationMs > 15_000) throw new Error('Choose a laugh clip from 0.1 to 15 seconds long.')
    const { file } = this.#effectFile(model, effect, true)
    atomicWrite(file, bytes)
    model.effects = Array.from(new Set([...(model.effects ?? []), effect]))
    this.#persist()
    return { effect, durationMs }
  }

  getVoiceEffect({ modelId, effect }) {
    const model = this.#model(modelId)
    if (!model.effects?.includes(effect)) throw new Error('This voice has no saved clip for that cue.')
    const { directory, file } = this.#effectFile(model, effect)
    return readAudio(audioPath(directory, file, MAX_EFFECT_BYTES))
  }

  saveVoiceDelivery({ modelId, name, transcript, wav }) {
    const model = this.#model(modelId)
    if (model.engine === 'qwen') throw new Error('Qwen voices in this version do not use delivery reference clips.')
    if (this.#active) throw new Error('Wait for the current job to finish before changing a delivery.')
    const style = string(name, 'cue name', 40).toLowerCase().replace(/\s+/g, ' ')
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’-]*$/u.test(style) || ['pause', 'laughs', 'default'].includes(style)) {
      throw new Error('Use a cue name such as “quiet narrator”. Pause, laughs and default are built in.')
    }
    const text = string(transcript, 'spoken transcript', 4000)
    const bytes = wavBytes(wav, MAX_EFFECT_BYTES)
    const durationMs = readWavDuration(bytes)
    if (durationMs < 3000 || durationMs > 10000) throw new Error('Choose a delivery clip from 3 to 10 seconds long.')
    const references = model.descriptor.references ?? {}
    if (!Object.hasOwn(references, style) && Object.keys(references).length >= 64) {
      throw new Error('This voice has reached its 64-delivery limit. Replace an existing delivery by using its name.')
    }
    const jobRoot = this.#jobDirectory(model.jobId)
    const directory = pathInside(jobRoot, privateDirectory(path.join(jobRoot, 'custom-deliveries')))
    const stem = createHash('sha256').update(style).digest('hex')
    const file = path.join(directory, stem + '.wav')
    atomicWrite(file, bytes)
    model.descriptor.references = { ...references, [style]: { path: file, text } }
    this.#persist()
    return { name: style, durationMs }
  }

  #prepareJob(projectId, kind, modelId) {
    if (this.#active) throw new Error('Finish or cancel the current job before starting another.')
    const job = {
      id: randomUUID(),
      ...(projectId ? { projectId } : {}),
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

  #requireEngine(engine) {
    const issue = engineSupportIssue(engine, this.runtime)
    if (issue) throw new Error(issue)
  }

  startPreparation({ engine }) {
    if (!CATALOG.has(engine) && engine !== 'kokoro') throw new Error('Choose a valid model.')
    this.#requireEngine(engine)
    const { job, workDir } = this.#prepareJob(undefined, 'preparation')
    job.engine = engine
    job.stage = 'Checking local model files'
    this.#run(job, 'prepare', workDir, { engine, dataDir: this.dataDir, workDir })
    return this.getState().jobs.find(({ id }) => id === job.id)
  }

  startRecordingExample({ text }) {
    this.#requireEngine('kokoro')
    const script = string(text, 'recording script', MAX_SCRIPT_CHARS)
    const preparation = this.#state.jobs.find(({ kind, engine }) => kind === 'preparation' && engine === 'kokoro')
    if (preparation?.state !== 'succeeded') throw new Error('Prepare Kokoro 82M before playing examples.')

    const voice = 'af_heart'
    const key = createHash('sha256').update(JSON.stringify(['kokoro-v1.0', voice, script])).digest('hex')
    for (const job of this.#state.jobs) {
      if (job.source !== 'recording-example' || job.exampleKey !== key) continue
      if (ACTIVE.has(job.state)) return this.getState().jobs.find(({ id }) => id === job.id)
      if (job.state !== 'succeeded') continue
      try {
        readWavDuration(fs.readFileSync(this.audioFile({ jobId: job.id })))
        return this.getState().jobs.find(({ id }) => id === job.id)
      } catch {
        continue
      }
    }

    const { job, workDir } = this.#prepareJob(undefined, 'synthesis')
    job.engine = 'kokoro'
    job.source = 'recording-example'
    job.exampleKey = key
    this.#run(job, 'synthesize', workDir, {
      engine: 'kokoro', dataDir: this.dataDir, workDir,
      model: { voice }, text: script, language: 'English',
    })
    return this.getState().jobs.find(({ id }) => id === job.id)
  }

  startTraining({ projectId, epochs, trainingMode: mode }) {
    const project = this.#project(projectId)
    this.#requireEngine(project.engine)
    const trainingMode = trainingModeFor(project.engine, mode)
    if (trainingMode === 'finetune' && this.runtime.platform === 'darwin' && os.totalmem() < 64 * 1024 ** 3) {
      throw new Error('Experimental VoxCPM2 fine-tuning on Apple Silicon needs at least 64 GiB unified memory.')
    }
    if (trainingMode === 'clone') epochs = 1
    if (!Number.isInteger(epochs) || epochs < 1 || epochs > 1000) throw new Error('Choose between 1 and 1,000 epochs.')
    const clips = project.clips.filter(({ id }) => !/^T\d/i.test(id))
    if (clips.length === 0) throw new Error('Record a take outside the held-out listening test before training.')
    if (clips.some(({ enhancement }) => enhancement === 'pending')) {
      throw new Error('Wait for background noise removal to finish before training.')
    }
    if (trainingMode && !clips.some(({ durationMs }) => durationMs >= 1000)) {
      throw new Error('Record at least one take lasting a second or longer to create a VoxCPM2 voice.')
    }
    if (trainingMode && clips.some(({ durationMs }) => durationMs > 30_000)) {
      throw new Error('Keep VoxCPM2 recordings within 30 seconds per take.')
    }
    const { job, workDir } = this.#prepareJob(project.id, 'training')
    job.engine = project.engine
    if (trainingMode) job.trainingMode = trainingMode
    const snapshot = privateDirectory(path.join(workDir, 'recordings'))
    const trainingClips = clips.map((clip) => {
      const source = this.clipPath({ projectId: project.id, promptId: clip.id })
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
      ...(trainingMode ? { trainingMode } : {}),
      epochs,
      clips: trainingClips,
    })
    return this.getState().jobs.find(({ id }) => id === job.id)
  }

  listMcpVoices() {
    const available = this.#state.models.filter(({ engine }) => !engineSupportIssue(engine, this.runtime))
    const trained = available.map(({ id, name, engine, projectId, descriptor, effects }) => ({
      id,
      name,
      engine,
      use: this.#state.projects.find((project) => project.id === projectId)?.use ?? 'personal',
      languages: engineLanguages(engine),
      styles: Object.keys(descriptor.references ?? {}),
      effects: (effects ?? []).slice(),
    }))
    if (engineSupportIssue('kokoro', this.runtime)) return trained
    const builtIn = Array.from(KOKORO_VOICES, ([id, { name }]) => ({
      id, name, engine: 'kokoro', use: 'commercial', languages: ['English'], styles: [], effects: [],
    }))
    return [...trained, ...builtIn]
  }

  getMcpSpeech(jobId) {
    jobId = identifier(jobId)
    const job = this.#state.jobs.find(({ id, kind, source }) => id === jobId && kind === 'synthesis' && source === 'mcp')
    if (!job) throw new Error('This MCP generation could not be found.')
    return {
      jobId: job.id,
      state: job.state,
      stage: job.stage,
      progress: job.progress,
      ...(job.state === 'succeeded' ? { audioPath: this.audioFile({ jobId }), format: 'wav' } : {}),
      ...(job.state === 'failed' ? { error: 'Generation failed. Open ForgeMaestro for details.' } : {}),
    }
  }

  startSynthesis({ modelId, text, style, language, narration, instruction }, { source } = {}) {
    const preset = source === 'mcp' ? KOKORO_VOICES.get(modelId) : undefined
    const model = preset
      ? { id: modelId, engine: 'kokoro', name: preset.name, descriptor: { voice: preset.voice } }
      : this.#model(modelId)
    this.#requireEngine(model.engine)
    const requestedText = string(text, 'script of at most 20,000 characters', MAX_SCRIPT_CHARS)
    const styleInput = style ? string(style, 'style', 120) : undefined
    const requestedStyle = (preset || model.engine === 'voxcpm2') && styleInput ? styleFor(model, styleInput) : styleInput
    const requestedLanguage = languageFor(model.engine, language)
    const settings = narrationFor(narration)
    const emotionInstruction = instructionFor(model.engine, instruction)
    if (!preset && requestedText.search(SCRIPT_CUE) !== -1) {
      const reference = requestedStyle ? styleFor(model, requestedStyle) : undefined
      const parts = parseTurn(model, requestedText, requestedLanguage, reference, settings, emotionInstruction)
      return this.#compose(model, parts, false, source)
    }
    const { job, workDir } = this.#prepareJob(model.projectId, 'synthesis', model.id)
    if (source === 'mcp') job.source = source
    this.#run(job, 'synthesize', workDir, {
      engine: model.engine,
      dataDir: this.dataDir,
      workDir,
      text: requestedText,
      language: requestedLanguage,
      ...(requestedStyle ? { style: requestedStyle } : {}),
      ...(settings ? { narration: settings } : {}),
      ...(emotionInstruction ? { instruction: emotionInstruction } : {}),
      model: model.descriptor,
    })
    return this.getState().jobs.find(({ id }) => id === job.id)
  }

  startDialogue({ turns }) {
    if (!Array.isArray(turns) || turns.length < 1 || turns.length > MAX_TURNS) {
      throw new Error(`Add between 1 and ${MAX_TURNS} speaker turns.`)
    }
    let total = 0
    let firstModel
    const parts = turns.flatMap((turn) => {
      const model = this.#model(turn?.modelId)
      this.#requireEngine(model.engine)
      firstModel ??= model
      const text = string(turn.text, 'speaker text', MAX_SCRIPT_CHARS)
      total += turn.text.length
      if (total > MAX_SCRIPT_CHARS) throw new Error('Keep the full script within 20,000 characters.')
      const language = languageFor(model.engine, turn.language)
      const style = turn.style ? styleFor(model, turn.style) : undefined
      return parseTurn(model, text, language, style, narrationFor(turn.narration), instructionFor(model.engine, turn.instruction))
    })
    return this.#compose(firstModel, parts, true)
  }

  #compose(model, parts, isDialogue, source) {
    if (parts.length > MAX_SCENE_PARTS) throw new Error('Use no more than 200 spoken passages and cues.')
    if (!parts.some(({ kind }) => kind === 'speech')) throw new Error('Add words for a voice to read.')
    const { job, workDir } = this.#prepareJob(model.projectId, 'synthesis', isDialogue ? undefined : model.id)
    if (isDialogue) job.dialogue = true
    if (source === 'mcp') job.source = source
    const snapshots = new Map()
    let requestParts
    try {
      requestParts = parts.map((part) => {
        if (part.kind !== 'effect') return part
        const key = `${part.model.id}-${part.effect}`
        if (!snapshots.has(key)) {
          const { directory, file } = this.#effectFile(part.model, part.effect)
          const source = audioPath(directory, file, MAX_EFFECT_BYTES)
          const destination = path.join(privateDirectory(path.join(workDir, 'effects')), `${key}.wav`)
          fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL)
          snapshots.set(key, destination)
        }
        return { kind: 'effect', audioPath: snapshots.get(key) }
      })
    } catch (error) {
      fs.rmSync(workDir, { recursive: true, force: true })
      throw error
    }
    this.#run(job, 'compose', workDir, { dataDir: this.dataDir, workDir, parts: requestParts })
    return this.getState().jobs.find(({ id }) => id === job.id)
  }

  #appendLog(job, line) {
    const cleaned = String(line).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').trim()
    if (!cleaned) return
    job.logs.push(cleaned.slice(0, 2000))
    if (job.logs.length > LOG_LIMIT) job.logs.shift()
    if (ACTIVE.has(job.state) && job.timing) {
      const phase = job.timing.phases.at(-1)
      const files = phase?.kind === 'download'
        ? /Fetching \d+ files:\s*\d+%\|[^|]*\|\s*(\d+)\/(\d+)(?:\s|\[|$)/.exec(cleaned)
        : null
      const fileCount = files?.slice(1).map(Number)
      const validCount = fileCount && fileCount[1] > 0 && fileCount[0] <= fileCount[1]
      const now = Date.now()
      if (validCount || now - job.timing.activityAtMs >= 1000) {
        job.timing = {
          ...job.timing,
          activityAtMs: now,
          ...(validCount ? { files: { done: fileCount[0], total: fileCount[1] } } : {}),
        }
      }
    }
    this.#schedulePersist()
  }

  #observePhase(job, now) {
    const timing = job.timing
    if (!timing) return
    const label = job.stage
    const kind = /download|preparing sesame.s text and speech tokenizers/i.test(label) ? 'download'
      : /^(saved|saving) |model files are ready/i.test(label) ? 'saving'
        : label === 'Preparing runtime' ? 'setup'
          : job.kind === 'synthesis' ? 'synthesis'
            : job.kind === 'training' && /^training /i.test(label) ? 'training'
              : job.kind === 'training' && job.progress !== null ? 'recordings'
                : 'setup'
    const phases = timing.phases
    const previous = phases.at(-1)
    const changed = !previous || previous.label !== label
    const phase = changed ? { label, kind, beganAtMs: now, samples: [] } : previous
    const lastSample = phase.samples.at(-1)
    const collect = job.progress !== null &&
      (!lastSample || job.progress - lastSample.fraction >= .012)
    const samples = collect ? [...phase.samples.slice(-7), { atMs: now, fraction: job.progress }] : phase.samples
    const updated = { ...phase, samples }
    const history = changed
      ? [...phases.slice(0, -1), ...(previous ? [{ ...previous, endedAtMs: now }] : [])]
      : phases.slice(0, -1)
    const { files, ...details } = timing
    job.timing = {
      ...details,
      activityAtMs: now,
      phases: [...history.slice(-39), updated],
      ...(!changed && files ? { files } : {}),
    }
  }

  #run(job, command, workDir, request) {
    const requestFile = path.join(workDir, 'request.json')
    atomicWrite(requestFile, JSON.stringify(request))
    const now = Date.now()
    job.timing = {
      platform: this.runtime.platform,
      arch: this.runtime.arch,
      activityAtMs: now,
      phases: [],
      ...(job.kind === 'training' ? {
        workload: {
          epochs: request.epochs,
          clips: request.clips.length,
          audioMs: request.clips.reduce((total, clip) => total + clip.durationMs, 0),
        },
      } : {}),
    }
    this.#observePhase(job, now)
    this.#state.jobs.unshift(job)
    this.#persist()
    let child
    try {
      if (!fs.existsSync(this.runner)) throw new Error('The trainer is missing from this installation.')
      const env = {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        // Workers and their children must keep the signed app resources read-only.
        PYTHONDONTWRITEBYTECODE: '1',
        HF_HUB_DISABLE_TELEMETRY: '1',
      }
      if (request.engine === 'kokoro' && !env.MAESTRO_KOKORO_SEED && this.kokoroSeed && fs.existsSync(this.kokoroSeed)) {
        env.MAESTRO_KOKORO_SEED = this.kokoroSeed
      }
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
        ? 'ForgeMaestro could not start uv. Install uv or use a build that includes it.'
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
        this.#observePhase(job, Date.now())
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
        if (job.kind === 'preparation') {
          if (active.result.prepared !== true) throw new Error('The runtime did not finish preparing the model.')
        } else if (job.kind === 'training') {
          const descriptor = active.result.model
          const project = this.#project(job.projectId)
          validateModel(project.engine, descriptor, workDir, this.dataDir, job.trainingMode)
          const model = { id: randomUUID(), projectId: project.id, engine: project.engine, name: project.name, labels: project.labels ?? [], createdAt: clock(), jobId: job.id, descriptor, ...(job.trainingMode ? { trainingMode: job.trainingMode } : {}) }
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
    const now = Date.now()
    const phase = job.timing?.phases.at(-1)
    if (phase) job.timing = { ...job.timing, phases: [...job.timing.phases.slice(0, -1), { ...phase, endedAtMs: now }] }
    Object.assign(job, {
      state,
      stage: state === 'succeeded' && job.kind === 'preparation'
        ? 'Model files are ready'
        : { succeeded: 'Complete', failed: 'Failed', cancelled: 'Cancelled' }[state],
      progress: state === 'succeeded' ? 1 : null,
      finishedAt: new Date(now).toISOString(),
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
    this.#enhancementStop.abort()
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
    await this.#enhancementTail
    if (this.#pendingPersist) this.#persist()
  }

  get hasActiveJob() {
    return this.#active !== null
  }
}

module.exports = { Studio, readWavDuration }
