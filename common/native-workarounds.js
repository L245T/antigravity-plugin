/* Optional, reversible workarounds for known upstream Antigravity UI bugs. */
(() => {
  "use strict";
  const VERSION = "1.1.21";
  const initialEnabled = globalThis.__AGPA_NATIVE_WORKAROUNDS__ !== false;
  delete globalThis.__AGPA_NATIVE_WORKAROUNDS__;
  const initialFunctionalEnabled =
    globalThis.__AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__ !== false;
  delete globalThis.__AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__;
  const initialPowerSaveEnabled =
    globalThis.__AGPA_BATTERY_POWER_SAVE__ !== false;
  const initialPowerState = globalThis.__AGPA_POWER_STATE__ || null;
  if (globalThis.__AGNativeWorkarounds?.version === VERSION) {
    if (initialPowerState) {
      globalThis.__AGNativeWorkarounds.setPowerState?.(initialPowerState);
    }
    globalThis.__AGNativeWorkarounds.setPowerSaveEnabled?.(
      initialPowerSaveEnabled,
    );
    globalThis.__AGNativeWorkarounds.setFunctionalEnabled?.(
      initialFunctionalEnabled,
    );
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

  const HIDE_SNOW_RE =
    /^(?:hide\s*(?:snow|seasonal\s*touches)|隐藏(?:飘雪|季节(?:性)?装饰|节日装饰)|隱藏(?:飄雪|季節(?:性)?裝飾|節日裝飾))$/i;

  const LOCAL_MACHINE_LABEL_RE =
    /^(?:[·•]\s*)?(?:this\s+computer|此计算机|本机|这台电脑|此电脑|這部電腦|這台電腦|此電腦|本機|このコンピューター|このコンピュータ|이\s*컴퓨터|dieser\s+computer|cet\s+ordinateur|este\s+equipo|este\s+ordenador|этот\s+компьютер)$/i;
  const SUBTITLE_SEPARATOR_RE = /^[·•\s]+$/;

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
    canvas[data-agpa-snow-power-save="battery"],
    canvas[data-agpa-snow-power-save="paused"] {
      will-change: auto !important;
    }
    /* Hide premature turn-end action bar (copy/fork/feedback/timestamp/turn badge/duration) while blocking background tasks or subagents are still running; allow normal turn completion when only long-lived daemon tasks remain */
    :root:not([data-agpa-bg-daemon-only="true"]) [data-testid="cascade-system-message-toolbar"]:has([data-testid="idle-status-text"])
      > div:not([data-testid="idle-status-text"]):not(:has([data-testid="idle-status-text"])) {
      display: none !important;
    }
    /* Sidebar: hide redundant "This computer" label on local projects and restore full project name width */
    [data-testid="project-header"][data-location-id="local"] [data-testid="project-header-machine"],
    [data-testid="project-header"][data-agpa-local-project-header="true"] [data-testid="project-header-machine"] {
      display: none !important;
    }
    [data-testid="project-header"][data-location-id="local"] [data-testid="project-header-name"],
    [data-testid="project-header"][data-agpa-local-project-header="true"] [data-testid="project-header-name"] {
      max-width: none !important;
      flex-shrink: 1 !important;
    }
    /* Sidebar: hide redundant "This computer" label on local conversation subtitles while keeping remote/cloud labels */
    [data-agpa-local-machine-hidden="true"],
    [data-agpa-local-subtitle-hidden="true"] {
      display: none !important;
    }
    /* Sidebar: prevent body-portaled overlay-scrollbar transparent track from stealing hover/clicks from sidebar rows and triggering 35Hz flicker */
    body > [data-testid="overlay-scrollbar"]:not([data-dragging="true"]) {
      pointer-events: none !important;
    }
    body > [data-testid="overlay-scrollbar"] > [data-testid="overlay-scrollbar-thumb"] {
      pointer-events: auto !important;
    }
    /* Chat nested scrollbars: flatten 3rd-level nested vertical scrollers inside an already-scrollable step/tool group so users never fight 3 stacked scrollbars */
    [data-agpa-nested-scroll-flattened="true"] {
      max-height: none !important;
      overflow-y: visible !important;
      mask-image: none !important;
      -webkit-mask-image: none !important;
    }
    /* Keep 2nd-level nested scrollers visually quiet instead of stacking heavy scrollbars alongside the main chat scrollbar */
    [data-agpa-nested-scroller="true"] {
      scrollbar-width: thin !important;
      scrollbar-color: transparent transparent !important;
      overscroll-behavior-y: auto !important;
    }
    [data-agpa-nested-scroller="true"]:hover,
    [data-agpa-nested-scroller="true"]:focus-within {
      scrollbar-color: color-mix(in srgb, var(--foreground, #0a0a0c) 24%, transparent) transparent !important;
    }
    [data-agpa-nested-scroller="true"]::-webkit-scrollbar {
      width: 5px !important;
      height: 5px !important;
    }
    [data-agpa-nested-scroller="true"]::-webkit-scrollbar-track {
      background: transparent !important;
    }
    [data-agpa-nested-scroller="true"]::-webkit-scrollbar-thumb {
      background: transparent !important;
      border-radius: 999px !important;
    }
    [data-agpa-nested-scroller="true"]:hover::-webkit-scrollbar-thumb,
    [data-agpa-nested-scroller="true"]:focus-within::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, var(--foreground, #0a0a0c) 24%, transparent) !important;
    }
    /* Dialog inline form rows: prevent short CJK field labels (e.g. "位置" in Create Project modal) from wrapping vertically beside full-width controls */
    [role="dialog"] label:not([class*="agpa-"]):not(:has(p, div, input, button, select, textarea)):has(+ button, + [role="combobox"], + select, + input, + div > button, + div > [role="combobox"], + div > select, + div > input),
    [role="dialog"] [data-agpa-nowrap-label="true"] {
      white-space: nowrap !important;
      flex-shrink: 0 !important;
      word-break: keep-all !important;
    }
  `;

  const POWER_SAVE_STYLE_TEXT = `
    /* REQ-006 (A): Degrade heavy GPU backdrop-filter glass surfaces to solid native card fills on battery */
    :root[data-agpa-battery-power-save="true"] .surface-glass,
    :root[data-agpa-battery-power-save="true"] .surface-composer > .surface-composer-card,
    :root[data-agpa-battery-power-save="true"] .agy-fastpick.surface-glass,
    :root[data-agpa-battery-power-save="true"] .quick-input-widget.surface-glass,
    :root[data-agpa-battery-power-save="true"] [class*="backdrop-blur"],
    :root[data-agpa-battery-power-save="true"] .agpa-flow-live-banner,
    :root[data-agpa-battery-power-save="true"] .agpa-gemini-first-load,
    :root[data-agpa-battery-power-save="true"] .agpa-pet-install-backdrop {
      -webkit-backdrop-filter: none !important;
      backdrop-filter: none !important;
    }
    :root[data-agpa-battery-power-save="true"] body[data-agy-theme] .surface-glass,
    :root[data-agpa-battery-power-save="true"] body[data-agy-theme] .surface-composer > .surface-composer-card,
    :root[data-agpa-battery-power-save="true"] body[data-agy-theme] .agy-fastpick.surface-glass,
    :root[data-agpa-battery-power-save="true"] body[data-agy-theme] .quick-input-widget.surface-glass {
      background-color: var(--card, var(--background)) !important;
    }
    /* REQ-006 (B): Silence infinite decorative repaint animations on battery while keeping low-frequency 2.2Hz stepped liveness feedback */
    @keyframes agpa-battery-dot-step {
      0% {
        background-color: currentColor;
        transform: scale(1.06);
      }
      25% {
        background-color: color-mix(in srgb, currentColor 52%, transparent);
        transform: scale(0.92);
      }
      50% {
        background-color: color-mix(in srgb, currentColor 22%, transparent);
        transform: scale(0.76);
      }
      75% {
        background-color: color-mix(in srgb, currentColor 22%, transparent);
        transform: scale(0.76);
      }
      100% {
        background-color: currentColor;
        transform: scale(1.06);
      }
    }
    @keyframes agpa-battery-caret-step {
      0% {
        stroke-opacity: 1;
      }
      50% {
        stroke-opacity: 0.25;
      }
      100% {
        stroke-opacity: 1;
      }
    }
    @keyframes agpa-battery-ellipsis-step {
      0% {
        clip-path: inset(0 100% 0 0);
      }
      25% {
        clip-path: inset(0 66.7% 0 0);
      }
      50% {
        clip-path: inset(0 33.3% 0 0);
      }
      75% {
        clip-path: inset(0 0 0 0);
      }
      100% {
        clip-path: inset(0 100% 0 0);
      }
    }
    :root[data-agpa-battery-power-save="true"] [data-agent-state-dot],
    :root[data-agpa-battery-power-save="true"].no-animations [data-agent-state-dot] {
      animation: agpa-battery-dot-step 1.8s steps(1, end) infinite !important;
      will-change: auto !important;
    }
    :root[data-agpa-battery-power-save="true"] [data-testid="status-loading-spinner"] > [data-agent-state-dot]:nth-child(1) {
      animation-delay: 0s !important;
    }
    :root[data-agpa-battery-power-save="true"] [data-testid="status-loading-spinner"] > [data-agent-state-dot]:nth-child(2) {
      animation-delay: -1.35s !important;
    }
    :root[data-agpa-battery-power-save="true"] [data-testid="status-loading-spinner"] > [data-agent-state-dot]:nth-child(3) {
      animation-delay: -0.45s !important;
    }
    :root[data-agpa-battery-power-save="true"] [data-testid="status-loading-spinner"] > [data-agent-state-dot]:nth-child(4) {
      animation-delay: -0.9s !important;
    }
    :root[data-agpa-battery-power-save="true"] [data-agent-state-caret],
    :root[data-agpa-battery-power-save="true"].no-animations [data-agent-state-caret] {
      animation: agpa-battery-caret-step 1.4s steps(1, end) infinite !important;
      will-change: auto !important;
    }
    :root[data-agpa-battery-power-save="true"] .animate-shimmer-text {
      display: inline-flex !important;
      align-items: baseline !important;
      flex-wrap: nowrap !important;
      width: auto !important;
      max-width: 100% !important;
      min-width: 0 !important;
      white-space: nowrap !important;
      color: var(--muted-foreground, color-mix(in srgb, var(--foreground, currentColor) 58%, transparent)) !important;
      opacity: 0.68 !important;
    }
    :root[data-agpa-battery-power-save="true"] .animate-shimmer-text > .shimmer-text-mask,
    :root[data-agpa-battery-power-save="true"] .animate-shimmer-text > .shimmer-text-mask > .shimmer-text-track {
      display: contents !important;
      animation: none !important;
      -webkit-mask-image: none !important;
      mask-image: none !important;
      will-change: auto !important;
    }
    :root[data-agpa-battery-power-save="true"] .animate-shimmer-text > .shimmer-text-mask > .shimmer-text-track > .shimmer-text-content {
      display: block !important;
      width: auto !important;
      max-width: 100% !important;
      min-width: 0 !important;
      flex: 0 1 auto !important;
      transform: none !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      white-space: nowrap !important;
      animation: none !important;
      -webkit-mask-image: none !important;
      mask-image: none !important;
      will-change: auto !important;
    }
    :root[data-agpa-battery-power-save="true"] .animate-shimmer-text::after {
      content: "...";
      display: inline-block;
      flex-shrink: 0 !important;
      margin-left: 0.12em;
      letter-spacing: 0.04em;
      vertical-align: baseline;
      white-space: nowrap;
      clip-path: inset(0 100% 0 0);
      animation: agpa-battery-ellipsis-step 1.8s steps(1, end) infinite !important;
      will-change: auto !important;
    }
    @media (prefers-reduced-motion: reduce) {
      :root[data-agpa-battery-power-save="true"] [data-agent-state-dot],
      :root[data-agpa-battery-power-save="true"].no-animations [data-agent-state-dot],
      :root[data-agpa-battery-power-save="true"] [data-agent-state-caret],
      :root[data-agpa-battery-power-save="true"].no-animations [data-agent-state-caret],
      :root[data-agpa-battery-power-save="true"] .animate-shimmer-text::after {
        animation: none !important;
      }
      :root[data-agpa-battery-power-save="true"] .animate-shimmer-text::after {
        clip-path: inset(0 0 0 0);
      }
    }
    :root[data-agpa-battery-power-save="true"] .animate-pulse,
    :root[data-agpa-battery-power-save="true"] .animate-pulse-strong,
    :root[data-agpa-battery-power-save="true"] .animate-color-pulse,
    :root[data-agpa-battery-power-save="true"] .animate-bg-color-pulse,
    :root[data-agpa-battery-power-save="true"] .animate-unread-ping,
    :root[data-agpa-battery-power-save="true"] .animate-nudge-bounce,
    :root[data-agpa-battery-power-save="true"] .skeleton-shimmer,
    :root[data-agpa-battery-power-save="true"] .agpa-flow-banner:not([data-tone="warn"])::after,
    :root[data-agpa-battery-power-save="true"] .agpa-flow-live-banner::after,
    :root[data-agpa-battery-power-save="true"] .agpa-teamwork-badge::after,
    :root[data-agpa-battery-power-save="true"] .agpa-bg-task-badge::after {
      animation: none !important;
      will-change: auto !important;
    }
  `;

  const BATTERY_SNOW_FRAME_MS = 33;
  const BACKGROUND_AC_FRAME_MS = 84;
  const MAX_VIRTUAL_STEP_MS = 34;

  let enabled = false;
  let functionalEnabled = false;
  let powerSaveEnabled = false;
  let destroyed = false;
  const patchedCancelTargets = new Map();
  let lastSubmitGesture = { mode: "composer", altKey: false, at: 0 };
  let styleEl = null;
  let powerSaveStyleEl = null;
  let addedNoAnimationsClass = false;
  let snowObserver = null;
  let snowScanScheduled = false;
  let localLocationScanScheduled = false;
  let revealedSnowBtn = null;
  let revealedSnowWrap = null;
  let recoveryObserver = null;
  let recoveryTimer = null;
  let recoveryRaf = null;
  let recoveryCheckTimers = [];
  let recoveryScrollCleanup = null;
  let activeRecovery = null;
  const listeners = [];

  let powerState = {
    onBattery: initialPowerState?.onBattery === true,
    hasBattery: initialPowerState?.hasBattery === true,
    percent:
      typeof initialPowerState?.percent === "number"
        ? initialPowerState.percent
        : null,
    source: String(initialPowerState?.source || "unknown"),
    platform: String(initialPowerState?.platform || ""),
  };
  let windowFocused =
    typeof document?.hasFocus === "function" ? document.hasFocus() : true;
  let rafHookInstalled = false;
  let origRAF = null;
  let origCAF = null;
  let nextVirtualRafId = 900000000;
  let activeRafFrame = null;
  let lastSnowRunAt = 0;
  let lastRealTs = 0;
  let lastVirtualTs = 0;
  let snowRafCallbacks = new WeakSet();
  const pendingSnowTimers = new Map();
  const pausedSnowHandles = new Map();
  const hookedContexts = new Map();
  let batteryCleanup = null;

  function listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    listeners.push(() => target.removeEventListener(event, handler, options));
  }

  const CHAT_VIEWPORT_SEL = '[data-testid="autoscroll-viewport"]';
  const NON_CHAT_SCROLL_EXCLUDE_SEL =
    '[role="dialog"],[data-agpa-gemini],[data-agpa-right-panel],[data-agpa-usage-ui],[data-agpa-library-ui],[data-sidebar-scroll-container],[data-testid="sidebar-navigation-items"],[role="navigation"],aside,nav';
  const SIDEBAR_DESCENDANT_SEL =
    '[data-testid="conversation-row-sidebar"],[data-testid="project-header"],[data-sidebar-scroll-container]';

  function isNonChatScrollContainer(el) {
    if (!el || el.nodeType !== 1) return true;
    if (
      el.matches?.(NON_CHAT_SCROLL_EXCLUDE_SEL) ||
      el.closest?.(NON_CHAT_SCROLL_EXCLUDE_SEL)
    ) {
      return true;
    }
    if (el.querySelector?.(SIDEBAR_DESCENDANT_SEL)) {
      return true;
    }
    return false;
  }

  function isSidebarRowSelected(row) {
    if (!row || row.nodeType !== 1) return false;
    if (
      row.getAttribute?.("data-selected") === "true" ||
      row.getAttribute?.("aria-current") === "page" ||
      row.getAttribute?.("aria-selected") === "true"
    ) {
      return true;
    }
    return Boolean(
      row.querySelector?.(
        '[data-selected="true"],[aria-current="page"],[aria-selected="true"]',
      ),
    );
  }

  function findChatViewport() {
    const vp = document.querySelector?.(CHAT_VIEWPORT_SEL);
    if (vp && vp.nodeType === 1 && !isNonChatScrollContainer(vp)) {
      return vp;
    }
    return null;
  }

  function isScrollable(el) {
    if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) {
      return false;
    }
    if (isNonChatScrollContainer(el)) {
      return false;
    }
    const style = globalThis.getComputedStyle?.(el);
    if (!style) return false;
    const oy = style.overflowY;
    if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") return false;
    return el.clientHeight >= 160 && el.scrollHeight > el.clientHeight + 4;
  }

  function findScrollContainer(origin, { strictChatOnly = false } = {}) {
    if (strictChatOnly) {
      const vp = findChatViewport();
      if (vp) return isScrollable(vp) ? vp : null;
      const convView = document.querySelector?.('[data-testid="conversation-view"]');
      if (convView && !isNonChatScrollContainer(convView)) {
        if (isScrollable(convView)) return convView;
        if (typeof convView.querySelectorAll === "function") {
          for (const el of convView.querySelectorAll("div,section")) {
            if (isScrollable(el)) return el;
          }
        }
      }
      return null;
    }
    let cur = origin?.nodeType === 1 ? origin : origin?.parentElement;
    while (cur && cur !== document.body) {
      if (isScrollable(cur)) return cur;
      cur = cur.parentElement;
    }
    const preferred = findChatViewport();
    if (preferred) {
      return isScrollable(preferred) ? preferred : null;
    }
    let best = null;
    let bestArea = 0;
    const root =
      document.querySelector?.('[data-testid="conversation-view"],main') ||
      document.body;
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
    let lastRect = null;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (
        parent.closest?.(
          "script,style,textarea,[contenteditable=true],[hidden],[aria-hidden=true]",
        )
      ) {
        continue;
      }
      if (typeof parent.getBoundingClientRect !== "function") continue;
      const rect = parent.getBoundingClientRect();
      if (rect && (rect.width > 0 || rect.height > 0)) {
        lastRect = rect;
      }
    }
    return lastRect;
  }

  function recoverScroll(scroller, state = {}) {
    if (!enabled || destroyed || !scroller || !scroller.isConnected) return false;
    if (scroller.nodeType === 1 && isNonChatScrollContainer(scroller)) {
      return false;
    }
    const mode =
      state.mode === "composer"
        ? "composer"
        : state.mode === "switch"
          ? "switch"
          : "card";
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (mode === "switch") {
      if (maxScroll > 0 && maxScroll - scroller.scrollTop > 24) {
        state.applyingScroll = true;
        scroller.scrollTop = maxScroll;
        state.applyingScroll = false;
        return true;
      }
      return false;
    }
    let adjusted = false;
    const scrollerRect =
      typeof scroller.getBoundingClientRect === "function"
        ? scroller.getBoundingClientRect()
        : null;
    const initialLastRect = findLastContentRect(scroller);
    const orphanTopLimit =
      scrollerRect && scrollerRect.height > 80
        ? scrollerRect.top + Math.min(180, Math.round(scrollerRect.height * 0.3))
        : null;

    // 1. In card mode, if a confirmation/question card unmounted while user was near the bottom
    //    and scrollHeight shrank, clamp overscroll or re-anchor to bottom ONLY if doing so
    //    won't push the last line into an orphan top void.
    if (
      mode === "card" &&
      state.wasNearBottom &&
      typeof state.prevScrollHeight === "number" &&
      state.prevScrollHeight - scroller.scrollHeight >= 60
    ) {
      const overscrolled = scroller.scrollTop > maxScroll;
      const deltaToBottom = maxScroll - scroller.scrollTop;
      const projectedBottom =
        initialLastRect && scrollerRect
          ? initialLastRect.bottom - deltaToBottom
          : null;
      const wouldOrphanTop =
        projectedBottom !== null &&
        orphanTopLimit !== null &&
        projectedBottom < orphanTopLimit;
      if (overscrolled || (deltaToBottom > 16 && !wouldOrphanTop)) {
        state.applyingScroll = true;
        scroller.scrollTop = maxScroll;
        state.applyingScroll = false;
        adjusted = true;
      }
    }

    // 2. If the last visible text node ended up completely above the viewport (blank screen after
    //    sending a message or collapsing a card), or in card mode pinned near the very top edge
    //    with a large blank spacer below it while hidden messages sit above, scroll back up.
    const lastRect = adjusted ? findLastContentRect(scroller) : initialLastRect;
    const topThreshold =
      mode === "composer"
        ? scrollerRect && scrollerRect.height > 80
          ? scrollerRect.top + 32
          : null
        : orphanTopLimit;
    if (
      scrollerRect &&
      scrollerRect.height > 80 &&
      lastRect &&
      topThreshold !== null &&
      lastRect.bottom < topThreshold &&
      scroller.scrollTop > 0
    ) {
      const targetBottom =
        mode === "composer"
          ? scrollerRect.top +
            Math.min(220, Math.round(scrollerRect.height * 0.38))
          : scrollerRect.top +
            Math.min(280, Math.round(scrollerRect.height * 0.55));
      const shiftUp = Math.max(0, targetBottom - lastRect.bottom);
      if (shiftUp > 12) {
        state.applyingScroll = true;
        scroller.scrollTop = Math.max(0, scroller.scrollTop - shiftUp);
        state.applyingScroll = false;
        adjusted = true;
      }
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
    if (recoveryScrollCleanup) {
      recoveryScrollCleanup();
      recoveryScrollCleanup = null;
    }
    if (recoveryTimer) {
      clearTimeout(recoveryTimer);
      recoveryTimer = null;
    }
    for (const id of recoveryCheckTimers) {
      clearTimeout(id);
    }
    recoveryCheckTimers = [];
    if (recoveryRaf) {
      cancelAnimationFrame(recoveryRaf);
      recoveryRaf = null;
    }
    activeRecovery = null;
  }

  function beginRecovery(origin, options = {}) {
    if (!enabled || destroyed) return;
    const mode =
      options.mode === "composer"
        ? "composer"
        : options.mode === "switch"
          ? "switch"
          : "card";
    const isSwitch = mode === "switch";
    const initialViewport = isSwitch ? findChatViewport() : null;
    const scroller = isSwitch
      ? initialViewport && isScrollable(initialViewport)
        ? initialViewport
        : null
      : findScrollContainer(origin);
    if (!isSwitch && !scroller) return;
    stopRecovery();
    const maxScroll = scroller
      ? Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      : 0;
    const state = {
      scroller,
      mode,
      clickedRow: options.clickedRow || null,
      prevViewport: initialViewport,
      prevFirstChild: initialViewport?.firstElementChild || null,
      prevLastChild: initialViewport?.lastElementChild || null,
      prevChildCount: initialViewport?.childElementCount ?? 0,
      prevScrollHeight: scroller
        ? scroller.scrollHeight
        : (initialViewport?.scrollHeight ?? 0),
      sawViewportDetach: !initialViewport,
      switchConfirmed: !initialViewport,
      wasNearBottom: scroller ? maxScroll - scroller.scrollTop <= 220 : true,
      applyingScroll: false,
      observedTarget: null,
    };
    activeRecovery = state;

    const scheduleCheck = () => {
      if (recoveryRaf) return;
      recoveryRaf = requestAnimationFrame(() => {
        recoveryRaf = null;
        runCheck();
      });
    };

    const bindScrollerEvents = (target) => {
      if (recoveryScrollCleanup) {
        recoveryScrollCleanup();
        recoveryScrollCleanup = null;
      }
      if (!target || typeof target.addEventListener !== "function") return;
      const onScroll = () => {
        if (!activeRecovery || activeRecovery !== state || state.applyingScroll) {
          return;
        }
        scheduleCheck();
      };
      const onUserScroll = () => {
        if (activeRecovery === state) stopRecovery();
      };
      target.addEventListener("scroll", onScroll, { passive: true });
      target.addEventListener("wheel", onUserScroll, { passive: true });
      target.addEventListener("touchmove", onUserScroll, { passive: true });
      if (isSwitch) {
        target.addEventListener("pointerdown", onUserScroll, { passive: true });
      }
      recoveryScrollCleanup = () => {
        target.removeEventListener?.("scroll", onScroll);
        target.removeEventListener?.("wheel", onUserScroll);
        target.removeEventListener?.("touchmove", onUserScroll);
        if (isSwitch) {
          target.removeEventListener?.("pointerdown", onUserScroll);
        }
      };
    };

    const observeForState = (target, opts) => {
      if (!recoveryObserver || !target || state.observedTarget === target) return;
      try {
        recoveryObserver.disconnect();
        recoveryObserver.observe(target, opts);
        state.observedTarget = target;
      } catch {}
    };

    const getSwitchWaitRoot = () =>
      document.querySelector?.('[data-testid="sidebar-split"]') || document.body;

    const runCheck = () => {
      if (!activeRecovery || activeRecovery !== state) return;
      if (isSwitch) {
        const currentVp = findChatViewport();
        if (!currentVp) {
          state.sawViewportDetach = true;
          state.scroller = null;
          bindScrollerEvents(null);
          observeForState(getSwitchWaitRoot(), {
            subtree: true,
            childList: true,
          });
          return;
        }
        if (!state.switchConfirmed) {
          const viewportReplaced =
            state.sawViewportDetach ||
            (state.prevViewport && currentVp !== state.prevViewport);
          const contentChanged =
            currentVp.firstElementChild !== state.prevFirstChild ||
            currentVp.lastElementChild !== state.prevLastChild ||
            (currentVp.childElementCount ?? 0) !== state.prevChildCount ||
            Math.abs((currentVp.scrollHeight || 0) - state.prevScrollHeight) >= 40;
          const rowNowSelected = Boolean(
            state.clickedRow && isSidebarRowSelected(state.clickedRow),
          );
          const endpointsReplaced = Boolean(
            state.prevFirstChild &&
              currentVp.firstElementChild &&
              currentVp.firstElementChild !== state.prevFirstChild &&
              currentVp.lastElementChild !== state.prevLastChild,
          );
          if (
            viewportReplaced ||
            (rowNowSelected && contentChanged) ||
            endpointsReplaced
          ) {
            state.switchConfirmed = true;
          } else {
            observeForState(getSwitchWaitRoot(), {
              subtree: true,
              childList: true,
            });
            return;
          }
        }
        if (state.scroller !== currentVp) {
          state.scroller = currentVp;
          bindScrollerEvents(currentVp);
        }
        observeForState(currentVp, {
          subtree: true,
          childList: true,
          characterData: true,
        });
        if (!isScrollable(currentVp)) return;
        recoverScroll(currentVp, state);
        return;
      }
      recoverScroll(state.scroller, state);
    };

    recoveryObserver = new MutationObserver(scheduleCheck);
    if (isSwitch) {
      observeForState(getSwitchWaitRoot(), {
        subtree: true,
        childList: true,
      });
    } else {
      observeForState(scroller, {
        subtree: true,
        childList: true,
        characterData: true,
      });
      bindScrollerEvents(scroller);
    }
    scheduleCheck();
    if (isSwitch) {
      recoveryCheckTimers.push(
        setTimeout(runCheck, 60),
        setTimeout(runCheck, 180),
        setTimeout(runCheck, 420),
        setTimeout(runCheck, 850),
      );
      recoveryTimer = setTimeout(stopRecovery, 1600);
    } else {
      recoveryCheckTimers.push(
        setTimeout(runCheck, 120),
        setTimeout(runCheck, 360),
      );
      recoveryTimer = setTimeout(stopRecovery, 2500);
    }
  }

  function isComposerSendButton(button) {
    if (!button || button.disabled) return false;
    if (button.closest?.("[role=dialog],[data-agpa-gemini]")) return false;
    if (button.closest?.('[data-testid="queued-messages-card"]')) return true;
    if (!isInComposerSubmitZone(button)) return false;
    if (
      button.hasAttribute?.("data-agpa-context-budget") ||
      button.hasAttribute?.("data-agpa-speed-pill") ||
      button.closest?.("[data-agpa-context-ui],[data-agpa-model-ui]")
    ) {
      return false;
    }
    if (button.getAttribute?.("type") === "submit") return true;
    const testId = (button.getAttribute?.("data-testid") || "").toLowerCase();
    if (testId.includes("send")) return true;
    const sig = [
      button.getAttribute?.("aria-label") || "",
      button.getAttribute?.("title") || "",
      button.textContent || "",
    ]
      .join(" ")
      .trim()
      .toLowerCase();
    return /\b(?:send|send now)\b|(?:发送|發送|立即发送|立即發送)/i.test(sig);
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

  function readQueuedMessageStrategy(fiber) {
    let rawPref;
    let sendImmediatelyByDefault;
    let node = fiber;
    const inspectContextValue = (val) => {
      if (!val || typeof val !== "object") return;
      if (rawPref === undefined && typeof val.getState === "function") {
        try {
          const st = val.getState();
          if (st && typeof st.getPrefValue === "function") {
            const p = st.getPrefValue("queuedMessageDeliveryStrategy");
            if (p !== undefined) rawPref = p;
          }
        } catch {}
      }
      if (
        sendImmediatelyByDefault === undefined &&
        typeof val.get === "function"
      ) {
        try {
          const ic = val.get("inputComponent");
          if (ic && typeof ic === "object") {
            sendImmediatelyByDefault = ic.sendImmediatelyByDefault === true;
          }
        } catch {}
      }
    };
    for (let depth = 0; node && depth < 64; node = node.return, depth++) {
      inspectContextValue(node.memoizedProps?.value);
      let dep = node.dependencies?.firstContext;
      for (let d = 0; dep && d < 24; dep = dep.next, d++) {
        inspectContextValue(dep.memoizedValue);
      }
      if (rawPref === 1 || rawPref === 2) return rawPref;
    }
    if (rawPref === 1 || rawPref === 2) return rawPref;
    return sendImmediatelyByDefault === true ? 1 : 2;
  }

  function shouldPreserveActiveQuestion(fiber) {
    if (!functionalEnabled || destroyed) return false;
    const freshGesture = Date.now() - lastSubmitGesture.at < 1500;
    if (freshGesture && lastSubmitGesture.mode === "send-now") return false;
    const pref = readQueuedMessageStrategy(fiber);
    const effective =
      freshGesture && lastSubmitGesture.altKey
        ? pref === 2
          ? 1
          : 2
        : pref;
    return effective === 2;
  }

  function installQuestionQueueGuardOnDeps(depsObj, fiber) {
    if (
      !depsObj ||
      typeof depsObj !== "object" ||
      typeof depsObj.sendMessage !== "function" ||
      typeof depsObj.appendOptimisticUserMessage !== "function" ||
      !("inputControls" in depsObj) ||
      typeof depsObj.cancelActiveQuestionBeforeSend !== "function"
    ) {
      return false;
    }
    const existing = patchedCancelTargets.get(depsObj);
    if (existing) {
      existing.fiber = fiber;
      return true;
    }
    const orig = depsObj.cancelActiveQuestionBeforeSend;
    const desc = Object.getOwnPropertyDescriptor(
      depsObj,
      "cancelActiveQuestionBeforeSend",
    );
    if (desc && desc.configurable === false) return false;
    if (patchedCancelTargets.size > 24) {
      const oldestKey = patchedCancelTargets.keys().next().value;
      const oldest = patchedCancelTargets.get(oldestKey);
      patchedCancelTargets.delete(oldestKey);
      if (oldest) {
        try {
          Object.defineProperty(oldestKey, "cancelActiveQuestionBeforeSend", {
            configurable: true,
            enumerable: true,
            writable: true,
            value: oldest.orig,
          });
        } catch {}
      }
    }
    const record = { orig, fiber };
    patchedCancelTargets.set(depsObj, record);
    try {
      Object.defineProperty(depsObj, "cancelActiveQuestionBeforeSend", {
        configurable: true,
        enumerable: true,
        get() {
          const entry = patchedCancelTargets.get(depsObj);
          if (!entry) return orig;
          return shouldPreserveActiveQuestion(entry.fiber)
            ? undefined
            : entry.orig;
        },
        set(next) {
          const entry = patchedCancelTargets.get(depsObj);
          if (entry) entry.orig = next;
        },
      });
      return true;
    } catch {
      patchedCancelTargets.delete(depsObj);
      return false;
    }
  }

  function patchComposerDepsInFiber(startEl) {
    if (!functionalEnabled || destroyed || !startEl || typeof startEl !== "object") {
      return 0;
    }
    const fiberKey = Object.keys(startEl).find((k) =>
      k.startsWith("__reactFiber$"),
    );
    if (!fiberKey) return 0;
    let patched = 0;
    let node = startEl[fiberKey];
    for (let depth = 0; node && depth < 48; node = node.return, depth++) {
      for (const rootHook of [
        node.memoizedState,
        node.alternate?.memoizedState,
      ]) {
        let hook = rootHook;
        for (let h = 0; hook && h < 80; hook = hook.next, h++) {
          const ms = hook.memoizedState;
          const candidate = Array.isArray(ms) ? ms[0] : ms;
          if (installQuestionQueueGuardOnDeps(candidate, node)) {
            patched++;
          }
        }
      }
    }
    return patched;
  }

  function scanComposerQueueGuards(originEl = null) {
    if (!functionalEnabled || destroyed) return 0;
    let patched = 0;
    if (originEl) {
      patched += patchComposerDepsInFiber(originEl);
    }
    if (document.body) {
      const composers = queryAll(
        document.body,
        '[contenteditable="true"][role="combobox"], .surface-composer, [data-testid="aux-pane-floating-composer"]',
      );
      for (const el of composers) {
        patched += patchComposerDepsInFiber(el);
      }
    }
    return patched;
  }

  function restoreComposerQueueGuards() {
    for (const [depsObj, entry] of patchedCancelTargets.entries()) {
      try {
        Object.defineProperty(depsObj, "cancelActiveQuestionBeforeSend", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: entry.orig,
        });
      } catch {}
    }
    patchedCancelTargets.clear();
  }

  function isVoiceControlTarget(target) {
    return Boolean(
      target?.closest?.(
        '[data-tooltip-id="input-send-button-record-tooltip"], [data-testid*="voice"], button[aria-label*="Record" i], button[aria-label*="录音"], button[aria-label*="錄音"]',
      ),
    );
  }

  function isInComposerSubmitZone(target) {
    if (isVoiceControlTarget(target)) return false;
    return Boolean(
      target?.closest?.(
        '.surface-composer, [data-testid="aux-pane-floating-composer"], [contenteditable="true"][role="combobox"]',
      ),
    );
  }

  function handleClick(event) {
    if (destroyed) return;
    const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (functionalEnabled && target) {
      if (target.closest?.('[data-testid="queued-messages-card"]')) {
        lastSubmitGesture = { mode: "send-now", altKey: false, at: Date.now() };
      } else if (isInComposerSubmitZone(target)) {
        lastSubmitGesture = {
          mode: "composer",
          altKey: Boolean(event.altKey),
          at: Date.now(),
        };
        scanComposerQueueGuards(target);
      }
    }
    if (!enabled) return;
    const sidebarRow = target?.closest?.(
      '[data-testid="conversation-row-sidebar"],[data-sidebar-row-id]',
    );
    if (
      sidebarRow &&
      !sidebarRow.closest?.("[role=dialog],[data-agpa-gemini]") &&
      !target?.closest?.(
        '[data-testid="conversation-row-menu-button"],[aria-haspopup="menu"],input,textarea,[contenteditable="true"]',
      )
    ) {
      if (!isSidebarRowSelected(sidebarRow)) {
        beginRecovery(null, { mode: "switch", clickedRow: sidebarRow });
      }
      return;
    }
    const choiceOption = target?.closest?.(
      "[role=radio],[role=option],[role=menuitemradio]",
    );
    if (
      choiceOption &&
      !choiceOption.closest?.("[role=dialog],[data-agpa-gemini]") &&
      choiceOption.closest?.("[role=radiogroup],[role=listbox]")
    ) {
      beginRecovery(choiceOption);
      return;
    }
    const button = target?.closest?.("button,[role=button]");
    if (!button) return;
    if (isPromptActionButton(button)) {
      beginRecovery(button, { mode: "card" });
      return;
    }
    if (isComposerSendButton(button)) {
      beginRecovery(button, { mode: "composer" });
    }
  }

  function handleKeyDown(event) {
    if (destroyed) return;
    if (enabled && event.key === "Escape" && revealedSnowBtn) {
      dismissSnowButton();
      return;
    }
    const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (
      activeRecovery &&
      (event.key === "PageUp" ||
        event.key === "PageDown" ||
        event.key === "Home" ||
        event.key === "End" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown") &&
      !target?.closest?.('input,textarea,[contenteditable="true"]')
    ) {
      stopRecovery();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) {
      return;
    }
    if (!target || target.closest?.("[role=dialog],[data-agpa-gemini]")) return;
    const inComposer = isInComposerSubmitZone(target);
    if (functionalEnabled && inComposer) {
      lastSubmitGesture = {
        mode: "composer",
        altKey: Boolean(event.altKey),
        at: Date.now(),
      };
      scanComposerQueueGuards(target);
    }
    if (!enabled) return;
    if (inComposer) {
      beginRecovery(target, { mode: "composer" });
      return;
    }
    // Detect Enter pressed while focused inside an inline prompt/choice card (outside main composer)
    if (target.closest?.("[role=radiogroup],[role=listbox]")) {
      beginRecovery(target, { mode: "card" });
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

  function extractVisibleButtonText(el) {
    if (!el) return "";
    if (el.childNodes && el.childNodes.length > 0) {
      let out = "";
      for (const node of el.childNodes) {
        if (node.nodeType === 3) {
          out += node.nodeValue || "";
        } else if (node.nodeType === 1) {
          if (
            node.getAttribute?.("aria-hidden") === "true" ||
            node.tagName === "SVG" ||
            node.tagName === "svg" ||
            node.classList?.contains?.("material-symbols-outlined") ||
            node.classList?.contains?.("material-icons")
          ) {
            continue;
          }
          out += extractVisibleButtonText(node);
        }
      }
      return out;
    }
    return el.textContent || "";
  }

  function isHideSnowButton(el) {
    if (!el || el.nodeType !== 1) return false;
    if (!el.matches?.("button,[role=button]")) return false;
    if (el.closest?.("[role=dialog],[data-agpa-gemini]")) return false;
    if (el.getAttribute?.("data-testid") === "holiday-frost-dismiss-button") {
      return true;
    }
    const text = extractVisibleButtonText(el)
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
    if ((!enabled && !powerSaveEnabled) || destroyed || !document.body) {
      return [];
    }
    const found = [];
    for (const btn of queryAll(document.body, "button,[role=button]")) {
      if (isHideSnowButton(btn)) {
        if (enabled && !btn.hasAttribute?.("data-agpa-snow-toggle")) {
          btn.setAttribute?.("data-agpa-snow-toggle", "");
        } else if (!enabled && btn.hasAttribute?.("data-agpa-snow-toggle")) {
          btn.removeAttribute?.("data-agpa-snow-toggle");
          btn.removeAttribute?.("data-agpa-snow-revealed");
        }
        found.push(btn);
      } else if (btn.hasAttribute?.("data-agpa-snow-toggle")) {
        btn.removeAttribute?.("data-agpa-snow-toggle");
        btn.removeAttribute?.("data-agpa-snow-revealed");
      }
    }
    if (revealedSnowBtn && (!enabled || !revealedSnowBtn.isConnected)) {
      dismissSnowButton();
    }
    if (powerSaveEnabled) {
      syncSnowCanvases(found);
    }
    return found;
  }

  function getSnowPowerMode() {
    if (!powerSaveEnabled || destroyed) return "native";
    if (document.hidden === true || document.visibilityState === "hidden") {
      return "paused";
    }
    if (powerState.onBattery) {
      return windowFocused ? "battery" : "paused";
    }
    return windowFocused ? "native" : "background";
  }

  function isLikelySnowCanvas(canvas, snowButtons) {
    if (!canvas || canvas.nodeType !== 1) return false;
    if (canvas.closest?.("[role=dialog],[data-agpa-gemini],.model")) {
      return false;
    }
    if (
      canvas.closest?.(
        '[data-testid="holiday-snow-overlay"], [data-testid="holiday-frost-overlay"]',
      )
    ) {
      return true;
    }
    if (!snowButtons || snowButtons.length === 0) return false;
    const rect = canvas.getBoundingClientRect?.();
    for (const btn of snowButtons) {
      let cur = btn.parentElement;
      for (let depth = 0; depth < 6 && cur && cur !== document.body; depth++) {
        if (cur.contains?.(canvas)) return true;
        cur = cur.parentElement;
      }
      if (!rect || rect.width < 120 || rect.height < 20) continue;
      const composerRect = findComposerRectNear(btn);
      if (composerRect) {
        const overlapsX =
          rect.right >= composerRect.left - 40 &&
          rect.left <= composerRect.right + 40;
        const nearTop =
          rect.bottom >= composerRect.top - 24 &&
          rect.top <= composerRect.top + 120;
        if (overlapsX && nearTop) return true;
      }
      const btnRect = btn.getBoundingClientRect?.();
      if (
        btnRect &&
        btnRect.width > 0 &&
        rect.left <= btnRect.right + 24 &&
        rect.right >= btnRect.left - 24 &&
        rect.top <= btnRect.bottom + 80 &&
        rect.bottom >= btnRect.top - 40
      ) {
        return true;
      }
    }
    return false;
  }

  function hookSnowContext(canvas) {
    if (!canvas || typeof canvas.getContext !== "function") return;
    let ctx;
    let methodNames = null;
    try {
      ctx = canvas.getContext("2d");
      if (ctx) {
        methodNames = ["clearRect", "fillRect", "arc", "fill"];
      } else {
        ctx = canvas.getContext("webgl2") || canvas.getContext("webgl");
        if (ctx) {
          methodNames = ["clear", "drawArrays", "drawElements"];
        }
      }
    } catch {
      return;
    }
    if (!ctx || !methodNames || hookedContexts.has(ctx)) return;
    const originals = new Map();
    for (const name of methodNames) {
      if (typeof ctx[name] !== "function") continue;
      const orig = ctx[name];
      originals.set(name, orig);
      ctx[name] = function wrappedSnowDraw(...args) {
        if (activeRafFrame) activeRafFrame.drewSnow = true;
        return orig.apply(this, args);
      };
    }
    if (originals.size > 0) {
      hookedContexts.set(ctx, originals);
    }
  }

  function syncSnowCanvasPowerAttrs() {
    if (!document.body) return;
    const mode = getSnowPowerMode();
    for (const canvas of queryAll(document.body, "canvas[data-agpa-snow-canvas]")) {
      if (mode === "native") {
        canvas.removeAttribute?.("data-agpa-snow-power-save");
      } else {
        canvas.setAttribute?.("data-agpa-snow-power-save", mode);
      }
    }
  }

  function syncSnowCanvases(snowButtons) {
    if (!powerSaveEnabled || destroyed || !document.body) return;
    const matched = new Set();
    for (const canvas of queryAll(document.body, "canvas")) {
      if (isLikelySnowCanvas(canvas, snowButtons)) {
        matched.add(canvas);
        if (!canvas.hasAttribute?.("data-agpa-snow-canvas")) {
          canvas.setAttribute?.("data-agpa-snow-canvas", "");
        }
        hookSnowContext(canvas);
      } else if (canvas.hasAttribute?.("data-agpa-snow-canvas")) {
        canvas.removeAttribute?.("data-agpa-snow-canvas");
        canvas.removeAttribute?.("data-agpa-snow-power-save");
      }
    }
    if (matched.size > 0) {
      installSnowRafHook();
      syncSnowCanvasPowerAttrs();
    }
  }

  function nowMs() {
    return typeof globalThis.performance?.now === "function"
      ? globalThis.performance.now()
      : Date.now();
  }

  function nextSnowTimestamp(realTs) {
    const raw = Number.isFinite(realTs) ? realTs : nowMs();
    if (!lastRealTs) {
      lastRealTs = raw;
      lastVirtualTs = raw;
      return raw;
    }
    const realDelta = raw - lastRealTs;
    lastRealTs = raw;
    if (realDelta <= 0) {
      lastVirtualTs += 1;
      return lastVirtualTs;
    }
    lastVirtualTs += Math.min(realDelta, MAX_VIRTUAL_STEP_MS);
    return lastVirtualTs;
  }

  function invokeTrackedFrame(cb, ts, isSnow) {
    const prevFrame = activeRafFrame;
    const frame = { cb, drewSnow: isSnow, scheduled: [] };
    activeRafFrame = frame;
    try {
      if (isSnow) lastSnowRunAt = nowMs();
      cb(isSnow ? nextSnowTimestamp(ts) : ts);
    } finally {
      activeRafFrame = prevFrame;
      if (frame.drewSnow) {
        if (!lastRealTs && Number.isFinite(ts)) {
          lastRealTs = ts;
          lastVirtualTs = ts;
        }
        snowRafCallbacks.add(cb);
        for (const childCb of frame.scheduled) {
          snowRafCallbacks.add(childCb);
        }
      }
    }
  }

  function scheduleSnowCallback(cb) {
    const id = ++nextVirtualRafId;
    const mode = getSnowPowerMode();
    if (mode === "paused") {
      pausedSnowHandles.set(id, cb);
      return id;
    }
    if (mode === "native" || !origRAF) {
      const entry = { timer: null, raf: 0, cb };
      pendingSnowTimers.set(id, entry);
      entry.raf = (origRAF || globalThis.requestAnimationFrame).call(
        globalThis,
        (ts) => {
          pendingSnowTimers.delete(id);
          invokeTrackedFrame(cb, ts, true);
        },
      );
      return id;
    }
    const targetInterval =
      mode === "battery" ? BATTERY_SNOW_FRAME_MS : BACKGROUND_AC_FRAME_MS;
    const elapsed = lastSnowRunAt ? nowMs() - lastSnowRunAt : targetInterval;
    const delay = Math.max(16, Math.round(targetInterval - elapsed));
    const entry = { timer: null, raf: 0, cb };
    pendingSnowTimers.set(id, entry);
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (!pendingSnowTimers.has(id)) return;
      if (getSnowPowerMode() === "paused") {
        pendingSnowTimers.delete(id);
        pausedSnowHandles.set(id, cb);
        return;
      }
      entry.raf = origRAF.call(globalThis, (ts) => {
        pendingSnowTimers.delete(id);
        invokeTrackedFrame(cb, ts, true);
      });
    }, delay);
    return id;
  }

  function flushPendingTimersToNative() {
    if (destroyed || getSnowPowerMode() !== "native" || !origRAF) return;
    for (const [id, entry] of [...pendingSnowTimers.entries()]) {
      if (!entry.timer) continue;
      clearTimeout(entry.timer);
      entry.timer = null;
      entry.raf = origRAF.call(globalThis, (ts) => {
        pendingSnowTimers.delete(id);
        invokeTrackedFrame(entry.cb, ts, true);
      });
    }
  }

  function resumePausedSnow(toNative = false) {
    if (destroyed && !toNative) {
      pausedSnowHandles.clear();
      return;
    }
    if (pausedSnowHandles.size === 0) return;
    if (!toNative && getSnowPowerMode() === "paused") return;
    const entries = [...pausedSnowHandles.entries()];
    pausedSnowHandles.clear();
    for (const [id, cb] of entries) {
      if (toNative || !powerSaveEnabled) {
        if (origRAF) {
          origRAF.call(globalThis, (ts) => cb(ts));
        }
      } else {
        const entry = { timer: null, raf: 0, cb };
        pendingSnowTimers.set(id, entry);
        entry.raf = origRAF.call(globalThis, (ts) => {
          pendingSnowTimers.delete(id);
          invokeTrackedFrame(cb, ts, true);
        });
      }
    }
  }

  function installSnowRafHook() {
    if (rafHookInstalled || typeof globalThis.requestAnimationFrame !== "function") {
      return;
    }
    origRAF = globalThis.requestAnimationFrame;
    origCAF = globalThis.cancelAnimationFrame;
    rafHookInstalled = true;

    globalThis.requestAnimationFrame = function agpaRequestAnimationFrame(cb) {
      if (typeof cb !== "function") {
        return origRAF.call(globalThis, cb);
      }
      if (activeRafFrame) {
        activeRafFrame.scheduled.push(cb);
      }
      const isSnow =
        powerSaveEnabled &&
        !destroyed &&
        (snowRafCallbacks.has(cb) || activeRafFrame?.drewSnow === true);
      if (isSnow) {
        snowRafCallbacks.add(cb);
        return scheduleSnowCallback(cb);
      }
      return origRAF.call(globalThis, (ts) => {
        invokeTrackedFrame(cb, ts, false);
      });
    };

    globalThis.cancelAnimationFrame = function agpaCancelAnimationFrame(id) {
      if (pausedSnowHandles.delete(id)) return;
      const pending = pendingSnowTimers.get(id);
      if (pending) {
        pendingSnowTimers.delete(id);
        if (pending.timer) clearTimeout(pending.timer);
        if (pending.raf && origCAF) origCAF.call(globalThis, pending.raf);
        return;
      }
      if (origCAF) return origCAF.call(globalThis, id);
    };
  }

  function uninstallSnowPowerSaver({ resumeNative = false } = {}) {
    const pendingEntries = [...pendingSnowTimers.values()];
    pendingSnowTimers.clear();
    for (const entry of pendingEntries) {
      if (entry.timer) clearTimeout(entry.timer);
      if (entry.raf && origCAF) origCAF.call(globalThis, entry.raf);
      if (resumeNative && origRAF && typeof entry.cb === "function") {
        origRAF.call(globalThis, (ts) => entry.cb(ts));
      }
    }
    if (resumeNative) {
      resumePausedSnow(true);
    } else {
      pausedSnowHandles.clear();
    }

    for (const [ctx, originals] of hookedContexts.entries()) {
      for (const [name, fn] of originals.entries()) {
        try {
          ctx[name] = fn;
        } catch {}
      }
    }
    hookedContexts.clear();
    snowRafCallbacks = new WeakSet();
    lastSnowRunAt = 0;
    lastRealTs = 0;
    lastVirtualTs = 0;

    if (rafHookInstalled) {
      if (origRAF) globalThis.requestAnimationFrame = origRAF;
      if (origCAF) globalThis.cancelAnimationFrame = origCAF;
      rafHookInstalled = false;
      origRAF = null;
      origCAF = null;
    }

    if (document.body) {
      for (const canvas of queryAll(
        document.body,
        "canvas[data-agpa-snow-canvas],canvas[data-agpa-snow-power-save]",
      )) {
        canvas.removeAttribute?.("data-agpa-snow-canvas");
        canvas.removeAttribute?.("data-agpa-snow-power-save");
      }
    }
  }

  function requestDaemonPowerRefresh() {
    if (typeof globalThis.__agpaAppSettings !== "function") return;
    try {
      const requestId =
        typeof globalThis.crypto?.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : "00000000-0000-4000-8000-000000000000";
      globalThis.__agpaAppSettings(
        JSON.stringify({ requestId, action: "refreshPower", value: true }),
      );
    } catch {}
  }

  function mountBatteryHint() {
    if (
      batteryCleanup ||
      typeof globalThis.navigator?.getBattery !== "function"
    ) {
      return;
    }
    let cancelled = false;
    let attached = null;
    const onChargingChange = () => {
      if (destroyed) return;
      requestDaemonPowerRefresh();
      if (
        powerState.source === "unknown" &&
        attached &&
        typeof attached.charging === "boolean"
      ) {
        setPowerState({
          ...powerState,
          onBattery: !attached.charging,
          hasBattery: true,
          source: "navigator-battery-hint",
        });
      }
    };
    globalThis.navigator
      .getBattery()
      .then((battery) => {
        if (cancelled || destroyed || !battery) return;
        attached = battery;
        battery.addEventListener?.("chargingchange", onChargingChange);
      })
      .catch(() => {});
    batteryCleanup = () => {
      cancelled = true;
      attached?.removeEventListener?.("chargingchange", onChargingChange);
      attached = null;
    };
  }

  function isGlobalPowerSaveActive() {
    return Boolean(powerSaveEnabled && powerState.onBattery && !destroyed);
  }

  function syncGlobalPowerSaveState() {
    const active = isGlobalPowerSaveActive();
    const root = document.documentElement;
    if (root) {
      if (active) {
        if (root.getAttribute?.("data-agpa-battery-power-save") !== "true") {
          root.setAttribute?.("data-agpa-battery-power-save", "true");
        }
        if (root.classList && !root.classList.contains("no-animations")) {
          root.classList.add("no-animations");
          addedNoAnimationsClass = true;
        }
      } else {
        root.removeAttribute?.("data-agpa-battery-power-save");
        if (addedNoAnimationsClass) {
          root.classList?.remove("no-animations");
          addedNoAnimationsClass = false;
        }
      }
    }
    if (active) {
      if (!powerSaveStyleEl?.isConnected && document.head) {
        powerSaveStyleEl = document.createElement("style");
        powerSaveStyleEl.id = "agpa-battery-power-save-styles";
        powerSaveStyleEl.textContent = POWER_SAVE_STYLE_TEXT;
        document.head.append(powerSaveStyleEl);
      }
    } else if (powerSaveStyleEl) {
      powerSaveStyleEl.remove?.();
      powerSaveStyleEl = null;
    }
  }

  function setPowerState(next) {
    if (!next || typeof next !== "object") return;
    powerState = {
      onBattery: next.onBattery === true,
      hasBattery: next.hasBattery === true,
      percent: typeof next.percent === "number" ? next.percent : null,
      source: String(next.source || powerState.source || "unknown"),
      platform: String(next.platform || powerState.platform || ""),
    };
    syncGlobalPowerSaveState();
    syncSnowCanvasPowerAttrs();
    if (getSnowPowerMode() === "native") {
      flushPendingTimersToNative();
    }
    if (getSnowPowerMode() !== "paused") {
      resumePausedSnow(false);
    }
  }

  function handleWindowFocus() {
    windowFocused = true;
    syncSnowCanvasPowerAttrs();
    if (getSnowPowerMode() === "native") {
      flushPendingTimersToNative();
    }
    resumePausedSnow(false);
    requestDaemonPowerRefresh();
  }

  function handleWindowBlur() {
    windowFocused = false;
    syncSnowCanvasPowerAttrs();
  }

  function handleVisibilityChange() {
    syncSnowCanvasPowerAttrs();
    if (!document.hidden) {
      resumePausedSnow(false);
      requestDaemonPowerRefresh();
    }
  }

  function scheduleSnowScan() {
    if (
      (!enabled && !powerSaveEnabled && !functionalEnabled) ||
      destroyed ||
      snowScanScheduled
    )
      return;
    snowScanScheduled = true;
    queueMicrotask(() => {
      snowScanScheduled = false;
      if (enabled || powerSaveEnabled) scanSnowButtons();
      if (functionalEnabled) scanComposerQueueGuards();
    });
  }

  function normalizeMachineText(raw) {
    return String(raw || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stripLeadingSeparator(text) {
    return text.replace(/^[·•]\s*/, "").trim();
  }

  function detectCustomLocalMachineLabel() {
    if (!document.body) return "";
    const machineEl = queryAll(
      document.body,
      '[data-testid="project-header"][data-location-id="local"] [data-testid="project-header-machine"]',
    )[0];
    if (!machineEl) return "";
    const text = stripLeadingSeparator(
      normalizeMachineText(machineEl.textContent),
    );
    if (!text || LOCAL_MACHINE_LABEL_RE.test(text)) return "";
    return text.toLowerCase();
  }

  function isLocalMachineText(raw, customLocalLabel) {
    const text = normalizeMachineText(raw);
    if (!text) return false;
    if (LOCAL_MACHINE_LABEL_RE.test(text)) return true;
    if (!customLocalLabel) return false;
    return stripLeadingSeparator(text).toLowerCase() === customLocalLabel;
  }

  function isConversationSubtitleContainer(el) {
    if (!el || el.nodeType !== 1) return false;
    const cls = typeof el.className === "string" ? el.className : "";
    if (!cls.includes("text-muted-foreground")) return false;
    if (
      cls.includes("flex") &&
      (cls.includes("w-full") || cls.includes("select-none"))
    ) {
      return true;
    }
    return Boolean(el.hasAttribute?.("data-agpa-local-subtitle-hidden"));
  }

  function scanLocalLocationLabels() {
    if (!enabled || destroyed || !document.body) return;
    const customLocalLabel = detectCustomLocalMachineLabel();

    for (const header of queryAll(
      document.body,
      '[data-testid="project-header"]',
    )) {
      const locId = header.getAttribute?.("data-location-id");
      if (locId) {
        if (header.hasAttribute?.("data-agpa-local-project-header")) {
          header.removeAttribute?.("data-agpa-local-project-header");
        }
        continue;
      }
      const machineEl = queryAll(
        header,
        '[data-testid="project-header-machine"]',
      )[0];
      if (
        machineEl &&
        isLocalMachineText(machineEl.textContent, customLocalLabel)
      ) {
        header.setAttribute?.("data-agpa-local-project-header", "true");
      } else if (header.hasAttribute?.("data-agpa-local-project-header")) {
        header.removeAttribute?.("data-agpa-local-project-header");
      }
    }

    const activeHiddenNodes = new Set();
    for (const row of queryAll(
      document.body,
      '[data-testid="conversation-row-sidebar"]',
    )) {
      const subtitles = queryAll(row, "span,div").filter(
        isConversationSubtitleContainer,
      );
      for (const subtitle of subtitles) {
        const children = subtitle.children ? [...subtitle.children] : [];
        if (children.length === 0) {
          if (isLocalMachineText(subtitle.textContent, customLocalLabel)) {
            subtitle.setAttribute?.("data-agpa-local-subtitle-hidden", "true");
            activeHiddenNodes.add(subtitle);
          } else {
            subtitle.removeAttribute?.("data-agpa-local-subtitle-hidden");
          }
          continue;
        }

        const hiddenChildIndices = new Set();
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (isLocalMachineText(child.textContent, customLocalLabel)) {
            hiddenChildIndices.add(i);
            if (i > 0) {
              const prevText = normalizeMachineText(
                children[i - 1].textContent,
              );
              if (
                SUBTITLE_SEPARATOR_RE.test(prevText) &&
                !children[i - 1].querySelector?.("svg,img")
              ) {
                hiddenChildIndices.add(i - 1);
              }
            }
          }
        }

        if (hiddenChildIndices.size === 0) {
          subtitle.removeAttribute?.("data-agpa-local-subtitle-hidden");
          for (const child of children) {
            child.removeAttribute?.("data-agpa-local-machine-hidden");
          }
          continue;
        }

        let hasVisibleSibling = false;
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (hiddenChildIndices.has(i)) {
            child.setAttribute?.("data-agpa-local-machine-hidden", "true");
            activeHiddenNodes.add(child);
          } else {
            child.removeAttribute?.("data-agpa-local-machine-hidden");
            const txt = normalizeMachineText(child.textContent);
            if (
              (txt && !SUBTITLE_SEPARATOR_RE.test(txt)) ||
              child.querySelector?.("svg,img")
            ) {
              hasVisibleSibling = true;
            }
          }
        }

        if (!hasVisibleSibling) {
          subtitle.setAttribute?.("data-agpa-local-subtitle-hidden", "true");
          activeHiddenNodes.add(subtitle);
        } else {
          subtitle.removeAttribute?.("data-agpa-local-subtitle-hidden");
        }
      }
    }

    for (const el of queryAll(
      document.body,
      "[data-agpa-local-machine-hidden],[data-agpa-local-subtitle-hidden]",
    )) {
      if (!activeHiddenNodes.has(el)) {
        el.removeAttribute?.("data-agpa-local-machine-hidden");
        el.removeAttribute?.("data-agpa-local-subtitle-hidden");
      }
    }
  }

  function scheduleLocalLocationScan() {
    if (!enabled || destroyed || localLocationScanScheduled) return;
    localLocationScanScheduled = true;
    queueMicrotask(() => {
      localLocationScanScheduled = false;
      scanLocalLocationLabels();
    });
  }

  function clearLocalLocationWorkaround() {
    if (!document.body) return;
    for (const el of queryAll(
      document.body,
      "[data-agpa-local-machine-hidden],[data-agpa-local-subtitle-hidden],[data-agpa-local-project-header]",
    )) {
      el.removeAttribute?.("data-agpa-local-machine-hidden");
      el.removeAttribute?.("data-agpa-local-subtitle-hidden");
      el.removeAttribute?.("data-agpa-local-project-header");
    }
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

  function clearSnowWorkaround({ disconnectObserver = !powerSaveEnabled } = {}) {
    dismissSnowButton();
    if (disconnectObserver && snowObserver) {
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
    if (destroyed) return;
    const target =
      event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (functionalEnabled && target && event.button !== 2) {
      if (target.closest?.('[data-testid="queued-messages-card"]')) {
        lastSubmitGesture = { mode: "send-now", altKey: false, at: Date.now() };
      } else if (isInComposerSubmitZone(target)) {
        lastSubmitGesture = {
          mode: "composer",
          altKey: Boolean(event.altKey),
          at: Date.now(),
        };
        scanComposerQueueGuards(target);
      }
    }
    if (enabled && target) {
      updateLockedNestedScroller(target);
    }
    if (!enabled || !revealedSnowBtn) return;
    if (event.button === 2) return;
    if (
      target &&
      (target === revealedSnowBtn || revealedSnowBtn.contains?.(target))
    ) {
      return;
    }
    dismissSnowButton();
  }

  function hasNativeContextMenuHandler(el) {
    let cur = el;
    for (let depth = 0; depth < 4 && cur && cur !== document.body; depth++) {
      if (
        cur.hasAttribute?.("data-popup-open") ||
        cur.hasAttribute?.("data-state") ||
        cur.getAttribute?.("aria-haspopup") === "menu"
      ) {
        return true;
      }
      try {
        for (const key of Object.keys(cur)) {
          if (
            key.startsWith("__reactProps$") &&
            typeof cur[key]?.onContextMenu === "function"
          ) {
            return true;
          }
        }
      } catch {}
      cur = cur.parentElement;
    }
    return false;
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

    // Let 2.43.0+ holiday hat / card handle its own native context menu ("Hide holiday hat")
    if (
      target.closest?.(
        "[data-testid=holiday-hat-button],[data-testid=holiday-hat-card]",
      )
    ) {
      return;
    }

    // Right-click inside the top snow animation area (or 2.38+ snow ridge hit target)
    // above the composer reveals the localized "Hide snow" button instead of an English NSMenu.
    // On 2.43.0+, holiday-snow-ridge-hit is wrapped by an official React ContextMenu
    // ("Hide Seasonal Touches") — yield to it instead of blocking it.
    const snowRidgeHit = target.closest?.(
      "[data-testid=holiday-snow-ridge-hit]",
    );
    if (snowRidgeHit && hasNativeContextMenuHandler(snowRidgeHit)) {
      return;
    }
    if (
      !snowRidgeHit &&
      (target.closest?.(
        "button,[role=button],[data-testid=project-selector-trigger],a,code,pre,img,video",
      ) ||
        isTargetInComposerHeaderBar(target) ||
        globalThis.getSelection?.()?.toString?.().trim())
    ) {
      return;
    }
    const snowButtons = scanSnowButtons();
    const overlay = snowRidgeHit?.closest?.(
      "[data-testid=holiday-snow-overlay]",
    );
    const matchedSnow = snowRidgeHit
      ? snowButtons.find((btn) => overlay?.contains?.(btn)) ||
        snowButtons[0] ||
        null
      : snowButtons.find((btn) => isInSnowAnimationZone(event, btn));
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

  const NESTED_SCROLL_EXCLUDE_SEL =
    '[role="dialog"],[role="menu"],[role="listbox"],[role="tooltip"],[data-testid="composer"],[data-agpa-context-ui],[data-agpa-usage-ui],[data-agpa-right-panel],[data-agpa-gemini],textarea,input,select,[contenteditable="true"]';
  const NESTED_SCROLL_CANDIDATE_SEL =
    '[style*="overflow"],[style*="max-height"],[class*="overflow-y-auto"],[class*="overflow-auto"],[class*="overflow-y-scroll"],[class*="max-h-"],pre,[data-testid*="scroll"],[data-testid*="terminal"],[data-testid*="command"],[data-testid*="output"],[data-agpa-nested-scroller],[data-agpa-nested-scroll-flattened]';
  const NESTED_SCROLLER_ATTR = "data-agpa-nested-scroller";
  const FLATTENED_SCROLLER_ATTR = "data-agpa-nested-scroll-flattened";
  const MAIN_SCROLL_LOCK_MS = 350;
  let nestedScrollScanTimer = null;
  let lastMainWheelAt = 0;
  let lockedNestedScroller = null;

  function isExcludedFromNestedScroll(el) {
    if (!el || el.nodeType !== 1) return true;
    return Boolean(
      el.matches?.(NESTED_SCROLL_EXCLUDE_SEL) ||
        el.closest?.(NESTED_SCROLL_EXCLUDE_SEL),
    );
  }

  function isVerticallyScrollableNested(el) {
    if (!el || el.nodeType !== 1 || isExcludedFromNestedScroll(el))
      return false;
    if (el.getAttribute?.(FLATTENED_SCROLLER_ATTR) === "true") return false;
    let oy;
    try {
      oy = globalThis.getComputedStyle?.(el)?.overflowY || "";
    } catch {
      oy = el.style?.overflowY || "";
    }
    if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") return false;
    return (
      (Number(el.clientHeight) || 0) >= 32 &&
      (Number(el.scrollHeight) || 0) > (Number(el.clientHeight) || 0) + 4
    );
  }

  function findScrollableAncestorInViewport(el, viewport) {
    let cur = el?.parentElement || null;
    while (cur && cur !== viewport && cur !== document.body) {
      if (isVerticallyScrollableNested(cur)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function findNearestNestedScroller(target, viewport) {
    let cur = target?.nodeType === 1 ? target : target?.parentElement || null;
    while (cur && cur !== viewport && cur !== document.body) {
      if (isExcludedFromNestedScroll(cur)) return null;
      if (isVerticallyScrollableNested(cur)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function updateLockedNestedScroller(target) {
    const viewport = target?.closest?.(CHAT_VIEWPORT_SEL) || null;
    if (!viewport || isExcludedFromNestedScroll(target)) {
      lockedNestedScroller = null;
      return;
    }
    lockedNestedScroller = findNearestNestedScroller(target, viewport);
  }

  function scanNestedChatScrollbars() {
    if (!enabled || destroyed || !document.body) return 0;
    const viewport = document.querySelector?.(CHAT_VIEWPORT_SEL);
    if (!viewport || typeof viewport.querySelectorAll !== "function") return 0;
    const candidates = Array.from(
      viewport.querySelectorAll(NESTED_SCROLL_CANDIDATE_SEL),
    );
    let flattened = 0;
    for (const el of candidates) {
      if (!el || el === viewport || isExcludedFromNestedScroll(el)) continue;
      const wasFlattened = el.getAttribute?.(FLATTENED_SCROLLER_ATTR) === "true";
      const scrollableAncestor = findScrollableAncestorInViewport(el, viewport);
      if (scrollableAncestor) {
        if (wasFlattened || isVerticallyScrollableNested(el)) {
          if (!wasFlattened) el.setAttribute(FLATTENED_SCROLLER_ATTR, "true");
          if (el.hasAttribute(NESTED_SCROLLER_ATTR))
            el.removeAttribute(NESTED_SCROLLER_ATTR);
          if (scrollableAncestor.getAttribute(NESTED_SCROLLER_ATTR) !== "true")
            scrollableAncestor.setAttribute(NESTED_SCROLLER_ATTR, "true");
          flattened++;
        }
        continue;
      }
      if (wasFlattened) {
        el.removeAttribute(FLATTENED_SCROLLER_ATTR);
      }
      if (isVerticallyScrollableNested(el)) {
        if (el.getAttribute(NESTED_SCROLLER_ATTR) !== "true")
          el.setAttribute(NESTED_SCROLLER_ATTR, "true");
      } else if (el.hasAttribute(NESTED_SCROLLER_ATTR)) {
        el.removeAttribute(NESTED_SCROLLER_ATTR);
      }
    }
    return flattened;
  }

  function scheduleNestedScrollScan() {
    if (!enabled || destroyed || nestedScrollScanTimer) return;
    nestedScrollScanTimer = setTimeout(() => {
      nestedScrollScanTimer = null;
      scanNestedChatScrollbars();
    }, 120);
  }

  function clearNestedScrollWorkaround() {
    if (nestedScrollScanTimer) {
      clearTimeout(nestedScrollScanTimer);
      nestedScrollScanTimer = null;
    }
    lastMainWheelAt = 0;
    lockedNestedScroller = null;
    for (const el of document.querySelectorAll?.(
      `[${FLATTENED_SCROLLER_ATTR}],[${NESTED_SCROLLER_ATTR}]`,
    ) || []) {
      el.removeAttribute(FLATTENED_SCROLLER_ATTR);
      el.removeAttribute(NESTED_SCROLLER_ATTR);
    }
  }

  function normalizeWheelDeltaY(event, viewport) {
    const raw = Number(event.deltaY) || 0;
    if (event.deltaMode === 1) return raw * 16;
    if (event.deltaMode === 2)
      return raw * Math.max(200, Number(viewport?.clientHeight) || 400);
    return raw;
  }

  function handleNestedWheel(event) {
    if (!enabled || destroyed || event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    const dy = Number(event.deltaY) || 0;
    const dx = Number(event.deltaX) || 0;
    if (!dy || Math.abs(dx) > Math.abs(dy)) return;
    const target =
      event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (!target || isExcludedFromNestedScroll(target)) return;
    const viewport = target.closest?.(CHAT_VIEWPORT_SEL);
    if (!viewport) return;

    const now = Date.now();
    const nested = findNearestNestedScroller(target, viewport);
    if (!nested) {
      lastMainWheelAt = now;
      return;
    }

    const mainLocked =
      now - lastMainWheelAt < MAIN_SCROLL_LOCK_MS &&
      lockedNestedScroller !== nested;
    if (mainLocked) {
      const step = normalizeWheelDeltaY(event, viewport);
      const maxTop = Math.max(
        0,
        (Number(viewport.scrollHeight) || 0) -
          (Number(viewport.clientHeight) || 0),
      );
      if (maxTop > 0) {
        event.preventDefault();
        viewport.scrollTop = Math.min(
          maxTop,
          Math.max(0, (Number(viewport.scrollTop) || 0) + step),
        );
        lastMainWheelAt = now;
      }
      return;
    }

    const atTop = (Number(nested.scrollTop) || 0) <= 0;
    const atBottom =
      (Number(nested.scrollTop) || 0) + (Number(nested.clientHeight) || 0) >=
      (Number(nested.scrollHeight) || 0) - 1;
    if ((dy < 0 && atTop) || (dy > 0 && atBottom)) {
      lastMainWheelAt = now;
    }
  }

  const DIALOG_NOWRAP_LABEL_ATTR = "data-agpa-nowrap-label";
  const DIALOG_CONTROL_SEL =
    'button,[role="combobox"],select,input,textarea';
  let dialogLabelScanTimer = null;

  function scanDialogShortLabels() {
    if (!enabled || destroyed || !document.body) return 0;
    const dialogs = document.querySelectorAll?.('[role="dialog"]') || [];
    if (!dialogs.length) return 0;
    let marked = 0;
    for (const dialog of dialogs) {
      if (!dialog || dialog.closest?.("[data-agpa-pet-install-modal]"))
        continue;
      const rows = dialog.querySelectorAll?.("div,section,form") || [];
      for (const row of rows) {
        if (
          row.closest?.(
            ".agpa-app-icon-section,[data-agpa-flow-settings],[data-agpa-extensions-settings]",
          )
        )
          continue;
        const kids = row.children;
        if (!kids || kids.length < 2 || kids.length > 4) continue;
        let cs;
        try {
          cs = globalThis.getComputedStyle?.(row);
        } catch {
          cs = null;
        }
        const disp = cs?.display || "";
        const dir = cs?.flexDirection || "";
        if (
          (disp !== "flex" && disp !== "inline-flex") ||
          dir.startsWith("column")
        )
          continue;
        const first = kids[0];
        const second = kids[1];
        if (!first || !second) continue;
        if (first.matches?.(DIALOG_CONTROL_SEL)) continue;
        if (first.querySelector?.(DIALOG_CONTROL_SEL)) continue;
        const text = (first.textContent || "").trim();
        if (!text || text.length > 12 || /\r|\n/.test(text)) continue;
        const hasControl =
          second.matches?.(DIALOG_CONTROL_SEL) ||
          Boolean(second.querySelector?.(DIALOG_CONTROL_SEL));
        if (!hasControl) continue;
        if (first.getAttribute?.(DIALOG_NOWRAP_LABEL_ATTR) !== "true") {
          first.setAttribute?.(DIALOG_NOWRAP_LABEL_ATTR, "true");
        }
        marked++;
      }
    }
    return marked;
  }

  function scheduleDialogLabelScan() {
    if (!enabled || destroyed || dialogLabelScanTimer) return;
    dialogLabelScanTimer = setTimeout(() => {
      dialogLabelScanTimer = null;
      scanDialogShortLabels();
    }, 60);
  }

  function clearDialogShortLabelWorkaround() {
    if (dialogLabelScanTimer) {
      clearTimeout(dialogLabelScanTimer);
      dialogLabelScanTimer = null;
    }
    for (const el of document.querySelectorAll?.(
      `[${DIALOG_NOWRAP_LABEL_ATTR}]`,
    ) || []) {
      el.removeAttribute(DIALOG_NOWRAP_LABEL_ATTR);
    }
  }

  function mountSnowObserver() {
    if (!document.body) return;
    scanSnowButtons();
    if (enabled) {
      scanLocalLocationLabels();
      scanNestedChatScrollbars();
      scanDialogShortLabels();
    }
    if (snowObserver || typeof MutationObserver !== "function") return;
    snowObserver = new MutationObserver((records) => {
      const hasNonEditorChange = records.some((r) => {
        const el =
          r.target?.nodeType === 1 ? r.target : r.target?.parentElement;
        return !el?.closest?.('[contenteditable="true"], textarea, input');
      });
      if (!hasNonEditorChange) return;
      const affects = globalThis.__AGPAAffectsRegion;
      const affectsSnowOrComposer =
        !affects ||
        affects(
          records,
          "[data-testid=holiday-snow-overlay],[data-testid=holiday-snow-ridge-hit],canvas,[data-testid=composer]",
        ) !== false;
      const affectsSidebar =
        enabled &&
        (!affects ||
          affects(
            records,
            "[data-testid=conversation-row-sidebar],[data-testid=project-header],[role=navigation],aside,nav",
          ) !== false);
      const affectsChatViewport =
        enabled &&
        (!affects ||
          affects(
            records,
            "[data-testid=autoscroll-viewport],[data-testid=conversation-view]",
          ) !== false);
      const affectsDialog =
        enabled &&
        (!affects || affects(records, '[role="dialog"]') !== false);
      if (affectsSnowOrComposer) scheduleSnowScan();
      if (affectsSidebar) scheduleLocalLocationScan();
      if (affectsChatViewport) {
        scheduleNestedScrollScan();
        scheduleOverlayScrollbarClip();
      }
      if (affectsDialog) scheduleDialogLabelScan();
      if (
        enabled &&
        records.some(
          (r) =>
            r.target === document.body ||
            r.target?.getAttribute?.("data-testid") === "overlay-scrollbar",
        )
      ) {
        scheduleOverlayScrollbarClip();
      }
    });
    snowObserver.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }

  function disconnectSnowObserverIfIdle() {
    if (!enabled && !powerSaveEnabled && !functionalEnabled && snowObserver) {
      snowObserver.disconnect();
      snowObserver = null;
    }
  }

  const OVERLAY_SCROLLBAR_SEL = '[data-testid="overlay-scrollbar"]';
  const SIDEBAR_HOVER_SEL = '[data-sidebar-scroll-container],[role="navigation"]';
  const CLIPPED_SCROLLBAR_ATTR = "data-agpa-clipped-scrollbar";
  let suppressedSidebarLeaveEl = null;
  let dispatchingSyntheticLeave = false;
  let overlayClipRaf = 0;
  let overlayAttrObserver = null;
  let observedOverlayScrollbars = new WeakSet();
  let syncingOverlayClip = false;

  function ensureOverlayAttrObserver(sb) {
    if (
      !sb ||
      !enabled ||
      destroyed ||
      typeof MutationObserver !== "function" ||
      observedOverlayScrollbars.has(sb)
    )
      return;
    if (!overlayAttrObserver) {
      overlayAttrObserver = new MutationObserver(() => {
        if (!syncingOverlayClip) clipOverlayScrollbars();
      });
    }
    observedOverlayScrollbars.add(sb);
    try {
      overlayAttrObserver.observe(sb, {
        attributes: true,
        attributeFilter: ["style"],
      });
    } catch {}
  }

  function clipOverlayScrollbars() {
    if (!enabled || destroyed || !document.body || syncingOverlayClip) return 0;
    syncingOverlayClip = true;
    try {
      return clipOverlayScrollbarsInner();
    } finally {
      syncingOverlayClip = false;
    }
  }

  function clipOverlayScrollbarsInner() {
    const scrollbars = document.querySelectorAll?.(OVERLAY_SCROLLBAR_SEL) || [];
    if (!scrollbars.length) return 0;
    const viewport = document.querySelector?.(CHAT_VIEWPORT_SEL);
    if (!viewport || typeof viewport.getBoundingClientRect !== "function")
      return 0;
    const vpRect = viewport.getBoundingClientRect();
    if (!vpRect || vpRect.width <= 0 || vpRect.height <= 0) return 0;

    const sidebar =
      document.querySelector?.(
        '[data-sidebar-scroll-container], aside[role="navigation"], nav[role="navigation"]',
      ) || null;
    const sidebarRect =
      sidebar && typeof sidebar.getBoundingClientRect === "function"
        ? sidebar.getBoundingClientRect()
        : null;

    const composer =
      document.querySelector?.(
        '.surface-composer, [data-testid="aux-pane-floating-composer"]',
      ) || null;
    const composerRect =
      composer && typeof composer.getBoundingClientRect === "function"
        ? composer.getBoundingClientRect()
        : null;

    const safeTop = Math.max(0, vpRect.top);
    let safeBottom = vpRect.bottom;
    if (
      composerRect &&
      composerRect.height > 20 &&
      composerRect.top > safeTop + 24 &&
      composerRect.top < vpRect.bottom + 40
    ) {
      safeBottom = Math.min(safeBottom, composerRect.top - 8);
    }

    let clippedCount = 0;
    for (const sb of scrollbars) {
      if (!sb || typeof sb.getBoundingClientRect !== "function") continue;
      if (sb.closest?.('[role="dialog"]')) continue;
      ensureOverlayAttrObserver(sb);
      const r = sb.getBoundingClientRect();
      if (!r || r.height <= 0 || r.width <= 0) continue;
      // Leave sidebar scrollbar and the main chat edge scrollbar untouched.
      if (sidebarRect && sidebarRect.width > 0 && r.right <= sidebarRect.right + 14) {
        if (sb.hasAttribute?.(CLIPPED_SCROLLBAR_ATTR)) {
          sb.style.clipPath = "";
          sb.removeAttribute(CLIPPED_SCROLLBAR_ATTR);
        }
        continue;
      }
      const inMainHorizontalSpan =
        r.left >= vpRect.left - 4 && r.right < vpRect.right - 20;
      if (!inMainHorizontalSpan) {
        if (sb.hasAttribute?.(CLIPPED_SCROLLBAR_ATTR)) {
          sb.style.clipPath = "";
          sb.removeAttribute(CLIPPED_SCROLLBAR_ATTR);
        }
        continue;
      }

      const cutTop = Math.max(0, safeTop - r.top);
      const cutBottom = Math.max(0, r.bottom - safeBottom);
      let nextClip = "";
      if (cutTop > 0.5 || cutBottom > 0.5) {
        nextClip =
          cutTop + cutBottom >= r.height - 4
            ? "inset(100% 0px 0px 0px)"
            : `inset(${Math.ceil(cutTop)}px 0px ${Math.ceil(cutBottom)}px 0px)`;
      }
      if (nextClip) {
        if (sb.style.clipPath !== nextClip) sb.style.clipPath = nextClip;
        if (sb.getAttribute?.(CLIPPED_SCROLLBAR_ATTR) !== "true") {
          sb.setAttribute?.(CLIPPED_SCROLLBAR_ATTR, "true");
        }
        clippedCount++;
      } else if (sb.hasAttribute?.(CLIPPED_SCROLLBAR_ATTR)) {
        if (sb.style.clipPath) sb.style.clipPath = "";
        sb.removeAttribute(CLIPPED_SCROLLBAR_ATTR);
      }
    }
    return clippedCount;
  }

  function scheduleOverlayScrollbarClip() {
    if (!enabled || destroyed || overlayClipRaf) return;
    const raf = globalThis.requestAnimationFrame;
    if (typeof raf === "function") {
      overlayClipRaf = raf(() => {
        overlayClipRaf = 0;
        clipOverlayScrollbars();
      });
    } else {
      overlayClipRaf = setTimeout(() => {
        overlayClipRaf = 0;
        clipOverlayScrollbars();
      }, 16);
    }
  }

  function clearOverlayScrollbarClipWorkaround() {
    if (overlayAttrObserver) {
      overlayAttrObserver.disconnect();
      overlayAttrObserver = null;
    }
    observedOverlayScrollbars = new WeakSet();
    if (overlayClipRaf) {
      if (typeof globalThis.cancelAnimationFrame === "function") {
        globalThis.cancelAnimationFrame(overlayClipRaf);
      } else {
        clearTimeout(overlayClipRaf);
      }
      overlayClipRaf = 0;
    }
    for (const sb of document.querySelectorAll?.(
      `[${CLIPPED_SCROLLBAR_ATTR}]`,
    ) || []) {
      if (sb.style) sb.style.clipPath = "";
      sb.removeAttribute(CLIPPED_SCROLLBAR_ATTR);
    }
  }

  function handleSidebarOverlayLeave(event) {
    if (!enabled || destroyed || dispatchingSyntheticLeave) return;
    const tgt = event.target?.nodeType === 1 ? event.target : null;
    if (!tgt) return;
    const rel =
      event.relatedTarget?.nodeType === 1 ? event.relatedTarget : null;

    if (
      tgt.closest?.(SIDEBAR_HOVER_SEL) &&
      rel?.closest?.(OVERLAY_SCROLLBAR_SEL)
    ) {
      const sc =
        tgt.closest?.("[data-sidebar-scroll-container]") ||
        tgt.closest?.('[role="navigation"]');
      if (sc) suppressedSidebarLeaveEl = sc;
      event.stopImmediatePropagation();
      return;
    }

    if (
      (event.type === "mouseout" || event.type === "pointerout") &&
      suppressedSidebarLeaveEl &&
      tgt.closest?.(OVERLAY_SCROLLBAR_SEL) &&
      !rel?.closest?.(OVERLAY_SCROLLBAR_SEL) &&
      !rel?.closest?.(SIDEBAR_HOVER_SEL)
    ) {
      const targetEl = suppressedSidebarLeaveEl;
      suppressedSidebarLeaveEl = null;
      if (targetEl.isConnected) {
        dispatchingSyntheticLeave = true;
        try {
          targetEl.dispatchEvent(
            new MouseEvent("mouseout", {
              bubbles: true,
              cancelable: true,
              relatedTarget: rel,
            }),
          );
          if (typeof PointerEvent === "function") {
            targetEl.dispatchEvent(
              new PointerEvent("pointerleave", {
                bubbles: false,
                cancelable: false,
                relatedTarget: rel,
              }),
            );
          }
        } catch {
          // Ignore synthetic event dispatch errors
        } finally {
          dispatchingSyntheticLeave = false;
        }
      }
    }
  }

  function setEnabled(next) {
    const flag = next !== false;
    if (flag === enabled) return;
    enabled = flag;
    if (enabled) {
      mountStyle();
      mountSnowObserver();
      scanNestedChatScrollbars();
      scanDialogShortLabels();
      clipOverlayScrollbars();
    } else {
      suppressedSidebarLeaveEl = null;
      stopRecovery();
      clearSnowWorkaround({
        disconnectObserver: !powerSaveEnabled && !functionalEnabled,
      });
      clearLocalLocationWorkaround();
      clearNestedScrollWorkaround();
      clearDialogShortLabelWorkaround();
      clearOverlayScrollbarClipWorkaround();
      unmountStyle();
    }
  }

  function setFunctionalEnabled(next) {
    const flag = next !== false;
    if (flag === functionalEnabled) return;
    functionalEnabled = flag;
    if (functionalEnabled) {
      mountSnowObserver();
      scanComposerQueueGuards();
    } else {
      restoreComposerQueueGuards();
      disconnectSnowObserverIfIdle();
    }
  }

  function setPowerSaveEnabled(next) {
    const flag = next !== false;
    if (flag === powerSaveEnabled) return;
    powerSaveEnabled = flag;
    syncGlobalPowerSaveState();
    if (powerSaveEnabled) {
      mountSnowObserver();
      mountBatteryHint();
      syncSnowCanvasPowerAttrs();
    } else {
      uninstallSnowPowerSaver({ resumeNative: true });
      batteryCleanup?.();
      batteryCleanup = null;
      disconnectSnowObserverIfIdle();
    }
  }

  listen(document, "pointerdown", handlePointerDown, true);
  listen(document, "click", handleClick, true);
  listen(document, "keydown", handleKeyDown, true);
  listen(document, "contextmenu", handleContextMenu, true);
  listen(document, "mouseout", handleSidebarOverlayLeave, true);
  listen(document, "pointerout", handleSidebarOverlayLeave, true);
  listen(document, "mouseleave", handleSidebarOverlayLeave, true);
  listen(document, "pointerleave", handleSidebarOverlayLeave, true);
  listen(document, "visibilitychange", handleVisibilityChange, false);
  listen(window, "focus", handleWindowFocus, false);
  listen(window, "blur", handleWindowBlur, false);
  listen(window, "wheel", handleUserScroll, { capture: true, passive: true });
  listen(document, "wheel", handleNestedWheel, {
    capture: true,
    passive: false,
  });
  listen(document, "scroll", scheduleOverlayScrollbarClip, {
    capture: true,
    passive: true,
  });
  listen(window, "resize", scheduleOverlayScrollbarClip, { passive: true });
  listen(window, "touchstart", handleUserScroll, { capture: true, passive: true });

  setPowerSaveEnabled(initialPowerSaveEnabled);
  setFunctionalEnabled(initialFunctionalEnabled);
  setEnabled(initialEnabled);

  globalThis.__AGNativeWorkarounds = {
    version: VERSION,
    setEnabled,
    setFunctionalEnabled,
    setPowerSaveEnabled,
    setPowerState,
    recoverScroll,
    scanComposerQueueGuards,
    scanLocalLocationLabels,
    scanNestedChatScrollbars,
    scanDialogShortLabels,
    clipOverlayScrollbars,
    status() {
      return {
        version: VERSION,
        enabled,
        functionalEnabled,
        powerSaveEnabled,
        patchedComposerGuards: patchedCancelTargets.size,
        styleInstalled: !!styleEl?.isConnected,
        globalPowerSaveActive: isGlobalPowerSaveActive(),
        powerSaveStyleInstalled: !!powerSaveStyleEl?.isConnected,
        powerState: { ...powerState },
        snowPowerMode: getSnowPowerMode(),
        rafHookInstalled,
      };
    },
    destroy() {
      destroyed = true;
      enabled = false;
      functionalEnabled = false;
      powerSaveEnabled = false;
      suppressedSidebarLeaveEl = null;
      stopRecovery();
      restoreComposerQueueGuards();
      clearSnowWorkaround({ disconnectObserver: true });
      clearLocalLocationWorkaround();
      clearNestedScrollWorkaround();
      clearDialogShortLabelWorkaround();
      clearOverlayScrollbarClipWorkaround();
      uninstallSnowPowerSaver({ resumeNative: true });
      syncGlobalPowerSaveState();
      batteryCleanup?.();
      batteryCleanup = null;
      unmountStyle();
      for (const remove of listeners) remove();
      listeners.length = 0;
      delete globalThis.__AGNativeWorkarounds;
    },
  };
})();
