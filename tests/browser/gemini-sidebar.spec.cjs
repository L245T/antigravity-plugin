"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const i18nCode = fs.readFileSync(path.join(root, "common/i18n.js"), "utf8");
const locales = JSON.parse(
  fs.readFileSync(path.join(root, "common/locales.json"), "utf8"),
);
const shortcutsCfg = require(path.join(root, "common/shortcut-config.cjs"));
const { externalURL } = require(path.join(root, "common/gemini-links.cjs"));
const switchCSS = fs.readFileSync(
  path.join(root, "common/gemini-switch.css"),
  "utf8",
);
const switchCode = fs.readFileSync(
  path.join(root, "common/gemini-switch.js"),
  "utf8",
);
const inlineCode = fs.readFileSync(
  path.join(root, "common/gemini-inline.js"),
  "utf8",
);
const sidebarCode = fs.readFileSync(
  path.join(root, "common/gemini-sidebar.js"),
  "utf8",
);

const ICON =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("Gemini sidebar mounts above Projects, syncs top X chats, docks split view, and runs context menu actions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const html = `<!doctype html>
  <html>
    <head>
      <style>
        body { margin: 0; display: flex; height: 100vh; background: #ffffff; color: #0a0a0c; font-family: -apple-system, sans-serif; }
        .sidebar { width: 256px; height: 100%; display: flex; flex-direction: column; background: #f6f6f7; flex-shrink: 0; }
        .main { flex: 1; display: flex; flex-direction: column; }
        .titlebar { height: 40px; display: flex; align-items: center; justify-content: flex-end; padding: 0 12px; }
        [data-sidebar-scroll-container="true"] { flex: 1; min-height: 0; overflow-y: auto; }
      </style>
    </head>
    <body>
      <aside class="sidebar" id="sidebar-panel">
        <div class="px-2">
          <button data-testid="sidebar-new-conversation-button">New Conversation</button>
          <button data-testid="automations-button">Automations</button>
          <button data-testid="plugins-button">Plugins</button>
        </div>
        <div class="mt-3 mx-2 h-px shrink-0"></div>
        <div data-sidebar-scroll-container="true">
          <div data-testid="section-header" data-title="Projects">Projects</div>
          <div data-sidebar-row-id="ag-conv-1">
            <div data-testid="conversation-row-sidebar" data-selected="true" style="background: rgb(235, 235, 236); box-shadow: 0 1px 2px rgba(0,0,0,0.08);">Antigravity Chat 1</div>
          </div>
        </div>
        <button data-testid="settings-button">Settings</button>
      </aside>
      <main class="main">
        <div class="titlebar">
          <div data-testid="pane-titlebar-toolbar">
            <button data-testid="titlebar-more-actions">More</button>
          </div>
        </div>
      </main>
    </body>
  </html>`;
  await page.route("https://127.0.0.1:41999/test", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://127.0.0.1:41999/test");

  await page.evaluate(
    ({
      i18nCode,
      locales,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon,
      createRulesSrc,
      externalSrc,
    }) => {
      globalThis.__AGPA_TRANSLATIONS__ = locales;
      globalThis.__AGPA_LANGUAGE__ = "zh";
      eval(i18nCode);
      globalThis.__AGPAPrimaryLayout = () => ({
        panel: document.getElementById("sidebar-panel"),
        toggle: null,
        brand: null,
      });
      globalThis.__AGPACreateShortcutRules = eval(`(${createRulesSrc})`);
      globalThis.__AGPA_TOGGLE_SHORTCUT__ = "Ctrl+Alt+G";

      // Mock electronNative isolated world execution and capture calls.
      globalThis.__testGuestCalls = [];
      globalThis.electronNative = {
        async executeJavaScriptInIsolatedWorld(_id, _world, code) {
          globalThis.__testGuestCalls.push(code);
          if (code.includes("openConversation")) return true;
          if (code.includes("newChat")) return true;
          if (code.includes("loadMoreConversations")) return { ok: true };
          if (code.includes("syncNow")) return { items: [], ready: true };
          if (code.includes("isSafeToReload")) return true;
          if (code.includes("conversationAction")) return { ok: true };
          return { installed: true, anchored: true, label: "Antigravity" };
        },
        openExternal() {},
      };

      globalThis.__AGPA_SWITCH_ASSETS__ = { gemini: icon, antigravity: icon };
      globalThis.__AGPA_GEMINI_CSS__ = switchCSS;
      globalThis.__AGPA_GEMINI_PREWARM__ = true;
      globalThis.__AGPA_GEMINI_DOCKED__ = true;
      eval(switchCode);

      // Stub webview methods on created guest immediately after opening/creating.
      globalThis.__testZoomCalls = [];
      const origCreate = document.createElement.bind(document);
      document.createElement = function (tag, opts) {
        const el = origCreate(tag, opts);
        if (String(tag).toLowerCase() === "webview") {
          el.getURL = () => "https://gemini.google.com/app/chat-1";
          el.getWebContentsId = () => 99;
          el.canGoBack = () => false;
          el.canGoForward = () => false;
          el.setZoomFactor = (z) => globalThis.__testZoomCalls.push(z);
          el.reload = () => {
            globalThis.__testReloadCount =
              (globalThis.__testReloadCount || 0) + 1;
          };
        }
        return el;
      };

      globalThis.__AGPA_EXTERNAL_URL__ = eval(`(${externalSrc})`);
      globalThis.__AGPA_INLINE_ICON__ = icon;
      globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__ = 5;
      globalThis.__AGPA_GEMINI_RESTYLE__ = true;
      eval(inlineCode);

      globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__ = 5;
      eval(sidebarCode);
    },
    {
      i18nCode,
      locales,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon: ICON,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
    },
  );

  // 1. Mounted directly before [data-sidebar-scroll-container="true"]
  const placement = await page.evaluate(() => {
    const sec = document.querySelector("[data-agpa-gemini-sidebar]");
    const scroll = document.querySelector(
      '[data-sidebar-scroll-container="true"]',
    );
    return {
      mounted: !!sec,
      immediatelyBeforeScroll: sec?.nextElementSibling === scroll,
      title: sec?.querySelector(".agpa-gs-title")?.textContent,
    };
  });
  expect(placement).toEqual({
    mounted: true,
    immediatelyBeforeScroll: true,
    title: "Gemini对话",
  });

  // 2. Push 7 synced chats, verify capped at limit=5 and pinned icon renders
  await page.evaluate(() => {
    globalThis.__AGGeminiSidebar.setSnapshot({
      signedOut: false,
      activeId: "chat-2",
      ready: true,
      items: Array.from({ length: 7 }, (_, i) => ({
        id: `chat-${i + 1}`,
        href: `https://gemini.google.com/app/chat-${i + 1}`,
        title: `Gemini 对话 ${i + 1}`,
        pinned: i === 0,
        index: i,
      })),
    });
  });

  await expect(
    page.locator("[data-agpa-gemini-sidebar] .agpa-gs-row"),
  ).toHaveCount(5);
  await expect(
    page.locator(
      '[data-agpa-gemini-sidebar] .agpa-gs-row[data-agpa-gs-id="chat-1"] .agpa-gs-pin',
    ),
  ).toHaveCount(1);
  // Active highlight should NOT be on while Gemini view is closed
  await expect(
    page.locator('[data-agpa-gemini-sidebar] .agpa-gs-row[data-active="true"]'),
  ).toHaveCount(0);

  // 3. Click chat-2 -> opens docked Gemini view beside the 256px sidebar, highlights active row,
  //    AND keeps top-right button as "Gemini" (not "Antigravity")!
  await page
    .locator(
      '[data-agpa-gemini-sidebar] .agpa-gs-row[data-agpa-gs-id="chat-2"] .agpa-gs-row-btn',
    )
    .click();

  const dockedState = await page.evaluate(() => {
    const dlg = document.querySelector("[data-agpa-gemini]");
    const topBtn = document.querySelector("[data-agpa-open-gemini]");
    const nativeRow = document.querySelector(
      '[data-testid="conversation-row-sidebar"]',
    );
    const nativeStyle = getComputedStyle(nativeRow);
    return {
      open: !!dlg?.open,
      docked: dlg?.hasAttribute("data-agpa-docked"),
      hasLeft: dlg?.hasAttribute("data-agpa-has-left"),
      occluder: dlg?.getAttribute("data-browser-occluder"),
      leftVar: dlg?.style.getPropertyValue("--agpa-gemini-left"),
      topBtnText: topBtn?.textContent?.trim(),
      topBtnView: topBtn?.getAttribute("data-agpa-view"),
      dockedAttr: document.documentElement.dataset.agpaGeminiDocked,
      nativeRowBg: nativeStyle.backgroundColor,
      nativeRowShadow: nativeStyle.boxShadow,
    };
  });
  expect(dockedState).toEqual({
    open: true,
    docked: true,
    hasLeft: true,
    occluder: "true",
    leftVar: "256px",
    topBtnText: "Gemini",
    topBtnView: "antigravity",
    dockedAttr: "true",
    nativeRowBg: "rgba(0, 0, 0, 0)",
    nativeRowShadow: "none",
  });
  await expect(
    page.locator(
      '[data-agpa-gemini-sidebar] .agpa-gs-row[data-agpa-gs-id="chat-2"][data-active="true"]',
    ),
  ).toHaveCount(1);

  // 4. Right-click pinned chat-1 -> shows localized Unpin / Rename / Delete menu & dispatches action
  await page
    .locator(
      '[data-agpa-gemini-sidebar] .agpa-gs-row[data-agpa-gs-id="chat-1"]',
    )
    .click({ button: "right" });
  const menuItems = await page
    .locator('[data-agpa-gs-menu] button[role="menuitem"]')
    .allTextContents();
  expect(menuItems).toEqual(["打开对话", "取消置顶", "重命名", "删除"]);
  await page
    .locator('[data-agpa-gs-menu] button[role="menuitem"]', {
      hasText: "取消置顶",
    })
    .click();

  const dispatchedPin = await page.evaluate(() =>
    globalThis.__testGuestCalls.some(
      (c) => c.includes("conversationAction") && c.includes('"action":"pin"'),
    ),
  );
  expect(dispatchedPin).toBe(true);

  // 5. Verify removed clutter (no 4 quick-link chips, no full-sidebar toggle) & test unlimited dynamic scroll loading
  await expect(page.locator("[data-agpa-gs-quick]")).toHaveCount(0);
  await expect(page.locator("[data-agpa-gs-full-sidebar]")).toHaveCount(0);
  await page.evaluate(() => {
    globalThis.__AGGeminiSidebar.setLimit(-1);
    const list = document.querySelector(".agpa-gs-list");
    list.scrollTop = list.scrollHeight;
    list.dispatchEvent(new Event("scroll"));
  });
  await expect(
    page.locator("[data-agpa-gemini-sidebar] .agpa-gs-row"),
  ).toHaveCount(7);
  const dispatchedLoadMore = await page.evaluate(() =>
    globalThis.__testGuestCalls.some((c) =>
      c.includes("loadMoreConversations"),
    ),
  );
  expect(dispatchedLoadMore).toBe(true);

  // Manual refresh button triggers syncNow + safe reload on guest
  await page.locator("[data-agpa-gs-refresh]").click({ force: true });
  await expect
    .poll(() => page.evaluate(() => globalThis.__testReloadCount || 0))
    .toBeGreaterThanOrEqual(1);

  // 6. Dragging the bottom resizer adjusts height and persists; double-click resets
  const resizer = page.locator("[data-agpa-gs-resizer]");
  const box = await resizer.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 70);
  await page.mouse.up();
  const resizedHeight = await page.evaluate(() => ({
    inlineH: document.querySelector(".agpa-gs-list")?.style.height,
    stored: localStorage.getItem("agpa.gemini.sidebar.height.v1"),
  }));
  expect(Number.parseInt(resizedHeight.stored || "0", 10)).toBeGreaterThan(120);
  expect(resizedHeight.inlineH).toBe(`${resizedHeight.stored}px`);
  await resizer.dblclick();
  const resetHeight = await page.evaluate(
    () => document.querySelector(".agpa-gs-list")?.style.height,
  );
  expect(resetHeight).toBe("");

  // 7. Narrow viewport (<980px docked) applies gentle desktop-breakpoint zoom; native full-screen resets zoom to 1
  await page.setViewportSize({ width: 1180, height: 800 });
  await page.evaluate(() => {
    const wv = document.querySelector("[data-agpa-gemini] webview");
    wv?.dispatchEvent(new Event("dom-ready"));
  });
  const dockedZoom = await page.evaluate(
    () => globalThis.__testZoomCalls[globalThis.__testZoomCalls.length - 1],
  );
  expect(dockedZoom).toBeGreaterThanOrEqual(0.8);
  expect(dockedZoom).toBeLessThan(1);

  // Clicking top-right "Gemini" button DIRECTLY from docked mode switches to native full-screen Gemini and resets zoom to 1
  await page.locator("[data-agpa-open-gemini]").click();
  const nativeFullState = await page.evaluate(() => {
    const dlg = document.querySelector("[data-agpa-gemini]");
    const topBtn = document.querySelector("[data-agpa-open-gemini]");
    const st = globalThis.__AGGeminiSwitch.status();
    return {
      open: !!dlg?.open,
      dockedAttr: dlg?.hasAttribute("data-agpa-docked"),
      dockedStatus: st.docked,
      mode: st.mode,
      topBtnText: topBtn?.textContent?.trim(),
      lastZoom:
        globalThis.__testZoomCalls[globalThis.__testZoomCalls.length - 1],
    };
  });
  expect(nativeFullState).toEqual({
    open: true,
    dockedAttr: false,
    dockedStatus: false,
    mode: "native",
    topBtnText: "Antigravity",
    lastZoom: 1,
  });
  // Clicking top-right "Antigravity" button returns to Antigravity
  await page.locator("[data-agpa-open-gemini]").click();
  const closedAfterReturn = await page.evaluate(
    () => !document.querySelector("[data-agpa-gemini]")?.open,
  );
  expect(closedAfterReturn).toBe(true);

  // 8. Re-open docked mode via sidebar chat, then click an Antigravity row to return cleanly
  await page
    .locator(
      '[data-agpa-gemini-sidebar] .agpa-gs-row[data-agpa-gs-id="chat-2"] .agpa-gs-row-btn',
    )
    .click();
  await page.locator('[data-sidebar-row-id="ag-conv-1"]').click();
  const closedAfterNativeClick = await page.evaluate(
    () => !document.querySelector("[data-agpa-gemini]")?.open,
  );
  expect(closedAfterNativeClick).toBe(true);

  // 9. Setting limit to 0 hides sidebar section and disables docked mode
  await page.evaluate(() => {
    globalThis.__AGGeminiSidebar.setLimit(0);
    globalThis.__AGGeminiSwitch.setDocked(false);
  });
  await expect(page.locator("[data-agpa-gemini-sidebar]")).toHaveCount(0);
  const fullWidth = await page.evaluate(
    () =>
      !document
        .querySelector("[data-agpa-gemini]")
        ?.hasAttribute("data-agpa-docked"),
  );
  expect(fullWidth).toBe(true);
});

