const { execFile } = require('node:child_process')
const fsConstants = require('node:fs').constants
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')

const runCommand = promisify(execFile)
const serverName = 'forge-maestro'
const labels = {
  codex: 'Codex',
  'claude-code': 'Claude Code',
  'claude-desktop': 'Claude Desktop',
  'grok-build': 'Grok Build',
  other: 'Other client'
}
const activeInstalls = new Set()

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function labelFor(client) {
  if (!Object.hasOwn(labels, client)) throw new Error('Choose a supported MCP client.')
  return labels[client]
}

function normalizeLaunchSpec(launchSpec) {
  const absolutePath = value => typeof value === 'string' &&
    !/[\x00-\x1f]/u.test(value) &&
    (path.posix.isAbsolute(value) || path.win32.isAbsolute(value))
  if (!absolutePath(launchSpec?.command) ||
    !Array.isArray(launchSpec.args) ||
    launchSpec.args.length !== 2 ||
    !launchSpec.args.every(absolutePath) ||
    launchSpec.env?.ELECTRON_RUN_AS_NODE !== '1') {
    throw new Error('ForgeMaestro could not find its local MCP launcher.')
  }
  return {
    command: launchSpec.command,
    args: [...launchSpec.args],
    env: { ELECTRON_RUN_AS_NODE: '1' }
  }
}

function mcpConfigText(client, launchSpec) {
  labelFor(client)
  const spec = normalizeLaunchSpec(launchSpec)
  if (client === 'codex') {
    return [
      `[mcp_servers.${serverName}]`,
      `command = ${JSON.stringify(spec.command)}`,
      `args = ${JSON.stringify(spec.args)}`,
      'env = { ELECTRON_RUN_AS_NODE = "1" }'
    ].join('\n') + '\n'
  }

  const config = client === 'other' || client === 'claude-desktop' ? spec : { type: 'stdio', ...spec }
  return JSON.stringify({ mcpServers: { [serverName]: config } }, null, 2) + '\n'
}

function existingInstall(client, configured, expected) {
  if (!isRecord(configured) ||
    (configured.type && configured.type !== 'stdio') ||
    configured.enabled === false ||
    configured.command !== expected.command ||
    !Array.isArray(configured.args) ||
    configured.args.length !== expected.args.length ||
    configured.args.some((arg, index) => arg !== expected.args[index]) ||
    configured.env?.ELECTRON_RUN_AS_NODE !== expected.env.ELECTRON_RUN_AS_NODE) {
    throw new Error(`${labelFor(client)} already has a different or disabled ForgeMaestro entry. Review that entry in ${labelFor(client)} before connecting.`)
  }
  return { status: 'already-installed' }
}

