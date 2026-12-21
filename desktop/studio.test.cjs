const { spawn } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Studio, readWavDuration } = require('./studio.cjs')

function wav(seconds = 1) {
  const sampleRate = 16000
  const bytes = Buffer.alloc(44 + sampleRate * seconds * 2)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(sampleRate, 24)
  bytes.writeUInt32LE(sampleRate * 2, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  return bytes
}

const active = new Set(['queued', 'running'])

async function waitForJob(studio, jobId, predicate = (job) => !active.has(job.state)) {
  for (let elapsed = 0; elapsed < 5000; elapsed += 20) {
    const job = studio.getState().jobs.find((entry) => entry.id === jobId)
    if (job && predicate(job)) return job
    await delay(20)
  }
  assert.fail(`Timed out waiting for job ${jobId}: ${JSON.stringify(studio.getState().jobs)}`)
}

const fixtureRuntime = { platform: process.platform, arch: process.platform === 'darwin' ? 'arm64' : process.arch }

function fixture(t, createChild, runtime = fixtureRuntime, overrides = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'maestro-test-'))
  const runner = path.join(directory, 'runner.py')
  fs.writeFileSync(runner, '')
  const requests = []
  const options = {
    directory,
    runner,
    resources: directory,
    runtime,
    launch(_uv, args, spawnOptions) {
      assert.equal(spawnOptions.env.PYTHONDONTWRITEBYTECODE, '1')
      const request = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'))
      const command = args.at(-3)
      requests.push({ command, request })
      const script = path.join(directory, `worker-${requests.length}.cjs`)
      fs.writeFileSync(script, createChild(command, request))
      return spawn(process.execPath, [script], spawnOptions)
    },
    ...overrides,
  }
  const studio = new Studio(options)
  t.after(async () => {
    await studio.close()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  return { studio, requests, options }
}

function save(studio, { id: projectId }, promptId, seconds = 1) {
  return studio.saveClip({ projectId, promptId, text: 'The first train leaves early.', style: 'neutral', wav: wav(seconds) })
}

test('rejects voice jobs for incompatible engines on Intel before setting up a runtime', (t) => {
  const { studio, requests } = fixture(t, () => '', { platform: 'darwin', arch: 'x64' })
  const project = studio.createProject({ name: 'Imported project', use: 'personal', engine: 'f5' })
  assert.throws(() => studio.startPreparation({ engine: 'gpt-sovits' }), /Choose Qwen3-TTS/)
  assert.throws(() => studio.startTraining({ projectId: project.id, epochs: 1 }), /Choose Qwen3-TTS/)
  assert.deepEqual(requests, [])
})

test('lists built-in Kokoro voices on an empty library and returns their speech through the MCP queue', async (t) => {
  const { studio, requests } = fixture(t, (command, request) => {
    if (command === 'prepare') return `console.log('{"type":"result","prepared":true}')`
    const audioPath = path.join(request.workDir, 'preview.wav')
    return [
      `require('node:fs').writeFileSync(${JSON.stringify(audioPath)}, Buffer.from(${JSON.stringify(wav().toString('base64'))}, 'base64'))`,
      `console.log(${JSON.stringify(JSON.stringify({ type: 'result', audioPath }))})`,
    ].join('\n')
  }, { platform: 'darwin', arch: 'x64' })

  const voices = studio.listMcpVoices()
  assert.deepEqual(voices.map(({ id }) => id), [
    'kokoro-af_sarah', 'kokoro-af_heart', 'kokoro-am_michael',
    'kokoro-am_adam', 'kokoro-bf_emma', 'kokoro-bm_george',
  ])
  assert.deepEqual(voices[0], {
    id: 'kokoro-af_sarah', name: 'Kokoro Sarah', engine: 'kokoro',
    use: 'commercial', languages: ['English'], styles: [], effects: [],
  })

  const prepare = studio.startPreparation({ engine: 'kokoro' })
  assert.equal(requests[0].request.engine, 'kokoro')
  assert.equal((await waitForJob(studio, prepare.id)).state, 'succeeded')

  const modelId = 'kokoro-bf_emma'
  const source = { source: 'mcp' }
  assert.throws(() => studio.startSynthesis({ modelId, text: 'Bonsoir', language: 'French' }, source), /language supported/)
  const narration = { speed: 1.15, pauseMs: 180 }
  const job = studio.startSynthesis({ modelId, text: 'Work [review] is ready.', narration }, source)
  const { command, request } = requests[1]
  assert.equal(command, 'synthesize')
  assert.equal(request.engine, 'kokoro')
  assert.equal(request.language, 'English')
  assert.deepEqual(request.model, { voice: 'bf_emma' })
  assert.equal(request.text, 'Work [review] is ready.')
  assert.deepEqual(request.narration, narration)

  assert.equal((await waitForJob(studio, job.id)).state, 'succeeded')
  assert.equal(studio.getMcpSpeech(job.id).state, 'succeeded')
  assert.equal(readWavDuration(fs.readFileSync(studio.getMcpSpeech(job.id).audioPath)), 1000)
  assert.deepEqual(studio.getState().models, [])
})

test('recording examples require preparation, reuse local audio by text, and never create training takes', async (t) => {
  const { studio, requests, options } = fixture(t, (command, request) => {
    if (command === 'prepare') return `console.log('{"type":"result","prepared":true}')`
    const audioPath = path.join(request.workDir, 'preview.wav')
    return [
      `require('node:fs').writeFileSync(${JSON.stringify(audioPath)}, Buffer.from(${JSON.stringify(wav().toString('base64'))}, 'base64'))`,
      `console.log(${JSON.stringify(JSON.stringify({ type: 'result', audioPath }))})`,
    ].join('\n')
  })
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'qwen' })
  const text = 'I can finally show you what we built!'
  assert.throws(() => studio.startRecordingExample({ text }), /Prepare Kokoro/)
  assert.equal(requests.length, 0)
  const preparation = studio.startPreparation({ engine: 'kokoro' })
  assert.equal((await waitForJob(studio, preparation.id)).state, 'succeeded')
  assert.throws(() => studio.startRecordingExample({ text: '' }), /recording script/)
  const first = studio.startRecordingExample({ text })
  assert.equal(studio.startRecordingExample({ text }).id, first.id)
  assert.equal((await waitForJob(studio, first.id)).state, 'succeeded')
  assert.equal(requests[1].command, 'synthesize')
  assert.equal(requests[1].request.text, text)
  assert.deepEqual(requests[1].request.model, { voice: 'af_heart' })
  assert.equal(readWavDuration(Buffer.from(studio.getAudio({ jobId: first.id }))), 1000)
  assert.throws(() => studio.getMcpSpeech(first.id), /MCP generation/)
  assert.equal(studio.startRecordingExample({ text }).id, first.id)
  assert.equal(requests.length, 2)
  const revised = studio.startRecordingExample({ text: text + ' Really!' })
  assert.notEqual(revised.id, first.id)
  assert.equal((await waitForJob(studio, revised.id)).state, 'succeeded')
  assert.deepEqual(studio.getState().projects[0].clips, [])
  assert.throws(() => studio.startTraining({ projectId: project.id, epochs: 1 }), /Record a take/)

  await studio.close()
  const reopened = new Studio(options)
  t.after(() => reopened.close())
  assert.equal(reopened.startRecordingExample({ text }).id, first.id)
  fs.rmSync(reopened.audioFile({ jobId: first.id }))
  const replacement = reopened.startRecordingExample({ text })
  assert.notEqual(replacement.id, first.id)
  assert.equal((await waitForJob(reopened, replacement.id)).state, 'succeeded')
})