test("Gemini guest isolated-world extracts chats, triggers native menu actions, and guards contrast on restyle", async ({
  page,
}) => {
  const html = `<!doctype html>
  <html class="dark-theme">
    <head>
      <style>
        body { background: rgb(19, 19, 20); color: rgb(230, 230, 230); margin: 0; }
        bard-sidenav { display: block; width: 260px; }
        .side-nav-menu-button { position: fixed; top: 8px; left: 8px; z-index: 1; display: flex; }
        input-container { position: relative; z-index: 2; display: flex; margin-top: 200px; background: rgb(32, 33, 36); padding: 12px; }
        .input-buttons-wrapper-bottom { display: flex; align-items: center; }
      </style>
    </head>
    <body>
      <bard-sidenav-container>
        <bard-sidenav class="sidenav-open">
          <side-navigation-content class="ia-redesign lr26 rail">
            <a data-test-id="side-nav-sparkle-button" aria-label="发起新对话">Gemini</a>
            <button data-test-id="side-nav-sparkle-button" aria-label="打开边栏"></button>
            <div data-test-id="new-chat-button"><button>New chat</button></div>
            <a data-test-id="my-stuff" href="/mystuff">库</a>
            <conversations-list>
              <div data-test-id="conversation" class="selected" jslog='123;["c_abc123456"]'>
                <span class="conversation-title">Colab 跑 Qwen 模型指南</span>
                <button data-test-id="actions-menu-button">More</button>
              </div>
              <div data-test-id="conversation" data-pinned="true">
                <a href="/app/def987654"><span class="conversation-title">大闸蟹卡兑换指南</span></a>
                <button data-test-id="actions-menu-button">More</button>
              </div>
            </conversations-list>
          </side-navigation-content>
        </bard-sidenav>
        <div class="mat-drawer-content">
          <div class="side-nav-menu-button">
            <chat-app-side-nav-menu-button>
              <side-nav-menu-button><button data-test-id="side-nav-menu-button">Menu</button></side-nav-menu-button>
              <bard-mode-switcher><button data-test-id="bard-mode-menu-button">Neon 中</button></bard-mode-switcher>
            </chat-app-side-nav-menu-button>
          </div>
          <desktop-get-app-button><button>下载应用</button></desktop-get-app-button>
          <main>
            <input-container>
              <rich-textarea><div contenteditable="true"></div></rich-textarea>
              <div class="input-buttons-wrapper-bottom">
                <div class="mic-button-container"><speech-dictation-mic-button></speech-dictation-mic-button></div>
              </div>
            </input-container>
          </main>
        </div>
      </bard-sidenav-container>
      <div class="cdk-overlay-container"></div>
    </body>
  </html>`;
  await page.route("https://gemini.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://gemini.google.com/app");

  const result = await page.evaluate(
    async ({ inlineCode, createRulesSrc, externalSrc, icon }) => {
      // Extract installInGuest from gemini-inline.js cleanly by parsing its function block.
      const match = inlineCode.match(
        /function installInGuest\(settings,createRules,validateExternal\)\{[\s\S]*?\n {2}\}\n {2}async function isolated/,
      );
      const fnSource = match[0].replace(/\n {2}async function isolated$/, "");
      const installInGuest = eval(`(${fnSource})`);
      const createRules = eval(`(${createRulesSrc})`);
      const validateExternal = eval(`(${externalSrc})`);

      // Wire native-like Angular menu overlay when actions-menu-button is clicked.
      let clickedAction = null;
      for (const btn of document.querySelectorAll(
        '[data-test-id="actions-menu-button"]',
      )) {
        btn.addEventListener("click", () => {
          const overlay = document.querySelector(".cdk-overlay-container");
          overlay.innerHTML = `
          <div role="menu">
            <button role="menuitem" data-test-id="pin-button">置顶</button>
            <button role="menuitem" data-test-id="rename-button">重命名</button>
            <button role="menuitem" data-test-id="delete-button">删除</button>
          </div>`;
          for (const item of overlay.querySelectorAll("button")) {
            item.addEventListener("click", () => {
              clickedAction = item.getAttribute("data-test-id");
            });
          }
        });
      }

      // 1. Host is LIGHT while guest is DARK with syncTheme: false -> contrast guard blocks mismatched white bg
      installInGuest(
        {
          icon,
          signal: "sig-test",
          returnLabel: "Return",
          toggleShortcut: "Ctrl+Alt+G",
          hideButton: true,
          restyle: true,
          syncTheme: false,
          sidebarLimit: 10,
          showFullSidebar: false,
          theme: {
            bg: "rgb(255, 255, 255)",
            fg: "rgb(10, 10, 12)",
            font: "Inter, sans-serif",
            isDark: false,
          },
        },
        createRules,
        validateExternal,
      );

      const lightHostStyle = document.getElementById(
        "agpa-gemini-restyle",
      ).textContent;
      const chats = globalThis.__agpaInlineReturn.getConversations();
      const pinRes = await globalThis.__agpaInlineReturn.conversationAction({
        action: "pin",
        id: "abc123456",
      });

      // 1b. Host is LIGHT with syncTheme: true in NATIVE full-screen mode (restyle: false)
      // -> switches guest body from dark-theme to light-theme without hiding native sidebar
      globalThis.__agpaInlineReturn.configure({
        icon,
        signal: "sig-test",
        returnLabel: "Return",
        toggleShortcut: "Ctrl+Alt+G",
        hideButton: true,
        restyle: false,
        syncTheme: true,
        sidebarLimit: 10,
        showFullSidebar: true,
        theme: {
          bg: "rgb(255, 255, 255)",
          fg: "rgb(10, 10, 12)",
          font: "Inter, sans-serif",
          isDark: false,
        },
      });
      const nativeLightSync = {
        hasLight: document.body.classList.contains("light-theme"),
        hasDark: document.body.classList.contains("dark-theme"),
        scheme: document.documentElement.style.colorScheme,
        hideNav: document.documentElement.dataset.agpaHideGeminiNav,
      };

      // 2. Host switches to DARK in docked mode (syncTheme: true) -> switches guest to dark-theme + bg sync
      globalThis.__agpaInlineReturn.configure({
        icon,
        signal: "sig-test",
        returnLabel: "Return",
        toggleShortcut: "Ctrl+Alt+G",
        hideButton: true,
        restyle: true,
        syncTheme: true,
        sidebarLimit: 10,
        showFullSidebar: false,
        theme: {
          bg: "rgb(24, 24, 27)",
          fg: "rgb(240, 240, 240)",
          font: "Inter, sans-serif",
          isDark: true,
        },
      });
      const dockedDarkSync = {
        hasDark: document.body.classList.contains("dark-theme"),
        hasLight: document.body.classList.contains("light-theme"),
        scheme: document.documentElement.style.colorScheme,
      };
      const darkHostStyle = document.getElementById(
        "agpa-gemini-restyle",
      ).textContent;

      const modeInComposerBeforeRoute =
        !!document.querySelector(
          'chat-app-side-nav-menu-button bard-mode-switcher[data-agpa-in-composer="true"]',
        ) &&
        !!document.querySelector(
          ".input-buttons-wrapper-bottom [data-agpa-mode-spacer]",
        );
      // Simulate New Chat route change replacing <main> completely
      document.querySelector("main").innerHTML =
        '<input-container><rich-textarea><div contenteditable="true"></div></rich-textarea><div class="input-buttons-wrapper-bottom"><div class="mic-button-container"><speech-dictation-mic-button></speech-dictation-mic-button></div></div></input-container>';
      await new Promise((r) => setTimeout(r, 40));
      const spRect = document
        .querySelector(".input-buttons-wrapper-bottom [data-agpa-mode-spacer]")
        ?.getBoundingClientRect();
      const topAtSpacer = spRect
        ? document.elementFromPoint(
            spRect.left + spRect.width / 2,
            spRect.top + spRect.height / 2,
          )
        : null;
      const modeClickableAboveInput =
        !!topAtSpacer?.closest?.("bard-mode-switcher");
      const modeSurvivesNewChat =
        !!document.querySelector(
          'chat-app-side-nav-menu-button bard-mode-switcher[data-agpa-in-composer="true"]',
        ) &&
        !!document.querySelector(
          ".input-buttons-wrapper-bottom [data-agpa-mode-spacer]",
        ) &&
        modeClickableAboveInput;
      const getAppHidden =
        getComputedStyle(document.querySelector("desktop-get-app-button"))
          .display === "none";

      const safeWhenEmpty = globalThis.__agpaInlineReturn.isSafeToReload();
      document.querySelector(
        'rich-textarea [contenteditable="true"]',
      ).textContent = "unsent draft";
      const safeWithDraft = globalThis.__agpaInlineReturn.isSafeToReload();

      // syncNow() must NEVER click side-nav-sparkle-button when bard-sidenav is already sidenav-open
      // and conversations are already hydrated (even though side-navigation-content has class "rail")!
      let sparkleClicks = 0;
      for (const el of document.querySelectorAll(
        '[data-test-id="side-nav-sparkle-button"]',
      )) {
        el.addEventListener("click", () => {
          sparkleClicks++;
        });
      }
      globalThis.__agpaInlineReturn.syncNow();

      return {
        chats,
        pinRes,
        clickedAction,
        hideNavAttr: document.documentElement.dataset.agpaHideGeminiNav,
        lightHostAppliedWhiteBg: lightHostStyle.includes("rgb(255, 255, 255)"),
        nativeLightSync,
        dockedDarkSync,
        darkHostAppliedDarkBg: darkHostStyle.includes("rgb(24, 24, 27)"),
        preservesNegativeZGlow:
          !darkHostStyle.includes("bard-sidenav-container {") &&
          !darkHostStyle.includes("chat-app,") &&
          !darkHostStyle.includes("main {"),
        usesOffscreenHide:
          darkHostStyle.includes("left: -9999px") &&
          !darkHostStyle.includes("side-navigation-content") &&
          !/chat-app-side-nav-menu-button\s*[,{]/.test(darkHostStyle),
        modeInComposerWhenDocked: modeInComposerBeforeRoute,
        modeSurvivesNewChat,
        getAppHidden,
        safeWhenEmpty,
        safeWithDraft,
        sparkleClicksOnSyncNow: sparkleClicks,
      };
    },
    {
      inlineCode,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
      icon: ICON,
    },
  );

  expect(result.chats.items).toEqual([
    {
      id: "abc123456",
      href: "https://gemini.google.com/app/abc123456",
      title: "Colab 跑 Qwen 模型指南",
      pinned: false,
      index: 0,
    },
    {
      id: "def987654",
      href: "https://gemini.google.com/app/def987654",
      title: "大闸蟹卡兑换指南",
      pinned: true,
      index: 1,
    },
  ]);
  expect(result.chats.activeId).toBe("abc123456");
  expect(result.pinRes).toEqual({ ok: true });
  expect(result.clickedAction).toBe("pin-button");
  expect(result.hideNavAttr).toBe("true");
  expect(result.lightHostAppliedWhiteBg).toBe(false);
  expect(result.nativeLightSync).toEqual({
    hasLight: true,
    hasDark: false,
    scheme: "light",
    hideNav: "false",
  });
  expect(result.dockedDarkSync).toEqual({
    hasDark: true,
    hasLight: false,
    scheme: "dark",
  });
  expect(result.darkHostAppliedDarkBg).toBe(true);
  expect(result.preservesNegativeZGlow).toBe(true);
  expect(result.usesOffscreenHide).toBe(true);
  expect(result.modeInComposerWhenDocked).toBe(true);
  expect(result.modeSurvivesNewChat).toBe(true);
  expect(result.getAppHidden).toBe(true);
  expect(result.safeWhenEmpty).toBe(true);
  expect(result.safeWithDraft).toBe(false);
  expect(result.sparkleClicksOnSyncNow).toBe(0);
});

test("Gemini sidebar hydrates instantly from disk cache with spinning refresh indicator and stops once live sync arrives", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const html = `<!doctype html>
  <html>
    <head>
      <style>
        body { margin: 0; display: flex; height: 100vh; background: #fff; color: #0a0a0c; }
        .sidebar { width: 256px; height: 100%; display: flex; flex-direction: column; }
        .flex-1 { flex: 1; min-height: 0; display: flex; flex-direction: column; }
        [data-sidebar-scroll-container="true"] { flex: 1; overflow-y: auto; }
      </style>
    </head>
    <body>
      <aside class="sidebar" id="sidebar-panel">
        <div class="px-2"><button data-testid="plugins-button">Plugins</button></div>
        <div class="flex-1"><div data-sidebar-scroll-container="true"></div></div>
      </aside>
      <main></main>
    </body>
  </html>`;
  await page.route("https://127.0.0.1:42001/cache-test", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://127.0.0.1:42001/cache-test");

  const result = await page.evaluate(
    async ({
      i18nCode,
      locales,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon,
      createRulesSrc,
      externalSrc,
    }) => {
      globalThis.__AGPA_TRANSLATIONS__ = locales;
      globalThis.__AGPA_LANGUAGE__ = "zh";
      eval(i18nCode);
      globalThis.__AGPAPrimaryLayout = () => ({
        panel: document.getElementById("sidebar-panel"),
        toggle: null,
        brand: null,
      });
      globalThis.__AGPACreateShortcutRules = eval(`(${createRulesSrc})`);
      globalThis.__AGPA_TOGGLE_SHORTCUT__ = "Ctrl+Alt+G";
      const isolatedCalls = [];
      globalThis.electronNative = {
        async executeJavaScriptInIsolatedWorld(_id, _world, code) {
          isolatedCalls.push(code);
          if (code.includes("isSafeToReload")) return true;
          if (code.includes("syncNow")) return { items: [], ready: false };
          return { installed: true, anchored: true, label: "Antigravity" };
        },
        openExternal() {},
      };

      const persistedPatches = [];
      globalThis.__agpaGeminiSidebarCache = (payload) => {
        persistedPatches.push(JSON.parse(payload));
      };

      let reloadCount = 0;
      const origCreate = document.createElement.bind(document);
      document.createElement = function (tag, opts) {
        const el = origCreate(tag, opts);
        if (String(tag).toLowerCase() === "webview") {
          el.getWebContentsId = () => 99;
          el.getURL = () => "https://gemini.google.com/app";
          el.canGoBack = () => false;
          el.canGoForward = () => false;
          el.reload = () => {
            reloadCount++;
          };
        }
        return el;
      };

      globalThis.__AGPA_SWITCH_ASSETS__ = { gemini: icon, antigravity: icon };
      globalThis.__AGPA_GEMINI_CSS__ = switchCSS;
      globalThis.__AGPA_GEMINI_PREWARM__ = true;
      globalThis.__AGPA_GEMINI_DOCKED__ = true;
      eval(switchCode);
      globalThis.__AGGeminiSwitch.open({ mode: "docked" });

      const firstLoadHintEl = document.querySelector(
        "[data-agpa-first-load-hint]",
      );
      const bootWv = document.querySelector("[data-agpa-gemini] webview");
      const firstLoadDuringBoot = {
        visible: !!firstLoadHintEl && !firstLoadHintEl.hidden,
        text: firstLoadHintEl?.textContent?.trim() || "",
        preloadedSrc: bootWv?.src || bootWv?.getAttribute("src") || null,
      };
      bootWv.dispatchEvent(new Event("dom-ready"));
      bootWv.dispatchEvent(new Event("did-stop-loading"));
      const firstLoadAfterDone = {
        visible: !!firstLoadHintEl && !firstLoadHintEl.hidden,
        complete: globalThis.__AGGeminiSwitch.status().firstLoadComplete,
      };
      globalThis.__AGGeminiSwitch.hide();
      const parkedAfterHide = (() => {
        const dlg = document.querySelector("[data-agpa-gemini]");
        const cs = dlg ? getComputedStyle(dlg) : null;
        return {
          open: !!dlg?.open,
          inert: !!dlg?.inert,
          occluder: dlg?.getAttribute("data-browser-occluder"),
          display: cs?.display || null,
          visibility: cs?.visibility || null,
        };
      })();

      globalThis.__AGPA_EXTERNAL_URL__ = eval(`(${externalSrc})`);
      globalThis.__AGPA_INLINE_ICON__ = icon;
      globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__ = -1;
      globalThis.__AGPA_GEMINI_RESTYLE__ = true;
      eval(inlineCode);

      // Inject sidebar with disk cache (empty localStorage, simulating fresh ephemeral port)
      globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__ = -1;
      globalThis.__AGPA_GEMINI_SIDEBAR_CACHE__ = {
        version: 1,
        updatedAt: Date.now() - 60000,
        collapsed: false,
        height: 140,
        items: [
          {
            id: "cached1",
            href: "https://gemini.google.com/app/cached1",
            title: "缓存对话一",
            pinned: false,
            index: 0,
          },
          {
            id: "cached2",
            href: "https://gemini.google.com/app/cached2",
            title: "缓存对话二",
            pinned: true,
            index: 1,
          },
        ],
      };
      eval(sidebarCode);

      const refreshBtn = document.querySelector("[data-agpa-gs-refresh]");
      const listEl = document.querySelector(".agpa-gs-list");
      const startupState = {
        titles: [...document.querySelectorAll(".agpa-gs-row-title")].map(
          (n) => n.textContent,
        ),
        spinning: refreshBtn.getAttribute("data-spinning") === "true",
        refreshOpacity: getComputedStyle(refreshBtn).opacity,
        restoredHeight: listEl.style.height,
        status: globalThis.__AGGeminiSidebar.status(),
      };

      // Focus window even 20 minutes later -> must NOT full-reload and nuke the warm page!
      const origNow = Date.now;
      Date.now = () => origNow() + 1200000;
      window.dispatchEvent(new Event("focus"));
      await new Promise((r) => setTimeout(r, 30));
      const reloadAfterStartupFocus = reloadCount;
      Date.now = origNow;

      // Aborted redirect (-3) or subframe did-fail-load must NOT kill startup spinner
      const wv = document.querySelector("[data-agpa-gemini] webview");
      const abortEv = new Event("did-fail-load");
      abortEv.errorCode = -3;
      abortEv.isMainFrame = true;
      wv.dispatchEvent(abortEv);
      const subframeEv = new Event("did-fail-load");
      subframeEv.errorCode = -105;
      subframeEv.isMainFrame = false;
      wv.dispatchEvent(subframeEv);
      const stillSpinningAfterBenignFail =
        refreshBtn.getAttribute("data-spinning") === "true";

      // Early unhydrated empty snapshot must keep cached items and keep spinning
      globalThis.__AGGeminiSidebar.setSnapshot({
        signedOut: false,
        activeId: "",
        items: [],
        ready: false,
      });
      const afterEmptyHydrating = {
        titles: [...document.querySelectorAll(".agpa-gs-row-title")].map(
          (n) => n.textContent,
        ),
        spinning: refreshBtn.getAttribute("data-spinning") === "true",
      };

      // Live snapshot arrives -> stops spinning, updates list, persists to disk binding
      globalThis.__AGGeminiSidebar.setSnapshot({
        signedOut: false,
        activeId: "live1",
        items: [
          {
            id: "live1",
            href: "https://gemini.google.com/app/live1",
            title: "最新实时对话",
            pinned: false,
            index: 0,
          },
        ],
        ready: true,
      });
      const afterLiveSync = {
        titles: [...document.querySelectorAll(".agpa-gs-row-title")].map(
          (n) => n.textContent,
        ),
        spinning: refreshBtn.getAttribute("data-spinning") === "true",
        status: globalThis.__AGGeminiSidebar.status(),
        persistedPatches: [...persistedPatches],
      };

      // Switching Antigravity body class from theme-light to theme-dark triggers theme sync
      const callsBeforeThemeToggle = isolatedCalls.length;
      document.body.className = "theme-standalone theme-dark";
      await new Promise((r) => setTimeout(r, 180));
      const darkThemeCall = isolatedCalls
        .slice(callsBeforeThemeToggle)
        .find(
          (c) => c.includes('"isDark":true') && c.includes('"syncTheme":true'),
        );

      // Re-emitting an identical snapshot (e.g. on window focus) must NOT replace DOM buttons mid-click!
      const btnBeforeRedundantSync = document.querySelector(".agpa-gs-row-btn");
      globalThis.__AGGeminiSidebar.setSnapshot({
        signedOut: false,
        activeId: "live1",
        items: [
          {
            id: "live1",
            href: "https://gemini.google.com/app/live1",
            title: "最新实时对话",
            pinned: false,
            index: 0,
          },
        ],
        ready: true,
      });
      const sameBtnIdentityAfterRedundantSync =
        document.querySelector(".agpa-gs-row-btn") === btnBeforeRedundantSync;

      // Even if a BRAND NEW chat arrives mid-click (between pointerdown and pointerup),
      // paint() must defer DOM replacement until pointerup so click is NEVER swallowed!
      const listNode = document.querySelector(".agpa-gs-list");
      listNode.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true }),
      );
      globalThis.__AGGeminiSidebar.setSnapshot({
        signedOut: false,
        activeId: "live1",
        items: [
          {
            id: "live-brand-new",
            href: "https://gemini.google.com/app/live-brand-new",
            title: "点击瞬间新来的对话",
            pinned: false,
            index: 0,
          },
          {
            id: "live1",
            href: "https://gemini.google.com/app/live1",
            title: "最新实时对话",
            pinned: false,
            index: 1,
          },
        ],
        ready: true,
      });
      const keptBtnDuringPointerDown =
        document.querySelector(".agpa-gs-row-btn") === btnBeforeRedundantSync;
      window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      const flushedAfterPointerUp =
        document.querySelector(".agpa-gs-row-title")?.textContent ===
        "点击瞬间新来的对话";

      // Silent background auto-refresh (force: false) skips when Gemini was never opened in this session,
      // and reloads silently (without spinning the refresh button) once active + past the 45-min min gap.
      const origNow2 = Date.now;
      Date.now = () => origNow2() + 3000000;
      const idleSkipRes =
        await globalThis.__AGGeminiInline.refreshConversations({
          force: false,
        });
      // Simulate brief user interaction with Gemini so background auto-refresh activates within the 2h window
      Date.now = origNow2;
      globalThis.__AGGeminiSwitch.open("docked");
      globalThis.__AGGeminiSwitch.hide();
      Date.now = () => origNow2() + 3000000; // 50 min (> 45 min min gap, < 2h inactive cap)
      const autoRes = await globalThis.__AGGeminiInline.refreshConversations({
        force: false,
      });
      Date.now = origNow2;
      const spinningAfterSilentAutoRefresh =
        refreshBtn.getAttribute("data-spinning") === "true";

      // Collapse toggle persists to disk binding
      document.querySelector(".agpa-gs-toggle").click();
      const collapsePatch = persistedPatches[persistedPatches.length - 1];

      return {
        firstLoadDuringBoot,
        firstLoadAfterDone,
        parkedAfterHide,
        startupState,
        reloadAfterStartupFocus,
        stillSpinningAfterBenignFail,
        afterEmptyHydrating,
        afterLiveSync,
        bodyDarkTriggeredThemeSync: !!darkThemeCall,
        sameBtnIdentityAfterRedundantSync,
        keptBtnDuringPointerDown,
        flushedAfterPointerUp,
        idleAutoRefreshSkipped: !idleSkipRes?.reloaded,
        autoRefreshReloaded: !!autoRes?.reloaded,
        spinningAfterSilentAutoRefresh,
        collapsePatch,
      };
    },
    {
      i18nCode,
      locales,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon: ICON,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
    },
  );

  expect(result.firstLoadDuringBoot.visible).toBe(true);
  expect(result.firstLoadDuringBoot.text).toBe("首次加载可能比较久…");
  expect(result.firstLoadDuringBoot.preloadedSrc).toBe(
    "https://gemini.google.com/app",
  );
  expect(result.firstLoadAfterDone.visible).toBe(false);
  expect(result.firstLoadAfterDone.complete).toBe(true);
  expect(result.parkedAfterHide).toEqual({
    open: false,
    inert: true,
    occluder: null,
    display: "flex",
    visibility: "hidden",
  });

  expect(result.startupState.titles).toEqual(["缓存对话一", "缓存对话二"]);
  expect(result.startupState.spinning).toBe(true);
  expect(result.startupState.refreshOpacity).toBe("1");
  expect(result.startupState.restoredHeight).toBe("140px");
  expect(result.startupState.status.cached).toBe(true);
  expect(result.startupState.status.syncing).toBe(true);

  expect(result.reloadAfterStartupFocus).toBe(0);
  expect(result.stillSpinningAfterBenignFail).toBe(true);

  expect(result.afterEmptyHydrating.titles).toEqual([
    "缓存对话一",
    "缓存对话二",
  ]);
  expect(result.afterEmptyHydrating.spinning).toBe(true);

  expect(result.afterLiveSync.titles).toEqual(["最新实时对话"]);
  expect(result.afterLiveSync.spinning).toBe(false);
  expect(result.afterLiveSync.status.hasLiveSync).toBe(true);
  expect(result.afterLiveSync.status.cached).toBe(false);
  expect(result.afterLiveSync.persistedPatches).toEqual([
    {
      items: [
        {
          id: "live1",
          href: "https://gemini.google.com/app/live1",
          title: "最新实时对话",
          pinned: false,
          index: 0,
        },
      ],
    },
  ]);
  expect(result.bodyDarkTriggeredThemeSync).toBe(true);
  expect(result.sameBtnIdentityAfterRedundantSync).toBe(true);
  expect(result.keptBtnDuringPointerDown).toBe(true);
  expect(result.flushedAfterPointerUp).toBe(true);
  expect(result.idleAutoRefreshSkipped).toBe(true);
  // Periodic background auto-refresh was replaced by live connection monitoring (never blindly reloads on timer)
  expect(result.autoRefreshReloaded).toBe(false);
  expect(result.spinningAfterSilentAutoRefresh).toBe(false);
  expect(result.collapsePatch).toEqual({ collapsed: true });
});

