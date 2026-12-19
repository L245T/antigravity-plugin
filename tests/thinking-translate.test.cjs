"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const translateService = require("../common/translate-service.cjs");
const prefs = require("../common/app-preferences.cjs");

const nativeI18nSource = fs.readFileSync(
  path.join(__dirname, "../common/native-i18n.js"),
  "utf8",
);

test("translate-service splits chunks, parses Google responses, caches results, and parses OS proxy configs", async () => {
  translateService.clearCache();

  assert.equal(translateService.normalizeTargetLang("zh"), "zh-CN");
  assert.equal(translateService.normalizeTargetLang("zh-TW"), "zh-TW");
  assert.equal(translateService.normalizeTargetLang("invalid-lang"), null);

  const chunks = translateService.splitTextIntoChunks(
    `${"Sentence one. ".repeat(60)}\n\n${"Paragraph two. ".repeat(60)}`,
    500,
  );
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.length <= 500));

  assert.equal(
    translateService.parseGoogleTranslateResponse([
      [
        ["第一段。", "First paragraph.", null, null, 10],
        ["\n\n第二段。", "\n\nSecond paragraph.", null, null, 10],
      ],
      null,
      "en",
    ]),
    "第一段。\n\n第二段。",
  );

  assert.equal(
    translateService.parseMacScutilProxy(
      "<dictionary> {\n  HTTPSEnable : 1\n  HTTPSProxy : 127.0.0.1\n  HTTPSPort : 7890\n}",
    ),
    "http://127.0.0.1:7890",
  );
  assert.equal(
    translateService.parseMacScutilProxy(
      "<dictionary> {\n  SOCKSEnable : 1\n  SOCKSProxy : 127.0.0.1\n  SOCKSPort : 7891\n}",
    ),
    "socks5h://127.0.0.1:7891",
  );
  assert.equal(
    translateService.parseWindowsProxy(
      "    ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    127.0.0.1:7890\n",
    ),
    "http://127.0.0.1:7890",
  );
  assert.equal(
    translateService.parseWindowsProxy(
      "    ProxyEnable    REG_DWORD    0x0\n    ProxyServer    REG_SZ    127.0.0.1:7890\n",
    ),
    null,
  );

  let calls = 0;
  const fakeFetcher = async (url) => {
    calls++;
    const u = new URL(url);
    assert.equal(u.hostname, "translate.googleapis.com");
    assert.equal(u.searchParams.get("tl"), "zh-CN");
    return {
      ok: true,
      async json() {
        return [[["这是一段中文译文。", u.searchParams.get("q")]]];
      },
    };
  };

  const first = await translateService.translateText(
    "The 9-page document represents the initial submitted material.",
    "zh",
    { fetcher: fakeFetcher },
  );
  assert.equal(first.text, "这是一段中文译文。");
  assert.equal(first.cached, false);
  assert.equal(calls, 1);

  const second = await translateService.translateText(
    "The 9-page document represents the initial submitted material.",
    "zh-CN",
    { fetcher: fakeFetcher },
  );
  assert.equal(second.text, "这是一段中文译文。");
  assert.equal(second.cached, true);
  assert.equal(calls, 1);

  // Paragraph-level caching: appending a new paragraph reuses cached earlier paragraphs
  const multi = await translateService.translateText(
    "The 9-page document represents the initial submitted material.\n\nA brand new second paragraph arrives here.",
    "zh-CN",
    { fetcher: fakeFetcher },
  );
  assert.equal(multi.cached, false);
  assert.equal(calls, 2);
  assert.equal(multi.text, "这是一段中文译文。\n\n这是一段中文译文。");

  const multiCached = await translateService.translateText(
    "The 9-page document represents the initial submitted material.\n\nA brand new second paragraph arrives here.",
    "zh-CN",
    { fetcher: fakeFetcher },
  );
  assert.equal(multiCached.cached, true);
  assert.equal(calls, 2);

  await assert.rejects(() =>
    translateService.translateText("Hello world", "unsupported"),
  );
  await assert.rejects(() =>
    translateService.translateText("a".repeat(13000), "zh"),
  );
});

test("app-preferences validates autoTranslateThinking with false default", () => {
  const def = prefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  });
  assert.equal(def.autoTranslateThinking, false);

  const on = prefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    autoTranslateThinking: true,
  });
  assert.equal(on.autoTranslateThinking, true);

  assert.throws(() =>
    prefs.validate({
      version: 2,
      taskbarIcon: "antigravity",
      startupView: "antigravity",
      autoTranslateThinking: "yes",
    }),
  );
});

