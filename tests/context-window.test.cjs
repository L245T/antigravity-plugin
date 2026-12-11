"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { contextWindowBreakdown } = require("../common/context-budget.cjs");

test("context rows partition usage without adding cache counters twice", () => {
  const summary = contextWindowBreakdown({
    tokens: 78000,
    ceiling: 1000000,
    systemTokens: 2000,
    cacheReadTokens: 50000,
    inputTokens: 20000,
    outputTokens: 111,
  });
  assert.deepEqual(summary, {
    used: 78000,
    capacity: 1000000,
    instructions: 2000,
    conversation: 76000,
    free: 922000,
    percentage: 7.8,
  });
  assert.equal(
    summary.instructions + summary.conversation + summary.free,
    summary.capacity,
  );
});

test("missing instruction telemetry remains unknown instead of showing zero", () => {
  const summary = contextWindowBreakdown({ tokens: 8000, ceiling: 128000 });
  assert.equal(summary.instructions, null);
  assert.equal(summary.conversation, null);
  assert.equal(summary.free, 120000);
});

test("invalid inputs and over-capacity estimates never make negative segments", () => {
  assert.deepEqual(
    contextWindowBreakdown({
      tokens: NaN,
      ceiling: Infinity,
      systemTokens: -10,
    }),
    {
      used: 0,
      capacity: null,
      instructions: null,
      conversation: null,
      free: null,
      percentage: null,
    },
  );
  const summary = contextWindowBreakdown({
    tokens: 300000,
    ceiling: 256000,
    systemTokens: 400000,
  });
  assert.equal(summary.instructions, 300000);
  assert.equal(summary.conversation, 0);
  assert.equal(summary.free, 0);
  assert.equal(summary.percentage, 100);
});

test("compaction headroom keeps model capacity and clamps past the threshold", () => {
  const stats = { tokens: 100000, ceiling: 1000000, compactionThreshold: 512000 };
  const summary = contextWindowBreakdown(stats);
  assert.equal(summary.capacity, 1000000);
  assert.equal(summary.free, 900000);
  assert.equal(summary.percentage, 10);
  assert.deepEqual(summary.compaction, {
    threshold: 512000,
    remaining: 412000,
    percentage: 19.53125,
  });
  assert.equal(contextWindowBreakdown({ ...stats, tokens: 256000 }).compaction.percentage, 50);
  assert.deepEqual(contextWindowBreakdown({ ...stats, tokens: 512000 }).compaction, {
    threshold: 512000,
    remaining: 0,
    percentage: 100,
  });
  assert.equal(contextWindowBreakdown({ ...stats, tokens: 512001 }).compaction.percentage, 100);
  assert.equal(contextWindowBreakdown({ ...stats, ceiling: 128000 }).compaction, undefined);
});

test("a named model restores its threshold from a legacy cache without changing capacity", () => {
  const { extractConversationStats, loadConversationState, saveConversationState } =
    require("../common/context-budget.cjs");
  const entries = new Map();
  const storage = {
    setItem: (key, value) => entries.set(key, value),
    getItem: (key) => entries.get(key),
  };
  const convKey = "/c/legacy-compaction-example";
  saveConversationState(convKey, {
    modelName: "Gemini 4 Argon (High)",
    ceiling: 1000000,
    apiTokens: 100000,
    maxTurns: 1,
  }, storage);
  const doc = { location: { pathname: convKey } };
  const stats = extractConversationStats(doc, storage);
  assert.equal(stats.ceiling, 1000000);
  assert.equal(stats.compactionThreshold, 512000);
  assert.equal(stats.budget.percentage, 20);
  assert.equal(loadConversationState(convKey, storage).ceiling, 1000000);

  for (const [label, expected] of [
    ["Gemini 4 Neon High", 512000],
    ["Gemini 4 Neon (Extra High)", 512000],
    ["Gemini 4 Carbon Medium", 512000],
    ["Gemini 4 Hydrogen (Extra)", 512000],
    ["Gemini 3.8 Flash (Medium)", 256000],
    ["Gemini 3.8 Flash (Low)", 256000],
    ["Claude Opus 5.5 (Thinking)", 256000],
    ["Orchestrator (Argon)", 256000],
    ["Gemini 4 Argon (128k)", null],
    ["Gemini 4 Argon Experimental", null],
    ["GPT-OSS 120B", null],
  ]) {
    doc.querySelector = (selector) => selector.includes("model-selector-trigger")
      ? { textContent: label }
      : null;
    assert.equal(extractConversationStats(doc, storage).compactionThreshold, expected, label);
  }
});

