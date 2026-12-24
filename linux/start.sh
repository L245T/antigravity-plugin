#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
NODE_BIN="$(command -v node)"

CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
CONFIG_DIR="${CONFIG_HOME}/antigravity-plugin"
RUNTIME_DIR="${DATA_HOME}/antigravity-plugin"
INSTALL_RECORD="${CONFIG_DIR}/installation.json"

SYNC_SOURCE=""
SYNC_KIND="bundle"

if [[ -f "${INSTALL_RECORD}" ]]; then
  RECORD_RUNTIME="$("${NODE_BIN}" -e 'const fs=require("node:fs");try{const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(d.runtimeDir||"");}catch{}' "${INSTALL_RECORD}")"
  RECORD_SOURCE="$("${NODE_BIN}" -e 'const fs=require("node:fs");try{const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(d.sourceDir||"");}catch{}' "${INSTALL_RECORD}")"
  RECORD_KIND="$("${NODE_BIN}" -e 'const fs=require("node:fs");try{const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(d.sourceKind||"source");}catch{}' "${INSTALL_RECORD}")"
  if [[ -n "${RECORD_RUNTIME}" ]]; then
    RUNTIME_DIR="${RECORD_RUNTIME}"
  fi
  if [[ -n "${RECORD_SOURCE}" && -f "${RECORD_SOURCE}/common/distribution.json" ]]; then
    SYNC_SOURCE="${RECORD_SOURCE}"
    SYNC_KIND="${RECORD_KIND}"
  fi
fi

if [[ -z "${SYNC_SOURCE}" && -f "${SCRIPT_ROOT}/common/distribution.json" && "${SCRIPT_ROOT}" != "${RUNTIME_DIR}" ]]; then
  SYNC_SOURCE="${SCRIPT_ROOT}"
  SYNC_KIND="bundle"
fi

if [[ -n "${SYNC_SOURCE}" ]]; then
  BOOTSTRAP_SCRIPT="${SYNC_SOURCE}/linux/bootstrap.cjs"
  if [[ ! -f "${BOOTSTRAP_SCRIPT}" ]]; then
    BOOTSTRAP_SCRIPT="${SCRIPT_DIR}/bootstrap.cjs"
  fi
  if [[ -f "${BOOTSTRAP_SCRIPT}" ]]; then
    "${NODE_BIN}" "${BOOTSTRAP_SCRIPT}" \
      --source "${SYNC_SOURCE}" \
      --runtime-dir "${RUNTIME_DIR}" \
      --config-dir "${CONFIG_DIR}" \
      --node-bin "${NODE_BIN}" \
      --source-kind "${SYNC_KIND}"
  fi
fi

INSTALL_JS="${RUNTIME_DIR}/linux/installation.cjs"
if [[ ! -f "${INSTALL_JS}" ]]; then
  INSTALL_JS="${SCRIPT_DIR}/installation.cjs"
fi

APPIMAGE_BIN="$("${NODE_BIN}" -e '
const discovery = require(process.argv[1]);
discovery.discover().then((info) => {
  process.stdout.write(info.executable);
}).catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
' "${INSTALL_JS}")"

APP_RESTART_JS="${RUNTIME_DIR}/common/app-restart.cjs"
if [[ -f "${APP_RESTART_JS}" ]]; then
  "${NODE_BIN}" -e 'try{require(process.argv[1]).recordLoadedHostSnapshot({configDir:process.argv[2],rootDir:process.argv[3],platform:"linux",pid:Number(process.argv[4])});}catch{}' \
    "${APP_RESTART_JS}" "${CONFIG_DIR}" "${RUNTIME_DIR}" "$$" || true
fi

exec "${APPIMAGE_BIN}" --remote-debugging-address=127.0.0.1 --remote-debugging-port=0 "$@"
