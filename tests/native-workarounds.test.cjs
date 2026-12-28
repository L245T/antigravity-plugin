"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const script = fs.readFileSync(
  path.join(__dirname, "../common/native-workarounds.js"),
  "utf8",
);
const prefs = require("../common/app-preferences.cjs");

function createDomFixture(initialEnabled = true) {
  const headChildren = [];
  const docListeners = new Map();
  const winListeners = new Map();
  const makeNode = (tag) => ({
    tagName: tag.toUpperCase(),
    nodeType: 1,
    id: "",
    textContent: "",
    isConnected: false,
    remove() {
      this.isConnected = false;
      const idx = headChildren.indexOf(this);
      if (idx >= 0) headChildren.splice(idx, 1);
    },
  });
  const head = {
    append(node) {
      node.isConnected = true;
      headChildren.push(node);
    },
  };
  let treeNodes = [];
  const context = {
    __AGPA_NATIVE_WORKAROUNDS__: initialEnabled,
    NodeFilter: { SHOW_TEXT: 4 },
    document: {
      head,
      body: { nodeType: 1, querySelectorAll: () => [] },
      documentElement: { nodeType: 1 },
      createElement: makeNode,
      querySelector: () => null,
      createTreeWalker: () => {
        let i = 0;
        return { nextNode: () => treeNodes[i++] || null };
      },
      addEventListener(type, fn) {
        docListeners.set(type, fn);
      },
      removeEventListener(type, fn) {
        if (docListeners.get(type) === fn) docListeners.delete(type);
      },
    },
    window: {
      addEventListener(type, fn) {
        winListeners.set(type, fn);
      },
      removeEventListener(type, fn) {
        if (winListeners.get(type) === fn) winListeners.delete(type);
      },
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
  };
  vm.createContext(context);
  vm.runInContext(script, context);
  return {
    api: context.__AGNativeWorkarounds,
    context,
    headChildren,
    docListeners,
    setTreeNodes(nodes) {
      treeNodes = nodes;
    },
  };
}

test("native-workarounds toggles media-modal no-drag CSS and cleans up on destroy", () => {
  const f = createDomFixture(true);
  assert.equal(f.api.status().enabled, true);
  assert.equal(f.api.status().styleInstalled, true);
  assert.equal(f.headChildren.length, 1);
  assert.match(f.headChildren[0].textContent, /media-modal/);
  assert.match(f.headChildren[0].textContent, /-webkit-app-region:\s*no-drag/);

  f.api.setEnabled(false);
  assert.equal(f.api.status().enabled, false);
  assert.equal(f.api.status().styleInstalled, false);
  assert.equal(f.headChildren.length, 0);

  f.api.setEnabled(true);
  assert.equal(f.headChildren.length, 1);

  f.api.destroy();
  assert.equal(f.headChildren.length, 0);
});

test("native-workarounds recovers blank viewport and bottom scroll after confirmation card unmount", () => {
  const f = createDomFixture(true);

  // Case 1: confirmation card unmounted (scrollHeight shrank by 260px) while user was at bottom
  const scrollerShrink = {
    isConnected: true,
    scrollHeight: 940,
    clientHeight: 600,
    scrollTop: 500,
    getBoundingClientRect: () => ({ top: 0, bottom: 600, height: 600 }),
  };
  f.setTreeNodes([
    {
      nodeValue: "Streaming reply",
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({
          top: 400,
          bottom: 440,
          width: 300,
          height: 40,
        }),
      },
    },
  ]);
  const shrunkAdjusted = f.api.recoverScroll(scrollerShrink, {
    wasNearBottom: true,
    prevScrollHeight: 1200,
  });
  assert.equal(shrunkAdjusted, true);
  assert.equal(scrollerShrink.scrollTop, 340);

  // Case 2: last content block jumped completely above viewport top (blank viewport)
  const scrollerBlank = {
    isConnected: true,
    scrollHeight: 1600,
    clientHeight: 600,
    scrollTop: 900,
    getBoundingClientRect: () => ({ top: 40, bottom: 640, height: 600 }),
  };
  f.setTreeNodes([
    {
      nodeValue: "Agent output above viewport",
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({
          top: -120,
          bottom: -80,
          width: 400,
          height: 40,
        }),
      },
    },
  ]);
  const blankAdjusted = f.api.recoverScroll(scrollerBlank, {
    wasNearBottom: false,
    prevScrollHeight: 1600,
  });
  assert.equal(blankAdjusted, true);
  assert.ok(scrollerBlank.scrollTop < 900);

  // Case 3: single running step pinned near top edge with huge blank spacer below it
  const scrollerOrphanTop = {
    isConnected: true,
    scrollHeight: 2200,
    clientHeight: 700,
    scrollTop: 1500,
    getBoundingClientRect: () => ({ top: 40, bottom: 740, height: 700 }),
  };
  f.setTreeNodes([
    {
      nodeValue: "Running tool step pinned at top",
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({
          top: 60,
          bottom: 92,
          width: 320,
          height: 32,
        }),
      },
    },
  ]);
  const orphanAdjusted = f.api.recoverScroll(scrollerOrphanTop, {
    wasNearBottom: true,
    prevScrollHeight: 2400,
  });
  assert.equal(orphanAdjusted, true);
  assert.ok(scrollerOrphanTop.scrollTop < 1500);

  // Disabled state never mutates scrollTop
  f.api.setEnabled(false);
  const before = scrollerBlank.scrollTop;
  assert.equal(f.api.recoverScroll(scrollerBlank, { wasNearBottom: true, prevScrollHeight: 2000 }), false);
  assert.equal(scrollerBlank.scrollTop, before);
  f.api.destroy();
});

test("native-workarounds redirects sidebar row right-click to the row's three-dots menu when enabled", () => {
  const f = createDomFixture(true);
  const onContextMenu = f.docListeners.get("contextmenu");
  assert.equal(typeof onContextMenu, "function");

  let clicked = 0;
  let prevented = false;
  let stopped = false;
  const moreBtn = {
    getAttribute: () => "false",
    click() {
      clicked++;
    },
  };
  const row = {
    querySelector: (sel) => (sel.includes('aria-haspopup="menu"') ? moreBtn : null),
  };
  const target = {
    nodeType: 1,
    closest: (sel) => (sel.includes("conversation-row-sidebar") ? row : null),
  };
  onContextMenu({
    target,
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {
      stopped = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(clicked, 1);

  // Right-clicking an inline rename input inside a row must stay untouched
  let inputPrevented = false;
  onContextMenu({
    target: {
      nodeType: 1,
      closest: (sel) => (sel.includes("input") ? {} : row),
    },
    preventDefault() {
      inputPrevented = true;
    },
    stopImmediatePropagation() {},
  });
  assert.equal(inputPrevented, false);
  assert.equal(clicked, 1);

  // Turning the workaround toggle off restores native OS right-click menu
  f.api.setEnabled(false);
  let offPrevented = false;
  onContextMenu({
    target,
    preventDefault() {
      offPrevented = true;
    },
    stopImmediatePropagation() {},
  });
  assert.equal(offPrevented, false);
  assert.equal(clicked, 1);

  // Project folder right-click locates sibling three-dots trigger inside section wrapper
  f.api.setEnabled(true);
  let projClicked = 0;
  let projPrevented = false;
  const projMenuBtn = {
    disabled: false,
    getAttribute: () => "false",
    click() {
      projClicked++;
    },
  };
  const projHeader = {
    nodeType: 1,
    parentElement: null,
    contains: (n) => n === projHeader,
    querySelectorAll: () => [],
  };
  const projSection = {
    nodeType: 1,
    parentElement: null,
    contains: (n) => n === projHeader || n === projSection,
    querySelector: (sel) => (sel.includes("project-header") ? projHeader : null),
    querySelectorAll: (sel) => {
      if (sel.includes("project-header")) return [projHeader];
      if (sel.includes('aria-haspopup="menu"')) return [projMenuBtn];
      return [];
    },
  };
  projHeader.parentElement = projSection;
  projHeader.closest = (sel) => {
    if (sel.includes("project-header")) return projHeader;
    if (sel.includes("data-sidebar-section-drop-id")) return projSection;
    return null;
  };
  onContextMenu({
    target: projHeader,
    preventDefault() {
      projPrevented = true;
    },
    stopImmediatePropagation() {},
  });
  assert.equal(projPrevented, true);
  assert.equal(projClicked, 1);

  // Even on Antigravity 2.38+ where electronNative.showContextMenu + FI wrapper exist,
  // enabled nativeWorkarounds redirects sidebar right-click to the localized DOM three-dots menu
  // (preserving Chinese i18n and custom project Edit), while disabling restores the OS NSMenu.
  f.context.electronNative = { showContextMenu: () => Promise.resolve(null) };
  let nativeMenuClicked = 0;
  const nativeMoreBtn = {
    getAttribute: () => "false",
    click() {
      nativeMenuClicked++;
    },
  };
  const fiWrapper = {
    nodeType: 1,
    parentElement: f.context.document.body,
    __reactProps$test: { onContextMenu: () => {} },
  };
  const nativeRow = {
    nodeType: 1,
    parentElement: fiWrapper,
    __reactProps$test: { onContextMenuCapture: () => {} },
    querySelector: (sel) => (sel.includes('aria-haspopup="menu"') ? nativeMoreBtn : null),
  };
  let redirectedOn238 = false;
  onContextMenu({
    target: {
      nodeType: 1,
      closest: (sel) => (sel.includes("conversation-row-sidebar") ? nativeRow : null),
    },
    preventDefault() {
      redirectedOn238 = true;
    },
    stopImmediatePropagation() {},
  });
  assert.equal(redirectedOn238, true);
  assert.equal(nativeMenuClicked, 1);

  // Turning off nativeWorkarounds lets Antigravity 2.38+'s native OS NSMenu open untouched.
  f.api.setEnabled(false);
  let offOn238 = false;
  onContextMenu({
    target: {
      nodeType: 1,
      closest: (sel) => (sel.includes("conversation-row-sidebar") ? nativeRow : null),
    },
    preventDefault() {
      offOn238 = true;
    },
    stopImmediatePropagation() {},
  });
  assert.equal(offOn238, false);
  assert.equal(nativeMenuClicked, 1);
  f.api.destroy();
});

test("app-preferences defaults nativeWorkarounds and batteryPowerSave to true and rejects non-booleans", () => {
  const valid = prefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  });
  assert.equal(valid.syncPlanningLanguage, true);
  assert.equal(valid.syncTitleLanguage, false);
  assert.equal(valid.nativeWorkarounds, true);
  assert.equal(valid.nativeFunctionalWorkarounds, true);
  assert.equal(valid.batteryPowerSave, true);
  assert.equal(valid.contextIndicatorOverride, true);
  const off = prefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    syncTitleLanguage: true,
    nativeWorkarounds: false,
    nativeFunctionalWorkarounds: false,
    batteryPowerSave: false,
    contextIndicatorOverride: false,
  });
  assert.equal(off.syncTitleLanguage, true);
  assert.equal(off.nativeWorkarounds, false);
  assert.equal(off.nativeFunctionalWorkarounds, false);
  assert.equal(off.batteryPowerSave, false);
  assert.equal(off.contextIndicatorOverride, false);
  assert.throws(() =>
    prefs.validate({
      version: 2,
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      nativeWorkarounds: "yes",
    }),
  );
  assert.throws(() =>
    prefs.validate({
      version: 2,
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      nativeFunctionalWorkarounds: "yes",
    }),
  );
  assert.throws(() =>
    prefs.validate({
      version: 2,
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      batteryPowerSave: "yes",
    }),
  );
  assert.throws(() =>
    prefs.validate({
      version: 2,
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      contextIndicatorOverride: "yes",
    }),
  );
});

