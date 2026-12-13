"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const models = require("../fixtures/model-controls.cjs");
const contextRules = fs.readFileSync(
  path.join(__dirname, "../../common/context-budget.cjs"),
  "utf8",
);
const contextUI = fs.readFileSync(
  path.join(__dirname, "../../common/context-budget.js"),
  "utf8",
);
const i18nScript = fs.readFileSync(
  path.join(__dirname, "../../common/i18n.js"),
  "utf8",
);
const locales = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../../common/locales.json"), "utf8"),
);

async function setup(page) {
  await page.route("https://native.test/", (r) =>
    r.fulfill({ contentType: "text/html", body: "<html></html>" }),
  );
  await page.goto("https://native.test/");
  await page.evaluate(`(${models.setup.toString()})()`);
  await page.evaluate(
    `(()=>{const module={exports:{}};${contextRules};globalThis.__AGPA_CONTEXT_BUDGET__=module.exports;})()`,
  );
  await page.evaluate(contextUI);
}

test("context is hidden in new chats and appears when transcript data arrives", async ({
  page,
}) => {
  await setup(page);
  const pill = page.locator("[data-agpa-context-budget]");
  await expect(pill).toHaveCount(0);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/fixture-conversation");
    const viewport = document.createElement("div");
    viewport.dataset.testid = "autoscroll-viewport";
    document.body.append(viewport);
    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxChars: 4000,
      maxTurns: 1,
      apiTokens: 8000,
      inputTokens: 6000,
      outputTokens: 2000,
    });
  });
  await page.evaluate(() => {
    const response = document.createElement("div");
    response.innerHTML =
      '<div><button aria-label="Good response">Like</button><button aria-label="Copy">Copy</button></div>';
    document
      .querySelector("[data-testid=autoscroll-viewport]")
      .append(response);
    globalThis.__AGContextBudget.refresh();
  });
  await expect(
    page.locator(".agpa-turn-token-badge,.agpa-turn-tooltip"),
  ).toHaveCount(0);
  await expect(pill).toBeVisible();
  await expect(pill.locator(".agpa-context-ring")).toBeVisible();
  await expect(pill).toHaveAttribute("aria-label", /tokens/);
  await pill.click();
  await expect(page.getByRole("dialog")).not.toContainText(
    "Context estimates appear after the conversation starts.",
  );
  await page.evaluate(() => {
    history.replaceState(null, "", "/");
    document.querySelector("[data-testid=autoscroll-viewport]")?.remove();
    globalThis.__AGPA_CONTEXT_BUDGET__.clearCache();
    globalThis.__AGContextBudget.refresh();
  });
  await expect(pill).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => globalThis.__AGContextBudget.destroy());
  await expect(pill).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("context popup has a coherent breakdown, expandable details and responsive placement", async ({
  page,
}) => {
  await page.setViewportSize({ width: 680, height: 540 });
  await setup(page);
  await page.evaluate(() => {
    const rules = globalThis.__AGPA_CONTEXT_BUDGET__;
    const stats = rules.extractConversationStats(document);
    rules.extractConversationStats = () => ({
      ...stats,
      tokens: 78000,
      chars: 20000,
      turns: 1,
      ceiling: 1000000,
      systemTokens: 2000,
      cacheReadTokens: 50000,
      inputTokens: 20000,
      outputTokens: 111,
      modelName: "Claude Opus 4.6 (Thinking)",
      formatted: "~78k",
      budget: rules.budgetLevelFor(78000, 1000000),
    });
    globalThis.__AGContextBudget.refresh();
  });
  const pill = page.locator("[data-agpa-context-budget]");
  await pill.click();
  const popup = page.getByRole("dialog", { name: "Context window" });
  await expect(popup.locator(".agpa-context-used")).toHaveText(
    "~78k of ~1M tokens used",
  );
  await expect(popup.locator(".agpa-context-full")).toHaveText("8% full");
  await expect(popup.locator(".agpa-context-hero-pct")).toHaveText("7.8%");
  await expect(popup.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "8",
  );
  await expect(popup.locator(".agpa-context-cache-section")).toBeVisible();
  await expect(popup.locator(".agpa-context-instructions")).toContainText(
    "~2k",
  );
  await expect(popup.locator(".agpa-context-conversation")).toContainText(
    "~76k",
  );
  await expect(popup.locator(".agpa-context-free")).toContainText("~922k");
  await expect(popup.locator(".agpa-context-breakdown")).toBeHidden();
  await popup.screenshot({ path: "output/context-window-preview.png" });
  const detailsToggle = popup.locator("[data-agpa-details-toggle]");
  await expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
  await popup.getByText("Usage details", { exact: true }).click();
  await expect(popup.locator(".agpa-context-breakdown")).toBeHidden();
  await detailsToggle.click();
  await expect(detailsToggle).toHaveAttribute("aria-expanded", "true");
  await expect(popup.locator(".agpa-context-breakdown")).toBeVisible();
  await expect(popup.locator(".agpa-context-breakdown")).toContainText("~50k");
  await expect(popup.locator(".agpa-context-breakdown")).toContainText(
    "Instructions and tools:",
  );
  await expect(popup.locator(".agpa-context-breakdown")).toContainText(
    "~2k tok",
  );
  await expect(popup.locator(".agpa-context-breakdown")).not.toContainText(
    "Unavailable",
  );
  await page.setViewportSize({ width: 280, height: 380 });
  await page.evaluate(() => {
    document.querySelector(".fixture-footer").style.width = "240px";
  });
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(pill).toBeFocused();
  await expect(pill).toHaveAttribute("aria-expanded", "false");
  await pill.click();
  await popup.locator("[data-agpa-details-toggle]").click();
  await expect
    .poll(async () => {
      const box = await popup.boundingBox();
      return (
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= 280 &&
        box.y + box.height <= 380
      );
    })
    .toBe(true);
});

