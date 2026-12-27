import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./sign-macos-release.sh', import.meta.url))
const fingerprint = 'A'.repeat(40)
const publisher = 'Developer ID Application: Mustro, Inc (TESTTEAM01)'

// Exercise the shell entry point without a real certificate, keychain or Apple account.
async function attempt(t, identities) {
  const dir = await mkdtemp(join(tmpdir(), 'maestro signing '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  async function stub(name, body) {
    await writeFile(join(dir, name), '#!/bin/bash\nset -eu\n' + body, { mode: 0o700 })
  }
  await stub('lipo', 'echo arm64')
  await stub('codesign', '[[ "$1" == --verify ]]')
  await stub('base64', 'cat')
  await stub('security', `
case "$1" in
  list-keychains)
    if [[ $# == 3 ]]; then
      printf '    "%s"\\n' '/original login' '/other'
    else
      shift 4
      printf 'list <%s>\\n' "$@" >> calls
    fi ;;
  create-keychain) touch "$4" ;;
  set-keychain-settings|unlock-keychain|import|set-key-partition-list) ;;
  find-identity)
    [[ "$2 $3 $4" == '-v -p codesigning' && -f "$5" ]]
    printf '%s\\n' "$IDENTITIES" ;;
  delete-keychain) echo delete >> calls; unlink "$2" ;;
  *) exit 1 ;;
esac`)
  await stub('node', `
if [[ "$1" == -p ]]; then echo '0.7.1'; exit; fi
[[ "$1" == '--input-type=module' && -f "$5" ]]
echo "sign $4" >> calls
exit 42`)

  const result = spawnSync('bash', [script, 'arm64', 'sign', 'Test.app'], {
    cwd: dir, encoding: 'utf8',
    env: {
      PATH: dir + ':/usr/bin:/bin', RUNNER_TEMP: dir,
      CSC_LINK: 'fixture', CSC_KEY_PASSWORD: 'fixture',
      APPLE_TEAM_ID: 'TESTTEAM01', IDENTITIES: identities,
    },
  })
  const calls = (await readFile(join(dir, 'calls'), 'utf8')).trim().split('\n')
  assert.match(calls[0], /^list <.*\/maestro-sign\.[^/]+\/release\.keychain-db>$/)
  const original = ['list </original login>', 'list </other>']
  assert.deepEqual(calls.slice(1, 3), original)
  assert.deepEqual(calls.slice(-3), [...original, 'delete'])
  assert.equal((await readdir(dir)).some(name => name.startsWith('maestro-sign.')), false)
  return { ...result, calls }
}

test('the temporary keychain is first and the original list survives a signing failure',
  { skip: process.platform === 'win32' }, async t => {
    const result = await attempt(t, `  1) ${fingerprint} "${publisher}"`)
    assert.equal(result.status, 42, result.stderr)
    assert.equal(result.calls[3], 'sign ' + fingerprint)
  })

test('signing rejects an unexpected team or ambiguous identity and restores the search list',
  { skip: process.platform === 'win32' }, async t => {
    const valid = `1) ${fingerprint} "${publisher}"`
    for (const input of [valid.replace('TESTTEAM01', 'TESTTEAM02'), valid + '\n' + valid]) {
      const result = await attempt(t, input)
      assert.equal(result.status, 1)
      assert.match(result.stderr, /exactly one valid Mustro Developer ID/)
      assert.equal(result.calls.length, 6)
    }
  })
