# macOS release signing

ForgeMaestro distributes an Apple silicon DMG signed by the Mustro, Inc Apple Developer team. Desktop CI continues to build Windows packages and test development installs.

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

The same signing script can use the Developer ID identity in the Mac’s Keychain and a notarization profile stored by `xcrun notarytool store-credentials`. This path keeps the signing private key on the Mac. Run `pnpm build` and `node scripts/stage-uv.mjs darwin-arm64` from the release checkout, then run the signing script with `APPLE_TEAM_ID` and `APPLE_NOTARY_PROFILE` set. Finish with `node scripts/verify-package-notices.mjs --dmg-only`. [Apple’s notarization credentials workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow)

## Build and verify

Run **Sign macOS release** from `main` after the desktop checks pass for the release commit. The job signs the app and image, submits the final image for notarization, staples the ticket and verifies the exact disk image plus its mounted app and bundled `uv`. It launches the mounted app in smoke-test mode and confirms the bundled notices before uploading `ForgeMaestro-macOS-arm64-signed`.

Test the downloaded DMG on a clean Mac, including microphone capture and first-run runtime setup. Compare the uploaded DMG to the job’s checksum and keep `ForgeMaestro-mac-arm64.dmg` as the stable GitHub release asset name. Use Windows assets from Desktop builds for the same commit to keep the download links current. Generate a fresh release checksum manifest after naming the assets. [Apple’s distribution test guidance](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution?changes=_3)