test("Stale Gemini conversation content refreshes from cloud after long idle or old visit while protecting drafts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const html = `<!doctype html>
  <html>
    <body class="theme-light">
      <aside class="sidebar" id="sidebar-panel" style="width:256px">
        <div data-sidebar-scroll-container="true"></div>
      </aside>
      <main>
        <div data-testid="pane-titlebar-toolbar">
          <button data-testid="titlebar-more-actions">More</button>
        </div>
      </main>
    </body>
  </html>`;
  await page.route("https://127.0.0.1:42001/stale-test", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://127.0.0.1:42001/stale-test");

  const result = await page.evaluate(
    async ({
      i18nCode,
      locales,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon,
      createRulesSrc,
      externalSrc,
    }) => {
      globalThis.__AGPA_TRANSLATIONS__ = locales;
      globalThis.__AGPA_LANGUAGE__ = "zh";
      eval(i18nCode);
      globalThis.__AGPAPrimaryLayout = () => ({
        panel: document.getElementById("sidebar-panel"),
        toggle: null,
        brand: null,
      });
      globalThis.__AGPACreateShortcutRules = eval(`(${createRulesSrc})`);
      globalThis.__AGPA_TOGGLE_SHORTCUT__ = "Ctrl+Alt+G";

      let fakeNow = 1_700_000_000_000;
      const origNow = Date.now;
      Date.now = () => fakeNow;

      let currentUrl = "https://gemini.google.com/app";
      let safeToReload = true;
      let reloadCount = 0;
      const loadUrlCalls = [];
      const spaOpenCalls = [];
      let newChatCalls = 0;

      const origCreate = document.createElement.bind(document);
      document.createElement = function (tag, opts) {
        const el = origCreate(tag, opts);
        if (String(tag).toLowerCase() === "webview") {
          el.getURL = () => currentUrl;
          el.getWebContentsId = () => 101;
          el.canGoBack = () => false;
          el.canGoForward = () => false;
          el.setZoomFactor = () => {};
          el.reload = () => {
            reloadCount++;
          };
          el.loadURL = (url) => {
            loadUrlCalls.push(url);
            currentUrl = url;
          };
        }
        return el;
      };

      globalThis.electronNative = {
        async executeJavaScriptInIsolatedWorld(_id, _world, code) {
          if (code.includes("isSafeToReload")) return safeToReload;
          if (code.includes("openConversation")) {
            spaOpenCalls.push(code);
            const m = code.match(/"href":"([^"]+)"/);
            if (m) currentUrl = m[1];
            return true;
          }
          if (code.includes("newChat")) {
            newChatCalls++;
            currentUrl = "https://gemini.google.com/app";
            return true;
          }
          if (code.includes("syncNow")) return { items: [], ready: true };
          return { installed: true, anchored: true, label: "Antigravity" };
        },
        openExternal() {},
      };

      globalThis.__AGPA_SWITCH_ASSETS__ = { gemini: icon, antigravity: icon };
      globalThis.__AGPA_GEMINI_CSS__ = switchCSS;
      globalThis.__AGPA_GEMINI_PREWARM__ = true;
      globalThis.__AGPA_GEMINI_DOCKED__ = true;
      eval(switchCode);
      globalThis.__AGGeminiSwitch.open({ mode: "docked" });
      globalThis.__AGGeminiSwitch.hide();

      globalThis.__AGPA_EXTERNAL_URL__ = eval(`(${externalSrc})`);
      globalThis.__AGPA_INLINE_ICON__ = icon;
      globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__ = -1;
      globalThis.__AGPA_GEMINI_RESTYLE__ = true;
      eval(inlineCode);

      globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__ = -1;
      eval(sidebarCode);

      const chatA = {
        id: "chat-a",
        href: "https://gemini.google.com/app/chat-a",
        title: "分支 · 极空间文件收发方案",
        pinned: false,
        index: 0,
      };
      const chatB = {
        id: "chat-b",
        href: "https://gemini.google.com/app/chat-b",
        title: "GTA 6 铃声下载",
        pinned: false,
        index: 1,
      };
      const chatC = {
        id: "chat-c",
        href: "https://gemini.google.com/app/chat-c",
        title: "Network Test",
        pinned: false,
        index: 2,
      };
      globalThis.__AGGeminiSidebar.setSnapshot({
        signedOut: false,
        activeId: "",
        ready: true,
        items: [chatA, chatB, chatC],
      });

      const refreshBtn = document.querySelector("[data-agpa-gs-refresh]");
      const wv = document.querySelector("[data-agpa-gemini] webview");
      wv.dispatchEvent(new Event("dom-ready"));

      // 1. Long idle (20 min) parked on preloaded /app New Chat:
      //    - Top-right Gemini button opens instantly with ZERO reload
      //    - Clicking '+' New Chat stays instant with ZERO loadURL
      //    - Clicking a never-visited chat-a uses fast SPA navigation (zero cold reload!)
      fakeNow += 20 * 60 * 1000;
      document.querySelector("[data-agpa-open-gemini]").click();
      await new Promise((r) => setTimeout(r, 30));
      globalThis.__AGGeminiSwitch.hide();
      await globalThis.__AGGeminiInline.newChat();
      globalThis.__AGGeminiSwitch.hide();
      await globalThis.__AGGeminiInline.openConversation(chatA);
      const afterIdleFromNewChat = {
        reloadCount,
        loadUrlCount: loadUrlCalls.length,
        spaOpenCount: spaOpenCalls.length,
        newChatCalls,
      };

      // 2. Short gap (2 min): switching to chat-b stays instant SPA
      fakeNow += 2 * 60 * 1000;
      await globalThis.__AGGeminiInline.openConversation(chatB);
      const afterShortGap = {
        reloadCount,
        loadUrlCount: loadUrlCalls.length,
        spaOpenCount: spaOpenCalls.length,
      };

      // Hide Gemini (switch back to Antigravity)
      globalThis.__AGGeminiSwitch.hide();

      // 3. Long idle (6 min): clicking the SAME currently loaded chat-b reloads fresh from cloud without spinning
      fakeNow += 6 * 60 * 1000;
      await globalThis.__AGGeminiInline.openConversation(chatB);
      const afterIdleSameChat = {
        reloadCount,
        loadUrlCount: loadUrlCalls.length,
        spinning: refreshBtn.getAttribute("data-spinning") === "true",
      };

      // 4. Hide Gemini for 8 min, click NEVER-VISITED chat-c -> fast SPA (zero cold loadURL!)
      globalThis.__AGGeminiSwitch.hide();
      fakeNow += 8 * 60 * 1000;
      await globalThis.__AGGeminiInline.openConversation(chatC);
      const afterIdleUnvisitedChat = {
        reloadCount,
        loadUrlCount: loadUrlCalls.length,
        spaOpenCount: spaOpenCalls.length,
      };

      // 5. Revisit previously-visited chat-b after > 5 min -> chatStale triggers fresh loadURL
      await globalThis.__AGGeminiInline.openConversation(chatB);
      const afterRevisitStaleChat = {
        reloadCount,
        lastLoadUrl: loadUrlCalls[loadUrlCalls.length - 1],
        loadUrlCount: loadUrlCalls.length,
      };

      // 6. Hide Gemini for 8 min WITH an unsent draft (safeToReload = false) -> preserves draft on chat-b,
      //    and refreshes chat-b once draft is cleared
      globalThis.__AGGeminiSwitch.hide();
      safeToReload = false;
      fakeNow += 8 * 60 * 1000;
      const reloadBeforeDraft = reloadCount;
      const loadUrlBeforeDraft = loadUrlCalls.length;
      await globalThis.__AGGeminiInline.openConversation(chatB);
      const duringDraftBlock = {
        reloadDelta: reloadCount - reloadBeforeDraft,
        loadUrlDelta: loadUrlCalls.length - loadUrlBeforeDraft,
      };
      safeToReload = true;
      await globalThis.__AGGeminiInline.openConversation(chatB);
      const afterDraftCleared = {
        reloadDelta: reloadCount - reloadBeforeDraft,
        loadUrlDelta: loadUrlCalls.length - loadUrlBeforeDraft,
      };

      // 7. Hide Gemini while parked on chat-b for 8 min and reopen via top-right native Gemini button -> refreshes chat-b
      globalThis.__AGGeminiSwitch.hide();
      fakeNow += 8 * 60 * 1000;
      const reloadBeforeNativeOpen = reloadCount;
      document.querySelector("[data-agpa-open-gemini]").click();
      await new Promise((r) => setTimeout(r, 30));
      const afterNativeButtonIdleOpen = {
        reloadDelta: reloadCount - reloadBeforeNativeOpen,
      };

      // 8. Background 60-min auto-refresh reloads parked chat-b silently -> returning 2 min later does NOT reload again
      globalThis.__AGGeminiSwitch.hide();
      fakeNow += 50 * 60 * 1000;
      await globalThis.__AGGeminiInline.refreshConversations({ force: false });
      const reloadAfterBgRefresh = reloadCount;
      fakeNow += 2 * 60 * 1000;
      await globalThis.__AGGeminiInline.openConversation(chatB);
      const afterFreshBgRefresh = {
        reloadDelta: reloadCount - reloadAfterBgRefresh,
        loadUrlDelta: loadUrlCalls.length - loadUrlBeforeDraft,
      };

      Date.now = origNow;
      return {
        afterIdleFromNewChat,
        afterShortGap,
        afterIdleSameChat,
        afterIdleUnvisitedChat,
        afterRevisitStaleChat,
        duringDraftBlock,
        afterDraftCleared,
        afterNativeButtonIdleOpen,
        afterFreshBgRefresh,
      };
    },
    {
      i18nCode,
      locales,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon: ICON,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
    },
  );

  expect(result.afterIdleFromNewChat).toEqual({
    reloadCount: 0,
    loadUrlCount: 0,
    spaOpenCount: 1,
    newChatCalls: 1,
  });
  expect(result.afterShortGap).toEqual({
    reloadCount: 0,
    loadUrlCount: 0,
    spaOpenCount: 2,
  });
  expect(result.afterIdleSameChat).toEqual({
    reloadCount: 0,
    loadUrlCount: 0,
    spinning: false,
  });
  expect(result.afterIdleUnvisitedChat).toEqual({
    reloadCount: 0,
    loadUrlCount: 0,
    spaOpenCount: 3,
  });
  expect(result.afterRevisitStaleChat).toEqual({
    reloadCount: 0,
    lastLoadUrl: undefined,
    loadUrlCount: 0,
  });
  expect(result.duringDraftBlock).toEqual({
    reloadDelta: 0,
    loadUrlDelta: 0,
  });
  expect(result.afterDraftCleared).toEqual({
    reloadDelta: 0,
    loadUrlDelta: 0,
  });
  expect(result.afterNativeButtonIdleOpen).toEqual({
    reloadDelta: 0,
  });
  expect(result.afterFreshBgRefresh).toEqual({
    reloadDelta: 0,
    loadUrlDelta: 0,
  });
});

test("signed-out Gemini immediately stops spinning and displays sign-in prompt across redirect and landing variants", async ({
  page,
}) => {
  await page.route("https://app.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
<html>
<head><style>:root{--background:#fff;--foreground:#111;--muted-foreground:#666;--border:#ddd;--primary:#2563eb;}</style></head>
<body>
  <div data-testid="sidebar-split" style="display:flex;width:1200px;height:760px">
    <aside style="width:240px;display:flex;flex-direction:column">
      <div class="flex-1"><div data-sidebar-scroll-container="true"></div></div>
    </aside>
    <main style="flex:1">
      <div data-testid="pane-titlebar-toolbar"></div>
    </main>
  </div>
</body>
</html>`,
    }),
  );
  await page.goto("https://app.test/");

  const catalogs = JSON.parse(
    fs.readFileSync(path.join(root, "common/locales.json"), "utf8"),
  );
  const i18nCode = fs.readFileSync(path.join(root, "common/i18n.js"), "utf8");
  const switchCSS = fs.readFileSync(
    path.join(root, "common/gemini-switch.css"),
    "utf8",
  );
  const switchCode = fs.readFileSync(
    path.join(root, "common/gemini-switch.js"),
    "utf8",
  );
  const inlineCode = fs.readFileSync(
    path.join(root, "common/gemini-inline.js"),
    "utf8",
  );
  const sidebarCode = fs.readFileSync(
    path.join(root, "common/gemini-sidebar.js"),
    "utf8",
  );

  // 1. Auth redirect to accounts.google.com immediately stops spinner and renders sign-in prompt
  await page.evaluate(
    async ({
      catalogs,
      i18nCode,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon,
      createRulesSrc,
      externalSrc,
    }) => {
      window.__AGPA_LANGUAGE__ = "zh";
      window.__AGPA_TRANSLATIONS__ = catalogs;
      eval(i18nCode);
      window.__AGPACreateShortcutRules = eval("(" + createRulesSrc + ")");
      window.__AGPAShortcutRules = window.__AGPACreateShortcutRules();
      window.__AGPA_SWITCH_ASSETS__ = { antigravity: icon, gemini: icon };
      window.__AGPA_GEMINI_CSS__ = switchCSS;
      window.__AGPA_GEMINI_PREWARM__ = true;
      window.__AGPA_GEMINI_DOCKED__ = true;
      eval(switchCode);
      window.__AGPA_EXTERNAL_URL__ = eval("(" + externalSrc + ")");
      window.__AGPA_INLINE_ICON__ = icon;
      window.__AGPA_GEMINI_SIDEBAR_LIMIT__ = -1;
      window.__AGPA_GEMINI_RESTYLE__ = true;
      window.__AGPA_GEMINI_SIDEBAR_CACHE__ = { items: [] };
      eval(sidebarCode);
      eval(inlineCode);
      window.__AGGeminiSwitch.open({ mode: "docked" });
      const guest = document.querySelector("[data-agpa-gemini] webview");
      guest.getURL = () =>
        "https://accounts.google.com/v3/signin/identifier?continue=https://gemini.google.com/app";
      guest.getWebContentsId = () => 1;
      guest.dispatchEvent(new Event("did-navigate"));
    },
    {
      catalogs,
      i18nCode,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon: ICON,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
    },
  );

  const emptyBtn = page.locator("[data-agpa-gemini-sidebar] .agpa-gs-empty");
  const refreshBtn = page.locator("[data-agpa-gs-refresh]");
  await expect(emptyBtn).toHaveText("请登录Gemini以同步对话");
  await expect(refreshBtn).not.toHaveAttribute("data-spinning", "true");
  const statusAfterRedirect = await page.evaluate(() =>
    window.__AGGeminiSidebar.status(),
  );
  expect(statusAfterRedirect.signedOut).toBe(true);
  expect(statusAfterRedirect.syncing).toBe(false);

  // 2. Guest-side signed-out landing page on gemini.google.com with a modern "登录" button
  //    (without legacy .signed-out-buttons) is detected immediately as signedOut: true
  await page.route("https://gemini.google.com/**", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: '<!doctype html><html><body><header><a href="https://accounts.google.com/v3/signin">登录</a></header><bard-sidenav></bard-sidenav></body></html>',
    }),
  );
  await page.goto("https://gemini.google.com/app");
  const guestSignedOut = await page.evaluate(
    ({ inlineCode, createRulesSrc, externalSrc, icon }) => {
      const match = inlineCode.match(
        /function installInGuest\([\s\S]*?\n {2}\}\n {2}async function isolated/,
      );
      if (!match) throw Error("installInGuest not found");
      const fnSrc = match[0].replace(/\n {2}async function isolated$/, "");
      const installInGuest = eval("(" + fnSrc + ")");
      const logged = [];
      const origInfo = console.info;
      console.info = (...args) => logged.push(args.join(" "));
      try {
        document.body.innerHTML =
          '<header><a href="https://accounts.google.com/v3/signin">登录</a></header><bard-sidenav></bard-sidenav>';
        installInGuest(
          {
            icon,
            signal: "agpa-test-sig",
            returnLabel: "Return",
            toggleShortcut: null,
            hideButton: true,
            restyle: false,
            syncTheme: false,
            sidebarLimit: -1,
            showFullSidebar: false,
            prewarmed: true,
            visible: false,
            theme: "light",
          },
          eval("(" + createRulesSrc + ")"),
          eval("(" + externalSrc + ")"),
        );
        const chatLog = logged.find((m) =>
          m.startsWith("agpa-test-sig:chats:"),
        );
        return chatLog
          ? JSON.parse(chatLog.slice("agpa-test-sig:chats:".length))
          : null;
      } finally {
        console.info = origInfo;
      }
    },
    {
      inlineCode,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
      icon: ICON,
    },
  );
  expect(guestSignedOut).toEqual({
    signedOut: true,
    activeId: "",
    items: [],
    ready: true,
    agent: { available: false, active: false, href: null },
  });
});

