"use strict";
const { test, expect } = require("@playwright/test"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve(__dirname, "../.."),
  script = fs.readFileSync(path.join(root, "common/companion-ui.js"), "utf8");
async function setup(page, enabled = false) {
  await page.route("https://native.test/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<html lang="en"><head></head><body style="background:#111;color:#ddd;font-family:Arial"><main style="width:620px;margin:40px auto"></main></body></html>',
    }),
  );
  await page.goto("https://native.test/");
  await page.evaluate((picker) => {
    globalThis.requests = [];
    globalThis.fake = {
      browser: {
        enabled: false,
        preferExternalBrowser: true,
        connectionMode: "debugger",
        registered: false,
        selectedBrowser: "brave",
        available: [
          { id: "brave", label: "Brave" },
          { id: "edge", label: "Edge" },
        ],
        engineAvailable: true,
        connected: false,
        connecting: false,
        playwrightTokenSet: false,
        playwrightTokenHint: "",
        playwrightRuntimeAvailable: true,
        playwrightStatusUrl:
          "chrome-extension://mmlmfjhmonkocbjadbfplnigmagldckm/manage.html",
        playwrightStoreUrl:
          "https://chromewebstore.google.com/detail/playwright-mcp-bridge/mmlmfjhmonkocbjadbfplnigmagldckm",
      },
    };
    globalThis.i18nStyleCalls = 0;
    globalThis.__AGPAI18n = {
      language: "en",
      t: (k) => k,
      set(n, k, v = {}, attr) {
        if (n?.tagName === "STYLE") globalThis.i18nStyleCalls++;
        attr ? n.setAttribute(attr, k) : (n.textContent = k);
      },
      subscribe: () => () => {},
    };
    globalThis.__AGSettingsNavigation = {
      getPage: () => document.querySelector("main"),
      isOpen: () => true,
    };
    globalThis.__AGNativeMcp = { refresh: async () => true };
    globalThis.__AGPABrowserPicker = eval("(" + picker + ")");
    globalThis.__AGPA_BROWSER_ICONS__ = {};
    globalThis.__agpaCompanion = (raw) => {
      const p = JSON.parse(raw);
      globalThis.requests.push(p);
      if (p.action === "setupBrowser")
        globalThis.fake.browser.enabled =
          globalThis.fake.browser.registered = true;
      if (p.action === "disableBrowser") {
        globalThis.fake.browser.enabled = false;
        globalThis.fake.browser.connected = false;
      }
      if (p.action === "selectBrowser") {
        globalThis.fake.browser.selectedBrowser = p.value;
        globalThis.fake.browser.connected = false;
      }
      if (p.action === "setConnectionMode") {
        globalThis.fake.browser.connectionMode = p.value;
        globalThis.fake.browser.connected = false;
      }
      if (p.action === "setPreferExternalBrowser") {
        globalThis.fake.browser.preferExternalBrowser = Boolean(p.value);
      }
      if (p.action === "setPlaywrightToken") {
        const clean = String(p.value || "")
          .replace(/^PLAYWRIGHT_MCP_EXTENSION_TOKEN=/i, "")
          .trim();
        globalThis.fake.browser.playwrightTokenSet = !!clean;
        globalThis.fake.browser.playwrightTokenHint = clean
          ? "••••" + clean.slice(-4)
          : "";
        globalThis.fake.browser.testStatus = null;
      }
      if (p.action === "testBrowser") {
        globalThis.fake.browser.testStatus = globalThis.fakeTestResult || {
          ok: true,
          mode: globalThis.fake.browser.connectionMode,
        };
      }
      queueMicrotask(() =>
        globalThis.__AGCompanion.onResult(
          p.requestId,
          true,
          structuredClone(globalThis.fake),
        ),
      );
    };
  }, require("../../common/browser-picker.cjs").createBrowserPicker.toString());
  if (enabled)
    await page.evaluate(
      () =>
        (globalThis.fake.browser.enabled = globalThis.fake.browser.registered =
          true),
    );
  await page.evaluate(script);
}
test("disabled shows only the switch; enabling shows browser choice and native consent, with no extension UI", async ({
  page,
}) => {
  await setup(page);
  const toggle = page.getByRole("switch", {
    name: "External browser",
    exact: true,
  });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("button")).toHaveCount(1);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("combobox")).toContainText("Brave");
  await expect(
    page.getByRole("button", { name: "Connect browser" }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Load unpacked");
  await expect(page.locator("main")).not.toContainText("extension folder");
  await page.getByRole("button", { name: "Connect browser" }).click();
  expect(await page.evaluate(() => globalThis.requests.at(-1).action)).toBe(
    "connectBrowser",
  );
  await toggle.click();
  await expect(page.locator("button")).toHaveCount(1);
});
test("browser choice persists through refresh and a connected state needs no setup controls", async ({
  page,
}) => {
  await setup(page, true);
  await page.getByRole("combobox").click();
  await page.getByRole("option", { name: "Edge" }).click();
  await expect(page.getByRole("combobox")).toContainText("Edge");
  expect(
    await page.evaluate(
      () => globalThis.requests.find((r) => r.action === "selectBrowser").value,
    ),
  ).toBe("edge");
  await page.evaluate(() => {
    globalThis.fake.browser.connected = true;
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake));
  });
  await expect(page.locator("[data-agpa-browser-connection]")).toHaveAttribute(
    "data-agpa-browser-connection",
    "ready",
  );
  await expect(
    page.getByRole("button", { name: "Connect browser" }),
  ).toHaveCount(0);
  await expect(page.locator("main")).toContainText("stays ready across tasks");
  const disconnect = page.getByRole("button", { name: "Disconnect" });
  await expect(disconnect).toBeVisible();
  await disconnect.click();
  expect(await page.evaluate(() => globalThis.requests.at(-1).action)).toBe(
    "releaseBrowser",
  );
});
test("polling preserves an open picker and pending permission has a moving spinner", async ({
  page,
}) => {
  await setup(page, true);
  await page.getByRole("combobox").click();
  await page.evaluate(() => {
    globalThis.fake.browser.connecting = true;
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake));
  });
  await expect(page.getByRole("combobox")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await page.keyboard.press("Escape");
  await page.evaluate(() =>
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake)),
  );
  const spinner = page.locator(".agpa-comp-spinner");
  await expect(spinner).toBeVisible();
  await expect(spinner).toHaveCSS("animation-name", "agpa-browser-spin");
});

