#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

APP_PATH=""
LAUNCH=0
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
INSTALL_DIR="${CONFIG_DIR}/runtime"
HELPER_LABEL="com.antigravity-plugin.helper"
HELPER_PLIST="${HOME}/Library/LaunchAgents/${HELPER_LABEL}.plist"

mkdir -p "${CONFIG_DIR}" "${INSTALL_DIR}"
chmod 700 "${CONFIG_DIR}" "${INSTALL_DIR}"

# Stop any previously running helper cleanly before replacing runtime files.
if [[ -f "${INSTALL_DIR}/macos/launcher.cjs" ]]; then
  ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${INSTALL_DIR}/macos/launcher.cjs" --stop >/dev/null 2>&1 || true
fi

# Deploy files listed in common/distribution.json (common + macos).
ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" -e '
const fs = require("node:fs");
const path = require("node:path");
const repo = process.argv[1];
const dest = process.argv[2];
const manifest = JSON.parse(fs.readFileSync(path.join(repo, "common/distribution.json"), "utf8"));
const entries = [...manifest.common, ...manifest.macos];
for (const rel of entries) {
  const mapping = Object.entries(manifest.mappings || {}).find(([prefix]) => rel.startsWith(prefix));
  const outRel = mapping ? mapping[1] + rel.slice(mapping[0].length) : rel;
  const src = path.join(repo, rel);
  const dst = path.join(dest, outRel);
  fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
  fs.copyFileSync(src, dst);
  fs.chmodSync(dst, outRel.endsWith(".sh") ? 0o700 : 0o600);
}
' "${REPO_ROOT}" "${INSTALL_DIR}"

# Write installation.json atomically.
ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" -e '
const fs = require("node:fs");
const path = require("node:path");
const configDir = process.argv[1];
const appExe = process.argv[2];
const target = path.join(configDir, "installation.json");
const tmp = target + "." + process.pid + ".tmp";
const record = { version: 1, appExe, nativeIconsSupported: true };
fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + "\n", { mode: 0o600 });
fs.renameSync(tmp, target);
' "${CONFIG_DIR}" "${APP_EXE}"

# Generate update receipt for integrity verification.
ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${INSTALL_DIR}/common/plugin-update-cli.cjs" receipt "${INSTALL_DIR}" >/dev/null 2>&1 || true

# Create ~/Applications/Antigravity (Customized).app wrapper for Spotlight/Dock launching.
if [[ "${NO_APP_WRAPPER}" -eq 0 ]]; then
  WRAPPER_APP="${HOME}/Applications/Antigravity (Customized).app"
  mkdir -p "${WRAPPER_APP}/Contents/MacOS" "${WRAPPER_APP}/Contents/Resources"
  if [[ -f "${APP_PATH}/Contents/Resources/icon.icns" ]]; then
    cp "${APP_PATH}/Contents/Resources/icon.icns" "${WRAPPER_APP}/Contents/Resources/icon.icns"
  fi
  cat > "${WRAPPER_APP}/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key>
  <string>Antigravity (Customized)</string>
  <key>CFBundleExecutable</key>
  <string>AntigravityCustomized</string>
  <key>CFBundleIconFile</key>
  <string>icon.icns</string>
  <key>CFBundleIdentifier</key>
  <string>com.antigravity-plugin.launcher</string>
  <key>CFBundleName</key>
  <string>Antigravity (Customized)</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
EOF
  cat > "${WRAPPER_APP}/Contents/MacOS/AntigravityCustomized" <<EOF
#!/usr/bin/env bash
set -euo pipefail
exec env ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${INSTALL_DIR}/macos/launcher.cjs" --launch
EOF
  chmod 755 "${WRAPPER_APP}/Contents/MacOS/AntigravityCustomized"
fi

# Install and start the launchd helper agent so the daemon stays ready.
if [[ "${NO_LAUNCHD}" -eq 0 ]]; then
  mkdir -p "${HOME}/Library/LaunchAgents"
  launchctl bootout "gui/$(id -u)" "${HELPER_PLIST}" >/dev/null 2>&1 || true
  cat > "${HELPER_PLIST}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${HELPER_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${APP_EXE}</string>
    <string>${INSTALL_DIR}/macos/launcher.cjs</string>
    <string>--watch</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>ELECTRON_RUN_AS_NODE</key>
    <string>1</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
</dict>
</plist>
EOF
  chmod 644 "${HELPER_PLIST}"
  launchctl bootstrap "gui/$(id -u)" "${HELPER_PLIST}" >/dev/null 2>&1 || launchctl load -w "${HELPER_PLIST}" >/dev/null 2>&1 || true
fi

echo "Antigravity Plugin for macOS installed to:"
echo "  ${INSTALL_DIR}"
if [[ "${NO_APP_WRAPPER}" -eq 0 ]]; then
  echo "Launcher app created at:"
  echo "  ${HOME}/Applications/Antigravity (Customized).app"
fi

if [[ "${LAUNCH}" -eq 1 ]]; then
  echo "Launching Antigravity (Customized)..."
  ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${INSTALL_DIR}/macos/launcher.cjs" --launch
fi
