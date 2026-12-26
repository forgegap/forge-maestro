import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { verifyAndSaveArchive } from './desktop-release-artifacts.mjs'
import { resolveDesktopArtifacts, validateMacRelease } from './validate-macos-release.mjs'

const sha = 'a'.repeat(40)
const tagSha = 'b'.repeat(40)
const repositoryId = 1234
const digest = `sha256:${'f'.repeat(64)}`
const revision = { id: 10, run_attempt: 2, repository: { id: repositoryId }, head_repository: { id: repositoryId } }
const artifact = (id, name) => ({
  id, name: `ForgeMaestro-${name}-attempt-2`, expired: false, digest,
  workflow_run: { id: 10, repository_id: repositoryId, head_repository_id: repositoryId, head_branch: 'main', head_sha: sha },
})
const artifacts = [artifact(41, 'macOS-arm64'), artifact(42, 'macOS-x64'), artifact(43, 'Windows-x64')]
const defaults = {
  event: 'workflow_dispatch', ref: 'refs/heads/main', sha, repositoryId,
  releaseTag: 'v0.6.1', validateOnly: false, version: '0.6.1',
}

function fixture(overrides = {}) {
  const calls = []
  const run = (id, event) => ({ id, event, status: 'completed', conclusion: 'success', head_sha: sha, head_branch: 'main' })
  const job = (name) => ({ name, status: 'completed', conclusion: 'success', head_sha: sha })
  const responses = {
    '/branches/main': { protected: true, commit: { sha } },
    '/git/ref/tags/v0.6.1': { object: { type: 'tag', sha: tagSha } },
    [`/git/tags/${tagSha}`]: { tag: 'v0.6.1', object: { type: 'commit', sha }, verification: { verified: true } },
    '/releases/tags/v0.6.1': null,
    '/actions/workflows/desktop.yml/runs': { workflow_runs: [{ ...run(10, 'push'), ...revision }] },
    '/actions/workflows/20/runs': { workflow_runs: [run(30, 'dynamic')] },
    '/actions/workflows': { workflows: [{ id: 20, path: 'dynamic/github-code-scanning/codeql', state: 'active' }] },
    '/actions/runs/10/jobs': { jobs: ['macos-15', 'macos-15-intel', 'windows-latest'].map(platform => job(`desktop (${platform}, package)`)) },
    '/actions/runs/30/jobs': { jobs: [job('Analyze (actions)'), job('Analyze (javascript-typescript)')] },
    '/actions/runs/10/artifacts': { artifacts },
    ...overrides,
  }
  return {
    calls,
    request: async (path, options) => {
      calls.push(path)
      const [endpoint] = path.split('?')
      assert.ok(Object.hasOwn(responses, endpoint), `Unexpected request ${path}`)
      if (responses[endpoint] === null) assert.equal(options.allowNotFound, true)
      return responses[endpoint]
    },
  }
}

test('allows a verified release tag on current main with successful desktop and CodeQL builds', async () => {
  const { request } = fixture()
  assert.deepEqual(await validateMacRelease(defaults, request), {
    version: '0.6.1', desktopRun: 10, codeqlRun: 30,
    artifacts: { arm64: { id: 41, digest }, x64: { id: 42, digest }, windows: { id: 43, digest } },
  })
})

test('validation-only mode accepts an empty tag and still checks CI', async () => {
  const { request, calls } = fixture()
  await validateMacRelease({ ...defaults, releaseTag: '', validateOnly: true }, request)
  assert.ok(calls.some(path => path.startsWith('/actions/workflows/desktop.yml/runs?')))
  assert.ok(!calls.some(path => path.startsWith('/git/ref/tags/')))
})

test('signing requires a tag matching package version', async () => {
  for (const tag of ['', 'v0.5.0', 'v0.6.1\nother=value']) {
    await assert.rejects(validateMacRelease({ ...defaults, releaseTag: tag }, fixture().request), /release tag|Release tag/i)
  }
})

test('preflight rejects non-main dispatch, unprotected or stale source', async () => {
  await assert.rejects(validateMacRelease({ ...defaults, ref: 'refs/tags/v0.6.1' }, fixture().request), /Dispatch this workflow from main/)
  for (const branch of [
    { protected: false, commit: { sha } },
    { protected: true, commit: { sha: tagSha } },
  ]) {
    await assert.rejects(validateMacRelease(defaults, fixture({ '/branches/main': branch }).request), /current protected main/)
  }
})

