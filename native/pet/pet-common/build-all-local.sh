#!/usr/bin/env bash
# 一键本机编译全部 3 端 × 6 架构原生桌宠并打包 + 生成 SHA256SUMS.txt
# 依赖：macOS 本机 swiftc + Docker (OrbStack/Docker Desktop)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/pet-dist"
mkdir -p "$DIST"

echo "==> [1/4] macOS Universal (arm64 + x86_64)"
bash "$ROOT/pet-macos/build.sh" --universal
cp "$ROOT/pet-macos/antigravity-pet-macos" "$DIST/antigravity-pet-darwin-universal"

echo "==> [2/4] Windows x64 + arm64 (mstorsjo/llvm-mingw)"
docker run --rm -v "$ROOT:/work" mstorsjo/llvm-mingw:latest bash -lc '
set -e
for pair in "x86_64-w64-mingw32:antigravity-pet-win32-x64.exe" "aarch64-w64-mingw32:antigravity-pet-win32-arm64.exe"; do
  TRIPLE="${pair%%:*}"
  OUT="/work/pet-dist/${pair##*:}"
  "${TRIPLE}-clang++" -std=c++20 -O2 -Os -municode -mwindows -static -I/work/pet-common /work/pet-windows/main.cpp -ld3d11 -ldxgi -ld3dcompiler -ldcomp -ld2d1 -ldwrite -luser32 -lgdi32 -lole32 -luuid -o "$OUT"
  "${TRIPLE}-strip" --strip-unneeded "$OUT"
done
'

echo "==> [3/4] Linux arm64 (ubuntu:22.04)"
docker run --rm --platform linux/arm64 -v "$ROOT:/work" ubuntu:22.04 bash -lc '
export DEBIAN_FRONTEND=noninteractive
sed -i "s|http://ports.ubuntu.com|http://mirrors.ustc.edu.cn|g" /etc/apt/sources.list
apt-get -o Acquire::ForceIPv4=true update -qq && apt-get -o Acquire::ForceIPv4=true install -y -qq --no-install-recommends g++ pkg-config libx11-dev libxext-dev libxrandr-dev libegl1-mesa-dev libgles2-mesa-dev libcairo2-dev libpango1.0-dev >/dev/null
g++ -std=c++20 -O2 -Os -flto -Wall -Wextra -I/work/pet-common /work/pet-linux/main.cpp $(pkg-config --cflags --libs x11 xext xrandr egl glesv2 cairo pangocairo) -o /work/pet-dist/antigravity-pet-linux-arm64
strip --strip-unneeded /work/pet-dist/antigravity-pet-linux-arm64
'

echo "==> [4/4] Linux x64 (ubuntu:22.04)"
docker run --rm --platform linux/amd64 -v "$ROOT:/work" ubuntu:22.04 bash -lc '
export DEBIAN_FRONTEND=noninteractive
sed -i "s|http://archive.ubuntu.com|http://mirrors.ustc.edu.cn|g; s|http://security.ubuntu.com|http://mirrors.ustc.edu.cn|g" /etc/apt/sources.list
apt-get -o Acquire::ForceIPv4=true update -qq && apt-get -o Acquire::ForceIPv4=true install -y -qq --no-install-recommends g++ pkg-config libx11-dev libxext-dev libxrandr-dev libegl1-mesa-dev libgles2-mesa-dev libcairo2-dev libpango1.0-dev >/dev/null
g++ -std=c++20 -O2 -Os -flto -Wall -Wextra -I/work/pet-common /work/pet-linux/main.cpp $(pkg-config --cflags --libs x11 xext xrandr egl glesv2 cairo pangocairo) -o /work/pet-dist/antigravity-pet-linux-x64
strip --strip-unneeded /work/pet-dist/antigravity-pet-linux-x64
'

cd "$DIST"
tar -czf darwin-universal-binary.tar.gz antigravity-pet-darwin-universal
tar -czf linux-arm64-binary.tar.gz antigravity-pet-linux-arm64
tar -czf linux-x64-binary.tar.gz antigravity-pet-linux-x64
zip -q -j win32-x64-binary.zip antigravity-pet-win32-x64.exe
zip -q -j win32-arm64-binary.zip antigravity-pet-win32-arm64.exe
shasum -a 256 darwin-universal-binary.tar.gz linux-x64-binary.tar.gz linux-arm64-binary.tar.gz win32-x64-binary.zip win32-arm64-binary.zip > SHA256SUMS.txt
ls -lh *.tar.gz *.zip
cat SHA256SUMS.txt