test("native context controls replace the fallback without replacing native behavior", async ({
  page,
}) => {
  await setup(page);
  const pill = page.locator("[data-agpa-context-budget]");
  const model = page.locator("[data-testid=model-selector-trigger]");
  await page.evaluate(() => {
    const rules = globalThis.__AGPA_CONTEXT_BUDGET__,
      origExtract = rules.extractConversationStats,
      old = origExtract(document);
    globalThis.__origExtractConversationStats = origExtract;
    rules.extractConversationStats = () => ({
      ...old,
      turns: 1,
      chars: 4000,
      apiTokens: 8000,
      tokens: 8000,
      formatted: "~8k",
    });
    globalThis.__AGContextBudget.refresh();
  });
  await expect(pill).toBeVisible();
  const ringBox = await pill.boundingBox(),
    modelBox = await model.boundingBox();
  expect(ringBox.x + ringBox.width).toBeLessThanOrEqual(modelBox.x + 1);
  await page.evaluate(() => {
    globalThis.__AGPA_CONTEXT_BUDGET__.extractConversationStats =
      globalThis.__origExtractConversationStats;
    history.replaceState(null, "", "/c/native-context-fixture");
    const button = document.createElement("button");
    button.dataset.testid = "context-usage-indicator";
    button.innerHTML =
      '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/></svg><span>4%</span>';
    button.__reactFiber$fixture = {
      memoizedProps: {
        contextWindowUsage: {
          totalTokens: 160000,
          systemTokens: 14000,
          maxContextTokens: 1000000,
          compactionThreshold: 640000,
        },
      },
      return: null,
    };
    globalThis.nativeContextClicks = 0;
    button.onclick = () => {
      globalThis.nativeContextClicks++;
    };
    document
      .querySelector("[data-testid=model-selector-trigger]")
      .before(button);
    globalThis.nativeContextMarkup = button.outerHTML;
    globalThis.__AGContextBudget.refresh();
  });
  // Default override ON: plugin ring stays visible with live native telemetry and hides duplicate native button
  await expect(pill).toBeVisible();
  await expect(
    page.locator("[data-testid=context-usage-indicator]"),
  ).toHaveAttribute("data-agpa-native-context-hidden", "");
  const overrideStats = await page.evaluate(
    () => globalThis.__AGContextBudget.status().stats,
  );
  expect(overrideStats.telemetrySource).toBe("native");
  expect(overrideStats.tokens).toBe(160000);
  expect(overrideStats.compactionThreshold).toBe(640000);

  // Turning override OFF restores native indicator untouched and removes duplicate plugin ring
  await page.evaluate(() => {
    globalThis.__AGContextBudget.setOverrideNative(false);
  });
  await expect(pill).toHaveCount(0);
  await expect(
    page.locator("[data-testid=context-usage-indicator]"),
  ).not.toHaveAttribute("data-agpa-native-context-hidden", "");
  await page.locator("[data-testid=context-usage-indicator]").click();
  expect(await page.evaluate(() => globalThis.nativeContextClicks)).toBe(1);
  expect(
    await page
      .locator("[data-testid=context-usage-indicator]")
      .evaluate((n) => n.outerHTML),
  ).toBe(await page.evaluate(() => globalThis.nativeContextMarkup));

  // Removing native button falls back to plugin ring automatically (using hydrated transcript + learned per-(model,effort) threshold)
  const native = page.locator("[data-testid=context-usage-indicator]");
  await page.evaluate(() => {
    globalThis.__AGContextBudget.hydrateFromTranscript(
      "/c/native-context-fixture",
      { maxChars: 4000, maxTurns: 1, apiTokens: 160000 },
    );
  });
  await native.evaluate((button) => {
    globalThis.nativeContextButton = button;
    button.remove();
  });
  await expect(pill).toBeVisible();
  expect(
    await page.evaluate(
      () => globalThis.__AGContextBudget.status().stats.compactionThreshold,
    ),
  ).toBe(640000);
  await model.evaluate((trigger) =>
    trigger.before(globalThis.nativeContextButton),
  );
  await expect(pill).toHaveCount(0);
  await page.evaluate(() => globalThis.__AGContextBudget.destroy());
  await expect(
    page.locator("[data-testid=context-usage-indicator]"),
  ).toBeVisible();
  await expect(model).not.toHaveAttribute("data-agpa-context-adjacent");
});
test("hover shows estimated compaction progress and click adds model capacity", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/hydrogen-context");
    globalThis.fixture.external("Gemini 4 Hydrogen", "xhigh");
    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxTurns: 1,
      maxChars: 4000,
      apiTokens: 184400,
    });
    api.refresh();
  });
  const pill = page.locator("[data-agpa-context-budget]"),
    tip = page.getByRole("tooltip", { name: "Context window" });
  await expect(pill).not.toHaveAttribute("title");
  await pill.hover();
  await expect(tip.locator(".agpa-context-hero-pct")).toBeVisible();
  await expect(tip.locator(".agpa-context-full")).toHaveText(
    "36% of compaction threshold",
  );
  await expect(tip.locator(".agpa-context-used")).toHaveText(
    "~184.4k of ~512k tokens before compaction",
  );
  await expect(
    tip.locator(".agpa-context-row,.agpa-context-details,button"),
  ).toHaveCount(0);
  await expect(pill).toHaveAttribute("aria-expanded", "false");
  await expect(pill).toHaveAttribute("aria-describedby", "agpa-context-hover");
  await tip.hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(tip).toHaveCount(0);
  await pill.hover();
  await expect(tip).toBeVisible();
  await pill.click();
  const dialog = page.getByRole("dialog", { name: "Context window" });
  await expect(tip).toHaveCount(0);
  await expect(dialog.locator(".agpa-context-hero-pct")).toBeVisible();
  await expect(dialog.locator(".agpa-context-row").first()).toBeVisible();
  await expect(pill).toHaveAttribute("aria-expanded", "true");
  await expect(pill).not.toHaveAttribute("aria-describedby");
  await page.mouse.move(5, 5);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await pill.hover();
  await page.evaluate(() => globalThis.__AGContextBudget.destroy());
  await page.waitForTimeout(250);
  await expect(page.locator(".agpa-context-popup")).toHaveCount(0);
});

