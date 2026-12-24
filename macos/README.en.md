<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# macOS Installation & Usage Guide

Guide for [Antigravity Plugin](../README.en.md) on Apple Silicon (`arm64`) and Intel (`x64`) Macs.

## Prerequisites

- Official **Google Antigravity** macOS app installed (default location: `/Applications/Antigravity.app` or `~/Applications/Antigravity.app`).
- No separate Node.js installation needed — the background helper reuses the Electron Node runtime shipped inside Antigravity (`ELECTRON_RUN_AS_NODE=1`).
- The official `Antigravity.app`, `app.asar`, code signature, and conversation databases stay read-only at all times.

## Installation

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

Common flags:

- `--app-path "/path/to/Antigravity.app"`: Point to an official client installed in a custom location.
- `--source-sync`: Bind `~/Applications/Antigravity (Customized).app` to your local checkout. After pulling or editing source files, restarting the app or clicking **Hot reload** syncs incrementally without re-running `install.sh`.
- `--no-app-wrapper` / `--no-launchd`: Skip creating the wrapper `.app` or the background LaunchAgent.

### Building a Standalone `.app` / `.dmg`

`Antigravity (Customized).app` bundles the runtime and `macos/bootstrap.cjs`. On first launch or when files change, it syncs automatically to `~/Library/Application Support/antigravity-plugin/runtime` with downgrade protection (it never overwrites a newer version installed via in-app updates):

```bash
./macos/build-app.sh --output ./dist --dmg
# Sign with Apple Developer ID:
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## Daily Launch

After installation, start **Antigravity (Customized)** using any of these methods:

- Spotlight (`Cmd+Space`): type `Antigravity (Customized)`
- Finder: open `~/Applications/Antigravity (Customized).app`
- Terminal: run `./macos/start.sh`

> Launching the stock `/Applications/Antigravity.app` directly omits the local debugging flag (`--remote-debugging-port=0`), so the plugin will not attach. If the stock app is already open, quit it completely with `Cmd+Q` first, then launch `Antigravity (Customized)`.

## macOS-Specific Notes

- **8-language UI & thinking translation**: Follow System plus 8 UI languages, optional agent planning language sync, and rate-limit-aware paragraph translation via Google Translate when expanding thinking blocks.
- **Native 3D/2D desktop pet**: Standalone Swift + Metal 4×MSAA universal binary (`arm64` & `x64`, Apple Developer ID signed and notarized). Supports all four forms (Prism, Gemini Spark, Ferro, Mobius), four-point star subagent satellites, automatic 8fps pixel 2D fallback on battery, and single-click bubble focus back to the main window. Enabled by default; if missing, an onboarding prompt appears after launch.
- **Battery power-saving mode**: Independent switch under **Settings → Plugin → Power saving**. Uses `pmset` to detect battery power, then replaces backdrop blur with solid card colors, swaps 60fps sheen for a 2.2Hz stepped dot matrix and ellipsis, and throttles snow rendering and background polling.
- **Dynamic Dock & menu bar icons**: Briefly opens a loopback Inspector (`--inspect=127.0.0.1:0`, closed immediately after attach) at launch to keep the color Dock icon and monochrome template menu bar icon in sync.
- **Gemini Fusion (Experimental)**: Managed under **Settings → Plugin → Gemini Fusion**. Pre-warms the embedded Gemini page in the background by default; switching back to the main view updates the top-right button back to **Antigravity**.
- **Background helper & login autostart**: Managed through standard user LaunchAgents:
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **Computer Use**: Automatically downloads and verifies the official macOS universal binary `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz` and runs in direct mode. The settings page includes direct buttons to open **Accessibility** and **Screen & System Audio Recording** in System Settings. See [docs/en/COMPUTER_USE.md](../docs/en/COMPUTER_USE.md).
- **External Browser**: Auto-discovers Chrome, Brave, Edge, Vivaldi, Opera, and Chromium in `/Applications` and `~/Applications`, supporting both Playwright extension and remote debugging modes. See [docs/en/BROWSER_USE.md](../docs/en/BROWSER_USE.md).
- **Plugin updates**: Checks and installs signed `darwin-universal` releases from `L245T/antigravity-plugin` with automatic rollback. See [docs/en/UPDATES.md](../docs/en/UPDATES.md).

## Local Data Paths

- Plugin config & state: `~/Library/Application Support/antigravity-plugin/`
- Plugin runtime: `~/Library/Application Support/antigravity-plugin/runtime/`
- Official Antigravity data (read-only): `~/Library/Application Support/Antigravity/`

## Disabling & Restoring

```bash
./macos/disable.sh
```

This stops the background helper, removes the LaunchAgents, and restores stock icons while preserving your preferences and Gemini login session.
