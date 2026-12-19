<p align="center">
  <a href="../NATIVE_WORKAROUNDS.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/NATIVE_WORKAROUNDS.md">繁體中文</a> · <a href="../ja/NATIVE_WORKAROUNDS.md">日本語</a> · <a href="../ko/NATIVE_WORKAROUNDS.md">한국어</a> · <a href="../es/NATIVE_WORKAROUNDS.md">Español</a> · <a href="../fr/NATIVE_WORKAROUNDS.md">Français</a> · <a href="../de/NATIVE_WORKAROUNDS.md">Deutsch</a>
</p>

# Native UI & Functional Workarounds Tracking and Sunset Policy

Under **Settings → Plugin → Native compatibility & fixes**, the plugin exposes two independent toggles that apply temporary runtime fixes for known defects in stock Antigravity without modifying official binaries:

- **Fix known native UI issues** (`nativeWorkarounds`, implemented in [common/native-workarounds.js](../../common/native-workarounds.js))
- **Fix known native functional issues** (`nativeFunctionalWorkarounds`, implemented in [common/native-workarounds.js](../../common/native-workarounds.js))

> Every workaround is reversible at runtime. If anything looks off, update to the latest official Antigravity build first or toggle the corresponding switch off in Settings.

## Lifecycle & 3+1 Release Sunset Policy

To prevent stale patches from accumulating across upstream releases — or shadowing newly added stock capabilities — every workaround follows a strict **"3 upstream Antigravity releases of conditional compatibility, removed on the 4th Antigravity release"** policy. Counts track **official Antigravity releases**, never plugin patch releases:

| Stage | Trigger | Plugin Behavior | Duration |
| --- | --- | --- | --- |
| **1. Active** | Defect confirmed present in the latest audited stock Antigravity build | Enabled by default; users can disable via Settings | Until upstream ships a fix |
| **2. Conditional** | An official Antigravity release (release #1) fixes the bug or ships an equivalent native capability | Switches to **runtime feature detection**: yields cleanly (`no-op`) when the native fix/feature is detected, acting as a fallback only on older hosts | **3 consecutive official Antigravity releases** (#1, #2, #3 including the first fixed release) |
| **3. Removed** | 3 consecutive official Antigravity releases pass with no upstream regression | **Deleted outright when adapting to the 4th official Antigravity release**: code, styles, and settings copy are removed and archived below, directing older hosts to upgrade Antigravity | Permanent |

> **Regression handling**: If a subsequent official Antigravity release regresses during the 3-release conditional window, the countdown resets and the item returns to **Stage 1 (Active)**.

---

## Issue & Version Matrix

> Latest audit baseline against official desktop bundle code: **Antigravity `2.39.0`** (audited `2026-12-08`).

| ID | Category | Summary | Toggle | Affected Stock Versions | First Fixed / Supported Upstream | Current Stage | Sunset Counter (by Antigravity release: 3-release window → removed on 4th) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `UI-01` | UI | macOS media preview top buttons overlap titlebar drag region and cannot be clicked | Fix known native UI issues | `≤ 2.39.0` | Not yet fixed | Active | Not started |
| `UI-02` | UI | Conversation viewport occasionally turns blank or misaligns scroll after inline confirmation/question cards collapse | Fix known native UI issues | `≤ 2.37.x` (largely mitigated in `2.38.0+`) | `2.38.0` (virtual list added end-anchoring; still observing) | Conditional (triggered only on detected blank/jump symptoms) | `0 / 3` (waiting for sustained verification before starting the 3-release countdown) |
| `UI-03` | UI | Sidebar conversation rows and project headers right-click redirected to localizable DOM three-dot menu | Fix known native UI issues | `≤ 2.39.0` (`2.38+` wired a native OS NSMenu that cannot be localized and lacks project editing) | No localizable DOM context menu yet | Active | Not started |
| `UI-04` | UI | Hovering the top of the composer pops up the "Hide snow" floating button | Fix known native UI issues | `≤ 2.39.0` | Floating popup still present (`2.38+` added snow-ridge right-click menu; `2.39.0` added Material `close` icon and dual seasonal canvases) | Active | Not started |
| `UI-05` | UI | Turn completion action bar (copy/fork/elapsed time) renders prematurely while background tasks or subagents are still running | Fix known native UI issues | `≤ 2.42.x` | Not yet fixed | Active | Not started |
| `UI-06` | UI | Local sidebar projects and conversation subtitles display redundant `This computer` labels | Fix known native UI issues | `≤ 2.42.x` | Not yet fixed | Active | Not started |
| `FN-01` | Functional | Sending a message in Queue mode while a model question (`ask_question`) is active cancels the question and bypasses the queue | Fix known native functional issues | `≤ 2.39.0` | Not yet fixed | Active | Not started |

---

## Per-Item Technical Audit & Detection Rules

### `UI-01`: macOS Media Preview Top Buttons Blocked by Titlebar Drag Region

- **Symptom**: Opening the image/video preview modal (`[data-testid="media-modal"]`) on macOS places its top action bar (copy, download, close) inside Electron's frameless titlebar drag zone, turning clicks into window drags.
- **Audit (`2.38.0`)**: **Still present**. `desktopWindow.enableDrag` defaults to `true` on macOS Electron. Settings dialogs explicitly set `WebkitAppRegion: "no-drag"`, whereas `media-modal`, `media-modal-header`, and its outer shell do not.
- **Patch**: Injects `-webkit-app-region: no-drag !important` on `[data-testid="media-modal"]` and its inner buttons.
- **Conditional entry criterion**: Once official `media-modal` or its outer shell explicitly declares `-webkit-app-region: no-drag`, switch to computed-style detection to yield automatically and start the 3+1 countdown.

### `UI-02`: Blank Viewport After Inline Confirmation / Question Card Collapses

- **Symptom**: After submitting or collapsing an inline permission or question card at the bottom of a conversation, the virtualized list height shrinks abruptly and occasionally leaves the viewport parked in empty space or detached from the bottom.
- **Audit (`2.38.0`)**: **Largely mitigated; kept as a low-overhead safety net while observing**. `2.38.0` added `anchorTo === "end"` and `pendingScrollAnchor` compensation in the virtual list. The plugin's `recoverScroll` runs only after clicking a confirm button and only when it actually detects zero visible messages in the viewport or a sharp bottom-anchor drop; under normal conditions it performs no scroll edits.
- **Sunset criterion**: Once blank-viewport occurrences are confirmed gone across `2.38.0` and subsequent releases, start the 3-release countdown and remove on the 4th.

### `UI-03`: Sidebar Row & Project Header Right-Click Redirected to Localizable DOM Menu

- **Symptom**: Earlier builds had no context menu on sidebar conversation rows (`[data-testid="conversation-row-sidebar"]`) or project headers (`[data-testid="project-header"]`). `2.38.0` wired `window.electronNative.showContextMenu`, which opens a main-process **native OS English menu (AppKit NSMenu)** outside the DOM with `window.electronNative` frozen via `contextBridge`. As a result, the plugin cannot localize menu labels and right-clicking a project omits the plugin's "Edit project icon/color" entry from the DOM three-dot menu.
- **Audit (`2.38.0`)**: **Remains Active**. When "Fix known native UI issues" is enabled, the plugin intercepts `contextmenu` on sidebar rows, project headers, and the seasonal snow ridge (`[data-testid="holiday-snow-ridge-hit"]`) to open the localizable DOM three-dot menu (with project appearance controls) or localized "Hide snow". Turning the switch off restores the stock `2.38.0` OS menu immediately.
- **Sunset criterion**: Start the 3+1 countdown once upstream provides native localized context menus or a customizable DOM context menu.

### `UI-04`: Suppress Hover-Triggered "Hide snow" Floating Button

- **Symptom**: With seasonal touches enabled, moving the pointer near the top of the composer reveals a floating "Hide snow" button that is easy to click by accident and blocks content.
- **Audit (`2.39.0`)**: **Still present**. The `2.39.0` hover button (`[data-testid="holiday-frost-dismiss-button"]`) embeds a Material icon (`textContent` concatenates to `"hide snowclose"`, `aria-label="Hide Seasonal Touches"`) alongside a new `[data-testid="holiday-frost-overlay"]` frost canvas. The plugin matches directly on `data-testid` while stripping icon text and applies battery/background frame throttling to both snow and frost canvases.
- **Patch**: Hides the hover popup by default and shows it only when right-clicking the snow strip above the composer.
- **Sunset criterion**: Enter the 3+1 flow if upstream removes the hover popup (leaving only the right-click menu or Settings switch).

### `FN-01`: Sending a Message in Queue Mode Cancels Active Model Questions & Jumps the Queue

- **Symptom**: When "Queued messages" is set to **Queue (`WHEN_IDLE`)** and the model is waiting for user input via `ask_question`, sending a new message from the composer cancels the active question and dispatches the new message immediately, cutting ahead of any already-queued messages.
- **Audit (`2.38.0`)**: **Still present**. Send handler `U6c` in `2.38.0` still hardcodes calling `cancelActiveQuestionBeforeSend` whenever defined and overriding `deliveryStrategy` to `NEXT_INVOCATION`.
- **Patch**: Installs a reversible dynamic guard on `cancelActiveQuestionBeforeSend` before dispatch: when in Queue mode and neither `Alt+Enter` nor the queue card's "Send now" was used, it returns `undefined` so the active question stays open and the new message enters the queue in order.
- **Conditional entry criterion**: Once upstream respects `WHEN_IDLE` in `U6c`, switch to runtime behavior detection (yielding automatically when stock code no longer forces the override) and start the 3+1 countdown.

---

## Pre-Release Audit Checklist

Before shipping a plugin release targeting a new Antigravity version, update this document and codebase as follows:

1. Audit the items above against the latest official Antigravity frontend bundle and record the audited version and date.
2. If an item is fixed upstream:
   - Convert it to runtime feature detection (yield on fixed hosts, fallback on older hosts), mark its stage **Conditional**, and begin tracking the 3-release window.
3. Advance the release counter (`1/3` → `2/3` → `3/3`) for **Conditional** items **only when a new official Antigravity release ships** with no regression; plugin patch/hotfix releases do not consume counter ticks.
4. When an item remains regression-free on the **4th official Antigravity release**:
   - Delete its logic from `common/native-workarounds.js`;
   - Trim matching entries from `common/app-settings.js` and `common/locales.json` (all 8 languages);
   - Update `tests/native-workarounds.test.cjs` and log the removal version under **Retired Archive** below.

## Retired Archive

(No items permanently removed yet; `UI-03` was the first item tracked under the 3+1 sunset framework.)
