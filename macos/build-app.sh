#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

OUTPUT_DIR="${REPO_ROOT}/output"
APP_NAME="Antigravity (Customized).app"
APP_PATH=""
SOURCE_SYNC_DIR=""
SIGN_IDENTITY=""
CREATE_DMG=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --output)
      OUTPUT_DIR="${2:-}"
      shift 2
      ;;
    --app-path)
      APP_PATH="${2:-}"
      shift 2
      ;;
    --source-sync)
      SOURCE_SYNC_DIR="${2:-${REPO_ROOT}}"
      shift 2
      ;;
    --sign)
      SIGN_IDENTITY="${2:-}"
      shift 2
      ;;
    --dmg)
      CREATE_DMG=1
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./macos/build-app.sh [options]

Builds a standalone, self-installing "Antigravity (Customized).app" bundle.
Double-clicking the built app automatically installs or updates the plugin
runtime and LaunchAgent when needed, then launches Antigravity.

Options:
  --output <dir>         Directory to write the .app (default: ./output)
  --app-path <path>      Optional official Antigravity.app path to copy icon.icns from
  --source-sync <dir>    Optional local git repo path for launch-time incremental sync
  --sign <identity>      Optional codesign identity (e.g. "Developer ID Application: ...")
  --dmg                  Also package a drag-and-drop .dmg alongside the .app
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
  echo "This build script is for macOS only." >&2
  exit 1
fi

NODE_BIN="$(command -v node || true)"
if [[ -z "${NODE_BIN}" ]]; then
  for candidate in "${APP_PATH}" "/Applications/Antigravity.app" "${HOME}/Applications/Antigravity.app"; do
    if [[ -n "${candidate}" && -x "${candidate}/Contents/MacOS/Antigravity" ]]; then
      NODE_BIN="${candidate}/Contents/MacOS/Antigravity"
      break
    fi
  done
fi
if [[ -z "${NODE_BIN}" ]]; then
  echo "Neither node nor Antigravity.app was found to copy manifest files." >&2
  exit 1
fi

VERSION="$(ELECTRON_RUN_AS_NODE=1 "${NODE_BIN}" -e 'process.stdout.write(require(process.argv[1]).suite)' "${REPO_ROOT}/common/versions.cjs")"

mkdir -p "${OUTPUT_DIR}"
BUNDLE_PATH="${OUTPUT_DIR}/${APP_NAME}"
PLUGIN_DIR="${BUNDLE_PATH}/Contents/Resources/plugin"

rm -rf "${BUNDLE_PATH}"
mkdir -p "${BUNDLE_PATH}/Contents/MacOS" "${PLUGIN_DIR}"

# Copy official icon.icns if available, else generate a fallback icns from assets/icons/antigravity.png.
ICON_SRC=""
for candidate in "${APP_PATH}" "/Applications/Antigravity.app" "${HOME}/Applications/Antigravity.app"; do
  if [[ -n "${candidate}" && -f "${candidate}/Contents/Resources/icon.icns" ]]; then
    ICON_SRC="${candidate}/Contents/Resources/icon.icns"
    break
  fi
done
if [[ -n "${ICON_SRC}" ]]; then
  cp "${ICON_SRC}" "${BUNDLE_PATH}/Contents/Resources/icon.icns"
elif command -v sips >/dev/null 2>&1 && command -v iconutil >/dev/null 2>&1 && [[ -f "${REPO_ROOT}/assets/icons/antigravity.png" ]]; then
  TMP_ICONSET="$(mktemp -d)/icon.iconset"
  mkdir -p "${TMP_ICONSET}"
  for sz in 16 32 128 256 512; do
    sips -z "${sz}" "${sz}" "${REPO_ROOT}/assets/icons/antigravity.png" --out "${TMP_ICONSET}/icon_${sz}x${sz}.png" >/dev/null 2>&1 || true
    sips -z "$((sz * 2))" "$((sz * 2))" "${REPO_ROOT}/assets/icons/antigravity.png" --out "${TMP_ICONSET}/icon_${sz}x${sz}@2x.png" >/dev/null 2>&1 || true
  done
  iconutil -c icns "${TMP_ICONSET}" -o "${BUNDLE_PATH}/Contents/Resources/icon.icns" >/dev/null 2>&1 || true
  rm -rf "$(dirname "${TMP_ICONSET}")"
fi

# Embed the verified plugin payload inside Contents/Resources/plugin/.
ELECTRON_RUN_AS_NODE=1 "${NODE_BIN}" -e '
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
  fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o755 });
  fs.copyFileSync(src, dst);
  fs.chmodSync(dst, outRel.endsWith(".sh") ? 0o755 : 0o644);
}
' "${REPO_ROOT}" "${PLUGIN_DIR}"

if [[ -n "${SOURCE_SYNC_DIR}" ]]; then
  printf '%s\n' "${SOURCE_SYNC_DIR}" > "${BUNDLE_PATH}/Contents/Resources/source-sync.txt"
