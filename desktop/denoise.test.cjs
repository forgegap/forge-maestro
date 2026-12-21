const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { enhanceRecording } = require('./denoise.cjs')

function wav({ rate = 48000, channels = 1, bits = 16, samples }) {
  const bytes = bits / 8
  const audio = Buffer.alloc(44 + samples.length * bytes)
  audio.write('RIFF', 0)
  audio.writeUInt32LE(audio.length - 8, 4)
  audio.write('WAVEfmt ', 8)
  audio.writeUInt32LE(16, 16)
  audio.writeUInt16LE(1, 20)
  audio.writeUInt16LE(channels, 22)
  audio.writeUInt32LE(rate, 24)
  audio.writeUInt32LE(rate * channels * bytes, 28)
  audio.writeUInt16LE(channels * bytes, 32)
  audio.writeUInt16LE(bits, 34)
  audio.write('data', 36)
  audio.writeUInt32LE(audio.length - 44, 40)
  for (let i = 0; i < samples.length; i++) audio.writeIntLE(samples[i], 44 + i * bytes, bytes)
  return audio
}

async function withDirectory(work) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'maestro-denoise-test-'))
  try {
    await work(root)
    assert.deepEqual(await fs.readdir(root), [], 'Temporary recordings are removed')
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
}

function paths(args) {
  return { source: args.at(-1), output: path.join(args[args.indexOf('--output-dir') + 1], 'recording.wav') }
}

test('removal preserves sample rate, stereo channels, amplitude and duration while keeping the original intact', async () => {
  await withDirectory(async root => {
    const samples = [-32768, 32767, 1200, -1200, 500, -200]
    const original = wav({ rate: 44100, channels: 2, bits: 24, samples: samples.map(value => value * 256) })
    const copy = Buffer.from(original)
    const result = await enhanceRecording({
      wav: original, root, executable: 'test-filter',
      run: async (binary, args) => {
        assert.equal(binary, 'test-filter')
        assert.ok(args.includes('--compensate-delay'))
        assert.equal(args[args.indexOf('--atten-lim-db') + 1], '18')
        const { source, output } = paths(args)
        const prepared = await fs.readFile(source)
        assert.equal(prepared.readUInt32LE(24), 44100)
        assert.equal(prepared.readUInt16LE(22), 2)
        assert.equal(prepared.readUInt16LE(34), 16)
        assert.equal(prepared.length, 44 + (samples.length + 44100 / 4 * 2) * 2)
        // The model sees trailing silence for delay compensation. The caller sees only original frames.
        assert.ok(prepared.subarray(44 + samples.length * 2).every(value => value === 0))
        await fs.copyFile(source, output)
      },
    })
    assert.deepEqual(original, copy)
    assert.deepEqual(result, wav({ rate: 44100, channels: 2, samples }))
  })
})

test('malformed and oversized input is rejected before invoking DeepFilterNet', async () => {
  await withDirectory(async root => {
    const run = () => { assert.fail('DeepFilterNet must not run') }
    const options = { root, executable: 'test-filter', run }
    await assert.rejects(enhanceRecording({ ...options, wav: Buffer.from('not wave audio') }), /valid PCM WAV/)
    await assert.rejects(enhanceRecording({ ...options, wav: Buffer.alloc(24 * 1024 * 1024 + 1) }), /too large/)
    const original = wav({ samples: [12, 13] })
    await assert.rejects(enhanceRecording({ ...options, wav: original.subarray(0, original.length - 1) }), /truncated/)
  })
})

test('failed or mismatched model output and cancellation remove all temporary audio', async () => {
  await withDirectory(async root => {
    const original = wav({ samples: [1000, -1000, 500] })
    const options = { wav: original, root, executable: 'test-filter' }
    await assert.rejects(enhanceRecording({ ...options, run: async () => { throw new Error('test runner failed') } }), /runner failed/)
    await assert.rejects(enhanceRecording({ ...options, run: async (_binary, args) => {
      await fs.writeFile(paths(args).output, wav({ rate: 16000, samples: [100, 200, 300] }))
    } }), /unexpected format or duration/)
    await assert.rejects(enhanceRecording({ ...options, run: async (_binary, args) => {
      await fs.writeFile(paths(args).output, wav({ samples: [100, 200] }))
    } }), /unexpected format or duration/)
    const controller = new AbortController()
    await assert.rejects(enhanceRecording({ ...options, signal: controller.signal, run: async (_binary, _args, _dir, signal) => {
      assert.equal(signal, controller.signal)
      controller.abort()
    } }), { name: 'AbortError' })
  })
})

const realExecutable = process.env.MAESTRO_TEST_DEEP_FILTER

test('staged DeepFilterNet3 enhances noisy audio on CPU and retains its duration', { skip: !realExecutable }, async () => {
  await withDirectory(async root => {
    const rate = 16000
    const samples = []
    let random = 87
    for (let i = 0; i < rate * 3; i++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      const noise = ((random / 2 ** 32) - .5) * 1300 + 450 * Math.sin(2 * Math.PI * 117 * i / rate)
      const voice = i < rate || i > rate * 2 ? 0 : 5600 * Math.sin(2 * Math.PI * 187 * i / rate)
      samples.push(Math.round(noise + voice))
    }
    const original = wav({ rate, samples })
    const enhanced = await enhanceRecording({ wav: original, root, executable: path.resolve(realExecutable) })
    assert.equal(enhanced.length, original.length)
    assert.equal(enhanced.readUInt32LE(24), rate)
    assert.notDeepEqual(enhanced, original)
    let originalNoise = 0
    let enhancedNoise = 0
    for (let i = rate / 2; i < rate; i++) {
      originalNoise += original.readInt16LE(44 + i * 2) ** 2
      enhancedNoise += enhanced.readInt16LE(44 + i * 2) ** 2
    }
    assert.ok(enhancedNoise < originalNoise * .9, 'Noise energy should decrease')
  })
})