test("gemini-switch auto-focuses Gemini webview on open and Antigravity composer on return", async () => {
  const switchCode = fs.readFileSync(
    path.join(__dirname, "../common/gemini-switch.js"),
    "utf8",
  );
  let guestFocused = 0;
  let inlineFocused = 0;
  let composerFocused = 0;
  let buttonFocused = 0;
  const makeEl = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      children: [],
      attrs: new Map(),
      listeners: new Map(),
      style: {
        getPropertyValue() {
          return "";
        },
        setProperty() {},
        removeProperty() {},
      },
      isConnected: true,
      open: false,
      parentElement: null,
      setAttribute(k, v) {
        this.attrs.set(k, String(v));
      },
      getAttribute(k) {
        return this.attrs.get(k) ?? null;
      },
      hasAttribute(k) {
        return this.attrs.has(k);
      },
      removeAttribute(k) {
        this.attrs.delete(k);
      },
      append(...nodes) {
        for (const n of nodes) {
          n.parentElement = this;
          this.children.push(n);
        }
      },
      before(n) {
        n.parentElement = this.parentElement;
      },
      remove() {
        this.isConnected = false;
      },
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      },
      removeEventListener() {},
      click() {
        for (const fn of this.listeners.get("click") || []) fn();
      },
      show() {
        this.open = true;
      },
      close() {
        this.open = false;
      },
      focus() {
        if (this.tagName === "WEBVIEW") guestFocused++;
        else if (this.attrs.has("data-agpa-open-gemini")) buttonFocused++;
      },
      getClientRects: () => [{ width: 100, height: 32 }],
      getBoundingClientRect: () => ({ top: 0, bottom: 35, width: 100, height: 35 }),
      closest: () => null,
      querySelector: () => null,
    };
    return el;
  };
  const anchor = makeEl("button");
  anchor.parentElement = makeEl("div");
  const composer = {
    isContentEditable: true,
    isConnected: true,
    closest: (sel) => (sel.includes("sidebar-split") ? {} : null),
    getClientRects: () => [{ width: 400, height: 40 }],
    focus() {
      composerFocused++;
    },
  };
  const context = {
    __AGPAI18n: {
      attrs() {},
      set() {},
      t: (s) => s,
    },
    __AGPA_SWITCH_ASSETS__: { gemini: "g", antigravity: "a" },
    __AGPA_GEMINI_CSS__: "",
    __AGPA_GEMINI_PREWARM__: false,
    __AGGeminiInline: {
      focusInput() {
        inlineFocused++;
        return Promise.resolve(true);
      },
    },
    URL,
    document: {
      activeElement: anchor,
      head: makeEl("head"),
      body: makeEl("body"),
      createElement: makeEl,
      querySelector(sel) {
        if (sel.includes("titlebar-more-actions")) return anchor;
        return null;
      },
      querySelectorAll(sel) {
        if (
          sel.includes("surface-composer") ||
          sel.includes("chat-input") ||
          sel.includes("contenteditable")
        ) {
          return [composer];
        }
        return [];
      },
    },
    window: {
      addEventListener() {},
      removeEventListener() {},
      focus() {},
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
  };
  vm.createContext(context);
  vm.runInContext(switchCode, context);

  // Find installed switch button via anchor.before? Wait: let's click via stored button reference
  const createdButtons = [];
  const origCreate = context.document.createElement;
  context.document.createElement = (tag) => {
    const n = origCreate(tag);
    if (tag === "button") createdButtons.push(n);
    return n;
  };
  context.__AGGeminiSwitch.destroy();
  context.__AGPA_SWITCH_ASSETS__ = { gemini: "g", antigravity: "a" };
  context.__AGPA_GEMINI_CSS__ = "";
  context.__AGPA_GEMINI_PREWARM__ = false;
  vm.runInContext(switchCode, context);

  const toggleBtn = createdButtons.find((b) =>
    b.hasAttribute("data-agpa-open-gemini"),
  );
  assert.ok(toggleBtn);
  toggleBtn.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(context.__AGGeminiSwitch.status().visible, true);
  assert.ok(guestFocused >= 1, "Gemini webview should receive focus");
  assert.ok(inlineFocused >= 1, "Gemini input should receive focus");

  toggleBtn.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(context.__AGGeminiSwitch.status().visible, false);
  assert.ok(composerFocused >= 1, "Antigravity composer should receive focus");
  assert.equal(buttonFocused, 0, "Top switch button should not steal focus from composer");

  context.__AGGeminiSwitch.destroy();
});