test('validates catalog purpose and saves a PCM take with measured duration', (t) => {
  const { studio } = fixture(t, () => '')
  assert.throws(() => studio.createProject({ name: 'Private', use: 'commercial', engine: 'f5' }), /personal use/)
  const project = studio.createProject({ name: 'Private', use: 'personal', engine: 'f5' })
  assert.throws(() => save(studio, project, '../unsafe'), /identifier/)
  assert.throws(() => readWavDuration(Buffer.from('RIFF')), /PCM WAV/)
  const first = save(studio, project, 'N001')
  assert.equal(first.durationMs, 1000)
  const second = save(studio, project, 'N001', 2)
  assert.equal(second.durationMs, 2000)
  assert.equal(studio.getState().projects[0].clips.length, 1)
  assert.deepEqual(Buffer.from(studio.getClip({ projectId: project.id, promptId: 'N001' })), wav(2))
})

function enhancedWav(bytes) {
  const enhanced = Buffer.from(bytes)
  enhanced.writeInt16LE(10_000, 44)
  return enhanced
}

test('automatically enhances saved takes, compares versions and persists the selected training recording', async (t) => {
  let finish
  const gate = new Promise(resolve => { finish = resolve })
  const { studio, options, requests } = fixture(t, (_command, request) => {
    return `console.log(JSON.stringify({ type: 'result', model: { checkpoint: ${JSON.stringify(request.workDir + '/recordings')} } }))`
  }, fixtureRuntime, {
    enhanceRecording: async ({ wav: source, root, resources, signal }) => {
      assert.ok(path.isAbsolute(root))
      assert.equal(resources, path.dirname(root))
      assert.equal(signal.aborted, false)
      await gate
      return enhancedWav(source)
    },
  })
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'qwen' })
  const clip = save(studio, project, 'N001')
  const input = { projectId: project.id, promptId: clip.id }
  assert.equal(clip.enhancement, 'pending')
  assert.deepEqual(Buffer.from(studio.getClip(input)), wav())
  assert.throws(() => studio.getClip({ ...input, variant: 'enhanced' }), /has not finished/)
  assert.throws(() => studio.getClip({ ...input, variant: '../outside' }), /available recording version/)
  assert.throws(() => studio.startTraining({ projectId: project.id, epochs: 1 }), /Wait for background noise removal/)
  const pending = studio.enhanceClip(input)
  assert.equal(studio.enhanceClip(input), pending)
  finish()
  const ready = await pending
  assert.equal(ready.enhancement, 'ready')
  assert.equal(ready.audioVariant, 'enhanced')
  assert.equal(ready.recordingId, clip.recordingId)
  assert.deepEqual(Buffer.from(studio.getClip({ ...input, variant: 'original' })), wav())
  assert.deepEqual(Buffer.from(studio.getClip({ ...input, variant: 'enhanced' })), enhancedWav(wav()))
  assert.deepEqual(Buffer.from(studio.getClip(input)), enhancedWav(wav()))

  const training = studio.startTraining({ projectId: project.id, epochs: 1 })
  const snapshot = requests[0].request.clips[0].path
  assert.deepEqual(fs.readFileSync(snapshot), enhancedWav(wav()))
  assert.equal(studio.selectClipVariant({ ...input, variant: 'original' }).audioVariant, 'original')
  assert.deepEqual(Buffer.from(studio.getClip(input)), wav())
  assert.deepEqual(fs.readFileSync(snapshot), enhancedWav(wav()))
  assert.equal((await waitForJob(studio, training.id)).state, 'succeeded')
  const reopened = new Studio(options)
  t.after(() => reopened.close())
  assert.equal(reopened.getState().projects[0].clips[0].audioVariant, 'original')
  assert.deepEqual(Buffer.from(reopened.getClip(input)), wav())
  assert.deepEqual(Buffer.from(reopened.getClip({ ...input, variant: 'enhanced' })), enhancedWav(wav()))
})

