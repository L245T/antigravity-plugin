<p align="center">
  <img src="assets/logos/antigravity.svg?v=1.2.1" width="84" align="middle" alt="Antigravity logo">
  &nbsp;&nbsp;
  <img src="assets/logos/gemini.png" width="58" align="middle" alt="Gemini logo">
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# 🧩 Antigravity Plugin for macOS

[![Version 1.24.1](https://img.shields.io/badge/version-1.24.1-blue)](CHANGELOG.md)
[![Checks](https://github.com/L245T/antigravity-plugin-macos/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/L245T/antigravity-plugin-macos/actions/workflows/checks.yml)
[![macOS verified](https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-blue)](macos/README.md)
[![Upstream Linux & Windows](https://img.shields.io/badge/Linux%20%26%20Windows-upstream%20repo-lightgrey)](https://github.com/Riccardo-Vecchi/antigravity-plugin)
[![Unofficial](https://img.shields.io/badge/Google-unofficial-lightgrey)](NOTICE.md)
[![License 0BSD](https://img.shields.io/badge/license-0BSD-blue)](LICENSE)

**Unofficial macOS port & enhanced fork** of [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) for the Google Antigravity desktop app on **macOS (Apple Silicon `arm64` & Intel `x64`)**. Requires the official Antigravity macOS app to be installed separately — the official `Antigravity.app` bundle, Apple code signature, and conversation database are **never modified**.

> [!NOTE]
> - All customizations, UI restyling, and live testing in this fork target **macOS** (while shared UI code lives in `common/`). For **Linux** and **Windows**, please use the upstream project: [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin).
> - Independent open-source project, not affiliated with or endorsed by Google. Antigravity and Gemini names and logos belong to Google. See [NOTICE](NOTICE.md).

## 🖥️ Platforms

| Platform | Repository | Status |
| --- | --- | --- |
| 🍎 macOS (Apple Silicon `arm64` & Intel `x64`) | **This repository** ([macOS Guide](macos/README.md)) | **Live verified** on macOS + Antigravity 2.36.0 |
| 🐧 Linux x86-64 | [Upstream (`Riccardo-Vecchi/antigravity-plugin`)](https://github.com/Riccardo-Vecchi/antigravity-plugin) | Maintained upstream ([Linux Guide](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/linux/README.md)) |
| <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64 | [Upstream (`Riccardo-Vecchi/antigravity-plugin`)](https://github.com/Riccardo-Vecchi/antigravity-plugin) | Maintained upstream ([Windows Guide](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/windows/README.md)) |

## 🔀 Differences from Upstream (`Riccardo-Vecchi/antigravity-plugin`)

All changes in this fork are designed and verified for **macOS**:

| Area | Upstream (`antigravity-plugin`) | This Fork (`antigravity-plugin-macos`) |
| --- | --- | --- |
| **macOS Platform Port** | Linux & Windows only | Full macOS port (`macos/`): LaunchAgent helper & autostart, Dock & menu bar tray icon sync, Chrome DevTools MCP browser discovery, universal `cua-driver` (`arm64` + `x64`), and Unix socket 104-byte path compatibility |
| **Computer Use on macOS** | Not supported | Native macOS universal binary (`cua-driver mcp --direct`, no `CuaDriver.app` needed), Redux `mcpServerStatesApi` detection fix, and one-click **Accessibility** & **Screen Recording** System Settings buttons |
| **Native macOS UI & Light Mode** | Custom dark-biased cards & controls | Restyled to match native macOS Antigravity grouped cards with `(plugin)` badges; fixed light-mode dark blocks; unified `28px` composer/header button heights; calm native **Context Window** popup |
| **Gemini View Switching** | Cold-loads Gemini on first click; in-page return button | **Silent background Gemini prewarm** (default ON) for instant switching; top-bar button toggles dynamically between **Gemini** and **Antigravity** (hiding redundant in-page return button) |
| **i18n & Native App Localization** | Follows `<html lang>` (plugin controls only; no selector) | Native pill dropdown (`System` / `简体中文` / `繁體中文` / `English`), system-language priority, **446+ native Antigravity UI strings + dynamic chat chrome** (step summaries, diff bar, permissions, settings, shortcuts), and reversible **Agent Planning & Title Language Sync** via `~/.gemini/GEMINI.md` |
| **Plugin Updates** | Linux & Windows releases from upstream repo | Independent `L245T/antigravity-plugin-macos` updater supporting `darwin-universal` via `launchctl` hot-restart and automatic rollback |
| **Documentation** | English only | Complete trilingual docs (**English**, **简体中文**, **繁體中文** with Taiwan phrasing) + auto-localized setup guide links inside Settings |

## ✨ Features

- **Embedded Gemini with Instant Prewarm & Top-Bar Toggle**: Switch between Antigravity and Gemini in the same window via the top-bar button (morphs between **Gemini** and **Antigravity**) or custom shortcut (default `Ctrl+Alt+G`). Silent background prewarm avoids 5–10s cold-start waits; external links open in your default browser.
- **Full Plugin + Native App i18n (`zh-CN` / `zh-TW` / `en`)**: Dropdown selector under **Settings → Appearance → Language** prioritizing system display language. Localizes both plugin controls and 446+ native Antigravity UI elements (sidebar, settings, permissions, shortcuts, composer placeholder, diff bar, and step summaries) safely and reversibly, plus optional **Sync agent planning & title language**.
- **Optional Computer Use (`Cua Driver 0.68.0`)**: Guided setup for **Entire desktop** or **Selected apps** with SHA-256 verification, 7-point connection diagnostics, and macOS Accessibility / Screen Recording quick-open buttons. [Setup guide](docs/COMPUTER_USE.md).
- **Extension-Free External Browser**: Detects Chrome, Brave, Edge, Vivaldi, Opera, and Chromium in `/Applications` and `~/Applications` and connects via Google's official `chrome-devtools-mcp` reusing your existing logins. [Setup guide](docs/BROWSER_USE.md).
- **Model, Reasoning Effort & Multi-Agent Controls**: Split model and stepped reasoning-effort slider with per-model memory, Favorites/Hidden/Ordering/Shortcuts in **Manage models**, and quick 🐝 **Swarm** / 🚀 **Boost** / **Teamwork** toggle.
- **Live Quota & Native-Style Context Window**: Standalone **View Usage** popup from the sidebar and a restrained, native-styled **Context Window & Token Budget** breakdown with one-click `/compact` insertion. [Details](docs/CONTEXT_BUDGET.md).
- **Artifact Library, Project Icons & Sidebar Modes**: Offline **Library** with previews for images, PDF, Office, Markdown, media, HTML, and 3D models ([details](docs/LIBRARY.md)); custom project icons/emoji/colors; Expanded, Compact, and **Expand on hover** sidebar modes.
- **Dynamic Dock & Menu Bar Icons, Autostart & Updates**: Fixed Antigravity/Gemini or Dynamic view-following Dock and menu bar icons, LaunchAgent autostart, and verified automatic/manual updates. [Update guide](docs/UPDATES.md).

## 📸 Screenshots

<table width="100%">
  <tr>
    <th width="50%">Enhanced Antigravity UI</th>
    <th width="50%">Gemini in the same window</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/antigravity-demo.png?v=1.22.0" width="560" alt="Antigravity with compact sidebar, Swarm active, and effort controls"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/gemini-demo.png" width="560" alt="Gemini embedded in the same window"></td>
  </tr>
  <tr>
    <th width="50%">Application and tray icons</th>
    <th width="50%">Startup and autostart</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/preferences.png" width="560" alt="Fixed Antigravity or Gemini icons and Dynamic mode"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/startup.png" width="560" alt="Startup view, remember last view and desktop autostart"></td>
  </tr>
  <tr>
    <th width="50%">Library of generated artifacts</th>
    <th width="50%">Computer use</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/library.png?v=1.10.1" width="560" alt="Interactive 3D viewer inside Library"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/computer-use.png?v=1.11.0" width="560" alt="Computer use settings with desktop access controls"></td>
  </tr>
</table>

## 🚀 Installation

### 🍎 macOS (Apple Silicon & Intel)

Install the **latest official** [Antigravity app for macOS](https://antigravity.google/download) first. No separate Node.js installation is required at runtime (uses Antigravity's bundled Electron Node runtime).

```bash
git clone https://github.com/L245T/antigravity-plugin-macos.git
cd antigravity-plugin-macos
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

- **Subsequent launches**: Open **Antigravity (Customized)** from Spotlight (`Cmd+Space`) or `~/Applications/Antigravity (Customized).app`, or run `./macos/start.sh`.
- **Update / redeploy local changes**: Run `./macos/install.sh` (hot-reloads the helper and UI into running Antigravity).
- **Disable / uninstall helper**: Run `./macos/disable.sh` (preserves preferences and Gemini sessions).
- See [macOS Guide](macos/README.md) for custom app paths (`--app-path`), Dock/tray icons, and permissions.

### 🐧 Linux & <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows

Please install from the upstream repository **[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)**:

- **Linux**: [Upstream Linux installation guide](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/linux/README.md)
- **Windows**: [Upstream Windows installation guide](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/windows/README.md)

## 📚 Documentation

- [macOS Guide](macos/README.md) · [简体中文](macos/README.zh-CN.md) · [繁體中文](macos/README.zh-TW.md)
- [Computer Use Setup](docs/COMPUTER_USE.md) · [简体中文](docs/zh/COMPUTER_USE.md) · [繁體中文](docs/zh-TW/COMPUTER_USE.md)
- [External Browser](docs/BROWSER_USE.md) · [简体中文](docs/zh/BROWSER_USE.md) · [繁體中文](docs/zh-TW/BROWSER_USE.md)
- [Configuration Reference](docs/CONFIGURATION.md) · [简体中文](docs/zh/CONFIGURATION.md) · [繁體中文](docs/zh-TW/CONFIGURATION.md)
- [Context Window & Token Budget](docs/CONTEXT_BUDGET.md) · [简体中文](docs/zh/CONTEXT_BUDGET.md) · [繁體中文](docs/zh-TW/CONTEXT_BUDGET.md)
- [Artifact Library](docs/LIBRARY.md) · [简体中文](docs/zh/LIBRARY.md) · [繁體中文](docs/zh-TW/LIBRARY.md)
- [Plugin Updates](docs/UPDATES.md) · [简体中文](docs/zh/UPDATES.md) · [繁體中文](docs/zh-TW/UPDATES.md)
- [Privacy & Data Boundaries](docs/PRIVACY.md) · [简体中文](docs/zh/PRIVACY.md) · [繁體中文](docs/zh-TW/PRIVACY.md)

## 🛠️ Development & Verification

`common/` contains the shared runtime, localization catalogs, and UI controllers; `macos/` contains the macOS platform adapters and scripts; `common/distribution.json` defines deployed files. Run tests with `node --test tests/*.test.cjs`. See [Contributing](https://github.com/L245T/antigravity-plugin-macos/blob/main/CONTRIBUTING.md) · [Developer guide](docs/DEVELOPMENT.md).

## 📜 License & Attribution

Originally created by [Riccardo Vecchi](https://github.com/Riccardo-Vecchi/antigravity-plugin) and ported/enhanced for macOS in this fork. Original integration code is licensed under [0BSD](LICENSE). Google branding is excluded; see [NOTICE](NOTICE.md).
