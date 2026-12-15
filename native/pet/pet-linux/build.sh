#!/usr/bin/env bash
# Pure native Linux build (supports both linux-x64 and linux-arm64)
# Build deps (Ubuntu/Debian):
#   sudo apt-get install -y g++ pkg-config libx11-dev libxext-dev libxrandr-dev libegl1-mesa-dev libgles2-mesa-dev libcairo2-dev libpango1.0-dev
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$DIR/antigravity-pet-linux"

g++ -std=c++20 -O2 -Os -flto -Wall -Wextra \
  -I"$DIR/../pet-common" \
  "$DIR/main.cpp" \
  $(pkg-config --cflags --libs x11 xext xrandr egl glesv2 cairo pangocairo) \
  -o "$OUT"

strip --strip-unneeded "$OUT"
ls -lh "$OUT"
file "$OUT"
