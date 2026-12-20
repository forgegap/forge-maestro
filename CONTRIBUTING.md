# Contributing to ForgeMaestro

## Run the app from source

Use Node.js 22.12 or newer, pnpm 10 and [uv](https://docs.astral.sh/uv/getting-started/installation/) on your PATH. uv installs Python 3.12 and the selected model's dependencies when you first prepare it.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

To test without opening your normal voice library, build the renderer and pass a separate app data directory. Use an empty folder outside the checkout.

```bash
pnpm build
pnpm exec electron . --user-data-dir=/absolute/path/to/test-data
```

The desktop app and process bridge are in `desktop/`, the interface in `src/` and the model workers in `runners/`. The [runner notes](runners/README.md) describe model setup and job behavior.

## Check changes

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
```

The smoke test uses an isolated library and checks that the desktop app starts and reaches its local bridge. For a change to recording, training or playback, exercise the affected flow and include the operating system, model and result in your pull request. Use synthetic audio or a recording you have permission to share for any test fixture. Add the relevant upstream license and source when a change introduces a bundled or downloaded dependency.

Fork the repository and open pull requests against `main`. All external workflow runs require maintainer approval before CI starts. Review the PR head commit, workflow changes, dependency changes and scripts before approving a run. The `PR validation` check must pass and review conversations must be resolved before merging. Maintainers can merge their own PRs.

Only the Desktop CI workflow accepts pull request events. External and automated dependency PRs run Linux type checking, tests and a renderer build. Desktop packages are built for same-repo non-bot PRs, pushes to `main` or `v*` tags and manual runs. Repository admins and maintainers can run release signing manually from `main`. Package artifacts expire after 3 days for PRs, 7 days for pushes to `main` and 14 days for tag or manual builds.

## Report a bug

Open a [bug report](https://github.com/forgegap/forge-maestro/issues/new?template=bug_report.yml) with your app version or commit, OS, model, steps and expected result. A short redacted log or synthetic reproduction is enough. Keep voice recordings, generated audio, checkpoints, full job requests and private file paths out of reports and pull requests.

For vulnerabilities, see [Security](SECURITY.md).
