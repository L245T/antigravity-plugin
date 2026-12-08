<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/CONTEXT_BUDGET.md">繁體中文</a>
</p>

# 🧭 Context window

The ring-only Context Window indicator (neutral gray `< 70%`, yellow/amber warning `70%–89%`, red saturation `≥ 90%`) and adjacent neutral `0–110 tok/s` dynamic speedometer sit in the composer's left status group. Both stay hidden in new chats until conversation data is available. Hover the ring for a quick utilization preview, or click it for the flat breakdown of instructions, tools, conversation, cache hit bar, input/output counters, inline compaction markers (`#turn` jump chips), and one-click `/compact` insertion. Click the speed pill (which anchors 3-second live sampling to the active tail turn while ignoring virtualized scroll-up mounts and thinking-timer ticks, and auto-refreshes local transcripts mid-turn) to open the **Session stats** popover with a **full-history horizontally scrollable per-turn throughput sparkline** (`#1..#N` matching exact conversation turns, with a 2×2 header displaying `#turn`, `tok/s`, the real backend routed model ID such as `gemini-4-neon-r`, and full timestamp). In addition, an exact 1-based conversation turn badge (such as `#75`) is shown next to the timestamp in every assistant response toolbar, including virtualized long chats (visible regardless of the override toggle).

## 🔎 Native context integration & per-model limit auto-calibration

Under **Settings → Appearance → Conversation layout**, an **Override native context indicator** toggle sits directly below Antigravity's native **Context and quota indicator** (enabled by default):

- **When enabled**: Reads Antigravity's live `ContextWindowUsage`, `TrajectoriesContextProvider`, and Redux `clientModelConfigs` (`contextWindowOptions`) data, auto-calibrating per-model and per-effort context ceilings (including `Gemini 4 Neon High = 512K`, `Argon / Carbon / Hydrogen = 512K`, etc.) on startup, conversation switch, and model/effort switch, while hiding the duplicate native icon.
- **When disabled**: Yields immediately to Antigravity's native `context-usage-indicator` and popup while keeping the response toolbar `#N` turn badges visible.
- No rollout flags or account preferences are changed.

The fallback uses the latest available transcript API counters and local estimates. Model capacities inferred from labels and locally estimated system/tool/rule components are approximate; they are not a guarantee of the host's active context. Cache counters are not counted twice. Unknown breakdown categories remain unavailable instead of being invented.

For models with a documented or observed compaction limit, the fallback ring shows progress toward that limit. The click panel shows the tokens remaining before compaction and the estimated model capacity. For other models, the ring uses the estimated model capacity. The threshold is an estimate and can vary with the host version or configuration.

The estimated compaction threshold is **512,000 tokens** for Gemini 4 Argon, Carbon and Hydrogen, following the [November 16 Antigravity announcement](https://x.com/_mohansolo/status/2122119826575646918). The fallback estimates **256,000 tokens** for Gemini 3.8 Flash, [Claude Opus and Sonnet 5.5](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/tag/v1.16.18) and the [named Orchestrator variants](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/tag/v1.17.1), based on earlier IDE catalog observations.

Google documents a [1 million-token model capacity for Gemini 4 Neon](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/). The fallback uses that capacity until an Antigravity compaction threshold for Neon is verified.

## ⚙️ Implementation

- `common/transcript-reader.cjs` reads bounded, regular local transcript files and decodes per-step routed backend model IDs plus official `time_to_first_token` / `streaming_duration` timing read-only via built-in `node:sqlite` from `~/.gemini/antigravity/conversations/<uuid>.db` (`gen_metadata`). It keeps the latest input/cache/output counters, accurate pure-text and final-reply throughput, full-history per-turn throughput series, and aggregate text/image totals, caches unchanged files, and never scrolls the conversation.
- `common/context-budget.cjs` maintains global conversation statistics and calibration. It ignores legacy per-turn telemetry when hydrating or restoring state.
- `common/context-budget.js` renders the compact global ring and its popup, including keyboard dismissal, accessible labeling and viewport clamping. It does not decorate individual responses.
- The daemon rejects transcript requests while the plugin is disabled or busy. Controller teardown removes injected elements and listeners without changing native controls.

An optional **Compact context** action prepares `/compact` in the native editor; it does not send the command automatically. Local estimates and cached statistics remain local. Original transcripts are read-only.

## ✅ Verification

Regression checks cover global counter preservation, legacy per-turn data removal, empty-chat visibility, native context handoff, the position before the model selector, popup breakdowns and responsive placement. Linux is verified interactively; browser fixtures do not constitute a Windows OS test.