test("model changes update the compaction meter without carrying over the old threshold", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/model-change-context");
    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxTurns: 1,
      maxChars: 4000,
      apiTokens: 470000,
    });
    globalThis.fixture.external("Gemini 4 Hydrogen", "high");
    api.refresh();
  });
  const pill = page.locator("[data-agpa-context-budget]");
  await expect(pill).toHaveAttribute("data-level", "saturated");
  await expect(pill).toHaveAttribute("aria-label", /~470k of ~512k/);
  await pill.click();
  const popup = page.getByRole("dialog");
  await expect(
    popup.getByRole("progressbar", { name: "Compaction threshold" }),
  ).toHaveAttribute("aria-valuenow", "92");
  await expect(popup.getByText("Remaining before compaction")).toBeVisible();
  await expect(popup.getByText("~42k", { exact: true })).toBeVisible();
  await expect(popup.getByText("Model capacity")).toBeVisible();
  await expect(popup.getByText("~1M", { exact: true })).toBeVisible();
  await expect(
    popup.getByRole("button", { name: "Insert /compact" }),
  ).toBeVisible();

  await page.evaluate(() => {
    globalThis.fixture.external("Future Fixture", "minimal");
    globalThis.__AGContextBudget.refresh();
  });
  await expect(pill).toHaveAttribute("aria-label", /Context budget/);
  await expect(pill).toHaveAttribute("data-level", "moderate");
  await expect(popup).toHaveCount(0);
  await pill.click();
  await expect(popup.locator(".agpa-context-full")).toHaveText("47% full");
  await expect(popup.getByText("Remaining before compaction")).toHaveCount(0);
});

test("in-place model labels refresh the compaction ring from Gemini 4 to Flash", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/flash-model-change");
    globalThis.fixture.external("Gemini 4 Hydrogen", "high");
    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxTurns: 1,
      maxChars: 4000,
      apiTokens: 100000,
    });
  });
  const pill = page.locator("[data-agpa-context-budget]");
  await expect(pill).toHaveAttribute("aria-label", /~100k of ~512k/);
  await page.evaluate(() => {
    const label = document.querySelector(
      "[data-testid=model-selector-trigger] > span",
    );
    label.firstChild.data = "Gemini 3.8 Flash";
  });
  await expect(pill).toHaveAttribute("aria-label", /~100k of ~256k/);
  await expect(pill).toHaveCSS("--agpa-context-fill", "39%");
  await page.evaluate(() => {
    const label = document.querySelector(
      "[data-testid=model-selector-trigger] > span",
    );
    label.firstChild.data = "Gemini 4 Hydrogen";
  });
  await expect(pill).toHaveAttribute("aria-label", /~100k of ~512k/);
});

test("compacted responses show an end marker and clicking the wheel lists compacted turns", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/compaction-markers-fixture");
    const viewport = document.createElement("div");
    viewport.dataset.testid = "autoscroll-viewport";
    for (let i = 1; i <= 3; i++) {
      const turn = document.createElement("div");
      turn.innerHTML =
        `<div data-testid="user-input-step">Prompt number ${i}</div>` +
        '<div><button aria-label="Good response">Like</button>' +
        '<button aria-label="Copy">Copy</button></div>';
      viewport.append(turn);
    }
    document.body.append(viewport);
    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxChars: 9000,
      maxTurns: 3,
      apiTokens: 32000,
      inputTokens: 12000,
      cacheReadTokens: 19000,
      outputTokens: 1000,
      compactions: [
        {
          turn: 2,
          count: 1,
          promptKey: "prompt number 2",
        },
      ],
    });
  });

  const markers = page.locator("[data-agpa-compaction-marker]");
  await expect(markers).toHaveCount(1);
  await expect(markers.first()).toHaveAttribute(
    "data-agpa-compaction-turn",
    "2",
  );
  await expect(markers.first()).toHaveAttribute(
    "title",
    "Compacted during this response",
  );

  const pill = page.locator("[data-agpa-context-budget]");
  await pill.click();
  const popup = page.getByRole("dialog", { name: "Context window" });
  const toggle = popup.locator("[data-agpa-compactions-toggle]");
  await expect(toggle).toHaveText("Compacted 1×");
  await expect(popup.locator(".agpa-context-compacted-badge")).toHaveCount(0);
  const chips = popup.locator(".agpa-context-compaction-chip");
  await expect(chips).toHaveCount(0);
  await toggle.click();
  await expect(chips).toHaveCount(1);
  await expect(chips.first()).toHaveText("#2");
  await chips.first().click();
  await expect(popup).toHaveCount(0);
});