test('keeps the original after enhancement failure or invalid output and permits retry', async (t) => {
  let attempts = 0
  const { studio } = fixture(t, () => '', fixtureRuntime, {
    enhanceRecording: async ({ wav: source }) => {
      attempts++
      if (attempts === 1) throw new Error('Unavailable')
      if (attempts === 2) return wav(2)
      if (attempts === 3) {
        const wrongRate = wav(2)
        wrongRate.writeUInt32LE(32_000, 24)
        wrongRate.writeUInt32LE(64_000, 28)
        return wrongRate
      }
      if (attempts === 4) {
        const wrongChannels = wav(2)
        wrongChannels.writeUInt16LE(2, 22)
        wrongChannels.writeUInt32LE(64_000, 28)
        wrongChannels.writeUInt16LE(4, 32)
        return wrongChannels
      }
      return enhancedWav(source)
    },
  })
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'qwen' })
  const clip = save(studio, project, 'N001')
  const input = { projectId: project.id, promptId: clip.id }
  assert.equal((await studio.enhanceClip(input)).enhancement, 'failed')
  assert.equal(studio.getState().projects[0].clips[0].audioVariant, 'original')
  assert.deepEqual(Buffer.from(studio.getClip(input)), wav())
  assert.throws(() => studio.selectClipVariant({ ...input, variant: 'enhanced' }), /has not finished/)
  for (let attempt = 2; attempt <= 4; attempt++) {
    assert.equal((await studio.enhanceClip(input)).enhancement, 'failed')
    assert.deepEqual(Buffer.from(studio.getClip(input)), wav())
  }
  assert.equal((await studio.enhanceClip(input)).enhancement, 'ready')
  assert.equal(attempts, 5)
  assert.deepEqual(Buffer.from(studio.getClip(input)), enhancedWav(wav()))
  assert.deepEqual(Buffer.from(studio.getClip({ ...input, variant: 'original' })), wav())
})

test('preserves original audio and falls back when enhanced metadata cannot be committed', async (t) => {
  let finish
  const gate = new Promise(resolve => { finish = resolve })
  const { studio, options } = fixture(t, () => '', fixtureRuntime, {
    enhanceRecording: async ({ wav: source }) => { await gate; return enhancedWav(source) },
  })
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'qwen' })
  const clip = save(studio, project, 'N001')
  const input = { projectId: project.id, promptId: clip.id }
  const pending = studio.enhanceClip(input)
  // Replacing the state file with a directory forces the atomic metadata rename to fail.
  const file = path.join(options.directory, 'studio.json')
  const backup = file + '.backup'
  fs.renameSync(file, backup)
  fs.mkdirSync(file)
  try {
    finish()
    await assert.rejects(pending)
    assert.equal(studio.getState().projects[0].clips[0].enhancement, 'failed')
    assert.deepEqual(Buffer.from(studio.getClip(input)), wav())
  } finally {
    fs.rmdirSync(file)
    fs.renameSync(backup, file)
  }
  const reopened = new Studio(options)
  t.after(() => reopened.close())
  assert.equal(reopened.getState().projects[0].clips[0].enhancement, 'failed')
  assert.deepEqual(Buffer.from(reopened.getClip(input)), wav())
})

