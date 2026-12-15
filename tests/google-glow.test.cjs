"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const glowSource = fs.readFileSync(
  path.join(__dirname, "../common/google-glow.js"),
  "utf8",
);

function createMockDom({ withSvg = true, withClearTimeout = true } = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  let observerCount = 0;

  function makeClassList() {
    const set = new Set();
    return {
      add: (...names) => names.forEach((n) => set.add(n)),
      remove: (...names) => names.forEach((n) => set.delete(n)),
      contains: (n) => set.has(n),
      toggle: (n, force) => {
        if (force === undefined) {
          if (set.has(n)) set.delete(n);
          else set.add(n);
        } else if (force) set.add(n);
        else set.delete(n);
      },
      toArray: () => [...set],
    };
  }

  function createElement(tag) {
    const attrs = new Map();
    const classList = makeClassList();
    const node = {
      tagName: String(tag).toUpperCase(),
      nodeType: 1,
      parentElement: null,
      children: [],
      style: {},
      classList,
      textContent: "",
      offsetWidth: 80,
      get id() {
        return attrs.get("id") || "";
      },
      set id(v) {
        attrs.set("id", String(v));
      },
      get isConnected() {
        return !!this.parentElement;
      },
      append(...nodes) {
        for (const n of nodes) {
          if (!n) continue;
          n.parentElement = this;
          this.children.push(n);
        }
      },
      remove() {
        if (this.parentElement) {
          const idx = this.parentElement.children.indexOf(this);
          if (idx >= 0) this.parentElement.children.splice(idx, 1);
          this.parentElement = null;
        }
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === "class") {
          for (const cls of String(v).split(/\s+/).filter(Boolean))
            classList.add(cls);
        }
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      matches(selector) {
        const parts = selector.split(",").map((s) => s.trim());
        return parts.some((part) => {
          if (part.startsWith(".")) return classList.contains(part.slice(1));
          return false;
        });
      },
      closest(selector) {
        let cur = this;
        while (cur) {
          if (cur.matches?.(selector)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      getBoundingClientRect() {
        return { left: 20, top: 10, width: 92, height: 28 };
      },
    };
    return node;
  }

  const head = createElement("head");
  const body = createElement("body");
  const root = createElement("html");
  root.append(head, body);

  function addListener(map, type, fn) {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  }
  function removeListener(map, type, fn) {
    map.get(type)?.delete(fn);
  }

  const document = {
    documentElement: root,
    head,
    body,
    hidden: false,
    createElement,
    addEventListener: (type, fn) => addListener(docListeners, type, fn),
    removeEventListener: (type, fn) => removeListener(docListeners, type, fn),
  };
  if (withSvg) {
    document.createElementNS = (_ns, tag) => createElement(tag);
  }

  const windowObj = {
    addEventListener: (type, fn) => addListener(winListeners, type, fn),
    removeEventListener: (type, fn) => removeListener(winListeners, type, fn),
  };

  const scheduledTimers = new Map();
  let timerSeq = 0;

  const context = {
    document,
    window: windowObj,
    performance: { now: () => 1000 },
    setTimeout: (fn, delay = 0) => {
      const id = ++timerSeq;
      scheduledTimers.set(id, { fn, delay });
      return id;
    },
    getComputedStyle: () => ({
      borderLeftWidth: "1px",
      borderTopWidth: "1px",
      borderRightWidth: "1px",
      borderBottomWidth: "1px",
      borderTopLeftRadius: "9999px",
    }),
    MutationObserver: class {
      constructor() {
        observerCount++;
      }
      observe() {}
      disconnect() {}
    },
  };
  if (withClearTimeout) {
    context.clearTimeout = (id) => {
      scheduledTimers.delete(id);
    };
  }
  context.globalThis = context;
  vm.createContext(context);

  function flushTimers(delayFilter = null) {
    for (const [id, entry] of [...scheduledTimers.entries()]) {
      if (delayFilter !== null && entry.delay !== delayFilter) continue;
      scheduledTimers.delete(id);
      entry.fn();
    }
  }

  function dispatchDoc(type, event) {
    for (const fn of [...(docListeners.get(type) || [])]) fn(event);
  }

  return {
    context,
    document,
    root,
    head,
    body,
    docListeners,
    winListeners,
    createElement,
    dispatchDoc,
    flushTimers,
    scheduledTimers,
    getObserverCount: () => observerCount,
  };
}

test("google-glow mounts Google 4-color + theme accent gradients with zero MutationObserver and honors scoped targets", () => {
  const env = createMockDom();
  vm.runInContext(glowSource, env.context);

  assert.equal(env.getObserverCount(), 0);
  assert.ok(env.context.__AGGoogleGlow);
  assert.equal(env.context.__AGGoogleGlow.status().static, false);

  const layer = env.body.children.find(
    (n) => n.id === "agpa-google-glow-layer",
  );
  assert.ok(layer);
  const defs = layer.children[0].children[0];
  const gradIds = defs.children.map((g) => g.getAttribute("id"));
  assert.deepEqual(gradIds, [
    "agpa-comet-grad-google",
    "agpa-comet-grad-accent",
  ]);
  const googleStops = defs.children[0].children.map((s) =>
    s.getAttribute("stop-color"),
  );
  assert.deepEqual(googleStops, ["#4285F4", "#34A853", "#FBBC05", "#EA4335"]);
  const accentStopClasses = defs.children[1].children.map((s) =>
    s.getAttribute("class"),
  );
  assert.deepEqual(accentStopClasses, [
    "agpa-comet-stop-accent-start",
    "agpa-comet-stop-accent-mid",
    "agpa-comet-stop-accent-end",
  ]);
  const styleNode = env.head.children.find(
    (n) => n.id === "agpa-google-glow-styles",
  );
  assert.match(styleNode.textContent, /--agpa-comet-accent:\s*var\(--primary/);

  // Hovering .agpa-app-switch waits 300ms before activating; leaving early cancels cleanly
  const geminiBtn = env.createElement("button");
  geminiBtn.setAttribute("class", "agpa-app-switch");
  env.body.append(geminiBtn);
  env.dispatchDoc("pointerover", { target: geminiBtn, relatedTarget: null });
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);
  env.dispatchDoc("pointerout", { target: geminiBtn, relatedTarget: null });
  env.flushTimers(300);
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);

  // Sustained hover >= 300ms activates google palette; pointerdown triggers click pulse
  env.dispatchDoc("pointerover", { target: geminiBtn, relatedTarget: null });
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);
  env.flushTimers(300);
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 1);
  const geminiSvg = layer.children.find(
    (n) => n.getAttribute("data-agpa-comet-palette") === "google",
  );
  assert.ok(geminiSvg);
  assert.equal(geminiSvg.classList.contains("is-active"), true);
  assert.equal(geminiSvg.classList.contains("is-running"), true);
  env.dispatchDoc("pointerdown", { target: geminiBtn });
  assert.equal(geminiBtn.classList.contains("agpa-glow-pulsing"), true);

  // Clicking .agpa-app-switch resizes Gemini -> Antigravity and reloads SVG geometry to match
  geminiBtn.getBoundingClientRect = () => ({
    left: 6,
    top: 10,
    width: 118,
    height: 28,
  });
  env.dispatchDoc("click", { target: geminiBtn });
  assert.equal(geminiSvg.style.width, "118px");
  assert.equal(geminiSvg.style.left, "6px");
  assert.equal(geminiSvg.getAttribute("viewBox"), "0 0 118 28");
  assert.equal(geminiSvg.classList.contains("is-running"), true);
  assert.equal(geminiSvg.classList.contains("is-active"), true);

  // Hovering .agpa-teamwork-badge activates theme accent palette after 300ms (no click pulse)
  const teamBadge = env.createElement("button");
  teamBadge.setAttribute("class", "agpa-teamwork-badge");
  env.body.append(teamBadge);
  env.dispatchDoc("pointerover", { target: teamBadge, relatedTarget: null });
  env.flushTimers(300);
  const accentSvg = layer.children.find(
    (n) => n.getAttribute("data-agpa-comet-palette") === "accent",
  );
  assert.ok(accentSvg);
  env.dispatchDoc("pointerdown", { target: teamBadge });
  assert.equal(teamBadge.classList.contains("agpa-glow-pulsing"), false);

  // Hovering .agpa-bg-task-badge also activates theme accent palette after 300ms
  const bgBadge = env.createElement("button");
  bgBadge.setAttribute("class", "agpa-bg-task-badge");
  env.body.append(bgBadge);
  env.dispatchDoc("pointerover", { target: bgBadge, relatedTarget: null });
  env.flushTimers(300);
  const accentSvgs = layer.children.filter(
    (n) => n.getAttribute("data-agpa-comet-palette") === "accent",
  );
  assert.equal(accentSvgs.length, 2);

  // Hovering .agpa-swarm-trigger activates google palette after 300ms
  const swarmBtn = env.createElement("button");
  swarmBtn.setAttribute("class", "agpa-swarm-trigger");
  env.body.append(swarmBtn);
  env.dispatchDoc("pointerover", { target: swarmBtn, relatedTarget: null });
  env.flushTimers(300);
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 4);

  // Out-of-scope targets must NOT trigger glow
  for (const cls of [
    "surface-composer",
    "agpa-effort-track",
    "agpa-context-compact-btn",
  ]) {
    const ignored = env.createElement("div");
    ignored.setAttribute("class", cls);
    env.body.append(ignored);
    env.dispatchDoc("pointerover", { target: ignored, relatedTarget: null });
  }
  env.flushTimers(300);
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 4);

  // Battery power save switches to single-lap mode (data-agpa-glow-power-save) without hiding hover glow;
  // document.hidden / reduced-motion sets data-agpa-glow-static and clears active overlays.
  env.context.__AGGoogleGlow.setPowerState({ onBattery: true });
  assert.equal(env.root.getAttribute("data-agpa-glow-power-save"), "true");
  assert.equal(env.root.getAttribute("data-agpa-glow-static"), null);
  assert.equal(env.context.__AGGoogleGlow.status().powerSave, true);
  env.context.__AGGoogleGlow.setPowerState({ onBattery: false });
  assert.equal(env.root.getAttribute("data-agpa-glow-power-save"), null);

  env.document.hidden = true;
  env.dispatchDoc("visibilitychange", {});
  assert.equal(env.root.getAttribute("data-agpa-glow-static"), "true");
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);
  env.document.hidden = false;
  env.dispatchDoc("visibilitychange", {});
  assert.equal(env.root.getAttribute("data-agpa-glow-static"), null);

  // destroy() removes layer, style, listeners, attribute, and global handle
  env.context.__AGGoogleGlow.destroy();
  assert.equal(env.context.__AGGoogleGlow, undefined);
  assert.equal(
    env.body.children.some((n) => n.id === "agpa-google-glow-layer"),
    false,
  );
  assert.equal(
    env.head.children.some((n) => n.id === "agpa-google-glow-styles"),
    false,
  );
  for (const set of env.docListeners.values()) assert.equal(set.size, 0);
  for (const set of env.winListeners.values()) assert.equal(set.size, 0);
});

