"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs"),
  path = require("node:path");
const source = fs.readFileSync(
  path.join(__dirname, "../../common/model-ui.js"),
  "utf8",
);
const {
  providerFor,
  permissionFor,
  migrateOrchestrator,
} = require("../../common/model-preferences.cjs");
async function setup(page, includeOrchestrator = false) {
  await page.route("https://native.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<style>body{background:#171717;color:#eee;font:13px system-ui}[role=menuitem]{display:flex;gap:8px;padding:8px}button{color:inherit;background:#222;border:0}</style><button data-testid="model-selector-trigger" aria-expanded="false"><span>Gemini Fixture</span></button><div id="host"></div>',
    }),
  );
  await page.goto("https://native.test/");
  await page.evaluate(
    ({ provider, permission, orchestrator, migrate }) => {
      const t = (key, p = {}) =>
        key.replace(/\{(\w+)\}/g, (_, key) => p[key] ?? `{${key}}`);
      globalThis.__AGPAI18n = {
        t,
        set(n, key, p = {}, attr = "text") {
          const value = t(key, p);
          if (attr === "text") n.textContent = value;
          else n.setAttribute(attr, value);
        },
        subscribe: () => () => {},
      };
      globalThis.__AGPAProviderFor = (0, eval)(`(${provider})`);
      globalThis.__AGPAPermissionFor = (0, eval)(`(${permission})`);
      const migrateModels = (0, eval)(`(${migrate})`);
      globalThis.__AGPAMigrateOrchestrator = migrateModels;
      const icon =
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Ccircle cx='8' cy='8' r='7' fill='orange'/%3E%3C/svg%3E";
      globalThis.__AGPA_LAB_ICONS__ = {
        google: icon,
        anthropic: icon,
        openai: icon,
        orchestrator,
      };
      let prefs = { version: 1, models: {} };
      globalThis.__agpaModelPreferences = (payload) => {
        const { requestId, name, field, value } = JSON.parse(payload);
        if (field === "migrateOrchestrator") {
          prefs = migrateModels(prefs);
          globalThis.fixture.migrations++;
        } else if (field === "seenAnnouncements")
          prefs.seenAnnouncements = [
            ...new Set([...(prefs.seenAnnouncements || []), ...value]),
          ];
        else if (field === "order") prefs.order = value;
        else
          prefs.models[name] = {
            favorite: false,
            hidden: false,
            ...prefs.models[name],
            [field]: value,
          };
        queueMicrotask(() =>
          globalThis.__AGModelUI.onResult(
            requestId,
            true,
            structuredClone(prefs),
          ),
        );
      };
      const trigger = document.querySelector(
        "[data-testid=model-selector-trigger]",
      );
      globalThis.fixture = {
        changes: 0,
        migrations: 0,
        setPreferences(next) {
          prefs = structuredClone(next);
          globalThis.__AGModelUI.setPreferences(next);
        },
      };
      trigger.onclick = () => {
        const host = document.querySelector("#host");
        if (host.firstChild) {
          host.replaceChildren();
          trigger.setAttribute("aria-expanded", "false");
          return;
        }
        host.innerHTML =
          '<div role="menu"><div data-testid="model-selector-panel"><div data-testid="model-selector-header">Model</div><div class="rows"></div><div><div role="menuitem" aria-haspopup="menu" id="usage">View Usage</div><div role="menuitem" aria-haspopup="menu">Main Agent</div></div></div></div>';
        const rows = host.querySelector(".rows");
        for (const name of [
          "Gemini Fixture",
          "Claude Fixture",
          "GPT-OSS Fixture",
          ...(orchestrator ? ["Orchestrator (Argon)"] : []),
        ]) {
          const row = document.createElement("div");
          row.setAttribute("role", "menuitem");
          row.tabIndex = -1;
          const label = document.createElement("span");
          label.dataset.testid = "model-selector-item";
          label.dataset.modelLabel = name;
          label.textContent = name;
          row.append(label);
          const badge = document.createElement("div");
          badge.className = "rounded-full";
          if (name === "Gemini Fixture") {
            badge.dataset.tooltipId = "details";
            badge.innerHTML =
              "<span>New</span><svg width='12' height='12'></svg>";
          } else
            badge.textContent = name === "Claude Fixture" ? "New" : "Notice";
          if (!name.startsWith("Orchestrator")) row.append(badge);
          rows.append(row);
          row.onclick = () => {
            globalThis.fixture.changes++;
            trigger.querySelector("span").textContent = name;
            trigger.click();
          };
        }
        trigger.setAttribute("aria-expanded", "true");
      };
    },
    {
      provider: providerFor.toString(),
      permission: permissionFor.toString(),
      migrate: migrateOrchestrator.toString(),
      orchestrator: includeOrchestrator
        ? "data:image/svg+xml;base64," +
          fs
            .readFileSync(
              path.join(__dirname, "../../assets/labs/orchestrator.svg"),
            )
            .toString("base64")
        : null,
    },
  );
  await page.evaluate(source);
}
test("model panel keeps native ordering and omits favorite, hide, Other, and manage controls", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    globalThis.__AGModelUI.setPreferences({
      version: 1,
      models: {
        "Claude Fixture": { favorite: true, hidden: true },
      },
      order: ["Claude Fixture", "Gemini Fixture"],
    });
  });
  const trigger = page.locator("[data-testid=model-selector-trigger]");
  await trigger.click();
  const panel = page.getByTestId("model-selector-panel");
  await expect(panel).toBeVisible();
  await expect(panel.locator("[data-agpa-model-manage]")).toHaveCount(0);
  await expect(panel.locator("[data-agpa-model-row-actions]")).toHaveCount(0);
  await expect(panel.locator("[data-agpa-model-favorite]")).toHaveCount(0);
  await expect(panel.locator("[data-agpa-model-visibility]")).toHaveCount(0);
  await expect(panel.locator("[data-agpa-model-footer]")).toHaveCount(0);
  const gemini = panel.locator('[data-agpa-model-key="Gemini Fixture"]');
  const claude = panel.locator('[data-agpa-model-key="Claude Fixture"]');
  await expect(gemini).toBeVisible();
  await expect(claude).toBeVisible();
  expect((await gemini.boundingBox()).y).toBeLessThan(
    (await claude.boundingBox()).y,
  );
  await claude.click();
  await expect(trigger).toContainText("Claude Fixture");
  expect(await page.evaluate(() => globalThis.fixture.changes)).toBe(1);
});
test("Usage belongs to the sidebar and the host entry returns on teardown", async ({
  page,
}) => {
  await setup(page);
  await page.getByTestId("model-selector-trigger").click();
  await expect(page.locator("#usage")).toBeHidden();
  await expect(
    page.getByRole("menuitem", { name: "Main Agent" }),
  ).toBeVisible();
  await page.evaluate(() => globalThis.__AGModelUI.destroy());
  await expect(page.locator("#usage")).toBeVisible();
});