test('an explicitly selected original stays selected when its enhancement finishes', async (t) => {
  const { studio } = fixture(t, () => '', fixtureRuntime, {
    enhanceRecording: async ({ wav: source }) => enhancedWav(source),
  })
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'qwen' })
  const clip = save(studio, project, 'N001')
  const input = { projectId: project.id, promptId: clip.id }
  studio.selectClipVariant({ ...input, variant: 'original' })
  const ready = await studio.enhanceClip(input)
  assert.equal(ready.enhancement, 'ready')
  assert.equal(ready.audioVariant, 'original')
  assert.deepEqual(Buffer.from(studio.getClip(input)), wav())
  assert.deepEqual(Buffer.from(studio.getClip({ ...input, variant: 'enhanced' })), enhancedWav(wav()))
})

test('ignores an obsolete enhancement when a take is replaced', async (t) => {
  let finish, started
  const gate = new Promise(resolve => { finish = resolve })
  const enhancing = new Promise(resolve => { started = resolve })
  let attempts = 0
  const { studio } = fixture(t, () => '', fixtureRuntime, {
    enhanceRecording: async ({ wav: source }) => {
      if (++attempts === 1) {
        started()
        await gate
      }
      return enhancedWav(source)
    },
  })
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'qwen' })
  const first = save(studio, project, 'N001')
  const input = { projectId: project.id, promptId: first.id }
  const oldPath = studio.clipPath(input)
  await enhancing
  const second = save(studio, project, 'N001', 2)
  assert.notEqual(second.recordingId, first.recordingId)
  assert.equal(fs.existsSync(oldPath), false)
  assert.deepEqual(Buffer.from(studio.getClip(input)), wav(2))
  const replacement = studio.enhanceClip(input)
  finish()
  const ready = await replacement
  assert.equal(ready.recordingId, second.recordingId)
  assert.equal(ready.enhancement, 'ready')
  assert.deepEqual(Buffer.from(studio.getClip(input)), enhancedWav(wav(2)))
  assert.deepEqual(Buffer.from(studio.getClip({ ...input, variant: 'original' })), wav(2))
})

test('previously saved recordings can be enhanced and interrupted enhancement falls back to the original', async (t) => {
  const { studio, options } = fixture(t, () => '')
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'qwen' })
  const clip = save(studio, project, 'N001')
  const input = { projectId: project.id, promptId: clip.id }
  const file = studio.clipPath(input)
  fs.renameSync(file, path.join(path.dirname(file), `${clip.id}.wav`))
  const stateFile = path.join(options.directory, 'studio.json')
  const oldState = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  delete oldState.projects[0].clips[0].recordingId
  oldState.projects[0].clips[0].enhancement = 'pending'
  fs.writeFileSync(stateFile, JSON.stringify(oldState))
  const reopened = new Studio({ ...options, enhanceRecording: async ({ wav: source }) => enhancedWav(source) })
  t.after(() => reopened.close())
  assert.equal(reopened.getState().projects[0].clips[0].enhancement, 'failed')
  assert.deepEqual(Buffer.from(reopened.getClip(input)), wav())
  const ready = await reopened.enhanceClip(input)
  assert.equal(ready.enhancement, 'ready')
  assert.deepEqual(Buffer.from(reopened.getClip(input)), enhancedWav(wav()))
  assert.deepEqual(Buffer.from(reopened.getClip({ ...input, variant: 'original' })), wav())
})

test('changes a project recording level without replacing its saved takes', (t) => {
  const { studio, options } = fixture(t, () => '')
  const project = studio.createProject({ name: 'Test voice', use: 'personal', engine: 'qwen' })
  const clip = save(studio, project, 'N001')

  assert.equal(project.recordingLevel, undefined)
  for (const level of ['quick', 'quality', 'balanced', 'professional']) {
    const updated = studio.setRecordingLevel({ projectId: project.id, level })
    assert.equal(updated.recordingLevel, level)
    assert.deepEqual(updated.clips, [clip])
  }
  assert.throws(() => studio.setRecordingLevel({ projectId: project.id, level: 'maximum' }), /valid recording level/)
  assert.throws(() => studio.setRecordingLevel({ projectId: 'missing-project', level: 'quick' }), /could not be found/)
  const reopened = new Studio(options)
  assert.deepEqual(reopened.getState().projects[0], { ...project, clips: [clip], recordingLevel: 'professional' })
  assert.deepEqual(Buffer.from(reopened.getClip({ projectId: project.id, promptId: clip.id })), wav())
})

