"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "../..");
const i18nCode = fs.readFileSync(path.join(root, "common/i18n.js"), "utf8");
const locales = JSON.parse(
  fs.readFileSync(path.join(root, "common/locales.json"), "utf8"),
);
const nativeI18nCode = fs.readFileSync(
  path.join(root, "common/native-i18n.js"),
  "utf8",
);
const nativeLocales = JSON.parse(
  fs.readFileSync(path.join(root, "common/native-locales.json"), "utf8"),
);
const rightPanelCode = fs.readFileSync(
  path.join(root, "common/right-panel-ui.js"),
  "utf8",
);

async function mountFixture(page, { lang = "zh", mode = "overview" } = {}) {
  await page.route("https://right-panel.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><style>
        html,body{margin:0;padding:0;height:100%;font:14px -apple-system,sans-serif;background:#fff;color:#111}
        .titlebar{height:44px;display:flex;align-items:center;justify-content:flex-end;padding:0 14px;border-bottom:1px solid #eee}
        .split{display:flex;height:calc(100vh - 44px);width:100%}
        [data-testid=autoscroll-viewport]{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;padding:24px 20px;box-sizing:border-box}
        .prose{width:100%;max-width:680px;line-height:1.6}
        [data-testid=composer]{width:100%;max-width:680px;margin-top:auto;padding:12px;border:1px solid #ddd;border-radius:14px;box-sizing:border-box}
        .overview-slot{width:260px;flex:0 0 260px;padding:16px 14px;box-sizing:border-box}
        .overview-card{border:1px solid #e5e7eb;border-radius:14px;background:#fff;padding:10px;display:flex;flex-direction:column;gap:4px}
        .overview-card button{display:flex;align-items:center;gap:8px;padding:7px 10px;border:0;background:transparent;cursor:pointer;text-align:left}
        .right-pane{width:460px;flex:0 0 460px;border-left:1px solid #eee;padding:18px;box-sizing:border-box;display:flex;flex-direction:column;gap:14px}
        .search-wrap{display:flex;align-items:center;border:1px solid #ddd;border-radius:999px;padding:6px 12px}
        .search-wrap input{border:0;outline:0;width:100%;background:transparent}
        .actions-list{display:flex;flex-direction:column;gap:4px}
        .actions-list button{display:flex;align-items:center;gap:8px;padding:8px 10px;border:0;background:transparent;cursor:pointer}
        .sec-block{display:flex;flex-direction:column;gap:6px}
      </style></head><body>
        <nav role="navigation"><button data-testid="agpa-usage-trigger" data-agpa-usage-ui="">Usage</button></nav>
        <section data-agpa-library="" hidden=""></section>
        <div class="titlebar" data-testid="pane-titlebar-toolbar"><button id="toggle-pane">Pane</button></div>
        <div class="split" data-testid="sidebar-split">
          <main data-testid="autoscroll-viewport">
            <div class="prose">Main conversation prose content.</div>
            <div data-testid="composer"><div contenteditable="true">Ask anything</div></div>
          </main>
          ${
            mode === "overview"
              ? `<div class="overview-slot" id="overview-slot">
                  <aside class="overview-card" aria-label="Overview" id="native-overview">
                    <div style="display:flex;justify-content:space-between;align-items:center"><span>Overview</span><button aria-haspopup="menu" aria-label="More"></button></div>
                    <button id="btn-review"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Review</span></button>
                    <button id="btn-files"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Files</span></button>
                    <button id="btn-terminal"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Terminal</span></button>
                    <button id="btn-plugins"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Plugins</span></button>
                    <div><span>Subagents</span><span>1</span></div>
                    <div><span>Background Tasks</span><span>50</span></div>
                  </aside>
                </div>`
              : `<div class="right-pane" id="native-launcher">
                  <div class="search-wrap" id="native-search"><input type="text" placeholder="Search or enter a URL" /></div>
                  <div class="actions-list" id="native-actions">
                    <button id="tile-review"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Review</span></button>
                    <button id="tile-open"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Open file</span></button>
                    <button id="tile-terminal"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Terminal</span></button>
                    <button id="tile-browser"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Browser</span></button>
                    <button id="tile-sideq"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Side Question</span></button>
                    <button id="tile-plugins"><svg viewBox="0 0 24 24"><path d="M4 6h16"/></svg><span>Plugins</span><svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg></button>
                  </div>
                  <div class="sec-block" id="sec-artifacts">
                    <div><span>Artifacts</span><span>1</span></div>
                    <div>Right Sidebar Redesign Demos</div>
                  </div>
                  <div class="sec-block" id="sec-subagents">
                    <div><span>Subagents</span><span>1</span></div>
                    <div data-testid="subagent-node">GitHub Actions Log Reader</div>
                  </div>
                  <div class="sec-block" id="sec-tasks">
                    <div><span>Background Tasks</span><span>50</span></div>
                    <div>Run release validation suite</div>
                    <button id="btn-see-all">See all</button>
                  </div>
                  <div id="proceeded-banner"><span>Proceeded with </span><a href="#">Pet System Research And Design</a></div>
                  <div role="menu" id="customize-menu">
                    <div>Customize Sections</div>
                    <div role="menuitem">Side Questions</div>
                    <div role="menuitem">Goals</div>
                    <div role="menuitem">Documents</div>
                    <div role="menuitem">Links</div>
                    <div role="menuitem">Modified Files</div>
                    <div role="menuitem">Uploads</div>
                    <div role="menuitem">Skills Used</div>
                  </div>
                </div>`
          }
        </div>
      </body></html>`,
    }),
  );
  await page.goto("https://right-panel.test/");
  await page.evaluate(
    ({ lang, locales, nativeLocales }) => {
      globalThis.__AGPA_LANGUAGE__ = lang;
      globalThis.__AGPA_TRANSLATIONS__ = locales;
      globalThis.__AGPA_NATIVE_TRANSLATIONS__ = nativeLocales;
      globalThis.__AGPA_RIGHT_PANEL_ENABLED__ = true;
    },
    { lang, locales, nativeLocales },
  );
  await page.evaluate(i18nCode);
  await page.evaluate(nativeI18nCode);
  await page.evaluate(rightPanelCode);
}

test("native Overview panel stays 100% untouched while retaining Chinese native-i18n localization", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mountFixture(page, { lang: "zh", mode: "overview" });

  await expect(page.locator("[data-agpa-right-rail]")).toHaveCount(0);
  const card = page.locator("#native-overview");
  await expect(card).toBeVisible();
  await expect(card).not.toHaveAttribute("data-agpa-overview-card");
  await expect(card).not.toHaveAttribute("data-agpa-overview-branch");

  // Native slot width and positioning remain completely unchanged
  const metrics = await page.evaluate(() => ({
    slotWidth: document.getElementById("overview-slot").getBoundingClientRect()
      .width,
    position: getComputedStyle(document.getElementById("native-overview"))
      .position,
  }));
  expect(metrics.slotWidth).toBe(260);
  expect(metrics.position).toBe("static");

  // Native i18n still localizes Overview, Subagents & Background Tasks cleanly
  await expect(card).toContainText("概览");
  await expect(card).toContainText("子智能体");
  await expect(card).toContainText("后台任务");
});

test("expanded right workspace transforms 6 native actions into a single-row horizontal frosted tile grid and localizes all sections", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mountFixture(page, { lang: "zh", mode: "expanded" });

  const launcher = page.locator("#native-launcher");
  const actions = page.locator("#native-actions");
  await expect(launcher).toHaveAttribute(
    "data-agpa-right-launcher",
    "enhanced",
  );
  await expect(actions).toHaveAttribute("data-agpa-rl-actions", "enhanced");
  await expect(actions).toHaveCSS("display", "grid");

  await expect(page.locator("#sec-artifacts")).toHaveAttribute(
    "data-agpa-rl-section",
    "enhanced",
  );
  await expect(page.locator("#sec-subagents")).toHaveAttribute(
    "data-agpa-rl-section",
    "enhanced",
  );
  await expect(page.locator("#sec-tasks")).toHaveAttribute(
    "data-agpa-rl-section",
    "enhanced",
  );

  await expect(page.locator("#native-search input")).toHaveAttribute(
    "placeholder",
    "搜索或输入URL",
  );
  await expect(page.locator("#sec-artifacts")).toContainText("产物");
  await expect(page.locator("#sec-artifacts")).toHaveCSS(
    "border-top-width",
    "0px",
  );
  await expect(page.locator("#sec-artifacts")).toHaveCSS("font-size", "13.5px");
  await expect(page.locator("#sec-subagents")).toContainText("子智能体");
  await expect(page.locator("#sec-tasks")).toContainText("后台任务");
  await expect(page.locator("#btn-see-all")).toHaveText("查看全部");
  await expect(page.locator("#proceeded-banner")).toContainText("已继续处理");
  await expect(page.locator("#customize-menu")).toContainText("自定义分区");
  await expect(page.locator("#customize-menu")).toContainText("目标");
  await expect(page.locator("#customize-menu")).toContainText("文档");
  await expect(page.locator("#customize-menu")).toContainText("链接");
  await expect(page.locator("#customize-menu")).toContainText("已修改的文件");
  await expect(page.locator("#customize-menu")).toContainText("已上传的文件");
  await expect(page.locator("#customize-menu")).toContainText("已用技能");
  await expect(page.locator("#native-search")).toHaveCSS(
    "border-radius",
    "9999px",
  );
  await expect(page.locator("#native-search input")).toHaveCSS(
    "text-align",
    "left",
  );
  await expect(page.locator("#native-search input")).toHaveCSS(
    "padding-left",
    "0px",
  );

  // Tile buttons use single-row horizontal layout (icon & label on the same row) with intact 4-side borders
  const tileBox = await page.locator("#tile-review").evaluate((el) => {
    const icon = el.querySelector("svg").getBoundingClientRect();
    const label = el.querySelector("span").getBoundingClientRect();
    return {
      h: el.getBoundingClientRect().height,
      dir: getComputedStyle(el).flexDirection,
      bt: getComputedStyle(el).borderTopWidth,
      bl: getComputedStyle(el).borderLeftWidth,
      rowDiff: Math.abs(
        icon.top + icon.height / 2 - (label.top + label.height / 2),
      ),
    };
  });
  expect(tileBox.dir).toBe("row");
  expect(tileBox.h).toBeGreaterThanOrEqual(38);
  expect(tileBox.bt).toBe("1px");
  expect(tileBox.bl).toBe("1px");
  expect(tileBox.rowDiff).toBeLessThanOrEqual(4);

  // Clicking a styled tile invokes the real native React handler
  await page.evaluate(() => {
    window.__terminalClicks = 0;
    document
      .getElementById("tile-terminal")
      .addEventListener("click", () => window.__terminalClicks++);
  });
  await page.locator("#tile-terminal").click();
  expect(await page.evaluate(() => window.__terminalClicks)).toBe(1);

  // Toggle off and destroy() remove all tags and styles cleanly
  await page.evaluate(() => window.__AGRightPanel.setEnabled(false));
  await expect(launcher).not.toHaveAttribute("data-agpa-right-launcher");
  await page.evaluate(() => window.__AGRightPanel.destroy());
  await expect(page.locator("#agpa-right-panel-styles")).toHaveCount(0);
});
