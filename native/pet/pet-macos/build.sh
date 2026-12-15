#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$DIR/antigravity-pet-macos"

SRCS=(
  "$DIR/Geometry.swift"
  "$DIR/Shaders.swift"
  "$DIR/State.swift"
  "$DIR/PetView.swift"
  "$DIR/main.swift"
)

MOD_CACHE="/tmp/agpet-swift-mod-cache"
mkdir -p "$MOD_CACHE"

if [[ "${1:-}" == "--universal" ]]; then
  swiftc -O -whole-module-optimization -module-cache-path "$MOD_CACHE" -target arm64-apple-macosx13.0 "${SRCS[@]}" \
    -framework AppKit -framework Metal -framework QuartzCore -framework IOKit -o "${OUT}-arm64"
  swiftc -O -whole-module-optimization -module-cache-path "$MOD_CACHE" -target x86_64-apple-macosx13.0 "${SRCS[@]}" \
    -framework AppKit -framework Metal -framework QuartzCore -framework IOKit -o "${OUT}-x86_64"
  lipo -create "${OUT}-arm64" "${OUT}-x86_64" -output "$OUT"
  rm -f "${OUT}-arm64" "${OUT}-x86_64"
  strip -x "$OUT"
else
  swiftc -O -whole-module-optimization -module-cache-path "$MOD_CACHE" "${SRCS[@]}" \
    -framework AppKit -framework Metal -framework QuartzCore -framework IOKit -o "$OUT"
  strip -x "$OUT"
fi

if [[ -n "${AGPET_SIGN_IDENTITY:-}" ]]; then
  codesign --force --options runtime --timestamp \
    --identifier "${AGPET_SIGN_ID:-com.l245t.antigravity-pet}" \
    --sign "$AGPET_SIGN_IDENTITY" \
    "$OUT"
else
  codesign --force --sign - "$OUT"
fi

ls -lh "$OUT"
file "$OUT"
