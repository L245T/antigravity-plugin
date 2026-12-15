<p align="center">
  <img src="assets/logos/antigravity.svg?v=1.2.1" width="84" align="middle" alt="Antigravity logo">
  &nbsp;&nbsp;
  <img src="assets/logos/gemini.png" width="58" align="middle" alt="Gemini logo">
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# 🧩 Antigravity Plugin

[![Version 1.28.14](https://img.shields.io/badge/version-1.28.14-blue)](CHANGELOG.md)
[![Checks](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml)
[![macOS verified](https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-blue)](macos/README.en.md)
[![Linux x86-64](https://img.shields.io/badge/Linux-x86--64-blue)](linux/README.en.md)
[![Windows 11 x64](https://img.shields.io/badge/Windows-11%20x64-blue)](windows/README.en.md)
[![Unofficial](https://img.shields.io/badge/Google-unofficial-lightgrey)](NOTICE.md)
[![License 0BSD](https://img.shields.io/badge/license-0BSD-blue)](LICENSE)

**Unofficial cross-platform local enhancement plugin** for the Google Antigravity desktop app on **macOS (Apple Silicon `arm64` & Intel `x64`), Linux x86-64, and Windows 11 x64** (originally derived from [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) and now maintained as an independent repository). Requires the official Antigravity app to be installed separately — official binaries, code signatures, and conversation databases are **never modified**.

> [!NOTE]
> - **Upcoming Release Preview (`v1.29.0`)**: The `main` branch now includes the full source code for upcoming **`v1.29.0`**, featuring the standalone cross-platform native **3D/2D Desktop Pet** (100% open-source under [`native/pet/`](native/pet/) for macOS, Windows, and Linux), **Google Glow animations & theme-accented Subagent / Background Task titlebar badges**, a dedicated **Settings → Desktop pet** page with 100% native scrollbar alignment, **Google Flow anti-idle auto-follow-up**, and **Antigravity `2.40.1+` compatibility & mid-turn hot-reload pet sync**. The macOS universal binary is signed and Apple-notarized; formal `v1.29.0` release assets will be published once Windows open-source Authenticode signing (for Windows 11 Smart App Control / SmartScreen) is completed.
> - All shared UI, localization, Gemini prewarm, Redux MCP detection, and launch-time self-install/sync enhancements work across **macOS, Linux, and Windows**. Live verification is performed on **macOS**; **Linux** and **Windows** adapters are covered by automated CI/unit tests and ready for target-machine verification.
> - Independent open-source project, not affiliated with or endorsed by Google. Antigravity and Gemini names and logos belong to Google. See [NOTICE](NOTICE.md).

## 🖥️ Platforms

| Platform | Guide | Status |
| --- | --- | --- |
| 🍎 macOS (Apple Silicon `arm64` & Intel `x64`) | [macOS Guide](macos/README.en.md) | **Live verified** on macOS + Antigravity 2.40.1 |
| 🐧 Linux x86-64 | [Linux Guide](linux/README.en.md) | **Ported & unit-tested** (all shared enhancements + `linux/bootstrap.cjs` & `linux/start.sh`) |
| <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64 | [Windows Guide](windows/README.en.md) | **Ported & unit-tested** (all shared enhancements + `windows/bootstrap.cjs` & `windows/start.ps1`) |

## 🛡️ Architecture & Trust Boundaries

<p align="center">
  <img src="docs/images/architecture.svg" alt="Electron Dual-Process Trust Boundary & Controlled Local Interfaces" width="100%">
</p>

- **Zero binary or traffic tampering**: The official Electron installer, `app.asar`, security fuses, OS code signature, credentials, and conversation database remain untouched; all cloud API & quota traffic stays direct over HTTPS to Google.
- **Strictly scoped local interfaces (`127.0.0.1`)**: Runs as a separate local companion process (`ELECTRON_RUN_AS_NODE=1`), attaching only to the verified top-level native main frame via Chromium CDP (9 allowlisted JSON bindings; zero privileged access in `<webview>` or preview `<iframe>`) and using an ephemeral Node Inspector (`--inspect=127.0.0.1:0`, closed immediately) for Dock/tray icons.
- **Reversible localization & native rule sync**: Native UI localization maps only allowlisted chrome strings (skipping user chat/code) with `WeakMap` rollback; Agent planning language sync (default ON, zero extra latency) and optional initial conversation title sync (default OFF) are split into independent toggles backed by an isolated `<!-- agpa-planning-language -->` block in `~/.gemini/GEMINI.md` that is stripped cleanly when disabled.

## 🔀 Differences from Original Upstream (`Riccardo-Vecchi/antigravity-plugin`)

This repository originated from [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) and now evolves independently while selectively porting compatible upstream fixes. All shared enhancements below are available across **macOS, Linux, and Windows** (with macOS-specific adapters under `macos/`):

| Area | Original Upstream (`Riccardo-Vecchi/antigravity-plugin`) | This Repository (`L245T/antigravity-plugin`) |
| --- | --- | --- |
| **macOS Platform Port** | Recently added experimental macOS support | Live-verified full macOS adapter (`macos/`): LaunchAgent helper & autostart, Dock & monochrome template menu bar icon sync, standalone self-installing `.app`/`.dmg` packaging, Chrome DevTools MCP browser discovery, universal `cua-driver` (`arm64` + `x64`), and Unix socket 104-byte path compatibility |
| **Launch-Time Self-Install & Source Sync** | Re-run installer manually after every update | Shared `common/bootstrap-core.cjs` engine with per-platform bootstrappers (`macos/bootstrap.cjs`, `windows/bootstrap.cjs`, `linux/bootstrap.cjs`): SHA-256 incremental sync on launch, anti-downgrade guard for in-app updates, self-installing macOS `.app` bundle, and `--source-sync` / `-SourceSync` across all 3 platforms |
| **Computer Use & Redux MCP Fix** | Legacy React context check | Updated to Cua Driver `0.73.6` with macOS universal `cua-driver mcp --direct` + quick-open Accessibility/Screen Recording buttons; fixes Antigravity 2.36.0+ Redux (`mcpServerStatesApi`) server detection across all platforms |
| **Native Grouped UI & Responsive Layout** | Custom dark-biased cards & controls | Dedicated **Plugin** top-level Settings tab grouping Updates/Hot Reload, Gemini Integration, Extensions, and Native Compatibility & Fixes (keeping **Application → Startup** slim); dynamic `.agy-card` radius/padding/switch sync; unified `28px` composer controls with two-row responsive narrow layout; crisp light/dark `High` & `Extra High` contrast; streamlined progressive Subagent composer + **active-only Subagent count badge**; 2.38/2.39 native model-icon dedup & dual **Orchestrator + Executor** spring-physics reasoning-effort dock; flat **Context Window** (`70%` amber / `90%` red, native `tokenGroups` breakdown with zero `Unavailable`, unified right-aligned rotating-chevron toggles on Compacted Turns / Usage Details / More Stats) & **Session Stats** popovers, plus exact `#N` turn badges |
| **Local Usage Overview, Official Status & Full Dashboard** | Sidebar quota popup only | Minimalist **Local Usage Overview Card** centered above the new-chat composer (6 KPIs, square-cell activity heatmap, localized classic-book token equivalents, collapsible bar, short-window auto-hide, **Settings → Appearance** toggle), **Full 53-Week Usage Dashboard** (Overview, Requests, Errors, Quota, **Official Provider Status monitoring** & fixed filter-aware Model Health Timeline, titlebar Back-to-close on **View Usage** click; hover opens redesigned Quota popover), and accurate pure-text/final-reply `gen_metadata` 3-second `tok/s` speedometer (`0–110 tok/s`) with a horizontally scrollable full-history routed-model sparkline |
| **Gemini Sidebar Fusion & Theme Sync** | Full-window switch only; cold-loads on first click; fixed top offset; no theme sync | **Synced left-sidebar Gemini chats & docked dual-pane fusion** with a top-level **Enable Gemini integration** master switch under **Settings → Plugin → Gemini integration** (collapsible 3-row section above Projects with persisted draggable splitter, infinite scroll, right-click/`⋯` Pin/Rename/Delete, `0o600` disk cache + spinning `↻` sync indicator & spinner-free auto-refresh, New Chat warm parking + "First load may take a moment…" hint, automatic cloud refresh after idle/stale gaps while protecting drafts, WCV occluder support, `Gemini / <chat title>` titlebar sync, preserved New Chat radial glow & model switcher); clean split between **Docked Fusion** and **Native Full-Screen Gemini** with **live Light / Dark / System theme sync** in both modes |
| **Google Flow (Nano Banana) 2K Image Generation** | Not included | Enable under **Settings → Plugin → Extensions** to auto-register local MCP (`antigravity-plugin-google-flow`) + Skill routing so agents consume Google Flow quota instead of Antigravity image quota; preserves the user's request language by default, reuses the embedded Gemini session in a standalone native window, verifies submission with fast-fail diagnostics, and lets the model self-drive via `flow_inspect`/`flow_act` whenever Flow's UI changes before saving full-resolution 2K originals as `.png`/`.jpg`/`.webp` |
| **Dual-Mode External Browser** | Remote debugging only (re-prompts after idle) | Switch between **Playwright extension (recommended)** and **Remote debugging**: Playwright mode configures token once for on-demand auto-connect without repeated prompts, per-conversation colored Chrome tab group isolation (`AGY·<task>`), one-click manage page & live connection test; Remote debugging adds 5-min sliding keepalive & auto-reconnect |
| **i18n & Native App Localization** | Follows `<html lang>` (plugin controls only; no selector) | Native pill dropdown (`System` / `简体中文` / `繁體中文` / `English`), system-language priority, **885+ zero-flicker native Antigravity UI strings** (including 2.38/2.39 **Environment** secrets/variables, **API Keys**, **Agent emotes**, **Side question**, native **Computer Use** permissions, live timers, 40+ step action verbs, tooltips, built-in `/` & `@` menus, Usage popup, and localized plugin badges), plus independent **Sync agent planning language** (zero first-turn delay, preserved across hot reloads) and optional **Auto-sync new conversation titles** toggles (including Windows CRLF support) |
| **Cache Maintenance, RAM Pruning & Log Rotation** | No automated cleanup | Periodic pruning of stale `persist:agpa-gemini` HTTP/Code Cache, automatic cleanup of legacy `cua-driver` & external browser engine binaries, startup helper log rotation & noise deduplication, and LRU + idle RAM cache reclamation for transcript/viewer/library caches |
| **Upstream Workarounds & Battery Power Saver** | Not included | Cross-platform independent **Fix known native UI bugs** & **Fix known native functional bugs** toggles under **Settings → Plugin → Native compatibility & fixes** (line-by-line itemized lists + [3+1 release sunset policy](docs/en/NATIVE_WORKAROUNDS.md)): clickable macOS media-lightbox top bar, blank/overscrolled viewport recovery after confirmation/choice cards or sending a message, sidebar right-click menu redirection (active on 2.39.0), snow-ridge right-click `Hide snow` reveal (updated for 2.39.0 `holiday-frost-dismiss-button` & dual holiday canvases), Queue mode + active `ask_question` protection, and **Optimize animations on battery** under **Settings → Appearance** via native OS power APIs |
| **Standalone Native 3D/2D Desktop Pet (Upcoming `v1.29.0`)** | Not included | Zero-dependency standalone native executables (source under [`native/pet/`](native/pet/): macOS Swift+Metal 4×MSAA, Windows C++20+D3D11+DirectComposition, Linux C++20+X11/EGL/GLES3); 3 Google four-color 3D pets (`Prism` / `Ferro` / `Mobius`), side ↔ Gemini dual-angle toggle, up to 10 clockwise subagent orbiters, AC high-refresh 3D ↔ Battery 2D pixel 0.72s morph with `0 Draw/s` idle sleep, multi-window orchestration with persistent completion/attention/error bubbles, dedicated **Settings → Desktop pet** page, and mid-turn hot-reload state sync |
| **Google Glow & Background Task Badges (Upcoming `v1.29.0`)** | Not included | Transparent Gemini glow capsule (0.3s sustained hover trigger), Google Flow 2K status banner, and theme-accented titlebar **Subagent** + **Background Task** badges (real-time `agentStateProvider` tracking without opening popovers, power-aware accent glow, and premature turn-end toolbar guard while background tasks are active) |
| **One-Click Hot Reload, Updates & Trilingual Docs** | English-only docs; upstream updater | Independent `L245T/antigravity-plugin` updater building `darwin-universal`, `linux-x64`, and `win32-x64` packages, **One-click Hot Reload** in Settings → Plugin Updates (fast respawn preserving Gemini sessions while self-healing styles & runtime state), and complete trilingual docs (**简体中文** primary, **English**, **繁體中文**) across macOS, Linux, and Windows |

## ✨ Features

- **Synced Gemini Sidebar Fusion, New-Chat Preload & Live Theme Sync**: Collapsible **Gemini chats** section mounted directly above Projects (3-row initial height with persisted draggable divider, infinite scroll, hover `↻` & spinner-free background auto-refresh, right-click/`⋯` Open/Pin/Rename/Delete, and `0o600` local disk cache with spinning sync indicator). Clicking a sidebar chat opens **Docked Dual-Pane Fusion** (hiding the duplicate inner sidebar & "Get app" button while preserving New Chat's radial glow, composer model switcher, and `Gemini / <chat title>` titlebar sync), while the top-right **Gemini** button or shortcut (`Ctrl+Alt+G`) opens **Native Full-Screen Gemini**. Preloads New Chat (`https://gemini.google.com/app`) on startup, automatically refreshes stale cloud conversation content after idle gaps while protecting drafts, shows a subtle "First load may take a moment…" hint during cold load, syncs Light / Dark / System themes live across both modes, and sets `data-browser-occluder="true"` for Antigravity 2.39.0's WCV built-in browser.
- **Full Plugin + Native App i18n (`zh-CN` / `zh-TW` / `en`)**: Dropdown selector under **Settings → Appearance → Language** prioritizing system display language. Localizes both plugin controls and 885+ native Antigravity UI elements (including 2.38/2.39 **Environment** secrets/variables, **API Keys**, **Agent emotes**, **Side question**, native **Computer Use** permissions, sidebar, settings, permissions, shortcuts, composer, live timers, step actions, tooltips, and built-in `/` & `@` menus) synchronously and reversibly, with separate **Sync agent planning language** (default ON, zero extra latency) and **Auto-sync new conversation titles** (default OFF) toggles.
- **Optional Upstream Workarounds & Battery Power Saver**: Independent reversible **Fix known native UI bugs** and **Fix known native functional bugs** toggles under **Settings → Plugin** (line-by-line itemized lists covering macOS media-modal drag fix, blank/overscrolled viewport recovery after confirmation/choice cards or sending a message, sidebar right-click menu redirection active on 2.39.0, snow-ridge right-click `Hide snow` reveal updated for 2.39.0 `holiday-frost-dismiss-button` & dual holiday canvases, and Queue mode + active `ask_question` protection), plus **Optimize animations on battery** under **Settings → Appearance** using native OS power APIs. [Workarounds tracker & 3+1 sunset policy](docs/en/NATIVE_WORKAROUNDS.md).
- **Optional Computer Use (`Cua Driver 0.73.7`)**: Guided setup for **Entire desktop** or **Selected apps** with SHA-256 verification, 7-point connection diagnostics, Redux MCP detection fix, and macOS Accessibility / Screen Recording quick-open buttons. [Setup guide](docs/en/COMPUTER_USE.md).
- **Dual-Mode External Browser**: Switch between **Playwright extension (recommended — configure token once for on-demand connect without repeated prompts, per-conversation `AGY·<task>` Chrome tab group isolation, and live connection test)** and **Remote debugging (auto-detects Chrome, Brave, Edge, Vivaldi, Opera, and Chromium via `chrome-devtools-mcp` with sliding keepalive)** while reusing existing logins. [Setup guide](docs/en/BROWSER_USE.md).
- **Model, Dual Orchestrator/Executor Effort, Subagent & Multi-Agent Controls**: Antigravity 2.38/2.39 native model-icon deduplication and Orchestrator management/legacy-shortcut migration, streamlined model picker with automatic group dividers and Favorites/Hidden/Ordering/Shortcuts in **Manage models**, dual **Orchestrator + Executor** Apple-style spring-physics reasoning-effort dock (2–5+ adaptive stops, crisp light/dark effort contrast, silent `Settings → Models` sync) with per-model memory, responsive two-row narrow composer layout, blue Auto / frameless semantic-color permissions trigger, streamlined progressive Subagent composer + titlebar **active-only Subagent count badge**, and quick 🐝 **Swarm** / 🚀 **Boost** / **Teamwork** toggle.
- **Local Usage Dashboard, Official Status, Real-Time Throughput & Context Window**: Minimalist **Local Usage Overview Card** centered above new chats (6 KPIs, square-cell heatmap, localized book equivalents, auto-hides in short windows), **Full 53-Week Usage Dashboard** (Requests, Errors, Quota, **Official Provider Status monitoring**, filter-aware Model Health Timeline, titlebar Back-to-close via **View Usage** click; hover opens the Quota popover), pure-text/final-reply `gen_metadata` 0–110 `tok/s` dynamic speedometer gauge with a **full-history horizontally scrollable Session Stats sparkline** showing exact turn indices (`#1..#N`) and real backend routed model IDs (e.g. `gemini-4-neon-r`, read-only from local SQLite), a flat **Context Window** ring/popover (`70%` amber / `90%` red thresholds, supporting **Override native context indicator** with per-model/effort ceiling auto-calibration, inline compaction markers, `#turn` jump chips, and one-click `/compact` insertion), and exact `#N` conversation turn badges plus per-turn task duration (with hover Model/Tools/Wait/Steps breakdown) next to assistant response timestamps. [Details](docs/en/CONTEXT_BUDGET.md).
- **Artifact Library, Project Icons, Sidebar Modes & Resource Maintenance**: Offline **Library** with previews for images, PDF, Office, Markdown, media, HTML, and 3D models ([details](docs/en/LIBRARY.md)); custom project icons/emoji/colors (synced across sidebar, selectors, and Project Settings folder rows); Expanded, Compact, and **Expand on hover** sidebar modes; automated Gemini disk cache pruning, legacy driver/engine cleanup, log rotation, and idle LRU RAM reclamation.
- **Google Flow (Nano Banana) 2K Image Generation**: Enable under **Settings → Plugin → Extensions** to auto-register local MCP (`antigravity-plugin-google-flow`) and Skill routing so agents use Google Flow quota instead of Antigravity image quota; keeps prompts in the user's request language by default, shares the embedded Gemini login in a standalone native window, runs fast preset generation with verified submission, and falls back to model-driven `flow_inspect` + `flow_act` self-selection (with live DOM refs and screenshots) before downloading full 2K originals as `.png`/`.jpg`/`.webp`.
- **Standalone Native 3D/2D Desktop Pet (Upcoming `v1.29.0`, source in [`native/pet/`](native/pet/))**: Zero-dependency native executables across all three platforms (macOS [`pet-macos/`](native/pet/pet-macos/) Swift+Metal, Windows [`pet-windows/`](native/pet/pet-windows/) C++20+D3D11, Linux [`pet-linux/`](native/pet/pet-linux/) C++20+X11/GLES3, shared core [`pet-common/`](native/pet/pet-common/)); features 3 original Google four-color 3D pets (**Prism / Ferro / Mobius**), side ↔ Gemini dual-angle switching, up to 10 clockwise subagent orbiters, flicker-free continuous angular animation, `>60 tok/s` high-speed streaming & full-turn completion detection, multi-window priority orchestration (10s cross-window announcements + persistent single-window completion/attention/error bubbles + click-to-focus host), AC high-refresh 3D ↔ Battery 2D pixel 0.72s morph with `0 Draw/s` sleep, and a standalone native **Settings → Desktop pet** tab (real Metal-rendered pet icons + instant mid-turn hot-reload sync).
- **Google Glow, Theme-Accented Background Task Badges & Native Polish (Upcoming `v1.29.0`)**: Transparent Gemini glow pill (0.3s sustained hover activation), Google Flow generation status banner, theme-accented titlebar **Subagent** and **Background Task** badges (subscribing directly to `agentStateProvider` without opening popovers, with battery-aware persistent glow and a guard preventing premature end-of-turn action bars while background tasks remain active), floating right-panel styling & i18n, 100% native Settings scrollbar integration, and Google Flow preset auto-follow-up when the Flow assistant replies with text without starting generation.
- **Dedicated Plugin Tab, Dynamic Icons, Autostart, One-Click Hot Reload & Verified Updates**: Dedicated **Settings → Plugin** tab organizing Updates, Gemini Integration master toggle, Extensions, and Native Fixes; fixed or view-following Dynamic app & tray icons (monochrome template menu bar icons on macOS), desktop sign-in autostart, **One-click Hot Reload** (fast plugin/source reload preserving Gemini sessions with hot-reload state self-healing), launch-time self-sync, and verified automatic/manual updates. [Update guide](docs/en/UPDATES.md).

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
- See [macOS Guide](macos/README.en.md) for custom app paths (`--app-path`), standalone `.app`/`.dmg` packaging, and permissions.

### 🐧 Linux x86-64

Install the latest official Antigravity AppImage and Node.js 22+ first.

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

- **Auto-sync on launch**: Run `./linux/install.sh --source-sync` and launch with `~/.local/share/antigravity-plugin/linux/start.sh` (or run `./linux/start.sh` directly from a repo/extracted folder for first-run self-install).
- **Disable**: Run `./linux/disable.sh`. See [Linux Guide](linux/README.en.md).

### <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64

Install the latest official Antigravity Windows x64 build first (no separate Node.js required).

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

- **Auto-sync on launch**: Pass `-SourceSync` (`.\windows\install.ps1 -SourceSync -Launch`) so launching **Antigravity (customized)** from the Start menu incrementally syncs updated repo files automatically. You can also run `.\windows\start.ps1 -Launch` directly for portable first-run self-install.
- **Disable**: Run `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`. See [Windows Guide](windows/README.en.md).

## 📚 Documentation

- [macOS Guide](macos/README.en.md) · [简体中文](macos/README.md) · [繁體中文](macos/README.zh-TW.md)
- [Linux Guide](linux/README.en.md) · [简体中文](linux/README.md) · [繁體中文](linux/README.zh-TW.md)
- [Windows Guide](windows/README.en.md) · [简体中文](windows/README.md) · [繁體中文](windows/README.zh-TW.md)
- [Computer Use Setup](docs/en/COMPUTER_USE.md) · [简体中文](docs/COMPUTER_USE.md) · [繁體中文](docs/zh-TW/COMPUTER_USE.md)
- [External Browser](docs/en/BROWSER_USE.md) · [简体中文](docs/BROWSER_USE.md) · [繁體中文](docs/zh-TW/BROWSER_USE.md)
- [Configuration Reference](docs/en/CONFIGURATION.md) · [简体中文](docs/CONFIGURATION.md) · [繁體中文](docs/zh-TW/CONFIGURATION.md)
- [Upstream Bug Workarounds & Sunset Policy](docs/en/NATIVE_WORKAROUNDS.md) · [简体中文](docs/NATIVE_WORKAROUNDS.md) · [繁體中文](docs/zh-TW/NATIVE_WORKAROUNDS.md)
- [Context Window & Token Budget](docs/en/CONTEXT_BUDGET.md) · [简体中文](docs/CONTEXT_BUDGET.md) · [繁體中文](docs/zh-TW/CONTEXT_BUDGET.md)
- [Artifact Library](docs/en/LIBRARY.md) · [简体中文](docs/LIBRARY.md) · [繁體中文](docs/zh-TW/LIBRARY.md)
- [Plugin Updates](docs/en/UPDATES.md) · [简体中文](docs/UPDATES.md) · [繁體中文](docs/zh-TW/UPDATES.md)
- [Privacy & Data Boundaries](docs/en/PRIVACY.md) · [简体中文](docs/PRIVACY.md) · [繁體中文](docs/zh-TW/PRIVACY.md)

## 🛠️ Development & Verification

`common/` contains the shared runtime, localization catalogs, bootstrap core, and UI controllers; `macos/`, `linux/`, and `windows/` contain platform adapters, bootstrappers, and scripts; `common/distribution.json` defines deployed files. Run tests with `node --test tests/*.test.cjs`. See [Contributing](CONTRIBUTING.md) · [Developer guide](docs/DEVELOPMENT.md).

## 📜 License & Attribution

Originally derived from [Riccardo Vecchi's antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin), now detached from the upstream fork and independently maintained with full cross-platform enhancements across macOS, Linux, and Windows. Original and added integration code is licensed under [0BSD](LICENSE). Google branding is excluded; see [NOTICE](NOTICE.md).

### Acknowledgements

This project builds on the original upstream open-source foundation and draws functional/UX inspiration from the Antigravity community (all UI, telemetry, and interaction code added in this repository are independently implemented to match Antigravity's native minimalist design and read-only boundaries):

- [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) — original upstream plugin architecture, cross-platform foundation, and core integrations
- [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) — local usage dashboard, 53-week heatmap, context/cache & throughput telemetry concepts, and localization coverage inspiration
- [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) — new-chat local usage overview card and compact HUD telemetry inspiration