test("native-workarounds hides Hide snow on hover and reveals it only on right-click in the top snow zone", () => {
  const attrsOf = (node) => {
    const map = new Map();
    node.setAttribute = (k, v) => map.set(k, String(v));
    node.getAttribute = (k) => (map.has(k) ? map.get(k) : null);
    node.hasAttribute = (k) => map.has(k);
    node.removeAttribute = (k) => map.delete(k);
    return node;
  };
  const snowBtn = attrsOf({
    nodeType: 1,
    isConnected: true,
    textContent: "隐藏飘雪 ×",
    matches: (sel) => /button/.test(sel),
    closest: () => null,
    contains: (el) => el === snowBtn,
    getBoundingClientRect: () => ({
      left: 520,
      top: 415,
      right: 605,
      bottom: 443,
      width: 85,
      height: 28,
    }),
  });
  const snowWrap = attrsOf({
    nodeType: 1,
    childElementCount: 1,
    querySelector: () => null,
  });
  snowBtn.parentElement = snowWrap;
  const headerBar = {
    nodeType: 1,
    closest: () => null,
    querySelector: (sel) =>
      sel.includes("project-selector-trigger") ? {} : null,
    getBoundingClientRect: () => ({
      left: 100,
      top: 462,
      right: 620,
      bottom: 498,
      width: 520,
      height: 36,
    }),
  };
  const projectBtn = attrsOf({
    nodeType: 1,
    isConnected: true,
    textContent: "antigravity-plugin",
    parentElement: headerBar,
    matches: (sel) => /button/.test(sel),
    closest: () => null,
    getBoundingClientRect: () => ({
      left: 170,
      top: 468,
      right: 300,
      bottom: 492,
      width: 130,
      height: 24,
    }),
  });
  const composerOuterShell = {
    nodeType: 1,
    querySelector: (sel) =>
      sel.includes("canvas") || sel.includes("data-agpa-snow-toggle")
        ? {}
        : null,
    getBoundingClientRect: () => ({
      left: 96,
      top: 460,
      right: 624,
      bottom: 622,
      width: 528,
      height: 162,
    }),
  };
  const composerCard = {
    nodeType: 1,
    querySelector: (sel) =>
      sel.includes("contenteditable") || sel.includes("model-selector-trigger")
        ? {}
        : null,
    getBoundingClientRect: () => ({
      left: 100,
      top: 500,
      right: 620,
      bottom: 620,
      width: 520,
      height: 120,
    }),
  };
  const modelTrigger = {
    nodeType: 1,
    parentElement: composerCard,
  };
  const canvas = {
    nodeType: 1,
    getBoundingClientRect: () => ({
      left: 100,
      top: 370,
      right: 620,
      bottom: 466,
      width: 520,
      height: 96,
    }),
  };

  const headChildren = [];
  const docListeners = new Map();
  const body = {
    nodeType: 1,
    querySelectorAll: (sel) => {
      if (sel.includes("project-selector-trigger")) return [projectBtn];
      if (sel.includes("button")) return [snowBtn, projectBtn];
      if (sel === "canvas") return [canvas];
      if (sel.includes("data-agpa-snow")) return [snowBtn, snowWrap];
      return [];
    },
  };
  snowWrap.parentElement = body;
  headerBar.parentElement = composerOuterShell;
  composerOuterShell.parentElement = body;
  composerCard.parentElement = composerOuterShell;

  const context = {
    __AGPA_NATIVE_WORKAROUNDS__: true,
    NodeFilter: { SHOW_TEXT: 4 },
    document: {
      head: {
        append(node) {
          node.isConnected = true;
          headChildren.push(node);
        },
      },
      body,
      documentElement: { nodeType: 1 },
      createElement: () => ({
        nodeType: 1,
        textContent: "",
        isConnected: false,
        remove() {
          this.isConnected = false;
        },
      }),
      querySelector: (sel) =>
        sel.includes("model-selector-trigger") ? modelTrigger : null,
      createTreeWalker: () => ({ nextNode: () => null }),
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
  vm.runInContext(script, context);

  // Initially tagged hidden on hover (no revealed attribute)
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-toggle"), true);
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-revealed"), false);
  assert.match(headChildren[0].textContent, /data-agpa-snow-toggle/);

  // Right-click inside the workspace/project header bar (y=480) or composer body (y=560) must NOT reveal
  const outsideTarget = { nodeType: 1, closest: () => null };
  let prevented = false;
  for (const y of [480, 560]) {
    docListeners.get("contextmenu")({
      target: outsideTarget,
      clientX: 300,
      clientY: y,
      preventDefault() {
        prevented = true;
      },
      stopImmediatePropagation() {},
    });
    assert.equal(prevented, false);
    assert.equal(snowBtn.hasAttribute("data-agpa-snow-revealed"), false);
  }

  // Right-click inside the top snow animation strip (y=420, above outer shell top 460) reveals the button & wrapper
  docListeners.get("contextmenu")({
    target: outsideTarget,
    clientX: 300,
    clientY: 420,
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {},
  });
  assert.equal(prevented, true);
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-revealed"), true);
  assert.equal(snowWrap.hasAttribute("data-agpa-snow-revealed-wrap"), true);

  // Clicking outside dismisses it again
  docListeners.get("pointerdown")({ button: 0, target: outsideTarget });
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-revealed"), false);
  assert.equal(snowWrap.hasAttribute("data-agpa-snow-revealed-wrap"), false);

  // Re-reveal and dismiss via Escape
  docListeners.get("contextmenu")({
    target: outsideTarget,
    clientX: 300,
    clientY: 420,
    preventDefault() {},
    stopImmediatePropagation() {},
  });
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-revealed"), true);
  docListeners.get("keydown")({ key: "Escape" });
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-revealed"), false);

  // Disabling removes all attributes cleanly
  context.__AGNativeWorkarounds.setEnabled(false);
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-toggle"), false);

  // Verify native-locales.json includes zh / zh-TW mappings for Hide snow
  const nativeLocales = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../common/native-locales.json"), "utf8"),
  );
  assert.equal(nativeLocales.zh["Hide snow"], "隐藏飘雪");
  assert.equal(nativeLocales["zh-TW"]["Hide snow"], "隱藏飄雪");
});

test("native-workarounds throttles snow canvas rAF on battery, pauses on blur, and rolls back cleanly", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  const headChildren = [];
  const docListeners = new Map();
  const winListeners = new Map();
  let focused = true;

  const makeNode = (tag) => {
    const attrs = new Map();
    return {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      isConnected: true,
      parentElement: null,
      children: [],
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.get(k) ?? null;
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      matches(sel) {
        return sel.includes(tag.toLowerCase());
      },
      closest: () => null,
      contains(node) {
        let cur = node;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      remove() {
        this.isConnected = false;
      },
    };
  };

  const snowShell = makeNode("div");
  const snowBtn = makeNode("button");
  snowBtn.textContent = "隐藏飘雪 ×";
  snowBtn.parentElement = snowShell;
  snowBtn.getBoundingClientRect = () => ({
    left: 480,
    right: 560,
    top: 410,
    bottom: 438,
    width: 80,
    height: 28,
  });

  let clearRectCalls = 0;
  const origClearRect = function () {
    clearRectCalls++;
  };
  const fakeCtx = {
    clearRect: origClearRect,
    fillRect() {},
    arc() {},
    fill() {},
  };
  const snowCanvas = makeNode("canvas");
  snowCanvas.parentElement = snowShell;
  snowCanvas.getContext = (type) => (type === "2d" ? fakeCtx : null);
  snowCanvas.getBoundingClientRect = () => ({
    left: 80,
    right: 600,
    top: 390,
    bottom: 460,
    width: 520,
    height: 70,
  });

  const rafQueue = [];
  const timerQueue = [];
  let nextNativeRafId = 1;
  let nextTimerId = 1;
  const origRAF = (cb) => {
    const id = nextNativeRafId++;
    rafQueue.push({ id, cb });
    return id;
  };
  const origCAF = (id) => {
    const idx = rafQueue.findIndex((x) => x.id === id);
    if (idx >= 0) rafQueue.splice(idx, 1);
  };
  const fakeSetTimeout = (fn, delay) => {
    const id = nextTimerId++;
    timerQueue.push({ id, fn, delay });
    return id;
  };
  const fakeClearTimeout = (id) => {
    const idx = timerQueue.findIndex((x) => x.id === id);
    if (idx >= 0) timerQueue.splice(idx, 1);
  };

  const body = {
    nodeType: 1,
    querySelectorAll(sel) {
      if (sel.includes("button")) return [snowBtn];
      if (sel.includes("canvas")) return [snowCanvas];
      if (sel.includes("data-agpa-snow-toggle")) return [snowBtn];
      return [];
    },
  };
  const context = {
    __AGPA_NATIVE_WORKAROUNDS__: true,
    __AGPA_POWER_STATE__: {
      onBattery: true,
      hasBattery: true,
      percent: 65,
      source: "pmset",
      platform: "darwin",
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    performance: { now: () => 1000 },
    requestAnimationFrame: origRAF,
    cancelAnimationFrame: origCAF,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    queueMicrotask,
    document: {
      hidden: false,
      visibilityState: "visible",
      hasFocus: () => focused,
      head: { append: (el) => headChildren.push(el) },
      body,
      createElement: makeNode,
      querySelector: () => null,
      addEventListener(type, fn) {
        docListeners.set(type, fn);
      },
      removeEventListener(type) {
        docListeners.delete(type);
      },
    },
    window: {
      addEventListener(type, fn) {
        winListeners.set(type, fn);
      },
      removeEventListener(type) {
        winListeners.delete(type);
      },
    },
  };
  context.globalThis = context;
  vm.runInNewContext(source, context);

  // Canvas is tagged and marked for battery power-saving immediately
  assert.equal(snowCanvas.hasAttribute("data-agpa-snow-canvas"), true);
  assert.equal(snowCanvas.getAttribute("data-agpa-snow-power-save"), "battery");
  assert.notEqual(context.requestAnimationFrame, origRAF);
  assert.notEqual(fakeCtx.clearRect, origClearRect);

  // First frame of a snow loop runs via native rAF, draws on snowCanvas, and gets tagged
  let snowTicks = 0;
  let lastSnowTs = 0;
  const snowLoop = (ts) => {
    snowTicks++;
    lastSnowTs = ts;
    fakeCtx.clearRect(0, 0, 520, 70);
    context.requestAnimationFrame(snowLoop);
  };
  context.requestAnimationFrame(snowLoop);
  assert.equal(rafQueue.length, 1);

  // Execute frame 1 -> snowLoop draws -> schedules frame 2 -> throttled into setTimeout (~33ms / 30 FPS) instead of immediate rAF
  rafQueue.shift().cb(1000);
  assert.equal(snowTicks, 1);
  assert.equal(clearRectCalls, 1);
  assert.equal(rafQueue.length, 0);
  assert.equal(timerQueue.length, 1);
  assert.ok(timerQueue[0].delay >= 16 && timerQueue[0].delay <= 33);

  // Unrelated non-snow animation callback is NEVER throttled into setTimeout
  let uiTicks = 0;
  context.requestAnimationFrame(() => {
    uiTicks++;
  });
  assert.equal(rafQueue.length, 1);
  rafQueue.shift().cb(1016);
  assert.equal(uiTicks, 1);

  // Blurring window on battery transitions to paused (0 FPS) when timer fires
  focused = false;
  winListeners.get("blur")();
  assert.equal(snowCanvas.getAttribute("data-agpa-snow-power-save"), "paused");
  timerQueue.shift().fn();
  assert.equal(rafQueue.length, 0);

  // Refocusing immediately resumes the paused snow loop onto rAF with clamped timestamp
  focused = true;
  winListeners.get("focus")();
  assert.equal(snowCanvas.getAttribute("data-agpa-snow-power-save"), "battery");
  assert.equal(rafQueue.length, 1);
  rafQueue.shift().cb(90000); // Simulate 89s gap in background
  assert.equal(snowTicks, 2);
  assert.equal(lastSnowTs, 1034); // Clamped to +34ms (30 FPS) so particles never jump!

  // Disabling nativeWorkarounds removes Hide snow toggle rules WITHOUT disabling independent batteryPowerSave
  context.__AGNativeWorkarounds.setEnabled(false);
  assert.equal(snowBtn.hasAttribute("data-agpa-snow-toggle"), false);
  assert.equal(snowCanvas.hasAttribute("data-agpa-snow-canvas"), true);
  assert.equal(snowCanvas.getAttribute("data-agpa-snow-power-save"), "battery");

  // Switching to AC power flushes pending battery setTimeout straight to native rAF immediately
  assert.equal(timerQueue.length, 1);
  assert.equal(rafQueue.length, 0);
  context.__AGNativeWorkarounds.setPowerState({
    onBattery: false,
    hasBattery: true,
    percent: 100,
    source: "pmset",
    platform: "darwin",
  });
  assert.equal(snowCanvas.hasAttribute("data-agpa-snow-power-save"), false);
  assert.equal(timerQueue.length, 0);
  assert.equal(rafQueue.length, 1);

  // Next AC frame runs at exact real delta (+8ms for 120Hz, no drift!) and re-schedules directly on native rAF
  rafQueue.shift().cb(90008);
  assert.equal(snowTicks, 3);
  assert.equal(lastSnowTs, 1042); // 1034 + 8ms exact native cadence!
  assert.equal(rafQueue.length, 1);
  assert.equal(timerQueue.length, 0);

  // Disabling independent batteryPowerSave switch cleanly restores native rAF & canvas ctx
  context.__AGNativeWorkarounds.setPowerSaveEnabled(false);
  assert.equal(snowCanvas.hasAttribute("data-agpa-snow-canvas"), false);
  assert.equal(context.requestAnimationFrame, origRAF);
  assert.equal(context.cancelAnimationFrame, origCAF);
  assert.equal(fakeCtx.clearRect, origClearRect);
});

test("native-workarounds functional guard preserves active ask_question and queues follow-up messages when Queue mode is active", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  const docListeners = new Map();
  let queuedStrategyPref = 2; // 2 = WHEN_IDLE (Queue), 1 = NEXT_INVOCATION (Send Immediately)
  let cancelCalls = 0;
  const origCancelQuestion = () => {
    cancelCalls++;
    return Promise.resolve();
  };

  // Simulated Antigravity Q1 useMemo depsObj on X4 composer fiber
  const depsObj = {
    sendMessage: () => Promise.resolve(),
    appendOptimisticUserMessage: () => ({}),
    inputControls: {},
    cancelActiveQuestionBeforeSend: origCancelQuestion,
  };

  const settingsContextVal = {
    getState: () => ({
      getPrefValue: (key) =>
        key === "queuedMessageDeliveryStrategy" ? queuedStrategyPref : undefined,
    }),
  };
  const x4Fiber = {
    memoizedState: {
      memoizedState: [depsObj, []],
      next: null,
    },
    dependencies: {
      firstContext: {
        memoizedValue: settingsContextVal,
        next: null,
      },
    },
    return: null,
  };

  const composerEditor = {
    nodeType: 1,
    __reactFiber$test: {
      memoizedState: null,
      return: x4Fiber,
    },
    closest: (sel) =>
      sel.includes("contenteditable") || sel.includes("surface-composer")
        ? composerEditor
        : null,
  };
  const sendNowBtn = {
    nodeType: 1,
    closest: (sel) =>
      sel.includes("queued-messages-card") ? sendNowBtn : null,
  };

  const body = {
    nodeType: 1,
    querySelectorAll(sel) {
      if (sel.includes("contenteditable")) return [composerEditor];
      return [];
    },
  };
  const context = {
    __AGPA_NATIVE_WORKAROUNDS__: false,
    __AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__: true,
    __AGPA_BATTERY_POWER_SAVE__: false,
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    queueMicrotask,
    document: {
      hidden: false,
      visibilityState: "visible",
      hasFocus: () => true,
      head: { append() {} },
      body,
      createElement: () => ({ remove() {} }),
      querySelector: () => null,
      addEventListener(type, fn) {
        docListeners.set(type, fn);
      },
      removeEventListener(type) {
        docListeners.delete(type);
      },
    },
    window: {
      addEventListener() {},
      removeEventListener() {},
    },
  };
  context.globalThis = context;
  vm.runInNewContext(source, context);

  // Simulate U6c(a, b) reading b.cancelActiveQuestionBeforeSend
  const runSimulatedU6c = (deliveryStrategy) => {
    let x = deliveryStrategy;
    const y = depsObj.cancelActiveQuestionBeforeSend;
    if (y) {
      y();
      x = 1; // NEXT_INVOCATION
    }
    return x;
  };

  // 1. Queue mode + normal Enter in composer: preserves active question & keeps WHEN_IDLE (2)
  docListeners.get("keydown")({
    key: "Enter",
    shiftKey: false,
    altKey: false,
    isComposing: false,
    target: composerEditor,
  });
  assert.equal(runSimulatedU6c(2), 2);
  assert.equal(cancelCalls, 0);

  // 2. Queue mode + Alt+Enter (explicit interrupt): cancels active question & sends immediately (1)
  docListeners.get("keydown")({
    key: "Enter",
    shiftKey: false,
    altKey: true,
    isComposing: false,
    target: composerEditor,
  });
  assert.equal(runSimulatedU6c(1), 1);
  assert.equal(cancelCalls, 1);

  // 3. Queue mode + clicking "Send Now" inside queued-messages-card: cancels question & promotes immediately
  docListeners.get("click")({ altKey: false, target: sendNowBtn });
  assert.equal(runSimulatedU6c(1), 1);
  assert.equal(cancelCalls, 2);

  // 4. Send Immediately mode + normal Enter: native cancel behavior preserved
  queuedStrategyPref = 1;
  docListeners.get("keydown")({
    key: "Enter",
    shiftKey: false,
    altKey: false,
    isComposing: false,
    target: composerEditor,
  });
  assert.equal(runSimulatedU6c(1), 1);
  assert.equal(cancelCalls, 3);

  // 5. Send Immediately mode + Alt+Enter (flip to Queue): preserves active question & queues (2)
  docListeners.get("keydown")({
    key: "Enter",
    shiftKey: false,
    altKey: true,
    isComposing: false,
    target: composerEditor,
  });
  assert.equal(runSimulatedU6c(2), 2);
  assert.equal(cancelCalls, 3);

  // 6. Disabling nativeFunctionalWorkarounds cleanly restores original plain property
  queuedStrategyPref = 2;
  context.__AGNativeWorkarounds.setFunctionalEnabled(false);
  assert.equal(depsObj.cancelActiveQuestionBeforeSend, origCancelQuestion);
  const desc = Object.getOwnPropertyDescriptor(
    depsObj,
    "cancelActiveQuestionBeforeSend",
  );
  assert.equal(typeof desc.get, "undefined");
  assert.equal(desc.value, origCancelQuestion);
  context.__AGNativeWorkarounds.destroy();
});

test("native-workarounds matches 2.39 holiday-frost-dismiss-button (with Material close icon) and both holiday canvases", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  const docListeners = new Map();

  const makeEl = (tag, attrs = {}, children = []) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      isConnected: true,
      parentElement: null,
      childNodes: children,
      classList: {
        contains: (cls) =>
          String(map.get("class") || "")
            .split(/\s+/)
            .includes(cls),
      },
      get textContent() {
        return children
          .map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent))
          .join("");
      },
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      setAttribute: (k, v) => map.set(k, String(v)),
      removeAttribute: (k) => map.delete(k),
      hasAttribute: (k) => map.has(k),
      matches: (sel) =>
        sel.split(",").some((part) => {
          const s = part.trim();
          if (s === "button") return tag === "button";
          if (s === "canvas") return tag === "canvas";
          const tm = s.match(/^\[data-testid=["']?([^"'\]]+)["']?\]$/);
          if (tm) return map.get("data-testid") === tm[1];
          return false;
        }),
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      getBoundingClientRect: () => ({
        left: 100,
        top: 500,
        right: 600,
        bottom: 620,
        width: 500,
        height: 120,
      }),
    };
    for (const c of children) {
      if (c && c.nodeType === 1) c.parentElement = el;
    }
    return el;
  };

  // Exact Antigravity 2.39.0 DOM: <span>hide snow</span><span class="material-symbols-outlined">close</span>
  // so btn.textContent === "hide snowclose" and aria-label === "Hide Seasonal Touches"
  const labelSpan = makeEl("span", {}, [{ nodeType: 3, nodeValue: "hide snow" }]);
  const iconSpan = makeEl(
    "span",
    { class: "material-symbols-outlined" },
    [{ nodeType: 3, nodeValue: "close" }],
  );
  const dismissBtn = makeEl(
    "button",
    {
      "data-testid": "holiday-frost-dismiss-button",
      "aria-label": "Hide Seasonal Touches",
    },
    [labelSpan, iconSpan],
  );
  assert.equal(dismissBtn.textContent, "hide snowclose");

  const snowCanvas = makeEl("canvas", {});
  snowCanvas.getContext = () => ({ clearRect() {}, fillRect() {} });
  const snowOverlay = makeEl(
    "div",
    { "data-testid": "holiday-snow-overlay" },
    [snowCanvas, dismissBtn],
  );

  const frostCanvas = makeEl("canvas", {});
  frostCanvas.getContext = () => ({ clearRect() {}, fillRect() {} });
  const frostOverlay = makeEl(
    "div",
    { "data-testid": "holiday-frost-overlay" },
    [frostCanvas],
  );

  const allNodes = [snowOverlay, frostOverlay, snowCanvas, frostCanvas, dismissBtn];
  const body = {
    nodeType: 1,
    querySelectorAll(sel) {
      if (sel.includes("button")) return [dismissBtn];
      if (sel.includes("canvas")) return [snowCanvas, frostCanvas];
      if (sel.includes("data-agpa-snow-toggle")) {
        return allNodes.filter((n) => n.hasAttribute("data-agpa-snow-toggle"));
      }
      return [];
    },
  };

  const context = {
    __AGPA_NATIVE_WORKAROUNDS__: true,
    __AGPA_BATTERY_POWER_SAVE__: true,
    __AGPA_POWER_STATE__: { onBattery: true, hasBattery: true, percent: 80 },
    document: {
      hidden: false,
      visibilityState: "visible",
      hasFocus: () => true,
      head: { append() {} },
      body,
      documentElement: { nodeType: 1 },
      createElement: () => ({
        nodeType: 1,
        textContent: "",
        isConnected: true,
        remove() {},
      }),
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

  // 1. 2.39.0 dismiss button is matched despite "hide snowclose" textContent
  assert.equal(dismissBtn.hasAttribute("data-agpa-snow-toggle"), true);
  // 2. BOTH holiday-snow-overlay and holiday-frost-overlay canvases are tagged for battery power saving
  assert.equal(snowCanvas.hasAttribute("data-agpa-snow-canvas"), true);
  assert.equal(snowCanvas.getAttribute("data-agpa-snow-power-save"), "battery");
  assert.equal(frostCanvas.hasAttribute("data-agpa-snow-canvas"), true);
  assert.equal(frostCanvas.getAttribute("data-agpa-snow-power-save"), "battery");

  // 3. Even if dismiss button is absent (e.g. reduced-motion / hidden state), both holiday canvases still match!
  dismissBtn.setAttribute("data-testid", "other-button");
  dismissBtn.setAttribute("aria-label", "Other");
  labelSpan.childNodes[0].nodeValue = "Other";
  context.__AGNativeWorkarounds.setPowerState({
    onBattery: true,
    hasBattery: true,
    percent: 75,
  });
  context.__AGNativeWorkarounds.setEnabled(false);
  context.__AGNativeWorkarounds.setEnabled(true);
  assert.equal(snowCanvas.hasAttribute("data-agpa-snow-canvas"), true);
  assert.equal(frostCanvas.hasAttribute("data-agpa-snow-canvas"), true);

  context.__AGNativeWorkarounds.destroy();
});