test("existing New labels expire, future labels last one opening, native information survives", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();
  const rows = page.locator(".rows > [role=menuitem]");
  const info = rows.first().locator("[data-tooltip-id]");
  await expect(info.locator("span")).toBeHidden();
  await expect(info.locator("svg")).toBeVisible();
  await expect(rows.nth(1).locator(".rounded-full")).toBeHidden();
  await trigger.click();
  await trigger.click();
  await rows
    .nth(2)
    .locator(".rounded-full")
    .evaluate((el) => {
      el.textContent = "New";
    });
  await expect(rows.nth(2).locator(".rounded-full")).toBeVisible();
  await trigger.click();
  await trigger.click();
  await expect(rows.nth(2).getByText("Notice")).toBeVisible();
  await rows
    .nth(2)
    .locator(".rounded-full")
    .evaluate((el) => {
      el.textContent = "New";
    });
  await expect(rows.nth(2).locator(".rounded-full")).toBeHidden();
  await page.evaluate(() => globalThis.__AGModelUI.destroy());
  await expect(info.locator("span")).toBeVisible();
});

test("standalone quota uses the same provider logos outside conversations", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    document.querySelector("[data-testid=model-selector-trigger]").remove();
    const settings = document.createElement("button");
    settings.dataset.testid = "settings-button";
    settings.textContent = "Settings";
    document.body.append(settings);
    settings.__reactFiber$fixture = {
      memoizedProps: {
        value: {
          core: {
            cloudCodeService: {
              async retrieveUserQuotaSummary() {
                return {
                  response: {
                    groups: [
                      {
                        displayName: "Claude and GPT models",
                        buckets: [
                          {
                            window: "weekly",
                            remaining: {
                              case: "remainingFraction",
                              value: 0.5,
                            },
                          },
                        ],
                      },
                      {
                        displayName: "Gemini 4 Argon",
                        buckets: [
                          {
                            window: "5h",
                            remaining: {
                              case: "remainingFraction",
                              value: 0.73,
                            },
                          },
                        ],
                      },
                    ],
                  },
                };
              },
            },
          },
        },
      },
    };
    globalThis.__AGModelUI.openUsage(settings);
  });
  const popup = page.locator(".agpa-standalone-usage");
  await expect(popup).toContainText("50% left");
  await expect(popup).toContainText("73% left");
  await expect(
    popup.locator('[data-agpa-quota-logos="anthropic openai"] img'),
  ).toHaveCount(2);
  await expect(
    popup.locator('[data-agpa-quota-logos="google"] img'),
  ).toHaveCount(1);
});

