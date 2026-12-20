const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { test } = require('node:test')
const { McpBridge } = require('./mcp-bridge.cjs')
const { Studio } = require('./studio.cjs')

function scratch() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'maestro-mcp-'))
}

function requestFor(bridge) {
  const { port, token } = JSON.parse(fs.readFileSync(bridge.endpointFile, 'utf8'))
  return (method, params = {}, headers = {}) => fetch(`http://127.0.0.1:${port}/rpc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers },
    body: JSON.stringify({ method, params }),
  })
}

async function result(request, method, params) {
  const response = await request(method, params)
  const data = await response.json()
  assert.equal(response.status, 200, data.error)
  return data.result
}

async function until(done) {
  for (let count = 0; count < 240; count++) {
    const value = await done()
    if (value) return value
    await delay(25)
  }
  assert.fail('Timed out waiting for the local audio job.')
}

test('local MCP is opt-in, authenticates each request and rotates credentials on restart', async (t) => {
  const userData = scratch()
  let calls = 0
  const studio = { listMcpVoices: () => { calls++; return [] } }
  const bridges = []
  t.after(async () => {
    try {
      for (const bridge of bridges.reverse()) await bridge.close()
    } finally {
      fs.rmSync(userData, { recursive: true, force: true })
    }
  })
  const init = () => {
    const bridge = new McpBridge({ userData, studio })
    bridges.push(bridge)
    return bridge
  }

  const first = init()
  await first.restore()
  assert.deepEqual(first.status(), { enabled: false })
  assert.equal(fs.existsSync(first.endpointFile), false)
  assert.throws(() => first.setEnabled('true'), /Choose whether/)
  await first.setEnabled(true)
  const endpoint = JSON.parse(fs.readFileSync(first.endpointFile, 'utf8'))
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(first.endpointFile).mode & 0o777, 0o600)
    assert.equal(fs.statSync(first.directory).mode & 0o777, 0o700)
  }
  const request = requestFor(first)
  assert.equal((await request('list_voices', {}, { Authorization: 'Bearer wrong' })).status, 403)
  assert.equal((await request('list_voices', {}, { Origin: 'https://other.example' })).status, 403)
  assert.equal((await request('list_voices', { ignored: 'x'.repeat(150 * 1024) })).status, 413)
  assert.equal((await request('list_voices', { unsupported: true })).status, 400)
  assert.equal(calls, 0)
  assert.deepEqual(await result(request, 'list_voices'), { voices: [] })
  assert.equal(calls, 1)

  await first.close()
  assert.equal(fs.existsSync(first.endpointFile), false)
  const second = init()
  await second.restore()
  assert.deepEqual(second.status(), { enabled: true })
  const reopened = JSON.parse(fs.readFileSync(second.endpointFile, 'utf8'))
  assert.notEqual(reopened.token, endpoint.token)
  assert.equal((await requestFor(second)('list_voices', {}, { Authorization: `Bearer ${endpoint.token}` })).status, 403)
  await second.setEnabled(false)
  assert.equal(fs.existsSync(second.endpointFile), false)
  const third = init()
  await third.restore()
  assert.deepEqual(third.status(), { enabled: false })
})

test('MCP shares the Studio queue and returns only audio from jobs started by MCP', async (t) => {
  const userData = scratch()
  const directory = path.join(userData, 'studio')
  fs.mkdirSync(directory)
  const runner = path.join(userData, 'runner.py')
  fs.writeFileSync(runner, '')
  fs.writeFileSync(path.join(directory, 'studio.json'), JSON.stringify({
    projects: [{
      id: 'project-one', name: 'Private studio project', use: 'commercial', engine: 'qwen',
      clips: [{ id: 'take-one', text: 'A private training transcript', durationMs: 1500, style: 'neutral' }],
    }],
    models: [{
      id: 'voice-one', projectId: 'project-one', name: 'Test narrator', engine: 'qwen',
      jobId: 'old-training', descriptor: { checkpoint: '/private/checkpoint', references: {} },
    }],
    jobs: [],
  }))

  const requests = []
  const options = {
    directory, runner, resources: userData,
    launch(_uv, args, spawnOptions) {
      const request = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'))
      requests.push({ cmd: args.at(-3), request })
      return spawn(process.execPath, ['-e', `
        const fs = require('node:fs')
        const output = 'speech.wav'
        const interval = setInterval(() => {
          if (!fs.existsSync('complete')) return
          clearInterval(interval)
          // A PCM WAV with two mono samples.
          fs.writeFileSync(output, Buffer.from('524946462800000057415645666d74201000000001000100803e0000007d000002001000646174610400000000000000', 'hex'))
          console.error('Private worker diagnostics')
          console.log(JSON.stringify({ type: 'result', audioPath: output }))
        }, 10)
      `], spawnOptions)
    },
  }
  const studio = new Studio(options)
  const bridge = new McpBridge({ userData, studio })
  t.after(async () => {
    try {
      await bridge.close()
      await studio.close()
    } finally {
      fs.rmSync(userData, { recursive: true, force: true })
    }
  })
  await bridge.setEnabled(true)
  const request = requestFor(bridge)
  const { voices } = await result(request, 'list_voices')
  assert.deepEqual(Object.keys(voices[0]).sort(), ['effects', 'engine', 'id', 'languages', 'name', 'styles', 'use'])
  assert.equal(voices[0].id, 'voice-one')
  assert.equal(voices[0].use, 'commercial')
  assert.ok(voices[0].languages.includes('French'))
  assert.equal(voices.length, 1)
  const available = await result(request, 'list_voices', { includeBuiltIn: true })
  assert.ok(available.voices.some(voice => voice.id === 'kokoro-af_sarah'))
  assert.equal((await request('list_voices', { includeBuiltIn: 'yes' })).status, 400)

  const manual = studio.startSynthesis({ modelId: 'voice-one', text: 'Manual preview' })
  const refused = await request('cancel_speech', { jobId: manual.id })
  assert.equal(refused.status, 400)
  assert.equal((await refused.json()).error, 'This MCP generation could not be found.')
  const busy = await request('generate_speech', { voiceId: 'voice-one', text: 'Busy test' })
  assert.match((await busy.json()).error, /current job/)
  fs.writeFileSync(path.join(requests[0].request.workDir, 'complete'), '')
  await until(() => studio.getState().jobs.find(({ id, state }) => id === manual.id && state === 'succeeded'))

  const privateJob = await request('get_speech', { jobId: manual.id })
  assert.equal((await privateJob.json()).error, 'This MCP generation could not be found.')
  const arbitrary = await request('generate_speech', { voiceId: 'voice-one', text: 'Invalid', outputPath: '/somewhere/else' })
  assert.equal(arbitrary.status, 400)
  assert.equal(requests.length, 1)

  const started = await result(request, 'generate_speech', {
    voiceId: 'voice-one', text: 'Bonjour. [pause] Bonne journée.', language: 'French', speed: 1.15, energy: 2, pauseMs: 350,
  })
  const progress = await result(request, 'get_speech', { jobId: started.jobId })
  assert.match(progress.state, /^(queued|running)$/)
  assert.equal(progress.audioPath, undefined)
  assert.equal(requests[1].cmd, 'compose')
  assert.equal(requests[1].request.parts[0].language, 'French')
  assert.deepEqual(requests[1].request.parts[0].narration, { speed: 1.15, energy: 2, pauseMs: 350 })

  fs.writeFileSync(path.join(requests[1].request.workDir, 'complete'), '')
  const finished = await until(async () => {
    const current = await result(request, 'get_speech', { jobId: started.jobId })
    return current.state === 'succeeded' && current
  })
  assert.equal(finished.format, 'wav')
  assert.equal(finished.audioPath, studio.audioFile({ jobId: started.jobId }))
  assert.equal(finished.logs, undefined)
  assert.equal(fs.readFileSync(finished.audioPath).subarray(8, 12).toString(), 'WAVE')
  assert.deepEqual(await result(request, 'cancel_speech', { jobId: started.jobId }), { jobId: started.jobId, state: 'succeeded' })
  const pending = await result(request, 'generate_speech', { voiceId: 'voice-one', text: 'Cancel this preview.' })
  assert.deepEqual(await result(request, 'cancel_speech', { jobId: pending.jobId }), { jobId: pending.jobId, state: 'cancelled' })
  assert.equal((await result(request, 'get_speech', { jobId: pending.jobId })).state, 'cancelled')
  await bridge.close()
  await studio.close()

  const reopened = new Studio(options)
  assert.deepEqual(reopened.getMcpSpeech(started.jobId), finished)
  assert.throws(() => reopened.getMcpSpeech(manual.id), /could not be found/)
  await reopened.close()
})

test('forwards VoxCPM2 emotion instructions through authenticated MCP generation', async (t) => {
  const userData = scratch()
  const calls = []
  const studio = {
    startSynthesis(input, options) {
      calls.push({ input, options })
      return { id: 'instruction-job', state: 'queued' }
    },
  }
  const bridge = new McpBridge({ userData, studio })
  t.after(async () => {
    await bridge.close()
    fs.rmSync(userData, { recursive: true, force: true })
  })
  await bridge.setEnabled(true)
  const request = requestFor(bridge)
  const instruction = 'Read with bright, enthusiastic energy.'
  assert.deepEqual(await result(request, 'generate_speech', {
    voiceId: 'voice-one', text: 'Introducing Maestro.', instruction,
  }), { jobId: 'instruction-job', state: 'queued' })
  assert.equal(calls[0].input.instruction, instruction)
  assert.equal(calls[0].options.source, 'mcp')
})