test("native-workarounds recovers blank viewport after composer send without interfering with normal sends or manual scroll", async () => {
  const f = createDomFixture(true);

  // 1. Composer mode leaves a normal visible send untouched
  const normalScroller = {
    isConnected: true,
    scrollHeight: 2400,
    clientHeight: 700,
    scrollTop: 1700,
    getBoundingClientRect: () => ({ top: 40, bottom: 740, height: 700 }),
  };
  f.setTreeNodes([
    {
      nodeValue: "New user prompt cleanly visible at top",
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({
          top: 56,
          bottom: 96,
          width: 380,
          height: 40,
        }),
      },
    },
  ]);
  const normalAdjusted = f.api.recoverScroll(normalScroller, {
    mode: "composer",
    wasNearBottom: true,
    prevScrollHeight: 2000,
  });
  assert.equal(normalAdjusted, false);
  assert.equal(normalScroller.scrollTop, 1700);

  // 2. Composer mode recovers when all visible content overscrolls above viewport top,
  //    even if a trailing zero-size hidden text node exists after it
  const blankScroller = {
    isConnected: true,
    scrollHeight: 3200,
    clientHeight: 700,
    scrollTop: 2500,
    getBoundingClientRect: () => ({ top: 40, bottom: 740, height: 700 }),
  };
  f.setTreeNodes([
    {
      nodeValue: "User prompt pushed above top edge",
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({
          top: -90,
          bottom: -50,
          width: 400,
          height: 40,
        }),
      },
    },
    {
      nodeValue: "Trailing invisible spacer text",
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({
          top: 0,
          bottom: 0,
          width: 0,
          height: 0,
        }),
      },
    },
  ]);
  const blankAdjusted = f.api.recoverScroll(blankScroller, {
    mode: "composer",
    wasNearBottom: true,
    prevScrollHeight: 2800,
  });
  assert.equal(blankAdjusted, true);
  assert.ok(blankScroller.scrollTop < 2500);

  // 3. Pressing Enter inside the composer attaches scroll recovery to autoscroll-viewport
  //    and stops immediately on manual wheel scroll
  const scrollerEvents = new Map();
  let lastBottom = -60;
  const autoscrollVp = {
    nodeType: 1,
    isConnected: true,
    clientHeight: 700,
    clientWidth: 900,
    scrollHeight: 3200,
    scrollTop: 2500,
    closest: () => null,
    getBoundingClientRect: () => ({ top: 40, bottom: 740, height: 700 }),
    addEventListener(type, fn) {
      scrollerEvents.set(type, fn);
    },
    removeEventListener(type, fn) {
      if (scrollerEvents.get(type) === fn) scrollerEvents.delete(type);
    },
  };
  f.context.getComputedStyle = () => ({ overflowY: "auto" });
  f.context.document.querySelector = (sel) =>
    sel.includes("autoscroll-viewport") ? autoscrollVp : null;
  f.setTreeNodes([
    {
      nodeValue: "Sent message",
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({
          top: lastBottom - 40,
          bottom: lastBottom,
          width: 360,
          height: 40,
        }),
      },
    },
  ]);

  const onKeyDown = f.docListeners.get("keydown");
  const composerInput = {
    nodeType: 1,
    parentElement: null,
    closest: (sel) => (sel.includes("surface-composer") ? {} : null),
  };
  onKeyDown({
    key: "Enter",
    shiftKey: false,
    isComposing: false,
    altKey: false,
    target: composerInput,
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(
    autoscrollVp.scrollTop < 2500,
    "composer Enter recovery pulls overscrolled blank viewport back into view",
  );
  assert.equal(typeof scrollerEvents.get("wheel"), "function");

  // Manual user wheel immediately cancels active recovery
  scrollerEvents.get("wheel")();
  assert.equal(scrollerEvents.has("wheel"), false);
  const manualTop = autoscrollVp.scrollTop;
  lastBottom = -120;
  await new Promise((r) => setTimeout(r, 140));
  assert.equal(autoscrollVp.scrollTop, manualTop);

  f.api.destroy();
});