test("legacy Orchestrator entries keep a single icon in the menu and composer", async ({
  page,
}) => {
  await setup(page, true);
  const trigger = page.locator("[data-testid=model-selector-trigger]");
  await trigger.click();
  const row = page.getByRole("menuitem", { name: "Orchestrator (Argon)" });
  const logo = '[data-agpa-lab="google"][data-agpa-icon="orchestrator"]';
  const google = '[data-agpa-icon="google"]';
  await expect(row.locator(google)).toHaveCount(0);
  await expect(row.locator(logo)).toHaveJSProperty("complete", true);
  await row.click();
  await expect(trigger.locator(google)).toHaveCount(0);
  await expect(trigger.locator(logo)).toHaveJSProperty("complete", true);
});

test("the native Orchestrator hierarchy keeps its master and effort options selectable", async ({
  page,
}) => {
  await setup(page, true);
  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();
  await page.getByTestId("model-selector-panel").evaluate((panel) => {
    const row = document.createElement("div");
    row.dataset.testid = "model-selector-orchestrator";
    row.dataset.modelLabel = "Orchestrator";
    row.setAttribute("role", "menuitem");
    row.setAttribute("aria-haspopup", "menu");
    row.tabIndex = 0;
    row.textContent = "Orchestrator";
    panel.querySelector(".rows").append(row);
    row.onclick = () => {
      const masters = document.createElement("div");
      masters.role = "menu";
      masters.innerHTML = `
        <div role="menuitem" data-testid="orchestrator-picker-row">
          <span><span>Gemini 4 Neon</span><span>Medium</span></span>
        </div>
        <div role="menuitem" data-testid="orchestrator-picker-row">
          <span><span>Claude Opus 5.5</span><span>Medium</span></span>
        </div>`;
      document.body.append(masters);
      for (const master of masters.children) {
        master.onclick = () => {
          const effort = document.createElement("button");
          effort.dataset.testid = "orchestrator-picker-effort";
          effort.textContent = "High";
          masters.append(effort);
          effort.onclick = () => {
            const trigger = document.querySelector(
              "[data-testid=model-selector-trigger]",
            );
            const label = trigger.querySelector(":scope > span");
            label.innerHTML = "Orchestrator<span></span>";
            label.firstElementChild.textContent =
              " " + master.querySelector("span > span").textContent + " High";
            masters.remove();
            trigger.click();
          };
        };
      }
    };
  });
  const orchestrator = page.getByTestId("model-selector-orchestrator");
  await expect(
    orchestrator.locator('[data-agpa-icon="orchestrator"]'),
  ).toBeVisible();
  await expect(orchestrator.locator('[data-agpa-icon="google"]')).toHaveCount(
    0,
  );
  await orchestrator.click();
  const masters = page.getByTestId("orchestrator-picker-row");
  await expect(
    masters
      .filter({ hasText: "Gemini 4 Neon" })
      .locator('[data-agpa-icon="google"]'),
  ).toBeVisible();
  await expect(
    masters.filter({ hasText: "Gemini 4 Neon" }).locator("[data-agpa-element]"),
  ).toHaveCount(0);
  const claude = masters.filter({ hasText: "Claude Opus 5.5" });
  await expect(claude.locator('[data-agpa-icon="anthropic"]')).toBeVisible();
  await claude.click();
  await page.getByTestId("orchestrator-picker-effort").click();
  await expect(trigger).toHaveText("Orchestrator Claude Opus 5.5 High");
  await expect(
    trigger.locator('[data-agpa-icon="orchestrator"]'),
  ).toBeVisible();
});

