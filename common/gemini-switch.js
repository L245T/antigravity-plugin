/* Same-window Gemini guest. The native Antigravity page stays mounted. */
(() => {
  "use strict";
  const VERSION = "1.3.7";
  const i18n = globalThis.__AGPAI18n;
  const icons = globalThis.__AGPA_SWITCH_ASSETS__;
  const css = globalThis.__AGPA_GEMINI_CSS__;
  let prewarmEnabled = globalThis.__AGPA_GEMINI_PREWARM__ !== false;
  let dockedAllowed = globalThis.__AGPA_GEMINI_DOCKED__ !== false;
  let viewMode = "native";
  delete globalThis.__AGPA_GEMINI_CSS__;
  delete globalThis.__AGPA_SWITCH_ASSETS__;
  delete globalThis.__AGPA_GEMINI_PREWARM__;
  delete globalThis.__AGPA_GEMINI_DOCKED__;
  delete globalThis.__AGPA_GEMINI_INITIAL_URL__;
  if (globalThis.__AGGeminiSwitch?.version === VERSION) {
    globalThis.__AGGeminiSwitch.setPrewarm?.(prewarmEnabled);
    globalThis.__AGGeminiSwitch.setDocked?.(dockedAllowed);
    return;
  }
  globalThis.__AGGeminiSwitch?.destroy();
  if (!icons?.gemini || !icons?.antigravity) return;
  const GEMINI = "https://gemini.google.com/";
  const GEMINI_NEW_CHAT = "https://gemini.google.com/app";
  const browser = globalThis.electronNative?.wcvBrowser;
  const useNative =
    typeof location !== "undefined" &&
    location.protocol === "http:" &&
    typeof browser?.acquire === "function";
  const PARTITION = useNative
    ? "persist:hub-browser-agpa-gemini"
    : "persist:agpa-gemini";
  let destroyed = false,
    button = null,
    buttonIcon = null,
    buttonLabel = null,
    dialog = null,
    guest = null,
    ready = false,
    guestLoading = false,
    firstLoadComplete = false,
    firstLoadHint = null,
    firstLoadTimer = null,
    opener = null,
    prewarmTimer = null,
    focusTimer = null,
    focusRaf = null,
    lastURL = GEMINI,
    lastError = null,
    lastZoom = 1,
    observedSidebar = null,
    observedRail = null;
  let statusText = null,
    originText = null,
    back = null,
    forward = null,
    reload = null;
  let observerQueued = false,
    observerTimer = null,
    observerBurst = 0,
    observerBurstAt = 0;
  function setAttr(el, name, value) {
    if (!el) return;
    const str = String(value);
    if (el.getAttribute(name) !== str) el.setAttribute(name, str);
  }
  function removeAttr(el, name) {
    if (el?.hasAttribute(name)) el.removeAttribute(name);
  }
  function setHidden(el, hidden) {
    if (!el) return;
    const next = Boolean(hidden);
    if (el.hidden !== next) el.hidden = next;
  }
  function setText(el, value) {
    if (!el) return;
    const str = String(value);
    if (el.textContent !== str) el.textContent = str;
  }
  function setStyleProp(style, name, value) {
    if (!style || typeof style.setProperty !== "function") return;
    const str = String(value);
    if (style.getPropertyValue(name) !== str) style.setProperty(name, str);
  }
  function removeStyleProp(style, name) {
    if (!style || typeof style.removeProperty !== "function") return;
    if (style.getPropertyValue(name)) style.removeProperty(name);
  }
  const listeners = [];
  const viewListeners = [];
  function el(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") n.textContent = v;
      else n.setAttribute(k, v);
    }
    for (const c of children) if (c) n.append(c);
    i18n.attrs(n, attrs);
    return n;
  }
  function icon(name) {
    return el("img", {
      src: icons[name],
      alt: "",
      width: "20",
      height: "20",
      draggable: "false",
    });
  }
  function listen(node, event, fn) {
    node.addEventListener(event, fn);
    (node === button || node === window ? listeners : viewListeners).push(() =>
      node.removeEventListener(event, fn),
    );
  }
  const styles = el("style", { id: "agpa-gemini-styles", text: css });
  document.head.append(styles);
  function syncButton() {
    if (!button || !buttonIcon || !buttonLabel) return;
    const inFullGemini = !!dialog?.open && !isDockedActive();
    setAttr(button, "data-agpa-view", inFullGemini ? "gemini" : "antigravity");
    const nextSrc = inFullGemini ? icons.antigravity : icons.gemini;
    if (buttonIcon.getAttribute("src") !== nextSrc) buttonIcon.src = nextSrc;
    setText(buttonLabel, inFullGemini ? "Antigravity" : "Gemini");
    i18n.set(
      button,
      inFullGemini ? "Return to Antigravity" : "Open Gemini in this window",
      {},
      "aria-label",
    );
    i18n.set(
      button,
      inFullGemini ? "Return to Antigravity" : "Gemini",
      {},
      "title",
    );
  }
  function measureTitlebarHeight() {
    const probes = [
      document.querySelector('[data-testid="pane-titlebar-toolbar"]'),
      document.querySelector('[data-testid="titlebar-more-actions"]'),
      button,
    ];
    let bottom = 0;
    for (const probe of probes) {
      if (!probe || typeof probe.getBoundingClientRect !== "function") continue;
      let node = probe;
      for (let depth = 0; node && depth < 5; depth++) {
        const rect = node.getBoundingClientRect();
        if (
          rect &&
          rect.top >= -2 &&
          rect.top <= 12 &&
          rect.bottom >= 28 &&
          rect.bottom <= 64
        ) {
          bottom = Math.max(bottom, Math.ceil(rect.bottom));
        }
        node = node.parentElement;
      }
    }
    return bottom >= 28 && bottom <= 64 ? bottom : 0;
  }
  function isDockedActive() {
    return dockedAllowed && viewMode === "docked";
  }
  function measureSidebarLeft() {
    if (!isDockedActive()) return 0;
    const layout =
      typeof globalThis.__AGPAPrimaryLayout === "function"
        ? globalThis.__AGPAPrimaryLayout(document)
        : null;
    const sidebar = layout?.panel || null;
    const rail = document.querySelector("[data-agpa-rail]");
    const railRect = rail?.getBoundingClientRect?.();
    const railRight =
      railRect && railRect.width > 1 && railRect.height > 1
        ? railRect.right
        : 0;
    if (sidebar?.hasAttribute?.("data-agpa-hover-pane")) {
      return Math.max(0, Math.round(railRight));
    }
    const sideRect = sidebar?.getBoundingClientRect?.();
    const sideRight =
      sideRect && sideRect.width > 1 && sideRect.height > 1
        ? sideRect.right
        : 0;
    const measured = Math.max(sideRight, railRight);
    if (measured > 0) return Math.round(measured);
    const cssVar =
      typeof getComputedStyle === "function" && document.documentElement
        ? parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue(
              "--sidebar-width",
            ),
          )
        : NaN;
    const toggleExpanded =
      document
        .querySelector('[data-testid="sidebar-toggle"]')
        ?.getAttribute("aria-expanded") === "true";
    if (toggleExpanded && Number.isFinite(cssVar) && cssVar > 0)
      return Math.round(cssVar);
    return 0;
  }
  const layoutResizeObserver =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => syncBounds())
      : null;
  function observeSidebarLayout() {
    if (!layoutResizeObserver || destroyed) return;
    const layout =
      typeof globalThis.__AGPAPrimaryLayout === "function"
        ? globalThis.__AGPAPrimaryLayout(document)
        : null;
    const nextSidebar = layout?.panel || null;
    const nextRail = document.querySelector("[data-agpa-rail]");
    if (nextSidebar !== observedSidebar) {
      if (observedSidebar) layoutResizeObserver.unobserve(observedSidebar);
      observedSidebar = nextSidebar;
      if (observedSidebar) layoutResizeObserver.observe(observedSidebar);
    }
    if (nextRail !== observedRail) {
      if (observedRail) layoutResizeObserver.unobserve(observedRail);
      observedRail = nextRail;
      if (observedRail) layoutResizeObserver.observe(observedRail);
    }
  }
  const DESKTOP_MIN_WIDTH = 980;
  function syncGuestZoom() {
    if (!guest || !ready || typeof guest.setZoomFactor !== "function") return;
    if (!isDockedActive()) {
      if (lastZoom !== 1) {
        lastZoom = 1;
        try {
          guest.setZoomFactor(1);
        } catch {}
      }
      return;
    }
    const rectW = guest.getBoundingClientRect?.().width || 0;
    const width =
      rectW > 1
        ? rectW
        : Math.max(0, (window.innerWidth || 0) - measureSidebarLeft());
    const target =
      width > 0 && width < DESKTOP_MIN_WIDTH
        ? Math.max(
            0.8,
            Math.min(1, Number((width / DESKTOP_MIN_WIDTH).toFixed(3))),
          )
        : 1;
    if (Math.abs(target - lastZoom) >= 0.005) {
      lastZoom = target;
      try {
        guest.setZoomFactor(target);
      } catch {}
    }
  }
  function syncBounds() {
    if (!dialog) return;
    observeSidebarLayout();
    const docked = isDockedActive();
    if (!dialog.open) {
      if (docked) setAttr(dialog, "data-agpa-docked", "");
      else {
        removeAttr(dialog, "data-agpa-docked");
        removeAttr(dialog, "data-agpa-has-left");
        removeStyleProp(dialog.style, "--agpa-gemini-left");
      }
      return;
    }
    const height = measureTitlebarHeight();
    if (height) {
      setStyleProp(dialog.style, "--agpa-titlebar-height", `${height}px`);
    } else {
      removeStyleProp(dialog.style, "--agpa-titlebar-height");
    }
    let holeLeft = 0;
    if (docked) {
      setAttr(dialog, "data-agpa-docked", "");
      holeLeft = measureSidebarLeft();
      setStyleProp(dialog.style, "--agpa-gemini-left", `${holeLeft}px`);
      if (holeLeft > 0) setAttr(dialog, "data-agpa-has-left", "");
      else removeAttr(dialog, "data-agpa-has-left");
    } else {
      removeAttr(dialog, "data-agpa-docked");
      removeAttr(dialog, "data-agpa-has-left");
      removeStyleProp(dialog.style, "--agpa-gemini-left");
    }
    if (useNative && document.documentElement?.style) {
      setStyleProp(
        document.documentElement.style,
        "--agpa-hole-top",
        `${height || 0}px`,
      );
      setStyleProp(
        document.documentElement.style,
        "--agpa-hole-left",
        `${holeLeft || 0}px`,
      );
    }
    syncGuestZoom();
    guest?.updateBounds?.();
  }
  function syncTopOffset() {
    syncBounds();
  }
  function applyButton() {
    if (destroyed) return;
    const anchor = document.querySelector(
      '[data-testid="titlebar-more-actions"]',
    );
    const toolbar = document.querySelector(
      '[data-testid="pane-titlebar-toolbar"]',
    );
    if (!anchor && !toolbar) return;
    if (!button) {
      buttonIcon = icon("gemini");
      buttonLabel = el("span", { text: "Gemini" });
      button = el(
        "button",
        {
          type: "button",
          class: "agpa-app-switch",
          "data-agpa-open-gemini": "",
          "aria-label": "Open Gemini in this window",
          title: "Gemini",
        },
        buttonIcon,
        buttonLabel,
      );
      listen(button, "click", () => {
        if (dialog?.open && !isDockedActive()) hide();
        else open({ mode: "native" });
      });
      syncButton();
    }
    if (anchor) {
      if (button.parentElement !== anchor.parentElement) anchor.before(button);
    } else {
      const host =
        toolbar.querySelector(":scope > .flex.items-center.gap-1") || toolbar;
      if (button.parentElement !== host) host.append(button);
    }
    syncTopOffset();
  }
  function update() {
    if (!guest || !ready) return;
    try {
      const nextUrl = guest.getURL();
      lastURL = nextUrl || (useNative ? "" : GEMINI);
      const u = new URL(lastURL);
      originText.textContent = ["https:", "http:"].includes(u.protocol)
        ? u.origin
        : i18n.t("Origin unavailable");
      originText.title = u.origin;
      back.disabled = !guest.canGoBack();
      forward.disabled = !guest.canGoForward();
    } catch {}
  }
  function cancelPendingFocus() {
    if (focusTimer) {
      clearTimeout(focusTimer);
      focusTimer = null;
    }
    if (focusRaf) {
      cancelAnimationFrame(focusRaf);
      focusRaf = null;
    }
  }
  function placeCaretAtEnd(el) {
    if (!el?.isContentEditable || typeof window.getSelection !== "function") {
      return;
    }
    try {
      const sel = window.getSelection();
      if (!sel) return;
      if (sel.anchorNode && el.contains(sel.anchorNode)) return;
      // For Lexical / ProseMirror editors, anchor inside the last paragraph or text node,
      // never directly on the root editor div outside <p>.
      let target = el;
      if (
        typeof document.createTreeWalker === "function" &&
        typeof NodeFilter !== "undefined"
      ) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let lastText = null;
        let cur;
        while ((cur = walker.nextNode())) {
          if (cur.nodeValue) lastText = cur;
        }
        if (lastText) target = lastText;
        else if (typeof el.querySelectorAll === "function") {
          const blocks = el.querySelectorAll("p,div");
          if (blocks.length) target = blocks[blocks.length - 1];
        }
      }
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {}
  }
  function findNativeComposer() {
    const selectors = [
      '.surface-composer [contenteditable="true"][role="combobox"]',
      '.surface-composer [contenteditable="true"]',
      '[data-testid="agent-input-box"][contenteditable="true"]',
      '[data-testid="chat-input"] [contenteditable="true"]',
      '[data-testid="composer-input"]',
      '[data-lexical-editor="true"][contenteditable="true"]',
      '.ProseMirror[contenteditable="true"]',
      'main [role="combobox"][contenteditable="true"]',
      'main [role="textbox"][contenteditable="true"]',
      '[role="textbox"][contenteditable="true"]',
      'main [contenteditable="true"]',
      "main textarea:not([disabled]):not([readonly])",
    ];
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        if (el.getAttribute?.("aria-disabled") === "true") continue;
        if (el.closest?.("[data-agpa-gemini],[role=dialog]")) {
          continue;
        }
        if (
          typeof el.getClientRects === "function" &&
          !el.getClientRects().length
        ) {
          continue;
        }
        return el;
      }
    }
    return null;
  }
  function focusNativeComposer() {
    if (destroyed || dialog?.open) return false;
    const modalOpen = [
      ...document.querySelectorAll(
        '[role=dialog][aria-modal="true"]:not([data-agpa-gemini]),dialog[open]:not([data-agpa-gemini])',
      ),
    ].some((el) =>
      typeof el.getClientRects === "function"
        ? el.getClientRects().length
        : true,
    );
    if (!modalOpen) {
      const composer = findNativeComposer();
      if (composer && typeof composer.focus === "function") {
        button?.blur?.();
        window.focus?.();
        if (typeof composer.__lexicalEditor?.focus === "function") {
          try {
            composer.__lexicalEditor.focus(undefined, {
              defaultSelection: "rootEnd",
            });
          } catch {}
        }
        composer.focus({ preventScroll: true });
        placeCaretAtEnd(composer);
        return true;
      }
    }
    if (opener?.isConnected && typeof opener.focus === "function") {
      opener.focus();
    } else {
      button?.focus?.();
    }
    return false;
  }
  function focusGeminiGuest() {
    if (destroyed || !dialog?.open || !guest?.isConnected) return;
    try {
      guest.focus?.();
    } catch {}
    try {
      const res = globalThis.__AGGeminiInline?.focusInput?.();
      if (res && typeof res.catch === "function") res.catch(() => {});
    } catch {}
  }
  function scheduleFocusGemini() {
    cancelPendingFocus();
    const run = () => {
      if (destroyed || !dialog?.open || !guest?.isConnected) return;
      focusGeminiGuest();
    };
    if (typeof requestAnimationFrame === "function") {
      focusRaf = requestAnimationFrame(() => {
        focusRaf = null;
        run();
      });
    } else {
      run();
    }
    focusTimer = setTimeout(() => {
      focusTimer = null;
      run();
    }, 90);
  }
  function scheduleFocusNative() {
    cancelPendingFocus();
    const run = () => {
      if (destroyed || dialog?.open) return;
      const composer = findNativeComposer();
      if (composer && document.activeElement === composer) return;
      focusNativeComposer();
    };
    focusNativeComposer();
    if (typeof requestAnimationFrame === "function") {
      focusRaf = requestAnimationFrame(() => {
        focusRaf = null;
        run();
      });
    }
    focusTimer = setTimeout(() => {
      focusTimer = null;
      run();
    }, 80);
  }
  function syncDockedDocumentState() {
    if (!document.documentElement?.dataset) return;
    if (dialog?.open && isDockedActive()) {
      document.documentElement.dataset.agpaGeminiDocked = "true";
    } else {
      delete document.documentElement.dataset.agpaGeminiDocked;
    }
  }
  function notifyViewChange() {
    syncDockedDocumentState();
    if (
      typeof document.dispatchEvent === "function" &&
      typeof CustomEvent === "function"
    ) {
      document.dispatchEvent(
        new CustomEvent("agpa:gemini-view-change", {
          detail: {
            visible: !!dialog?.open,
            docked: isDockedActive(),
            mode: viewMode,
          },
        }),
      );
    }
  }
  function syncFirstLoadHint() {
    if (!firstLoadHint) return;
    const show =
      !destroyed &&
      !firstLoadComplete &&
      !!dialog?.open &&
      (!ready || guestLoading);
    setHidden(firstLoadHint, !show);
    if (show && !firstLoadTimer && typeof setTimeout === "function") {
      firstLoadTimer = setTimeout(() => {
        firstLoadTimer = null;
        firstLoadComplete = true;
        if (firstLoadHint) setHidden(firstLoadHint, true);
      }, 45000);
    } else if (!show && firstLoadTimer) {
      clearTimeout(firstLoadTimer);
      firstLoadTimer = null;
    }
  }
  function hide() {
    if (!dialog?.open) return;
    guest?.hideView?.();
    try {
      guest?.blur?.();
    } catch {}
    dialog.close();
    dialog.inert = true;
    dialog.removeAttribute("data-browser-occluder");
    dialog.removeAttribute("data-agpa-overlay-paused");
    syncFirstLoadHint();
    syncButton();
    notifyViewChange();
    // Keep the guest mounted and parked (visibility:hidden + inert, not display:none)
    // so its compositor, page, draft, and session stay warm across switches.
    scheduleFocusNative();
  }
  function hasFullPageOverlay() {
    return !![
      ...document.querySelectorAll(
        "[data-agpa-usage-dashboard]:not([hidden]),[data-agpa-library]:not([hidden])",
      ),
    ].some((node) =>
      typeof node.getClientRects === "function"
        ? node.getClientRects().length > 0
        : true,
    );
  }
  function hasBlockingOverlay() {
    return !![
      ...document.querySelectorAll(
        "[role=dialog]:not([data-agpa-gemini]),dialog[open]:not([data-agpa-gemini]),[data-agpa-usage-menu],[data-agpa-library]:not([hidden]),[data-agpa-usage-dashboard]:not([hidden])",
      ),
    ].some((node) =>
      typeof node.getClientRects === "function"
        ? node.getClientRects().length > 0
        : true,
    );
  }
  function syncDialogOverlayPause() {
    if (!dialog) return;
    if (dialog.open && isDockedActive() && hasFullPageOverlay()) {
      setAttr(dialog, "data-agpa-overlay-paused", "true");
    } else {
      removeAttr(dialog, "data-agpa-overlay-paused");
    }
  }
  // Antigravity 2.40 reserves <webview> for MCP Apps. Its wcvBrowser API owns
  // a separate WebContentsView positioned in CSS pixels over this slot.
  function createNativeView(api, owner, startURL) {
    const slot = el("div", { "data-agpa-gemini-view": "", role: "region" });
    const tabKey = "agpa-gemini-" + crypto.randomUUID();
    let closed = false,
      acquired = false,
      acquiring = false,
      shown = false,
      menuOpen = false,
      overlaySuppressed = false;
    let id,
      committed = "",
      canGoBack = false,
      canGoForward = false,
      lastBounds,
      timeout;
    const emit = (type, fields = {}) =>
      slot.dispatchEvent(Object.assign(new Event(type), fields));
    const bounds = () => {
      const { x, y, width, height } = slot.getBoundingClientRect();
      return { x, y, width, height };
    };
    function fail(code = -2) {
      if (closed || lastError) return;
      clearTimeout(timeout);
      committed = "";
      slot.hideView();
      slot.disposeView();
      emit("did-fail-load", { isMainFrame: true, errorCode: code });
    }
    function syncWcvHole(blocking) {
      if (!document.documentElement?.dataset) return;
      if (shown && !blocking && !closed) {
        document.documentElement.dataset.agpaWcvVisible = "true";
      } else {
        delete document.documentElement.dataset.agpaWcvVisible;
      }
    }
    function syncOverlayState() {
      if (!shown || closed) {
        syncWcvHole(true);
        return;
      }
      const fullPageOverlay = hasFullPageOverlay();
      const blocking = fullPageOverlay || hasBlockingOverlay();
      // Keep the L-shaped transparent cutout active for floating dialogs/popups
      // (Settings, View Usage menu) so the zOrder=0 Gemini WebContentsView stays
      // visible behind them instead of revealing the native chat underneath.
      // Only remove the cutout when a full-pane #root overlay (Usage dashboard /
      // Library) needs to occupy the main area.
      syncWcvHole(fullPageOverlay);
      const shouldSuppress = menuOpen || blocking;
      if (shouldSuppress === overlaySuppressed) return;
      overlaySuppressed = shouldSuppress;
      api.setOverlayActive?.(tabKey, shouldSuppress).catch(() => {});
    }
    function pushBounds() {
      if (!shown || !owner.open || closed) return;
      const next = bounds();
      if (next.width <= 0 || next.height <= 0) return;
      if (
        lastBounds &&
        Object.keys(next).every((key) => lastBounds[key] === next[key])
      )
        return;
      lastBounds = next;
      api.setBounds(tabKey, next).catch(() => fail());
    }
    const resize =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(pushBounds)
        : null;
    function present() {
      if (closed || !acquired || !owner.open || shown) return;
      shown = true;
      overlaySuppressed = false;
      syncWcvHole(hasFullPageOverlay());
      lastBounds = bounds();
      resize?.observe(slot);
      api
        .show(tabKey, lastBounds)
        .then((state) => {
          if (closed || !shown) return;
          if (!state || state.crashed || state.webContentsId !== id)
            return fail();
          syncOverlayState();
          if (!overlaySuppressed)
            return api.elevate?.(tabKey, "pointerdown", true);
        })
        .catch(() => fail());
    }
    function acquireView(showAfter) {
      if (closed) return;
      if (acquired) {
        if (showAfter) present();
        return;
      }
      if (acquiring) return;
      acquiring = true;
      timeout = setTimeout(() => {
        if (!ready && owner.open) fail(-7);
      }, 30000);
      api
        .acquire({ tabKey, partition: PARTITION, initialUrl: startURL })
        .then((state) => {
          acquiring = false;
          if (closed) return api.dispose(tabKey);
          acquired = true;
          if (!state?.webContentsId || (id && state.webContentsId !== id))
            return fail();
          id = state.webContentsId;
          if (!lastError && owner.open) present();
        })
        .catch(() => {
          acquiring = false;
          fail();
        });
    }
    slot.hideView = () => {
      resize?.disconnect();
      syncWcvHole(true);
      if (!shown) return;
      shown = false;
      overlaySuppressed = false;
      api.hide(tabKey).catch(() => {});
    };
    slot.setMenuOpen = (isOpen) => {
      menuOpen = !!isOpen;
      syncOverlayState();
    };
    slot.syncOverlay = syncOverlayState;
    slot.updateBounds = pushBounds;
    slot.focus = () => {
      if (shown && !overlaySuppressed && !closed) {
        api.elevate?.(tabKey, "pointerdown", true).catch(() => {});
      }
    };
    slot.getURL = () => committed;
    slot.getWebContentsId = () => id;
    slot.canGoBack = () => canGoBack;
    slot.canGoForward = () => canGoForward;
    slot.loadURL = (url) => {
      if (!acquired || closed) return Promise.resolve();
      return api.navigate(tabKey, url).catch(() => {});
    };
    for (const action of [
      "goBack",
      "goForward",
      "reload",
      "copy",
      "cut",
      "paste",
      "selectAll",
    ])
      slot[action] = () => api.control(tabKey, action).catch(() => {});
    slot.returnToGemini = () => {
      if (lastError) {
        const mode = viewMode;
        hide();
        slot.disposeView();
        guest = null;
        open({ mode });
      } else if (acquired) api.navigate(tabKey, GEMINI).catch(() => fail());
    };
    const off = api.onGuestEvent((event) => {
      if (
        closed ||
        event.tabKey !== tabKey ||
        (id && event.webContentsId !== id) ||
        event.isMainFrame === false
      )
        return;
      const { type, url, webContentsId } = event;
      id = webContentsId;
      canGoBack = !!event.canGoBack;
      canGoForward = !!event.canGoForward;
      switch (type) {
        case "did-start-navigation": {
          const sameOriginGemini =
            event.isInPlace === true ||
            (committed &&
              /^https:\/\/gemini\.google\.com(?:\/|$)/i.test(committed) &&
              /^https:\/\/gemini\.google\.com(?:\/|$)/i.test(
                String(url || ""),
              ));
          if (!sameOriginGemini) committed = "";
          emit(type, { url, isMainFrame: true, isInPlace: !!event.isInPlace });
          break;
        }
        case "did-redirect-navigation":
          emit(type, { url, isMainFrame: true });
          break;
        case "did-navigate":
        case "did-navigate-in-page":
          committed = url;
          emit(type, { url, isMainFrame: true });
          break;
        case "dom-ready":
          if (!committed || event.lastLoadError) return;
          clearTimeout(timeout);
          emit(type);
          break;
        case "did-start-loading":
        case "did-stop-loading":
          emit(type);
          break;
        case "console-message":
          if (typeof event.message === "string")
            emit(type, { message: event.message });
          break;
        case "context-menu":
          if (shown) emit(type, { params: event.params });
          break;
        case "render-process-gone":
        case "did-fail-load":
          fail(event.errorCode);
          break;
      }
    });
    slot.disposeView = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timeout);
      resize?.disconnect();
      off?.();
      if (acquired) api.dispose(tabKey).catch(() => {});
    };
    slot.prewarmView = () => acquireView(false);
    slot.showView = () => acquireView(true);
    return slot;
  }
  function create() {
    lastError = null;
    ready = false;
    lastURL = "";
    const startURL = dockedAllowed ? GEMINI_NEW_CHAT : GEMINI;
    dialog = el("dialog", {
      class: "agpa-gemini",
      "aria-label": "Gemini web",
      "data-agpa-gemini": "",
    });
    const bar = el("div", { class: "agpa-gemini-bar" });
    back = el("button", {
      type: "button",
      class: "agpa-gemini-tool",
      "aria-label": "Back",
      title: "Back",
      text: "‹",
      disabled: "",
    });
    forward = el("button", {
      type: "button",
      class: "agpa-gemini-tool",
      "aria-label": "Forward",
      title: "Forward",
      text: "›",
      disabled: "",
    });
    reload = el("button", {
      type: "button",
      class: "agpa-gemini-tool",
      "aria-label": "Reload Gemini",
      title: "Reload",
      text: "↻",
    });
    originText = el("span", {
      class: "agpa-gemini-origin",
      text: "gemini.google.com",
    });
    statusText = el("span", {
      class: "agpa-gemini-state",
      role: "status",
      "aria-live": "polite",
      text: "Loading…",
    });
    const external = el("button", {
      type: "button",
      class: "agpa-gemini-tool",
      "aria-label": "Open Gemini in external browser",
      title: "Open Gemini in browser",
      text: "↗",
    });
    const returnButton = el(
      "button",
      {
        type: "button",
        class: "agpa-app-switch",
        "data-agpa-return-antigravity": "",
        "aria-label": "Return to Antigravity",
        title: "Return to Antigravity",
      },
      icon("antigravity"),
      el("span", { text: "Antigravity" }),
    );
    bar.append(
      back,
      forward,
      reload,
      originText,
      statusText,
      external,
      returnButton,
    );
    guest = useNative
      ? createNativeView(browser, dialog, startURL)
      : el("webview", {
          partition: PARTITION,
          webpreferences:
            "nodeIntegration=no,contextIsolation=yes,sandbox=yes,webSecurity=yes,allowRunningInsecureContent=no",
          "aria-label": "Google Gemini website",
        });
    // No preload, Node integration, popups, browser profile import, or page injection.
    const firstLoadText = el("span", {});
    i18n.set(firstLoadText, "First load may take a moment…");
    firstLoadHint = el(
      "div",
      {
        class: "agpa-gemini-first-load",
        role: "status",
        "aria-live": "polite",
        "data-agpa-first-load-hint": "",
        hidden: "",
      },
      el("span", {
        class: "agpa-gemini-first-load-spinner",
        "aria-hidden": "true",
      }),
      firstLoadText,
    );
    listen(guest, "dom-ready", () => {
      ready = true;
      lastError = null;
      syncGuestZoom();
      update();
      syncFirstLoadHint();
      if (dialog?.open) scheduleFocusGemini();
    });
    listen(guest, "did-start-loading", () => {
      guestLoading = true;
      i18n.set(statusText, "Loading…");
      syncFirstLoadHint();
    });
    listen(guest, "did-stop-loading", () => {
      guestLoading = false;
      if (ready && !lastError) firstLoadComplete = true;
      if (!lastError) i18n.set(statusText, "");
      update();
      syncFirstLoadHint();
    });
    listen(guest, "did-navigate", update);
    listen(guest, "did-navigate-in-page", update);
    listen(guest, "did-fail-load", (event) => {
      if (!event.isMainFrame || event.errorCode === -3) return;
      ready = false;
      guestLoading = false;
      firstLoadComplete = true;
      syncFirstLoadHint();
      lastError = `Could not load Gemini (${event.errorCode}). Try Reload or open in browser.`;
      i18n.set(
        statusText,
        "Could not load Gemini ({code}). Try Reload or open in browser.",
        { code: event.errorCode },
      );
      if (useNative && guest) {
        const recovery = el("div", { class: "agpa-gemini-recovery" });
        reload.textContent = i18n.t("Reload");
        external.textContent = i18n.t("Open Gemini in browser");
        recovery.append(statusText, reload, external);
        guest.replaceChildren(recovery);
      }
    });
    listen(guest, "render-process-gone", () => {
      ready = false;
      guestLoading = false;
      firstLoadComplete = false;
      syncFirstLoadHint();
      i18n.set(
        statusText,
        "Gemini stopped. Return to Antigravity and reopen Gemini.",
      );
      guest.remove();
      guest = null;
    });
    // Guest will-navigate is informational: preventDefault cannot cancel it.
    // The separate host-owned identity controller labels every foreign origin.
    listen(back, "click", () => {
      if (ready && guest?.canGoBack()) guest.goBack();
    });
    listen(forward, "click", () => {
      if (ready && guest?.canGoForward()) guest.goForward();
    });
    listen(reload, "click", () => {
      if (lastError && guest?.returnToGemini) return guest.returnToGemini();
      if (guest) {
        lastError = null;
        guest.reload();
      }
    });
    listen(external, "click", () =>
      globalThis.electronNative?.openExternal(GEMINI),
    );
    listen(returnButton, "click", hide);
    listen(dialog, "cancel", (e) => {
      e.preventDefault();
      hide();
    });
    dialog.append(bar, guest, firstLoadHint);
    document.body.append(dialog);
    syncTopOffset();
    guestLoading = true;
    lastURL = startURL;
    if (!useNative) guest.src = startURL;
  }
  function prewarm() {
    if (destroyed || !prewarmEnabled || dialog || guest) return;
    create();
    dialog.inert = true;
    dialog.removeAttribute("data-browser-occluder");
    dialog.setAttribute("data-agpa-prewarm", "");
    guest?.prewarmView?.();
  }
  function schedulePrewarm() {
    if (destroyed || !prewarmEnabled || dialog || guest || prewarmTimer) return;
    prewarmTimer = setTimeout(() => {
      prewarmTimer = null;
      prewarm();
    }, 300);
  }
  function open(options = {}) {
    if (destroyed) return;
    const requested = options?.mode === "docked" ? "docked" : "native";
    viewMode = requested === "docked" && dockedAllowed ? "docked" : "native";
    opener = document.activeElement;
    if (!dialog || !guest || (useNative && lastError)) {
      for (const remove of viewListeners.splice(0)) remove();
      guest?.disposeView?.();
      dialog?.remove();
      create();
    }
    dialog.inert = false;
    removeAttr(dialog, "data-agpa-prewarm");
    setAttr(dialog, "data-browser-occluder", "true");
    if (!dialog.open) dialog.show();
    syncBounds();
    syncDialogOverlayPause();
    guest?.showView?.();
    syncFirstLoadHint();
    syncButton();
    notifyViewChange();
    update();
    scheduleFocusGemini();
  }
  listen(window, "resize", syncBounds);
  const onNativeSidebarClick = (event) => {
    if (!dialog?.open || !isDockedActive() || event.button !== 0) return;
    const target = event.target;
    if (!target || typeof target.closest !== "function") return;
    if (
      target.closest("[data-agpa-gemini]") ||
      target.closest("[data-agpa-gemini-sidebar]") ||
      target.closest("[data-agpa-open-gemini]")
    )
      return;
    if (
      target.closest(
        '[data-testid="new-conversation-button"],[data-testid="sidebar-new-conversation-button"],[data-testid="automations-button"],[data-testid="plugins-button"],[data-testid="agpa-library-button"],[data-sidebar-row-id],[data-testid="conversation-row-sidebar"]',
      )
    ) {
      hide();
    }
  };
  if (typeof document.addEventListener === "function") {
    document.addEventListener("click", onNativeSidebarClick, true);
    listeners.push(() =>
      document.removeEventListener("click", onNativeSidebarClick, true),
    );
  }
  function runObserverSync() {
    observerQueued = false;
    observerTimer = null;
    if (destroyed) return;
    try {
      applyButton();
      syncBounds();
      syncDialogOverlayPause();
      guest?.syncOverlay?.();
    } finally {
      observer.takeRecords();
    }
  }
  function scheduleObserverSync() {
    if (destroyed || observerQueued || observerTimer) return;
    const now = Date.now();
    if (now - observerBurstAt > 16) {
      observerBurst = 0;
      observerBurstAt = now;
    }
    observerBurst++;
    if (observerBurst <= 4 && typeof queueMicrotask === "function") {
      observerQueued = true;
      queueMicrotask(runObserverSync);
    } else {
      const delay = observerBurst > 24 ? 120 : 16;
      observerTimer = setTimeout(runObserverSync, delay);
    }
  }
  const observer = new MutationObserver((records) => {
    if (destroyed) return;
    const filtered = records.filter(
      (r) => !dialog || (r.target !== dialog && !dialog.contains(r.target)),
    );
    if (!filtered.length) return;
    if (
      globalThis.__AGPAAffectsRegion?.(
        filtered,
        "[data-testid=titlebar-more-actions],[data-testid=pane-titlebar-toolbar],[data-agpa-open-gemini],[data-testid=sidebar-toggle],[data-agpa-hover-pane],[role=dialog],dialog,[data-base-ui-portal],[data-overlay-container],[data-agpa-library],[data-agpa-usage-dashboard],[data-agpa-usage-menu]",
      ) !== false
    ) {
      scheduleObserverSync();
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      "aria-expanded",
      "data-agpa-hover-pane",
      "open",
      "hidden",
    ],
  });
  globalThis.__AGGeminiSwitch = {
    version: VERSION,
    reapplyButton: applyButton,
    syncOverlay() {
      syncDialogOverlayPause();
      guest?.syncOverlay?.();
    },
    open,
    hide,
    setDocked(enabled) {
      dockedAllowed = enabled !== false;
      if (!dockedAllowed) viewMode = "native";
      syncBounds();
      notifyViewChange();
    },
    setPrewarm(enabled) {
      prewarmEnabled = enabled !== false;
      if (prewarmEnabled) schedulePrewarm();
      else if (prewarmTimer) {
        clearTimeout(prewarmTimer);
        prewarmTimer = null;
      }
    },
    markFirstLoadReady() {
      firstLoadComplete = true;
      syncFirstLoadHint();
    },
    status() {
      return {
        version: VERSION,
        buttonInstalled: !!button?.isConnected,
        visible: !!dialog?.open,
        docked: isDockedActive(),
        dockedAllowed,
        mode: viewMode,
        guestCreated: !!guest,
        prewarmed: !!dialog?.hasAttribute("data-agpa-prewarm"),
        prewarmEnabled,
        ready,
        firstLoadComplete,
        origin: (() => {
          try {
            return ready ? new URL(lastURL).origin : null;
          } catch {
            return null;
          }
        })(),
        partition: PARTITION,
        error: lastError,
      };
    },
    destroy() {
      destroyed = true;
      cancelPendingFocus();
      if (prewarmTimer) {
        clearTimeout(prewarmTimer);
        prewarmTimer = null;
      }
      if (firstLoadTimer) {
        clearTimeout(firstLoadTimer);
        firstLoadTimer = null;
      }
      if (observerTimer) {
        clearTimeout(observerTimer);
        observerTimer = null;
      }
      layoutResizeObserver?.disconnect();
      observer.disconnect();
      for (const remove of [...listeners, ...viewListeners]) remove();
      hide();
      guest?.disposeView?.();
      dialog?.remove();
      button?.remove();
      styles.remove();
      if (document.documentElement?.dataset) {
        delete document.documentElement.dataset.agpaGeminiDocked;
        delete document.documentElement.dataset.agpaWcvVisible;
      }
      document.documentElement?.style?.removeProperty("--agpa-hole-top");
      document.documentElement?.style?.removeProperty("--agpa-hole-left");
      delete globalThis.__AGGeminiSwitch;
    },
  };
  applyButton();
  schedulePrewarm();
})();