function candidateExecutables(client, context) {
  const windows = context.platform === 'win32'
  const filename = (client === 'codex' ? 'codex' : 'claude') + (windows ? '.exe' : '')
  const envPath = context.env.PATH || context.env.Path || ''
  const paths = envPath.split(windows ? ';' : ':').map(dir => dir.replace(/^"|"$/g, ''))
  const common = [context.join(context.home, '.local', 'bin'), context.join(context.home, 'bin')]
  if (windows) {
    if (context.isAbsolute(context.env.LOCALAPPDATA || '')) {
      common.push(context.join(context.env.LOCALAPPDATA, 'Programs', client === 'codex' ? 'Codex' : 'Claude'))
    }
    if (context.isAbsolute(context.env.APPDATA || '')) {
      common.push(context.join(context.env.APPDATA, 'npm'))
    }
  } else {
    common.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin')
  }
  const candidates = [...paths, ...common].filter(dir => context.isAbsolute(dir))
    .map(dir => context.join(dir, filename))

  if (context.platform === 'darwin' && client === 'codex') {
    const bundledCli = ['ChatGPT.app', 'Contents', 'Resources', 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS', 'codex']
    candidates.push(path.join('/Applications', ...bundledCli), path.join(context.home, 'Applications', ...bundledCli))
  }
  return new Set(candidates)
}

async function resolveExecutable(client, context) {
  for (const candidate of candidateExecutables(client, context)) {
    try {
      if (!(await fs.stat(candidate)).isFile()) continue
      await fs.access(candidate, context.platform === 'win32' ? fsConstants.F_OK : fsConstants.X_OK)
      return candidate
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error
    }
  }
  throw new Error(`${labelFor(client)} was not found. Install its native CLI or copy the configuration.`)
}

async function runClient(client, executable, args, context) {
  try {
    return await context.run(executable, args, {
      cwd: context.home,
      env: context.env,
      timeout: 20000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true
    })
  } catch (error) {
    const output = String(error.stderr || error.stdout || '')
    if (client === 'codex' && args[1] === 'get' &&
      output.includes(`No MCP server named '${serverName}' found`)) return null
    throw new Error(`${labelFor(client)} could not configure ForgeMaestro. Check its MCP settings or copy the configuration.`)
  }
}

async function readConfig(file, client) {
  let text
  try {
    text = await fs.readFile(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw new Error(`ForgeMaestro could not read the ${labelFor(client)} settings. Copy the configuration to continue.`)
  }

  try {
    const config = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (!isRecord(config)) throw new Error('Invalid root')
    if (Object.hasOwn(config, 'mcpServers') && !isRecord(config.mcpServers)) {
      throw new Error('Invalid mcpServers')
    }
    return { config, text }
  } catch {
    throw new Error(`Check the JSON in your ${labelFor(client)} settings, or copy the ForgeMaestro configuration to add it manually.`)
  }
}

async function connectCodex(spec, context) {
  const executable = await resolveExecutable('codex', context)
  const inquiry = ['mcp', 'get', serverName, '--json']
  const response = await runClient('codex', executable, inquiry, context)
  if (response) {
    let entry
    try {
      entry = JSON.parse(response.stdout)
    } catch {
      throw new Error('ForgeMaestro could not read the Codex MCP entry. Copy the configuration to continue.')
    }
    const transport = isRecord(entry?.transport) ? entry.transport : entry
    return existingInstall('codex', { ...transport, enabled: entry?.enabled }, spec)
  }

  await runClient('codex', executable, [
    'mcp', 'add', '--env', 'ELECTRON_RUN_AS_NODE=1', serverName, '--', spec.command, ...spec.args
  ], context)
  return { status: 'installed' }
}

async function connectClaude(spec, context) {
  const executable = await resolveExecutable('claude-code', context)
  const configDir = context.env.CLAUDE_CONFIG_DIR || context.home
  if (!context.isAbsolute(configDir)) {
    throw new Error('Claude Code uses a relative configuration directory. Copy the configuration to continue.')
  }
  const document = await readConfig(context.join(configDir, '.claude.json'), 'claude-code')
  const servers = document?.config.mcpServers || {}
  if (Object.hasOwn(servers, serverName)) return existingInstall('claude-code', servers[serverName], spec)

  await runClient('claude-code', executable, [
    'mcp', 'add-json', '--scope', 'user', serverName, JSON.stringify({ type: 'stdio', ...spec })
  ], context)
  return { status: 'installed' }
}

async function pathInfo(target) {
  try {
    return await fs.lstat(target)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function connectClaudeDesktop(spec, context) {
  const appData = context.platform === 'darwin'
    ? context.join(context.home, 'Library', 'Application Support')
    : context.platform === 'win32' && context.env.APPDATA
  if (!appData || !context.isAbsolute(appData)) {
    throw new Error('ForgeMaestro could not find the Claude Desktop settings folder. Copy the configuration to continue.')
  }
  const folder = context.join(appData, 'Claude')
  return installJsonClient('claude-desktop', folder, 'claude_desktop_config.json', spec, context)
}

function connectGrok(spec, context) {
  const folder = context.join(context.home, '.cursor')
  return installJsonClient('grok-build', folder, 'mcp.json', { type: 'stdio', ...spec }, context)
}

async function installJsonClient(client, folder, filename, spec, context) {
  const label = labelFor(client)
  const configFile = context.join(folder, filename)
  const folderInfo = await pathInfo(folder)
  if (folderInfo && !folderInfo.isDirectory()) {
    throw new Error(`${label} uses a linked or unsupported settings folder. Copy the configuration to continue.`)
  }
  const fileInfo = await pathInfo(configFile)
  if (fileInfo && !fileInfo.isFile()) {
    throw new Error(`${label} uses a linked or unsupported MCP configuration file. Copy the configuration to continue.`)
  }

  const previous = await readConfig(configFile, client)
  if (Boolean(fileInfo) !== Boolean(previous)) {
    throw new Error(`${label} changed its settings during installation. Try connecting again.`)
  }
  const config = previous?.config || {}
  const servers = config.mcpServers || {}
  if (Object.hasOwn(servers, serverName)) return existingInstall(client, servers[serverName], spec)
  config.mcpServers = { ...servers, [serverName]: spec }

  if (!folderInfo) await fs.mkdir(folder, { mode: 0o700, recursive: true })
  if (!(await pathInfo(folder))?.isDirectory()) {
    throw new Error(`${label} changed its settings folder during installation. Try connecting again.`)
  }

  const temp = await fs.mkdtemp(context.join(folder, '.forge-maestro-'))
  try {
    const staged = context.join(temp, 'mcp.json')
    const mode = fileInfo ? (fileInfo.mode & 0o777) : 0o600
    await fs.writeFile(staged, JSON.stringify(config, null, 2) + '\n', { mode, flag: 'wx', flush: true })
    if (previous) {
      const current = await pathInfo(configFile)
      if (!current?.isFile() || current.ino !== fileInfo.ino ||
        (await fs.readFile(configFile, 'utf8')) !== previous.text) {
        throw new Error(`${label} changed its settings during installation. Try connecting again.`)
      }
      await fs.rename(staged, configFile)
    } else {
      // A hard link makes a new file visible without replacing a file created in parallel.
      try {
        await fs.link(staged, configFile)
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
        throw new Error(`${label} created its settings during installation. Try connecting again.`)
      }
    }
  } finally {
    await fs.rm(temp, { recursive: true, force: true })
  }
  return { status: 'installed' }
}

async function installMcpClient(client, launchSpec, options = {}) {
  labelFor(client)
  const handlers = {
    codex: connectCodex,
    'claude-code': connectClaude,
    'claude-desktop': connectClaudeDesktop,
    'grok-build': connectGrok
  }
  if (!Object.hasOwn(handlers, client)) {
    throw new Error('Copy the configuration to install ForgeMaestro in this MCP client.')
  }
  const spec = normalizeLaunchSpec(launchSpec)
  const platform = options.platform || process.platform
  const paths = platform === 'win32' ? path.win32 : path.posix
  const context = {
    platform,
    home: options.home || os.homedir(),
    env: options.env || process.env,
    run: options.run || runCommand,
    isAbsolute: paths.isAbsolute,
    join: paths.join
  }
  const operation = `${client}:${context.home}`
  if (activeInstalls.has(operation)) {
    throw new Error(`ForgeMaestro is already connecting to ${labelFor(client)}.`)
  }

  activeInstalls.add(operation)
  try {
    return await handlers[client](spec, context)
  } finally {
    activeInstalls.delete(operation)
  }
}

module.exports = { installMcpClient, mcpConfigText }