test("many compacted turns collapse by default under the count pill and expand flush-left in ascending order", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/compactions-many");
    globalThis.__AGContextBudget.hydrateFromTranscript("/c/compactions-many", {
      maxTurns: 170,
      apiTokens: 443500,
      inputTokens: 3100,
      cacheReadTokens: 438500,
      outputTokens: 1900,
      compactions: [
        165, 11, 25, 32, 50, 63, 74, 78, 91, 110, 126, 138, 152,
      ].map((turn) => ({ turn, count: 1 })),
    });
  });

  await page.locator("[data-agpa-context-budget]").click();
  const popup = page.getByRole("dialog", { name: "Context window" });
  const chips = popup.locator(".agpa-context-compaction-chip");
  const toggle = popup.locator("[data-agpa-compactions-toggle]");

  // Collapsed by default: count pill sits on the Compacted turns row, not the top header
  await expect(popup.locator(".agpa-context-compacted-badge")).toHaveCount(0);
  await expect(chips).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveText("Compacted 13×");

  // Expanding reveals all 13 compacted turns flush-left in ascending order (#11 .. #165)
  await toggle.click();
  await expect(chips).toHaveCount(13);
  await expect(chips.first()).toHaveText("#11");
  await expect(chips.last()).toHaveText("#165");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveText("Compacted 13×");
  const rowBox = await popup.locator(".agpa-context-compactions").boundingBox();
  const firstChipBox = await chips.first().boundingBox();
  expect(Math.abs(firstChipBox.x - rowBox.x)).toBeLessThanOrEqual(2);

  // Collapsing hides the chip list again
  await toggle.click();
  await expect(chips).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  // Usage details toggle sits right-aligned directly below the compacted turns toggle
  const detailsToggle = popup.locator("[data-agpa-details-toggle]");
  const compToggleBox = await toggle.boundingBox();
  const detailsToggleBox = await detailsToggle.boundingBox();
  expect(
    Math.abs(
      compToggleBox.x +
        compToggleBox.width -
        (detailsToggleBox.x + detailsToggleBox.width),
    ),
  ).toBeLessThanOrEqual(2);

  // Native instruction breakdown renders exact system prompt / tools / rules without "Unavailable"
  await page.evaluate(() => {
    const rules = globalThis.__AGPA_CONTEXT_BUDGET__;
    const orig = rules.extractConversationStats;
    rules.extractConversationStats = (doc) => ({
      ...orig(doc),
      systemTokens: 27200,
      systemBaseline: {
        baseTokens: 12000,
        toolTokens: 13700,
        ruleTokens: 1500,
        tokens: 27200,
        source: "native",
      },
    });
    globalThis.__AGContextBudget.refresh();
  });
  await page.keyboard.press("Escape");
  await page.locator("[data-agpa-context-budget]").click();
  const refreshedPopup = page.getByRole("dialog", { name: "Context window" });
  await refreshedPopup.locator("[data-agpa-details-toggle]").click();
  const breakdown = refreshedPopup.locator(".agpa-context-breakdown");
  await expect(breakdown).toBeVisible();
  await expect(breakdown).toContainText("System prompt:");
  await expect(breakdown).toContainText("~12k tok");
  await expect(breakdown).toContainText("Tools:");
  await expect(breakdown).toContainText("~13.7k tok");
  await expect(breakdown).toContainText("Rules:");
  await expect(breakdown).toContainText("~1.5k tok");
  await expect(breakdown).not.toContainText("Unavailable");
});

test("speed pill displays live tok/s and opens session stats throughput sparkline", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/speed-telemetry");
    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxChars: 8000,
      maxTurns: 3,
      steps: 12,
      apiTokens: 64000,
      inputTokens: 6000,
      cacheReadTokens: 56000,
      outputTokens: 2000,
      totalInputTokens: 20000,
      totalCacheReadTokens: 180000,
      totalOutputTokens: 6400,
      totalTokens: 206400,
      cacheHitRate: 90,
      estimatedCostUsd: 0.24,
      avgTokPerSec: 62.4,
      peakTokPerSec: 112.6,
      latestTokPerSec: 63.2,
      modelDurationMs: 42000,
      toolDurationMs: 12000,
      errorCount: 1,
      throughputSeries: [
        {
          turn: 1,
          step: 1,
          tokPerSec: 48.2,
          outputTokens: 482,
          durationMs: 10000,
          model: "gemini-4-neon-high",
          at: "2026-12-02T10:00:00Z",
        },
        {
          turn: 2,
          step: 2,
          tokPerSec: 112.6,
          outputTokens: 1126,
          durationMs: 10000,
          model: "gemini-4-neon-high",
          at: "2026-12-02T10:01:00Z",
        },
        {
          turn: 3,
          step: 3,
          tokPerSec: 63.2,
          outputTokens: 632,
          durationMs: 10000,
          model: "gemini-4-neon-r",
          routedModel: "gemini-4-neon-r",
          requestedModel: "gemini-4-neon-high",
          at: "2026-12-02T10:02:00Z",
        },
      ],
      turnThroughputSeries: Array.from({ length: 50 }, (_, idx) => ({
        turn: idx + 1,
        step: (idx + 1) * 3,
        steps: 2,
        tokPerSec: idx === 49 ? 63.2 : 40 + (idx % 20),
        outputTokens: 600,
        durationMs: 10000,
        model: idx === 49 ? "gemini-4-neon-r" : "gemini-4-neon",
        routedModel: idx === 49 ? "gemini-4-neon-r" : "gemini-4-neon",
        requestedModel: "gemini-4-neon-high",
        at: "2026-12-02T10:02:00Z",
      })),
    });
    api.refresh();
  });
  const speedPill = page.locator("[data-agpa-speed-pill]");
  await expect(speedPill).toBeVisible();
  await expect(speedPill).toContainText("63.2 tok/s");
  await expect(speedPill.locator(".agpa-speed-gauge")).toBeVisible();
  await expect(speedPill.locator(".agpa-speed-needle")).toBeVisible();
  await expect(speedPill.locator(".agpa-speed-arc-val")).toBeVisible();
  await expect(speedPill).toHaveCSS("--agpa-speed-ratio", "0.575");
  await expect(speedPill).toHaveCSS("--agpa-speed-deg", "17.9deg");
  await speedPill.click();
  const dialog = page.getByRole("dialog", { name: "Session stats" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("3 / 12");
  await expect(dialog).toContainText("62.4 tok/s");
  await expect(dialog).toContainText("112.6 tok/s");
  await expect(dialog.locator(".agpa-speed-svg")).toBeVisible();
  await expect(dialog.locator(".agpa-speed-chart-turn")).toHaveText("#50");
  await expect(dialog.locator(".agpa-speed-chart-val")).toHaveText(
    "63.2 tok/s",
  );
  await expect(dialog.locator(".agpa-speed-chart-time")).toHaveText(
    /\d{2}:\d{2}:\d{2}/,
  );
  await expect(dialog.locator(".agpa-speed-chart-model")).toHaveText(
    "gemini-4-neon-r",
  );
  await expect(dialog.locator(".agpa-speed-chart-model")).toHaveAttribute(
    "title",
    "gemini-4-neon-r (gemini-4-neon-high)",
  );
  const scrollMetrics = await dialog
    .locator(".agpa-speed-scroll")
    .evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollLeft: el.scrollLeft,
    }));
  expect(scrollMetrics.scrollWidth).toBeGreaterThan(scrollMetrics.clientWidth);
  const moreToggle = dialog.locator("[data-agpa-more-stats-toggle]");
  await expect(dialog.locator(".agpa-context-breakdown")).toBeHidden();
  await expect(moreToggle).toHaveAttribute("aria-expanded", "false");
  await dialog.getByText("More stats", { exact: true }).click();
  await expect(dialog.locator(".agpa-context-breakdown")).toBeHidden();
  await moreToggle.click();
  await expect(moreToggle).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.locator(".agpa-context-breakdown")).toBeVisible();
  await expect(dialog.locator(".agpa-context-breakdown")).toContainText(
    "Model time",
  );

  // Clamps gauge at max scale 110 tok/s
  await page.evaluate(() => {
    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxChars: 8000,
      maxTurns: 3,
      steps: 13,
      apiTokens: 65000,
      latestTokPerSec: 128.4,
      avgTokPerSec: 70.0,
      peakTokPerSec: 128.4,
    });
    api.refresh();
  });
  await expect(speedPill).toContainText("128.4 tok/s");
  await expect(speedPill).toHaveCSS("--agpa-speed-ratio", "1.000");
  await expect(speedPill).toHaveCSS("--agpa-speed-deg", "120.0deg");
});

