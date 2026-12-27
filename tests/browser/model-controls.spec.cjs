"use strict";
const { test, expect } = require("@playwright/test"),
  fs = require("node:fs"),
  path = require("node:path");
const models = require("../fixtures/model-controls.cjs"),
  team = require("../fixtures/swarm.cjs");
const { createSwarmBridge } = require("../../common/swarm.cjs");
const rules = require("../../common/model-controls.cjs");
const source = fs.readFileSync(
  path.join(__dirname, "../../common/model-controls.js"),
  "utf8",
);
const teamworkIcon =
  "data:image/svg+xml;base64," +
  fs
    .readFileSync(path.join(__dirname, "../../assets/labs/teamwork.svg"))
    .toString("base64");
async function setup(page, swarm = false) {
  await page.route("https://native.test/", (r) =>
    r.fulfill({ contentType: "text/html", body: "<html></html>" }),
  );
  await page.goto("https://native.test/");
  await page.evaluate(`(${models.setup.toString()})()`);
  if (swarm) await page.evaluate(`(${team.setup.toString()})()`);
  await page.evaluate(
    `globalThis.__AGPA_TEAMWORK_ICON__=${JSON.stringify(teamworkIcon)};globalThis.__AGPA_SWARM_FACTORY__=${createSwarmBridge.toString()};globalThis.__AGPA_MODEL_CONTROLS__={selectionFor:${rules.selectionFor.toString()},optionsFor:${rules.optionsFor.toString()},layoutFor:${rules.layoutFor.toString()}}`,
  );
  await page.evaluate(source);
}
test("existing model and effort regression flow still passes", async ({
  page,
}) => {
  await setup(page);
  const result = await page.evaluate(`(${models.verify.toString()})()`);
  expect(result.checks).toBeGreaterThan(10);
});
test("model rows hide the effort suffix at insertion, before any hover or submenu", async ({
  page,
}) => {
  await setup(page);
  const firstPaint = await page.evaluate(() => {
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    trigger.click();
    const group = document.querySelector(
      "[data-testid=model-selector-effort-group]",
    );
    const summary = document.createElement("span");
    summary.className = "shrink-0 opacity-70 text-sm";
    summary.textContent = "High";
    const info = document.createElement("span");
    info.textContent = "Notice";
    group.after(summary, info);
    const arrow = document.createElement("span");
    arrow.className = "opacity-50";
    arrow.innerHTML =
      '<svg><path d="M517.85-480L354.92-642.92q-8.31-8.31"/></svg>';
    group.closest("[role=menuitem]").append(arrow);
    return {
      arrow: arrow.checkVisibility(),
      effort: summary.checkVisibility(),
      notice: info.checkVisibility(),
    };
  });
  expect(firstPaint).toEqual({ arrow: false, effort: false, notice: true });
  const summary = page.locator(
    "[data-testid=model-selector-effort-group] + .shrink-0",
  );
  await page.getByTestId("model-selector-effort-group").first().hover();
  await expect(summary).toBeHidden();
  await expect(page.getByTestId("model-selector-trigger")).toContainText(
    "High",
  );
  await page.evaluate(() => window.__AGModelControls.destroy());
  await expect(summary).toBeVisible();
});

test("Orchestrator master rows select directly and the embedded effort dock owns effort", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  await expect(trigger).toContainText("High");
  await trigger.evaluate((trigger) => {
    const label = trigger.querySelector(":scope > span");
    label.firstChild.textContent = "Orchestrator";
    const placeholder = document.createElement("span");
    placeholder.dataset.icon = "";
    trigger.prepend(placeholder);
    const summary = label.lastElementChild;
    summary.textContent = " Claude Opus 5.5 High";
    const makeMenu = (owner) => {
      const menu = document.createElement("div");
      menu.setAttribute("role", "menu");
      menu.setAttribute("aria-labelledby", owner.id);
      menu.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") {
          event.stopPropagation();
          menu.remove();
        }
      });
      document.body.append(menu);
      return menu;
    };
    const addSubmenu = (menu, id, testId, title, populate) => {
      const row = document.createElement("div");
      row.id = id;
      row.dataset.testid = testId;
      row.textContent = title;
      row.setAttribute("role", "menuitem");
      row.setAttribute("aria-haspopup", "menu");
      row.tabIndex = -1;
      row.onkeydown = (event) => {
        if (event.key === "ArrowRight") {
          const submenu = makeMenu(row);
          setTimeout(() => populate(submenu), 60);
        }
      };
      menu.append(row);
      return row;
    };
    const close = () => {
      for (const menu of document.querySelectorAll("[role=menu]"))
        menu.remove();
      trigger.setAttribute("aria-expanded", "false");
    };
    trigger.onclick = () => {
      if (trigger.getAttribute("aria-expanded") === "true") return close();
      trigger.setAttribute("aria-expanded", "true");
      const menu = makeMenu(trigger);
      const panel = document.createElement("div");
      panel.dataset.testid = "model-selector-panel";
      menu.append(panel);
      const root = addSubmenu(
        panel,
        "orchestrator",
        "model-selector-orchestrator",
        "Orchestrator",
        (masters) => {
          for (const [index, name] of [
            "Gemini 4 Neon",
            "Claude Opus 5.5",
          ].entries()) {
            const master = addSubmenu(
              masters,
              "master-" + index,
              "orchestrator-picker-row",
              name,
              (levels) => {
                for (const level of index === 0
                  ? ["Low", "High", "Extra High"]
                  : ["Medium", "High"]) {
                  const row = document.createElement("div");
                  row.setAttribute("role", "menuitem");
                  const option = document.createElement("span");
                  option.dataset.testid = "orchestrator-picker-effort";
                  option.dataset.effort = level.toLowerCase().replace(" ", "_");
                  option.textContent = level;
                  row.append(option);
                  row.onclick = () => {
                    summary.textContent = " " + name + " " + level;
                    close();
                  };
                  levels.append(row);
                }
              },
            );
            master.dataset.modelBase = name;
            master.innerHTML =
              '<span><span></span><span class="shrink-0">Medium</span></span><span class="opacity-50"><svg width="12" height="12"><path d="M517.85-480L354.92-642.92q-8.31-8.31"/></svg></span>';
            master.firstElementChild.firstElementChild.textContent = name;
            master.onmouseenter = () => {
              const submenu = makeMenu(master);
              submenu.dataset.testid = "duplicate-effort-menu";
            };
            master.onclick = () => {
              summary.textContent = " " + name + " Medium";
              close();
            };
          }
        },
      );
      const arrow = document.createElement("span");
      arrow.dataset.testid = "orchestrator-chevron";
      arrow.innerHTML =
        '<svg width="12" height="12"><path d="M517.85-480l-184-184"/></svg>';
      root.append(arrow);
    };
  });
  await expect(trigger).toHaveText("Orchestrator Claude Opus 5.5 High", {
    useInnerText: true,
  });
  await trigger.click();
  const range = page.getByRole("slider", { name: "Reasoning effort" });
  await expect(range).toHaveAttribute("max", "1");
  await expect(range).toHaveAttribute("aria-valuetext", "High");
  const rootArrow = page.getByTestId("orchestrator-chevron");
  await expect(rootArrow).toBeHidden();
  await rootArrow.locator("..").press("ArrowRight");
  const claude = page
    .getByTestId("orchestrator-picker-row")
    .filter({ hasText: "Claude Opus" });
  await expect(claude.locator("svg")).toBeHidden();
  await expect(claude.getByText("Medium")).toBeHidden();
  await claude.hover();
  await expect(page.getByTestId("duplicate-effort-menu")).toHaveCount(0);
  await claude.press("ArrowRight");
  await expect(page.getByTestId("orchestrator-picker-effort")).toHaveCount(0);
  await claude.press("Enter");
  await expect(claude).toHaveCount(0);
  await expect(trigger).toHaveText("Orchestrator Claude Opus 5.5 Medium", {
    useInnerText: true,
  });
  await trigger.click();
  await expect(range).toHaveAttribute("max", "1");
  await expect(range).toHaveAttribute("aria-valuetext", "Medium");
  await range.focus();
  await range.press("End");
  await expect(range).toHaveAttribute("aria-valuetext", "High");
  await range.press("Enter");
  await expect(trigger).toHaveText("Orchestrator Claude Opus 5.5 High", {
    useInnerText: true,
  });
  await expect(range).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("the duplicate simple native effort submenu is hidden, and disabling restores it", async ({
  page,
}) => {
  await setup(page);
  await page.locator("[data-testid=model-selector-trigger]").click();
  const row = page
    .locator("[data-testid=model-selector-effort-group]")
    .first()
    .locator("..");
  await row.press("ArrowRight");
  await expect(
    page.locator("[data-testid=model-selector-effort-option]").first(),
  ).toBeHidden();
  await expect(
    page.locator("[data-testid=model-selector-panel]"),
  ).toBeVisible();
  await page.evaluate(() => window.__AGModelControls.destroy());
  await expect(
    page.locator("[data-testid=model-selector-effort-option]").first(),
  ).toBeVisible();
});
test("Swarm is independent of native effort and preserves the draft", async ({
  page,
}) => {
  await setup(page, true);
  const result = await page.evaluate(`(${team.verify.toString()})()`);
  expect(result.checks || result.passed.length).toBeGreaterThan(10);
});