test("google-glow setPersistentGlow cruises continuously on AC and plays only the first lap on battery", () => {
  const env = createMockDom();
  vm.runInContext(glowSource, env.context);

  const layer = env.body.children.find(
    (n) => n.id === "agpa-google-glow-layer",
  );
  const bgBadge = env.createElement("button");
  bgBadge.setAttribute("class", "agpa-bg-task-badge");
  bgBadge.setAttribute("data-active", "true");
  env.body.append(bgBadge);

  // AC power: activates immediately in accent palette with no auto-fade timer
  env.context.__AGGoogleGlow.setPersistentGlow(bgBadge, true, "accent");
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 1);
  assert.equal(env.context.__AGGoogleGlow.status().persistentCount, 1);
  assert.equal(env.scheduledTimers.size, 0);
  const svg = layer.children.find(
    (n) => n.getAttribute("data-agpa-comet-palette") === "accent",
  );
  assert.ok(svg);
  assert.equal(svg.classList.contains("is-running"), true);
  assert.equal(svg.classList.contains("is-active"), true);

  // Hovering and leaving on AC keeps persistent glow alive
  env.dispatchDoc("pointerover", { target: bgBadge, relatedTarget: null });
  env.flushTimers(300);
  env.dispatchDoc("pointerout", { target: bgBadge, relatedTarget: null });
  env.flushTimers();
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 1);

  // Switching to battery fades out and destroys active persistent glow after burst
  env.context.__AGGoogleGlow.setPowerState({ onBattery: true });
  assert.equal(env.root.getAttribute("data-agpa-glow-power-save"), "true");
  env.flushTimers(); // burst wait -> removes is-active
  env.flushTimers(); // FADE_MS -> removes SVG
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);

  // Re-calling setPersistentGlow(true) while still on battery does NOT re-trigger
  env.context.__AGGoogleGlow.setPersistentGlow(bgBadge, true, "accent");
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);

  // Switching back to AC resumes continuous persistent glow automatically
  env.context.__AGGoogleGlow.setPowerState({ onBattery: false });
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 1);
  assert.equal(env.scheduledTimers.size, 0);

  // Disabling persistent glow fades out and clears entry
  env.context.__AGGoogleGlow.setPersistentGlow(bgBadge, false);
  assert.equal(env.context.__AGGoogleGlow.status().persistentCount, 0);
  env.flushTimers();
  env.flushTimers();
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);

  // Fresh activation while on battery plays ONLY the first lap (1050ms) then removes SVG
  env.context.__AGGoogleGlow.setPowerState({ onBattery: true });
  env.context.__AGGoogleGlow.setPersistentGlow(bgBadge, true, "accent");
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 1);
  assert.equal(env.scheduledTimers.size, 1);
  const [firstTimer] = [...env.scheduledTimers.values()];
  assert.equal(firstTimer.delay, 1050);
  env.flushTimers(); // removes is-active
  env.flushTimers(); // removes SVG
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);

  // Subsequent polling updates while on battery still do NOT re-trigger
  env.context.__AGGoogleGlow.setPersistentGlow(bgBadge, true, "accent");
  assert.equal(env.context.__AGGoogleGlow.status().activeCount, 0);

  env.context.__AGGoogleGlow.destroy();
});