test("native-workarounds hides premature turn-end action bar while idle-status-text is active and restores when disabled", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  const headChildren = [];
  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    id: "",
    textContent: "",
    isConnected: false,
    remove() {
      const idx = headChildren.indexOf(this);
      if (idx >= 0) headChildren.splice(idx, 1);
      this.isConnected = false;
    },
  });
  const doc = {
    head: {
      append(el) {
        el.isConnected = true;
        headChildren.push(el);
      },
    },
    body: {
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    createElement: makeEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  };
  const context = {
    document: doc,
    window: { addEventListener() {}, removeEventListener() {} },
    setTimeout,
    clearTimeout,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);

  const styleNode = headChildren.find(
    (n) => n.id === "agpa-native-workarounds-styles",
  );
  assert.ok(styleNode, "workarounds style mounted when enabled");
  assert.match(
    styleNode.textContent,
    /\[data-testid="cascade-system-message-toolbar"\]:has\(\[data-testid="idle-status-text"\]\)/,
  );
  assert.match(
    styleNode.textContent,
    /:not\(\[data-testid="idle-status-text"\]\):not\(:has\(\[data-testid="idle-status-text"\]\)\)/,
  );

  context.__AGNativeWorkarounds.setEnabled(false);
  assert.equal(headChildren.length, 0, "disabling workarounds removes the style cleanly");
  context.__AGNativeWorkarounds.destroy();
});

test("native-workarounds hides local 'This computer' sidebar labels while preserving remote/cloud labels and restores on disable/reuse", () => {
  const makeNode = (tag, { className = "", textContent = "", attrs = {}, children = [] } = {}) => {
    const attrMap = new Map(Object.entries(attrs));
    const node = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      id: "",
      className,
      children,
      isConnected: true,
      parentElement: null,
      get textContent() {
        if (this.children.length > 0 && !this._ownText) {
          return this.children.map((c) => c.textContent).join("");
        }
        return this._ownText;
      },
      set textContent(v) {
        this._ownText = String(v);
      },
      _ownText: textContent,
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
      querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
      },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(",").map((s) => s.trim());
        const matchesOne = (el, p) => {
          if (p === "span" || p === "div" || p === "svg" || p === "img") {
            return el.tagName.toLowerCase() === p;
          }
          const attrMatches = [...p.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
          if (attrMatches.length > 0 && !p.includes(" ")) {
            return attrMatches.every(([, k, v]) =>
              v === undefined ? el.hasAttribute(k) : el.getAttribute(k) === v,
            );
          }
          if (p.includes(" ")) {
            const [ancSel, descSel] = p.split(/\s+/);
            if (!matchesOne(el, descSel)) return false;
            let cur = el.parentElement;
            while (cur) {
              if (matchesOne(cur, ancSel)) return true;
              cur = cur.parentElement;
            }
            return false;
          }
          return false;
        };
        const visit = (el) => {
          for (const ch of el.children || []) {
            if (parts.some((p) => matchesOne(ch, p))) out.push(ch);
            visit(ch);
          }
        };
        visit(this);
        return out;
      },
      remove() {
        this.isConnected = false;
      },
    };
    for (const ch of children) ch.parentElement = node;
    return node;
  };

  // Project headers: local (custom alias), fallback local (no data-location-id), and cloud
  const localMachine = makeNode("span", {
    attrs: { "data-testid": "project-header-machine" },
    textContent: " · My Mac Studio",
  });
  const localHeader = makeNode("button", {
    attrs: { "data-testid": "project-header", "data-location-id": "local" },
    children: [localMachine],
  });
  const fallbackLocalMachine = makeNode("span", {
    attrs: { "data-testid": "project-header-machine" },
    textContent: " · This computer",
  });
  const fallbackLocalHeader = makeNode("button", {
    attrs: { "data-testid": "project-header" },
    children: [fallbackLocalMachine],
  });
  const cloudMachine = makeNode("span", {
    attrs: { "data-testid": "project-header-machine" },
    textContent: " · Cloud",
  });
  const cloudHeader = makeNode("button", {
    attrs: { "data-testid": "project-header", "data-location-id": "cloud" },
    children: [cloudMachine],
  });

  // Conversation 1: standalone local ("This computer") -> hide entire subtitle row
  const conv1Machine = makeNode("span", { textContent: "This computer" });
  const conv1Sub = makeNode("span", {
    className:
      "flex items-center gap-1 w-full min-w-0 text-sm text-left text-muted-foreground select-none",
    children: [conv1Machine],
  });
  const conv1Row = makeNode("div", {
    attrs: { "data-testid": "conversation-row-sidebar" },
    children: [conv1Sub],
  });

  // Conversation 2: local worktree + separator + localized "此计算机" -> keep branch, hide separator & machine
  const conv2Branch = makeNode("span", { textContent: "feat/demo" });
  const conv2Sep = makeNode("span", { textContent: " · " });
  const conv2Machine = makeNode("span", { textContent: "此计算机" });
  const conv2Sub = makeNode("span", {
    className:
      "flex items-center gap-1 w-full min-w-0 text-sm text-left text-muted-foreground select-none",
    children: [conv2Branch, conv2Sep, conv2Machine],
  });
  const conv2Row = makeNode("div", {
    attrs: { "data-testid": "conversation-row-sidebar" },
    children: [conv2Sub],
  });

  // Conversation 3: custom local machine alias ("My Mac Studio") -> hide entire subtitle row
  const conv3Machine = makeNode("span", { textContent: "My Mac Studio" });
  const conv3Sub = makeNode("span", {
    className:
      "flex items-center gap-1 w-full min-w-0 text-sm text-left text-muted-foreground select-none",
    children: [conv3Machine],
  });
  const conv3Row = makeNode("div", {
    attrs: { "data-testid": "conversation-row-sidebar" },
    children: [conv3Sub],
  });

  // Conversation 4: Cloud remote conversation -> must remain visible
  const conv4Icon = makeNode("svg", {
    attrs: { "data-testid": "conversation-cloud-icon" },
  });
  const conv4Machine = makeNode("span", { textContent: "Cloud" });
  const conv4Sub = makeNode("span", {
    className:
      "flex items-center gap-1 w-full min-w-0 text-sm text-left text-muted-foreground select-none",
    children: [conv4Icon, conv4Machine],
  });
  const conv4Row = makeNode("div", {
    attrs: { "data-testid": "conversation-row-sidebar" },
    children: [conv4Sub],
  });

  const body = makeNode("body", {
    children: [
      localHeader,
      fallbackLocalHeader,
      cloudHeader,
      conv1Row,
      conv2Row,
      conv3Row,
      conv4Row,
    ],
  });
  const headChildren = [];
  const context = {
    __AGPA_NATIVE_WORKAROUNDS__: true,
    NodeFilter: { SHOW_TEXT: 4 },
    document: {
      head: {
        append(el) {
          el.isConnected = true;
          headChildren.push(el);
        },
      },
      body,
      documentElement: { nodeType: 1 },
      createElement: (tag) => {
        const el = makeNode(tag);
        el.remove = () => {
          el.isConnected = false;
          const idx = headChildren.indexOf(el);
          if (idx >= 0) headChildren.splice(idx, 1);
        };
        return el;
      },
      querySelector: () => null,
      createTreeWalker: () => ({ nextNode: () => null }),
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
    queueMicrotask,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(script, context);

  // CSS rules hide local project machine & restore full project name width
  const styleText = headChildren[0].textContent;
  assert.match(
    styleText,
    /\[data-testid="project-header"\]\[data-location-id="local"\]\s+\[data-testid="project-header-machine"\]/,
  );
  assert.match(styleText, /max-width:\s*none\s*!important/);
  assert.match(styleText, /flex-shrink:\s*1\s*!important/);

  // Fallback header without data-location-id gets tagged; cloud header stays untouched
  assert.equal(localHeader.hasAttribute("data-agpa-local-project-header"), false);
  assert.equal(fallbackLocalHeader.getAttribute("data-agpa-local-project-header"), "true");
  assert.equal(cloudHeader.hasAttribute("data-agpa-local-project-header"), false);

  // Standalone local conversation hides entire subtitle row
  assert.equal(conv1Machine.getAttribute("data-agpa-local-machine-hidden"), "true");
  assert.equal(conv1Sub.getAttribute("data-agpa-local-subtitle-hidden"), "true");

  // Mixed worktree + local machine hides only separator and machine, preserving branch
  assert.equal(conv2Branch.hasAttribute("data-agpa-local-machine-hidden"), false);
  assert.equal(conv2Sep.getAttribute("data-agpa-local-machine-hidden"), "true");
  assert.equal(conv2Machine.getAttribute("data-agpa-local-machine-hidden"), "true");
  assert.equal(conv2Sub.hasAttribute("data-agpa-local-subtitle-hidden"), false);

  // Custom local machine alias detected from local project header is hidden too
  assert.equal(conv3Machine.getAttribute("data-agpa-local-machine-hidden"), "true");
  assert.equal(conv3Sub.getAttribute("data-agpa-local-subtitle-hidden"), "true");

  // Cloud conversation remains completely untouched
  assert.equal(conv4Machine.hasAttribute("data-agpa-local-machine-hidden"), false);
  assert.equal(conv4Sub.hasAttribute("data-agpa-local-subtitle-hidden"), false);

  // Virtualized DOM reuse: conv1 recycled to a remote SSH host immediately restores visibility
  conv1Machine.textContent = "mac-mini";
  context.__AGNativeWorkarounds.scanLocalLocationLabels();
  assert.equal(conv1Machine.hasAttribute("data-agpa-local-machine-hidden"), false);
  assert.equal(conv1Sub.hasAttribute("data-agpa-local-subtitle-hidden"), false);

  // Disabling workarounds cleans up all hidden markers and style
  context.__AGNativeWorkarounds.setEnabled(false);
  assert.equal(conv2Machine.hasAttribute("data-agpa-local-machine-hidden"), false);
  assert.equal(conv2Sep.hasAttribute("data-agpa-local-machine-hidden"), false);
  assert.equal(conv3Sub.hasAttribute("data-agpa-local-subtitle-hidden"), false);
  assert.equal(fallbackLocalHeader.hasAttribute("data-agpa-local-project-header"), false);
  assert.equal(headChildren.length, 0);

  context.__AGNativeWorkarounds.destroy();
});

