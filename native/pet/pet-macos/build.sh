#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$DIR/antigravity-pet-macos"

SRCS=(
  "$DIR/Geometry.swift"
  "$DIR/Shaders.swift"
  "$DIR/SpriteAssets.swift"
  "$DIR/State.swift"
  "$DIR/PetView.swift"
  "$DIR/main.swift"
)

MOD_CACHE="/tmp/agpet-swift-mod-cache"
mkdir -p "$MOD_CACHE"

METALLIB_SWIFT="/tmp/agpet-precompiled-metallib.swift"
rm -f "$METALLIB_SWIFT" /tmp/agpet-shaders.metal /tmp/agpet-shaders.air /tmp/agpet-shaders.metallib
if xcrun --find metal >/dev/null 2>&1 && xcrun --find metallib >/dev/null 2>&1; then
  python3 - "$DIR/Shaders.swift" /tmp/agpet-shaders.metal <<'PY'
import re, sys
src = open(sys.argv[1], "r", encoding="utf-8").read()
m = re.search(r'let\s+METAL_SHADERS_SOURCE\s*=\s*"""\n(.*?)\n"""', src, re.S)
if not m:
    raise SystemExit("METAL_SHADERS_SOURCE not found")
open(sys.argv[2], "w", encoding="utf-8").write(m.group(1) + "\n")
PY
  if xcrun -sdk macosx metal -mmacosx-version-min=13.0 -c /tmp/agpet-shaders.metal -o /tmp/agpet-shaders.air \
    && xcrun -sdk macosx metallib /tmp/agpet-shaders.air -o /tmp/agpet-shaders.metallib; then
    python3 - /tmp/agpet-shaders.metallib "$METALLIB_SWIFT" <<'PY'
import sys
data = open(sys.argv[1], "rb").read()
chunks = [", ".join(str(b) for b in data[i:i+24]) for i in range(0, len(data), 24)]
with open(sys.argv[2], "w", encoding="utf-8") as out:
    out.write("let PRECOMPILED_METALLIB_BYTES: [UInt8] = [\n")
    for c in chunks:
        out.write("    " + c + ",\n")
    out.write("]\n")
PY
    echo "Embedded precompiled metallib ($(wc -c < /tmp/agpet-shaders.metallib | tr -d ' ') bytes)"
  fi
fi
if [[ ! -f "$METALLIB_SWIFT" ]]; then
  echo "let PRECOMPILED_METALLIB_BYTES: [UInt8] = []" > "$METALLIB_SWIFT"
fi
SRCS+=("$METALLIB_SWIFT")
INFO_PLIST="/tmp/agpet-info.plist"
cat > "$INFO_PLIST" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key>
  <string>com.l245t.antigravity-pet</string>
  <key>CFBundleName</key>
  <string>Antigravity Pet</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key>
  <true/>
</dict>
</plist>
PLIST
PLIST_FLAGS=(-Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$INFO_PLIST")
trap 'rm -f "$METALLIB_SWIFT" "$INFO_PLIST" /tmp/agpet-shaders.metal /tmp/agpet-shaders.air /tmp/agpet-shaders.metallib' EXIT

if [[ "${1:-}" == "--universal" ]]; then
  swiftc -O -whole-module-optimization -module-cache-path "$MOD_CACHE" -target arm64-apple-macosx13.0 "${SRCS[@]}" \
    "${PLIST_FLAGS[@]}" -framework AppKit -framework Metal -framework QuartzCore -framework IOKit -o "${OUT}-arm64"
  swiftc -O -whole-module-optimization -module-cache-path "$MOD_CACHE" -target x86_64-apple-macosx13.0 "${SRCS[@]}" \
    "${PLIST_FLAGS[@]}" -framework AppKit -framework Metal -framework QuartzCore -framework IOKit -o "${OUT}-x86_64"
  lipo -create "${OUT}-arm64" "${OUT}-x86_64" -output "$OUT"
  rm -f "${OUT}-arm64" "${OUT}-x86_64"
  strip -x "$OUT"
else
  swiftc -O -whole-module-optimization -module-cache-path "$MOD_CACHE" "${SRCS[@]}" \
    "${PLIST_FLAGS[@]}" -framework AppKit -framework Metal -framework QuartzCore -framework IOKit -o "$OUT"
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
