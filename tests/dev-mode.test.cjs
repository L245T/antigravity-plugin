"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const vm = require("node:vm");

const {
  validate,
  STABLE_PET_STYLES,
  DEV_PET_STYLES,
  isDevPetStyle,
} = require("../common/app-preferences.cjs");
const macosDesktop = require("../macos/desktop.cjs");
const {
  buildCliArgs,
  createPetBridge,
} = require("../common/pet-bridge.cjs");
const themePack = require("../common/theme-pack.cjs");

test("devMode defaults to false, clamps experimental pets when off, and reverts cleanly on toggle off", async () => {
  // Default validate clamps experimental pets to prism when devMode is false
  const clamped = validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    desktopPet: { enabled: true, pet: "gemini_chan", powerMode: "auto" },
  });
  assert.equal(clamped.devMode, false);
  assert.equal(clamped.devModeUnlocked, false);
  assert.equal(clamped.desktopPet.pet, "prism");

  // When devMode is true, experimental pets are allowed and devModeUnlocked is automatically true
  const enabled = validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    devMode: true,
    desktopPet: { enabled: true, pet: "neko_chan", powerMode: "auto" },
  });
  assert.equal(enabled.devMode, true);
  assert.equal(enabled.devModeUnlocked, true);
  assert.equal(enabled.desktopPet.pet, "neko_chan");

  for (const s of STABLE_PET_STYLES) assert.equal(isDevPetStyle(s), false);
  for (const d of DEV_PET_STYLES) assert.equal(isDevPetStyle(d), true);

  // macOS desktop controller persistence + revert on setDevMode(false) while keeping devModeUnlocked=true
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-devmode-"));
  try {
    const controller = macosDesktop.createController({
      paths: { configDir: tmpDir, installDir: tmpDir },
      home: tmpDir,
      autostartHandler: async () => ({ enabled: false }),
      runProgram: async () => ({ stdout: "", stderr: "" }),
    });
    await controller.setDevModeUnlocked(true);
    assert.equal(controller.getState().devModeUnlocked, true);
    assert.equal(controller.getState().devMode, false);

    await controller.setDevMode(true);
    await controller.setDesktopPet({ pet: "shiba_chan" });
    assert.equal(controller.getState().desktopPet.pet, "shiba_chan");

    // Turning Dev Mode off keeps devModeUnlocked=true and reverts pet to prism
    const afterOff = await controller.setDevMode(false);
    assert.equal(afterOff.devMode, false);
    assert.equal(afterOff.devModeUnlocked, true);
    assert.equal(afterOff.desktopPet.pet, "prism");
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("pet-bridge enforces devMode via CLI flag, set_dev_mode IPC, and pet_changed guard", async () => {
  assert.deepEqual(
    buildCliArgs({ platform: "darwin", pet: "gemini_chan", devMode: false }),
    ["--pet", "prism"],
  );
  assert.deepEqual(
    buildCliArgs({ platform: "darwin", pet: "gemini_chan", devMode: true }),
    ["--pet", "gemini_chan", "--dev-mode"],
  );
  assert.deepEqual(
    buildCliArgs({ platform: "linux", pet: "neko_chan", devMode: true }),
    ["--dev-mode"],
  );

  const writes = [];
  const petChangedEvents = [];
  let spawnedArgs = [];
  let fakeProc = null;

  const bridge = createPetBridge({
    platform: "darwin",
    spawnImpl: (_bin, args) => {
      spawnedArgs = args;
      const proc = new EventEmitter();
      proc.exitCode = null;
      proc.killed = false;
      proc.pid = 4242;
      proc.stdout = new EventEmitter();
      proc.stdout.setEncoding = () => {};
      proc.stderr = new EventEmitter();
      proc.stderr.setEncoding = () => {};
      proc.stdin = new EventEmitter();
      proc.stdin.write = (line) => {
        writes.push(JSON.parse(line.trim()));
        return true;
      };
      proc.stdin.end = () => {
        if (proc.exitCode === null) {
          proc.exitCode = 0;
          proc.emit("exit", 0, null);
        }
      };
      proc.kill = () => {
        proc.killed = true;
        proc.exitCode = 0;
        proc.emit("exit", 0, null);
      };
      fakeProc = proc;
      return proc;
    },
    onPetChanged: (ev) => petChangedEvents.push(ev),
  });

  await bridge.start({
    binaryPath: "/fake/pet",
    pet: "gemini_chan",
    devMode: false,
  });
  assert.deepEqual(spawnedArgs, ["--pet", "prism"]);
  assert.equal(bridge.status().pet, "prism");
  assert.equal(bridge.status().devMode, false);
  assert.deepEqual(writes[0], { cmd: "set_dev_mode", enabled: false });
  assert.deepEqual(writes[1], { cmd: "set_pet", pet: "prism" });

  // Stale binary emitting pet_changed for a dev pet while devMode=false must be blocked & corrected
  writes.length = 0;
  fakeProc.stdout.emit(
    "data",
    JSON.stringify({ event: "pet_changed", pet: "neko_chan" }) + "\n",
  );
  assert.equal(petChangedEvents.length, 0);
  assert.equal(bridge.status().pet, "prism");
  assert.deepEqual(writes, [
    { cmd: "set_dev_mode", enabled: false },
    { cmd: "set_pet", pet: "prism" },
  ]);

  // Enabling Dev Mode unlocks dev pets, disabling reverts back to prism
  writes.length = 0;
  bridge.setDevMode(true);
  bridge.setPet("ghost_chan");
  assert.equal(bridge.status().devMode, true);
  assert.equal(bridge.status().pet, "ghost_chan");
  assert.deepEqual(writes, [
    { cmd: "set_dev_mode", enabled: true },
    { cmd: "set_pet", pet: "ghost_chan" },
  ]);

  writes.length = 0;
  bridge.setDevMode(false);
  assert.equal(bridge.status().devMode, false);
  assert.equal(bridge.status().pet, "prism");
  assert.deepEqual(writes, [
    { cmd: "set_dev_mode", enabled: false },
    { cmd: "set_pet", pet: "prism" },
  ]);

  await bridge.stop();
});

test("plugin-update-settings unlocks Dev Mode row after 8 rapid taps on version area and persists toggle", async () => {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "common", "plugin-update-settings.js"),
    "utf8",
  );

  let now = 1_700_000_000_000;
  class FakeDate extends Date {
    constructor(...args) {
      if (!args.length) super(now);
      else super(...args);
    }
    static now() {
      return now;
    }
  }

  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.children = [];
      this.parentElement = null;
      this.hidden = false;
      this.checked = false;
      this.disabled = false;
      this.textContent = "";
      this.listeners = new Map();
      this.classList = {
        _s: new Set(),
        toggle(k, f) {
          if (f) this._s.add(k);
          else this._s.delete(k);
        },
        contains(k) {
          return this._s.has(k);
        },
      };
    }
    get isConnected() {
      return true;
    }
    get lastElementChild() {
      return this.children[this.children.length - 1] || null;
    }
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const i = this.parentElement.children.indexOf(this);
      return i >= 0 ? this.parentElement.children[i + 1] || null : null;
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }
    hasAttribute(k) {
      return this.attrs.has(k);
    }
    removeAttribute(k) {
      this.attrs.delete(k);
    }
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        n.parentElement = this;
        this.children.push(n);
      }
    }
    prepend(n) {
      n.parentElement = this;
      this.children.unshift(n);
    }
    after(n) {
      if (!this.parentElement) return;
      const i = this.parentElement.children.indexOf(this);
      n.parentElement = this.parentElement;
      this.parentElement.children.splice(i + 1, 0, n);
    }
    remove() {}
    close() {}
    getClientRects() {
      return [];
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this.listeners.get(type)?.delete(fn);
    }
    dispatch(type) {
      for (const fn of this.listeners.get(type) || []) fn({ target: this });
    }
    querySelectorAll(sel) {
      const out = [];
      const attrMatch = sel.match(/^\[([^\]]+)\]$/);
      const classMatch = sel.match(/^\.([a-zA-Z0-9_-]+)$/);
      const tagMatch = sel.match(/^[a-zA-Z0-9]+$/);
      const walk = (node) => {
        for (const c of node.children) {
          let hit = false;
          if (attrMatch) hit = c.hasAttribute(attrMatch[1]);
          else if (classMatch) hit = (c.getAttribute("class") || "").split(/\s+/).includes(classMatch[1]);
          else if (tagMatch) hit = c.tagName === tagMatch[0].toUpperCase();
          if (hit) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  }

  const head = new El("head");
  const body = new El("body");
  const pluginPage = new El("div");
  const pageTitle = new El("h2");
  pageTitle.setAttribute("class", "agpa-settings-page-title");
  pluginPage.append(pageTitle);
  body.append(pluginPage);

  const requests = [];
  const serverState = {
    current: "2.0.0",
    automatic: true,
    pluginEnabled: true,
    devMode: false,
    devModeUnlocked: false,
  };

  let timers = [];
  const ctx = {
    Date: FakeDate,
    crypto: { randomUUID: () => `req-${requests.length + 1}` },
    Intl,
    MutationObserver: class {
      observe() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
    document: {
      head,
      body,
      hidden: false,
      createElement: (t) => new El(t),
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      addEventListener() {},
      removeEventListener() {},
    },
    window: { addEventListener() {}, removeEventListener() {} },
    navigator: { platform: "MacIntel" },
    setTimeout: (fn) => {
      const id = timers.length + 1;
      timers.push({ id, fn });
      return id;
    },
    clearTimeout: (id) => {
      timers = timers.filter((t) => t.id !== id);
    },
    setInterval: () => 1,
    clearInterval: () => {},
    queueMicrotask,
    __AGPAI18n: {
      language: "en",
      set(el, key, params = {}) {
        if (!el) return;
        let text = String(key || "");
        for (const [k, v] of Object.entries(params)) {
          if (!text.includes(`{${k}}`)) continue;
          text = text.replace(`{${k}}`, typeof v === "function" ? v() : String(v));
        }
        el.textContent = text;
      },
      subscribe: () => () => {},
    },
    __AGSettingsNavigation: {
      getPage: (id) => (id === "plugin" ? pluginPage : null),
    },
    __agpaPluginUpdate(raw) {
      const msg = JSON.parse(raw);
      requests.push(msg);
      if (msg.action === "unlockDevMode") {
        serverState.devModeUnlocked = true;
      } else if (msg.action === "devMode") {
        serverState.devMode = msg.value;
        if (msg.value) serverState.devModeUnlocked = true;
      }
      queueMicrotask(() => {
        ctx.__AGPluginUpdates.onResult(msg.requestId, true, { ...serverState });
      });
    },
    globalThis: null,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(source, ctx);

  for (let i = 0; i < 4; i++) await Promise.resolve();

  const trigger = pluginPage.querySelector("[data-pu-version-trigger]");
  const devRow = pluginPage.querySelector("[data-pu-dev-row]");
  const devInput = pluginPage.querySelector("[data-pu-dev-mode]");
  const devHint = pluginPage.querySelector("[data-pu-dev-hint]");
  assert.ok(trigger && devRow && devInput && devHint);
  assert.equal(devRow.hidden, true);

  // Tap 7 times -> still hidden, shows countdown hint
  for (let i = 0; i < 7; i++) {
    now += 150;
    trigger.dispatch("click");
  }
  assert.equal(devRow.hidden, true);
  assert.equal(devHint.textContent, "Tap 1 more times to unlock Dev Mode");

  // 8th tap -> unlocks and reveals Dev Mode row (still off by default)
  now += 150;
  trigger.dispatch("click");
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(devRow.hidden, false);
  assert.equal(devInput.checked, false);
  assert.equal(devHint.textContent, "");
  assert.ok(requests.some((r) => r.action === "unlockDevMode"));

  // Toggle Dev Mode on -> then off -> row remains visible because unlocked is persisted
  devInput.checked = true;
  devInput.dispatch("change");
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(serverState.devMode, true);
  assert.equal(devRow.hidden, false);

  devInput.checked = false;
  devInput.dispatch("change");
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(serverState.devMode, false);
  assert.equal(serverState.devModeUnlocked, true);
  assert.equal(devRow.hidden, false);

  ctx.__AGPluginUpdates.destroy();
});

test("theme-pack removal when Dev Mode turns off cleans managed themes cleanly", async () => {
  const tmpPlugins = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-dev-themes-"));
  try {
    const installed = await themePack.syncThemePack({
      pluginsDir: tmpPlugins,
      enabled: true,
    });
    assert.equal(installed.installed, true);
    assert.equal(installed.themeCount, 30);

    const removed = await themePack.syncThemePack({
      pluginsDir: tmpPlugins,
      enabled: false,
    });
    assert.equal(removed.installed, false);
    assert.ok(removed.removed >= 30);
  } finally {
    await fsp.rm(tmpPlugins, { recursive: true, force: true });
  }
});