test("Gemini Agent entry auto-detects account entitlement, routes cleanly, and hides when unavailable or signed out", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const html = `<!doctype html>
    <html lang="zh-CN"><head><style>
      :root { --background:#fff; --foreground:#111; --muted-foreground:#666; --border:#e5e7eb; --primary:#2f75c3; }
      body { margin:0; display:flex; height:100vh; font-family:system-ui,sans-serif; }
      .sidebar { width:256px; display:flex; flex-direction:column; border-right:1px solid #e5e7eb; }
      [data-sidebar-scroll-container="true"] { flex:1; overflow:auto; }
    </style></head><body>
      <aside class="sidebar">
        <div class="px-2"><button data-testid="plugins-button">插件</button></div>
        <div data-sidebar-scroll-container="true"></div>
      </aside>
      <main style="flex:1;position:relative">
        <header data-testid="titlebar-right">
          <button data-testid="new-conversation-button">新对话</button>
        </header>
      </main>
    </body></html>`;
  await page.route("https://127.0.0.1:41999/test", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://127.0.0.1:41999/test");

  await page.evaluate(
    async ({
      catalogs,
      i18nCode,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon,
      createRulesSrc,
      externalSrc,
    }) => {
      globalThis.__AGPA_TRANSLATIONS__ = catalogs;
      globalThis.__AGPA_LANGUAGE__ = "zh";
      eval(i18nCode);
      window.__AGPA_TOGGLE_SHORTCUT__ = null;
      globalThis.__AGPACreateShortcutRules = eval("(" + createRulesSrc + ")");
      window.__AGPA_SWITCH_ASSETS__ = { antigravity: icon, gemini: icon };
      window.__AGPA_GEMINI_CSS__ = switchCSS;
      window.__AGPA_GEMINI_PREWARM__ = true;
      window.__AGPA_GEMINI_DOCKED__ = true;
      window.__testAgentCalls = [];
      window.__testPendingActions = [];
      window.__testSignal = "";
      window.electronNative = {
        executeJavaScriptInIsolatedWorld: async (_id, _world, code) => {
          window.__testAgentCalls.push(code);
          const m = code.match(/"signal":"(agpa-return-antigravity:[^"]+)"/);
          if (m) window.__testSignal = m[1];
          if (code.includes("takeActions")) {
            return window.__testPendingActions.splice(0);
          }
          return true;
        },
        openExternal: async () => {},
      };
      const origCreate = document.createElement.bind(document);
      document.createElement = function (tag, opts) {
        const el = origCreate(tag, opts);
        if (String(tag).toLowerCase() === "webview") {
          el.getURL = () => "https://gemini.google.com/app";
          el.getWebContentsId = () => 1;
          el.canGoBack = () => false;
          el.canGoForward = () => false;
          el.setZoomFactor = () => {};
          el.reload = () => {};
        }
        return el;
      };
      eval(switchCode);
      window.__AGPA_EXTERNAL_URL__ = eval("(" + externalSrc + ")");
      window.__AGPA_INLINE_ICON__ = icon;
      window.__AGPA_GEMINI_SIDEBAR_LIMIT__ = -1;
      window.__AGPA_GEMINI_RESTYLE__ = true;
      window.__AGPA_GEMINI_SIDEBAR_CACHE__ = { items: [] };
      eval(sidebarCode);
      eval(inlineCode);
      window.__AGGeminiSwitch?.open?.({ mode: "docked" });
      window.__AGGeminiSwitch?.hide?.();
      await window.__AGGeminiInline?.reapply?.();
      window.__pushAgentSnapshot = (snap) => {
        const guest = document.querySelector("[data-agpa-gemini] webview");
        if (guest && window.__testSignal) {
          const ev = new Event("console-message");
          if (guest.hasAttribute("data-agpa-gemini-view")) {
            window.__testPendingActions.push({ chats: snap });
            ev.message = window.__testSignal;
          } else {
            ev.message = window.__testSignal + ":chats:" + JSON.stringify(snap);
          }
          guest.dispatchEvent(ev);
        } else {
          window.__AGGeminiSidebar.setSnapshot(snap);
        }
      };
    },
    {
      catalogs: locales,
      i18nCode,
      switchCSS,
      switchCode,
      inlineCode,
      sidebarCode,
      icon: ICON,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
    },
  );

  const agentWrap = page.locator("[data-agpa-gs-agent-wrap]");
  const agentBtn = page.locator("[data-agpa-gs-agent]");

  // 1. Hidden by default when account does not have Gemini Agent
  await expect(agentWrap).toBeHidden();

  // 2. Appears right above Gemini chats when snapshot reports agent.available = true
  await page.evaluate(() => {
    window.__pushAgentSnapshot({
      signedOut: false,
      activeId: "chat-1",
      ready: true,
      items: [
        {
          id: "chat-1",
          href: "https://gemini.google.com/app/chat-1",
          title: "普通对话",
          pinned: false,
          index: 0,
        },
      ],
      agent: {
        available: true,
        active: false,
        href: "https://gemini.google.com/agent",
      },
    });
  });
  await expect(agentWrap).toBeVisible();
  await expect(agentBtn).toContainText("Gemini Agent");
  await expect(agentBtn.locator("svg")).toHaveCount(0);
  const positionedAboveHeader = await page.evaluate(() => {
    const wrap = document.querySelector("[data-agpa-gs-agent-wrap]");
    const header = document.querySelector(".agpa-gs-header");
    return wrap?.nextElementSibling === header;
  });
  expect(positionedAboveHeader).toBe(true);

  // 2b. Hovering Gemini Agent while hidden triggers immediate prewarmAgent
  await page.evaluate(() => {
    window.__testAgentCalls.length = 0;
  });
  await agentBtn.dispatchEvent("pointerenter");
  await page.waitForTimeout(240);
  const hoveredPrewarm = await page.evaluate(() =>
    window.__testAgentCalls.some((c) => c.includes("prewarmAgent")),
  );
  expect(hoveredPrewarm).toBe(true);

  // 3. Clicking Gemini Agent opens docked Fusion Mode and dispatches openAgent
  await agentBtn.click();
  const openedDocked = await page.evaluate(() => ({
    open: !!document.querySelector("[data-agpa-gemini]")?.open,
    docked: !!document
      .querySelector("[data-agpa-gemini]")
      ?.hasAttribute("data-agpa-docked"),
    calledOpenAgent: window.__testAgentCalls.some((c) =>
      c.includes("openAgent"),
    ),
  }));
  expect(openedDocked).toEqual({
    open: true,
    docked: true,
    calledOpenAgent: true,
  });

  // 4. Active state highlights Gemini Agent and clears regular chat row highlight
  await page.evaluate(() => {
    window.__AGGeminiSidebar.setSnapshot({
      signedOut: false,
      activeId: "chat-1",
      ready: true,
      items: [
        {
          id: "chat-1",
          href: "https://gemini.google.com/app/chat-1",
          title: "普通对话",
          pinned: false,
          index: 0,
        },
      ],
      agent: {
        available: true,
        active: true,
        href: "https://gemini.google.com/agent",
      },
    });
  });
  await expect(agentBtn).toHaveAttribute("data-active", "true");
  await expect(
    page.locator('[data-agpa-gemini-sidebar] .agpa-gs-row[data-active="true"]'),
  ).toHaveCount(0);

  // 5. Hides automatically when signed out or account lacks entitlement
  await page.evaluate(() => {
    window.__AGGeminiSidebar.setSnapshot({
      signedOut: true,
      activeId: "",
      ready: true,
      items: [],
      agent: { available: false, active: false, href: null },
    });
  });
  await expect(agentWrap).toBeHidden();

  // 6. Guest-side DOM detection finds Agent entry ("Agent 新") and ignores normal chats titled "Agent"
  await page.route("https://gemini.google.com/**", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><html><body></body></html>",
    }),
  );
  await page.goto("https://gemini.google.com/app");
  const guestDetections = await page.evaluate(
    ({ inlineCode, createRulesSrc, externalSrc, icon }) => {
      const match = inlineCode.match(
        /function installInGuest\([\s\S]*?\n {2}\}\n {2}async function isolated/,
      );
      const fnSrc = match[0].replace(/\n {2}async function isolated$/, "");
      const installInGuest = eval("(" + fnSrc + ")");
      const runWithDom = (html) => {
        globalThis.__agpaInlineReturn?.destroy?.();
        document.body.innerHTML = html;
        installInGuest(
          {
            icon,
            signal: "agpa-agent-test",
            returnLabel: "Return",
            toggleShortcut: null,
            hideButton: true,
            restyle: false,
            syncTheme: false,
            sidebarLimit: -1,
            showFullSidebar: false,
            prewarmed: true,
            visible: false,
            theme: "light",
          },
          eval("(" + createRulesSrc + ")"),
          eval("(" + externalSrc + ")"),
        );
        return globalThis.__agpaInlineReturn.getConversations();
      };
      const withAgent = runWithDom(
        '<bard-sidenav class="sidenav-open"><a href="/agent"><span>Agent</span><span>新</span></a><conversations-list><a data-test-id="conversation" href="/app/abc12345">普通对话</a></conversations-list></bard-sidenav>',
      );
      const prewarmOk = globalThis.__agpaInlineReturn.prewarmAgent({
        immediate: true,
      });
      const prefetchHref =
        document
          .querySelector("link[data-agpa-agent-prefetch]")
          ?.getAttribute("href") || null;
      const withoutAgent = runWithDom(
        '<bard-sidenav class="sidenav-open"><a href="/mystuff">库</a><conversations-list><a data-test-id="conversation" href="/app/abc12345">Agent</a></conversations-list></bard-sidenav>',
      );
      const prewarmWhenUnavailable = globalThis.__agpaInlineReturn.prewarmAgent(
        { immediate: true },
      );
      globalThis.__agpaInlineReturn?.destroy?.();
      return {
        withAgent: withAgent.agent,
        withoutAgent: withoutAgent.agent,
        prewarmOk,
        prefetchHref,
        prewarmWhenUnavailable,
      };
    },
    {
      inlineCode,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
      icon: ICON,
    },
  );
  expect(guestDetections).toEqual({
    withAgent: {
      available: true,
      active: false,
      href: "https://gemini.google.com/agent",
    },
    withoutAgent: {
      available: false,
      active: false,
      href: null,
    },
    prewarmOk: true,
    prefetchHref: "https://gemini.google.com/agent",
    prewarmWhenUnavailable: false,
  });
});

