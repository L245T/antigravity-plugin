#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This script is for macOS only." >&2
  exit 1
fi

CONFIG_DIR="${HOME}/Library/Application Support/antigravity-plugin"
RUNTIME_DIR="${CONFIG_DIR}/runtime"
HELPER_PLIST="${HOME}/Library/LaunchAgents/com.antigravity-plugin.helper.plist"
AUTOSTART_PLIST="${HOME}/Library/LaunchAgents/com.antigravity-plugin.autostart.plist"

APP_EXE=""
if [[ -f "${CONFIG_DIR}/installation.json" ]]; then
  APP_EXE="$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("appExe",""))' "${CONFIG_DIR}/installation.json" 2>/dev/null || true)"
  CUSTOM_RUNTIME="$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("runtimeDir",""))' "${CONFIG_DIR}/installation.json" 2>/dev/null || true)"
  if [[ -n "${CUSTOM_RUNTIME}" && -d "${CUSTOM_RUNTIME}" ]]; then
    RUNTIME_DIR="${CUSTOM_RUNTIME}"
  fi
fi
if [[ -z "${APP_EXE}" || ! -x "${APP_EXE}" ]]; then
  for candidate in "/Applications/Antigravity.app/Contents/MacOS/Antigravity" "${HOME}/Applications/Antigravity.app/Contents/MacOS/Antigravity"; do
    if [[ -x "${candidate}" ]]; then
      APP_EXE="${candidate}"
      break
    fi
  done
fi

if [[ -n "${APP_EXE}" && -f "${RUNTIME_DIR}/macos/desktop.cjs" ]]; then
  ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" -e 'require(process.argv[1]).restoreIntegration().catch(()=>{});' "${RUNTIME_DIR}/macos/desktop.cjs" >/dev/null 2>&1 || true
fi

if [[ -n "${APP_EXE}" && -f "${RUNTIME_DIR}/macos/launcher.cjs" ]]; then
  ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${RUNTIME_DIR}/macos/launcher.cjs" --stop >/dev/null 2>&1 || true
fi

for plist in "${HELPER_PLIST}" "${AUTOSTART_PLIST}"; do
  if [[ -f "${plist}" ]]; then
    launchctl bootout "gui/$(id -u)" "${plist}" >/dev/null 2>&1 || launchctl unload "${plist}" >/dev/null 2>&1 || true
    rm -f "${plist}"
  fi
done

rm -f "${CONFIG_DIR}/launcher.sock"

echo "Antigravity Plugin for macOS helper stopped and launch agents removed."
echo "Preferences and Gemini sessions were kept in:"
echo "  ${CONFIG_DIR}"