test("REQ-006: global battery power-save mode degrades blur, toggles native .no-animations safely, adapts background polling, and preserves host classes on restore", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  const headChildren = [];
  const rootAttrs = new Map();
  const rootClasses = new Set();
  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    id: "",
    textContent: "",
    isConnected: false,
    remove() {
      const idx = headChildren.indexOf(this);
      if (idx >= 0) headChildren.splice(idx, 1);
      this.isConnected = false;
    },
  });
  const documentElement = {
    setAttribute: (k, v) => rootAttrs.set(k, String(v)),
    getAttribute: (k) => (rootAttrs.has(k) ? rootAttrs.get(k) : null),
    removeAttribute: (k) => rootAttrs.delete(k),
    classList: {
      add: (c) => rootClasses.add(c),
      remove: (c) => rootClasses.delete(c),
      contains: (c) => rootClasses.has(c),
    },
  };
  const doc = {
    documentElement,
    head: {
      append(el) {
        el.isConnected = true;
        headChildren.push(el);
      },
    },
    body: {
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    createElement: makeEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  };
  const win = {
    addEventListener() {},
    removeEventListener() {},
  };
  const context = {
    document: doc,
    window: win,
    setTimeout,
    clearTimeout,
    __AGPA_NATIVE_WORKAROUNDS__: false,
    __AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__: false,
    __AGPA_BATTERY_POWER_SAVE__: true,
    __AGPA_POWER_STATE__: { onBattery: true, hasBattery: true, source: "test" },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);

  // Active on battery even when nativeWorkarounds is disabled
  const st1 = context.__AGNativeWorkarounds.status();
  assert.equal(st1.globalPowerSaveActive, true);
  assert.equal(st1.powerSaveStyleInstalled, true);
  assert.equal(documentElement.getAttribute("data-agpa-battery-power-save"), "true");
  assert.equal(rootClasses.has("no-animations"), true);

  const psStyle = headChildren.find((el) => el.id === "agpa-battery-power-save-styles");
  assert.ok(psStyle);
  assert.match(psStyle.textContent, /\.surface-glass/);
  assert.match(psStyle.textContent, /\.surface-composer > \.surface-composer-card/);
  assert.match(psStyle.textContent, /backdrop-filter:\s*none\s*!important/);
  assert.match(psStyle.textContent, /\.animate-shimmer-text/);
  assert.match(psStyle.textContent, /@keyframes agpa-battery-dot-step/);
  assert.match(psStyle.textContent, /\[data-testid="status-loading-spinner"\] > \[data-agent-state-dot\]:nth-child\(2\)/);
  assert.match(psStyle.textContent, /animation:\s*agpa-battery-dot-step 1\.8s steps\(1, end\) infinite !important/);
  assert.match(psStyle.textContent, /@keyframes agpa-battery-ellipsis-step/);
  assert.match(psStyle.textContent, /\.animate-shimmer-text::after/);
  assert.match(psStyle.textContent, /animation:\s*agpa-battery-ellipsis-step 1\.8s steps\(1, end\) infinite !important/);
  assert.match(psStyle.textContent, /\.animate-pulse/);
  assert.doesNotMatch(psStyle.textContent, /\.animate-spin/);

  // Switching to AC power rolls back cleanly
  context.__AGNativeWorkarounds.setPowerState({ onBattery: false, hasBattery: true, source: "test" });
  assert.equal(context.__AGNativeWorkarounds.status().globalPowerSaveActive, false);
  assert.equal(documentElement.getAttribute("data-agpa-battery-power-save"), null);
  assert.equal(rootClasses.has("no-animations"), false);
  assert.equal(headChildren.length, 0);

  // If host already set .no-animations before entering battery mode, exiting must NOT remove it
  rootClasses.add("no-animations");
  context.__AGNativeWorkarounds.setPowerState({ onBattery: true, hasBattery: true, source: "test" });
  assert.equal(documentElement.getAttribute("data-agpa-battery-power-save"), "true");
  context.__AGNativeWorkarounds.setPowerSaveEnabled(false);
  assert.equal(documentElement.getAttribute("data-agpa-battery-power-save"), null);
  assert.equal(rootClasses.has("no-animations"), true);
  assert.equal(headChildren.length, 0);

  context.__AGNativeWorkarounds.destroy();

  // Verify C (adaptive polling & right-panel blur degradation) + reuse of original 33ms snow throttle
  assert.match(source, /BATTERY_SNOW_FRAME_MS = 33/);
  const daemonSrc = fs.readFileSync(path.join(__dirname, "../common/daemon.cjs"), "utf8");
  const rightPanelSrc = fs.readFileSync(path.join(__dirname, "../common/right-panel-ui.js"), "utf8");
  const teamworkSrc = fs.readFileSync(path.join(__dirname, "../common/teamwork-badge.js"), "utf8");
  const budgetSrc = fs.readFileSync(path.join(__dirname, "../common/context-budget.js"), "utf8");
  assert.match(daemonSrc, /PET_POLL_BATTERY_IDLE_MS = 2800/);
  assert.match(daemonSrc, /computePetPollDelayMs/);
  assert.match(daemonSrc, /desktopPet\?\.nudgePoll\?\.\(\)/);
  assert.match(rightPanelSrc, /:root\[data-agpa-battery-power-save="true"\]/);
  assert.match(teamworkSrc, /data-agpa-battery-power-save/);
  assert.match(budgetSrc, /data-agpa-battery-power-save/);
});