test('preflight rejects lightweight, unsigned and wrong-target tags', async () => {
  await assert.rejects(validateMacRelease(defaults, fixture({
    '/git/ref/tags/v0.6.1': { object: { type: 'commit', sha } },
  }).request), /annotated, signed tag/)
  for (const tag of [
    { tag: 'v0.6.1', verification: { verified: false }, object: { type: 'commit', sha } },
    { tag: 'v0.6.1', verification: { verified: true }, object: { type: 'commit', sha: tagSha } },
  ]) {
    await assert.rejects(validateMacRelease(defaults, fixture({ [`/git/tags/${tagSha}`]: tag }).request), /signature|exact protected main/)
  }
})

test('preflight rejects published releases but allows drafts', async () => {
  await assert.rejects(validateMacRelease(defaults, fixture({ '/releases/tags/v0.6.1': { draft: false } }).request), /published release already exists/)
  await validateMacRelease(defaults, fixture({ '/releases/tags/v0.6.1': { draft: true } }).request)
})

test('preflight rejects tag, PR or unsuccessful main Desktop builds and missing matrix jobs', async () => {
  for (const run of [
    { head_sha: sha, event: 'push', head_branch: 'v0.6.1', status: 'completed', conclusion: 'success' },
    { head_sha: sha, event: 'pull_request', head_branch: 'main', status: 'completed', conclusion: 'success' },
    { head_sha: sha, event: 'push', head_branch: 'main', status: 'completed', conclusion: 'failure' },
  ]) {
    await assert.rejects(validateMacRelease(defaults, fixture({ '/actions/workflows/desktop.yml/runs': { workflow_runs: [run] } }).request), /Desktop builds must have a successful/)
  }
  await assert.rejects(validateMacRelease(defaults, fixture({ '/actions/runs/10/jobs': { jobs: [] } }).request), /Missing successful Desktop build/)
})

test('preflight rejects missing or failed CodeQL analysis', async () => {
  await assert.rejects(validateMacRelease(defaults, fixture({ '/actions/workflows': { workflows: [] } }).request), /active CodeQL/)
  await assert.rejects(validateMacRelease(defaults, fixture({
    '/actions/runs/30/jobs': { jobs: [{ name: 'Analyze (actions)', head_sha: sha, status: 'completed', conclusion: 'failure' }] },
  }).request), /CodeQL analysis jobs must all succeed/)
})

test('selects only artifacts from the verified attempt and rejects missing or ambiguous artifacts', async () => {
  const older = { ...artifacts[0], id: 55, name: 'ForgeMaestro-macOS-arm64-attempt-1' }
  const withOlder = fixture({ '/actions/runs/10/artifacts': { artifacts: [older, ...artifacts] } })
  assert.equal((await resolveDesktopArtifacts(revision, repositoryId, sha, withOlder.request)).arm64.id, 41)
  for (const entries of [[older, ...artifacts.slice(1)], [...artifacts, { ...artifacts[0], id: 55 }]]) {
    await assert.rejects(validateMacRelease(defaults, fixture({
      '/actions/runs/10/artifacts': { artifacts: entries },
    }).request), /Missing verified Desktop artifact/)
  }
})

test('rejects expired, unverified and foreign Desktop artifacts', async () => {
  const metadata = artifacts[0].workflow_run
  for (const invalid of [
    { expired: true },
    { digest: 'sha256:wrong' },
    { workflow_run: { ...metadata, id: 99 } },
    { workflow_run: { ...metadata, head_sha: tagSha } },
    { workflow_run: { ...metadata, head_branch: 'pull/request' } },
    { workflow_run: { ...metadata, head_repository_id: 42 } },
  ]) {
    const entries = [{ ...artifacts[0], ...invalid }, ...artifacts.slice(1)]
    await assert.rejects(validateMacRelease(defaults, fixture({
      '/actions/runs/10/artifacts': { artifacts: entries },
    }).request), /Missing verified Desktop artifact/)
  }
  await assert.rejects(resolveDesktopArtifacts({ ...revision, head_repository: { id: 42 } }, repositoryId, sha, fixture().request),
    /must come from this repository/)
})

test('checks the digest of the exact downloaded archive bytes and removes a corrupt archive', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'maestro-artifact-test-'))
  try {
    const archive = join(scratch, 'desktop.zip')
    const bytes = Buffer.from('Artifact archive bytes')
    const hash = `sha256:${createHash('sha256').update(bytes).digest('hex')}`
    await assert.rejects(verifyAndSaveArchive(Readable.from([Buffer.from('Wrong bytes')]), archive, hash), /digest does not match/)
    await assert.rejects(readFile(archive), { code: 'ENOENT' })
    await verifyAndSaveArchive(Readable.from([bytes.subarray(0, 9), bytes.subarray(9)]), archive, hash)
    assert.deepEqual(await readFile(archive), bytes)
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
})
