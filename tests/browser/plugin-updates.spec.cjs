"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs"),
  path = require("node:path");
test("DOM changes during plugin disable keep the correct operation state", async ({
  page,
}) => {
  await page.route("https://native.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<button data-testid="settings-nav-item-App">Application</button><div role="dialog"><div class="p-6"><h2>Application</h2></div></div>',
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
      if (payload.action === "enabled") window.pendingDisable = payload;
      else if (payload.action === "reload") {
        window.reloadCalls = (window.reloadCalls || 0) + 1;
        queueMicrotask(() =>
          window.__AGPluginUpdates.onResult(payload.requestId, true, {
            pluginEnabled: true,
            current: "fixture",
            automatic: false,
            reloaded: true,
          }),
        );
      } else
        queueMicrotask(() =>
          window.__AGPluginUpdates.onResult(payload.requestId, true, {
            pluginEnabled: true,
            current: "fixture",
            automatic: false,
          }),
        );
    };
  });
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/plugin-update-settings.js"),
      "utf8",
    ),
  );
  await page.evaluate(() => {
    window.__AGPA_APP_SETTINGS__ = {
      version: 2,
      platform: "linux",
      taskbarIcon: "antigravity",
      startupView: "antigravity",
    };
    const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
    window.__AGPA_APP_ICON_ASSETS__ = { antigravity: icon, gemini: icon };
    window.__agpaAppSettings = (raw) => {
      const payload = JSON.parse(raw);
      if (payload.action === "setStartupView")
        queueMicrotask(() =>
          window.__AGAppSettings.onSaved(payload.requestId, true, null, {
            platform: "linux",
            taskbarIcon: "antigravity",
            startupView: payload.value,
          }),
        );
    };
  });
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/app-settings.js"),
      "utf8",
    ),
  );
  await expect(
    page.getByText("Plugin customizations", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator(
      "[data-agpa-patch-setting],[data-pu-diagnostics],.agpa-pu-details",
    ),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Hot reload", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Check Plugin Updates", exact: true }),
  ).toBeVisible();
  const reloadBeforeCheck = await page.evaluate(() => {
    const r = document.querySelector("[data-pu-reload]");
    const c = document.querySelector("[data-pu-check]");
    return Boolean(r && c && r.nextElementSibling === c);
  });
  expect(reloadBeforeCheck).toBe(true);
  await page.locator("[data-pu-reload]").click();
  expect(await page.evaluate(() => window.reloadCalls)).toBe(1);
  await expect(page.locator("[data-pu-summary]")).toHaveText(
    "Hot reloading plugin…",
  );
  await page.locator('[data-agpa-startup-view="gemini"]').click();
  await expect(
    page.locator('[data-agpa-startup-view="gemini"]'),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page.locator("[data-agpa-startup-setting] [role=status]"),
  ).toHaveText("Saved for the next window.");
  await page.locator("[data-pu-enabled]").click();
  await page.locator("[data-pu-disable-confirm]").click();
  await expect(page.locator("[data-pu-summary]")).toHaveText("Applying…");
  await page.evaluate(() =>
    document.body.append(document.createElement("aside")),
  );
  await expect(page.locator("[data-pu-check] .agpa-pu-spin")).toHaveCount(0);
  await expect(page.locator("[data-pu-summary]")).toHaveText("Applying…");
  await page.evaluate(() =>
    window.__AGPluginUpdates.onResult(window.pendingDisable.requestId, true, {
      pluginEnabled: false,
    }),
  );
  await expect(page.locator("[data-pu-enabled]")).not.toBeChecked();
  await expect(page.locator("[data-pu-enabled]")).toBeEnabled();
});