test('snapshots training takes and exposes a trained model and its playable preview', async (t) => {
  const { studio, requests, options } = fixture(t, (command, request) => {
    const send = (value) => `console.log(${JSON.stringify(JSON.stringify(value))})`
    if (command === 'train') {
      return [
        send({ type: 'progress', stage: 'Training local voice', progress: 0.5 }),
        `console.error('Worker ready')`,
        `require('node:fs').mkdirSync(${JSON.stringify(path.join(request.workDir, 'test'))})`,
        send({ type: 'result', model: { checkpoint: path.join(request.workDir, 'test') } }),
      ].join('\n')
    }
    const result = path.join(request.workDir, 'preview.wav')
    return [
      `require('node:fs').writeFileSync(${JSON.stringify(result)}, Buffer.from(${JSON.stringify(wav().toString('base64'))}, 'base64'))`,
      send({ type: 'result', audioPath: result }),
    ].join('\n')
  })
  const project = studio.createProject({ name: 'Test voice', use: 'personal', engine: 'qwen' })
  save(studio, project, 'R001')
  save(studio, project, 'N001')
  save(studio, project, 'T001')

  const queued = studio.startTraining({ projectId: project.id, epochs: 2 })
  const { request } = requests[0]
  assert.deepEqual(request.clips.map(({ id }) => id), ['R001', 'N001'])
  const snapshottedTake = request.clips.find(({ id }) => id === 'N001')
  save(studio, project, 'N001', 2)
  assert.equal(readWavDuration(fs.readFileSync(snapshottedTake.path)), 1000)
  assert.throws(() => studio.startTraining({ projectId: project.id, epochs: 2 }), /current job/)

  const completed = await waitForJob(studio, queued.id)
  assert.equal(completed.state, 'succeeded', completed.error)
  assert.equal(completed.progress, 1)
  assert.deepEqual(completed.logs, ['Worker ready'])

  const [model] = studio.getState().models
  assert.equal(model.id, completed.modelId)
  assert.equal(model.descriptor, undefined)
  for (const [narration, error] of [
    [{ speed: 0.5 }, /narration speed/],
    [{ energy: 0.5 }, /energy level/],
    [{ pauseMs: 1001 }, /sentence pauses/],
    [{ speed: '1.2' }, /narration speed/],
    [{ intensity: 1 }, /valid narration settings/],
  ]) {
    assert.throws(() => studio.startSynthesis({ modelId: model.id, text: 'Preview', narration }), error)
  }
  assert.equal(requests.length, 1)
  const narration = { speed: 1.15, energy: 2, pauseMs: 400 }
  const synthesis = studio.startSynthesis({
    modelId: model.id, text: 'The train arrives soon.', style: 'reassuring', narration,
  })
  const synthesized = await waitForJob(studio, synthesis.id)
  assert.equal(synthesized.state, 'succeeded', synthesized.error)
  assert.deepEqual(requests[1].request.model, { checkpoint: path.join(request.workDir, 'test') })
  assert.equal(requests[1].request.style, 'reassuring')
  assert.deepEqual(requests[1].request.narration, narration)
  assert.deepEqual(Buffer.from(studio.getAudio({ jobId: synthesis.id })), wav())

  const scripted = studio.startSynthesis({
    modelId: model.id, text: 'First line. [pause] Next line.', narration: { pauseMs: 400 },
  })
  const scriptedRequest = requests.at(-1)
  assert.equal(scriptedRequest.command, 'compose')
  assert.deepEqual(scriptedRequest.request.parts.map(({ kind, narration }) => ({ kind, narration })), [
    { kind: 'speech', narration: { pauseMs: 400 } },
    { kind: 'pause', narration: undefined },
    { kind: 'speech', narration: { pauseMs: 400 } },
  ])
  const scriptedResult = await waitForJob(studio, scripted.id)
  assert.equal(scriptedResult.state, 'succeeded', scriptedResult.error)
  assert.equal(scriptedResult.dialogue, undefined)
  const reopened = new Studio(options)
  assert.deepEqual(reopened.getState(), studio.getState())
})

test('rejects a runner preview outside its job directory', async (t) => {
  const { studio, options } = fixture(t, (command, request) => {
    if (command === 'train') return `console.log(JSON.stringify({ type: 'result', model: { checkpoint: ${JSON.stringify(request.workDir + '/recordings')} } }))`
    return `console.log(JSON.stringify({ type: 'result', audioPath: ${JSON.stringify(options.runner)} }))`
  })
  const project = studio.createProject({ name: 'Test voice', use: 'personal', engine: 'qwen' })
  save(studio, project, 'N001')
  const training = await waitForJob(studio, studio.startTraining({ projectId: project.id, epochs: 1 }).id)
  const synthesis = studio.startSynthesis({ modelId: training.modelId, text: 'Preview' })
  const failed = await waitForJob(studio, synthesis.id)
  assert.equal(failed.state, 'failed')
  assert.match(failed.error, /outside its job folder/)
})

test('recovers interrupted jobs and cancels running child processes', async (t) => {
  const { studio, options } = fixture(t, () => 'setInterval(() => {}, 1000)')
  const project = studio.createProject({ name: 'Test voice', use: 'personal', engine: 'qwen' })
  save(studio, project, 'N001')
  const queued = studio.startTraining({ projectId: project.id, epochs: 2 })
  await waitForJob(studio, queued.id, (job) => job.state === 'running')
  const recovered = new Studio(options)
  assert.equal(recovered.getState().jobs[0].stage, 'Interrupted')
  assert.equal(recovered.getState().jobs[0].state, 'failed')
  studio.cancelJob({ jobId: queued.id })
  await studio.close()
  assert.equal(studio.hasActiveJob, false)
  assert.equal(studio.getState().jobs[0].state, 'cancelled')
})