test("Gemini sidebar action menu stays inside sidebar bounds in docked WCV mode without clipping", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const html = `<!doctype html>
  <html>
    <head>
      <style>
        body { margin: 0; display: flex; height: 100vh; background: #fff; color: #0a0a0c; font-family: -apple-system, sans-serif; }
        .sidebar { width: 256px; height: 100%; display: flex; flex-direction: column; flex-shrink: 0; }
        [data-sidebar-scroll-container="true"] { flex: 1; min-height: 0; overflow-y: auto; }
      </style>
    </head>
    <body>
      <aside class="sidebar">
        <div data-sidebar-scroll-container="true">
          <div data-testid="section-header" data-title="Projects">Projects</div>
        </div>
      </aside>
    </body>
  </html>`;
  await page.route("https://native.test/**", (r) =>
    r.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://native.test/");
  await page.evaluate(
    ({ catalogs, i18nSrc, sbSrc }) => {
      window.__AGPA_LANGUAGE__ = "zh";
      window.__AGPA_TRANSLATIONS__ = catalogs;
      window.__AGPA_GEMINI_SIDEBAR_LIMIT__ = -1;
      window.__AGPA_GEMINI_SIDEBAR_CACHE__ = {
        items: [
          { id: "chat-quote", title: "报价回复优化", pinned: false, index: 0 },
          { id: "chat-law", title: "美国AI出口禁令", pinned: false, index: 1 },
        ],
        ready: true,
        signedOut: false,
      };
      document.documentElement.dataset.agpaWcvVisible = "true";
      document.documentElement.dataset.agpaGeminiDocked = "true";
      eval(i18nSrc);
      eval(sbSrc);
    },
    { catalogs: locales, i18nSrc: i18nCode, sbSrc: sidebarCode },
  );

  const firstRow = page.locator(".agpa-gs-row").first();
  await expect(firstRow).toBeVisible();
  await firstRow.hover();
  await firstRow.locator(".agpa-gs-more").click();

  const menu = page.locator("[data-agpa-gs-menu]");
  await expect(menu).toBeVisible();
  const bounds = await page.evaluate(() => {
    const aside = document.querySelector("aside.sidebar");
    const m = document.querySelector("[data-agpa-gs-menu]");
    return {
      navRight: aside.getBoundingClientRect().right,
      menuLeft: m.getBoundingClientRect().left,
      menuRight: m.getBoundingClientRect().right,
    };
  });
  expect(bounds.menuLeft).toBeGreaterThanOrEqual(6);
  expect(bounds.menuRight).toBeLessThanOrEqual(bounds.navRight);
});

