#!/usr/bin/env bash
set -euo pipefail

: "${APPLE_TEAM_ID:?Set the Mustro Apple Developer Team ID.}"
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  : "${CSC_LINK:?Set the macos-signing secret APPLE_DEVELOPER_ID_P12.}"
  : "${CSC_KEY_PASSWORD:?Set the macos-signing secret APPLE_DEVELOPER_ID_P12_PASSWORD.}"
fi

if [[ -z "${APPLE_NOTARY_PROFILE:-}" ]]; then
  : "${APPLE_NOTARY_KEY:?Set APPLE_NOTARY_KEY or use a local APPLE_NOTARY_PROFILE.}"
  : "${APPLE_NOTARY_KEY_ID:?Set the App Store Connect Team Key ID.}"
  : "${APPLE_NOTARY_ISSUER_ID:?Set the App Store Connect Issuer ID.}"
fi

if [[ ! "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]; then
  echo 'APPLE_TEAM_ID must be a 10-character Apple Team ID.' >&2
  exit 1
fi

target_arch=${1:-arm64}
case "$target_arch" in
  arm64) mac_cpu=arm64 ;;
  x64) mac_cpu=x86_64 ;;
  *) echo 'Choose arm64 or x64.' >&2; exit 1 ;;
esac
if [[ "$(lipo -archs build/runtime/uv)" != "$mac_cpu" ]]; then
  printf 'Stage uv for darwin-%s before signing.\n' "$target_arch" >&2
  exit 1
fi
version=$(node -p "require('./package.json').version")
dmg="release/ForgeMaestro-${version}-mac-${target_arch}.dmg"
scratch=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/maestro-sign.XXXXXX")
mount_dir="$scratch/mount"
mounted=0

cleanup() {
  if [[ "$mounted" == 1 ]]; then
    hdiutil detach "$mount_dir" >/dev/null || true
  fi
  local temporary_file
  for temporary_file in "$scratch/AuthKey.p8" "$scratch/entitlements.plist" "$scratch/notary-result.json"; do
    if [[ -f "$temporary_file" ]]; then
      unlink "$temporary_file"
    fi
  done
  if [[ -d "$mount_dir" ]]; then
    rmdir "$mount_dir"
  fi
  rmdir "$scratch"
}
trap cleanup EXIT

key_path="$scratch/AuthKey.p8"
entitlements="$scratch/entitlements.plist"
if [[ -n "${APPLE_NOTARY_PROFILE:-}" ]]; then
  notary_auth=(--keychain-profile "$APPLE_NOTARY_PROFILE")
else
  (
    umask 077
    printf '%s\n' "$APPLE_NOTARY_KEY" > "$key_path"
  )
  notary_auth=(--key "$key_path" --key-id "$APPLE_NOTARY_KEY_ID" --issuer "$APPLE_NOTARY_ISSUER_ID")
fi
unset APPLE_NOTARY_KEY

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

verify_publisher() {
  local signature
  signature=$(codesign --display --verbose=4 "$1" 2>&1)
  if ! grep -Fxq "Authority=Developer ID Application: Mustro, Inc ($APPLE_TEAM_ID)" <<< "$signature"; then
    printf 'Expected the Mustro Developer ID Application signature on %s.\n' "$1" >&2
    return 1
  fi
}

codesign --verify --strict --verbose=2 "$dmg"
verify_publisher "$dmg"

notary_exit=0
receipt="$scratch/notary-result.json"
xcrun notarytool submit "$dmg" "${notary_auth[@]}" \
  --wait --timeout 25m --output-format json > "$receipt" || notary_exit=$?
submission_id=$(node -p 'require(process.argv[1]).id || ""' "$receipt" 2>/dev/null || true)
if [[ -n "$submission_id" ]]; then
  xcrun notarytool log "$submission_id" "${notary_auth[@]}" || true
fi
if [[ -f "$key_path" ]]; then
  unlink "$key_path"
fi
if [[ "$notary_exit" != 0 ]]; then
  exit "$notary_exit"
fi
node -e '
  const receipt = require(process.argv[1])
  console.log(JSON.stringify({ id: receipt.id, status: receipt.status }))
  if (receipt.status !== "Accepted") process.exit(1)
' "$receipt"
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
codesign --verify --strict --verbose=2 "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=4 "$dmg"

mkdir "$mount_dir"
hdiutil attach "$dmg" -readonly -nobrowse -mountpoint "$mount_dir"
mounted=1
app="$mount_dir/ForgeMaestro.app"
codesign --verify --deep --strict --verbose=2 "$app"
verify_publisher "$app"
verify_publisher "$app/Contents/Resources/bin/uv"
spctl --assess --type execute --verbose=4 "$app"
MAESTRO_SMOKE=1 "$app/Contents/MacOS/ForgeMaestro"
node scripts/smoke-mcp.mjs "$app/Contents/MacOS/ForgeMaestro" "$app/Contents/Resources"

(cd release && shasum -a 256 "${dmg##*/}" > SHA256SUMS-mac)
