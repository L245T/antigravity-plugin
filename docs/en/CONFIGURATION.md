<p align="center">
  <a href="../CONFIGURATION.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/CONFIGURATION.md">繁體中文</a> · <a href="../ja/CONFIGURATION.md">日本語</a> · <a href="../ko/CONFIGURATION.md">한국어</a> · <a href="../es/CONFIGURATION.md">Español</a> · <a href="../fr/CONFIGURATION.md">Français</a> · <a href="../de/CONFIGURATION.md">Deutsch</a>
</p>

# Configuration & Usage Reference

For installation instructions, see the [main README](../../README.en.md), [macOS Guide](../../macos/README.en.md), [Windows Guide](../../windows/README.en.md), and [Linux Guide](../../linux/README.en.md).

## Settings Reference

### Appearance (Settings → Appearance)

- **App icon**: Pin to Antigravity, pin to Gemini, or choose **Dynamic** so the taskbar/Dock and system tray icons follow your active view automatically.
- **Language**:
  - **Interface language**: Dropdown supporting Follow System plus 8 languages: `English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, and `Deutsch`. Localization runs in the renderer and steps aside automatically if official built-in i18n is detected; switching back to English or disabling the plugin restores original text immediately.
  - **Sync agent planning language**: Enabled by default. Maintains a comment-delimited rule block in `~/.gemini/GEMINI.md` so the agent's task checklists, live status summaries, and wrap-ups follow your UI language without adding latency to the first tool turn. Removed automatically when disabled or switched back to English, leaving your own rules untouched.
  - **Auto-translate thinking on expand**: Enabled by default on non-English UIs. Expanding a thinking block translates paragraphs via Google Translate through a main-process concurrency queue with chunk merging and 429/403 backoff, without spending Gemini quota. Completed paragraphs stay in an in-memory LRU cache to avoid flicker, and every paragraph has a toggle to view the original text.
  - **Auto-sync new conversation titles**: Disabled by default to avoid slowing down the first turn. When enabled, translates default English titles on multi-step new conversations into your active UI language.
- **Home local usage overview card**: Enabled by default. Centers 6 local KPIs, an activity heatmap, and word-count equivalents on the new-chat page (auto-collapses below 550px window height to leave room for the composer). Click **View usage** in the sidebar for the full 53-week dashboard, where the model health timeline automatically picks up newly available models.
- **Take over native context indicator**: Placed under native **Appearance → Advanced → Conversation layout** (enabled by default). Reads native context telemetry directly and calibrates limits per model and thinking tier; turning it off yields the slot back to the stock widget immediately.
- **Sidebar**: Expanded, Compact (navigation and project icons only), or Expand on hover.
- **Library**: Show or hide the **Library** entry in the sidebar; hiding it preserves favorites and manually added paths.

### Plugin (Settings → Plugin)

<p align="center">
  <img src="../images/settings-plugin.png" width="760" alt="Settings → Plugin overview page" />
</p>

- **Plugin updates**: Controls automatic checks and installation, manual checks, localized release notes matching the active UI language, **One-click hot reload** (preserves open Gemini windows and state), and the **Enable plugin** master switch. When an update modifies Electron main-process controllers, it guides you to fully quit and reopen via the customized launcher. Tap the version card 8 times to unlock **Dev Mode** for unreviewed experimental features.
- **Gemini Fusion (Experimental)**: Marked experimental because Gemini web DOM changes can require follow-up fixes:
  - **Enable Gemini Fusion**: Mounts **Gemini chats** and **Gemini Agent** (auto-detected by account eligibility) in the left sidebar.
  - **Pre-warm Gemini in background**: Enabled by default. Warms up the embedded page after launch to cut initial load latency.
  - **Sidebar Gemini chats**: Unbounded dynamic loading by default, or cap to the latest 5/10/20/30 items, or disable. Caches the latest 50 titles and links locally with `0o600` permissions for instant display, with drag-to-resize height, infinite scroll, safe manual/background refresh, and right-click pin, rename, and delete.
  - **Match Gemini workspace style**: Enabled by default. Uses split-pane fusion (keeps the left sidebar and top button, hides duplicate embedded sidebars and download banners) and mirrors the client's light/dark theme live.

### Google Flow (Settings → Google Flow)

- Standalone settings page with independent toggles for **Image**, **Video**, and **Music** generation and live session status. Enabling any modality registers the local `antigravity-plugin-google-flow` MCP server and skill, reusing your shared web session for 2K image/reference editing, start/end-frame video generation, and direct `www.flowmusic.app` (Lyria 4) music generation—with credit-approval confirmation, isolated hidden/muted dual slots, and a persistent asset version ledger.

### Environment Setup (Settings → Environment Setup)

- Cross-platform one-click dependency detection and installation, including a mutually exclusive selector between Playwright Bridge and Remote Debugging. See [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md).
- **UI enhancements**: Styling polish for the right-side extension workspace, global accent color syncing to native `var(--primary)` across light/dark modes, and subtle animated borders.
- **Power saving**:
  - **Battery power-saving mode**: Enabled by default. Detects battery power via native OS APIs (macOS `pmset` / Linux `power_supply` / Windows `PowerStatus`) and automatically:
    1. Downgrades heavy `backdrop-filter` blur across the app to solid native card colors;
    2. Stops 60fps sheen and pulse animations, replacing the sidebar/checklist 2×2 dot matrix and "Working" text with a **2.2Hz CSS-stepped marquee and stepped ellipsis** so you save power without mistaking it for a freeze;
    3. Throttles seasonal snow rendering to 30fps (paused on blur), fades out animated borders on battery, and extends idle polling intervals for the desktop pet and background checks.
- **Native compatibility & fixes**:
  - **Fix known native UI issues**: Enabled by default. Patches macOS media-modal titlebar drag overlap, viewport jump after inline confirmation cards collapse, localizable sidebar context menus, hover-triggered "Hide snow" popups, premature turn action bars while background tasks are running, and redundant `This computer` subtitles on local projects.
  - **Fix known native functional issues**: Enabled by default. Patches queued-message mode so sending a message while an active model question is open does not cancel the question and jump the queue.
  - Full version matrix and the 3+1 sunset rule are documented in [NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md).

### Desktop Pet (Settings → Desktop Pet)

- **Enable desktop pet**: Enabled by default. On first enable when the native binary is not installed yet, a guided install dialog opens after launch; you can also click **Install/Repair binary** or **Pet** at any time on this page.
- **Appearance & power**: Icon dropdowns to switch between all four 3D forms (**Prism / Gemini Spark / Ferro / Mobius**) and power modes (**Follow system / AC 3D / Battery 2D pixel**); in standalone Gemini view, only AC-powered Prism rotates its camera angle. Unlocking **Dev Mode** additionally exposes unreviewed experimental 2D sprite pets and custom `<configDir>/pet-custom/<petId>/atlas.png` overrides.
- **Interaction**: When an approval, completion, or error bubble is showing, **single-click the pet** to jump straight to that main window and clear the alert. **Double-click** at any time to focus Antigravity and jump to the active session. Right-drag to rotate; right-click menu switches form, camera angle, size, and mode.

### Application Startup (Settings → Application → Startup)

- **Startup view**: Choose Antigravity, Gemini, or **Remember last view** (shared across windows and persisted across restarts).
- **Launch at login**: Configure desktop login autostart (LaunchAgent on macOS, `~/.config/autostart/` on Linux, user Startup folder shortcut on Windows).

### Shortcuts (Settings → Shortcuts)

Customize the in-window shortcut for toggling between Antigravity and Gemini (default `Ctrl+Alt+G`). Record any `Ctrl+Alt` or `Ctrl+Shift` combination, reset to default, or disable. Takes effect immediately without registering any OS-wide global hotkey.

## Model Picker, Thinking Slider & Approval Colors

- **Model picker**: Preserves stock model ordering and refresh-button placement, adding vendor icons, group dividers, localized model descriptions, and an **Orchestrator + Executor dual-zone** spring thinking slider (stores thinking depth per model in a private `models.json` file).
- **Composer layout & narrow-window labels**: The left side of the input bar groups `+`, the multi-agent button, the context ring, and the 3-second rolling `tok/s` meter; the right side holds the model picker, borderless color-coded approval modes (blue = Review, green = Default, amber = Auto, red = Turbo), voice, and send. In narrow windows, both legacy and newer model names drop the vendor prefix first to keep the actual model and tier readable (e.g., `Gemini Neon High` → `Neon High`).

## Enabling, Pausing & Fully Disabling

Turning off **Enable plugin** under **Settings → Plugin → Plugin updates** (with confirmation) disconnects Computer Use and External Browser, stops the desktop pet, removes all injected UI, and restores stock icons while keeping all preferences, sessions, and drafts intact. You can turn it back on from the same screen (desktop and browser permissions stay off until you explicitly re-enable them).

To stop background helper services completely:

- macOS: `./macos/disable.sh`
- Linux: `./linux/disable.sh`
- Windows: see [windows/README.en.md#updating-and-disabling](../../windows/README.en.md#updating-and-disabling)

## Gemini Session & View Modes

Gemini runs inside an isolated persistent WebView session: external links open in your system default browser, Google login redirects stay inside the embedded session, and neither system browser cookies nor stock Antigravity credentials are imported or shared.

- **Split-pane fusion**: Clicking a Gemini chat or `+` in the left sidebar keeps the Antigravity sidebar on the left and loads the real Gemini page on the right; the top-right button remains **Gemini**.
- **Fullscreen native Gemini**: Clicking the top-right **Gemini** button switches to fullscreen Gemini (with Gemini's own sidebar and synced light/dark theme), and the top-right button becomes **Antigravity** to return in one click. Both views stay mounted so switching never loses drafts.

WebView sandboxing and context isolation remain enabled. The Gemini page cannot reach Node.js, Antigravity preload APIs, or plugin settings bridges.

## Local Data Paths & Repository Layout

- macOS: `~/Library/Application Support/antigravity-plugin/` (runtime lives in `runtime/` inside it)
- Linux: `~/.config/antigravity-plugin/` and `~/.local/share/antigravity-plugin/`
- Windows: `%APPDATA%\antigravity-plugin\` and `%LOCALAPPDATA%\antigravity-plugin\`

Key repository directories:

- `common/`: Shared cross-platform renderer injection, settings pages, 8-language locales, rate-limit-aware translation service, preferences, and daemon logic.
- `native/pet/`: Native desktop pet sources for macOS (Swift/Metal), Windows (C++20/D3D11), and Linux (C++20/X11/EGL/GLES3) plus the shared state protocol.
- `native/launcher-windows/`: Windows GUI launcher source (`x64` / `arm64`).
- `macos/`, `linux/`, `windows/`: Platform launchers, icon attach helpers, autostart wiring, and install/disable scripts.
- `tests/`: Node unit tests and Playwright browser regression tests; `common/distribution.json` lists the exact files included in distributions.

## Computer Use & Notices

- Computer Use configuration and permissions: [COMPUTER_USE.md](COMPUTER_USE.md).
- Trademarks and third-party asset attributions: [NOTICE.md](../../NOTICE.md) and [assets/SOURCES.md](../../assets/SOURCES.md).
