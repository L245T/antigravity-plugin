<p align="center">
  <a href="CHANGELOG.zh-CN.md">简体中文</a> · <strong>English</strong> · <a href="CHANGELOG.zh-TW.md">繁體中文</a>
</p>

# Changelog

## 2.1.5

- **Fix infinite "Restart Antigravity required" modal loop after cross-version updates**:
  - Clear persisted `requiresAppRestart` / `requiresFullRestart` / `restartFiles` flags in `updates/result.json` once the old Antigravity host exits and before relaunching across Windows, macOS, and Linux.
  - Record the active host PID when finishing an update and verify in `daemon.cjs` whether the host has already restarted (PID change, exited pre-update PID, refreshed `host-restart-baseline.json` timestamp, or completed marker) whenever live host file hashes match, automatically self-healing clients previously stuck on stale `result.json` flags.

## 2.1.4

- **Fresher Usage & Quota auto-refresh, instant cached display & animated refresh icons**:
  - Fix stale quota numbers caused by `retrieveUserQuotaSummary(false)` hitting Antigravity's long host cache: automatically pass `force = true` once cooldown expires (`15s` in the full Usage dashboard, `30s` in the sidebar hover card; manual clicks always force-refresh), refresh local analytics with a `2s` debounce when opening the dashboard, and silently sync the home overview card after `10s`.
  - Add persistent `localStorage` quota caching (`agpa:quota-cache:v1`) so cached quota renders immediately without flashing `Refreshing…` during background refreshes, reserving lightweight placeholders for cold first loads only.
  - Upgrade both the sidebar quota hover card and dashboard header refresh buttons to the same spinning SVG refresh icon.
- **Fix sidebar jump on conversation switches & stabilize long-chat bottom anchoring**:
  - Strictly isolate non-chat scroll containers (`[role="navigation"]`, `[data-sidebar-scroll-container]`, dialogs, and plugin panels) and disable full-document fallback scanning whenever `[data-testid="autoscroll-viewport"]` exists or is loading, preventing conversation switches or short-chat sends from scrolling the left sidebar.
  - Anchor newly switched long chats to the bottom within a `1600ms` settle window only after confirming the new chat viewport mounted (eliminating the flash to old history before jumping down), while ignoring clicks on the already-selected conversation and yielding immediately on wheel, touch, pointerdown, or keyboard navigation.
- **Fix Settings → Google Flow toggle description overflow**:
  - Tighten dialog short-label `nowrap` rules to skip plugin settings blocks and explicitly enable wrapping on plugin setting descriptions, fixing long toggle copy (such as **Enable Google Flow**) overflowing into the right switch while keeping native Create Project short labels intact.

## 2.1.3

- **Fix docked Gemini jumping back to `/app` home right after opening a history chat**:
  - Fix a 2026 `gemini.google.com` narrow-viewport (`< 960px`) `<mat-sidenav>` bug where automatic sidebar hydration clicked the inner `side-nav-sparkle-button` (which navigates back to `/app` instead of opening the drawer in mobile/narrow layout), causing opened conversations to snap back to the greeting screen right after rendering.
  - Add `findSafeSidenavExpandButton()` to strictly blocklist `side-nav-sparkle-button`, anchor links, and buttons inside `<mat-sidenav>`, prefer the external top-bar hamburger menu button (`side-nav-menu-button button`), and allow two quiet natural-hydration cycles on active conversation routes before toggling the drawer.
- **CI browser test stability**:
  - Harden heatmap cell geometry assertions in `usage-dashboard.spec.cjs` with `expect.poll(...)` retry so transient `null` bounding boxes during repaint never cause flaky CI failures.

## 2.1.2

- **Gemini integration navigation, sidebar menu & delete fixes**:
  - Eliminate the 44px "Origin unavailable" bar flash and `WebContentsView` layout jolt during same-origin Gemini SPA navigations/refreshes while preserving strict foreign-origin warnings.
  - Fix 2026 `gemini.google.com` sidebar actions (Delete / Rename / Pin) failing by explicitly unwrapping the inner `<button>` inside `<gem-icon-button data-test-id="actions-menu-button">`, temporarily enabling hidden sidenav interaction, and watching confirmation dialogs so the sidebar syncs right after deletion.
  - Fix Gemini sidebar `...` / context menus getting clipped behind the docked right-hand Gemini `WebContentsView` by anchoring and clamping the menu inside sidebar bounds.
  - Prevent the old 650ms fallback timer from interrupting in-flight Gemini SPA route loads (upgraded to progress-bar-aware waiting), fix `sameUrl` deadlocks when clicking a stalled/blank chat, adapt to 2026 `a[href="/app"]` / `data-conversation-id` / `/u/N/` prefixes, and auto-recover stalled new-chat submissions once the new chat appears at the top of the sidebar.
- **Official i18n effort accent, battery shimmer & native UI fixes**:
  - Restore primary/extra accent coloring on localized effort badges (e.g. `高` / `超高` in `Gemini Neon 高`) under Antigravity's official i18n across all supported languages.
  - Fix battery power-save shimmer status text wrapping `...` onto a second line or truncating to 1/4 width (e.g. `正....`) by resetting native multi-track percentage widths, keeping a single-line inline-flex layout, and softening in-progress text to a muted tone.
  - Clip protruding top-layer portal `overlay-scrollbar` bars against the main chat viewport and floating composer so nested step scrollbars never cut across the input box.
  - Prevent short CJK field labels (e.g. `位置` in the Create Project modal) from wrapping vertically beside full-width controls.

## 2.1.1

- **Linux ARM64 & Windows ARM64 in-app auto-updates**:
  - Enable in-app update checking and automatic updates on `linux-arm64` and `win32-arm64` (reusing the arch-neutral `linux-x64` / `win32-x64` script bundles with full backward compatibility for existing x64 clients), and update unsupported-target copy across all 8 locales.
- **External browser default Agent routing (`GEMINI.md` rule + skill + toggle)**:
  - Add an enabled-by-default **Prefer external browser for Agent tasks** toggle under **Settings → Browser → External browser** that manages an isolated `<!-- agpa-external-browser:start -->` global routing rule in `~/.gemini/GEMINI.md` and installs the `antigravity-plugin-browser` skill so Agents invoke your real external browser first instead of defaulting to the built-in browser subagent; automatically cleans up when disabled.
- **Chat nested-scrollbar & Settings UI polish**:
  - Automatically flatten 3rd-level stacked vertical scrollbars inside running step groups (e.g., expanded command output inside a scrollable step container), add 350ms main-viewport scroll-chain protection against wheel hijacking (click inside a nested box to unlock immediately), and slim 2nd-level nested scrollbars (reversible via **Fix known native UI bugs**).
  - Correct the **Plugin interface language** hint to point to **Appearance → Language** below across all 8 locales.
- **CI stability & speed**:
  - Split GitHub Actions checks into parallel `unit-and-syntax` and `browser-regression` jobs with npm caching, `apt` retry/timeout tuning, and lean Chromium runtime library installation to prevent slow Ubuntu mirror timeouts.

## 2.1.0

- **Antigravity `2.43.0` / `2.43.1` compatibility & reorganized settings sidebar**:
  - Full support for Antigravity `2.43.x` seasonal/holiday context menus, 235+ new native UI strings, tri-state backoff when official built-in i18n is active (while preserving thought translation and local enhancements), and new reset-card quota displays.
  - Group all plugin tabs into a dedicated sidebar section between **Preferences** and **Agent**, fix the duplicate native **Usage** icon, and resolve docked Gemini switching back to ordinary chats when opening **Usage** or **Settings** (including `2.43.0` portal overlay & WCV transparent cutout handling).
- **Full-modality Google Flow (Images + Videos + Lyria 4 Music) & dedicated Settings tab**:
  - Add a standalone **Settings → Google Flow** tab with independent toggles for **Image**, **Video**, and **Music** generation.
  - Ship preset MCP workflows with smart fallback: reference/image-to-image editing, start/end-frame video generation, direct `www.flowmusic.app` (Lyria 4) music generation with automatic audio container extension alignment (`.mp3` → `.m4a`), silent attachment uploads, credit-approval interception for explicit user confirmation, isolated hidden/muted `flow` & `flowmusic` slots for concurrent multi-window safety, a persistent asset/version ledger (`ledger.json`), and a rainbow-pill standalone window toggle.
- **Cross-platform Environment Setup tab & external browser isolation hardening**:
  - Add a standalone **Settings → Environment Setup** tab for one-click dependency detection and installation, splitting Playwright Bridge vs. Remote Debugging into an explicit mutually exclusive selector.
  - Harden multi-project external browser routing with strict unique transcript fingerprint matching, consumed-call deduplication, async mtime incremental scanning, unified root-UUID session keys, and Linux Flatpak browser detection.
- **Localized release notes, full-restart update signaling, reliability & Computer Use `0.85.0`**:
  - Display update release notes in the active UI language (native `zh`/`en`/`zh-TW` sections, English fallback with on-demand translation for other locales) and support explicit full-restart signaling (`requiresFullRestart` / `<!-- agpa:requires-restart -->` combined with host-file hash detection) to guide users through a full quit-and-relaunch when Electron main-process controllers change.
  - Auto-refresh the macOS launcher watcher when Squirrel/ShipIt replaces `/Applications/Antigravity.app` so TCC code-signature checks never fail with `ENOENT`; lift the `256 MB` conversation `.db` cap to `2 GB` with incremental `gen_metadata` caching so long-session token speed stays accurate; harden cross-platform lock-file recovery and transactional updates.
  - Upgrade Computer Use to **Cua Driver `0.85.0`**, prune stale driver directories immediately after upgrades, and localize the `Failed` check badge across all 8 locales.
- **Cross-platform Desktop Pet (`pet-v2.1.0`) & UI polish**:
  - Fix Linux desktop pet half-framerate vsync drift, multi-monitor HiDPI 2x misdetection, compositor fallback, and `SIGTERM` cleanup, compiled with Ubuntu 20.04 (`GLIBC <= 2.31`) compatibility; add Windows GPU device-lost recovery, macOS low-power GPU preference, atomic rollback-safe pet directory swaps, install locking, and backoff retries; restrict standalone Gemini view rotation to AC-powered Prism only.
  - Align all Windows/Linux plugin form controls to inherit native host fonts, fix clicking top-bar Subagent/background-task items to open details, hide retired legacy Flash rows in the model health timeline, and add a hidden **Dev Mode** toggle (8 taps on the version card) for unreviewed experimental features.

## 2.0.0

- **Standalone native 3D/2D Desktop Pet (6-architecture signed & ready)**:
  - Zero-dependency native processes across macOS (Swift + Metal 4×MSAA, Apple Developer ID signed & notarized), Windows (C++20 + D3D11 + DirectComposition + WARP fallback; `x64`/`arm64` pets, launchers, and PowerShell scripts signed with Certum open-source code signing), and Linux (C++20 + X11/EGL/GLES3 + native Cairo/Pango menu for `x64`/`arm64`).
  - Four unified forms (**Prism / Gemini Spark / Ferro / Mobius**) with unified 8fps battery 2D pixel art, up to 10 four-point subagent orbiters with launch/deorbit trajectories, `>60 tok/s` speed-driven motion, single-click persistent attention/completion/error bubbles that focus the matching window, and default-on setup guidance when not yet installed.
  - Standalone **Settings → Desktop Pet** tab with icon dropdown selectors for pet appearance and power mode.