test("speed pill measures 3s instantaneous rate and auto-polls transcript during generation", async ({
  page,
}) => {
  await page.clock.install();
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/live-speed-3s");
    const viewport = document.createElement("div");
    viewport.dataset.testid = "autoscroll-viewport";
    viewport.textContent = "Initial message";
    document.body.append(viewport);

    // Simulate active generation stop button (red square inside composer footer)
    const footer =
      document.querySelector("[class*=input-footer]") || document.body;
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.setAttribute("aria-label", "Stop generation");
    footer.append(stopBtn);

    globalThis.__pollRequests = [];
    globalThis.__agpaTranscriptRequest = (payload) => {
      globalThis.__pollRequests.push(payload);
    };

    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxChars: 8000,
      maxTurns: 1,
      steps: 1,
      apiTokens: 12000,
      latestTokPerSec: 1.6,
      avgTokPerSec: 1.6,
    });
    api.refresh();
  });

  const speedPill = page.locator("[data-agpa-speed-pill]");
  await expect(speedPill).toContainText("1.6 tok/s");

  // Stream ~300 English chars (~78.9 tokens) over 3 seconds => ~26.3 tok/s
  await page.evaluate(() => {
    const vp = document.querySelector("[data-testid=autoscroll-viewport]");
    vp.textContent += " " + "word ".repeat(60);
  });
  await page.clock.runFor(3000);

  await expect(speedPill).toHaveAttribute("data-live", "");
  await expect(speedPill).toContainText(/2[4-9]\.\d tok\/s/);
  const ratioVal = await speedPill.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue("--agpa-speed-ratio")),
  );
  expect(ratioVal).toBeGreaterThan(0.21);
  expect(ratioVal).toBeLessThan(0.27);

  const polls = await page.evaluate(() => globalThis.__pollRequests.length);
  expect(polls).toBeGreaterThanOrEqual(1);
});

test("speed pill ignores virtualized history mounts when scrolling up rapidly during generation", async ({
  page,
}) => {
  await page.clock.install();
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/live-speed-scroll-guard");
    const viewport = document.createElement("div");
    viewport.dataset.testid = "autoscroll-viewport";
    viewport.style.height = "240px";
    viewport.style.overflowY = "auto";
    const list = document.createElement("div");
    list.className = "relative flex flex-col gap-y-3";

    const olderTurn = document.createElement("div");
    olderTurn.style.minHeight = "480px";
    olderTurn.textContent = "Older turn summary ".repeat(10);

    const activeTurn = document.createElement("div");
    activeTurn.style.minHeight = "300px";
    activeTurn.textContent =
      "Active assistant turn header that stays stable during streaming: ";

    list.append(olderTurn, activeTurn);
    viewport.append(list);
    document.body.append(viewport);
    viewport.scrollTop = viewport.scrollHeight;

    const footer =
      document.querySelector("[class*=input-footer]") || document.body;
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.setAttribute("aria-label", "Stop generation");
    footer.append(stopBtn);

    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxChars: 16000,
      maxTurns: 12,
      steps: 24,
      apiTokens: 48000,
      latestTokPerSec: 32.4,
      avgTokPerSec: 38.0,
    });
    api.refresh();
  });

  const speedPill = page.locator("[data-agpa-speed-pill]");
  await expect(speedPill).toContainText("32.4 tok/s");

  // Rapidly scroll UP into history and simulate virtualizer mounting 18,000 chars of old turns
  await page.evaluate(() => {
    const vp = document.querySelector("[data-testid=autoscroll-viewport]");
    const list = vp.querySelector(".relative.flex.flex-col.gap-y-3");
    vp.dispatchEvent(new WheelEvent("wheel", { deltaY: -600, bubbles: true }));
    vp.scrollTop = 0;
    vp.dispatchEvent(new Event("scroll", { bubbles: true }));
    for (let i = 0; i < 6; i++) {
      const hist = document.createElement("div");
      hist.style.minHeight = "300px";
      hist.textContent = `Historical turn #${i} ` + "history ".repeat(350);
      list.prepend(hist);
    }
  });
  await page.clock.runFor(3000);

  // Must NOT spike to 500-600 tok/s; stays at true transcript baseline 32.4 tok/s
  await expect(speedPill).toContainText("32.4 tok/s");
  await expect(speedPill).not.toHaveAttribute("data-live", "");

  // Even without scroll event, prepending virtualized historical turns above the active turn must NOT spike
  await page.evaluate(() => {
    const vp = document.querySelector("[data-testid=autoscroll-viewport]");
    const list = vp.querySelector(".relative.flex.flex-col.gap-y-3");
    vp.scrollTop = vp.scrollHeight;
    const hist = document.createElement("div");
    hist.textContent = "Mounted historical block ".repeat(400);
    list.prepend(hist);
  });
  await page.clock.runFor(3000);
  await expect(speedPill).toContainText("32.4 tok/s");

  // Once back at bottom and settled, real streaming on the active tail turn still reports accurate live tok/s
  await page.evaluate(() => {
    const vp = document.querySelector("[data-testid=autoscroll-viewport]");
    const list = vp.querySelector(".relative.flex.flex-col.gap-y-3");
    const activeTurn = list.lastElementChild;
    vp.scrollTop = vp.scrollHeight;
    activeTurn.textContent += "word ".repeat(60);
  });
  await page.clock.runFor(3000);
  await expect(speedPill).toHaveAttribute("data-live", "");
  await expect(speedPill).toContainText(/2[4-9]\.\d tok\/s/);
});

