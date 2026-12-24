"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function makeNode(tag, attrs = {}, children = []) {
  const attrMap = new Map(Object.entries(attrs));
  const listeners = new Map();
  const node = {
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    parentElement: null,
    childNodes: [],
    children: [],
    dataset: {},
    style: {
      setProperty(k, v) {
        this[k] = v;
      },
      getPropertyValue(k) {
        return this[k] || "";
      },
      removeProperty(k) {
        delete this[k];
      },
    },
    isConnected: true,
    open: false,
    inert: false,
    hidden: false,
    show() {
      node.open = true;
      attrMap.set("open", "");
    },
    close() {
      node.open = false;
      attrMap.delete("open");
    },
    focus() {},
    blur() {},
    getAttribute(k) {
      return attrMap.has(k) ? attrMap.get(k) : null;
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        node.dataset[camel] = String(v);
      }
    },
    removeAttribute(k) {
      attrMap.delete(k);
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        delete node.dataset[camel];
      }
    },
    hasAttribute(k) {
      return attrMap.has(k);
    },
    matches(sel) {
      return sel.split(",").some((part) => {
        const s = part.trim();
        if (!s) return false;
        const notMatch = /^(.+):not\(\[([^\]]+)\]\)$/.exec(s);
        if (notMatch) {
          if (node.hasAttribute(notMatch[2])) return false;
          return node.matches(notMatch[1]);
        }
        if (s === "dialog[open]") return node.tagName === "DIALOG" && node.open;
        if (s === "dialog") return node.tagName === "DIALOG";
        const attrEq = /^\[([a-z0-9-]+)=["']?([^"'\]]+)["']?\]$/i.exec(s);
        if (attrEq) return node.getAttribute(attrEq[1]) === attrEq[2];
        const attrHas = /^\[([a-z0-9-]+)\]$/i.exec(s);
        if (attrHas) return node.hasAttribute(attrHas[1]);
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
        item.parentElement = node;
        node.childNodes.push(item);
        if (item.nodeType === 1) node.children.push(item);
      }
    },
    remove() {
      node.isConnected = false;
      if (node.parentElement) {
        const idx = node.parentElement.children.indexOf(node);
        if (idx >= 0) node.parentElement.children.splice(idx, 1);
      }
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type, fn) {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
    dispatchEvent() {},
    getBoundingClientRect() {
      return { x: 240, y: 36, left: 240, top: 36, right: 1200, bottom: 800, width: 960, height: 764 };
    },
    getClientRects() {
      return node.hidden ? [] : [{ width: 400, height: 400 }];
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

test("REQ-039: clicking Settings or View Usage while docked in Gemini keeps Gemini docked and pauses overlay for usage dashboard without switching to a native chat", () => {
  const switchSrc = fs.readFileSync(
    path.join(ROOT, "common", "gemini-switch.js"),
    "utf8",
  );
  const switchCss = fs.readFileSync(
    path.join(ROOT, "common", "gemini-switch.css"),
    "utf8",
  );

  const docListeners = new Map();
  const settingsBtn = makeNode("button", { "data-testid": "settings-button" });
  const usageBtn = makeNode("button", { "data-agpa-view-usage": "" });
  const usageTrigger = makeNode("button", { "data-agpa-usage-trigger": "" });
  const convoRow = makeNode("div", { "data-testid": "conversation-row-sidebar" });
  const body = makeNode("body", {}, [settingsBtn, usageBtn, usageTrigger, convoRow]);
  const head = makeNode("head", {});
  const docEl = makeNode("html", {});

  const context = {
    __AGPAI18n: {
      language: "zh",
      t: (k) => k,
      set: (el, k) => {
        el.textContent = k;
      },
      attrs() {},
      subscribe: () => () => {},
    },
    __AGPA_SWITCH_ASSETS__: {
      gemini: "data:image/svg+xml,<svg/>",
      antigravity: "data:image/svg+xml,<svg/>",
    },
    __AGPA_GEMINI_CSS__: switchCss,
    __AGPA_GEMINI_PREWARM__: false,
    __AGPA_GEMINI_DOCKED__: true,
    document: {
      documentElement: docEl,
      head,
      body,
      createElement: (tag) => makeNode(tag),
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      addEventListener: (type, fn) => docListeners.set(type, fn),
      removeEventListener: (type, fn) => {
        if (docListeners.get(type) === fn) docListeners.delete(type);
      },
    },
    window: {
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
    },
    CustomEvent: class {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
    location: { protocol: "https:" },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
  vm.createContext(context);
  vm.runInContext(switchSrc, context);

  // Open Gemini in docked fusion mode
  context.__AGGeminiSwitch.open({ mode: "docked" });
  assert.equal(context.__AGGeminiSwitch.status().visible, true);
  assert.equal(context.__AGGeminiSwitch.status().docked, true);

  const onClick = docListeners.get("click");
  assert.equal(typeof onClick, "function");

  // 1. Clicking Settings must NOT close docked Gemini
  onClick({ button: 0, target: settingsBtn });
  assert.equal(context.__AGGeminiSwitch.status().visible, true);
  assert.equal(context.__AGGeminiSwitch.status().docked, true);

  // 2. Clicking View Usage / usage trigger must NOT close docked Gemini
  onClick({ button: 0, target: usageBtn });
  onClick({ button: 0, target: usageTrigger });
  assert.equal(context.__AGGeminiSwitch.status().visible, true);
  assert.equal(context.__AGGeminiSwitch.status().docked, true);

  // 3. Opening usage dashboard pauses docked dialog without closing it, and closing dashboard restores it
  const dash = makeNode("div", { "data-agpa-usage-dashboard": "" });
  body.append(dash);
  context.__AGGeminiSwitch.syncOverlay();
  const geminiDialog = body.querySelector("[data-agpa-gemini]");
  assert.equal(geminiDialog.getAttribute("data-agpa-overlay-paused"), "true");
  assert.equal(context.__AGGeminiSwitch.status().visible, true);

  dash.remove();
  context.__AGGeminiSwitch.syncOverlay();
  assert.equal(geminiDialog.hasAttribute("data-agpa-overlay-paused"), false);
  assert.equal(context.__AGGeminiSwitch.status().visible, true);

  // 4. Clicking an actual Antigravity conversation row DOES exit docked Gemini
  onClick({ button: 0, target: convoRow });
  assert.equal(context.__AGGeminiSwitch.status().visible, false);

  context.__AGGeminiSwitch.destroy();
});

test("REQ-039 wcvBrowser: floating Settings/Usage dialogs lower WCV zOrder while keeping L-shaped cutout active, and only full-pane overlays clear cutout", async (t) => {
  const switchSrc = fs.readFileSync(
    path.join(ROOT, "common", "gemini-switch.js"),
    "utf8",
  );
  const switchCss = fs.readFileSync(
    path.join(ROOT, "common", "gemini-switch.css"),
    "utf8",
  );
  assert.match(switchCss, /:not\(\[data-base-ui-portal\]\)/);
  assert.match(switchCss, /:not\(\[data-overlay-container\]\)/);
  assert.match(switchCss, /:not\(\[data-agpa-usage-menu\]\)/);

  const overlayCalls = [];
  const fakeWcv = {
    async acquire() {
      return { ok: true, webContentsId: 1 };
    },
    async show() {
      return { ok: true, webContentsId: 1 };
    },
    async hide() {
      return { ok: true };
    },
    async dispose() {
      return { ok: true };
    },
    async setBounds() {
      return { ok: true };
    },
    async navigate() {
      return { ok: true };
    },
    async elevate() {
      return { ok: true };
    },
    async setOverlayActive(tabKey, active) {
      overlayCalls.push(active);
      return { ok: true };
    },
    onGuestEvent() {
      return () => {};
    },
    onEvent() {
      return () => {};
    },
  };

  const body = makeNode("body", {});
  const head = makeNode("head", {});
  const docEl = makeNode("html", {});

  const context = {
    __AGPAI18n: {
      language: "zh",
      t: (k) => k,
      set: (el, k) => {
        el.textContent = k;
      },
      attrs() {},
      subscribe: () => () => {},
    },
    __AGPA_SWITCH_ASSETS__: {
      gemini: "data:image/svg+xml,<svg/>",
      antigravity: "data:image/svg+xml,<svg/>",
    },
    __AGPA_GEMINI_CSS__: switchCss,
    __AGPA_GEMINI_PREWARM__: false,
    __AGPA_GEMINI_DOCKED__: true,
    electronNative: { wcvBrowser: fakeWcv },
    crypto: require("node:crypto"),
    document: {
      documentElement: docEl,
      head,
      body,
      createElement: (tag) => makeNode(tag),
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      addEventListener() {},
      removeEventListener() {},
    },
    window: {
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
    },
    CustomEvent: class {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
    location: { protocol: "http:" },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
  vm.createContext(context);
  vm.runInContext(switchSrc, context);
  t.after(() => context.__AGGeminiSwitch?.destroy?.());

  context.__AGGeminiSwitch.open({ mode: "docked" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(docEl.dataset.agpaWcvVisible, "true");

  // 1. Floating View Usage popup -> setOverlayActive(true) AND keeps agpaWcvVisible="true"
  const usagePopup = makeNode("div", {
    role: "dialog",
    "data-agpa-usage-menu": "",
  });
  body.append(usagePopup);
  context.__AGGeminiSwitch.syncOverlay();
  assert.equal(overlayCalls.at(-1), true);
  assert.equal(docEl.dataset.agpaWcvVisible, "true");

  // 2. Floating Settings modal -> keeps agpaWcvVisible="true"
  usagePopup.remove();
  const settingsModal = makeNode("div", { role: "dialog" });
  body.append(settingsModal);
  context.__AGGeminiSwitch.syncOverlay();
  assert.equal(docEl.dataset.agpaWcvVisible, "true");

  // 3. Closing Settings modal -> setOverlayActive(false), Gemini stays visible
  settingsModal.remove();
  context.__AGGeminiSwitch.syncOverlay();
  assert.equal(overlayCalls.at(-1), false);
  assert.equal(docEl.dataset.agpaWcvVisible, "true");

  // 4. Full-pane Usage dashboard -> clears agpaWcvVisible so #root dashboard renders, then restores on close
  const dash = makeNode("div", { "data-agpa-usage-dashboard": "" });
  body.append(dash);
  context.__AGGeminiSwitch.syncOverlay();
  assert.equal(overlayCalls.at(-1), true);
  assert.equal(docEl.dataset.agpaWcvVisible, undefined);

  dash.remove();
  context.__AGGeminiSwitch.syncOverlay();
  assert.equal(overlayCalls.at(-1), false);
  assert.equal(docEl.dataset.agpaWcvVisible, "true");

  context.__AGGeminiSwitch.destroy();
});