- **Global battery power-save mode with 2.2Hz stepped liveness indicators**:
  - Dedicated **Settings → Plugin → Power saving** toggle (enabled by default) that degrades heavy `backdrop-filter` glass to native card fills on battery, silences 60fps shimmer/pulse repaints, reuses 30fps/unfocused snow throttling and battery glow fade-out, and adapts background polling intervals.
  - Replaces frozen 60fps loading indicators with ultra-low-power 2.2Hz CSS stepped dot spinners (`status-loading-spinner`) and stepped `...` ellipsis on `.animate-shimmer-text` so active turns never look stuck.
- **8-locale UI & full documentation + rate-limit-resilient thought translation**:
  - Full 8-locale support across UI and user docs (`zh-CN`, `en`, `zh-TW`, `ja`, `ko`, `es`, `fr`, `de`) with automatic backoff alongside Antigravity's built-in i18n.
  - Main-process concurrency-limited Google Translate queue with paragraph batching and 429/403 cooldown backoff, consuming zero Gemini quota.
- **Model UX, live usage dashboard, blocking vs. daemon background tasks & upstream compatibility**:
  - Keep native model ordering and refresh button placement while improving universal narrow-composer vendor stripping (`Gemini Neon`, `Gemini Helium`, etc.) and auto-following new models in the Usage Dashboard health timeline.
  - Distinguish blocking verification background tasks from long-lived daemon services (`isDaemon: true`) so daemon-only sessions complete turns cleanly (showing bottom actions and pet completion) while blocking tasks still suppress premature turn completion.
  - Mark Gemini Integration as experimental with risk guidance, bind accent colors and glow sweeps to native light/dark `var(--primary)` without interrupting active sweeps on click/scale, and update Computer Use pin to **Cua Driver `0.77.0`**.

## 1.28.14

- **Prevent English drift in long compacted conversations & localize background-task status suffixes** (`common/planning-language-rule.cjs`, `common/native-i18n.js` `1.2.12`):
  - Expand the global planning-language rule (`~/.gemini/GEMINI.md`) with bilingual anchoring covering Antigravity `2.40+`'s new user-visible fields and blocks—`run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, interim step-transition progress updates, and background-task waiting messages—explicitly reinforcing target-language consistency even after English `<CONTEXT_SUMMARY>` compaction or `<SYSTEM_MESSAGE>` background-task wakeups.
  - Localize Antigravity `2.40+` native background-task status suffixes (`finished` / `failed` / `timed out` / `canceled`) inside step-action rows in `common/native-i18n.js` for `zh` and `zh-TW`.
- **Update project engineering guidelines (`AGENTS.md`)**:
  - Codify recent repository standards covering trilingual `CHANGELOG` + automated Release Notes validation, cross-platform native settings typography, centered standalone modals & persistent notice deduplication, `3+1` native workaround sunsetting, `MutationObserver` performance guards, resource/cache hygiene, multi-window external browser isolation, and Google Flow preset-first + model-driven fallback with user-language prompts.

## 1.28.13

- **Centered standalone update dialogs & one-time cross-version notice deduplication** (`common/plugin-update-settings.js` `1.2.13`, `common/plugin-update.cjs`):
  - Mount plugin update, native restart-update, and disable confirmation `<dialog>`s directly on `document.body` with `data-browser-occluder="true"` and explicit `position: fixed; inset: 0; margin: auto; height: fit-content;` centering so Tailwind's `* { margin: 0 }` reset no longer pins modals to the top-left corner over macOS traffic lights.
  - Persist `acknowledgedNotice` (`"2.40"`) in `updates/preferences.json` once the user confirms a manual plugin update, exposing `crossVersionNoticeAck` so subsequent minor plugin updates install directly without repeating the `2.39 → 2.40+` cross-version prompt; guard rapid double-clicks on the native Restart to Update dialog.
- **Multi-window & concurrent external browser task isolation** (`common/companion.cjs`, `common/browser-mcp.cjs`, `common/daemon.cjs`):
  - Enable `--background` by default for all Playwright MCP Bridge sessions so concurrent browser tasks stop stealing Chrome window/tab focus from each other.
  - Probe all attached Antigravity windows in `getBrowserSessionContext()` and prioritize the focused/visible window (with `windowId` fallback) instead of always reading the oldest window.
  - Attach a stable per-process `clientId` in `browser-mcp.cjs`, pin in-flight peer tasks so switching windows/chats never hijacks active workflows, isolate colliding peers onto separate engines with globally unique `--session-name` labels and distinct tab-group colors (up to 8 concurrent sessions), support explicit MCP `_meta` session IDs, serialize per-session Playwright calls (while keeping different sessions parallel), and serialize shared Remote Debugging `tools/call` requests.

## 1.28.12

- **Upstream `v1.26.0` + `v1.27.0` merge & Antigravity `2.40.0+` native `wcvBrowser` Gemini support** (`common/gemini-switch.js` `1.3.0`, `common/gemini-switch.css`, `common/gemini-tools.js`, `common/window-polling.cjs`, `common/renderer-state.cjs`, `common/daemon.cjs`, `common/computer-use-release.cjs`, `common/cache-maintenance.cjs`, `macos/native-controller.cjs`, `windows/native-controller.cjs`):
  - Adopt Antigravity `2.40+` native `wcvBrowser` host for embedded Gemini with an L-shaped transparent cutout (`data-agpa-wcv-visible`) supporting both native full-screen and docked dual-pane sidebar fusion without occluding the titlebar or left sidebar, plus `gemini-tools.js` (`Ctrl+F` / `Ctrl+J` / Save image), dual-partition cache pruning (`persist:hub-browser-agpa-gemini` + `persist:agpa-gemini`), and shared Flow session partition on `2.40+`.
  - Introduce event-driven window polling (`window-polling.cjs`), single-probe renderer state checks (`renderer-state.cjs`) with `__AGPAAffectsRegion` mutation guards (zero global DOM queries during streamed output), centralized CDP binding allowlist, and upgrade Computer Use driver pin to **Cua Driver `0.73.7`**.
- **Per-turn task duration next to `#N` response turn badges** (`common/transcript-reader.cjs`, `common/context-budget.cjs`, `common/context-budget.js` `1.5.16`, `common/locales.json`):
  - Compute end-to-end per-turn task durations (`totalMs`, `modelMs`, `toolMs`, `waitMs`, `steps`) from `transcript.jsonl` + `.db` `gen_metadata` (`ttftMs + streamingDurationMs`, excluding inter-turn reading pauses and isolating >10s human-wait spans) with cache persistence and automatic re-hydration.
  - Display localized duration badges directly after `#N` on every assistant response toolbar across all 8 locales without leading dots (e.g., `#214  耗时10分28秒` / `#74  Took 2m 18s`) with a hover breakdown tooltip (Turn, Total, Model, Tools, Wait, Steps), and make `context-budget.js` dynamically read `globalThis.__AGPAI18n` across hot reloads.
- **Cross-platform plugin settings typography alignment (Windows, Linux & macOS)** (`common/app-settings.js` `1.1.24`, `common/computer-use-settings.js`, `common/usage-dashboard.js`, `common/flow-image.js`, plus all settings UI modules):
  - Sample Antigravity's native computed font stack, title/control sizes, and line heights via `syncNativeSettingsTheme()` into `--agpa-settings-font` / `--agpa-page-title-*` / `--agpa-control-font-*`, remove hardcoded `system-ui` fallbacks and invalid `font: ... inherit` CSS shorthands, fix `text-sm` muted-description misclassification, and align `.agpa-cu-panel` / `.agpa-cu-summary` with native typography across Windows, Linux, and macOS.
- **Google Flow (Nano Banana) reliability fixes, user-language prompts & model-driven fallback** (`common/flow-dom.cjs`, `common/flow-window-cdp.cjs`, `common/flow-image.cjs`, `common/flow-image.js` `1.0.6`, `common/flow-image-skill.md`, `common/daemon.cjs`):
  - Fix submit-button prioritization so the composer's bottom-right `→` send button always takes precedence over unrelated sidebar/suggestion buttons (such as `"了解生成费用"` or `"创建集合"`), fix macOS CDP prompt clearing with `commands: ["selectAll"]` / `["deleteBackward"]` + composer `×` clear button so retries never splice prompts together, and add post-submit verification with fast-fail (`submitNotConfirmed` in ~4s instead of hanging 120s).
  - Add **`flow_inspect`** and **`flow_act`** MCP tools (for both standalone native Flow window and `<webview>` fallback) plus automatic diagnostic snapshots & rotated screenshots on preset failure, allowing the model to inspect live UI elements and self-select modes/buttons/extraction when Google Flow changes its UI; auto-sync unmodified `SKILL.md` on daemon startup.
  - Preserve the user's request language by default for image generation prompts (and localize `formatFlowPrompt` prefixes for Chinese, Japanese, and English instead of prepending English text to non-English prompts).

## 1.28.11

