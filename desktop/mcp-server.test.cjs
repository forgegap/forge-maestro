const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const fs = require('node:fs/promises')
const { createServer } = require('node:http')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const launchFile = path.join(__dirname, 'mcp-server.cjs')
const readyMessage = 'Open ForgeMaestro and enable MCP in Integrations.'
const generatedWave = path.join(os.tmpdir(), 'foyerview', 'generated.wav')

async function createFixture(t, respond) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'maestro-mcp-test-'))
  const endpointFile = path.join(directory, 'endpoint.json')
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const token = randomBytes(32).toString('hex')
  const calls = []
  const bridge = createServer(async (request, response) => {
    assert.equal(request.method, 'POST')
    assert.equal(request.url, '/rpc')
    assert.equal(request.headers.authorization, 'Bearer ' + token)
    assert.equal(request.headers['content-type'], 'application/json')
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    calls.push(payload)
    respond(payload, response)
  })
  await new Promise((resolve, reject) => {
    bridge.once('error', reject)
    bridge.listen(0, '127.0.0.1', resolve)
  })
  const activate = () => fs.writeFile(endpointFile, JSON.stringify({ port: bridge.address().port, token }))
  t.after(() => new Promise(resolve => bridge.close(resolve)))
  return { endpointFile, calls, activate }
}

async function connect(t, endpointFile, mode) {
  const [{ Client }, { StdioClientTransport }] = await Promise.all([
    import('@modelcontextprotocol/client'),
    import('@modelcontextprotocol/client/stdio'),
  ])
  const client = new Client({ name: 'maestro-test', version: '1.0.0' }, { versionNegotiation: { mode } })
  const transport = new StdioClientTransport({ command: process.execPath, args: [launchFile, endpointFile], stderr: 'ignore' })
  t.after(() => client.close())
  await client.connect(transport)
  return client
}

function respondJson(response, value, status = 200) {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(value))
}

for (const mode of ['legacy', { pin: '2026-07-28' }]) {
  const protocol = mode === 'legacy' ? 'legacy initialization' : 'modern discovery'
  test('serves desktop speech through ' + protocol, { timeout: 15000 }, async t => {
    const fixture = await createFixture(t, ({ method }, reply) => {
      switch (method) {
        case 'list_voices':
          return respondJson(reply, { result: { voices: [{
            id: 'voice-1', name: 'Night read', engine: 'voxcpm2', use: 'personal',
            languages: ['Auto', 'English'], styles: ['soft'], effects: ['laughs'],
            descriptor: { checkpoint: '/private/model' }, references: ['/private/reference'],
          }, {
            id: 'kokoro-af_sarah', name: 'Sarah', engine: 'kokoro', use: 'commercial',
            languages: ['English'], styles: [], effects: [],
          }], admin: '/private/studio' } })
        case 'generate_speech':
          return respondJson(reply, { result: { jobId: 'job-1', state: 'queued', logs: ['/private/log'] } })
        case 'get_speech':
          return respondJson(reply, { result: { jobId: 'job-1', state: 'succeeded', stage: 'Complete', progress: 1, audioPath: generatedWave, format: 'wav' } })
        case 'cancel_speech':
          return respondJson(reply, { result: { jobId: 'job-2', state: 'cancelled' } })
        default:
          assert.fail('Unexpected tool method ' + method)
      }
    })
    const client = await connect(t, fixture.endpointFile, mode)
    assert.equal(client.getServerVersion().name, 'ForgeMaestro')
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map(x => x.name), ['list_voices', 'generate_speech', 'get_speech', 'cancel_speech'])
    assert.equal(fixture.calls.length, 0)

    const closed = await client.callTool({ name: 'list_voices' })
    assert.equal(closed.isError, true)
    assert.equal(closed.content[0].text, readyMessage)
    await fixture.activate()

    const voices = await client.callTool({ name: 'list_voices' })
    assert.deepEqual(voices.structuredContent, { voices: [{
      id: 'voice-1', name: 'Night read', engine: 'voxcpm2', use: 'personal',
      languages: ['Auto', 'English'], styles: ['soft'], effects: ['laughs'],
    }, {
      id: 'kokoro-af_sarah', name: 'Sarah', engine: 'kokoro', use: 'commercial',
      languages: ['English'], styles: [], effects: [],
    }] })
    assert.deepEqual(JSON.parse(voices.content[0].text), voices.structuredContent)
    const args = { voiceId: 'voice-1', text: 'Hello, from ForgeMaestro.', style: 'soft', language: 'Auto', instruction: 'Warm and calm', speed: 0.9, energy: 1, pauseMs: 200 }
    const started = await client.callTool({ name: 'generate_speech', arguments: args })
    assert.deepEqual(started.structuredContent, { jobId: 'job-1', state: 'queued' })
    const completed = await client.callTool({ name: 'get_speech', arguments: { jobId: 'job-1' } })
    assert.deepEqual(completed.structuredContent, {
      jobId: 'job-1', state: 'succeeded', stage: 'Complete', progress: 1, audioPath: generatedWave, format: 'wav',
    })
    const cancelled = await client.callTool({ name: 'cancel_speech', arguments: { jobId: 'job-2' } })
    assert.deepEqual(cancelled.structuredContent, { jobId: 'job-2', state: 'cancelled' })
    assert.deepEqual(fixture.calls, [
      { method: 'list_voices', params: { includeBuiltIn: true } },
      { method: 'generate_speech', params: args },
      { method: 'get_speech', params: { jobId: 'job-1' } },
      { method: 'cancel_speech', params: { jobId: 'job-2' } },
    ])
  })
}

