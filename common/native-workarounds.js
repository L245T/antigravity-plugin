/* Optional, reversible workarounds for known upstream Antigravity UI bugs. */
(() => {
  "use strict";
  const VERSION = "1.0.3";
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

  const STYLE_TEXT = `
    /* Allow clicking top-bar buttons in Antigravity's media lightbox over draggable macOS titlebar */
    [data-testid="media-modal"],
    [data-testid="media-modal"] *,
    [data-testid="media-modal"] button,
    [data-testid="media-modal"] [role="button"],
    [data-testid="media-modal"] a {
      -webkit-app-region: no-drag !important;
    }
  `;

  let enabled = false;
  let destroyed = false;
  let styleEl = null;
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
    if (!enabled || destroyed || event.key !== "Enter" || event.shiftKey || event.isComposing) {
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
    if (!trigger) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openMenuTrigger(trigger);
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

  function setEnabled(next) {
    const flag = next !== false;
    if (flag === enabled) return;
    enabled = flag;
    if (enabled) mountStyle();
    else {
      stopRecovery();
      unmountStyle();
    }
  }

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
      unmountStyle();
      for (const remove of listeners) remove();
      listeners.length = 0;
      delete globalThis.__AGNativeWorkarounds;
    },
  };
})();