test("current Orchestrator hides its empty icon placeholder and migrates its legacy shortcut without Manage models", async ({
  page,
}) => {
  await setup(page, true);
  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();
  await page.evaluate(() => {
    globalThis.fixture.setPreferences({
      version: 1,
      models: {
        "Orchestrator (Neon)": {
          favorite: false,
          hidden: false,
          shortcut: "Ctrl+Alt+O",
        },
      },
      order: ["Gemini Fixture", "Orchestrator (Neon)"],
    });
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    const native = trigger.onclick;
    trigger.onclick = () => {
      native();
      const rows = document.querySelector(".rows");
      if (!rows) return;
      rows
        .querySelector('[data-model-label="Orchestrator (Argon)"]')
        .closest("[role=menuitem]")
        .remove();
      const row = document.createElement("div");
      row.role = "menuitem";
      row.dataset.testid = "model-selector-orchestrator";
      row.dataset.modelLabel = "Orchestrator";
      row.innerHTML =
        '<span class="flex"><span data-icon style="width:14px;height:14px;display:inline-block"></span><span>Orchestrator</span><span data-testid="model-selector-orchestrator-model">Gemini 4 Neon High</span></span>';
      rows.append(row);
      row.onclick = () => {
        globalThis.fixture.changes++;
        trigger.innerHTML =
          '<span data-icon style="width:14px;height:14px;display:inline-block"></span><span>Orchestrator<span>Gemini 4 Neon High</span></span>';
        trigger.click();
      };
    };
    trigger.click();
    trigger.click();
  });
  const row = page.getByTestId("model-selector-orchestrator");
  await expect(row.locator("[data-agpa-icon=orchestrator]")).toBeVisible();
  await expect(row.locator("[data-icon]")).toBeHidden();
  await expect(row.locator("[data-agpa-icon=google]")).toHaveCount(0);
  await expect(page.locator("[data-agpa-model-manage]")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__AGModelUI.status().preferences.models.Orchestrator
            ?.shortcut,
      ),
    )
    .toBe("Ctrl+Alt+O");
  await expect
    .poll(() => page.evaluate(() => globalThis.fixture.migrations))
    .toBe(1);
  expect(
    await page.evaluate(() =>
      globalThis.__AGModelUI.nameForShortcut("Ctrl+Alt+O"),
    ),
  ).toBe("Orchestrator");
  await page.getByTestId("model-selector-orchestrator").click();
  await expect(trigger.locator("[data-agpa-icon=orchestrator]")).toBeVisible();
  await expect(trigger.locator("[data-icon]")).toBeHidden();
  await page.evaluate(() => globalThis.__AGModelUI.destroy());
  await expect(trigger.locator("[data-icon]")).toBeVisible();
});