test('saves voice profiles and snapshots ordered cues across two speakers', async (t) => {
  const { studio, requests, options } = fixture(t, (command, request) => {
    const send = (value) => 'console.log(' + JSON.stringify(JSON.stringify(value)) + ')'
    if (command === 'train') {
      if (request.engine === 'f5') {
        const checkpoint = path.join(request.workDir, 'test.safetensors')
        const vocabulary = path.join(request.workDir, 'vocab.txt')
        return [
          'const fs = require("node:fs")',
          'fs.writeFileSync(' + JSON.stringify(checkpoint) + ', "model")',
          'fs.writeFileSync(' + JSON.stringify(vocabulary) + ', "vocabulary")',
          send({ type: 'result', model: { checkpoint, vocabulary } }),
        ].join('\n')
      }
      const checkpoint = path.join(request.workDir, 'recordings')
      return send({ type: 'result', model: {
        checkpoint,
        references: { whisper: { path: request.clips[0].path } },
      } })
    }
    const preview = path.join(request.workDir, 'preview.wav')
    return [
      'require("node:fs").writeFileSync(' + JSON.stringify(preview) + ', Buffer.from(' + JSON.stringify(wav().toString('base64')) + ', "base64"))',
      send({ type: 'result', audioPath: preview }),
    ].join('\n')
  })

  async function trainVoice(name, labels = [], engine = 'qwen') {
    const project = studio.createProject({ name, labels, use: engine === 'f5' ? 'personal' : 'commercial', engine })
    save(studio, project, 'N001')
    const job = await waitForJob(studio, studio.startTraining({ projectId: project.id, epochs: 1 }).id)
    assert.equal(job.state, 'succeeded', job.error)
    return job.modelId
  }

  const first = await trainVoice('First', [{ label: 'Language', value: 'Spanish' }])
  const second = await trainVoice('Second', [], 'f5')
  const delivery = { modelId: second, name: 'Dark narrator', transcript: 'The ferry is here.', wav: wav(4) }
  assert.throws(() => studio.saveVoiceDelivery({ ...delivery, modelId: first }), /do not use delivery/)
  assert.throws(() => studio.saveVoiceDelivery({ ...delivery, wav: wav(1) }), /3 to 10 seconds/)
  assert.deepEqual(studio.saveVoiceDelivery(delivery), { name: 'dark narrator', durationMs: 4000 })
  assert.deepEqual(studio.getState().models.find(({ id }) => id === first).labels, [{ label: 'Language', value: 'Spanish' }])
  studio.saveVoiceProfile({ modelId: first, name: 'Narrator', labels: [{ label: 'Tone', value: 'Calm' }] })
  assert.throws(() => studio.saveVoiceProfile({
    modelId: first, name: 'Duplicate', labels: [{ label: 'Tone', value: 'One' }, { label: 'tone', value: 'Two' }],
  }), /different name/)
  assert.throws(() => studio.startSynthesis({ modelId: first, text: 'Hola', language: 'Klingon' }), /language supported/)
  assert.throws(() => studio.startSynthesis({ modelId: first, text: 'Hello [laughs]' }), /Import a laugh WAV for Narrator/)
  assert.throws(() => studio.startSynthesis({ modelId: first, text: '[unknown] Hello' }), /no saved delivery/)
  studio.saveVoiceEffect({ modelId: first, effect: 'laughs', wav: wav(1) })
  assert.deepEqual(Buffer.from(studio.getVoiceEffect({ modelId: first, effect: 'laughs' })), wav(1))

  assert.throws(() => studio.startDialogue({
    turns: [{ modelId: first, text: 'Hello.', narration: { pauseMs: -1 } }],
  }), /sentence pauses/)
  const composing = studio.startDialogue({ turns: [
    {
      modelId: first,
      language: 'spanish',
      text: '[whisper] Buenas noches. [pause] [laughs] [default] ¿Qué tal?',
      narration: { speed: 1.15, energy: 1, pauseMs: 250 },
    },
    { modelId: second, text: '[dark narrator] Good evening.', narration: { speed: 1, energy: 0 } },
  ] })
  const { command, request } = requests.at(-1)
  assert.strictEqual(command, 'compose')
  assert.deepEqual(request.parts.map(({ kind }) => kind), ['speech', 'pause', 'effect', 'speech', 'speech'])
  assert.equal(request.parts[0].style, 'whisper')
  assert.equal(request.parts[0].language, 'Spanish')
  assert.equal(request.parts[3].style, undefined)
  assert.equal(request.parts[4].language, 'English')
  assert.equal(request.parts[4].style, 'dark narrator')
  assert.deepEqual(request.parts[0].narration, { speed: 1.15, energy: 1, pauseMs: 250 })
  assert.deepEqual(request.parts[3].narration, request.parts[0].narration)
  assert.equal(request.parts[1].narration, undefined)
  assert.equal(request.parts[2].narration, undefined)
  assert.equal(request.parts[4].narration, undefined)
  assert.deepEqual(fs.readFileSync(request.parts[4].model.references['dark narrator'].path), wav(4))
  assert.notEqual(request.parts[4].model.checkpoint, request.parts[0].model.checkpoint)
  studio.saveVoiceEffect({ modelId: first, effect: 'laughs', wav: wav(2) })
  assert.deepEqual(fs.readFileSync(request.parts[2].audioPath), wav(1))

  const complete = await waitForJob(studio, composing.id)
  assert.equal(complete.state, 'succeeded', complete.error)
  assert.equal(complete.dialogue, true)
  assert.deepEqual(Buffer.from(studio.getAudio({ jobId: complete.id })), wav())
  const reopened = new Studio(options)
  assert.deepEqual(reopened.getState(), studio.getState())
})

