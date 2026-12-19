const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { installMcpClient, mcpConfigText } = require('./mcp-clients.cjs')

const serverName = 'forge-maestro'
const launchSpec = process.platform === 'win32'
  ? {
      command: 'C:\\Program Files\\ForgeMaestro\\ForgeMaestro.exe',
      args: ['C:\\Program Files\\ForgeMaestro\\resources\\app.asar\\desktop\\bridge.cjs', 'C:\\Users\\Example\\AppData\\Roaming\\ForgeMaestro\\mcp.json'],
      env: { ELECTRON_RUN_AS_NODE: '1' }
    }
  : {
      command: '/Applications/Forge Maestro.app/Contents/MacOS/ForgeMaestro',
      args: ['/Applications/Forge Maestro.app/Contents/Resources/app.asar/desktop/bridge.cjs', '/Users/Example Name/ForgeMaestro/mcp.json'],
      env: { ELECTRON_RUN_AS_NODE: '1' }
    }

async function isolatedHome(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-maestro-mcp-clients-'))
  t.after(() => fs.rm(home, { recursive: true, force: true }))
  return { home, env: { PATH: path.join(home, 'Local Binaries') } }
}

async function registerStubExecutable(context, client) {
  await fs.mkdir(context.env.PATH)
  const filename = process.platform === 'win32' ? `${client}.exe` : client
  const executable = path.join(context.env.PATH, filename)
  await fs.writeFile(executable, '', { mode: 0o700 })
  return executable
}

function missingServer() {
  return Object.assign(new Error('Fixture command exited'), {
    stderr: `Error: No MCP server named '${serverName}' found.`
  })
}

test('copies complete MCP definitions with paths containing spaces', () => {
  for (const client of ['claude-code', 'claude-desktop', 'grok-build', 'other']) {
    const parsed = JSON.parse(mcpConfigText(client, launchSpec))
    const spec = parsed.mcpServers[serverName]
    assert.deepEqual(spec.command, launchSpec.command)
    assert.deepEqual(spec.args, launchSpec.args)
    assert.deepEqual(spec.env, { ELECTRON_RUN_AS_NODE: '1' })
    assert.equal(spec.type, ['claude-code', 'grok-build'].includes(client) ? 'stdio' : undefined)
  }
  const toml = mcpConfigText('codex', launchSpec)
  assert.match(toml, /^\[mcp_servers\.forge-maestro\]/)
  assert.ok(toml.includes(`command = ${JSON.stringify(launchSpec.command)}`))
  assert.ok(toml.includes(`args = ${JSON.stringify(launchSpec.args)}`))
  assert.match(toml, /env = \{ ELECTRON_RUN_AS_NODE = "1" \}/)
})

test('rejects arbitrary clients and malformed executable configuration', async () => {
  assert.throws(() => mcpConfigText('constructor', launchSpec), /Choose a supported MCP client/)
  assert.throws(() => mcpConfigText('codex', { ...launchSpec, command: 'node' }), /local MCP launcher/)
  await assert.rejects(() => installMcpClient('other', launchSpec), /Copy the configuration/)
})

test('registers only the requested Codex launch as separate arguments and reuses it', async t => {
  const context = await isolatedHome(t)
  const executable = await registerStubExecutable(context, 'codex')
  const history = []
  context.run = async (called, args, options) => {
    assert.equal(called, executable)
    assert.equal(options.cwd, context.home)
    assert.equal(options.windowsHide, true)
    history.push(args)
    if (args[1] === 'get' && history.length === 1) throw missingServer()
    if (args[1] === 'get') {
      return { stdout: JSON.stringify({ enabled: true, transport: { type: 'stdio', ...launchSpec } }) }
    }
    return { stdout: '' }
  }

  assert.deepEqual(await installMcpClient('codex', launchSpec, context), { status: 'installed' })
  assert.deepEqual(await installMcpClient('codex', launchSpec, context), { status: 'already-installed' })
  assert.deepEqual(history, [
    ['mcp', 'get', serverName, '--json'],
    ['mcp', 'add', '--env', 'ELECTRON_RUN_AS_NODE=1', serverName, '--', launchSpec.command, ...launchSpec.args],
    ['mcp', 'get', serverName, '--json']
  ])
})