test("Hydrogen ends at the native Extra stop with purple tone in the merged trigger", async ({
  page,
}) => {
  await setup(page, true);
  await page.evaluate(() =>
    window.fixture.external("Gemini 4 Hydrogen", "high"),
  );
  const trigger = page.getByTestId("model-selector-trigger");
  const slider = page.getByRole("slider");
  await trigger.click();
  await expect(slider).toHaveAttribute("max", "3");
  await expect(
    page.locator(".agpa-effort-dots [title=Extra]:last-child"),
  ).toHaveCount(1);
  await expect(trigger).not.toHaveAttribute("data-agpa-extra-effort");
  await slider.evaluate((input) => {
    input.value = "3";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator(".agpa-panel-effort")).toHaveAttribute(
    "data-agpa-extra-effort",
  );
  await expect(slider).toHaveCSS("--effort-color", "#a464f6");
  // Trigger stays steady while panel is open; committing via Enter updates trigger to Extra purple tone
  await expect(trigger).not.toHaveAttribute("data-agpa-extra-effort");
  await slider.focus();
  await slider.press("Enter");
  await expect(trigger).toHaveAttribute("data-agpa-extra-effort", "");
  await expect(trigger).toContainText("Extra");
  const extraTone = trigger.locator("[data-agpa-effort-tone=extra]");
  await expect(extraTone).toHaveCSS("color", "rgb(124, 58, 237)");
  await expect(extraTone).toHaveCSS("opacity", "1");
  // Dark mode switches Extra High to light lavender while preserving full opacity
  await page.evaluate(() => document.body.classList.add("theme-dark"));
  await expect(extraTone).toHaveCSS("color", "rgb(212, 177, 255)");
  await expect(extraTone).toHaveCSS("opacity", "1");
  await page.evaluate(() => document.body.classList.remove("theme-dark"));
  expect(await page.evaluate(() => window.fixture.selected.effort)).toBe(
    "xhigh",
  );
  expect(
    await page.evaluate(() =>
      window.fixture.editor.querySelector("[data-uri='slashCommand:swarm']"),
    ),
  ).toBeNull();
});
test("a slowly rendered native submenu still mounts the embedded effort dock", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const trigger = window.fixture.trigger,
      original = trigger.onclick;
    trigger.onclick = () => {
      original();
      const row = document
        .querySelector("[data-testid=model-selector-effort-group]")
        ?.closest("[role=menuitem]");
      if (row) {
        const handler = row.onkeydown;
        row.onkeydown = (e) => setTimeout(() => handler(e), 1200);
      }
    };
  });
  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();
  const range = page.locator(".agpa-panel-effort input[type=range]");
  await expect(range).toBeVisible({ timeout: 5000 });
  await range.focus();
  await range.press("Home");
  await range.press("Enter");
  await expect(trigger).toContainText("Low");
});

test("a transient submenu timeout does not permanently hide embedded effort controls", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const trigger = window.fixture.trigger,
      original = trigger.onclick;
    trigger.onclick = () => {
      original();
      const row = document
        .querySelector("[data-testid=model-selector-effort-group]")
        ?.closest("[role=menuitem]");
      if (row) {
        row.savedKeydown = row.onkeydown;
        row.onkeydown = () => {};
      }
    };
  });
  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();
  await page.waitForTimeout(3200);
  await trigger.click();
  await page.evaluate(() => {
    const trigger = window.fixture.trigger;
    const orig = trigger.onclick;
    trigger.onclick = () => {
      orig();
      const row = document
        .querySelector("[data-testid=model-selector-effort-group]")
        ?.closest("[role=menuitem]");
      if (row && row.savedKeydown) row.onkeydown = row.savedKeydown;
    };
  });
  await trigger.click();
  await expect(page.locator(".agpa-panel-effort")).toBeVisible();
});

test("the multi-agent control follows the draft and defaults to Swarm in a fresh composer", async ({
  page,
}) => {
  await setup(page, true);
  const primary = page.locator("[data-agpa-swarm-trigger]");
  const arrow = page.getByRole("button", { name: "Multi-agent modes" });
  const menu = page.getByRole("menu", { name: "Multi-agent modes" });
  const option = (name) => menu.getByRole("menuitemcheckbox", { name });
  const chip = (mode) => page.locator(`[data-uri="slashCommand:${mode}"]`);
  await expect(primary).toHaveText("🐝");
  await expect(primary).toHaveAttribute("aria-pressed", "false");
  await arrow.click();
  await expect(
    menu.getByText("Multi-agent modes", { exact: true }),
  ).toBeVisible();
  await expect(option("Swarm")).toBeFocused();
  await page.keyboard.press("Escape");
  await primary.click();
  await expect(primary).toHaveAttribute("aria-pressed", "true");
  await arrow.click();
  await expect(arrow).toHaveAttribute("aria-expanded", "true");
  await expect(option("Swarm")).toBeFocused();
  await expect(option("Swarm")).toHaveAttribute("aria-checked", "true");
  await option("Swarm").press("ArrowDown");
  await expect(option("Boost")).toBeFocused();
  await option("Boost").press("Enter");
  await expect(primary).toHaveText("🚀");
  await expect(primary).toHaveAccessibleName("Boost");
  await expect(chip("swarm")).toHaveCount(0);
  await arrow.click();
  await expect(option("Boost")).toBeFocused();
  await expect(option("Boost")).toHaveAttribute("aria-checked", "true");
  await option("Boost").press("ArrowDown");
  await expect(option("Teamwork")).toBeFocused();
  await expect(option("Teamwork").locator("img")).toHaveAttribute(
    "src",
    teamworkIcon,
  );
  await page.keyboard.press("Escape");
  await expect(arrow).toBeFocused();
  await expect(menu).toBeHidden();
  await arrow.click();
  await option("Teamwork").click();
  await expect(primary).toHaveAccessibleName("Teamwork");
  await expect(primary.locator("img")).toHaveAttribute("src", teamworkIcon);
  await expect(chip("boost")).toHaveCount(0);
  await arrow.click();
  await option("Swarm").click();
  await expect(primary).toHaveText("🐝");
  await expect(chip("teamwork")).toHaveCount(0);
  await arrow.click();
  await option("Boost").click();
  await expect(primary).toHaveText("🚀");
  await primary.click();
  await expect(primary).toHaveText("🐝");
  await expect(chip("boost")).toHaveCount(0);
  const draft = page.locator(".surface-composer [contenteditable=true]");
  await expect(draft).toContainText("Second paragraph.");
  await expect(
    draft.locator('[data-uri="file:/fixture/report.md"]'),
  ).toHaveCount(1);
  await arrow.click();
  await option("Teamwork").click();
  await expect(primary).toHaveAccessibleName("Teamwork");
  await expect(primary.locator("img")).toHaveAttribute("src", teamworkIcon);
  await page.evaluate(() => {
    const old = window.fixture.editor;
    old.replaceWith(old.cloneNode(false));
  });
  await expect(primary).toHaveText("🐝");
  await expect(primary).toHaveAccessibleName("Swarm");
  await expect(primary).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => window.fixture.getSends())).toBe(0);
});

