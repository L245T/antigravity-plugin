<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  A runtime companion for the Google Antigravity desktop app that adds everyday quality-of-life features without touching the official installer, code signature, or local databases.
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.1.0-2563eb?style=flat-square" alt="Version 2.1.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#features">Features</a> ·
  <a href="#desktop-pet">Desktop Pet</a> ·
  <a href="#how-it-works-and-boundaries">How It Works</a> ·
  <a href="#documentation">Documentation</a>
</p>

---

Antigravity is solid on its own, but heavy daily use exposes a few gaps: there is no multi-language UI, long threads hide context usage and live token throughput, full-window backdrop blur and animations drain laptop batteries on unplug, and running tasks across multiple windows makes it easy to lose track of which window is waiting on an approval.

This project attaches those extensions at runtime over the local loopback debugging channel (`127.0.0.1`). The official `app.asar`, Electron fuses, and conversation databases stay untouched. Settings includes a single master switch so you can turn everything off and return to stock behavior at any time.

> Independent open-source project, not affiliated with or endorsed by Google (see [NOTICE.md](NOTICE.md)). Install the official [Google Antigravity desktop client](https://antigravity.google/download) first.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="Home local usage overview card and composer bar" /><br /><sub>Home local usage overview and composer bar</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="Settings → Plugin overview page" /><br /><sub>Dedicated Settings → Plugin page</sub></td>
  </tr>
</table>

## Installation

macOS and Windows reuse the Electron Node runtime bundled inside Antigravity, so no separate Node.js install is required; Linux requires Node.js 22+. Full setup steps and flags are in [macOS](macos/README.en.md) · [Windows](windows/README.en.md) · [Linux](linux/README.en.md).

<details>
<summary>Show macOS / Windows 11 / Linux install and disable commands</summary>

<br />

### macOS (Apple Silicon & Intel)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

After installation, launch `Antigravity (Customized).app` (opening the stock `Antigravity.app` directly does not enable the local debugging port, so the plugin will not attach). If you track git updates, pass `--source-sync` during install; afterwards, pulling changes and restarting or clicking **Hot reload** syncs automatically. To disable, run `./macos/disable.sh`. See [macos/README.en.md](macos/README.en.md).

### Windows 11 (x64 & ARM64)

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

Launch `Antigravity (customized)` from the Start menu or Desktop; add `-SourceSync` to sync automatically from your local clone. To disable, run `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`. See [windows/README.en.md](windows/README.en.md).

### Linux (x86-64 & ARM64)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

To disable, run `./linux/disable.sh`. See [linux/README.en.md](linux/README.en.md).

</details>

## Desktop Pet

The desktop pet runs in its own native process (Swift + Metal on macOS, C++20 + D3D11 on Windows, C++20 + X11/EGL/GLES3 on Linux), completely off the main window's render thread. The four animations below were recorded frame-by-frame directly from the local Metal engine:

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="Prism live Metal render" /><br />
      <strong>Prism</strong><br />
      <sub>Thinking state + four-point star Subagent satellites</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="Gemini Spark live Metal render" /><br />
      <strong>Gemini Spark</strong><br />
      <sub>High-speed output (&gt;60 tok/s) clockwise spin</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="Ferro live Metal render" /><br />
      <strong>Ferro</strong><br />
      <sub>Output-state ferrofluid ripples</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="Mobius live Metal render" /><br />
      <strong>Mobius</strong><br />
      <sub>Floating rotation and pulsing core</sub>
    </td>
  </tr>
</table>

- **Track state without window-hopping**: Idles in a screen corner at `0 Draw/s`, then switches animation and speech bubbles when thinking, streaming fast, waiting for approval, done, or hitting an error. When a persistent approval, completion, or error bubble is visible, **single-click the pet** to bring that window to the front and clear the alert; **double-click** at any time to focus the active session.
- **Subagent satellites**: Active subagents spawn small four-point stars that orbit the body (up to 10, each with its own inclination and speed) and drop back in with a bounce when they finish.
- **Automatic 2D fallback on battery**: Runs 3D on AC power, switches to 8fps pixel 2D on battery, and gets out of the way during fullscreen video or presentations. Both appearance and power mode can be pinned manually in **Settings → Desktop Pet**.
- **First-run prompt**: Enabled by default. If the native pet binary is not installed yet, a one-click dialog pops up after launch to fetch the signed archive for your architecture.

## Features

### 8-Language UI & Thinking Translation

- **Settings → Appearance → Language** supports Follow System plus 8 UI languages: `English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, and `Deutsch`.
- UI localization stores original strings in a renderer `WeakMap`, so switching back to English or disabling the plugin restores original text immediately. If official built-in i18n is detected, the translator steps aside to avoid double translation.
- Optionally writes a marker-delimited rule block into `~/.gemini/GEMINI.md` so the agent's plans and step summaries follow your UI language (removed cleanly when toggled off, leaving your own rules alone).
- Expanding a thinking block can auto-translate paragraph by paragraph through Google Translate without spending Gemini quota. The main process handles concurrency queuing, chunk merging, and 429/403 backoff so long reasoning traces don't hit rate limits; each block includes a toggle to inspect the original text.

### Context, Throughput & Local Usage

- **Composer HUD**: Adds a context usage ring to the left of the input box (yellow at `70%`, red at `90%`; click for the breakdown and one-click `/compact` insertion) alongside a 3-second rolling `tok/s` meter (handles 32MB+ long transcripts with graceful fallback; click for a per-turn throughput chart across the session).
- **Narrow-window model labels**: For both legacy names and newer names like `Gemini Neon` or `Gemini Helium`, narrow windows drop the vendor prefix first so the model name and tier stay readable instead of truncating to `Gem... High`.
- **Model picker & thinking slider**: Keeps stock model ordering and refresh-button placement intact, adding vendor icons, group dividers, and an **Orchestrator + Executor dual-zone** thinking-level slider.
- **Local usage dashboard**: Shows a compact overview card on the new-chat screen (auto-collapses when window height is below 550px). Click **View usage** in the sidebar for the full 53-week dashboard, where the model health timeline tracks newly released models automatically. See [docs/en/CONTEXT_BUDGET.md](docs/en/CONTEXT_BUDGET.md).

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="Model picker and thinking level slider" /><br /><sub>Model picker and thinking levels</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="Context window breakdown popover" /><br /><sub>Context window breakdown</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="Session stats and live throughput chart" /><br /><sub>Session stats and live throughput</sub></td>
  </tr>
</table>

### Battery Power-Saving Mode

When a laptop unplugs from AC power, **Settings → Plugin → Power saving** (enabled by default) makes three adjustments automatically:

1. Replaces heavy `backdrop-filter` blur across the UI with solid native card backgrounds to cut GPU compositing load;
2. Stops 60fps sheen and infinite pulse animations, replacing the sidebar and checklist 2×2 dot matrix and "Working" label with a **2.2Hz CSS-stepped marquee and stepped ellipsis** so you save power without wondering if the app froze;
3. Throttles the seasonal snow canvas to 30fps (paused on window blur) and lengthens idle polling intervals for the desktop pet and background checks.

### Gemini Fusion (Experimental)

- Enable it in **Settings → Plugin → Gemini Fusion** (marked experimental; Gemini web DOM changes may require follow-up fixes). The left sidebar syncs your Gemini conversation history with an encrypted local cache for instant load, drag-to-resize height, infinite scroll, and right-click pin, rename, and delete. Eligible accounts also get a **Gemini Agent** entry automatically.
- Split-pane fusion and the top-right fullscreen Gemini view share one background-warmed window and an isolated login session, so switching feels instant and follows Antigravity's light/dark theme automatically.

### Google Flow Multimodal Creation (Images / Videos / Lyria 4 Music)

- **Settings → Google Flow** offers independent toggles for **Image**, **Video**, and **Music** generation and automatically registers the local `antigravity-plugin-google-flow` MCP server and skill. Reusing your shared web login session, it supports 2K image & reference editing, start/end-frame video generation, and direct `www.flowmusic.app` (Lyria 4) music generation—complete with credit-approval confirmation, isolated hidden/muted dual slots for concurrent windows, and a persistent asset version ledger.

### Environment Setup, Computer Use, External Browser, Library & Native Workarounds

- **Environment Setup**: One-click dependency detection and installation in **Settings → Environment Setup**, with a clear mutually exclusive selector between Playwright Bridge and Remote Debugging. See [docs/en/ENVIRONMENT_SETUP.md](docs/en/ENVIRONMENT_SETUP.md).

- **Computer Use**: One-click download of SHA-256-verified Cua Driver `0.85.0` from **Settings → Computer use**, scoped to either the **Full desktop** or **Selected apps** allowlist. See [docs/en/COMPUTER_USE.md](docs/en/COMPUTER_USE.md).
- **External Browser**: Connects to your regular logged-in Chromium browser via Playwright extension mode (color-coded tab groups per task) or remote debugging (CDP). See [docs/en/BROWSER_USE.md](docs/en/BROWSER_USE.md).
- **Offline Library**: Browse conversation-generated and uploaded files from the sidebar with offline local preview for images, PDFs, Office files, Markdown, audio/video, and common 3D models. See [docs/en/LIBRARY.md](docs/en/LIBRARY.md).
- **Native Workarounds**: Reversible switches in **Settings → Plugin → Native compatibility & fixes** patch macOS media-modal titlebar drag overlap, non-localizable context menus, hover-triggered "Hide snow" popups, premature turn action bars while background tasks are running, and more. Every patch follows a 3-release observation / 4th-release removal sunset rule once upstream ships a fix. See [docs/en/NATIVE_WORKAROUNDS.md](docs/en/NATIVE_WORKAROUNDS.md).

## How It Works and Boundaries

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.en.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.en.svg" />
    <img src="docs/images/architecture-v2-light.en.svg" alt="Dual-process architecture and trust boundaries" width="100%" />
  </picture>
</p>

- **Official bundle untouched**: Official binaries, `app.asar`, Electron fuses, code signatures, and conversation databases remain strictly read-only.
- **No network proxy**: All sign-in, chat, and quota traffic still goes directly from Antigravity to Google. The plugin never proxies or relays network traffic.
- **Loopback only**: The background daemon runs via `ELECTRON_RUN_AS_NODE=1`, binds strictly to `127.0.0.1`, and attaches bridges only to verified main windows. Embedded Gemini WebViews and Library preview iframes stay sandboxed.
- **Reversible at any time**: Toggle **Enable plugin** off in Settings, or run the platform `disable` script to stop background services and restore stock icons. Privacy details are in [docs/en/PRIVACY.md](docs/en/PRIVACY.md).

## Platform & Signing Status

| Platform | Guide | Status |
| --- | --- | --- |
| macOS (Apple Silicon / Intel) | [macos/README.en.md](macos/README.en.md) | Primary development and full hardware verification; universal desktop pet and `.app` launcher are Apple Developer ID signed and notarized |
| Windows 11 (x64 / ARM64) | [windows/README.en.md](windows/README.en.md) | All `.ps1` scripts, dual-arch launchers, and native desktop pet are signed with Certum open-source code signing; collecting further real-world feedback on advanced desktop features |
| Linux (x86-64 / ARM64) | [linux/README.en.md](linux/README.en.md) | Shared features and dual-arch native desktop pet ready, covered by automated tests and CI |

> Current stable release: `v2.1.0`. Run the full unit test suite locally with `node --test tests/*.test.cjs`.

## Documentation

- Platform guides: [macOS](macos/README.en.md) · [Windows](windows/README.en.md) · [Linux](linux/README.en.md)
- Configuration & features: [Configuration Reference](docs/en/CONFIGURATION.md) · [Environment Setup](docs/en/ENVIRONMENT_SETUP.md) · [Context Window & Token Budget](docs/en/CONTEXT_BUDGET.md) · [Offline Library](docs/en/LIBRARY.md)
- Automation extensions: [Computer Use](docs/en/COMPUTER_USE.md) · [External Browser](docs/en/BROWSER_USE.md)
- Compatibility & security: [Native Workarounds & Sunset Policy](docs/en/NATIVE_WORKAROUNDS.md) · [Host Compatibility](docs/HOST_COMPATIBILITY.md) · [Privacy & Data Boundaries](docs/en/PRIVACY.md) · [Plugin Updates](docs/en/UPDATES.md)
- Contributing: [Development Guide](docs/DEVELOPMENT.md) · [Contributing Guidelines](CONTRIBUTING.md)

## Credits & License

- Thanks to [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) — this project started from that repository's cross-platform non-invasive approach before evolving independently into 2.0.
- Thanks to [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) and [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) for ideas around the local usage dashboard, context HUD, and CJK adaptation.
- Thanks to the maintainers of Playwright, Cua Driver, and the open-source graphics ecosystems across all three platforms.

Code in this repository is licensed under [0BSD](LICENSE). Google, Antigravity, and Gemini trademarks and official software belong to Google; see [NOTICE.md](NOTICE.md).