test('prepares model files as a background job without a project or recording', async (t) => {
  const { studio, requests, options } = fixture(t, () => [
    'console.log(JSON.stringify({ type: "progress", stage: "Preparing runtime", progress: 0.25 }))',
    'console.log(JSON.stringify({ type: "progress", stage: "Downloading test weights" }))',
    'console.log("Fetching 5 files:  40%|abc| 2/5 [00:04<?, ?it/s]")',
    'setTimeout(() => console.log(JSON.stringify({ type: "result", prepared: true })), 30)',
  ].join('\n'))
  assert.throws(() => studio.startPreparation({ engine: 'unknown' }), /valid model/)
  const started = studio.startPreparation({ engine: 'qwen' })
  assert.throws(() => studio.startPreparation({ engine: 'qwen' }), /current job/)
  const { command, request } = requests[0]
  assert.equal(command, 'prepare')
  assert.equal(request.engine, 'qwen')
  assert.equal(request.dataDir, studio.dataDir)
  assert.equal(request.clips, undefined)
  assert.equal(started.projectId, undefined)
  const completed = await waitForJob(studio, started.id)
  assert.equal(completed.state, 'succeeded', completed.error)
  assert.equal(completed.stage, 'Model files are ready')
  assert.equal(completed.engine, 'qwen')
  assert.deepEqual(completed.timing.phases.map(({ kind }) => kind), ['setup', 'setup', 'download'])
  assert.deepEqual(completed.timing.files, { done: 2, total: 5 })
  assert.ok(completed.timing.phases.every(({ beganAtMs, endedAtMs }) => endedAtMs >= beganAtMs))
  assert.deepEqual(studio.getState().models, [])
  assert.deepEqual(studio.getState().projects, [])
  assert.deepEqual(new Studio(options).getState().jobs, studio.getState().jobs)
})

