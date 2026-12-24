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
    window.__agpaAppSettingsCalls = [];
    window.__agpaAppSettings = (raw) => {
      const payload = JSON.parse(raw);
      window.__agpaAppSettingsCalls.push(payload);
      if (payload.action === "setGeminiSidebarLimit") {
        window.__AGPA_CUR_LIMIT__ = payload.value;
        queueMicrotask(() =>
          window.__AGAppSettings.onSaved(payload.requestId, true, null, {
            version: 2,
            platform: "darwin",
            taskbarIcon: "antigravity",
            startupView: "antigravity",
            autostart: false,
            geminiPrewarm: true,
            geminiSidebarLimit: payload.value,
            geminiRestyle: true,
            flowImage: { enabled: true, skillReady: true },
            nativeWorkarounds: true,
            nativeFunctionalWorkarounds: true,
            contextIndicatorOverride: true,
          }),
        );
      }
    };
  });
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/app-settings.js"),
      "utf8",
    ),
  );

  const contextRow = page.locator("[data-agpa-context-override-setting]");
  await expect(page.locator("[data-agpa-battery-power-setting]")).toHaveCount(
    0,
  );
  await expect(contextRow).toBeVisible();

  const metrics = await page.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement);
    const seasonalWrapper = document.querySelector(
      "[data-testid=seasonal-touches-setting-row]",
    );
    const seasonalInner = seasonalWrapper.querySelector(".native-inner-row");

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
      contextPad: {
        top: getComputedStyle(contextRowEl).paddingTop,
        right: getComputedStyle(contextRowEl).paddingRight,
        bottom: getComputedStyle(contextRowEl).paddingBottom,
        left: getComputedStyle(contextRowEl).paddingLeft,
        borderTopWidth: getComputedStyle(contextRowEl).borderTopWidth,
        inDivideY: contextRowEl.hasAttribute("data-agpa-in-divide-y"),
      },
      alignment: {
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

  expect(metrics.contextPad.top).toBe(metrics.nativePad.top);
  expect(metrics.contextPad.right).toBe(metrics.nativePad.right);
  expect(metrics.contextPad.bottom).toBe(metrics.nativePad.bottom);
  expect(metrics.contextPad.left).toBe(metrics.nativePad.left);
  expect(metrics.contextPad.inDivideY).toBe(true);
  expect(metrics.contextPad.borderTopWidth).toBe("0px");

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

test("Plugin settings tab groups updates, Gemini, extensions, and fixes while Startup stays slim and Home usage lives in Appearance", async ({
  page,
}) => {
  await page.route("https://native.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
<html>
<head>
<style>
  :root { --border: rgba(10, 10, 12, 0.12); --foreground: #0a0a0c; --muted-foreground: #71717a; --background: #ffffff; --primary: #2f71e3; }
  body { margin: 0; font-family: system-ui, sans-serif; }
  .shell { position: relative; display: flex; width: 900px; height: 640px; }
  .nav { width: 220px; padding: 12px; display: flex; flex-direction: column; gap: 4px; }
  .main { position: relative; flex: 1; }
  .flex.w-full.h-full.overflow-auto.min-h-0 { width: 100%; height: 100%; overflow: auto; }
  .p-6 { padding: 24px; }
</style>
</head>
<body>
  <div role="dialog" class="shell">
    <div class="nav">
      <div><button data-testid="settings-nav-item-App" class="nav-btn"><span>Application</span></button></div>
      <div><button data-testid="settings-nav-item-Appearance" class="nav-btn"><span>Appearance</span></button></div>
    </div>
    <div class="main">
      <div class="flex w-full h-full overflow-auto min-h-0">
        <div class="p-6" data-panel="app"><h2>Application</h2><div></div></div>
        <div class="p-6" data-panel="appearance">
          <h2>Appearance</h2>
          <div>
            <h3>Conversation layout</h3>
            <div class="divide-y">
              <div data-setting-id="context-quota">
                <div style="padding: 8px 12px; display: flex; justify-content: space-between;">
                  <span>Context and quota indicator</span>
                  <button type="button" role="switch" aria-checked="false"></button>
                </div>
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
    window.__agpaPluginUpdate = (raw) => {
      const payload = JSON.parse(raw);
      queueMicrotask(() =>
        window.__AGPluginUpdates.onResult(payload.requestId, true, {
          pluginEnabled: true,
          current: "1.28.7",
          automatic: true,
        }),
      );
    };
    window.__AGPA_APP_SETTINGS__ = {
      version: 2,
      platform: "darwin",
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      autostart: false,
      geminiPrewarm: true,
      geminiSidebarLimit: -1,
      geminiRestyle: true,
      flowImage: { enabled: true, skillReady: true },
      nativeWorkarounds: true,
      nativeFunctionalWorkarounds: true,
      contextIndicatorOverride: true,
    };
    const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
    window.__AGPA_APP_ICON_ASSETS__ = { antigravity: icon, gemini: icon };
    window.__agpaAppSettingsCalls = [];
    window.__agpaAppSettings = (raw) => {
      const payload = JSON.parse(raw);
      window.__agpaAppSettingsCalls.push(payload);
      if (payload.action === "setGeminiSidebarLimit") {
        window.__AGPA_CUR_LIMIT__ = payload.value;
        queueMicrotask(() =>
          window.__AGAppSettings.onSaved(payload.requestId, true, null, {
            version: 2,
            platform: "darwin",
            taskbarIcon: "antigravity",
            startupView: "antigravity",
            autostart: false,
            geminiPrewarm: true,
            geminiSidebarLimit: payload.value,
            geminiRestyle: true,
            flowImage: { enabled: true, skillReady: true },
            nativeWorkarounds: true,
            nativeFunctionalWorkarounds: true,
            contextIndicatorOverride: true,
          }),
        );
      }
    };
  });
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/settings-navigation.js"),
      "utf8",
    ),
  );
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/plugin-update-settings.js"),
      "utf8",
    ),
  );
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/app-settings.js"),
      "utf8",
    ),
  );

  // 1. Startup section in Application only contains the 2 genuine startup items
  const startup = page.locator("[data-panel=app] [data-agpa-startup-setting]");
  await expect(startup).toBeVisible();
  await expect(startup.locator(".agpa-native-row")).toHaveCount(2);
  await expect(startup.locator("[data-agpa-startup-view]")).toHaveCount(3);
  await expect(startup.locator("[data-agpa-autostart]")).toHaveCount(1);
  await expect(
    startup.locator(
      "[data-agpa-gemini-prewarm],[data-agpa-flow-image-enabled],[data-agpa-native-workarounds],[data-agpa-home-usage]",
    ),
  ).toHaveCount(0);

  // 2. Home usage overview toggle lives inside Appearance right after context override
  const appearance = page.locator("[data-panel=appearance]");
  await expect(
    appearance.locator("[data-agpa-home-usage-setting]"),
  ).toBeVisible();
  const homeAfterContext = await page.evaluate(() => {
    const ctx = document.querySelector("[data-agpa-context-override-setting]");
    const home = document.querySelector("[data-agpa-home-usage-setting]");
    return Boolean(ctx && home && ctx.nextElementSibling === home);
  });
  expect(homeAfterContext).toBe(true);

  // 3. Dedicated Plugin nav item opens Plugin page with all 5 grouped cards in order
  const pluginNav = page.locator("[data-agpa-plugin-nav=plugin]");
  await expect(pluginNav).toBeVisible();
  await pluginNav.click();
  const pluginPage = page.locator("[data-agpa-plugin-page=plugin]");
  await expect(pluginPage).toBeVisible();

  const cardOrder = await page.evaluate(() => {
    const inner = document.querySelector(
      "[data-agpa-plugin-page=plugin] .agpa-settings-page-inner",
    );
    return [...inner.children]
      .filter((el) => el.tagName === "SECTION")
      .map((el) =>
        [
          "data-agpa-plugin-updates",
          "data-agpa-gemini-settings",
          "data-agpa-battery-power-setting",
          "data-agpa-compatibility-settings",
        ].find((attr) => el.hasAttribute(attr)),
      );
  });
  expect(cardOrder).toEqual([
    "data-agpa-plugin-updates",
    "data-agpa-gemini-settings",
    "data-agpa-battery-power-setting",
    "data-agpa-compatibility-settings",
  ]);
  await expect(pluginPage.locator("[data-agpa-gemini-prewarm]")).toBeVisible();
  const fusionToggle = pluginPage.locator("[data-agpa-gemini-fusion-enabled]");
  await expect(fusionToggle).toBeChecked();
  await expect(
    pluginPage.locator("[data-agpa-gemini-sidebar-limit-row]"),
  ).toBeVisible();
  await expect(
    pluginPage.locator("[data-agpa-gemini-restyle-row]"),
  ).toBeVisible();
  await fusionToggle.click();
  await expect(fusionToggle).not.toBeChecked();
  await expect(
    pluginPage.locator("[data-agpa-gemini-sidebar-limit-row]"),
  ).toBeHidden();
  await expect(
    pluginPage.locator("[data-agpa-gemini-restyle-row]"),
  ).toBeHidden();
  await expect(pluginPage.locator("[data-agpa-gemini-prewarm]")).toBeVisible();
  await fusionToggle.click();
  await expect(fusionToggle).toBeChecked();
  await expect(
    pluginPage.locator("[data-agpa-gemini-sidebar-limit-row]"),
  ).toBeVisible();
  const limitCalls = await page.evaluate(() =>
    window.__agpaAppSettingsCalls
      .filter((c) => c.action === "setGeminiSidebarLimit")
      .map((c) => c.value),
  );
  expect(limitCalls).toEqual([0, -1]);
  await expect(
    pluginPage.locator("[data-agpa-battery-power-save]"),
  ).toBeVisible();
  await expect(
    pluginPage.locator("[data-agpa-native-workarounds]"),
  ).toBeVisible();
  await expect(
    pluginPage.locator("[data-agpa-native-functional-workarounds]"),
  ).toBeVisible();
  const fixDescs = pluginPage.locator(
    "[data-agpa-compatibility-settings] .agpa-app-icon-description-multiline",
  );
  await expect(fixDescs).toHaveCount(2);
  await expect(fixDescs.first()).toHaveCSS("white-space", "pre-line");
  await expect(fixDescs.first()).toContainText("1)");
  await expect(fixDescs.first()).toContainText("2)");
  await expect(fixDescs.first()).toContainText("3)");
  await expect(fixDescs.first()).toContainText("4)");
  await expect(fixDescs.first()).toContainText("sending a message");

  // 4. Google Flow now lives on its own dedicated sidebar page with modality toggles
  const flowNav = page.locator("[data-agpa-plugin-nav=flow]");
  await expect(flowNav).toBeVisible();
  await flowNav.click();
  const flowPage = page.locator("[data-agpa-plugin-page=flow]");
  await expect(flowPage).toBeVisible();
  await expect(
    flowPage.locator("[data-agpa-flow-image-enabled]"),
  ).toBeVisible();
});

