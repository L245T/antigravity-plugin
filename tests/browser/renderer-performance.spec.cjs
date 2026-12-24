"use strict";
const { test, expect } = require("@playwright/test");
const { Client } = require("../../common/daemon.cjs");
const versions = require("../../common/versions.cjs");

test("one steady-state probe, selective repairs, and no global queries for streamed spans", async ({
  page,
}) => {
  const origin = "http://127.0.0.1:8888";
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(origin + "/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body:
        '<button data-testid="settings-button">Settings</button><button data-testid="sidebar-toggle" aria-expanded="true"></button><div data-testid="pane-titlebar-toolbar"></div><button data-testid="automations-button"><span>A</span></button><main>' +
        "<section><p>Text</p><pre>code</pre></section>".repeat(500) +
        "</main>",
    }),
  );
  await page.goto(origin + "/");
  await page.evaluate(() => {
    window.electronNative = Object.freeze({
      executeJavaScriptInIsolatedWorld() {},
    });
  });
  const client = new Client(
    { webSocketDebuggerUrl: "ws://127.0.0.1:8888/mock" },
    "test",
  );
  const session = await page.context().newCDPSession(page);
  let calls = 0;
  client.call = (method, params) => {
    calls++;
    return session.send(method, params);
  };
  await client.ensure();
  await client.ensure();
  calls = 0;
  await client.ensure();
  expect(calls).toBe(1);

  const queries = await page.evaluate(async () => {
    const transcript = document.querySelector("main");
    const selectors = [];
    const originals = {};
    for (const name of ["querySelector", "querySelectorAll"]) {
      originals[name] = document[name];
      document[name] = function (selector) {
        selectors.push(selector);
        return originals[name].call(this, selector);
      };
    }
    try {
      for (let i = 0; i < 100; i++) {
        const span = document.createElement("span");
        span.textContent = "chunk";
        transcript.append(span);
        await Promise.resolve();
        await Promise.resolve();
      }
      await Promise.resolve();
      return selectors;
    } finally {
      for (const name of Object.keys(originals)) delete document[name];
    }
  });
  expect(queries).toEqual([]);

  await page.evaluate(() => {
    document.querySelector("[data-testid=pane-titlebar-toolbar]").outerHTML =
      '<div><div data-testid="pane-titlebar-toolbar"></div></div>';
    document.querySelector("[data-testid=agpa-library-button]").remove();
    window.__AGGeminiOrigin.destroy();
    document.getElementById("agpa-window-chrome-styles").remove();
  });
  await expect(
    page.locator("[data-testid=pane-titlebar-toolbar] [data-agpa-open-gemini]"),
  ).toHaveCount(1);
  await expect(page.locator("[data-testid=agpa-library-button]")).toHaveCount(
    1,
  );
  await client.ensure();
  expect(await page.evaluate(() => window.__AGGeminiOrigin.version)).toBe(
    versions.geminiOrigin,
  );
  await expect(page.locator("#agpa-window-chrome-styles")).toHaveAttribute(
    "data-version",
    versions.suite,
  );
  calls = 0;
  await client.ensure();
  expect(calls).toBe(1);
  const candidate = await page.evaluateHandle(() => {
    const node = document.createElement("button");
    node.innerHTML = 'Started Reviewer<span data-status="running"></span>';
    document.querySelector("main").append(node);
    return node;
  });
  const badge = page.locator("[data-agpa-teamwork-badge]");
  await expect(badge).toHaveCount(1);
  await candidate.evaluate((node) => node.remove());
  await expect(badge).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("visibility events throttle only hidden windows and trigger an immediate check on restore", async ({
  page,
}) => {
  const origin = "https://127.0.0.1:8888";
  await page.route(origin + "/", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await page.goto(origin + "/");
  await page.evaluate(() => {
    window.electronNative = Object.freeze({
      executeJavaScriptInIsolatedWorld() {},
    });
  });
  const session = await page.context().newCDPSession(page);
  let wakes = 0,
    calls = 0;
  const client = new Client(
    { webSocketDebuggerUrl: "ws://127.0.0.1:8888/mock" },
    "test",
    () => wakes++,
  );
  client.frameId = "main";
  client.contexts.set(7, {
    origin,
    auxData: { isDefault: true, frameId: "main" },
  });
  client.call = (method, params) => {
    calls++;
    return session.send(method, params);
  };
  await page.exposeFunction("__agpaAppSettings", (payload) => {
    if (JSON.parse(payload).action === "visibilityChanged")
      return client.dispatchBinding({
        executionContextId: 7,
        name: "__agpaAppSettings",
        payload,
      });
  });
  const visibility = (hidden) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "hidden", { configurable: true, value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await client.ensure();
  await client.ensure();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  expect(client.hidden).toBe(false);
  await visibility(true);
  await expect.poll(() => client.hidden).toBe(true);
  calls = 0;
  await client.checkIfDue();
  expect(calls).toBe(0);
  expect(wakes).toBe(0);
  await visibility(false);
  await expect.poll(() => wakes).toBe(1);
  await client.checkIfDue();
  expect(calls).toBe(1);
  await page.evaluate(() => window.__AGAppSettings.destroy());
  await visibility(true);
  expect(client.hidden).toBe(false);
});

test("docked Gemini dialog and Settings hidden controls do not enter a microtask observer loop", async ({
  page,
}) => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "../../common");
  const state = require("../../common/renderer-state.cjs");
  const locales = JSON.parse(
    fs.readFileSync(path.join(root, "locales.json"), "utf8"),
  );
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.setContent(`
    <div data-testid="pane-titlebar-toolbar"><div class="flex items-center gap-1"></div></div>
    <div role="dialog">
      <div class="sidebar">
        <div><button data-testid="settings-nav-item-General"><span>General</span></button></div>
        <div><button data-testid="settings-nav-item-Appearance"><span>Appearance</span></button></div>
        <div><button data-testid="settings-nav-item-Browser"><span>Browser</span></button></div>
      </div>
      <div data-testid="settings-main-scroller" class="flex w-full h-full overflow-auto min-h-0">
        <div class="p-6"><h2>General</h2><div class="agy-card"><div><span>Theme</span><button role="switch" aria-checked="true"><span></span></button></div></div></div>
      </div>
    </div>
  `);

  await page.evaluate(() => {
    const counts = { microtasks: 0, observers: 0 };
    window.__agpaLoopDiag = counts;
    const origQM = window.queueMicrotask.bind(window);
    window.queueMicrotask = (fn) => {
      counts.microtasks++;
      if (counts.microtasks > 150) return;
      return origQM(fn);
    };
    const OrigMO = window.MutationObserver;
    window.MutationObserver = class extends OrigMO {
      constructor(cb) {
        super((records, obs) => {
          counts.observers++;
          if (counts.observers > 150) return;
          return cb(records, obs);
        });
      }
    };
  });

  await page.evaluate(state.installRegionFilter);
  await page.evaluate(
    ({ locales }) => {
      globalThis.__AGPA_TRANSLATIONS__ = locales;
      globalThis.__AGPA_LANGUAGE__ = "zh";
      globalThis.__AGPA_SWITCH_ASSETS__ = {
        gemini: "data:image/svg+xml,<svg/>",
        antigravity: "data:image/svg+xml,<svg/>",
      };
      globalThis.__AGPA_GEMINI_CSS__ = "";
      globalThis.__AGPA_APP_SETTINGS__ = {
        version: 2,
        platform: "darwin",
        language: "zh",
        taskbarIcon: "antigravity",
        startupView: "antigravity",
        geminiSidebarLimit: 0,
        geminiPrewarm: true,
        desktopPet: { enabled: false, pet: "prism", powerMode: "auto" },
        desktopPetStatus: {
          supported: true,
          installed: true,
          running: false,
          error: "runtime error",
        },
      };
      globalThis.__AGPA_APP_ICON_ASSETS__ = {
        antigravity: "data:image/svg+xml,<svg/>",
        gemini: "data:image/svg+xml,<svg/>",
      };
      globalThis.__agpaAppSettings = () => {};
      globalThis.__agpaPluginUpdate = () => {};
      globalThis.__agpaComputerUse = () => {};
      globalThis.__AGPAComputerUseControlState = () => ({
        working: false,
        switchOn: false,
      });
      globalThis.__AGPAComputerUseChecks = () => [];
      globalThis.__AGPAComputerUseAccessChanged = () => false;
    },
    { locales },
  );

  for (const file of [
    "i18n.js",
    "gemini-switch.js",
    "settings-navigation.js",
    "app-settings.js",
    "plugin-update-settings.js",
    "computer-use-settings.js",
  ]) {
    await page.addScriptTag({
      content: fs.readFileSync(path.join(root, file), "utf8"),
    });
  }

  await page.evaluate(() => {
    globalThis.__AGGeminiSwitch.open({ mode: "docked" });
    globalThis.__AGGeminiSwitch.hide();
    document
      .querySelector("[role=dialog] .p-6")
      .append(document.createElement("span"));
  });

  await page.waitForTimeout(150);
  const diag = await page.evaluate(() => window.__agpaLoopDiag);
  expect(errors).toEqual([]);
  expect(diag.microtasks).toBeLessThan(60);
  expect(diag.observers).toBeLessThan(60);
});
