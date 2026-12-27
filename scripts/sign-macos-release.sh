#!/usr/bin/env bash
set -euo pipefail

: "${APPLE_TEAM_ID:?Set the Mustro Apple Developer Team ID.}"
if [[ ! "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]; then
  echo 'APPLE_TEAM_ID must be a 10-character Apple Team ID.' >&2
  exit 1
fi

target_arch=${1:-arm64}
phase=${2:-all}
verified_app=${3:-}
case "$target_arch" in
  arm64) mac_cpu=arm64 ;;
  x64) mac_cpu=x86_64 ;;
  *) echo 'Choose arm64 or x64.' >&2; exit 1 ;;
esac
case "$phase" in
  all|sign|notarize) ;;
  *) echo 'Choose all, sign or notarize.' >&2; exit 1 ;;
esac
if [[ -n "$verified_app" && "$phase" != sign ]]; then
  echo 'Use a verified app only with the sign phase.' >&2
  exit 1
fi
if [[ "${GITHUB_ACTIONS:-}" == true && "$phase" != notarize && -z "$verified_app" ]]; then
  echo 'CI signing requires the app from the verified Desktop run.' >&2
  exit 1
fi

# CI injects only a certificate for the signing step and only a notary key
# for the notarization step. Preserve the combined local invocation without
# passing the local notary key to package tooling as an exported variable.
notary_key_secret=${APPLE_NOTARY_KEY:-}
export -n notary_key_secret
unset APPLE_NOTARY_KEY
if [[ "$phase" == sign ]]; then
  unset notary_key_secret
fi
if [[ "$phase" != notarize && "${GITHUB_ACTIONS:-}" == true ]]; then
  : "${CSC_LINK:?Set the macos-signing secret APPLE_DEVELOPER_ID_P12.}"
  : "${CSC_KEY_PASSWORD:?Set the macos-signing secret APPLE_DEVELOPER_ID_P12_PASSWORD.}"
fi
if [[ "$phase" != sign && -z "${APPLE_NOTARY_PROFILE:-}" ]]; then
  : "${notary_key_secret:?Set APPLE_NOTARY_KEY or use a local APPLE_NOTARY_PROFILE.}"
  : "${APPLE_NOTARY_KEY_ID:?Set the App Store Connect Team Key ID.}"
  : "${APPLE_NOTARY_ISSUER_ID:?Set the App Store Connect Issuer ID.}"
fi
if [[ "$phase" == notarize ]]; then
  unset CSC_LINK CSC_KEY_PASSWORD
fi

if [[ "${GITHUB_ACTIONS:-}" == true && "$(uname -m)" != "$mac_cpu" ]]; then
  printf 'Signing and smoke testing require a native %s runner.\n' "$mac_cpu" >&2
  exit 1
fi
version=$(node -p "require('./package.json').version")
dmg="release/ForgeMaestro-${version}-mac-${target_arch}.dmg"
scratch=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/maestro-sign.XXXXXX")
mount_dir="$scratch/mount"
key_path="$scratch/AuthKey.p8"
keychain="$scratch/release.keychain-db"
original_keychains=()
restore_keychains=0
mounted=0

remove_signing_keychain() {
  if [[ "$restore_keychains" == 1 ]]; then
    security list-keychains -d user -s "${original_keychains[@]}" || return 1
    restore_keychains=0
  fi
  if [[ -f "$keychain" ]]; then
    security delete-keychain "$keychain"
  fi
}

