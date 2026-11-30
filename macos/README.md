<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# Antigravity Plugin on macOS

**Experimental macOS port** of [Antigravity Plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) for Apple Silicon (`arm64`) and Intel (`x64`) Macs.

## Requirements

- Official **Google Antigravity** macOS app installed at `/Applications/Antigravity.app` (or `~/Applications/Antigravity.app`).
- No separate Node.js installation is required at runtime — the helper uses Antigravity's bundled Electron Node runtime (`ELECTRON_RUN_AS_NODE=1`).
- The official `Antigravity.app` bundle, `app.asar`, code signature, and conversation database are **never modified**.

## Install

```bash
git clone https://github.com/L245T/antigravity-plugin-macos.git
cd antigravity-plugin-macos
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

If Antigravity is installed in a non-standard location:

```bash
./macos/install.sh --app-path "/path/to/Antigravity.app" --launch
```

## Launching Antigravity with the Plugin

After installation, launch **Antigravity (Customized)** from:

- **Spotlight** (`Cmd+Space` → `Antigravity (Customized)`)
- **Finder / Launchpad** (`~/Applications/Antigravity (Customized).app`)
- **Terminal**: `./macos/start.sh`

> [!NOTE]
> Opening the stock `/Applications/Antigravity.app` directly does not enable local remote debugging (`--remote-debugging-port=0`), so the plugin will not attach until Antigravity is started via **Antigravity (Customized)**. If stock Antigravity is already running, quit it (`Cmd+Q`) first, then open **Antigravity (Customized)**.

## Features on macOS

- **Core UI & Gemini view**: Embedded Gemini view, model & reasoning-effort controls, Swarm/Boost/Teamwork selector, live usage popup, Context window & token budget, Artifact Library, compact/hover sidebar, and project icons/colors.
- **Dynamic Dock & Tray icons**: Attaches briefly via local loopback inspector (`--inspect=127.0.0.1:0`, closed immediately after setup) to update the macOS Dock icon (`app.dock.setIcon`) and menu bar tray icon.
- **Autostart**: Managed via `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`.
- **External browser**: Detects Brave, Chrome, Edge, Vivaldi, Opera, and Chromium in `/Applications` and `~/Applications` and connects via Chrome DevTools MCP without extensions.
- **Computer Use**: Downloads and verifies the official macOS universal `cua-driver` binary (`cua-driver-rs-0.68.0-darwin-universal-binary.tar.gz`). Grant **Accessibility** and **Screen Recording** permissions in **System Settings → Privacy & Security** when prompted.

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