test("embedded spring effort dock stays open on pointer tap/drag, keeps constant width, and commits on dismiss", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  await expect(trigger).toHaveAttribute("data-agpa-high-effort", "");
  await expect(page.locator(".agpa-effort-trigger")).toHaveCount(0);
  await trigger.click();
  const dock = page.locator(".agpa-panel-effort");
  await expect(dock).toBeVisible();
  await expect(dock).toHaveAttribute("data-agpa-high-effort", "");
  await expect(dock.locator(".agpa-effort-stop")).toHaveCount(3);
  await expect(dock.locator(".agpa-effort-thumb")).toBeVisible();
  const track = dock.locator(".agpa-effort-track");
  const box = await track.boundingBox();
  const dockBefore = await dock.boundingBox();
  const triggerBefore = await trigger.boundingBox();
  // Tap the first stop ("Low") on the embedded dock track — panel stays open & trigger stays steady
  await page.mouse.move(box.x + box.width * 0.16, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(dock).toBeVisible();
  await expect(dock.locator("input")).toHaveAttribute("aria-valuetext", "Low");
  await expect(dock).not.toHaveAttribute("data-agpa-high-effort");
  const triggerMid = await trigger.boundingBox();
  expect(Math.abs(triggerMid.x - triggerBefore.x)).toBeLessThan(0.5);
  expect(Math.abs(triggerMid.width - triggerBefore.width)).toBeLessThan(0.5);
  // Immediately drag from Low back to Medium without reopening
  await page.mouse.move(box.x + box.width * 0.16, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(dock).toBeVisible();
  await expect(dock.locator("input")).toHaveAttribute(
    "aria-valuetext",
    "Medium",
  );
  const dockAfter = await dock.boundingBox();
  expect(Math.abs(dockAfter.width - dockBefore.width)).toBeLessThan(0.5);
  expect(Math.abs(dockAfter.height - dockBefore.height)).toBeLessThan(0.5);
  // Clicking outside commits Medium and dismisses the model panel cleanly
  await page.mouse.click(640, 320);
  await expect(dock).toHaveCount(0);
  await expect(trigger).toContainText("Medium");
  expect(await page.evaluate(() => window.fixture.selected.effort)).toBe(
    "medium",
  );
  // Verify 4-stop model with "Extra High" label keeps constant width across stops
  await page.evaluate(() => {
    window.fixture.external("Gemini 4 Hydrogen", "high");
  });
  await trigger.click();
  await expect(dock).toBeVisible();
  await page.evaluate(() => {
    const lastStop = document.querySelector(".agpa-effort-stop:last-of-type");
    if (lastStop) {
      lastStop.textContent = "Extra High";
      lastStop.setAttribute("data-label", "Extra High");
    }
  });
  const widthOnHigh = (await dock.boundingBox()).width;
  const track4 = await track.boundingBox();
  await page.mouse.move(
    track4.x + track4.width * 0.88,
    track4.y + track4.height / 2,
  );
  await page.mouse.down();
  await page.mouse.up();
  await expect(dock).toHaveAttribute("data-agpa-extra-effort", "");
  await expect(dock).toBeVisible();
  const widthOnExtra = (await dock.boundingBox()).width;
  expect(Math.abs(widthOnExtra - widthOnHigh)).toBeLessThan(0.5);
  // Clicking trigger commits Extra and closes without reopening
  await trigger.click();
  await expect(dock).toHaveCount(0);
  await expect(trigger).toContainText("Extra");
  expect(await page.evaluate(() => window.fixture.selected.effort)).toBe(
    "xhigh",
  );
});

test("Settings Executor/Orchestrator pickers keep native chevrons, effort submenus, and steady width", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const trigger = document.createElement("button");
    trigger.id = "settings-executor-trigger";
    trigger.textContent = "Gemini 4 Hydrogen High";
    document.body.append(trigger);
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-labelledby", trigger.id);
    menu.style.display = "inline-flex";
    menu.style.flexDirection = "column";
    for (const [name, selected] of [
      ["Gemini 4 Neon", false],
      ["Gemini 4 Hydrogen", true],
    ]) {
      const row = document.createElement("div");
      row.setAttribute("role", "menuitem");
      row.dataset.testid = "orchestrator-picker-row";
      row.dataset.modelBase = name;
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.gap = "8px";
      row.innerHTML =
        '<span><span></span><span class="shrink-0">High</span></span><span class="tail"></span>';
      row.firstElementChild.firstElementChild.textContent = name;
      const tail = row.querySelector(".tail");
      const setChevron = () => {
        tail.innerHTML =
          '<svg width="12" height="12"><path d="M517.85-480l-184-184"/></svg>';
      };
      const setCheck = () => {
        tail.innerHTML = selected
          ? '<svg width="12" height="12"><path d="M2 6l3 3 5-5"/></svg>'
          : "";
      };
      setCheck();
      row.addEventListener("pointerenter", () => {
        setChevron();
        const sub = document.createElement("div");
        sub.setAttribute("role", "menu");
        sub.dataset.testid = "settings-effort-submenu";
        sub.innerHTML =
          '<div role="menuitem"><span data-testid="orchestrator-picker-effort">High</span></div>';
        document.body.append(sub);
      });
      row.addEventListener("pointerleave", () => {
        setCheck();
      });
      menu.append(row);
    }
    document.body.append(menu);
  });
  const menu = page.locator(
    '[role=menu][aria-labelledby="settings-executor-trigger"]',
  );
  const hydrogen = menu.locator('[data-model-base="Gemini 4 Hydrogen"]');
  const widthBefore = (await menu.boundingBox()).width;
  await expect(hydrogen.getByText("High")).toBeVisible();
  await hydrogen.hover();
  await expect(hydrogen.locator("svg")).toBeVisible();
  await expect(page.getByTestId("settings-effort-submenu")).toBeVisible();
  const widthOnHover = (await menu.boundingBox()).width;
  expect(Math.abs(widthOnHover - widthBefore)).toBeLessThan(0.5);
});

test("switching to another model row cancels pending effort preview and applies the target model", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();
  const dock = page.locator(".agpa-panel-effort");
  await expect(dock).toBeVisible();
  const track = dock.locator(".agpa-effort-track");
  const box = await track.boundingBox();
  // Preview Low on Gemini Fixture, then click Fixed (Thinking) row
  await page.mouse.move(box.x + box.width * 0.16, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(dock.locator("input")).toHaveAttribute("aria-valuetext", "Low");
  await page
    .locator("[data-testid=model-selector-item]")
    .filter({ hasText: "Fixed (Thinking)" })
    .click();
  await expect(dock).toHaveCount(0);
  await expect(trigger).toHaveText("Fixed (Thinking)");
  expect(await page.evaluate(() => window.fixture.selected.base)).toBe(
    "Fixed (Thinking)",
  );
});

