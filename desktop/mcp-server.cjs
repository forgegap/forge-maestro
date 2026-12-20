const { open } = require('node:fs/promises')
const { constants } = require('node:fs')
const { request } = require('node:http')
const path = require('node:path')
const { version } = require('../package.json')

const UNAVAILABLE = 'Open ForgeMaestro and enable MCP in Integrations.'
const INVALID_RESPONSE = 'ForgeMaestro returned an unexpected response. Check the app for details.'
const REQUEST_FAILED = 'ForgeMaestro could not complete the request. Check the app for details.'
const MAX_ENDPOINT_BYTES = 1024
const MAX_RESPONSE_BYTES = 1024 * 1024
const REQUEST_TIMEOUT_MS = 5000
const UNSUPPORTED_TOOL_ARGUMENTS = 'Choose a supported MCP tool and its arguments.'
const TOOL_ERRORS = new Set([
  UNAVAILABLE,
  UNSUPPORTED_TOOL_ARGUMENTS,
  'Finish or cancel the current job before starting another.',
  'This MCP generation could not be found.',
  'This model could not be found.',
  'Choose a language supported by this voice. This release offers more synthesis languages with Qwen.',
  'Choose a language supported by this voice.',
  'Emotion instructions are only available for VoxCPM2.',
  'Enter a valid emotion instruction of at most 500 characters.',
  'Set narration speed between 0.75× and 1.5×.',
  'Choose a valid narration energy level.',
  'Set sentence pauses between 0 and 1,000 milliseconds.',
  'Add words for a voice to read.',
  'Use no more than 200 spoken passages and cues.',
])

async function readEndpoint(file) {
  try {
    const descriptor = await open(file, constants.O_RDONLY | constants.O_NONBLOCK)
    try {
      if (!(await descriptor.stat()).isFile()) throw new Error('Invalid endpoint file.')
      const buffer = Buffer.alloc(MAX_ENDPOINT_BYTES + 1)
      const { bytesRead } = await descriptor.read(buffer)
      if (bytesRead === 0 || bytesRead > MAX_ENDPOINT_BYTES) throw new Error('Invalid endpoint size.')
      const { port, token } = JSON.parse(buffer.toString('utf8', 0, bytesRead))
      if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
        throw new Error('Invalid endpoint address.')
      }
      return { port, token }
    } finally {
      await descriptor.close()
    }
  } catch {
    throw new Error(UNAVAILABLE)
  }
}

async function callForgeMaestro(file, method, params) {
  const { port, token } = await readEndpoint(file)
  const body = Buffer.from(JSON.stringify({ method, params }))
  return new Promise((resolve, reject) => {
    const connection = request({
      hostname: '127.0.0.1',
      port,
      path: '/rpc',
      method: 'POST',
      agent: false,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        'content-length': body.length,
      },
    }, response => {
      response.on('error', () => reject(new Error(UNAVAILABLE)))
      const status = response.statusCode
      if (status === 401 || status === 403 || status === 404 || status === 503) {
        response.resume()
        reject(new Error(UNAVAILABLE))
        return
      }
      if (status >= 300 && status < 400) {
        response.resume()
        reject(new Error(INVALID_RESPONSE))
        return
      }
      const chunks = []
      let length = 0
      response.on('data', chunk => {
        length += chunk.length
        if (length > MAX_RESPONSE_BYTES) {
          reject(new Error(INVALID_RESPONSE))
          response.destroy()
        } else {
          chunks.push(chunk)
        }
      })
      response.on('end', () => {
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          if (payload && Object.hasOwn(payload, 'error')) {
            reject(new Error(TOOL_ERRORS.has(payload.error) ? payload.error : REQUEST_FAILED))
          } else if (status === 200 && payload && Object.hasOwn(payload, 'result')) {
            resolve(payload.result)
          } else {
            reject(new Error(INVALID_RESPONSE))
          }
        } catch {
          reject(new Error(INVALID_RESPONSE))
        }
      })
    })
    connection.on('error', () => reject(new Error(UNAVAILABLE)))
    connection.end(body)
  })
}

async function invokeTool(file, name, params) {
  if (name !== 'list_voices') return callForgeMaestro(file, name, params)
  try {
    return await callForgeMaestro(file, name, { includeBuiltIn: true })
  } catch (error) {
    if (error.message !== UNSUPPORTED_TOOL_ARGUMENTS) throw error
    return callForgeMaestro(file, name, {})
  }
}