test('preserves a different Codex MCP entry and keeps CLI errors private', async t => {
  const context = await isolatedHome(t)
  await registerStubExecutable(context, 'codex')
  context.run = async (_executable, args) => {
    assert.equal(args[1], 'get')
    return { stdout: JSON.stringify({ transport: { type: 'streamable_http' } }) }
  }
  await assert.rejects(() => installMcpClient('codex', launchSpec, context), /different or disabled/)

  context.run = async () => {
    throw Object.assign(new Error('fixture denied'), { stderr: 'some unrelated token' })
  }
  await assert.rejects(() => installMcpClient('codex', launchSpec, context), error =>
    !error.message.includes('token') && /could not configure/.test(error.message))
})

test('registers a user-scoped Claude entry without running health checks', async t => {
  const context = await isolatedHome(t)
  const executable = await registerStubExecutable(context, 'claude')
  const configDir = path.join(context.home, 'Custom Claude')
  const configFile = path.join(configDir, '.claude.json')
  await fs.mkdir(configDir)
  await fs.writeFile(configFile, JSON.stringify({
    unrelated: true,
    mcpServers: { another: { url: 'https://example.test/mcp' } }
  }))
  context.env.CLAUDE_CONFIG_DIR = configDir
  let calls = 0
  context.run = async (called, args) => {
    calls += 1
    assert.equal(called, executable)
    assert.deepEqual(args.slice(0, 5), ['mcp', 'add-json', '--scope', 'user', serverName])
    const spec = JSON.parse(args[5])
    assert.deepEqual(spec, { type: 'stdio', ...launchSpec })
    const config = JSON.parse(await fs.readFile(configFile, 'utf8'))
    config.mcpServers[serverName] = spec
    await fs.writeFile(configFile, JSON.stringify(config))
    return { stdout: '' }
  }
  assert.deepEqual(await installMcpClient('claude-code', launchSpec, context), { status: 'installed' })
  assert.deepEqual(await installMcpClient('claude-code', launchSpec, context), { status: 'already-installed' })
  assert.equal(calls, 1)
  const config = JSON.parse(await fs.readFile(configFile, 'utf8'))
  assert.equal(config.unrelated, true)
  assert.equal(config.mcpServers.another.url, 'https://example.test/mcp')
})

test('gives a manual fallback when a native client launcher is unavailable', async t => {
  const context = await isolatedHome(t)
  const emptyHome = path.join(context.home, 'empty')
  await fs.mkdir(emptyHome)
  await assert.rejects(
    () => installMcpClient('claude-code', launchSpec, { ...context, home: emptyHome, platform: 'win32' }),
    /Install its native CLI or copy the configuration/
  )
})

