#!/usr/bin/env bash
# Antigravity Pet — macOS Local 6-Architecture Cross-Compile & Packaging Script
# Builds:
#   - macOS Universal (arm64 + x86_64) via native swiftc + lipo
#   - Windows x64 & arm64 via llvm-mingw (clang++ cross-compiler on macOS)
#   - Linux x64 & arm64 via Docker (ubuntu:20.04 multi-arch + g++-10, GLIBC <= 2.31)
# Supports --repack-only to re-archive & recompute SHA256SUMS.txt after Certum / Apple signing!

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

OUT_DIR="${REPO_ROOT}/output/pet-release"
ONLY="all"
LLVM_MINGW_DIR="${LLVM_MINGW_DIR:-}"
APPLE_SIGN="${AGPET_SIGN_IDENTITY:-}"
REPACK_ONLY=0
SKIP_TEST=0
SKIP_MACOS=0
SKIP_WINDOWS=0
SKIP_LINUX=0
SKIP_REPACK=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --output) OUT_DIR="$2"; shift 2 ;;
    --only) ONLY="$2"; shift 2 ;;
    --llvm-mingw) LLVM_MINGW_DIR="$2"; shift 2 ;;
    --apple-sign) APPLE_SIGN="$2"; shift 2 ;;
    --repack-only) REPACK_ONLY=1; shift ;;
    --skip-test) SKIP_TEST=1; shift ;;
    --skip-macos) SKIP_MACOS=1; shift ;;
    --skip-windows) SKIP_WINDOWS=1; shift ;;
    --skip-linux) SKIP_LINUX=1; shift ;;
    --skip-repack) SKIP_REPACK=1; shift ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/build-pet-all-local.sh [options]

Options:
  --output <dir>         Output directory (default: ./output/pet-release)
  --only <target>        all | macos | windows | linux (default: all)
  --skip-test            Skip C++20 core unit tests
  --skip-macos           Skip macOS Universal build
  --skip-windows         Skip Windows x64/arm64 cross-compile
  --skip-linux           Skip Linux x64/arm64 Docker build
  --skip-repack          Skip re-archiving & SHA256SUMS.txt generation
  --llvm-mingw <dir>     Path to llvm-mingw root (containing bin/x86_64-w64-mingw32-clang++)
  --apple-sign <id>      Optional Apple Developer ID Application identity for macOS binary
  --repack-only          Skip compilation; re-zip/tar binaries from <output>/unpacked and regenerate SHA256SUMS.txt
EOF
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

UNPACKED="${OUT_DIR}/unpacked"
mkdir -p "${OUT_DIR}" "${UNPACKED}"

resolve_mingw_tool() {
  local tool="$1"
  if [[ -n "${LLVM_MINGW_DIR}" && -x "${LLVM_MINGW_DIR}/bin/${tool}" ]]; then
    echo "${LLVM_MINGW_DIR}/bin/${tool}"
    return 0
  fi
  for cand in \
    "/opt/homebrew/opt/llvm-mingw/bin/${tool}" \
    "/usr/local/opt/llvm-mingw/bin/${tool}" \
    "${HOME}/.local/llvm-mingw/bin/${tool}"; do
    if [[ -x "${cand}" ]]; then
      echo "${cand}"
      return 0
    fi
  done
  if command -v "${tool}" >/dev/null 2>&1; then
    command -v "${tool}"
    return 0
  fi
  return 1
}

