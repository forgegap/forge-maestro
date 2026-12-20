const assert = require('node:assert/strict')
const { mkdtemp, mkdir, rm, writeFile } = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { buildDeviceReadinessReport, checkDeviceReadiness } = require('./device.cjs')

const GiB = 1024 ** 3
const mac = {
  platform: 'darwin', arch: 'arm64', totalMemoryBytes: 16 * GiB, freeMemoryBytes: 4 * GiB,
  freeDiskBytes: 4 * GiB, accelerator: 'apple-gpu', uvAvailable: true, nvidia: null,
}

test('new downloads require additional disk space without blocking a cached engine', () => {
  const cold = buildDeviceReadinessReport('qwen', mac, { cachedRuntime: false, cachedWeights: false })
  const warm = buildDeviceReadinessReport('qwen', mac, { cachedRuntime: true, cachedWeights: true })

  assert.equal(cold.ready, false)
  assert.equal(cold.issues.find((issue) => issue.id === 'disk-minimum')?.severity, 'blocker')
  assert.equal(warm.ready, true)
  assert.equal(warm.limits.cachedAssets, true)
  assert.equal(warm.issues.find((issue) => issue.id === 'disk-recommended')?.severity, 'recommendation')
})

test('missing uv and an unsupported model block while resource estimates remain advisory', () => {
  const unknownDisk = { ...mac, freeDiskBytes: null, totalMemoryBytes: 8 * GiB }
  const assets = { cachedRuntime: true, cachedWeights: true }
  const report = buildDeviceReadinessReport('csm', unknownDisk, assets)
  assert.equal(report.ready, true)
  assert.deepEqual(report.issues.map(({ id, severity }) => [id, severity]), [
    ['disk-unknown', 'recommendation'],
    ['memory', 'recommendation'],
  ])

  const windows = { ...unknownDisk, platform: 'win32', arch: 'x64', accelerator: 'cpu', uvAvailable: false }
  const blocked = buildDeviceReadinessReport('csm', windows, assets)
  assert.equal(blocked.ready, false)
  assert.deepEqual(blocked.issues.filter(({ severity }) => severity === 'blocker').map(({ id }) => id), ['platform', 'uv'])
})

test('Intel Macs offer Qwen with CPU guidance and block the other local runtimes', () => {
  const intel = { ...mac, arch: 'x64', accelerator: 'cpu', freeDiskBytes: 32 * GiB }
  const assets = { cachedRuntime: false, cachedWeights: false }
  const qwen = buildDeviceReadinessReport('qwen', intel, assets)
  assert.equal(qwen.ready, true)
  assert.ok(qwen.issues.some(({ id }) => id === 'cpu'))
  for (const engine of ['csm', 'f5', 'gpt-sovits']) {
    const report = buildDeviceReadinessReport(engine, intel, assets)
    assert.equal(report.ready, false)
    assert.ok(report.issues.some(({ id, severity }) => id === 'platform' && severity === 'blocker'))
  }
})

test('probes the storage volume and detects a prepared runtime without assuming weights are cached', async (t) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'forge-maestro-device-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const intelMac = process.platform === 'darwin' && process.arch === 'x64'
  const runtime = path.join(dataDir, 'runtimes', 'qwen', intelMac ? 'intel-python312-v1' : 'python312-v1')
  const executable = intelMac ? '.pixi/envs/default/bin/python' : process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
  await mkdir(path.dirname(path.join(runtime, executable)), { recursive: true })
  await writeFile(path.join(runtime, executable), '')
  await writeFile(path.join(runtime, '.maestro-ready'), '')

  const report = await checkDeviceReadiness({ dataDir, engine: 'qwen', uvCommand: path.join(dataDir, 'missing-uv') })
  assert.equal(report.device.platform, process.platform)
  assert.equal(report.device.arch, process.arch)
  assert.ok(report.device.freeDiskBytes > 0)
  assert.equal(report.device.uvAvailable, false)
  assert.equal(report.limits.cachedRuntime, true)
  assert.equal(report.limits.cachedWeights, false)
})

test('VoxCPM2 reference cloning and fine-tuning have mode-specific hardware guidance', () => {
  const assets = { cachedRuntime: true, cachedWeights: true }
  const ready = { ...mac, freeDiskBytes: 64 * GiB }
  const clone = buildDeviceReadinessReport('voxcpm2', ready, assets)
  assert.equal(clone.trainingMode, 'clone')
  assert.equal(clone.ready, true)
  assert.equal(clone.limits.recommendedMemoryBytes, 32 * GiB)
  assert.ok(clone.issues.some(({ id }) => id === 'voxcpm2-hardware'))

  const fineTune = buildDeviceReadinessReport('voxcpm2', ready, assets, 'finetune')
  assert.equal(fineTune.trainingMode, 'finetune')
  assert.equal(fineTune.ready, false)
  assert.ok(fineTune.issues.some(({ id, severity }) => id === 'voxcpm2-mps-memory' && severity === 'blocker'))
  const highMemoryMac = { ...ready, totalMemoryBytes: 64 * GiB }
  const macFineTune = buildDeviceReadinessReport('voxcpm2', highMemoryMac, assets, 'finetune')
  assert.equal(macFineTune.ready, true)
  assert.equal(macFineTune.limits.minimumMemoryBytes, 64 * GiB)
  assert.ok(macFineTune.issues.some(({ id }) => id === 'voxcpm2-mps'))

  const nvidia = { ...ready, arch: 'x64', platform: 'win32', accelerator: 'nvidia-detected',
    totalMemoryBytes: 64 * GiB, nvidia: { name: 'NVIDIA GPU', memoryBytes: 24 * GiB } }
  assert.equal(buildDeviceReadinessReport('voxcpm2', nvidia, assets, 'finetune').ready, true)
  nvidia.nvidia.memoryBytes = 20_000_000_000
  assert.equal(buildDeviceReadinessReport('voxcpm2', nvidia, assets, 'finetune').ready, true)
  nvidia.nvidia.memoryBytes = 16 * GiB
  assert.equal(buildDeviceReadinessReport('voxcpm2', nvidia, assets, 'finetune').ready, false)
  assert.equal(buildDeviceReadinessReport('voxcpm2', nvidia, assets).ready, true)
  nvidia.nvidia.memoryBytes = 4 * GiB
  assert.ok(buildDeviceReadinessReport('voxcpm2', nvidia, assets).issues.some(({ id }) => id === 'voxcpm2-inference-vram'))

  const intel = { ...ready, arch: 'x64', accelerator: 'cpu' }
  assert.equal(buildDeviceReadinessReport('voxcpm2', intel, assets).ready, false)
  assert.throws(() => buildDeviceReadinessReport('voxcpm2', ready, assets, 'unknown'), /valid VoxCPM2/)
})