test('installs into Claude Desktop without modifying the Terminal profile or needing its CLI', async t => {
  const context = await isolatedHome(t)
  context.platform = process.platform === 'win32' ? 'win32' : 'darwin'
  const appData = context.platform === 'win32'
    ? path.join(context.home, 'AppData', 'Roaming')
    : path.join(context.home, 'Library', 'Application Support')
  context.env.APPDATA = appData
  context.env.CLAUDE_CONFIG_DIR = path.join(context.home, 'Terminal Profile')
  context.run = () => assert.fail('Claude Desktop setup must work without the Terminal CLI')
  const terminalConfig = path.join(context.env.CLAUDE_CONFIG_DIR, '.claude.json')
  await fs.mkdir(path.dirname(terminalConfig))
  await fs.writeFile(terminalConfig, '{"mcpServers":{}}')
  const file = path.join(appData, 'Claude', 'claude_desktop_config.json')
  await fs.mkdir(path.dirname(file), { recursive: true })
  const initial = { preferences: { keep: true }, mcpServers: { another: { command: 'example' } } }
  await fs.writeFile(file, JSON.stringify(initial), { mode: 0o600 })

  assert.deepEqual(await installMcpClient('claude-desktop', launchSpec, context), { status: 'installed' })
  const installed = await fs.readFile(file, 'utf8')
  assert.deepEqual(JSON.parse(installed), {
    ...initial, mcpServers: { ...initial.mcpServers, [serverName]: launchSpec }
  })
  assert.deepEqual(await installMcpClient('claude-desktop', launchSpec, context), { status: 'already-installed' })
  const other = { ...launchSpec, args: [launchSpec.args[0], launchSpec.args[1] + '.other'] }
  await assert.rejects(() => installMcpClient('claude-desktop', other, context), /different or disabled/)
  assert.equal(await fs.readFile(file, 'utf8'), installed)
  assert.equal(await fs.readFile(terminalConfig, 'utf8'), '{"mcpServers":{}}')
})

test('installs Grok Build without a CLI and preserves unrelated settings on repeated connects', async t => {
  const context = await isolatedHome(t)
  const folder = path.join(context.home, '.cursor')
  const configFile = path.join(folder, 'mcp.json')
  await fs.mkdir(folder)
  await fs.writeFile(configFile, JSON.stringify({
    setting: ['keep'],
    mcpServers: { another: { url: 'https://example.test/mcp' } }
  }), { mode: 0o600 })

  assert.deepEqual(await installMcpClient('grok-build', launchSpec, context), { status: 'installed' })
  const installed = await fs.readFile(configFile, 'utf8')
  assert.deepEqual(JSON.parse(installed), {
    setting: ['keep'],
    mcpServers: {
      another: { url: 'https://example.test/mcp' },
      [serverName]: { type: 'stdio', ...launchSpec }
    }
  })
  assert.deepEqual(await installMcpClient('grok-build', launchSpec, context), { status: 'already-installed' })
  assert.equal(await fs.readFile(configFile, 'utf8'), installed)
  if (process.platform !== 'win32') assert.equal((await fs.stat(configFile)).mode & 0o777, 0o600)
  assert.deepEqual(await fs.readdir(folder), ['mcp.json'])
})

test('creates a personal Grok Build MCP file and refuses to replace a conflicting entry', async t => {
  const context = await isolatedHome(t)
  const configFile = path.join(context.home, '.cursor', 'mcp.json')
  assert.deepEqual(await installMcpClient('grok-build', launchSpec, context), { status: 'installed' })
  const original = await fs.readFile(configFile, 'utf8')
  const changed = { ...launchSpec, args: [launchSpec.args[0], launchSpec.args[1] + '.new'] }
  await assert.rejects(() => installMcpClient('grok-build', changed, context), /different or disabled/)
  assert.equal(await fs.readFile(configFile, 'utf8'), original)
})

test('preserves invalid Grok settings and refuses to write through a linked folder', async t => {
  const context = await isolatedHome(t)
  const folder = path.join(context.home, '.cursor')
  const configFile = path.join(folder, 'mcp.json')
  await fs.mkdir(folder)
  await fs.writeFile(configFile, 'keep this malformed JSON')
  await assert.rejects(() => installMcpClient('grok-build', launchSpec, context), /Check the JSON/)
  assert.equal(await fs.readFile(configFile, 'utf8'), 'keep this malformed JSON')

  const another = await isolatedHome(t)
  await fs.symlink(folder, path.join(another.home, '.cursor'), 'junction')
  await assert.rejects(() => installMcpClient('grok-build', launchSpec, another), /linked or unsupported/)
  assert.equal(await fs.readFile(configFile, 'utf8'), 'keep this malformed JSON')
})