test("google-glow safely degrades in minimal mock DOM without createElementNS or clearTimeout", () => {
  const env = createMockDom({ withSvg: false, withClearTimeout: false });
  assert.doesNotThrow(() => vm.runInContext(glowSource, env.context));
  const btn = env.createElement("button");
  btn.setAttribute("class", "agpa-app-switch");
  env.body.append(btn);
  assert.doesNotThrow(() => {
    env.dispatchDoc("pointerover", { target: btn, relatedTarget: null });
    env.dispatchDoc("pointerout", { target: btn, relatedTarget: null });
    env.context.__AGGoogleGlow.destroy();
  });
});

test("gemini-switch.css and flow-image.js preserve transparent Gemini pill, WCV cutout exception, and Flow ribbon", () => {
  const switchCss = fs.readFileSync(
    path.join(__dirname, "../common/gemini-switch.css"),
    "utf8",
  );
  assert.match(switchCss, /\.agpa-app-switch\s*\{[^}]*background:transparent/);
  assert.match(switchCss, /:not\(#agpa-google-glow-layer\)/);
  assert.match(
    switchCss,
    /\.agpa-gemini-first-load-spinner\s*\{[^}]*conic-gradient\(/,
  );

  const flowJs = fs.readFileSync(
    path.join(__dirname, "../common/flow-image.js"),
    "utf8",
  );
  assert.match(
    flowJs,
    /\.agpa-flow-banner\{[^}]*position:relative;overflow:hidden/,
  );
  assert.match(flowJs, /\.agpa-flow-banner:not\(\[data-tone="warn"\]\)::after/);
  assert.match(flowJs, /agpa-flow-ribbon/);
});
