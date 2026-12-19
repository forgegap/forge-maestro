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

function fixture(t, createChild) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'maestro-test-'))
  const runner = path.join(directory, 'runner.py')
  fs.writeFileSync(runner, '')
  const requests = []
  const options = {
    directory,
    runner,
    resources: directory,
    runtime: { platform: process.platform, arch: process.arch },
    launch(_uv, args, spawnOptions) {
      const request = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'))
      const command = args.at(-3)
      requests.push({ command, request })
      const script = path.join(directory, `worker-${requests.length}.cjs`)
      fs.writeFileSync(script, createChild(command, request))
      return spawn(process.execPath, [script], spawnOptions)
    },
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
  const synthesis = studio.startSynthesis({ modelId: model.id, text: 'The train arrives soon.', style: 'reassuring' })
  const synthesized = await waitForJob(studio, synthesis.id)
  assert.equal(synthesized.state, 'succeeded', synthesized.error)
  assert.deepEqual(requests[1].request.model, { checkpoint: path.join(request.workDir, 'test') })
  assert.equal(requests[1].request.style, 'reassuring')
  assert.deepEqual(Buffer.from(studio.getAudio({ jobId: synthesis.id })), wav())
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