test("Orchestrator honors Settings effort on selection and panel reopens cleanly after outside/trigger dismiss", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  await page.evaluate(() => {
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    const label = document.createElement("span");
    const summary = document.createElement("span");
    const setSelection = (base, suffix) => {
      label.replaceChildren(document.createTextNode(base), summary);
      summary.textContent = " " + suffix;
    };
    setSelection("Gemini 4 Neon", "Medium");
    trigger.replaceChildren(label);
    const close = () => {
      for (const menu of document.querySelectorAll("[role=menu]"))
        menu.remove();
      trigger.setAttribute("aria-expanded", "false");
    };
    // Simulate Base UI outside pointerdown dismissal on the document
    document.addEventListener("pointerdown", (event) => {
      if (trigger.getAttribute("aria-expanded") !== "true") return;
      const target = event.target;
      if (
        target instanceof Node &&
        (trigger.contains(target) || target.closest?.("[role=menu]"))
      )
        return;
      close();
    });
    const makeMenu = (owner) => {
      for (const existing of document.querySelectorAll("[role=menu]"))
        if (existing.getAttribute("aria-labelledby") === owner.id)
          existing.remove();
      const menu = document.createElement("div");
      menu.setAttribute("role", "menu");
      menu.setAttribute("data-open", "");
      if (owner.id) menu.setAttribute("aria-labelledby", owner.id);
      menu.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") {
          event.stopPropagation();
          menu.remove();
        }
      });
      document.body.append(menu);
      return menu;
    };
    const addSubmenu = (menu, id, testId, populate) => {
      const row = document.createElement("div");
      row.id = id;
      row.dataset.testid = testId;
      row.setAttribute("role", "menuitem");
      row.setAttribute("aria-haspopup", "menu");
      row.tabIndex = -1;
      row.onkeydown = (event) => {
        if (event.key === "ArrowRight") {
          const submenu = makeMenu(row);
          setTimeout(() => populate(submenu), 35);
        }
      };
      menu.append(row);
      return row;
    };
    trigger.onclick = () => {
      if (trigger.getAttribute("aria-expanded") === "true") return close();
      trigger.setAttribute("aria-expanded", "true");
      const menu = makeMenu(trigger);
      const panel = document.createElement("div");
      panel.dataset.testid = "model-selector-panel";
      menu.append(panel);
      const root = addSubmenu(
        panel,
        "orch-root",
        "model-selector-orchestrator",
        (masters) => {
          for (const [index, name] of [
            "Gemini 4 Neon",
            "Claude Opus 5.5",
          ].entries()) {
            const master = addSubmenu(
              masters,
              "orch-master-" + index,
              "orchestrator-picker-row",
              (levels) => {
                for (const level of ["Low", "Medium", "High", "Extra High"]) {
                  const row = document.createElement("div");
                  row.setAttribute("role", "menuitem");
                  const option = document.createElement("span");
                  option.dataset.testid = "orchestrator-picker-effort";
                  option.dataset.effort = level.toLowerCase().replace(" ", "_");
                  option.textContent = level;
                  row.append(option);
                  row.onclick = () => {
                    setSelection("Orchestrator", name + " " + level);
                    close();
                  };
                  levels.append(row);
                }
              },
            );
            master.dataset.modelBase = name;
            master.innerHTML =
              '<span><span></span><span class="shrink-0">Medium</span></span>';
            master.firstElementChild.firstElementChild.textContent = name;
            // Native master click defaults to Medium instead of Settings High
            master.onclick = () => {
              setSelection("Orchestrator", name + " Medium");
              close();
            };
          }
        },
      );
      // Display Settings-configured Orchestrator model + effort on the Orchestrator row
      root.innerHTML =
        '<span>Orchestrator</span><span>Gemini 4 Neon High</span><span data-tooltip-id="orch-new">New</span>';
    };
  });

  // 1. Open panel, open Orchestrator submenu, click Gemini 4 Neon -> honors Settings "High"
  await trigger.click();
  await page.getByTestId("model-selector-orchestrator").press("ArrowRight");
  const neonMaster = page
    .getByTestId("orchestrator-picker-row")
    .filter({ hasText: "Gemini 4 Neon" });
  await expect(neonMaster).toBeVisible();
  await neonMaster.click();
  await expect(trigger).toHaveText("Orchestrator Gemini 4 Neon High", {
    useInnerText: true,
  });

  // 2. Open panel, change Orchestrator effort to Extra High without shifting trigger, dismiss via outside pointerdown
  await trigger.click();
  const dock = page.locator(".agpa-panel-effort");
  await expect(dock).toBeVisible();
  const orchTriggerBefore = await trigger.boundingBox();
  const track = dock.locator(".agpa-effort-track");
  const box = await track.boundingBox();
  await page.mouse.move(box.x + box.width * 0.88, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(dock.locator("input")).toHaveAttribute(
    "aria-valuetext",
    "Extra High",
  );
  await expect(dock).toHaveAttribute("data-agpa-extra-effort", "");
  const orchTriggerAfter = await trigger.boundingBox();
  expect(Math.abs(orchTriggerAfter.x - orchTriggerBefore.x)).toBeLessThan(0.5);
  expect(
    Math.abs(orchTriggerAfter.width - orchTriggerBefore.width),
  ).toBeLessThan(0.5);
  await page.mouse.click(640, 320);
  await expect(dock).toHaveCount(0);
  await expect(trigger).toHaveText("Orchestrator Gemini 4 Neon Extra High", {
    useInnerText: true,
  });
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-agpa-effort-bridge",
  );

  // 3. Reopen panel immediately -> panel must be visible (not stuck invisible!) and show Extra High
  await trigger.click();
  const panel = page.getByTestId("model-selector-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("opacity", "1");
  await expect(dock).toBeVisible();
  await expect(dock.locator("input")).toHaveAttribute(
    "aria-valuetext",
    "Extra High",
  );

  // 4. Adjust effort to Low and dismiss by clicking trigger -> commits cleanly and reopens cleanly
  const box2 = await track.boundingBox();
  await page.mouse.move(box2.x + box2.width * 0.12, box2.y + box2.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await trigger.click();
  await expect(dock).toHaveCount(0);
  await expect(trigger).toHaveText("Orchestrator Gemini 4 Neon Low", {
    useInnerText: true,
  });
  await trigger.click();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("opacity", "1");
  await expect(dock.locator("input")).toHaveAttribute("aria-valuetext", "Low");
});

