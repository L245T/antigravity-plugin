/* Optional, reversible workarounds for known upstream Antigravity UI bugs. */
(() => {
  "use strict";
  const VERSION = "1.0.6";
  const initialEnabled = globalThis.__AGPA_NATIVE_WORKAROUNDS__ !== false;
  delete globalThis.__AGPA_NATIVE_WORKAROUNDS__;
  if (globalThis.__AGNativeWorkarounds?.version === VERSION) {
    globalThis.__AGNativeWorkarounds.setEnabled(initialEnabled);
    return;
  }
  globalThis.__AGNativeWorkarounds?.destroy();

  const SUBMIT_LABELS = new Set([
    "submit",
    "skip",
    "allow",
    "allow once",
    "always allow",
    "approve",
    "proceed",
    "deny",
    "reject",
    "提交",
    "跳过",
    "略過",
    "允许",
    "允許",
    "仅本次允许",
    "僅本次允許",
    "始终允许",
    "始終允許",
    "同意",
    "批准",
    "继续",
    "繼續",
    "拒绝",
    "拒絕",
  ]);

  const HIDE_SNOW_RE = /^(?:hide\s*snow|隐藏飘雪|隱藏飄雪)$/i;

  const STYLE_TEXT = `
    /* Allow clicking top-bar buttons in Antigravity's media lightbox over draggable macOS titlebar */
    [data-testid="media-modal"],
    [data-testid="media-modal"] *,
    [data-testid="media-modal"] button,
    [data-testid="media-modal"] [role="button"],
    [data-testid="media-modal"] a {
      -webkit-app-region: no-drag !important;
    }
    /* Hide the seasonal "Hide snow" button on hover; reveal only on right-click in the top snow zone */
    [data-agpa-snow-toggle]:not([data-agpa-snow-revealed]) {
      opacity: 0 !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }
    [data-agpa-snow-toggle][data-agpa-snow-revealed],
    [data-agpa-snow-revealed-wrap] {
      opacity: 1 !important;
      visibility: visible !important;
      pointer-events: auto !important;
    }
    [data-agpa-snow-toggle] {
      transition: opacity 0.16s ease, visibility 0.16s ease !important;
    }
  `;

  let enabled = false;
  let destroyed = false;
  let styleEl = null;
  let snowObserver = null;
  let snowScanScheduled = false;
  let revealedSnowBtn = null;
  let revealedSnowWrap = null;
  let recoveryObserver = null;
  let recoveryTimer = null;
  let recoveryRaf = null;
  let activeRecovery = null;
  const listeners = [];

  function listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    listeners.push(() => target.removeEventListener(event, handler, options));
  }

  function isScrollable(el) {
    if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) {
      return false;
    }
    if (el.closest?.("[role=dialog],[data-agpa-gemini],aside,nav")) {
      return false;
    }
    const style = globalThis.getComputedStyle?.(el);
    if (!style) return false;
    const oy = style.overflowY;
    if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") return false;
    return el.clientHeight >= 160 && el.scrollHeight > el.clientHeight + 4;
  }

  function findScrollContainer(origin) {
    let cur = origin?.nodeType === 1 ? origin : origin?.parentElement;
    while (cur && cur !== document.body) {
      if (isScrollable(cur)) return cur;
      cur = cur.parentElement;
    }
    let best = null;
    let bestArea = 0;
    const root = document.querySelector("main") || document.body;
    if (!root || typeof root.querySelectorAll !== "function") return null;
    for (const el of root.querySelectorAll("div,section,main")) {
      if (!isScrollable(el)) continue;
      const area = el.clientWidth * el.clientHeight;
      if (area > bestArea) {
        bestArea = area;
        best = el;
      }
    }
    return best;
  }

  function findLastContentRect(scroller) {
    if (!scroller || typeof scroller.getBoundingClientRect !== "function") {
      return null;
    }
    const walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
    let node;
    let lastEl = null;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest?.("script,style,textarea,[contenteditable=true]")) continue;
      lastEl = parent;
    }
    if (!lastEl || typeof lastEl.getBoundingClientRect !== "function") return null;
    const rect = lastEl.getBoundingClientRect();
    return rect && (rect.width > 0 || rect.height > 0) ? rect : null;
  }

  function recoverScroll(scroller, state = {}) {
    if (!enabled || destroyed || !scroller || !scroller.isConnected) return false;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    let adjusted = false;

    // 1. If a confirmation card unmounted while user was near the bottom and scrollHeight shrank,
    //    re-clamp cleanly to the bottom so newly streamed lines stay in view.
    if (
      state.wasNearBottom &&
      typeof state.prevScrollHeight === "number" &&
      state.prevScrollHeight - scroller.scrollHeight >= 60
    ) {
      const distance = maxScroll - scroller.scrollTop;
      if (distance > 16 || scroller.scrollTop > maxScroll) {
        scroller.scrollTop = maxScroll;
        adjusted = true;
      }
    }

    // 2. If the last visible text node ended up completely above the scroller viewport
    //    (leaving the visible pane blank after card collapse/rerender), bring it back into view.
    const scrollerRect =
      typeof scroller.getBoundingClientRect === "function"
        ? scroller.getBoundingClientRect()
        : null;
    const lastRect = findLastContentRect(scroller);
    if (
      scrollerRect &&
      scrollerRect.height > 80 &&
      lastRect &&
      lastRect.bottom < scrollerRect.top + 32 &&
      scroller.scrollTop > 0
    ) {
      const deltaAbove = scrollerRect.top - lastRect.bottom;
      const targetPadding = Math.min(180, Math.round(scroller.clientHeight * 0.45));
      scroller.scrollTop = Math.max(0, scroller.scrollTop - deltaAbove - targetPadding);
      adjusted = true;
    }

    if (typeof state.prevScrollHeight === "number") {
      state.prevScrollHeight = Math.min(state.prevScrollHeight, scroller.scrollHeight);
    }
    return adjusted;
  }

  function stopRecovery() {
    if (recoveryObserver) {
      recoveryObserver.disconnect();
      recoveryObserver = null;
    }
    if (recoveryTimer) {
      clearTimeout(recoveryTimer);
      recoveryTimer = null;
    }
    if (recoveryRaf) {
      cancelAnimationFrame(recoveryRaf);
      recoveryRaf = null;
    }
    activeRecovery = null;
  }

  function beginRecovery(origin) {
    if (!enabled || destroyed) return;
    const scroller = findScrollContainer(origin);
    if (!scroller) return;
    stopRecovery();
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const state = {
      scroller,
      prevScrollHeight: scroller.scrollHeight,
      wasNearBottom: maxScroll - scroller.scrollTop <= 220,
    };
    activeRecovery = state;

    const runCheck = () => {
      if (!activeRecovery || activeRecovery !== state) return;
      recoverScroll(state.scroller, state);
    };

    const scheduleCheck = () => {
      if (recoveryRaf) return;
      recoveryRaf = requestAnimationFrame(() => {
        recoveryRaf = null;
        runCheck();
      });
    };

    recoveryObserver = new MutationObserver(scheduleCheck);
    recoveryObserver.observe(scroller, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    scheduleCheck();
    recoveryTimer = setTimeout(stopRecovery, 2000);
  }

  function isPromptActionButton(button) {
    if (!button || button.closest?.("[role=dialog],[data-agpa-gemini]")) {
      return false;
    }
    const label = (button.textContent || "")
      .replace(/[↵⏎↩\s]+/g, " ")
      .trim()
      .toLowerCase();
    return SUBMIT_LABELS.has(label);
  }

  function handleClick(event) {
    if (!enabled || destroyed) return;
    const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    const button = target?.closest?.("button,[role=button]");
    if (!button || !isPromptActionButton(button)) return;
    beginRecovery(button);
  }

  function handleKeyDown(event) {
    if (!enabled || destroyed) return;
    if (event.key === "Escape" && revealedSnowBtn) {
      dismissSnowButton();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) {
      return;
    }
    const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (!target || target.closest?.("[role=dialog],[data-agpa-gemini]")) return;
    // Detect Enter pressed while focused inside an inline prompt/choice card (outside main composer)
    if (target.closest?.("[role=radiogroup],[role=listbox]")) {
      beginRecovery(target);
    }
  }

  function isExcludedButton(btn, excludeEl) {
    if (!btn || btn.disabled) return true;
    if (excludeEl && (btn === excludeEl || excludeEl.contains?.(btn))) {
      return true;
    }
    return false;
  }

  function queryAll(root, selector) {
    if (!root) return [];
    if (typeof root.querySelectorAll === "function") {
      return [...root.querySelectorAll(selector)];
    }
    if (typeof root.querySelector === "function") {
      const hit = root.querySelector(selector);
      return hit ? [hit] : [];
    }
    return [];
  }

  function findRowMenuTrigger(row, excludeEl = null) {
    if (!row) return null;
    const direct = queryAll(
      row,
      'button[aria-haspopup="menu"],[role=button][aria-haspopup="menu"]',
    ).find((btn) => !isExcludedButton(btn, excludeEl));
    if (direct) return direct;
    const labeled = queryAll(
      row,
      'button[data-testid*="more"],button[data-testid*="menu"],button[aria-label*="more" i],button[aria-label*="menu" i],button[aria-label*="options" i],button[title*="more" i],button[title*="更多"]',
    ).find((btn) => !isExcludedButton(btn, excludeEl));
    if (labeled) return labeled;
    const buttons = queryAll(row, "button").filter(
      (btn) => !isExcludedButton(btn, excludeEl),
    );
    const dotted = buttons.find((btn) => {
      const circles = btn.querySelectorAll?.("svg circle");
      if (circles && circles.length === 3) return true;
      const path = btn.querySelector?.("svg path")?.getAttribute?.("d") || "";
      return /M480-160|M12\s+8/i.test(path);
    });
    if (dotted) return dotted;
    if (
      row.matches?.("[data-testid=conversation-row-sidebar]") &&
      buttons.length >= 2
    ) {
      return buttons[buttons.length - 1];
    }
    return null;
  }

  function findProjectMenuTrigger(header, target = header) {
    let cur = header;
    for (let depth = 0; depth < 4 && cur && cur !== document.body; depth++) {
      if (!target || cur === target || cur.contains?.(target) || depth === 0) {
        const trigger = findRowMenuTrigger(cur, header);
        if (trigger) return trigger;
      }
      const parent = cur.parentElement;
      if (!parent || parent === document.body) break;
      const headers = parent.querySelectorAll?.("[data-testid=project-header]");
      if (headers && headers.length > 1) break;
      if (parent.querySelector?.("[data-testid=conversation-row-sidebar]")) {
        // Still allow checking the section wrapper itself if the target is on the project header bar
        const directTrigger = findRowMenuTrigger(
          parent.firstElementChild?.contains?.(header)
            ? parent.firstElementChild
            : parent,
          header,
        );
        if (
          directTrigger &&
          !directTrigger.closest?.("[data-testid=conversation-row-sidebar]")
        ) {
          return directTrigger;
        }
        break;
      }
      cur = parent;
    }
    return null;
  }

  function openMenuTrigger(trigger) {
    if (!trigger) return;
    if (trigger.getAttribute?.("aria-expanded") === "true") return;
    if (typeof globalThis.PointerEvent === "function") {
      trigger.dispatchEvent?.(
        new globalThis.PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          button: 0,
        }),
      );
    }
    if (trigger.getAttribute?.("aria-expanded") !== "true") {
      trigger.click?.();
    }
  }

  function isHideSnowButton(el) {
    if (!el || el.nodeType !== 1) return false;
    if (!el.matches?.("button,[role=button]")) return false;
    if (el.closest?.("[role=dialog],[data-agpa-gemini]")) return false;
    const text = (el.textContent || "")
      .replace(/[×✕✖\s]+/g, " ")
      .trim();
    if (HIDE_SNOW_RE.test(text)) return true;
    const aria = (
      el.getAttribute?.("aria-label") ||
      el.getAttribute?.("title") ||
      ""
    ).trim();
    return HIDE_SNOW_RE.test(aria);
  }

  function scanSnowButtons() {
    if (!enabled || destroyed || !document.body) return [];
    const found = [];
    for (const btn of queryAll(document.body, "button,[role=button]")) {
      if (isHideSnowButton(btn)) {
        if (!btn.hasAttribute?.("data-agpa-snow-toggle")) {
          btn.setAttribute?.("data-agpa-snow-toggle", "");
        }
        found.push(btn);
      } else if (btn.hasAttribute?.("data-agpa-snow-toggle")) {
        btn.removeAttribute?.("data-agpa-snow-toggle");
        btn.removeAttribute?.("data-agpa-snow-revealed");
      }
    }
    if (revealedSnowBtn && !revealedSnowBtn.isConnected) {
      dismissSnowButton();
    }
    return found;
  }

  function scheduleSnowScan() {
    if (!enabled || destroyed || snowScanScheduled) return;
    snowScanScheduled = true;
    queueMicrotask(() => {
      snowScanScheduled = false;
      scanSnowButtons();
    });
  }

  function dismissSnowButton() {
    revealedSnowBtn?.removeAttribute?.("data-agpa-snow-revealed");
    revealedSnowWrap?.removeAttribute?.("data-agpa-snow-revealed-wrap");
    revealedSnowBtn = null;
    revealedSnowWrap = null;
  }

  function revealSnowButton(btn) {
    if (!btn) return;
    if (revealedSnowBtn && revealedSnowBtn !== btn) dismissSnowButton();
    btn.setAttribute?.("data-agpa-snow-toggle", "");
    btn.setAttribute?.("data-agpa-snow-revealed", "");
    revealedSnowBtn = btn;
    const parent = btn.parentElement;
    if (
      parent &&
      parent !== document.body &&
      parent.childElementCount === 1 &&
      !parent.querySelector?.("[contenteditable=true],textarea,canvas")
    ) {
      parent.setAttribute?.("data-agpa-snow-revealed-wrap", "");
      revealedSnowWrap = parent;
    }
  }

  function clearSnowWorkaround() {
    dismissSnowButton();
    if (snowObserver) {
      snowObserver.disconnect();
      snowObserver = null;
    }
    if (!document.body) return;
    for (const el of queryAll(
      document.body,
      "[data-agpa-snow-toggle],[data-agpa-snow-revealed],[data-agpa-snow-revealed-wrap]",
    )) {
      el.removeAttribute?.("data-agpa-snow-toggle");
      el.removeAttribute?.("data-agpa-snow-revealed");
      el.removeAttribute?.("data-agpa-snow-revealed-wrap");
    }
  }

  function expandToComposerShell(innerCard) {
    let bestEl = innerCard;
    let bestRect = innerCard?.getBoundingClientRect?.();
    if (!bestRect || bestRect.width < 120) return null;
    // Include the outer rounded composer shell when it wraps the workspace/project bar
    // ("本机 / project / 本地检出") directly above the text input.
    let cur = bestEl.parentElement;
    for (let depth = 0; depth < 3 && cur && cur !== document.body; depth++) {
      const r = cur.getBoundingClientRect?.();
      if (!r) break;
      const fitsShell =
        r.width <= bestRect.width + 48 &&
        r.height <= bestRect.height + 76 &&
        r.height < 400 &&
        r.top <= bestRect.top &&
        r.bottom >= bestRect.bottom - 2;
      if (!fitsShell) break;
      if (
        cur.querySelector?.("[data-agpa-snow-toggle]") ||
        cur.querySelector?.("canvas")
      ) {
        // Only climb past the snow wrapper if a child bar sits directly above bestEl
        const prev = bestEl.previousElementSibling;
        const prevRect = prev?.getBoundingClientRect?.();
        if (
          prevRect &&
          prevRect.height >= 24 &&
          prevRect.height <= 64 &&
          prevRect.width >= bestRect.width * 0.7 &&
          Math.abs(prevRect.bottom - bestRect.top) <= 12 &&
          prev.querySelector?.("button,[role=button]") &&
          !prev.querySelector?.("[data-agpa-snow-toggle],canvas")
        ) {
          return {
            left: Math.min(bestRect.left, prevRect.left),
            right: Math.max(bestRect.right, prevRect.right),
            top: prevRect.top,
            bottom: bestRect.bottom,
            width: Math.max(bestRect.width, prevRect.width),
            height: bestRect.bottom - prevRect.top,
          };
        }
        break;
      }
      bestEl = cur;
      bestRect = r;
      cur = cur.parentElement;
    }
    return bestRect;
  }

  function findComposerRectNear(btn) {
    let cur = btn?.parentElement;
    for (let depth = 0; depth < 8 && cur && cur !== document.body; depth++) {
      const editor = cur.querySelector?.(
        "[contenteditable=true],textarea,[data-testid=model-selector-trigger]",
      );
      if (editor) {
        let card = editor;
        while (
          card.parentElement &&
          card.parentElement !== cur &&
          card.parentElement !== document.body
        ) {
          const parent = card.parentElement;
          const r = parent.getBoundingClientRect?.();
          if (r && r.height > 40 && r.height < 360 && r.width > 200) {
            card = parent;
            if (
              parent.querySelector?.("[data-testid=model-selector-trigger]") &&
              parent.querySelector?.("[contenteditable=true],textarea")
            ) {
              return expandToComposerShell(parent);
            }
          } else {
            break;
          }
        }
        const expanded = expandToComposerShell(card);
        if (expanded) return expanded;
      }
      cur = cur.parentElement;
    }
    const trigger = document.querySelector?.(
      "[data-testid=model-selector-trigger]",
    );
    if (trigger) {
      let box = trigger.parentElement;
      for (let depth = 0; depth < 6 && box && box !== document.body; depth++) {
        if (box.querySelector?.("[contenteditable=true],textarea")) {
          const expanded = expandToComposerShell(box);
          if (expanded) return expanded;
        }
        box = box.parentElement;
      }
    }
    return null;
  }

  function findWorkspaceBarTop(composerRect) {
    if (!composerRect || !document.body) return composerRect?.top ?? null;
    let topEdge = composerRect.top;
    // Detect the workspace/project header bar ("本机 / project / 本地检出") sitting directly
    // above the text input regardless of wrapper nesting depth or shared snow canvas containers.
    const candidates = queryAll(
      document.body,
      "[data-testid=project-selector-trigger],button,[role=button]",
    );
    for (const el of candidates) {
      if (el.hasAttribute?.("data-agpa-snow-toggle")) continue;
      const r = el.getBoundingClientRect?.();
      if (!r || r.width <= 0 || r.height <= 0 || r.height > 48) continue;
      const withinX =
        r.left >= composerRect.left - 16 && r.right <= composerRect.right + 16;
      const directlyAbove =
        r.bottom >= composerRect.top - 16 &&
        r.bottom <= composerRect.top + 16 &&
        r.top >= composerRect.top - 84;
      if (!withinX || !directlyAbove) continue;
      // Climb to the bar row wrapper to include its top padding/border
      let barTop = r.top - 10;
      let p = el.parentElement;
      for (let d = 0; d < 3 && p && p !== document.body; d++) {
        const pr = p.getBoundingClientRect?.();
        if (
          pr &&
          pr.height >= r.height &&
          pr.height <= 64 &&
          pr.bottom <= composerRect.top + 16 &&
          pr.top >= composerRect.top - 90
        ) {
          barTop = Math.min(barTop, pr.top);
          p = p.parentElement;
        } else {
          break;
        }
      }
      topEdge = Math.min(topEdge, barTop);
    }
    return topEdge;
  }

  function isTargetInComposerHeaderBar(target) {
    let cur = target;
    for (let depth = 0; depth < 4 && cur && cur !== document.body; depth++) {
      const r = cur.getBoundingClientRect?.();
      if (r && r.height > 76) break;
      if (
        cur.querySelector?.("[data-testid=project-selector-trigger]") &&
        !cur.querySelector?.("[data-agpa-snow-toggle]")
      ) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isInSnowAnimationZone(event, btn) {
    if (
      typeof event.clientX !== "number" ||
      typeof event.clientY !== "number"
    ) {
      return false;
    }
    const x = event.clientX;
    const y = event.clientY;
    const btnRect = btn.getBoundingClientRect?.();
    const composerRect = findComposerRectNear(btn);

    // Check any nearby snow canvas sitting directly above or overlapping the composer top
    let canvasRect = null;
    if (document.body) {
      for (const canvas of queryAll(document.body, "canvas")) {
        const r = canvas.getBoundingClientRect?.();
        if (!r || r.width < 120 || r.height < 20) continue;
        if (composerRect) {
          const overlapsX =
            r.right >= composerRect.left - 40 &&
            r.left <= composerRect.right + 40;
          const nearTop =
            r.bottom >= composerRect.top - 24 &&
            r.top <= composerRect.top + 24;
          if (overlapsX && nearTop) {
            canvasRect = r;
            break;
          }
        } else if (
          btnRect &&
          r.left <= btnRect.right + 20 &&
          r.right >= btnRect.left - 20 &&
          r.top <= btnRect.bottom + 40 &&
          r.bottom >= btnRect.top - 40
        ) {
          canvasRect = r;
          break;
        }
      }
    }

    if (composerRect) {
      const topBoundary = findWorkspaceBarTop(composerRect);
      const zoneLeft = canvasRect
        ? Math.min(canvasRect.left, composerRect.left)
        : composerRect.left;
      const zoneRight = canvasRect
        ? Math.max(canvasRect.right, composerRect.right)
        : composerRect.right;
      const btnTop =
        btnRect && btnRect.height > 0 ? btnRect.top - 16 : topBoundary - 96;
      const zoneTop = canvasRect
        ? Math.min(canvasRect.top, btnTop)
        : Math.min(btnTop, topBoundary - 110);
      const zoneBottom = topBoundary - 2;
      return x >= zoneLeft && x <= zoneRight && y >= zoneTop && y <= zoneBottom;
    }

    if (canvasRect) {
      return (
        x >= canvasRect.left &&
        x <= canvasRect.right &&
        y >= canvasRect.top &&
        y <= canvasRect.bottom
      );
    }

    if (btnRect && btnRect.width > 0 && btnRect.height > 0) {
      return (
        x >= btnRect.left - 24 &&
        x <= btnRect.right + 24 &&
        y >= btnRect.top - 24 &&
        y <= btnRect.bottom + 64
      );
    }
    return false;
  }

  function handlePointerDown(event) {
    if (!enabled || destroyed || !revealedSnowBtn) return;
    if (event.button === 2) return;
    const target =
      event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (
      target &&
      (target === revealedSnowBtn || revealedSnowBtn.contains?.(target))
    ) {
      return;
    }
    dismissSnowButton();
  }

  function handleContextMenu(event) {
    if (!enabled || destroyed) return;
    const target =
      event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (!target || target.closest?.("input,textarea,[contenteditable=true]")) {
      return;
    }
    let trigger = null;
    const convoRow = target.closest?.("[data-testid=conversation-row-sidebar]");
    if (convoRow) {
      trigger = findRowMenuTrigger(convoRow, null);
    } else {
      const projectHeader = target.closest?.("[data-testid=project-header]");
      if (projectHeader) {
        trigger = findProjectMenuTrigger(projectHeader, target);
      } else {
        const section = target.closest?.("[data-sidebar-section-drop-id]");
        const header = section?.querySelector?.("[data-testid=project-header]");
        if (header) {
          trigger = findProjectMenuTrigger(header, target);
        }
      }
    }
    if (trigger) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openMenuTrigger(trigger);
      return;
    }

    // Right-click inside the top snow animation area above the composer reveals "Hide snow"
    if (
      target.closest?.(
        "button,[role=button],[data-testid=project-selector-trigger],a,code,pre,img,video",
      ) ||
      isTargetInComposerHeaderBar(target) ||
      globalThis.getSelection?.()?.toString?.().trim()
    ) {
      return;
    }
    const snowButtons = scanSnowButtons();
    const matchedSnow = snowButtons.find((btn) =>
      isInSnowAnimationZone(event, btn),
    );
    if (!matchedSnow) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    revealSnowButton(matchedSnow);
  }

  function handleUserScroll() {
    if (activeRecovery) stopRecovery();
  }

  function mountStyle() {
    if (styleEl?.isConnected) return;
    styleEl = document.createElement("style");
    styleEl.id = "agpa-native-workarounds-styles";
    styleEl.textContent = STYLE_TEXT;
    document.head.append(styleEl);
  }

  function unmountStyle() {
    styleEl?.remove();
    styleEl = null;
  }

  function mountSnowObserver() {
    if (snowObserver || !document.body || typeof MutationObserver !== "function")
      return;
    scanSnowButtons();
    snowObserver = new MutationObserver(() => scheduleSnowScan());
    snowObserver.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }

  function setEnabled(next) {
    const flag = next !== false;
    if (flag === enabled) return;
    enabled = flag;
    if (enabled) {
      mountStyle();
      mountSnowObserver();
    } else {
      stopRecovery();
      clearSnowWorkaround();
      unmountStyle();
    }
  }

  listen(document, "pointerdown", handlePointerDown, true);
  listen(document, "click", handleClick, true);
  listen(document, "keydown", handleKeyDown, true);
  listen(document, "contextmenu", handleContextMenu, true);
  listen(window, "wheel", handleUserScroll, { capture: true, passive: true });
  listen(window, "touchstart", handleUserScroll, { capture: true, passive: true });

  setEnabled(initialEnabled);

  globalThis.__AGNativeWorkarounds = {
    version: VERSION,
    setEnabled,
    recoverScroll,
    status() {
      return {
        version: VERSION,
        enabled,
        styleInstalled: !!styleEl?.isConnected,
      };
    },
    destroy() {
      destroyed = true;
      stopRecovery();
      clearSnowWorkaround();
      unmountStyle();
      for (const remove of listeners) remove();
      listeners.length = 0;
      delete globalThis.__AGNativeWorkarounds;
    },
  };
})();