test("reopening a recreated settings dialog restores controls even when connection state is unchanged", async ({
  page,
}) => {
  await setup(page, true);
  await expect(page.getByRole("combobox")).toContainText("Brave");
  await page.evaluate(() => {
    document
      .querySelector("main")
      .replaceWith(document.querySelector("main").cloneNode(false));
    window.dispatchEvent(new Event("agpa:settings-page"));
  });
  await expect(
    page.getByRole("switch", { name: "External browser", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("combobox")).toContainText("Brave");
  await page.evaluate(() => {
    globalThis.fake.browser.connected = true;
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake));
  });
  await page.evaluate(() => {
    document
      .querySelector("main")
      .replaceWith(document.querySelector("main").cloneNode(false));
    window.dispatchEvent(new Event("agpa:settings-page"));
  });
  await expect(page.locator("[data-agpa-browser-connection]")).toHaveAttribute(
    "data-agpa-browser-connection",
    "ready",
  );
});

test("released browser is ready without claiming active control", async ({
  page,
}) => {
  await setup(page, true);
  await page.evaluate(() => {
    globalThis.fake.browser.connected = true;
    globalThis.fake.browser.active = false;
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake));
  });
  await expect(page.locator("main")).toContainText("Ready when needed");
  await expect(page.locator("main")).toContainText(
    "Browser control has been released.",
  );
  await expect(
    page.getByRole("button", { name: "Connect browser" }),
  ).toHaveCount(0);
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await expect(reconnect).toBeVisible();
  await reconnect.click();
  expect(await page.evaluate(() => globalThis.requests.at(-1).action)).toBe(
    "connectBrowser",
  );
});

test("Windows setup copies the selected browser address and waits for remote debugging before connecting", async ({
  page,
}) => {
  await setup(page, true);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          globalThis.copiedAddress = text;
        },
      },
    });
    Object.assign(globalThis.fake.browser, {
      platform: "win32",
      selectedBrowser: "edge",
      debugUrl: "edge://inspect",
      debugging: false,
    });
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake));
  });
  const connect = page.getByRole("button", { name: "Connect browser" });
  await expect(connect).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Browser settings address" }),
  ).toHaveValue("edge://inspect");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => globalThis.copiedAddress)).toBe(
    "edge://inspect",
  );
  await page.evaluate(() => {
    globalThis.fake.browser.debugging = true;
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake));
  });
  await expect(connect).toBeVisible();
  await connect.click();
  expect(
    await page.evaluate(() =>
      globalThis.requests.some((r) => r.action === "connectBrowser"),
    ),
  ).toBe(true);
});

