"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function makeDomNode(tag, attrs = {}, children = []) {
  const attrMap = new Map(Object.entries(attrs));
  const node = {
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    className: String(attrs.class || ""),
    parentElement: null,
    childNodes: [],
    children: [],
    dataset: {},
    isConnected: true,
    style: {},
    offsetWidth: 296,
    offsetHeight: 220,
    classList: {
      contains: () => false,
    },
    getAttribute(k) {
      return attrMap.has(k) ? attrMap.get(k) : null;
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k.startsWith("data-")) {
        const camel = k
          .slice(5)
          .replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        node.dataset[camel] = String(v);
      }
    },
    removeAttribute(k) {
      attrMap.delete(k);
    },
    hasAttribute(k) {
      return attrMap.has(k);
    },
    get textContent() {
      return node.childNodes
        .map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent))
        .join("");
    },
    set textContent(v) {
      node.childNodes = [{ nodeType: 3, nodeValue: String(v), parentElement: node }];
    },
    matches(sel) {
      return sel.split(",").some((part) => {
        const s = part.trim();
        if (!s) return false;
        if (s === "button") return node.tagName === "BUTTON";
        if (s === "[role=button]") return node.getAttribute("role") === "button";
        const tid = /^\[data-testid=["']?([^"'\]]+)["']?\]$/.exec(s);
        if (tid) return node.getAttribute("data-testid") === tid[1];
        if (s.startsWith("#")) return node.getAttribute("id") === s.slice(1);
        return false;
      });
    },
    closest(sel) {
      let cur = node;
      while (cur) {
        if (typeof cur.matches === "function" && cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === node) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = (el) => {
        for (const c of el.children || []) {
          if (c.matches?.(sel)) out.push(c);
          walk(c);
        }
      };
      walk(node);
      return out;
    },
    querySelector(sel) {
      return node.querySelectorAll(sel)[0] || null;
    },
    append(...items) {
      for (const item of items) {
        if (!item) continue;
        if (typeof item === "string") {
          node.childNodes.push({ nodeType: 3, nodeValue: item, parentElement: node });
        } else {
          item.parentElement = node;
          node.childNodes.push(item);
          if (item.nodeType === 1) node.children.push(item);
        }
      }
    },
    replaceChildren(...items) {
      node.childNodes = [];
      node.children = [];
      node.append(...items);
    },
    remove() {
      node.isConnected = false;
    },
    before() {},
    after() {},
    addEventListener() {},
    removeEventListener() {},
    click() {
      if (typeof node.onclick === "function") node.onclick();
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 100, bottom: 30, width: 100, height: 30 };
    },
  };
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("data-")) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      node.dataset[camel] = String(v);
    }
  }
  for (const c of children) {
    c.parentElement = node;
    node.childNodes.push(c);
    if (c.nodeType === 1) node.children.push(c);
  }
  return node;
}