test("Automations decorates its native picker and portaled options without reordering them", async ({
  page,
}) => {
  await setup(page, true);
  await page.evaluate(() => {
    const editor = document.createElement("section");
    editor.innerHTML =
      '<div role="combobox" aria-controls="automation-model-list" data-testid="new-sidecar-model"><span>Gemini 4 Argon (Medium)</span><svg></svg></div><button data-testid="schedule-repeat">Daily</button>';
    document.body.append(editor);
    const list = document.createElement("div");
    list.role = "listbox";
    list.id = "automation-model-list";
    for (const model of [
      "Gemini 4 Argon (Medium)",
      "Orchestrator (Argon)",
      "Claude Sonnet 5.5",
      "GPT-OSS 120B",
      "Unknown model",
    ]) {
      const option = document.createElement("div");
      option.role = "option";
      option.dataset.testid = "sidecar-model-option";
      const label = document.createElement("div");
      label.textContent = model;
      option.append(label);
      option.onclick = () => (editor.querySelector("span").textContent = model);
      list.append(option);
    }
    document.body.append(list);
  });
  const picker = page.getByTestId("new-sidecar-model");
  const list = page.locator("#automation-model-list");
  await expect(picker.locator("img")).toHaveAttribute(
    "data-agpa-icon",
    "google",
  );
  await expect(picker.locator("img[data-element]")).toHaveCount(0);
  await expect(list.locator("img[data-agpa-icon]")).toHaveCount(4);
  const orchestrator = list.getByRole("option", {
    name: "Orchestrator (Argon)",
  });
  await expect(
    orchestrator.locator('img[data-agpa-icon="orchestrator"]'),
  ).toHaveAttribute("data-agpa-icon", "orchestrator");
  await expect(list.getByRole("option").first()).toHaveText(
    "Gemini 4 Argon (Medium)",
  );
  await expect(list.locator("[data-agpa-model-favorite]")).toHaveCount(0);
  await expect(page.getByTestId("schedule-repeat").locator("img")).toHaveCount(
    0,
  );
  await orchestrator.click();
  await expect(
    picker.locator('img[data-agpa-icon="orchestrator"]'),
  ).toBeVisible();
  await expect(picker.locator('img[data-agpa-icon="google"]')).toHaveCount(0);
  await expect(picker.locator("svg")).toHaveCount(1);
  await page.evaluate(() => globalThis.__AGModelUI.destroy());
  await expect(list.locator("img")).toHaveCount(0);
});

test("Gemini element badges are omitted from the menu including Helium", async ({
  page,
}) => {
  await setup(page);
  await page.getByTestId("model-selector-trigger").click();
  let model = page.locator('[data-model-label="Gemini Fixture"]');
  async function rename(name) {
    await model.evaluate((label, next) => {
      label.dataset.modelLabel = next;
      label.textContent = next;
    }, name);
    model = page.locator(`[data-model-label="${name}"]`);
  }
  await rename("Gemini 4 Neon");
  const row = page.locator('[data-agpa-model-key="Gemini 4 Neon"]');
  await expect(row.locator('[data-agpa-icon="google"]')).toBeVisible();
  await expect(row.locator("[data-agpa-element]")).toHaveCount(0);
  await rename("Gemini Helium");
  await expect(page.locator("[data-agpa-element]")).toHaveCount(0);
  await expect(page.locator("[data-agpa-model-manage]")).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.fixture.changes)).toBe(0);
});

