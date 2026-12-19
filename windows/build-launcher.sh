#!/usr/bin/env bash
# Builds standalone, self-installing Windows GUI launchers (win32-x64 & win32-arm64)
# directly on macOS via Go cross-compilation (zero external dependencies).
# Embeds all files from common/distribution.json (including Certum-signed windows/*.ps1).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LAUNCHER_DIR="${REPO_ROOT}/native/launcher-windows"
OUT_DIR="${REPO_ROOT}/output"
ARCHS="amd64 arm64"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --output) OUT_DIR="$2"; shift 2 ;;
    --arch) ARCHS="$2"; shift 2 ;;
    -h|--help)
      cat <<'EOF'
Usage: ./windows/build-launcher.sh [options]

Options:
  --output <dir>         Output directory (default: ./output)
  --arch "<amd64|arm64>" Target GOARCH list (default: "amd64 arm64")
EOF
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

command -v go >/dev/null 2>&1 || { echo "ERROR: Go is required to cross-compile Windows launcher." >&2; exit 1; }
command -v node >/dev/null 2>&1 || { echo "ERROR: Node.js is required to stage distribution.json." >&2; exit 1; }

VERSION="$(node -e 'process.stdout.write(require(process.argv[1]).suite)' "${REPO_ROOT}/common/versions.cjs")"
mkdir -p "${OUT_DIR}"

STAGE_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "${STAGE_DIR}"
  rm -f "${LAUNCHER_DIR}/payload.zip" "${LAUNCHER_DIR}/version.txt" \
        "${LAUNCHER_DIR}/rsrc_windows_amd64.syso" "${LAUNCHER_DIR}/rsrc_windows_arm64.syso"
}
trap cleanup EXIT

echo "==> Staging Windows distribution payload (v${VERSION}) ..."
node -e '
const fs = require("node:fs");
const path = require("node:path");
const repo = process.argv[1];
const dest = process.argv[2];
const manifest = JSON.parse(fs.readFileSync(path.join(repo, "common/distribution.json"), "utf8"));
const entries = [...manifest.common, ...manifest.windows, "windows/install.ps1"];
for (const rel of entries) {
  const src = path.join(repo, rel);
  const dst = path.join(dest, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}
if (!fs.existsSync(path.join(dest, "windows/install.ps1"))) {
  throw new Error("Missing windows/install.ps1 in staged Windows launcher payload");
}
' "${REPO_ROOT}" "${STAGE_DIR}"

# Build embedded payload.zip
(cd "${STAGE_DIR}" && zip -q -r -9 "${LAUNCHER_DIR}/payload.zip" .)
printf '%s\n' "${VERSION}" > "${LAUNCHER_DIR}/version.txt"

ICON_PNG="${REPO_ROOT}/assets/icons/antigravity.png"

for goarch in ${ARCHS}; do
  label="x64"
  [[ "${goarch}" == "arm64" ]] && label="arm64"
  out_exe="${OUT_DIR}/Antigravity-Customized-${VERSION}-win32-${label}.exe"
  syso="${LAUNCHER_DIR}/rsrc_windows_${goarch}.syso"

  echo "==> Generating PE icon & manifest resource (${goarch}) ..."
  (cd "${LAUNCHER_DIR}" && go run ./cmd/genrsrc -icon "${ICON_PNG}" -arch "${goarch}" -out "${syso}")

  echo "==> Cross-compiling Windows GUI launcher (win32-${label}) ..."
  (
    cd "${LAUNCHER_DIR}"
    CGO_ENABLED=0 GOOS=windows GOARCH="${goarch}" \
      go build -trimpath -ldflags="-s -w -H=windowsgui" -o "${out_exe}" .
  )
  rm -f "${syso}"
  ls -lh "${out_exe}"
  file "${out_exe}"
done

echo "Built Windows self-installing GUI launchers in ${OUT_DIR}"