test("conversationAction unwraps 2026 <gem-icon-button> to click the inner <button> for delete and syncs after dialog closes", async ({
  page,
}) => {
  const html = `<!doctype html><html><body class="light-theme">
    <bard-sidenav class="sidenav-open">
      <conversations-list>
        <mat-nav-list>
          <gem-nav-list-item data-test-id="conversation" jslog="track:click;c_quote123456">
            <a href="/app/quote123456"><span class="conversation-title">报价回复优化</span></a>
            <gem-icon-button data-test-id="actions-menu-button" class="gem-conversation-actions-menu-button">
              <button type="button" class="mdc-icon-button">⋮</button>
            </gem-icon-button>
          </gem-nav-list-item>
        </mat-nav-list>
      </conversations-list>
    </bard-sidenav>
    <div class="cdk-overlay-container"></div>
  </body></html>`;
  await page.route("https://gemini.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://gemini.google.com/app");

  const result = await page.evaluate(
    async ({ inlineCode, createRulesSrc, externalSrc, icon }) => {
      const match = inlineCode.match(
        /function installInGuest\(settings,createRules,validateExternal\)\{[\s\S]*?\n {2}\}\n {2}async function isolated/,
      );
      const fnSource = match[0].replace(/\n {2}async function isolated$/, "");
      const installInGuest = eval(`(${fnSource})`);
      const createRules = eval(`(${createRulesSrc})`);
      const validateExternal = eval(`(${externalSrc})`);

      let hostClicked = 0;
      let innerClicked = 0;
      let deleteClicked = 0;
      const hostEl = document.querySelector(
        'gem-icon-button[data-test-id="actions-menu-button"]',
      );
      const innerBtn = hostEl.querySelector("button");
      hostEl.addEventListener("click", (e) => {
        if (e.target === hostEl) hostClicked++;
      });
      innerBtn.addEventListener("click", () => {
        innerClicked++;
        const overlay = document.querySelector(".cdk-overlay-container");
        overlay.innerHTML = `
          <div class="mat-mdc-menu-panel conversation-actions-menu" role="menu">
            <button role="menuitem" data-test-id="pin-button">固定</button>
            <button role="menuitem" data-test-id="rename-button">重命名</button>
            <button role="menuitem" data-test-id="delete-button">删除</button>
          </div>`;
        overlay
          .querySelector('[data-test-id="delete-button"]')
          .addEventListener("click", () => {
            deleteClicked++;
            overlay.innerHTML = `<div role="dialog"><button data-test-id="confirm-button">删除</button></div>`;
          });
      });

      installInGuest(
        {
          icon,
          signal: "sig-test",
          returnLabel: "Return",
          toggleShortcut: "Ctrl+Alt+G",
          hideButton: true,
          restyle: true,
          syncTheme: false,
          sidebarLimit: 10,
          showFullSidebar: false,
          theme: {
            bg: "rgb(255, 255, 255)",
            fg: "rgb(10, 10, 12)",
            font: "Inter, sans-serif",
            isDark: false,
          },
        },
        createRules,
        validateExternal,
      );

      const res = await globalThis.__agpaInlineReturn.conversationAction({
        action: "delete",
        id: "quote123456",
        title: "报价回复优化",
      });
      const dialogOpened = !!document.querySelector(
        '.cdk-overlay-container [role="dialog"]',
      );
      const sidenavActionCleaned = !(
        "agpaSidenavAction" in document.documentElement.dataset
      );
      globalThis.__agpaInlineReturn?.destroy?.();
      return {
        res,
        hostClicked,
        innerClicked,
        deleteClicked,
        dialogOpened,
        sidenavActionCleaned,
      };
    },
    {
      inlineCode,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
      icon: ICON,
    },
  );

  expect(result).toEqual({
    res: { ok: true },
    hostClicked: 0,
    innerClicked: 1,
    deleteClicked: 1,
    dialogOpened: true,
    sidenavActionCleaned: true,
  });
});

