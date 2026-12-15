/* Branding, title and optional hover sidebar. Native documents stay mounted. */
(() => {
  "use strict";
  const VERSION = "1.2.11";
  globalThis.__AGWorkspace?.destroy();
  const i18n = globalThis.__AGPAI18n,
    icon = globalThis.__AGPA_BRAND_ICON__,
    initial = globalThis.__AGPA_WORKSPACE__;
  delete globalThis.__AGPA_BRAND_ICON__;
  delete globalThis.__AGPA_WORKSPACE__;
  let preferences = initial || { sidebarMode: null },
    stopped = false,
    queued = false,
    section = null,
    peek = false,
    panel = null,
    menuTitle = null,
    paneTitle = null,
    paneTitleSig = "",
    nativeTitle = document.title,
    displayedTitle = null;
  const listeners = [],
    marks = new Set(),
    nativePaneTitles = new Set(),
    pending = new Map();
  const style = document.createElement("style");
  style.id = "agpa-workspace-styles";
  style.textContent = `
 [data-agpa-brand]>svg{display:none!important}[data-agpa-brand]>img{width:24px;height:24px;object-fit:contain;pointer-events:none}
 [data-agpa-sidebar-panel][data-agpa-hover-pane]{position:absolute!important;left:0!important;top:0!important;height:100%!important;width:var(--agpa-expanded-width,256px)!important;visibility:hidden!important;overflow:hidden!important;z-index:60!important;box-shadow:12px 0 32px #0005;background:var(--sidebar,#171717);transform:translateX(-100%);opacity:0;pointer-events:none;will-change:transform;transition:transform 240ms cubic-bezier(.22,1,.36,1),opacity 140ms ease,visibility 0s linear 240ms!important}
 [data-agpa-sidebar-panel][data-agpa-hover-pane][data-agpa-peek]{transform:translateX(0);opacity:1;visibility:visible!important;pointer-events:auto;transition:transform 240ms cubic-bezier(.22,1,.36,1),opacity 140ms ease,visibility 0s!important}
 @media(prefers-reduced-motion:reduce){[data-agpa-hover-pane]{transition:none!important}}
 .agpa-sidebar-setting{margin-top:20px;display:flex;flex-direction:column;gap:20px;color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit)}
 .agpa-sidebar-group{display:flex;flex-direction:column;gap:8px}
 .agpa-sidebar-setting h3{display:inline-flex;align-items:center;gap:6px;font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:var(--agpa-section-title-lh,1.4);margin:0;color:var(--foreground,#0a0a0c)}
 .agpa-sidebar-setting h3::after{content:var(--agpa-plugin-badge,"(plugin)") / "";font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3)}
 .agpa-sidebar-card{border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}
 .agpa-sidebar-row{box-sizing:border-box;width:100%;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3))}
 .agpa-sidebar-copy{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
 .agpa-sidebar-title{font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);line-height:var(--agpa-row-title-lh,1.4);color:var(--foreground,#0a0a0c);margin:0}
 .agpa-sidebar-setting p{font-size:var(--agpa-row-desc-size,12.25px);line-height:var(--agpa-row-desc-lh,1.45);color:var(--muted-foreground,#71717a);margin:0}
 .agpa-sidebar-setting [role=status]:empty{display:none}
 .agpa-sidebar-choices{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06));flex-shrink:0}
 .agpa-sidebar-choices button{font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;padding:5px 12px;border:0;border-radius:999px;color:var(--secondary-foreground,#3f3f46);background:transparent;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s,box-shadow .15s}
 .agpa-sidebar-choices button[aria-checked=true]{background:var(--background,#fff);color:var(--foreground,#0a0a0c);box-shadow:0 1px 2px rgba(0,0,0,.1),0 0 0 1px var(--border,rgba(10,10,12,.06))}
 .agpa-sidebar-choices button:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
 .agpa-library-switch-row{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;cursor:pointer}
 .agpa-library-switch-row input{appearance:none;-webkit-appearance:none;position:relative;width:var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11));height:var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6));border-radius:9999px;background:var(--agpa-switch-off-bg,color-mix(in srgb,var(--foreground,#0a0a0c) 16%,var(--card,var(--background,#fff))));cursor:pointer;flex-shrink:0;transition:background-color .2s ease-in-out;border:0;margin:0}
 .agpa-library-switch-row input::after{content:"";position:absolute;top:50%;left:0;width:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));height:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transform:translate(var(--agpa-switch-off-x,calc((var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%);transition:transform .2s ease-in-out}
 .agpa-library-switch-row input:checked{background:var(--agpa-switch-on-bg,var(--color-primary,var(--primary,#2f71e3)))}
 .agpa-library-switch-row input:checked::after{transform:translate(var(--agpa-switch-on-x,calc(var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4)) - (var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%)}
 .agpa-library-switch-row input:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
 [data-agpa-gemini-pane-title]{display:none}
 body:has([data-agpa-gemini][open]) [data-agpa-native-pane-title],body:has([data-agpa-gemini][open]) [data-testid="titlebar-service-announcement-slot"]{display:none!important}
 body:has([data-agpa-gemini][open]) [data-agpa-gemini-pane-title]{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;font-family:inherit;font-size:13px;font-weight:500;line-height:20px;color:var(--foreground,#0a0a0c);white-space:nowrap;overflow:hidden;pointer-events:none;user-select:none}
 [data-agpa-gemini-pane-title] .agpa-gemini-title-brand{color:var(--muted-foreground,#71717a);font-weight:400;flex-shrink:0}
 [data-agpa-gemini-pane-title] .agpa-gemini-title-sep{color:var(--muted-foreground,#71717a);opacity:.55;font-weight:400;flex-shrink:0}
 [data-agpa-gemini-pane-title] .agpa-gemini-title-chat{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
 `;
  document.head.append(style);
  const on = (n, e, f, o) => {
    n.addEventListener(e, f, o);
    listeners.push(() => n.removeEventListener(e, f, o));
  };
  const text = (tag, key) => {
    const n = document.createElement(tag);
    i18n.set(n, key);
    return n;
  };
  const toggle = () => globalThis.__AGPAPrimaryLayout(document).toggle;
  const currentPanel = () => globalThis.__AGPAPrimaryLayout(document).panel;
  const gemini = () => !!document.querySelector("[data-agpa-gemini][open]");
  const geminiFullScreen = () =>
    !!document.querySelector(
      "[data-agpa-gemini][open]:not([data-agpa-docked])",
    );
  function paintPaneTitle() {
    if (!paneTitle) return;
    const status = globalThis.__AGGeminiOrigin?.status();
    const trusted = status ? status.trusted !== false : true;
    const chatTitle = trusted ? status?.conversationTitle || "" : "";
    const fallbackTitle = status?.title || "Google Gemini";
    const sig = JSON.stringify([trusted, chatTitle, fallbackTitle]);
    if (sig === paneTitleSig) return;
    paneTitleSig = sig;
    paneTitle.replaceChildren();
    if (!trusted) {
      const span = document.createElement("span");
      span.className = "agpa-gemini-title-chat";
      span.textContent = fallbackTitle;
      paneTitle.append(span);
      paneTitle.title = fallbackTitle;
    } else if (chatTitle) {
      const brand = document.createElement("span");
      brand.className = "agpa-gemini-title-brand";
      brand.textContent = "Gemini";
      const sep = document.createElement("span");
      sep.className = "agpa-gemini-title-sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "/";
      const chat = document.createElement("span");
      chat.className = "agpa-gemini-title-chat";
      chat.textContent = chatTitle;
      paneTitle.append(brand, sep, chat);
      paneTitle.title = chatTitle;
    } else {
      const span = document.createElement("span");
      span.className = "agpa-gemini-title-chat";
      span.textContent = "Gemini";
      paneTitle.append(span);
      paneTitle.title = "Google Gemini";
    }
  }
  function title() {
    if (gemini()) {
      const next =
        globalThis.__AGGeminiOrigin?.status().title || "Google Gemini";
      if (document.title !== displayedTitle) nativeTitle = document.title;
      displayedTitle = next;
      if (document.title !== next) document.title = next;
      if (menuTitle && menuTitle.textContent !== next)
        menuTitle.textContent = next;
      paintPaneTitle();
    } else {
      if (displayedTitle && document.title === displayedTitle)
        document.title = nativeTitle || "Antigravity";
      else nativeTitle = document.title;
      displayedTitle = null;
    }
  }
  function commitMotion() {
    queueMicrotask(() => {
      if (!stopped)
        globalThis.__AGPAStartSidebarMotion(
          [document.body, panel, document.querySelector("[data-agpa-rail]")],
          document.timeline,
        );
    });
  }
  function removePeek() {
    if (panel?.hasAttribute("data-agpa-peek")) {
      panel.removeAttribute("data-agpa-peek");
      commitMotion();
    }
    peek = false;
  }
  const intent = globalThis.__AGPACreateHoverIntent({
    open: show,
    close: removePeek,
    canClose: () =>
      !document.querySelector(
        "[role=menu][data-open], [popover]:popover-open",
      ) &&
      !panel?.querySelector(
        "input:focus, textarea:focus, [contenteditable=true]:focus",
      ),
  });
  function hide() {
    intent.hide();
  }
  function show() {
    if (
      stopped ||
      preferences.sidebarMode !== "hover" ||
      geminiFullScreen() ||
      document.querySelector(
        "dialog[open]:not([data-agpa-gemini]),[role=dialog]",
      ) ||
      toggle()?.getAttribute("aria-expanded") !== "false"
    )
      return false;
    panel = currentPanel();
    if (!panel?.hasAttribute("data-agpa-hover-pane")) return false;
    panel.setAttribute("data-agpa-peek", "");
    commitMotion();
    peek = true;
    return true;
  }
  function move(event) {
    if (preferences.sidebarMode !== "hover" || geminiFullScreen()) {
      hide();
      return;
    }
    const rail = document.querySelector("[data-agpa-rail]"),
      rect = rail?.getBoundingClientRect();
    if (!rect || !rect.height) return;
    const width = peek
      ? panel?.getBoundingClientRect().right || 256
      : Math.max(14, rect.right);
    if (
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom &&
      event.clientX <= width
    )
      intent.enter();
    else intent.leave();
  }
  function preparePanel() {
    const next = toggle() ? currentPanel() : null;
    if (next !== panel) {
      hide();
      if (panel) {
        panel.removeAttribute("data-agpa-sidebar-panel");
        panel.removeAttribute("data-agpa-hover-pane");
        panel.style.removeProperty("--agpa-expanded-width");
      }
      panel = next;
    }
    if (!panel) return;
    panel.setAttribute("data-agpa-sidebar-panel", "");
    const hover = preferences.sidebarMode === "hover";
    if (panel.hasAttribute("data-agpa-hover-pane") !== hover) {
      hide();
      panel.toggleAttribute("data-agpa-hover-pane", hover);
    }
    if (hover) {
      const width =
        panel.firstElementChild?.getBoundingClientRect().width || 256;
      const value = Math.min(456, Math.max(256, width)) + "px";
      if (panel.style.getPropertyValue("--agpa-expanded-width") !== value)
        panel.style.setProperty("--agpa-expanded-width", value);
    }
  }
  function paint() {
    const enabled = section?.querySelector("[data-agpa-library-enabled]");
    if (enabled) enabled.checked = preferences.libraryEnabled !== false;
    const rightEnabled = section?.querySelector(
      "[data-agpa-right-panel-enabled]",
    );
    if (rightEnabled)
      rightEnabled.checked = preferences.rightPanelGlass !== false;
    const mode =
      preferences.sidebarMode ||
      (toggle()?.getAttribute("aria-expanded") === "false"
        ? "compact"
        : "open");
    for (const b of section?.querySelectorAll("[data-agpa-sidebar-mode]") || [])
      b.setAttribute(
        "aria-checked",
        String(b.dataset.agpaSidebarMode === mode),
      );
  }
  async function choose(mode, action = "sidebar") {
    if (action === "sidebar") hide();
    const control =
      action === "rightPanelGlass"
        ? section?.querySelector("[data-agpa-right-panel-enabled]")
        : action === "libraryEnabled"
          ? section?.querySelector("[data-agpa-library-enabled]")
          : null;
    if (control) control.disabled = true;
    try {
      await new Promise((resolve, reject) => {
        const requestId = crypto.randomUUID(),
          timer = setTimeout(() => {
            pending.delete(requestId);
            reject(Error());
          }, 8000);
        pending.set(requestId, { resolve, reject, timer });
        globalThis.__agpaLibrary(
          JSON.stringify({ requestId, action, value: mode }),
        );
      });
    } catch {
      const s = section?.querySelector("[role=status]");
      if (s) i18n.set(s, "Could not save. Try again.");
      paint();
    } finally {
      if (control) control.disabled = false;
    }
  }
  function apply() {
    if (stopped) return;
    title();
    if (geminiFullScreen()) hide();
    const brand = document.querySelector(
      "[data-testid=app-icon-new-conversation-button]",
    );
    if (brand && !brand.querySelector("[data-agpa-brand-image]")) {
      brand.setAttribute("data-agpa-brand", "");
      marks.add(brand);
      const image = document.createElement("img");
      image.src = icon;
      image.alt = "";
      image.draggable = false;
      image.dataset.agpaBrandImage = "";
      brand.append(image);
    }
    preparePanel();
    const bar = document.querySelector("[data-testid=title-menu-bar]");
    if (bar) {
      if (!menuTitle) {
        menuTitle = document.createElement("span");
        menuTitle.textContent =
          globalThis.__AGGeminiOrigin?.status().title || "Google Gemini";
        menuTitle.setAttribute("data-agpa-gemini-menu-title", "");
      }
      if (menuTitle.parentElement !== bar) bar.append(menuTitle);
    }
    const toolbars = [
      ...document.querySelectorAll("[data-testid=pane-titlebar-toolbar]"),
    ];
    if (toolbars.length) {
      const primaryToolbar =
        document
          .querySelector("[data-agpa-open-gemini]")
          ?.closest("[data-testid=pane-titlebar-toolbar]") || toolbars[0];
      for (const tb of toolbars) {
        const slot = tb.parentElement?.firstElementChild;
        if (!slot || slot === tb) continue;
        for (const child of slot.children) {
          if (child === paneTitle) continue;
          const isNavCluster =
            !child.classList?.contains("min-w-0") &&
            !!child.querySelector?.(
              "[data-testid=sidebar-toggle],[data-testid=sidebar-search-button],[data-testid*=back],[data-testid*=forward]",
            );
          if (!isNavCluster) {
            if (!child.hasAttribute("data-agpa-native-pane-title")) {
              child.setAttribute("data-agpa-native-pane-title", "");
              nativePaneTitles.add(child);
            }
          } else if (child.hasAttribute("data-agpa-native-pane-title")) {
            child.removeAttribute("data-agpa-native-pane-title");
            nativePaneTitles.delete(child);
          }
        }
      }
      const primarySlot = primaryToolbar?.parentElement?.firstElementChild;
      if (primarySlot && primarySlot !== primaryToolbar) {
        if (!paneTitle) {
          paneTitle = document.createElement("div");
          paneTitle.setAttribute("data-agpa-gemini-pane-title", "");
        }
        if (paneTitle.parentElement !== primarySlot) {
          primarySlot.append(paneTitle);
        }
        paintPaneTitle();
      }
    }
    const nav = document.querySelector(
        "[data-testid=settings-nav-item-Appearance]",
      ),
      label = nav?.textContent.trim();
    const host = [...document.querySelectorAll("[role=dialog] h2")]
      .find((n) => n.textContent.trim() === label)
      ?.closest("div.p-6");
    if (host) {
      if (!section) {
        section = document.createElement("section");
        section.className = "agpa-sidebar-setting";
        section.dataset.agpaSidebarSetting = "";
        const group = document.createElement("div");
        group.className = "agpa-sidebar-choices";
        group.setAttribute("role", "radiogroup");
        i18n.set(group, "Sidebar", {}, "aria-label");
        for (const [mode, key] of [
          ["open", "Expanded"],
          ["compact", "Compact"],
          ["hover", "Expand on hover"],
        ]) {
          const b = text("button", key);
          b.type = "button";
          b.dataset.agpaSidebarMode = mode;
          b.setAttribute("role", "radio");
          on(b, "click", () => choose(mode));
          on(b, "keydown", (event) => {
            const modes = ["open", "compact", "hover"];
            if (
              ![
                "ArrowLeft",
                "ArrowRight",
                "ArrowUp",
                "ArrowDown",
                "Home",
                "End",
              ].includes(event.key)
            )
              return;
            event.preventDefault();
            const index =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? 2
                  : (modes.indexOf(mode) +
                      (["ArrowLeft", "ArrowUp"].includes(event.key) ? 2 : 1)) %
                    3;
            const other = group.querySelector(
              `[data-agpa-sidebar-mode="${modes[index]}"]`,
            );
            other.focus();
            other.click();
          });
          group.append(b);
        }
        const sidebarGroup = document.createElement("div");
        sidebarGroup.className = "agpa-sidebar-group";
        const sidebarCard = document.createElement("div");
        sidebarCard.className = "agpa-sidebar-card";
        const sidebarRow = document.createElement("div");
        sidebarRow.className = "agpa-sidebar-row";
        const sidebarCopy = document.createElement("div");
        sidebarCopy.className = "agpa-sidebar-copy";
        const sidebarRowTitle = text("span", "Sidebar");
        sidebarRowTitle.className = "agpa-sidebar-title";
        sidebarCopy.append(
          sidebarRowTitle,
          text(
            "p",
            "Keep it expanded, show only icons, or reveal it when the pointer reaches the left edge.",
          ),
        );
        sidebarRow.append(sidebarCopy, group);
        sidebarCard.append(sidebarRow);
        sidebarGroup.append(text("h3", "Sidebar"), sidebarCard);

        const rightPanelGroup = document.createElement("div");
        rightPanelGroup.className = "agpa-sidebar-group";
        const rightPanelCard = document.createElement("div");
        rightPanelCard.className = "agpa-sidebar-card";
        const rightPanelRow = document.createElement("div");
        rightPanelRow.className = "agpa-sidebar-row";
        const rightPanelLabel = document.createElement("label");
        rightPanelLabel.className = "agpa-library-switch-row";
        const rightPanelCopy = document.createElement("div");
        rightPanelCopy.className = "agpa-sidebar-copy";
        const rightPanelRowTitle = text("span", "Compact tile workspace");
        rightPanelRowTitle.className = "agpa-sidebar-title";
        rightPanelCopy.append(
          rightPanelRowTitle,
          text(
            "p",
            "Organize the expanded right workspace panel into compact frosted tiles and section cards.",
          ),
        );
        const rightInput = document.createElement("input");
        rightInput.type = "checkbox";
        rightInput.setAttribute("data-agpa-right-panel-enabled", "");
        on(rightInput, "change", () =>
          choose(rightInput.checked, "rightPanelGlass"),
        );
        rightPanelLabel.append(rightPanelCopy, rightInput);
        rightPanelRow.append(rightPanelLabel);
        rightPanelCard.append(rightPanelRow);
        rightPanelGroup.append(text("h3", "Right Panel"), rightPanelCard);

        const libraryGroup = document.createElement("div");
        libraryGroup.className = "agpa-sidebar-group";
        const libraryCard = document.createElement("div");
        libraryCard.className = "agpa-sidebar-card";
        const libraryRow = document.createElement("div");
        libraryRow.className = "agpa-sidebar-row";
        const label = document.createElement("label");
        label.className = "agpa-library-switch-row";
        const libraryCopy = document.createElement("div");
        libraryCopy.className = "agpa-sidebar-copy";
        const libraryRowTitle = text("span", "Enable Library");
        libraryRowTitle.className = "agpa-sidebar-title";
        libraryCopy.append(
          libraryRowTitle,
          text(
            "p",
            "Show generated files and uploads. Disabling keeps your favorites and added files.",
          ),
        );
        const input = document.createElement("input");
        input.type = "checkbox";
        input.setAttribute("data-agpa-library-enabled", "");
        on(input, "change", () => choose(input.checked, "libraryEnabled"));
        label.append(libraryCopy, input);
        libraryRow.append(label);
        libraryCard.append(libraryRow);
        libraryGroup.append(text("h3", "Library"), libraryCard);

        const status = text("p", "");
        status.setAttribute("role", "status");
        section.append(sidebarGroup, rightPanelGroup, libraryGroup, status);
      }
      if (section.parentElement !== host) host.append(section);
      paint();
    }
  }
  function setPreferences(next) {
    preferences = next;
    hide();
    preparePanel();
    const t = toggle(),
      wanted = next.sidebarMode === "open";
    if (
      t &&
      next.sidebarMode !== null &&
      (t.getAttribute("aria-expanded") === "true") !== wanted
    )
      t.click();
    paint();
  }
  const schedule = () => {
    if (stopped || queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      apply();
    });
  };
  const observer = new MutationObserver((records) => {
    if (
      globalThis.__AGPAAffectsRegion?.(
        records,
        "[data-testid=app-icon-new-conversation-button],[data-testid=sidebar-toggle],[data-testid=settings-button],[data-agpa-rail],[role=dialog],[data-testid^=settings-nav-item-],[data-testid=title-menu-bar],[data-testid=pane-titlebar-toolbar],[data-agpa-gemini]",
      ) !== false
    )
      schedule();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["open", "aria-expanded"],
  });
  const titleObserver = new MutationObserver(title);
  titleObserver.observe(document.head, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  on(document, "pointermove", move, { passive: true });
  on(document, "agpa:guest-identity", title);
  on(window, "blur", hide);
  on(window, "resize", hide);
  on(document, "keydown", (e) => {
    if (e.key === "Escape") hide();
  });
  on(document, "pointerdown", (e) => {
    if (peek && !panel?.contains(e.target) && !e.target.closest("[role=menu]"))
      hide();
  });
  on(document, "click", (e) => {
    if (
      e.target.closest("[data-testid=sidebar-toggle]") === toggle() &&
      e.isTrusted
    )
      queueMicrotask(() =>
        choose(
          toggle()?.getAttribute("aria-expanded") === "true"
            ? "open"
            : "compact",
        ),
      );
  });
  const unsub = i18n.subscribe(paint);
  globalThis.__AGWorkspace = {
    version: VERSION,
    setPreferences,
    onResult(id, ok, next) {
      const p = pending.get(id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(id);
      if (ok) {
        setPreferences(next);
        p.resolve();
      } else p.reject(Error());
    },
    status: () => ({
      sidebarMode: preferences.sidebarMode,
      peek,
      title: document.title,
      libraryEnabled: preferences.libraryEnabled !== false,
      rightPanelGlass: preferences.rightPanelGlass !== false,
    }),
    destroy() {
      stopped = true;
      intent.destroy();
      document.body.removeAttribute("data-agpa-layout-ready");
      document.body.style.removeProperty("--agpa-navigation-width");
      document.body.style.removeProperty("--agpa-rail-width");
      panel?.removeAttribute("data-agpa-sidebar-panel");
      panel?.removeAttribute("data-agpa-hover-pane");
      panel?.style.removeProperty("--agpa-expanded-width");
      menuTitle?.remove();
      paneTitle?.remove();
      for (const el of nativePaneTitles)
        el.removeAttribute("data-agpa-native-pane-title");
      nativePaneTitles.clear();
      unsub();
      observer.disconnect();
      titleObserver.disconnect();
      for (const f of listeners) f();
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error());
      }
      pending.clear();
      for (const n of marks) {
        n.removeAttribute("data-agpa-brand");
        n.querySelector("[data-agpa-brand-image]")?.remove();
      }
      if (displayedTitle && document.title === displayedTitle)
        document.title = nativeTitle;
      section?.remove();
      style.remove();
      delete globalThis.__AGWorkspace;
    },
  };
  apply();
  setPreferences(preferences);
})();
