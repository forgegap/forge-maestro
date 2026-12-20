const { randomUUID } = require('node:crypto')
const fs = require('node:fs')

const MIN_WIDTH = 780
const MIN_HEIGHT = 600

function readPlacement(file) {
  try {
    const { bounds, maximized } = JSON.parse(fs.readFileSync(file, 'utf8'))
    const { x, y, width, height } = bounds
    // Electron's screen API accepts signed 32-bit rectangle coordinates.
    if (![x, y, x + width, y + height, width, height].every(value =>
      Number.isInteger(value) && value >= -2_147_483_648 && value <= 2_147_483_647
    ) || width <= 0 || height <= 0) return null
    return { bounds: { x, y, width, height }, maximized: maximized === true }
  } catch {
    return null
  }
}

function intersects(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function restoreWindowPlacement(file, screen) {
  const saved = readPlacement(file)
  const matching = saved && screen.getDisplayMatching(saved.bounds)
  const onDisplay = matching && intersects(saved.bounds, matching.bounds)
  const { workArea } = onDisplay ? matching : screen.getPrimaryDisplay()
  const minWidth = Math.min(MIN_WIDTH, workArea.width)
  const minHeight = Math.min(MIN_HEIGHT, workArea.height)
  if (!saved) return { bounds: workArea, minWidth, minHeight, maximized: false }

  const width = clamp(saved.bounds.width, minWidth, workArea.width)
  const height = clamp(saved.bounds.height, minHeight, workArea.height)
  const x = onDisplay
    ? clamp(saved.bounds.x, workArea.x, workArea.x + workArea.width - width)
    : workArea.x + Math.floor((workArea.width - width) / 2)
  const y = onDisplay
    ? clamp(saved.bounds.y, workArea.y, workArea.y + workArea.height - height)
    : workArea.y + Math.floor((workArea.height - height) / 2)
  return { bounds: { x, y, width, height }, minWidth, minHeight, maximized: saved.maximized }
}

function rememberWindowPlacement(window, file) {
  let snapshot
  let saved
  let timer

  function capture() {
    // A minimized or full-screen window can emit transitions unrelated to its normal size.
    if (window.isMinimized() || window.isFullScreen()) return
    snapshot = { bounds: window.getNormalBounds(), maximized: window.isMaximized() }
  }

  function save() {
    clearTimeout(timer)
    if (!snapshot) return
    const content = JSON.stringify(snapshot)
    if (content === saved) return
    const temporary = `${file}.${randomUUID()}.tmp`
    try {
      fs.writeFileSync(temporary, content, { flag: 'wx', mode: 0o600, flush: true })
      fs.renameSync(temporary, file)
      saved = content
    } catch (error) {
      console.warn('Could not save the ForgeMaestro window placement.', error.message)
      try { fs.rmSync(temporary, { force: true }) } catch {}
    }
  }

  function schedule() {
    capture()
    clearTimeout(timer)
    timer = setTimeout(save, 250)
    timer.unref()
  }

  for (const event of ['move', 'resize', 'maximize', 'unmaximize', 'restore']) window.on(event, schedule)
  window.on('close', () => {
    capture()
    save()
  })
  window.once('closed', () => clearTimeout(timer))
  capture()
}

module.exports = { restoreWindowPlacement, rememberWindowPlacement }