test("openConversation activates hidden sidenav for SPA click, waits past 650ms during route load, and auto-recovers stalled new chat", async ({
  page,
}) => {
  const html = `<!doctype html><html><body class="light-theme">
    <bard-sidenav class="sidenav-open">
      <conversations-list>
        <mat-nav-list>
          <gem-nav-list-item data-test-id="conversation" data-conversation-id="c_old11111111">
            <a href="/app/old11111111"><span class="conversation-title">旧对话</span></a>
          </gem-nav-list-item>
        </mat-nav-list>
      </conversations-list>
    </bard-sidenav>
    <main>
      <zero-state>需要我为你做些什么？</zero-state>
      <rich-textarea><div contenteditable="true" role="textbox"></div></rich-textarea>
      <button data-test-id="send-button" aria-label="发送">发送</button>
    </main>
  </body></html>`;
  await page.route("https://gemini.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://gemini.google.com/app");

  const result = await page.evaluate(
    async ({ inlineCode, createRulesSrc, externalSrc, icon }) => {
      const match = inlineCode.match(
        /function installInGuest\(settings,createRules,validateExternal\)\{[\s\S]*?\n {2}\}\n {2}async function isolated/,
      );
      const fnSource = match[0].replace(/\n {2}async function isolated$/, "");
      const installInGuest = eval(`(${fnSource})`);
      const createRules = eval(`(${createRulesSrc})`);
      const validateExternal = eval(`(${externalSrc})`);

      installInGuest(
        {
          icon,
          signal: "sig-test",
          returnLabel: "Return",
          toggleShortcut: "Ctrl+Alt+G",
          hideButton: true,
          restyle: true,
          syncTheme: false,
          sidebarLimit: 10,
          showFullSidebar: false,
          theme: {
            bg: "rgb(255, 255, 255)",
            fg: "rgb(10, 10, 12)",
            font: "Inter, sans-serif",
            isDark: false,
          },
        },
        createRules,
        validateExternal,
      );

      // 1. Verify stalled new-chat submit auto-opens newly created sidebar chat after 2.2s
      const sendBtn = document.querySelector('[data-test-id="send-button"]');
      sendBtn.click();

      const navList = document.querySelector("mat-nav-list");
      const newItem = document.createElement("gem-nav-list-item");
      newItem.setAttribute("data-test-id", "conversation");
      newItem.setAttribute("data-conversation-id", "c_new22222222");
      newItem.innerHTML =
        '<a href="/app/new22222222"><span class="conversation-title">松下 GX9 NOVA 项目介绍</span></a>';
      let sawInteractiveDuringClick = false;
      let autoOpenedNewChat = false;
      newItem.querySelector("a").addEventListener("click", (e) => {
        e.preventDefault();
        sawInteractiveDuringClick =
          document.documentElement.dataset.agpaSidenavAction === "true";
        autoOpenedNewChat = true;
        history.pushState({}, "", "/app/new22222222");
        const msg = document.createElement("user-query");
        msg.textContent = "你好";
        document.querySelector("main").append(msg);
      });
      navList.prepend(newItem);
      globalThis.__agpaInlineReturn.syncNow(true);

      await new Promise((r) => setTimeout(r, 2500));
      const healthAfter =
        globalThis.__agpaInlineReturn.inspectConversationHealth("new22222222");
      globalThis.__agpaInlineReturn?.destroy?.();
      return {
        sawInteractiveDuringClick,
        autoOpenedNewChat,
        finalPath: location.pathname,
        healthy: healthAfter.healthy,
      };
    },
    {
      inlineCode,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
      icon: ICON,
    },
  );

  expect(result).toEqual({
    sawInteractiveDuringClick: true,
    autoOpenedNewChat: true,
    finalPath: "/app/new22222222",
    healthy: true,
  });
});

