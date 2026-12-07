/* Same-window Gemini guest. The native Antigravity page stays mounted. */
(() => {
  "use strict";
  const VERSION = "1.2.11";
  const i18n = globalThis.__AGPAI18n;
  const icons = globalThis.__AGPA_SWITCH_ASSETS__;
  const css = globalThis.__AGPA_GEMINI_CSS__;
  let prewarmEnabled = globalThis.__AGPA_GEMINI_PREWARM__ !== false;
  let dockedAllowed = globalThis.__AGPA_GEMINI_DOCKED__ !== false;
  const rawInitialURL = globalThis.__AGPA_GEMINI_INITIAL_URL__;
  let viewMode = "native";
  delete globalThis.__AGPA_GEMINI_CSS__;
  delete globalThis.__AGPA_SWITCH_ASSETS__;
  delete globalThis.__AGPA_GEMINI_PREWARM__;
  delete globalThis.__AGPA_GEMINI_DOCKED__;
  delete globalThis.__AGPA_GEMINI_INITIAL_URL__;
  const GEMINI_APP_URL =
    /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app\/[a-zA-Z0-9_-]{4,}$/;
  const initialURL =
    typeof rawInitialURL === "string" && GEMINI_APP_URL.test(rawInitialURL)
      ? rawInitialURL
      : null;
  if (globalThis.__AGGeminiSwitch?.version === VERSION) {
    globalThis.__AGGeminiSwitch.setPrewarm?.(prewarmEnabled);
    globalThis.__AGGeminiSwitch.setDocked?.(dockedAllowed);
    return;
  }
  globalThis.__AGGeminiSwitch?.destroy();
  if (!icons?.gemini || !icons?.antigravity) return;
  const GEMINI = "https://gemini.google.com/";
  const PARTITION = "persist:agpa-gemini";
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
  const listeners = [];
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
    listeners.push(() => node.removeEventListener(event, fn));
  }
  const styles = el("style", { id: "agpa-gemini-styles", text: css });
  document.head.append(styles);
  function syncButton() {
    if (!button || !buttonIcon || !buttonLabel) return;
    const inFullGemini = !!dialog?.open && !isDockedActive();
    button.setAttribute(
      "data-agpa-view",
      inFullGemini ? "gemini" : "antigravity",
    );
    buttonIcon.src = inFullGemini ? icons.antigravity : icons.gemini;
    buttonLabel.textContent = inFullGemini ? "Antigravity" : "Gemini";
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
    const height = measureTitlebarHeight();
    if (height) {
      dialog.style.setProperty("--agpa-titlebar-height", `${height}px`);
    } else {
      dialog.style.removeProperty("--agpa-titlebar-height");
    }
    if (isDockedActive()) {
      dialog.setAttribute("data-agpa-docked", "");
      const left = measureSidebarLeft();
      dialog.style.setProperty("--agpa-gemini-left", `${left}px`);
      if (left > 0) dialog.setAttribute("data-agpa-has-left", "");
      else dialog.removeAttribute("data-agpa-has-left");
    } else {
      dialog.removeAttribute("data-agpa-docked");
      dialog.removeAttribute("data-agpa-has-left");
      dialog.style.removeProperty("--agpa-gemini-left");
    }
    syncGuestZoom();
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
      lastURL = guest.getURL() || GEMINI;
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
    firstLoadHint.hidden = !show;
    if (show && !firstLoadTimer && typeof setTimeout === "function") {
      firstLoadTimer = setTimeout(() => {
        firstLoadTimer = null;
        firstLoadComplete = true;
        if (firstLoadHint) firstLoadHint.hidden = true;
      }, 45000);
    } else if (!show && firstLoadTimer) {
      clearTimeout(firstLoadTimer);
      firstLoadTimer = null;
    }
  }
  function hide() {
    if (!dialog?.open) return;
    try {
      guest?.blur?.();
    } catch {}
    dialog.close();
    dialog.inert = true;
    syncFirstLoadHint();
    syncButton();
    notifyViewChange();
    // Keep the guest mounted and parked (visibility:hidden + inert, not display:none)
    // so its compositor, page, draft, and session stay warm across switches.
    scheduleFocusNative();
  }
  function create() {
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
    guest = el("webview", {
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
      guestLoading = false;
      firstLoadComplete = true;
      syncFirstLoadHint();
      lastError = `Could not load Gemini (${event.errorCode}). Try Reload or open in browser.`;
      i18n.set(
        statusText,
        "Could not load Gemini ({code}). Try Reload or open in browser.",
        { code: event.errorCode },
      );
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
    const startURL = dockedAllowed && initialURL ? initialURL : GEMINI;
    lastURL = startURL;
    guest.src = startURL;
  }
  function prewarm() {
    if (destroyed || !prewarmEnabled || dialog || guest) return;
    create();
    dialog.inert = true;
    dialog.setAttribute("data-agpa-prewarm", "");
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
    if (!dialog || !guest) {
      dialog?.remove();
      create();
    }
    dialog.inert = false;
    dialog.removeAttribute("data-agpa-prewarm");
    syncBounds();
    if (!dialog.open) dialog.show();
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
        '[data-testid="sidebar-new-conversation-button"],[data-testid="automations-button"],[data-testid="plugins-button"],[data-testid="agpa-library-button"],[data-testid="settings-button"],[data-sidebar-row-id],[data-agpa-usage-trigger]',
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
  const observer = new MutationObserver(() => {
    applyButton();
    syncBounds();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "data-agpa-hover-pane"],
  });
  globalThis.__AGGeminiSwitch = {
    version: VERSION,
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
        initialURL,
        origin: (() => {
          try {
            return new URL(lastURL).origin;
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
      layoutResizeObserver?.disconnect();
      observer.disconnect();
      for (const remove of listeners) remove();
      hide();
      dialog?.remove();
      button?.remove();
      styles.remove();
      if (document.documentElement?.dataset) {
        delete document.documentElement.dataset.agpaGeminiDocked;
      }
      delete globalThis.__AGGeminiSwitch;
    },
  };
  applyButton();
  schedulePrewarm();
})();