test("Playwright MCP Bridge mode switches cleanly, preserves in-progress token input during polling, and saves/clears tokens", async ({
  page,
}) => {
  await setup(page, true);
  const pwRadio = page.getByRole("radio", { name: "Playwright MCP" });
  await expect(pwRadio).toHaveAttribute("aria-checked", "false");
  await pwRadio.click();
  await expect(pwRadio).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-agpa-browser-connection]")).toHaveAttribute(
    "data-agpa-browser-connection",
    "permission",
  );
  await expect(page.locator("[role=status]")).toHaveCount(1);
  await page.getByRole("button", { name: "Open manage page" }).click();
  expect(await page.evaluate(() => globalThis.requests.at(-1).action)).toBe(
    "openPlaywrightPage",
  );
  await page
    .getByRole("button", { name: "Chrome Web Store", exact: true })
    .click();
  expect(await page.evaluate(() => globalThis.requests.at(-1).action)).toBe(
    "openPlaywrightStore",
  );
  const tokenInput = page.locator("[data-agpa-playwright-token]");
  await tokenInput.fill("PLAYWRIGHT_MCP_EXTENSION_TOKEN=my-secret-4321");
  await page.evaluate(() =>
    globalThis.__AGCompanion.receive(structuredClone(globalThis.fake)),
  );
  await expect(tokenInput).toHaveValue(
    "PLAYWRIGHT_MCP_EXTENSION_TOKEN=my-secret-4321",
  );
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("[data-agpa-browser-connection]")).toHaveAttribute(
    "data-agpa-browser-connection",
    "ready",
  );
  // Single unified status row shows auto-test pass state without duplicate status cards
  await expect(page.locator("[role=status]")).toHaveCount(1);
  await expect(page.locator("[data-agpa-browser-test-row]")).toHaveAttribute(
    "data-agpa-browser-test-row",
    "passed",
  );
  await expect(page.locator("main")).toContainText("Ready · Call succeeded");
  await expect(page.locator("main")).not.toContainText(
    "Ask Antigravity: Use my connected browser",
  );
  // Retesting with a failure shows failure state and reason on the same unified status row
  await page.evaluate(() => {
    globalThis.fakeTestResult = {
      ok: false,
      mode: "playwright",
      error: "Extension not connected.",
    };
  });
  const testBtn = page.getByRole("button", { name: "Test connection" });
  const btnBox = await testBtn.boundingBox();
  expect(btnBox.width).toBeLessThan(180);
  expect(await page.evaluate(() => globalThis.i18nStyleCalls)).toBe(0);
  await testBtn.click();
  await expect(page.locator("[data-agpa-browser-test-row]")).toHaveAttribute(
    "data-agpa-browser-test-row",
    "failed",
  );
  await expect(page.locator("main")).toContainText("Call failed");
  await expect(page.locator("main")).toContainText("Extension not connected.");
  const clearBtn = page.getByRole("button", { name: "Clear" });
  await expect(clearBtn).toBeVisible();
  await clearBtn.click();
  await expect(page.locator("[data-agpa-browser-connection]")).toHaveAttribute(
    "data-agpa-browser-connection",
    "permission",
  );
});

test("Prefer external browser toggle updates preference and only shows fallback prompt tip when disabled", async ({
  page,
}) => {
  await setup(page, true);
  const preferToggle = page.locator("[data-agpa-prefer-external-toggle]");
  await expect(preferToggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-agpa-browser-tip]")).toHaveCount(0);

  await preferToggle.click();
  expect(await page.evaluate(() => globalThis.requests.at(-1))).toMatchObject({
    action: "setPreferExternalBrowser",
    value: false,
  });
  await expect(preferToggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("[data-agpa-browser-tip]")).toBeVisible();

  await preferToggle.click();
  await expect(preferToggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-agpa-browser-tip]")).toHaveCount(0);
});
