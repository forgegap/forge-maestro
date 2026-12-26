# macOS release signing

ForgeMaestro distributes Developer ID-signed, notarized Apple Silicon (arm64) and Intel (x64) DMGs. Signing runs only when an administrator or maintainer manually dispatches the protected `main` workflow. Public pull requests and ordinary CI builds cannot access signing credentials.

## Configure the signing environment

Create a dedicated Developer ID Application certificate in the Mustro, Inc Apple Developer team. Generate its CSR on a trusted Mac, import the issued certificate into Keychain and export the paired identity as a password-protected `.p12`. Create a dedicated App Store Connect Team API key with the Developer role for notarization. Keep the `.p8` private and revoke unused keys. [Developer ID certificates](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) · [Team API keys](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api)

Configure the [macos-signing environment](https://github.com/forgegap/forge-maestro/settings/environments) on GitHub. It permits only `main`, requires the designated release reviewer and disallows administrator bypass. The sole maintainer can approve their own authorized release.

| Environment secret | Value |
| --- | --- |
| `APPLE_DEVELOPER_ID_P12` | Base64-encoded, password-protected `.p12` |
| `APPLE_DEVELOPER_ID_P12_PASSWORD` | Export password |
| `APPLE_NOTARY_KEY` | Full contents of the notarization Team Key `.p8` |

| Environment variable | Value |
| --- | --- |
| `APPLE_TEAM_ID` | 10-character Apple Developer Team ID |
| `APPLE_NOTARY_KEY_ID` | App Store Connect Team Key ID |
| `APPLE_NOTARY_ISSUER_ID` | App Store Connect Issuer ID |

Use GitHub's environment settings or pipe secret files directly to `gh secret set --env macos-signing`. Keep private key material out of the repository, logs, release assets and chat.

## Prepare and sign a release

1. Bump `package.json` to the next version through a pull request. Wait for Desktop builds and CodeQL to pass on the merged `main` commit. The verified installers and macOS apps from that Desktop run are the release inputs.
2. Create a signed annotated `v<version>` tag at that exact commit (for example, `git tag -s v0.6.1 <sha> -m 'ForgeMaestro v0.6.1'`), then push the tag. Only maintainers and admins can create release tags. Use a new version for each publication.
3. Run the signing preflight from `main`. `validate_only=true` checks the release source and configured credential names, without accessing Apple secret values or signing anything. The tag is optional for this check.
4. Run **Sign macOS release** from `main` with `release_tag` set to the signed tag and `validate_only=false`. Approve the `macos-signing` deployment when GitHub requests it. Both architecture jobs verify the Desktop artifact ZIP against the preflight digest, sign the tested app with Developer ID, notarize and staple the DMG, verify Gatekeeper and the mounted app, test the packaged app and MCP, and upload SHA-256 checksums.

```sh
gh workflow run macos-release.yml --ref main -f validate_only=true
gh workflow run macos-release.yml --ref main -f validate_only=false -f release_tag=v0.6.1
```

## Publish verified artifacts

Download both signed DMGs with their matching checksum files. Download the Windows ZIP linked in the signing run's preflight summary and verify its SHA-256 digest before extracting the Windows packages. Test on a clean Mac of each architecture, including microphone capture and voice runtime setup. Rename the assets to the stable download names and recompute the combined `SHA256SUMS` manifest.

If preflight reports missing or expired Desktop artifacts, re-run all jobs of the Desktop workflow for the same `main` push and wait for success. The seven-day artifacts are scoped to the successful attempt. If GitHub no longer allows that rerun, prepare a fresh release candidate on `main` with a new version.

Create a draft GitHub release for the existing tag, attach all verified assets, then publish once. GitHub immutable releases lock the tag and assets after publication and generate a release attestation. [Immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases) · [Apple distribution guidance](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution)

## Local signing

A trusted Mac with the installed Developer ID identity and an `APPLE_NOTARY_PROFILE` stored using `xcrun notarytool store-credentials` can sign locally. Set `APPLE_TEAM_ID` and `APPLE_NOTARY_PROFILE`, build the renderer, and sign one architecture at a time from the same tested release checkout.

```sh
pnpm build
node scripts/stage-uv.mjs "darwin-$arch"
bash scripts/sign-macos-release.sh "$arch"
node scripts/verify-package-notices.mjs --dmg-only --arch "$arch"
```