test("Orchestrator dual panel separates Orchestrator/Executor models & efforts and syncs bidirectionally with Settings", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  await page.evaluate(() => {
    localStorage.removeItem("agpa.orchestrator.settings.v1");
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    const label = document.createElement("span");
    const summary = document.createElement("span");
    const setSelection = (base, suffix) => {
      label.replaceChildren(document.createTextNode(base), summary);
      summary.textContent = " " + suffix;
    };
    setSelection("Orchestrator", "Gemini 4 Neon High");
    trigger.replaceChildren(label);

    const settingsState = {
      orchestrator: { model: "Gemini 4 Neon", effort: "High" },
      executor: { model: "Gemini 4 Hydrogen", effort: "High" },
    };
    window.__settingsState = settingsState;
    const roleCatalog = {
      orchestrator: [
        {
          base: "Gemini 4 Neon",
          levels: ["Low", "Medium", "High", "Extra High"],
        },
        {
          base: "Claude Opus 5.5",
          levels: ["Low", "Medium", "High", "Extra High"],
        },
      ],
      executor: [
        {
          base: "Gemini 4 Neon",
          levels: ["Low", "Medium", "High", "Extra High"],
        },
        {
          base: "Gemini 4 Hydrogen",
          levels: ["Low", "Medium", "High", "Extra High"],
        },
        { base: "Claude Sonnet 5.5", levels: ["Low", "Medium", "High"] },
      ],
    };

    const closeMenus = () => {
      for (const menu of document.querySelectorAll("[role=menu]"))
        menu.remove();
      trigger.setAttribute("aria-expanded", "false");
    };
    document.addEventListener("pointerdown", (event) => {
      if (trigger.getAttribute("aria-expanded") !== "true") return;
      const target = event.target;
      if (
        target instanceof Node &&
        (trigger.contains(target) || target.closest?.("[role=menu]"))
      )
        return;
      closeMenus();
    });

    const makeMenu = (owner) => {
      for (const existing of document.querySelectorAll("[role=menu]"))
        if (existing.getAttribute("aria-labelledby") === owner.id)
          existing.remove();
      const menu = document.createElement("div");
      menu.setAttribute("role", "menu");
      menu.setAttribute("data-open", "");
      if (owner.id) menu.setAttribute("aria-labelledby", owner.id);
      menu.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") {
          event.stopPropagation();
          menu.remove();
        }
      });
      document.body.append(menu);
      return menu;
    };

    const populateRoleMenu = (menu, role, onPick) => {
      for (const [index, entry] of roleCatalog[role].entries()) {
        const row = document.createElement("div");
        row.id = `${role}-row-${index}`;
        row.dataset.testid = "orchestrator-picker-row";
        row.dataset.modelBase = entry.base;
        row.setAttribute("role", "menuitem");
        row.setAttribute("aria-haspopup", "menu");
        row.tabIndex = -1;
        row.textContent = entry.base;
        row.onkeydown = (event) => {
          if (event.key !== "ArrowRight") return;
          const sub = makeMenu(row);
          for (const lvl of entry.levels) {
            const item = document.createElement("div");
            item.setAttribute("role", "menuitem");
            const opt = document.createElement("span");
            opt.dataset.testid = "orchestrator-picker-effort";
            opt.dataset.effort = lvl.toLowerCase().replace(" ", "_");
            opt.textContent = lvl;
            item.append(opt);
            item.onclick = () => {
              onPick(entry.base, lvl);
              sub.remove();
              menu.remove();
            };
            sub.append(item);
          }
        };
        row.onclick = () => {
          onPick(entry.base, "Medium");
          menu.remove();
        };
        menu.append(row);
      }
    };

    // Native Settings button + Models settings dialog
    const settingsBtn = document.createElement("button");
    settingsBtn.dataset.testid = "settings-button";
    settingsBtn.textContent = "Settings";
    document.body.append(settingsBtn);
    const titlebar = document.createElement("div");
    titlebar.dataset.testid = "pane-titlebar-toolbar";
    const titleInset = document.createElement("div");
    titleInset.id = "fixture-titlebar-inset";
    titleInset.className = "absolute inset-0";
    titlebar.append(titleInset);
    document.body.append(titlebar);
    settingsBtn.onclick = () => {
      // Simulate real Base UI popover trap: clicking Settings while model panel is still open is ignored.
      if (document.querySelector("[data-testid=model-selector-panel]")) return;
      const existing = document.querySelector(".settings-portal");
      if (existing) {
        existing.remove();
        return;
      }
      const portal = document.createElement("div");
      portal.className = "settings-portal";
      const nestedBackdropShell = document.createElement("div");
      const backdrop = document.createElement("div");
      backdrop.className = "fixed inset-0 bg-black/50";
      nestedBackdropShell.append(backdrop);
      const positioner = document.createElement("div");
      positioner.className = "fixed inset-0 flex";
      const dialog = document.createElement("div");
      dialog.setAttribute("role", "dialog");
      const closeBtn = document.createElement("button");
      closeBtn.setAttribute("aria-label", "Close");
      closeBtn.textContent = "×";
      closeBtn.onclick = () => portal.remove();
      const modelsNav = document.createElement("button");
      modelsNav.dataset.testid = "settings-nav-item-Models";
      modelsNav.textContent = "Models";
      const body = document.createElement("div");
      dialog.append(closeBtn, modelsNav, body);
      positioner.append(dialog);
      portal.append(nestedBackdropShell, positioner);
      document.body.append(portal);
      if (document.documentElement.hasAttribute("data-agpa-settings-bridge")) {
        window.__bridgeBackdropOpacity = getComputedStyle(backdrop).opacity;
        const titleBtn = document.querySelector("#fixture-titlebar-inset");
        if (titleBtn) {
          window.__bridgeTitlebarOpacity = getComputedStyle(titleBtn).opacity;
        }
      }
      modelsNav.onclick = () => {
        body.innerHTML = "";
        for (const [role, title] of [
          ["orchestrator", "Orchestrator模型"],
          ["executor", "Executor模型"],
        ]) {
          const row = document.createElement("div");
          const heading = document.createElement("strong");
          heading.textContent = title;
          const btn = document.createElement("button");
          btn.id = `settings-${role}-picker`;
          btn.setAttribute("aria-haspopup", "menu");
          btn.setAttribute("aria-expanded", "false");
          const paint = () => {
            btn.textContent = `${settingsState[role].model} ${settingsState[role].effort}`;
          };
          paint();
          btn.onclick = () => {
            if (btn.getAttribute("aria-expanded") === "true") {
              for (const m of document.querySelectorAll("[role=menu]"))
                m.remove();
              btn.setAttribute("aria-expanded", "false");
              return;
            }
            btn.setAttribute("aria-expanded", "true");
            const menu = makeMenu(btn);
            populateRoleMenu(menu, role, (model, effort) => {
              settingsState[role] = { model, effort };
              paint();
              btn.setAttribute("aria-expanded", "false");
            });
          };
          row.append(heading, btn);
          body.append(row);
        }
      };
    };

    // Composer model selector panel
    trigger.onclick = () => {
      if (trigger.getAttribute("aria-expanded") === "true") return closeMenus();
      trigger.setAttribute("aria-expanded", "true");
      const menu = makeMenu(trigger);
      const panel = document.createElement("div");
      panel.dataset.testid = "model-selector-panel";
      menu.append(panel);
      const root = document.createElement("div");
      root.id = "dual-orch-root";
      root.dataset.testid = "model-selector-orchestrator";
      root.setAttribute("role", "menuitem");
      root.setAttribute("aria-haspopup", "menu");
      root.tabIndex = -1;
      root.innerHTML = `<span>Orchestrator</span><span>${settingsState.orchestrator.model} ${settingsState.orchestrator.effort}</span>`;
      root.onkeydown = (event) => {
        if (event.key !== "ArrowRight") return;
        const masters = makeMenu(root);
        populateRoleMenu(masters, "orchestrator", (model, effort) => {
          setSelection("Orchestrator", `${model} ${effort}`);
          closeMenus();
        });
      };
      panel.append(root);
    };
  });

  // Wait for proactive silent Settings probe to discover Executor + Orchestrator models
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__AGModelControls.status().orchestratorSettings.executor.model,
      ),
    )
    .toBe("Gemini 4 Hydrogen");
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-agpa-settings-bridge",
  );

  // Open model panel -> both Orchestrator and Executor sections render with model names & spring docks
  await trigger.click();
  const orchBlock = page.locator('[data-agpa-role="orchestrator"]');
  const execBlock = page.locator('[data-agpa-role="executor"]');
  await expect(orchBlock).toBeVisible();
  await expect(execBlock).toBeVisible();
  await expect(orchBlock.locator(".agpa-role-model-btn")).toContainText(
    "Gemini 4 Neon",
  );
  await expect(execBlock.locator(".agpa-role-model-btn")).toContainText(
    "Gemini 4 Hydrogen",
  );
  await expect(execBlock.locator(".agpa-effort-stop")).toHaveCount(4);

  // Switch Executor model inline to Claude Sonnet 5.5 (3 stops: Low/Medium/High) and select Medium
  await execBlock.locator(".agpa-role-model-btn").click();
  await execBlock
    .locator('.agpa-role-model-option[data-model-base="Claude Sonnet 5.5"]')
    .click();
  await expect(execBlock.locator(".agpa-role-model-btn")).toContainText(
    "Claude Sonnet 5.5",
  );
  await expect(execBlock.locator(".agpa-effort-stop")).toHaveCount(3);
  const execBox = await execBlock.locator(".agpa-effort-track").boundingBox();
  await page.mouse.move(
    execBox.x + execBox.width * 0.5,
    execBox.y + execBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.up();
  await expect(execBlock.locator("input")).toHaveAttribute(
    "aria-valuetext",
    "Medium",
  );

  // Switch Orchestrator model inline to Claude Opus 5.5 and select Extra High
  await orchBlock.locator(".agpa-role-model-btn").click();
  await orchBlock
    .locator('.agpa-role-model-option[data-model-base="Claude Opus 5.5"]')
    .click();
  const orchBox = await orchBlock.locator(".agpa-effort-track").boundingBox();
  await page.mouse.move(
    orchBox.x + orchBox.width * 0.88,
    orchBox.y + orchBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.up();
  await expect(orchBlock.locator("input")).toHaveAttribute(
    "aria-valuetext",
    "Extra High",
  );

  // Dismiss via outside click -> updates active conversation AND syncs both roles back to Settings!
  await page.mouse.click(640, 320);
  await expect(trigger).toHaveText("Orchestrator Claude Opus 5.5 Extra High", {
    useInnerText: true,
  });
  await expect
    .poll(() => page.evaluate(() => window.__settingsState))
    .toEqual({
      orchestrator: { model: "Claude Opus 5.5", effort: "Extra High" },
      executor: { model: "Claude Sonnet 5.5", effort: "Medium" },
    });
  await expect(page.locator("[role=dialog]")).toHaveCount(0);

  // Now change Executor inside Settings manually -> verify Panel reflects it immediately!
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-nav-item-Models").click();
  await page.locator("#settings-executor-picker").click();
  const execRow = page.locator(
    '[data-testid="orchestrator-picker-row"][data-model-base="Gemini 4 Neon"]',
  );
  await execRow.press("ArrowRight");
  await page
    .locator('[data-testid="orchestrator-picker-effort"]')
    .filter({ hasText: /^Low$/ })
    .click();
  await expect(page.locator("#settings-executor-picker")).toHaveText(
    "Gemini 4 Neon Low",
  );
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("[role=dialog]")).toHaveCount(0);

  await trigger.click();
  await expect(execBlock.locator(".agpa-role-model-btn")).toContainText(
    "Gemini 4 Neon",
  );
  await expect(execBlock.locator("input")).toHaveAttribute(
    "aria-valuetext",
    "Low",
  );

  // Change ONLY Executor effort and dismiss via outside click -> waits for panel close then syncs!
  await execBlock
    .locator(".agpa-effort-stop")
    .filter({ hasText: /^Extra$/ })
    .click({ force: true });
  await page.mouse.click(640, 320);
  await expect
    .poll(() => page.evaluate(() => window.__settingsState.executor))
    .toEqual({ model: "Gemini 4 Neon", effort: "Extra High" });
  expect(await page.evaluate(() => window.__bridgeBackdropOpacity)).toBe("0");
  expect(await page.evaluate(() => window.__bridgeTitlebarOpacity)).toBe("1");
});