function createMiniElement(tag, { attrs = {}, text = "", className = "" } = {}) {
  const attrMap = new Map(Object.entries(attrs));
  const listeners = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    nodeType: 1,
    id: "",
    type: "",
    disabled: false,
    className,
    children: [],
    parentElement: null,
    isConnected: true,
    _text: text,
    get childNodes() {
      return this.children;
    },
    get firstChild() {
      return this.children[0] || null;
    },
    get textContent() {
      if (this.children.length > 0 && !this._text) {
        return this.children.map((c) => c.textContent).join("");
      }
      return this._text;
    },
    set textContent(v) {
      this._text = String(v);
      this.children = [];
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
    append(...nodes) {
      for (const n of nodes) {
        n.parentElement = this;
        n.isConnected = true;
        this.children.push(n);
      }
    },
    remove() {
      this.isConnected = false;
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
      }
    },
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      for (const fn of listeners.get("click") || []) {
        fn({
          preventDefault() {},
          stopPropagation() {},
        });
      }
    },
    matches(sel) {
      return sel
        .split(",")
        .map((s) => s.trim())
        .some((part) => {
          const clean = part.replace(/^:scope\s*>\s*/, "");
          if (/^[a-z0-9]+$/i.test(clean)) {
            return this.tagName.toLowerCase() === clean.toLowerCase();
          }
          const m = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(clean);
          if (!m) return false;
          return m[2] === undefined
            ? this.hasAttribute(m[1])
            : this.getAttribute(m[1]) === m[2];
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
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const out = [];
      const directOnly = sel.trim().startsWith(":scope >");
      const visit = (node, depth) => {
        for (const ch of node.children) {
          if (ch.matches(sel)) out.push(ch);
          if (!directOnly || depth === 0) visit(ch, depth + 1);
        }
      };
      visit(this, 0);
      return out;
    },
  };
  return el;
}

