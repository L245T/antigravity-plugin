#!/usr/bin/env bash
# Purely local macOS Developer ID signing & Apple notarization helper.
# Uses only the local macOS Keychain — NEVER exports or uploads private keys or credentials.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
BIN="${1:-$DIR/antigravity-pet-macos}"
BUNDLE_ID="${AGPET_SIGN_ID:-com.l245t.antigravity-pet}"
NOTARY_PROFILE="${AGPET_NOTARY_PROFILE:-antigravity-notary}"
DO_NOTARIZE=false

for arg in "$@"; do
  case "$arg" in
    --notarize) DO_NOTARIZE=true ;;
  esac
done

if [[ ! -f "$BIN" ]]; then
  echo "Binary not found: $BIN" >&2
  exit 1
fi

IDENTITY="${AGPET_SIGN_IDENTITY:-}"
if [[ -z "$IDENTITY" ]]; then
  IDENTITY="$(security find-identity -v -p codesigning | awk '/Developer ID Application:/ { print $2; exit }')"
fi

if [[ -z "$IDENTITY" ]]; then
  echo "No 'Developer ID Application' signing identity found in local Keychain." >&2
  exit 1
fi

echo "==> Signing with: $IDENTITY"
codesign --force --options runtime --timestamp \
  --identifier "$BUNDLE_ID" \
  --sign "$IDENTITY" \
  "$BIN"

echo "==> Verifying code signature:"
codesign --verify --strict --verbose=2 "$BIN"
codesign -dv --verbose=2 "$BIN" 2>&1 | grep -E "^(Identifier|Format|CodeDirectory|Authority|Timestamp|TeamIdentifier|Signature)" || true

if [[ "$DO_NOTARIZE" == "true" ]]; then
  TMP_ZIP="$(mktemp /tmp/antigravity-pet-notarize-XXXXXX.zip)"
  trap 'rm -f "$TMP_ZIP"' EXIT
  ditto -c -k --keepParent "$BIN" "$TMP_ZIP"
  echo "==> Submitting to Apple notarization service (keychain profile: $NOTARY_PROFILE)..."
  xcrun notarytool submit "$TMP_ZIP" --keychain-profile "$NOTARY_PROFILE" --wait
  echo "==> Notarization complete! Note: Apple registers the ticket online for standalone Mach-O binaries."
fi
