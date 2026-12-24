"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const INLINE_PATH = path.join(__dirname, "..", "common", "gemini-inline.js");
const SIDEBAR_PATH = path.join(__dirname, "..", "common", "gemini-sidebar.js");
const INLINE_SOURCE = fs.readFileSync(INLINE_PATH, "utf8");
const SIDEBAR_SOURCE = fs.readFileSync(SIDEBAR_PATH, "utf8");

class FakeClassList {
  constructor() {
    this._set = new Set();
  }
  add(...names) {
    for (const n of names) if (n) this._set.add(n);
  }
  remove(...names) {
    for (const n of names) this._set.delete(n);
  }
  contains(name) {
    return this._set.has(name);
  }
  toggle(name, force) {
    if (force === undefined) {
      if (this._set.has(name)) {
        this._set.delete(name);
        return false;
      }
      this._set.add(name);
      return true;
    }
    if (force) this._set.add(name);
    else this._set.delete(name);
    return !!force;
  }
}

class FakeElement {
  constructor(tagName, ownerDoc) {
    this.tagName = String(tagName || "DIV").toUpperCase();
    this.ownerDocument = ownerDoc;
    this.nodeType = 1;
    this.attributes = new Map();
    this.children = [];
    this.parentNode = null;
    this.parentElement = null;
    this.style = {
      removeProperty(prop) {
        delete this[prop];
      },
      getPropertyValue(prop) {
        return this[prop] || "";
      },
    };
    this.dataset = {};
    this.classList = new FakeClassList();
    this.hidden = false;
    this._listeners = new Map();
    this._textContent = "";
    this.textContentWrites = 0;
    this.clicked = 0;
    this.blurred = 0;
    this.focused = 0;
  }
  get id() {
    return this.attributes.get("id") || "";
  }
  set id(v) {
    this.attributes.set("id", String(v));
  }
  get className() {
    return [...this.classList._set].join(" ");
  }
  set className(v) {
    this.classList._set = new Set(String(v || "").split(/\s+/).filter(Boolean));
  }
  get textContent() {
    if (this.children.length === 0) return this._textContent;
    return this._textContent + this.children.map((c) => c.textContent).join("");
  }
  set textContent(v) {
    this.textContentWrites++;
    this._textContent = String(v ?? "");
    this.children = [];
  }
  get isConnected() {
    let cur = this;
    while (cur) {
      if (cur === this.ownerDocument.documentElement || cur === this.ownerDocument.body || cur === this.ownerDocument.head) {
        return true;
      }
      cur = cur.parentNode;
    }
    return false;
  }
  get childElementCount() {
    return this.children.length;
  }
  get lastElementChild() {
    return this.children[this.children.length - 1] || null;
  }
  get nextElementSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.children.indexOf(this);
    return idx >= 0 ? this.parentNode.children[idx + 1] || null : null;
  }
  get nextSibling() {
    return this.nextElementSibling;
  }
  get previousElementSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.children.indexOf(this);
    return idx > 0 ? this.parentNode.children[idx - 1] || null : null;
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "class") this.className = value;
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  append(...nodes) {
    for (const node of nodes) {
      if (!node || typeof node === "string") continue;
      if (node.parentNode) node.remove();
      node.parentNode = this;
      node.parentElement = this;
      this.children.push(node);
    }
  }
  insertBefore(node, ref) {
    if (!node) return node;
    if (node.parentNode) node.remove();
    const idx = ref ? this.children.indexOf(ref) : -1;
    node.parentNode = this;
    node.parentElement = this;
    if (idx >= 0) this.children.splice(idx, 0, node);
    else this.children.push(node);
    return node;
  }
  before(node) {
    if (!this.parentNode || !node) return;
    this.parentNode.insertBefore(node, this);
  }
  after(node) {
    if (!this.parentNode || !node) return;
    const idx = this.parentNode.children.indexOf(this);
    if (node.parentNode) node.remove();
    node.parentNode = this.parentNode;
    node.parentElement = this.parentNode;
    this.parentNode.children.splice(idx + 1, 0, node);
  }
  replaceChildren(...nodes) {
    for (const c of this.children) {
      c.parentNode = null;
      c.parentElement = null;
    }
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
    this.parentElement = null;
  }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    this._listeners.get(type)?.delete(fn);
  }
  dispatchEvent(event) {
    const set = this._listeners.get(event.type);
    if (set) {
      for (const fn of [...set]) fn(event);
    }
    return true;
  }
  click() {
    this.clicked++;
    this.dispatchEvent({
      type: "click",
      target: this,
      preventDefault() {},
      stopPropagation() {},
      stopImmediatePropagation() {},
    });
  }
  blur() {
    this.blurred++;
  }
  focus() {
    this.focused++;
  }
  getClientRects() {
    return [{ width: 100, height: 24, left: 0, top: 0, right: 100, bottom: 24 }];
  }
  getBoundingClientRect() {
    return { width: 100, height: 24, left: 0, top: 0, right: 100, bottom: 24 };
  }
  contains(node) {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  matches(selector) {
    return selector
      .split(",")
      .map((s) => s.trim())
      .some((part) => this._matchesSingle(part));
  }
  _matchesSingle(sel) {
    if (!sel) return false;
    const parts = sel.trim().split(/\s+/);
    if (parts.length > 1) {
      if (!this._matchesAtom(parts[parts.length - 1])) return false;
      let ancestor = this.parentElement;
      let idx = parts.length - 2;
      while (ancestor && idx >= 0) {
        if (ancestor._matchesAtom(parts[idx])) idx--;
        ancestor = ancestor.parentElement;
      }
      return idx < 0;
    }
    return this._matchesAtom(parts[0]);
  }
  _matchesAtom(atom) {
    let rest = atom.replace(/:not\([^)]*\)/g, "");
    const tagMatch = rest.match(/^[a-zA-Z0-9-]+/);
    if (tagMatch) {
      if (this.tagName !== tagMatch[0].toUpperCase()) return false;
      rest = rest.slice(tagMatch[0].length);
    }
    const idMatches = [...rest.matchAll(/#([a-zA-Z0-9_-]+)/g)];
    for (const m of idMatches) if (this.id !== m[1]) return false;
    const classMatches = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
    for (const m of classMatches) if (!this.classList.contains(m[1])) return false;
    const attrMatches = [...rest.matchAll(/\[([^\]=~*^$|]+)(?:([*^$|~]?=)"([^"]*)")?(?:\s+i)?\]/g)];
    for (const m of attrMatches) {
      const attrName = m[1].trim();
      const op = m[2];
      const expected = m[3];
      if (!op) {
        if (!this.hasAttribute(attrName)) return false;
      } else {
        const val = this.getAttribute(attrName);
        if (val === null) return false;
        if (op === "=" && val !== expected) return false;
        if (op === "*=" && !val.toLowerCase().includes(expected.toLowerCase())) return false;
      }
    }
    return true;
  }
  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  cloneNode(deep = false) {
    const copy = new FakeElement(this.tagName, this.ownerDocument);
    copy._textContent = this._textContent;
    for (const [k, v] of this.attributes.entries()) copy.attributes.set(k, v);
    copy.classList._set = new Set(this.classList._set);
    if (deep) {
      for (const child of this.children) copy.append(child.cloneNode(true));
    }
    return copy;
  }
}

function createFakeDocument() {
  const doc = {
    title: "Gemini",
    visibilityState: "visible",
    hidden: false,
    _listeners: new Map(),
    createElement(tag) {
      return new FakeElement(tag, doc);
    },
    createElementNS(_ns, tag) {
      return new FakeElement(tag, doc);
    },
    addEventListener(type, fn) {
      if (!doc._listeners.has(type)) doc._listeners.set(type, new Set());
      doc._listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      doc._listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      const set = doc._listeners.get(event.type);
      if (set) {
        for (const fn of [...set]) fn(event);
      }
      return true;
    },
  };
  doc.documentElement = new FakeElement("html", doc);
  doc.head = new FakeElement("head", doc);
  doc.body = new FakeElement("body", doc);
  doc.documentElement.append(doc.head, doc.body);
  doc.querySelector = (sel) => doc.documentElement.querySelector(sel);
  doc.querySelectorAll = (sel) => doc.documentElement.querySelectorAll(sel);
  return doc;
}

function createControlledClock(startMs = 1_700_000_000_000) {
  let now = startMs;
  let nextId = 1;
  const timeouts = new Map();
  const intervals = new Map();

  class FakeDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(now);
      else super(...args);
    }
    static now() {
      return now;
    }
  }

  return {
    FakeDate,
    get now() {
      return now;
    },
    intervals,
    timeouts,
    setNow(ms) {
      now = ms;
    },
    advance(ms) {
      now += ms;
    },
    setTimeout(fn, delay = 0) {
      const id = nextId++;
      timeouts.set(id, { fn, runAt: now + Math.max(0, delay) });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
    setInterval(fn, delay = 0) {
      const id = nextId++;
      intervals.set(id, { fn, delay: Math.max(1, delay), nextAt: now + Math.max(1, delay) });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    runDueTimeouts() {
      for (const [id, item] of [...timeouts.entries()]) {
        if (item.runAt <= now) {
          timeouts.delete(id);
          item.fn();
        }
      }
    },
    tickIntervals() {
      for (const item of [...intervals.values()]) {
        item.fn();
      }
    },
  };
}

function createHarness({ initialResourceEntries = [], visible = false } = {}) {
  const clock = createControlledClock();
  const hostDoc = createFakeDocument();
  const guestDoc = createFakeDocument();
  let guestUrl = "https://gemini.google.com/app/chat1234";
  let switchState = { visible, docked: true, prewarmed: !visible, prewarmEnabled: true };
  const reloads = [];
  const loadURLs = [];
  const historyBackCalls = [];
  const sidebarConnStates = [];
  const sidebarSyncStates = [];
  let guestOnline = true;
  let hostOnline = true;
  const perfObservers = [];

  const guestListeners = new Map();
  const hostListeners = new Map();
  const addWinListener = (map) => (type, fn) => {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  };
  const removeWinListener = (map) => (type, fn) => {
    map.get(type)?.delete(fn);
  };
  const emitWinEvent = (map, type) => {
    const set = map.get(type);
    if (set) for (const fn of [...set]) fn({ type });
  };

  class FakeMutationObserver {
    constructor(cb) {
      this._cb = cb;
    }
    observe() {}
    disconnect() {}
  }

  class FakePerformanceObserver {
    constructor(cb) {
      this._cb = cb;
      this.disconnected = false;
      perfObservers.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
    emit(entries) {
      if (this.disconnected) return;
      this._cb({ getEntries: () => entries });
    }
  }

  const guestLocation = {
    get href() {
      return guestUrl;
    },
    get origin() {
      return new URL(guestUrl).origin;
    },
    get pathname() {
      return new URL(guestUrl).pathname;
    },
    assign(next) {
      guestUrl = next;
    },
    reload() {
      reloads.push("guest-location");
    },
  };

  const guestConsole = {
    warn(msg) {
      guestEl.dispatchEvent({ type: "console-message", message: String(msg) });
    },
    info(msg) {
      guestEl.dispatchEvent({ type: "console-message", message: String(msg) });
    },
  };

  const guestContext = {
    Date: clock.FakeDate,
    URL,
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    MouseEvent: class {
      constructor(type) {
        this.type = type;
      }
    },
    PointerEvent: class {
      constructor(type) {
        this.type = type;
      }
    },
    MutationObserver: FakeMutationObserver,
    PerformanceObserver: FakePerformanceObserver,
    document: guestDoc,
    location: guestLocation,
    history: {
      go() {},
      back() {
        historyBackCalls.push(clock.now);
      },
    },
    navigator: {
      get onLine() {
        return guestOnline;
      },
    },
    performance: {
      timeOrigin: clock.now - 10_000,
      now: () => 10_000,
      getEntriesByType: (type) => (type === "resource" ? [...initialResourceEntries] : []),
    },
    getComputedStyle: () => ({
      backgroundColor: "rgb(255, 255, 255)",
      color: "rgb(0, 0, 0)",
      overflowY: "auto",
      getPropertyValue: () => "",
    }),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    queueMicrotask,
    console: guestConsole,
    window: null,
    globalThis: null,
  };
  guestContext.window = {
    addEventListener: addWinListener(guestListeners),
    removeEventListener: removeWinListener(guestListeners),
    focus() {},
  };
  guestContext.globalThis = guestContext;
  vm.createContext(guestContext);

  const dialog = hostDoc.createElement("dialog");
  dialog.setAttribute("data-agpa-gemini", "");
  dialog.open = visible;
  const guestEl = hostDoc.createElement("div");
  guestEl.setAttribute("data-agpa-gemini-view", "");
  guestEl.getWebContentsId = () => 101;
  guestEl.getURL = () => guestUrl;
  guestEl.reload = () => {
    reloads.push(guestUrl);
  };
  guestEl.loadURL = (url) => {
    loadURLs.push(url);
    guestUrl = url;
    return Promise.resolve();
  };
  dialog.append(guestEl);
  hostDoc.body.append(dialog);

  const hostIntervals = [];
  const hostContext = {
    Date: clock.FakeDate,
    URL,
    crypto: { randomUUID: () => "test-uuid-1" },
    MutationObserver: FakeMutationObserver,
    document: hostDoc,
    navigator: {
      get onLine() {
        return hostOnline;
      },
    },
    getComputedStyle: () => ({
      backgroundColor: "rgb(255, 255, 255)",
      color: "rgb(15, 23, 42)",
      fontFamily: "system-ui",
      colorScheme: "light",
      getPropertyValue: () => "",
    }),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval(fn, ms) {
      hostIntervals.push(ms);
      return clock.setInterval(fn, ms);
    },
    clearInterval: clock.clearInterval,
    queueMicrotask,
    __AGPAI18n: {
      t: (k) => k,
      set: (el, key, _p, attr) => {
        if (attr) el.setAttribute(attr, key);
        else el.textContent = key;
      },
      subscribe: () => () => {},
    },
    __AGPA_EXTERNAL_URL__: (u) => u,
    __AGPA_INLINE_ICON__: "data:image/png;base64,AAAA",
    __AGPA_GEMINI_SIDEBAR_LIMIT__: -1,
    __AGPA_GEMINI_RESTYLE__: true,
    __AGPACreateShortcutRules: () => ({ matches: () => false }),
    __AGGeminiSwitch: {
      status: () => ({ ...switchState }),
      open: () => {
        switchState.visible = true;
        dialog.open = true;
      },
      markFirstLoadReady: () => {},
    },
    __AGGeminiSidebar: {
      setSnapshot: () => {},
      setSyncing: (active) => sidebarSyncStates.push(active),
      setConnectionState: (st) => sidebarConnStates.push(st),
    },
    electronNative: {
      executeJavaScriptInIsolatedWorld: async (_wcId, _world, code) =>
        vm.runInContext(code, guestContext),
    },
    window: null,
    globalThis: null,
  };
  hostContext.window = {
    addEventListener: addWinListener(hostListeners),
    removeEventListener: removeWinListener(hostListeners),
  };
  hostContext.globalThis = hostContext;
  vm.createContext(hostContext);

  vm.runInContext(INLINE_SOURCE, hostContext);

  return {
    clock,
    hostDoc,
    guestDoc,
    hostContext,
    guestContext,
    hostIntervals,
    reloads,
    loadURLs,
    historyBackCalls,
    sidebarConnStates,
    sidebarSyncStates,
    perfObservers,
    setVisible(v) {
      switchState.visible = v;
      switchState.prewarmed = !v;
      dialog.open = v;
      hostDoc.dispatchEvent({ type: "agpa:gemini-view-change" });
    },
    setGuestUrl(url) {
      guestUrl = url;
    },
    setOnline(online) {
      guestOnline = online;
      hostOnline = online;
      emitWinEvent(guestListeners, online ? "online" : "offline");
      emitWinEvent(hostListeners, online ? "online" : "offline");
    },
    emitResource(entry) {
      for (const obs of perfObservers) obs.emit([entry]);
    },
    async flush() {
      for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
    },
  };
}

test("gemini-inline removes timed blind refresh intervals and CHAT_STALE_MS", async () => {
  assert.equal(INLINE_SOURCE.includes("AUTO_REFRESH_INTERVAL_MS"), false);
  assert.equal(INLINE_SOURCE.includes("CHAT_STALE_MS"), false);

  const h = createHarness();
  await h.flush();

  assert.deepEqual(
    h.hostIntervals,
    [],
    "host side must not schedule any blind setInterval refresh timer",
  );
  await h.hostContext.__AGGeminiInline.destroy();
});

test("connection health monitor tracks Signaler/Agent/RPC traffic and keeps healthy sessions free of reloads", async () => {
  const h = createHarness({
    initialResourceEntries: [
      {
        name: "https://signaler-pa.clients6.google.com/punctual/multi-watch/channel?VER=8",
        responseEnd: 9500,
        responseStatus: 200,
      },
    ],
  });
  await h.flush();

  const initialHealth = await h.hostContext.__AGGeminiInline.getConnectionHealth();
  assert.equal(initialHealth.online, true);
  assert.equal(initialHealth.state, "connected");
  assert.equal(initialHealth.needsRecovery, false);
  assert.equal(initialHealth.channelSeen, true);

  // Even 10 minutes later (which previously triggered 5-min CHAT_STALE_MS reload),
  // if Signaler channel keeps rotating, switching views and chats must perform 0 reloads.
  h.clock.advance(250_000);
  h.emitResource({
    name: "https://signaler-pa.clients6.google.com/punctual/v1/refreshCreds",
    responseStatus: 200,
  });
  h.clock.advance(250_000);
  h.emitResource({
    name: "https://geminiweb-pa.clients6.google.com/v1/processSession?VER=8",
    responseStatus: 0,
  });
  h.clock.advance(100_000);
  h.emitResource({
    name: "https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=MaZiqc",
    responseStatus: 200,
  });

  // Failed HTTP 500 entries must not refresh liveness.
  const aliveBeforeError = (await h.hostContext.__AGGeminiInline.getConnectionHealth()).lastAliveAt;
  h.clock.advance(5_000);
  h.emitResource({
    name: "https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=MaZiqc",
    responseStatus: 500,
  });
  const aliveAfterError = (await h.hostContext.__AGGeminiInline.getConnectionHealth()).lastAliveAt;
  assert.equal(aliveAfterError, aliveBeforeError);

  h.setVisible(true);
  await h.flush();
  await h.hostContext.__AGGeminiInline.openConversation({
    id: "chat1234",
    href: "https://gemini.google.com/app/chat1234",
  });
  await h.flush();

  assert.equal(h.reloads.length, 0);
  assert.equal(h.loadURLs.length, 0);
  await h.hostContext.__AGGeminiInline.destroy();
});

test("channel silence past 7 minutes marks stale and recovers cleanly once safe", async () => {
  const h = createHarness({
    initialResourceEntries: [
      {
        name: "https://signaler-pa.clients6.google.com/punctual/multi-watch/channel?VER=8",
        responseEnd: 9500,
        responseStatus: 200,
      },
    ],
    visible: false,
  });
  await h.flush();

  // Advance 7 minutes + 5 seconds without any Signaler or RPC traffic
  h.clock.advance(425_000);
  const staleHealth = await h.hostContext.__AGGeminiInline.getConnectionHealth();
  assert.equal(staleHealth.state, "stale");
  assert.equal(staleHealth.needsRecovery, true);
  assert.equal(staleHealth.reason, "channel_stale");

  // Returning to Gemini view triggers exactly one targeted recovery reload
  h.setVisible(true);
  await h.flush();
  assert.equal(h.reloads.length, 1);

  await h.hostContext.__AGGeminiInline.destroy();
});

test("offline blocks reloads, online gives native reconnect grace, and new traffic auto-clears recovery", async () => {
  const h = createHarness({ visible: false });
  await h.flush();

  // Go offline
  h.setOnline(false);
  await h.flush();
  const offlineHealth = await h.hostContext.__AGGeminiInline.getConnectionHealth();
  assert.equal(offlineHealth.online, false);
  assert.equal(offlineHealth.state, "offline");
  assert.equal(offlineHealth.needsRecovery, false);

  // Manual force refresh while offline must not blow away the page into a Chromium error screen
  const offlineRes = await h.hostContext.__AGGeminiInline.refreshConversations({ force: true });
  assert.equal(offlineRes.reloaded, false);
  assert.equal(offlineRes.reason, "offline");
  assert.equal(h.reloads.length, 0);

  // Come back online -> recovering state
  h.setOnline(true);
  await h.flush();
  const recoveringHealth = await h.hostContext.__AGGeminiInline.getConnectionHealth();
  assert.equal(recoveringHealth.online, true);
  assert.equal(recoveringHealth.state, "recovering");
  assert.equal(recoveringHealth.needsRecovery, true);
  assert.equal(recoveringHealth.reason, "reconnected");

  // Within the 4s grace window, showing Gemini must NOT interrupt native reconnect
  h.clock.advance(1_500);
  h.setVisible(true);
  await h.flush();
  assert.equal(h.reloads.length, 0);

  // Native reconnect succeeds -> new Signaler channel activity clears needsRecovery automatically
  h.clock.advance(1_000);
  h.emitResource({
    name: "https://signaler-pa.clients6.google.com/punctual/multi-watch/channel?VER=8",
    responseStatus: 200,
  });
  await h.flush();

  const recoveredHealth = await h.hostContext.__AGGeminiInline.getConnectionHealth();
  assert.equal(recoveredHealth.state, "connected");
  assert.equal(recoveredHealth.needsRecovery, false);

  // Even after grace window passes, toggling view performs 0 reloads
  h.setVisible(false);
  h.clock.advance(6_000);
  h.setVisible(true);
  await h.flush();
  assert.equal(h.reloads.length, 0);

  await h.hostContext.__AGGeminiInline.destroy();
});

test("sleep wake jump triggers recovery after grace period only when safe to reload", async () => {
  const h = createHarness({ visible: false });
  await h.flush();

  // Simulate system sleep (clock jump of 120s > 90s threshold)
  h.clock.advance(120_000);
  h.clock.tickIntervals();
  await h.flush();

  const wakeHealth = await h.hostContext.__AGGeminiInline.getConnectionHealth();
  assert.equal(wakeHealth.state, "recovering");
  assert.equal(wakeHealth.needsRecovery, true);
  assert.equal(wakeHealth.reason, "wake");

  // Past 4s grace period, but user has unsent draft text -> MUST NOT reload
  const draftBox = h.guestDoc.createElement("textarea");
  draftBox.value = "unsent prompt draft";
  h.guestDoc.body.append(draftBox);

  h.clock.advance(5_000);
  h.setVisible(true);
  await h.flush();
  assert.equal(h.reloads.length, 0);

  // Clear draft and re-enter view -> safe to reload now
  draftBox.value = "";
  h.setVisible(false);
  await h.flush();
  h.setVisible(true);
  await h.flush();
  assert.equal(h.reloads.length, 1);

  await h.hostContext.__AGGeminiInline.destroy();
});

test("defensive hardening: applyRestyle CSS cache, lr26 mode-switcher guard, and prewarmAgent safety check", async () => {
  const h = createHarness({ visible: false });
  await h.flush();

  const restyleStyle = h.guestDoc.querySelector("#agpa-gemini-restyle");
  assert.ok(restyleStyle, "restyle style element should exist");
  const initialWrites = restyleStyle.textContentWrites;

  // Repeated reapply/inject with identical theme must not rewrite restyleStyle.textContent
  await h.hostContext.__AGGeminiInline.reapply();
  await h.hostContext.__AGGeminiInline.reapply();
  await h.flush();
  assert.equal(
    restyleStyle.textContentWrites,
    initialWrites,
    "applyRestyle should cache CSS and skip redundant textContent writes",
  );

  // lr26 layout: bard-mode-switcher inside .model-picker-container must not inject [data-agpa-mode-spacer]
  const composerButtons = h.guestDoc.createElement("div");
  composerButtons.className = "input-buttons-wrapper-bottom";
  const pickerWrap = h.guestDoc.createElement("div");
  pickerWrap.className = "model-picker-container";
  const modeSwitcher = h.guestDoc.createElement("bard-mode-switcher");
  pickerWrap.append(modeSwitcher);
  const sideMenu = h.guestDoc.createElement("chat-app-side-nav-menu-button");
  const headerSwitcher = h.guestDoc.createElement("bard-mode-switcher");
  sideMenu.append(headerSwitcher);
  h.guestDoc.body.append(composerButtons, pickerWrap, sideMenu);

  await h.hostContext.__AGGeminiInline.reapply();
  await h.flush();
  assert.equal(
    h.guestDoc.querySelector("[data-agpa-mode-spacer]"),
    null,
    "should not insert modeSpacer when lr26 model-picker-container already renders bard-mode-switcher",
  );

  // prewarmAgent return timer must abort history.back() if user starts typing
  h.setGuestUrl("https://gemini.google.com/app");
  const sideNav = h.guestDoc.createElement("bard-sidenav");
  const agentLink = h.guestDoc.createElement("a");
  agentLink.setAttribute("href", "/agent");
  agentLink.addEventListener("click", () => {
    h.setGuestUrl("https://gemini.google.com/agent");
  });
  sideNav.append(agentLink);
  h.guestDoc.body.append(sideNav);

  const started = await h.guestContext.__agpaInlineReturn.prewarmAgent({ immediate: true });
  assert.equal(started, true);
  assert.equal(h.guestContext.location.pathname, "/agent");

  // User starts typing before the 2200ms return timer fires
  const editor = h.guestDoc.createElement("textarea");
  editor.value = "typing right now";
  h.guestDoc.body.append(editor);

  h.clock.advance(3_000);
  h.clock.runDueTimeouts();
  assert.equal(
    h.historyBackCalls.length,
    0,
    "prewarmAgent return timer must never call history.back() when page is not safe to reload",
  );

  await h.hostContext.__AGGeminiInline.destroy();
});

test("gemini-sidebar shows subtle connection state on refresh button and blurs new chat button", () => {
  const doc = createFakeDocument();
  const nav = doc.createElement("nav");
  nav.setAttribute("role", "navigation");
  const scrollContainer = doc.createElement("div");
  scrollContainer.setAttribute("data-sidebar-scroll-container", "true");
  nav.append(scrollContainer);
  doc.body.append(nav);

  let newChatCalls = 0;
  const ctx = {
    Date,
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    document: doc,
    localStorage: {
      getItem: () => null,
      setItem() {},
      removeItem() {},
    },
    setTimeout,
    clearTimeout,
    queueMicrotask,
    __AGPAI18n: {
      t: (k) => k,
      set: (el, key, _p, attr) => {
        if (attr) el.setAttribute(attr, key);
        else el.textContent = key;
      },
      subscribe: () => () => {},
    },
    __AGPA_GEMINI_SIDEBAR_LIMIT__: -1,
    __AGGeminiInline: {
      newChat() {
        newChatCalls++;
      },
      status: () => ({ connectionState: "connected" }),
    },
    __AGGeminiSwitch: {
      status: () => ({ visible: false, prewarmEnabled: false }),
    },
    window: {
      innerHeight: 900,
      innerWidth: 1200,
      addEventListener() {},
      removeEventListener() {},
    },
    globalThis: null,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(SIDEBAR_SOURCE, ctx);

  const sidebar = ctx.__AGGeminiSidebar;
  assert.ok(sidebar);

  const refreshBtn = doc.querySelector("[data-agpa-gs-refresh]");
  const newChatBtn = doc.querySelector("[data-agpa-gs-new-chat]");
  assert.ok(refreshBtn);
  assert.ok(newChatBtn);

  // Connected: zero visual noise (no data-conn attribute)
  assert.equal(refreshBtn.getAttribute("data-conn"), null);
  assert.equal(refreshBtn.getAttribute("title"), "Refresh Gemini chats");
  assert.equal(sidebar.status().connectionState, "connected");

  // Offline: red indicator + offline tooltip
  sidebar.setConnectionState({ online: false, state: "offline" });
  assert.equal(refreshBtn.getAttribute("data-conn"), "offline");
  assert.equal(refreshBtn.getAttribute("title"), "Gemini offline — waiting to reconnect");
  assert.equal(sidebar.status().connectionState, "offline");

  // Stale / recovering: amber indicator + paused tooltip
  sidebar.setConnectionState({ online: true, state: "stale", needsRecovery: true });
  assert.equal(refreshBtn.getAttribute("data-conn"), "stale");
  assert.equal(
    refreshBtn.getAttribute("title"),
    "Gemini connection paused — click to refresh",
  );

  // Back to connected: clears indicator
  sidebar.setConnectionState("connected");
  assert.equal(refreshBtn.getAttribute("data-conn"), null);
  assert.equal(refreshBtn.getAttribute("title"), "Refresh Gemini chats");

  // Clicking '+' blurs the button before opening New Chat
  newChatBtn.click();
  assert.equal(newChatBtn.blurred, 1);
  assert.equal(newChatCalls, 1);

  sidebar.destroy();
});
