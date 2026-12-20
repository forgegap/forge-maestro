const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { restoreWindowPlacement, rememberWindowPlacement } = require('./window-placement.cjs')

const primary = {
  bounds: { x: 0, y: 0, width: 1600, height: 1000 },
  workArea: { x: 0, y: 30, width: 1600, height: 920 },
}
const secondary = {
  bounds: { x: -1200, y: 0, width: 1200, height: 800 },
  workArea: { x: -1200, y: 23, width: 1200, height: 777 },
}

function fixture(t, matching = primary) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'maestro-window-'))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const file = path.join(directory, 'window-placement.json')
  const screen = { getPrimaryDisplay: () => primary, getDisplayMatching: () => matching }
  return { file, screen }
}

test('fills the usable primary display on first launch or after corrupt preferences', (t) => {
  const { file, screen } = fixture(t)
  const expected = { bounds: primary.workArea, minWidth: 780, minHeight: 600, maximized: false }
  assert.deepEqual(restoreWindowPlacement(file, screen), expected)
  for (const content of ['invalid JSON', 'null', '{"bounds":{"x":1e15,"y":0,"width":900,"height":650}}']) {
    fs.writeFileSync(file, content)
    assert.deepEqual(restoreWindowPlacement(file, screen), expected)
  }
})

test('restores window bounds on a secondary display to the left of the primary', (t) => {
  const { file, screen } = fixture(t, secondary)
  const bounds = { x: -1110, y: 50, width: 900, height: 650 }
  fs.writeFileSync(file, JSON.stringify({ bounds, maximized: true }))
  assert.deepEqual(restoreWindowPlacement(file, screen), { bounds, minWidth: 780, minHeight: 600, maximized: true })
})

test('recenters after a display is disconnected and fits a smaller work area', (t) => {
  const { file, screen } = fixture(t)
  fs.writeFileSync(file, JSON.stringify({ bounds: { x: -2000, y: 60, width: 1200, height: 800 } }))
  assert.deepEqual(restoreWindowPlacement(file, screen).bounds, { x: 200, y: 90, width: 1200, height: 800 })

  const compact = { bounds: primary.bounds, workArea: { x: 10, y: 30, width: 720, height: 560 } }
  screen.getDisplayMatching = () => compact
  fs.writeFileSync(file, JSON.stringify({ bounds: { x: 200, y: 90, width: 1200, height: 800 } }))
  assert.deepEqual(restoreWindowPlacement(file, screen), {
    bounds: compact.workArea, minWidth: 720, minHeight: 560, maximized: false,
  })
})

test('flushes the last normal bounds and maximized state when a minimized window closes', (t) => {
  const { file, screen } = fixture(t)
  const window = new EventEmitter()
  let bounds = primary.workArea
  let maximized = false
  let minimized = false
  Object.assign(window, {
    getNormalBounds: () => ({ ...bounds }),
    isMaximized: () => maximized,
    isMinimized: () => minimized,
    isFullScreen: () => false,
  })
  rememberWindowPlacement(window, file)
  bounds = { x: 120, y: 110, width: 910, height: 690 }
  maximized = true
  window.emit('maximize')
  minimized = true
  maximized = false
  window.emit('close')
  window.emit('closed')

  assert.deepEqual(restoreWindowPlacement(file, screen), { bounds, minWidth: 780, minHeight: 600, maximized: true })
})
