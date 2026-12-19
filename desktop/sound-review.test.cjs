const assert = require('node:assert/strict')
const { test } = require('node:test')
const { createSoundReview } = require('./sound-review.cjs')

test('sound review validates the batch before resolving any take paths', async () => {
  const review = createSoundReview({
    clipPath() { assert.fail('Invalid input must not resolve a path') },
  })
  await assert.rejects(review.check({ clipIds: ['ok', '../elsewhere'] }), /Choose up to 256/)
  await assert.rejects(review.check({ clipIds: Array(257).fill('take') }), /Choose up to 256/)
})

test('sound review resolves only saved IDs and skips missing files', async () => {
  const resolved = []
  const review = createSoundReview({
    clipPath(input) {
      resolved.push(input)
      throw Object.assign(new Error('Missing WAV'), { code: 'ENOENT' })
    },
  })
  const result = await review.check({ projectId: 'project', clipIds: ['take', 'take'] })
  assert.deepEqual(resolved, [{ projectId: 'project', promptId: 'take' }])
  assert.deepEqual(result, {})
})
