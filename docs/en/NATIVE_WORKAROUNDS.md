<p align="center">
  <a href="../NATIVE_WORKAROUNDS.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/NATIVE_WORKAROUNDS.md">繁體中文</a>
</p>

# Upstream Bug Workarounds Tracker & Sunset Policy

Under **Settings → Application → Startup**, the plugin provides two independent toggles that apply reversible runtime workarounds for known upstream Antigravity issues without modifying any official binaries:

- **Fix known native UI bugs** (`nativeWorkarounds`, implemented in [common/native-workarounds.js](../../common/native-workarounds.js))
- **Fix known native functional bugs** (`nativeFunctionalWorkarounds`, implemented in [common/native-workarounds.js](../../common/native-workarounds.js))

> Every workaround is reversible at runtime. If anything behaves unexpectedly, update to the latest Antigravity release or turn off the corresponding toggle.

## Lifecycle & 3+1 Release Sunset Policy

To prevent stale patches from accumulating or overriding newly shipped native capabilities, every upstream workaround follows a strict **3 official Antigravity releases conditional compatibility window, removed on the 4th Antigravity release** policy (counted strictly by **upstream Antigravity releases**, not plugin patch releases):

| Phase | Trigger | Plugin Behavior | Duration |
| --- | --- | --- | --- |
| **1. Active** | The bug is confirmed present in the latest audited Antigravity build | Enabled by default; users can disable via Settings | Until upstream fixes or natively supports it |
| **2. Conditional (Feature-Detected)** | An official Antigravity release (counted as upstream #1) fixes the bug or ships equivalent native behavior | Uses **runtime feature detection**: **automatically yields (no-op)** on newer Antigravity builds that have the native fix, while keeping the fallback active for older builds | **3 consecutive official Antigravity releases** (#1, #2, #3) |
| **3. Removed** | 3 consecutive official Antigravity releases pass with no upstream regression | **Removed completely when targeting the 4th official Antigravity release** (code, styles, tests, and setting description), archived below, and older users are advised to update Antigravity | Permanent |

> **Regression rule**: If an upstream regression reintroduces the bug during the 3-Antigravity-release conditional window, the countdown resets and the item returns to **Phase 1 (Active)**.

---

## Version Matrix

> Latest upstream bundle audit baseline: **Antigravity `2.38.0`** (audited `2026-12-05`).

| ID | Category | Summary | Toggle | Confirmed Affected Antigravity Versions | First Fixed / Native Upstream Version | Current Phase | Sunset Countdown (Antigravity releases: 3 conditional → remove on 4th) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `UI-01` | UI | macOS media lightbox top buttons blocked by draggable titlebar | Fix known native UI bugs | `≤ 2.38.0` | Not yet fixed | Active | Not started |
| `UI-02` | UI | Blank chat viewport / scroll jump after inline confirmation cards collapse | Fix known native UI bugs | `≤ 2.37.x` (largely mitigated in `2.38.0`) | `2.38.0` (virtualizer added end-anchoring; observing) | Conditional (symptom-gated) | `0 / 3` (pending live stability confirmation before starting 3-Antigravity-release countdown) |
| `UI-03` | UI | Sidebar conversation row & project header right-click menu fallback | Fix known native UI bugs | `< 2.38.0` | **`2.38.0`** (native `electronNative.showContextMenu` wired on rows & headers) | **Conditional (auto-yielding)** | **`1 / 3` (Antigravity `2.38.0` counted as #1; keep feature-detected fallback through 2 more Antigravity releases, remove on the 4th)** |
| `UI-04` | UI | Hide floating "Hide snow" button on hover (reveal on right-click in top snow zone) | Fix known native UI bugs | `≤ 2.38.0` | Floating button still present (`2.38.0` added ridge right-click menu) | Active | Not started |
| `FN-01` | Functional | In Queue mode, sending a message while `ask_question` is active cancels the question and sends immediately out of order | Fix known native functional bugs | `≤ 2.38.0` | Not yet fixed | Active | Not started |

---

## Technical Audit & Detection Details

### `UI-01`: macOS media viewer top buttons blocked by titlebar drag
- **Symptom**: On macOS, top-right controls inside `[data-testid="media-modal"]` (copy, download, close) sit inside Electron's draggable titlebar region.
- **`2.38.0` audit**: **Still present**. `desktopWindow.enableDrag` is enabled on macOS Electron; Settings dialogs explicitly set `WebkitAppRegion: "no-drag"`, while `media-modal` and its modal shell still omit it.
- **Workaround**: Injects `-webkit-app-region: no-drag !important` on `[data-testid="media-modal"]` and its interactive children.

### `UI-02`: Blank chat viewport after inline confirmation cards collapse
- **Symptom**: Unmounting inline approval/question cards shrinks virtualized scroll height and could leave the viewport scrolled into blank space.
- **`2.38.0` audit**: **Largely mitigated, kept as symptom-gated safety net**. `2.38.0` added `anchorTo === "end"` and `pendingScrollAnchor` to the chat virtualizer. The plugin's `recoverScroll` only intervenes when a post-submit check actually detects zero visible messages in the viewport or an abrupt near-bottom height drop.

### `UI-03`: Sidebar right-click menu fallback (in 3+1 sunset window)
- **Symptom**: Older Antigravity builds did not expose a context menu on sidebar conversation rows or project headers; the plugin intercepted `contextmenu` to open the row's three-dots menu.
- **`2.38.0` audit**: **Natively supported**. `2.38.0` wraps both `conversation-row-sidebar` and `project-header` in its native context-menu provider backed by `window.electronNative.showContextMenu`.
- **Conditional detection** (`native-workarounds.js` `1.1.3+`): `hasNativeSidebarContextMenu(el)` checks for `electronNative.showContextMenu` plus a native React `onContextMenu` handler on the row/wrapper chain. On `2.38.0+`, the plugin yields completely so the native OS context menu opens; older builds without native sidebar context menus retain the fallback.
- **Removal plan**: Keep feature-detected fallback across **3 consecutive official Antigravity releases** (`2.38.0` = `1 / 3`, followed by 2 more Antigravity releases), then **delete completely on the 4th Antigravity release**.

### `UI-04`: Suppress hover-triggered "Hide snow" floating button
- **Symptom**: Hovering above the composer pops up a floating "Hide snow" button (`[data-testid="holiday-frost-dismiss-button"]`).
- **`2.38.0` audit**: **Still present**. Although `2.38.0` added a native right-click menu (`Hide Seasonal Touches`) on the snow ridge (`holiday-snow-ridge-hit`), the hover floating button is still rendered.

### `FN-01`: Queue mode + active `ask_question` cancellation & queue bypass
- **Symptom**: With **Queued messages** set to **Queue (`WHEN_IDLE`)**, submitting in the composer while an `ask_question` card is waiting cancels the question and forces `MessageDeliveryStrategy.NEXT_INVOCATION`, jumping ahead of already queued messages.
- **`2.38.0` audit**: **Still present**. Upstream `U6c` unconditionally invokes `cancelActiveQuestionBeforeSend()` and overwrites `deliveryStrategy` to `NEXT_INVOCATION`.
- **Workaround**: Installs a reversible getter on `cancelActiveQuestionBeforeSend` that returns `undefined` when effective delivery is Queue (while preserving `Alt+Enter`, queued-card **Send Now**, **Send Immediately** mode, Dismiss, and Stop).

---

## Pre-Release Maintenance Checklist

Before each plugin release:
1. Re-audit the latest Antigravity build against the matrix above and update the audit version/date.
2. For newly fixed upstream items, switch them to runtime feature detection (yield on fixed builds, fallback on older builds) and start their 3-release countdown.
3. Increment the counter (`1/3` → `2/3` → `3/3`) for Phase 2 items **only when a new official Antigravity release ships** with no regression (plugin-only patch releases do not advance the counter).
4. On the **4th official Antigravity release** for any Phase 2 item with no regression, remove its code from `common/native-workarounds.js`, update `common/app-settings.js` / `common/locales.json` / `tests/native-workarounds.test.cjs`, and move the entry to **Archived / Removed** below.

## Archived / Removed

*(None removed yet; `UI-03` is the first entry in the 3+1 sunset window.)*
