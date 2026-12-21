#!/usr/bin/env bash
set -euo pipefail

: "${APPLE_TEAM_ID:?Set the Mustro Apple Developer Team ID.}"
if [[ ! "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]; then
  echo 'APPLE_TEAM_ID must be a 10-character Apple Team ID.' >&2
  exit 1
fi

target_arch=${1:-arm64}
phase=${2:-all}
case "$target_arch" in
  arm64) mac_cpu=arm64 ;;
  x64) mac_cpu=x86_64 ;;
  *) echo 'Choose arm64 or x64.' >&2; exit 1 ;;
esac
case "$phase" in
  all|sign|notarize) ;;
  *) echo 'Choose all, sign or notarize.' >&2; exit 1 ;;
esac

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
mounted=0

cleanup() {
  if [[ "$mounted" == 1 ]]; then
    hdiutil detach "$mount_dir" >/dev/null || true
  fi
  local temporary_file
  for temporary_file in "$key_path" "$scratch/entitlements.plist" "$scratch/notary-submission.json" "$scratch/notary-result.json"; do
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

verify_app() {
  local app="$mount_dir/ForgeMaestro.app"
  local executable="$app/Contents/MacOS/ForgeMaestro"
  local uv="$app/Contents/Resources/bin/uv"
  local denoiser="$app/Contents/Resources/bin/deep-filter"
  codesign --verify --deep --strict --verbose=2 "$app"
  verify_publisher "$app" executable
  codesign --verify --strict --verbose=2 "$uv"
  verify_publisher "$uv" executable
  codesign --verify --strict --verbose=2 "$denoiser"
  verify_publisher "$denoiser" executable
  if [[ "$(lipo -archs "$executable")" != "$mac_cpu" || "$(lipo -archs "$uv")" != "$mac_cpu" || "$(lipo -archs "$denoiser")" != "$mac_cpu" ]]; then
    printf 'Expected %s app executable, uv and DeepFilterNet in the disk image.\n' "$mac_cpu" >&2
    return 1
  fi
}

sign_dmg() {
  if [[ "$(lipo -archs build/runtime/uv)" != "$mac_cpu" || "$(lipo -archs build/runtime/deep-filter)" != "$mac_cpu" ]]; then
    printf 'Stage the native runtimes for darwin-%s before signing.\n' "$target_arch" >&2
    return 1
  fi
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
  pnpm exec electron-builder --mac dmg "--$target_arch" --publish never \
    "-c.mac.identity=Mustro, Inc ($APPLE_TEAM_ID)" \
    -c.mac.forceCodeSigning=true \
    -c.mac.hardenedRuntime=true \
    "-c.mac.entitlements=$entitlements" \
    "-c.mac.entitlementsInherit=$entitlements" \
    -c.dmg.sign=true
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