test("the toolbar shows only the provider logo without boxed element badges and adds group dividers in the model panel", async ({
  page,
}) => {
  await setup(page, true);
  const trigger = page.getByTestId("model-selector-trigger");
  const label = trigger.locator(":scope > span:not([data-agpa-model-ui])");
  await label.evaluate((el) => {
    const effort = document.createElement("span");
    effort.textContent = " High";
    el.replaceChildren("Gemini 4 Neon", effort);
  });
  await expect(trigger.locator('[data-agpa-icon="google"]')).toBeVisible();
  await expect(trigger.locator("[data-agpa-element]")).toHaveCount(0);
  await label.evaluate((el) => {
    el.textContent = "Orchestrator (Neon)";
  });
  await expect(trigger.locator("[data-agpa-element]")).toHaveCount(0);
  await expect(
    trigger.locator('[data-agpa-icon="orchestrator"]'),
  ).toBeVisible();
  await trigger.click();
  await expect(
    page.locator('[data-agpa-model-key="Claude Fixture"]'),
  ).toHaveAttribute("data-agpa-group-divider", "");
  await expect(
    page.locator('[data-agpa-model-key="Orchestrator (Argon)"]'),
  ).toHaveAttribute("data-agpa-group-divider", "");
  await expect(
    page.locator('[data-agpa-model-key="Gemini Fixture"]'),
  ).not.toHaveAttribute("data-agpa-group-divider", "");
  // Hovering rows must not change row or panel height
  const panel = page.getByTestId("model-selector-panel");
  const geminiRow = page.locator('[data-agpa-model-key="Gemini Fixture"]');
  const claudeRow = page.locator('[data-agpa-model-key="Claude Fixture"]');
  const panelBefore = await panel.boundingBox();
  const geminiBefore = await geminiRow.boundingBox();
  const claudeBefore = await claudeRow.boundingBox();
  await geminiRow.hover();
  expect(
    Math.abs((await geminiRow.boundingBox()).height - geminiBefore.height),
  ).toBeLessThan(0.5);
  expect(
    Math.abs((await panel.boundingBox()).height - panelBefore.height),
  ).toBeLessThan(0.5);
  await claudeRow.hover();
  expect(
    Math.abs((await claudeRow.boundingBox()).height - claudeBefore.height),
  ).toBeLessThan(0.5);
  expect(
    Math.abs((await panel.boundingBox()).height - panelBefore.height),
  ).toBeLessThan(0.5);
});

test("saved per-model shortcuts select only the assigned entry and preserve selection when unavailable", async ({
  page,
}) => {
  await setup(page, true);
  const createRules =
    require("../../common/shortcut-config.cjs").createShortcutRules;
  await page.evaluate(
    "globalThis.__AGPAShortcutRules=(" + createRules.toString() + ")()",
  );
  await page.evaluate(
    fs.readFileSync(path.join(__dirname, "../../common/shortcuts.js"), "utf8"),
  );
  const trigger = page.getByTestId("model-selector-trigger");
  await page.evaluate(() =>
    globalThis.__AGModelUI.setPreferences({
      version: 1,
      models: {
        "Claude Fixture": {
          favorite: false,
          hidden: false,
          shortcut: "Ctrl+Alt+C",
        },
        "Orchestrator (Neon)": {
          favorite: false,
          hidden: false,
          shortcut: "Ctrl+Alt+O",
        },
      },
    }),
  );
  await page.keyboard.press("Control+Alt+c");
  await expect(trigger).toContainText("Claude Fixture");
  await page.keyboard.press("Control+Alt+o");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Orchestrator (Neon) is unavailable." }),
  ).toBeVisible();
  await expect(trigger).toContainText("Claude Fixture");
  expect(await page.evaluate(() => globalThis.fixture.changes)).toBe(1);
});

test("hovering model rows keeps native checkmark visible and does not shift panel width", async ({
  page,
}) => {
  await setup(page);
  await page.getByTestId("model-selector-trigger").click();
  const panel = page.getByTestId("model-selector-panel");
  await expect(panel).toBeVisible();

  await page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent =
      "[data-testid=model-selector-panel]{width:320px}.ml-auto{margin-left:auto}";
    document.head.append(style);
    const firstRow = document.querySelector(
      '[data-testid=model-selector-panel] [data-agpa-model-key="Gemini Fixture"]',
    );
    const check = document.createElement("span");
    check.className = "ml-auto native-check";
    check.textContent = "✓";
    firstRow.append(check);
  });

  const row = panel.locator('[data-agpa-model-key="Gemini Fixture"]');
  const check = row.locator(".native-check");
  const beforeHover = await panel.boundingBox();
  await row.hover();
  const duringHover = await panel.boundingBox();
  expect(Math.abs(duringHover.width - beforeHover.width)).toBeLessThan(0.5);
  expect(Math.abs(duringHover.height - beforeHover.height)).toBeLessThan(0.5);
  await expect(check).toBeVisible();
  await expect(check).toHaveCSS("opacity", "1");
  await expect(row.locator("[data-agpa-model-row-actions]")).toHaveCount(0);
});

