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
  f.api.destroy();
});

test("app-preferences defaults nativeWorkarounds to true and rejects non-booleans", () => {
  const valid = prefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  });
  assert.equal(valid.nativeWorkarounds, true);
  const off = prefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    nativeWorkarounds: false,
  });
  assert.equal(off.nativeWorkarounds, false);
  assert.throws(() =>
    prefs.validate({
      version: 2,
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      nativeWorkarounds: "yes",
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
      style: { setProperty() {}, removeProperty() {} },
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
