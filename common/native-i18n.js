/* Safe, reversible zh/zh-TW localization for native Antigravity UI chrome. */
(() => {
  "use strict";
  const VERSION = "1.1.2";
  let catalogs = globalThis.__AGPA_NATIVE_TRANSLATIONS__;
  delete globalThis.__AGPA_NATIVE_TRANSLATIONS__;
  if (globalThis.__AGPANativeI18n?.version === VERSION) {
    globalThis.__AGPANativeI18n.setCatalogs(catalogs);
    return;
  }
  globalThis.__AGPANativeI18n?.destroy();
  const i18n = globalThis.__AGPAI18n;
  if (!i18n || !catalogs) return;

  const CHROME_SELECTOR = [
    "[data-testid=sidebar-split]",
    "[data-testid=pane-titlebar-toolbar]",
    "[data-testid=title-menu-bar]",
    "[role=dialog]",
    "[role=menu]",
    "[role=listbox]",
    "[role=tooltip]",
    "[data-select-popup]",
    "[data-popover-popup]",
    "[data-radix-popper-content-wrapper]",
  ].join(",");

  const SKIP_SELECTOR = [
    "[data-agpa-gemini]",
    "[data-agpa-app-icon-setting]",
    "[data-agpa-language-setting]",
    "[data-agpa-startup-setting]",
    "[data-agpa-shortcut-setting]",
    "[data-agpa-sidebar-setting]",
    "[data-agpa-plugin-updates]",
    "[data-agpa-computer-use-setting]",
    "[data-agpa-external-browser]",
    "[data-agpa-plugin-page]",
    "[data-agpa-library-view]",
    "[data-agpa-effort-ui]",
    "[data-agpa-context-ui]",
    "[data-agpa-model-ui]",
    "[data-testid=conversation-row-sidebar]",
    "[data-testid=project-header]",
    "[data-testid=model-selector-trigger]",
    "[data-testid=model-selector-panel]",
    "pre",
    "code",
    "textarea",
    "input",
    "script",
    "style",
    "[contenteditable=true]",
  ].join(",");

  const PROSE_SKIP_SELECTOR =
    ".prose,[class*=markdown],[class*=Markdown],[data-testid*=user-input],[data-testid*=message-content]";

  const MAIN_EXACT_ALLOWED = new Set([
    "Ask anything, @ to mention, / for actions",
    "Ask anything, @ to mention",
    "Message subagent, @ to mention, / for actions",
    "Message subagent, @ to mention",
    "Just now",
    "No automations yet",
    "No conversations yet",
  ]);

  const MAIN_BUTTON_ALLOWED = new Set([
    "Review",
    "Review changes",
    "View diff",
    "Request Review",
    "Default",
    "Auto",
    "Turbo",
    "Accept all",
    "Reject all",
    "Allow",
    "Allow once",
    "Always allow",
    "Deny",
    "Approve",
    "Reject",
    "Proceed",
    "Retry",
    "Continue",
    "Stop",
    "Copy",
    "Copied",
    "Copied!",
    "Refresh",
    "Reload",
    "Working",
    "Thinking",
    "Worked",
    "New Automation",
    "Create Automation",
    "Installed",
    "Marketplace",
    "Discover",
    "Skills",
    "Rules",
    "Workflows",
    "Hooks",
    "MCP Servers",
    "Plugins",
    "Extensions",
  ]);

  const ACTIVITY_CLAUSES = {
    "explored": ["浏览", "瀏覽"],
    "explored file": ["浏览文件", "瀏覽檔案"],
    "explored files": ["浏览文件", "瀏覽檔案"],
    "explored artifact": ["浏览制品", "瀏覽成品"],
    "explored artifacts": ["浏览制品", "瀏覽成品"],
    "read file": ["读取文件", "讀取檔案"],
    "read files": ["读取文件", "讀取檔案"],
    "edited file": ["编辑文件", "編輯檔案"],
    "edited files": ["编辑文件", "編輯檔案"],
    "edited artifact": ["编辑制品", "編輯成品"],
    "edited artifacts": ["编辑制品", "編輯成品"],
    "created file": ["创建文件", "建立檔案"],
    "created files": ["创建文件", "建立檔案"],
    "deleted file": ["删除文件", "刪除檔案"],
    "deleted files": ["删除文件", "刪除檔案"],
    "updated file": ["更新文件", "更新檔案"],
    "updated files": ["更新文件", "更新檔案"],
    "wrote file": ["写入文件", "寫入檔案"],
    "wrote files": ["写入文件", "寫入檔案"],
    "inspected file": ["查看文件", "檢視檔案"],
    "inspected files": ["查看文件", "檢視檔案"],
    "viewed file": ["查看文件", "檢視檔案"],
    "viewed files": ["查看文件", "檢視檔案"],
    "listed files": ["列出文件", "列出檔案"],
    "checked file": ["检查文件", "檢查檔案"],
    "checked files": ["检查文件", "檢查檔案"],
    "checked status": ["检查状态", "檢查狀態"],
    "ran command": ["运行命令", "執行指令"],
    "ran commands": ["运行命令", "執行指令"],
    "ran a command": ["运行命令", "執行指令"],
    "ran tests": ["运行测试", "執行測試"],
    "searched the web": ["搜索网页", "搜尋網頁"],
    "searched web": ["搜索网页", "搜尋網頁"],
    "browsed the web": ["浏览网页", "瀏覽網頁"],
    "browsed web": ["浏览网页", "瀏覽網頁"],
    "searched files": ["搜索文件", "搜尋檔案"],
    "searched code": ["搜索代码", "搜尋程式碼"],
    "used tools": ["调用工具", "呼叫工具"],
    "called tools": ["调用工具", "呼叫工具"],
    "verified changes": ["验证更改", "驗證變更"],
    "used browser": ["操作浏览器", "操作瀏覽器"],
  };

  function formatDuration(raw, isTw) {
    const tokens = [];
    const re = /(\d+)\s*([hms])/gi;
    let match;
    let consumed = "";
    while ((match = re.exec(raw))) {
      consumed += match[0];
      const n = match[1];
      const u = match[2].toLowerCase();
      if (u === "h") tokens.push({ n, u: isTw ? "小時" : "小时" });
      else if (u === "m") tokens.push({ n, u: isTw ? "分" : "分", full: isTw ? "分鐘" : "分钟" });
      else if (u === "s") tokens.push({ n, u: "秒" });
    }
    if (!tokens.length || consumed.replace(/\s+/g, "") !== raw.replace(/\s+/g, "")) return null;
    if (tokens.length === 1 && tokens[0].full) return tokens[0].n + tokens[0].full;
    return tokens.map((t) => t.n + t.u).join("");
  }

  function translateActivitySummary(trimmed, isTw) {
    if (!/^[A-Za-z][A-Za-z0-9\s,]+$/.test(trimmed)) return null;
    const rawParts = trimmed.split(/,\s*|\s+and\s+/i).filter(Boolean);
    if (!rawParts.length) return null;
    const out = [];
    const idx = isTw ? 1 : 0;
    for (const part of rawParts) {
      const lower = part.trim().toLowerCase();
      if (Object.hasOwn(ACTIVITY_CLAUSES, lower)) {
        out.push(ACTIVITY_CLAUSES[lower][idx]);
        continue;
      }
      const counted =
        /^(explored|read|edited|created|deleted|updated|wrote|inspected|viewed)\s+(\d+)\s+files?$/.exec(
          lower,
        );
      if (counted) {
        const verbs = {
          explored: ["浏览", "瀏覽"],
          read: ["读取", "讀取"],
          edited: ["编辑", "編輯"],
          created: ["创建", "建立"],
          deleted: ["删除", "刪除"],
          updated: ["更新", "更新"],
          wrote: ["写入", "寫入"],
          inspected: ["查看", "檢視"],
          viewed: ["查看", "檢視"],
        };
        out.push(
          `${verbs[counted[1]][idx]}${counted[2]}${isTw ? "個檔案" : "个文件"}`,
        );
        continue;
      }
      const cmds = /^ran\s+(\d+)\s+commands?$/.exec(lower);
      if (cmds) {
        out.push(`${isTw ? "執行" : "运行"}${cmds[1]}${isTw ? "條指令" : "条命令"}`);
        continue;
      }
      return null;
    }
    return out.join("、");
  }

  function translateDynamic(trimmed, lang) {
    const isTw = lang === "zh-TW";
    const plan = /^Your plan:\s*(.+)$/.exec(trimmed);
    if (plan) return `${isTw ? "目前方案：" : "当前方案："}${plan[1]}`;

    const filesChanged = /^(\d+)\s+files?\s+changed$/.exec(trimmed);
    if (filesChanged) {
      return isTw
        ? `已變更${filesChanged[1]}個檔案`
        : `已修改${filesChanged[1]}个文件`;
    }

    const worked = /^Worked for\s+(.+)$/.exec(trimmed);
    if (worked) {
      const dur = formatDuration(worked[1], isTw);
      if (dur) return `${isTw ? "耗時" : "耗时"}${dur}`;
    }

    const thought = /^Thought for\s+(.+)$/.exec(trimmed);
    if (thought) {
      const dur = formatDuration(thought[1], isTw);
      if (dur) return `思考${dur}`;
    }

    const steps =
      /^(\d+)\/(\d+)\s+steps?(?:\s*·\s*(\d+)\s+failed)?(?:\s*·\s*(\d+)\s+skipped)?$/.exec(
        trimmed,
      );
    if (steps) {
      const parts = [`${steps[1]}/${steps[2]}${isTw ? "步驟" : "步"}`];
      if (steps[3]) parts.push(`${steps[3]}${isTw ? "項失敗" : "项失败"}`);
      if (steps[4]) parts.push(`${steps[4]}${isTw ? "項略過" : "项跳过"}`);
      return parts.join(" · ");
    }

    const ago = /^(\d+)(s|m|h|d|w)\s+ago$/.exec(trimmed);
    if (ago) {
      const unitMap = isTw
        ? { s: "秒前", m: "分鐘前", h: "小時前", d: "天前", w: "週前" }
        : { s: "秒前", m: "分钟前", h: "小时前", d: "天前", w: "周前" };
      return ago[1] + unitMap[ago[2]];
    }

    const resets = /^(?:Quota\s+)?resets in\s+(.+)$/i.exec(trimmed);
    if (resets) {
      const dur = formatDuration(resets[1], isTw);
      if (dur) return isTw ? `將於${dur}後重設` : `将于${dur}后重置`;
    }

    return translateActivitySummary(trimmed, isTw);
  }

  function translateString(raw, lang, mode = "chrome", isButton = false) {
    const table = catalogs?.[lang];
    if (!table || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    let out;
    if (mode === "chrome") {
      if (Object.hasOwn(table, trimmed)) out = table[trimmed];
      else out = translateDynamic(trimmed, lang);
    } else {
      if (MAIN_EXACT_ALLOWED.has(trimmed) && Object.hasOwn(table, trimmed)) {
        out = table[trimmed];
      } else if (
        isButton &&
        MAIN_BUTTON_ALLOWED.has(trimmed) &&
        Object.hasOwn(table, trimmed)
      ) {
        out = table[trimmed];
      } else {
        out = translateDynamic(trimmed, lang);
      }
    }
    if (!out) return null;
    const start = raw.indexOf(trimmed);
    return raw.slice(0, start) + out + raw.slice(start + trimmed.length);
  }

  const tracked = new WeakMap();
  const refs = new Set();
  const trackedAttrs = new WeakMap();
  const attrRefs = new Set();
  let stopped = false,
    timer = null;

  function restoreAll() {
    for (const ref of [...refs]) {
      const node = ref.deref();
      if (!node) {
        refs.delete(ref);
        continue;
      }
      const entry = tracked.get(node);
      if (entry && node.nodeValue === entry.translated) {
        node.nodeValue = entry.original;
      }
      tracked.delete(node);
      refs.delete(ref);
    }
    for (const ref of [...attrRefs]) {
      const el = ref.deref();
      if (!el) {
        attrRefs.delete(ref);
        continue;
      }
      const map = trackedAttrs.get(el);
      if (map) {
        for (const [attr, entry] of map.entries()) {
          if (el.getAttribute(attr) === entry.translated) {
            el.setAttribute(attr, entry.original);
          }
        }
      }
      trackedAttrs.delete(el);
      attrRefs.delete(ref);
    }
  }

  function processTextNode(node, lang, mode) {
    const parent = node.parentElement;
    if (!parent || typeof parent.closest !== "function") return;
    if (parent.closest(SKIP_SELECTOR)) return;
    if (mode === "main" && parent.closest(PROSE_SKIP_SELECTOR)) return;
    let entry = tracked.get(node);
    const current = node.nodeValue;
    if (entry && current !== entry.translated) {
      entry.original = current;
    }
    const source = entry ? entry.original : current;
    const isButton =
      mode === "main" && !!parent.closest("button,[role=button],[role=tab],a");
    const next = translateString(source, lang, mode, isButton);
    if (!next) {
      if (entry && current !== entry.original) node.nodeValue = entry.original;
      return;
    }
    if (!entry) {
      entry = { original: source, translated: next };
      tracked.set(node, entry);
      refs.add(new WeakRef(node));
    } else {
      entry.translated = next;
    }
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function processPlaceholderAttrs(lang) {
    if (typeof document.querySelectorAll !== "function") return;
    const els = document.querySelectorAll(
      "textarea[placeholder],input[placeholder],[data-placeholder]",
    );
    for (const el of els) {
      if (typeof el.closest === "function" && el.closest("[data-agpa-gemini],[data-agpa-library-view]")) {
        continue;
      }
      for (const attr of ["placeholder", "data-placeholder"]) {
        if (typeof el.getAttribute !== "function") continue;
        const current = el.getAttribute(attr);
        if (!current) continue;
        let map = trackedAttrs.get(el);
        let entry = map?.get(attr);
        if (entry && current !== entry.translated) {
          entry.original = current;
        }
        const source = entry ? entry.original : current;
        const next = translateString(source, lang, "chrome");
        if (!next) continue;
        if (!map) {
          map = new Map();
          trackedAttrs.set(el, map);
          attrRefs.add(new WeakRef(el));
        }
        map.set(attr, { original: source, translated: next });
        if (current !== next) el.setAttribute(attr, next);
      }
    }
  }

  function walkRoot(root, lang, mode) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) processTextNode(node, lang, mode);
  }

  function apply() {
    if (stopped) return;
    const lang = i18n.language;
    if (lang !== "zh" && lang !== "zh-TW") {
      restoreAll();
      return;
    }
    const chromeRoots = [...document.querySelectorAll(CHROME_SELECTOR)];
    for (const root of chromeRoots) {
      if (typeof root.closest === "function" && root.closest(SKIP_SELECTOR)) continue;
      walkRoot(root, lang, "chrome");
    }
    if (document.body && typeof document.body.nodeType === "number") {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (!parent || typeof parent.closest !== "function") continue;
        if (parent.closest(CHROME_SELECTOR)) continue;
        processTextNode(node, lang, "main");
      }
    }
    processPlaceholderAttrs(lang);
  }

  function schedule() {
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      apply();
    }, 30);
  }

  const observer = new MutationObserver((records) => {
    if (stopped) return;
    const lang = i18n.language;
    if (lang !== "zh" && lang !== "zh-TW") return;
    for (const r of records) {
      const target =
        r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!target || typeof target.closest !== "function") continue;
      if (r.type !== "attributes" && target.closest(SKIP_SELECTOR)) continue;
      if (
        r.type !== "attributes" &&
        !target.closest(CHROME_SELECTOR) &&
        target.closest(PROSE_SKIP_SELECTOR)
      ) {
        continue;
      }
      schedule();
      return;
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["placeholder", "data-placeholder"],
  });

  const unsubscribe = i18n.subscribe(() => {
    const lang = i18n.language;
    if (lang !== "zh" && lang !== "zh-TW") restoreAll();
    else apply();
  });

  globalThis.__AGPANativeI18n = {
    version: VERSION,
    setCatalogs(next) {
      catalogs = next;
      apply();
    },
    apply,
    destroy() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      observer.disconnect();
      unsubscribe();
      restoreAll();
      delete globalThis.__AGPANativeI18n;
    },
  };
  apply();
})();
