<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/CONTEXT_BUDGET.md">繁體中文</a> · <a href="../ja/CONTEXT_BUDGET.md">日本語</a> · <a href="../ko/CONTEXT_BUDGET.md">한국어</a> · <a href="../es/CONTEXT_BUDGET.md">Español</a> · <a href="../fr/CONTEXT_BUDGET.md">Français</a> · <a href="../de/CONTEXT_BUDGET.md">Deutsch</a>
</p>

# Context Window & Token Budget

Two live readouts sit in the bottom-left area of the composer bar: a context usage ring (gray `<70%`, yellow `70%–89%`, red `≥90%`) and a `tok/s` live throughput meter beside it. Both stay hidden on empty new chats and appear once data is available.

- **Hover the ring**: Quick readout of the current percentage and token count.
- **Click the ring**: Opens the breakdown popover showing system prompt/tool overhead, conversation usage, remaining budget, cache hit rate, jump chips for compaction turns (`#N`), and a one-click button that inserts `/compact` into the composer draft (without auto-sending).
- **Click the throughput meter**: Computes live output speed over a 3-second rolling window for the active tail turn (filtering out scroll-back noise and timer jitter). Clicking opens a horizontally scrollable per-turn throughput chart for the whole session, along with the actual backend routed model ID (such as `gemini-4-neon-r`) and timestamps.
- **Per-reply turn numbers**: Displays the exact turn index (e.g., `#75`) next to each assistant reply timestamp. Works with virtualized long threads and stays visible regardless of the native context takeover toggle.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top"><img src="../images/context-window.png" width="290" alt="Context window breakdown popover" /><br /><sub>Context window breakdown</sub></td>
    <td width="50%" align="center" valign="top"><img src="../images/session-stats.png" width="290" alt="Session stats and live throughput chart" /><br /><sub>Session stats and live throughput</sub></td>
  </tr>
</table>

## Native Telemetry Takeover & Limit Calibration

Under **Settings → Appearance → Advanced → Conversation layout**, directly below the stock "Context and quota indicator", the plugin adds **Take over native context indicator** (enabled by default):

- **When enabled**: Reads Antigravity's native `ContextWindowUsage`, `TrajectoriesContextProvider`, and Redux `clientModelConfigs` live telemetry directly, calibrates limits per model and thinking tier (supporting both legacy names and newer names like `Gemini Neon`, `Gemini Helium`, `Carbon`, and `Hydrogen`), and hides the duplicate stock icon. The **Model health timeline** in the 53-week usage dashboard also tracks newly available models automatically.
- **When disabled**: Hides the plugin ring immediately and hands the slot back to the stock `context-usage-indicator` (per-reply `#N` turn indices remain active).
- Never modifies official feature flags or account settings.

When live native telemetry is unavailable, fallback estimation follows these rules:

- Model capacities and system-prompt/tool overheads inferred from model names are approximations;
- Cached tokens are never double-counted;
- Missing instruction stats are labeled unavailable instead of fabricated as `0`.

For models with a known compaction threshold, the ring tracks progress toward compaction while the popover shows both remaining headroom before compaction and the estimated total model context; other models measure against total capacity:

- **Gemini Argon / Carbon / Hydrogen**: Estimated compaction threshold of **512,000 tokens** (see [official Antigravity post](https://x.com/_mohansolo/status/2122119826575646918)).
- **Gemini 3.8 Flash, Claude Opus / Sonnet 5.5, and select Orchestrator models**: Estimated at **256,000 tokens** based on historical catalog observations.
- **Gemini Neon**: Officially published capacity is **[1M tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**; fallback views display 1M until a dedicated compaction threshold is documented.

## Implementation

- `common/transcript-reader.cjs`: Read-only, bounded reader for local conversation transcripts (falls back gracefully on 32MB+ threads so long sessions don't lose throughput metrics) and read-only SQLite access via built-in `node:sqlite` to `gen_metadata` in `~/.gemini/antigravity/conversations/<uuid>.db` (actual routed model ID, `time_to_first_token`, `streaming_duration`). Unchanged files hit cache; the reader never scrolls the UI.
- `common/context-budget.cjs`: Maintains global conversation counters and dual-anchor calibration while discarding legacy per-turn telemetry.
- `common/context-budget.js`: Renders the ring and breakdown popover with `Esc` dismissal and viewport boundary clamping.
- The helper daemon refuses transcript reads while disabled or busy, and teardown removes all injected DOM nodes and listeners cleanly.

## Test Coverage

Regression tests cover global counter retention, legacy telemetry discard, hiding on empty chats, yielding to the stock indicator, composer placement, breakdown rendering, compaction turn chips, and viewport-aware popover positioning.