test("native contextWindowUsage fiber telemetry updates per-(model, effort) limits and persists independently", () => {
  const {
    extractConversationStats,
    parseModelEffortIdentity,
    parseNativeIndicatorText,
  } = require("../common/context-budget.cjs");

  assert.deepEqual(parseModelEffortIdentity("Gemini 4 Neon (Extra High)"), {
    name: "Gemini 4 Neon (Extra High)",
    baseModel: "Gemini 4 Neon",
    effort: "xhigh",
    modelEffortKey: "gemini 4 neon|xhigh",
  });
  assert.deepEqual(parseNativeIndicatorText("184.4k / 512k"), {
    usedTokens: 184400,
    ceiling: 512000,
  });

  const entries = new Map();
  const storage = {
    setItem: (k, v) => entries.set(k, v),
    getItem: (k) => entries.get(k),
    removeItem: (k) => entries.delete(k),
  };

  let currentLabel = "Gemini 4 Neon High";
  let nativeBtn = {
    getAttribute: (k) => (k === "data-testid" ? "context-usage-indicator" : null),
    textContent: "24%",
    __reactFiber$test: {
      memoizedProps: {
        contextWindowUsage: {
          totalTokens: 150000,
          systemTokens: 12000,
          toolTokens: [{ tokens: 4000 }],
          maxContextTokens: 1000000,
          compactionThreshold: 640000,
        },
      },
      return: null,
    },
  };
  const doc = {
    location: { pathname: "/c/native-telemetry-test" },
    querySelector: (sel) => {
      if (sel.includes("context-usage-indicator")) return nativeBtn;
      if (sel.includes("model-selector-trigger")) return { textContent: currentLabel };
      return null;
    },
  };

  // High effort reads live native telemetry (150k used, 1M capacity, 640k compaction, 16k system+tools)
  const highStats = extractConversationStats(doc, storage);
  assert.equal(highStats.telemetrySource, "native");
  assert.equal(highStats.tokens, 150000);
  assert.equal(highStats.ceiling, 1000000);
  assert.equal(highStats.compactionThreshold, 640000);
  assert.equal(highStats.systemTokens, 16000);
  assert.equal(highStats.effort, "high");

  // Switch to Gemini 4 Neon Low with a different native compaction threshold (384k)
  currentLabel = "Gemini 4 Neon Low";
  nativeBtn.__reactFiber$test.memoizedProps.contextWindowUsage = {
    totalTokens: 90000,
    maxContextTokens: 1000000,
    compactionThreshold: 384000,
  };
  const lowStats = extractConversationStats(doc, storage);
  assert.equal(lowStats.tokens, 90000);
  assert.equal(lowStats.compactionThreshold, 384000);
  assert.equal(lowStats.effort, "low");

  // Even after native element unmounts, each (model, effort) remembers its own learned threshold
  nativeBtn = null;
  currentLabel = "Gemini 4 Neon High";
  assert.equal(extractConversationStats(doc, storage).compactionThreshold, 640000);
  currentLabel = "Gemini 4 Neon Low";
  assert.equal(extractConversationStats(doc, storage).compactionThreshold, 384000);
});

