/* Local application appearance and startup preferences in native Settings. */
(() => {
  "use strict";
  const VERSION = "1.1.5";
  const i18n = globalThis.__AGPAI18n;
  const initial = globalThis.__AGPA_APP_SETTINGS__ || {
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  };
  const icons = globalThis.__AGPA_APP_ICON_ASSETS__;
  let patch = globalThis.__AGPA_PATCH_STATUS__ || {
    version: VERSION,
    state: "unchecked",
    checks: [],
  };
  delete globalThis.__AGPA_PATCH_STATUS__;
  delete globalThis.__AGPA_APP_SETTINGS__;
  delete globalThis.__AGPA_APP_ICON_ASSETS__;
  if (globalThis.__AGAppSettings?.version === VERSION) {
    globalThis.__AGAppSettings.setState(initial);
    return;
  }
  globalThis.__AGAppSettings?.destroy();
  let state = initial,
    section = null,
    languageSection = null,
    startupSection = null,
    shortcutSection = null,
    scheduled = false,
    destroyed = false,
    busy = false,
    lastView = null;
  const pending = new Map();
  let shortcutDraft,
    recording = false;
  const shortcutRules = globalThis.__AGPAShortcutRules;
  function node(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs))
      if (k === "text") n.textContent = v;
      else n.setAttribute(k, v);
    for (const c of children) if (c) n.append(c);
    i18n.attrs(n, attrs);
    return n;
  }
  const styles = node("style", {
    id: "agpa-app-settings-styles",
    text: `
  .agpa-app-icon-section {display:flex;flex-direction:column;gap:8px;margin-top:20px;color:var(--foreground,#0a0a0c)}
  .agpa-app-icon-section > h3 {display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:500;line-height:1.4;margin:0;color:var(--foreground,#0a0a0c)}
  .agpa-app-icon-section > h3::after {content:var(--agpa-plugin-badge,"(plugin)") / "";font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3)}
  .agpa-native-card {display:flex;flex-direction:column;border:1px solid var(--border,rgba(10,10,12,.08));border-radius:12px;background:var(--card,var(--background,#fff));overflow:hidden}
  .agpa-native-row {display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 16px}
  .agpa-native-row + .agpa-native-row {border-top:1px solid var(--border,rgba(10,10,12,.08))}
  .agpa-native-row-stack {flex-direction:column;align-items:stretch;gap:10px}
  .agpa-native-row-copy {display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
  .agpa-native-row-title {font-size:13px;font-weight:500;line-height:1.4;color:var(--foreground,#0a0a0c);margin:0}
  .agpa-app-icon-description,.agpa-app-icon-status {font-size:12px;line-height:1.45;color:var(--muted-foreground,#71717a);margin:0}
  .agpa-app-icon-status:empty {display:none}
  .agpa-app-icon-options {display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06));flex-shrink:0;max-width:100%;flex-wrap:wrap}
  .agpa-app-icon-option {display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:5px 12px;border:0;border-radius:999px;background:transparent;color:var(--secondary-foreground,#3f3f46);font:500 12.5px/1.35 system-ui,-apple-system,sans-serif;cursor:pointer;transition:background .15s,color .15s,box-shadow .15s;white-space:nowrap}
  .agpa-app-icon-option[aria-checked=true] {background:var(--background,#fff);color:var(--foreground,#0a0a0c);box-shadow:0 1px 2px rgba(0,0,0,.1),0 0 0 1px var(--border,rgba(10,10,12,.06))}
  .agpa-app-icon-option:hover:not([aria-checked=true]):not(:disabled) {color:var(--foreground,#0a0a0c)}
  .agpa-app-icon-option:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-app-icon-option:disabled {opacity:.5;cursor:wait}
  .agpa-app-icon-option img {width:16px;height:16px;object-fit:contain;flex-shrink:0}
  .agpa-dynamic-icons {display:inline-flex;align-items:center;width:20px;height:16px;flex-shrink:0}
  .agpa-dynamic-icons img {width:13px;height:13px}
  .agpa-dynamic-icons img+img {margin-left:-5px;margin-top:4px}
  .agpa-autostart-row {display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;cursor:pointer}
  .agpa-autostart-row input {appearance:none;-webkit-appearance:none;position:relative;width:38px;height:22px;border-radius:999px;background:color-mix(in srgb,var(--foreground,#0a0a0c) 18%,transparent);cursor:pointer;flex-shrink:0;transition:background .18s;border:0;margin:0}
  .agpa-autostart-row input::after {content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.22);transition:transform .18s}
  .agpa-autostart-row input:checked {background:var(--primary,#2f75c3)}
  .agpa-autostart-row input:checked::after {transform:translateX(16px)}
  .agpa-autostart-row input:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-autostart-row input:disabled {opacity:.5;cursor:wait}
  .agpa-patch-actions {display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .agpa-patch-actions button,.agpa-patch-actions .agpa-app-icon-option {padding:6px 13px;border-radius:999px;border:0;background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);font:500 12.5px/1.35 system-ui,-apple-system,sans-serif;cursor:pointer;box-shadow:none}
  .agpa-patch-actions button:hover:not(:disabled),.agpa-patch-actions .agpa-app-icon-option:hover:not(:disabled) {background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
  .agpa-shortcut-input {background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);min-width:150px;max-width:210px;text-align:center}
  .agpa-shortcut-key {padding:5px 12px;border:1px solid var(--border,rgba(10,10,12,.08));border-radius:999px;font:500 12.5px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace}
  .agpa-native-select {appearance:none;-webkit-appearance:none;padding:6px 30px 6px 14px;border:0;border-radius:999px;background-color:var(--secondary,rgba(10,10,12,.06));background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center;color:var(--foreground,#0a0a0c);font:500 12.5px/1.35 system-ui,-apple-system,sans-serif;cursor:pointer;min-width:136px;flex-shrink:0;transition:background-color .15s}
  .agpa-native-select:hover:not(:disabled) {background-color:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
  .agpa-native-select:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-native-select:disabled {opacity:.5;cursor:wait}
 `,
  });
  document.head.append(styles);
  function paint() {
    if (typeof i18n.setPreference === "function")
      i18n.setPreference(state.language || "system");
    for (const b of section?.querySelectorAll("[data-agpa-app-icon]") || []) {
      b.setAttribute(
        "aria-checked",
        String(b.getAttribute("data-agpa-app-icon") === state.taskbarIcon),
      );
      b.disabled = busy;
    }
    const langSelect = languageSection?.querySelector(
      "[data-agpa-language-select]",
    );
    if (langSelect) {
      langSelect.value = state.language || "system";
      langSelect.disabled = busy;
    }
    for (const b of startupSection?.querySelectorAll(
      "[data-agpa-startup-view]",
    ) || []) {
      b.setAttribute(
        "aria-checked",
        String(b.getAttribute("data-agpa-startup-view") === state.startupView),
      );
      b.disabled = busy;
    }
    const autostart = startupSection?.querySelector("[data-agpa-autostart]");
    if (autostart) {
      autostart.checked = !!state.autostart;
      autostart.disabled = busy;
    }
    const prewarm = startupSection?.querySelector("[data-agpa-gemini-prewarm]");
    if (prewarm) {
      prewarm.checked = state.geminiPrewarm !== false;
      prewarm.disabled = busy;
    }
    const workarounds = startupSection?.querySelector(
      "[data-agpa-native-workarounds]",
    );
    if (workarounds) {
      workarounds.checked = state.nativeWorkarounds !== false;
      workarounds.disabled = busy;
    }
    const homeUsage = startupSection?.querySelector("[data-agpa-home-usage]");
    if (homeUsage) {
      homeUsage.checked =
        globalThis.__AGUsageDashboard?.getHomeEnabled?.() !== false;
    }
    const syncPlanning = languageSection?.querySelector(
      "[data-agpa-sync-planning-language]",
    );
    if (syncPlanning) {
      syncPlanning.checked = state.syncPlanningLanguage !== false;
      syncPlanning.disabled = busy;
    }
    if (shortcutSection) {
      const input = shortcutSection.querySelector("[data-agpa-shortcut-input]");
      input.value = recording
        ? i18n.t("Press a shortcut…")
        : (shortcutDraft !== undefined
            ? shortcutDraft
            : state.toggleShortcut === undefined
              ? shortcutRules.defaultShortcut
              : state.toggleShortcut) || i18n.t("Disabled");
      for (const b of shortcutSection.querySelectorAll("button"))
        b.disabled = busy;
      shortcutSection.querySelector("[data-agpa-shortcut-save]").disabled =
        busy || recording || shortcutDraft === undefined;
    }
    const tray = section?.querySelector("[data-agpa-tray-status]");
    if (tray)
      i18n.set(
        tray,
        state.platform === "linux" && !state.desktopIconAvailable
          ? "AppImage or launcher not found. Check the plugin installation settings."
          : (state.platform === "win32" || state.platform === "darwin") &&
              !state.desktopIconAvailable
            ? "Open Antigravity (customized) to enable window and tray icons."
            : state.trayAvailable
              ? "The tray icon follows the same choice."
              : "Tray updates are available with supported GNOME/Zorin AppIndicator setups.",
      );
  }
  async function choose(action, value) {
    if (busy) return;
    busy = true;
    paint();
    const status = (
      action === "setToggleShortcut"
        ? shortcutSection
        : action === "setLanguage" || action === "setSyncPlanningLanguage"
          ? languageSection
          : action === "setTaskbarIcon"
            ? section
            : startupSection
    ).querySelector("[role=status]");
    i18n.set(status, "Applying…");
    const requestId = crypto.randomUUID();
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(requestId);
          reject(
            Error(
              "Could not apply the preference. Check the local integration service.",
            ),
          );
        }, 12000);
        pending.set(requestId, { resolve, reject, timer });
        try {
          globalThis.__agpaAppSettings(
            JSON.stringify({ requestId, action, value }),
          );
        } catch (e) {
          clearTimeout(timer);
          pending.delete(requestId);
          reject(e);
        }
      });
      if (action === "setToggleShortcut") {
        shortcutDraft = undefined;
        recording = false;
      }
      i18n.set(
        status,
        action === "setTaskbarIcon" &&
          (state.platform === "win32" || state.platform === "darwin") &&
          !state.desktopIconAvailable
          ? "Saved. Native icons will apply when started from the customized launcher."
          : action === "setStartupView"
            ? "Saved for the next window."
            : action === "setAutostart"
              ? "Saved for your next desktop sign-in."
              : "Applied.",
      );
    } catch (e) {
      i18n.set(
        status,
        "Could not apply the preference. Check the local integration service.",
      );
    } finally {
      busy = false;
      paint();
    }
  }
  function radioGroup(attribute, choices, label, action) {
    const group = node("div", {
      class: "agpa-app-icon-options",
      role: "radiogroup",
      "aria-label": label,
    });
    for (const choice of choices) {
      const title =
        choice === "last"
          ? "Remember last view"
          : choice === "dynamic"
            ? "Dynamic"
            : choice === "antigravity"
              ? "Antigravity"
              : "Gemini";
      const image = ["dynamic", "last"].includes(choice)
        ? node(
            "span",
            { class: "agpa-dynamic-icons", "aria-hidden": "true" },
            node("img", { src: icons.antigravity, alt: "" }),
            node("img", { src: icons.gemini, alt: "" }),
          )
        : node("img", {
            src: icons[choice],
            alt: "",
            width: "30",
            height: "30",
          });
      const b = node(
        "button",
        {
          type: "button",
          class: "agpa-app-icon-option",
          role: "radio",
          [attribute]: choice,
          "aria-label": title,
        },
        image,
        node("span", { text: title }),
      );
      b.addEventListener("click", () => choose(action, choice));
      b.addEventListener("keydown", (e) => {
        if (
          ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
        ) {
          e.preventDefault();
          const step = ["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 1;
          const next =
            choices[
              (choices.indexOf(choice) + step + choices.length) % choices.length
            ];
          const other = group.querySelector(`[${attribute}="${next}"]`);
          other.focus();
          other.click();
        }
      });
      group.append(b);
    }
    return group;
  }
  function nativeSection(key) {
    const nav = document.querySelector(
      `[data-testid="settings-nav-item-${key}"]`,
    );
    const label = nav?.textContent.trim();
    if (!label) return null;
    const heading = [...document.querySelectorAll("[role=dialog] h2")].find(
      (n) => n.textContent.trim() === label,
    );
    return heading?.closest("div.p-6");
  }
  function apply() {
    if (destroyed) return;
    const appearance = nativeSection("Appearance"),
      application = nativeSection("App"),
      shortcuts = nativeSection("Shortcuts");
    if (appearance && !section) {
      section = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-app-icon-setting": "",
          "aria-labelledby": "agpa-app-icon-title",
        },
        node("h3", { id: "agpa-app-icon-title", text: "Application icon" }),
        node(
          "div",
          { class: "agpa-native-card" },
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("p", {
                class: "agpa-native-row-title",
                text: "Application icon",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Choose a fixed icon, or let Dynamic follow the view you are using.",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                "data-agpa-tray-status": "",
              }),
              node("p", {
                class: "agpa-app-icon-status",
                role: "status",
                "aria-live": "polite",
              }),
            ),
            radioGroup(
              "data-agpa-app-icon",
              ["antigravity", "gemini", "dynamic"],
              "Application icon",
              "setTaskbarIcon",
            ),
          ),
        ),
      );
    }
    if (appearance && !languageSection) {
      const langSelect = node("select", {
        class: "agpa-native-select",
        "data-agpa-language-select": "",
        "aria-label": "Plugin language",
      });
      const systemOption = node("option", { value: "system", text: "System" });
      const zhOption = document.createElement("option");
      zhOption.value = "zh";
      zhOption.textContent = "简体中文";
      const twOption = document.createElement("option");
      twOption.value = "zh-TW";
      twOption.textContent = "繁體中文";
      const enOption = document.createElement("option");
      enOption.value = "en";
      enOption.textContent = "English";
      langSelect.append(systemOption, zhOption, twOption, enOption);
      langSelect.addEventListener("change", (e) =>
        choose("setLanguage", e.target.value),
      );
      languageSection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-language-setting": "",
          "aria-labelledby": "agpa-language-title",
        },
        node("h3", { id: "agpa-language-title", text: "Language" }),
        node(
          "div",
          { class: "agpa-native-card" },
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("p", {
                class: "agpa-native-row-title",
                text: "Plugin language",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Choose the display language for plugin controls, or follow your system language.",
              }),
              node("p", {
                class: "agpa-app-icon-status",
                role: "status",
                "aria-live": "polite",
              }),
            ),
            langSelect,
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "label",
              { class: "agpa-autostart-row" },
              node(
                "div",
                { class: "agpa-native-row-copy" },
                node("span", {
                  class: "agpa-native-row-title",
                  text: "Sync agent planning & title language",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Maintain a global rule so step checklists, live status summaries, and new conversation titles follow this language.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-sync-planning-language": "",
                "aria-label": "Sync agent planning & title language",
              }),
            ),
          ),
        ),
      );
      languageSection
        .querySelector("[data-agpa-sync-planning-language]")
        .addEventListener("change", (e) =>
          choose("setSyncPlanningLanguage", e.target.checked),
        );
    }
    if (application && !startupSection) {
      startupSection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-startup-setting": "",
          "aria-labelledby": "agpa-startup-title",
        },
        node("h3", { id: "agpa-startup-title", text: "Startup" }),
        node(
          "div",
          { class: "agpa-native-card" },
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("p", { class: "agpa-native-row-title", text: "Start in" }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Choose the view opened when a new Antigravity window starts.",
              }),
            ),
            radioGroup(
              "data-agpa-startup-view",
              ["antigravity", "gemini", "last"],
              "Startup view",
              "setStartupView",
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "label",
              { class: "agpa-autostart-row" },
              node(
                "div",
                { class: "agpa-native-row-copy" },
                node("span", {
                  class: "agpa-native-row-title",
                  text: "Launch at desktop sign-in",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text:
                    state.platform === "win32"
                      ? "Start the app automatically when you sign in to Windows."
                      : state.platform === "darwin"
                        ? "Start the app automatically when you sign in to macOS."
                        : "Start the app automatically when you sign in to Linux.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-autostart": "",
                "aria-label": "Launch at desktop sign-in",
              }),
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "label",
              { class: "agpa-autostart-row" },
              node(
                "div",
                { class: "agpa-native-row-copy" },
                node("span", {
                  class: "agpa-native-row-title",
                  text: "Preload Gemini silently on startup",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Warm up Gemini in the background when Antigravity starts so switching is instant.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-gemini-prewarm": "",
                "aria-label": "Preload Gemini silently on startup",
              }),
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "label",
              { class: "agpa-autostart-row" },
              node(
                "div",
                { class: "agpa-native-row-copy" },
                node("span", {
                  class: "agpa-native-row-title",
                  text: "Fix known native UI bugs",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Keep media lightbox top buttons clickable and recover blank scroll jumps after submitting confirmation cards.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-native-workarounds": "",
                "aria-label": "Fix known native UI bugs",
              }),
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "label",
              { class: "agpa-autostart-row" },
              node(
                "div",
                { class: "agpa-native-row-copy" },
                node("span", {
                  class: "agpa-native-row-title",
                  text: "Show local usage overview on new conversations",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Display a compact local usage summary and activity heatmap above the new-chat composer.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-home-usage": "",
                "aria-label": "Show local usage overview on new conversations",
              }),
            ),
          ),
        ),
        node("p", {
          class: "agpa-app-icon-status",
          role: "status",
          "aria-live": "polite",
        }),
      );
      startupSection
        .querySelector("[data-agpa-autostart]")
        .addEventListener("change", (e) =>
          choose("setAutostart", e.target.checked),
        );
      startupSection
        .querySelector("[data-agpa-gemini-prewarm]")
        .addEventListener("change", (e) =>
          choose("setGeminiPrewarm", e.target.checked),
        );
      startupSection
        .querySelector("[data-agpa-native-workarounds]")
        .addEventListener("change", (e) =>
          choose("setNativeWorkarounds", e.target.checked),
        );
      startupSection
        .querySelector("[data-agpa-home-usage]")
        .addEventListener("change", (e) =>
          globalThis.__AGUsageDashboard?.setHomeEnabled?.(e.target.checked),
        );
    }
    if (shortcuts && !shortcutSection) {
      const input = node("input", {
        type: "text",
        readonly: "",
        class: "agpa-shortcut-key agpa-shortcut-input",
        "data-agpa-shortcut-input": "",
        "aria-label": "Switch shortcut",
      });
      const change = node("button", {
        type: "button",
        class: "agpa-app-icon-option",
        text: "Change shortcut",
      });
      const save = node("button", {
        type: "button",
        class: "agpa-app-icon-option",
        "data-agpa-shortcut-save": "",
        text: "Save shortcut",
      });
      const reset = node("button", {
        type: "button",
        class: "agpa-app-icon-option",
        text: "Reset shortcut",
      });
      const disable = node("button", {
        type: "button",
        class: "agpa-app-icon-option",
        text: "Disable shortcut",
      });
      change.addEventListener("click", () => {
        recording = true;
        shortcutDraft = undefined;
        paint();
        input.focus();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          recording = false;
          shortcutDraft = undefined;
          paint();
          return;
        }
        if (!recording) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const value = shortcutRules.fromEvent(e);
        if (value === undefined) return;
        shortcutDraft = value;
        recording = false;
        paint();
      });
      save.addEventListener("click", () =>
        choose("setToggleShortcut", shortcutDraft),
      );
      reset.addEventListener("click", () =>
        choose("setToggleShortcut", shortcutRules.defaultShortcut),
      );
      disable.addEventListener("click", () =>
        choose("setToggleShortcut", null),
      );
      shortcutSection = node(
        "section",
        { class: "agpa-app-icon-section", "data-agpa-shortcut-setting": "" },
        node("h3", { text: "Switch between Antigravity and Gemini" }),
        node(
          "div",
          { class: "agpa-native-card" },
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("p", {
                class: "agpa-native-row-title",
                text: "View switch shortcut",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Use Ctrl+Alt or Ctrl+Shift with a letter or number. Works while an Antigravity or Gemini window is focused.",
              }),
            ),
            input,
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-patch-actions" },
              change,
              save,
              reset,
              disable,
            ),
          ),
        ),
        node("p", {
          class: "agpa-app-icon-status",
          role: "status",
          "aria-live": "polite",
        }),
      );
    }

    if (
      shortcutSection &&
      shortcuts &&
      shortcutSection.parentElement !== shortcuts
    )
      shortcuts.children[0]?.after(shortcutSection);
    if (section && appearance && section.parentElement !== appearance)
      appearance.children[0]?.after(section);
    if (
      languageSection &&
      appearance &&
      languageSection.parentElement !== appearance
    )
      (section?.parentElement === appearance
        ? section
        : appearance.children[0]
      )?.after(languageSection);
    if (
      startupSection &&
      application &&
      startupSection.parentElement !== application
    )
      application.children[0]?.after(startupSection);

    paint();
  }
  function startup() {
    if (globalThis.__AGPA_STARTUP_APPLIED__) return true;
    const api = globalThis.__AGGeminiSwitch;
    if (!api) return false;
    const switchStatus = api.status();
    if (
      switchStatus.visible ||
      (switchStatus.guestCreated && !switchStatus.prewarmed)
    ) {
      globalThis.__AGPA_STARTUP_APPLIED__ = true;
      return true;
    }
    if (
      (state.startupView === "last"
        ? state.lastView || "antigravity"
        : state.startupView) === "gemini"
    ) {
      const open = document.querySelector("[data-agpa-open-gemini]");
      if (!open) return false;
      globalThis.__AGPA_STARTUP_APPLIED__ = true;
      open.click();
    } else globalThis.__AGPA_STARTUP_APPLIED__ = true;
    return true;
  }
  function reportView(force = false) {
    if (destroyed || !startup()) return;
    const view = globalThis.__AGGeminiSwitch?.status().visible
      ? "gemini"
      : "antigravity";
    if (!force && view === lastView) return;
    lastView = view;
    try {
      globalThis.__agpaAppSettings(
        JSON.stringify({
          requestId: crypto.randomUUID(),
          action: "viewChanged",
          value: view,
        }),
      );
    } catch {}
  }
  const schedule = () => {
    if (destroyed || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (destroyed) return;
      apply();
      reportView();
    });
  };
  const focus = () => reportView(true);
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["open"],
  });
  window.addEventListener("focus", focus);
  let lastReportedLanguage = null;
  function reportLanguage() {
    if (destroyed) return;
    const resolved = i18n.language;
    if (!resolved || resolved === lastReportedLanguage) return;
    lastReportedLanguage = resolved;
    try {
      globalThis.__agpaAppSettings(
        JSON.stringify({
          requestId: crypto.randomUUID(),
          action: "languageResolved",
          value: resolved,
        }),
      );
    } catch {}
  }
  const untranslate = i18n.subscribe(() => {
    paint();
    reportLanguage();
  });
  reportLanguage();
  globalThis.__AGAppSettings = {
    version: VERSION,
    setState(next) {
      state = next;
      paint();
      schedule();
    },
    setPatchStatus(next) {
      patch = next;
    },
    reapply() {
      if (!styles.isConnected) document.head.append(styles);
      apply();
    },
    onSaved(id, ok, message, next, nextPatch) {
      const p = pending.get(id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(id);
      if (ok) {
        if (next) this.setState(next);
        if (nextPatch) this.setPatchStatus(nextPatch);
        p.resolve(nextPatch);
      } else p.reject(Error(message || "Could not apply the preference."));
    },
    status() {
      return {
        version: VERSION,
        taskbarIcon: state.taskbarIcon,
        startupView: state.startupView,
        toggleShortcut: state.toggleShortcut,
        shortcutControlInstalled: !!shortcutSection?.isConnected,
        effectiveIcon: state.effectiveIcon,
        currentView: state.currentView,
        trayAvailable: state.trayAvailable,
        autostart: !!state.autostart,
        controlInstalled: !!section?.isConnected,
        startupControlInstalled: !!startupSection?.isConnected,
        language: i18n.language,
        patchState: patch.state,
        lastView: state.lastView,
        busy,
      };
    },
    destroy() {
      destroyed = true;
      untranslate();
      observer.disconnect();
      window.removeEventListener("focus", focus);
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error("Application appearance service stopped."));
      }
      pending.clear();
      section?.remove();
      languageSection?.remove();
      startupSection?.remove();
      shortcutSection?.remove();
      styles.remove();
      delete globalThis.__AGAppSettings;
    },
  };
  schedule();
})();
