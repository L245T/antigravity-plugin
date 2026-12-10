"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

test("mixed setting rows inherit inner native row padding, avoid double dividers, and keep switch thumbs symmetrical", async ({
  page,
}) => {
  await page.route("https://native.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
<html>
<head>
<style>
  :root {
    --spacing: 0.21875rem;
    --border: rgba(10, 10, 12, 0.12);
    --foreground: #0a0a0c;
    --muted-foreground: #71717a;
    --card: #ffffff;
    --background: #ffffff;
    --primary: #2f71e3;
    --nux-radius-lg: 16px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-size: 14px; font-family: system-ui, sans-serif; }
  .p-6 { padding: 24px; width: 640px; }
  h3 { margin: 0; font-size: 14px; font-weight: 500; }
  .agy-card {
    border: 1px solid var(--border);
    border-radius: var(--nux-radius-lg);
    background: transparent;
    overflow: hidden;
  }
  .divide-y > :not(:last-child) {
    border-bottom: 1px solid var(--border);
  }
  .native-inner-row {
    padding: 7px 10.5px;
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 14px;
  }
  .native-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
  .text-sm { font-size: 12.25px; }
  .text-muted-foreground { color: var(--muted-foreground); }
  .native-switch {
    position: relative;
    display: inline-flex;
    align-items: center;
    width: 38.5px;
    height: 21px;
    border: 0;
    border-radius: 9999px;
    padding: 0;
    background: rgb(47, 113, 227);
  }
  .native-switch[aria-checked="false"] {
    background: rgb(212, 212, 216);
  }
  .native-switch > span {
    display: block;
    width: 14px;
    height: 14px;
    border-radius: 9999px;
    background: #ffffff;
  }
</style>
</head>
<body>
  <button data-testid="settings-nav-item-Appearance">Appearance</button>
  <div role="dialog">
    <div class="p-6">
      <h2>Appearance</h2>
      <div>
        <h3>Appearance</h3>
        <div class="agy-card divide-y">
          <div data-setting-id="font-size">
            <div class="native-inner-row">
              <div class="native-copy">
                <span>Font size</span>
              </div>
              <button type="button">14px</button>
            </div>
          </div>
          <div data-testid="seasonal-touches-setting-row">
            <div class="native-inner-row">
              <div class="native-copy">
                <span class="native-label-seasonal">Seasonal touches</span>
                <span class="text-sm text-muted-foreground">Festive accents from Dec 1 to Jan 1.</span>
              </div>
              <div class="shrink-0">
                <button type="button" role="switch" aria-checked="true" class="native-switch">
                  <span style="transform: translateX(24px)"></span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div>
        <h3>Conversation layout</h3>
        <div class="agy-card divide-y">
          <div data-setting-id="conversation-width">
            <div class="native-inner-row">
              <div class="native-copy">
                <span>Conversation width</span>
                <span class="text-sm text-muted-foreground">Set max width of chat panel.</span>
              </div>
              <button type="button">Default</button>
            </div>
          </div>
          <div data-setting-id="context-quota">
            <div class="native-inner-row">
              <div class="native-copy">
                <span class="native-label-context">Context and quota indicator</span>
                <span class="text-sm text-muted-foreground">Show context usage next to Send.</span>
              </div>
              <div class="shrink-0">
                <button type="button" role="switch" aria-checked="false" class="native-switch">
                  <span style="transform: translateX(4px)"></span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`,
    }),
  );
  await page.goto("https://native.test/");
  await page.evaluate(
    (catalogs) => {
      window.__AGPA_TRANSLATIONS__ = catalogs;
    },
    JSON.parse(
      fs.readFileSync(path.join(__dirname, "../../common/locales.json")),
    ),
  );
  await page.evaluate(
    fs.readFileSync(path.join(__dirname, "../../common/i18n.js"), "utf8"),
  );
  await page.evaluate(() => {
    window.__AGPA_APP_SETTINGS__ = {
      version: 2,
      platform: "darwin",
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      batteryPowerSave: true,
      contextIndicatorOverride: true,
    };
    const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
    window.__AGPA_APP_ICON_ASSETS__ = { antigravity: icon, gemini: icon };
    window.__agpaAppSettings = () => {};
  });
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/app-settings.js"),
      "utf8",
    ),
  );

  const batteryRow = page.locator("[data-agpa-battery-power-setting]");
  const contextRow = page.locator("[data-agpa-context-override-setting]");
  await expect(batteryRow).toBeVisible();
  await expect(contextRow).toBeVisible();

  const metrics = await page.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement);
    const seasonalWrapper = document.querySelector(
      "[data-testid=seasonal-touches-setting-row]",
    );
    const seasonalInner = seasonalWrapper.querySelector(".native-inner-row");
    const seasonalLabel = seasonalWrapper.querySelector(
      ".native-label-seasonal",
    );
    const seasonalSwitch = seasonalWrapper.querySelector("[role=switch]");
    const batteryRowEl = document.querySelector(
      "[data-agpa-battery-power-setting]",
    );
    const batteryTitle = batteryRowEl.querySelector(".agpa-native-row-title");
    const batteryInput = batteryRowEl.querySelector("input");

    const contextWrapper = document.querySelector(
      "[data-setting-id=context-quota]",
    );
    const contextLabel = contextWrapper.querySelector(".native-label-context");
    const contextSwitch = contextWrapper.querySelector("[role=switch]");
    const contextRowEl = document.querySelector(
      "[data-agpa-context-override-setting]",
    );
    const contextTitle = contextRowEl.querySelector(".agpa-native-row-title");
    const contextInput = contextRowEl.querySelector("input");

    const langSection = document.querySelector("[data-agpa-language-setting]");
    const langHeading = langSection.querySelector("h3");
    const langCard = langSection.querySelector(".agpa-native-card");
    const langRow = langSection.querySelector(".agpa-native-row");

    return {
      wrapperPadLeft: getComputedStyle(seasonalWrapper).paddingLeft,
      nativePad: {
        top: getComputedStyle(seasonalInner).paddingTop,
        right: getComputedStyle(seasonalInner).paddingRight,
        bottom: getComputedStyle(seasonalInner).paddingBottom,
        left: getComputedStyle(seasonalInner).paddingLeft,
      },
      batteryPad: {
        top: getComputedStyle(batteryRowEl).paddingTop,
        right: getComputedStyle(batteryRowEl).paddingRight,
        bottom: getComputedStyle(batteryRowEl).paddingBottom,
        left: getComputedStyle(batteryRowEl).paddingLeft,
        borderTopWidth: getComputedStyle(batteryRowEl).borderTopWidth,
        inDivideY: batteryRowEl.hasAttribute("data-agpa-in-divide-y"),
      },
      contextPad: {
        top: getComputedStyle(contextRowEl).paddingTop,
        right: getComputedStyle(contextRowEl).paddingRight,
        bottom: getComputedStyle(contextRowEl).paddingBottom,
        left: getComputedStyle(contextRowEl).paddingLeft,
        borderTopWidth: getComputedStyle(contextRowEl).borderTopWidth,
        inDivideY: contextRowEl.hasAttribute("data-agpa-in-divide-y"),
      },
      alignment: {
        batteryLeftDelta: Math.abs(
          batteryTitle.getBoundingClientRect().left -
            seasonalLabel.getBoundingClientRect().left,
        ),
        batteryRightDelta: Math.abs(
          batteryInput.getBoundingClientRect().right -
            seasonalSwitch.getBoundingClientRect().right,
        ),
        contextLeftDelta: Math.abs(
          contextTitle.getBoundingClientRect().left -
            contextLabel.getBoundingClientRect().left,
        ),
        contextRightDelta: Math.abs(
          contextInput.getBoundingClientRect().right -
            contextSwitch.getBoundingClientRect().right,
        ),
      },
      themeVars: {
        switchW: rootStyle.getPropertyValue("--agpa-switch-w").trim(),
        switchH: rootStyle.getPropertyValue("--agpa-switch-h").trim(),
        switchThumb: rootStyle.getPropertyValue("--agpa-switch-thumb").trim(),
        switchOffX: rootStyle.getPropertyValue("--agpa-switch-off-x").trim(),
        switchOnX: rootStyle.getPropertyValue("--agpa-switch-on-x").trim(),
        cardRadius: rootStyle.getPropertyValue("--agpa-card-radius").trim(),
        sectionSize: rootStyle
          .getPropertyValue("--agpa-section-title-size")
          .trim(),
        sectionWeight: rootStyle
          .getPropertyValue("--agpa-section-title-weight")
          .trim(),
      },
      standalone: {
        headingFontSize: getComputedStyle(langHeading).fontSize,
        headingFontWeight: getComputedStyle(langHeading).fontWeight,
        cardRadius: getComputedStyle(langCard).borderTopLeftRadius,
        rowPadLeft: getComputedStyle(langRow).paddingLeft,
        rowPadTop: getComputedStyle(langRow).paddingTop,
      },
    };
  });

  expect(metrics.wrapperPadLeft).toBe("0px");
  expect(metrics.batteryPad.top).toBe(metrics.nativePad.top);
  expect(metrics.batteryPad.right).toBe(metrics.nativePad.right);
  expect(metrics.batteryPad.bottom).toBe(metrics.nativePad.bottom);
  expect(metrics.batteryPad.left).toBe(metrics.nativePad.left);
  expect(metrics.batteryPad.inDivideY).toBe(true);
  expect(metrics.batteryPad.borderTopWidth).toBe("0px");

  expect(metrics.contextPad.top).toBe(metrics.nativePad.top);
  expect(metrics.contextPad.right).toBe(metrics.nativePad.right);
  expect(metrics.contextPad.bottom).toBe(metrics.nativePad.bottom);
  expect(metrics.contextPad.left).toBe(metrics.nativePad.left);
  expect(metrics.contextPad.inDivideY).toBe(true);
  expect(metrics.contextPad.borderTopWidth).toBe("0px");

  expect(metrics.alignment.batteryLeftDelta).toBeLessThanOrEqual(1);
  expect(metrics.alignment.batteryRightDelta).toBeLessThanOrEqual(1);
  expect(metrics.alignment.contextLeftDelta).toBeLessThanOrEqual(1);
  expect(metrics.alignment.contextRightDelta).toBeLessThanOrEqual(1);

  expect(metrics.themeVars.switchW).toBe("38.5px");
  expect(metrics.themeVars.switchH).toBe("21px");
  expect(metrics.themeVars.switchThumb).toBe("14px");
  expect(metrics.themeVars.switchOffX).toBe("3.5px");
  expect(metrics.themeVars.switchOnX).toBe("21px");
  expect(metrics.themeVars.cardRadius).toBe("16px");
  expect(metrics.themeVars.sectionSize).toBe("14px");
  expect(metrics.themeVars.sectionWeight).toBe("500");

  expect(metrics.standalone.headingFontSize).toBe("14px");
  expect(metrics.standalone.headingFontWeight).toBe("500");
  expect(metrics.standalone.cardRadius).toBe("16px");
  expect(metrics.standalone.rowPadLeft).toBe(metrics.nativePad.left);
  expect(metrics.standalone.rowPadTop).toBe(metrics.nativePad.top);

  // Re-injecting the same app-settings version (daemon hot-reload / restart) must re-report languageResolved
  const appSettingsSource = fs.readFileSync(
    path.join(__dirname, "../../common/app-settings.js"),
    "utf8",
  );
  const reReported = await page.evaluate((appSettingsSrc) => {
    document.documentElement.setAttribute("lang", "zh-CN");
    globalThis.__AGPAI18n?.setPreference?.("system");
    const events = [];
    globalThis.__agpaAppSettings = (payload) =>
      events.push(JSON.parse(payload));
    globalThis.__AGPA_APP_SETTINGS__ = {
      version: 2,
      language: "system",
      syncPlanningLanguage: true,
      syncTitleLanguage: false,
    };
    eval(appSettingsSrc);
    return events.filter((e) => e.action === "languageResolved");
  }, appSettingsSource);
  expect(reReported.length).toBe(1);
  expect(reReported[0].value).toBe("zh");
});
