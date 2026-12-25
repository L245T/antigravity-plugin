/* Browser choice and native consent; automation is provided by Chrome DevTools MCP. */
(() => {
  "use strict";
  const VERSION = "1.9.23";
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
    testing = false,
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
  function manualBrowserSetup(
    url,
    label = "Browser settings address",
    onOpen = null,
  ) {
    const address = node("input", {
      type: "text",
      value: url,
      readonly: "",
      "aria-label": i18n.t(label),
    });
    const actions = [];
    if (onOpen) actions.push(button("Open", onOpen));
    const copy = button("Copy", async () => {
      try {
        await navigator.clipboard.writeText(url);
        i18n.set(copy, "Copied");
      } catch {
        address.focus();
        address.select();
      }
    });
    actions.push(copy);
    return node(
      "div",
      { class: "agpa-comp-browser-address" },
      address,
      ...actions,
    );
  }
  function createModeSwitch(mode) {
    const group = node("div", {
      class: "agpa-comp-segmented",
      role: "radiogroup",
      "aria-label": i18n.t("Connection mode"),
      "data-agpa-browser-mode": "",
    });
    for (const [id, label] of [
      ["debugger", "Remote debugging"],
      ["playwright", "Playwright MCP"],
    ]) {
      const option = node("button", {
        type: "button",
        role: "radio",
        class: "agpa-comp-segment",
        "aria-checked": String(mode === id),
        "data-mode": id,
        text: label,
      });
      option.addEventListener("click", () => {
        if (mode !== id) act("setConnectionMode", id);
      });
      group.append(option);
    }
    return group;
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
  async function runBrowserTest() {
    if (busy || testing || destroyed) return;
    testing = true;
    error = "";
    render();
    try {
      accept(await request("testBrowser", true));
    } catch (e) {
      error = e.message;
    } finally {
      testing = false;
      render();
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
    let shouldAutoTest = false;
    try {
      accept(await request(action, value));
      if (
        [
          "setupBrowser",
          "disableBrowser",
          "selectBrowser",
          "setConnectionMode",
          "setPlaywrightToken",
        ].includes(action) ||
        previousEngineVersion !== state.browser.engineVersion
      )
        await globalThis.__AGNativeMcp
          ?.refresh("antigravity-plugin-browser")
          .catch(() => {});
      if (
        action === "setPlaywrightToken" &&
        typeof value === "string" &&
        value.trim() &&
        state.browser?.enabled &&
        state.browser?.connectionMode === "playwright"
      )
        shouldAutoTest = true;
    } catch (e) {
      error = e.message;
    } finally {
      busy = false;
      render();
      if (focus) section?.querySelector("[data-agpa-browser-toggle]")?.focus();
    }
    if (shouldAutoTest) await runBrowserTest();
  }
  function richText(key, cls = "") {
    const p = node("p", cls ? { class: cls } : {});
    const translated = i18n.t(key);
    const parts = String(translated).split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        const strong = document.createElement("strong");
        strong.textContent = part.slice(2, -2);
        p.append(strong);
      } else {
        p.append(document.createTextNode(part));
      }
    }
    return p;
  }
  function inlineAction(label, onClick) {
    const b = node("button", {
      type: "button",
      class: "agpa-comp-inline-action",
      text: label,
    });
    b.addEventListener("click", onClick);
    return b;
  }
  function buildPlaywrightStatusRow(b) {
    const runtimeOk = b.playwrightRuntimeAvailable !== false;
    const configured = runtimeOk && !!b.playwrightTokenSet && !!b.registered;
    const ts = b.testStatus?.mode === "playwright" ? b.testStatus : null;
    const connState = !runtimeOk
      ? "permission"
      : !configured
        ? "permission"
        : testing
          ? "connecting"
          : ts
            ? ts.ok
              ? "ready"
              : "permission"
            : "ready";
    const testState = testing
      ? "testing"
      : ts
        ? ts.ok
          ? "passed"
          : "failed"
        : "idle";
    const iconClass = !runtimeOk || !configured
      ? "pending"
      : testing
        ? "agpa-comp-spinner"
        : ts
          ? ts.ok
            ? "passed"
            : "failed"
          : "passed";
    const iconText = !runtimeOk || !configured
      ? "●"
      : testing
        ? ""
        : ts
          ? ts.ok
            ? "✓"
            : "✕"
          : "✓";
    const title = !runtimeOk
      ? "Node.js (npx) required"
      : !configured
        ? "Extension token required"
        : testing
          ? "Testing browser call…"
          : ts
            ? ts.ok
              ? "Ready · Call succeeded"
              : "Call failed"
            : "Configured (on demand)";
    const descNode = !runtimeOk
      ? node("p", {
          class: "agpa-comp-muted",
          text: "Install Node.js so Antigravity can run Playwright MCP Bridge automatically.",
        })
      : !configured
        ? node("p", {
            class: "agpa-comp-muted",
            text: "Open Playwright MCP Bridge in Chrome and paste its token below to finish setup.",
          })
        : testing
          ? node("p", {
              class: "agpa-comp-muted",
              text: "Verifying that Antigravity can invoke your browser.",
            })
          : ts && !ts.ok
            ? node(
                "p",
                { class: "agpa-comp-muted agpa-comp-error" },
                document.createTextNode(
                  ts.error || i18n.t("Could not reach the browser."),
                ),
              )
            : node("p", {
                class: "agpa-comp-muted",
                text: "Connects on demand for each browser task without repeated approval prompts.",
              });
    const actions = [];
    if (!configured && b.playwrightStoreUrl) {
      actions.push(
        button("Chrome Web Store", () => act("openPlaywrightStore")),
      );
    }
    if (configured) {
      const testBtn = button(
        testing ? "Testing…" : "Test connection",
        () => runBrowserTest(),
      );
      testBtn.setAttribute("data-agpa-browser-test", "");
      actions.push(testBtn);
    }
    return node(
      "div",
      {
        class: "agpa-comp-connection",
        role: "status",
        "data-agpa-browser-connection": connState,
        "data-agpa-browser-test-row": testState,
      },
      node(
        "div",
        { class: "agpa-comp-status-copy" },
        node(
          "div",
          { class: "agpa-comp-status-heading" },
          node("span", {
            "aria-hidden": "true",
            class: iconClass,
            text: iconText,
          }),
          node("strong", { text: title }),
        ),
        descNode,
      ),
      ...(actions.length
        ? [node("div", { class: "agpa-comp-actions" }, ...actions)]
        : []),
    );
  }
  function render() {
    if (destroyed) return;
    if (style && !style.isConnected) document.head.append(style);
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
      key = JSON.stringify([b, busy, testing, error, loaded, i18n.language]);
    if (signature === key) return;
    signature = key;
    const pickerWasOpen =
      section
        .querySelector("[data-agpa-browser-trigger]")
        ?.getAttribute("aria-expanded") === "true";
    const tokenInput = section.querySelector("[data-agpa-playwright-token]");
    const editingToken =
      !!tokenInput &&
      (document.activeElement === tokenInput || !!tokenInput.value.trim());
    // Polling never destroys an open keyboard/pointer menu or an in-progress token paste.
    if ((pickerWasOpen || editingToken) && !busy) {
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
      const mode = b.connectionMode === "playwright" ? "playwright" : "debugger";
      content.push(
        node(
          "div",
          { class: "agpa-comp-mode-section" },
          node(
            "div",
            { class: "agpa-comp-browser-choice agpa-comp-mode-header" },
            node(
              "div",
              { class: "agpa-comp-mode-title" },
              node("span", { text: "Connection mode" }),
              node("span", {
                class: "agpa-comp-recommend-badge",
                text: "Playwright recommended",
              }),
            ),
            createModeSwitch(mode),
          ),
          node(
            "div",
            { class: "agpa-comp-mode-notes" },
            richText(
              "**Remote debugging**: requires browser debugging enabled and re-prompts after idle disconnects.",
              "agpa-comp-mode-hint",
            ),
            richText(
              "**Playwright extension**: configure token once to **connect on demand without repeated prompts** and **isolate tab groups per conversation**.",
              "agpa-comp-mode-hint",
            ),
          ),
        ),
      );
      if (mode === "playwright") {
        const tokenField = node("input", {
          type: "password",
          autocomplete: "off",
          spellcheck: "false",
          "data-agpa-playwright-token": "",
          "aria-label": i18n.t("Extension token"),
          placeholder: b.playwrightTokenSet
            ? i18n.t("Saved ({hint}) — paste to replace", {
                hint: b.playwrightTokenHint || "••••",
              })
            : i18n.t("Paste PLAYWRIGHT_MCP_EXTENSION_TOKEN"),
        });
        const saveToken = () => {
          const raw = tokenField.value.trim();
          if (!raw) {
            tokenField.focus();
            return;
          }
          tokenField.value = "";
          act("setPlaywrightToken", raw);
        };
        tokenField.addEventListener("keydown", (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            saveToken();
          }
        });
        const saveBtn = button(
          "Save",
          saveToken,
          b.playwrightTokenSet ? "" : "primary",
        );
        const tokenActions = [saveBtn];
        if (b.playwrightTokenSet)
          tokenActions.push(
            button("Clear", () => {
              tokenField.value = "";
              act("setPlaywrightToken", "");
            }),
          );
        const helperLinks = [];
        if (b.playwrightStatusUrl) {
          helperLinks.push(
            inlineAction("Open manage page", () => act("openPlaywrightPage")),
          );
          const copyLink = inlineAction("Copy URL", async () => {
            try {
              await navigator.clipboard.writeText(b.playwrightStatusUrl);
              i18n.set(copyLink, "Copied");
            } catch {}
          });
          helperLinks.push(copyLink);
        }
        content.push(
          node(
            "div",
            {
              class: "agpa-comp-stack",
              "data-agpa-playwright-token-row": "",
            },
            node(
              "div",
              { class: "agpa-comp-label-row" },
              node("span", {
                class: "agpa-comp-muted",
                text: "Extension token",
              }),
              ...(helperLinks.length
                ? [node("div", { class: "agpa-comp-inline-links" }, ...helperLinks)]
                : []),
            ),
            node(
              "div",
              { class: "agpa-comp-browser-address" },
              tokenField,
              ...tokenActions,
            ),
          ),
        );
        content.push(buildPlaywrightStatusRow(b));
      } else {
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
          const ts = b.testStatus?.mode === "debugger" ? b.testStatus : null;
          const label = b.connected
            ? testing
              ? "Testing browser call…"
              : ts
                ? ts.ok
                  ? b.active === false
                    ? "Ready when needed"
                    : "Ready · Call succeeded"
                  : "Call failed"
                : b.active === false
                  ? "Ready when needed"
                  : "Connected"
            : b.connecting
              ? "Connecting to your browser…"
              : "Browser permission";
          const descNode =
            b.connected && ts && !ts.ok && !testing
              ? node(
                  "p",
                  { class: "agpa-comp-muted agpa-comp-error" },
                  document.createTextNode(
                    ts.error || i18n.t("Could not reach the browser."),
                  ),
                )
              : node("p", {
                  class: "agpa-comp-muted",
                  text: b.connected
                    ? testing
                      ? "Verifying that Antigravity can invoke your browser."
                      : b.active === false
                        ? "Browser control has been released. Antigravity reconnects automatically on the next browser task, or you can reconnect now."
                        : "Antigravity is connected and stays ready across tasks. Control is released manually or after 5 minutes without browser operations."
                    : b.connecting
                      ? "Approve the connection prompts in all browser windows, profiles and installed web apps (PWAs). The first connection may take longer while existing tabs are prepared."
                      : b.error === "browserPermission"
                        ? "Could not finish connecting. Check the browser permission prompt, then try again."
                        : manual
                          ? "Paste this address into your browser. Open Remote debugging and turn on Allow remote debugging for this browser instance."
                          : b.debugging && b.platform === "win32"
                            ? "Select Connect browser, then approve the request in your browser."
                            : "Open your browser’s remote-debugging page, turn on Allow remote debugging, and approve the browser’s connection prompt. This page updates automatically.",
                });
          const actions = [];
          if (b.connected) {
            const testBtn = button(
              testing ? "Testing…" : "Test connection",
              () => runBrowserTest(),
            );
            testBtn.setAttribute("data-agpa-browser-test", "");
            actions.push(testBtn);
            actions.push(
              b.active === false
                ? button("Reconnect", () => act("connectBrowser"))
                : button("Disconnect", () => act("releaseBrowser")),
            );
          } else if (!manual) {
            actions.push(
              button(
                b.connecting ? "Connecting…" : "Connect browser",
                () => act("connectBrowser"),
                "primary",
              ),
            );
          }
          const iconClass =
            b.connected && testing
              ? "agpa-comp-spinner"
              : b.connected && ts && !ts.ok
                ? "failed"
                : b.connected
                  ? "passed"
                  : b.connecting
                    ? "agpa-comp-spinner"
                    : "pending";
          const iconText =
            b.connected && testing
              ? ""
              : b.connected && ts && !ts.ok
                ? "✕"
                : b.connected
                  ? "✓"
                  : b.connecting
                    ? ""
                    : "●";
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
                ...(b.connected
                  ? {
                      "data-agpa-browser-test-row": testing
                        ? "testing"
                        : ts
                          ? ts.ok
                            ? "passed"
                            : "failed"
                          : "idle",
                    }
                  : {}),
              },
              node(
                "div",
                { class: "agpa-comp-status-copy" },
                node(
                  "div",
                  { class: "agpa-comp-status-heading" },
                  node("span", {
                    "aria-hidden": "true",
                    class: iconClass,
                    text: iconText,
                  }),
                  node("strong", { text: label }),
                ),
                descNode,
              ),
              ...(actions.length
                ? [node("div", { class: "agpa-comp-actions" }, ...actions)]
                : []),
            ),
          );
          if (manual) content.push(manualBrowserSetup(b.debugUrl));
        }
      }
      const preferExternal = b.preferExternalBrowser !== false;
      const preferToggle = button(
        preferExternal ? "Enabled" : "Disabled",
        () => act("setPreferExternalBrowser", !preferExternal),
        "agpa-comp-enable-switch",
      );
      preferToggle.setAttribute("role", "switch");
      preferToggle.setAttribute("aria-checked", String(preferExternal));
      preferToggle.setAttribute(
        "aria-label",
        i18n.t("Prefer external browser for Agent tasks"),
      );
      preferToggle.setAttribute("data-agpa-prefer-external-toggle", "");
      preferToggle.append(
        node(
          "span",
          { class: "agpa-comp-switch-track", "aria-hidden": "true" },
          node("span", { class: "agpa-comp-switch-thumb" }),
        ),
      );
      content.push(
        node(
          "div",
          {
            class: "agpa-comp-pref-row",
            "data-agpa-prefer-external-row": "",
          },
          node(
            "div",
            { class: "agpa-comp-pref-copy" },
            node("span", {
              class: "agpa-comp-pref-title",
              text: "Prefer external browser for Agent tasks",
            }),
            node("p", {
              class: "agpa-comp-muted",
              text: "Writes a global routing rule (~/.gemini/GEMINI.md) and skill so Agents call your external browser first instead of the built-in browser. Applies to new conversations.",
            }),
          ),
          preferToggle,
        ),
      );
      if (!preferExternal) {
        content.push(
          node(
            "div",
            { class: "agpa-comp-tip", "data-agpa-browser-tip": "" },
            node("span", {
              class: "agpa-comp-tip-badge",
              text: "Tip",
            }),
            node("p", {
              class: "agpa-comp-tip-text",
              text: "Agents may still default to the built-in browser. To use your external browser and existing logins, specify “use my external browser” or “use my Chrome” in your prompt.",
            }),
          ),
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
        busy ||
        !loaded ||
        (testing && n.hasAttribute("data-agpa-browser-test")) ||
        (b.connecting && n.classList.contains("primary"));
  }
  const style = document.createElement("style");
  style.id = "agpa-companion-styles";
  style.textContent = `
 .agpa-comp-section{display:flex;flex-direction:column;gap:0;font-family:var(--agpa-settings-font,inherit);font-size:13px;color:var(--foreground,#0a0a0c);border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}
 .agpa-comp-section :is(button,input,select,textarea){font-family:inherit}
 .agpa-comp-section>*{box-sizing:border-box;width:100%;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3))}
 .agpa-comp-section>*+*{border-top:1px solid var(--border,rgba(10,10,12,.08))}
 .agpa-comp-section p{margin:0;line-height:var(--agpa-row-desc-lh,1.5)}
 .agpa-comp-muted{color:var(--muted-foreground,#71717a);font-size:var(--agpa-row-desc-size,12.25px)}
 .agpa-comp-button{font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;color:var(--foreground,#0a0a0c);border:0;background:var(--secondary,rgba(10,10,12,.06));border-radius:999px;padding:6px 14px;cursor:pointer;align-self:flex-start}
 .agpa-comp-button:hover:not(:disabled){background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
 .agpa-comp-button.primary{color:var(--primary-foreground,#fff);background:var(--primary,#2f75c3);border-radius:8px}
 .agpa-comp-button.primary:hover:not(:disabled){filter:brightness(1.06)}
 .agpa-comp-button:disabled{opacity:.5;cursor:default}
 .agpa-comp-button:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
 .agpa-comp-enable-row{display:flex;align-items:center;justify-content:space-between;gap:16px}
 .agpa-comp-pref-row{display:flex;align-items:center;justify-content:space-between;gap:16px}
 .agpa-comp-pref-copy{display:grid;gap:3px;flex:1;min-width:0}
 .agpa-comp-pref-title{font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);color:var(--foreground,#0a0a0c)}
 .agpa-comp-enable-status{display:flex;align-items:center;gap:10px;font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);color:var(--foreground,#0a0a0c)}
 .agpa-comp-enable-status:before{content:'';width:8px;height:8px;background:var(--muted-foreground,#a1a1aa);border-radius:50%}
 .agpa-comp-enable-status[data-on=true]:before{background:#22c55e}
 .agpa-comp-enable-switch{display:inline-flex;align-items:center;gap:10px;border:0 !important;padding:0 !important;background:transparent !important;box-shadow:none !important;border-radius:0;align-self:auto;font-size:12px;color:var(--muted-foreground,#71717a)}
 .agpa-comp-switch-track{display:block;position:relative;width:var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11));height:var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6));background:var(--agpa-switch-off-bg,color-mix(in srgb,var(--foreground,#0a0a0c) 16%,var(--card,var(--background,#fff))));border-radius:9999px;padding:0;box-sizing:border-box;transition:background-color .2s ease-in-out}
 .agpa-comp-switch-thumb{position:absolute;top:50%;left:0;display:block;width:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));height:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transform:translate(var(--agpa-switch-off-x,calc((var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%);transition:transform .2s ease-in-out}
 .agpa-comp-enable-switch[aria-checked=true] .agpa-comp-switch-track{background:var(--agpa-switch-on-bg,var(--color-primary,var(--primary,#2f71e3)))}
 .agpa-comp-enable-switch[aria-checked=true] .agpa-comp-switch-thumb{transform:translate(var(--agpa-switch-on-x,calc(var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4)) - (var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%)}
 .agpa-comp-browser-choice{display:flex;align-items:center;justify-content:space-between;gap:16px}
 .agpa-comp-mode-section{display:flex;flex-direction:column;gap:8px}
 .agpa-comp-mode-header{width:100%}
 .agpa-comp-mode-notes{display:grid;gap:4px;width:100%}
 .agpa-comp-mode-title{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);color:var(--foreground,#0a0a0c)}
 .agpa-comp-recommend-badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:600;line-height:1.5;color:var(--primary,#2563eb);background:color-mix(in srgb,var(--primary,#2563eb) 12%,transparent)}
 .agpa-comp-mode-hint{font-size:var(--agpa-row-desc-size,12.25px);color:var(--muted-foreground,#71717a);font-weight:400}
 .agpa-comp-mode-hint strong{color:var(--foreground,#0a0a0c);font-weight:600}
 .agpa-comp-connection{display:flex;align-items:center;gap:12px 16px;flex-wrap:wrap}
 .agpa-comp-status-copy{display:grid;gap:4px;flex:1;min-width:200px}
 .agpa-comp-status-heading{display:inline-flex;align-items:center;gap:8px;font-size:var(--agpa-row-title-size,14px);color:var(--foreground,#0a0a0c)}
 .agpa-comp-status-heading>span{flex-shrink:0}
 .agpa-comp-connect{margin-left:auto;flex-shrink:0;align-self:center;white-space:nowrap}
 .agpa-comp-connection strong{font-weight:500}
 .passed{color:#16a34a}.pending{color:#d97706}.failed{color:#dc2626}
 .agpa-comp-notice{background:var(--muted,rgba(10,10,12,.03));border:0;border-radius:0}
 .agpa-comp-tip{display:flex;flex-direction:column;align-items:flex-start;gap:6px;background:color-mix(in srgb,var(--primary,#2563eb) 6%,transparent)}
 .agpa-comp-tip-badge{display:inline-flex;align-items:center;flex-shrink:0;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:600;line-height:1.5;color:var(--primary,#2563eb);background:color-mix(in srgb,var(--primary,#2563eb) 14%,transparent)}
 .agpa-comp-tip-text{font-size:var(--agpa-row-desc-size,12.25px);color:var(--muted-foreground,#71717a);font-weight:400;line-height:1.5;width:100%}
 .agpa-comp-error{color:#dc2626}
 .agpa-comp-spinner{width:12px;height:12px;border:2px solid #8884;border-top-color:var(--primary,#2f75c3);border-radius:50%;animation:agpa-browser-spin .8s linear infinite}
 @keyframes agpa-browser-spin{to{transform:rotate(360deg)}}
 .agpa-comp-browser-address{display:flex;gap:8px;align-items:center}
 .agpa-comp-browser-address input{flex:1;min-width:0;padding:6px 10px;border-radius:8px;border:1px solid var(--border,rgba(10,10,12,.12));background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12.5px;line-height:1.4}
 .agpa-comp-stack{display:flex;flex-direction:column;gap:6px}
 .agpa-comp-actions{display:inline-flex;align-items:center;gap:8px;margin-left:auto;flex:0 0 auto;min-width:0;flex-wrap:wrap}
 .agpa-comp-label-row{display:flex;align-items:center;justify-content:space-between;gap:12px}
 .agpa-comp-inline-links{display:inline-flex;align-items:center;gap:10px;flex-shrink:0}
 .agpa-comp-inline-action{font-family:inherit;font-size:12px;font-weight:500;color:var(--primary,#2f75c3);background:transparent;border:0;padding:0;cursor:pointer;line-height:1.4}
 .agpa-comp-inline-action:hover:not(:disabled){text-decoration:underline}
 .agpa-comp-inline-action:disabled{opacity:.5;cursor:default}
 .agpa-comp-inline-action:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px;border-radius:3px}
 .agpa-comp-segmented{display:inline-flex;align-items:center;padding:2px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06));gap:2px;margin-left:auto}
 .agpa-comp-segment{font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;color:var(--muted-foreground,#71717a);border:0;background:transparent;border-radius:999px;padding:4px 12px;cursor:pointer;white-space:nowrap;transition:background-color .15s ease,color .15s ease,box-shadow .15s ease}
 .agpa-comp-segment:hover:not(:disabled){color:var(--foreground,#0a0a0c)}
 .agpa-comp-segment[aria-checked=true]{background:var(--background,#fff);color:var(--foreground,#0a0a0c);box-shadow:0 1px 2px rgba(0,0,0,.08)}
 .agpa-comp-segment:disabled{opacity:.5;cursor:default}
 .agpa-comp-segment:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
 .agpa-browser-picker{margin-left:auto}
 .agpa-browser-trigger{display:inline-flex;align-items:center;gap:8px;min-width:170px;text-align:left;background:var(--secondary,rgba(10,10,12,.06));border-radius:999px;padding:6px 12px}
 .agpa-browser-arrow{margin-left:auto;opacity:.65}
 .agpa-browser-icon{display:inline-block;width:16px;height:16px;object-fit:contain;flex-shrink:0;text-align:center;line-height:16px}
 .agpa-browser-popup{box-sizing:border-box;position:fixed;inset:auto;margin:0;padding:5px;overflow:auto;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:10px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit);font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.14)}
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