test("plugin settings controls and standalone pages inherit native font stack and heading metrics across platforms", async ({
  page,
}) => {
  const i18nSource = fs.readFileSync(
    require.resolve("../../common/i18n.js"),
    "utf8",
  );
  const locales = JSON.parse(
    fs.readFileSync(require.resolve("../../common/locales.json"), "utf8"),
  );
  const appSettingsSource = fs.readFileSync(
    require.resolve("../../common/app-settings.js"),
    "utf8",
  );
  const settingsNavSource = fs.readFileSync(
    require.resolve("../../common/settings-navigation.js"),
    "utf8",
  );
  const pluginUpdatesSource = fs.readFileSync(
    require.resolve("../../common/plugin-update-settings.js"),
    "utf8",
  );

  await page.setContent(`<!doctype html>
    <html>
      <head>
        <style>
          body {
            margin: 0;
            font-family: "AgpaNativeMockFont", "Inter", sans-serif;
          }
          .shell { position: relative; display: flex; width: 900px; height: 640px; }
          .nav { width: 220px; padding: 12px; display: flex; flex-direction: column; gap: 4px; }
          .main { position: relative; flex: 1; }
          .flex.w-full.h-full.overflow-auto.min-h-0 { width: 100%; height: 100%; overflow: auto; }
          .p-6 { padding: 24px; }
          [role=dialog] h2 { font-size: 22px; font-weight: 500; line-height: 28px; }
          [role=dialog] h3 { font-size: 13px; font-weight: 600; line-height: 18px; }
          .agy-card { border-radius: 12px; }
          .native-row { padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; }
          .text-sm { font-size: 14px; font-weight: 500; line-height: 20px; }
          .text-xs.text-muted-foreground { font-size: 12px; line-height: 17px; }
          .native-ctrl { font-family: inherit; font-size: 13px; font-weight: 600; }
        </style>
      </head>
      <body>
        <div role="dialog" class="shell">
          <div class="nav">
            <div><button data-testid="settings-nav-item-App" class="bg-sidebar-secondary"><span>Application</span></button></div>
          </div>
          <div class="main">
            <div class="flex w-full h-full overflow-auto min-h-0">
              <div class="p-6" data-panel="app">
                <h2>Application</h2>
                <div>
                  <h3>General</h3>
                  <div class="agy-card">
                    <div class="native-row">
                      <div>
                        <span class="text-sm">Open links in</span>
                        <span class="text-xs text-muted-foreground">Choose default link target.</span>
                      </div>
                      <button type="button" class="native-ctrl">Built-in</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </body>
    </html>`);

  await page.evaluate(
    ({
      i18nSource,
      locales,
      settingsNavSource,
      pluginUpdatesSource,
      appSettingsSource,
    }) => {
      window.__AGPA_TRANSLATIONS__ = locales;
      window.__AGPA_LANGUAGE__ = "en";
      eval(i18nSource);
      window.__AGPA_APP_SETTINGS__ = {
        taskbarIcon: "antigravity",
        startupView: "antigravity",
        autostart: false,
        autostartSupported: true,
        desktopIconAvailable: true,
        language: "en",
        geminiPrewarm: true,
        geminiSidebarLimit: -1,
        geminiRestyle: true,
        flowImageEnabled: true,
        flowImageAvailable: true,
      };
      window.__AGPA_PATCH_STATUS__ = {
        version: "1.28.11",
        state: "compatible",
      };
      window.__AGPA_APP_ICON_ASSETS__ = {
        antigravity: "data:image/svg+xml,<svg/>",
        gemini: "data:image/svg+xml,<svg/>",
      };
      window.__agpaAppSettings = () => {};
      window.__agpaPluginUpdate = (raw) => {
        const req = JSON.parse(raw);
        setTimeout(() => {
          window.__AGPluginUpdates?.onResult(req.requestId, true, {
            installedVersion: "1.28.11",
            pluginEnabled: true,
            automatic: true,
            supported: true,
            available: false,
          });
        }, 0);
      };
      eval(settingsNavSource);
      eval(pluginUpdatesSource);
      eval(appSettingsSource);
      window.__AGSettingsNavigation?.open?.("plugin");
    },
    {
      i18nSource,
      locales,
      settingsNavSource,
      pluginUpdatesSource,
      appSettingsSource,
    },
  );

  await expect(page.locator("[data-agpa-plugin-page=plugin]")).toBeVisible();

  const typography = await page.evaluate(() => {
    const pluginPage = document.querySelector("[data-agpa-plugin-page=plugin]");
    const pageTitle = pluginPage.querySelector(".agpa-settings-page-title h2");
    const rowTitle = pluginPage.querySelector(".agpa-native-row-title");
    const rowDesc = pluginPage.querySelector(".agpa-app-icon-description");
    const selectEl = pluginPage.querySelector(".agpa-native-select");
    const updateBtn = pluginPage.querySelector(".agpa-pu-actions button");
    const startupBtn = document.querySelector(
      "[data-agpa-startup-view=antigravity]",
    );
    return {
      pageFont: getComputedStyle(pluginPage).fontFamily,
      pageTitleSize: getComputedStyle(pageTitle).fontSize,
      pageTitleWeight: getComputedStyle(pageTitle).fontWeight,
      rowTitleSize: getComputedStyle(rowTitle).fontSize,
      rowTitleWeight: getComputedStyle(rowTitle).fontWeight,
      rowDescSize: getComputedStyle(rowDesc).fontSize,
      selectFont: getComputedStyle(selectEl).fontFamily,
      selectSize: getComputedStyle(selectEl).fontSize,
      selectWeight: getComputedStyle(selectEl).fontWeight,
      updateBtnFont: getComputedStyle(updateBtn).fontFamily,
      updateBtnSize: getComputedStyle(updateBtn).fontSize,
      startupBtnFont: getComputedStyle(startupBtn).fontFamily,
    };
  });

  expect(typography.pageFont).toContain("AgpaNativeMockFont");
  expect(typography.selectFont).toContain("AgpaNativeMockFont");
  expect(typography.updateBtnFont).toContain("AgpaNativeMockFont");
  expect(typography.startupBtnFont).toContain("AgpaNativeMockFont");
  expect(typography.pageTitleSize).toBe("22px");
  expect(typography.pageTitleWeight).toBe("500");
  expect(typography.rowTitleSize).toBe("14px");
  expect(typography.rowTitleWeight).toBe("500");
  expect(typography.rowDescSize).toBe("12px");
  expect(typography.selectSize).toBe("13px");
  expect(typography.selectWeight).toBe("600");
  expect(typography.updateBtnSize).toBe("13px");
  const pluginPage = page.locator("[data-agpa-plugin-page=plugin]");
  await expect(pluginPage.locator("[data-agpa-experimental-badge]")).toHaveText(
    "Experimental",
  );
  await expect(
    pluginPage.locator("[data-agpa-gemini-fusion-note]"),
  ).toContainText("Gemini web updates frequently");
});

