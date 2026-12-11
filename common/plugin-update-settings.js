/* Updates belong to the plugin, independently of Antigravity's updater. */
(() => {
  "use strict";
  const VERSION = "1.2.10";
  if (globalThis.__AGPluginUpdates?.version === VERSION) return;
  globalThis.__AGPluginUpdates?.destroy();
  const i = globalThis.__AGPAI18n,
    pending = new Map();
  let section,
    state = {},
    busy = false,
    stopped = false,
    queued = false,
    currentAction = null,
    disableDialog;
  const nativeLabels = new WeakMap();
  const errors = {
    controlFailed: "Could not change plugin state. Try again.",
    network: "Could not reach GitHub. Check your connection and try again.",
    rateLimited: "GitHub temporarily limited update checks. Try again later.",
    invalidUpdate:
      "The update could not be verified. No installed files were changed.",
    installFailed:
      "The update failed. The previous files were restored when possible.",
    localChanges:
      "Local plugin files were changed. Automatic installation is paused.",
    busy: "Close project editors and finish Computer use setup before updating.",
    noRelease: "No stable release has been published in this repository yet.",
    unsupported:
      "Automatic updates support Linux x86-64, macOS, and Windows x64.",
  };
  function node(tag, key, attrs = {}) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (key) i.set(e, key);
    return e;
  }
  function paint() {
    if (!section) return;
    i.set(section.querySelector("[data-pu-current]"), "Installed: {version}", {
      version: state.current || "…",
    });
    i.set(
      section.querySelector("[data-pu-latest]"),
      state.latest ? "Latest release: {version}" : "",
      { version: state.latest },
    );
    const summary =
      busy && currentAction === "reload"
        ? "Hot reloading plugin…"
        : busy && currentAction === "enabled"
          ? "Applying…"
          : state.installing
            ? "Installing plugin update…"
            : state.checking || busy
              ? "Checking for plugin updates…"
              : state.reloaded
                ? "Hot reloading plugin…"
                : state.error
                  ? errors[state.error] || errors.installFailed
                  : state.result?.phase === "error"
                    ? errors[state.result.error] || errors.installFailed
                    : state.paused === "preview"
                      ? "Local preview: automatic installation is paused to preserve unpublished changes."
                      : state.paused === "source"
                        ? "Run the platform installer to enable automatic updates."
                        : state.paused === "localChanges"
                          ? errors.localChanges
                          : state.available
                            ? "A plugin update is available."
                            : state.lastChecked
                              ? "Your plugin is up to date."
                              : "Updates have not been checked yet.";
    i.set(section.querySelector("[data-pu-summary]"), summary);
    i.set(
      section.querySelector("[data-pu-checked]"),
      state.lastChecked ? "Last checked: {time}" : "",
      {
        time: () =>
          new Intl.DateTimeFormat(i.language, {
            dateStyle: "short",
            timeStyle: "medium",
          }).format(new Date(state.lastChecked)),
      },
    );
    section.querySelector("[data-pu-latest]").hidden = !state.available;
    const input = section.querySelector("[data-pu-automatic]");
    input.checked = state.automatic !== false;
    input.disabled = busy || state.installing || state.pluginEnabled === false;
    const reload = section.querySelector("[data-pu-reload]");
    if (reload) {
      reload.disabled =
        busy || state.installing || state.pluginEnabled === false;
      reload
        .querySelector("span")
        .classList.toggle(
          "agpa-pu-spin",
          !!((busy && currentAction === "reload") || state.reloaded),
        );
    }
    const check = section.querySelector("[data-pu-check]");
    check.disabled = busy || state.checking || state.installing;
    check
      .querySelector("span")
      .classList.toggle(
        "agpa-pu-spin",
        !!(
          (busy && !["enabled", "reload"].includes(currentAction)) ||
          state.checking ||
          state.installing
        ),
      );
    const install = section.querySelector("[data-pu-install]");
    install.hidden =
      !state.available || !!state.paused || state.pluginEnabled === false;
    install.disabled = busy || state.installing;
    const enabled = section.querySelector("[data-pu-enabled]");
    enabled.checked = state.pluginEnabled !== false;
    enabled.disabled = busy || state.installing;
    i.set(
      section.querySelector("[data-pu-enabled-description]"),
      state.pluginEnabled === false
        ? "Plugin disabled. Enable it here to restore customizations. Desktop and browser access must be enabled separately."
        : "Pause all customizations without uninstalling. Your settings and sessions are kept.",
    );
    section.setAttribute("aria-busy", String(!!(busy || state.installing)));
  }
  function request(action, value = true) {
    return new Promise((resolve, reject) => {
      const requestId = crypto.randomUUID(),
        timer = setTimeout(() => {
          pending.delete(requestId);
          reject(Error("timeout"));
        }, 75000);
      pending.set(requestId, { resolve, reject, timer });
      try {
        globalThis.__agpaPluginUpdate(
          JSON.stringify({ requestId, action, value }),
        );
      } catch {
        clearTimeout(timer);
        pending.delete(requestId);
        reject(Error("unavailable"));
      }
    });
  }
  async function act(action, value = true) {
    if (busy) return;
    busy = true;
    currentAction = action;
    paint();
    try {
      state = await request(action, value);
    } catch {
      state = {
        ...state,
        error: action === "enabled" ? "controlFailed" : "installFailed",
      };
    } finally {
      busy = false;
      currentAction = null;
      paint();
    }
  }
  async function refresh() {
    if (busy || stopped) return;
    try {
      state = await request("status");
      paint();
    } catch {}
  }
  async function openAndCheck() {
    if (!document.querySelector("[data-testid=settings-nav-item-App]"))
      document.querySelector("[data-testid=settings-button]")?.click();
    for (let n = 0; n < 30; n++) {
      const nav = document.querySelector("[data-testid=settings-nav-item-App]");
      if (nav) {
        if (typeof globalThis.__AGSettingsNavigation?.open === "function") {
          globalThis.__AGSettingsNavigation.open("plugin");
        } else {
          nav.click();
        }
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    for (let n = 0; n < 30; n++) {
      mount();
      if (section?.isConnected) {
        section.scrollIntoView({ block: "center", behavior: "instant" });
        await act("check");
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  function updateMenu() {
    const owner = [
      ...document.querySelectorAll("[data-testid=title-menu-bar-item]"),
    ].find((e) => e.textContent.trim() === "Antigravity");
    const container = owner?.parentElement,
      options = [
        ...(container?.querySelectorAll(
          "[data-testid=title-menu-bar-option]:not([data-pu-menu])",
        ) || []),
      ];
    const official = options.find(
      (e) =>
        !e.hasAttribute("tabindex") &&
        !e.classList.contains("pointer-events-none"),
    );
    if (!official) return;
    const label = official.querySelector("span");
    if (!label) return;
    if (!nativeLabels.has(label)) {
      nativeLabels.set(label, label.textContent);
      label.setAttribute("data-pu-native-update", "");
    }
    i.set(label, "Check Antigravity Updates");
    if (container.querySelector("[data-pu-menu]")) return;
    const button = node("button", null, {
      type: "button",
      class: official.className,
      "data-testid": "title-menu-bar-option",
      "data-pu-menu": "",
    });
    button.append(node("span", "Check Plugin Updates"));
    button.onclick = () => {
      owner.click();
      openAndCheck();
    };
    const row = document.createElement("div");
    row.append(button);
    official.parentElement.parentElement.append(row);
  }
  function escape(event) {
    if (event.key === "Escape" && disableDialog?.open) {
      event.preventDefault();
      event.stopImmediatePropagation();
      disableDialog.close();
      paint();
    }
  }
  window.addEventListener("keydown", escape, true);
  function mount() {
    if (stopped) return;
    updateMenu();
    const pluginPage =
      globalThis.__AGSettingsNavigation?.getPage?.("plugin") || null;
    const nav = document.querySelector("[data-testid=settings-nav-item-App]"),
      heading = [...document.querySelectorAll("[role=dialog] h2")].find(
        (h) => h.textContent.trim() === nav?.textContent.trim(),
      ),
      appHost = heading?.closest("div.p-6");
    const host = pluginPage || appHost;
    if (!host) return;
    if (!section) {
      section = node("section", null, {
        "data-agpa-plugin-updates": "",
        class: "agpa-plugin-update-section",
      });
      const label = node("label", null, { class: "agpa-pu-toggle" }),
        input = node("input", null, {
          type: "checkbox",
          "data-pu-automatic": "",
        });
      input.addEventListener("change", () => act("automatic", input.checked));
      const autoCopy = node("div", null, { class: "agpa-pu-copy" });
      autoCopy.append(
        node("span", "Automatically install plugin updates", {
          class: "agpa-pu-title",
        }),
        node(
          "p",
          "Checks every 24 hours. Updates preserve your settings and open pages.",
        ),
      );
      label.append(autoCopy, input);
      const reload = node("button", null, {
          type: "button",
          "data-pu-reload": "",
        }),
        reloadSpin = node("span", null, { "aria-hidden": "true" });
      reloadSpin.textContent = "↻";
      reload.append(reloadSpin, node("span", "Hot reload"));
      reload.onclick = () => act("reload");
      const check = node("button", null, {
          type: "button",
          "data-pu-check": "",
        }),
        spin = node("span", null, { "aria-hidden": "true" });
      spin.textContent = "↻";
      check.append(spin, node("span", "Check Plugin Updates"));
      check.onclick = () => act("check");
      const install = node("button", "Install update", {
        type: "button",
        class: "agpa-pu-primary",
        "data-pu-install": "",
      });
      install.onclick = () => act("install");
      const actions = node("div", null, { class: "agpa-pu-actions" });
      actions.append(reload, check, install);
      const enabled = node("input", null, {
        type: "checkbox",
        "data-pu-enabled": "",
      });
      const cancel = node("button", "Cancel", { type: "button" }),
        confirm = node("button", "Disable plugin", {
          type: "button",
          class: "agpa-pu-danger",
          "data-pu-disable-confirm": "",
        });
      cancel.onclick = () => {
        disableDialog.close();
        paint();
      };
      confirm.onclick = () => {
        disableDialog.close();
        act("enabled", false);
      };
      disableDialog = node("dialog", null, {
        class: "agpa-pu-confirm",
        "aria-labelledby": "agpa-pu-disable-title",
      });
      disableDialog.append(
        node("h3", "Disable plugin?", { id: "agpa-pu-disable-title" }),
        node(
          "p",
          "Customizations will be paused and Computer use and Browser use disconnected. Settings and Gemini sessions are kept. Enable the plugin again here; enable tool access separately.",
        ),
        node("div", null, { class: "agpa-pu-actions" }),
      );
      disableDialog.lastElementChild.append(cancel, confirm);
      disableDialog.addEventListener("cancel", () => queueMicrotask(paint));
      enabled.onchange = () => {
        if (enabled.checked) act("enabled", true);
        else {
          paint();
          disableDialog.showModal();
          cancel.focus();
        }
      };
      const control = node("div", null, {
          class: "agpa-pu-row agpa-pu-control",
        }),
        controlLabel = node("label", null, { class: "agpa-pu-toggle" }),
        controlCopy = node("div", null, { class: "agpa-pu-copy" });
      controlCopy.append(
        node("span", "Enable plugin", { class: "agpa-pu-title" }),
        node("p", null, { "data-pu-enabled-description": "" }),
      );
      controlLabel.append(controlCopy, enabled);
      control.append(controlLabel);
      const autoRow = node("div", null, { class: "agpa-pu-row" });
      autoRow.append(label);
      const statusRow = node("div", null, {
          class: "agpa-pu-row agpa-pu-status-row",
        }),
        statusCopy = node("div", null, { class: "agpa-pu-copy" });
      statusCopy.append(
        node("p", null, { "data-pu-current": "", class: "agpa-pu-title" }),
        node("p", null, { "data-pu-latest": "" }),
        node("p", null, {
          "data-pu-summary": "",
          role: "status",
          "aria-live": "polite",
        }),
        node("p", null, { "data-pu-checked": "" }),
      );
      statusRow.append(statusCopy, actions);
      const card = node("div", null, { class: "agpa-pu-card" });
      card.append(control, autoRow, statusRow);
      section.append(node("h3", "Plugin updates"), card, disableDialog);
      refresh();
    }
    if (pluginPage) {
      const title = pluginPage.querySelector(".agpa-settings-page-title");
      if (title) {
        if (title.nextElementSibling !== section) title.after(section);
      } else if (section.parentElement !== pluginPage) {
        pluginPage.prepend(section);
      }
    } else if (section.parentElement !== host) {
      // Fallback when Settings navigation is unavailable: place below native Application block.
      host.append(section);
    }
    paint();
  }
  const style = node("style");
  style.textContent =
    ".agpa-plugin-update-section{display:flex;flex-direction:column;gap:8px;margin-top:20px;font-size:13px;color:var(--foreground,#0a0a0c)}.agpa-plugin-update-section>h3{display:inline-flex;align-items:center;gap:6px;font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:1.4;margin:0;color:var(--foreground,#0a0a0c)}.agpa-plugin-update-section>h3::after{content:var(--agpa-plugin-badge,'(plugin)') / '';font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3)}.agpa-pu-card{display:flex;flex-direction:column;border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}.agpa-pu-row{box-sizing:border-box;width:100%;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3))}.agpa-pu-row+.agpa-pu-row{border-top:1px solid var(--border,rgba(10,10,12,.08))}.agpa-pu-status-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.agpa-pu-copy{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}.agpa-pu-title{font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);line-height:1.4;color:var(--foreground,#0a0a0c);margin:0}.agpa-plugin-update-section p{font-size:var(--agpa-row-desc-size,12.25px);line-height:1.45;color:var(--muted-foreground,#71717a);margin:0}.agpa-plugin-update-section p.agpa-pu-title{font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);color:var(--foreground,#0a0a0c)}.agpa-plugin-update-section p:empty{display:none}.agpa-pu-toggle{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;cursor:pointer}.agpa-pu-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex-shrink:0}.agpa-pu-actions button{display:inline-flex;gap:6px;align-items:center;background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);font:500 12.5px/1.35 system-ui,-apple-system,sans-serif;border:0;border-radius:999px;padding:6px 14px;cursor:pointer}.agpa-pu-actions button:hover:not(:disabled){background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}.agpa-pu-actions button.agpa-pu-primary{background:var(--primary,#2f75c3);color:var(--primary-foreground,#fff);border-radius:8px}.agpa-pu-actions button[hidden]{display:none}.agpa-pu-actions button:disabled{opacity:.5;cursor:wait}.agpa-pu-spin{display:inline-block;animation:agpa-plugin-update-spin 1s linear infinite}@keyframes agpa-plugin-update-spin{to{transform:rotate(360deg)}}";
  style.textContent +=
    "body[data-agpa-plugin-disabled] [data-agpa-open-gemini]{display:none!important}.agpa-pu-toggle input{appearance:none;-webkit-appearance:none;position:relative;width:var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11));height:var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6));border-radius:9999px;background:var(--agpa-switch-off-bg,color-mix(in srgb,var(--foreground,#0a0a0c) 16%,var(--card,var(--background,#fff))));cursor:pointer;flex-shrink:0;transition:background-color .2s ease-in-out;border:0;margin:0}.agpa-pu-toggle input::after{content:'';position:absolute;top:50%;left:0;width:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));height:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transform:translate(var(--agpa-switch-off-x,calc((var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%);transition:transform .2s ease-in-out}.agpa-pu-toggle input:checked{background:var(--agpa-switch-on-bg,var(--color-primary,var(--primary,#2f71e3)))}.agpa-pu-toggle input:checked::after{transform:translate(var(--agpa-switch-on-x,calc(var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4)) - (var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%)}.agpa-pu-toggle input:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}.agpa-pu-confirm{width:min(460px,calc(100vw - 40px));padding:24px;border-radius:14px;border:1px solid var(--border,rgba(10,10,12,.12));background:var(--background,#fff);color:var(--foreground,#0a0a0c);font:13px/1.6 system-ui,-apple-system,sans-serif;box-shadow:0 16px 40px rgba(0,0,0,.18)}.agpa-pu-confirm h3{font-size:16px;font-weight:600;margin:0}.agpa-pu-confirm::backdrop{background:#0006}.agpa-pu-confirm .agpa-pu-actions{justify-content:flex-end;margin-top:20px}.agpa-pu-danger{background:#dc2626!important;color:#fff!important;border-radius:8px!important}";
  document.head.append(style);
  const scheduleMount = () => {
    if (queued || stopped) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      mount();
    });
  };
  const observer = new MutationObserver(scheduleMount);
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("agpa:settings-page", scheduleMount);
  const interval = setInterval(() => {
    if (section?.getClientRects().length) refresh();
  }, 1500);
  const unsubscribe = i.subscribe(paint);
  globalThis.__AGPluginUpdates = {
    version: VERSION,
    onResult(id, ok, next) {
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      clearTimeout(p.timer);
      ok ? p.resolve(next) : p.reject(Error("failed"));
    },
    status: () => state,
    openAndCheck,
    destroy() {
      stopped = true;
      observer.disconnect();
      clearInterval(interval);
      unsubscribe();
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error("closed"));
      }
      pending.clear();
      disableDialog?.close();
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("agpa:settings-page", scheduleMount);
      for (const label of document.querySelectorAll(
        "[data-pu-native-update]",
      )) {
        label.textContent = nativeLabels.get(label) || label.textContent;
        label.removeAttribute("data-pu-native-update");
      }
      for (const button of document.querySelectorAll("[data-pu-menu]"))
        button.parentElement.remove();
      section?.remove();
      style.remove();
      delete globalThis.__AGPluginUpdates;
    },
  };
  mount();
})();
