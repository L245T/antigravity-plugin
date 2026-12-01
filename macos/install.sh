#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

APP_PATH=""
LAUNCH=0
SOURCE_SYNC=0
NO_APP_WRAPPER=0
NO_LAUNCHD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --app-path)
      APP_PATH="${2:-}"
      shift 2
      ;;
    --launch)
      LAUNCH=1
      shift
      ;;
    --source-sync)
      SOURCE_SYNC=1
      shift
      ;;
    --no-app-wrapper)
      NO_APP_WRAPPER=1
      shift
      ;;
    --no-launchd)
      NO_LAUNCHD=1
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./macos/install.sh [options]

Options:
  --app-path <path>   Path to Antigravity.app (default: auto-detect)
  --launch            Launch Antigravity (Customized) after installation
  --source-sync       Link Antigravity (Customized).app to auto-sync from this repo on launch
  --no-app-wrapper    Skip creating ~/Applications/Antigravity (Customized).app
  --no-launchd        Skip installing the background launchd helper agent
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This installer is for macOS only." >&2
  exit 1
fi

if [[ -z "${APP_PATH}" ]]; then
  for candidate in "/Applications/Antigravity.app" "${HOME}/Applications/Antigravity.app"; do
    if [[ -x "${candidate}/Contents/MacOS/Antigravity" ]]; then
      APP_PATH="${candidate}"
      break
    fi
  done
fi

if [[ -z "${APP_PATH}" || ! -x "${APP_PATH}/Contents/MacOS/Antigravity" ]]; then
  echo "Official Antigravity.app not found." >&2
  echo "Install Antigravity first or pass --app-path /path/to/Antigravity.app." >&2
  exit 1
fi

APP_EXE="${APP_PATH}/Contents/MacOS/Antigravity"
CONFIG_DIR="${HOME}/Library/Application Support/antigravity-plugin"
RUNTIME_DIR="${CONFIG_DIR}/runtime"

BOOTSTRAP_ARGS=(
  --source "${REPO_ROOT}"
  --source-kind "source"
  --app-exe "${APP_EXE}"
  --config-dir "${CONFIG_DIR}"
)
if [[ "${NO_LAUNCHD}" -eq 1 ]]; then
  BOOTSTRAP_ARGS+=(--no-launchd)
fi

ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${REPO_ROOT}/macos/bootstrap.cjs" "${BOOTSTRAP_ARGS[@]}"

if [[ "${NO_APP_WRAPPER}" -eq 0 ]]; then
  mkdir -p "${HOME}/Applications"
  BUILD_ARGS=(--output "${HOME}/Applications" --app-path "${APP_PATH}")
  if [[ "${SOURCE_SYNC}" -eq 1 ]]; then
    BUILD_ARGS+=(--source-sync "${REPO_ROOT}")
  fi
  bash "${SCRIPT_DIR}/build-app.sh" "${BUILD_ARGS[@]}" >/dev/null
fi

echo "Antigravity Plugin for macOS installed to:"
echo "  ${RUNTIME_DIR}"
if [[ "${NO_APP_WRAPPER}" -eq 0 ]]; then
  echo "Self-installing launcher app created at:"
  echo "  ${HOME}/Applications/Antigravity (Customized).app"
  if [[ "${SOURCE_SYNC}" -eq 1 ]]; then
    echo "Launch-time source sync enabled for:"
    echo "  ${REPO_ROOT}"
  fi
fi

if [[ "${LAUNCH}" -eq 1 ]]; then
  echo "Launching Antigravity (Customized)..."
  ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${RUNTIME_DIR}/macos/launcher.cjs" --launch
fi