test("composer footer without permissions trigger keeps model trigger and Swarm on one horizontal row", async ({
  page,
}) => {
  await setup(page, true);
  await page.evaluate(() => {
    document
      .querySelector("[data-testid=permissions-selector-trigger]")
      ?.remove();
    for (const node of document.querySelectorAll(
      "[data-agpa-composer-footer],[data-agpa-footer-flat],[data-agpa-footer-model],[data-agpa-footer-permission],[data-agpa-footer-tail]",
    )) {
      node.removeAttribute("data-agpa-composer-footer");
      node.removeAttribute("data-agpa-footer-flat");
      node.removeAttribute("data-agpa-footer-model");
      node.removeAttribute("data-agpa-footer-permission");
      node.removeAttribute("data-agpa-footer-tail");
    }
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    trigger.setAttribute("aria-label", "reflow-check");
  });
  await expect(page.locator(".agpa-multi-agent")).toBeVisible();
  await expect(page.locator("[data-agpa-composer-footer]")).toHaveCount(1);
  const geometry = await page.evaluate(() => {
    const add = document.getElementById("add").getBoundingClientRect();
    const model = document
      .querySelector("[data-testid=model-selector-trigger]")
      .getBoundingClientRect();
    const swarm = document
      .querySelector(".agpa-multi-agent")
      .getBoundingClientRect();
    const mic = document.getElementById("mic").getBoundingClientRect();
    return {
      addCenterY: add.top + add.height / 2,
      modelCenterY: model.top + model.height / 2,
      swarmCenterY: swarm.top + swarm.height / 2,
      micCenterY: mic.top + mic.height / 2,
      addRight: add.right,
      modelLeft: model.left,
      modelRight: model.right,
      swarmLeft: swarm.left,
      swarmRight: swarm.right,
      micLeft: mic.left,
    };
  });
  expect(Math.abs(geometry.modelCenterY - geometry.addCenterY)).toBeLessThan(6);
  expect(Math.abs(geometry.swarmCenterY - geometry.modelCenterY)).toBeLessThan(
    6,
  );
  expect(Math.abs(geometry.micCenterY - geometry.modelCenterY)).toBeLessThan(6);
  expect(geometry.swarmLeft).toBeGreaterThanOrEqual(geometry.addRight - 1);
  expect(geometry.modelLeft).toBeGreaterThanOrEqual(geometry.swarmRight - 1);
  expect(geometry.micLeft).toBeGreaterThanOrEqual(geometry.modelRight - 1);
});

test("parenthesized Orchestrator (Neon) shows dual Orchestrator and Executor panel synced with Settings", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    localStorage.removeItem("agpa.orchestrator.settings.v1");
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    const settingsBtn = document.createElement("button");
    settingsBtn.dataset.testid = "settings-button";
    settingsBtn.textContent = "Settings";
    document.body.append(settingsBtn);
    const titlebar = document.createElement("div");
    titlebar.dataset.testid = "pane-titlebar-toolbar";
    const titleInset = document.createElement("div");
    titleInset.id = "fixture-titlebar-inset";
    titleInset.className = "absolute inset-0";
    titlebar.append(titleInset);
    document.body.append(titlebar);

    const state = {
      settingsOrchModel: "Gemini 4 Neon",
      settingsOrchEffort: "High",
      settingsExecModel: "Gemini 4 Hydrogen",
      settingsExecEffort: "High",
    };
    globalThis.__flatOrchState = state;

    const roleCatalog = {
      orchestrator: [
        {
          base: "Gemini 4 Neon",
          levels: ["Low", "Medium", "High", "Extra High"],
        },
        {
          base: "Claude Opus 5.5",
          levels: ["Low", "Medium", "High"],
        },
      ],
      executor: [
        {
          base: "Gemini 4 Hydrogen",
          levels: ["Low", "Medium", "High", "Extra High"],
        },
        {
          base: "Claude Sonnet 5.5",
          levels: ["Low", "Medium", "High"],
        },
      ],
    };

    const makeMenu = (owner) => {
      for (const existing of document.querySelectorAll("[role=menu]"))
        if (existing.getAttribute("aria-labelledby") === owner.id)
          existing.remove();
      const menu = document.createElement("div");
      menu.setAttribute("role", "menu");
      menu.setAttribute("data-open", "");
      if (owner.id) menu.setAttribute("aria-labelledby", owner.id);
      menu.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") {
          event.stopPropagation();
          menu.remove();
        }
      });
      document.body.append(menu);
      return menu;
    };

    const populateRoleMenu = (menu, role, onPick) => {
      for (const [index, entry] of roleCatalog[role].entries()) {
        const row = document.createElement("div");
        row.id = `flat-${role}-row-${index}`;
        row.setAttribute("role", "menuitem");
        row.setAttribute("aria-haspopup", "menu");
        row.tabIndex = -1;
        row.textContent = entry.base;
        row.onkeydown = (event) => {
          if (event.key !== "ArrowRight") return;
          const sub = makeMenu(row);
          for (const lvl of entry.levels) {
            const item = document.createElement("div");
            item.setAttribute("role", "menuitemradio");
            item.textContent = lvl;
            item.onclick = () => {
              onPick(entry.base, lvl);
              sub.remove();
              menu.remove();
            };
            sub.append(item);
          }
        };
        menu.append(row);
      }
    };

    settingsBtn.onclick = () => {
      if (document.querySelector("[role=dialog]")) return;
      const dialog = document.createElement("div");
      dialog.setAttribute("role", "dialog");
      const nav = document.createElement("button");
      nav.dataset.testid = "settings-nav-item-Models";
      nav.textContent = "Models";
      const close = document.createElement("button");
      close.setAttribute("aria-label", "Close");
      close.onclick = () => dialog.remove();
      const content = document.createElement("div");
      nav.onclick = () => {
        content.innerHTML = "";
        for (const [role, title, id, getLabel, onPick] of [
          [
            "orchestrator",
            "Orchestrator模型",
            "flat-settings-orch",
            () => `${state.settingsOrchModel} ${state.settingsOrchEffort}`,
            (m, l) => {
              state.settingsOrchModel = m;
              state.settingsOrchEffort = l;
            },
          ],
          [
            "executor",
            "Executor模型",
            "flat-settings-exec",
            () => `${state.settingsExecModel} ${state.settingsExecEffort}`,
            (m, l) => {
              state.settingsExecModel = m;
              state.settingsExecEffort = l;
            },
          ],
        ]) {
          const card = document.createElement("div");
          const heading = document.createElement("div");
          heading.textContent = title;
          const picker = document.createElement("button");
          picker.id = id;
          picker.setAttribute("aria-haspopup", "menu");
          picker.textContent = getLabel();
          picker.onclick = () => {
            const menu = makeMenu(picker);
            populateRoleMenu(menu, role, (m, l) => {
              onPick(m, l);
              picker.textContent = getLabel();
            });
          };
          card.append(heading, picker);
          content.append(card);
        }
      };
      dialog.append(nav, close, content);
      document.body.append(dialog);
    };

    trigger.innerHTML = "<span>Orchestrator (Neon)</span>";
    trigger.setAttribute("aria-expanded", "false");
    trigger.onclick = () => {
      const existing = document.querySelector(
        "[data-testid=model-selector-panel]",
      );
      if (existing) {
        existing.closest("[role=menu]")?.remove();
        trigger.setAttribute("aria-expanded", "false");
        return;
      }
      const wrapper = makeMenu({ id: "flat-panel" });
      const panel = document.createElement("div");
      panel.dataset.testid = "model-selector-panel";
      const header = document.createElement("div");
      header.dataset.testid = "model-selector-header";
      header.textContent = "Models";
      const list = document.createElement("div");
      const item = document.createElement("div");
      item.setAttribute("role", "menuitem");
      item.setAttribute("aria-checked", "true");
      item.innerHTML =
        '<span data-testid="model-selector-item">Orchestrator (Neon)</span>';
      list.append(item);
      panel.append(header, list);
      wrapper.append(panel);
      trigger.setAttribute("aria-expanded", "true");
    };
  });

  // Wait for silent Settings probe to populate both roles
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__AGModelControls.status().orchestratorSettings.executor
            .model,
      ),
    )
    .toBe("Gemini 4 Hydrogen");

  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();

  const orchBlock = page.locator(
    '.agpa-panel-effort[data-agpa-dual-effort] .agpa-effort-role[data-agpa-role="orchestrator"]',
  );
  const execBlock = page.locator(
    '.agpa-panel-effort[data-agpa-dual-effort] .agpa-effort-role[data-agpa-role="executor"]',
  );
  await expect(orchBlock).toBeVisible();
  await expect(execBlock).toBeVisible();
  await expect(orchBlock.locator(".agpa-role-model-btn")).toContainText(
    "Gemini 4 Neon",
  );
  await expect(execBlock.locator(".agpa-role-model-btn")).toContainText(
    "Gemini 4 Hydrogen",
  );

  // Switch Orchestrator effort to Extra High and Executor model to Claude Sonnet 5.5 -> Medium
  await orchBlock
    .locator(".agpa-effort-stop")
    .filter({ hasText: /^Extra$/ })
    .click({ force: true });
  await execBlock.locator(".agpa-role-model-btn").click();
  await execBlock
    .locator('.agpa-role-model-option[data-model-base="Claude Sonnet 5.5"]')
    .click();
  await execBlock
    .locator(".agpa-effort-stop")
    .filter({ hasText: /^Medium$/ })
    .click({ force: true });

  await trigger.click();

  await expect
    .poll(() => page.evaluate(() => globalThis.__flatOrchState))
    .toEqual({
      settingsOrchModel: "Gemini 4 Neon",
      settingsOrchEffort: "Extra High",
      settingsExecModel: "Claude Sonnet 5.5",
      settingsExecEffort: "Medium",
    });
});