test("narrow mat-sidenav hydration never clicks side-nav-sparkle-button (which resets to /app) and uses external menu button", async ({
  page,
}) => {
  const html = `<!doctype html><html><body class="light-theme">
    <mat-sidenav class="mat-drawer mat-sidenav mat-drawer-over" aria-label="侧边导航栏">
      <side-navigation-content class="ia-redesign lr26 rail">
        <side-nav-sparkle-button>
          <a data-test-id="side-nav-sparkle-button" href="/" aria-label="Gemini – 发起新对话">Gemini</a>
          <button data-test-id="side-nav-sparkle-button" aria-label="打开边栏"></button>
        </side-nav-sparkle-button>
        <conversations-list></conversations-list>
      </side-navigation-content>
    </mat-sidenav>
    <div class="mat-drawer-content">
      <chat-app-side-nav-menu-button>
        <side-nav-menu-button>
          <gem-icon-button data-test-id="side-nav-menu-button">
            <button aria-label="主菜单"></button>
          </gem-icon-button>
        </side-nav-menu-button>
      </chat-app-side-nav-menu-button>
      <main>
        <user-query>介绍一下松下gx9 nova项目</user-query>
      </main>
    </div>
  </body></html>`;
  await page.route("https://gemini.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://gemini.google.com/app/cb5bd6c53323422c");

  const result = await page.evaluate(
    async ({ inlineCode, createRulesSrc, externalSrc, icon }) => {
      const match = inlineCode.match(
        /function installInGuest\(settings,createRules,validateExternal\)\{[\s\S]*?\n {2}\}\n {2}async function isolated/,
      );
      const fnSource = match[0].replace(/\n {2}async function isolated$/, "");
      const installInGuest = eval(`(${fnSource})`);
      const createRules = eval(`(${createRulesSrc})`);
      const validateExternal = eval(`(${externalSrc})`);

      let sparkleClicks = 0;
      let menuClicks = 0;
      const sparkleBtn = document.querySelector(
        'button[data-test-id="side-nav-sparkle-button"]',
      );
      sparkleBtn.addEventListener("click", () => {
        sparkleClicks++;
        // Real 2026 narrow Gemini behavior: clicking this button navigates back to /app!
        history.pushState({}, "", "/app");
      });
      const menuBtn = document.querySelector("side-nav-menu-button button");
      menuBtn.addEventListener("click", () => {
        menuClicks++;
        document
          .querySelector("mat-sidenav")
          .classList.add("mat-drawer-opened");
        document.querySelector("conversations-list").innerHTML =
          '<gem-nav-list-item data-test-id="conversation" data-conversation-id="c_cb5bd6c53323422c"><a href="/app/cb5bd6c53323422c"><span class="conversation-title">松下 GX9 NOVA 项目介绍</span></a></gem-nav-list-item>';
      });

      installInGuest(
        {
          icon,
          signal: "sig-test",
          returnLabel: "Return",
          toggleShortcut: "Ctrl+Alt+G",
          hideButton: true,
          restyle: true,
          syncTheme: false,
          sidebarLimit: 10,
          showFullSidebar: false,
          theme: {
            bg: "rgb(255, 255, 255)",
            fg: "rgb(10, 10, 12)",
            font: "Inter, sans-serif",
            isDark: false,
          },
        },
        createRules,
        validateExternal,
      );

      // Wait through initial 2 quiet hydration polls (2 * 800ms) + menu click hydration
      await new Promise((r) => setTimeout(r, 2200));
      const snap = globalThis.__agpaInlineReturn.getConversations();
      globalThis.__agpaInlineReturn?.destroy?.();
      return {
        sparkleClicks,
        menuClicks,
        finalPath: location.pathname,
        itemCount: snap.items.length,
        firstTitle: snap.items[0]?.title || "",
      };
    },
    {
      inlineCode,
      createRulesSrc: shortcutsCfg.createShortcutRules.toString(),
      externalSrc: externalURL.toString(),
      icon: ICON,
    },
  );

  expect(result).toEqual({
    sparkleClicks: 0,
    menuClicks: 1,
    finalPath: "/app/cb5bd6c53323422c",
    itemCount: 1,
    firstTitle: "松下 GX9 NOVA 项目介绍",
  });
});