test("calibrateContextLimits harvests TrajectoriesContextProvider, Redux catalog, data-context-window, and protects model switches from stale telemetry", () => {
  const {
    calibrateContextLimits,
    extractConversationStats,
    lookupLearnedModelLimits,
    parseModelEffortIdentity,
  } = require("../common/context-budget.cjs");

  assert.deepEqual(
    parseModelEffortIdentity("Gemini 4 Neon High · 512K", "512K"),
    {
      name: "Gemini 4 Neon High · 512K",
      baseModel: "Gemini 4 Neon",
      effort: "high",
      modelEffortKey: "gemini 4 neon|high|cw:512k",
      contextWindowOption: "512k",
    },
  );

  const entries = new Map();
  const storage = {
    setItem: (k, v) => entries.set(k, v),
    getItem: (k) => entries.get(k),
    removeItem: (k) => entries.delete(k),
  };

  // Simulated Antigravity TrajectoriesContextProvider (OJ) with exact protobuf ContextWindowUsage
  let neonUsage = {
    estimatedTokensUsed: 460600,
    maxContextTokens: 512000,
    lastStepIndex: 63,
    tokenGroups: [
      { type: 1, name: "SYSTEM_PROMPT", numTokens: 12000 },
      { type: 2, name: "TOOLS", numTokens: 13700 },
      { type: 7, name: "CHAT_MESSAGES", numTokens: 434900 },
    ],
  };
  const trajMap = new Map([
    [
      "conv-neon",
      {
        provider: {
          getState: () => ({
            contextWindowUsage: neonUsage,
            executorMetadata: { modelLabel: "Gemini 4 Neon High" },
          }),
        },
      },
    ],
    [
      "conv-argon",
      {
        provider: {
          getState: () => ({
            contextWindowUsage: {
              estimatedTokensUsed: 120000,
              maxContextTokens: 512000,
              lastStepIndex: 12,
              tokenGroups: [{ type: 7, numTokens: 100000 }],
            },
            executorMetadata: { modelLabel: "Gemini 4 Argon Medium" },
          }),
        },
      },
    ],
  ]);
  const trajectoriesCtx = {
    peek: (id) => trajMap.get(id)?.provider,
    _states: trajMap,
  };

  // Simulated Redux store with clientModelConfigs & contextWindowOptions
  const fakeStore = {
    getState: () => ({
      userStatus: {
        cascadeModelConfigData: {
          clientModelConfigs: [
            {
              label: "Claude Sonnet 4.6",
              contextWindowOptions: [
                { name: "200K", description: "Standard 200K window" },
                { name: "1M", description: "Extended 1M window" },
              ],
            },
            {
              label: "Gemini 3.8 Flash Low",
              maxContextTokens: 256000,
            },
          ],
        },
      },
    }),
  };

  // Simulated Lyd Popover ancestor fiber holding useSyncExternalStoreWithSelector ref & Nyd summary
  let currentLabel = "Gemini 4 Neon High";
  let currentContextWindowAttr = "";
  const rootEl = {
    __reactContainer$test: {
      current: {
        memoizedProps: { value: { store: fakeStore } },
        child: {
          memoizedProps: { value: trajectoriesCtx },
          child: null,
          sibling: null,
        },
        sibling: null,
      },
    },
  };
  const doc = {
    location: { pathname: "/c/conv-neon" },
    getElementById: (id) => (id === "root" ? rootEl : null),
    querySelector: (sel) => {
      if (sel.includes("model-selector-trigger")) {
        return {
          textContent: currentLabel,
          getAttribute: (attr) => {
            if (attr === "data-model-label") return currentLabel;
            if (attr === "data-context-window") return currentContextWindowAttr;
            return null;
          },
        };
      }
      return null;
    },
  };

  // 1. Startup calibration harvests Redux catalog + TrajectoriesContextProvider across all models
  const cal = calibrateContextLimits(doc, storage);
  assert.ok(cal.calibratedCount >= 3);
  assert.equal(cal.ceiling, 512000);
  assert.equal(lookupLearnedModelLimits("gemini 4 neon|high", storage)?.ceiling, 512000);
  assert.equal(lookupLearnedModelLimits("gemini 4 argon|medium", storage)?.ceiling, 512000);
  assert.equal(lookupLearnedModelLimits("gemini 3.8 flash|low", storage)?.ceiling, 256000);
  assert.equal(lookupLearnedModelLimits("claude sonnet 4.6|cw:200k", storage)?.ceiling, 200000);
  assert.equal(lookupLearnedModelLimits("claude sonnet 4.6|cw:1m", storage)?.ceiling, 1000000);

  // 2. Active stats on Gemini 4 Neon High match native 460.6K / 512K and 25.7K instructions
  const neonStats = extractConversationStats(doc, storage);
  assert.equal(neonStats.telemetrySource, "native");
  assert.equal(neonStats.tokens, 460600);
  assert.equal(neonStats.ceiling, 512000);
  assert.equal(neonStats.systemTokens, 25700);
  assert.equal(neonStats.systemBaseline?.source, "native");
  assert.equal(neonStats.systemBaseline?.baseTokens, 12000);
  assert.equal(neonStats.systemBaseline?.toolTokens, 13700);
  assert.equal(neonStats.systemBaseline?.ruleTokens, 0);
  assert.equal(neonStats.systemBaseline?.tokens, 25700);
  assert.equal(neonStats.budget.percentage, 90);

  // 3. Switching to Claude Opus 5.5 on same conversation while trajectory still holds stale Neon step 63
  //    must NOT stamp 512K onto Claude Opus 5.5; Claude keeps its 256K compaction threshold fallback
  currentLabel = "Claude Opus 5.5 (Thinking)";
  const switchedStale = extractConversationStats(doc, storage);
  assert.equal(switchedStale.ceiling, 1000000);
  assert.equal(switchedStale.compactionThreshold, 256000);
  assert.equal(lookupLearnedModelLimits("claude opus 5.5|thinking", storage), null);

  // 4. Once trajectory updates for Claude Opus 5.5 (step 64, maxContextTokens 256000), it auto-learns 256K
  neonUsage = {
    estimatedTokensUsed: 180000,
    maxContextTokens: 256000,
    lastStepIndex: 64,
    tokenGroups: [{ type: 7, numTokens: 160000 }],
  };
  const switchedFresh = extractConversationStats(doc, storage);
  assert.equal(switchedFresh.ceiling, 256000);
  assert.equal(switchedFresh.systemTokens, 20000);
  assert.equal(lookupLearnedModelLimits("claude opus 5.5|thinking", storage)?.ceiling, 256000);

  // 5. Explicit data-context-window="1M" on model-selector-trigger immediately overrides to 1M
  currentLabel = "Claude Sonnet 4.6 · 1M";
  currentContextWindowAttr = "1M";
  const optStats = extractConversationStats(doc, storage);
  assert.equal(optStats.ceiling, 1000000);
});