test("native-workarounds flattens 3rd-level nested chat scrollbars, prevents main-scroll wheel hijacking, and restores cleanly", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  const headChildren = [];
  const docListeners = new Map();

  function makeNode(tag, { attrs = {}, overflowY = "visible", clientHeight = 0, scrollHeight = 0, parent = null } = {}) {
    const map = new Map(Object.entries(attrs));
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: "",
      textContent: "",
      parentElement: parent,
      children: [],
      isConnected: true,
      scrollTop: 0,
      clientHeight,
      scrollHeight,
      style: { overflowY },
      setAttribute(k, v) {
        map.set(k, String(v));
      },
      getAttribute(k) {
        return map.has(k) ? map.get(k) : null;
      },
      hasAttribute(k) {
        return map.has(k);
      },
      removeAttribute(k) {
        map.delete(k);
      },
      matches(sel) {
        return sel.split(",").some((part) => {
          const s = part.trim();
          if (s === '[data-testid="autoscroll-viewport"]') {
            return map.get("data-testid") === "autoscroll-viewport";
          }
          if (s === '[role="dialog"]') return map.get("role") === "dialog";
          return false;
        });
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      remove() {
        const idx = headChildren.indexOf(this);
        if (idx >= 0) headChildren.splice(idx, 1);
        this.isConnected = false;
      },
    };
    if (parent) parent.children.push(node);
    return node;
  }

  const body = makeNode("body");
  const viewport = makeNode("div", {
    attrs: { "data-testid": "autoscroll-viewport" },
    overflowY: "auto",
    clientHeight: 700,
    scrollHeight: 3000,
    parent: body,
  });
  const stepGroup = makeNode("div", {
    attrs: { class: "overflow-y-auto max-h-96" },
    overflowY: "auto",
    clientHeight: 320,
    scrollHeight: 900,
    parent: viewport,
  });
  const commandOut = makeNode("pre", {
    attrs: { class: "overflow-y-auto max-h-48" },
    overflowY: "auto",
    clientHeight: 160,
    scrollHeight: 640,
    parent: stepGroup,
  });
  const plainTextRow = makeNode("div", {
    overflowY: "visible",
    clientHeight: 40,
    scrollHeight: 40,
    parent: viewport,
  });

  viewport.querySelectorAll = () => [stepGroup, commandOut];

  const doc = {
    documentElement: makeNode("html"),
    head: {
      append(el) {
        el.isConnected = true;
        headChildren.push(el);
      },
    },
    body,
    createElement: (tag) => makeNode(tag),
    querySelector: (sel) =>
      sel.includes("autoscroll-viewport") ? viewport : null,
    querySelectorAll: (sel) => {
      if (sel.includes("data-agpa-nested-scroll-flattened")) {
        return [stepGroup, commandOut].filter(
          (n) =>
            n.hasAttribute("data-agpa-nested-scroll-flattened") ||
            n.hasAttribute("data-agpa-nested-scroller"),
        );
      }
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
  };
  const win = {
    addEventListener() {},
    removeEventListener() {},
  };
  const context = {
    document: doc,
    window: win,
    setTimeout,
    clearTimeout,
    getComputedStyle: (el) => ({ overflowY: el?.style?.overflowY || "visible" }),
    __AGPA_NATIVE_WORKAROUNDS__: true,
    __AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__: false,
    __AGPA_BATTERY_POWER_SAVE__: false,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);

  // 1. 3rd-level commandOut inside scrollable stepGroup is flattened; stepGroup is marked 2nd-level
  assert.equal(commandOut.getAttribute("data-agpa-nested-scroll-flattened"), "true");
  assert.equal(stepGroup.getAttribute("data-agpa-nested-scroller"), "true");
  const mainStyle = headChildren.find((n) => n.id === "agpa-native-workarounds-styles");
  assert.ok(mainStyle);
  assert.match(mainStyle.textContent, /\[data-agpa-nested-scroll-flattened="true"\]/);

  // 2. When stepGroup stops being a constrained scroller, commandOut un-flattens and becomes a 2nd-level scroller
  stepGroup.scrollHeight = stepGroup.clientHeight;
  context.__AGNativeWorkarounds.scanNestedChatScrollbars();
  assert.equal(commandOut.getAttribute("data-agpa-nested-scroll-flattened"), null);
  assert.equal(commandOut.getAttribute("data-agpa-nested-scroller"), "true");
  assert.equal(stepGroup.getAttribute("data-agpa-nested-scroller"), null);

  // 3. Wheel lock: scrolling main chat prevents nested scroller from hijacking wheel within 350ms
  const wheelHandlers = docListeners.get("wheel") || [];
  const pointerDownHandlers = docListeners.get("pointerdown") || [];
  const dispatchWheel = (target, deltaY) => {
    const evt = {
      target,
      deltaY,
      deltaX: 0,
      deltaMode: 0,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
    };
    for (const fn of wheelHandlers) fn(evt);
    return evt;
  };
  // User scrolls main chat first
  const evMain = dispatchWheel(plainTextRow, 120);
  assert.equal(evMain.defaultPrevented, false);
  // Immediately passes over commandOut -> forwarded to viewport instead of hijacked
  viewport.scrollTop = 100;
  const evPassOver = dispatchWheel(commandOut, 80);
  assert.equal(evPassOver.defaultPrevented, true);
  assert.equal(viewport.scrollTop, 180);

  // Clicking inside commandOut unlocks it so wheel scrolls commandOut normally
  for (const fn of pointerDownHandlers) fn({ target: commandOut, button: 0 });
  const evUnlocked = dispatchWheel(commandOut, 60);
  assert.equal(evUnlocked.defaultPrevented, false);

  // 4. Disabling cleans up all nested scrollbar attributes
  context.__AGNativeWorkarounds.setEnabled(false);
  assert.equal(commandOut.getAttribute("data-agpa-nested-scroller"), null);
  assert.equal(commandOut.getAttribute("data-agpa-nested-scroll-flattened"), null);
  context.__AGNativeWorkarounds.destroy();
});

