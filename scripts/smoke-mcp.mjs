import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const require = createRequire(import.meta.url)
const { McpBridge } = require('../desktop/mcp-bridge.cjs')
const [binary, resources] = process.argv.slice(2)
assert.ok(binary && resources, 'Pass the packaged executable and its resources directory.')
const command = path.resolve(binary)
const asar = path.resolve(resources, 'app.asar')
const env = { ELECTRON_RUN_AS_NODE: '1' }
const licenses = ['@modelcontextprotocol/server', '@modelcontextprotocol/core', '@opentelemetry/api', 'zod']
  .map(name => path.join(asar, 'node_modules', name, 'LICENSE'))
const verification = spawnSync(command, ['-e', `
  const fs = require('node:fs')
  for (const license of process.argv.slice(1)) {
    if (!fs.statSync(license).size) throw new Error('Empty packaged license: ' + license)
  }
`, ...licenses], { env: { ...process.env, ...env }, stdio: 'inherit', timeout: 15000 })
if (verification.error) throw verification.error
assert.equal(verification.status, 0, 'Could not verify MCP licenses in the packaged app.')

const temporary = await mkdtemp(path.join(os.tmpdir(), 'maestro-packaged-mcp-'))
const bridge = new McpBridge({ userData: temporary, studio: { listMcpVoices: () => [] } })
const client = new Client({ name: 'forge-maestro-packaged-smoke', version: '1.0.0' }, { versionNegotiation: { mode: 'legacy' } })
const transport = new StdioClientTransport({
  command, args: [path.join(asar, 'desktop', 'mcp-server.cjs'), bridge.endpointFile], env, stderr: 'inherit',
})
try {
  await client.connect(transport, { timeout: 15000 })
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(({ name }) => name), ['list_voices', 'generate_speech', 'get_speech', 'cancel_speech'])
  const closed = await client.callTool({ name: 'list_voices' })
  assert.equal(closed.isError, true)
  assert.equal(closed.content[0].text, 'Open ForgeMaestro and enable MCP in Integrations.')
  await bridge.setEnabled(true)
  const live = await client.callTool({ name: 'list_voices' })
  assert.deepEqual(live.structuredContent, { voices: [] })
  console.log('Packaged ForgeMaestro MCP smoke passed.')
} finally {
  await client.close()
  await bridge.close()
  await rm(temporary, { recursive: true, force: true })
}