async function startServer(file) {
  const [{ McpServer }, { serveStdio }, { z }] = await Promise.all([
    import('@modelcontextprotocol/server'),
    import('@modelcontextprotocol/server/stdio'),
    import('zod/v4'),
  ])
  const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/u)
  const job = {
    jobId: id,
    state: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']),
  }
  const tokenlessText = z.string().trim().min(1).max(20_000).regex(/^[^\0]*$/u)
  const status = z.object({
    ...job,
    stage: z.string().max(200).optional(),
    progress: z.number().min(0).max(1).nullable().optional(),
    audioPath: z.string().max(4096).refine(path.isAbsolute, 'Expected a local file path').optional(),
    format: z.literal('wav').optional(),
    error: z.string().transform(() => 'Generation failed. Open ForgeMaestro for details.').optional(),
  })

  const tools = [
    {
      name: 'list_voices',
      description: 'List ready-to-use and trained voices in ForgeMaestro. Use a returned voice ID to generate speech.',
      inputSchema: z.strictObject({}),
      response: z.object({
        voices: z.array(z.object({
          id,
          name: z.string(),
          engine: z.enum(['voxcpm2', 'qwen', 'gpt-sovits', 'f5', 'csm', 'kokoro']),
          use: z.enum(['personal', 'commercial']),
          languages: z.array(z.string()),
          styles: z.array(z.string()),
          effects: z.array(z.string()),
        })),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
      name: 'generate_speech',
      description: 'Start local speech generation. Store the returned job ID and call get_speech to check progress or find the WAV file.',
      inputSchema: z.strictObject({
        voiceId: id.describe('A voice ID from list_voices.'),
        text: tokenlessText.describe('The script to read. At most 20,000 characters.'),
        style: z.string().trim().min(1).max(120).regex(/^[^\0]*$/u).optional(),
        language: z.string().trim().min(1).max(20).regex(/^[^\0]*$/u).optional(),
        instruction: z.string().trim().min(1).max(500).regex(/^[^\0]*$/u)
          .describe('VoxCPM2 only. Describe the desired emotion, tone or delivery in plain language.').optional(),
        speed: z.number().min(0.75).max(1.5).optional(),
        energy: z.number().int().min(-2).max(2).optional(),
        pauseMs: z.number().int().min(0).max(1000).optional(),
      }),
      response: z.object(job),
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: 'get_speech',
      description: 'Check a ForgeMaestro MCP generation. A completed job returns the absolute local path to its WAV file.',
      inputSchema: z.strictObject({ jobId: id.describe('A job ID from generate_speech.') }),
      response: status,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
      name: 'cancel_speech',
      description: 'Cancel a local speech generation started through ForgeMaestro MCP. A finished job keeps its recorded status.',
      inputSchema: z.strictObject({ jobId: id.describe('A job ID from generate_speech.') }),
      response: z.object(job),
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
  ]

  await serveStdio(() => {
    const server = new McpServer({ name: 'ForgeMaestro', version }, {
      instructions: 'Open ForgeMaestro and enable MCP in Integrations. Use list_voices, then generate_speech and get_speech to generate local audio.',
    })
    for (const { name, description, inputSchema, response, annotations } of tools) {
      server.registerTool(name, { description, inputSchema, annotations }, async params => {
        try {
          const result = await invokeTool(file, name, params)
          const decoded = response.safeParse(result)
          if (!decoded.success) throw new Error(INVALID_RESPONSE)
          return {
            content: [{ type: 'text', text: JSON.stringify(decoded.data) }],
            structuredContent: decoded.data,
          }
        } catch (error) {
          const message = [INVALID_RESPONSE, REQUEST_FAILED].includes(error.message) || TOOL_ERRORS.has(error.message)
            ? error.message
            : REQUEST_FAILED
          return { content: [{ type: 'text', text: message }], isError: true }
        }
      })
    }
    return server
  })
}

if (!path.isAbsolute(process.argv[2] ?? '')) {
  console.error('A ForgeMaestro MCP endpoint file is required.')
  process.exitCode = 1
} else {
  startServer(process.argv[2]).catch(() => {
    console.error('ForgeMaestro MCP could not start.')
    process.exitCode = 1
  })
}
