const { app, BrowserWindow, clipboard, dialog, ipcMain, screen, session, shell } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { Studio } = require('./studio.cjs')
const { enhanceRecording } = require('./denoise.cjs')
const { checkDeviceReadiness } = require('./device.cjs')
const { AUDIO_FORMATS, exportAudio } = require('./audio-export.cjs')
const { createSoundReview } = require('./sound-review.cjs')
const { McpBridge } = require('./mcp-bridge.cjs')
const { installMcpClient, mcpConfigText } = require('./mcp-clients.cjs')
const { restoreWindowPlacement, rememberWindowPlacement } = require('./window-placement.cjs')

const smoke = process.env.MAESTRO_SMOKE === '1'
const index = path.join(__dirname, '..', 'dist', 'index.html')
const packagedUrl = pathToFileURL(index)
let window = null
let studio
let soundReview
let mcp
let shuttingDown = false

function resolveRenderer() {
  const setting = app.isPackaged ? null : process.env.MAESTRO_DEV_URL
  if (!setting) return packagedUrl
  const url = new URL(setting)
  if (
    url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || !url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash
  ) {
    throw new Error('MAESTRO_DEV_URL must be an HTTP loopback URL with an explicit port.')
  }
  return url
}

function trustedDocument(value, renderer) {
  try {
    const url = new URL(value)
    if (renderer.protocol === 'file:') {
      return url.protocol === 'file:' && url.host === renderer.host && url.pathname === renderer.pathname && !url.search
    }
    return url.origin === renderer.origin && url.pathname === renderer.pathname && !url.username && !url.password
  } catch {
    return false
  }
}

function sendState(state) {
  if (window && !window.isDestroyed()) window.webContents.send('maestro:change', state)
}

function registerIpc(renderer) {
  const deviceReadiness = (engine, trainingMode) => checkDeviceReadiness({ dataDir: studio.dataDir, engine, uvCommand: studio.uv, trainingMode })
  const mcpLaunchSpec = {
    command: process.execPath,
    args: [path.join(__dirname, 'mcp-server.cjs'), mcp.endpointFile],
    env: { ELECTRON_RUN_AS_NODE: '1' },
  }
  const commands = {
    getMcpStatus: () => mcp.status(),
    setMcpEnabled: ({ enabled }) => mcp.setEnabled(enabled),
    installMcpClient: ({ client }) => installMcpClient(client, mcpLaunchSpec),
    copyMcpConfig: ({ client }) => clipboard.writeText(mcpConfigText(client, mcpLaunchSpec)),
    getState: () => studio.getState(),
    createProject: (args) => studio.createProject(args),
    setRecordingLevel: (args) => studio.setRecordingLevel(args),
    saveClip: (args) => studio.saveClip(args),
    getClip: (args) => studio.getClip(args),
    enhanceClip: (args) => studio.enhanceClip(args),
    selectClipVariant: (args) => studio.selectClipVariant(args),
    checkTakeSounds: (args) => soundReview.check(args),
    getDeviceReadiness: ({ engine, trainingMode }) => deviceReadiness(engine, trainingMode),
    startPreparation: async ({ engine }) => {
      if (engine === 'kokoro') return studio.startPreparation({ engine })
      const report = await deviceReadiness(engine)
      if (!report.ready) {
        throw new Error(report.issues.find(({ severity }) => severity === 'blocker')?.message ?? 'Review your device check before preparing the model.')
      }
      return studio.startPreparation({ engine })
    },
    startRecordingExample: (args) => studio.startRecordingExample(args),
    startTraining: async (args) => {
      const report = await deviceReadiness(studio.projectEngine(args.projectId), args.trainingMode)
      if (!report.ready) {
        throw new Error(report.issues.find(({ severity }) => severity === 'blocker')?.message ?? 'Review your device check before training.')
      }
      return studio.startTraining(args)
    },
    cancelJob: (args) => studio.cancelJob(args),
    startSynthesis: (args) => studio.startSynthesis(args),
    startDialogue: (args) => studio.startDialogue(args),
    saveVoiceProfile: (args) => studio.saveVoiceProfile(args),
    saveVoiceDelivery: (args) => studio.saveVoiceDelivery(args),
    saveVoiceEffect: (args) => studio.saveVoiceEffect(args),
    getVoiceEffect: (args) => studio.getVoiceEffect(args),
    getAudio: (args) => studio.getAudio(args),
    exportAudio: async ({ jobId, format }) => {
      if (typeof format !== 'string' || !Object.hasOwn(AUDIO_FORMATS, format)) {
        throw new Error('Choose an available audio format.')
      }
      const sourcePath = studio.audioFile({ jobId })
      const { label, extension } = AUDIO_FORMATS[format]
      const { canceled, filePath } = await dialog.showSaveDialog(window, {
        title: 'Save spoken script',
        defaultPath: path.join(app.getPath('downloads'), `maestro-script.${extension}`),
        filters: [{ name: label, extensions: [extension] }],
      })
      if (canceled || !filePath) return null
      if (path.extname(filePath).toLowerCase() !== `.${extension}`) {
        throw new Error(`Use .${extension} at the end of the filename for this format.`)
      }
      const saved = await exportAudio({
        sourcePath, destinationPath: filePath, format, dataDir: studio.dataDir, uvPath: studio.uv,
      })
      return { name: path.basename(saved.path), format: saved.format }
    },
    revealModel: async (args) => {
      const error = await shell.openPath(studio.modelDirectory(args))
      if (error) throw new Error('The model folder could not be opened.')
    },
  }
  for (const [name, callback] of Object.entries(commands)) {
    ipcMain.handle(`maestro:${name}`, (event, args) => {
      if (
        !window || event.sender !== window.webContents
        || event.senderFrame !== window.webContents.mainFrame
        || !trustedDocument(event.senderFrame?.url, renderer)
      ) {
        throw new Error('This page cannot access the ForgeMaestro studio.')
      }
      return callback(args)
    })
  }
}