test("speed pill ignores thinking timer ticks and tiny UI deltas instead of flipping to 0.5 tok/s", async ({
  page,
}) => {
  await page.clock.install();
  await setup(page);
  await page.evaluate(() => {
    history.replaceState(null, "", "/c/live-speed-thinking-timer");
    const viewport = document.createElement("div");
    viewport.dataset.testid = "autoscroll-viewport";
    const list = document.createElement("div");
    list.className = "relative flex flex-col gap-y-3";
    const activeTurn = document.createElement("div");
    activeTurn.innerHTML =
      '<div class="think-hdr">思考中 3m 9s</div><div>已分析 SKILL.md</div><div class="think-sec">思考中99秒</div><div class="stream-out"></div>';
    list.append(activeTurn);
    viewport.append(list);
    document.body.append(viewport);

    const footer =
      document.querySelector("[class*=input-footer]") || document.body;
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.setAttribute("aria-label", "Stop generation");
    footer.append(stopBtn);

    const api = globalThis.__AGContextBudget;
    api.hydrateFromTranscript(api.getActiveKey(), {
      maxChars: 8000,
      maxTurns: 1,
      steps: 2,
      apiTokens: 16000,
      latestTokPerSec: 66.2,
      avgTokPerSec: 66.2,
    });
    api.refresh();
  });

  const speedPill = page.locator("[data-agpa-speed-pill]");
  await expect(speedPill).toContainText("66.2 tok/s");

  // Elapsed timer rolls over digit counts (3m 9s -> 3m 10s, 99秒 -> 100秒) + tiny status tweak
  await page.evaluate(() => {
    document.querySelector(".think-hdr").textContent = "思考中 3m 10s";
    document.querySelector(".think-sec").textContent = "思考中100秒...";
  });
  await page.clock.runFor(3000);
  await expect(speedPill).toContainText("66.2 tok/s");
  await expect(speedPill).not.toHaveAttribute("data-live", "");

  // Another tick with timer advancing + real streaming prose below -> timer change does not break tail prefix
  await page.evaluate(() => {
    document.querySelector(".think-hdr").textContent = "思考中 3m 15s";
    document.querySelector(".think-sec").textContent = "思考中180秒...";
    document.querySelector(".stream-out").textContent = "word ".repeat(60);
  });
  await page.clock.runFor(3000);
  await expect(speedPill).toHaveAttribute("data-live", "");
  await expect(speedPill).toContainText(/2[4-9]\.\d tok\/s/);
});

