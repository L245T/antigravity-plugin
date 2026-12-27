"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const i18nScript = fs.readFileSync(
  path.join(__dirname, "../../common/i18n.js"),
  "utf8",
);
const locales = fs.readFileSync(
  path.join(__dirname, "../../common/locales.json"),
  "utf8",
);
const usageDashboardScript = fs.readFileSync(
  path.join(__dirname, "../../common/usage-dashboard.js"),
  "utf8",
);

async function setup(page) {
  await page.route("https://usage.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><style>
        body{margin:0;background:#fff;color:#111;font:13px system-ui}
        .split{display:flex;height:100vh}
        .sidebar{width:220px;border-right:1px solid #eee;padding:12px}
        .main{flex:1;position:relative;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:24px}
        .composer-shell{width:640px;padding:8px;border:1px solid #e5e5e5;border-radius:16px;background:#f7f7f8}
        .composer-bar{font-size:12px;color:#666;padding:0 4px 6px}
        .composer{width:100%;box-sizing:border-box;height:110px;border:1px solid #ddd;border-radius:12px;padding:12px;background:#fff}
      </style></head><body>
        <div class="split" data-testid="sidebar-split">
          <aside class="sidebar">
            <button data-testid="settings-button">Settings</button>
          </aside>
          <main class="main">
            <div class="composer-shell">
              <div class="composer-bar">Local · antigravity-plugin · Local Checkout</div>
              <div class="composer">
                <div contenteditable="true"></div>
                <button data-testid="model-selector-trigger"><span>Gemini 4 Neon</span></button>
              </div>
            </div>
          </main>
        </div>
      </body></html>`,
    }),
  );
  await page.goto("https://usage.test/");
  await page.evaluate(`globalThis.__AGPA_TRANSLATIONS__=${locales};`);
  await page.evaluate(i18nScript);
  await page.evaluate(() => {
    const today = new Date().toISOString().slice(0, 10);
    globalThis.__AGModelUI = {
      async getQuota() {
        return [
          {
            displayName: "Gemini",
            buckets: [
              {
                window: "5h",
                remaining: { case: "remainingFraction", value: 0.88 },
              },
              {
                window: "weekly",
                remaining: { case: "remainingFraction", value: 0.72 },
              },
            ],
          },
        ];
      },
      quotaReset: () => "Resets in 3h",
      formatQuotaWindow: (w) => w,
    };
    globalThis.__agpaTranscriptRequest = (raw) => {
      const req = JSON.parse(raw);
      if (req.action === "analytics") {
        globalThis.__AGUsageDashboard.onAnalyticsResult(req.requestId, true, {
          generatedAt: Date.now(),
          projects: ["antigravity-plugin"],
          sessions: [
            {
              id: "11111111-2222-3333-4444-555555555555",
              project: "antigravity-plugin",
              isSubagent: false,
              firstAt: new Date().toISOString(),
              lastAt: new Date().toISOString(),
              turns: 5,
              steps: 14,
              messages: 19,
              inputTokens: 120000,
              cacheReadTokens: 1080000,
              outputTokens: 32000,
              totalTokens: 1232000,
              costUsd: 0.62,
              errorCount: 1,
              topModel: "gemini-4-neon-high",
              models: {
                "gemini-4-neon-high": {
                  requests: 14,
                  errors: 1,
                  inputTokens: 120000,
                  cacheReadTokens: 1080000,
                  outputTokens: 32000,
                  totalTokens: 1232000,
                  costUsd: 0.62,
                  speedSum: 896,
                  speedCount: 14,
                },
              },
              daily: {
                [today]: {
                  tokens: 1232000,
                  inputTokens: 120000,
                  cacheReadTokens: 1080000,
                  outputTokens: 32000,
                  requests: 14,
                  errors: 1,
                  costUsd: 0.62,
                },
              },
            },
          ],
          recentEvents: [
            {
              at: new Date().toISOString(),
              model: "gemini-4-neon-high",
              inputTokens: 10000,
              cacheReadTokens: 90000,
              outputTokens: 800,
              durationMs: 12000,
              tokPerSec: 66.7,
              costUsd: 0.03,
              ok: true,
              project: "antigravity-plugin",
            },
          ],
          recentErrors: [
            {
              at: new Date().toISOString(),
              model: "gemini-4-neon-high",
              message: "Rate limit exceeded",
              project: "antigravity-plugin",
            },
          ],
          modelHealth: {
            "gemini-4-neon-high": {
              total: 15,
              ok: 14,
              rate: 93,
              recent: [1, 1, 1, 0, 1, 1],
            },
          },
        });
      } else if (req.action === "providerStatus") {
        globalThis.__AGUsageDashboard.onProviderStatusResult(
          req.requestId,
          true,
          {
            checkedAt: Date.now(),
            providers: [
              {
                id: "google",
                name: "Google Gemini / Vertex",
                state: "operational",
                summary: "All Systems Operational",
                activeIncidents: [],
                pageUrl: "https://aistudio.google.com/status",
              },
              {
                id: "anthropic",
                name: "Anthropic Claude",
                state: "degraded",
                summary: "Elevated latency on Claude Vertex endpoints",
                activeIncidents: [
                  {
                    title: "Elevated latency on Claude Vertex endpoints",
                    impact: "degraded",
                    url: "https://status.claude.com/incidents/1",
                  },
                ],
                pageUrl: "https://status.claude.com/",
              },
              {
                id: "openai",
                name: "OpenAI",
                state: "operational",
                summary: "All Systems Operational",
                activeIncidents: [],
                pageUrl: "https://status.openai.com/",
              },
            ],
          },
        );
      }
    };
  });
  await page.evaluate(usageDashboardScript);
}

test("home overview card renders KPIs, heatmap, tabs, and collapses cleanly", async ({
  page,
}) => {
  await setup(page);
  const home = page.locator("[data-agpa-home-overview]");
  await expect(home).toBeVisible();
  const placement = await page.evaluate(() => {
    const shell = document.querySelector(".composer-shell");
    const card = document.querySelector("[data-agpa-home-overview]");
    return {
      insideShell: shell.contains(card),
      beforeShell: card.nextElementSibling === shell,
      height: card.getBoundingClientRect().height,
    };
  });
  expect(placement.insideShell).toBe(false);
  expect(placement.beforeShell).toBe(true);
  expect(placement.height).toBeLessThan(295);
  await expect(home.locator(".agpa-home-kpi")).toHaveCount(6);
  await expect(home).toContainText("1.23M");
  await expect(home).toContainText("90.0%");
  await expect(home.locator(".agpa-heat-cell").first()).toBeVisible();
  await expect
    .poll(async () => {
      try {
        const box = await home
          .locator(".agpa-heat-cell")
          .first()
          .boundingBox({ timeout: 1000 });
        if (!box || box.width <= 0 || box.height <= 0) return null;
        return Math.abs(box.width - box.height);
      } catch {
        return null;
      }
    })
    .toBeLessThan(1.5);

  await home.getByRole("tab", { name: "Models" }).click();
  await expect(home).toContainText("Gemini 4 Neon High");
  await expect(home.getByRole("tab", { name: "Quota" })).toHaveCount(0);

  await home.getByRole("button", { name: "Collapse" }).click();
  await expect(home).toHaveAttribute("data-collapsed", "");
  await home.getByRole("button", { name: "Expand" }).click();
  await expect(home).not.toHaveAttribute("data-collapsed");
});

test("full usage dashboard renders 3 hero cards, 53-week heatmap, model health, and sub-tabs", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => globalThis.__AGUsageDashboard.open());
  const dash = page.locator("[data-agpa-usage-dashboard]");
  await expect(dash).toBeVisible();
  await expect(dash.locator(".agpa-dash-kpi-grid .agpa-dash-card")).toHaveCount(
    3,
  );
  // Local per-model health rows are disabled in favor of the official service API status timeline
  await expect(dash.locator(".agpa-health-row")).toHaveCount(0);
  const statusStrip = dash.locator("[data-agpa-provider-status]");
  await expect(statusStrip).toBeVisible();
  await expect(statusStrip.locator(".agpa-status-tl-row")).toHaveCount(3);
  await expect(statusStrip).toContainText("Google Gemini / Vertex");
  await expect(statusStrip).toContainText("Degraded");
  await expect(statusStrip).toContainText(
    "Elevated latency on Claude Vertex endpoints",
  );
  await page.evaluate(() => {
    globalThis.__openedUrls = [];
    globalThis.electronNative = {
      openExternal: (url) => globalThis.__openedUrls.push(url),
    };
  });
  await statusStrip
    .locator('.agpa-status-provider-btn[data-provider="google"]')
    .click();
  expect(await page.evaluate(() => globalThis.__openedUrls)).toEqual([
    "https://aistudio.google.com/status",
  ]);

  await dash.getByRole("tab", { name: "Requests" }).click();
  await expect(dash).toContainText("66.7 tok/s");
  await dash.getByRole("tab", { name: "Errors" }).click();
  await expect(dash).toContainText("Rate limit exceeded");
  await dash.getByRole("tab", { name: "Quota" }).click();
  await expect(dash).toContainText("72%");

  await page.keyboard.press("Escape");
  await expect(dash).toHaveCount(0);
});

test("home overview card vertically centers inside upper hero pane above docked composer", async ({
  page,
}) => {
  await page.route("https://usage-hero.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><style>
        body{margin:0;background:#fff;color:#111;font:13px system-ui}
        .split{display:flex;height:900px}
        .sidebar{width:220px;border-right:1px solid #eee;padding:12px}
        .main{flex:1;display:flex;flex-direction:column;height:900px}
        .hero{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center}
        .greeting{height:80px;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:600}
        .dock{flex:0 0 auto;padding:16px 24px;display:flex;justify-content:center}
        .composer-shell{width:640px;padding:8px;border:1px solid #e5e5e5;border-radius:16px;background:#f7f7f8}
        .composer{width:100%;box-sizing:border-box;height:96px;border:1px solid #ddd;border-radius:12px;padding:12px;background:#fff}
      </style></head><body>
        <div class="split" data-testid="sidebar-split">
          <aside class="sidebar"><button data-testid="settings-button">Settings</button></aside>
          <main class="main">
            <div class="hero">
              <div class="greeting">Hey Song, what should we build today?</div>
            </div>
            <div class="dock">
              <div class="composer-shell">
                <div class="composer">
                  <div contenteditable="true"></div>
                  <button data-testid="model-selector-trigger"><span>Gemini 4 Neon</span></button>
                </div>
              </div>
            </div>
          </main>
        </div>
      </body></html>`,
    }),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("https://usage-hero.test/");
  await page.evaluate(`globalThis.__AGPA_TRANSLATIONS__=${locales};`);
  await page.evaluate(i18nScript);
  await page.evaluate(usageDashboardScript);

  const home = page.locator("[data-agpa-home-overview]");
  await expect(home).toBeVisible();
  const layout = await page.evaluate(() => {
    const hero = document.querySelector(".hero");
    const greeting = document.querySelector(".greeting");
    const card = document.querySelector("[data-agpa-home-overview]");
    const dock = document.querySelector(".dock");
    const heroR = hero.getBoundingClientRect();
    const gR = greeting.getBoundingClientRect();
    const cR = card.getBoundingClientRect();
    const dR = dock.getBoundingClientRect();
    return {
      insideHero: hero.contains(card),
      gapGreetingToCard: cR.top - gR.bottom,
      topMargin: gR.top - heroR.top,
      bottomMargin: dR.top - cR.bottom,
    };
  });
  expect(layout.insideHero).toBe(true);
  expect(layout.gapGreetingToCard).toBeGreaterThanOrEqual(16);
  expect(layout.gapGreetingToCard).toBeLessThanOrEqual(32);
  expect(Math.abs(layout.topMargin - layout.bottomMargin)).toBeLessThan(24);
});

test("home overview card centers with logo and greeting when spacers separate greeting from composer", async ({
  page,
}) => {
  await page.route("https://usage-stack.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><style>
        body{margin:0;background:#fff;color:#111;font:13px system-ui}
        .split{display:flex;height:900px}
        .sidebar{width:220px;border-right:1px solid #eee;padding:12px}
        .main{flex:1;display:flex;flex-direction:column;align-items:center;height:900px}
        .spacer{flex:1}
        .logo{width:56px;height:56px}
        .greeting{font-size:24px;font-weight:600;margin-top:12px}
        .dock{width:100%;padding:16px 24px;display:flex;justify-content:center;box-sizing:border-box}
        .composer-shell{width:640px;padding:8px;border:1px solid #e5e5e5;border-radius:16px;background:#f7f7f8}
        .composer{width:100%;box-sizing:border-box;height:96px;border:1px solid #ddd;border-radius:12px;padding:12px;background:#fff}
      </style></head><body>
        <div class="split" data-testid="sidebar-split">
          <aside class="sidebar"><button data-testid="settings-button">Settings</button></aside>
          <main class="main">
            <div class="spacer"></div>
            <svg class="logo" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>
            <h1 class="greeting">Hey Song, what should we build today?</h1>
            <div class="spacer"></div>
            <div class="dock">
              <div class="composer-shell">
                <div class="composer">
                  <div contenteditable="true"></div>
                  <button data-testid="model-selector-trigger"><span>Gemini 4 Neon</span></button>
                </div>
              </div>
            </div>
          </main>
        </div>
      </body></html>`,
    }),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("https://usage-stack.test/");
  await page.evaluate(`globalThis.__AGPA_TRANSLATIONS__=${locales};`);
  await page.evaluate(i18nScript);
  await page.evaluate(usageDashboardScript);

  const home = page.locator("[data-agpa-home-overview]");
  await expect(home).toBeVisible();
  const layout = await page.evaluate(() => {
    const main = document.querySelector(".main");
    const logo = document.querySelector(".logo");
    const greeting = document.querySelector(".greeting");
    const card = document.querySelector("[data-agpa-home-overview]");
    const dock = document.querySelector(".dock");
    const mR = main.getBoundingClientRect();
    const lR = logo.getBoundingClientRect();
    const gR = greeting.getBoundingClientRect();
    const cR = card.getBoundingClientRect();
    const dR = dock.getBoundingClientRect();
    return {
      gapGreetingToCard: cR.top - gR.bottom,
      topMargin: lR.top - mR.top,
      bottomMargin: dR.top - cR.bottom,
      horizDiff: Math.abs((cR.left + cR.right) / 2 - (mR.left + mR.right) / 2),
    };
  });
  expect(layout.gapGreetingToCard).toBeGreaterThanOrEqual(16);
  expect(layout.gapGreetingToCard).toBeLessThanOrEqual(40);
  expect(Math.abs(layout.topMargin - layout.bottomMargin)).toBeLessThan(24);
  expect(layout.horizDiff).toBeLessThan(2);
});

test("home overview card neutralizes bottom-aligned outer wrapper and tall flex logo wrapper", async ({
  page,
}) => {
  await page.route("https://usage-bottom-logo.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><style>
        body{margin:0;background:#fff;color:#111;font:13px system-ui}
        .split{display:flex;height:900px}
        .sidebar{width:220px;border-right:1px solid #eee;padding:12px}
        .main{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:900px}
        .inner{display:flex;flex-direction:column;align-items:center}
        .logo-wrap{flex:1;min-height:260px;display:flex;align-items:flex-end;justify-content:center}
        .logo{width:64px;height:64px}
        .greeting{font-size:24px;font-weight:600;margin-top:16px}
        .dock{width:100%;padding:16px 24px;display:flex;justify-content:center;box-sizing:border-box}
        .composer-shell{width:640px;padding:8px;border:1px solid #e5e5e5;border-radius:16px;background:#f7f7f8}
        .composer{width:100%;box-sizing:border-box;height:96px;border:1px solid #ddd;border-radius:12px;padding:12px;background:#fff}
      </style></head><body>
        <div class="split" data-testid="sidebar-split">
          <aside class="sidebar"><button data-testid="settings-button">Settings</button></aside>
          <main class="main">
            <div class="inner">
              <div class="logo-wrap">
                <svg class="logo" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>
              </div>
              <h1 class="greeting">欢迎回来，Song。从哪里继续？</h1>
              <div class="dock">
                <div class="composer-shell">
                  <div class="composer">
                    <div contenteditable="true"></div>
                    <button data-testid="model-selector-trigger"><span>Gemini 4 Neon</span></button>
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      </body></html>`,
    }),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("https://usage-bottom-logo.test/");
  await page.evaluate(`globalThis.__AGPA_TRANSLATIONS__=${locales};`);
  await page.evaluate(i18nScript);
  await page.evaluate(usageDashboardScript);

  const home = page.locator("[data-agpa-home-overview]");
  await expect(home).toBeVisible();
  const layout = await page.evaluate(() => {
    const main = document.querySelector(".main");
    const logo = document.querySelector(".logo");
    const card = document.querySelector("[data-agpa-home-overview]");
    const dock = document.querySelector(".dock");
    const mR = main.getBoundingClientRect();
    const lR = logo.getBoundingClientRect();
    const cR = card.getBoundingClientRect();
    const dR = dock.getBoundingClientRect();
    return {
      logoHeight: lR.height,
      topMargin: lR.top - mR.top,
      bottomMargin: dR.top - cR.bottom,
      horizDiff: Math.abs((cR.left + cR.right) / 2 - (mR.left + mR.right) / 2),
    };
  });
  expect(layout.logoHeight).toBeGreaterThanOrEqual(60);
  expect(Math.abs(layout.topMargin - layout.bottomMargin)).toBeLessThan(24);
  expect(layout.horizDiff).toBeLessThan(2);
});

test("home overview card auto-hides in short windows so composer stays visible and restores when taller", async ({
  page,
}) => {
  await page.route("https://usage-short.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><style>
        html,body{margin:0;height:100%;background:#fff;color:#111;font:13px system-ui}
        .split{display:flex;height:100vh}
        .sidebar{width:220px;border-right:1px solid #eee;padding:12px}
        .main{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100vh}
        .inner{display:flex;flex-direction:column;align-items:center}
        .greeting{font-size:24px;font-weight:600;margin:16px 0}
        .dock{width:100%;padding:12px 24px;display:flex;justify-content:center;box-sizing:border-box}
        .composer-shell{width:640px;padding:8px;border:1px solid #e5e5e5;border-radius:16px;background:#f7f7f8}
        .composer{width:100%;box-sizing:border-box;height:96px;border:1px solid #ddd;border-radius:12px;padding:12px;background:#fff}
      </style></head><body>
        <div class="split" data-testid="sidebar-split">
          <aside class="sidebar"><button data-testid="settings-button">Settings</button></aside>
          <main class="main">
            <div class="inner">
              <h1 class="greeting">Good to see you, Song. What's next?</h1>
              <div class="dock">
                <div class="composer-shell">
                  <div class="composer">
                    <div contenteditable="true"></div>
                    <button data-testid="model-selector-trigger"><span>Gemini 4 Neon</span></button>
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      </body></html>`,
    }),
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("https://usage-short.test/");
  await page.evaluate(`globalThis.__AGPA_TRANSLATIONS__=${locales};`);
  await page.evaluate(i18nScript);
  await page.evaluate(usageDashboardScript);

  const home = page.locator("[data-agpa-home-overview]");
  await expect(home).toBeVisible();

  // Shrink window to 440px height: overview hides, composer stays fully inside viewport
  await page.setViewportSize({ width: 1280, height: 440 });
  await expect(home).toHaveCount(0);
  const composerBox = await page.locator(".composer-shell").boundingBox();
  expect(composerBox.y).toBeGreaterThanOrEqual(0);
  expect(composerBox.y + composerBox.height).toBeLessThanOrEqual(440);

  // Restore window height to 800px: overview card reappears automatically
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(home).toBeVisible();
});

test("dashboard offsets below native titlebar, closes cleanly on X, and intercepts top-left Back button", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    window.__nativeBackClicks = 0;
    const bar = document.createElement("div");
    bar.style.cssText =
      "position:fixed;top:0;left:0;right:0;height:44px;display:flex;align-items:center;padding:0 12px;z-index:60";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.setAttribute("aria-label", "Go Back");
    backBtn.textContent = "←";
    backBtn.onclick = () => {
      window.__nativeBackClicks++;
    };
    const rightToolbar = document.createElement("div");
    rightToolbar.dataset.testid = "pane-titlebar-toolbar";
    rightToolbar.style.marginLeft = "auto";
    bar.append(backBtn, rightToolbar);
    document.body.prepend(bar);
    globalThis.__AGUsageDashboard.open();
  });

  const dash = page.locator("[data-agpa-usage-dashboard]");
  await expect(dash).toBeVisible();
  const topPx = await dash.evaluate((el) =>
    parseFloat(getComputedStyle(el).top),
  );
  expect(topPx).toBeGreaterThanOrEqual(40);

  // Clicking top-left Back closes the dashboard without firing native back handler
  await page.getByRole("button", { name: "Go Back" }).click();
  await expect(dash).toHaveCount(0);
  expect(await page.evaluate(() => window.__nativeBackClicks)).toBe(0);

  // Reopen and close via top-right X button
  await page.evaluate(() => globalThis.__AGUsageDashboard.open());
  await expect(dash).toBeVisible();
  await dash.getByRole("button", { name: "Close" }).click();
  await expect(dash).toHaveCount(0);
});

test("model health timeline automatically follows live available models including newly added Helium", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    globalThis.__AGModelUI.getAvailableModels = async () => [
      {
        displayName: "Gemini Neon",
        baseId: "gemini-4-neon",
        ids: ["gemini-4-neon-high", "gemini-4-neon-medium"],
        baseIds: ["gemini-4-neon"],
      },
      {
        displayName: "Gemini Helium",
        baseId: "gemini-helium",
        ids: ["gemini-helium-high", "gemini-helium-tiered-high"],
        baseIds: ["gemini-helium"],
      },
      {
        displayName: "Claude Opus 5.5",
        baseId: "claude-opus-5-5",
        ids: ["claude-opus-5-5-high"],
        baseIds: ["claude-opus-5-5"],
      },
    ];
    globalThis.__AGUsageDashboard.open();
  });

  const dash = page.locator("[data-agpa-usage-dashboard]");
  await expect(dash).toBeVisible();
  await expect(dash.locator(".agpa-health-row")).toHaveCount(0);
  await expect(
    dash.locator("[data-agpa-provider-status] .agpa-status-tl-row"),
  ).toHaveCount(3);
  const dynamicHealth = await page.evaluate(() =>
    globalThis.__AGUsageDashboard.buildDynamicModelHealth([
      { name: "gemini-4-neon-high", total: 15, ok: 14, errors: 1, recent: [] },
    ]),
  );
  expect(dynamicHealth.map((h) => [h.label, h.rate])).toEqual([
    ["Gemini Neon", 93],
    ["Gemini Helium", null],
    ["Claude Opus 5.5", null],
  ]);
});