test("REQ-041 High-1: native-workarounds yields right-click on 2.43.0 holiday-snow-ridge-hit (native menu) and holiday-hat-button, but keeps fallback on legacy snow ridge", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "common", "native-workarounds.js"),
    "utf8",
  );
  const docListeners = new Map();
  const dismissBtn = makeDomNode(
    "button",
    {
      "data-testid": "holiday-frost-dismiss-button",
      "aria-label": "Hide Seasonal Touches",
    },
    [{ nodeType: 3, nodeValue: "Hide Seasonal Touches" }],
  );
  const ridgeNative = makeDomNode("div", {
    "data-testid": "holiday-snow-ridge-hit",
  });
  ridgeNative.__reactProps$test = { onContextMenu() {} };

  const ridgeLegacy = makeDomNode("div", {
    "data-testid": "holiday-snow-ridge-hit",
  });
  const hatBtn = makeDomNode("button", {
    "data-testid": "holiday-hat-button",
    "aria-label": "Holiday reset gift",
  });

  const overlay = makeDomNode(
    "div",
    { "data-testid": "holiday-snow-overlay" },
    [ridgeNative, ridgeLegacy, dismissBtn],
  );
  const body = makeDomNode("body", {}, [overlay, hatBtn]);

  const context = {
    __AGPA_NATIVE_WORKAROUNDS__: true,
    __AGPA_BATTERY_POWER_SAVE__: false,
    document: {
      hidden: false,
      visibilityState: "visible",
      hasFocus: () => true,
      head: { append() {} },
      body,
      documentElement: { nodeType: 1 },
      createElement: () => makeDomNode("style"),
      querySelector: () => null,
      addEventListener: (type, fn) => docListeners.set(type, fn),
      removeEventListener: (type, fn) => {
        if (docListeners.get(type) === fn) docListeners.delete(type);
      },
    },
    window: { addEventListener() {}, removeEventListener() {} },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
  vm.createContext(context);
  vm.runInContext(source, context);

  const onContextMenu = docListeners.get("contextmenu");
  assert.equal(typeof onContextMenu, "function");

  // 1. 2.43.0 holiday-hat-button must NOT be intercepted
  let prevented = false;
  let stopped = false;
  onContextMenu({
    target: hatBtn,
    clientX: 20,
    clientY: 20,
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {
      stopped = true;
    },
  });
  assert.equal(prevented, false);
  assert.equal(stopped, false);
  assert.equal(dismissBtn.hasAttribute("data-agpa-snow-revealed"), false);

  // 2. 2.43.0 holiday-snow-ridge-hit with native React onContextMenu must NOT be intercepted
  onContextMenu({
    target: ridgeNative,
    clientX: 40,
    clientY: 10,
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {
      stopped = true;
    },
  });
  assert.equal(prevented, false);
  assert.equal(stopped, false);
  assert.equal(dismissBtn.hasAttribute("data-agpa-snow-revealed"), false);

  // 3. Legacy holiday-snow-ridge-hit (without native context menu handler) still reveals fallback dismiss button
  onContextMenu({
    target: ridgeLegacy,
    clientX: 40,
    clientY: 10,
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {
      stopped = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(dismissBtn.hasAttribute("data-agpa-snow-revealed"), true);

  context.__AGNativeWorkarounds.destroy();
});

test("REQ-041 High-2 & Med-3: native-locales & native-i18n cover 2.43.0 holiday/banked-reset strings and honor official i18n with gap-fill", () => {
  const nativeCatalogs = require(path.join(ROOT, "common", "native-locales.json"));
  assert.equal(nativeCatalogs.zh["Hide holiday hat"], "隐藏圣诞帽");
  assert.equal(nativeCatalogs["zh-TW"]["Hide holiday hat"], "隱藏聖誕帽");
  assert.equal(nativeCatalogs.zh["Holiday reset gift"], "节日重置礼物");
  assert.equal(nativeCatalogs.zh["Response Language"], "回复语言");
  assert.equal(nativeCatalogs.zh["Banked Resets"], "储备重置");

  const nativeScript = fs.readFileSync(
    path.join(ROOT, "common", "native-i18n.js"),
    "utf8",
  );

  const makeText = (value, inChrome = false) => ({
    nodeType: 3,
    nodeValue: value,
    parentElement: {
      closest(sel) {
        if (inChrome && sel.includes("sidebar-split")) return {};
        return null;
      },
    },
  });

  // Mode A: Official English host -> translates 2.43.0 banked reset & holiday dynamic + static strings
  const n1 = makeText("Use banked reset (2 left)", true);
  const n2 = makeText("3 banked resets available", true);
  const n3 = makeText("Redeemed Holiday reset! Gemini quota back to 100%.", true);
  const n4 = makeText("You have Holiday reset — use it now to restore 100%.", true);
  const n5 = makeText("Out of quota · resets in 2h 15m", true);
  const n6 = makeText(
    "Display language was automatically set to 简体中文 based on your system settings.",
    true,
  );
  const n7 = makeText("Hide holiday hat", false);
  const n8 = makeText("New Conversation", true);
  const nodes = [n1, n2, n3, n4, n5, n6, n7, n8];

  let docLang = "en";
  const lang = "zh";
  const ctx = {
    __AGPA_NATIVE_TRANSLATIONS__: nativeCatalogs,
    __AGPAI18n: {
      get language() {
        return lang;
      },
      subscribe() {
        return () => {};
      },
    },
    NodeFilter: { SHOW_TEXT: 4 },
    WeakRef,
    queueMicrotask,
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    document: {
      documentElement: {
        get lang() {
          return docLang;
        },
      },
      body: { nodeType: 1 },
      querySelectorAll: () => [{ closest: () => null }],
      createTreeWalker: () => {
        let i = 0;
        return { nextNode: () => nodes[i++] || null };
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(nativeScript, ctx);

  assert.equal(n1.nodeValue, "使用储备重置（剩余 2 次）");
  assert.equal(n2.nodeValue, "可用 3 次储备重置");
  assert.equal(n3.nodeValue, "已兑换 Holiday reset！Gemini quota 已恢复至 100%。");
  assert.equal(n4.nodeValue, "您有 Holiday reset，立即使用即可恢复至 100%。");
  assert.equal(n5.nodeValue, "配额已用完 · 2小时15分钟后重置");
  assert.equal(n6.nodeValue, "已根据您的系统设置将显示语言自动设为“简体中文”。");
  assert.equal(n7.nodeValue, "隐藏圣诞帽");
  assert.equal(n8.nodeValue, "新建对话");

  // Mode B: Official zh-CN enabled -> yields regular UI strings (restored), gap-fills untranslated holiday strings
  docLang = "zh-CN";
  ctx.__AGPANativeI18n.apply();
  assert.equal(n8.nodeValue, "New Conversation");
  assert.equal(n7.nodeValue, "隐藏圣诞帽");

  // Mode C: Official ja enabled while plugin is zh -> fully yields everything
  docLang = "ja";
  ctx.__AGPANativeI18n.apply();
  assert.equal(n7.nodeValue, "Hide holiday hat");
  assert.equal(n8.nodeValue, "New Conversation");

  ctx.__AGPANativeI18n.destroy();
});

test("REQ-041 Med-3: model-ui passes Boolean(force) to retrieveUserQuotaSummary and exposes bankedResets", async () => {
  const modelUiSrc = fs.readFileSync(
    path.join(ROOT, "common", "model-ui.js"),
    "utf8",
  );
  const calls = [];
  const fakeService = {
    async retrieveUserQuotaSummary(...args) {
      calls.push(args);
      return {
        response: {
          groups: [
            {
              displayName: "Gemini",
              buckets: [
                {
                  bucketId: "b1",
                  window: "5h",
                  remaining: { case: "remainingFraction", value: 0.75 },
                },
              ],
            },
          ],
          bankedResets: [
            {
              resetId: "r-used",
              displayLabel: "Expired",
              remainingCount: 0,
              claimable: false,
            },
            {
              resetId: "r-holiday",
              displayLabel: "Holiday reset",
              remainingCount: 2,
              claimable: true,
              bucketIds: ["b1"],
            },
          ],
        },
      };
    },
  };
  const settingsBtn = makeDomNode("button", {
    "data-testid": "settings-button",
  });
  settingsBtn.__reactFiber$test = {
    memoizedProps: { value: { core: { cloudCodeService: fakeService } } },
    return: null,
  };
  const body = makeDomNode("body", {}, [settingsBtn]);
  const head = makeDomNode("head", {});

  const context = {
    __AGPAI18n: {
      language: "zh",
      t: (k, vals) => {
        let s = k;
        if (vals) for (const [a, b] of Object.entries(vals)) s = s.replace(`{${a}}`, String(b));
        return s;
      },
      set: (el, k) => {
        el.textContent = k;
      },
      subscribe: () => () => {},
    },
    __AGPAProviderFor: () => null,
    __AGPAPermissionFor: () => null,
    __AGPAMigrateOrchestrator: (x) => x,
    __AGPA_LAB_ICONS__: {},
    __AGPA_MODEL_PREFERENCES__: { version: 1, models: {} },
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
    document: {
      head,
      body,
      createElement: (tag) => makeDomNode(tag),
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      addEventListener() {},
      removeEventListener() {},
    },
    window: { addEventListener() {}, removeEventListener() {} },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
    queueMicrotask: () => {},
    getComputedStyle: () => ({ display: "block", color: "#000" }),
    innerWidth: 1280,
    innerHeight: 800,
  };
  vm.createContext(context);
  vm.runInContext(modelUiSrc, context);

  const groups = await context.__AGModelUI.getQuota(false);
  assert.equal(groups.length, 1);
  assert.deepEqual(calls[0], [false]);

  const banked = context.__AGModelUI.getBankedResets();
  assert.equal(banked.length, 1);
  assert.equal(banked[0].resetId, "r-holiday");
  assert.equal(banked[0].remainingCount, 2);

  await context.__AGModelUI.getQuota(true);
  assert.deepEqual(calls[1], [true]);

  // Verify standalone Usage popup renders banked reset shortcut button
  const anchor = makeDomNode("button", {});
  context.__AGModelUI.openUsage(anchor, false);
  const resetBtn = body.querySelectorAll("button").find((b) =>
    b.hasAttribute("data-agpa-banked-resets"),
  );
  assert.ok(resetBtn, "expected banked resets button in standalone usage popup");
  assert.equal(resetBtn.getAttribute("data-agpa-banked-resets"), "2");

  context.__AGModelUI.destroy();
});

test("REQ-041 Low-4 & High-2 static checks: model-controls multilingual close selector & app-settings host i18n hint", () => {
  const modelControlsSrc = fs.readFileSync(
    path.join(ROOT, "common", "model-controls.js"),
    "utf8",
  );
  assert.match(modelControlsSrc, /button\[aria-label="閉じる"\]/);
  assert.match(modelControlsSrc, /button\[aria-label="Schließen"\]/);
  assert.match(modelControlsSrc, /button\[data-dialog-close\]/);

  const appSettingsSrc = fs.readFileSync(
    path.join(ROOT, "common", "app-settings.js"),
    "utf8",
  );
  assert.match(appSettingsSrc, /#appearance-language/);
  assert.match(appSettingsSrc, /Plugin language & translation/);
  assert.match(appSettingsSrc, /data-agpa-host-i18n/);

  const usageSrc = fs.readFileSync(
    path.join(ROOT, "common", "usage-dashboard.js"),
    "utf8",
  );
  assert.match(usageSrc, /getBankedResets/);
  assert.match(usageSrc, /agpa-banked-banner/);
});

test("REQ-041 Settings nav: 2.43.0 Usage & future native tabs do not get duplicate folder icons or hijack the Agent section as Projects", () => {
  const navSrc = fs.readFileSync(
    path.join(ROOT, "common", "settings-navigation.js"),
    "utf8",
  );
  assert.match(navSrc, /\bUsage:\s*'/);
  assert.match(navSrc, /\bDevices:\s*'/);
  assert.match(navSrc, /if\s*\(!project\s*&&\s*nativeIcon\)/);
  assert.match(navSrc, /findPreferencesSectionGroup/);
  assert.match(navSrc, /data-agpa-plugin-nav-heading/);
  assert.match(navSrc, /data-agpa-plugin-nav-group/);

  const modelUiSrc = fs.readFileSync(
    path.join(ROOT, "common", "model-ui.js"),
    "utf8",
  );
  assert.match(modelUiSrc, /settings-nav-item-Usage/);
});

test("model-ui auto-forces fresh cloud quota after cooldown (15s dashboard / 30s hover popup) while throttling bursts", async () => {
  const modelUiSrc = fs.readFileSync(
    path.join(ROOT, "common", "model-ui.js"),
    "utf8",
  );
  let now = 1_700_000_000_000;
  const calls = [];
  const service = {
    async retrieveUserQuotaSummary(...args) {
      calls.push(args);
      return {
        response: {
          groups: [
            {
              displayName: "Gemini",
              buckets: [
                {
                  bucketId: "b1",
                  window: "5h",
                  remaining: { case: "remainingFraction", value: 0.9 },
                },
              ],
            },
          ],
          bankedResets: [],
        },
      };
    },
  };
  const makeDomNode = (tag, attrs = {}) => {
    const attrMap = new Map(Object.entries(attrs));
    const el = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      children: [],
      style: {},
      dataset: {},
      className: attrs.class || "",
      textContent: "",
      isConnected: true,
      parentElement: null,
      append(...items) {
        for (const it of items) {
          if (it && typeof it === "object") {
            it.parentElement = el;
            el.children.push(it);
          }
        }
      },
      before() {},
      remove() {
        el.isConnected = false;
      },
      replaceChildren() {
        el.children = [];
      },
      setAttribute(k, v) {
        attrMap.set(k, String(v));
      },
      getAttribute(k) {
        return attrMap.has(k) ? attrMap.get(k) : null;
      },
      hasAttribute(k) {
        return attrMap.has(k);
      },
      removeAttribute(k) {
        attrMap.delete(k);
      },
      toggleAttribute(k, force) {
        if (force) attrMap.set(k, "");
        else attrMap.delete(k);
      },
      addEventListener() {},
      removeEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      contains() {
        return false;
      },
      focus() {},
      getBoundingClientRect() {
        return { left: 10, right: 120, top: 600, bottom: 632, width: 110, height: 32 };
      },
      getClientRects() {
        return [{ width: 100, height: 32 }];
      },
    };
    return el;
  };
  const settingsBtn = makeDomNode("button", { "data-testid": "settings-button" });
  settingsBtn.__reactFiber$test = {
    memoizedProps: { value: { core: { cloudCodeService: service } } },
    return: null,
  };
  const head = makeDomNode("head");
  const body = makeDomNode("body");
  const FakeDate = class extends Date {
    static now() {
      return now;
    }
  };
  const context = {
    Date: FakeDate,
    __AGPAI18n: {
      language: "zh",
      t: (s) => s,
      set: (n, s) => {
        n.textContent = s;
      },
      attrs: () => {},
      subscribe: () => () => {},
    },
    __AGPAProviderFor: () => null,
    __AGPAPermissionFor: () => null,
    __AGPAMigrateOrchestrator: () => ({}),
    __AGPA_LAB_ICONS__: {},
    __AGPA_MODEL_PREFERENCES__: { version: 1, models: {} },
    document: {
      head,
      body,
      createElement: (tag) => makeDomNode(tag),
      querySelector: (sel) => (sel === "[data-testid=settings-button]" ? settingsBtn : null),
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {},
    },
    window: { addEventListener() {}, removeEventListener() {} },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    Node: function () {},
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
    queueMicrotask: () => {},
    getComputedStyle: () => ({ display: "block", color: "#000" }),
    innerWidth: 1280,
    innerHeight: 800,
  };
  vm.createContext(context);
  vm.runInContext(modelUiSrc, context);

  // 1. Opening dashboard for the first time with 15s cooldown forces a real cloud fetch
  await context.__AGModelUI.getQuota(false, 15000);
  assert.deepEqual(calls, [[true]]);

  // 2. Within 15s, re-opening dashboard or hovering View Usage reuses fresh cache without re-fetching
  now += 10_000;
  await context.__AGModelUI.getQuota(false, 15000);
  context.__AGModelUI.openUsage(makeDomNode("button"), false);
  assert.deepEqual(calls, [[true]]);

  // 3. After 15s, opening dashboard triggers force=true again
  now += 6_000;
  await context.__AGModelUI.getQuota(false, 15000);
  assert.deepEqual(calls, [[true], [true]]);

  // 4. Hover popup uses 30s cooldown: at +20s no force; at +31s auto-forces refresh
  now += 20_000;
  context.__AGModelUI.openUsage(makeDomNode("button"), false);
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(calls, [[true], [true]]);

  now += 11_000;
  context.__AGModelUI.openUsage(makeDomNode("button"), false);
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(calls, [[true], [true], [true]]);

  context.__AGModelUI.destroy();
});