test('accepts trained voices from an older desktop bridge', { timeout: 15000 }, async t => {
  const fixture = await createFixture(t, ({ params }, reply) => {
    if (params.includeBuiltIn) {
      return respondJson(reply, { error: 'Choose a supported MCP tool and its arguments.' }, 400)
    }
    return respondJson(reply, { result: { voices: [{
      id: 'voice-1', name: 'Saved voice', engine: 'qwen', use: 'personal',
      languages: ['English'], styles: [], effects: [],
    }] } })
  })
  await fixture.activate()
  const client = await connect(t, fixture.endpointFile, 'legacy')
  const voices = await client.callTool({ name: 'list_voices' })
  assert.equal(voices.structuredContent.voices[0].id, 'voice-1')
  assert.deepEqual(fixture.calls, [
    { method: 'list_voices', params: { includeBuiltIn: true } },
    { method: 'list_voices', params: {} },
  ])
})

test('rejects unsafe input, refuses redirects, and exposes only sanitized bridge errors', { timeout: 15000 }, async t => {
  let replyMode = 'redirect'
  const fixture = await createFixture(t, ({ method }, reply) => {
    if (replyMode === 'redirect') {
      reply.writeHead(302, { location: '/redirect-target' })
      return reply.end()
    }
    if (replyMode === 'busy') {
      return respondJson(reply, { error: 'Finish or cancel the current job before starting another.' }, 409)
    }
    if (method === 'get_speech') {
      return respondJson(reply, { result: { jobId: 'job-1', state: 'failed', error: '/private/python: unreadable checkpoint' } })
    }
    return respondJson(reply, { error: '/private/studio: unreadable checkpoint' }, 500)
  })
  await fixture.activate()
  const client = await connect(t, fixture.endpointFile, 'legacy')
  const invalid = await client.callTool({
    name: 'generate_speech',
    arguments: { voiceId: 'voice-1', text: 'Script', audioPath: '/private/destination' },
  })
  assert.equal(invalid.isError, true)
  assert.deepEqual(fixture.calls, [])
  assert.equal((await client.callTool({ name: 'list_voices' })).isError, true)
  assert.equal(fixture.calls.length, 1)
  replyMode = 'busy'
  const busy = await client.callTool({ name: 'generate_speech', arguments: { voiceId: 'voice-1', text: 'Script' } })
  assert.equal(busy.isError, true)
  assert.equal(busy.content[0].text, 'Finish or cancel the current job before starting another.')
  replyMode = 'failure'
  const unknown = await client.callTool({ name: 'list_voices' })
  assert.equal(unknown.isError, true)
  assert.doesNotMatch(unknown.content[0].text, /private|checkpoint/)
  const failed = await client.callTool({ name: 'get_speech', arguments: { jobId: 'job-1' } })
  assert.equal(failed.structuredContent.error, 'Generation failed. Open ForgeMaestro for details.')
  await fs.writeFile(fixture.endpointFile, '{"port":999999,"token":"bad"}')
  const stale = await client.callTool({ name: 'list_voices' })
  assert.equal(stale.content[0].text, readyMessage)
  assert.equal(fixture.calls.length, 4)
})