fi

cat > "${BUNDLE_PATH}/Contents/Info.plist" <<EOF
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
  <string>${VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSMicrophoneUsageDescription</key>
  <string>Antigravity needs access to your microphone for Voice mode.</string>
  <key>NSAudioCaptureUsageDescription</key>
  <string>This app needs access to audio capture.</string>
</dict>
</plist>
EOF

cat > "${BUNDLE_PATH}/Contents/MacOS/AntigravityCustomized" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RESOURCES_DIR="$(cd "${SELF_DIR}/../Resources" && pwd)"
BUNDLED_PLUGIN="${RESOURCES_DIR}/plugin"
CONFIG_DIR="${HOME}/Library/Application Support/antigravity-plugin"
RUNTIME_DIR="${CONFIG_DIR}/runtime"

show_alert() {
  local title="$1"
  local message="$2"
  /usr/bin/osascript -e "display alert \"${title}\" message \"${message}\" as critical" >/dev/null 2>&1 || true
}

APP_EXE=""
if [[ -f "${CONFIG_DIR}/installation.json" ]]; then
  SAVED_EXE="$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("appExe",""))' "${CONFIG_DIR}/installation.json" 2>/dev/null || true)"
  if [[ -n "${SAVED_EXE}" && -x "${SAVED_EXE}" ]]; then
    APP_EXE="${SAVED_EXE}"
  fi
fi

if [[ -z "${APP_EXE}" ]]; then
  for candidate in "/Applications/Antigravity.app/Contents/MacOS/Antigravity" "${HOME}/Applications/Antigravity.app/Contents/MacOS/Antigravity"; do
    if [[ -x "${candidate}" ]]; then
      APP_EXE="${candidate}"
      break
    fi
  done
fi

if [[ -z "${APP_EXE}" ]]; then
  show_alert "Antigravity Not Found" "Please install the official Google Antigravity app in /Applications first, then reopen Antigravity (Customized)."
  exit 1
fi

SOURCE_DIR="${BUNDLED_PLUGIN}"
SOURCE_KIND="bundle"
if [[ -f "${RESOURCES_DIR}/source-sync.txt" ]]; then
  LOCAL_REPO="$(head -n 1 "${RESOURCES_DIR}/source-sync.txt" | tr -d '\r\n')"
  if [[ -n "${LOCAL_REPO}" && -f "${LOCAL_REPO}/macos/bootstrap.cjs" && -f "${LOCAL_REPO}/common/distribution.json" ]]; then
    SOURCE_DIR="${LOCAL_REPO}"
    SOURCE_KIND="source"
  fi
fi

BOOTSTRAP_SCRIPT="${SOURCE_DIR}/macos/bootstrap.cjs"
if [[ ! -f "${BOOTSTRAP_SCRIPT}" ]]; then
  BOOTSTRAP_SCRIPT="${BUNDLED_PLUGIN}/macos/bootstrap.cjs"
fi

if [[ -f "${BOOTSTRAP_SCRIPT}" ]]; then
  ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${BOOTSTRAP_SCRIPT}" \
    --source "${SOURCE_DIR}" \
    --source-kind "${SOURCE_KIND}" \
    --app-exe "${APP_EXE}" \
    --config-dir "${CONFIG_DIR}"
fi

exec env ELECTRON_RUN_AS_NODE=1 "${APP_EXE}" "${RUNTIME_DIR}/macos/launcher.cjs" --launch
EOF
chmod 755 "${BUNDLE_PATH}/Contents/MacOS/AntigravityCustomized"

if [[ -n "${SIGN_IDENTITY}" ]]; then
  codesign --force --deep --options runtime --timestamp --sign "${SIGN_IDENTITY}" "${BUNDLE_PATH}"
  codesign --verify --deep --strict "${BUNDLE_PATH}"
  echo "Signed bundle with: ${SIGN_IDENTITY}"
fi

echo "Built standalone self-installing app:"
echo "  ${BUNDLE_PATH}"

if [[ "${CREATE_DMG}" -eq 1 ]]; then
  DMG_NAME="Antigravity-Customized-${VERSION}-macos.dmg"
  DMG_PATH="${OUTPUT_DIR}/${DMG_NAME}"
  STAGE_DIR="$(mktemp -d)"
  trap 'rm -rf "${STAGE_DIR}"' EXIT
  cp -R "${BUNDLE_PATH}" "${STAGE_DIR}/"
  ln -s /Applications "${STAGE_DIR}/Applications"
  rm -f "${DMG_PATH}"
  hdiutil create -volname "Antigravity (Customized) ${VERSION}" -srcfolder "${STAGE_DIR}" -ov -format UDZO "${DMG_PATH}" >/dev/null
  if [[ -n "${SIGN_IDENTITY}" ]]; then
    codesign --force --timestamp --sign "${SIGN_IDENTITY}" "${DMG_PATH}"
  fi
  echo "Created DMG:"
  echo "  ${DMG_PATH}"
fi
