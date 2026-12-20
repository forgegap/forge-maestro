const { createServer } = require('node:http')
const { randomBytes, randomUUID, timingSafeEqual } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const HOST = '127.0.0.1'
const MAX_BODY = 144 * 1024
const GENERATION_FIELDS = ['voiceId', 'text', 'style', 'language', 'instruction', 'speed', 'energy', 'pauseMs']

function writePrivateFile(file, data) {
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    fs.writeFileSync(temporary, data, { flag: 'wx', mode: 0o600, flush: true })
    fs.renameSync(temporary, file)
  } finally {
    fs.rmSync(temporary, { force: true })
  }
}

function authorized(header, token) {
  const match = typeof header === 'string' && /^Bearer ([a-f0-9]{64})$/.exec(header)
  return Boolean(match && timingSafeEqual(Buffer.from(match[1], 'hex'), Buffer.from(token, 'hex')))
}

function reply(response, status, value) {
  if (response.destroyed) return
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'close',
  })
  response.end(JSON.stringify(value))
}

function problem(status, message) {
  return Object.assign(new Error(message), { mcpStatus: status })
}

async function readMessage(request) {
  if (Number(request.headers['content-length']) > MAX_BODY) {
    throw problem(413, 'The MCP request is too large.')
  }
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY) throw problem(413, 'The MCP request is too large.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw problem(400, 'Send a JSON MCP request.')
  }
}

function fields(value, allowed) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every((key) => allowed.includes(key))
}

function toolResult(studio, message) {
  if (!fields(message, ['method', 'params']) || !Object.hasOwn(message, 'params')) {
    throw problem(400, 'Send a method and its MCP arguments.')
  }
  const { method, params } = message
  if (method === 'list_voices' && fields(params, ['includeBuiltIn'])
    && (params.includeBuiltIn === undefined || typeof params.includeBuiltIn === 'boolean')) {
    const voices = studio.listMcpVoices()
    return { voices: params.includeBuiltIn ? voices : voices.filter(voice => voice.engine !== 'kokoro') }
  }
  if (method === 'get_speech' && fields(params, ['jobId'])) return studio.getMcpSpeech(params.jobId)
  if (method === 'cancel_speech' && fields(params, ['jobId'])) {
    const { jobId, state } = studio.getMcpSpeech(params.jobId)
    if (state === 'queued' || state === 'running') {
      studio.cancelJob({ jobId })
      return { jobId, state: 'cancelled' }
    }
    return { jobId, state }
  }
  if (method === 'generate_speech' && fields(params, GENERATION_FIELDS)) {
    const { voiceId, text, style, language, instruction, speed, energy, pauseMs } = params
    const job = studio.startSynthesis({
      modelId: voiceId, text, style, language, instruction, narration: { speed, energy, pauseMs },
    }, { source: 'mcp' })
    return { jobId: job.id, state: job.state }
  }
  throw problem(400, 'Choose a supported MCP tool and its arguments.')
}

class McpBridge {
  #server = null
  #transition = Promise.resolve()

  constructor({ userData, studio }) {
    this.directory = path.join(userData, 'mcp')
    this.endpointFile = path.join(this.directory, 'endpoint.json')
    this.preferenceFile = path.join(this.directory, 'enabled')
    this.studio = studio
  }

  status() {
    return { enabled: Boolean(this.#server?.listening) }
  }

  restore() {
    return this.#schedule(async () => {
      if (fs.existsSync(this.preferenceFile)) await this.#start()
    })
  }

  setEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Choose whether to enable local MCP.')
    return this.#schedule(async () => {
      if (enabled) {
        await this.#start()
        try {
          writePrivateFile(this.preferenceFile, 'enabled\n')
        } catch (error) {
          await this.#stop()
          throw error
        }
      } else {
        fs.rmSync(this.preferenceFile, { force: true })
        await this.#stop()
      }
      return this.status()
    })
  }

  close() {
    return this.#schedule(() => this.#stop())
  }

  #schedule(operation) {
    const next = this.#transition.then(operation)
    this.#transition = next.catch(() => {})
    return next
  }

  async #start() {
    if (this.#server?.listening) return
    fs.mkdirSync(this.directory, { mode: 0o700, recursive: true })
    if (!fs.lstatSync(this.directory).isDirectory()) throw new Error('The MCP folder must be a local directory.')
    if (process.platform !== 'win32') fs.chmodSync(this.directory, 0o700)
    const token = randomBytes(32).toString('hex')
    const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000, keepAliveTimeout: 2_000 },
      (request, response) => void this.#handle(request, response, server, token))
    server.maxConnections = 16
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, HOST, () => {
        server.removeListener('error', reject)
        resolve()
      })
    })
    this.#server = server
    try {
      writePrivateFile(this.endpointFile, JSON.stringify({ port: server.address().port, token }))
    } catch (error) {
      await this.#stop()
      throw error
    }
  }

  async #stop() {
    const server = this.#server
    if (!server) return
    this.#server = null
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
      server.closeAllConnections()
    })
    fs.rmSync(this.endpointFile, { force: true })
  }

  async #handle(request, response, server, token) {
    try {
      if (request.method !== 'POST' || request.url !== '/rpc') {
        throw problem(404, 'This ForgeMaestro endpoint is unavailable.')
      }
      if (request.headers.host !== `${HOST}:${server.address()?.port}`
        || request.headers.origin !== undefined
        || !authorized(request.headers.authorization, token)) {
        throw problem(403, 'This request cannot access ForgeMaestro.')
      }
      if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
        throw problem(415, 'Send a JSON MCP request.')
      }
      const message = await readMessage(request)
      if (this.#server !== server) throw problem(503, 'Enable local MCP in ForgeMaestro.')
      reply(response, 200, { result: toolResult(this.studio, message) })
    } catch (error) {
      const message = error instanceof Error && !error.code ? error.message : 'ForgeMaestro could not complete the request.'
      reply(response, error?.mcpStatus ?? 400, { error: message })
    }
  }
}

module.exports = { McpBridge }