test("native-workarounds keeps battery shimmer single-line muted and prevents CJK dialog labels from wrapping", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  const headChildren = [];
  function makeNode(tag, { attrs = {}, text = "", display = "block", flexDirection = "row", parent = null } = {}) {
    const map = new Map(Object.entries(attrs));
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: "",
      textContent: text,
      parentElement: parent,
      children: [],
      isConnected: true,
      style: { display, flexDirection },
      setAttribute(k, v) {
        map.set(k, String(v));
      },
      getAttribute(k) {
        return map.has(k) ? map.get(k) : null;
      },
      hasAttribute(k) {
        return map.has(k);
      },
      removeAttribute(k) {
        map.delete(k);
      },
      matches(sel) {
        return sel.split(",").some((part) => {
          const s = part.trim();
          if (s === '[role="dialog"]') return map.get("role") === "dialog";
          if (s === '[role="combobox"]') return map.get("role") === "combobox";
          if (s === "button") return this.tagName === "BUTTON";
          return false;
        });
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) {
        for (const child of this.children) {
          if (child.matches?.(sel)) return child;
          const nested = child.querySelector?.(sel);
          if (nested) return nested;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const child of n.children) {
            if (
              sel.includes("div") &&
              ["DIV", "SECTION", "FORM"].includes(child.tagName)
            ) {
              out.push(child);
            }
            if (
              sel.includes("data-agpa-nowrap-label") &&
              child.hasAttribute("data-agpa-nowrap-label")
            ) {
              out.push(child);
            }
            walk(child);
          }
        };
        walk(this);
        return out;
      },
      remove() {
        const idx = headChildren.indexOf(this);
        if (idx >= 0) headChildren.splice(idx, 1);
        this.isConnected = false;
      },
    };
    if (parent) parent.children.push(node);
    return node;
  }

  const body = makeNode("body");
  const dialog = makeNode("div", { attrs: { role: "dialog" }, parent: body });
  const formRow = makeNode("div", {
    display: "flex",
    flexDirection: "row",
    parent: dialog,
  });
  const locationLabel = makeNode("span", { text: "位置", parent: formRow });
  makeNode("button", {
    attrs: { role: "combobox" },
    text: "这台电脑",
    parent: formRow,
  });

  const rootAttrs = new Map();
  const rootClasses = new Set();
  const doc = {
    documentElement: {
      setAttribute: (k, v) => rootAttrs.set(k, String(v)),
      getAttribute: (k) => (rootAttrs.has(k) ? rootAttrs.get(k) : null),
      removeAttribute: (k) => rootAttrs.delete(k),
      classList: {
        add: (c) => rootClasses.add(c),
        remove: (c) => rootClasses.delete(c),
        contains: (c) => rootClasses.has(c),
      },
    },
    head: {
      append(el) {
        el.isConnected = true;
        headChildren.push(el);
      },
    },
    body,
    createElement: (tag) => makeNode(tag),
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '[role="dialog"]') return [dialog];
      if (sel.includes("data-agpa-nowrap-label")) {
        return locationLabel.hasAttribute("data-agpa-nowrap-label")
          ? [locationLabel]
          : [];
      }
      return [];
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const context = {
    document: doc,
    window: { addEventListener() {}, removeEventListener() {} },
    setTimeout,
    clearTimeout,
    getComputedStyle: (el) => ({
      display: el?.style?.display || "block",
      flexDirection: el?.style?.flexDirection || "row",
    }),
    __AGPA_NATIVE_WORKAROUNDS__: true,
    __AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__: false,
    __AGPA_BATTERY_POWER_SAVE__: true,
    __AGPA_POWER_STATE__: { onBattery: true, hasBattery: true, source: "test" },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);

  // 1. Battery power-save shimmer CSS keeps single-line inline-flex and muted tone
  const psStyle = headChildren.find((n) => n.id === "agpa-battery-power-save-styles");
  assert.ok(psStyle);
  assert.match(psStyle.textContent, /\.animate-shimmer-text\s*\{[\s\S]*display:\s*inline-flex\s*!important/);
  assert.match(psStyle.textContent, /\.animate-shimmer-text\s*\{[\s\S]*flex-wrap:\s*nowrap\s*!important/);
  assert.match(psStyle.textContent, /\.animate-shimmer-text\s*\{[\s\S]*opacity:\s*0\.68\s*!important/);
  assert.match(psStyle.textContent, /\.shimmer-text-content\s*\{[\s\S]*width:\s*auto\s*!important/);
  assert.match(psStyle.textContent, /\.animate-shimmer-text::after\s*\{[\s\S]*flex-shrink:\s*0\s*!important/);

  // 2. Dialog short CJK label "位置" is marked nowrap and restored when disabled
  assert.equal(locationLabel.getAttribute("data-agpa-nowrap-label"), "true");
  const mainStyle = headChildren.find((n) => n.id === "agpa-native-workarounds-styles");
  assert.ok(mainStyle);
  assert.match(mainStyle.textContent, /\[data-agpa-nowrap-label="true"\]/);
  assert.match(
    mainStyle.textContent,
    /label:not\(\[class\*="agpa-"\]\):not\(:has\(p,\s*div,\s*input,\s*button,\s*select,\s*textarea\)\)/,
  );
  assert.match(mainStyle.textContent, /white-space:\s*nowrap\s*!important/);

  context.__AGNativeWorkarounds.setEnabled(false);
  assert.equal(locationLabel.getAttribute("data-agpa-nowrap-label"), null);
  context.__AGNativeWorkarounds.destroy();
});

test("native-workarounds clips nested overlay-scrollbar protruding over floating composer while keeping sidebar and main edge scrollbars untouched", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../common/native-workarounds.js"),
    "utf8",
  );
  function makeRectNode(attrs, rect) {
    const map = new Map(Object.entries(attrs || {}));
    return {
      nodeType: 1,
      style: { clipPath: "" },
      getBoundingClientRect: () => ({ ...rect }),
      setAttribute: (k, v) => map.set(k, String(v)),
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      hasAttribute: (k) => map.has(k),
      removeAttribute: (k) => map.delete(k),
      closest: () => null,
      remove() {},
    };
  }

  const viewport = makeRectNode(
    { "data-testid": "autoscroll-viewport" },
    { left: 260, right: 1200, top: 48, bottom: 820, width: 940, height: 772 },
  );
  const sidebar = makeRectNode(
    { role: "navigation" },
    { left: 0, right: 260, top: 0, bottom: 820, width: 260, height: 820 },
  );
  const composer = makeRectNode(
    { class: "surface-composer" },
    { left: 320, right: 1080, top: 690, bottom: 800, width: 760, height: 110 },
  );
  const sidebarSb = makeRectNode(
    { "data-testid": "overlay-scrollbar" },
    { left: 252, right: 258, top: 80, bottom: 500, width: 6, height: 420 },
  );
  const mainEdgeSb = makeRectNode(
    { "data-testid": "overlay-scrollbar" },
    { left: 1192, right: 1198, top: 48, bottom: 816, width: 6, height: 768 },
  );
  const nestedProtrudingSb = makeRectNode(
    { "data-testid": "overlay-scrollbar" },
    { left: 1074, right: 1080, top: 300, bottom: 790, width: 6, height: 490 },
  );

  const doc = {
    documentElement: makeRectNode({}, { left: 0, right: 1200, top: 0, bottom: 820, width: 1200, height: 820 }),
    head: { append() {} },
    body: {
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    createElement: () => makeRectNode({}, { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
    querySelector: (sel) => {
      if (sel.includes("autoscroll-viewport")) return viewport;
      if (sel.includes("navigation")) return sidebar;
      if (sel.includes("surface-composer")) return composer;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === '[data-testid="overlay-scrollbar"]') {
        return [sidebarSb, mainEdgeSb, nestedProtrudingSb];
      }
      if (sel.includes("data-agpa-clipped-scrollbar")) {
        return [sidebarSb, mainEdgeSb, nestedProtrudingSb].filter((n) =>
          n.hasAttribute("data-agpa-clipped-scrollbar"),
        );
      }
      return [];
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const context = {
    document: doc,
    window: { addEventListener() {}, removeEventListener() {} },
    setTimeout,
    clearTimeout,
    __AGPA_NATIVE_WORKAROUNDS__: true,
    __AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__: false,
    __AGPA_BATTERY_POWER_SAVE__: false,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);

  // Nested scrollbar protruding from y=300..790 over composer top=690 (safeBottom=682) is clipped by 108px at bottom
  assert.equal(nestedProtrudingSb.style.clipPath, "inset(0px 0px 108px 0px)");
  assert.equal(nestedProtrudingSb.getAttribute("data-agpa-clipped-scrollbar"), "true");
  // Sidebar and main right-edge scrollbars stay untouched
  assert.equal(sidebarSb.style.clipPath, "");
  assert.equal(mainEdgeSb.style.clipPath, "");

  // Disabling restores clipPath cleanly
  context.__AGNativeWorkarounds.setEnabled(false);
  assert.equal(nestedProtrudingSb.style.clipPath, "");
  assert.equal(nestedProtrudingSb.getAttribute("data-agpa-clipped-scrollbar"), null);
  context.__AGNativeWorkarounds.destroy();
});

test("native-workarounds switch recovery never scrolls sidebar during loading or short chats and only anchors confirmed chat viewport", async () => {
  const f = createDomFixture(true);
  const onClick = f.docListeners.get("click");
  assert.equal(typeof onClick, "function");

  const observers = [];
  f.context.MutationObserver = class {
    constructor(cb) {
      this.cb = cb;
      this.target = null;
      observers.push(this);
    }
    observe(target) {
      this.target = target;
    }
    disconnect() {
      this.target = null;
    }
  };
  f.context.getComputedStyle = () => ({ overflowY: "auto" });

  function makeEl(attrs = {}, extra = {}) {
    const map = new Map(Object.entries(attrs));
    const events = new Map();
    const el = {
      nodeType: 1,
      isConnected: true,
      parentElement: null,
      children: [],
      firstElementChild: null,
      lastElementChild: null,
      childElementCount: 0,
      clientWidth: 900,
      clientHeight: 700,
      scrollHeight: 700,
      scrollTop: 0,
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      setAttribute: (k, v) => map.set(k, String(v)),
      hasAttribute: (k) => map.has(k),
      matches(sel) {
        return sel.split(",").some((part) => {
          const s = part.trim();
          const m = s.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
          if (!m) return false;
          const [, k, v] = m;
          return v === undefined ? map.has(k) : map.get(k) === v;
        });
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener(type, fn) {
        events.set(type, fn);
      },
      removeEventListener(type, fn) {
        if (events.get(type) === fn) events.delete(type);
      },
      _events: events,
      ...extra,
    };
    return el;
  }

  const sidebarNav = makeEl({ role: "navigation" });
  const sidebarScroller = makeEl(
    { "data-sidebar-scroll-container": "" },
    {
      parentElement: sidebarNav,
      clientWidth: 260,
      clientHeight: 700,
      scrollHeight: 4200,
      scrollTop: 0,
    },
  );
  const rowA = makeEl(
    { "data-testid": "conversation-row-sidebar", "data-selected": "true" },
    { parentElement: sidebarScroller },
  );
  const rowB = makeEl(
    { "data-testid": "conversation-row-sidebar", "data-selected": "false" },
    { parentElement: sidebarScroller },
  );
  const rowC = makeEl(
    { "data-testid": "conversation-row-sidebar", "data-selected": "false" },
    { parentElement: sidebarScroller },
  );
  sidebarScroller.querySelector = (sel) =>
    sel.includes("conversation-row-sidebar") ? rowA : null;

  // Also test a bare wrapper div around sidebar without role="navigation"
  const sidebarWrapper = makeEl(
    {},
    {
      clientWidth: 260,
      clientHeight: 700,
      scrollHeight: 4200,
      scrollTop: 0,
      querySelector: (sel) =>
        sel.includes("conversation-row-sidebar") ? rowA : null,
    },
  );

  let activeViewport = makeEl(
    { "data-testid": "autoscroll-viewport" },
    {
      scrollHeight: 3000,
      clientHeight: 700,
      scrollTop: 120,
      firstElementChild: { id: "a-first" },
      lastElementChild: { id: "a-last" },
      childElementCount: 12,
    },
  );

  const splitRoot = makeEl({ "data-testid": "sidebar-split" });
  f.context.document.body = {
    nodeType: 1,
    querySelectorAll: () => [sidebarWrapper, sidebarScroller, ...(activeViewport ? [activeViewport] : [])],
  };
  f.context.document.querySelector = (sel) => {
    if (sel.includes("autoscroll-viewport")) return activeViewport;
    if (sel.includes("sidebar-split")) return splitRoot;
    return null;
  };

  // Direct guard: recoverScroll refuses sidebar containers even if called directly
  assert.equal(f.api.recoverScroll(sidebarScroller, { mode: "switch" }), false);
  assert.equal(f.api.recoverScroll(sidebarWrapper, { mode: "switch" }), false);
  assert.equal(sidebarScroller.scrollTop, 0);
  assert.equal(sidebarWrapper.scrollTop, 0);

  // 1. Clicking already-selected row does NOT jump current chat scrolled up in history
  onClick({ target: rowA });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(activeViewport.scrollTop, 120);
  assert.equal(sidebarScroller.scrollTop, 0);

  // 2. Clicking rowB enters loading spinner (autoscroll-viewport unmounted), then mounts a short chat.
  //    Sidebar must NEVER be scrolled during loading or when the new chat has no overflow.
  onClick({ target: rowB });
  // Before React switches, old viewport must NOT be forced to bottom
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(activeViewport.scrollTop, 120);
  assert.equal(sidebarScroller.scrollTop, 0);

  // Enter loading state (autoscroll-viewport disappears)
  activeViewport.isConnected = false;
  activeViewport = null;
  observers.at(-1)?.cb?.();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(sidebarScroller.scrollTop, 0);
  assert.equal(sidebarWrapper.scrollTop, 0);

  // Short target chat mounts (no vertical overflow)
  const shortViewport = makeEl(
    { "data-testid": "autoscroll-viewport" },
    {
      scrollHeight: 420,
      clientHeight: 700,
      scrollTop: 0,
      firstElementChild: { id: "b-first" },
      lastElementChild: { id: "b-last" },
      childElementCount: 2,
    },
  );
  activeViewport = shortViewport;
  rowA.setAttribute("data-selected", "false");
  rowB.setAttribute("data-selected", "true");
  observers.at(-1)?.cb?.();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(shortViewport.scrollTop, 0);
  assert.equal(sidebarScroller.scrollTop, 0);
  assert.equal(sidebarWrapper.scrollTop, 0);

  // 3. Clicking rowC mounts a long streaming chat: anchors the new chat viewport to bottom,
  //    migrates pointerdown/wheel cancellation to the new viewport, and leaves sidebar untouched.
  onClick({ target: rowC });
  activeViewport = null;
  observers.at(-1)?.cb?.();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sidebarScroller.scrollTop, 0);

  const longViewport = makeEl(
    { "data-testid": "autoscroll-viewport" },
    {
      scrollHeight: 5200,
      clientHeight: 700,
      scrollTop: 0,
      firstElementChild: { id: "c-first" },
      lastElementChild: { id: "c-last" },
      childElementCount: 60,
    },
  );
  activeViewport = longViewport;
  rowB.setAttribute("data-selected", "false");
  rowC.setAttribute("data-selected", "true");
  observers.at(-1)?.cb?.();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(longViewport.scrollTop, 4500);
  assert.equal(sidebarScroller.scrollTop, 0);

  // User interacts with the new viewport (pointerdown) -> recovery stops and does not fight manual scroll
  assert.equal(typeof longViewport._events.get("pointerdown"), "function");
  longViewport._events.get("pointerdown")();
  longViewport.scrollTop = 1200;
  longViewport.scrollHeight = 6000;
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(longViewport.scrollTop, 1200);
  assert.equal(sidebarScroller.scrollTop, 0);

  // 4. Short chat + Enter in composer never falls back to scrolling the sidebar
  activeViewport = shortViewport;
  const onKeyDown = f.docListeners.get("keydown");
  onKeyDown({
    key: "Enter",
    shiftKey: false,
    isComposing: false,
    altKey: false,
    target: {
      nodeType: 1,
      parentElement: null,
      closest: (sel) => (sel.includes("surface-composer") ? {} : null),
    },
  });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(sidebarScroller.scrollTop, 0);
  assert.equal(sidebarWrapper.scrollTop, 0);

  f.api.destroy();
});
