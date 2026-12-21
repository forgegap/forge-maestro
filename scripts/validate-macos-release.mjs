import { readFile, appendFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const revisionPattern = /^[0-9a-f]{40}$/
const desktopPlatforms = ['macos-15', 'macos-15-intel', 'windows-latest']

function requireCondition(condition, message) {
  if (!condition) throw new Error(message)
}

async function validateWorkflow(request, { workflow, event, sha, label }) {
  const query = new URLSearchParams({ head_sha: sha, branch: 'main', event, per_page: '100' })
  const response = await request(`/actions/workflows/${workflow}/runs?${query}`)
  const run = response.workflow_runs
    .filter((candidate) => candidate.head_sha === sha && candidate.head_branch === 'main' && candidate.event === event)
    .sort((a, b) => b.id - a.id)[0]
  requireCondition(run?.status === 'completed' && run.conclusion === 'success',
    `${label} must have a successful completed main run for ${sha}. Wait for CI, then rerun this workflow.`)
  const { jobs } = await request(`/actions/runs/${run.id}/jobs?per_page=100`)
  const succeeded = (job) => job.head_sha === sha && job.status === 'completed' && job.conclusion === 'success'
  if (label === 'Desktop builds') {
    for (const platform of desktopPlatforms) {
      const matches = jobs.filter((job) => job.name.startsWith(`desktop (${platform},`))
      requireCondition(matches.length === 1 && succeeded(matches[0]), `Missing successful Desktop build for ${platform}.`)
    }
  } else {
    const analysis = jobs.filter((job) => job.name.startsWith('Analyze ('))
    requireCondition(analysis.length > 0 && analysis.every(succeeded), 'CodeQL analysis jobs must all succeed.')
  }
  return run.id
}

export async function validateMacRelease(params, request) {
  const { event, ref, sha, releaseTag, validateOnly, version } = params
  requireCondition(event === 'workflow_dispatch' && ref === 'refs/heads/main', 'Dispatch this workflow from main.')
  requireCondition(revisionPattern.test(sha), 'Invalid release commit SHA.')
  requireCondition(typeof version === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(version),
    'package.json must contain a valid release version.')

  const branch = await request('/branches/main')
  requireCondition(branch.protected === true && branch.commit.sha === sha,
    'Release source must be the current protected main commit. Dispatch again if main changed.')

  requireCondition(validateOnly || releaseTag.length > 0, 'Supply the signed release tag to sign a release.')
  if (releaseTag) {
    requireCondition(releaseTag === `v${version}`, `Release tag must equal v${version}.`)
    const { object } = await request(`/git/ref/tags/${encodeURIComponent(releaseTag)}`)
    requireCondition(object?.type === 'tag' && revisionPattern.test(object.sha), 'Release requires an annotated, signed tag.')
    const tag = await request(`/git/tags/${object.sha}`)
    requireCondition(tag.tag === releaseTag && tag.verification?.verified === true,
      'Release tag signature must be verified by GitHub.')
    requireCondition(tag.object?.type === 'commit' && tag.object.sha === sha,
      'Release tag must point to the exact protected main commit selected for dispatch.')
    const release = await request(`/releases/tags/${encodeURIComponent(releaseTag)}`, { allowNotFound: true })
    requireCondition(release === null || release.draft === true, 'A published release already exists for this tag.')
  }

  const desktopRun = await validateWorkflow(request, { workflow: 'desktop.yml', event: 'push', sha, label: 'Desktop builds' })
  const { workflows } = await request('/actions/workflows?per_page=100')
  const scans = workflows.filter((workflow) => workflow.path === 'dynamic/github-code-scanning/codeql' && workflow.state === 'active')
  requireCondition(scans.length === 1 && Number.isSafeInteger(scans[0].id), 'An active CodeQL default setup workflow is required.')
  const codeqlRun = await validateWorkflow(request, { workflow: scans[0].id, event: 'dynamic', sha, label: 'CodeQL' })
  return { version, desktopRun, codeqlRun }
}

async function main() {
  const { GITHUB_REPOSITORY, GITHUB_API_URL, GITHUB_TOKEN, GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_SHA,
    RELEASE_TAG = '', VALIDATE_ONLY, GITHUB_OUTPUT } = process.env
  requireCondition(GITHUB_REPOSITORY === 'forgegap/forge-maestro' && GITHUB_API_URL === 'https://api.github.com',
    'Run the release workflow in forgegap/forge-maestro.')
  requireCondition(GITHUB_TOKEN && GITHUB_OUTPUT && ['true', 'false'].includes(VALIDATE_ONLY), 'Missing release workflow context.')
  const { version } = JSON.parse(await readFile('package.json', 'utf8'))
  const request = async (path, { allowNotFound = false } = {}) => {
    const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(20_000),
    })
    if (allowNotFound && response.status === 404) return null
    requireCondition(response.ok, `GitHub API request failed (${response.status}) for ${path}.`)
    return response.json()
  }
  const result = await validateMacRelease({
    event: GITHUB_EVENT_NAME, ref: GITHUB_REF, sha: GITHUB_SHA, releaseTag: RELEASE_TAG,
    validateOnly: VALIDATE_ONLY === 'true', version,
  }, request)
  console.log(`Verified protected main ${GITHUB_SHA}, Desktop run ${result.desktopRun}, CodeQL run ${result.codeqlRun}.`)
  if (RELEASE_TAG) console.log(`Verified signed, unpublished release tag ${RELEASE_TAG}.`)
  await appendFile(GITHUB_OUTPUT, `version=${result.version}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
