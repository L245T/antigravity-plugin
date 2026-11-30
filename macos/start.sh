#!/usr/bin/env bash
set -euo pipefail

CONFIG_DIR="${HOME}/Library/Application Support/antigravity-plugin"
INSTALL_DIR="${CONFIG_DIR}/runtime"

APP_EXE=""
if [[ -f "${CONFIG_DIR}/installation.json" ]]; then
  APP_EXE="$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("appExe",""))' "${CONFIG_DIR}/installation.json" 2>/dev/null || true)"
fi

if [[ -z "${APP_EXE}" || ! -x "${APP_EXE}" ]]; then
  echo "Antigravity executable not found. Run ./macos/install.sh first." >&2
  exit 1
fi

exec env ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${INSTALL_DIR}/macos/launcher.cjs" --launch