test("response action toolbars show exact turn badges next to timestamps even in virtualized chats", async ({
  page,
}) => {
  await setup(page);

  await page.evaluate(() => {
    history.replaceState(null, "", "/c/turn-badge-fixture");
    const vp = document.createElement("div");
    vp.dataset.testid = "autoscroll-viewport";
    document.body.prepend(vp);
    const turns = Array.from({ length: 75 }, (_, i) => ({
      startStepIndex: i * 4,
    }));

    const buildTurn = (turnIdx, timeText) => {
      const wrap = document.createElement("div");
      wrap.className = "flex flex-col w-full";
      const userMsg = document.createElement("div");
      userMsg.dataset.testid = "user-message";
      userMsg.dataset.stepIndex = String(turnIdx * 4);
      userMsg.textContent = `Prompt ${turnIdx + 1}`;
      const toolbar = document.createElement("div");
      toolbar.dataset.testid = "cascade-system-message-toolbar";
      toolbar.innerHTML =
        '<div class="flex items-center">' +
        '<div><button aria-label="Copy">C</button><button aria-label="Good response">G</button></div>' +
        `<span data-screenshot-volatile="true">${timeText}</span>` +
        "</div>";
      toolbar.__reactFiber$fixture = {
        memoizedProps: { isLatest: turnIdx === 74 },
        dependencies: {
          firstContext: { memoizedValue: { turns, total: 75 }, next: null },
        },
        return: null,
      };
      wrap.append(userMsg, toolbar);
      return wrap;
    };

    vp.append(buildTurn(73, "2m ago"), buildTurn(74, "just now"));
    globalThis.__AGContextBudget.hydrateFromTranscript(
      "/c/turn-badge-fixture",
      {
        maxChars: 24000,
        maxTurns: 75,
        apiTokens: 180000,
        turnDurations: [
          {
            turn: 74,
            totalMs: 138000,
            modelMs: 48000,
            toolMs: 90000,
            waitMs: 0,
            steps: 7,
          },
          {
            turn: 75,
            totalMs: 3800,
            modelMs: 3800,
            toolMs: 0,
            waitMs: 0,
            steps: 1,
          },
        ],
      },
    );
    globalThis.__AGContextBudget.refresh();
  });

  const badges = page.locator("[data-agpa-turn-badge]");
  const durations = page.locator("[data-agpa-turn-duration]");
  await expect(badges).toHaveCount(2);
  await expect(badges.nth(0)).toHaveText("#74");
  await expect(badges.nth(1)).toHaveText("#75");
  await expect(durations).toHaveCount(2);
  await expect(durations.nth(0)).toHaveText("Took 2m 18s");
  await expect(durations.nth(1)).toHaveText("Took 3.8s");
  await expect(durations.nth(0)).toHaveAttribute(
    "title",
    "Turn #74 · Took 2m 18s (Model 48s · Tools 1m 30s · 7 steps)",
  );

  // Placed directly after the native "just now" timestamp span, with duration right after #turn
  const placement = await badges.nth(1).evaluate((el) => ({
    afterTimestamp:
      el.previousElementSibling?.getAttribute("data-screenshot-volatile") ===
      "true",
    followedByDuration:
      el.nextElementSibling?.hasAttribute("data-agpa-turn-duration") === true,
  }));
  expect(placement).toEqual({ afterTimestamp: true, followedByDuration: true });

  // Localizes cleanly to Chinese (Scheme B with zero CJK-Latin spacing)
  await page.evaluate(
    ({ catalogs, source }) => {
      delete globalThis.__AGPAI18n;
      globalThis.__AGPA_TRANSLATIONS__ = catalogs;
      globalThis.__AGPA_LANGUAGE__ = "zh";
      (0, eval)(source);
      globalThis.__AGContextBudget.refresh();
    },
    { catalogs: locales, source: i18nScript },
  );
  await expect(durations.nth(0)).toHaveText("耗时2分18秒");
  await expect(durations.nth(1)).toHaveText("耗时3.8秒");
  await expect(durations.nth(0)).toHaveAttribute(
    "title",
    "第74轮 · 耗时2分18秒（模型48秒 · 工具1分30秒 · 7步）",
  );

  // Stays visible even when native context indicator override is turned off
  await page.evaluate(() => {
    const nativeBtn = document.createElement("button");
    nativeBtn.dataset.testid = "context-usage-indicator";
    document
      .querySelector("[data-testid=model-selector-trigger]")
      .before(nativeBtn);
    globalThis.__AGContextBudget.setOverrideNative(false);
  });
  await expect(badges).toHaveCount(2);
  await expect(badges.nth(1)).toHaveText("#75");
  await expect(durations).toHaveCount(2);

  // Cleans up cleanly on destroy
  await page.evaluate(() => globalThis.__AGContextBudget.destroy());
  await expect(badges).toHaveCount(0);
  await expect(durations).toHaveCount(0);
});