repack_archives() {
  echo "==> Repacking platform archives & generating SHA256SUMS.txt ..."
  # Strip macOS extended attributes and disable AppleDouble (._*) entries in tarballs
  if command -v xattr >/dev/null 2>&1; then
    xattr -cr "${UNPACKED}" 2>/dev/null || true
  fi
  if [[ -f "${UNPACKED}/antigravity-pet-darwin-universal" ]]; then
    COPYFILE_DISABLE=1 tar --no-xattrs -czf "${OUT_DIR}/darwin-universal-binary.tar.gz" -C "${UNPACKED}" antigravity-pet-darwin-universal 2>/dev/null \
      || COPYFILE_DISABLE=1 tar -czf "${OUT_DIR}/darwin-universal-binary.tar.gz" -C "${UNPACKED}" antigravity-pet-darwin-universal
  fi
  if [[ -f "${UNPACKED}/antigravity-pet-win32-x64.exe" ]]; then
    rm -f "${OUT_DIR}/win32-x64-binary.zip"
    (cd "${UNPACKED}" && zip -q -9 "${OUT_DIR}/win32-x64-binary.zip" antigravity-pet-win32-x64.exe)
  fi
  if [[ -f "${UNPACKED}/antigravity-pet-win32-arm64.exe" ]]; then
    rm -f "${OUT_DIR}/win32-arm64-binary.zip"
    (cd "${UNPACKED}" && zip -q -9 "${OUT_DIR}/win32-arm64-binary.zip" antigravity-pet-win32-arm64.exe)
  fi
  if [[ -f "${UNPACKED}/antigravity-pet-linux-x64" ]]; then
    COPYFILE_DISABLE=1 tar --no-xattrs -czf "${OUT_DIR}/linux-x64-binary.tar.gz" -C "${UNPACKED}" antigravity-pet-linux-x64 2>/dev/null \
      || COPYFILE_DISABLE=1 tar -czf "${OUT_DIR}/linux-x64-binary.tar.gz" -C "${UNPACKED}" antigravity-pet-linux-x64
  fi
  if [[ -f "${UNPACKED}/antigravity-pet-linux-arm64" ]]; then
    COPYFILE_DISABLE=1 tar --no-xattrs -czf "${OUT_DIR}/linux-arm64-binary.tar.gz" -C "${UNPACKED}" antigravity-pet-linux-arm64 2>/dev/null \
      || COPYFILE_DISABLE=1 tar -czf "${OUT_DIR}/linux-arm64-binary.tar.gz" -C "${UNPACKED}" antigravity-pet-linux-arm64
  fi

  # Verify tarballs contain zero AppleDouble (._*) files (avoid pipe + grep -q under set -o pipefail)
  for tb in darwin-universal-binary.tar.gz linux-x64-binary.tar.gz linux-arm64-binary.tar.gz; do
    if [[ -f "${OUT_DIR}/${tb}" ]]; then
      local listing
      listing="$(tar -tzf "${OUT_DIR}/${tb}")"
      if printf '%s\n' "${listing}" | grep -E '(^|/)\._' >/dev/null; then
        echo "ERROR: AppleDouble (._*) entry detected in ${tb}!" >&2
        exit 1
      fi
    fi
  done

  (
    cd "${OUT_DIR}"
    local files=()
    for f in \
      darwin-universal-binary.tar.gz \
      linux-x64-binary.tar.gz \
      linux-arm64-binary.tar.gz \
      win32-x64-binary.zip \
      win32-arm64-binary.zip; do
      [[ -f "${f}" ]] && files+=("${f}")
    done
    if [[ ${#files[@]} -gt 0 ]]; then
      shasum -a 256 "${files[@]}" > SHA256SUMS.txt
      echo "--- SHA256SUMS.txt ---"
      cat SHA256SUMS.txt
    fi
  )
}

if [[ "${REPACK_ONLY}" -eq 1 ]]; then
  repack_archives
  exit 0
fi

if [[ "${SKIP_TEST}" -eq 0 ]]; then
  echo "==> [1/4] Running C++20 shared core unit tests ..."
  clang++ -std=c++20 -O2 -Wall -Wextra -Werror \
    "${REPO_ROOT}/native/pet/pet-common/test_core.cpp" \
    -o /tmp/agpet-test-core
  /tmp/agpet-test-core
  rm -f /tmp/agpet-test-core
else
  echo "==> [1/4] Skipping C++20 shared core unit tests (--skip-test)."
fi

if [[ "${SKIP_MACOS}" -eq 0 && ( "${ONLY}" == "all" || "${ONLY}" == "macos" ) ]]; then
  echo "==> [2/4] Building macOS Universal (arm64 + x86_64) ..."
  AGPET_SIGN_IDENTITY="${APPLE_SIGN}" bash "${REPO_ROOT}/native/pet/pet-macos/build.sh" --universal
  cp "${REPO_ROOT}/native/pet/pet-macos/antigravity-pet-macos" "${UNPACKED}/antigravity-pet-darwin-universal"
  chmod 755 "${UNPACKED}/antigravity-pet-darwin-universal"
else
  echo "==> [2/4] Skipping macOS Universal build."
fi

if [[ "${SKIP_WINDOWS}" -eq 0 && ( "${ONLY}" == "all" || "${ONLY}" == "windows" ) ]]; then
  echo "==> [3/4] Cross-compiling Windows x64 & arm64 via llvm-mingw ..."
  CXX_X64="$(resolve_mingw_tool x86_64-w64-mingw32-clang++ || true)"
  CXX_ARM64="$(resolve_mingw_tool aarch64-w64-mingw32-clang++ || true)"
  if [[ -n "${CXX_X64}" && -n "${CXX_ARM64}" ]]; then
    WIN_SRC="${REPO_ROOT}/native/pet/pet-windows/main.cpp"
    WIN_COMMON_FLAGS=(
      -std=c++20 -O2 -Os -DNDEBUG -DUNICODE -D_UNICODE
      -municode -mwindows
      -static -static-libgcc -static-libstdc++
      -Wl,--gc-sections
    )
    WIN_LIBS=(
      -ld3d11 -ldxgi -ld3dcompiler -ldcomp -ld2d1 -ldwrite
      -luser32 -lgdi32 -lole32 -luuid
    )

    echo "  -> win32-x64 (${CXX_X64})"
    "${CXX_X64}" "${WIN_COMMON_FLAGS[@]}" "${WIN_SRC}" "${WIN_LIBS[@]}" \
      -o "${UNPACKED}/antigravity-pet-win32-x64.exe"
    echo "  -> win32-arm64 (${CXX_ARM64})"
    "${CXX_ARM64}" "${WIN_COMMON_FLAGS[@]}" "${WIN_SRC}" "${WIN_LIBS[@]}" \
      -o "${UNPACKED}/antigravity-pet-win32-arm64.exe"
  elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    echo "  -> local llvm-mingw not found; using Docker image mstorsjo/llvm-mingw:latest"
    docker run --rm \
      -v "${REPO_ROOT}/native/pet:/src:ro" \
      -v "${UNPACKED}:/out" \
      mstorsjo/llvm-mingw:latest bash -lc '
        set -euo pipefail
        for pair in "x86_64-w64-mingw32:antigravity-pet-win32-x64.exe" "aarch64-w64-mingw32:antigravity-pet-win32-arm64.exe"; do
          TRIPLE="${pair%%:*}"
          OUT="/out/${pair##*:}"
          echo "  -> ${pair}"
          "${TRIPLE}-clang++" -std=c++20 -O2 -Os -DNDEBUG -DUNICODE -D_UNICODE \
            -municode -mwindows -static -Wl,--gc-sections \
            -I/src/pet-common /src/pet-windows/main.cpp \
            -ld3d11 -ldxgi -ld3dcompiler -ldcomp -ld2d1 -ldwrite \
            -luser32 -lgdi32 -lole32 -luuid -o "${OUT}"
          "${TRIPLE}-strip" --strip-unneeded "${OUT}"
        done
      '
  else
    cat >&2 <<'EOF'
ERROR: Neither local llvm-mingw nor Docker is available on this Mac!
Install llvm-mingw or start Docker Desktop / OrbStack with mstorsjo/llvm-mingw:latest.
EOF
    exit 1
  fi
  ls -lh "${UNPACKED}/antigravity-pet-win32-x64.exe" "${UNPACKED}/antigravity-pet-win32-arm64.exe"
else
  echo "==> [3/4] Skipping Windows x64 & arm64 build."
fi

if [[ "${SKIP_LINUX}" -eq 0 && ( "${ONLY}" == "all" || "${ONLY}" == "linux" ) ]]; then
  echo "==> [4/4] Building Linux x64 & arm64 via Docker (ubuntu:20.04 + g++-10, GLIBC <= 2.31) ..."
  if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
    echo "ERROR: Docker is not running. Start Docker Desktop / OrbStack first, or pass --only macos|windows." >&2
    exit 1
  fi

  for pair in "linux/amd64:antigravity-pet-linux-x64" "linux/arm64:antigravity-pet-linux-arm64"; do
    plat="${pair%%:*}"
    out_name="${pair##*:}"
    echo "  -> ${plat} => ${out_name}"
    docker run --rm --platform "${plat}" \
      -v "${REPO_ROOT}/native/pet:/src:ro" \
      -v "${UNPACKED}:/out" \
      ubuntu:20.04 bash -lc "
        set -euo pipefail
        export DEBIAN_FRONTEND=noninteractive
        apt-get update -qq >/dev/null
        apt-get install -y --no-install-recommends -qq g++-10 binutils pkg-config libx11-dev libxext-dev libxrandr-dev libegl1-mesa-dev libgles2-mesa-dev libcairo2-dev libpango1.0-dev >/dev/null
        g++-10 -std=c++20 -O2 -Wall -Wextra -static-libstdc++ -static-libgcc /src/pet-linux/main.cpp -o /out/${out_name} \
          \$(pkg-config --cflags --libs x11 xext xrandr egl glesv2 cairo pangocairo) -lpthread
        strip /out/${out_name}
        max_glibc=\$(objdump -T /out/${out_name} | grep -oE 'GLIBC_[0-9]+\.[0-9]+(\.[0-9]+)?' | sort -Vu | tail -n 1 || true)
        echo \"     max GLIBC symbol: \${max_glibc:-none}\"
        if objdump -T /out/${out_name} | grep -E 'GLIBCXX_' >/dev/null; then
          echo 'ERROR: unexpected dynamic GLIBCXX dependency!' >&2
          exit 1
        fi
        if objdump -T /out/${out_name} | grep -E 'eglGetPlatformDisplay' >/dev/null; then
          echo 'ERROR: unexpected direct eglGetPlatformDisplay link dependency!' >&2
          exit 1
        fi
      "
  done
  ls -lh "${UNPACKED}/antigravity-pet-linux-x64" "${UNPACKED}/antigravity-pet-linux-arm64"
else
  echo "==> [4/4] Skipping Linux x64 & arm64 build."
fi

if [[ "${SKIP_REPACK}" -eq 0 ]]; then
  repack_archives
else
  echo "==> Skipping repack & SHA256SUMS.txt (--skip-repack)."
fi
echo "DONE! Unpacked binaries: ${UNPACKED}"
echo "Next: run ./scripts/sign-windows-simplysign.sh to sign Windows binaries, then re-run with --repack-only."
