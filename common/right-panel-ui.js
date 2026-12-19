/* Expanded right workspace launcher: frosted search pill, single-row tile grid & section cards. */
(() => {
  "use strict";
  const VERSION = "1.0.13";
  globalThis.__AGRightPanel?.destroy();

  let enabled = globalThis.__AGPA_RIGHT_PANEL_ENABLED__ !== false;
  delete globalThis.__AGPA_RIGHT_PANEL_ENABLED__;

  let stopped = false,
    queued = false,
    activeLauncher = null,
    resizeObserver = null,
    observedNodes = new Set();

  const listeners = [],
    taggedElements = new Set();

  const EXCLUDED_SELECTOR = [
    "[role=dialog]",
    "[role=menu]",
    "[role=listbox]",
    "nav[role=navigation]",
    "[data-agpa-gemini]",
    "[data-agpa-library]",
    "[data-agpa-usage-ui]",
    "[data-agpa-usage-dashboard]",
    "[data-agpa-plugin-page]",
  ].join(",");

  const SEARCH_PLACEHOLDER_RE =
    /search\s+or\s+enter\s+a\s+url|搜索或输入\s*(?:网址|url)|搜尋或輸入\s*(?:網址|url)|enter\s+a\s+url/i;
  const SECTION_TITLE_RE =
    /^(?:subagents?|子代理|子智能体|background\s+tasks?|后台任务|背景任務|背景工作|artifacts?|产物|制品|成品|成果|side\s+questions?|侧边提问|側邊提問|分支问题|分支提問|支线提问|支線提問|goals?|目标|目標|documents?|文档|文件|links?|链接|連結|modified\s+files?|已修改的?文件|已修改的?檔案|uploads?|上传文件|已上传的文件|上傳檔案|上傳項目|skills\s+used|已用技能|pull\s+requests?|拉取请求|拉取請求|提取要求)$/i;
  const ACTION_LABEL_RE =
    /^(?:review|审查|審查|檢視變更|files?|文件|檔案|open\s+file|打开文件|開啟檔案|folders?|文件夹|資料夾|terminal|终端|終端機|browser|浏览器|瀏覽器|side\s+questions?|侧边提问|側邊提問|分支问题|分支提問|支线提问|支線提問|plugins?|插件|外掛(?:程式)?)$/i;

  const on = (target, event, handler, options) => {
    target.addEventListener(event, handler, options);
    listeners.push(() => target.removeEventListener(event, handler, options));
  };

  function setAttr(el, attr, value) {
    if (!el) return;
    if (el.getAttribute(attr) !== value) el.setAttribute(attr, value);
  }

  function mark(el, attr, value = "") {
    if (!el) return;
    setAttr(el, attr, value);
    taggedElements.add(el);
  }

  function cleanAllTags() {
    for (const el of taggedElements) {
      for (const attr of [
        "data-agpa-right-launcher",
        "data-agpa-rl-narrow",
        "data-agpa-rl-search",
        "data-agpa-rl-search-input",
        "data-agpa-rl-search-icon",
        "data-agpa-rl-actions",
        "data-agpa-rl-tile",
        "data-agpa-rl-chevron",
        "data-agpa-rl-section",
      ]) {
        el.removeAttribute(attr);
      }
    }
    taggedElements.clear();
    activeLauncher = null;
  }

  // Scoped styles strictly for the expanded right workspace launcher (native Overview stays 100% untouched)
  const style = document.createElement("style");
  style.id = "agpa-right-panel-styles";
  style.textContent = `
  [data-agpa-right-launcher="enhanced"]{
    --agpa-rl-card-bg: color-mix(in srgb, var(--card, var(--background, #ffffff)) 74%, transparent);
    --agpa-rl-card-hover: color-mix(in srgb, var(--card, var(--background, #ffffff)) 92%, transparent);
    --agpa-rl-border: color-mix(in srgb, var(--foreground, #0f172a) 9%, transparent);
    --agpa-rl-shadow: 0 2px 8px -2px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.74);
    --agpa-rl-shadow-hover: 0 8px 20px -6px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.90);
  }
  .dark [data-agpa-right-launcher="enhanced"],
  [data-theme="dark"] [data-agpa-right-launcher="enhanced"]{
    --agpa-rl-card-bg: color-mix(in srgb, var(--card, var(--background, #1c1c20)) 70%, transparent);
    --agpa-rl-card-hover: color-mix(in srgb, var(--card, var(--background, #26262b)) 88%, transparent);
    --agpa-rl-border: rgba(255, 255, 255, 0.10);
    --agpa-rl-shadow: 0 3px 10px -2px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.10);
    --agpa-rl-shadow-hover: 0 10px 24px -6px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.16);
  }
  [data-agpa-rl-search="enhanced"]{
    border-radius: 9999px !important;
    overflow: hidden !important;
    background: var(--agpa-rl-card-bg) !important;
    background-clip: padding-box !important;
    backdrop-filter: blur(18px) saturate(1.5) !important;
    -webkit-backdrop-filter: blur(18px) saturate(1.5) !important;
    border: 1px solid var(--agpa-rl-border) !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72) !important;
    transition: box-shadow 180ms ease, border-color 180ms ease, background-color 180ms ease !important;
  }
  .dark [data-agpa-rl-search="enhanced"],
  [data-theme="dark"] [data-agpa-rl-search="enhanced"]{
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.10) !important;
  }
  [data-agpa-rl-search="enhanced"]:focus-within{
    border-color: color-mix(in srgb, var(--primary, #2f75c3) 55%, transparent) !important;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary, #2f75c3) 16%, transparent) !important;
  }
  input[data-agpa-rl-search="enhanced"],
  [data-agpa-rl-search-input="enhanced"]{
    padding-left: 14px !important;
    padding-right: 14px !important;
    text-align: left !important;
  }
  [data-agpa-rl-search="enhanced"]:not(input) input{
    padding-left: 0 !important;
    text-align: left !important;
  }
  [data-agpa-rl-search-icon="hidden"]{
    display: none !important;
  }
  [data-agpa-rl-actions="enhanced"]{
    display: grid !important;
    grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
    gap: 8px !important;
    align-items: stretch !important;
    padding: 2px !important;
    margin: 0 !important;
    overflow: visible !important;
    box-sizing: border-box !important;
  }
  [data-agpa-right-launcher="enhanced"][data-agpa-rl-narrow="true"] [data-agpa-rl-actions="enhanced"]{
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  }
  [data-agpa-rl-tile="enhanced"]{
    display: flex !important;
    flex-direction: row !important;
    align-items: center !important;
    justify-content: flex-start !important;
    gap: 8px !important;
    height: auto !important;
    min-height: 40px !important;
    max-height: none !important;
    width: 100% !important;
    margin: 0 !important;
    padding: 8px 11px !important;
    box-sizing: border-box !important;
    overflow: visible !important;
    border-radius: 12px !important;
    background: var(--agpa-rl-card-bg) !important;
    background-clip: padding-box !important;
    backdrop-filter: blur(16px) saturate(1.45) !important;
    -webkit-backdrop-filter: blur(16px) saturate(1.45) !important;
    border: 1px solid var(--agpa-rl-border) !important;
    box-shadow: var(--agpa-rl-shadow) !important;
    text-align: left !important;
    position: relative !important;
    transition: transform 240ms cubic-bezier(0.22, 1.18, 0.36, 1), background-color 160ms ease, box-shadow 200ms ease, border-color 180ms ease !important;
  }
  [data-agpa-rl-tile="enhanced"] > :first-child{
    flex-shrink: 0 !important;
  }
  [data-agpa-rl-tile="enhanced"]:hover{
    transform: translateY(-1px) scale(1.01) !important;
    background: var(--agpa-rl-card-hover) !important;
    box-shadow: var(--agpa-rl-shadow-hover) !important;
    border-color: color-mix(in srgb, var(--foreground, #0f172a) 15%, transparent) !important;
  }
  .dark [data-agpa-rl-tile="enhanced"]:hover,
  [data-theme="dark"] [data-agpa-rl-tile="enhanced"]:hover{
    border-color: rgba(255, 255, 255, 0.18) !important;
  }
  [data-agpa-rl-tile="enhanced"]:active{
    transform: translateY(0) scale(0.985) !important;
  }
  [data-agpa-rl-tile="enhanced"] [data-agpa-rl-chevron="true"],
  [data-agpa-rl-tile="enhanced"] > svg:nth-of-type(2){
    position: static !important;
    margin-left: auto !important;
    flex-shrink: 0 !important;
    opacity: 0.45 !important;
  }
  [data-agpa-rl-section="enhanced"]{
    padding: 4px 0 !important;
    margin-inline: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    box-shadow: none !important;
    font-size: 13.5px !important;
    line-height: 1.45 !important;
  }
  [data-agpa-rl-section="enhanced"] :is(button,a,[role=button],[data-testid=subagent-node]){
    font-size: 13.5px !important;
    line-height: 1.45 !important;
  }
  @media (prefers-reduced-motion: reduce){
    [data-agpa-rl-tile="enhanced"]{
      transition: none !important;
    }
  }
  :root[data-agpa-battery-power-save="true"] [data-agpa-right-launcher="enhanced"]{
    --agpa-rl-card-bg: var(--card, var(--background, #ffffff));
    --agpa-rl-card-hover: var(--secondary, var(--card, #f4f4f5));
  }
  :root[data-agpa-battery-power-save="true"].dark [data-agpa-right-launcher="enhanced"],
  :root[data-agpa-battery-power-save="true"][data-theme="dark"] [data-agpa-right-launcher="enhanced"]{
    --agpa-rl-card-bg: var(--card, var(--background, #1c1c20));
    --agpa-rl-card-hover: var(--secondary, var(--card, #26262b));
  }
  :root[data-agpa-battery-power-save="true"] [data-agpa-rl-search="enhanced"],
  :root[data-agpa-battery-power-save="true"] [data-agpa-rl-tile="enhanced"]{
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    transition: none !important;
  }
  `;
  document.head.append(style);

  function isExcluded(el) {
    return !el || el.nodeType !== 1 || Boolean(el.closest(EXCLUDED_SELECTOR));
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasBlockingOverlay() {
    if (document.body.hasAttribute("data-agpa-plugin-disabled")) return true;
    const overlays = document.querySelectorAll(
      "[data-agpa-gemini][open],[data-agpa-library]:not([hidden]),[data-agpa-usage-dashboard]:not([hidden])",
    );
    for (const el of overlays) {
      if (isVisible(el)) return true;
    }
    return false;
  }

  function extractVisibleText(root) {
    let acc = "";
    for (const node of root.childNodes) {
      if (node.nodeType === 3) {
        acc += " " + (node.nodeValue || "");
      } else if (node.nodeType === 1) {
        const el = node;
        if (
          el.tagName === "SVG" ||
          el.tagName === "IMG" ||
          el.getAttribute("aria-hidden") === "true" ||
          el.hasAttribute("data-icon") ||
          /\b(?:material-symbols|material-icons|sr-only)\b/i.test(
            typeof el.className === "string" ? el.className : "",
          )
        ) {
          continue;
        }
        acc += " " + extractVisibleText(el);
      }
    }
    return acc.replace(/\s+/g, " ").trim();
  }

  function cleanButtonLabel(btn) {
    const aria = (btn.getAttribute("aria-label") || "").trim();
    const raw = extractVisibleText(btn);
    const stripped = raw
      .replace(
        /\b(?:chevron_right|keyboard_arrow_right|more_vert|open_in_new|arrow_forward|difference|terminal|extension|folder|description|language|chat_bubble)\b/g,
        " ",
      )
      .replace(/\s+/g, " ")
      .trim();
    return stripped || aria;
  }

  function findExpandedLauncher() {
    const inputs = document.querySelectorAll(
      "input[placeholder],input[aria-label],input[type=search]",
    );
    for (const input of inputs) {
      if (isExcluded(input) || !isVisible(input)) continue;
      const hint = `${input.getAttribute("placeholder") || ""} ${input.getAttribute("aria-label") || ""}`;
      if (!SEARCH_PLACEHOLDER_RE.test(hint)) continue;
      const inputRect = input.getBoundingClientRect();
      if (inputRect.left < window.innerWidth * 0.2) continue;

      let searchBox = input;
      const parent = input.parentElement;
      if (
        parent &&
        parent.getBoundingClientRect().height < 64 &&
        !parent.querySelector("button[aria-haspopup=menu]")
      ) {
        const pcs = getComputedStyle(parent);
        const radius = parseFloat(pcs.borderTopLeftRadius || "0");
        const hasOwnBorder = parseFloat(pcs.borderTopWidth || "0") > 0;
        if (radius >= 10 || hasOwnBorder) {
          searchBox = parent;
        }
      }

      let cur = input.parentElement;
      let launcher = null;
      let actionsContainer = null;
      let actionButtons = [];
      for (let depth = 0; cur && depth < 8; depth++, cur = cur.parentElement) {
        if (
          cur === document.body ||
          cur === document.documentElement ||
          cur.matches("[data-testid=sidebar-split]") ||
          cur.querySelector(
            "[data-testid=autoscroll-viewport],nav[role=navigation],[contenteditable=true]",
          )
        ) {
          break;
        }
        const buttons = [...cur.querySelectorAll("button,[role=button]")].filter(
          (b) =>
            !isExcluded(b) &&
            !b.closest("[data-testid=subagent-node]") &&
            ACTION_LABEL_RE.test(cleanButtonLabel(b)),
        );
        if (buttons.length >= 3) {
          launcher = cur;
          const byParent = new Map();
          for (const b of buttons) {
            const p = b.parentElement;
            if (!p) continue;
            if (!byParent.has(p)) byParent.set(p, []);
            byParent.get(p).push(b);
          }
          let bestParent = null,
            bestList = [];
          for (const [p, list] of byParent.entries()) {
            if (list.length > bestList.length) {
              bestParent = p;
              bestList = list;
            }
          }
          if (bestList.length >= 3) {
            actionsContainer = bestParent;
            actionButtons = bestList;
          }
          const text = cur.textContent || "";
          if (
            /Subagents|子代理|Background Tasks|后台任务|背景任務|Artifacts|产物|制品|成品/i.test(
              text,
            ) ||
            cur.querySelector("[data-testid=subagent-node]")
          ) {
            break;
          }
        }
      }
      if (launcher && actionsContainer && actionButtons.length >= 3) {
        return { launcher, input, searchBox, actionsContainer, actionButtons };
      }
    }
    return null;
  }

  function updateGeometry() {
    if (stopped || !activeLauncher || !activeLauncher.isConnected) return;
    const lr = activeLauncher.getBoundingClientRect();
    const narrow = lr.width > 0 && lr.width < 360;
    setAttr(activeLauncher, "data-agpa-rl-narrow", narrow ? "true" : "false");
  }

  function observeForResize(el) {
    if (!el || !resizeObserver || observedNodes.has(el)) return;
    observedNodes.add(el);
    resizeObserver.observe(el);
  }

  function enhanceExpandedLauncher(found) {
    const { launcher, input, searchBox, actionsContainer, actionButtons } = found;
    activeLauncher = launcher;
    mark(launcher, "data-agpa-right-launcher", "enhanced");
    if (searchBox) mark(searchBox, "data-agpa-rl-search", "enhanced");
    if (input) {
      if (searchBox === input) {
        mark(input, "data-agpa-rl-search-input", "enhanced");
        // Hide any absolute-positioned leading search icon sibling that previously reserved 36px of blank left padding
        const parent = input.parentElement;
        if (parent) {
          for (const sibling of parent.children) {
            if (sibling === input) continue;
            if (
              sibling.tagName === "SVG" ||
              (sibling.querySelector?.("svg") &&
                !(sibling.textContent || "").trim() &&
                !sibling.matches("button,[role=button]"))
            ) {
              mark(sibling, "data-agpa-rl-search-icon", "hidden");
            }
          }
        }
      }
    }
    mark(actionsContainer, "data-agpa-rl-actions", "enhanced");
    for (const btn of actionButtons) {
      mark(btn, "data-agpa-rl-tile", "enhanced");
      const kids = [...btn.children];
      const lastKid = kids[kids.length - 1];
      if (
        kids.length >= 2 &&
        lastKid &&
        (/^[>›❯]$|^chevron_right$/i.test((lastKid.textContent || "").trim()) ||
          (lastKid.tagName === "SVG" && btn.querySelectorAll("svg").length >= 2) ||
          (lastKid.querySelector?.("svg") &&
            !(lastKid.textContent || "").trim() &&
            btn.querySelectorAll("svg").length >= 2))
      ) {
        mark(lastKid, "data-agpa-rl-chevron", "true");
      }
    }
    const labels = launcher.querySelectorAll("h2,h3,h4,span,div,p");
    for (const node of labels) {
      if (node.childElementCount > 1) continue;
      const txt = (node.textContent || "").replace(/\d+/g, "").trim();
      if (!txt || txt.length > 24 || !SECTION_TITLE_RE.test(txt)) continue;
      if (node.closest("[data-agpa-rl-actions],[data-agpa-rl-search]"))
        continue;
      let sec = node.parentElement;
      let chosen = null;
      for (let d = 0; sec && d < 4; d++, sec = sec.parentElement) {
        if (
          sec === launcher ||
          sec.contains(actionsContainer) ||
          (searchBox && sec.contains(searchBox))
        ) {
          break;
        }
        if (
          sec.children.length >= 2 ||
          sec.querySelector("button,a,[data-testid=subagent-node]")
        ) {
          chosen = sec;
        }
      }
      if (chosen) mark(chosen, "data-agpa-rl-section", "enhanced");
    }
    observeForResize(launcher);
  }

  function apply() {
    if (stopped) return;
    try {
      if (!enabled || hasBlockingOverlay()) {
        if (!enabled) cleanAllTags();
        return;
      }
      const expanded = findExpandedLauncher();
      if (expanded) {
        enhanceExpandedLauncher(expanded);
        updateGeometry();
      } else if (activeLauncher && !activeLauncher.isConnected) {
        activeLauncher = null;
      }
    } finally {
      observer.takeRecords();
    }
  }

  function schedule() {
    if (stopped || queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      apply();
    });
  }

  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(() => updateGeometry());
  }

  const WATCH_SELECTOR = [
    "input[placeholder]",
    "input[type=search]",
    "[data-agpa-right-launcher]",
    "[data-agpa-gemini]",
    "[data-agpa-library]",
    "[data-agpa-usage-dashboard]",
    "[data-agpa-plugin-page]",
  ].join(",");

  const observer = new MutationObserver((records) => {
    if (stopped) return;
    if (globalThis.__AGPAAffectsRegion?.(records, WATCH_SELECTOR) === false) {
      return;
    }
    schedule();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      "open",
      "hidden",
      "placeholder",
      "data-agpa-plugin-disabled",
    ],
  });

  on(window, "resize", () => updateGeometry(), { passive: true });

  globalThis.__AGRightPanel = {
    version: VERSION,
    setEnabled(next) {
      enabled = next !== false;
      if (!enabled) cleanAllTags();
      else apply();
    },
    status() {
      return {
        enabled,
        hasExpandedLauncher: Boolean(activeLauncher?.isConnected),
      };
    },
    destroy() {
      stopped = true;
      observer.disconnect();
      resizeObserver?.disconnect();
      observedNodes.clear();
      for (const off of listeners) off();
      listeners.length = 0;
      cleanAllTags();
      style.remove();
      delete globalThis.__AGRightPanel;
    },
  };

  apply();
})();
