import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const require = createRequire(import.meta.url)
const { Studio, readWavDuration } = require('../desktop/studio.cjs')
const resources = resolve(process.argv[2] ?? 'release/mac/ForgeMaestro.app/Contents/Resources')
assert.equal(execFileSync('lipo', ['-archs', join(resources, 'bin', 'uv')], { encoding: 'utf8' }).trim(), 'x86_64')

const temporary = await mkdtemp(join(tmpdir(), 'maestro-intel-voice-'))
const studio = new Studio({
  directory: join(temporary, 'studio'),
  resources,
  runner: join(resources, 'runners', 'runner.py'),
  runtime: { platform: 'darwin', arch: 'x64' },
})

async function waitForJob({ id }, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let lastStage
  while (Date.now() < deadline) {
    const job = studio.getState().jobs.find(entry => entry.id === id)
    if (job.stage !== lastStage) {
      console.log(job.stage)
      lastStage = job.stage
    }
    if (job.state === 'succeeded') return job
    if (job.state === 'failed' || job.state === 'cancelled') {
      throw new Error([job.error ?? job.state, ...job.logs.slice(-20)].join('\n'))
    }
    await delay(1_000)
  }
  const job = studio.getState().jobs.find(entry => entry.id === id)
  throw new Error(['The Intel voice job timed out.', ...job.logs.slice(-20)].join('\n'))
}

try {
  const text = 'The bright morning sky was clear and calm.'
  const aiff = join(temporary, 'sample.aiff')
  const wav = join(temporary, 'sample.wav')
  execFileSync('/usr/bin/say', ['-v', 'Samantha', '-o', aiff, text], { timeout: 30_000 })
  execFileSync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@24000', '-c', '1', aiff, wav], { timeout: 30_000 })

  const project = studio.createProject({ name: 'Intel smoke test', use: 'personal', engine: 'qwen' })
  studio.saveClip({ projectId: project.id, promptId: 'N001', text, style: 'neutral', wav: await readFile(wav) })
  await waitForJob(studio.startTraining({ projectId: project.id, epochs: 1 }), 24 * 60_000)

  const [voice] = studio.listMcpVoices()
  assert.equal(voice?.engine, 'qwen', 'The trained voice was missing from MCP discovery.')
  const { id } = await waitForJob(studio.startSynthesis({
    modelId: voice.id, text: 'ForgeMaestro is ready.', language: 'English',
  }, { source: 'mcp' }), 6 * 60_000)
  const result = studio.getMcpSpeech(id)
  assert.equal(result.format, 'wav')
  const audio = await readFile(result.audioPath)
  assert.ok(readWavDuration(audio) >= 400, 'The generated WAV must contain at least 400 ms of audio.')
  assert.ok(audio.subarray(44).some(sample => sample !== 0), 'The generated WAV is silent.')
  console.log('Packaged Intel Qwen training and speech generation passed.')
} finally {
  await studio.close()
  await rm(temporary, { recursive: true, force: true, maxRetries: 3 })
}