cleanup() {
  if [[ "$mounted" == 1 ]]; then
    hdiutil detach "$mount_dir" >/dev/null || true
  fi
  local temporary_file
  remove_signing_keychain || security delete-keychain "$keychain" >/dev/null || true
  for temporary_file in "$key_path" "$scratch/developer-id.p12" "$scratch/entitlements.plist" \
      "$scratch/notary-submission.json" "$scratch/notary-result.json"; do
    if [[ -f "$temporary_file" ]]; then
      unlink "$temporary_file" || true
    fi
  done
  if [[ -d "$mount_dir" ]]; then
    rmdir "$mount_dir" || true
  fi
  rmdir "$scratch" || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

verify_publisher() {
  local signature
  signature=$(LC_ALL=C codesign --display --verbose=4 "$1" 2>&1)
  if ! grep -Fxq "Authority=Developer ID Application: Mustro, Inc ($APPLE_TEAM_ID)" <<< "$signature"; then
    printf 'Expected the Mustro Developer ID Application signature on %s.\n' "$1" >&2
    return 1
  fi
  if ! grep -Eq '^Timestamp=.+' <<< "$signature"; then
    printf 'Missing secure signing timestamp on %s.\n' "$1" >&2
    return 1
  fi
  # Disk images use a generic signature. Executables must additionally show
  # their team identifier and hardened runtime flag.
  if [[ "${2:-}" == executable ]]; then
    if ! grep -Fxq "TeamIdentifier=$APPLE_TEAM_ID" <<< "$signature" ||
       ! grep -Eq 'flags=.*\([^)]*runtime[^)]*\)' <<< "$signature"; then
      printf 'Expected the Mustro team and hardened runtime on %s.\n' "$1" >&2
      return 1
    fi
  fi
}

verify_dmg() {
  codesign --verify --strict --verbose=2 "$dmg"
  verify_publisher "$dmg"
}

mount_dmg() {
  mkdir -p "$mount_dir"
  hdiutil attach "$dmg" -readonly -nobrowse -mountpoint "$mount_dir"
  mounted=1
}

unmount_dmg() {
  hdiutil detach "$mount_dir" >/dev/null
  mounted=0
}

verify_arch() {
  local app="$1"
  local executable="$app/Contents/MacOS/ForgeMaestro"
  local uv="$app/Contents/Resources/bin/uv"
  local denoiser="$app/Contents/Resources/bin/deep-filter"
  if [[ "$(lipo -archs "$executable")" != "$mac_cpu" || "$(lipo -archs "$uv")" != "$mac_cpu" || "$(lipo -archs "$denoiser")" != "$mac_cpu" ]]; then
    printf 'Expected %s app executable, uv and DeepFilterNet in the disk image.\n' "$mac_cpu" >&2
    return 1
  fi
}

verify_app() {
  local app="$mount_dir/ForgeMaestro.app"
  verify_arch "$app"
  codesign --verify --deep --strict --verbose=2 "$app"
  verify_publisher "$app" executable
  local binary
  for binary in uv deep-filter; do
    codesign --verify --strict --verbose=2 "$app/Contents/Resources/bin/$binary"
    verify_publisher "$app/Contents/Resources/bin/$binary" executable
  done
}

sign_verified_app() {
  local entitlements="$1"
  local certificate="$scratch/developer-id.p12"
  local identity="Developer ID Application: Mustro, Inc ($APPLE_TEAM_ID)"
  local keychain_password certificate_password certificate_data
  certificate_data="${CSC_LINK:?Set CSC_LINK to the base64-encoded Developer ID certificate.}"
  certificate_password="${CSC_KEY_PASSWORD:?Set CSC_KEY_PASSWORD to the Developer ID export password.}"
  unset CSC_LINK CSC_KEY_PASSWORD
  verify_arch "$verified_app"
  codesign --verify --deep --strict "$verified_app"

  keychain_password=$(openssl rand -hex 32)
  (umask 077; printf '%s' "$certificate_data" | base64 -D > "$certificate")
  unset certificate_data
  # codesign can consult the user search list even with --keychain. Preserve
  # the runner's existing keychains, including paths containing spaces.
  local search_list entry fingerprint
  local keychain_path='^[[:space:]]*"([^"]+)"[[:space:]]*$'
  search_list=$(security list-keychains -d user)
  while IFS= read -r entry; do
    [[ -z "$entry" ]] && continue
    if [[ ! "$entry" =~ $keychain_path ]]; then
      echo 'Could not read the user keychain search list.' >&2
      return 1
    fi
    original_keychains+=("${BASH_REMATCH[1]}")
  done <<< "$search_list"
  if [[ "${#original_keychains[@]}" == 0 ]]; then
    echo 'Expected the runner’s existing user keychains.' >&2
    return 1
  fi
  restore_keychains=1
  security create-keychain -p "$keychain_password" "$keychain"
  security set-keychain-settings -lut 3600 "$keychain"
  security unlock-keychain -p "$keychain_password" "$keychain"
  security list-keychains -d user -s "$keychain" "${original_keychains[@]}"
  security import "$certificate" -k "$keychain" -T /usr/bin/codesign -P "$certificate_password"
  unlink "$certificate"
  unset certificate_password
  security set-key-partition-list -S apple-tool:,apple: -s -k "$keychain_password" "$keychain" >/dev/null
  unset keychain_password

  fingerprint=$(security find-identity -v -p codesigning "$keychain" |
    awk -F'"' -v expected="$identity" '$2 == expected { split($1, parts, " "); print parts[2] }')
  if [[ ! "$fingerprint" =~ ^[A-Fa-f0-9]{40}$ ]]; then
    echo 'Expected exactly one valid Mustro Developer ID Application identity in the release keychain.' >&2
    return 1
  fi

  node --input-type=module - "$verified_app" "$fingerprint" "$keychain" "$entitlements" <<'JS'
import { readFileSync } from 'node:fs'
import { signApp } from '@electron/osx-sign'

const [app, identity, keychain, entitlements] = process.argv.slice(2)
const { build } = JSON.parse(readFileSync('package.json', 'utf8'))
const ignored = build.mac.signIgnore.map(pattern => new RegExp(pattern))
await signApp({
  app, identity, keychain, platform: 'darwin', type: 'distribution',
  // The fingerprint was validated above. The bundle signature seals data files.
  identityValidation: false,
  ignore: file => /\.(pak|asar|dat|icns|woff2?)$/.test(file) || ignored.some(pattern => pattern.test(file)),
  optionsForFile: () => ({ entitlements, hardenedRuntime: true }),
})
JS
  verify_publisher "$verified_app" executable
  pnpm exec electron-builder --mac dmg "--$target_arch" --publish never \
    --prepackaged "$verified_app" -c.dmg.writeUpdateInfo=false
  codesign --sign "$fingerprint" --keychain "$keychain" --timestamp "$dmg"
  remove_signing_keychain

  # The main Desktop run already compared the staged runtime notices to those
  # in this bundle. Compare the resulting DMG to the same verified notices.
  mkdir -p build/runtime
  cp "$verified_app/Contents/Resources/bin/"*-LICENSE-*.txt build/runtime/
}

sign_dmg() {
  local entitlements="$scratch/entitlements.plist"
  cat > "$entitlements" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.cs.allow-jit</key>
  <true/>
  <key>com.apple.security.device.audio-input</key>
  <true/>
</dict>
</plist>
PLIST
  if [[ -n "$verified_app" ]]; then
    sign_verified_app "$entitlements"
  else
    if [[ "$(lipo -archs build/runtime/uv)" != "$mac_cpu" || "$(lipo -archs build/runtime/deep-filter)" != "$mac_cpu" ]]; then
      printf 'Stage the native runtimes for darwin-%s before signing.\n' "$target_arch" >&2
      return 1
    fi
    pnpm exec electron-builder --mac dmg "--$target_arch" --publish never \
      "-c.mac.identity=Mustro, Inc ($APPLE_TEAM_ID)" \
      -c.mac.forceCodeSigning=true \
      -c.mac.hardenedRuntime=true \
      "-c.mac.entitlements=$entitlements" \
      "-c.mac.entitlementsInherit=$entitlements" \
      -c.dmg.sign=true
  fi
  unset CSC_LINK CSC_KEY_PASSWORD
  verify_dmg
  mount_dmg
  verify_app
  unmount_dmg
}

notarize_dmg() {
  verify_dmg
  mount_dmg
  verify_app
  unmount_dmg

  # Materialize the private notarization key only for Apple's native tool.
  local notary_auth=()
  if [[ -n "${APPLE_NOTARY_PROFILE:-}" ]]; then
    notary_auth=(--keychain-profile "$APPLE_NOTARY_PROFILE")
  else
    (
      umask 077
      printf '%s\n' "$notary_key_secret" > "$key_path"
    )
    notary_auth=(--key "$key_path" --key-id "$APPLE_NOTARY_KEY_ID" --issuer "$APPLE_NOTARY_ISSUER_ID")
  fi
  unset notary_key_secret
  local submission="$scratch/notary-submission.json"
  local receipt="$scratch/notary-result.json"
  local submission_id
  xcrun notarytool submit "$dmg" "${notary_auth[@]}" \
    --no-wait --output-format json > "$submission"
  submission_id=$(node -e '
    const { id } = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) process.exit(1)
    console.log(id)
  ' "$submission")
  printf 'Apple notarization submission: %s\n' "$submission_id"
  local notary_exit=0
  xcrun notarytool wait "$submission_id" "${notary_auth[@]}" \
    --timeout 45m --output-format json > "$receipt" || notary_exit=$?
  if [[ "$notary_exit" == 0 ]]; then
    xcrun notarytool info "$submission_id" "${notary_auth[@]}" --output-format json > "$receipt" || notary_exit=$?
  fi
  xcrun notarytool log "$submission_id" "${notary_auth[@]}" || true
  if [[ -f "$key_path" ]]; then
    unlink "$key_path"
  fi
  unset notary_auth APPLE_NOTARY_KEY_ID APPLE_NOTARY_ISSUER_ID
  if [[ "$notary_exit" != 0 ]]; then
    printf 'Notarization did not complete. Check submission %s before retrying.\n' "$submission_id" >&2
    return "$notary_exit"
  fi
  node -e '
    const receipt = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))
    console.log(JSON.stringify({ id: receipt.id, status: receipt.status }))
    if (receipt.id !== process.argv[2] || receipt.status !== "Accepted") process.exit(1)
  ' "$receipt" "$submission_id"
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
  verify_dmg
  spctl --assess --type open --context context:primary-signature --verbose=4 "$dmg"

  # The script no longer exports signing credentials and the temporary .p8
  # is removed before executing the packaged application in smoke tests.
  mount_dmg
  verify_app
  local app="$mount_dir/ForgeMaestro.app"
  spctl --assess --type execute --verbose=4 "$app"
  MAESTRO_SMOKE=1 "$app/Contents/MacOS/ForgeMaestro"
  node scripts/smoke-mcp.mjs "$app/Contents/MacOS/ForgeMaestro" "$app/Contents/Resources"
  MAESTRO_TEST_DEEP_FILTER="$app/Contents/Resources/bin/deep-filter" node --test desktop/denoise.test.cjs
  unmount_dmg
  (cd release && shasum -a 256 "${dmg##*/}" > SHA256SUMS-mac)
}

if [[ "$phase" != notarize ]]; then
  sign_dmg
fi
if [[ "$phase" != sign ]]; then
  notarize_dmg
fi