function configurePermissions(renderer) {
  function fromStudio(contents, details) {
    return window && contents === window.webContents && details.isMainFrame
      && trustedDocument(details.requestingUrl ?? contents.getURL(), renderer)
  }
  session.defaultSession.setPermissionCheckHandler((contents, permission, _origin, details) => (
    permission === 'media' && details?.mediaType === 'audio' && Boolean(fromStudio(contents, details))
  ))
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const microphoneOnly = permission === 'media'
      && Array.isArray(details?.mediaTypes)
      && details.mediaTypes.length === 1
      && details.mediaTypes[0] === 'audio'
    callback(microphoneOnly && Boolean(fromStudio(contents, details)))
  })
  session.defaultSession.setDevicePermissionHandler(() => false)
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => callback(null))
}

async function createWindow(renderer) {
  const placementFile = path.join(app.getPath('userData'), 'window-placement.json')
  const { bounds, minWidth, minHeight, maximized } = restoreWindowPlacement(placementFile, screen)
  const nextWindow = new BrowserWindow({
    title: 'ForgeMaestro',
    ...bounds,
    minWidth,
    minHeight,
    show: !smoke && !maximized,
    backgroundColor: '#f2f2f5',
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  })
  window = nextWindow
  if (!smoke) rememberWindowPlacement(nextWindow, placementFile)
  nextWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const blockNavigation = (event, url) => {
    if (!trustedDocument(event.url ?? url, renderer)) event.preventDefault()
  }
  nextWindow.webContents.on('will-navigate', blockNavigation)
  nextWindow.webContents.on('will-redirect', blockNavigation)
  nextWindow.webContents.on('will-attach-webview', (event) => event.preventDefault())
  nextWindow.on('closed', () => {
    if (window === nextWindow) {
      window = null
      void soundReview.close()
    }
  })

  await nextWindow.loadURL(renderer.href)
  if (!smoke && maximized && !nextWindow.isDestroyed()) nextWindow.maximize()
  if (smoke) {
    const ready = await nextWindow.webContents.executeJavaScript(`
      Promise.resolve(window.maestro?.getState()).then((state) =>
        Boolean(state && Array.isArray(state.projects) && Array.isArray(state.jobs)
          && Array.isArray(state.models) && state.runtime?.platform)
      )
    `)
    if (!ready) throw new Error('The desktop renderer could not reach the secure preload.')
    console.log('ForgeMaestro desktop smoke passed.')
    app.exit(0)
  }
}

function reportStartupError(error) {
  console.error(error)
  if (!smoke) dialog.showErrorBox('ForgeMaestro could not start', error.message)
  app.exit(1)
}

function configureUserData() {
  if (smoke) {
    app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'forge-maestro-smoke-')))
    return
  }
  if (app.commandLine.hasSwitch('user-data-dir')) return

  const appData = app.getPath('appData')
  const current = path.join(appData, 'ForgeMaestro')
  const candidates = [current, path.join(appData, 'forge-maestro'), path.join(appData, 'MaestroAI')]
  // Legacy checkpoints include absolute paths, so keep their library in place.
  const directory = candidates.find(candidate => fs.existsSync(path.join(candidate, 'studio', 'studio.json'))) ?? current
  fs.mkdirSync(directory, { mode: 0o700, recursive: true })
  app.setPath('userData', directory)
}

configureUserData()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })

  app.whenReady().then(async () => {
    const renderer = resolveRenderer()
    const resources = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..')
    studio = new Studio({
      directory: path.join(app.getPath('userData'), 'studio'),
      runner: path.join(resources, 'runners', 'runner.py'),
      resources,
      enhanceRecording,
    })
    soundReview = createSoundReview(studio)
    mcp = new McpBridge({ userData: app.getPath('userData'), studio })
    await mcp.restore().catch((error) => console.error('Could not start local MCP.', error.message))
    studio.on('change', sendState)
    studio.on('storage-error', (error) => console.error('Could not save ForgeMaestro activity.', error))
    registerIpc(renderer)
    configurePermissions(renderer)
    await createWindow(renderer)
    app.on('activate', () => {
      if (!window) createWindow(renderer).catch(reportStartupError)
    })
  }).catch(reportStartupError)

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', (event) => {
    if (shuttingDown || !studio) return
    event.preventDefault()
    Promise.all([studio.close(), soundReview.close(), mcp?.close()]).catch((error) => console.error(error)).finally(() => {
      shuttingDown = true
      app.quit()
    })
  })
}
