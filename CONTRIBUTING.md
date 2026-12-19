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

## Report a bug

Open a [bug report](https://github.com/mustro-ai/forge-maestro/issues/new?template=bug_report.yml) with your app version or commit, OS, model, steps and expected result. A short redacted log or synthetic reproduction is enough. Keep voice recordings, generated audio, checkpoints, full job requests and private file paths out of reports and pull requests.

For vulnerabilities, see [Security](SECURITY.md).