test("reposition on scroll or resize keeps thumb aligned with High instead of snapping to Low", async ({
  page,
}) => {
  await setup(page);
  const trigger = page.getByTestId("model-selector-trigger");
  await trigger.click();

  const thumb = page.locator(".agpa-panel-effort .agpa-effort-thumb");
  const highStop = page
    .locator(".agpa-panel-effort .agpa-effort-stop")
    .filter({ hasText: /^High$/ });
  await expect(highStop).toHaveAttribute("data-active", "");

  // Trigger scroll and resize events while open (simulating chat autoscroll / window resize)
  await page.evaluate(() => {
    window.dispatchEvent(new Event("scroll", { bubbles: true }));
    window.dispatchEvent(new Event("resize"));
  });

  await expect
    .poll(async () => {
      const [tBox, hBox] = await Promise.all([
        thumb.boundingBox(),
        highStop.boundingBox(),
      ]);
      return Math.abs(tBox.x - hBox.x);
    })
    .toBeLessThan(4);
});

test("narrow composer footer uses a natural two-row flow without jumping model above tools or stranding tail controls", async ({
  page,
}) => {
  await setup(page, true);
  await page.evaluate(() => {
    const footer = document.querySelector("[data-agpa-composer-footer]");
    footer.style.justifyContent = "space-between";
    const ctx = document.createElement("button");
    ctx.className = "agpa-context-pill";
    ctx.style.order = "12";
    ctx.style.width = "28px";
    ctx.textContent = "○";
    const speed = document.createElement("button");
    speed.className = "agpa-speed-pill";
    speed.style.order = "14";
    speed.innerHTML =
      '<svg width="14" height="14"></svg><span class="agpa-speed-pill-val">92.7 tok/s</span>';
    footer.append(ctx, speed);
    footer.style.width = "560px";
  });

  // When a single row still has room (560px), keep speed text visible on ONE row
  await expect(page.locator(".agpa-speed-pill-val")).toBeVisible();
  const singleRow = await page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    return {
      addTop: box("#add").top,
      modelTop: box("[data-agpa-footer-model]").top,
      tailTop: box("[data-agpa-footer-tail]").top,
    };
  });
  expect(Math.abs(singleRow.addTop - singleRow.modelTop)).toBeLessThan(6);
  expect(Math.abs(singleRow.addTop - singleRow.tailTop)).toBeLessThan(6);

  // When single row runs out of space (360px): switch directly to 2 rows (speed stays visible on Row 1 right)
  await page.evaluate(() => {
    document.querySelector("[data-agpa-composer-footer]").style.width = "360px";
  });
  await page.waitForTimeout(300);
  const narrow = await page.evaluate(() => {
    const f = document
      .querySelector("[data-agpa-composer-footer]")
      .getBoundingClientRect();
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    return {
      footer: f,
      add: box("#add"),
      swarm: box(".agpa-multi-agent"),
      ctx: box(".agpa-context-pill"),
      speed: box(".agpa-speed-pill"),
      speedValVisible: document
        .querySelector(".agpa-speed-pill-val")
        .checkVisibility(),
      model: box("[data-agpa-footer-model]"),
      perm: box("[data-agpa-footer-permission]"),
      tail: box("[data-agpa-footer-tail]"),
    };
  });

  // Row 1: + & Swarm on the left; Context ring & Speed pill flush right
  expect(narrow.add.left - narrow.footer.left).toBeLessThan(4);
  expect(Math.abs(narrow.add.top - narrow.swarm.top)).toBeLessThan(6);
  expect(Math.abs(narrow.add.top - narrow.ctx.top)).toBeLessThan(6);
  expect(Math.abs(narrow.add.top - narrow.speed.top)).toBeLessThan(6);
  expect(narrow.swarm.left - narrow.add.right).toBeLessThan(12);
  expect(narrow.ctx.left).toBeGreaterThan(narrow.swarm.right + 10);
  expect(narrow.footer.right - narrow.speed.right).toBeLessThan(4);
  expect(narrow.speedValVisible).toBe(true);

  // Row 2: Model sits BELOW tools on the left; Permission sits right beside Tail anchored bottom-right
  expect(narrow.model.top).toBeGreaterThan(narrow.add.bottom - 2);
  expect(narrow.model.left - narrow.footer.left).toBeLessThan(4);
  expect(Math.abs(narrow.model.top - narrow.perm.top)).toBeLessThan(6);
  expect(Math.abs(narrow.model.top - narrow.tail.top)).toBeLessThan(6);
  expect(narrow.tail.left - narrow.perm.right).toBeLessThan(12);
  expect(narrow.footer.right - narrow.tail.right).toBeLessThan(4);

  // Progressive 4-tier compaction below 400px:
  // Tier 0: full model + "自动" visible
  // Tier 1: collapse "自动" first, keep full model name
  // Tier 2: shorten model prefix (Gemini 4 -> Neon/Carbon/Hydrogen, Orchestrator -> Orc ..., Claude -> Opus/Sonnet), keep effort
  // Tier 3: ellipsize only the model name while keeping effort 100% unclipped
  await page.evaluate(() => {
    const s = document.createElement("style");
    s.textContent =
      "@container input-footer (max-width: 400px) { [data-testid=permissions-selector-trigger] { width: 28px; padding-inline: 0; } [data-testid=permissions-selector-trigger] .perm-label { display: none; } }";
    document.head.append(s);
    const perm = document.querySelector(
      "[data-testid=permissions-selector-trigger]",
    );
    perm.innerHTML =
      '<svg width="14" height="14"></svg><span class="perm-label">自动</span>';
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    const setModel = (base, effort) => {
      const span = document.createElement("span");
      span.textContent = base;
      if (effort) {
        const eff = document.createElement("span");
        eff.textContent = " " + effort;
        span.append(eff);
      }
      trigger.replaceChildren(span);
    };
    window.__setNarrowModel = setModel;
    setModel("Gemini 4 Neon", "High");
    document.querySelector("[data-agpa-composer-footer]").style.width = "390px";
  });

  // Tier 0: plenty of room -> "自动" expanded and full "Gemini 4 Neon" kept
  await expect(
    page.locator("[data-testid=permissions-selector-trigger]"),
  ).toHaveAttribute("data-agpa-perm-expanded", "");
  await expect(
    page.locator("[data-testid=permissions-selector-trigger] .perm-label"),
  ).toBeVisible();
  await expect(
    page.locator("[data-testid=model-selector-trigger]"),
  ).not.toHaveAttribute("data-agpa-model-compact-mode", "compact");

  // Verify expanded permission box expands past native 28px width and never overlaps tail
  const permBoxCheck = await page.evaluate(() => {
    const p = document
      .querySelector("[data-agpa-footer-permission]")
      .getBoundingClientRect();
    const label = document
      .querySelector("[data-testid=permissions-selector-trigger] .perm-label")
      .getBoundingClientRect();
    const tail = document
      .querySelector("[data-agpa-footer-tail]")
      .getBoundingClientRect();
    return {
      permWidth: p.width,
      labelFitsInsideButton: label.right <= p.right + 1,
      gapToTail: tail.left - p.right,
    };
  });
  expect(permBoxCheck.permWidth).toBeGreaterThan(44);
  expect(permBoxCheck.labelFitsInsideButton).toBe(true);
  expect(permBoxCheck.gapToTail).toBeGreaterThanOrEqual(3);

  // Tier 1: compute exact midpoint between Tier 0 (full perm) and Tier 1 (icon-only perm)
  // so this test is immune to macOS vs Linux CI font-metric differences
  const widths = await page.evaluate(() => {
    const m = document
      .querySelector("[data-agpa-footer-model]")
      .getBoundingClientRect().width;
    const p = document
      .querySelector("[data-agpa-footer-permission]")
      .getBoundingClientRect().width;
    const t = document
      .querySelector("[data-agpa-footer-tail]")
      .getBoundingClientRect().width;
    return {
      tier1: Math.round(m + t + 32 + 14 + Math.max(8, (p - 32) * 0.45)),
      tier2: Math.round(m + t + 10),
      tier3: Math.round(t + 32 + 14 + 76),
    };
  });
  await page.evaluate((w) => {
    document.querySelector("[data-agpa-composer-footer]").style.width =
      w + "px";
  }, widths.tier1);
  await expect(
    page.locator("[data-testid=permissions-selector-trigger] .perm-label"),
  ).toBeHidden();
  await expect(
    page.locator("[data-testid=model-selector-trigger]"),
  ).not.toHaveAttribute("data-agpa-model-compact-mode", "compact");

  // Tier 2: shrink further -> shorten model prefix while preserving variant & effort
  await page.evaluate((w) => {
    document.querySelector("[data-agpa-composer-footer]").style.width =
      w + "px";
  }, widths.tier2);
  await expect(
    page.locator("[data-testid=model-selector-trigger]"),
  ).toHaveAttribute("data-agpa-model-compact-mode", "compact");
  await expect(page.locator(".agpa-compact-name")).toHaveText("Neon");
  await expect(page.locator(".agpa-compact-effort")).toHaveText("High");

  // Verify Orchestrator, Gemini (versioned & unversioned), Claude, and third-party vendor stripping rules
  for (const [base, effort, expectedName, expectedEffort] of [
    ["Gemini Neon", "High", "Neon", "High"],
    ["Gemini Carbon", "Medium", "Carbon", "Medium"],
    ["Gemini Helium", "High", "Helium", "High"],
    ["Gemini Hydrogen", "Extra High", "Hydrogen", "ExHigh"],
    ["Gemini 4 Carbon", "Medium", "Carbon", "Medium"],
    ["Gemini 4 Hydrogen", "Extra High", "Hydrogen", "ExHigh"],
    ["Orchestrator", "Gemini Neon High", "Orc Neon", "High"],
    ["Orchestrator", "Gemini 4 Neon High", "Orc Neon", "High"],
    ["Orchestrator", "Gemini 4 Hydrogen High", "Orc Hydrogen", "High"],
    ["Claude Opus 5.5", "High", "Opus", "High"],
    ["Claude Sonnet 5.5", "Medium", "Sonnet", "Medium"],
    ["Anthropic Claude Opus 5.5", "High", "Opus", "High"],
    ["OpenAI GPT-5.2", "High", "GPT-5.2", "High"],
    ["DeepSeek R1", "High", "R1", "High"],
  ]) {
    await page.evaluate(
      ([b, e]) => window.__setNarrowModel(b, e),
      [base, effort],
    );
    await expect(page.locator(".agpa-compact-name")).toHaveText(expectedName);
    await expect(page.locator(".agpa-compact-effort")).toHaveText(
      expectedEffort,
    );
  }

  // Tier 3: ultra-narrow -> only model name ellipsizes, effort stays 100% unclipped
  await page.evaluate((w) => {
    window.__setNarrowModel("Orchestrator", "Gemini 4 Hydrogen High");
    document.querySelector("[data-agpa-composer-footer]").style.width =
      w + "px";
  }, widths.tier3);
  const tier3 = await page.evaluate(() => {
    const name = document.querySelector(".agpa-compact-name");
    const eff = document.querySelector(".agpa-compact-effort");
    return {
      nameClipped: name.scrollWidth > name.clientWidth,
      nameEllipsis: getComputedStyle(name).textOverflow === "ellipsis",
      effortClipped: eff.scrollWidth > eff.clientWidth + 1,
      effortText: eff.textContent,
    };
  });
  expect(tier3.nameEllipsis).toBe(true);
  expect(tier3.nameClipped).toBe(true);
  expect(tier3.effortClipped).toBe(false);
  expect(tier3.effortText).toBe("High");
});

