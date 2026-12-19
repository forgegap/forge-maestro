import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('./job-timing.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
})
const { estimateTraining, estimateLiveStep, estimatePreparationStep, formatEstimate } =
  await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))

const Mac = { platform: 'darwin', arch: 'arm64' }
const workload = { clips: 20, epochs: 6, audioMs: 60_000 }
const phase = (kind, label, beganAtMs, endedAtMs) => ({ kind, label, beganAtMs, endedAtMs, samples: [] })
const job = (id, kind, phases, state = 'succeeded', timing = {}) => ({
  id, kind, engine: 'qwen', state,
  timing: { ...Mac, workload, phases, ...timing },
})

test('scales measured training for selected passes and recordings without scaling download time', () => {
  const example = job('local', 'training', [
    phase('download', 'Downloading model weights', 0, 300_000),
    phase('recordings', 'Encoding recordings', 300_000, 320_000),
    phase('training', 'Training your Qwen voice', 320_000, 380_000),
    phase('saving', 'Saving checkpoint', 380_000, 382_000),
  ])
  const early = estimateTraining('qwen', Mac, workload, [example])
  const bigger = estimateTraining('qwen', Mac, { clips: 40, epochs: 12, audioMs: 120_000 }, [example])
  assert.equal(Math.round(early.lowMs), 57400)
  assert.equal(Math.round(bigger.highMs), 437100)
  assert.ok(early.highMs < 300_000)
  assert.equal(estimateTraining('qwen', { ...Mac, arch: 'x64' }, workload, [example]), undefined)
  assert.equal(estimateTraining('qwen', Mac, workload, [{ ...example, timing: undefined }]), undefined)
})

test('live projections need a measured progress span and stop when the latest sample is stale', () => {
  const training = phase('training', 'Training your Qwen voice', 0)
  training.samples = [{ atMs: 10_000, fraction: .27 }]
  const active = job('current', 'training', [training], 'running')
  assert.equal(estimateLiveStep(active, 10_000), undefined)
  training.samples.push({ atMs: 20_000, fraction: .37 })
  const live = estimateLiveStep(active, 20_000)
  assert.equal(Math.round(live.lowMs / 1000), 37)
  assert.equal(Math.round(live.highMs / 1000), 91)
  assert.equal(estimateLiveStep(active, 60_000), undefined)
})

test('setup estimates compare the same observed stage and do not invent throughput', () => {
  const previous = job('old', 'preparation', [phase('download', 'Downloading Qwen weights', 0, 180_000)])
  const active = job('current', 'preparation', [phase('download', 'Downloading Qwen weights', 0)], 'running')
  const cacheHit = job('warm', 'preparation', [phase('setup', 'Checking local model files', 0, 3_000)])
  assert.equal(estimatePreparationStep(active, Mac, [cacheHit], 15_000), undefined)
  assert.equal(formatEstimate(estimatePreparationStep(active, Mac, [previous], 15_000)), 'About 1 to 7 min')
})