test("subagent composer mirrors main progressive layout without duplicate rings or unsupported controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 640 });
  const i18nCode = fs.readFileSync(
    path.join(__dirname, "../../common/i18n.js"),
    "utf8",
  );
  const locales = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../common/locales.json"), "utf8"),
  );
  const budgetRules = fs.readFileSync(
    path.join(__dirname, "../../common/context-budget.cjs"),
    "utf8",
  );
  const budgetCode = fs.readFileSync(
    path.join(__dirname, "../../common/context-budget.js"),
    "utf8",
  );
  const mcRules = fs.readFileSync(
    path.join(__dirname, "../../common/model-controls.cjs"),
    "utf8",
  );
  const swarmRules = fs.readFileSync(
    path.join(__dirname, "../../common/swarm.cjs"),
    "utf8",
  );
  const mcCode = fs.readFileSync(
    path.join(__dirname, "../../common/model-controls.js"),
    "utf8",
  );

  const subagentHtml = `<!doctype html><html><head><style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px; font-family: system-ui, sans-serif; }
    .surface-composer { width: 640px; display: flex; flex-direction: column; padding: 1px; border: 1px solid #ddd; border-radius: 16px; }
    .surface-composer-card { display: flex; flex-direction: column; padding: 4px; border-radius: 15px; background: #fff; }
    .agy-composer-footer { container-name: input-footer; container-type: inline-size; display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 4px; padding: 2px; }
    .left-group { display: flex; min-width: 0; flex: 1; align-items: center; gap: 0; }
    .right-group { flex-shrink: 0; display: flex; align-items: center; gap: 2px; }
    .subagent-wrap { display: flex; align-items: center; gap: 0; min-width: 0; }
    button { height: 28px; padding: 0 8px; border: 0; background: transparent; cursor: pointer; }
  </style></head><body>
    <div class="surface-composer">
      <div class="surface-composer-card">
        <div contenteditable="true" role="combobox">给Subagent发消息</div>
        <div class="agy-composer-footer @container/input-footer">
          <div class="left-group">
            <button type="button" id="add-btn" class="@max-[400px]/input-footer:w-7">+</button>
            <div class="subagent-wrap">
              <div title="Subagent"><svg width="14" height="14"></svg><span>ict-soe</span></div>
              <div class="empty-model-slot"><button type="button" data-testid="model-selector-trigger">Gemini 4 Neon High</button></div>
            </div>
          </div>
          <div class="right-group">
            <button type="button" id="mic-btn">Mic</button>
            <button type="button" id="stop-btn" aria-label="Stop generation">Stop</button>
          </div>
        </div>
      </div>
    </div>
  </body></html>`;
  await page.route("https://127.0.0.1:42001/c/subagent-worker", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: subagentHtml,
    }),
  );
  await page.goto("https://127.0.0.1:42001/c/subagent-worker");

  await page.evaluate(
    ({
      i18nCode,
      locales,
      budgetRules,
      budgetCode,
      mcRules,
      swarmRules,
      mcCode,
    }) => {
      globalThis.__AGPA_TRANSLATIONS__ = locales;
      globalThis.__AGPA_LANGUAGE__ = "zh";
      eval(i18nCode);
      const loadCjs = (src) => {
        const mod = { exports: {} };
        new Function("module", "exports", src)(mod, mod.exports);
        return mod.exports;
      };
      globalThis.__AGPA_CONTEXT_BUDGET__ = loadCjs(budgetRules);
      globalThis.__AGPA_MODEL_CONTROLS__ = loadCjs(mcRules);
      globalThis.__AGPA_SWARM_FACTORY__ = loadCjs(swarmRules).createSwarmBridge;
      eval(mcCode);
      eval(budgetCode);
      globalThis.__AGContextBudget.hydrateFromTranscript(
        globalThis.__AGContextBudget.getActiveKey(),
        {
          maxChars: 12000,
          maxTurns: 2,
          steps: 4,
          apiTokens: 48000,
          latestTokPerSec: 128.4,
          avgTokPerSec: 110.2,
        },
      );
      globalThis.__AGContextBudget.refresh();
    },
    {
      i18nCode,
      locales,
      budgetRules,
      budgetCode,
      mcRules,
      swarmRules,
      mcCode,
    },
  );

  // Switch from main chat to subagent view: React removes model-selector-trigger while reusing footer
  await page.evaluate(() => {
    document.querySelector("[data-testid=model-selector-trigger]")?.remove();
    globalThis.__AGContextBudget.refresh();
  });
  await page.waitForTimeout(160);

  const measure = () =>
    page.evaluate(() => {
      const composer = document.querySelector(".surface-composer");
      const card = document.querySelector(".surface-composer-card");
      const footer = document.querySelector(".agy-composer-footer");
      const addBtn = document.querySelector("#add-btn");
      const subagent = document.querySelector('[title="Subagent"]');
      const rightGroup = document.querySelector(".right-group");
      const pills = [
        ...document.querySelectorAll("[data-agpa-context-budget]"),
      ];
      const speeds = [...document.querySelectorAll("[data-agpa-speed-pill]")];
      const footerRect = footer.getBoundingClientRect();
      const addRect = addBtn.getBoundingClientRect();
      const pillRect = pills[0]?.getBoundingClientRect();
      const speedRect = speeds[0]?.getBoundingClientRect();
      const subRect = subagent.getBoundingClientRect();
      const rightRect = rightGroup.getBoundingClientRect();
      return {
        pillCount: pills.length,
        speedCount: speeds.length,
        swarmCount: document.querySelectorAll(".agpa-multi-agent").length,
        composerDirectPills: [...composer.children].filter((c) =>
          c.hasAttribute("data-agpa-context-budget"),
        ).length,
        cardDirectPills: [...card.children].filter((c) =>
          c.hasAttribute("data-agpa-context-budget"),
        ).length,
        footerMode: footer.getAttribute("data-agpa-composer-footer"),
        twoRow: footer.hasAttribute("data-agpa-footer-two-row"),
        speedCompact: footer.hasAttribute("data-agpa-speed-compact"),
        subagentMarked: subagent.hasAttribute("data-agpa-footer-subagent"),
        row1SameLine:
          Math.abs(addRect.top - pillRect.top) < 6 &&
          Math.abs(addRect.top - speedRect.top) < 6,
        subagentOnRow1: Math.abs(subRect.top - addRect.top) < 6,
        subagentOnRow2: subRect.top > addRect.bottom - 2,
        rightSameRowAsSubagent: Math.abs(rightRect.top - subRect.top) < 6,
        rightAligned: Math.abs(footerRect.right - rightRect.right) < 8,
        speedBeforeSubagent: speedRect.right < subRect.left - 20,
        subagentLeftAligned: Math.abs(subRect.left - footerRect.left) < 10,
      };
    });

  // Tier 0 (Wide 640px): single clean row — [+] [◯] [⏱ 128.4 tok/s] ↔ [🤖 ict-soe] [Mic] [Stop]
  const wide = await measure();
  expect(wide).toEqual({
    pillCount: 1,
    speedCount: 1,
    swarmCount: 0,
    composerDirectPills: 0,
    cardDirectPills: 0,
    footerMode: "subagent",
    twoRow: false,
    speedCompact: false,
    subagentMarked: true,
    row1SameLine: true,
    subagentOnRow1: true,
    subagentOnRow2: false,
    rightSameRowAsSubagent: true,
    rightAligned: true,
    speedBeforeSubagent: true,
    subagentLeftAligned: false,
  });

  // Tier 1 (Narrow 300px): smoothly wraps into 2 balanced rows like Main Agent
  await page.evaluate(() => {
    document.querySelector(".surface-composer").style.width = "300px";
  });
  await page.waitForTimeout(260);
  const narrow = await measure();
  expect(narrow.twoRow).toBe(true);
  expect(narrow.speedCompact).toBe(false);
  expect(narrow.row1SameLine).toBe(true);
  expect(narrow.subagentOnRow2).toBe(true);
  expect(narrow.subagentLeftAligned).toBe(true);
  expect(narrow.rightSameRowAsSubagent).toBe(true);
  expect(narrow.rightAligned).toBe(true);

  // Tier 2 (Ultra-narrow 175px): Row 1 compacts speed pill to icon only, Row 2 keeps right buttons pinned right
  await page.evaluate(() => {
    document.querySelector(".surface-composer").style.width = "175px";
  });
  await page.waitForTimeout(260);
  const ultraNarrow = await measure();
  expect(ultraNarrow.twoRow).toBe(true);
  expect(ultraNarrow.speedCompact).toBe(true);
  expect(ultraNarrow.subagentOnRow2).toBe(true);
  expect(ultraNarrow.rightSameRowAsSubagent).toBe(true);
  expect(ultraNarrow.rightAligned).toBe(true);
});