test("localized official i18n effort labels (e.g. 高 / 超高) receive primary/extra accent tones", async ({
  page,
}) => {
  await setup(page, true);
  await page.evaluate(() => {
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    const label = trigger.querySelector(":scope > span:not([data-icon])");
    const suffix = label.querySelector(
      ":scope > span:not([data-agpa-effort-ui])",
    );
    suffix.textContent = "高";
  });
  const trigger = page.locator("[data-testid=model-selector-trigger]");
  await expect(trigger).toHaveAttribute("data-agpa-high-effort", "");
  await expect(trigger.locator("[data-agpa-effort-tone]")).toHaveAttribute(
    "data-agpa-effort-tone",
    "high",
  );

  await page.evaluate(() => {
    const triggerEl = document.querySelector(
      "[data-testid=model-selector-trigger]",
    );
    const label = triggerEl.querySelector(":scope > span:not([data-icon])");
    const suffix = label.querySelector(
      ":scope > span:not([data-agpa-effort-ui])",
    );
    suffix.textContent = "超高";
  });
  await expect(trigger).toHaveAttribute("data-agpa-extra-effort", "");
  await expect(trigger.locator("[data-agpa-effort-tone]")).toHaveAttribute(
    "data-agpa-effort-tone",
    "extra",
  );
});
