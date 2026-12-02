<p align="center">
  <img src="assets/logos/antigravity.svg?v=1.2.1" width="84" align="middle" alt="Antigravity logo">
  &nbsp;&nbsp;
  <img src="assets/logos/gemini.png" width="58" align="middle" alt="Gemini logo">
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# 🧩 Antigravity Plugin (Enhanced Cross-Platform Fork)

[![Version 1.26.0](https://img.shields.io/badge/version-1.26.0-blue)](CHANGELOG.md)
[![Checks](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml)
[![macOS verified](https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-blue)](macos/README.md)
[![Linux x86-64](https://img.shields.io/badge/Linux-x86--64-blue)](linux/README.md)
[![Windows 11 x64](https://img.shields.io/badge/Windows-11%20x64-blue)](windows/README.md)
[![Unofficial](https://img.shields.io/badge/Google-unofficial-lightgrey)](NOTICE.md)
[![License 0BSD](https://img.shields.io/badge/license-0BSD-blue)](LICENSE)

**Unofficial macOS port & cross-platform enhanced fork** of [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) for the Google Antigravity desktop app on **macOS (Apple Silicon `arm64` & Intel `x64`), Linux x86-64, and Windows 11 x64**. Requires the official Antigravity app to be installed separately — official binaries, code signatures, and conversation databases are **never modified**.

> [!NOTE]
> - All shared UI, localization, Gemini prewarm, Redux MCP detection, and launch-time self-install/sync enhancements work across **macOS, Linux, and Windows**. Live verification is performed on **macOS**; **Linux** and **Windows** adapters are covered by automated CI/unit tests and ready for target-machine verification.
> - Independent open-source project, not affiliated with or endorsed by Google. Antigravity and Gemini names and logos belong to Google. See [NOTICE](NOTICE.md).

## 🖥️ Platforms

| Platform | Guide | Status |
| --- | --- | --- |
| 🍎 macOS (Apple Silicon `arm64` & Intel `x64`) | [macOS Guide](macos/README.md) | **Live verified** on macOS + Antigravity 2.36.0 |
| 🐧 Linux x86-64 | [Linux Guide](linux/README.md) | **Ported & unit-tested** (all shared enhancements + `linux/bootstrap.cjs` & `linux/start.sh`) |
| <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64 | [Windows Guide](windows/README.md) | **Ported & unit-tested** (all shared enhancements + `windows/bootstrap.cjs` & `windows/start.ps1`) |

## 🛡️ Architecture & Trust Boundaries

<p align="center">
  <img src="docs/images/architecture.svg" alt="Electron Dual-Process Trust Boundary & Controlled Local Interfaces" width="100%">
</p>

- **Zero binary or traffic tampering**: The official Electron installer, `app.asar`, security fuses, OS code signature, credentials, and conversation database remain untouched; all cloud API & quota traffic stays direct over HTTPS to Google.
- **Strictly scoped local interfaces (`127.0.0.1`)**: Runs as a separate local companion process (`ELECTRON_RUN_AS_NODE=1`), attaching only to the verified top-level native main frame via Chromium CDP (8 allowlisted JSON bindings; zero privileged access in `<webview>` or preview `<iframe>`) and using an ephemeral Node Inspector (`--inspect=127.0.0.1:0`, closed immediately) for Dock/tray icons.
- **Reversible localization & native rule sync**: Native UI localization maps only allowlisted chrome strings (skipping user chat/code) with `WeakMap` rollback; Agent planning & initial title language uses Antigravity's native `~/.gemini/GEMINI.md` via an isolated `<!-- agpa-planning-language -->` block that is stripped cleanly when disabled.

## 🔀 Differences from Upstream (`Riccardo-Vecchi/antigravity-plugin`)

All shared enhancements below are available across **macOS, Linux, and Windows** (with macOS-specific adapters under `macos/`):

| Area | Upstream (`Riccardo-Vecchi/antigravity-plugin`) | This Fork (`L245T/antigravity-plugin`) |
| --- | --- | --- |
| **macOS Platform Port** | Linux & Windows only | Full macOS port (`macos/`): LaunchAgent helper & autostart, Dock & monochrome template menu bar icon sync, Chrome DevTools MCP browser discovery, universal `cua-driver` (`arm64` + `x64`), and Unix socket 104-byte path compatibility |
| **Launch-Time Self-Install & Source Sync** | Re-run installer manually after every update | Shared `common/bootstrap-core.cjs` engine with per-platform bootstrappers (`macos/bootstrap.cjs`, `windows/bootstrap.cjs`, `linux/bootstrap.cjs`): SHA-256 incremental sync on launch, anti-downgrade guard for in-app updates, self-installing macOS `.app` bundle, and `--source-sync` / `-SourceSync` across all 3 platforms |
| **Computer Use & Redux MCP Fix** | Linux & Windows; legacy React context check | Adds macOS universal `cua-driver mcp --direct` + quick-open Accessibility/Screen Recording buttons; fixes Antigravity 2.36.0 Redux (`mcpServerStatesApi`) server detection across all platforms |
| **Native Grouped UI & Light Mode** | Custom dark-biased cards & controls | Restyled to match native Antigravity grouped cards with localized plugin badges; fixed light-mode dark blocks; unified `28px` composer/header heights (left status `+` · 🐝 · context ring · live `tok/s` gauge; right actions model · frameless full-color permissions · mic · send); streamlined model rows with auto group dividers; dual **Orchestrator + Executor** spring-physics reasoning-effort dock with silent `Settings → Models` sync; flat **Context Window** & **Session Stats** popovers |
| **Local Usage Overview & Full Dashboard** | Sidebar quota popup only | Minimalist **Local Usage Overview Card** centered above the new-chat composer (6 KPIs, square-cell activity heatmap, localized classic-book token equivalents, collapsible bar, short-window auto-hide, **Settings → Application** toggle), **Full 53-Week Usage Dashboard** (Overview, Requests, Errors, Quota, Model Health Timeline on **View Usage** click; hover opens redesigned Quota popover), and 3-second instantaneous `tok/s` dynamic speedometer (`0–110 tok/s`) with automatic mid-turn refresh |
| **Gemini View Switching** | Cold-loads Gemini on first click; fixed top offset | **Silent background Gemini prewarm** (default ON) for instant switching + **bidirectional input auto-focus** (Gemini `<webview>` & Antigravity Lexical composer); dynamic top-bar toggle button; auto-measures native titlebar height across macOS, Windows, and Linux |
| **i18n & Native App Localization** | Follows `<html lang>` (plugin controls only; no selector) | Native pill dropdown (`System` / `简体中文` / `繁體中文` / `English`), system-language priority, **720+ zero-flicker native Antigravity UI strings** (live timers, 40+ step action verbs, tooltips, built-in `/` & `@` menus, Usage popup, and localized plugin badges), and reversible **Agent Planning & Title Language Sync** via `~/.gemini/GEMINI.md` (including Windows CRLF support) |
| **Optional Native UI Workarounds** | Not included | Cross-platform **Fix known native UI issues** toggle (default ON): clickable macOS media-lightbox top bar, post-confirmation-card blank-viewport scroll recovery, and sidebar conversation/project-folder right-click DOM menu redirect |
| **Plugin Updates & Trilingual Docs** | Linux & Windows English-only releases | Independent `L245T/antigravity-plugin` updater building `darwin-universal`, `linux-x64`, and `win32-x64` packages + complete trilingual docs (**English**, **简体中文**, **繁體中文**) across macOS, Linux, and Windows |

## ✨ Features

- **Embedded Gemini with Instant Prewarm & Bidirectional Auto-Focus**: Switch between Antigravity and Gemini in the same window via the top-bar button (morphs between **Gemini** and **Antigravity**) or custom shortcut (default `Ctrl+Alt+G`). Silent background prewarm avoids 5–10s cold-start waits, automatically focuses the active input box in both directions, and opens external links in your default browser.
- **Full Plugin + Native App i18n (`zh-CN` / `zh-TW` / `en`)**: Dropdown selector under **Settings → Appearance → Language** prioritizing system display language. Localizes both plugin controls (including Usage popup and plugin badges) and 720+ native Antigravity UI elements (sidebar, settings, permissions, shortcuts, composer placeholder, diff bar, live timers, step actions, tooltips, and built-in `/` & `@` menus) synchronously and reversibly, plus optional **Sync agent planning & title language**.
- **Optional Native UI Workarounds**: Reversible **Fix known native UI issues** toggle under **Settings → Application** (default ON) fixing macOS media-modal top-bar dragging, blank-viewport scroll shifts after confirmation cards, and sidebar conversation/project-folder right-click menus.
- **Optional Computer Use (`Cua Driver 0.68.0`)**: Guided setup for **Entire desktop** or **Selected apps** with SHA-256 verification, 7-point connection diagnostics, Redux MCP detection fix, and macOS Accessibility / Screen Recording quick-open buttons. [Setup guide](docs/COMPUTER_USE.md).
- **Extension-Free External Browser**: Auto-detects Chrome, Brave, Edge, Vivaldi, Opera, and Chromium across macOS, Linux, and Windows, connecting via Google's official `chrome-devtools-mcp` while reusing existing logins. [Setup guide](docs/BROWSER_USE.md).
- **Model, Dual Orchestrator/Executor Effort & Multi-Agent Controls**: Streamlined model picker with automatic group dividers and Favorites/Hidden/Ordering/Shortcuts in **Manage models**, dual **Orchestrator + Executor** Apple-style spring-physics reasoning-effort dock (2–5+ adaptive stops, silent `Settings → Models` sync) with per-model memory, frameless semantic-color permissions trigger, and quick 🐝 **Swarm** / 🚀 **Boost** / **Teamwork** toggle.
- **Local Usage Dashboard, Real-Time Throughput & Context Window**: Minimalist **Local Usage Overview Card** centered above new chats (6 KPIs, square-cell heatmap, localized book equivalents, auto-hides in short windows), **Full 53-Week Usage Dashboard** (Requests, Errors, Quota, Model Health Timeline via **View Usage** click; hover opens the Quota popover), neutral 0–110 `tok/s` dynamic speedometer gauge with 3-second live sampling & Session Stats sparkline, and a flat **Context Window** ring/popover with preserved inline compaction markers, `#turn` jump chips, and one-click `/compact` insertion. [Details](docs/CONTEXT_BUDGET.md).
- **Artifact Library, Project Icons & Sidebar Modes**: Offline **Library** with previews for images, PDF, Office, Markdown, media, HTML, and 3D models ([details](docs/LIBRARY.md)); custom project icons/emoji/colors; Expanded, Compact, and **Expand on hover** sidebar modes.
- **Dynamic Icons, Autostart & Verified Updates**: Fixed Antigravity/Gemini or Dynamic view-following app & tray icons (including monochrome template menu bar icons on macOS), desktop sign-in autostart, launch-time self-sync, and verified automatic/manual updates. [Update guide](docs/UPDATES.md).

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
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

- **Subsequent launches**: Open **Antigravity (Customized)** from Spotlight (`Cmd+Space`) or `~/Applications/Antigravity (Customized).app`, or run `./macos/start.sh`.
- **Auto-sync from local git repo on launch**: Pass `./macos/install.sh --source-sync` so reopening `Antigravity (Customized).app` incrementally syncs updated repo files without re-running `install.sh`.
- **Disable / uninstall helper**: Run `./macos/disable.sh` (preserves preferences and Gemini sessions).
- See [macOS Guide](macos/README.md) for custom app paths (`--app-path`), standalone `.app`/`.dmg` packaging, and permissions.

### 🐧 Linux x86-64

Install the latest official Antigravity AppImage and Node.js 22+ first.

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

- **Auto-sync on launch**: Run `./linux/install.sh --source-sync` and launch with `~/.local/share/antigravity-plugin/linux/start.sh` (or run `./linux/start.sh` directly from a repo/extracted folder for first-run self-install).
- **Disable**: Run `./linux/disable.sh`. See [Linux Guide](linux/README.md).

### <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64

Install the latest official Antigravity Windows x64 build first (no separate Node.js required).

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

- **Auto-sync on launch**: Pass `-SourceSync` (`.\windows\install.ps1 -SourceSync -Launch`) so launching **Antigravity (customized)** from the Start menu incrementally syncs updated repo files automatically. You can also run `.\windows\start.ps1 -Launch` directly for portable first-run self-install.
- **Disable**: Run `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`. See [Windows Guide](windows/README.md).

## 📚 Documentation

- [macOS Guide](macos/README.md) · [简体中文](macos/README.zh-CN.md) · [繁體中文](macos/README.zh-TW.md)
- [Linux Guide](linux/README.md) · [简体中文](linux/README.zh-CN.md) · [繁體中文](linux/README.zh-TW.md)
- [Windows Guide](windows/README.md) · [简体中文](windows/README.zh-CN.md) · [繁體中文](windows/README.zh-TW.md)
- [Computer Use Setup](docs/COMPUTER_USE.md) · [简体中文](docs/zh/COMPUTER_USE.md) · [繁體中文](docs/zh-TW/COMPUTER_USE.md)
- [External Browser](docs/BROWSER_USE.md) · [简体中文](docs/zh/BROWSER_USE.md) · [繁體中文](docs/zh-TW/BROWSER_USE.md)
- [Configuration Reference](docs/CONFIGURATION.md) · [简体中文](docs/zh/CONFIGURATION.md) · [繁體中文](docs/zh-TW/CONFIGURATION.md)
- [Context Window & Token Budget](docs/CONTEXT_BUDGET.md) · [简体中文](docs/zh/CONTEXT_BUDGET.md) · [繁體中文](docs/zh-TW/CONTEXT_BUDGET.md)
- [Artifact Library](docs/LIBRARY.md) · [简体中文](docs/zh/LIBRARY.md) · [繁體中文](docs/zh-TW/LIBRARY.md)
- [Plugin Updates](docs/UPDATES.md) · [简体中文](docs/zh/UPDATES.md) · [繁體中文](docs/zh-TW/UPDATES.md)
- [Privacy & Data Boundaries](docs/PRIVACY.md) · [简体中文](docs/zh/PRIVACY.md) · [繁體中文](docs/zh-TW/PRIVACY.md)

## 🛠️ Development & Verification

`common/` contains the shared runtime, localization catalogs, bootstrap core, and UI controllers; `macos/`, `linux/`, and `windows/` contain platform adapters, bootstrappers, and scripts; `common/distribution.json` defines deployed files. Run tests with `node --test tests/*.test.cjs`. See [Contributing](https://github.com/L245T/antigravity-plugin/blob/main/CONTRIBUTING.md) · [Developer guide](docs/DEVELOPMENT.md).

## 📜 License & Attribution

Originally created by [Riccardo Vecchi](https://github.com/Riccardo-Vecchi/antigravity-plugin), ported to macOS and enhanced across macOS, Linux, and Windows in this fork. Original integration code is licensed under [0BSD](LICENSE). Google branding is excluded; see [NOTICE](NOTICE.md).

### Acknowledgements

This project builds directly on upstream open-source work and draws functional/UX inspiration from the Antigravity community (all UI, telemetry, and interaction code added in this repository are independently implemented to match Antigravity's native minimalist design and read-only boundaries):

- [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) — original upstream plugin architecture, cross-platform foundation, and core integrations
- [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) — local usage dashboard, 53-week heatmap, context/cache & throughput telemetry concepts, and localization coverage inspiration
- [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) — new-chat local usage overview card and compact HUD telemetry inspiration