test("desktop pet appearance and power mode use icon dropdown selects instead of horizontal radiogroups", async ({
  page,
}) => {
  const i18nSource = fs.readFileSync(
    path.join(__dirname, "../../common/i18n.js"),
    "utf8",
  );
  const locales = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../common/locales.json"), "utf8"),
  );
  const settingsNavSource = fs.readFileSync(
    path.join(__dirname, "../../common/settings-navigation.js"),
    "utf8",
  );
  const appSettingsSource = fs.readFileSync(
    path.join(__dirname, "../../common/app-settings.js"),
    "utf8",
  );

  await page.route("https://native.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
    <html>
      <head>
        <style>
          .shell { position: relative; display: flex; width: 900px; height: 640px; }
          .nav { width: 220px; padding: 12px; display: flex; flex-direction: column; gap: 4px; }
          .main { position: relative; flex: 1; }
          .flex.w-full.h-full.overflow-auto.min-h-0 { width: 100%; height: 100%; overflow: auto; }
          .p-6 { padding: 24px; }
        </style>
      </head>
      <body>
        <div role="dialog" class="shell">
          <div class="nav">
            <div><button data-testid="settings-nav-item-App" class="bg-sidebar-secondary"><span>Application</span></button></div>
          </div>
          <div class="main">
            <div class="flex w-full h-full overflow-auto min-h-0">
              <div class="p-6">
                <h2>Application</h2>
                <div class="agy-card"></div>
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
    ({ i18nSource, locales, settingsNavSource, appSettingsSource }) => {
      window.__AGPA_TRANSLATIONS__ = locales;
      window.__AGPA_LANGUAGE__ = "zh";
      eval(i18nSource);
      let currentState = {
        taskbarIcon: "antigravity",
        startupView: "antigravity",
        autostart: false,
        autostartSupported: true,
        desktopIconAvailable: true,
        language: "zh",
        desktopPet: { enabled: true, pet: "prism", powerMode: "auto" },
        desktopPetStatus: {
          supported: true,
          installed: true,
          running: true,
          mode: "2d",
        },
      };
      window.__AGPA_APP_SETTINGS__ = structuredClone(currentState);
      window.__AGPA_PATCH_STATUS__ = {
        version: "1.28.14",
        state: "compatible",
      };
      window.__AGPA_APP_ICON_ASSETS__ = {
        antigravity: "data:image/svg+xml,<svg/>",
        gemini: "data:image/svg+xml,<svg/>",
      };
      window.__petActions = [];
      window.__agpaAppSettings = (raw) => {
        const req = JSON.parse(raw);
        if (req.action.startsWith("setDesktopPet")) {
          window.__petActions.push({ action: req.action, value: req.value });
        }
        const next = structuredClone(currentState);
        if (req.action === "setDesktopPetStyle")
          next.desktopPet.pet = req.value;
        if (req.action === "setDesktopPetPowerMode")
          next.desktopPet.powerMode = req.value;
        currentState = next;
        setTimeout(() => {
          window.__AGAppSettings?.onSaved(req.requestId, true, "", next);
        }, 0);
      };
      eval(settingsNavSource);
      eval(appSettingsSource);
      window.__AGSettingsNavigation?.open?.("pet");
    },
    { i18nSource, locales, settingsNavSource, appSettingsSource },
  );

  const petPage = page.locator("[data-agpa-plugin-page=pet]");
  await expect(petPage).toBeVisible();
  await expect(petPage.locator("[role=radiogroup]")).toHaveCount(0);

  const styleTrigger = petPage.locator("[data-agpa-pet-style-select]");
  const powerTrigger = petPage.locator("[data-agpa-pet-power-select]");
  await expect(styleTrigger).toHaveAttribute("role", "combobox");
  await expect(styleTrigger).toHaveAttribute("data-value", "prism");
  await expect(styleTrigger).toContainText("反重力拱");
  await expect(powerTrigger).toHaveAttribute("role", "combobox");
  await expect(powerTrigger).toHaveAttribute("data-value", "auto");
  await expect(powerTrigger).toContainText("跟随系统");

  // Verify no duplicate SVG defs IDs across trigger and listbox options
  const duplicateIds = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("svg [id]")].map((el) => el.id);
    return ids.length - new Set(ids).size;
  });
  expect(duplicateIds).toBe(0);

  // Open pet character dropdown and verify visible option order (Dev Mode off hides experimental 2D pets)
  await styleTrigger.click();
  await expect(styleTrigger).toHaveAttribute("aria-expanded", "true");
  const styleOrder = await petPage
    .locator("[role=option][data-agpa-pet-style]:not([hidden])")
    .evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-agpa-pet-style")),
    );
  expect(styleOrder).toEqual(["prism", "gemini", "ferro", "mobius"]);
  const geminiOption = petPage.locator(
    '[role=option][data-agpa-pet-style="gemini"]',
  );
  await expect(geminiOption).toBeVisible();
  await geminiOption.click();
  await expect(styleTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(styleTrigger).toHaveAttribute("data-value", "gemini");
  await expect(styleTrigger).toContainText("双子星芒");

  // Wait for first save round-trip to complete, then use keyboard navigation on power mode dropdown
  await expect(powerTrigger).toBeEnabled();
  await powerTrigger.focus();
  await page.keyboard.press("ArrowDown");
  await expect(powerTrigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(powerTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(powerTrigger).toHaveAttribute("data-value", "ac");
  await expect(powerTrigger).toContainText("外接3D");

  const actions = await page.evaluate(() => window.__petActions);
  expect(actions).toEqual([
    { action: "setDesktopPetStyle", value: "gemini" },
    { action: "setDesktopPetPowerMode", value: "ac" },
  ]);
});