test("skips injected lab icons when native leading provider icons are present while keeping Orchestrator fallback", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  // Initially fixture has no native leading icon -> injected lab icon is present
  await expect(trigger.locator("[data-agpa-lab]")).toHaveCount(1);

  // Simulate newer Antigravity injecting a native leading <svg> icon in trigger and Gemini/Claude rows
  await page.evaluate(() => {
    const NS = "http://www.w3.org/2000/svg";
    const mkSvg = () => {
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("width", "16");
      svg.setAttribute("height", "16");
      svg.setAttribute("class", "native-provider-icon");
      return svg;
    };
    const trig = document.querySelector("[data-testid=model-selector-trigger]");
    trig.prepend(mkSvg());
  });
  await expect(trigger.locator("[data-agpa-lab]")).toHaveCount(0);

  await trigger.click();
  const panel = page.getByTestId("model-selector-panel");
  await expect(panel).toBeVisible();

  await page.evaluate(() => {
    const NS = "http://www.w3.org/2000/svg";
    const mkSvg = () => {
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("width", "16");
      svg.setAttribute("height", "16");
      svg.setAttribute("class", "native-provider-icon");
      return svg;
    };
    const p = document.querySelector("[data-testid=model-selector-panel]");
    for (const row of p.querySelectorAll("[role=menuitem]")) {
      const key = row.getAttribute("data-agpa-model-key") || "";
      if (/Gemini|Claude/i.test(key)) {
        const label = row.querySelector(
          "[data-testid=model-selector-item],[data-testid=model-selector-effort-group]",
        );
        label?.before(mkSvg());
      }
    }
    const orch = document.createElement("div");
    orch.setAttribute("role", "menuitem");
    orch.setAttribute("data-testid", "model-selector-orchestrator");
    orch.innerHTML = "<span>Orchestrator</span>";
    p.append(orch);
  });

  const geminiRow = panel
    .locator('[role=menuitem][data-agpa-model-key*="Gemini"]')
    .first();
  const claudeRow = panel
    .locator('[role=menuitem][data-agpa-model-key*="Claude"]')
    .first();
  const orchRow = panel.locator("[data-testid=model-selector-orchestrator]");

  await expect(geminiRow.locator("[data-agpa-lab]")).toHaveCount(0);
  await expect(claudeRow.locator("[data-agpa-lab]")).toHaveCount(0);
  await expect(orchRow.locator("[data-agpa-lab]")).toHaveCount(1);
});

test("leaves native model-selector-header layout untouched so refresh button stays on the right", async ({
  page,
}) => {
  await setup(page);
  await page.getByTestId("model-selector-trigger").click();
  const panel = page.getByTestId("model-selector-panel");
  await expect(panel).toBeVisible();

  await page.evaluate(() => {
    const header = document.querySelector(
      "[data-testid=model-selector-header]",
    );
    header.innerHTML = "";
    header.style.display = "flex";
    header.style.alignItems = "center";
    header.style.justifyContent = "space-between";
    const title = document.createElement("span");
    title.textContent = "模型";
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.setAttribute("data-testid", "model-selector-header-refresh");
    refresh.textContent = "↻";
    header.append(title, refresh);
  });

  const header = panel.locator("[data-testid=model-selector-header]");
  const refresh = header.getByTestId("model-selector-header-refresh");
  await expect(header.locator("[data-agpa-model-manage]")).toHaveCount(0);
  await expect(header).toHaveCSS("justify-content", "space-between");

  const headerBox = await header.boundingBox();
  const refreshBox = await refresh.boundingBox();
  expect(
    headerBox.x + headerBox.width - (refreshBox.x + refreshBox.width),
  ).toBeLessThanOrEqual(4);
});