test("plugin install and native Restart to Update show platform-specific confirmation dialogs before proceeding", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.route("https://native.test/", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body:
        "<style>*,::before,::after{margin:0;padding:0;box-sizing:border-box}</style>" +
        '<div data-testid="title-menu-bar"><div><button data-testid="title-menu-bar-item">Antigravity</button>' +
        '<div><div><button data-testid="title-menu-bar-option" id="native-restart-btn"><span>Restart to Update</span></button></div></div></div></div>' +
        '<button data-testid="settings-nav-item-App">Application</button><div role="dialog"><div class="p-6"><h2>Application</h2></div></div>',
    }),
  );
  await page.goto("https://native.test/");
  await page.evaluate(
    (catalogs) => {
      window.__AGPA_LANGUAGE__ = "zh";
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
    window.installCalls = 0;
    window.nativeRestartClicks = 0;
    window.mockPlatform = "darwin";
    window.noticeAck = false;
    document
      .getElementById("native-restart-btn")
      .addEventListener("click", () => {
        window.nativeRestartClicks++;
      });
    window.__agpaPluginUpdate = (raw) => {
      const payload = JSON.parse(raw);
      if (payload.action === "install") {
        window.installCalls++;
        window.noticeAck = true;
      }
      queueMicrotask(() =>
        window.__AGPluginUpdates.onResult(payload.requestId, true, {
          pluginEnabled: true,
          current: "1.28.10",
          latest: "1.28.11",
          available: true,
          automatic: true,
          platform: window.mockPlatform,
          crossVersionNoticeAck: window.noticeAck,
        }),
      );
    };
  });
  await page.evaluate(
    fs.readFileSync(
      path.join(__dirname, "../../common/plugin-update-settings.js"),
      "utf8",
    ),
  );

  // 1. Clicking Install update opens the confirmation dialog centered independently on document.body
  const installBtn = page.locator("[data-pu-install]");
  await expect(installBtn).toBeVisible();
  await installBtn.click();
  const installDialog = page.locator("[data-pu-install-dialog]");
  await expect(installDialog).toBeVisible();
  await expect(installDialog).toContainText("Cmd+Q");
  await expect(installDialog).toContainText("Antigravity (Customized)");
  expect(await page.evaluate(() => window.installCalls)).toBe(0);

  const installGeometry = await installDialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      parentTag: el.parentElement?.tagName,
      occluder: el.getAttribute("data-browser-occluder"),
      top: r.top,
      centerXDiff: Math.abs(r.left + r.width / 2 - window.innerWidth / 2),
      centerYDiff: Math.abs(r.top + r.height / 2 - window.innerHeight / 2),
    };
  });
  expect(installGeometry.parentTag).toBe("BODY");
  expect(installGeometry.occluder).toBe("true");
  expect(installGeometry.top).toBeGreaterThan(60);
  expect(installGeometry.centerXDiff).toBeLessThanOrEqual(2);
  expect(installGeometry.centerYDiff).toBeLessThanOrEqual(2);

  // Cancel keeps install untouched
  await installDialog.getByRole("button", { name: "取消" }).click();
  await expect(installDialog).toBeHidden();
  expect(await page.evaluate(() => window.installCalls)).toBe(0);

  // Switch platform to Windows -> dialog copy switches to Windows guidance, then Confirm proceeds immediately
  await page.evaluate(() => {
    window.mockPlatform = "win32";
  });
  await page.locator("[data-pu-check]").click();
  await installBtn.click();
  await expect(installDialog).toBeVisible();
  await expect(installDialog).toContainText("开始菜单或桌面");
  await expect(installDialog).toContainText("Antigravity (customized)");
  await page.locator("[data-pu-install-confirm]").click();
  await expect(installDialog).toBeHidden();
  expect(await page.evaluate(() => window.installCalls)).toBe(1);

  // Subsequent Install clicks skip the already-acknowledged cross-version dialog (no repeat nag)
  await installBtn.click();
  await expect(installDialog).toBeHidden();
  expect(await page.evaluate(() => window.installCalls)).toBe(2);

  // 2. Clicking native Restart to Update intercepts first with a centered dialog, then proceeds on Confirm
  const nativeBtn = page.locator("#native-restart-btn");
  await expect(nativeBtn).toHaveText("重启Antigravity以更新");
  await nativeBtn.click();
  const appDialog = page.locator("[data-pu-app-update-dialog]");
  await expect(appDialog).toBeVisible();
  await expect(appDialog).toContainText("Antigravity (customized)");
  const appGeometry = await appDialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      parentTag: el.parentElement?.tagName,
      top: r.top,
      centerXDiff: Math.abs(r.left + r.width / 2 - window.innerWidth / 2),
      centerYDiff: Math.abs(r.top + r.height / 2 - window.innerHeight / 2),
    };
  });
  expect(appGeometry.parentTag).toBe("BODY");
  expect(appGeometry.top).toBeGreaterThan(60);
  expect(appGeometry.centerXDiff).toBeLessThanOrEqual(2);
  expect(appGeometry.centerYDiff).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => window.nativeRestartClicks)).toBe(0);
  await page.locator("[data-pu-app-update-confirm]").click();
  await expect(appDialog).toBeHidden();
  expect(await page.evaluate(() => window.nativeRestartClicks)).toBe(1);
});
