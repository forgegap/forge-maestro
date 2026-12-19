# macOS release signing

ForgeMaestro builds separate Apple silicon (arm64) and Intel (x64) DMGs. Use the Mustro, Inc Apple Developer team to sign each image. Desktop CI also builds Windows packages.

## Configure the Mustro team

1. In the Mustro, Inc Apple Developer account, the Account Holder creates a **Developer ID Application** certificate from a certificate signing request generated on the signing Mac. Download and import the `.cer` on the same Mac to pair it with the private key. Export the paired identity from Keychain Access as a password-protected `.p12`. [Apple Developer ID certificates](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/)
2. In App Store Connect **Users and Access → Integrations → App Store Connect API**, create a dedicated **Team Key** for notarization with the Developer role. The team’s Account Holder can request API access if necessary. Record its Key ID and Issuer ID and download the `.p8` once. [Apple team API keys](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api)
3. Add the credentials to the GitHub `macos-signing` environment. Its deployment branch policy allows only `main`. Enter credentials in the environment settings or pipe them directly to `gh secret set`.

| Environment secret | Value |
| --- | --- |
| `APPLE_DEVELOPER_ID_P12` | Base64-encoded, password-protected Developer ID Application `.p12` |
| `APPLE_DEVELOPER_ID_P12_PASSWORD` | Password chosen when exporting the `.p12` |
| `APPLE_NOTARY_KEY` | Full contents of the notarization Team Key `.p8` |

| Environment variable | Value |
| --- | --- |
| `APPLE_TEAM_ID` | Mustro, Inc’s 10-character Apple Developer Team ID |
| `APPLE_NOTARY_KEY_ID` | App Store Connect Team Key ID |
| `APPLE_NOTARY_ISSUER_ID` | App Store Connect Issuer ID |

## Sign on a Mac with the installed identity

The signing script can use the Developer ID identity in the Mac’s Keychain and a notarization profile stored by `xcrun notarytool store-credentials`. Run `pnpm build` from the release checkout. For each target, set `arch` to `arm64` or `x64`, then run these commands with `APPLE_TEAM_ID` and `APPLE_NOTARY_PROFILE` set.

```sh
node scripts/stage-uv.mjs "darwin-$arch"
bash scripts/sign-macos-release.sh "$arch"
node scripts/verify-package-notices.mjs --dmg-only --arch "$arch"
```

Build one architecture at a time because staging replaces the bundled copy of uv. Use an Intel Mac or Rosetta when running the x64 smoke tests locally. [Apple’s notarization credentials workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow)

## Build and verify

Run **Sign macOS release** from `main` after the desktop checks pass for the release commit. Each job signs the app and image, submits the final image for notarization, staples the ticket and verifies the exact disk image plus its mounted app and bundled `uv`. It checks app launch, MCP and notices on a runner with the corresponding architecture before uploading a signed artifact.

Test each candidate on a clean Mac of the intended architecture, including microphone capture and first-run voice runtime setup. Compare each uploaded DMG to its job’s checksum. Use `ForgeMaestro-mac-arm64.dmg` for Apple silicon and `ForgeMaestro-mac-x64.dmg` for Intel. Use Windows assets from Desktop builds for the same commit and generate a fresh checksum manifest after naming the assets. [Apple’s distribution test guidance](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution?changes=_3)