test("glow follows sudden toolbar shift when Subagent badge appears and accent colors follow --primary", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await setup(page);
  const glowSource = fs.readFileSync(
    path.join(__dirname, "../../common/google-glow.js"),
    "utf8",
  );
  await page.evaluate((src) => {
    document.documentElement.style.setProperty("--primary", "rgb(225, 29, 72)");
    document.documentElement.style.setProperty(
      "--foreground",
      "rgb(10, 10, 12)",
    );
    const bar = document.createElement("div");
    bar.style.cssText =
      "position:fixed;top:12px;right:24px;display:flex;align-items:center;gap:8px";
    const gemini = document.createElement("button");
    gemini.className = "agpa-app-switch";
    gemini.textContent = "Gemini";
    gemini.style.cssText = "width:90px;height:28px;border-radius:999px";
    const ide = document.createElement("button");
    ide.textContent = "Open IDE";
    ide.style.cssText = "width:84px;height:28px";
    bar.append(gemini, ide);
    document.body.append(bar);

    const perm = document.createElement("button");
    perm.setAttribute("data-testid", "permissions-selector-trigger");
    perm.textContent = "Auto";
    document.body.append(perm);

    window.__glowBar = bar;
    window.__glowGemini = gemini;
    eval(src);
  }, glowSource);

  // REQ-008: Verify Auto permission trigger & glow accent gradient follow custom --primary (rose red)
  const permLocator = page.locator(
    "[data-testid=permissions-selector-trigger]",
  );
  await expect(permLocator).toHaveAttribute("data-agpa-permission", "auto");
  const accentCheck = await page.evaluate(() => {
    const perm = document.querySelector(
      "[data-testid=permissions-selector-trigger]",
    );
    const midStop = document.querySelector(".agpa-comet-stop-accent-mid");
    return {
      permAttr: perm?.getAttribute("data-agpa-permission"),
      permColor: perm ? getComputedStyle(perm).color : "",
      stopColor: midStop ? getComputedStyle(midStop).stopColor : "",
    };
  });
  expect(accentCheck.permAttr).toBe("auto");
  expect(accentCheck.stopColor).toBe("rgb(225, 29, 72)");
  // Mixed 18% foreground + 82% rose red -> dominant red channel, much higher than blue
  const parseRgb = (cssColor) => {
    const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(cssColor);
    if (srgb) return srgb.slice(1, 4).map((v) => Math.round(Number(v) * 255));
    const rgb = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(cssColor);
    if (rgb) return rgb.slice(1, 4).map(Number);
    return null;
  };
  const permRgb = parseRgb(accentCheck.permColor);
  expect(
    permRgb,
    `unexpected permColor: ${accentCheck.permColor}`,
  ).not.toBeNull();
  expect(permRgb[0]).toBeGreaterThan(permRgb[2] + 90);

  // REQ-007: Hover Gemini button until glow activates, then inject Subagent badge to push Gemini left
  const geminiBtn = page.locator(".agpa-app-switch");
  await geminiBtn.hover();
  const svg = page.locator(".agpa-comet-svg[data-agpa-comet-palette=google]");
  await expect(svg).toBeVisible();
  const beforeBtnBox = await geminiBtn.boundingBox();
  const beforeSvgBox = await svg.boundingBox();
  expect(Math.abs(beforeSvgBox.x - beforeBtnBox.x)).toBeLessThan(2);

  await page.evaluate(() => {
    const subagent = document.createElement("button");
    subagent.className = "agpa-teamwork-badge";
    subagent.textContent = "1 subagent";
    subagent.style.cssText = "width:140px;height:28px";
    window.__glowBar.append(subagent);
    window.__AGGoogleGlow?.syncNow?.();
  });

  const afterBtnBox = await geminiBtn.boundingBox();
  expect(beforeBtnBox.x - afterBtnBox.x).toBeGreaterThan(100);
  // Glow box must move immediately with Gemini (never stay behind on Open IDE), then fade out cleanly
  await expect
    .poll(async () => {
      const box = await svg.boundingBox();
      return box ? Math.abs(box.x - afterBtnBox.x) : 0;
    })
    .toBeLessThan(2);
  await expect(svg).toHaveCount(0);
});