- **Windows hot-reload & in-app update window-freeze fixes** (`common/daemon.cjs`, `common/native-workarounds.js` `1.1.8`, `common/settings-navigation.js` `1.3.6`, `common/companion.cjs`, `common/flow-image.cjs`, `windows/launcher.cjs`, `windows/desktop.cjs`, `windows/native-controller.cjs`):
  - Isolate every module `.destroy()` call inside `Client.destroy()` with per-module error guards, bounded timeouts, and explicit cleanup of stray plugin `<dialog>`s and root pointer-blocking attributes (`data-agpa-effort-probe`, `data-agpa-settings-bridge`, `data-agpa-native-settings-hidden`, `data-agpa-cu-active`).
  - Restore throttled/paused `requestAnimationFrame` callbacks back to native `rAF` in `native-workarounds.js` `destroy()` (`resumeNative: true`), preserve `__AGPAI18n` alongside Gemini modules during hot reload, and automatically restore the open **Plugin** settings page after re-injection.
  - Replace hard `TerminateProcess` (`daemon.kill()`) on Windows `launcher.cjs --stop` with a graceful `stdin` shutdown handshake (cleaning up `powerMonitor`'s `powershell.exe` child and named pipes before closing the stop socket, with `taskkill /T /F` fallback), add `EADDRINUSE`/`EACCES` retry backoff on Windows named-pipe startup (`companion.cjs`, `flow-image.cjs`, `windows/launcher.cjs`), bound `server.close()` and `shutdown()` timeouts, unblock `poll()` from `powerMonitor.refresh()`, and deduplicate redundant Windows icon writes / `window.setIcon()` calls across hot reloads.
- **Cross-version (`2.39 → 2.40+`) pre-update confirmation modals & three-platform reopen notifications** (`common/plugin-update.cjs`, `common/plugin-update-settings.js` `1.2.11`, `common/locales.json`, `macos/desktop.cjs`, `windows/desktop.cjs`, `linux/desktop.cjs`, `docs/*UPDATES.md`):
  - Show a platform-tailored confirmation dialog across **macOS**, **Windows**, and **Linux** before installing plugin updates (`Install update`) or triggering Antigravity's native **Restart to Update** action, explaining when to completely quit and reopen via the customized launcher (`Cmd+Q` → `Antigravity (Customized)` on macOS, full quit incl. tray → Start menu/Desktop `Antigravity (customized)` on Windows, Quit → applications menu on Linux), and synchronously start the update immediately upon clicking **Confirm**.
  - Add per-PID deduplicated desktop notifications (`checkMissingDebugPort()`) on **macOS** (`osascript`) and **Windows** (tray BalloonTip) matching **Linux** (`notify-send`), with unified localized copy whenever Antigravity is detected running without `--remote-debugging-port` after an official upgrade.

## 1.28.10

- **Immediate signed-out Gemini detection & sign-in prompt in sidebar fusion** (`common/gemini-inline.js` `1.2.25`, `common/gemini-sidebar.js` `1.0.16`, `common/locales.json`):
  - Detect Google auth redirects (`accounts.google.com` / `consent.google.com` / `v3/signin` / `ServiceLogin` / `AccountChooser` / `InteractiveLogin`) in the host `<webview>` (`did-redirect-navigation` / `did-navigate` / `did-finish-load` / manual refresh) and immediately notify the sidebar (`signedOut: true`, `ready: true`) so the refresh spinner stops right away.
  - Expand guest-side signed-out DOM detection to cover modern Gemini sign-in buttons across languages (when no signed-in Google account avatar is present), avoiding 20 wasted hydration retries.
  - Shorten the sidebar sync safety timeout from 90s to 20s, skip idle startup spinning when prewarm is disabled, redraw empty states immediately when syncing ends, and display the clickable sign-in prompt (`请登录Gemini以同步对话` / `Sign in to Gemini to sync chats`) instead of getting stuck on `"Syncing Gemini chats…"`.

## 1.28.9

- **Antigravity `2.40.0+` dual-protocol loopback compatibility (`http://` + `https://`)** (`common/cdp-connection.cjs`, `common/daemon.cjs`, `common/compatibility.cjs`):
  - Allow both `http://127.0.0.1:<port>` (introduced in Antigravity `2.40.0`) and `https://127.0.0.1:<port>` (Antigravity `2.27–2.39`) in `nativePageTarget()`, `Client.ensure()`, and `compatibility.cjs` `probe()`, while preserving strict loopback hostname, explicit port, no-credentials, and matching WebSocket port guards—fixing daemon discovery (`service.waiting`) and launcher focus checks across Windows, macOS, and Linux.
- **Resilient Windows & macOS native main-process attachment for Electron 44 / `2.40.0+`** (`windows/native-attach.cjs`, `windows/native-controller.cjs`, `macos/native-attach.cjs`):
  - Retry transient early-startup V8 Inspector errors (`Cannot find context with specified id` / execution context races) via `evalWithRetry()` and safely wait for `electron.app.isReady()` before probing tray state.
  - Broaden tray discovery (`app.asar/dist/tray.js`, `require.cache` `tray.(c|m)?js` scan, `mod.tray` / `getTray()` and exported closure inspection) and gracefully degrade to `tray = null` (`globalThis`) on both Windows and macOS when no native tray exists—keeping window/Dock icon control and standalone Google Flow `BrowserWindow` active with accurate status receipts (`active: true`, `tray: false`, `inspectorClosed: true`).
  - Add bundled `antigravity.png` fallback in `windows/native-controller.cjs` if `app.asar/icon.png` is missing.
- **Windows default Desktop shortcut & clean removal** (`windows/install.ps1`, `windows/disable.ps1`, `windows/README*.md`):
  - Create `Antigravity (customized).lnk` on both the Start Menu and the user's Desktop by default during Windows installation (with `-NoDesktopShortcut` opt-out and the same non-destructive ownership checks), and remove owned Start Menu + Desktop shortcuts cleanly in `windows/disable.ps1`.

## 1.28.8

- **Dual-mode External Browser (`Playwright MCP Bridge` + `Remote debugging`) & reliability** (`common/companion-core.cjs`, `common/companion.cjs`, `common/browser-engine.cjs`, `common/browser-mcp.cjs`, `common/companion-ui.js` `1.9.20`, `macos/browser.cjs`, `linux/browser.cjs`, `windows/browser.cjs`, `common/locales.json`):
  - Add **Playwright extension** (`Playwright MCP Bridge`) alongside **Remote debugging** in **Settings → Browser → External browser**, storing the extension token securely (`0o600` in `companion/settings.json`, never in `mcp_config.json`), migrating legacy MCP entries automatically, and triggering native MCP refresh (`__AGNativeMcp.refresh`) on mode switch.
  - Pool isolated per-conversation Playwright sessions (up to 6 concurrent, 30-min idle LRU) with compact Chrome tab group labels (`AGY·<task>`) and rotating group colors, dedicated metadata engine so `tools/list` never spawns stray tab groups, 3-minute CDP auth timeout with interactive `ask_question` pause guidance, one-click `Open manage page` (`chrome-extension://…/manage.html`), and live **Test connection** verification on save.
  - Extend Remote debugging idle hold to 5 minutes with sliding reset, instruct agents not to disconnect after every task, add 1-shot IPC/stale-engine auto-reconnect, redesign the External Browser settings card (mode badge, two-paragraph bold comparison, Token above Status/Test, flush-left external-browser prompt tip), and fix an i18n `<style>` clearing bug in `companion-ui.js` and `model-ui.js` (`1.8.8`).
- **Dedicated `Plugin` Settings tab, `Enable Gemini integration` master switch & itemized fix list** (`common/settings-navigation.js` `1.3.5`, `common/plugin-update-settings.js` `1.2.10`, `common/app-settings.js` `1.1.22`, `common/locales.json`):
  - Add a dedicated **Plugin** (`插件` / `外掛程式`) top-level Settings tab grouping **Plugin updates** (moved from Application, with unified `↻` Hot Reload icon), **Gemini integration**, **Extensions** (Google Flow), and **Native compatibility & fixes** into four focused cards.
  - Slim **Settings → Application → Startup** down to the two genuine startup controls (`Start in` and `Launch at desktop sign-in`), and move **Show local usage overview on new conversations** into **Settings → Appearance → Conversation layout**.
  - Add a top-level **Enable Gemini integration** toggle inside **Gemini integration** (hiding sidebar Gemini chats and disabling docked split view when off while remembering the previous sync limit) and format native UI/functional fix descriptions one item per line across all 8 locales.
- **Context Window & Session Stats popover polish + native `tokenGroups` breakdown** (`common/context-budget.cjs`, `common/context-budget.js` `1.5.14`):
  - Extract native `System prompt` / `Tools` / `Rules` breakdowns directly from Antigravity's `contextWindowUsage.tokenGroups` (falling back cleanly to a single `Instructions and tools` row when the host only reports an aggregate), eliminating `Unavailable` (`不可用`) rows inside **Usage details**.
  - Move `Compacted N×` onto the **Compacted turns** row as a borderless plain-text toggle with a `14×14` rotating SVG chevron (collapsed by default, expanding flush-left in ascending `#11..#N` order), and apply the exact same right-aligned `Expand ⌄` / `Collapse ^` toggle pattern (with non-clickable left labels) to **Usage details** and Session Stats **More stats**.
- **Blank-viewport scroll recovery on message send & inline choice cards** (`common/native-workarounds.js` `1.1.7`):
  - Extend scroll recovery to trigger on composer `Enter` / Send button / queued `Send Now` clicks and inline choice (`[role=radio]`/`[role=option]`) selections, targeting `[data-testid="autoscroll-viewport"]`, ignoring invisible/zero-size trailing nodes, catching delayed async `scroll` jumps when all visible content overscrolls above the viewport top, and cancelling immediately on manual `wheel` / `touchmove`.
- **Hot Reload local source-sync persistence** (`common/bootstrap-core.cjs`, `macos/bootstrap.cjs`, `common/daemon.cjs`):
  - Persist `sourceDir` in `bootstrap-state.json` for source installs with 3-tier fallback (`bootstrap-state.json` → `installation.json` → macOS `source-sync.txt`) so one-click Hot Reload reliably syncs local checkout changes.

## 1.28.7

- **Google Flow (Nano Banana) 2K image generation via shared Gemini session** (`common/flow-image.cjs`, `common/flow-image-mcp.cjs`, `common/flow-image-skill.md`, `common/flow-dom.cjs`, `common/flow-window-cdp.cjs`, `common/flow-image.js` `1.0.3`, `common/app-settings.js` `1.1.20`, `macos/native-controller.cjs`, `macos/native-attach.cjs`, `windows/native-controller.cjs`, `windows/native-attach.cjs`, `common/daemon.cjs`, `common/locales.json`):
  - **Standalone native `BrowserWindow` sharing `persist:agpa-gemini`**: Runs Google Flow (`https://flow.google.com/`) in a completely independent Electron `BrowserWindow` on macOS and Windows (reusing the signed-in Gemini session without touching the Gemini chat tab or overlaying Antigravity), with a fixed isolated-world `<webview>` fallback on Linux or before app restart. Automatically surfaces the visible Flow window whenever first-time sign-in, terms acceptance, or human verification is required.
  - **Local authenticated MCP server + Antigravity Skill routing**: Registers owned MCP server `antigravity-plugin-google-flow` (`flow_generate_image`, `flow_open_window`, `flow_status`) and installs the routing Skill (`~/.gemini/config/skills/antigravity-plugin-google-flow/SKILL.md`) so Antigravity Agents prefer Google Flow quota instead of Antigravity's built-in `image-generator` quota, controlled via **Settings → Application → Google Flow image generation (Nano Banana)** + **Open Google Flow** shortcut button across all 8 locales.
  - **Trusted CDP input & 2K full-resolution extraction**: Uses native CDP `Input.dispatchMouseEvent` / `Input.insertText` with deep Shadow DOM traversal and unlabeled bottom-right SVG arrow-button detection; upgrades 512px WebP grid thumbnails to full 2K (`2048×2048`) via Google media `=s0` upgrade, detail-view lightbox capture, and download-blob fallback, transcoding losslessly to match the requested `.png` / `.jpg` / `.webp` extension.
- **One-click Hot Reload button in Plugin Updates** (`common/plugin-update-settings.js` `1.2.8`, `common/daemon.cjs`, `macos/launcher.cjs`, `windows/launcher.cjs`, `common/locales.json`):
  - Add a **Hot reload** (`热重载` / `熱重載`) button beside **Check Plugin Updates** in **Settings → Application → Plugin updates**.
  - Preserves open Gemini sessions via `__AGPA_RELOAD_HANDOFF__`, syncs local source checkout changes when installed from source, cleanly re-injects all updated renderer modules, and respawns the daemon in 250 ms via exit code `75` on macOS/Windows (and automatic `systemd` restart on Linux).

## 1.28.6

- **Embedded Gemini disk cache control & automatic hygiene** (`common/cache-maintenance.cjs`, `common/gemini-inline.js` `1.2.24`, `common/daemon.cjs`, `common/distribution.json`):
  - Slow down background Gemini guest auto-reloads from 15 min to 60 min (45 min minimum gap) and skip background full reloads whenever Gemini has not been used in the current session or has been inactive for > 2 hours, stopping idle cache churn while keeping click-to-open and manual `↻` refreshes instant.
  - Run safe disk cache maintenance on daemon startup and every 6 hours to prune expired (> 7 days) and over-budget (> 150 MB, trimmed to 75% hysteresis target) files inside `Partitions/agpa-gemini/{Cache,Code Cache,GPUCache,DawnGraphiteCache,DawnWebGPUCache}` while preserving Chromium index metadata and never touching `Cookies`, `Local Storage`, `Session Storage`, or `Preferences`.
- **Automatic cleanup of stale driver & browser engine versions** (`common/computer-use.cjs`, `common/browser-engine-install.cjs`, `common/daemon.cjs`):
  - Automatically remove obsolete owned `computer-use/driver-*` and `browser/engine-*` directories after upgrading and during periodic daemon maintenance, keeping only the active installed version.
- **Log rotation & `helper.log` noise reduction** (`macos/launcher.cjs`, `windows/launcher.cjs`, `common/daemon.cjs`):
  - Rotate `helper.log` and `launcher.log` to a single `.1` backup once they reach 1 MB (capping total log size at ≤ 2 MB).
  - Exclude periodic `refreshPower` and `languageResolved` syncs from logging `preferences.saved`.
- **Bounded LRU & idle memory cache reclamation** (`common/transcript-reader.cjs`, `common/viewer-bundle.cjs`, `common/library.cjs`, `common/daemon.cjs`):
  - Enforce true LRU limits across `transcriptCache` (32), `routedModelDbCache` (64), and `analyticsFileCache` (400), and release daemon RAM caches (`transcriptCache`, `routedModelDbCache`, `analyticsFileCache`, viewer bundle, provider status, and library scan cache) immediately when Antigravity enters `waiting` state or after 10 minutes of inactivity.
- **Active-only Subagent titlebar badge** (`common/teamwork-badge.cjs`, `common/teamwork-badge.js` `1.0.4`):
  - Hide the top-right Subagent pill whenever all subagents are inactive/completed, show only the live active count (and list only active subagents in the popover), and require an explicit running indicator in Overview DOM fallback mode.

## 1.28.5

- **Hot-reload & daemon-restart resilience fixes** (`common/daemon.cjs`, `common/app-settings.js` `1.1.19`, `common/renderer.js` `1.11.8`, `macos/bootstrap.cjs`, `windows/install.ps1`):
  - **Fix planning language resetting to English after macOS launchd hot-reload**: Avoid seeding `lastResolvedLanguage` from `Intl` (`en-US`) when macOS `launchd` starts Node without `LANG`, wait for confirmed renderer language before syncing `~/.gemini/GEMINI.md`, proactively query `globalThis.__AGPAI18n?.language` once per attached client in `daemon.cjs`, and report the current language even on `app-settings.js` same-version early return (`reportLanguage(true)`).
  - **Hot-update injected Gemini styles & project presentation bindings**: Tag `#agpa-gemini-styles` with `data-version` (suite version) so CSS updates apply immediately on hot-reload; replace static destructuring of `globalThis.__AGProjectPresentation` in `renderer.js` with dynamic lookups and trigger `globalThis.__AGProjectAppearance?.reapply?.()` when presentation scripts re-inject.
  - **Complete runtime state sync & stale handoff cleanup**: Sync `GeminiSwitch` (`setPrewarm`/`setDocked`), `GeminiInline` (`setSidebarLimit`/`setRestyle`), `ContextBudget` (`setOverrideNative`), `powerMonitor`, `NativeWorkarounds`, and `ModelControls` in `updateAppState()`, clean up leftover `__AGPA_RELOAD_HANDOFF__` once per client after `ensure()`, and wire `prepare-reload.cjs` / `--restore` into `macos/bootstrap.cjs` and `windows/install.ps1` upgrade paths.
- **Model health attribution fix & official provider status monitoring** (`common/transcript-reader.cjs`, `common/provider-status.cjs`, `common/usage-dashboard.js` `1.0.9`, `common/daemon.cjs`, `common/distribution.json`, `common/locales.json`):
  - Attribute `ERROR_MESSAGE` steps to the session's resolved routed model (via `gen_metadata` / `requestedToRouted` / `latestResolvedModel`) and fold remaining error-only effort-suffixed buckets (e.g. `gemini-4-neon-high`) into their routed base model (`gemini-4-neon`), eliminating phantom `0%` all-red rows in the Model Health Timeline.
  - Integrate read-only official provider status monitoring (3-minute TTL cache) for **Google Gemini / Vertex** (`status.cloud.google.com` + Google Workspace Gemini feed), **Anthropic Claude** (`status.claude.com`), and **OpenAI** (`status.openai.com`) directly above the Model Health Timeline, displaying clickable status pills, active incident alerts, and direct links to each official status page across all 8 locales.
- **Computer Use screen-capture label fix** (`common/locales.json`):
  - Rename the `zh` / `zh-TW` label for `"Desktop screen capture tested"` to `"屏幕截图测试"` / `"螢幕截圖測試"`, eliminating the `"屏幕截图已验证 … 待验证"` contradiction before the test passes.

## 1.28.4

- **Eliminate Gemini cold reloads after long idle** (`common/gemini-inline.js` `1.2.23`):
  - Replace the blanket 5-minute idle hard-reload latch with per-conversation cache freshness (`isChatStale`): clicking never-visited conversations, `+` New Chat, or the top-right `Gemini` button while parked on `/app` now stays instant via warm Angular SPA navigation (fetching fresh cloud messages over RPC without tearing down the webview), even after hours of idle time.
  - Refresh from the cloud only when revisiting a conversation already cached in this SPA session (or currently open) after ≥ 5 minutes, while respecting `isSafeToReload()` draft protection and counting silent 15-minute background reloads toward freshness.
- **Subagent composer progressive responsive layout & duplicate ring fix** (`common/model-controls.js` `1.6.18`, `common/context-budget.js` `1.5.9`):
  - Deduplicate fallback composer host resolution to the innermost footer container and prune orphan context rings/speed pills, eliminating duplicate rings inside `.surface-composer-card` and `.surface-composer`.
  - Mirror the Main Agent composer's progressive responsive layout (`ResizeObserver` + Web Animations FLIP) on Subagent / Swarm Worker composers—keeping only subagent-supported controls (`+`, `◯`, `⏱ tok/s`, read-only `🤖 subagent`, `🎤`, `⏹/↑`) with wide single-row alignment, narrow balanced 2-row wrapping, and ultra-narrow speed icon compaction.
- **Accurate Subagent titlebar count & dual-theme contrast** (`common/teamwork-badge.cjs`, `common/teamwork-badge.js` `1.0.3`):
  - Read exact subagent totals and live running status from Antigravity's native Redux `trajectorySummaries.indexes.byParent` (matching the Overview panel even when closed or collapsed past 8 rows), with Overview DOM and `subagent-group-collapsible` fallbacks while excluding `@coordinator` messages inside worker views.
  - Replace the low-contrast dark-only `#d4b1ff` text and `👥` emoji with a crisp `currentColor` SVG icon and accessible Light (`#6d28d9`) / Dark (`#d8b4fe`) palettes across both the titlebar badge and popover.
- **Upstream sync (`Riccardo-Vecchi/antigravity-plugin` `v1.25.0` & `1cb8ad6`)** (`common/computer-use-release.cjs`, `common/plugin-update.cjs`, `common/distribution.json`, `common/model-ui.js` `1.8.7`, `common/model-controls.cjs`):
  - Update the reviewed Cua Driver to `0.73.6` with pinned Linux, Windows, and macOS universal SHA-256 checksums.
  - Clear stale installation errors after a newer update check (`result.at >= prefs.lastChecked`) and move `macos/README.md` into the macOS-only distribution list for pre-macOS Windows/Linux client upgrade compatibility.
  - Hide duplicate quota panels inside Antigravity's native context popup and include the native `[data-testid=context-usage-indicator]` in `layoutFor` flattening when native context override is disabled.

## 1.28.3

- **Accurate throughput speed for pure-text & final-reply turns** (`common/transcript-reader.cjs`):
  - Decode Antigravity's official `time_to_first_token` (`field 11`) and `streaming_duration` (`field 12`) protobuf durations from local SQLite `gen_metadata` (`ChatModelMetadata`) alongside routed backend model IDs (keeping `decodeGenMetadataRoutedModel` backward-compatible).
  - Measure per-step and per-turn `tok/s` directly from `streaming_duration` (with automatic `ttft + streaming_duration` fallback for single-chunk or buffered-thinking bursts) and record full `ttft + streaming_duration` toward `modelDurationMs`, eliminating missing speed (`2 步` / `—`) on pure-text conversations and final replies while ignoring `USER_INPUT` reading pauses in timestamp-diff fallback mode.
- **Refined Context Window ring warning thresholds** (`common/context-budget.cjs`, `common/context-budget.js` `1.5.8`):
  - Keep the Context Window ring neutral gray below `70%`, switch to yellow/amber warning (`elevated`) at `70%–89%`, and reserve red (`saturated`) for `≥ 90%`.
- **Effort label contrast & light/dark theme polarity fix** (`common/model-controls.js` `1.6.17`):
  - Reset native Tailwind `opacity: 0.7` (`opacity: 1 !important`) on accented `High` and `Extra High` effort badges in the model selector trigger so they no longer appear faded/disabled.
  - Fix inverted light/dark theme rules for `Extra High` (default light `#7c3aed`, overriding to `#d4b1ff` under `:root.dark` / `:root[data-theme="dark"]` / `body.theme-dark`, matching `.agpa-panel-effort`).
- **Auto permission blue accent & Settings badge localization** (`common/model-ui.js` `1.8.6`, `common/native-locales.json`, `common/native-i18n.js` `1.2.11`):
  - Change the `Auto` local permission tone from amber to crisp blue (`#3b82f6`), unify `review`/`default` green (`#55bd8a`), keep the inline `From settings` badge neutral inside colored permission rows, and localize `From settings` and `Run commands in sandbox; ask before sensitive operations.` (`zh` / `zh-TW`).

## 1.28.2

- **Antigravity `2.39.0` compatibility & native localization** (`common/native-workarounds.js` `1.1.5`, `common/gemini-switch.js` `1.2.13`, `common/usage-dashboard.js` `1.0.8`, `common/library-ui.js` `1.3.6`, `common/settings-navigation.js` `1.3.4`, `common/native-locales.json`, `common/native-i18n.js` `1.2.10`):
  - Match Antigravity `2.39.0`'s `[data-testid="holiday-frost-dismiss-button"]` directly and strip Material icon ligature text (`close`) when reading button text so hover-suppression and snow-ridge right-click continue working, and recognize both `[data-testid="holiday-snow-overlay"]` and `[data-testid="holiday-frost-overlay"]` canvases directly for battery/background frame throttling.
  - Set `data-browser-occluder="true"` while Gemini, Usage Dashboard, and Library overlays are open (removing it cleanly when hidden/parked) so Antigravity `2.39.0`'s WCV three-layer built-in browser yields cleanly instead of painting over plugin overlays.
  - Add native monochrome icons for all `2.39.0` Settings navigation tabs (`Credentials`, `Customizations`, `Developer`, `Running`, `AgentAccess`, `Agents`, `Environments`, `Projects`, `Permissions`, `Jetski Chat`) so they are no longer styled as project folders.
  - Expand `common/native-locales.json` (`zh` / `zh-TW`) with 23 new Antigravity `2.39.0` UI strings (`hide snow`, `Hide Seasonal Touches`, `Agent emotes`, native `Computer Use` permissions, `Agent Access`, `Running`, `Environments`, `Side question`, `Add Model` / `Edit Model`, `Install IDE`, browser site-data & Chrome import controls, and media-player shortcuts).
- **Real routed backend model IDs, full-history scrollable turn sparkline & accurate live speed** (`common/transcript-reader.cjs`, `common/context-budget.cjs`, `common/context-budget.js` `1.5.7`):
  - Decode per-step real routed backend models (e.g. `gemini-4-neon-r`, `gemini-4-neon`, `gemini-4-argon-trial`) read-only via built-in `node:sqlite` from `~/.gemini/antigravity/conversations/<uuid>.db` (`gen_metadata`), preserving all historical conversation turns (`#1..#N`) without 40-item truncation.
  - Redesign the Session Stats sparkline header into a balanced 2×2 grid (`#turn` / `tok/s` on the left, raw routed model ID with requested-model tooltip / `HH:MM:SS` on the right) and make the chart horizontally scrollable (with wheel-to-horizontal scrolling and pointer scrubbing across all turns).
  - Anchor live 3-second DOM speed estimation to the active tail turn with scroll-up/off-bottom suppression, elapsed-timer stripping (`3m 15s`, `189秒`), and minimum real-streaming token thresholds (`≥ 8` tokens, `≥ 2.0 tok/s`)—eliminating `600.0 tok/s` spikes when scrolling up through virtualized history and `66.2 ↔ 0.5 tok/s` jitter during silent thinking.
- **Gemini New Chat preload & stale cloud content refresh** (`common/gemini-switch.js` `1.2.13`, `common/gemini-inline.js` `1.2.22`, `common/daemon.cjs`):
  - Preload Gemini's lightweight New Chat page (`https://gemini.google.com/app`) in docked mode instead of auto-opening the first historical conversation, keeping `+` instant while syncing the sidebar in the background.
  - Automatically refresh conversation content from the cloud (without spinning `↻` and while protecting unsent drafts / active generations via `isSafeToReload()`) when opening any Gemini conversation or returning via the top-right toggle after ≥ 5 minutes of idle time, or when revisiting a conversation loaded ≥ 5 minutes earlier in the same SPA session.

## 1.28.1

- **Fix Gemini sidebar single-click reliability, warm guest parking, and docked active-row polish** (`common/gemini-sidebar.js` `1.0.15`, `common/gemini-inline.js` `1.2.20`, `common/gemini-switch.js` `1.2.11`, `common/gemini-switch.css`):
  - Suppress Antigravity's native selected sidebar conversation / nav-button highlight via `html[data-agpa-gemini-docked="true"]` while viewing a docked Gemini chat (keeping hover states intact and restoring the native highlight immediately on return).
  - Park hidden Gemini dialogs with `visibility: hidden; opacity: 0; pointer-events: none; z-index: -1` + `inert` instead of `display: none` so Chromium keeps the `<webview>` compositor warm across switches.
  - Stop triggering full `webview.reload()` on `window.focus` (run zero-cost DOM sync only), relax background silent auto-refresh to 15 minutes (skipping on battery or within 5 minutes of recent Gemini activity), and keep silent auto-refresh spinner-free (only startup sync and manual `↻` spin).
  - Fix 2026 Gemini UI (`lr26`) `side-navigation-content.rail` false-positive collapse detection when `bard-sidenav` is already `sidenav-open`, preventing `tryHydrateSidenav()` from accidentally clicking `side-nav-sparkle-button` (New Chat `/app`) once conversations are hydrated.
  - Diff rendered list signatures in `common/gemini-sidebar.js`, update active-row attributes in place, defer `list.replaceChildren()` during active `pointerdown`, and guard `openConversation()` fallback navigation with a cancelable `650ms` sequence timer so clicking any conversation opens cleanly on the first click.

## 1.28.0

- **Synced Gemini Conversations Sidebar & Docked Dual-Pane Fusion** (`common/gemini-sidebar.js` `1.0.13`, `common/gemini-sidebar-cache.cjs`, `common/gemini-inline.js` `1.2.15`, `common/gemini-switch.js` `1.2.9`, `common/gemini-switch.css`, `common/daemon.cjs`, `common/app-preferences.cjs`, `common/app-settings.js` `1.1.18`, `{macos,linux,windows}/desktop.cjs`):
  - Mount an independent collapsible **Gemini chats** section (`[插件]` badge, hover chevron, circular `↻` refresh and `+` new-chat buttons) directly above **Projects** in Antigravity's left sidebar, defaulting to a 3-row height (`84px`) with a bottom draggable resizer (`54px–60vh`, persisted across restarts, double-click resets).
  - Support **Dynamic (unlimited)** infinite-scroll loading (default), Top 5/10/20/30 caps, or Disabled under **Settings → Application → Gemini sidebar conversations**, plus right-click / `⋯` popover menus for Open, Pin/Unpin, Rename, and Delete.
  - Separate two complementary view modes: clicking a synced sidebar chat or `+` opens **Docked Dual-Pane Fusion** (keeps Antigravity's left sidebar visible, hides Gemini's duplicate inner sidebar off-screen without breaking Angular hydration, hides `Get app` / `下载应用`, applies gentle desktop-breakpoint zoom so Gemini renders its native desktop composer & model switcher, preserves New Chat's negative-`z-index` `.lm-glow` radial gradient, and keeps the top-right toggle as **Gemini**); clicking the top-right **Gemini** button enters **Native Full-Screen Gemini** (`100vw`, `1.0` zoom, native sidebar visible, top-right toggle becomes **Antigravity**).
  - Persist up to 50 sanitized conversation titles/links, collapsed state, and divider height atomically (`0o600`) to `gemini-sidebar-cache.json` across ephemeral-port restarts (cleared on sign-out, zero message content or credentials stored). On startup, render cached chats immediately while spinning `↻` in the header (up to 90s patience for slow networks, ignoring benign `ERR_ABORTED` / subframe `did-fail-load`), silently preload the first cached or live conversation (`300ms` prewarm), and display a subtle top-center **First load may take a moment…** pill if clicked before cold boot finishes.
  - Adapt to the 2026 desktop Gemini UI (`bard-sidenav.collapsed` / `side-navigation-content.rail` via `button[data-test-id="side-nav-sparkle-button"]`) with 20-step progressive hydration backoff, hover manual refresh (`↻`), and safe background auto-refresh (90s focus cooldown / 3m interval, skipping unsent drafts, active generations, and open modals).
- **Live Light / Dark / System Theme Sync Across Docked & Full-Screen Gemini** (`common/gemini-inline.js` `1.2.15`, `common/app-settings.js` `1.1.18`):
  - Observe Antigravity's `document.body` (`theme-light` / `theme-dark`), `document.documentElement`, and system `prefers-color-scheme` changes to instantaneously switch Gemini's native `body.dark-theme` / `body.light-theme` tokens and `color-scheme` in both **Docked Dual-Pane Fusion** and **Native Full-Screen Gemini** modes without reloading or losing drafts (restoring original guest theme cleanly when disabled).
- **Gemini Titlebar Title Sync & Hover-Peek Sidebar Support** (`common/gemini-origin.js` `1.1.3`, `common/workspace-ui.js` `1.2.6`, `common/window-chrome.css`):
  - Hide Antigravity's native breadcrumb while viewing trusted `https://gemini.google.com` pages and display `Gemini / <conversation title>` safely in the host titlebar, while allowing hover-peek sidebar expansion in docked mode.
- **Restore Sidebar & Snow-Ridge Right-Click Fixes on Antigravity 2.38.0** (`common/native-workarounds.js` `1.1.4`, `docs/{,en/,zh-TW/}NATIVE_WORKAROUNDS.md`):
  - Restore `UI-03` sidebar row/project right-click menu redirection to **Active** on Antigravity `2.38.0` and ensure right-clicking the snow-ridge area reliably reveals the localized `隐藏飘雪` toggle.
- **Distribution Manifest Guard & Expanded Test Coverage** (`common/distribution.json`, `common/prepare-reload.cjs`, `tests/distribution.test.cjs`, `tests/gemini-sidebar-cache.test.cjs`, `tests/browser/gemini-sidebar.spec.cjs`):
  - Add automated verification in `tests/distribution.test.cjs` that every runtime file loaded by `common/daemon.cjs` is included in `common/distribution.json`, and add unit + real-Chromium Playwright tests covering disk caching, startup spinner/hydration, first-chat preload, first-load hint, docked vs. native modes, New Chat glow & model switcher survival, and dual-mode theme sync.

## 1.27.2

- **Fix native UI i18n loss after in-app hot-reload updates** (`common/daemon.cjs`, `common/prepare-reload.cjs`):
  - Decouple `__AGPANativeI18n` injection and catalog refresh (`setCatalogs`) from `__AGPAI18n`'s version check in `common/daemon.cjs` so hot-reloading into a new daemon always re-injects or refreshes native localization even when `i18n.js`'s version is unchanged.
  - Add `__AGPANativeI18n` to `common/prepare-reload.cjs`'s reload handoff list to eliminate native UI flicker back to English during in-app updates, and include `__AGUsageDashboard` and `__AGNativeWorkarounds` in `Client.destroy()` teardown.
  - Clarify in `docs/NATIVE_WORKAROUNDS.md` (trilingual) that the 3+1 workaround sunset window counts **3 official Antigravity releases** (not plugin patch releases), keeping `UI-03` at `1 / 3` on Antigravity `2.38.0`.

## 1.27.1

- **Native Context & Quota Integration, Full-Model Auto-Calibration & Turn Badges** (`common/context-budget.js` `1.5.3`, `common/context-budget.cjs`, `common/app-settings.js` `1.1.14`):
  - Add an optional **Override native context indicator** toggle directly below Antigravity's native **Context and quota indicator** setting (with **Appearance → Advanced** expanded automatically).
  - Read exact Antigravity `ContextWindowUsage` (`estimatedTokensUsed`, `maxContextTokens`, `tokenGroups`), `TrajectoriesContextProvider`, and Redux `clientModelConfigs` (`contextWindowOptions`) data, auto-calibrating per-model and per-effort context ceilings (including `Gemini 4 Neon High = 512K`, `Argon/Carbon/Hydrogen = 512K`, etc.) on startup, conversation switch, and model/effort switch without stale cross-model carryover.
  - Display the exact 1-based conversation turn number badge (`#N`) next to the timestamp in every assistant response toolbar, resolving true turn indices even in virtualized long conversations (visible regardless of `overrideNative`).
- **Zero-Latency Planning Language Sync & Optional Title Sync Split** (`common/planning-language-rule.cjs`, `common/app-preferences.cjs`, `common/daemon.cjs`, `{macos,linux,windows}/desktop.cjs`, `common/app-settings.js`):
  - Split language sync under **Settings → Appearance → Language** into two independent toggles: **Sync agent planning language** (default ON, zero extra tool calls / eliminates ~30s first-turn delay) and **Auto-sync new conversation titles** (default OFF; when enabled, uses a direct local `ConversationService/UpdateConversation` API call without reading skill docs and skips greetings / short Q&A).
- **Native Functional Workarounds, 2.38.0 Right-Click Auto-Yield & 3+1 Sunset Policy** (`common/native-workarounds.js` `1.1.3`, `common/app-preferences.cjs`, `common/app-settings.js`, `docs/NATIVE_WORKAROUNDS.md`):
  - Add an independent **Fix known native functional bugs** toggle under **Settings → Application → Startup** (itemizing fixed bugs and recommending updating Antigravity if issues occur): preserves active `ask_question` prompts and keeps follow-up messages properly queued when **Queued messages** is set to **Queue** (while honoring `Alt+Enter`, queued-card **Send Now**, **Send Immediately** mode, Dismiss, and Stop).
  - Automatically yield sidebar row/project right-clicks to Antigravity 2.38.0+'s native `electronNative.showContextMenu` + React `onContextMenu` menu while keeping the three-dots fallback for older builds (`UI-03` enters its 3-release conditional window, `1/3`, to be removed in the 4th release).
  - Document upstream bug version tracking and the **3-release conditional → 4th-release removal** sunset policy in trilingual `docs/NATIVE_WORKAROUNDS.md`.
- **Cross-Platform Battery Animation Power Saver** (`common/power-state.cjs`, `common/native-workarounds.js`, `common/daemon.cjs`, `common/app-settings.js`):
  - Detect battery vs. AC power via native OS APIs (`pmset` on macOS, `/sys/class/power_supply` on Linux, `SystemInformation.PowerStatus` on Windows) and add **Optimize animations on battery** under **Settings → Appearance** (caps snow at 30 FPS on battery, pauses when unfocused, and keeps transitions lightweight).
- **Unified Native Settings UI Polish** (`common/app-settings.js` `1.1.14`, `common/workspace-ui.js` `1.2.4`, `common/plugin-update-settings.js` `1.2.7`, `common/computer-use-settings.js` `1.5.8`, `common/companion-ui.js` `1.9.6`, `common/settings-navigation.js` `1.3.3`):
  - Fix mixed inline setting row alignment/padding (resolving the inner padded native `tU` container instead of `0px` outer wrappers), eliminate double `.divide-y` dividers, fix switch thumb right-edge clipping at 14px font sizes via symmetrical travel math, and dynamically sync `.agy-card` border-radius (`16px`), row padding, and `h3` section heading typography across all 6 settings UI modules (covered by new Chromium regression test `tests/browser/app-settings.spec.cjs`).
- **Expanded Antigravity 2.38.0 Native Localization** (`common/native-locales.json`, `common/native-i18n.js` `1.2.9`, `common/locales.json`):
  - Localize Antigravity 2.38.0's **Environment** settings (Network secrets, Environment variables, Add/Replace modals, `.env` paste/parse, Auth formats, validation errors) and **API Keys** (`Gemini API Key`) section in `zh` and `zh-TW` (expanding `native-locales.json` to 863 entries per locale).

## 1.27.0

- **Antigravity 2.38.0 compatibility & selective upstream ports**:
  - Deduplicate model provider icons when Antigravity 2.38.0 renders native leading provider icons while preserving Orchestrator fallback and reusing native provider artwork in **Manage models** and **Usage** popups (`common/model-ui.js` `1.8.5`).
  - Hide Antigravity 2.38.0 updated native effort chevrons (`>`) in the model selector, remove `Orchestrator`'s empty leading `[data-icon]` placeholder, and include `Orchestrator` in **Manage models** with automatic migration of legacy `Orchestrator (Neon/Argon/...)` shortcuts, ordering, and preferences (`common/model-preferences.cjs`, `common/daemon.cjs`, `common/model-controls.cjs`).
  - Reuse custom project icons/emoji on unambiguously matching project folders in Project Settings (`common/settings-navigation.js` `1.3.2`).
  - Upgrade reviewed Cua Driver from `0.68.0` to `0.73.0` with pinned Linux, Windows, and macOS universal SHA-256 checksums (`common/computer-use-release.cjs`).
- **Narrow composer responsive layout & FLIP transitions** (`common/model-controls.js` `1.6.15`):
  - Dynamically detect actual single-row fit and smoothly transition via bounded GPU FLIP animation in strict priority order: full single row → balanced 2-row layout (Row 1: `+ 🐝v` left, `○ ⏱ tok/s` right; Row 2: model left, permissions + voice/send right) → collapse permission text (`自动` → shield icon) while preserving expanded button padding/spacing when space allows → shorten model prefixes (`Neon` / `Carbon` / `Hydrogen` / `Orc ...` / `Opus` / `Sonnet`, `Extra High` → `ExHigh`) → ellipsize only the model name while keeping the effort badge permanently unclipped.
- **Usage Dashboard & Model Health Timeline fixes** (`common/transcript-reader.cjs`, `common/usage-dashboard.js` `1.0.7`):
  - Compute per-model health success rates from full request/error totals with chronological per-model outcome sampling and wire **Model Health Timeline** to active Time Range and Project filters.
  - Offset the full-screen dashboard below the native macOS titlebar with `-webkit-app-region: no-drag` so top-right `×` / `↻` buttons are always clickable, and intercept the top-left native Back (`←`) button (plus `Cmd+[` / `Alt+ArrowLeft`) to close the dashboard cleanly.
- **Seasonal `Hide snow` localization & right-click reveal** (`common/native-locales.json`, `common/native-i18n.js` `1.2.6`, `common/native-workarounds.js` `1.0.6`):
  - Localize `Hide snow` / `Show snow` (`隐藏飘雪` / `显示飘雪` & `隱藏飄雪` / `顯示飄雪`), suppress hover pop-in by default, and reveal the toggle only on right-click inside the top snow animation area strictly above the outer composer workspace bar.
- **Independent repository docs restructure & `AGENTS.md` update**:
  - Promote Simplified Chinese to the default primary language across root `README.md`, `{macos,linux,windows}/README.md`, and `docs/*.md`, moving English to `*.en.md` / `docs/en/*.md` (updating `common/computer-use-settings.js` `1.5.5` doc links and `tests/macos.test.cjs`).
  - Refresh repo phrasing and upstream/community acknowledgements after detaching from the upstream fork, and document origin/selective-porting/doc-language rules in `AGENTS.md`.

## 1.26.1

- Fix reasoning-effort dock thumb jumping back to `Low` (`index 0`) on `scroll` or `resize` events when opening the model selector while `High` (or another non-first level) is active (`common/model-controls.js` `1.6.6`): initialize `current.activeIndex` on mount and derive reposition snapping directly from the slider's active index.
- Optimize spring-physics effort slider rendering (`common/model-controls.js` `1.6.6`): cache track geometry via `ResizeObserver` to eliminate per-frame `clientWidth` reads and `width` writes inside `requestAnimationFrame`, toggle `will-change: transform` only while animating/dragging, and honor `prefers-reduced-motion: reduce`.

## 1.26.0

- Add minimalist **Local Usage Overview Card** and **Full Usage Dashboard** (`common/usage-dashboard.js` `1.0.6`, `common/transcript-reader.cjs`, `common/daemon.cjs`, `common/app-settings.js` `1.1.5`): displays 6 local KPI cards, a square-cell activity heatmap, localized classic-literature token equivalents (`《红楼梦》`, `《紅樓夢》`, *War and Peace*, 『源氏物語』, etc.), collapsible summary bar, full 53-week Usage Dashboard (Overview, Requests, Errors, Quota, and Model Health Timeline via sidebar **View Usage** click), smart centering above the new-chat composer, auto-hide in short windows (`< 550px`) so the composer always stays visible, and a **Settings → Application** toggle.
- Add real-time **Session Throughput & Dynamic Speedometer Gauge** (`common/context-budget.js` `1.4.3`, `common/context-budget.cjs`): 3-second rolling instantaneous `tok/s` sampling with automatic mid-turn `transcript.jsonl` refresh, animated 0–110 `tok/s` neutral SVG speedometer dial, interactive Session Stats throughput sparkline popover, redesigned flat Context Window breakdown popover (preserving inline `.agpa-compaction-marker` badges and clickable `#turn` jump chips), and ring-only context indicator.
- Refine composer footer & model controls (`common/model-controls.js` `1.6.5`, `common/model-controls.cjs`, `common/model-ui.js` `1.8.2`): group left status (`+`, multi-agent bee, context ring, speed gauge) and right actions (model picker, frameless semantic-color permissions trigger that stays full-opacity when disabled during active turns, voice, send), fix horizontal layout when permissions are absent, eliminate model panel hover width jitter, and support dual **Orchestrator + Executor** effort/model sections with silent flash-free `Settings → Models` sync.
- Audit and polish `zh` / `zh-TW` native localization (`common/native-i18n.js` `1.2.5`, `common/native-locales.json`, `common/locales.json`): preserve `Medium` on Settings model effort pickers while translating standalone `Medium`, fix multi-unit duration formatting (`1d 5h` / `1天5小时`), and remove unwanted CJK-Latin spacing.
- Add README acknowledgements (`README.md`, `README.zh-CN.md`, `README.zh-TW.md`) for functional design inspiration from `agy-powertools` and `agy-claude-style`.

## 1.25.2

- Add cross-platform optional **Fix known native UI issues** toggle (`common/native-workarounds.js` `1.0.3`, default ON under **Settings → Application**): makes macOS media lightbox top-bar buttons clickable (`-webkit-app-region: no-drag`), recovers blank viewports/scroll shifts after inline confirmation cards unmount, and redirects right-clicks on sidebar conversation rows and project folders to their native localized DOM `⋮` menu.
- Add bidirectional input auto-focus when switching between Antigravity and embedded Gemini (`common/gemini-switch.js` `1.2.4`, `common/gemini-inline.js` `1.2.2`), focusing the Gemini `<webview>` input on open and the Antigravity Lexical composer on return.
- Redesign the reasoning-effort selector (`common/model-controls.js` `1.4.2`) into a responsive Apple-style spring-physics draggable snap dock (adaptive 2–5+ stops, theme-colored `High` + purple `Extra High`, locked bold width with zero layout shift): stays open while tapping/dragging stops, keeps the hidden native model panel suppressed during bridge transitions, and scopes Orchestrator row suppression strictly to the composer model menu so Settings' Executor/Orchestrator model pickers retain native chevrons, effort submenus, and steady width.
- Streamline the model picker (`common/model-ui.js` `1.7.1`): remove boxed Gemini element badges in the menu/toolbar (keeping variant descriptions in **Manage models**), eliminate hover row-height jumping, collapse unpinned row actions cleanly until hover, hide `(i)` badges until row hover, add automatic group dividers for Orchestrator and third-party models, and fully localize the standalone Usage popup (`Weekly limit`, `Daily limit`, `{window} limit`, duration formatting, and model group headings).
- Upgrade native & plugin i18n (`common/native-i18n.js` `1.2.1`, `common/native-locales.json` expanded to 730 `zh`/`zh-TW` entries, `common/i18n.js` `1.8.9`, `common/locales.json`): zero-flicker synchronous translation for popups/tooltips and live timers (`Thinking for` / `Working for` / `Running for`), 40+ step action verbs, text-selection toolbar (`Quote` / `Side Question`), Queued Messages, Copy & Display Options submenus, model `(i)` tooltips, built-in `/` slash commands & Antigravity built-in skills (including hover preview cards), and localized Settings plugin badges (`插件` / `外掛程式`).
- Fix macOS `Antigravity (Customized).app` "not responding" alert (`macos/launcher.cjs`): keep `--launch` strictly short-lived (retrying LaunchAgent socket readiness or spawning a detached `--watch` daemon before exiting) so the `.app` wrapper never lingers in LaunchServices without an AppleEvent loop.
- Add `AGENTS.md`, trilingual Electron dual-process compliance architecture SVG diagrams (`docs/images/architecture*.svg`), full `zh-CN` and `zh-TW` Linux & Windows guides (`linux/README.zh-*.md`, `windows/README.zh-*.md`), and CJK typography cleanup across all Chinese docs.

## 1.25.1

- Fix `common/i18n.js` (`1.8.8`) in `system` mode so explicit non-English `<html lang>` changes from the native app take precedence over an English `navigator.language`, while preserving OS display-language priority when `<html lang>` is English or unset.
- Fix Extra effort colors in `common/model-controls.js` (`1.3.16`) so dark mode preserves `#a464f6` / `#d4b1ff` while light mode (`:root.light` / `:root[data-theme="light"]`) uses crisp `#7c3aed`.

## 1.25.0

- Port launch-time self-install and incremental source sync across all three platforms via the shared `common/bootstrap-core.cjs` engine (`macos/bootstrap.cjs`, `windows/bootstrap.cjs` + `windows/start.ps1` / `install.ps1 -SourceSync`, and `linux/bootstrap.cjs` + `linux/start.sh` / `install.sh --source-sync`), with SHA-256 fingerprinting and anti-downgrade protection.
- Complete cross-platform parity for Linux and Windows: initialize `language`, `syncPlanningLanguage`, and `geminiPrewarm` defaults in `linux/desktop.cjs` (plus localized zh/zh-TW disconnect notifications), handle Windows CRLF line endings in `common/planning-language-rule.cjs`, and dynamically measure the native titlebar height (`--agpa-titlebar-height`) in `common/gemini-switch.js` / `common/gemini-switch.css`.
- Rename repository and updater endpoints from `L245T/antigravity-plugin-macos` to `L245T/antigravity-plugin` to reflect unified macOS, Linux, and Windows support, and refresh trilingual README, platform guides, configuration, update, and development docs.

## 1.24.1

- Preserve the dropdown chevron on the composer permissions pill while a conversation is running (`aria-disabled="true"`) via pure CSS `::after`, preventing asymmetric width shrinkage.
- Switch the macOS menu bar tray icon to native monochrome Template Images (`app.asar/trayTemplate.png` for Antigravity and a `@2x` monochrome silhouette for Gemini) while keeping full-color Dock icons.
- Add built-in self-installing bootstrap (`macos/bootstrap.cjs`) and standalone `.app`/`.dmg` packager (`macos/build-app.sh`) so `Antigravity (Customized).app` automatically installs/syncs on launch without re-running `install.sh` (with downgrade protection and optional `--source-sync` / `--sign` / `--dmg`).

## 1.24.0

- Full macOS port (`macos/`) for Apple Silicon (`arm64`) and Intel (`x64`): LaunchAgent helper and autostart, dynamic Dock & menu bar tray icons, Chrome DevTools MCP browser discovery, Unix socket path-length compatibility, and non-invasive `Antigravity (Customized).app` launcher.
- macOS Computer Use (`Cua Driver 0.68.0` universal binary in `--direct` mode), Redux `mcpServerStatesApi` native MCP detection fix, and one-click macOS Accessibility & Screen Recording System Settings buttons.
- Native macOS UI restyling: grouped Settings cards with `(plugin)` tags, light-mode dark-block fixes, unified `28px` composer/header controls, and a restrained native-styled Context Window popup.
- Silent background Gemini prewarm (enabled by default) and dynamic top-bar **Gemini / Antigravity** toggle button.
- Full i18n dropdown (`System` / `简体中文` / `繁體中文` / `English`) with system-language priority, 446+ reversible native Antigravity UI localizations and dynamic chat chrome formatters, plus optional global rule sync for Agent planning & new conversation title language (`~/.gemini/GEMINI.md`).
- Independent `L245T/antigravity-plugin-macos` updater with `darwin-universal` release packaging and `launchctl` hot-restart/rollback.
- Complete trilingual documentation (**English**, **简体中文**, **繁體中文**) with language-aware setup guide links.
- Includes upstream unreleased updates: transcript-confirmed compactions in the fallback Context Window and pinned Cua Driver 0.68.0 checksums.

## 1.23.5

- Restore custom project icons and remote badges in the expanded sidebar on Antigravity 2.35.0.
- Show custom project icons and remote badges in conversation hover cards.

## 1.23.4

- Select the Orchestrator master directly from its submenu. Use the composer slider to change effort.
- Update the reviewed Cua Driver to 0.58.1 with pinned release checksums. When Computer use and automatic plugin updates are enabled, install the reviewed version at startup for existing managed installations.

## 1.23.3

- Support the native Orchestrator master picker in Antigravity 2.34.0. Show a dedicated Orchestrator icon and provider icons for the available master models.
- Show Orchestrator's current effort in the composer effort control. Wait for the master's native options before opening the slider and keep the selected master when changing effort.
- Hide duplicate effort chevrons in the model picker while preserving Orchestrator's native master submenu.

## 1.23.2

- Detect Linux AppImage launches that drop the local plugin connection, including Antigravity’s updater restart. Show a desktop notification with recovery steps while the app stays open.

## 1.23.1

- Align shortcut selectors in a shared column in Manage models, including unavailable models and narrow windows.

## 1.23.0

- Assign optional Ctrl+Alt+letter shortcuts per model in **Manage models**. Shortcuts target the exact catalog entry and report when it is unavailable. Adapted from PR #8 by FrancescoMin.
- Reorder favorites, visible models and hidden models within each group. Restore catalog order independently of other preferences.
- Show Gemini 4 element symbols beside the Google logo in the picker and composer. Manage models includes brief use cases and updated keyboard-accessible controls.
- Keep usage in the sidebar, suppress previously seen New labels and hide duplicate effort labels from the first paint of the picker.
- Group External browser under the native Browser settings page, with a globe icon and a separate section. Older layouts retain the standalone settings entry.
- Prefer the native context indicator and matching native Library previews when available.

## 1.22.5

- Restore plugin connectivity with Antigravity 2.33.0 by enabling loopback debugging in the application launchers. Accept origin-only native page URLs during discovery and helper reload.
- Recognize Gemini 3.8 Flash's estimated 256k compaction threshold and refresh the meter when the model label changes in place. Includes PR #7.
- Update the Linux compatibility baseline to Antigravity App 2.33.0.

## 1.22.4

- Update the fallback compaction meter to 512,000 tokens for Gemini 4 Argon, Carbon and Hydrogen.
- Update the reviewed Cua Driver to 0.52.9 with pinned Linux and Windows release checksums. Preserve existing installations and access settings until the driver is explicitly upgraded.

## 1.22.3

- Show progress toward automatic compaction in the fallback context indicator for models with a known threshold. Keep the model capacity visible in the click panel and defer to the native indicator when available.

## 1.22.2

- Restore custom project icons and remote cloud badges in project search, conversation search, and the composer project picker.

## 1.22.1

- Add a localized **Multi-agent modes** heading above Swarm, Boost, and Teamwork.

## 1.22.0

- Group **Swarm**, **Boost**, and **Teamwork** in the composer. The main icon follows the native command in the draft and defaults to Swarm in new chats. Keep the reasoning slider independent, with violet styling for native **Extra**.
- Show provider icons in the Automations model picker. Identify **Orchestrator (Argon)** with the Google G and a converging arrow, and use a colored organization chart for Teamwork.
- Reuse one live **View Usage** popup across views and both sidebar layouts. Keep the native Usage action available in the model menu.
- Put the Antigravity return button beside Share in Gemini and add an icon-led edit menu with Cut, Copy, Paste, and Select All.
- Restore the compact navigation and project icons and match the Library label to native sidebar typography. Offer the native viewer for matching PDF and Markdown files in their source conversation.
- Simplify Computer use settings and pin the reviewed Cua Driver **0.47.23** prerelease. In-place upgrades preserve desktop access settings.

## 1.21.0

- Map **Ultra** on the compact effort slider to Antigravity’s native `/swarm` command. Ultra follows the model’s native levels, including **Extra** when available.
- Update the Linux compatibility baseline to Antigravity App **2.31.2**.
- On Windows, show the browser’s remote-debugging address with a copy control and enable Connect after remote debugging is detected.

## 1.20.0

- Replace the browser extension with official Chrome DevTools MCP tools: choose a Chromium browser and authorize the native connection. Remove the extension, Native Messaging runtime and extension packaging.
- Release browser control at task completion with `release_browser`, or after one idle minute. Keep browser windows open and avoid reconnecting during Settings refreshes.
- Restore Browser use controls when reopening Settings and match native text sizing for Browser use, Computer use and View Usage.
- Preserve remote-project identity with a smaller native cloud badge; restore custom project icons in pinned and grouped conversation subtitles, including after module reloads.
- Update Cua Driver to stable **0.46.1** with pinned release checksums. Tested with **Antigravity 2.31.0 on Linux**; the new browser connection was verified with Brave. Other Chromium variants and Windows still require live compatibility testing.

## 1.19.0

- Simplify Browser use with one-time whole-browser authorization, remembered reconnection and optional individual-tab sharing under Access settings. Explicit disconnect and browser cancellation revoke saved access.
- Add provider logos to native and standalone Usage, including both Claude and GPT logos for their shared quota.
- Keep hidden models in a collapsible Other group with direct hide/restore controls.

## 1.18.2

- Show a graphical global-context overview on hover; clicking keeps the full breakdown. Replace the native text tooltip and refresh the first README screenshot.

## 1.18.1

- Start visible Library thumbnails on opening, filtering and scrolling even when Electron defers visibility-observer callbacks. Keep loading bounded and release timers on close.

## 1.18.0

- Remove per-turn context calculations, badges and tooltips; preserve the global context indicator beside the model selector.
- Center and fit 3D thumbnail cameras around the whole model.
- Add visible-card thumbnails and document excerpts to Library, with sorting, bounded caching and an isolated offline renderer.
- Keep native quota information available from Usage outside conversations, with hover, refresh and automatic dismissal.
- Validate large update payloads without recursive Base64 regex matching, preserving strict size, hash and encoding checks.
- Recover the graphical session for boot-started Linux services, correctly report GNOME helper state and run the actual desktop capture check.

## 1.17.0

- Restore project icons, colors and editing on Antigravity 2.29, and keep Usage docked beside its sidebar button with native glass styling.
- Prefer native context usage and sidebar animations. Hide the fallback context ring in new chats; show a compact percentage ring before the model in existing conversations, with a colored breakdown and clearly labeled estimates.
- Update the checksum-pinned Cua Driver to stable 0.38.0. Keep reasoning-effort controls retryable after slow native submenu rendering.
- Reduce repeated UI scans and transcript reads, preserve native controls and improve controller cleanup.

## 1.16.2

- Keep the context-window control visible in new chats, with an explicit pending state until conversation data is available.

## 1.16.1

- Include PR #4: per-turn token metrics and context estimates with transcript hydration, compaction tracking, localized tooltips and a Teamwork badge.

## 1.16.0

- Keep the Usage popup beside its sidebar icon from the first frame, without briefly appearing in the top-left corner.

## 1.15.1

- Move **View Usage** from the model menu to the sidebar above Settings, keeping the native live quota information.

## 1.15.0

- Keep the closed effort label compact as **Ultra**, retaining **Ultra (Teamwork)** inside the slider. Match the native upward chevron and emphasize the model over the effort label.
- Hide duplicate simple native effort submenus while preserving the native model list and complex context-window options.
- Open user-initiated external Gemini links in the default browser, including button-driven new-window requests, without enabling popups or replacing the guest.
- Refresh the first README screenshot with the current real interface.

## 1.14.0

- Show trustworthy host-owned origin and accessible names outside Gemini without replacing its guest or disrupting federated sign-in.
- Load document/3D preview engines only on first use; retry failed reads and discard stale requests.
- Simplify plugin settings to update controls and the enable/disable switch; remove the technical compatibility checklist. Keep the existing one-click HTML online-resources control without an additional confirmation.
- Consolidate CDP connection handling, bound CSV column retention and fix update-operation state during DOM changes.
- Add privacy-preserving operational diagnostics, full JavaScript linting, incremental formatting and strict JSDoc checks.
- Add real sandboxed parser/browser regression tests, reproducible vendor notices and contributor/developer documentation.


## 1.13.0

- Separate model and reasoning-effort controls on the right of the composer; keep approval permissions on the left without moving native DOM controls.
- Add a keyboard-accessible stepped effort slider driven by enabled native options, with per-model memory and a safe fallback for unavailable levels or complex context-window menus. Fixed-effort models keep their native presentation.
- Add **Ultra (Teamwork)** after High: select native High and prepend the native `/teamwork` command once. Keep the violet slider/selector synchronized with manual command insertion/removal, with a brief burst honoring reduced-motion preferences. Teamwork is scoped to the current draft and never submits it.
- Add isolated real-renderer regression checks for preview/commit, keyboard use, model switching, narrow layouts and complete cleanup.

## 1.12.0

- Add a Browser use activation switch matching Computer use. Disabled pages keep only activation controls and actionable errors; disabling revokes sharing without uninstalling the extension.
- Keep a browser picker and a direct Open [browser] Extensions action available while enabled. Open the selected Chromium browser’s own extension list for Reload; remove the redundant off command from advanced help.

## 1.11.1

- Keep connected/shared tabs usable when an older extension omits scope metadata; do not mistake that metadata gap for a mandatory reload.
- Put Refresh status in the main Browser use actions and clarify the difference from reloading the browser extension.
- Call setup/update/recovery pages “browser extension” and explain that Antigravity Browser is the extension bundled with Antigravity Plugin. Open the extension list for Reload, with explicit Developer mode instructions.

## 1.11.0

- Detect the browser extension’s installation separately from its live connection. Offer reconnect, enable/reload or missing-folder recovery instructions, and open a standard profile containing the installed copy.
- Make folder-copy instructions name the browser’s Load unpacked folder-selection window, with Linux and Windows location-bar shortcuts. Keep browser approval and sharing explicit.
- Replace the README document preview with a current, privacy-safe Computer use screenshot including Browser use in settings navigation; clarify packed-extension distribution limits.

## 1.10.1

- Check for plugin updates every 24 hours, preserving the schedule across restarts; forced checks remain immediate.
- Use a single equal-width screenshot table in the README, refresh the colored Antigravity interface and show Library’s interactive teapot preview.

## 1.10.0

- Add an independent Library switch under Appearance; disabling hides navigation, closes previews and stops discovery while preserving saved preferences and originals.
- Separate Generated, Uploaded and All views, with independent format/search/favorite filters, source labels, automatic discovery of supported local conversation uploads and deduplicated paths. Adding files opens the Uploaded view.
- Make synchronized sidebar transitions the single active-plugin behavior and remove the old motion preference and settings control.
- Keep additions in English unless the native app explicitly declares another interface language; simplify the README feature list.

## 1.9.1

- Fix main sidebar targeting when a file viewer exposes its own sidebar button. Keep its state independent and remove the extra blank space in Library.
- Synchronize compact-rail and sidebar transitions, use a sliding overlay for hover mode, fix hover re-entry timers, and keep Library aligned throughout a transition. Add a local Smooth sidebar transitions choice while honoring system reduced motion when it is off.
- Replace Library’s native file-type menu with a themed, keyboard-accessible popover. Keep its selected label and icon synchronized.
- Show Google Gemini in the top-left menu bar while Gemini is open and restore native Antigravity menus on return.

## 1.9.0

- Add Library below Automations and in the compact rail, with local artifact discovery, search, file-type filters, favorites and explicit file additions. Keep originals and official profiles unchanged.
- Bundle offline DOCX, XLSX, PPTX content, Markdown, image/media and 3D previews in isolated viewers. Add selected-text discussion drafts without sending messages; preserve existing draft content.
- Add Expanded, Compact and Expand on hover sidebar modes under Appearance. Keep native sidebar controls and keyboard access.
- Use a transparent colored Antigravity logo in the header and set the window title to Google Gemini while its view is open, restoring the latest native title on return.
- Translate new controls into all seven supported languages and retain third-party licenses with reproducible, locked viewer builds.

## 1.8.0

- Distinguish Check Antigravity Updates from Check Plugin Updates in the Antigravity menu; keep the official updater action intact and route plugin checks to its own settings/status.
- Add a persistent Enable plugin switch under Application → Plugin updates, with disable confirmation and reactivation in the same place.
- Revoke Computer use and Browser use while paused, restore native icons, and keep preferences, desktop startup choices and existing Gemini web contents. Resuming customizations does not automatically regrant tool access.
- Keep only management controls active while paused; stop automatic plugin-update timers until re-enabled. Translate the new controls into all seven supported languages.

## 1.7.0

- Merge PR #2 by @FrancescoMin: fix legacy Windows upgrade paths, PowerShell 5.1 rollback and locked/empty migration directories.
- Add model favorites, recoverable hidden models and offline laboratory logos in the native menu and selected model. Store these preferences separately from native model/policy configuration.
- Color approval presets without changing their behavior.
- Simplify Browser use to the next required action, with recovery paths in one collapsed help section. Avoid status polling while the page is closed or the window is hidden.
- Reuse migration metadata checks without repeatedly hashing large driver binaries just to detect empty roots.

## 1.6.1

- Show official Brave, Chrome, Edge, Vivaldi, Opera and Chromium icons next to detected browser names, including the selected value and open menu.
- Use an accessible keyboard-operable browser picker with offline bundled icons and a neutral fallback for other Chromium browsers.

## 1.6.0

- Hide all Computer use configuration and diagnostics while disabled, keeping its activation switch, summary and actionable errors. Preserve saved access when re-enabled.
- Publish a reproducible, allowlisted Manifest V3 extension ZIP with every release and explain browser installation approval in the guide. No policy or browser-profile bypass.
- Give tray-created Linux windows a stable hidden desktop identity and refresh their selected icon even when its preference is unchanged. Preserve foreign desktop entries.
- Extract and regression-test Computer use switch state, centralize daemon injection versions, validate extension archives, and refresh the startup and disabled-mode screenshots.

## 1.5.1

- Detect older connected extensions and keep their browser-setup step visible, with reload or missing-folder recovery instructions after migration.

## 1.5.0

- Consolidate code, extension, settings and runtime under the canonical antigravity-plugin roots, with hash-verified migration, conflict detection and rollback. Remove the previous roots and Linux service after success.
- Preserve existing updater health checks before migrating older installations; update owned MCP, Native Messaging, launcher and autostart paths.
- Replace Browser use’s combined setup/diagnostics screen with a three-step guide, installed/default-browser detection and an explicit copy-folder/open-Extensions action.
- Simplify the extension popup to sharing controls, with collapsible profile settings and shared tabs; reuse translated catalogs for all seven languages.
- Surface real sharing scope per connected profile and add wizard, migration and browser-opening regressions. Windows runtime remains experimental and was not VM-tested.

## 1.4.0

- Place the Gemini return button within the signed-out header instead of covering Get App/Sign in; compact it on narrow screens.
- Equal-width application-icon and startup choices, with a narrow-window layout.
- Rename the extension to Antigravity Browser and use the official Antigravity icon.
- Publish its loadable folder under antigravity-plugin while preserving existing helper/config paths and extension identity.
- Add explicit, optional whole-profile web-tab sharing, including new tabs and cross-site navigation, lazy debugger attachment, per-tab exclusions and immediate revocation.
- Combine plugin updates and collapsible feature checks below the native app version, removing duplicate diagnostic/version text.
- Refresh the cross-platform Computer use example and all seven interface languages.

## 1.3.0

- Fix Windows PowerShell 5.1 installation and removal on fresh user profiles, and accept unsigned official builds while rejecting invalid signatures or a different signed publisher. Thanks to @FrancescoMin for PR #1 and Windows 11 installation/launch/removal verification on Antigravity 2.27.0.
- Add optional Chromium Browser use through explicitly shared tabs and existing profiles, with a dedicated seven-language Settings page and a private Native Messaging bridge.
- Remove the unpublished Activity dashboard, toolbar indicator and all tool-event/history recording. Delete preview history while preserving browser connection preferences.
- Match added Settings entries and the Projects heading to native inactive/selected theme colors.
- Linux browser integration exercised in isolated Chromium/Brave profiles; the Windows browser adapter remains experimental and has not been runtime-tested.

## 1.2.4

- Recognize the native toolbar introduced by Antigravity App 2.28.0.
- Keep the Gemini switch attached after toolbar rerenders without recreating its existing webview or controller.
- Verify the plugin against Antigravity App 2.28.0 on Linux.

## 1.2.3

- Automatic plugin update checks and verified stable-release installation on supported installations.
- Immediate manual update checks and installation controls in Settings → Application.
- SHA-256/package-path verification, update receipts, local-preview protection and transactional rollback on failed startup.
- Release packaging for Linux x86-64 and Windows x64; Windows runtime remains experimental.



## 1.2.2

- Update the verified Linux compatibility baseline to Antigravity App 2.27.0, reported working by the repository owner.
- Enable Apply access changes only for actual unsaved scope/allowlist changes; keep it gray otherwise.
- Use the top switch as the single connection control, including setup cancellation; retain Cancel setup only in the progress dialog.
- Simplify Disabled mode to access choices, removal and installation details. Remove the ellipsis from the removal button.

## 1.2.1

- Make the Antigravity README logo transparent by removing only the SVG favicon background.

- Add a top-level enable/disable switch sharing the existing connection state; keep setup when switched off.
- Move removal beside Stop and disconnect, style it red, and remove the redundant capture-explanation paragraph.
- Keep activity spinners rotating under reduced-motion preferences, without changing the OS setting.
- Match the Settings Projects label to the other navigation entries at 14 px and clarify Windows confidence limits after source review.

## 1.2.0

- Show a setup progress dialog with real phase labels, downloaded bytes, per-step spinners and background/Stop controls.
- Automatically test screen capture once Entire desktop access is ready, without retry loops or capture in Selected apps mode.
- Add an upstream Cua Driver version check beside the reviewed version, with a result dialog and prerelease disclosure; retain reviewed hash-pinned installation.
- Use a pointer icon for Computer use navigation and translate all new controls into the seven supported languages.

## 1.1.2

- Show Linux logout/login instructions directly beside the pending GNOME check and explain that lock/unlock keeps the same session.
- Remove repeated driver/handshake status paragraphs and show the driver version in its check row.
- Center computer-use removal in a modal confirmation with Cancel/Escape, visible progress and results beside the controls.

## 1.1.1

- Replace the oversized desktop-activation title with a compact notice and explicit Linux logout/login instructions; distinguish installed GNOME files from a loaded extension.
- Show separate connection checks with green checkmarks and orange pending dots, plus an optional screen-capture diagnostic that discards image data.
- Add confirmed removal and fresh setup for plugin-managed computer-use components, preserving shared helpers, other MCP servers and edited skills.
- Translate the new controls into all seven supported languages and shorten the Linux quick-start requirements.

## 1.1.0

- Add optional computer use for the native Antigravity agent through maintained Cua Driver 0.37.0, with hash-verified downloads and no deprecated packages.
- Add a dedicated Computer use Settings page and seven-language one-click setup, with Entire desktop and Selected apps modes. Preserve other MCP servers and user skills.
- Use standard driver permissions for Entire desktop and bounded sessions for Selected apps, with filtered tools, disabled driver telemetry and revocation on stop or scope changes.
- Add Settings navigation icons and a persistent, collapsible Projects group with the same configured icons, emoji and colors as the sidebar.
- Add Linux GNOME/Wayland helper setup and experimental Windows x64 support using the existing bundled runtime.

## 1.0.1

- Put all platform commands and installation guides under `linux/` and `windows/`; keep shared guidance in `docs/`.
- Consolidate runtime icons and platform logos under `assets/`.
- Preserve deployed icon file identities and migrate owned Windows launch shortcuts without changing account or preference paths.

## 1.0.0

First release of the unofficial Antigravity plugin. Earlier Git commits were local development iterations, not separately tagged releases.

- Project icons, emoji and colors shared across the sidebar and project selector, plus a compact navigation rail.
- Gemini in the same window, with a persistent isolated session and in-page return button.
- Fixed/dynamic application and supported tray icons, independent startup view, remembered last view, and desktop autostart.
- Configurable view-switch shortcut: record, save, reset or disable it in Settings → Shortcuts; updates apply to the native page and the existing Gemini guest.
- Automatic Linux AppImage/launcher discovery, respecting XDG directories, quoted launchers and explicit overrides; ambiguous installations require selection.
- Shared runtime with Linux/Windows adapters, an explicit distribution manifest, and CI for unit tests and script syntax. Windows remains experimental.
- Seven interface languages with English fallback; local compatibility checks and session-preserving recovery.
- 0BSD license for original integration code; third-party branding remains excluded.
