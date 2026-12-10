<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# Antigravity Plugin on macOS

Full macOS guide for [Antigravity Plugin](../README.en.md) (originally derived from [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) and now maintained independently) on Apple Silicon (`arm64`) and Intel (`x64`) Macs.

## Requirements

- Official **Google Antigravity** macOS app installed at `/Applications/Antigravity.app` (or `~/Applications/Antigravity.app`).
- No separate Node.js installation is required at runtime — the helper uses Antigravity's bundled Electron Node runtime (`ELECTRON_RUN_AS_NODE=1`).
- The official `Antigravity.app` bundle, `app.asar`, code signature, and conversation database are **never modified**.

## Install

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

Useful installer options:

- `--app-path "/path/to/Antigravity.app"`: select a non-standard official app location.
- `--source-sync`: link `~/Applications/Antigravity (Customized).app` to your local git checkout so reopening the app incrementally syncs changed runtime files on launch (no need to re-run `install.sh` after pulling updates).
- `--no-app-wrapper` / `--no-launchd`: skip building the wrapper app or LaunchAgent.

### Standalone Self-Installing `.app` / `.dmg`

`Antigravity (Customized).app` embeds the plugin payload and `macos/bootstrap.cjs`. On first launch (or when updated), it installs/syncs into `~/Library/Application Support/antigravity-plugin/runtime` automatically while refusing to downgrade a newer runtime installed via in-app Plugin Updates.

```bash
./macos/build-app.sh --output ./dist --dmg
# Optional Apple Developer signing:
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## Launching Antigravity with the Plugin

After installation, launch **Antigravity (Customized)** from:

- **Spotlight** (`Cmd+Space` → `Antigravity (Customized)`)
- **Finder / Launchpad** (`~/Applications/Antigravity (Customized).app`)
- **Terminal**: `./macos/start.sh`

> [!NOTE]
> Opening the stock `/Applications/Antigravity.app` directly does not enable local remote debugging (`--remote-debugging-port=0`), so the plugin will not attach until Antigravity is started via **Antigravity (Customized)**. If stock Antigravity is already running, quit it (`Cmd+Q`) first, then open **Antigravity (Customized)**.

## Features on macOS

- **Native macOS UI & i18n**: Grouped card styling with `(plugin)` badges, light-mode polish, `System` / `简体中文` / `繁體中文` / `English` selector, 720+ native UI translations, and Agent planning/title language sync.
- **Instant Gemini switching**: Background silent prewarm (default ON) with a dynamic top-bar **Gemini / Antigravity** toggle.
- **Dynamic Dock & monochrome menu bar tray icons**: Attaches briefly via local loopback inspector (`--inspect=127.0.0.1:0`, closed immediately after setup) to update the Dock icon (`app.dock.setIcon`) and monochrome macOS template menu bar icon (`setTemplateImage(true)`).
- **Autostart & helper daemon**: Managed via user LaunchAgents (`com.antigravity-plugin.helper.plist` and `com.antigravity-plugin.autostart.plist`).
- **External browser**: Detects Brave, Chrome, Edge, Vivaldi, Opera, and Chromium in `/Applications` and `~/Applications` and connects via Chrome DevTools MCP without extensions.
- **Computer Use**: Downloads and verifies the official macOS universal `cua-driver` binary (`cua-driver-rs-0.73.6-darwin-universal-binary.tar.gz`) running via `cua-driver mcp --direct`, with one-click **Accessibility** and **Screen Recording** System Settings buttons. See [Computer Use Guide](../docs/en/COMPUTER_USE.md).
- **Plugin updates**: Verified `darwin-universal` updates from `L245T/antigravity-plugin` with `launchctl` restart and rollback. See [Plugin Updates](../docs/en/UPDATES.md).

## Data Locations

- Config & state: `~/Library/Application Support/antigravity-plugin/`
- Installed runtime: `~/Library/Application Support/antigravity-plugin/runtime/`
- Official Antigravity profile: `~/Library/Application Support/Antigravity/`
- LaunchAgents:
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`

## Disable / Stop

```bash
./macos/disable.sh
```

This stops the helper daemon, removes the LaunchAgents, and restores native icons while keeping your preferences and Gemini session.