test('creates VoxCPM2 clones and LoRA voices, and carries instructions through direct and composed generation', async (t) => {
  const { studio, requests, options } = fixture(t, (command, request) => {
    const send = (value) => 'console.log(' + JSON.stringify(JSON.stringify(value)) + ')'
    if (command === 'train') {
      const adapter = path.join(request.workDir, 'adapter')
      const model = {
        trainingMode: request.trainingMode,
        references: { neutral: { path: request.clips[0].path, text: request.clips[0].text } },
        ...(request.trainingMode === 'finetune' ? { adapter } : {}),
      }
      return [
        'const fs = require("node:fs")',
        ...(request.trainingMode === 'finetune' ? [
          'fs.mkdirSync(' + JSON.stringify(adapter) + ')',
          'fs.writeFileSync(' + JSON.stringify(path.join(adapter, 'lora_weights.safetensors')) + ', "adapter")',
          'fs.writeFileSync(' + JSON.stringify(path.join(adapter, 'lora_config.json')) + ', "{}")',
        ] : []),
        send({ type: 'result', model }),
      ].join('\n')
    }
    const preview = path.join(request.workDir, 'preview.wav')
    return [
      'require("node:fs").writeFileSync(' + JSON.stringify(preview) + ', Buffer.from(' + JSON.stringify(wav().toString('base64')) + ', "base64"))',
      send({ type: 'result', audioPath: preview }),
    ].join('\n')
  }, { platform: 'linux', arch: 'x64' }, { enhanceRecording: async ({ wav: source }) => enhancedWav(source) })

  const project = studio.createProject({ name: 'Launch narrator', use: 'commercial', engine: 'voxcpm2' })
  assert.throws(() => save(studio, project, 'N001', 31), /30 seconds/)
  save(studio, project, 'T001', 2)
  assert.throws(() => studio.startTraining({ projectId: project.id }), /held-out listening test/)
  save(studio, project, 'N001', 4)
  const input = { projectId: project.id, promptId: 'N001' }
  await studio.enhanceClip(input)
  assert.throws(() => studio.startTraining({ projectId: project.id, trainingMode: 'invalid' }), /valid VoxCPM2/)

  const cloned = await waitForJob(studio, studio.startTraining({ projectId: project.id }).id)
  assert.equal(cloned.state, 'succeeded', cloned.error)
  assert.equal(cloned.trainingMode, 'clone')
  const cloneRequest = requests[0].request
  assert.equal(cloneRequest.trainingMode, 'clone')
  assert.equal(cloneRequest.epochs, 1)
  assert.deepEqual(cloneRequest.clips.map(({ id }) => id), ['N001'])
  assert.deepEqual(fs.readFileSync(cloneRequest.clips[0].path), enhancedWav(wav(4)))
  assert.equal(studio.modelDirectory({ modelId: cloned.modelId }), fs.realpathSync(cloneRequest.workDir))
  const voice = studio.getState().models.find(({ id }) => id === cloned.modelId)
  assert.equal(voice.trainingMode, 'clone')
  assert.equal(voice.descriptor, undefined)
  assert.deepEqual(studio.listMcpVoices().find(({ id }) => id === cloned.modelId).languages, ['Auto', 'English'])

  studio.selectClipVariant({ ...input, variant: 'original' })
  const tuned = await waitForJob(studio, studio.startTraining({ projectId: project.id, epochs: 2, trainingMode: 'finetune' }).id)
  assert.equal(tuned.state, 'succeeded', tuned.error)
  assert.equal(tuned.trainingMode, 'finetune')
  assert.equal(requests[1].request.trainingMode, 'finetune')
  assert.equal(requests[1].request.epochs, 2)
  assert.deepEqual(fs.readFileSync(requests[1].request.clips[0].path), wav(4))
  assert.deepEqual(fs.readFileSync(cloneRequest.clips[0].path), enhancedWav(wav(4)))

  for (const instruction of ['', 'x'.repeat(501), 12]) {
    assert.throws(() => studio.startSynthesis({ modelId: cloned.modelId, text: 'Hello', instruction }), /emotion instruction/)
  }
  assert.equal(requests.length, 2)

  const instruction = 'Sound excited and confident, with a little suspense.'
  const direct = studio.startSynthesis({ modelId: tuned.modelId, text: 'This is our launch.', style: 'neutral', instruction })
  assert.equal(requests[2].request.instruction, instruction)
  assert.equal(requests[2].request.language, 'Auto')
  assert.equal(requests[2].request.model.trainingMode, 'finetune')
  assert.ok(requests[2].request.model.adapter)
  assert.equal((await waitForJob(studio, direct.id)).state, 'succeeded')

  const scripted = studio.startDialogue({ turns: [
    { modelId: cloned.modelId, text: 'The news is here. [pause] We are live!', instruction },
    { modelId: tuned.modelId, text: 'And this is just the beginning.', instruction: 'Quiet and suspenseful' },
  ] })
  assert.equal(requests[3].command, 'compose')
  assert.deepEqual(requests[3].request.parts.map(({ kind, instruction }) => ({ kind, instruction })), [
    { kind: 'speech', instruction }, { kind: 'pause', instruction: undefined },
    { kind: 'speech', instruction }, { kind: 'speech', instruction: 'Quiet and suspenseful' },
  ])
  assert.equal((await waitForJob(studio, scripted.id)).state, 'succeeded')
  const reopened = new Studio(options)
  t.after(() => reopened.close())
  assert.deepEqual(reopened.getState().models, studio.getState().models)
  assert.throws(() => reopened.startSynthesis({ modelId: 'kokoro-af_heart', text: 'Hello', instruction }, { source: 'mcp' }), /only available for VoxCPM2/)
})

test('rejects a VoxCPM2 result without its requested adapter or reference', async (t) => {
  const { studio } = fixture(t, (_command, request) => {
    const model = request.trainingMode === 'finetune'
      ? { trainingMode: 'finetune', references: { neutral: { path: request.clips[0].path, text: request.clips[0].text } } }
      : { trainingMode: 'clone', references: {} }
    return 'console.log(' + JSON.stringify(JSON.stringify({ type: 'result', model })) + ')'
  }, { platform: 'linux', arch: 'x64' })
  const project = studio.createProject({ name: 'Voice', use: 'personal', engine: 'voxcpm2' })
  save(studio, project, 'N001', 3)
  const clone = await waitForJob(studio, studio.startTraining({ projectId: project.id }).id)
  assert.equal(clone.state, 'failed')
  assert.match(clone.error, /saved references/)
  const tuned = await waitForJob(studio, studio.startTraining({ projectId: project.id, epochs: 1, trainingMode: 'finetune' }).id)
  assert.equal(tuned.state, 'failed')
  assert.match(tuned.error, /adapter/)
  assert.deepEqual(studio.getState().models, [])
})