test("native-i18n mounts translate button on English thinking blocks, caches toggle, falls back to daemon, and supports auto-translate", async () => {
  let currentLang = "zh";
  const subscribers = new Set();
  const head = createMiniElement("head");
  const body = createMiniElement("body");

  const wrapEn = createMiniElement("div", { className: "relative" });
  const triggerEn = createMiniElement("button", {
    attrs: {
      "data-testid": "thinking-collapsible-trigger",
      "aria-expanded": "true",
    },
    text: "思考6秒",
  });
  const scrollBox = createMiniElement("div");
  const contentEn = createMiniElement("div", {
    attrs: { "data-testid": "thinking-collapsible-content" },
  });
  const p1 = createMiniElement("p", {
    text: "The 9-page document represents the initial submitted material.",
  });
  const p2 = createMiniElement("p", {
    text: "Rendering every page allows a thorough visual audit.",
  });
  contentEn.append(p1, p2);
  scrollBox.append(contentEn);
  wrapEn.append(triggerEn, scrollBox);

  // Chinese thinking block should NOT get a translate button
  const wrapZh = createMiniElement("div", { className: "relative" });
  const triggerZh = createMiniElement("button", {
    attrs: {
      "data-testid": "thinking-collapsible-trigger",
      "aria-expanded": "true",
    },
    text: "思考3秒",
  });
  const contentZh = createMiniElement("div", {
    attrs: { "data-testid": "thinking-collapsible-content" },
  });
  contentZh.append(
    createMiniElement("p", {
      text: "这段思考过程本身已经是简体中文，不需要出现翻译按钮。",
    }),
  );
  wrapZh.append(triggerZh, contentZh);

  body.append(wrapEn, wrapZh);

  const directFetchQueries = [];
  let failDirect = false;
  const daemonQueries = [];

  const mockZhMap = new Map([
    [
      "The 9-page document represents the initial submitted material.",
      "这份9页文档代表初始提交材料。",
    ],
    [
      "Rendering every page allows a thorough visual audit.",
      "渲染每一页有助于全面视觉审查。",
    ],
    [
      "Inspecting each page directly will expose specific design flaws.",
      "直接检查每一页可以发现具体设计缺陷。",
    ],
    [
      "Let us verify every diagram before rebuilding slides.",
      "重建幻灯片前先核对每张示意图。",
    ],
    [
      "Checking layout alignment across all slides for consistency.",
      "正在检查所有页面的排版对齐一致性。",
    ],
    [
      "First streaming paragraph finished completely.",
      "第一段流式思考已经完整输出。",
    ],
    [
      "Second streaming paragraph also finished here.",
      "第二段流式思考也已输出完毕。",
    ],
    [
      "Third final paragraph wraps up the reasoning.",
      "第三段最终总结完成了推理过程。",
    ],
  ]);

  const context = {
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    NodeFilter: { SHOW_TEXT: 4 },
    __AGPA_NATIVE_TRANSLATIONS__: { zh: {}, "zh-TW": {} },
    __AGPA_AUTO_TRANSLATE_THINKING__: false,
    __AGPAI18n: {
      get language() {
        return currentLang;
      },
      subscribe(fn) {
        subscribers.add(fn);
        return () => subscribers.delete(fn);
      },
    },
    fetch: async (url) => {
      const q = new URL(url).searchParams.get("q");
      directFetchQueries.push(q);
      if (failDirect) throw Error("blocked by CSP");
      return {
        ok: true,
        async json() {
          return [[[mockZhMap.get(q) || `译:${q}`, q]]];
        },
      };
    },
    __agpaTranslate(raw) {
      const req = JSON.parse(raw);
      daemonQueries.push(req.text);
      setTimeout(() => {
        context.__AGPANativeI18n.onTranslateResult({
          requestId: req.requestId,
          ok: true,
          text: mockZhMap.get(req.text) || `代理译:${req.text}`,
        });
      }, 5);
    },
    document: {
      head,
      body,
      documentElement: createMiniElement("html"),
      createElement: (tag) => createMiniElement(tag),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      createTreeWalker: () => ({ nextNode: () => null }),
      addEventListener() {},
      removeEventListener() {},
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(nativeI18nSource, context);

  // English block gets a single "译" button; Chinese block gets none
  const btnEn = wrapEn.querySelector('[data-agpa-thinking-translate-btn="true"]');
  assert.ok(btnEn, "English thinking block should have translate button");
  assert.equal(btnEn.textContent, "译");
  assert.equal(
    wrapZh.querySelector('[data-agpa-thinking-translate-btn="true"]'),
    null,
    "Chinese thinking block should not show translate button",
  );

  // Click "译" -> translates each paragraph independently via direct fetch and toggles to "原"
  btnEn.click();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(directFetchQueries.length, 2);
  assert.equal(contentEn.getAttribute("data-agpa-translated"), "true");
  assert.equal(btnEn.textContent, "原");
  const overlay = contentEn.querySelector(
    '[data-agpa-thinking-translation="true"]',
  );
  assert.ok(overlay);
  assert.equal(overlay.children.length, 2);
  assert.equal(overlay.children[0].textContent, "这份9页文档代表初始提交材料。");
  assert.equal(overlay.children[1].textContent, "渲染每一页有助于全面视觉审查。");

  // Click "原" -> restores original; click "译" again -> uses paragraph cache (no new fetch)
  btnEn.click();
  assert.equal(contentEn.getAttribute("data-agpa-translated"), "false");
  assert.equal(btnEn.textContent, "译");
  btnEn.click();
  assert.equal(contentEn.getAttribute("data-agpa-translated"), "true");
  assert.equal(btnEn.textContent, "原");
  assert.equal(directFetchQueries.length, 2);

  // Updating only p2 keeps p1 from cache and falls back to daemon only for the new p2
  failDirect = true;
  p2.textContent = "Let us verify every diagram before rebuilding slides.";
  context.__AGPANativeI18n.scanThinkingTranslations();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(daemonQueries.length, 1);
  assert.equal(
    daemonQueries[0],
    "Let us verify every diagram before rebuilding slides.",
  );
  assert.equal(contentEn.getAttribute("data-agpa-translated"), "true");
  assert.equal(overlay.children[0].textContent, "这份9页文档代表初始提交材料。");
  assert.equal(overlay.children[1].textContent, "重建幻灯片前先核对每张示意图。");

  // Streaming auto-translate waits for each paragraph to finish and caches completed paragraphs
  failDirect = false;
  const beforeStreamDirect = directFetchQueries.length;
  const wrapStream = createMiniElement("div", { className: "relative" });
  const triggerStream = createMiniElement("button", {
    attrs: {
      "data-testid": "thinking-collapsible-trigger",
      "aria-expanded": "true",
    },
    text: "Thinking...",
  });
  const contentStream = createMiniElement("div", {
    attrs: { "data-testid": "thinking-collapsible-content" },
  });
  const sp1 = createMiniElement("p", {
    text: "First streaming paragraph still typing",
  });
  contentStream.append(sp1);
  wrapStream.append(triggerStream, contentStream);
  body.append(wrapStream);

  context.__AGPANativeI18n.setAutoTranslateThinking(true);
  await new Promise((r) => setTimeout(r, 40));
  // Single still-streaming tail paragraph must NOT be translated prematurely
  assert.equal(directFetchQueries.length, beforeStreamDirect);

  // Paragraph 1 finishes & Paragraph 2 begins -> Paragraph 1 translates immediately, Paragraph 2 waits
  sp1.textContent = "First streaming paragraph finished completely.";
  const sp2 = createMiniElement("p", {
    text: "Second streaming paragraph still typing",
  });
  contentStream.append(sp2);
  context.__AGPANativeI18n.scanThinkingTranslations();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(directFetchQueries.length, beforeStreamDirect + 1);
  assert.equal(
    directFetchQueries[directFetchQueries.length - 1],
    "First streaming paragraph finished completely.",
  );
  assert.equal(contentStream.getAttribute("data-agpa-translated"), "true");
  const streamOverlay = contentStream.querySelector(
    '[data-agpa-thinking-translation="true"]',
  );
  assert.equal(
    streamOverlay.children[0].textContent,
    "第一段流式思考已经完整输出。",
  );
  assert.equal(
    streamOverlay.children[1].getAttribute("data-agpa-para-pending"),
    "true",
  );

  // Paragraph 2 finishes & Paragraph 3 begins -> Paragraph 1 stays cached, only Paragraph 2 translates
  sp2.textContent = "Second streaming paragraph also finished here.";
  const sp3 = createMiniElement("p", {
    text: "Third final paragraph wraps up the reasoning.",
  });
  contentStream.append(sp3);
  context.__AGPANativeI18n.scanThinkingTranslations();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(directFetchQueries.length, beforeStreamDirect + 2);
  assert.equal(
    directFetchQueries[directFetchQueries.length - 1],
    "Second streaming paragraph also finished here.",
  );
  assert.equal(
    streamOverlay.children[0].textContent,
    "第一段流式思考已经完整输出。",
  );
  assert.equal(
    streamOverlay.children[1].textContent,
    "第二段流式思考也已输出完毕。",
  );

  // Thinking block finishes -> only final Paragraph 3 translates (Paragraphs 1 & 2 hit cache)
  triggerStream.textContent = "Thought for 5s";
  context.__AGPANativeI18n.scanThinkingTranslations();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(directFetchQueries.length, beforeStreamDirect + 3);
  assert.equal(
    directFetchQueries[directFetchQueries.length - 1],
    "Third final paragraph wraps up the reasoning.",
  );
  assert.equal(
    streamOverlay.children[2].textContent,
    "第三段最终总结完成了推理过程。",
  );

  // Collapsed thinking block waits until expanded before auto-translating
  const wrapCollapsed = createMiniElement("div", { className: "relative" });
  const triggerCollapsed = createMiniElement("button", {
    attrs: {
      "data-testid": "thinking-collapsible-trigger",
      "aria-expanded": "false",
    },
    text: "Thought for 4s",
  });
  const contentCollapsed = createMiniElement("div", {
    attrs: { "data-testid": "thinking-collapsible-content" },
  });
  contentCollapsed.append(
    createMiniElement("p", {
      text: "Checking layout alignment across all slides for consistency.",
    }),
  );
  wrapCollapsed.append(triggerCollapsed, contentCollapsed);
  body.append(wrapCollapsed);
  context.__AGPANativeI18n.scanThinkingTranslations();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(directFetchQueries.length, beforeStreamDirect + 3);

  triggerCollapsed.setAttribute("aria-expanded", "true");
  context.__AGPANativeI18n.scanThinkingTranslations();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(directFetchQueries.length, beforeStreamDirect + 4);
  assert.equal(contentCollapsed.getAttribute("data-agpa-translated"), "true");

  // Switching language to English removes all buttons & overlays cleanly
  currentLang = "en";
  for (const fn of subscribers) fn();
  assert.equal(
    body.querySelectorAll('[data-agpa-thinking-translate-btn="true"]').length,
    0,
  );
  assert.equal(
    body.querySelectorAll('[data-agpa-thinking-translation="true"]').length,
    0,
  );
  assert.equal(head.children.length, 0);

  context.__AGPANativeI18n.destroy();
});

test("English language hides non-English title-sync & thinking-translate rows and plugin master-switch resume runs full client recovery", () => {
  const settingsSrc = fs.readFileSync(
    path.join(__dirname, "../common/app-settings.js"),
    "utf8",
  );
  const daemonSrc = fs.readFileSync(
    path.join(__dirname, "../common/daemon.cjs"),
    "utf8",
  );
  assert.match(settingsSrc, /data-agpa-sync-title-row/);
  assert.match(settingsSrc, /data-agpa-auto-translate-thinking-row/);
  assert.match(settingsSrc, /isNonEnglishEffective = Boolean\([\s\S]*?effectiveLang && effectiveLang !== "en"/);
  assert.match(settingsSrc, /if \(syncTitleRow\) setHidden\(syncTitleRow, !isNonEnglishEffective\)/);
  assert.match(settingsSrc, /if \(autoTranslateRow\) setHidden\(autoTranslateRow, !isNonEnglishEffective\)/);
  assert.match(daemonSrc, /const effectiveSyncTitle = Boolean\(syncTitle && lang && lang !== "en"\)/);
  assert.match(daemonSrc, /await c\.ensure\(\{ waitIfBusy: true \}\)/);
  assert.match(daemonSrc, /if \(enabled && c\.origin\)[\s\S]*?updateConfig\(\)[\s\S]*?updateAppState\(\)/);
});

test("native-i18n thinking translation does not self-trigger MutationObserver loops and context-budget ignores translation nodes", async () => {
  let currentLang = "zh";
  const observers = [];
  let mutationWrites = 0;

  function makeObservedEl(tag, { attrs = {}, text = "", className = "" } = {}) {
    const el = createMiniElement(tag, { attrs, text, className });
    const origSetAttr = el.setAttribute.bind(el);
    const origAppend = el.append.bind(el);
    const origRemove = el.remove.bind(el);
    const notify = (rec) => {
      for (const obs of observers) obs.dispatch([rec]);
    };
    el.setAttribute = (k, v) => {
      mutationWrites++;
      origSetAttr(k, v);
      notify({ type: "attributes", target: el, attributeName: k });
    };
    el.append = (...nodes) => {
      mutationWrites++;
      origAppend(...nodes);
      notify({ type: "childList", target: el, addedNodes: nodes, removedNodes: [] });
    };
    el.remove = () => {
      const parent = el.parentElement;
      mutationWrites++;
      origRemove();
      if (parent) {
        notify({ type: "childList", target: parent, addedNodes: [], removedNodes: [el] });
      }
    };
    Object.defineProperty(el, "textContent", {
      get() {
        if (this.children.length > 0 && !this._text) {
          return this.children.map((c) => c.textContent).join("");
        }
        return this._text;
      },
      set(v) {
        mutationWrites++;
        this._text = String(v);
        this.children = [];
        notify({ type: "childList", target: el, addedNodes: [], removedNodes: [] });
      },
    });
    return el;
  }

  const head = makeObservedEl("head");
  const body = makeObservedEl("body");
  const wrap = makeObservedEl("div", { className: "relative" });
  const trigger = makeObservedEl("button", {
    attrs: { "data-testid": "thinking-collapsible-trigger", "aria-expanded": "true" },
    text: "Thought for 2s",
  });
  const content = makeObservedEl("div", {
    attrs: { "data-testid": "thinking-collapsible-content" },
  });
  content.append(
    makeObservedEl("p", {
      text: "Verify that steady-state thinking blocks never cause infinite observer thrashing.",
    }),
  );
  wrap.append(trigger, content);
  body.append(wrap);

  let computedStyleCalls = 0;
  const context = {
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    NodeFilter: { SHOW_TEXT: 4 },
    getComputedStyle() {
      computedStyleCalls++;
      return { display: "block", visibility: "visible" };
    },
    __AGPA_NATIVE_TRANSLATIONS__: { zh: {}, "zh-TW": {} },
    __AGPA_AUTO_TRANSLATE_THINKING__: true,
    __AGPAI18n: {
      get language() {
        return currentLang;
      },
      subscribe() {
        return () => {};
      },
    },
    fetch: async () => ({
      ok: true,
      async json() {
        return [[["确认稳态思考块不会引发无限观察器抖动。", "src"]]];
      },
    }),
    document: {
      head,
      body,
      documentElement: makeObservedEl("html"),
      createElement(tag) {
        return makeObservedEl(tag);
      },
      getElementById(id) {
        return head.children.find((c) => c.id === id) || null;
      },
      querySelectorAll(sel) {
        return body.querySelectorAll(sel);
      },
      createTreeWalker() {
        return { nextNode: () => null };
      },
      addEventListener() {},
      removeEventListener() {},
    },
    MutationObserver: class {
      constructor(cb) {
        this.cb = cb;
        this.active = false;
        this.root = null;
        this.opts = {};
        this.queue = [];
        this.scheduled = false;
        observers.push(this);
      }
      observe(root, opts = {}) {
        this.active = true;
        this.root = root;
        this.opts = opts;
      }
      disconnect() {
        this.active = false;
        this.queue = [];
      }
      dispatch(records) {
        if (!this.active) return;
        for (const rec of records) {
          if (this.root && this.root !== rec.target) {
            if (!this.opts.subtree || !this.root.contains?.(rec.target)) continue;
          }
          if (rec.type === "attributes") {
            if (!this.opts.attributes) continue;
            if (
              Array.isArray(this.opts.attributeFilter) &&
              !this.opts.attributeFilter.includes(rec.attributeName)
            ) {
              continue;
            }
          }
          if (rec.type === "childList" && !this.opts.childList) continue;
          this.queue.push(rec);
        }
        if (this.queue.length && !this.scheduled) {
          this.scheduled = true;
          queueMicrotask(() => {
            this.scheduled = false;
            if (!this.active || !this.queue.length) return;
            const batch = this.queue.splice(0, this.queue.length);
            this.cb(batch);
          });
        }
      }
    },
    WeakRef,
  };
  context.globalThis = context;
  vm.runInNewContext(nativeI18nSource, context);
  try {
    // Let initial translation finish and settle
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(content.getAttribute("data-agpa-translated"), "true");
    assert.equal(computedStyleCalls, 0);

    // Wait > 2x debounce window: steady state must perform ZERO additional DOM writes!
    const writesAfterSettle = mutationWrites;
    await new Promise((r) => setTimeout(r, 380));
    assert.equal(mutationWrites, writesAfterSettle);

    // Repeated manual scan in steady state must also be a strict zero-write no-op
    context.__AGPANativeI18n.scanThinkingTranslations();
    assert.equal(mutationWrites, writesAfterSettle);
  } finally {
    context.__AGPANativeI18n?.destroy();
  }

  // Also ensure context-budget.js ignores thinking translation overlays & buttons
  const budgetSrc = fs.readFileSync(
    path.join(__dirname, "../common/context-budget.js"),
    "utf8",
  );
  assert.match(budgetSrc, /data-agpa-thinking-translation/);
  assert.match(budgetSrc, /data-agpa-thinking-translate-btn/);
});

test("translate-service stops 429/403 proxy amplification, enforces global cooldown while serving cache, and daemon forwards rateLimit fields", async () => {
  translateService.clearCache();

  // 1. fetchJsonViaCurl parses real HTTP status code and flags 429/403 as rateLimited
  await assert.rejects(
    () =>
      translateService.fetchJsonViaCurl("https://translate.googleapis.com/x", "http://127.0.0.1:7890", {
        exec: async () => ({ stdout: "Too Many Requests\n__AGPA_HTTP_STATUS__:429" }),
      }),
    (err) => err.status === 429 && err.rateLimited === true,
  );
  await assert.rejects(
    () =>
      translateService.fetchJsonViaCurl("https://translate.googleapis.com/x", "http://127.0.0.1:7890", {
        exec: async () => ({ stdout: "Forbidden\n__AGPA_HTTP_STATUS__:403" }),
      }),
    (err) => err.status === 403 && err.rateLimited === true,
  );

  // 2. fetchJsonDefault MUST NOT fall back to direct fetch when proxy curl returns 429/403
  let directFetchCalls = 0;
  await assert.rejects(
    () =>
      translateService.fetchJsonDefault("https://translate.googleapis.com/x", {
        detectProxy: async () => "http://127.0.0.1:7890",
        curlFetch: async () => {
          const err = Error("Translation HTTP 429");
          err.status = 429;
          err.rateLimited = true;
          throw err;
        },
        httpFetch: async () => {
          directFetchCalls++;
          return { ok: true, async json() { return [[["ok"]]]; } };
        },
      }),
    (err) => err.status === 429 && err.rateLimited === true,
  );
  assert.equal(directFetchCalls, 0);

  // Non-rate-limit proxy error still falls back to direct fetch
  const fallbackRes = await translateService.fetchJsonDefault(
    "https://translate.googleapis.com/x",
    {
      detectProxy: async () => "http://127.0.0.1:7890",
      curlFetch: async () => {
        throw Error("ECONNREFUSED");
      },
      httpFetch: async () => {
        directFetchCalls++;
        return { ok: true, async json() { return [[["直连成功"]]]; } };
      },
    },
  );
  assert.equal(directFetchCalls, 1);
  assert.deepEqual(fallbackRes, [[["直连成功"]]]);

  // 3. Global cooldown in translateText: caches still work, uncached paragraphs short-circuit with zero network calls
  let calls = 0;
  let return429 = false;
  const fetcher = async (url) => {
    calls++;
    const q = new URL(url).searchParams.get("q");
    if (return429) {
      return {
        ok: false,
        status: 429,
        headers: { get: (k) => (k.toLowerCase() === "retry-after" ? "45" : null) },
        async json() { return {}; },
      };
    }
    return {
      ok: true,
      status: 200,
      async json() { return [[[`译:${q}`, q]]]; },
    };
  };

  const cachedSeed = await translateService.translateText(
    "Cached paragraph before rate limit happens.",
    "zh",
    { fetcher },
  );
  assert.equal(cachedSeed.text, "译:Cached paragraph before rate limit happens.");
  assert.equal(calls, 1);

  return429 = true;
  await assert.rejects(
    () =>
      translateService.translateText(
        "Uncached paragraph that triggers 429 rate limit.",
        "zh",
        { fetcher },
      ),
    (err) => err.status === 429 && err.rateLimited === true && err.retryAfterMs >= 44000,
  );
  assert.equal(calls, 2);
  assert.equal(translateService.getRateLimitState().active, true);

  // Cached paragraph still returns without hitting network during cooldown
  const duringCooldownCached = await translateService.translateText(
    "Cached paragraph before rate limit happens.",
    "zh",
    { fetcher },
  );
  assert.equal(duringCooldownCached.cached, true);
  assert.equal(calls, 2);

  // Uncached paragraph short-circuits immediately during cooldown (zero network calls)
  await assert.rejects(
    () =>
      translateService.translateText(
        "Another uncached paragraph during cooldown.",
        "zh",
        { fetcher },
      ),
    (err) => err.rateLimited === true && err.status === 429,
  );
  assert.equal(calls, 2);

  // clearCache() resets cooldown
  translateService.clearCache();
  assert.equal(translateService.getRateLimitState().active, false);

  // 4. daemon.cjs forwards rateLimited, status, and retryAfterMs on translation error
  const daemonSrc = fs.readFileSync(
    path.join(__dirname, "../common/daemon.cjs"),
    "utf8",
  );
  assert.match(daemonSrc, /if \(error\?\.rateLimited\) failure\.rateLimited = true/);
  assert.match(daemonSrc, /if \(Number\.isFinite\(error\?\.status\)\) failure\.status = error\.status/);
  assert.match(daemonSrc, /failure\.retryAfterMs = error\.retryAfterMs/);
});

test("native-i18n caps translation concurrency, skips <pre> code blocks, prevents 429 daemon fallback amplification, and handles streaming tail debounce", async () => {
  const head = createMiniElement("head");
  const body = createMiniElement("body");

  // Block A: 6 paragraphs + 1 <pre> code block (tests concurrency <= 2 and <pre> skipping)
  const wrapA = createMiniElement("div", { className: "relative" });
  const triggerA = createMiniElement("button", {
    attrs: { "data-testid": "thinking-collapsible-trigger", "aria-expanded": "true" },
    text: "Thought for 5s",
  });
  const contentA = createMiniElement("div", {
    attrs: { "data-testid": "thinking-collapsible-content" },
  });
  const paraTexts = [
    "Paragraph one verifies concurrency limiting in the translation queue.",
    "Paragraph two verifies concurrency limiting in the translation queue.",
    "Paragraph three verifies concurrency limiting in the translation queue.",
    "Paragraph four verifies concurrency limiting in the translation queue.",
    "Paragraph five verifies concurrency limiting in the translation queue.",
    "Paragraph six verifies concurrency limiting in the translation queue.",
  ];
  contentA.append(
    createMiniElement("p", { text: paraTexts[0] }),
    createMiniElement("pre", { text: "const answer = computeSecretValue(inputData);" }),
    createMiniElement("p", { text: paraTexts[1] }),
    createMiniElement("p", { text: paraTexts[2] }),
    createMiniElement("p", { text: paraTexts[3] }),
    createMiniElement("p", { text: paraTexts[4] }),
    createMiniElement("p", { text: paraTexts[5] }),
  );
  wrapA.append(triggerA, contentA);

  // Block B: pure <pre> code block -> must NOT receive a translate button
  const wrapCodeOnly = createMiniElement("div", { className: "relative" });
  const triggerCodeOnly = createMiniElement("button", {
    attrs: { "data-testid": "thinking-collapsible-trigger", "aria-expanded": "true" },
    text: "Thought for 1s",
  });
  const contentCodeOnly = createMiniElement("div", {
    attrs: { "data-testid": "thinking-collapsible-content" },
  });
  contentCodeOnly.append(
    createMiniElement("pre", {
      text: "function verifyPureCodeBlockShouldNeverOfferTranslation() { return true; }",
    }),
  );
  wrapCodeOnly.append(triggerCodeOnly, contentCodeOnly);

  body.append(wrapA, wrapCodeOnly);

  let nowMs = 1_700_000_000_000;
  let inFlight = 0;
  let maxInFlight = 0;
  let directCalls = [];
  let daemonCalls = [];
  let force429 = false;

  const FakeDate = class extends Date {
    static now() {
      return nowMs;
    }
  };

  const context = {
    URL,
    URLSearchParams,
    Date: FakeDate,
    setTimeout,
    clearTimeout,
    NodeFilter: { SHOW_TEXT: 4 },
    __AGPA_NATIVE_TRANSLATIONS__: { zh: {}, "zh-TW": {} },
    __AGPA_AUTO_TRANSLATE_THINKING__: false,
    __AGPAI18n: {
      get language() {
        return "zh";
      },
      subscribe: () => () => {},
    },
    fetch: async (url) => {
      const q = new URL(url).searchParams.get("q");
      directCalls.push(q);
      inFlight++;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      await new Promise((r) => setTimeout(r, 15));
      inFlight--;
      if (force429) {
        return {
          ok: false,
          status: 429,
          headers: { get: (k) => (k.toLowerCase() === "retry-after" ? "30" : null) },
          async json() { return {}; },
        };
      }
      return {
        ok: true,
        status: 200,
        async json() { return [[[`译:${q}`, q]]]; },
      };
    },
    __agpaTranslate(raw) {
      daemonCalls.push(JSON.parse(raw).text);
    },
    document: {
      head,
      body,
      documentElement: createMiniElement("html"),
      createElement: (tag) => createMiniElement(tag),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      createTreeWalker: () => ({ nextNode: () => null }),
      addEventListener() {},
      removeEventListener() {},
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(nativeI18nSource, context);

  try {
    // Pure <pre> block gets no translate button
    assert.equal(
      wrapCodeOnly.querySelector('[data-agpa-thinking-translate-btn="true"]'),
      null,
    );

    // Click translate on Block A -> translates 6 <p> with concurrency <= 2 and skips <pre>
    const btnA = wrapA.querySelector('[data-agpa-thinking-translate-btn="true"]');
    assert.ok(btnA);
    btnA.click();
    await new Promise((r) => setTimeout(r, 160));

    assert.equal(directCalls.length, 6);
    assert.ok(
      directCalls.every((q) => !q.includes("computeSecretValue")),
      "<pre> code block must never be sent to Google Translate",
    );
    assert.ok(maxInFlight <= 2, `Expected max concurrency <= 2, got ${maxInFlight}`);
    const overlayA = contentA.querySelector('[data-agpa-thinking-translation="true"]');
    assert.ok(overlayA);
    assert.equal(overlayA.children.length, 7);
    assert.equal(overlayA.children[1].tagName, "PRE");
    assert.equal(
      overlayA.children[1].textContent,
      "const answer = computeSecretValue(inputData);",
    );

    // Streaming tail debounce: unfinished tail & short tail do NOT translate; settled punctuated tail translates once and does not re-translate when appended during streaming
    const wrapStream = createMiniElement("div", { className: "relative" });
    const triggerStream = createMiniElement("button", {
      attrs: { "data-testid": "thinking-collapsible-trigger", "aria-expanded": "true" },
      text: "Thinking...",
    });
    const contentStream = createMiniElement("div", {
      attrs: { "data-testid": "thinking-collapsible-content" },
    });
    const tailP = createMiniElement("p", {
      text: "This streaming tail paragraph has no ending punctuation yet",
    });
    contentStream.append(tailP);
    wrapStream.append(triggerStream, contentStream);
    body.append(wrapStream);

    const beforeStreamCalls = directCalls.length;
    context.__AGPANativeI18n.setAutoTranslateThinking(true);
    nowMs += 5000;
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(
      directCalls.length,
      beforeStreamCalls,
      "Tail without terminal punctuation must not translate while active",
    );

    // Ends with colon -> still treated as unfinished
    tailP.textContent = "Checking the following details before making edits:";
    nowMs += 5000;
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(directCalls.length, beforeStreamCalls);

    // Ends with period and length >= 32, but only 1500ms elapsed -> still waits for 3000ms
    tailP.textContent = "Checking the full streaming tail paragraph after punctuation.";
    context.__AGPANativeI18n.scanThinkingTranslations();
    nowMs += 1600;
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(directCalls.length, beforeStreamCalls);

    // After 3000ms settle -> translates once
    nowMs += 1500;
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(directCalls.length, beforeStreamCalls + 1);

    // Appending more text to the same streaming tail must NOT re-translate while still active
    tailP.textContent =
      "Checking the full streaming tail paragraph after punctuation. Adding a second sentence while still streaming.";
    context.__AGPANativeI18n.scanThinkingTranslations();
    nowMs += 4000;
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(
      directCalls.length,
      beforeStreamCalls + 1,
      "Already-translated streaming tail must not re-translate repeatedly during streaming",
    );

    // Once thinking finishes, the final full text translates cleanly
    triggerStream.textContent = "Thought for 6s";
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(directCalls.length, beforeStreamCalls + 2);

    // 429 rate-limit test: direct 429 must NOT fall back to daemon, activates cooldown, rejects queued tasks, and marks button rateLimited
    force429 = true;
    const callsBefore429 = directCalls.length;
    const wrapRL = createMiniElement("div", { className: "relative" });
    const triggerRL = createMiniElement("button", {
      attrs: { "data-testid": "thinking-collapsible-trigger", "aria-expanded": "true" },
      text: "Thought for 3s",
    });
    const contentRL = createMiniElement("div", {
      attrs: { "data-testid": "thinking-collapsible-content" },
    });
    contentRL.append(
      createMiniElement("p", {
        text: "Rate limited first paragraph should trigger global cooldown.",
      }),
      createMiniElement("p", {
        text: "Rate limited second paragraph should abort cleanly.",
      }),
      createMiniElement("p", {
        text: "Rate limited third paragraph in queue should never reach fetch.",
      }),
      createMiniElement("p", {
        text: "Rate limited fourth paragraph in queue should never reach fetch.",
      }),
    );
    wrapRL.append(triggerRL, contentRL);
    body.append(wrapRL);

    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(daemonCalls.length, 0, "429 from direct fetch must NEVER fall back to daemon");
    // Only the initial concurrent batch (<= 2) could hit fetch before queued items were rejected
    assert.ok(
      directCalls.length - callsBefore429 <= 2,
      `Expected <= 2 fetches before circuit breaker stopped queue, got ${directCalls.length - callsBefore429}`,
    );
    const rlState = context.__AGPANativeI18n.getRateLimitState();
    assert.equal(rlState.active, true);
    assert.equal(rlState.queuedCount, 0);
    const btnRL = wrapRL.querySelector('[data-agpa-thinking-translate-btn="true"]');
    assert.equal(btnRL.getAttribute("data-state"), "rateLimited");

    // During cooldown, scanning again sends ZERO additional requests
    const callsDuringCooldown = directCalls.length;
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(directCalls.length, callsDuringCooldown);

    // After cooldown expires and upstream recovers, automatic rescan translates all 4 paragraphs without needing failedKeys reset
    force429 = false;
    nowMs += 31000;
    context.__AGPANativeI18n.scanThinkingTranslations();
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(contentRL.getAttribute("data-agpa-translated"), "true");
    assert.equal(btnRL.getAttribute("data-state"), "translated");
  } finally {
    context.__AGPANativeI18n?.destroy();
  }
});
