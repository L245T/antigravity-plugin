/* Browser choice and native consent; automation is provided by Chrome DevTools MCP. */
(() => {
  "use strict";
  const VERSION = "1.9.6";
  if (globalThis.__AGCompanion?.version === VERSION) return;
  globalThis.__AGCompanion?.destroy();
  const i18n = globalThis.__AGPAI18n,
    pending = new Map(),
    createPicker = globalThis.__AGPABrowserPicker,
    icons = globalThis.__AGPA_BROWSER_ICONS__;
  delete globalThis.__AGPABrowserPicker;
  delete globalThis.__AGPA_BROWSER_ICONS__;
  delete globalThis.__AGPABrowserSetupState;
  let state = { browser: {} },
    loaded = false,
    section,
    signature = "",
    busy = false,
    error = "",
    polling = false,
    destroyed = false;
  const messages = {
    permission:
      "Permission denied. Check access to the plugin configuration folder.",
    config:
      "The MCP configuration is invalid. Fix it in native Antigravity settings, then retry.",
    serverConflict:
      "The browser MCP name belongs to another installation. Resolve the conflict in native MCP settings.",
    engine: "Update Antigravity to use its bundled browser tools.",
  };
  function node(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") i18n.set(n, v);
      else n.setAttribute(k, v);
    }
    n.append(...children);
    return n;
  }
  function button(label, click, cls = "") {
    const b = node("button", {
      type: "button",
      class: "agpa-comp-button " + cls,
      text: label,
    });
    b.addEventListener("click", click);
    return b;
  }
  function manualBrowserSetup(url) {
    const address = node("input", {
      type: "text",
      value: url,
      readonly: "",
      "aria-label": i18n.t("Browser settings address"),
    });
    const copy = button("Copy", async () => {
      try {
        await navigator.clipboard.writeText(url);
        i18n.set(copy, "Copied");
      } catch {
        address.focus();
        address.select();
      }
    });
    return node("div", { class: "agpa-comp-browser-address" }, address, copy);
  }
  function request(action, value = true) {
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID(),
        timer = setTimeout(() => {
          pending.delete(id);
          reject(Error(i18n.t("The plugin did not respond. Try again.")));
        }, 65000);
      pending.set(id, { resolve, reject, timer });
      try {
        globalThis.__agpaCompanion(
          JSON.stringify({ requestId: id, action, value }),
        );
      } catch {
        clearTimeout(timer);
        pending.delete(id);
        reject(Error(i18n.t("The plugin is unavailable.")));
      }
    });
  }
  function accept(next) {
    const first = !loaded;
    state = next;
    loaded = true;
    if (first && next.browser?.enabled && next.browser?.registered)
      globalThis.__AGNativeMcp
        ?.refresh("antigravity-plugin-browser")
        .catch(() => {});
  }
  async function refresh() {
    if (polling || destroyed) return;
    polling = true;
    try {
      accept(await request("status"));
      render();
    } catch (e) {
      error = e.message;
      render();
    } finally {
      polling = false;
    }
  }
  async function act(action, value = true) {
    if (busy) return;
    const previousEngineVersion = state.browser.engineVersion;
    const focus = document.activeElement?.hasAttribute(
      "data-agpa-browser-toggle",
    );
    busy = true;
    error = "";
    render();
    try {
      accept(await request(action, value));
      if (
        ["setupBrowser", "disableBrowser", "selectBrowser"].includes(action) ||
        previousEngineVersion !== state.browser.engineVersion
      )
        await globalThis.__AGNativeMcp
          ?.refresh("antigravity-plugin-browser")
          .catch(() => {});
    } catch (e) {
      error = e.message;
    } finally {
      busy = false;
      render();
      if (focus) section?.querySelector("[data-agpa-browser-toggle]")?.focus();
    }
  }
  function render() {
    if (destroyed) return;
    const host = globalThis.__AGSettingsNavigation?.getPage("browser");
    if (!host) return;
    if (section?.parentElement !== host) {
      section?.remove();
      section = node("section", {
        class: "agpa-comp-section",
        "data-agpa-browser-setting": "",
      });
      host.append(section);
      signature = "";
    }
    if (!globalThis.__AGSettingsNavigation.isOpen("browser")) return;
    const b = state.browser,
      key = JSON.stringify([b, busy, error, loaded, i18n.language]);
    if (signature === key) return;
    signature = key;
    const pickerWasOpen =
      section
        .querySelector("[data-agpa-browser-trigger]")
        ?.getAttribute("aria-expanded") === "true";
    // Polling never destroys an open keyboard/pointer menu.
    if (pickerWasOpen && !busy) {
      signature = "";
      return;
    }
    const toggle = button(
      busy ? "Saving…" : b.enabled ? "Enabled" : "Disabled",
      () => act(b.enabled ? "disableBrowser" : "setupBrowser"),
      "agpa-comp-enable-switch",
    );
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", String(!!b.enabled));
    toggle.setAttribute("aria-label", i18n.t("External browser"));
    toggle.setAttribute("data-agpa-browser-toggle", "");
    toggle.append(
      node(
        "span",
        { class: "agpa-comp-switch-track", "aria-hidden": "true" },
        node("span", { class: "agpa-comp-switch-thumb" }),
      ),
    );
    const content = [
      node(
        "div",
        { class: "agpa-comp-enable-row", "data-agpa-browser-activation": "" },
        node("span", {
          class: "agpa-comp-enable-status",
          "data-on": String(!!b.enabled),
          text: b.enabled
            ? "External browser is enabled"
            : "External browser is disabled",
        }),
        toggle,
      ),
    ];
    if (loaded && b.enabled) {
      const available = b.available || [];
      if (available.length) {
        const picker = createPicker({
          items: available,
          value: b.selectedBrowser,
          icons,
          label: i18n.t("Your browser"),
          onChange: (id) => act("selectBrowser", id),
        });
        content.push(
          node(
            "div",
            { class: "agpa-comp-browser-choice" },
            node("span", { text: "Your browser" }),
            picker,
          ),
        );
      }
      if (!b.engineAvailable)
        content.push(
          node("p", {
            class: "agpa-comp-notice",
            text: "Update Antigravity to use its bundled browser tools.",
          }),
        );
      else if (!available.length)
        content.push(
          node("p", {
            class: "agpa-comp-notice",
            text: "Install a Chromium-based browser, then reopen these settings.",
          }),
        );
      else {
        const manual =
          b.platform === "win32" && !b.debugging && !b.connecting && b.debugUrl;
        const label = b.connected
          ? b.active === false
            ? "Ready when needed"
            : "Connected"
          : b.connecting
            ? "Connecting to your browser…"
            : "Browser permission";
        const description = b.connected
          ? b.active === false
            ? "Browser control has been released. Antigravity reconnects when you use a browser tool; your browser may ask you to approve again."
            : "Antigravity is connected. Control is released after the task or after one minute without browser operations."
          : b.connecting
            ? "Approve the connection prompts in all browser windows, profiles and installed web apps (PWAs). The first connection may take longer while existing tabs are prepared."
            : b.error === "browserPermission"
              ? "Could not finish connecting. Check the browser permission prompt, then try again."
              : manual
                ? "Paste this address into your browser. Open Remote debugging and turn on Allow remote debugging for this browser instance."
                : b.debugging && b.platform === "win32"
                  ? "Select Connect browser, then approve the request in your browser."
                  : "Open your browser’s remote-debugging page, turn on Allow remote debugging, and approve the browser’s connection prompt. This page updates automatically.";
        const connectAction =
          !manual && !b.connected
            ? button(
                b.connecting ? "Connecting…" : "Connect browser",
                () => act("connectBrowser"),
                "primary agpa-comp-connect",
              )
            : null;
        content.push(
          node(
            "div",
            {
              class: "agpa-comp-connection",
              role: "status",
              "data-agpa-browser-connection": b.connected
                ? "ready"
                : b.connecting
                  ? "connecting"
                  : "permission",
            },
            node("span", {
              "aria-hidden": "true",
              class: b.connected
                ? "passed"
                : b.connecting
                  ? "agpa-comp-spinner"
                  : "pending",
              text: b.connected ? "✓" : b.connecting ? "" : "●",
            }),
            node(
              "div",
              {},
              node("strong", { text: label }),
              node("p", { class: "agpa-comp-muted", text: description }),
            ),
            ...(connectAction ? [connectAction] : []),
          ),
        );
        if (manual) content.push(manualBrowserSetup(b.debugUrl));
        if (b.connected)
          content.push(
            node("p", {
              class: "agpa-comp-muted",
              text: "Ask Antigravity: Use my connected browser to compare two open pages and summarize their differences.",
            }),
          );
      }
    }
    if (!loaded)
      content.push(node("p", { class: "agpa-comp-muted", text: "Checking…" }));
    if (error)
      content.push(
        node(
          "p",
          {
            class: "agpa-comp-error",
            "data-agpa-comp-error": "",
            role: "alert",
          },
          document.createTextNode(error),
        ),
      );
    section.replaceChildren(...content);
    for (const n of section.querySelectorAll("button"))
      n.disabled =
        busy || !loaded || (b.connecting && n.classList.contains("primary"));
  }
  const style = node("style", { text: "" });
  style.textContent = `
 .agpa-comp-section{display:flex;flex-direction:column;gap:0;font-size:13px;color:var(--foreground,#0a0a0c);border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}
 .agpa-comp-section>*{box-sizing:border-box;width:100%;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3))}
 .agpa-comp-section>*+*{border-top:1px solid var(--border,rgba(10,10,12,.08))}
 .agpa-comp-section p{margin:0;line-height:1.5}
 .agpa-comp-muted{color:var(--muted-foreground,#71717a);font-size:var(--agpa-row-desc-size,12.25px)}
 .agpa-comp-button{font-family:inherit;font-size:12.5px;font-weight:500;line-height:1.35;color:var(--foreground,#0a0a0c);border:0;background:var(--secondary,rgba(10,10,12,.06));border-radius:999px;padding:6px 14px;cursor:pointer;align-self:flex-start}
 .agpa-comp-button:hover:not(:disabled){background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
 .agpa-comp-button.primary{color:var(--primary-foreground,#fff);background:var(--primary,#2f75c3);border-radius:8px}
 .agpa-comp-button.primary:hover:not(:disabled){filter:brightness(1.06)}
 .agpa-comp-button:disabled{opacity:.5;cursor:default}
 .agpa-comp-button:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
 .agpa-comp-enable-row{display:flex;align-items:center;justify-content:space-between;gap:16px}
 .agpa-comp-enable-status{display:flex;align-items:center;gap:10px;font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);color:var(--foreground,#0a0a0c)}
 .agpa-comp-enable-status:before{content:'';width:8px;height:8px;background:var(--muted-foreground,#a1a1aa);border-radius:50%}
 .agpa-comp-enable-status[data-on=true]:before{background:#22c55e}
 .agpa-comp-enable-switch{display:inline-flex;align-items:center;gap:10px;border:0 !important;padding:0 !important;background:transparent !important;box-shadow:none !important;border-radius:0;align-self:auto;font-size:12px;color:var(--muted-foreground,#71717a)}
 .agpa-comp-switch-track{display:block;position:relative;width:var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11));height:var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6));background:var(--agpa-switch-off-bg,color-mix(in srgb,var(--foreground,#0a0a0c) 16%,var(--card,var(--background,#fff))));border-radius:9999px;padding:0;box-sizing:border-box;transition:background-color .2s ease-in-out}
 .agpa-comp-switch-thumb{position:absolute;top:50%;left:0;display:block;width:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));height:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transform:translate(var(--agpa-switch-off-x,calc((var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%);transition:transform .2s ease-in-out}
 .agpa-comp-enable-switch[aria-checked=true] .agpa-comp-switch-track{background:var(--agpa-switch-on-bg,var(--color-primary,var(--primary,#2f71e3)))}
 .agpa-comp-enable-switch[aria-checked=true] .agpa-comp-switch-thumb{transform:translate(var(--agpa-switch-on-x,calc(var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4)) - (var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%)}
 .agpa-comp-browser-choice{display:flex;align-items:center;justify-content:space-between;gap:16px}
 .agpa-comp-connection{display:flex;align-items:center;gap:12px 16px;flex-wrap:wrap}
 .agpa-comp-connection>span{align-self:flex-start;margin-top:2px;flex-shrink:0}
 .agpa-comp-connection>div{display:grid;gap:6px;flex:1;min-width:200px}
 .agpa-comp-connect{margin-left:auto;flex-shrink:0;align-self:center;white-space:nowrap}
 .agpa-comp-connection strong{font-weight:500}
 .passed{color:#16a34a}.pending{color:#d97706}
 .agpa-comp-notice{background:var(--muted,rgba(10,10,12,.03));border:0;border-radius:0}
 .agpa-comp-error{color:#dc2626}
 .agpa-comp-spinner{width:12px;height:12px;border:2px solid #8884;border-top-color:var(--primary,#2f75c3);border-radius:50%;animation:agpa-browser-spin .8s linear infinite}
 @keyframes agpa-browser-spin{to{transform:rotate(360deg)}}
 .agpa-comp-browser-address{display:flex;gap:8px;align-items:center}
 .agpa-comp-browser-address input{flex:1;min-width:0;padding:6px 10px;border-radius:8px;border:1px solid var(--border,rgba(10,10,12,.12));background:var(--background,#fff);color:var(--foreground,#0a0a0c);font:12px ui-monospace,SFMono-Regular,Menlo,monospace}
 .agpa-browser-picker{margin-left:auto}
 .agpa-browser-trigger{display:inline-flex;align-items:center;gap:8px;min-width:170px;text-align:left;background:var(--secondary,rgba(10,10,12,.06));border-radius:999px;padding:6px 12px}
 .agpa-browser-arrow{margin-left:auto;opacity:.65}
 .agpa-browser-icon{display:inline-block;width:16px;height:16px;object-fit:contain;flex-shrink:0;text-align:center;line-height:16px}
 .agpa-browser-popup{box-sizing:border-box;position:fixed;inset:auto;margin:0;padding:5px;overflow:auto;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:10px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.14)}
 .agpa-browser-option{display:flex;align-items:center;gap:10px;min-height:34px;padding:0 10px;border-radius:6px;cursor:pointer;font:inherit}
 .agpa-browser-option:hover,.agpa-browser-option[data-active]{background:var(--secondary,rgba(10,10,12,.06))}
 .agpa-browser-check{margin-left:auto;font-size:12px}
 `;
  document.head.append(style);
  const unsubscribe = i18n.subscribe(render),
    onPage = () => {
      render();
      refresh();
    };
  window.addEventListener("agpa:settings-page", onPage);
  const timer = setInterval(() => {
    if (
      !busy &&
      !document.hidden &&
      globalThis.__AGSettingsNavigation?.isOpen("browser")
    )
      refresh();
  }, 2000);
  globalThis.__AGCompanion = {
    version: VERSION,
    receive(next) {
      accept(next);
      render();
    },
    onResult(id, ok, next) {
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      clearTimeout(p.timer);
      ok
        ? p.resolve(next)
        : p.reject(
            Error(
              i18n.t(
                messages[next?.error] ||
                  "The request failed. Check the connection and try again.",
              ),
            ),
          );
    },
    status: () => state,
    destroy() {
      destroyed = true;
      clearInterval(timer);
      unsubscribe();
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error("Disconnected."));
      }
      pending.clear();
      section?.remove();
      style.remove();
      window.removeEventListener("agpa:settings-page", onPage);
      delete globalThis.__AGCompanion;
    },
  };
  refresh();
})();
