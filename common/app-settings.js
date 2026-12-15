/* Local application appearance and startup preferences in native Settings. */
(() => {
  "use strict";
  const VERSION = "1.1.31";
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
    globalThis.__AGAppSettings.reportLanguage?.(true);
    return;
  }
  globalThis.__AGAppSettings?.destroy();
  let state = initial,
    section = null,
    languageSection = null,
    batteryPowerRow = null,
    batteryPowerFallbackSection = null,
    contextOverrideRow = null,
    homeUsageRow = null,
    homeUsageFallbackSection = null,
    startupSection = null,
    geminiSection = null,
    extensionsSection = null,
    petPageSubtitle = null,
    petStatusSection = null,
    petAppearanceSection = null,
    petTipsSection = null,
    compatibilitySection = null,
    shortcutSection = null,
    scheduled = false,
    destroyed = false,
    busy = false,
    lastView = null;
  const GEMINI_LAST_LIMIT_KEY = "agpa.gemini.lastSidebarLimit.v1";
  const UI_FIXES_DESC =
    "Fixed:\n1) macOS media viewer top buttons blocked by titlebar drag\n2) Blank or overscrolled chat viewport after closing confirmation/choice cards or sending a message\n3) Sidebar right-click opening the localized DOM three-dots menu (preserving translations and project icon editing)\n4) Hiding the seasonal Hide snow / frost button on hover (right-click the top snow zone to reveal)\n5) Hiding the premature turn-end action bar while background tasks or subagents are still running\nIf issues occur, update to the latest Antigravity or turn this off.";
  const FUNCTIONAL_FIXES_DESC =
    "Fixed:\n1) When Queued messages is set to Queue, sending a message while a model question is waiting for selection preserves the active question and appends the message to the queue instead of cancelling it (Alt+Enter or Send Now still interrupts)\nIf issues occur, update to the latest Antigravity or turn this off.";
  let lastEnabledGeminiLimit = -1;
  try {
    const savedLimit = Number.parseInt(
      localStorage.getItem(GEMINI_LAST_LIMIT_KEY) || "",
      10,
    );
    if (
      Number.isInteger(savedLimit) &&
      savedLimit !== 0 &&
      savedLimit >= -1 &&
      savedLimit <= 100
    ) {
      lastEnabledGeminiLimit = savedLimit;
    }
  } catch {}
  if (
    Number.isInteger(state.geminiSidebarLimit) &&
    state.geminiSidebarLimit !== 0
  ) {
    lastEnabledGeminiLimit = state.geminiSidebarLimit;
  }
  const pending = new Map();
  const expandedAppearanceAdvanced = new WeakSet();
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
  const styles = document.createElement("style");
  styles.id = "agpa-app-settings-styles";
  styles.textContent = `
  .agpa-app-icon-section {display:flex;flex-direction:column;gap:8px;margin-top:20px;color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit)}
  .agpa-app-icon-section > h3 {display:inline-flex;align-items:center;gap:6px;font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:var(--agpa-section-title-lh,1.4);margin:0;color:var(--foreground,#0a0a0c)}
  .agpa-app-icon-section > h3::after {content:var(--agpa-plugin-badge,"(plugin)") / "";font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3)}
  .agpa-native-card {display:flex;flex-direction:column;border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}
  .agpa-native-row {box-sizing:border-box;width:100%;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3))}
  .agpa-native-row[hidden] {display:none}
  .agpa-native-row + .agpa-native-row {border-top:1px solid var(--border,rgba(10,10,12,.08))}
  .agpa-appearance-power-row:not(:first-child):not([data-agpa-in-divide-y]) {border-top:1px solid var(--border,rgba(10,10,12,.08))}
  .agpa-appearance-power-row .agpa-native-row-title {display:inline-flex;align-items:center;gap:6px}
  .agpa-appearance-power-row .agpa-native-row-title::after {content:var(--agpa-plugin-badge,"(plugin)") / "";font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3)}
  .agpa-native-row-stack {flex-direction:column;align-items:stretch;gap:10px}
  .agpa-native-row-copy {display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
  .agpa-native-row-title {font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);line-height:var(--agpa-row-title-lh,1.4);color:var(--foreground,#0a0a0c);margin:0}
  .agpa-app-icon-description,.agpa-app-icon-status {font-size:var(--agpa-row-desc-size,12.25px);line-height:var(--agpa-row-desc-lh,1.45);color:var(--muted-foreground,#71717a);margin:0}
  .agpa-app-icon-description-multiline {white-space:pre-line;line-height:1.6}
  .agpa-app-icon-status:empty {display:none}
  .agpa-app-icon-options {display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06));flex-shrink:0;max-width:100%;flex-wrap:wrap}
  .agpa-app-icon-option {display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:5px 12px;border:0;border-radius:999px;background:transparent;color:var(--secondary-foreground,#3f3f46);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;cursor:pointer;transition:background .15s,color .15s,box-shadow .15s;white-space:nowrap}
  .agpa-app-icon-option[aria-checked=true] {background:var(--background,#fff);color:var(--foreground,#0a0a0c);box-shadow:0 1px 2px rgba(0,0,0,.1),0 0 0 1px var(--border,rgba(10,10,12,.06))}
  .agpa-app-icon-option:hover:not([aria-checked=true]):not(:disabled) {color:var(--foreground,#0a0a0c)}
  .agpa-app-icon-option:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-app-icon-option:disabled {opacity:.5;cursor:wait}
  .agpa-app-icon-option img,.agpa-app-icon-option svg {width:16px;height:16px;object-fit:contain;flex-shrink:0;display:block}
  .agpa-dynamic-icons {display:inline-flex;align-items:center;width:20px;height:16px;flex-shrink:0}
  .agpa-dynamic-icons img {width:13px;height:13px}
  .agpa-dynamic-icons img+img {margin-left:-5px;margin-top:4px}
  .agpa-autostart-row {display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;cursor:pointer}
  .agpa-autostart-row input {appearance:none;-webkit-appearance:none;position:relative;width:var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11));height:var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6));border-radius:9999px;background:var(--agpa-switch-off-bg,color-mix(in srgb,var(--foreground,#0a0a0c) 16%,var(--card,var(--background,#fff))));cursor:pointer;flex-shrink:0;transition:background-color .2s ease-in-out;border:0;margin:0}
  .agpa-autostart-row input::after {content:"";position:absolute;top:50%;left:0;width:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));height:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transform:translate(var(--agpa-switch-off-x,calc((var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%);transition:transform .2s ease-in-out}
  .agpa-autostart-row input:checked {background:var(--agpa-switch-on-bg,var(--color-primary,var(--primary,#2f71e3)))}
  .agpa-autostart-row input:checked::after {transform:translate(var(--agpa-switch-on-x,calc(var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4)) - (var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%)}
  .agpa-autostart-row input:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-autostart-row input:disabled {opacity:.5;cursor:wait}
  .agpa-patch-actions {display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .agpa-patch-actions button,.agpa-patch-actions .agpa-app-icon-option {padding:6px 13px;border-radius:999px;border:0;background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;cursor:pointer;box-shadow:none}
  .agpa-patch-actions button:hover:not(:disabled),.agpa-patch-actions .agpa-app-icon-option:hover:not(:disabled) {background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
  .agpa-shortcut-input {background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);min-width:150px;max-width:210px;text-align:center}
  .agpa-shortcut-key {padding:5px 12px;border:1px solid var(--border,rgba(10,10,12,.08));border-radius:999px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:var(--agpa-control-font-size,12.5px);font-weight:500;line-height:1.35}
  .agpa-native-select {appearance:none;-webkit-appearance:none;padding:6px 30px 6px 14px;border:0;border-radius:999px;background-color:var(--secondary,rgba(10,10,12,.06));background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center;color:var(--foreground,#0a0a0c);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;cursor:pointer;min-width:136px;flex-shrink:0;transition:background-color .15s}
  .agpa-native-select option {background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);font-family:inherit}
  .agpa-native-select:hover:not(:disabled) {background-color:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
  .agpa-native-select:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-native-select:disabled {opacity:.5;cursor:wait}
  .agpa-stepper {display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06));flex-shrink:0}
  .agpa-stepper button {width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:999px;background:transparent;color:var(--foreground,#0a0a0c);font-family:inherit;font-size:14px;font-weight:600;line-height:1;cursor:pointer;transition:background .15s}
  .agpa-stepper button:hover:not(:disabled) {background:color-mix(in srgb,var(--foreground,#0a0a0c) 10%,transparent)}
  .agpa-stepper button:disabled {opacity:.35;cursor:default}
  .agpa-stepper input {width:40px;height:26px;padding:0;border:0;border-radius:999px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:500;line-height:1;font-variant-numeric:tabular-nums;text-align:center;box-shadow:0 1px 2px rgba(0,0,0,.08),0 0 0 1px var(--border,rgba(10,10,12,.06));-moz-appearance:textfield}
  .agpa-stepper input::-webkit-inner-spin-button,.agpa-stepper input::-webkit-outer-spin-button {-webkit-appearance:none;margin:0}
  .agpa-pet-page-subtitle {font-size:var(--agpa-row-desc-size,13px);line-height:var(--agpa-row-desc-lh,1.5);color:var(--muted-foreground,#71717a);margin:-10px 0 2px}
  .agpa-pet-status-inline {display:inline-flex;align-items:center;gap:7px;min-width:0}
  .agpa-pet-status-dot {width:8px;height:8px;border-radius:9999px;flex-shrink:0;background:var(--muted-foreground,#9ca3af)}
  .agpa-pet-status-dot[data-state=running] {background:#16a34a;box-shadow:0 0 0 3px color-mix(in srgb,#16a34a 18%,transparent)}
  .agpa-pet-status-dot[data-state=working] {background:var(--primary,#2f71e3);box-shadow:0 0 0 3px color-mix(in srgb,var(--primary,#2f71e3) 18%,transparent)}
  .agpa-pet-status-dot[data-state=error] {background:#dc2626;box-shadow:0 0 0 3px color-mix(in srgb,#dc2626 18%,transparent)}
  .agpa-pet-status-dot[data-state=ready] {background:#2563eb}
  .agpa-pet-control-row {flex-wrap:wrap;row-gap:10px}
  .agpa-pet-control-row .agpa-app-icon-option img {width:18px;height:18px}
  .agpa-pet-actions {display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;flex-shrink:0}
  .agpa-pet-action-btn {padding:6px 13px;border-radius:999px;border:0;background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;cursor:pointer;transition:background .15s}
  .agpa-pet-action-btn:hover:not(:disabled) {background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
  .agpa-pet-action-btn:disabled {opacity:.45;cursor:default}
  .agpa-pet-action-btn:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-stepper input:focus-visible,.agpa-stepper button:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
 `;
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
    const limitVal = Number.isInteger(state.geminiSidebarLimit)
      ? state.geminiSidebarLimit
      : -1;
    const fusionEnabled = limitVal !== 0;
    if (fusionEnabled) {
      lastEnabledGeminiLimit = limitVal;
      try {
        localStorage.setItem(GEMINI_LAST_LIMIT_KEY, String(limitVal));
      } catch {}
    }
    const fusionToggle = geminiSection?.querySelector(
      "[data-agpa-gemini-fusion-enabled]",
    );
    if (fusionToggle) {
      fusionToggle.checked = fusionEnabled;
      fusionToggle.disabled = busy;
    }
    const sidebarLimitRow = geminiSection?.querySelector(
      "[data-agpa-gemini-sidebar-limit-row]",
    );
    if (sidebarLimitRow) sidebarLimitRow.hidden = !fusionEnabled;
    const restyleRow = geminiSection?.querySelector(
      "[data-agpa-gemini-restyle-row]",
    );
    if (restyleRow) restyleRow.hidden = !fusionEnabled;
    const prewarm = geminiSection?.querySelector("[data-agpa-gemini-prewarm]");
    if (prewarm) {
      prewarm.checked = state.geminiPrewarm !== false;
      prewarm.disabled = busy;
    }
    const sidebarLimitSelect = geminiSection?.querySelector(
      "[data-agpa-gemini-sidebar-limit]",
    );
    if (sidebarLimitSelect) {
      const displayLimit = fusionEnabled ? limitVal : lastEnabledGeminiLimit;
      const valStr = String(displayLimit);
      if (
        ![...sidebarLimitSelect.options].some((opt) => opt.value === valStr)
      ) {
        const customOpt = document.createElement("option");
        customOpt.value = valStr;
        i18n.set(customOpt, "Top {n} chats", { n: displayLimit });
        sidebarLimitSelect.append(customOpt);
      }
      sidebarLimitSelect.value = valStr;
      sidebarLimitSelect.disabled = busy || !fusionEnabled;
    }
    const restyle = geminiSection?.querySelector("[data-agpa-gemini-restyle]");
    if (restyle) {
      restyle.checked = state.geminiRestyle !== false;
      restyle.disabled = busy || !fusionEnabled;
    }
    const flowToggle = extensionsSection?.querySelector(
      "[data-agpa-flow-image-enabled]",
    );
    if (flowToggle) {
      flowToggle.checked = Boolean(state.flowImage?.enabled);
      flowToggle.disabled = busy;
    }
    const flowOpenBtn = extensionsSection?.querySelector(
      "[data-agpa-flow-open]",
    );
    if (flowOpenBtn) {
      flowOpenBtn.disabled = busy;
    }
    const flowMeta = extensionsSection?.querySelector(
      "[data-agpa-flow-status]",
    );
    if (flowMeta) {
      const fi = state.flowImage || {};
      if (fi.error === "serverConflict") {
        i18n.set(
          flowMeta,
          "MCP name conflict: resolve in native MCP settings.",
        );
      } else if (fi.error === "skillConflict") {
        i18n.set(
          flowMeta,
          "Google Flow skill was modified locally; resolve before enabling.",
        );
      } else if (fi.enabled) {
        i18n.set(
          flowMeta,
          fi.skillReady
            ? "Connected · MCP & Skill routing active"
            : "Connected · MCP active",
        );
      } else {
        i18n.set(flowMeta, "");
      }
    }
    const petPref = state.desktopPet || {
      enabled: true,
      pet: "prism",
      powerMode: "auto",
    };
    const petStatus = state.desktopPetStatus || {};
    const petBusy = busy || Boolean(petStatus.installing);
    const petToggle = petStatusSection?.querySelector(
      "[data-agpa-pet-enabled]",
    );
    if (petToggle) {
      petToggle.checked = Boolean(petPref.enabled);
      petToggle.disabled = petBusy || petStatus.supported === false;
    }
    for (const button of petAppearanceSection?.querySelectorAll(
      "[data-agpa-pet-style]",
    ) || []) {
      const value = button.getAttribute("data-agpa-pet-style");
      const active = (petPref.pet || "prism") === value;
      button.setAttribute("aria-checked", active ? "true" : "false");
      button.disabled = petBusy || petStatus.supported === false;
    }
    for (const button of petAppearanceSection?.querySelectorAll(
      "[data-agpa-pet-power]",
    ) || []) {
      const value = button.getAttribute("data-agpa-pet-power");
      const active = (petPref.powerMode || "auto") === value;
      button.setAttribute("aria-checked", active ? "true" : "false");
      button.disabled = petBusy || petStatus.supported === false;
    }
    const petPatBtn = petStatusSection?.querySelector("[data-agpa-pet-pat]");
    if (petPatBtn) {
      petPatBtn.disabled = petBusy || !petStatus.running;
    }
    const petInstallBtn = petStatusSection?.querySelector(
      "[data-agpa-pet-install]",
    );
    if (petInstallBtn) {
      petInstallBtn.disabled = petBusy || petStatus.supported === false;
    }
    const petDot = petStatusSection?.querySelector("[data-agpa-pet-dot]");
    const petMeta = petStatusSection?.querySelector("[data-agpa-pet-status]");
    if (petMeta) {
      let dotState = "idle";
      if (petStatus.supported === false) {
        dotState = "error";
        i18n.set(petMeta, "Unsupported platform");
      } else if (petStatus.installing) {
        dotState = "working";
        const phaseKey =
          petStatus.installPhase === "verify"
            ? "Verifying desktop pet…"
            : petStatus.installPhase === "extract"
              ? "Extracting desktop pet…"
              : "Downloading desktop pet…";
        i18n.set(petMeta, phaseKey);
      } else if (petStatus.error || petStatus.fallbackReason) {
        dotState = "error";
        petMeta.textContent = petStatus.error || petStatus.fallbackReason;
      } else if (petStatus.running) {
        dotState = "running";
        i18n.set(
          petMeta,
          petStatus.powerTier === "battery"
            ? "Running · Battery 2D"
            : "Running · AC 3D",
        );
      } else if (petStatus.installed) {
        dotState = "ready";
        i18n.set(
          petMeta,
          petStatus.binarySource === "local" || petStatus.binarySource === "env"
            ? "Binary ready (local)"
            : "Binary installed",
        );
      } else {
        i18n.set(petMeta, "Not installed yet (auto-downloads on enable)");
      }
      if (petDot) petDot.setAttribute("data-state", dotState);
    }
    const workarounds = compatibilitySection?.querySelector(
      "[data-agpa-native-workarounds]",
    );
    if (workarounds) {
      workarounds.checked = state.nativeWorkarounds !== false;
      workarounds.disabled = busy;
    }
    const functionalWorkarounds = compatibilitySection?.querySelector(
      "[data-agpa-native-functional-workarounds]",
    );
    if (functionalWorkarounds) {
      functionalWorkarounds.checked =
        state.nativeFunctionalWorkarounds !== false;
      functionalWorkarounds.disabled = busy;
    }
    const batteryPowerSave = batteryPowerRow?.querySelector(
      "[data-agpa-battery-power-save]",
    );
    if (batteryPowerSave) {
      batteryPowerSave.checked = state.batteryPowerSave !== false;
      batteryPowerSave.disabled = busy;
    }
    const contextOverride = contextOverrideRow?.querySelector(
      "[data-agpa-context-override]",
    );
    if (contextOverride) {
      contextOverride.checked = state.contextIndicatorOverride !== false;
      contextOverride.disabled = busy;
    }
    const homeUsage = homeUsageRow?.querySelector("[data-agpa-home-usage]");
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
    const syncTitle = languageSection?.querySelector(
      "[data-agpa-sync-title-language]",
    );
    if (syncTitle) {
      syncTitle.checked = state.syncTitleLanguage === true;
      syncTitle.disabled = busy;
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
        : action === "setLanguage" ||
            action === "setSyncPlanningLanguage" ||
            action === "setSyncTitleLanguage"
          ? languageSection
          : action === "setBatteryPowerSave"
            ? batteryPowerRow
            : action === "setContextIndicatorOverride"
              ? contextOverrideRow
              : action === "setTaskbarIcon"
                ? section
                : action === "setGeminiPrewarm" ||
                    action === "setGeminiSidebarLimit" ||
                    action === "setGeminiRestyle"
                  ? geminiSection
                  : action === "setFlowImageEnabled" ||
                      action === "openFlowWindow"
                    ? extensionsSection
                    : action === "setDesktopPetEnabled" ||
                        action === "setDesktopPetStyle" ||
                        action === "setDesktopPetPowerMode" ||
                        action === "installDesktopPet" ||
                        action === "patDesktopPet"
                      ? petStatusSection
                      : action === "setNativeWorkarounds" ||
                          action === "setNativeFunctionalWorkarounds"
                        ? compatibilitySection
                        : startupSection
    )?.querySelector("[role=status]");
    if (status) i18n.set(status, "Applying…");
    const requestId = crypto.randomUUID();
    try {
      await new Promise((resolve, reject) => {
        const timeoutMs =
          action === "setDesktopPetEnabled" || action === "installDesktopPet"
            ? 60000
            : 12000;
        const timer = setTimeout(() => {
          pending.delete(requestId);
          reject(
            Error(
              "Could not apply the preference. Check the local integration service.",
            ),
          );
        }, timeoutMs);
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
      if (status)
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
      if (status)
        i18n.set(
          status,
          "Could not apply the preference. Check the local integration service.",
        );
    } finally {
      busy = false;
      paint();
    }
  }
  function svgEl(tag, attrs = {}, ...children) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    for (const c of children) if (c) el.append(c);
    return el;
  }
  function petChoiceIcon(choice) {
    const radial = (id, cx, cy, r, stops) =>
      svgEl(
        "radialGradient",
        { id, cx, cy, r },
        ...stops.map(([offset, color, opacity]) =>
          svgEl("stop", {
            offset,
            "stop-color": color,
            ...(opacity !== undefined ? { "stop-opacity": opacity } : {}),
          }),
        ),
      );
    const linear = (id, x1, y1, x2, y2, stops) =>
      svgEl(
        "linearGradient",
        { id, x1, y1, x2, y2 },
        ...stops.map(([offset, color, opacity]) =>
          svgEl("stop", {
            offset,
            "stop-color": color,
            ...(opacity !== undefined ? { "stop-opacity": opacity } : {}),
          }),
        ),
      );
    const wrap = (...children) =>
      svgEl(
        "svg",
        {
          viewBox: "0 0 16 16",
          width: "16",
          height: "16",
          "aria-hidden": "true",
        },
        ...children,
      );
    if (choice === "prism") {
      const archPath =
        "M2 13.4C3.9 10.6 5.1 2.5 8.1 2.5c2.9 0 4.1 8 6 10.9-1.3-.3-2.4-2.2-3.3-2.5-.6 1.2-1.1 2.5-1.7 3.2-.8-1-1.6-3.1-2.7-3.1-1.3 0-2.5 2-4.4 2.4Z";
      return wrap(
        svgEl(
          "defs",
          {},
          svgEl(
            "clipPath",
            { id: "agpa-pet-clip-prism" },
            svgEl("path", { d: archPath }),
          ),
          linear("agpa-pet-prism-base", "15%", "100%", "85%", "15%", [
            ["0%", "#287dff"],
            ["55%", "#4e9cff"],
            ["100%", "#3b82f6"],
          ]),
          radial("agpa-pet-prism-green", "28%", "52%", "38%", [
            ["0%", "#00c864", "0.95"],
            ["65%", "#00b95c", "0.45"],
            ["100%", "#00b95c", "0"],
          ]),
          radial("agpa-pet-prism-yellow", "48%", "24%", "36%", [
            ["0%", "#ffdf36", "0.98"],
            ["60%", "#ffae19", "0.65"],
            ["100%", "#ff9714", "0"],
          ]),
          radial("agpa-pet-prism-red", "68%", "34%", "40%", [
            ["0%", "#ff3b38", "0.98"],
            ["60%", "#fc413d", "0.55"],
            ["100%", "#fc413d", "0"],
          ]),
          radial("agpa-pet-prism-spec", "56%", "46%", "38%", [
            ["0%", "#ffffff", "0.72"],
            ["55%", "#ffffff", "0.18"],
            ["100%", "#ffffff", "0"],
          ]),
        ),
        svgEl("path", {
          d: "M6.1 12.7c.7-1.6 1.5-2.6 2.1-2.6.5 0 .9.8 1.2 1.8-.9.8-2.2 1.1-3.3.8Z",
          fill: "#1d6bf3",
          opacity: "0.75",
        }),
        svgEl(
          "g",
          { "clip-path": "url(#agpa-pet-clip-prism)" },
          svgEl("rect", {
            x: "0",
            y: "0",
            width: "16",
            height: "16",
            fill: "url(#agpa-pet-prism-base)",
          }),
          svgEl("rect", {
            x: "0",
            y: "0",
            width: "16",
            height: "16",
            fill: "url(#agpa-pet-prism-green)",
          }),
          svgEl("rect", {
            x: "0",
            y: "0",
            width: "16",
            height: "16",
            fill: "url(#agpa-pet-prism-yellow)",
          }),
          svgEl("rect", {
            x: "0",
            y: "0",
            width: "16",
            height: "16",
            fill: "url(#agpa-pet-prism-red)",
          }),
          svgEl("rect", {
            x: "0",
            y: "0",
            width: "16",
            height: "16",
            fill: "url(#agpa-pet-prism-spec)",
          }),
        ),
      );
    }
    if (choice === "ferro") {
      return wrap(
        svgEl(
          "defs",
          {},
          svgEl(
            "clipPath",
            { id: "agpa-pet-clip-ferro" },
            svgEl("circle", { cx: "8", cy: "8", r: "5.8" }),
          ),
          radial("agpa-pet-ferro-base", "52%", "64%", "68%", [
            ["0%", "#69b0ff"],
            ["55%", "#2f7dff"],
            ["100%", "#1e5ce6"],
          ]),
          radial("agpa-pet-ferro-green", "24%", "54%", "44%", [
            ["0%", "#00c864", "0.95"],
            ["65%", "#00b95c", "0.42"],
            ["100%", "#00b95c", "0"],
          ]),
          radial("agpa-pet-ferro-yellow", "46%", "22%", "42%", [
            ["0%", "#ffe038", "0.98"],
            ["62%", "#ffaa1a", "0.52"],
            ["100%", "#ff9714", "0"],
          ]),
          radial("agpa-pet-ferro-red", "76%", "36%", "46%", [
            ["0%", "#ff3b38", "0.98"],
            ["62%", "#fc413d", "0.48"],
            ["100%", "#fc413d", "0"],
          ]),
          radial("agpa-pet-ferro-spec", "36%", "32%", "32%", [
            ["0%", "#ffffff", "0.88"],
            ["55%", "#ffffff", "0.22"],
            ["100%", "#ffffff", "0"],
          ]),
        ),
        svgEl(
          "g",
          { "clip-path": "url(#agpa-pet-clip-ferro)" },
          svgEl("circle", {
            cx: "8",
            cy: "8",
            r: "5.8",
            fill: "url(#agpa-pet-ferro-base)",
          }),
          svgEl("circle", {
            cx: "8",
            cy: "8",
            r: "5.8",
            fill: "url(#agpa-pet-ferro-green)",
          }),
          svgEl("circle", {
            cx: "8",
            cy: "8",
            r: "5.8",
            fill: "url(#agpa-pet-ferro-yellow)",
          }),
          svgEl("circle", {
            cx: "8",
            cy: "8",
            r: "5.8",
            fill: "url(#agpa-pet-ferro-red)",
          }),
          svgEl("circle", {
            cx: "8",
            cy: "8",
            r: "5.8",
            fill: "url(#agpa-pet-ferro-spec)",
          }),
        ),
      );
    }
    if (choice === "mobius") {
      return wrap(
        svgEl(
          "defs",
          {},
          linear("agpa-pet-mobius-a", "0%", "50%", "100%", "50%", [
            ["0%", "#3186ff"],
            ["48%", "#fc413d"],
            ["100%", "#ffd426"],
          ]),
          linear("agpa-pet-mobius-b", "0%", "50%", "100%", "50%", [
            ["0%", "#00b95c"],
            ["50%", "#3186ff"],
            ["100%", "#ff6b35"],
          ]),
          radial("agpa-pet-mobius-core", "38%", "35%", "65%", [
            ["0%", "#ffffff"],
            ["45%", "#7bc0ff"],
            ["100%", "#2b79ff"],
          ]),
        ),
        svgEl("ellipse", {
          cx: "8",
          cy: "8",
          rx: "5.9",
          ry: "2.75",
          fill: "none",
          stroke: "url(#agpa-pet-mobius-b)",
          "stroke-width": "1.65",
          transform: "rotate(36 8 8)",
        }),
        svgEl("ellipse", {
          cx: "8",
          cy: "8",
          rx: "5.9",
          ry: "2.75",
          fill: "none",
          stroke: "url(#agpa-pet-mobius-a)",
          "stroke-width": "1.65",
          transform: "rotate(-36 8 8)",
        }),
        svgEl("circle", {
          cx: "8",
          cy: "8",
          r: "2.05",
          fill: "url(#agpa-pet-mobius-core)",
        }),
      );
    }
    if (choice === "auto") {
      return wrap(
        svgEl("path", {
          d: "M12.6 6.2A5 5 0 0 0 4.3 4.6M3.4 9.8a5 5 0 0 0 8.3 1.6",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.5",
          "stroke-linecap": "round",
        }),
        svgEl("path", {
          d: "M12.9 3.4v2.9H10M3.1 12.6V9.7H6",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.5",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );
    }
    if (choice === "ac") {
      return wrap(
        svgEl("path", {
          d: "M8 2.2 13 5v6l-5 2.8L3 11V5l5-2.8Z",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.4",
          "stroke-linejoin": "round",
        }),
        svgEl("path", {
          d: "M3.2 5.1 8 7.9l4.8-2.8M8 7.9v5.8",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.3",
          "stroke-linejoin": "round",
        }),
      );
    }
    if (choice === "battery") {
      return wrap(
        svgEl("rect", {
          x: "6.5",
          y: "2.5",
          width: "3",
          height: "3",
          fill: "currentColor",
        }),
        svgEl("rect", {
          x: "3",
          y: "6.5",
          width: "3",
          height: "3",
          fill: "currentColor",
        }),
        svgEl("rect", {
          x: "6.5",
          y: "6.5",
          width: "3",
          height: "3",
          fill: "currentColor",
          opacity: "0.45",
        }),
        svgEl("rect", {
          x: "10",
          y: "6.5",
          width: "3",
          height: "3",
          fill: "currentColor",
        }),
        svgEl("rect", {
          x: "3",
          y: "10.5",
          width: "3",
          height: "3",
          fill: "currentColor",
        }),
        svgEl("rect", {
          x: "10",
          y: "10.5",
          width: "3",
          height: "3",
          fill: "currentColor",
        }),
      );
    }
    return null;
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
          : choice === "prism"
            ? "Prism"
            : choice === "ferro"
              ? "Ferro"
              : choice === "mobius"
                ? "Mobius"
                : choice === "auto"
                  ? "Auto (OS)"
                  : choice === "ac"
                    ? "3D (AC)"
                    : choice === "battery"
                      ? "2D Pixel (Battery)"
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
        : icons && icons[choice]
          ? node("img", {
              src: icons[choice],
              alt: "",
              width: "30",
              height: "30",
            })
          : petChoiceIcon(choice);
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
  function findAppearanceCardRow(appearance, labelRe) {
    if (!appearance || typeof document.createTreeWalker !== "function")
      return null;
    const walker = document.createTreeWalker(appearance, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      const txt = (textNode.nodeValue || "").trim();
      if (!labelRe.test(txt)) continue;
      let cur = textNode.parentElement;
      for (let depth = 0; depth < 6 && cur && cur !== appearance; depth++) {
        const parent = cur.parentElement;
        if (
          parent &&
          parent !== appearance &&
          parent.children.length >= 2 &&
          !cur.hasAttribute("data-agpa-battery-power-setting") &&
          !cur.hasAttribute("data-agpa-context-override-setting") &&
          !cur.hasAttribute("data-agpa-home-usage-setting") &&
          !cur.closest(
            "[data-agpa-app-icon-setting],[data-agpa-language-setting],[data-agpa-battery-power-setting],[data-agpa-context-override-setting],[data-agpa-home-usage-setting]",
          ) &&
          cur.querySelector(
            "button,input,select,[role=switch],[role=combobox],[role=radiogroup]",
          )
        ) {
          return cur;
        }
        cur = parent;
      }
    }
    return null;
  }
  const PLUGIN_SETTING_SELECTOR =
    "[data-agpa-app-icon-setting],[data-agpa-language-setting],[data-agpa-battery-power-setting],[data-agpa-context-override-setting],[data-agpa-home-usage-setting],[data-agpa-startup-setting],[data-agpa-gemini-settings],[data-agpa-extensions-settings],[data-agpa-desktop-pet-settings],[data-agpa-compatibility-settings],[data-agpa-shortcut-setting],[data-agpa-sidebar-setting],[data-agpa-plugin-updates],[data-agpa-computer-use-setting],[data-agpa-computer-use],[data-agpa-browser-setting],[data-agpa-external-browser],[data-agpa-companion]";
  function findPaddedNativeRow(el) {
    if (!el || typeof globalThis.getComputedStyle !== "function") return null;
    const isPadded = (cs) => {
      const pl = parseFloat(cs?.paddingLeft || "0");
      const pr = parseFloat(cs?.paddingRight || "0");
      const pt = parseFloat(cs?.paddingTop || "0");
      const pb = parseFloat(cs?.paddingBottom || "0");
      return pl > 0 && pr > 0 && (pt > 0 || pb > 0);
    };
    const queue = [{ node: el, depth: 0 }];
    while (queue.length) {
      const { node: cur, depth } = queue.shift();
      try {
        const cs = globalThis.getComputedStyle(cur);
        if (isPadded(cs)) return { element: cur, style: cs };
      } catch {}
      if (depth >= 3) continue;
      for (const child of cur.children || []) {
        const tag = String(child.tagName || "").toUpperCase();
        if (
          (tag === "DIV" || tag === "LABEL" || tag === "SECTION") &&
          !child.matches?.(
            "button,input,select,[role=switch],[role=radiogroup],[role=combobox]",
          )
        ) {
          queue.push({ node: child, depth: depth + 1 });
        }
      }
    }
    return null;
  }
  function syncNativeRowPadding(row, nativeRow) {
    if (!row || !nativeRow || typeof globalThis.getComputedStyle !== "function")
      return;
    try {
      const padded = findPaddedNativeRow(nativeRow);
      if (padded?.style) {
        row.style.paddingTop = padded.style.paddingTop;
        row.style.paddingRight = padded.style.paddingRight;
        row.style.paddingBottom = padded.style.paddingBottom;
        row.style.paddingLeft = padded.style.paddingLeft;
      } else {
        row.style.paddingTop = "";
        row.style.paddingRight = "";
        row.style.paddingBottom = "";
        row.style.paddingLeft = "";
      }
      const parent = row.parentElement;
      const nativeCs = globalThis.getComputedStyle(nativeRow);
      const inDivideY =
        Boolean(parent?.classList?.contains("divide-y")) ||
        parseFloat(nativeCs?.borderBottomWidth || "0") > 0;
      if (inDivideY) row.setAttribute("data-agpa-in-divide-y", "");
      else row.removeAttribute("data-agpa-in-divide-y");
    } catch {}
  }
  function ensureAppearanceAdvancedExpanded(appearance) {
    if (!appearance) return;
    const buttons = appearance.querySelectorAll?.("button,[role=button]") || [];
    for (const btn of buttons) {
      if (
        expandedAppearanceAdvanced.has(btn) ||
        btn.closest?.(
          "[data-agpa-app-icon-setting],[data-agpa-language-setting],[data-agpa-battery-power-setting],[data-agpa-context-override-setting]",
        )
      ) {
        continue;
      }
      const txt = (btn.textContent || "").trim();
      if (
        !/^(?:Advanced|Advanced settings|高级设置|高級設定|進階設定|高级)$/i.test(
          txt,
        )
      ) {
        continue;
      }
      const expandedAttr = btn.getAttribute?.("aria-expanded");
      const hasLayoutRow = Boolean(
        findAppearanceCardRow(
          appearance,
          /^(?:Context and quota indicator|Context & quota indicator|上下文与配额指示器|上下文與配額指示器|Conversation width|对话区宽度|對話區寬度)$/i,
        ),
      );
      expandedAppearanceAdvanced.add(btn);
      if (
        expandedAttr === "false" ||
        (expandedAttr === null && !hasLayoutRow)
      ) {
        btn.click?.();
      }
      break;
    }
  }
  function syncNativeSettingsTheme() {
    if (
      typeof globalThis.getComputedStyle !== "function" ||
      !document.documentElement?.style
    )
      return;
    const dialog = document.querySelector?.("[role=dialog]");
    if (!dialog) return;
    const rootStyle = document.documentElement.style;
    const round1 = (v) => Math.round(v * 10) / 10;
    try {
      const dialogFont =
        globalThis.getComputedStyle(dialog)?.fontFamily ||
        globalThis.getComputedStyle(document.body)?.fontFamily ||
        "";
      if (
        dialogFont &&
        !/^\s*(?:Times|Times New Roman|serif)\s*$/i.test(dialogFont)
      ) {
        rootStyle.setProperty("--agpa-settings-font", dialogFont);
      }
    } catch {}
    const switches = dialog.querySelectorAll?.(
      "button[role=switch], [role=switch]",
    );
    let measuredGeometry = false;
    let foundOn = false;
    let foundOff = false;
    for (const sw of switches || []) {
      if (
        sw.classList?.contains("agpa-cu-enable-switch") ||
        sw.classList?.contains("agpa-comp-enable-switch") ||
        sw.hasAttribute?.("data-agpa-browser-toggle") ||
        sw.hasAttribute?.("data-cu-toggle") ||
        sw.closest?.(PLUGIN_SETTING_SELECTOR)
      ) {
        continue;
      }
      try {
        const cs = globalThis.getComputedStyle(sw);
        const rect = sw.getBoundingClientRect?.();
        const w = rect?.width || parseFloat(cs?.width) || 0;
        const h = rect?.height || parseFloat(cs?.height) || 0;
        if (w < 28 || w > 72 || h < 16 || h > 40) continue;
        const checked = sw.getAttribute?.("aria-checked") === "true";
        const bg = cs?.backgroundColor || "";
        const isOpaqueBg =
          bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)";
        if (checked && !foundOn && isOpaqueBg) {
          rootStyle.setProperty("--agpa-switch-on-bg", bg);
          foundOn = true;
        } else if (!checked && !foundOff && isOpaqueBg) {
          rootStyle.setProperty("--agpa-switch-off-bg", bg);
          foundOff = true;
        }
        if (!measuredGeometry) {
          rootStyle.setProperty("--agpa-switch-w", `${round1(w)}px`);
          rootStyle.setProperty("--agpa-switch-h", `${round1(h)}px`);
          const thumb = sw.querySelector?.("span");
          if (thumb) {
            const tcs = globalThis.getComputedStyle(thumb);
            const trect = thumb.getBoundingClientRect?.();
            const tw = trect?.width || parseFloat(tcs?.width) || 0;
            if (tw >= 10 && tw < h) {
              rootStyle.setProperty("--agpa-switch-thumb", `${round1(tw)}px`);
              const offX = Math.max(2, round1((h - tw) / 2));
              const onX = Math.max(offX + 8, round1(w - tw - offX));
              rootStyle.setProperty("--agpa-switch-off-x", `${offX}px`);
              rootStyle.setProperty("--agpa-switch-on-x", `${onX}px`);
            }
          }
          measuredGeometry = true;
        }
        if (measuredGeometry && foundOn && foundOff) break;
      } catch {}
    }
    let measuredCard = false;
    let measuredRow = false;
    let measuredTitle = false;
    let measuredDesc = false;
    let measuredControl = false;
    for (const card of dialog.querySelectorAll?.(".agy-card") || []) {
      if (card.closest?.(PLUGIN_SETTING_SELECTOR)) continue;
      try {
        if (!measuredCard) {
          const cardCs = globalThis.getComputedStyle(card);
          const radius = parseFloat(cardCs?.borderTopLeftRadius || "0");
          if (Number.isFinite(radius) && radius >= 6 && radius <= 28) {
            rootStyle.setProperty("--agpa-card-radius", `${round1(radius)}px`);
            measuredCard = true;
          }
        }
        if (
          !measuredRow ||
          !measuredTitle ||
          !measuredDesc ||
          !measuredControl
        ) {
          for (const child of card.children || []) {
            if (child.matches?.(PLUGIN_SETTING_SELECTOR)) continue;
            const padded = findPaddedNativeRow(child);
            if (!padded?.style) continue;
            if (!measuredRow) {
              rootStyle.setProperty(
                "--agpa-row-pad-top",
                padded.style.paddingTop,
              );
              rootStyle.setProperty(
                "--agpa-row-pad-right",
                padded.style.paddingRight,
              );
              rootStyle.setProperty(
                "--agpa-row-pad-bottom",
                padded.style.paddingBottom,
              );
              rootStyle.setProperty(
                "--agpa-row-pad-left",
                padded.style.paddingLeft,
              );
              measuredRow = true;
            }
            if (!measuredTitle || !measuredDesc) {
              for (const span of padded.element.querySelectorAll?.(
                "span,p,div,label",
              ) || []) {
                if (
                  span.children?.length > 0 ||
                  span.closest?.(
                    "button,select,[role=switch],[role=radiogroup],[role=combobox],[data-testid=settings-row-badge]",
                  )
                )
                  continue;
                if (!span.textContent?.trim()) continue;
                const scs = globalThis.getComputedStyle(span);
                const fs = parseFloat(scs?.fontSize || "0");
                if (!Number.isFinite(fs) || fs < 10 || fs > 22) continue;
                const lh = parseFloat(scs?.lineHeight || "0");
                const isMuted =
                  span.classList?.contains("text-muted-foreground") ||
                  span.classList?.contains("text-xs") ||
                  (measuredTitle && fs < 13.5);
                if (isMuted && !measuredDesc) {
                  rootStyle.setProperty(
                    "--agpa-row-desc-size",
                    `${round1(fs)}px`,
                  );
                  if (Number.isFinite(lh) && lh >= fs && lh <= fs * 2.2) {
                    rootStyle.setProperty(
                      "--agpa-row-desc-lh",
                      `${round1(lh)}px`,
                    );
                  }
                  measuredDesc = true;
                } else if (!isMuted && !measuredTitle) {
                  rootStyle.setProperty(
                    "--agpa-row-title-size",
                    `${round1(fs)}px`,
                  );
                  if (scs?.fontWeight) {
                    rootStyle.setProperty(
                      "--agpa-row-title-weight",
                      String(scs.fontWeight),
                    );
                  }
                  if (Number.isFinite(lh) && lh >= fs && lh <= fs * 2.2) {
                    rootStyle.setProperty(
                      "--agpa-row-title-lh",
                      `${round1(lh)}px`,
                    );
                  }
                  measuredTitle = true;
                }
                if (measuredTitle && measuredDesc) break;
              }
            }
            if (!measuredControl) {
              for (const ctrl of padded.element.querySelectorAll?.(
                "button:not([role=switch]),select,[role=combobox],[role=radio]",
              ) || []) {
                if (ctrl.closest?.(PLUGIN_SETTING_SELECTOR)) continue;
                if (!ctrl.textContent?.trim()) continue;
                const ccs = globalThis.getComputedStyle(ctrl);
                const cfs = parseFloat(ccs?.fontSize || "0");
                if (Number.isFinite(cfs) && cfs >= 11 && cfs <= 16) {
                  rootStyle.setProperty(
                    "--agpa-control-font-size",
                    `${round1(cfs)}px`,
                  );
                  if (ccs?.fontWeight) {
                    rootStyle.setProperty(
                      "--agpa-control-font-weight",
                      String(ccs.fontWeight),
                    );
                  }
                  measuredControl = true;
                  break;
                }
              }
            }
            if (measuredRow && measuredTitle && measuredDesc && measuredControl)
              break;
          }
        }
        if (
          measuredCard &&
          measuredRow &&
          measuredTitle &&
          measuredDesc &&
          measuredControl
        )
          break;
      } catch {}
    }
    for (const heading of dialog.querySelectorAll?.("h1,h2") || []) {
      if (
        heading.closest?.(PLUGIN_SETTING_SELECTOR) ||
        heading.closest?.(".agpa-settings-page") ||
        heading.closest?.("dialog")
      )
        continue;
      if (!heading.textContent?.trim()) continue;
      try {
        const hcs = globalThis.getComputedStyle(heading);
        const fs = parseFloat(hcs?.fontSize || "0");
        if (Number.isFinite(fs) && fs >= 16 && fs <= 32) {
          rootStyle.setProperty("--agpa-page-title-size", `${round1(fs)}px`);
          if (hcs?.fontWeight) {
            rootStyle.setProperty(
              "--agpa-page-title-weight",
              String(hcs.fontWeight),
            );
          }
          const lh = parseFloat(hcs?.lineHeight || "0");
          if (Number.isFinite(lh) && lh >= fs && lh <= fs * 2) {
            rootStyle.setProperty("--agpa-page-title-lh", `${round1(lh)}px`);
          }
          break;
        }
      } catch {}
    }
    for (const h3 of dialog.querySelectorAll?.("h3") || []) {
      if (h3.closest?.(PLUGIN_SETTING_SELECTOR) || h3.closest?.("dialog"))
        continue;
      if (!h3.textContent?.trim()) continue;
      try {
        const hcs = globalThis.getComputedStyle(h3);
        const fs = parseFloat(hcs?.fontSize || "0");
        if (Number.isFinite(fs) && fs >= 11 && fs <= 22) {
          rootStyle.setProperty("--agpa-section-title-size", `${round1(fs)}px`);
          if (hcs?.fontWeight) {
            rootStyle.setProperty(
              "--agpa-section-title-weight",
              String(hcs.fontWeight),
            );
          }
          const lh = parseFloat(hcs?.lineHeight || "0");
          if (Number.isFinite(lh) && lh >= fs && lh <= fs * 2.2) {
            rootStyle.setProperty("--agpa-section-title-lh", `${round1(lh)}px`);
          }
          break;
        }
      } catch {}
    }
  }
  function apply() {
    if (destroyed) return;
    syncNativeSettingsTheme();
    const appearance = nativeSection("Appearance"),
      application = nativeSection("App"),
      shortcuts = nativeSection("Shortcuts");
    const pluginPage =
      globalThis.__AGSettingsNavigation?.getPage?.("plugin") || null;
    const petPage = globalThis.__AGSettingsNavigation?.getPage?.("pet") || null;
    const pluginHost = pluginPage || application;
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
                  text: "Sync agent planning language",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Maintain a global rule so step checklists, live status summaries, and task planning summaries follow this language with zero extra latency.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-sync-planning-language": "",
                "aria-label": "Sync agent planning language",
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
                  text: "Auto-sync new conversation titles",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Optionally rename new multi-step conversation titles into this language via a direct local API call (off by default to avoid extra first-turn latency; skips short Q&A).",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-sync-title-language": "",
                "aria-label": "Auto-sync new conversation titles",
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
      languageSection
        .querySelector("[data-agpa-sync-title-language]")
        .addEventListener("change", (e) =>
          choose("setSyncTitleLanguage", e.target.checked),
        );
    }
    if (appearance && !batteryPowerRow) {
      batteryPowerRow = node(
        "div",
        {
          class: "agpa-native-row agpa-appearance-power-row",
          "data-agpa-battery-power-setting": "",
        },
        node(
          "label",
          { class: "agpa-autostart-row" },
          node(
            "div",
            { class: "agpa-native-row-copy" },
            node("span", {
              class: "agpa-native-row-title",
              text: "Optimize animations on battery",
            }),
            node("p", {
              class: "agpa-app-icon-description",
              text: "Detect battery power via native OS APIs to cap snow animations at 30 FPS (paused when unfocused) and keep transitions lightweight.",
            }),
            node("p", {
              class: "agpa-app-icon-status",
              role: "status",
              "aria-live": "polite",
            }),
          ),
          node("input", {
            type: "checkbox",
            "data-agpa-battery-power-save": "",
            "aria-label": "Optimize animations on battery",
          }),
        ),
      );
      batteryPowerRow
        .querySelector("[data-agpa-battery-power-save]")
        .addEventListener("change", (e) =>
          choose("setBatteryPowerSave", e.target.checked),
        );
    }
    if (appearance && !contextOverrideRow) {
      contextOverrideRow = node(
        "div",
        {
          class: "agpa-native-row agpa-appearance-power-row",
          "data-agpa-context-override-setting": "",
        },
        node(
          "label",
          { class: "agpa-autostart-row" },
          node(
            "div",
            { class: "agpa-native-row-copy" },
            node("span", {
              class: "agpa-native-row-title",
              text: "Override native context indicator",
            }),
            node("p", {
              class: "agpa-app-icon-description",
              text: "Use the plugin's context ring and breakdown popup powered by native context data, hiding the duplicate native icon.",
            }),
            node("p", {
              class: "agpa-app-icon-status",
              role: "status",
              "aria-live": "polite",
            }),
          ),
          node("input", {
            type: "checkbox",
            "data-agpa-context-override": "",
            "aria-label": "Override native context indicator",
          }),
        ),
      );
      contextOverrideRow
        .querySelector("[data-agpa-context-override]")
        .addEventListener("change", (e) =>
          choose("setContextIndicatorOverride", e.target.checked),
        );
    }
    if (appearance && !homeUsageRow) {
      homeUsageRow = node(
        "div",
        {
          class: "agpa-native-row agpa-appearance-power-row",
          "data-agpa-home-usage-setting": "",
        },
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
      );
      homeUsageRow
        .querySelector("[data-agpa-home-usage]")
        .addEventListener("change", (e) =>
          globalThis.__AGUsageDashboard?.setHomeEnabled?.(e.target.checked),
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
    }
    if (pluginHost && !geminiSection) {
      geminiSection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-gemini-settings": "",
          "aria-labelledby": "agpa-gemini-settings-title",
        },
        node("h3", {
          id: "agpa-gemini-settings-title",
          text: "Gemini integration",
        }),
        node(
          "div",
          { class: "agpa-native-card" },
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
                  text: "Enable Gemini integration",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Sync Gemini conversations into the left sidebar with a docked split view. When turned off, Gemini chats are hidden from the sidebar and only the standalone Gemini entry remains.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-gemini-fusion-enabled": "",
                "aria-label": "Enable Gemini integration",
              }),
            ),
          ),
          node(
            "div",
            {
              class: "agpa-native-row",
              "data-agpa-gemini-sidebar-limit-row": "",
            },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("span", {
                class: "agpa-native-row-title",
                text: "Gemini sidebar conversations",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Sync Gemini web chats into the left sidebar with docked split view. Dynamic mode loads older chats as you scroll.",
              }),
            ),
            node(
              "select",
              {
                class: "agpa-native-select",
                "data-agpa-gemini-sidebar-limit": "",
                "aria-label": "Gemini sidebar conversations",
              },
              node("option", { value: "-1", text: "Dynamic (unlimited)" }),
              ...[5, 10, 20, 30].map((n) => {
                const opt = document.createElement("option");
                opt.value = String(n);
                i18n.set(opt, "Top {n} chats", { n });
                return opt;
              }),
            ),
          ),
          node(
            "div",
            {
              class: "agpa-native-row",
              "data-agpa-gemini-restyle-row": "",
            },
            node(
              "label",
              { class: "agpa-autostart-row" },
              node(
                "div",
                { class: "agpa-native-row-copy" },
                node("span", {
                  class: "agpa-native-row-title",
                  text: "Match Gemini workspace style",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Auto-collapse Gemini’s duplicate sidebar and align its background, font, and scrollbars with Antigravity while keeping all web features.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-gemini-restyle": "",
                "aria-label": "Match Gemini workspace style",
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
        ),
        node("p", {
          class: "agpa-app-icon-status",
          role: "status",
          "aria-live": "polite",
        }),
      );
      geminiSection
        .querySelector("[data-agpa-gemini-fusion-enabled]")
        .addEventListener("change", (e) => {
          const nextLimit = e.target.checked
            ? lastEnabledGeminiLimit !== 0
              ? lastEnabledGeminiLimit
              : -1
            : 0;
          choose("setGeminiSidebarLimit", nextLimit);
        });
      geminiSection
        .querySelector("[data-agpa-gemini-prewarm]")
        .addEventListener("change", (e) =>
          choose("setGeminiPrewarm", e.target.checked),
        );
      geminiSection
        .querySelector("[data-agpa-gemini-sidebar-limit]")
        .addEventListener("change", (e) => {
          const parsed = Number.parseInt(String(e.target.value), 10);
          if (Number.isInteger(parsed)) {
            if (parsed !== 0) {
              lastEnabledGeminiLimit = parsed;
              try {
                localStorage.setItem(GEMINI_LAST_LIMIT_KEY, String(parsed));
              } catch {}
            }
            choose("setGeminiSidebarLimit", parsed);
          }
        });
      geminiSection
        .querySelector("[data-agpa-gemini-restyle]")
        .addEventListener("change", (e) =>
          choose("setGeminiRestyle", e.target.checked),
        );
    }
    if (pluginHost && !extensionsSection) {
      extensionsSection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-extensions-settings": "",
          "aria-labelledby": "agpa-extensions-settings-title",
        },
        node("h3", {
          id: "agpa-extensions-settings-title",
          text: "Extensions",
        }),
        node(
          "div",
          { class: "agpa-native-card" },
          node(
            "div",
            { class: "agpa-native-row agpa-native-row-stack" },
            node(
              "label",
              { class: "agpa-autostart-row" },
              node(
                "div",
                { class: "agpa-native-row-copy" },
                node("span", {
                  class: "agpa-native-row-title",
                  text: "Google Flow image generation (Nano Banana)",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Route Agent image generation through an independent webview sharing your signed-in Gemini session (persist:agpa-gemini) via local MCP + Skill, using Google Flow quota instead of Antigravity quota.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-flow-image-enabled": "",
                "aria-label": "Google Flow image generation (Nano Banana)",
              }),
            ),
            node(
              "div",
              { class: "agpa-patch-actions" },
              node("button", {
                type: "button",
                class: "agpa-app-icon-option",
                "data-agpa-flow-open": "",
                text: "Open Google Flow",
              }),
              node("span", {
                class: "agpa-app-icon-status",
                "data-agpa-flow-status": "",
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
      extensionsSection
        .querySelector("[data-agpa-flow-image-enabled]")
        .addEventListener("change", (e) =>
          choose("setFlowImageEnabled", e.target.checked),
        );
      extensionsSection
        .querySelector("[data-agpa-flow-open]")
        .addEventListener("click", () => choose("openFlowWindow", true));
    }
    if (petPage && !petStatusSection) {
      petPageSubtitle = node("p", {
        class: "agpa-pet-page-subtitle",
        "data-agpa-desktop-pet-settings": "",
        text: "Manage your standalone native 3D/2D desktop companion appearance, power mode, and runtime status.",
      });
      petStatusSection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-desktop-pet-settings": "",
          "aria-label": "Desktop pet",
        },
        node(
          "div",
          { class: "agpa-native-card" },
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
                  text: "Enable desktop pet",
                }),
                node("p", {
                  class: "agpa-app-icon-description",
                  text: "Launch a lightweight native 3D/2D companion window with subagent orbiters, persistent approval/completion/error bubbles, and automatic battery 2D pixel power saving.",
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-pet-enabled": "",
                "aria-label": "Enable desktop pet",
              }),
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row agpa-pet-control-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("span", {
                class: "agpa-native-row-title",
                text: "Runtime status",
              }),
              node(
                "div",
                { class: "agpa-pet-status-inline" },
                node("span", {
                  class: "agpa-pet-status-dot",
                  "data-agpa-pet-dot": "",
                  "data-state": "idle",
                  "aria-hidden": "true",
                }),
                node("span", {
                  class: "agpa-app-icon-status",
                  "data-agpa-pet-status": "",
                }),
              ),
            ),
            node(
              "div",
              { class: "agpa-pet-actions" },
              node("button", {
                type: "button",
                class: "agpa-pet-action-btn",
                "data-agpa-pet-pat": "",
                text: "Pat pet",
              }),
              node("button", {
                type: "button",
                class: "agpa-pet-action-btn",
                "data-agpa-pet-install": "",
                text: "Reinstall binary",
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
      petAppearanceSection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-desktop-pet-settings": "",
          "aria-labelledby": "agpa-pet-appearance-title",
        },
        node("h3", {
          id: "agpa-pet-appearance-title",
          text: "Appearance & power",
        }),
        node(
          "div",
          { class: "agpa-native-card" },
          node(
            "div",
            { class: "agpa-native-row agpa-pet-control-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("span", {
                class: "agpa-native-row-title",
                text: "Pet character",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Switch anytime between Prism, Ferro, and Mobius native 3D forms.",
              }),
            ),
            radioGroup(
              "data-agpa-pet-style",
              ["prism", "ferro", "mobius"],
              "Pet character",
              "setDesktopPetStyle",
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row agpa-pet-control-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("span", {
                class: "agpa-native-row-title",
                text: "Power mode",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "High-refresh 3D shading on AC power, automatic ultra-low-power 2D pixel art on battery.",
              }),
            ),
            radioGroup(
              "data-agpa-pet-power",
              ["auto", "ac", "battery"],
              "Power mode",
              "setDesktopPetPowerMode",
            ),
          ),
        ),
      );
      petTipsSection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-desktop-pet-settings": "",
          "aria-labelledby": "agpa-pet-tips-title",
        },
        node("h3", {
          id: "agpa-pet-tips-title",
          text: "Interactions & orchestration",
        }),
        node(
          "div",
          { class: "agpa-native-card" },
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("span", {
                class: "agpa-native-row-title",
                text: "Click to bring window forward",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "When a persistent approval, completion, or error bubble is shown, clicking the pet brings that Antigravity window to the front and clears the alert.",
              }),
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("span", {
                class: "agpa-native-row-title",
                text: "Gestures & context menu",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Double-click Prism to toggle between side view and Gemini star view; right-click the pet to switch character, size, or power mode.",
              }),
            ),
          ),
          node(
            "div",
            { class: "agpa-native-row" },
            node(
              "div",
              { class: "agpa-native-row-copy" },
              node("span", {
                class: "agpa-native-row-title",
                text: "Multi-window orchestration",
              }),
              node("p", {
                class: "agpa-app-icon-description",
                text: "Single-window completions and errors stay visible until you reactivate the window; with multiple windows, each alert announces for 10 seconds with its project name before switching back.",
              }),
            ),
          ),
        ),
      );
      petStatusSection
        .querySelector("[data-agpa-pet-enabled]")
        .addEventListener("change", (e) =>
          choose("setDesktopPetEnabled", e.target.checked),
        );
      petStatusSection
        .querySelector("[data-agpa-pet-pat]")
        .addEventListener("click", () => choose("patDesktopPet", true));
      petStatusSection
        .querySelector("[data-agpa-pet-install]")
        .addEventListener("click", () => choose("installDesktopPet", true));
    }
    if (pluginHost && !compatibilitySection) {
      compatibilitySection = node(
        "section",
        {
          class: "agpa-app-icon-section",
          "data-agpa-compatibility-settings": "",
          "aria-labelledby": "agpa-compatibility-settings-title",
        },
        node("h3", {
          id: "agpa-compatibility-settings-title",
          text: "Native compatibility & fixes",
        }),
        node(
          "div",
          { class: "agpa-native-card" },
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
                  class:
                    "agpa-app-icon-description agpa-app-icon-description-multiline",
                  text: UI_FIXES_DESC,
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
                  text: "Fix known native functional bugs",
                }),
                node("p", {
                  class:
                    "agpa-app-icon-description agpa-app-icon-description-multiline",
                  text: FUNCTIONAL_FIXES_DESC,
                }),
              ),
              node("input", {
                type: "checkbox",
                "data-agpa-native-functional-workarounds": "",
                "aria-label": "Fix known native functional bugs",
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
      compatibilitySection
        .querySelector("[data-agpa-native-workarounds]")
        .addEventListener("change", (e) =>
          choose("setNativeWorkarounds", e.target.checked),
        );
      compatibilitySection
        .querySelector("[data-agpa-native-functional-workarounds]")
        .addEventListener("change", (e) =>
          choose("setNativeFunctionalWorkarounds", e.target.checked),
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
        if (
          petPage &&
          petPageSubtitle &&
          petStatusSection &&
          petAppearanceSection &&
          petTipsSection
        ) {
          const petTitle = petPage.querySelector(".agpa-settings-page-title");
          if (petTitle) {
            if (petTitle.nextElementSibling !== petPageSubtitle) {
              petTitle.after(petPageSubtitle);
            }
          } else if (petPageSubtitle.parentElement !== petPage) {
            petPage.append(petPageSubtitle);
          }
          if (petPageSubtitle.nextElementSibling !== petStatusSection) {
            petPageSubtitle.after(petStatusSection);
          }
          if (petStatusSection.nextElementSibling !== petAppearanceSection) {
            petStatusSection.after(petAppearanceSection);
          }
          if (petAppearanceSection.nextElementSibling !== petTipsSection) {
            petAppearanceSection.after(petTipsSection);
          }
        }

        paint();
        input.focus();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          recording = false;
          shortcutDraft = undefined;
          if (
            petPage &&
            petPageSubtitle &&
            petStatusSection &&
            petAppearanceSection &&
            petTipsSection
          ) {
            const petTitle = petPage.querySelector(".agpa-settings-page-title");
            if (petTitle) {
              if (petTitle.nextElementSibling !== petPageSubtitle) {
                petTitle.after(petPageSubtitle);
              }
            } else if (petPageSubtitle.parentElement !== petPage) {
              petPage.append(petPageSubtitle);
            }
            if (petPageSubtitle.nextElementSibling !== petStatusSection) {
              petPageSubtitle.after(petStatusSection);
            }
            if (petStatusSection.nextElementSibling !== petAppearanceSection) {
              petStatusSection.after(petAppearanceSection);
            }
            if (petAppearanceSection.nextElementSibling !== petTipsSection) {
              petAppearanceSection.after(petTipsSection);
            }
          }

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
        if (
          petPage &&
          petPageSubtitle &&
          petStatusSection &&
          petAppearanceSection &&
          petTipsSection
        ) {
          const petTitle = petPage.querySelector(".agpa-settings-page-title");
          if (petTitle) {
            if (petTitle.nextElementSibling !== petPageSubtitle) {
              petTitle.after(petPageSubtitle);
            }
          } else if (petPageSubtitle.parentElement !== petPage) {
            petPage.append(petPageSubtitle);
          }
          if (petPageSubtitle.nextElementSibling !== petStatusSection) {
            petPageSubtitle.after(petStatusSection);
          }
          if (petStatusSection.nextElementSibling !== petAppearanceSection) {
            petStatusSection.after(petAppearanceSection);
          }
          if (petAppearanceSection.nextElementSibling !== petTipsSection) {
            petAppearanceSection.after(petTipsSection);
          }
        }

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
    if (batteryPowerRow && appearance) {
      const seasonalRow =
        findAppearanceCardRow(
          appearance,
          /^(?:Seasonal touches|节日点缀|節日點綴)$/i,
        ) ||
        findAppearanceCardRow(appearance, /^(?:Font size|字体大小|字體大小)$/i);
      if (seasonalRow) {
        if (batteryPowerFallbackSection?.isConnected) {
          batteryPowerFallbackSection.remove();
        }
        if (seasonalRow.nextElementSibling !== batteryPowerRow) {
          seasonalRow.after(batteryPowerRow);
        }
        syncNativeRowPadding(batteryPowerRow, seasonalRow);
      } else {
        if (!batteryPowerFallbackSection) {
          batteryPowerFallbackSection = node(
            "section",
            {
              class: "agpa-app-icon-section",
              "data-agpa-battery-power-fallback": "",
            },
            node("div", { class: "agpa-native-card" }),
          );
        }
        const card =
          batteryPowerFallbackSection.querySelector(".agpa-native-card");
        if (batteryPowerRow.parentElement !== card) {
          card.append(batteryPowerRow);
        }
        batteryPowerRow.style.paddingTop = "";
        batteryPowerRow.style.paddingRight = "";
        batteryPowerRow.style.paddingBottom = "";
        batteryPowerRow.style.paddingLeft = "";
        batteryPowerRow.removeAttribute("data-agpa-in-divide-y");
        if (batteryPowerFallbackSection.parentElement !== appearance) {
          (languageSection?.parentElement === appearance
            ? languageSection
            : section?.parentElement === appearance
              ? section
              : appearance.children[0]
          )?.after(batteryPowerFallbackSection);
        }
      }
    }
    if (appearance) {
      ensureAppearanceAdvancedExpanded(appearance);
    }
    let nativeContextRow = null;
    if (contextOverrideRow && appearance) {
      nativeContextRow = findAppearanceCardRow(
        appearance,
        /^(?:Context and quota indicator|Context & quota indicator|上下文与配额指示器|上下文與配額指示器)$/i,
      );
      if (nativeContextRow) {
        if (nativeContextRow.nextElementSibling !== contextOverrideRow) {
          nativeContextRow.after(contextOverrideRow);
        }
        syncNativeRowPadding(contextOverrideRow, nativeContextRow);
      } else if (contextOverrideRow.isConnected) {
        contextOverrideRow.remove();
      }
    }
    if (homeUsageRow && appearance) {
      const homeAnchorRow =
        (contextOverrideRow?.isConnected && contextOverrideRow) ||
        nativeContextRow ||
        findAppearanceCardRow(
          appearance,
          /^(?:Conversation width|对话宽度|對話寬度)$/i,
        );
      if (homeAnchorRow) {
        if (homeUsageFallbackSection?.isConnected) {
          homeUsageFallbackSection.remove();
        }
        if (homeAnchorRow.nextElementSibling !== homeUsageRow) {
          homeAnchorRow.after(homeUsageRow);
        }
        syncNativeRowPadding(homeUsageRow, nativeContextRow || homeAnchorRow);
      } else {
        if (!homeUsageFallbackSection) {
          homeUsageFallbackSection = node(
            "section",
            {
              class: "agpa-app-icon-section",
              "data-agpa-home-usage-fallback": "",
            },
            node("div", { class: "agpa-native-card" }),
          );
        }
        const card =
          homeUsageFallbackSection.querySelector(".agpa-native-card");
        if (homeUsageRow.parentElement !== card) {
          card.append(homeUsageRow);
        }
        homeUsageRow.style.paddingTop = "";
        homeUsageRow.style.paddingRight = "";
        homeUsageRow.style.paddingBottom = "";
        homeUsageRow.style.paddingLeft = "";
        homeUsageRow.removeAttribute("data-agpa-in-divide-y");
        if (homeUsageFallbackSection.parentElement !== appearance) {
          (batteryPowerFallbackSection?.parentElement === appearance
            ? batteryPowerFallbackSection
            : languageSection?.parentElement === appearance
              ? languageSection
              : section?.parentElement === appearance
                ? section
                : appearance.children[0]
          )?.after(homeUsageFallbackSection);
        }
      }
    }
    if (
      startupSection &&
      application &&
      startupSection.parentElement !== application
    )
      application.children[0]?.after(startupSection);
    if (
      pluginHost &&
      geminiSection &&
      extensionsSection &&
      compatibilitySection
    ) {
      if (pluginPage) {
        const anchor =
          pluginPage.querySelector("[data-agpa-plugin-updates]") ||
          pluginPage.querySelector(".agpa-settings-page-title");
        if (anchor) {
          if (anchor.nextElementSibling !== geminiSection) {
            anchor.after(geminiSection);
          }
        } else if (geminiSection.parentElement !== pluginPage) {
          pluginPage.append(geminiSection);
        }
        if (geminiSection.nextElementSibling !== extensionsSection) {
          geminiSection.after(extensionsSection);
        }
        if (extensionsSection.nextElementSibling !== compatibilitySection) {
          extensionsSection.after(compatibilitySection);
        }
      } else if (application) {
        const anchor =
          startupSection?.parentElement === application
            ? startupSection
            : application.children[0];
        if (anchor) {
          if (anchor.nextElementSibling !== geminiSection) {
            anchor.after(geminiSection);
          }
        } else if (geminiSection.parentElement !== application) {
          application.append(geminiSection);
        }
        if (geminiSection.nextElementSibling !== extensionsSection) {
          geminiSection.after(extensionsSection);
        }
        if (extensionsSection.nextElementSibling !== compatibilitySection) {
          extensionsSection.after(compatibilitySection);
        }
      }
    }

    if (
      petPage &&
      petPageSubtitle &&
      petStatusSection &&
      petAppearanceSection &&
      petTipsSection
    ) {
      const petTitle = petPage.querySelector(".agpa-settings-page-title");
      if (petTitle) {
        if (petTitle.nextElementSibling !== petPageSubtitle) {
          petTitle.after(petPageSubtitle);
        }
      } else if (petPageSubtitle.parentElement !== petPage) {
        petPage.append(petPageSubtitle);
      }
      if (petPageSubtitle.nextElementSibling !== petStatusSection) {
        petPageSubtitle.after(petStatusSection);
      }
      if (petStatusSection.nextElementSibling !== petAppearanceSection) {
        petStatusSection.after(petAppearanceSection);
      }
      if (petAppearanceSection.nextElementSibling !== petTipsSection) {
        petAppearanceSection.after(petTipsSection);
      }
    }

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
    const sw = globalThis.__AGGeminiSwitch?.status();
    const view = sw?.visible && !sw?.docked ? "gemini" : "antigravity";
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
  function visibility() {
    if (destroyed) return;
    try {
      globalThis.__agpaAppSettings(
        JSON.stringify({
          requestId: crypto.randomUUID(),
          action: "visibilityChanged",
          value: document.hidden,
        }),
      );
    } catch {}
  }
  const focus = () => reportView(true);
  const observer = new MutationObserver((records) => {
    if (
      globalThis.__AGPAAffectsRegion?.(
        records,
        "[role=dialog],[data-testid^=settings-nav-item-],[data-agpa-plugin-page],[data-agpa-gemini],[data-agpa-open-gemini]",
      ) !== false
    )
      schedule();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["open", "data-agpa-docked"],
  });
  window.addEventListener("focus", focus);
  window.addEventListener("visibilitychange", visibility, true);
  window.addEventListener("agpa:settings-page", schedule);
  let lastReportedLanguage = null;
  function reportLanguage(force = false) {
    if (destroyed) return;
    const resolved = i18n.language;
    if (!resolved || (!force && resolved === lastReportedLanguage)) return;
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
    reportLanguage,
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
      window.removeEventListener("visibilitychange", visibility, true);
      window.removeEventListener("agpa:settings-page", schedule);
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error("Application appearance service stopped."));
      }
      pending.clear();
      section?.remove();
      languageSection?.remove();
      batteryPowerRow?.remove();
      batteryPowerFallbackSection?.remove();
      contextOverrideRow?.remove();
      homeUsageRow?.remove();
      homeUsageFallbackSection?.remove();
      startupSection?.remove();
      geminiSection?.remove();
      extensionsSection?.remove();
      petPageSubtitle?.remove();
      petStatusSection?.remove();
      petAppearanceSection?.remove();
      petTipsSection?.remove();
      compatibilitySection?.remove();
      shortcutSection?.remove();
      styles.remove();
      delete globalThis.__AGAppSettings;
    },
  };
  schedule();
})();
