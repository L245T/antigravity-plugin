/* Unified model/effort controls embedded inside the native model selector panel. */
(() => {
  "use strict";
  const VERSION = "1.6.28";
  let powerSaveEnabled = globalThis.__AGPA_BATTERY_POWER_SAVE__ !== false;
  let powerOnBattery = globalThis.__AGPA_POWER_STATE__?.onBattery === true;
  const isBatteryPowerSave = () => powerSaveEnabled && powerOnBattery;
  if (globalThis.__AGModelControls?.version === VERSION) {
    globalThis.__AGModelControls.setPowerSaveEnabled?.(powerSaveEnabled);
    globalThis.__AGModelControls.setPowerState?.(
      globalThis.__AGPA_POWER_STATE__,
    );
    return;
  }
  globalThis.__AGModelControls?.destroy();
  const rules = globalThis.__AGPA_MODEL_CONTROLS__;
  const teamworkIcon = globalThis.__AGPA_TEAMWORK_ICON__;
  delete globalThis.__AGPA_TEAMWORK_ICON__;
  const swarm = globalThis.__AGPA_SWARM_FACTORY__();
  delete globalThis.__AGPA_MODEL_CONTROLS__;
  delete globalThis.__AGPA_SWARM_FACTORY__;
  const i18n = globalThis.__AGPAI18n;
  const unsupported = new Set(),
    swarmControls = new Map(),
    masterLevels = new Set(),
    optionsCache = new Map(),
    roleOptionsCache = new Map();
  const SETTINGS_STORAGE_KEY = "agpa.orchestrator.settings.v1";
  const selectedModel = (trigger) => rules.selectionFor(trigger, masterLevels);
  const isOrchestratorSelection = (selection) =>
    Boolean(
      selection &&
      (selection.masterSummary ||
        /^\s*Orchestrator\b/i.test(selection.base || "")),
    );
  let bridgeSession = null,
    panelSession = null,
    settingsBridgeSession = null,
    settingsProbed = false,
    settingsAutoProbeAttempted = false,
    settingsProbeTimer = 0,
    settingsLastFail = 0,
    lastKeyTime = 0,
    stopped = false,
    scheduled = false,
    bypass = false,
    modeBusy = null,
    suppressTriggerClick = null,
    suppressTriggerTimer = 0;

  function loadOrchestratorSettings() {
    const empty = {
      orchestrator: { model: "", effortLabel: "", models: [] },
      executor: { model: "", effortLabel: "", models: [] },
    };
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      for (const role of ["orchestrator", "executor"]) {
        const entry = parsed?.[role];
        if (!entry || typeof entry !== "object") continue;
        if (typeof entry.model === "string") empty[role].model = entry.model;
        if (typeof entry.effortLabel === "string")
          empty[role].effortLabel = entry.effortLabel;
        if (Array.isArray(entry.models)) {
          empty[role].models = entry.models
            .filter(
              (m) =>
                m &&
                typeof m.base === "string" &&
                m.base &&
                Array.isArray(m.options),
            )
            .map((m) => ({
              base: m.base,
              options: m.options
                .filter(
                  (o) =>
                    o &&
                    typeof o.value === "string" &&
                    typeof o.label === "string",
                )
                .map(({ value, label }) => ({ value, label })),
            }));
          for (const m of empty[role].models) {
            if (m.options.length) {
              roleOptionsCache.set(m.base, m.options);
              if (
                role === "orchestrator" &&
                !optionsCache.has("orch:" + m.base)
              )
                optionsCache.set("orch:" + m.base, m.options);
            }
          }
        }
      }
    } catch {
      /* Corrupt or restricted storage simply falls back to live probing. */
    }
    return empty;
  }
  const orchestratorSettings = loadOrchestratorSettings();
  if (
    orchestratorSettings.orchestrator.model &&
    orchestratorSettings.executor.model &&
    orchestratorSettings.orchestrator.models.some((m) => m.options?.length) &&
    orchestratorSettings.executor.models.some((m) => m.options?.length)
  ) {
    settingsProbed = true;
  }
  function saveOrchestratorSettings() {
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(orchestratorSettings),
      );
    } catch {
      /* Storage quota/privacy mode is non-fatal. */
    }
  }
  function upsertRoleModel(role, base, options = null) {
    if (!base) return;
    const bucket = orchestratorSettings[role];
    if (!bucket) return;
    const clean =
      Array.isArray(options) && options.length
        ? options.map(({ value, label }) => ({ value, label }))
        : null;
    if (clean) {
      roleOptionsCache.set(base, clean);
      if (role === "orchestrator") optionsCache.set("orch:" + base, clean);
    }
    const existing = bucket.models.find((m) => m.base === base);
    if (existing) {
      if (clean) existing.options = clean;
    } else {
      bucket.models.push({
        base,
        options: clean || roleOptionsCache.get(base) || [],
      });
    }
  }
  function roleOptionsFor(role, base) {
    if (!base) return [];
    const bucket = orchestratorSettings[role];
    const entry = bucket?.models.find((m) => m.base === base);
    if (entry?.options?.length) return entry.options;
    const cached =
      (role === "orchestrator" && optionsCache.get("orch:" + base)) ||
      roleOptionsCache.get(base) ||
      optionsCache.get(base);
    return cached?.length ? cached : [];
  }
  const attributes = [
    "data-agpa-composer-footer",
    "data-agpa-footer-flat",
    "data-agpa-footer-model",
    "data-agpa-footer-subagent",
    "data-agpa-model-compact-mode",
    "data-agpa-footer-permission",
    "data-agpa-perm-expanded",
    "data-agpa-perm-compact",
    "data-agpa-footer-tail",
    "data-agpa-footer-tail-start",
    "data-agpa-footer-busy",
    "data-agpa-footer-two-row",
    "data-agpa-speed-compact",
    "data-agpa-effort-suffix",
    "data-agpa-effort-preview-hide",
    "data-agpa-effort-tone",
    "data-agpa-high-effort",
    "data-agpa-extra-effort",
    "data-agpa-native-effort-menu",
    "data-agpa-native-model-row",
    "data-agpa-keep-effort-chevron",
  ];
  const mark = (node, attribute) => {
    if (!node.hasAttribute(attribute)) node.setAttribute(attribute, "");
  };
  const t = (key, values) => i18n.t(key, values);
  function element(tag, attrs = {}, text) {
    const node = document.createElement(tag);
    node.setAttribute("data-agpa-effort-ui", "");
    for (const [key, value] of Object.entries(attrs))
      node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const saved = (base) =>
    globalThis.__AGModelUI?.status().preferences.models[base]?.effort;
  async function remember(base, value) {
    if (saved(base) !== value)
      await globalThis.__AGModelUI?.setEffort(base, value);
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
  async function until(read, guard, ms = 3000) {
    const deadline = Date.now() + ms;
    while (!stopped && guard() && Date.now() < deadline) {
      const result = read();
      if (result) return result;
      await tick();
    }
    throw Error("Native model menu unavailable");
  }
  const HIGH_EFFORT_RE = /^(?:high|高|高い|높음|élevé|eleve|hoch|alto|alta)$/i;
  const EXTRA_EFFORT_RE =
    /^(?:extra(?:\s*high)?|xhigh|max|maximum|超高|极高|極高|最高|特高|매우\s*높음|최고|très\s*élevé|tres\s*eleve|sehr\s*hoch|muy\s*alto|molto\s*alto)$/i;
  const isHighEffort = (option) =>
    option?.value === "high" ||
    HIGH_EFFORT_RE.test(String(option?.label ?? option ?? "").trim());
  const isExtraEffort = (option) =>
    option?.value === "xhigh" ||
    option?.value === "extra" ||
    EXTRA_EFFORT_RE.test(String(option?.label ?? option ?? "").trim());
  const effortTone = (option) =>
    isExtraEffort(option) ? "extra" : isHighEffort(option) ? "high" : "neutral";
  const stopDisplayLabel = (label, total) =>
    total >= 4 && /^extra high$/i.test(label) ? "Extra" : label;
  const cacheKeyFor = (origin) =>
    origin?.master ? "orch:" + origin.master : origin?.base || "";

  function rubberBand(over, dimension = 56, coeff = 0.55) {
    const abs = Math.abs(over);
    return (
      Math.sign(over) * ((dimension * abs * coeff) / (dimension + coeff * abs))
    );
  }
  function stepSpring(val, vel, target, response, dampingRatio, dt) {
    const omega = (2 * Math.PI) / response;
    const stiffness = omega * omega;
    const damping = 2 * dampingRatio * omega;
    const h = dt / 4;
    for (let step = 0; step < 4; step++) {
      const acc = -stiffness * (val - target) - damping * vel;
      vel += acc * h;
      val += vel * h;
    }
    return [val, vel];
  }
  function sameSelection(selection, origin) {
    return (
      selection?.base === origin.base &&
      (origin.masterSummary
        ? selection.masterSummary === origin.masterSummary
        : selection.effortLabel === origin.effortLabel)
    );
  }

  function clearPreview(trigger) {
    if (!trigger) return;
    trigger.querySelector("[data-agpa-effort-preview]")?.remove();
    trigger
      .querySelector("[data-agpa-effort-preview-hide]")
      ?.removeAttribute("data-agpa-effort-preview-hide");
  }

  function paintTriggerEffort(trigger, selection) {
    if (!trigger) return;
    const hasEffort =
      selection &&
      (selection.effortLabel || selection.masterSummary) &&
      !unsupported.has(selection.base);
    if (!hasEffort) {
      clearPreview(trigger);
      trigger.querySelector("[data-agpa-master-label]")?.remove();
      trigger.querySelector("[data-agpa-effort-inline]")?.remove();
      trigger
        .querySelector("[data-agpa-effort-suffix]")
        ?.removeAttribute("data-agpa-effort-suffix");
      trigger
        .querySelector("[data-agpa-effort-tone]")
        ?.removeAttribute("data-agpa-effort-tone");
      trigger.removeAttribute("data-agpa-high-effort");
      trigger.removeAttribute("data-agpa-extra-effort");
      return;
    }
    const displayLabel = selection.effortLabel || "";
    const tone = effortTone(displayLabel);
    trigger.toggleAttribute("data-agpa-high-effort", tone === "high");
    trigger.toggleAttribute("data-agpa-extra-effort", tone === "extra");

    if (selection.master && selection.suffix) {
      clearPreview(trigger);
      mark(selection.suffix, "data-agpa-effort-suffix");
      let masterLabel = trigger.querySelector("[data-agpa-master-label]");
      if (!masterLabel) {
        masterLabel = element("span", {
          "data-agpa-master-label": "",
          "aria-hidden": "true",
        });
      }
      if (masterLabel.textContent !== " " + selection.master)
        masterLabel.textContent = " " + selection.master;
      if (masterLabel.previousElementSibling !== selection.suffix)
        selection.suffix.after(masterLabel);
      let inlineEffort = trigger.querySelector("[data-agpa-effort-inline]");
      if (!inlineEffort) {
        inlineEffort = element("span", {
          "data-agpa-effort-inline": "",
          "aria-hidden": "true",
        });
      }
      if (inlineEffort.textContent !== " " + displayLabel)
        inlineEffort.textContent = " " + displayLabel;
      inlineEffort.setAttribute("data-agpa-effort-tone", tone);
      if (inlineEffort.previousElementSibling !== masterLabel)
        masterLabel.after(inlineEffort);
      return;
    }

    trigger.querySelector("[data-agpa-master-label]")?.remove();
    trigger.querySelector("[data-agpa-effort-inline]")?.remove();
    selection.suffix?.removeAttribute("data-agpa-effort-suffix");

    if (selection.suffix) {
      clearPreview(trigger);
      selection.suffix.setAttribute("data-agpa-effort-tone", tone);
    }
  }

  function clickBypass(node) {
    if (!node?.isConnected) return;
    bypass = true;
    try {
      node.click();
    } finally {
      bypass = false;
    }
  }

  function findSubmenu(row) {
    if (!row?.id) return null;
    return (
      [...document.querySelectorAll("[role=menu]")].find(
        (menu) =>
          menu.getAttribute("aria-labelledby") === row.id &&
          !menu.hasAttribute("data-closed"),
      ) || null
    );
  }

  async function openSubmenu(row, guard, timeoutMs = 2500) {
    if (
      !row?.isConnected ||
      row.matches("[aria-disabled=true],[data-disabled]")
    )
      throw Error("Native menu row unavailable");
    const existing = findSubmenu(row);
    if (existing) return existing;
    row.focus({ preventScroll: true });
    for (const type of ["keydown", "keyup"])
      row.dispatchEvent(
        new KeyboardEvent(type, {
          key: "ArrowRight",
          code: "ArrowRight",
          keyCode: 39,
          bubbles: true,
        }),
      );
    return until(
      () => findSubmenu(row),
      () => guard() && row.isConnected,
      timeoutMs,
    );
  }

  async function closeProbedMenu(menu, guard) {
    if (!menu?.isConnected || menu.hasAttribute("data-closed")) return;
    const focusTarget =
      menu.querySelector("[role=menuitem],[role=menuitemradio]") || menu;
    focusTarget.focus?.({ preventScroll: true });
    for (const type of ["keydown", "keyup"]) {
      focusTarget.dispatchEvent(
        new KeyboardEvent(type, {
          key: "ArrowLeft",
          code: "ArrowLeft",
          keyCode: 37,
          bubbles: true,
        }),
      );
    }
    await until(
      () => !menu.isConnected || menu.hasAttribute("data-closed"),
      guard,
      200,
    ).catch(() => {});
  }

  function normalizeEffortLabel(label) {
    const clean = (label || "").trim();
    if (clean === "中") return "Medium";
    return clean;
  }

  function parseRolePickerText(raw) {
    const clean = (raw || "")
      .replace(/[⌄▾›>]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return null;
    const levels = [
      ...new Set([
        ...masterLevels,
        "Extra High",
        "Medium",
        "Minimal",
        "Extra",
        "High",
        "Low",
        "超高",
        "极高",
        "極高",
        "最高",
        "高",
        "中",
        "低",
        "极简",
        "極簡",
      ]),
    ].sort((a, b) => b.length - a.length);
    const matched = levels.find((level) => clean.endsWith(" " + level));
    if (!matched) return { model: clean, effortLabel: "" };
    const model = clean.slice(0, -(matched.length + 1)).trim();
    return model ? { model, effortLabel: normalizeEffortLabel(matched) } : null;
  }

  function findSettingsRolePickers(dialog) {
    if (!dialog?.isConnected) return { orchestrator: null, executor: null };
    const orchLocalized = t("Orchestrator model");
    const execLocalized = t("Executor model");
    const isOrchLabel = (text) =>
      /^orchestrator\s*(model|模型)$/i.test(text) ||
      (orchLocalized && text === orchLocalized);
    const isExecLabel = (text) =>
      /^executor\s*(model|模型)$/i.test(text) ||
      (execLocalized && text === execLocalized);
    const otherMatches = (text, kind) =>
      kind === "exec"
        ? /executor\s*(model|模型)/i.test(text) ||
          (execLocalized && text.includes(execLocalized))
        : /orchestrator\s*(model|模型)/i.test(text) ||
          (orchLocalized && text.includes(orchLocalized));
    const pickButtonInRow = (labelNode, otherKind) => {
      let row = labelNode.parentElement;
      for (let depth = 0; row && row !== dialog && depth < 6; depth++) {
        const text = (row.textContent || "").trim();
        if (otherMatches(text, otherKind)) break;
        const buttons = [
          ...row.querySelectorAll(
            "button:not([role=switch]):not([data-agpa-model-ui]):not([data-agpa-effort-ui]),[role=button]:not([role=switch]):not([data-agpa-model-ui]):not([data-agpa-effort-ui])",
          ),
        ];
        const preferred =
          buttons.find(
            (b) =>
              b.getAttribute("aria-haspopup") === "menu" ||
              b.getAttribute("aria-haspopup") === "listbox",
          ) || buttons.find((b) => (b.textContent || "").trim().length > 0);
        if (preferred) return preferred;
        row = row.parentElement;
      }
      return null;
    };
    let orchestrator = null,
      executor = null;
    for (const node of dialog.querySelectorAll(
      "h3,h4,strong,label,p,span,div",
    )) {
      if (node.childElementCount > 1) continue;
      const text = (node.textContent || "").trim();
      if (!orchestrator && isOrchLabel(text)) {
        orchestrator = pickButtonInRow(node, "exec");
      } else if (!executor && isExecLabel(text)) {
        executor = pickButtonInRow(node, "orch");
      }
      if (orchestrator && executor) break;
    }
    return { orchestrator, executor };
  }

  function syncFromVisibleSettings() {
    if (settingsBridgeSession) return false;
    const dialog = document.querySelector("[role=dialog]");
    if (!dialog?.isConnected) return false;
    const { orchestrator, executor } = findSettingsRolePickers(dialog);
    let updated = false;
    for (const [role, picker] of [
      ["orchestrator", orchestrator],
      ["executor", executor],
    ]) {
      if (!picker) continue;
      const parsed = parseRolePickerText(picker.textContent);
      if (!parsed?.model) continue;
      const bucket = orchestratorSettings[role];
      if (
        bucket.model !== parsed.model ||
        (parsed.effortLabel && bucket.effortLabel !== parsed.effortLabel)
      ) {
        bucket.model = parsed.model;
        if (parsed.effortLabel) bucket.effortLabel = parsed.effortLabel;
        upsertRoleModel(role, parsed.model);
        updated = true;
      }
    }
    if (updated) saveOrchestratorSettings();
    return updated;
  }

  async function closeSettingsDialog(dialog, guard) {
    if (!dialog?.isConnected) return;
    const dialogRect = dialog.getBoundingClientRect?.();
    const closeBtn =
      dialog.querySelector(
        [
          'button[aria-label="Close"]',
          'button[aria-label="关闭"]',
          'button[aria-label="關閉"]',
          'button[aria-label="閉じる"]',
          'button[aria-label="Fermer"]',
          'button[aria-label="Schließen"]',
          'button[aria-label="Cerrar"]',
          'button[aria-label="Chiudi"]',
          'button[aria-label="닫기"]',
          "button[data-dialog-close]",
          '[data-testid="settings-close-button"]',
        ].join(","),
      ) ||
      [...dialog.querySelectorAll("button")].find((btn) => {
        const txt = (btn.textContent || "").trim();
        if (txt === "×" || txt === "✕" || txt === "close") {
          return true;
        }
        if (txt.length > 0 || !btn.querySelector("svg")) return false;
        const r = btn.getBoundingClientRect?.();
        if (!r || !dialogRect || dialogRect.width <= 0) return false;
        return (
          r.width > 0 &&
          r.width <= 44 &&
          r.height > 0 &&
          r.height <= 44 &&
          r.top <= dialogRect.top + 80 &&
          r.right >= dialogRect.right - 80
        );
      });
    if (closeBtn) {
      clickBypass(closeBtn);
    } else {
      const target = dialog.querySelector("button") || dialog;
      for (const node of [target, document]) {
        for (const type of ["keydown", "keyup"]) {
          node.dispatchEvent(
            new KeyboardEvent(type, {
              key: "Escape",
              code: "Escape",
              keyCode: 27,
              bubbles: true,
            }),
          );
        }
      }
    }
    await until(
      () =>
        !document.querySelector("[role=dialog]") &&
        !document.querySelector(
          "[data-base-ui-backdrop],[data-backdrop],[data-radix-dialog-overlay]",
        ),
      guard,
      500,
    ).catch(() => {});
  }

  function abortSettingsBridge() {
    const active = settingsBridgeSession;
    settingsBridgeSession = null;
    document.documentElement.removeAttribute("data-agpa-settings-bridge");
    if (!active) return;
    const dialog = document.querySelector("[role=dialog]");
    if (dialog?.isConnected && active.openedDialog) {
      closeSettingsDialog(dialog, () => true).catch(() => {});
    }
  }

  async function withSettingsModelsPage(fn) {
    if (settingsBridgeSession || stopped) return false;
    const settingsBtn = document.querySelector("[data-testid=settings-button]");
    if (!settingsBtn?.isConnected) return false;
    if (document.querySelector("[role=dialog]")) return false;
    const session = { openedDialog: false, dialog: null, userAborted: false };
    settingsBridgeSession = session;
    const guard = () =>
      settingsBridgeSession === session && !stopped && !session.userAborted;
    const onUserInterrupt = (ev) => {
      if (ev && ev.isTrusted) session.userAborted = true;
    };
    window.addEventListener("keydown", onUserInterrupt, true);
    window.addEventListener("pointerdown", onUserInterrupt, true);
    const prevActive = document.activeElement;
    document.documentElement.setAttribute("data-agpa-settings-bridge", "");
    try {
      if (document.querySelector("[data-testid=model-selector-panel]")) {
        await until(
          () => !document.querySelector("[data-testid=model-selector-panel]"),
          guard,
          500,
        ).catch(() => {});
      }
      if (!guard()) return false;
      clickBypass(settingsBtn);
      session.openedDialog = true;
      let dialog = await until(
        () => document.querySelector("[role=dialog]"),
        guard,
        400,
      ).catch(() => null);
      if (!dialog && guard() && settingsBtn.isConnected) {
        clickBypass(settingsBtn);
        dialog = await until(
          () => document.querySelector("[role=dialog]"),
          guard,
          2000,
        );
      }
      if (!dialog) return false;
      session.dialog = dialog;
      dialog.setAttribute("data-agpa-probe-dialog", "");
      const modelsNav = await until(
        () => dialog.querySelector("[data-testid=settings-nav-item-Models]"),
        () => guard() && dialog.isConnected,
        2000,
      );
      clickBypass(modelsNav);
      const pickers = await until(
        () => {
          const found = findSettingsRolePickers(dialog);
          return found.orchestrator || found.executor ? found : null;
        },
        () => guard() && dialog.isConnected,
        4000,
      );
      const result = await fn(dialog, pickers, guard);
      return result;
    } catch {
      return false;
    } finally {
      window.removeEventListener("keydown", onUserInterrupt, true);
      window.removeEventListener("pointerdown", onUserInterrupt, true);
      if (settingsBridgeSession === session) {
        // Only close the exact settings dialog we opened; never touch unrelated host approval dialogs.
        const ownedDialog = session.dialog;
        if (ownedDialog?.isConnected) {
          ownedDialog.removeAttribute("data-agpa-probe-dialog");
          await closeSettingsDialog(ownedDialog, () => true);
        }
        await new Promise((resolve) => requestAnimationFrame(resolve));
        settingsBridgeSession = null;
        document.documentElement.removeAttribute("data-agpa-settings-bridge");
        if (
          !session.userAborted &&
          prevActive?.isConnected &&
          prevActive !== document.body
        ) {
          prevActive.focus?.({ preventScroll: true });
        }
      }
      schedule();
    }
  }

  async function findRolePickerMenu(picker, guard, timeoutMs = 2000) {
    return until(
      () => {
        const menus = [...document.querySelectorAll("[role=menu]")].filter(
          (m) => !m.hasAttribute("data-closed"),
        );
        return (
          (picker.id &&
            menus.find(
              (m) => m.getAttribute("aria-labelledby") === picker.id,
            )) ||
          menus.find(
            (m) =>
              m.querySelector("[data-testid=orchestrator-picker-row]") &&
              !m.querySelector("[data-testid=model-selector-panel]"),
          ) ||
          menus.find(
            (m) =>
              !m.querySelector("[data-testid=model-selector-panel]") &&
              m.querySelector("[role=menuitem][aria-haspopup=menu]"),
          ) ||
          null
        );
      },
      () => guard() && picker.isConnected,
      timeoutMs,
    );
  }

  async function openPickerButton(picker, guard) {
    clickBypass(picker);
    let menu = await findRolePickerMenu(picker, guard, 160).catch(() => null);
    if (menu || !guard() || !picker.isConnected) return menu;
    bypass = true;
    try {
      for (const type of ["pointerdown", "pointerup"]) {
        picker.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerType: "mouse",
          }),
        );
      }
    } finally {
      bypass = false;
    }
    return findRolePickerMenu(picker, guard, 2000).catch(() => null);
  }

  function readRolePickerRows(menu) {
    const tagged = [
      ...menu.querySelectorAll(
        "[data-testid=orchestrator-picker-row][data-model-base]",
      ),
    ];
    if (tagged.length) {
      return tagged.map((row) => ({ row, base: row.dataset.modelBase }));
    }
    const items = [...menu.querySelectorAll("[role=menuitem]")].filter(
      (row) => row.closest("[role=menu]") === menu,
    );
    const parsed = [];
    for (const row of items) {
      const base =
        row.dataset.modelBase || parseRolePickerText(row.textContent)?.model;
      if (base) parsed.push({ row, base });
    }
    return parsed;
  }

  function readRoleEffortOptions(sub) {
    const primary = rules.optionsFor(sub, "orchestrator-picker-effort");
    if (primary.length) return primary;
    const secondary = rules.optionsFor(sub, "model-selector-effort-option");
    if (secondary.length) return secondary;
    const known = new Set([
      "Minimal",
      "Low",
      "Medium",
      "High",
      "Extra High",
      "Extra",
      ...masterLevels,
    ]);
    const fallback = [];
    const seen = new Set();
    for (const row of sub.querySelectorAll(
      "[role=menuitemradio],[role=menuitem]",
    )) {
      if (row.closest("[role=menu]") !== sub) continue;
      if (
        row.getAttribute("aria-disabled") === "true" ||
        row.hasAttribute("data-disabled")
      )
        continue;
      const label = normalizeEffortLabel(row.textContent);
      if (!label || !known.has(label) || seen.has(label)) continue;
      seen.add(label);
      fallback.push({
        value: label.toLowerCase().replace(/\s+/g, "_"),
        label,
        row,
        selected: row.getAttribute("aria-checked") === "true",
      });
    }
    return fallback.length > 1 ? fallback : [];
  }

  async function closeRolePickerMenu(picker, menu, guard) {
    if (!menu?.isConnected || menu.hasAttribute("data-closed")) return;
    if (
      picker?.isConnected &&
      picker.getAttribute("aria-expanded") === "true"
    ) {
      clickBypass(picker);
    } else {
      await closeProbedMenu(menu, guard);
    }
    await until(
      () => !menu.isConnected || menu.hasAttribute("data-closed"),
      guard,
      200,
    ).catch(() => {});
  }

  let settingsProbeFailures = 0;
  const MAX_SETTINGS_PROBE_FAILURES = 3;
  async function probeOrchestratorSettings() {
    if (
      stopped ||
      settingsProbed ||
      settingsProbeFailures >= MAX_SETTINGS_PROBE_FAILURES ||
      settingsBridgeSession ||
      bridgeSession ||
      panelSession?.panel?.isConnected ||
      document.querySelector("[data-testid=model-selector-panel]") ||
      document.querySelector("[role=dialog]")
    )
      return false;
    if (Date.now() - lastKeyTime < 1500) {
      scheduleSettingsProbe(1500);
      return false;
    }
    if (Date.now() - settingsLastFail < 10000) return false;
    const ok = await withSettingsModelsPage(async (_dialog, pickers, guard) => {
      for (const [role, picker] of [
        ["orchestrator", pickers.orchestrator],
        ["executor", pickers.executor],
      ]) {
        if (!picker || !guard()) continue;
        const parsed = parseRolePickerText(picker.textContent);
        if (parsed?.model) {
          orchestratorSettings[role].model = parsed.model;
          if (parsed.effortLabel)
            orchestratorSettings[role].effortLabel = parsed.effortLabel;
        }
        const menu = await openPickerButton(picker, guard);
        if (!menu || !guard()) {
          if (parsed?.model) upsertRoleModel(role, parsed.model);
          continue;
        }
        const rows = readRolePickerRows(menu);
        const discovered = [];
        for (const { row, base } of rows) {
          if (!base || !guard()) continue;
          let opts = roleOptionsCache.get(base);
          if (!opts?.length) {
            const sub = await openSubmenu(row, guard, 1500).catch(() => null);
            if (sub && guard()) {
              const read = await until(
                () => {
                  const ready = readRoleEffortOptions(sub);
                  return ready.length ? ready : null;
                },
                () => guard() && sub.isConnected,
                1500,
              ).catch(() => null);
              if (read?.length) {
                opts = read.map(({ value, label }) => ({
                  value,
                  label: normalizeEffortLabel(label),
                }));
                opts.forEach(({ label }) => masterLevels.add(label));
                roleOptionsCache.set(base, opts);
                if (role === "orchestrator")
                  optionsCache.set("orch:" + base, opts);
              }
              await closeProbedMenu(sub, guard);
            }
          }
          discovered.push({
            base,
            options: opts?.length ? opts : [],
          });
        }
        if (discovered.length) {
          orchestratorSettings[role].models = discovered;
        } else if (parsed?.model) {
          upsertRoleModel(role, parsed.model);
        }
        await closeRolePickerMenu(picker, menu, guard);
      }
      saveOrchestratorSettings();
      return Boolean(
        orchestratorSettings.orchestrator.model ||
        orchestratorSettings.executor.model,
      );
    });
    if (ok) {
      settingsProbed = true;
      settingsProbeFailures = 0;
    } else {
      settingsProbeFailures++;
      settingsLastFail = Date.now();
    }
    return ok;
  }

  function scheduleSettingsProbe(delayMs = 180) {
    if (
      stopped ||
      settingsProbed ||
      settingsProbeFailures >= MAX_SETTINGS_PROBE_FAILURES ||
      settingsBridgeSession ||
      settingsProbeTimer ||
      !document.querySelector("[data-testid=settings-button]")
    )
      return;
    settingsProbeTimer = setTimeout(() => {
      settingsProbeTimer = 0;
      probeOrchestratorSettings().catch(() => {});
    }, delayMs);
  }

  async function commitSettingsOrchestrator({ orchestrator, executor }) {
    if (!orchestrator && !executor) return false;
    if (!document.querySelector("[data-testid=settings-button]")) return false;
    return withSettingsModelsPage(async (_dialog, pickers, guard) => {
      let allOk = true;
      for (const [role, target, picker] of [
        ["orchestrator", orchestrator, pickers.orchestrator],
        ["executor", executor, pickers.executor],
      ]) {
        if (!target?.model || !picker || !guard()) continue;
        const currentParsed = parseRolePickerText(picker.textContent);
        if (
          currentParsed?.model === target.model &&
          (!target.effortLabel ||
            currentParsed.effortLabel === target.effortLabel)
        ) {
          orchestratorSettings[role].model = target.model;
          if (target.effortLabel)
            orchestratorSettings[role].effortLabel = target.effortLabel;
          continue;
        }
        const menu = await openPickerButton(picker, guard);
        if (!menu || !guard()) {
          allOk = false;
          continue;
        }
        const matchedRow = readRolePickerRows(menu).find(
          (entry) => entry.base === target.model,
        );
        const row = matchedRow?.row || null;
        if (!row) {
          await closeRolePickerMenu(picker, menu, guard);
          allOk = false;
          continue;
        }
        let clicked = false;
        if (target.effortLabel) {
          const sub = await openSubmenu(row, guard, 2000).catch(() => null);
          if (sub && guard()) {
            const options = await until(
              () => {
                const ready = readRoleEffortOptions(sub);
                return ready.length ? ready : null;
              },
              () => guard() && sub.isConnected,
              2000,
            ).catch(() => null);
            const option = options?.find(
              (item) => normalizeEffortLabel(item.label) === target.effortLabel,
            );
            if (option?.row?.isConnected) {
              clickBypass(option.row);
              clicked = true;
            } else {
              await closeProbedMenu(sub, guard);
            }
          }
        }
        if (!clicked && row.isConnected) {
          clickBypass(row);
          clicked = true;
        }
        if (clicked) {
          await until(
            () => {
              const next = parseRolePickerText(picker.textContent);
              return (
                next?.model === target.model &&
                (!target.effortLabel || next.effortLabel === target.effortLabel)
              );
            },
            guard,
            2000,
          ).catch(() => {});
          await until(
            () => !menu.isConnected || menu.hasAttribute("data-closed"),
            guard,
            300,
          ).catch(() => {});
          if (menu.isConnected && !menu.hasAttribute("data-closed")) {
            await closeRolePickerMenu(picker, menu, guard);
          }
          orchestratorSettings[role].model = target.model;
          if (target.effortLabel)
            orchestratorSettings[role].effortLabel = target.effortLabel;
          upsertRoleModel(role, target.model);
        } else {
          await closeRolePickerMenu(picker, menu, guard);
          allOk = false;
        }
      }
      saveOrchestratorSettings();
      return allOk;
    });
  }

  async function openMasterEffort(origin, group, guard, targetMaster = null) {
    const masterMenu = await openSubmenu(group, guard, 3000);
    const candidates = await until(
      () => {
        const rows = [
          ...masterMenu.querySelectorAll(
            "[data-testid=orchestrator-picker-row][data-model-base]",
          ),
        ];
        if (!rows.length) return;
        for (const r of rows)
          upsertRoleModel("orchestrator", r.dataset.modelBase);
        if (targetMaster) {
          return rows.filter((row) => row.dataset.modelBase === targetMaster);
        }
        return rows.filter((row) =>
          origin.masterSummary.startsWith(row.dataset.modelBase + " "),
        );
      },
      () => guard() && masterMenu.isConnected,
      3000,
    );
    const exact = candidates.find(
      (row) => row.dataset.modelBase === (targetMaster || origin.master),
    );
    const row = exact || (candidates.length === 1 ? candidates[0] : null);
    if (!row) return null;
    const menu = await openSubmenu(row, guard, 3000);
    const master = row.dataset.modelBase;
    const activeLevel = targetMaster
      ? ""
      : origin.masterSummary.slice(master.length + 1);
    const options = await until(
      () => {
        const ready = rules.optionsFor(menu, "orchestrator-picker-effort");
        if (!ready.length) return null;
        if (targetMaster) return ready;
        return ready.some(
          (option) => normalizeEffortLabel(option.label) === activeLevel,
        )
          ? ready
          : null;
      },
      () => guard() && menu.isConnected,
      3000,
    );
    const normalized = options.map((opt) => ({
      ...opt,
      label: normalizeEffortLabel(opt.label),
    }));
    normalized.forEach(({ label }) => masterLevels.add(label));
    upsertRoleModel("orchestrator", master, normalized);
    return { masterMenu, menu, master, activeLevel, options: normalized };
  }

  function orchestratorSettingsEffort(masterRow) {
    const masterBase = masterRow?.dataset?.modelBase;
    if (!masterBase) return null;
    const menu = masterRow.closest("[role=menu]");
    const ownerId = menu?.getAttribute("aria-labelledby");
    const orchRow =
      (ownerId && document.getElementById(ownerId)) ||
      document.querySelector("[data-testid=model-selector-orchestrator]");
    if (!orchRow) return null;
    const levels = [
      ...new Set([
        ...masterLevels,
        "Extra High",
        "Medium",
        "Minimal",
        "Extra",
        "High",
        "Low",
      ]),
    ].sort((a, b) => b.length - a.length);
    const candidates = [
      ...[...orchRow.querySelectorAll("span,div")].filter(
        (node) =>
          !node.closest(
            "[data-agpa-model-ui],[data-agpa-effort-ui],[data-tooltip-id]",
          ),
      ),
      orchRow,
    ];
    for (const node of candidates) {
      const text = (node.textContent || "").trim().replace(/\s+/g, " ");
      const idx = text.indexOf(masterBase + " ");
      if (idx < 0) continue;
      const rest = text.slice(idx + masterBase.length + 1);
      const matched = levels.find(
        (level) =>
          rest === level ||
          rest.startsWith(level + " ") ||
          rest.startsWith(level + "·"),
      );
      if (matched) return { master: masterBase, label: matched };
    }
    return null;
  }

  function closeBridge({ native = true, focus = false } = {}) {
    const current = bridgeSession;
    bridgeSession = null;
    document.documentElement.removeAttribute("data-agpa-effort-bridge");
    if (!current) return;
    if (
      native &&
      current.trigger?.isConnected &&
      current.trigger.getAttribute("aria-expanded") === "true" &&
      document.querySelector("[data-testid=model-selector-panel]")
    )
      clickBypass(current.trigger);
    if (focus)
      queueMicrotask(
        () => current.trigger?.isConnected && current.trigger.focus(),
      );
  }

  async function commitMasterSelection(trigger, masterRow, masterBase, label) {
    closeBridge({ native: false });
    if (!trigger?.isConnected || !masterRow?.isConnected) return false;
    const current = { trigger, base: "Orchestrator", masterRow };
    bridgeSession = current;
    const guard = () => bridgeSession === current;
    let committed = false;
    document.documentElement.setAttribute("data-agpa-effort-bridge", "");
    try {
      const menu = await openSubmenu(masterRow, guard, 2500);
      const options = await until(
        () => {
          const ready = rules.optionsFor(menu, "orchestrator-picker-effort");
          return ready.length ? ready : null;
        },
        () => guard() && menu.isConnected,
        2500,
      );
      options.forEach(({ label: lvl }) =>
        masterLevels.add(normalizeEffortLabel(lvl)),
      );
      const option = options.find(
        (item) => normalizeEffortLabel(item.label) === label,
      );
      if (!option?.row?.isConnected) return false;
      option.row.click();
      await until(
        () => {
          const selected = selectedModel(trigger);
          return (
            selected?.base === "Orchestrator" &&
            (selected.masterSummary === masterBase + " " + label ||
              (selected.master === masterBase &&
                selected.effortLabel === label))
          );
        },
        guard,
        2500,
      );
      committed = true;
      await until(
        () =>
          !document.querySelector("[data-testid=model-selector-panel]") ||
          trigger.getAttribute("aria-expanded") !== "true",
        guard,
        150,
      ).catch(() => {});
      return true;
    } catch {
      return false;
    } finally {
      if (bridgeSession === current) {
        const keepOpenForFallback =
          !committed && Boolean(masterRow?.isConnected);
        closeBridge({ native: !keepOpenForFallback, focus: false });
      }
      schedule();
    }
  }

  async function commitViaBridge(
    trigger,
    base,
    origin,
    target,
    {
      preferred = false,
      focus = false,
      group = null,
      targetMaster = null,
    } = {},
  ) {
    closeBridge({ native: false });
    if (!trigger?.isConnected) return false;
    const current = { trigger, base, origin, preferred, group };
    bridgeSession = current;
    const guard = () => bridgeSession === current;
    let committed = false;
    document.documentElement.setAttribute("data-agpa-effort-bridge", "");
    try {
      if (
        trigger.getAttribute("aria-expanded") !== "true" ||
        !document.querySelector("[data-testid=model-selector-panel]")
      )
        clickBypass(trigger);
      const row = await until(
        () => {
          const panel = document.querySelector(
            "[data-testid=model-selector-panel]",
          );
          if (!preferred && origin.masterSummary)
            return panel?.querySelector(
              "[data-testid=model-selector-orchestrator]",
            );
          return [
            ...(panel?.querySelectorAll(
              "[data-testid=model-selector-effort-group]",
            ) || []),
          ]
            .find((node) => node.dataset.modelBase === base)
            ?.closest("[role=menuitem]");
        },
        guard,
        3000,
      );
      let options,
        master = null;
      if (!preferred && origin.masterSummary) {
        const native = await openMasterEffort(origin, row, guard, targetMaster);
        if (!native) return false;
        options = native.options;
        master = native.master;
      } else {
        const menu = await openSubmenu(row, guard, 3000);
        options = rules.optionsFor(menu);
      }
      if (!options.length) {
        if (!origin.masterSummary) unsupported.add(base);
        return false;
      }
      const option = options.find(
        (item) =>
          (target.value && item.value === target.value) ||
          (target.label &&
            normalizeEffortLabel(item.label) ===
              normalizeEffortLabel(target.label)),
      );
      if (!option?.row?.isConnected) return false;
      const before = selectedModel(trigger);
      if (!preferred && !sameSelection(before, origin)) return false;
      option.row.click();
      await until(
        () => {
          const selected = selectedModel(trigger);
          if (selected?.base !== base) return false;
          const expectedLabel = normalizeEffortLabel(option.label);
          return master
            ? selected.masterSummary === master + " " + expectedLabel ||
                (selected.master === master &&
                  selected.effortLabel === expectedLabel)
            : selected.effortLabel === expectedLabel;
        },
        guard,
        3000,
      );
      if (!master) await remember(base, option.value);
      committed = true;
      await until(
        () =>
          !document.querySelector("[data-testid=model-selector-panel]") ||
          trigger.getAttribute("aria-expanded") !== "true",
        guard,
        150,
      ).catch(() => {});
      return true;
    } catch {
      return false;
    } finally {
      if (bridgeSession === current) {
        const keepOpenForFallback =
          preferred && !committed && Boolean(group?.isConnected);
        closeBridge({ native: !keepOpenForFallback, focus });
      }
      schedule();
    }
  }

  function hasPendingChange(current) {
    if (!current) return false;
    if (current.isOrch) {
      const orchModelChanged =
        Boolean(current.orchPendingModel) &&
        current.orchPendingModel !==
          (current.orchInitialModel || current.master || current.origin.master);
      const orchEffortChanged =
        Boolean(current.orchPendingEffort) &&
        current.orchPendingEffort !==
          (current.orchInitialEffort || current.activeLevel);
      const execModelChanged =
        Boolean(current.execInitialModel && current.execPendingModel) &&
        current.execPendingModel !== current.execInitialModel;
      const execEffortChanged =
        Boolean(current.execInitialModel && current.execPendingEffort) &&
        current.execPendingEffort !== current.execInitialEffort;
      return (
        orchModelChanged ||
        orchEffortChanged ||
        execModelChanged ||
        execEffortChanged
      );
    }
    if (current.pendingIndex === null) return false;
    const option = current.options[current.pendingIndex];
    if (!option) return false;
    return option.label !== current.activeLevel;
  }

  function destroyPanelSession(current = panelSession) {
    if (!current) return;
    if (panelSession === current) panelSession = null;
    current.destroyed = true;
    current.cleanupSpring?.();
    current.cleanupSpring = null;
    document.documentElement.removeAttribute("data-agpa-effort-probe");
    clearPreview(current.trigger);
    current.section?.remove();
    current.section = null;
  }

  function commitPanelSession(
    current,
    { focusTrigger = false, nativeClosing = false } = {},
  ) {
    if (!current || current.committing) return false;
    if (!hasPendingChange(current)) {
      clearPreview(current.trigger);
      return false;
    }
    const { trigger, base, origin } = current;
    current.committing = true;

    if (current.isOrch) {
      const currentOrchModel =
        current.orchInitialModel || current.master || origin.master || "";
      const currentOrchEffort =
        current.orchInitialEffort || current.activeLevel || "";
      const targetOrchModel = current.orchPendingModel || currentOrchModel;
      const targetOrchEffort = current.orchPendingEffort || currentOrchEffort;
      const orchChanged =
        Boolean(targetOrchModel) &&
        (targetOrchModel !== currentOrchModel ||
          targetOrchEffort !== currentOrchEffort);

      const targetExecModel =
        current.execPendingModel || current.execInitialModel || "";
      const targetExecEffort =
        current.execPendingEffort || current.execInitialEffort || "";
      const execChanged =
        Boolean(current.execInitialModel && targetExecModel) &&
        (targetExecModel !== current.execInitialModel ||
          targetExecEffort !== current.execInitialEffort);

      if (orchChanged && targetOrchModel) {
        orchestratorSettings.orchestrator.model = targetOrchModel;
        if (targetOrchEffort)
          orchestratorSettings.orchestrator.effortLabel = targetOrchEffort;
        upsertRoleModel("orchestrator", targetOrchModel);
      }
      if (execChanged && targetExecModel) {
        orchestratorSettings.executor.model = targetExecModel;
        if (targetExecEffort)
          orchestratorSettings.executor.effortLabel = targetExecEffort;
        upsertRoleModel("executor", targetExecModel);
      }
      if (orchChanged || execChanged) saveOrchestratorSettings();

      destroyPanelSession(current);

      const syncSettings = () =>
        commitSettingsOrchestrator({
          orchestrator: orchChanged
            ? { model: targetOrchModel, effortLabel: targetOrchEffort }
            : null,
          executor: execChanged
            ? { model: targetExecModel, effortLabel: targetExecEffort }
            : null,
        }).catch(() => {});

      if (origin.masterSummary && orchChanged) {
        const targetOpts = roleOptionsFor("orchestrator", targetOrchModel);
        const targetOpt = targetOpts.find(
          (o) => o.label === targetOrchEffort,
        ) || {
          label: targetOrchEffort,
        };
        commitViaBridge(trigger, base, origin, targetOpt, {
          focus: focusTrigger,
          targetMaster:
            targetOrchModel !== currentOrchModel ? targetOrchModel : null,
        })
          .then(() => syncSettings())
          .catch(() => {});
      } else if (orchChanged || execChanged) {
        const closeAndSync = async () => {
          if (
            !nativeClosing &&
            trigger?.isConnected &&
            trigger.getAttribute("aria-expanded") === "true"
          ) {
            clickBypass(trigger);
          }
          const closed = await until(
            () =>
              !document.querySelector("[data-testid=model-selector-panel]") &&
              trigger?.getAttribute("aria-expanded") !== "true",
            () => !stopped,
            nativeClosing ? 140 : 250,
          ).catch(() => false);
          if (!closed && !stopped) {
            if (
              nativeClosing &&
              trigger?.isConnected &&
              trigger.getAttribute("aria-expanded") === "true"
            ) {
              clickBypass(trigger);
            } else {
              const target =
                document.querySelector("[data-testid=model-selector-panel]") ||
                document;
              for (const type of ["keydown", "keyup"]) {
                target.dispatchEvent(
                  new KeyboardEvent(type, {
                    key: "Escape",
                    code: "Escape",
                    keyCode: 27,
                    bubbles: true,
                  }),
                );
              }
            }
            await until(
              () =>
                !document.querySelector("[data-testid=model-selector-panel]") &&
                trigger?.getAttribute("aria-expanded") !== "true",
              () => !stopped,
              400,
            ).catch(() => {});
          }
          if (focusTrigger && trigger?.isConnected) {
            trigger.focus({ preventScroll: true });
          }
          // Wait briefly for popover portal teardown and any in-flight pointerup/click
          // to complete before opening the hidden Settings dialog.
          await new Promise((resolve) => setTimeout(resolve, 60));
          if (!stopped) await syncSettings();
        };
        closeAndSync().catch(() => {});
      }
      return true;
    }

    const targetOption = current.options[current.pendingIndex];
    current.pendingIndex = null;
    const liveRow = targetOption.row?.isConnected ? targetOption.row : null;
    destroyPanelSession(current);
    if (liveRow) {
      // Fast synchronous commit: native menu item click selects effort and closes panel in one frame.
      liveRow.click();
      remember(base, targetOption.value).catch(() => {});
      if (focusTrigger)
        queueMicrotask(() => trigger?.isConnected && trigger.focus());
      schedule();
      return true;
    }
    commitViaBridge(trigger, base, origin, targetOption, {
      focus: focusTrigger,
    }).catch(() => {});
    return true;
  }

  function applyHeaderTypography(panel, title) {
    const panelHeader = panel?.querySelector(
      "[data-testid=model-selector-header]",
    );
    if (!panelHeader) return;
    const headerLabel =
      panelHeader.querySelector(
        ":scope > :not([data-agpa-model-ui]):not(button)",
      ) || panelHeader;
    const cs = getComputedStyle(headerLabel);
    if (cs.fontFamily) title.style.fontFamily = cs.fontFamily;
    if (cs.fontSize) title.style.fontSize = cs.fontSize;
    if (cs.fontWeight) title.style.fontWeight = cs.fontWeight;
    if (cs.lineHeight) title.style.lineHeight = cs.lineHeight;
    if (cs.letterSpacing && cs.letterSpacing !== "normal")
      title.style.letterSpacing = cs.letterSpacing;
    if (cs.color) title.style.color = cs.color;
  }

  function createSpringTrack({
    host,
    mirrorHost = null,
    ariaLabel,
    options,
    initialIndex,
    isAlive,
    onChange,
  }) {
    const count = options.length;
    const track = element("div", { class: "agpa-effort-track" });
    track.style.setProperty("--agpa-stop-count", String(count));
    const thumb = element("div", {
      class: "agpa-effort-thumb",
      "aria-hidden": "true",
    });
    const range = element("input", {
      type: "range",
      min: "0",
      max: String(count - 1),
      step: "1",
      "aria-label": ariaLabel,
    });
    const dots = element("div", {
      class: "agpa-effort-dots",
      "aria-hidden": "true",
    });
    const stops = [];
    track.append(thumb, range, dots);
    for (const [n, option] of options.entries()) {
      dots.append(element("span", { title: option.label }));
      const tone = effortTone(option);
      const displayLabel = stopDisplayLabel(option.label, count);
      const stop = element(
        "span",
        {
          class: "agpa-effort-stop",
          "data-index": String(n),
          "data-tone": tone,
          "data-label": displayLabel,
          title: option.label,
          "aria-hidden": "true",
        },
        displayLabel,
      );
      stops.push(stop);
      track.append(stop);
    }

    let activeIndex = Math.max(0, Math.min(count - 1, initialIndex));
    const prefersReducedMotion = () =>
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    const spring = {
      x: 0,
      vx: 0,
      targetX: 0,
      lift: 0,
      vLift: 0,
      targetLift: 0,
      dragging: false,
      raf: 0,
      lastTime: 0,
    };
    let geom = { pad: 3, innerW: 1, segW: 1 / count, maxX: 0 };
    let paintedWidth = "";
    const measureGeometry = () => {
      const pad = 3;
      const innerW = Math.max(1, track.clientWidth - pad * 2);
      const segW = innerW / count;
      geom = { pad, innerW, segW, maxX: Math.max(0, innerW - segW) };
      const w = segW + "px";
      if (paintedWidth !== w) {
        paintedWidth = w;
        thumb.style.width = w;
      }
      return geom;
    };
    const paintThumb = () => {
      const { maxX } = geom;
      const speedNorm = Math.min(Math.abs(spring.vx) / 1600, 1);
      const stretchX = speedNorm * 0.13;
      const squashY = speedNorm * 0.075;
      const overEdge =
        spring.x < 0 ? -spring.x : spring.x > maxX ? spring.x - maxX : 0;
      const edgeStretch = Math.min(overEdge / 90, 0.12);
      const liftScale = 1 + spring.lift * 0.045;
      const scaleX = (liftScale + stretchX + edgeStretch).toFixed(4);
      const scaleY = (liftScale - squashY - edgeStretch * 0.45).toFixed(4);
      thumb.style.transform = `translate3d(${spring.x.toFixed(2)}px,0,0) scale(${scaleX},${scaleY})`;
    };
    const paintValue = (
      index,
      { syncSpring = true, instant = false, user = false } = {},
    ) => {
      const safeIndex = Math.max(0, Math.min(count - 1, index));
      const option = options[safeIndex];
      activeIndex = safeIndex;
      const high = isHighEffort(option);
      const extra = isExtraEffort(option);
      host.toggleAttribute("data-agpa-high-effort", high);
      host.toggleAttribute("data-agpa-extra-effort", extra);
      if (mirrorHost && mirrorHost !== host) {
        mirrorHost.toggleAttribute("data-agpa-high-effort", high);
        mirrorHost.toggleAttribute("data-agpa-extra-effort", extra);
      }
      range.setAttribute("aria-valuetext", option.label);
      for (const [n, dot] of [...dots.children].entries())
        dot.toggleAttribute("data-active", n <= safeIndex);
      for (const [n, stop] of stops.entries())
        stop.toggleAttribute("data-active", n === safeIndex);
      if (user) onChange?.(safeIndex, option);
      if (syncSpring) snapTo(safeIndex, instant);
    };
    const loop = (now) => {
      if (!isAlive() || !track.isConnected) {
        spring.raf = 0;
        thumb.style.willChange = "";
        return;
      }
      const dt = Math.min(
        Math.max((now - spring.lastTime) / 1000, 0.001),
        0.04,
      );
      spring.lastTime = now;
      const posResp = spring.dragging ? 0.075 : 0.34;
      const posZeta = spring.dragging ? 0.94 : 0.78;
      [spring.x, spring.vx] = stepSpring(
        spring.x,
        spring.vx,
        spring.targetX,
        posResp,
        posZeta,
        dt,
      );
      [spring.lift, spring.vLift] = stepSpring(
        spring.lift,
        spring.vLift,
        spring.targetLift,
        0.24,
        0.76,
        dt,
      );
      if (spring.dragging) {
        const { segW } = geom;
        const nearest = Math.max(
          0,
          Math.min(count - 1, Math.round(spring.x / segW)),
        );
        if (nearest !== activeIndex) {
          range.value = String(nearest);
          paintValue(nearest, { syncSpring: false, user: true });
        }
      }
      paintThumb();
      const saving = isBatteryPowerSave();
      const settlePos = saving ? 0.25 : 0.08;
      const settleVel = saving ? 1.8 : 0.5;
      const settleLift = saving ? 0.008 : 0.002;
      const settleVLift = saving ? 0.06 : 0.02;
      const settled =
        !spring.dragging &&
        Math.abs(spring.x - spring.targetX) < settlePos &&
        Math.abs(spring.vx) < settleVel &&
        Math.abs(spring.lift - spring.targetLift) < settleLift &&
        Math.abs(spring.vLift) < settleVLift;
      if (settled) {
        spring.x = spring.targetX;
        spring.vx = 0;
        spring.lift = spring.targetLift;
        spring.vLift = 0;
        paintThumb();
        spring.raf = 0;
        thumb.style.willChange = "";
      } else {
        spring.raf = requestAnimationFrame(loop);
      }
    };
    const startLoop = () => {
      if (spring.raf || !isAlive()) return;
      thumb.style.willChange = "transform";
      spring.lastTime = performance.now();
      spring.raf = requestAnimationFrame(loop);
    };
    const snapTo = (idx = activeIndex, instant = false) => {
      const { segW } = measureGeometry();
      const safe = Math.max(0, Math.min(count - 1, idx));
      spring.targetX = safe * segW;
      spring.targetLift = 0;
      if (instant || prefersReducedMotion()) {
        if (spring.raf) {
          cancelAnimationFrame(spring.raf);
          spring.raf = 0;
        }
        thumb.style.willChange = "";
        spring.x = spring.targetX;
        spring.vx = 0;
        spring.lift = 0;
        spring.vLift = 0;
        paintThumb();
      } else {
        startLoop();
      }
    };
    const resizeObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            if (!isAlive() || !track.isConnected || spring.dragging) return;
            snapTo(activeIndex, !spring.raf);
          })
        : null;
    resizeObserver?.observe(track);
    const cleanup = () => {
      resizeObserver?.disconnect();
      if (spring.raf) {
        cancelAnimationFrame(spring.raf);
        spring.raf = 0;
      }
      thumb.style.willChange = "";
    };

    let pointerId = null,
      downX = 0,
      downTime = 0,
      moved = false,
      grabOffset = 0,
      samples = [];
    const rawXFromClient = (clientX) => {
      const rect = track.getBoundingClientRect();
      const { pad, segW, maxX } = geom;
      const raw = clientX - rect.left - pad - grabOffset;
      if (raw < 0) return rubberBand(raw, segW * 0.9, 0.55);
      if (raw > maxX) return maxX + rubberBand(raw - maxX, segW * 0.9, 0.55);
      return raw;
    };
    const recordSample = (x, ts) => {
      samples.push({ x, t: ts });
      const cutoff = ts - 90;
      while (samples.length > 2 && samples[0].t < cutoff) samples.shift();
    };
    const pointerVelocity = () => {
      if (samples.length < 2) return spring.vx;
      const first = samples[0],
        last = samples[samples.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt < 0.004) return spring.vx;
      return Math.max(-2800, Math.min(2800, (last.x - first.x) / dt));
    };
    track.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = track.getBoundingClientRect();
      const { pad, segW } = measureGeometry();
      const localX = event.clientX - rect.left - pad;
      pointerId = event.pointerId;
      downX = event.clientX;
      downTime = performance.now();
      moved = false;
      samples = [];
      const onThumb = localX >= spring.x && localX <= spring.x + segW;
      grabOffset = onThumb ? localX - spring.x : segW / 2;
      try {
        track.setPointerCapture(pointerId);
      } catch {
        /* Synthetic pointer events may not carry an active capture id. */
      }
      track.classList.add("dragging");
      spring.dragging = true;
      spring.targetLift = 1;
      spring.targetX = rawXFromClient(event.clientX);
      recordSample(spring.targetX, downTime);
      startLoop();
    });
    track.addEventListener("pointermove", (event) => {
      if (!spring.dragging || event.pointerId !== pointerId) return;
      if (Math.abs(event.clientX - downX) > 4) moved = true;
      spring.targetX = rawXFromClient(event.clientX);
      recordSample(spring.targetX, performance.now());
      startLoop();
    });
    const finishPointer = (event, cancelled = false) => {
      if (!spring.dragging || event.pointerId !== pointerId) return;
      spring.dragging = false;
      spring.targetLift = 0;
      track.classList.remove("dragging");
      try {
        track.releasePointerCapture(pointerId);
      } catch {
        /* Already released. */
      }
      const { segW, pad } = measureGeometry();
      const rect = track.getBoundingClientRect();
      let targetIdx;
      if (cancelled) {
        targetIdx = activeIndex;
      } else if (!moved && performance.now() - downTime < 260) {
        targetIdx = Math.floor((event.clientX - rect.left - pad) / segW);
      } else {
        const v = pointerVelocity();
        spring.vx = v;
        const flick = Math.max(-segW * 0.42, Math.min(segW * 0.42, v * 0.035));
        targetIdx = Math.round((spring.targetX + flick) / segW);
      }
      targetIdx = Math.max(0, Math.min(count - 1, targetIdx));
      range.value = String(targetIdx);
      paintValue(targetIdx, {
        syncSpring: true,
        instant: false,
        user: !cancelled,
      });
    };
    track.addEventListener("pointerup", (event) => finishPointer(event, false));
    track.addEventListener("pointercancel", (event) =>
      finishPointer(event, true),
    );
    range.value = String(activeIndex);
    range.addEventListener("input", () =>
      paintValue(Number(range.value), {
        syncSpring: true,
        instant: false,
        user: true,
      }),
    );
    range.addEventListener("change", () =>
      paintValue(Number(range.value), {
        syncSpring: true,
        instant: false,
        user: true,
      }),
    );

    return {
      track,
      range,
      dots,
      stops,
      paintValue,
      snapTo,
      cleanup,
      getActiveIndex: () => activeIndex,
    };
  }

  function insertEffortSection(panel, section) {
    for (const evt of [
      "pointerdown",
      "mousedown",
      "click",
      "pointerover",
      "pointerenter",
      "pointermove",
      "mouseover",
      "mouseenter",
      "mousemove",
    ]) {
      section.addEventListener(evt, (event) => event.stopPropagation());
    }
    const groups =
      panel.querySelector("[data-agpa-model-groups]") ||
      panel
        .querySelector(
          "[data-testid=model-selector-effort-group],[data-testid=model-selector-item]",
        )
        ?.closest("[role=menuitem]")?.parentElement;
    if (groups && groups !== panel && panel.contains(groups)) {
      groups.after(section);
    } else {
      panel.append(section);
    }
  }

  function mountDualPanelEffort(current, orchOptions) {
    if (current.destroyed || !current.panel?.isConnected) return;
    const orchState = orchestratorSettings.orchestrator;
    if (!current.orchInitialModel && orchState?.model) {
      current.orchInitialModel = orchState.model;
      current.orchInitialEffort =
        current.orchInitialEffort || orchState.effortLabel || "";
      current.activeLevel = current.activeLevel || current.orchInitialEffort;
    }
    const activeOrchModel =
      current.orchPendingModel ||
      current.orchInitialModel ||
      current.master ||
      current.origin.master ||
      "";
    const activeOrchEffort =
      current.orchPendingEffort ||
      current.orchInitialEffort ||
      current.activeLevel ||
      "";
    const resolvedOrchOptions = orchOptions?.length
      ? orchOptions
      : roleOptionsFor("orchestrator", activeOrchModel);
    const execState = orchestratorSettings.executor;
    const hasExec = Boolean(execState?.model || current.execInitialModel);
    if (hasExec && !current.execInitialModel) {
      current.execInitialModel = execState.model;
      current.execInitialEffort = execState.effortLabel || "";
    }
    if (!resolvedOrchOptions.length && !activeOrchModel && !hasExec) return;
    const activeExecModel =
      current.execPendingModel || current.execInitialModel || "";
    const activeExecEffort =
      current.execPendingEffort || current.execInitialEffort || "";
    const execOpts = hasExec ? roleOptionsFor("executor", activeExecModel) : [];

    const orchModels = orchestratorSettings.orchestrator.models.map(
      (m) => m.base,
    );
    if (activeOrchModel && !orchModels.includes(activeOrchModel))
      orchModels.unshift(activeOrchModel);
    const execModels = orchestratorSettings.executor.models.map((m) => m.base);
    if (activeExecModel && !execModels.includes(activeExecModel))
      execModels.unshift(activeExecModel);

    const signature = JSON.stringify({
      orch: [
        activeOrchModel,
        orchModels,
        resolvedOrchOptions.map((o) => o.value + ":" + o.label),
      ],
      exec: hasExec
        ? [
            activeExecModel,
            execModels,
            execOpts.map((o) => o.value + ":" + o.label),
          ]
        : null,
    });
    if (
      current.section?.isConnected &&
      current.optionsSignature === signature
    ) {
      current.options = resolvedOrchOptions;
      return;
    }

    current.cleanupSpring?.();
    current.section?.remove();
    current.options = resolvedOrchOptions;
    current.optionsSignature = signature;

    const section = element("div", {
      class: "agpa-panel-effort",
      role: "group",
      "aria-label": t("Reasoning effort"),
      "data-agpa-dual-effort": "",
      "data-agpa-stops": String(resolvedOrchOptions.length || execOpts.length),
    });

    const cleanups = [];
    const snappers = [];
    const roleLists = [];

    const buildRoleBlock = ({
      role,
      roleTitle,
      ariaLabel,
      modelName,
      availableModels,
      options,
      activeEffort,
      mirrorSection,
      onModelPick,
      onEffortChange,
    }) => {
      const block = element("div", {
        class: "agpa-effort-role",
        "data-agpa-role": role,
      });
      const head = element("div", { class: "agpa-panel-effort-head" });
      const title = element(
        "span",
        { class: "agpa-panel-effort-title" },
        roleTitle,
      );
      applyHeaderTypography(current.panel, title);
      head.append(title);

      let list = null;
      if (modelName) {
        const canSwitch = availableModels.length > 1;
        const modelBtn = element("button", {
          type: "button",
          class: "agpa-role-model-btn",
          "data-agpa-role-model": role,
          "aria-label":
            role === "orchestrator"
              ? t("Orchestrator model")
              : t("Executor model"),
          "aria-expanded": "false",
        });
        if (!canSwitch) modelBtn.setAttribute("data-static", "");
        const modelText = element(
          "span",
          { class: "agpa-role-model-name" },
          modelName,
        );
        modelBtn.append(modelText);
        if (canSwitch) {
          const chevron = element(
            "span",
            { class: "agpa-role-model-chevron", "aria-hidden": "true" },
            "⌄",
          );
          modelBtn.append(chevron);
          list = element("div", {
            class: "agpa-role-model-list",
            role: "listbox",
            "aria-label":
              role === "orchestrator"
                ? t("Orchestrator model")
                : t("Executor model"),
            hidden: "",
          });
          for (const candidate of availableModels) {
            const item = element(
              "button",
              {
                type: "button",
                class: "agpa-role-model-option",
                role: "option",
                "data-model-base": candidate,
                "aria-selected": String(candidate === modelName),
              },
              candidate,
            );
            item.addEventListener("click", (event) => {
              event.preventDefault();
              event.stopPropagation();
              list.hidden = true;
              modelBtn.setAttribute("aria-expanded", "false");
              onModelPick(candidate);
            });
            list.append(item);
          }
          roleLists.push({ list, btn: modelBtn });
          modelBtn.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            const willOpen = list.hidden;
            for (const entry of roleLists) {
              entry.list.hidden = true;
              entry.btn.setAttribute("aria-expanded", "false");
            }
            list.hidden = !willOpen;
            modelBtn.setAttribute("aria-expanded", String(willOpen));
          });
        }
        head.append(modelBtn);
      }

      block.append(head);
      if (list) block.append(list);

      let dock = null;
      if (options.length > 1) {
        const chosenIdx = options.findIndex((o) => o.label === activeEffort);
        const startIdx = chosenIdx >= 0 ? chosenIdx : 0;
        dock = createSpringTrack({
          host: block,
          mirrorHost: mirrorSection ? section : null,
          ariaLabel,
          options,
          initialIndex: startIdx,
          isAlive: () => !current.destroyed && section.isConnected,
          onChange: onEffortChange,
        });
        block.append(dock.track);
        cleanups.push(dock.cleanup);
        snappers.push((instant) => dock.snapTo(dock.getActiveIndex(), instant));
      }

      section.append(block);
      return { block, dock };
    };

    const orchBuilt =
      resolvedOrchOptions.length || activeOrchModel
        ? buildRoleBlock({
            role: "orchestrator",
            roleTitle: "Orchestrator",
            ariaLabel: t("Reasoning effort"),
            modelName: activeOrchModel,
            availableModels: orchModels,
            options: resolvedOrchOptions,
            activeEffort: activeOrchEffort,
            mirrorSection: true,
            onModelPick: (nextModel) => {
              current.orchPendingModel = nextModel;
              const nextOpts = roleOptionsFor("orchestrator", nextModel);
              const usable = nextOpts.length ? nextOpts : resolvedOrchOptions;
              const keep = usable.find(
                (o) =>
                  o.label ===
                  (current.orchPendingEffort ||
                    current.orchInitialEffort ||
                    current.activeLevel),
              );
              current.orchPendingEffort =
                keep?.label ||
                usable[Math.min(1, usable.length - 1)]?.label ||
                "";
              mountDualPanelEffort(current, usable);
            },
            onEffortChange: (idx, option) => {
              current.activeIndex = idx;
              current.pendingIndex = idx;
              current.orchPendingEffort = option.label;
            },
          })
        : null;
    current.range = orchBuilt?.dock?.range || null;
    current.dots = orchBuilt?.dock?.dots || null;
    current.stops = orchBuilt?.dock?.stops || null;

    let execBuilt = null;
    if (hasExec) {
      const usableExecOpts = execOpts.length
        ? execOpts
        : activeExecEffort
          ? [{ value: activeExecEffort.toLowerCase(), label: activeExecEffort }]
          : [];
      execBuilt = buildRoleBlock({
        role: "executor",
        roleTitle: "Executor",
        ariaLabel: t("Executor model") + " " + t("Reasoning effort"),
        modelName: activeExecModel,
        availableModels: execModels,
        options: usableExecOpts,
        activeEffort: activeExecEffort,
        mirrorSection: false,
        onModelPick: (nextModel) => {
          current.execPendingModel = nextModel;
          const nextOpts = roleOptionsFor("executor", nextModel);
          const usable = nextOpts.length ? nextOpts : usableExecOpts;
          const keep = usable.find(
            (o) =>
              o.label ===
              (current.execPendingEffort || current.execInitialEffort),
          );
          current.execPendingEffort =
            keep?.label || usable[Math.min(1, usable.length - 1)]?.label || "";
          mountDualPanelEffort(current, resolvedOrchOptions);
        },
        onEffortChange: (_idx, option) => {
          current.execPendingEffort = option.label;
        },
      });
    }

    insertEffortSection(current.panel, section);
    current.section = section;
    current.cleanupSpring = () => {
      for (const fn of cleanups) fn();
    };
    current.snapTo = (_idx, instant = false) => {
      for (const fn of snappers) fn(instant);
    };

    if (orchBuilt?.dock) {
      const orchIdx = resolvedOrchOptions.findIndex(
        (o) => o.label === activeOrchEffort,
      );
      orchBuilt.dock.paintValue(orchIdx >= 0 ? orchIdx : 0, {
        syncSpring: true,
        instant: true,
        user: false,
      });
    }
    if (execBuilt?.dock) {
      const execIdx = execOpts.findIndex((o) => o.label === activeExecEffort);
      execBuilt.dock.paintValue(execIdx >= 0 ? execIdx : 0, {
        syncSpring: true,
        instant: true,
        user: false,
      });
    }
    requestAnimationFrame(() => {
      if (!current.destroyed && current.section?.isConnected) {
        for (const fn of snappers) fn(true);
      }
    });
  }

  function mountPanelEffort(current, options) {
    if (current.destroyed || !current.panel?.isConnected) return;
    if (current.isOrch) {
      mountDualPanelEffort(current, options || []);
      return;
    }
    if (!options?.length) return;
    const signature = options.map((o) => o.value + ":" + o.label).join("|");
    if (
      current.section?.isConnected &&
      current.optionsSignature === signature
    ) {
      // Refresh live DOM row references without resetting spring or pending preview
      current.options = options;
      return;
    }
    const previousTarget =
      current.pendingIndex !== null
        ? current.options[current.pendingIndex]?.label
        : null;
    current.cleanupSpring?.();
    current.section?.remove();
    current.options = options;
    current.optionsSignature = signature;

    const count = options.length;
    const section = element("div", {
      class: "agpa-panel-effort",
      role: "group",
      "aria-label": t("Reasoning effort"),
      "data-agpa-stops": String(count),
    });
    const head = element("div", { class: "agpa-panel-effort-head" });
    const title = element(
      "span",
      { class: "agpa-panel-effort-title" },
      t("Reasoning effort"),
    );
    applyHeaderTypography(current.panel, title);
    head.append(title);

    const chosen = previousTarget
      ? options.findIndex((o) => o.label === previousTarget)
      : options.findIndex((o) => o.selected);
    const index = Math.max(
      0,
      chosen < 0
        ? options.findIndex((o) => o.label === current.activeLevel)
        : chosen,
    );
    current.activeIndex = index;

    const dock = createSpringTrack({
      host: section,
      ariaLabel: t("Reasoning effort"),
      options,
      initialIndex: index,
      isAlive: () => !current.destroyed && section.isConnected,
      onChange: (idx) => {
        current.activeIndex = idx;
        current.pendingIndex = idx;
      },
    });
    current.range = dock.range;
    current.dots = dock.dots;
    current.stops = dock.stops;
    current.cleanupSpring = dock.cleanup;
    current.snapTo = (idx, instant = false) =>
      dock.snapTo(idx ?? dock.getActiveIndex(), instant);

    section.append(head, dock.track);
    insertEffortSection(current.panel, section);
    current.section = section;

    dock.paintValue(index, {
      syncSpring: true,
      instant: true,
      user: previousTarget !== null,
    });
    // Ensure thumb measures cleanly after first layout pass if panel mounted synchronously
    requestAnimationFrame(() => {
      if (!current.destroyed && current.section?.isConnected) {
        dock.snapTo(dock.getActiveIndex(), true);
      }
    });
  }

  async function probePanelOptions(current) {
    if (current.probing || current.destroyed) return;
    current.probing = true;
    const guard = () =>
      panelSession === current &&
      !current.destroyed &&
      current.panel?.isConnected;
    const key = cacheKeyFor(current.origin);
    const prevActive = document.activeElement;
    document.documentElement.setAttribute("data-agpa-effort-probe", "");
    try {
      if (current.origin.masterSummary) {
        const orchRow = current.panel.querySelector(
          "[data-testid=model-selector-orchestrator]",
        );
        if (!orchRow) return;
        const native = await openMasterEffort(current.origin, orchRow, guard);
        if (!native || !guard()) return;
        current.master = native.master;
        current.activeLevel = native.activeLevel;
        current.orchInitialModel = native.master;
        current.orchInitialEffort = native.activeLevel;
        optionsCache.set(
          key,
          native.options.map(({ value, label }) => ({ value, label })),
        );
        mountPanelEffort(current, native.options);
        // Close probed nested Orchestrator menus sequentially so Base UI unwinds cleanly
        await closeProbedMenu(native.menu, guard);
        await closeProbedMenu(native.masterMenu, guard);
        if (prevActive?.isConnected && prevActive !== document.body) {
          prevActive.focus?.({ preventScroll: true });
        } else if (orchRow.isConnected) {
          orchRow.focus?.({ preventScroll: true });
        }
      } else {
        const group = [
          ...current.panel.querySelectorAll(
            "[data-testid=model-selector-effort-group]",
          ),
        ]
          .find((node) => node.dataset.modelBase === current.base)
          ?.closest("[role=menuitem]");
        if (!group) return;
        const menu = await openSubmenu(group, guard, 3000);
        if (!guard()) return;
        const options = rules.optionsFor(menu);
        if (!options.length) {
          // Context-window or unsupported submenu: restore native submenu UI
          unsupported.add(current.base);
          mark(group, "data-agpa-keep-effort-chevron");
          destroyPanelSession(current);
          return;
        }
        mark(menu, "data-agpa-native-effort-menu");
        mark(group, "data-agpa-native-model-row");
        optionsCache.set(
          key,
          options.map(({ value, label }) => ({ value, label })),
        );
        current.menu = menu;
        mountPanelEffort(current, options);
        if (prevActive?.isConnected && prevActive !== document.body) {
          prevActive.focus?.({ preventScroll: true });
        } else {
          group.focus?.({ preventScroll: true });
        }
      }
    } catch {
      /* Transient submenu rendering delay: keep cached UI or allow retry on next open. */
    } finally {
      current.probing = false;
      if (panelSession === current) {
        document.documentElement.removeAttribute("data-agpa-effort-probe");
      }
    }
  }

  function hideNativeEfforts() {
    for (const menu of document.querySelectorAll("[role=menu]")) {
      const group = document.getElementById(
        menu.getAttribute("aria-labelledby"),
      );
      const base = group?.querySelector(
        "[data-testid=model-selector-effort-group]",
      )?.dataset.modelBase;
      if (
        !base ||
        !menu.querySelector("[data-testid=model-selector-effort-option]")
      )
        continue;
      const options = rules.optionsFor(menu);
      if (unsupported.has(base) || !options.length) {
        mark(group, "data-agpa-keep-effort-chevron");
        continue;
      }
      optionsCache.set(
        base,
        options.map(({ value, label }) => ({ value, label })),
      );
      mark(menu, "data-agpa-native-effort-menu");
      mark(group, "data-agpa-native-model-row");
      if (
        panelSession &&
        !panelSession.isOrch &&
        panelSession.base === base &&
        panelSession.panel?.isConnected
      ) {
        panelSession.menu = menu;
        mountPanelEffort(panelSession, options);
      }
      if (
        !bridgeSession &&
        !panelSession?.probing &&
        menu.contains(document.activeElement)
      )
        group.focus({ preventScroll: true });
    }
  }

  function syncPanelSession() {
    if (bridgeSession || settingsBridgeSession) return;
    const panel = document.querySelector("[data-testid=model-selector-panel]");
    if (panelSession && (!panel || panelSession.panel !== panel)) {
      const stale = panelSession;
      if (!stale.committing && hasPendingChange(stale)) {
        commitPanelSession(stale);
      } else {
        destroyPanelSession(stale);
      }
    }
    if (!panel) return;
    const trigger =
      document.querySelector(
        "[data-testid=model-selector-trigger][aria-expanded=true]",
      ) || document.querySelector("[data-testid=model-selector-trigger]");
    const origin = selectedModel(trigger);
    const isOrch = isOrchestratorSelection(origin);
    if (
      !origin ||
      !(origin.effortLabel || isOrch) ||
      unsupported.has(origin.base)
    ) {
      if (panelSession?.panel === panel) destroyPanelSession(panelSession);
      return;
    }
    if (panelSession?.panel === panel) {
      if (!sameSelection(origin, panelSession.origin)) {
        destroyPanelSession(panelSession);
      } else {
        return;
      }
    }
    const orchInitialModel =
      origin.master ||
      (isOrch ? orchestratorSettings.orchestrator.model || "" : "");
    const orchInitialEffort =
      origin.effortLabel ||
      (isOrch ? orchestratorSettings.orchestrator.effortLabel || "" : "");
    const current = {
      panel,
      trigger,
      origin,
      base: origin.base,
      master: origin.master || null,
      isOrch,
      activeLevel: orchInitialEffort,
      orchInitialModel,
      orchInitialEffort,
      options: [],
      pendingIndex: null,
      activeIndex: 0,
      orchPendingModel: null,
      orchPendingEffort: null,
      execInitialModel: orchestratorSettings.executor.model || "",
      execInitialEffort: orchestratorSettings.executor.effortLabel || "",
      execPendingModel: null,
      execPendingEffort: null,
      committing: false,
      probing: false,
      destroyed: false,
      section: null,
      menu: null,
      optionsSignature: "",
    };
    panelSession = current;
    const key = cacheKeyFor(origin);
    const cached =
      (origin.masterSummary && optionsCache.get(key)) ||
      (isOrch ? roleOptionsFor("orchestrator", orchInitialModel) : null) ||
      (!isOrch ? optionsCache.get(key) : null);
    if (cached?.length) {
      const hydrated = cached.map((item) => ({
        ...item,
        row: null,
        selected: item.label === orchInitialEffort,
      }));
      mountPanelEffort(current, hydrated);
    } else if (
      isOrch &&
      !origin.masterSummary &&
      (orchInitialModel || orchestratorSettings.executor.model)
    ) {
      mountPanelEffort(current, []);
    }
    // For Orchestrator, if options are already cached or this is a flat Orchestrator (Model) entry,
    // skip probing composer submenus so hovering works immediately with zero submenu choreography.
    if (isOrch) {
      if (origin.masterSummary && !cached?.length) probePanelOptions(current);
    } else {
      probePanelOptions(current);
    }
  }

  const permWidthCache = new Map();
  const modelWidthCache = new Map();
  const subagentWidthCache = new Map();
  const speedWidthCache = new Map();
  const observedFooters = new WeakSet();
  const footerFlipState = new WeakMap();
  const footerActiveAnims = new WeakMap();
  let footerDensityRaf = 0;
  function reducedMotion() {
    return Boolean(
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    );
  }
  function footerAnimItems(footer) {
    const items = [];
    const seen = new Set();
    const push = (el) => {
      if (!el || seen.has(el) || el.hidden || !el.getClientRects().length)
        return;
      seen.add(el);
      items.push(el);
    };
    const addBtn = footer.querySelector(
      "button:not([data-agpa-effort-ui]):not([data-agpa-model-ui]):not([data-agpa-footer-model]):not([data-agpa-footer-permission]):not([data-agpa-context-budget]):not([data-agpa-speed-pill])",
    );
    if (addBtn && !addBtn.closest("[data-agpa-footer-tail]")) push(addBtn);
    push(footer.querySelector(".agpa-multi-agent"));
    push(
      footer.querySelector(
        ".agpa-context-pill, [data-testid=context-usage-indicator]:not([data-agpa-native-context-hidden])",
      ),
    );
    push(footer.querySelector(".agpa-speed-pill"));
    push(footer.querySelector("[data-agpa-footer-model]"));
    push(footer.querySelector("[data-agpa-footer-subagent]"));
    push(footer.querySelector("[data-agpa-footer-permission]"));
    for (const tail of footer.querySelectorAll("[data-agpa-footer-tail]"))
      push(tail);
    return items;
  }
  function measureFooterPositions(footer, items) {
    const fRect = footer.getBoundingClientRect();
    const map = new Map();
    for (const el of items) {
      const r = el.getBoundingClientRect();
      map.set(el, {
        x: r.left - fRect.left,
        y: r.top - fRect.top,
        w: r.width,
      });
    }
    return map;
  }
  function animateFooterFlip(footer, prevRects, nextRects, items) {
    if (!prevRects || reducedMotion() || document.visibilityState === "hidden")
      return;
    const footerW = footer.getBoundingClientRect().width;
    for (const el of items) {
      const prev = prevRects.get(el);
      const cur = nextRects.get(el);
      if (!prev || !cur || typeof el.animate !== "function") continue;
      // Keep the FLIP starting position strictly within the current footer bounds
      // so elements glide smoothly without ever flying outside the composer border.
      const maxStartX = Math.max(0, footerW - cur.w);
      const startX = Math.max(0, Math.min(prev.x, maxStartX));
      const dx = startX - cur.x;
      const dy = Math.max(-44, Math.min(44, prev.y - cur.y));
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue;
      const anim = el.animate(
        [
          { transform: `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0)` },
          { transform: "translate3d(0,0,0)" },
        ],
        {
          duration: isBatteryPowerSave() ? 140 : 210,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "none",
        },
      );
      footerActiveAnims.set(el, anim);
      anim.onfinish = () => {
        if (footerActiveAnims.get(el) === anim) footerActiveAnims.delete(el);
      };
    }
  }
  function estimateTextWidth(text) {
    let width = 0;
    for (const ch of String(text || ""))
      width += ch.charCodeAt(0) > 0x7f ? 13 : 7.2;
    return Math.ceil(width);
  }
  function estimatePermExtra(text) {
    return Math.max(36, 18 + estimateTextWidth(text));
  }
  function shortVariantName(raw) {
    let name = String(raw || "").trim();
    if (!name) return "";
    // Strip explicit organization / vendor prefixes first while keeping the concrete model name
    const withoutOrg = name
      .replace(
        /^(?:Google|Anthropic|OpenAI|Meta|xAI|Mistral|Cohere|Alibaba|Moonshot|Amazon|Microsoft|Nvidia|Perplexity)\s+/i,
        "",
      )
      .trim();
    if (withoutOrg) name = withoutOrg;
    // Gemini family: handles both versioned ("Gemini 4 Neon" / "Gemini 3.1 Pro") and unversioned ("Gemini Neon" / "Gemini Helium")
    const gemini = /^Gemini(?:\s+\d+(?:\.\d+)?)?\s+(.+)$/i.exec(name);
    if (gemini) return gemini[1].trim();
    // Claude family: "Claude Opus 5.5" / "Claude 3.7 Sonnet" -> "Opus" / "Sonnet", fallback drops "Claude "
    const claude =
      /^Claude(?:\s+[\d.]+)?\s+(Opus|Sonnet|Haiku)(?:\s+[\d.]+.*)?$/i.exec(
        name,
      );
    if (claude) return claude[1];
    const claudeOther = /^Claude\s+(.+)$/i.exec(name);
    if (claudeOther) return claudeOther[1].trim();
    // Other vendor-prefixed series (e.g. "DeepSeek R1", "Qwen 3 Coder")
    const otherVendor = /^(?:DeepSeek|Qwen)\s+(.+)$/i.exec(name);
    if (otherVendor) return otherVendor[1].trim();
    return name;
  }
  function shortModelName(selection) {
    if (!selection?.base) return "";
    const base = selection.base.trim();
    if (/^Orchestrator$/i.test(base)) {
      const masterShort = shortVariantName(selection.master || "");
      return masterShort ? "Orc " + masterShort : "Orc";
    }
    const legacyOrch = /^Orchestrator\s*\(([^)]+)\)$/i.exec(base);
    if (legacyOrch) {
      const inner = shortVariantName(legacyOrch[1]);
      return inner ? "Orc " + inner : "Orc";
    }
    return shortVariantName(base);
  }
  function modelSelectionKey(selection) {
    if (!selection?.base) return "";
    return `${selection.base}|${selection.master || ""}|${selection.effortLabel || ""}`;
  }
  function estimateFullModelWidth(selection) {
    if (!selection?.base) return 140;
    const parts = [selection.base];
    if (selection.master) parts.push(selection.master);
    if (selection.effortLabel) parts.push(selection.effortLabel);
    return 52 + estimateTextWidth(parts.join(" "));
  }
  function syncCompactModelLabel(model, selection, active) {
    if (!model?.isConnected) return;
    if (!active || !selection?.base) {
      model.removeAttribute("data-agpa-model-compact-mode");
      model.querySelector(":scope > [data-agpa-model-compact]")?.remove();
      return;
    }
    const nativeLabel = model.querySelector(
      ":scope > span:not([data-agpa-model-ui]):not([data-icon])",
    );
    if (!nativeLabel) {
      model.removeAttribute("data-agpa-model-compact-mode");
      model.querySelector(":scope > [data-agpa-model-compact]")?.remove();
      return;
    }
    const shortName = shortModelName(selection);
    const effortLabel = selection.effortLabel || "";
    const compactEffortLabel = /^Extra\s+High$/i.test(effortLabel)
      ? "ExHigh"
      : effortLabel;
    const tone = effortTone(effortLabel);
    let compact = model.querySelector(":scope > [data-agpa-model-compact]");
    if (!compact) {
      compact = element("span", {
        "data-agpa-model-ui": "",
        "data-agpa-model-compact": "",
        "aria-hidden": "true",
      });
    }
    let nameNode = compact.querySelector(".agpa-compact-name");
    if (!nameNode) {
      nameNode = element("span", { class: "agpa-compact-name" });
      compact.prepend(nameNode);
    }
    if (nameNode.textContent !== shortName) nameNode.textContent = shortName;
    let effortNode = compact.querySelector(".agpa-compact-effort");
    if (compactEffortLabel) {
      if (!effortNode) {
        effortNode = element("span", { class: "agpa-compact-effort" });
        compact.append(effortNode);
      }
      if (effortNode.textContent !== compactEffortLabel)
        effortNode.textContent = compactEffortLabel;
      effortNode.setAttribute("data-agpa-effort-tone", tone);
    } else {
      effortNode?.remove();
    }
    if (compact.previousElementSibling !== nativeLabel)
      nativeLabel.after(compact);
    if (model.getAttribute("data-agpa-model-compact-mode") !== "compact") {
      model.setAttribute("data-agpa-model-compact-mode", "compact");
    }
  }
  function subagentLayoutFor(footer) {
    if (
      !footer?.isConnected ||
      footer.querySelector("[data-testid=model-selector-trigger]")
    ) {
      return null;
    }
    const directDivs = [...(footer.children || [])].filter(
      (ch) =>
        ch &&
        ch.tagName === "DIV" &&
        !ch.hasAttribute("data-agpa-footer-break") &&
        !ch.hasAttribute("data-agpa-context-budget") &&
        !ch.hasAttribute("data-agpa-speed-pill"),
    );
    if (directDivs.length < 2) return null;
    const leftGroup = directDivs[0];
    const tail = directDivs.slice(1);
    const subagent =
      leftGroup.querySelector(
        '[title="Subagent"], [data-testid="selected-agent-chip"], [title="Agent Script"]',
      ) || null;
    const flatten = new Set([leftGroup]);
    if (subagent) {
      for (
        let parent = subagent.parentElement;
        parent && parent !== footer;
        parent = parent.parentElement
      ) {
        flatten.add(parent);
      }
    }
    return { footer, flatten: [...flatten], tail, subagent };
  }
  function commitFooterFlip(footer, tierKey, animate, prevState) {
    const items = footerAnimItems(footer);
    const shouldFlip = Boolean(
      animate && prevState && prevState.tierKey !== tierKey,
    );
    let fromRects = prevState?.rects;
    if (shouldFlip) {
      const fRect = footer.getBoundingClientRect();
      const merged = new Map(prevState.rects);
      for (const el of items) {
        const active = footerActiveAnims.get(el);
        if (active) {
          const r = el.getBoundingClientRect();
          merged.set(el, {
            x: r.left - fRect.left,
            y: r.top - fRect.top,
            w: r.width,
          });
          active.cancel();
          footerActiveAnims.delete(el);
        }
      }
      fromRects = merged;
    }
    const nextRects = measureFooterPositions(footer, items);
    if (shouldFlip) {
      animateFooterFlip(footer, fromRects, nextRects, items);
    }
    footerFlipState.set(footer, {
      tierKey,
      rects: nextRects,
    });
  }
  function syncSubagentFooterDensity(footer, animate = false) {
    if (!footer?.isConnected) return;
    const cs = getComputedStyle(footer);
    const availW =
      footer.clientWidth -
      (parseFloat(cs.paddingLeft) || 0) -
      (parseFloat(cs.paddingRight) || 0);
    if (availW <= 0) return;

    const prevState = footerFlipState.get(footer);
    const tails = [
      ...footer.querySelectorAll("[data-agpa-footer-tail]"),
    ].filter((n) => !n.hidden && n.getClientRects().length);
    const tailW =
      tails.reduce((sum, n) => sum + n.getBoundingClientRect().width, 0) +
      Math.max(0, tails.length - 1) * 4;

    const wasTwoRow = footer.hasAttribute("data-agpa-footer-two-row");
    const wasSpeedCompact = footer.hasAttribute("data-agpa-speed-compact");
    const speedPill = footer.querySelector(".agpa-speed-pill");
    const hasSpeed = Boolean(
      speedPill && !speedPill.hidden && speedPill.getClientRects().length,
    );
    const speedValText =
      speedPill?.querySelector(".agpa-speed-pill-val")?.textContent.trim() ||
      "";
    if (hasSpeed && !wasSpeedCompact) {
      const curSpeedW = speedPill.getBoundingClientRect().width;
      if (curSpeedW > 34) {
        speedWidthCache.set(speedValText || "default", Math.ceil(curSpeedW));
      }
    }
    const fullSpeedW = hasSpeed
      ? speedWidthCache.get(speedValText || "default") ||
        Math.max(40, 26 + estimateTextWidth(speedValText) + 14)
      : 0;

    let leftBaseW = 0;
    const addBtn = footer.querySelector(
      "button:not([data-agpa-effort-ui]):not([data-agpa-model-ui]):not([data-agpa-footer-model]):not([data-agpa-footer-permission]):not([data-agpa-context-budget]):not([data-agpa-speed-pill])",
    );
    if (
      addBtn &&
      !addBtn.closest("[data-agpa-footer-tail]") &&
      !addBtn.hidden &&
      addBtn.getClientRects().length
    ) {
      leftBaseW += addBtn.getBoundingClientRect().width + 4;
    }
    const ctxPill = footer.querySelector(
      ".agpa-context-pill, [data-testid=context-usage-indicator]:not([data-agpa-native-context-hidden])",
    );
    if (ctxPill && !ctxPill.hidden && ctxPill.getClientRects().length) {
      leftBaseW += ctxPill.getBoundingClientRect().width + 4;
    }

    const subagent = footer.querySelector("[data-agpa-footer-subagent]");
    const hasSubagent = Boolean(
      subagent && !subagent.hidden && subagent.getClientRects().length,
    );
    const subagentText = hasSubagent ? (subagent.textContent || "").trim() : "";
    if (hasSubagent && subagentText) {
      const rectW = subagent.getBoundingClientRect().width;
      let extraClip = 0;
      for (const sp of subagent.querySelectorAll("span")) {
        if (sp.scrollWidth > sp.clientWidth + 1) {
          extraClip = Math.max(extraClip, sp.scrollWidth - sp.clientWidth);
        }
      }
      const measuredW = Math.max(subagent.scrollWidth || 0, rectW + extraClip);
      if (
        extraClip === 0 &&
        (subagent.scrollWidth || 0) <= subagent.clientWidth + 1 &&
        measuredW > 0
      ) {
        subagentWidthCache.set(subagentText, Math.ceil(measuredW));
      }
    }
    const fullSubagentW = hasSubagent
      ? subagentWidthCache.get(subagentText) ||
        Math.max(48, 30 + estimateTextWidth(subagentText))
      : 0;

    const rightFullW = (hasSubagent ? fullSubagentW + 4 : 0) + tailW;
    const singleRowFullW =
      leftBaseW + (hasSpeed ? fullSpeedW + 4 : 0) + rightFullW + 14;
    const singleRowCompactSpeedW =
      leftBaseW + (hasSpeed ? 26 + 4 : 0) + rightFullW + 14;

    let nextTwoRow;
    let nextSpeedCompact;
    if (availW >= singleRowFullW + (wasTwoRow ? 12 : 0)) {
      nextTwoRow = false;
      nextSpeedCompact = false;
      footer.style.removeProperty("--agpa-row2-reserve");
    } else if (hasSubagent) {
      nextTwoRow = true;
      nextSpeedCompact =
        hasSpeed &&
        availW < leftBaseW + fullSpeedW + (wasSpeedCompact ? 16 : 6);
      footer.style.setProperty(
        "--agpa-row2-reserve",
        Math.ceil(tailW + 14) + "px",
      );
    } else if (
      hasSpeed &&
      availW >= singleRowCompactSpeedW + (wasTwoRow ? 12 : 0)
    ) {
      nextTwoRow = false;
      nextSpeedCompact = true;
      footer.style.removeProperty("--agpa-row2-reserve");
    } else {
      nextTwoRow = true;
      nextSpeedCompact =
        hasSpeed &&
        availW < leftBaseW + fullSpeedW + (wasSpeedCompact ? 16 : 6);
      footer.style.setProperty(
        "--agpa-row2-reserve",
        Math.ceil(tailW + 14) + "px",
      );
    }

    footer.toggleAttribute("data-agpa-footer-two-row", nextTwoRow);
    footer.toggleAttribute("data-agpa-speed-compact", nextSpeedCompact);

    const tierKey = `sub|${nextTwoRow ? 2 : 1}|${nextSpeedCompact ? "sc" : "sf"}`;
    commitFooterFlip(footer, tierKey, animate, prevState);
  }
  function syncFooterDensity(footer, animate = false) {
    if (!footer?.isConnected) return;
    const permission = footer.querySelector("[data-agpa-footer-permission]");
    const model = footer.querySelector("[data-agpa-footer-model]");
    if (!model) {
      if (footer.getAttribute("data-agpa-composer-footer") === "subagent") {
        syncSubagentFooterDensity(footer, animate);
        return;
      }
      footer.style.removeProperty("--agpa-row2-reserve");
      return;
    }
    const cs = getComputedStyle(footer);
    const availW =
      footer.clientWidth -
      (parseFloat(cs.paddingLeft) || 0) -
      (parseFloat(cs.paddingRight) || 0);
    if (availW <= 0) return;

    const prevState = footerFlipState.get(footer);
    const selection = selectedModel(model);
    const modelKey = modelSelectionKey(selection);
    const wasModelCompact = model.hasAttribute("data-agpa-model-compact-mode");

    const tails = [
      ...footer.querySelectorAll("[data-agpa-footer-tail]"),
    ].filter((n) => !n.hidden && n.getClientRects().length);
    const tailW =
      tails.reduce((sum, n) => sum + n.getBoundingClientRect().width, 0) +
      Math.max(0, tails.length - 1) * 4;

    const labelText = permission ? (permission.textContent || "").trim() : "";
    const hasPerm = Boolean(permission && labelText);
    const isPermExpanded = Boolean(
      permission &&
      (availW > 400
        ? !permission.hasAttribute("data-agpa-perm-compact")
        : permission.hasAttribute("data-agpa-perm-expanded")),
    );
    const curPermW = permission ? permission.getBoundingClientRect().width : 0;
    if (hasPerm && isPermExpanded && curPermW > 36) {
      permWidthCache.set(labelText, Math.ceil(curPermW));
    }

    const wasTwoRow = footer.hasAttribute("data-agpa-footer-two-row");
    const wasSpeedCompact = footer.hasAttribute("data-agpa-speed-compact");
    const speedPill = footer.querySelector(".agpa-speed-pill");
    const hasSpeed = Boolean(
      speedPill && !speedPill.hidden && speedPill.getClientRects().length,
    );
    const speedValText =
      speedPill?.querySelector(".agpa-speed-pill-val")?.textContent.trim() ||
      "";
    if (hasSpeed && !wasSpeedCompact) {
      const curSpeedW = speedPill.getBoundingClientRect().width;
      if (curSpeedW > 34) {
        speedWidthCache.set(speedValText || "default", Math.ceil(curSpeedW));
      }
    }
    const fullSpeedW = hasSpeed
      ? speedWidthCache.get(speedValText || "default") ||
        Math.max(40, 26 + estimateTextWidth(speedValText) + 14)
      : 0;

    let leftBaseW = 0;
    const leftNodes = [];
    const addBtn = footer.querySelector(
      "button:not([data-agpa-effort-ui]):not([data-agpa-model-ui]):not([data-agpa-footer-model]):not([data-agpa-footer-permission]):not([data-agpa-context-budget]):not([data-agpa-speed-pill])",
    );
    if (
      addBtn &&
      !addBtn.closest("[data-agpa-footer-tail]") &&
      !addBtn.hidden &&
      addBtn.getClientRects().length
    ) {
      leftNodes.push(addBtn);
    }
    const multiAgent = footer.querySelector(".agpa-multi-agent");
    if (multiAgent && !multiAgent.hidden && multiAgent.getClientRects().length)
      leftNodes.push(multiAgent);
    const ctxPill = footer.querySelector(
      ".agpa-context-pill, [data-testid=context-usage-indicator]:not([data-agpa-native-context-hidden])",
    );
    if (ctxPill && !ctxPill.hidden && ctxPill.getClientRects().length)
      leftNodes.push(ctxPill);
    for (const node of leftNodes) {
      leftBaseW += node.getBoundingClientRect().width + 4;
    }

    if (!wasModelCompact && modelKey) {
      const modelRectW = model.getBoundingClientRect().width;
      let extraClip = 0;
      for (const sp of model.querySelectorAll("span")) {
        if (sp.scrollWidth > sp.clientWidth + 1) {
          extraClip = Math.max(extraClip, sp.scrollWidth - sp.clientWidth);
        }
      }
      const measuredModelW = Math.max(
        model.scrollWidth || 0,
        modelRectW + extraClip,
      );
      if (
        extraClip === 0 &&
        (model.scrollWidth || 0) <= model.clientWidth + 1 &&
        measuredModelW > 0
      ) {
        modelWidthCache.set(modelKey, Math.ceil(measuredModelW));
      }
    }

    const fullModelW =
      modelWidthCache.get(modelKey) || estimateFullModelWidth(selection);
    const fullPermW = hasPerm
      ? permWidthCache.get(labelText) ||
        Math.max(curPermW, 28) + estimatePermExtra(labelText)
      : 0;
    const compactPermW = hasPerm ? Math.min(Math.max(curPermW, 24), 32) : 0;

    const singleRowRightW = fullModelW + (hasPerm ? fullPermW + 4 : 0) + tailW;
    const singleRowFullW =
      leftBaseW + (hasSpeed ? fullSpeedW + 4 : 0) + singleRowRightW + 18;

    let nextTwoRow;
    let nextSpeedCompact;
    let nextPermExpanded;
    let nextPermCompact;
    let nextModelCompact;

    if (availW >= singleRowFullW + (wasTwoRow ? 12 : 0)) {
      // Single row with full speed value visible
      nextTwoRow = false;
      nextSpeedCompact = false;
      nextPermExpanded = availW <= 400 && hasPerm;
      nextPermCompact = false;
      nextModelCompact = false;
      footer.style.removeProperty("--agpa-row2-reserve");
    } else {
      // Directly switch to two balanced rows when single row runs out of space:
      // 2 rows -> collapse "自动" -> shorten model prefix (keep effort) -> ellipsize model name
      nextTwoRow = true;
      nextSpeedCompact =
        hasSpeed &&
        availW < leftBaseW + fullSpeedW + (wasSpeedCompact ? 16 : 6);
      const gapBudget = hasPerm ? 14 : 10;
      let permReserve;
      // Tier 0: full model + full permission label
      const tier0Margin = isPermExpanded ? 4 : 14;
      if (
        hasPerm &&
        availW >= fullModelW + fullPermW + tailW + gapBudget + tier0Margin
      ) {
        nextPermExpanded = availW <= 400;
        nextPermCompact = false;
        nextModelCompact = false;
        permReserve = fullPermW;
      } else if (
        // Tier 1: collapse permission label first ("自动" -> shield only), keep full model
        availW >=
        fullModelW +
          compactPermW +
          tailW +
          gapBudget +
          (wasModelCompact ? 12 : 2)
      ) {
        nextPermExpanded = false;
        nextPermCompact = hasPerm;
        nextModelCompact = false;
        permReserve = compactPermW;
      } else {
        // Tier 2 & 3: keep permission compact, shorten model prefix (e.g. Neon / Orc Neon / Opus),
        // keep effort unclipped, and ellipsize only the model name if still tight.
        nextPermExpanded = false;
        nextPermCompact = hasPerm;
        nextModelCompact = true;
        permReserve = compactPermW;
      }
      footer.style.setProperty(
        "--agpa-row2-reserve",
        Math.ceil(permReserve + tailW + gapBudget) + "px",
      );
    }

    footer.toggleAttribute("data-agpa-footer-two-row", nextTwoRow);
    footer.toggleAttribute("data-agpa-speed-compact", nextSpeedCompact);
    if (permission) {
      permission.toggleAttribute("data-agpa-perm-expanded", nextPermExpanded);
      permission.toggleAttribute("data-agpa-perm-compact", nextPermCompact);
    }
    syncCompactModelLabel(model, selection, nextModelCompact);

    const tierKey = `${nextTwoRow ? 2 : 1}|${nextSpeedCompact ? "sc" : "sf"}|${nextPermExpanded ? "pe" : nextPermCompact ? "pc" : "pn"}|${nextModelCompact ? "mc" : "mf"}`;
    commitFooterFlip(footer, tierKey, animate, prevState);
  }
  function scheduleFooterDensity() {
    if (footerDensityRaf || stopped) return;
    footerDensityRaf = requestAnimationFrame(() => {
      footerDensityRaf = 0;
      if (stopped) return;
      for (const footer of document.querySelectorAll(
        "[data-agpa-composer-footer]",
      )) {
        syncFooterDensity(footer, true);
      }
    });
  }
  const footerResizeObserver =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => scheduleFooterDensity())
      : null;

  function apply() {
    scheduled = false;
    if (stopped) return;
    let hasOrchestratorActive = false;
    let hasAnyTrigger = false;
    const activeFooters = new Set();
    for (const trigger of document.querySelectorAll(
      "[data-testid=model-selector-trigger]",
    )) {
      hasAnyTrigger = true;
      const selection = selectedModel(trigger);
      if (isOrchestratorSelection(selection)) hasOrchestratorActive = true;
      const permission = (() => {
        let root = trigger.parentElement;
        while (root && !root.classList.contains("@container/input-footer"))
          root = root.parentElement;
        return root?.querySelector(
          "[data-testid=permissions-selector-trigger]",
        );
      })();
      const layout = rules.layoutFor(trigger, permission);
      if (layout) {
        activeFooters.add(layout.footer);
        if (layout.footer.getAttribute("data-agpa-composer-footer") !== "") {
          layout.footer.setAttribute("data-agpa-composer-footer", "");
        }
        for (const node of layout.footer.querySelectorAll(
          "[data-agpa-footer-subagent]",
        )) {
          node.removeAttribute("data-agpa-footer-subagent");
        }
        const nextFlat = new Set(layout.flatten);
        for (const node of layout.footer.querySelectorAll(
          "[data-agpa-footer-flat]",
        )) {
          if (!nextFlat.has(node))
            node.removeAttribute("data-agpa-footer-flat");
        }
        for (const node of layout.flatten) mark(node, "data-agpa-footer-flat");
        const nextTail = new Set(layout.tail);
        for (const node of layout.footer.querySelectorAll(
          "[data-agpa-footer-tail]",
        )) {
          if (!nextTail.has(node)) {
            node.removeAttribute("data-agpa-footer-tail");
            node.removeAttribute("data-agpa-footer-tail-start");
          }
        }
        let tailStarted = false;
        let tailButtons = 0;
        for (const node of layout.tail) {
          mark(node, "data-agpa-footer-tail");
          if (!node.hidden) {
            tailButtons += node.matches?.("button")
              ? 1
              : node.querySelectorAll?.("button:not([hidden])").length || 0;
          }
          if (!tailStarted && !node.hidden) {
            mark(node, "data-agpa-footer-tail-start");
            tailStarted = true;
          } else {
            node.removeAttribute("data-agpa-footer-tail-start");
          }
        }
        layout.footer.toggleAttribute(
          "data-agpa-footer-busy",
          tailButtons >= 3,
        );
        mark(trigger, "data-agpa-footer-model");
        if (permission) mark(permission, "data-agpa-footer-permission");
        if (!layout.footer.querySelector(":scope > [data-agpa-footer-break]")) {
          layout.footer.append(
            element("span", {
              "data-agpa-footer-break": "",
              "aria-hidden": "true",
            }),
          );
        }
        if (footerResizeObserver && !observedFooters.has(layout.footer)) {
          observedFooters.add(layout.footer);
          footerResizeObserver.observe(layout.footer);
        }
      }
      syncSwarm(trigger);
      paintTriggerEffort(trigger, selection);
      if (layout) syncFooterDensity(layout.footer);
    }
    for (const candidate of document.querySelectorAll(
      '.agy-composer-footer, [class*="@container/input-footer"]',
    )) {
      if (activeFooters.has(candidate)) continue;
      const layout = subagentLayoutFor(candidate);
      if (!layout) continue;
      activeFooters.add(layout.footer);
      if (
        layout.footer.getAttribute("data-agpa-composer-footer") !== "subagent"
      ) {
        layout.footer.setAttribute("data-agpa-composer-footer", "subagent");
      }
      for (const staleAttr of [
        "data-agpa-footer-model",
        "data-agpa-footer-permission",
        "data-agpa-perm-expanded",
        "data-agpa-perm-compact",
        "data-agpa-model-compact-mode",
      ]) {
        for (const node of layout.footer.querySelectorAll(`[${staleAttr}]`)) {
          node.removeAttribute(staleAttr);
        }
      }
      const nextFlat = new Set(layout.flatten);
      for (const node of layout.footer.querySelectorAll(
        "[data-agpa-footer-flat]",
      )) {
        if (!nextFlat.has(node)) node.removeAttribute("data-agpa-footer-flat");
      }
      for (const node of layout.flatten) mark(node, "data-agpa-footer-flat");
      const nextTail = new Set(layout.tail);
      for (const node of layout.footer.querySelectorAll(
        "[data-agpa-footer-tail]",
      )) {
        if (!nextTail.has(node)) {
          node.removeAttribute("data-agpa-footer-tail");
          node.removeAttribute("data-agpa-footer-tail-start");
        }
      }
      let tailStarted = false;
      let tailButtons = 0;
      for (const node of layout.tail) {
        mark(node, "data-agpa-footer-tail");
        if (!node.hidden) {
          tailButtons += node.matches?.("button")
            ? 1
            : node.querySelectorAll?.("button:not([hidden])").length || 0;
        }
        if (!tailStarted && !node.hidden) {
          mark(node, "data-agpa-footer-tail-start");
          tailStarted = true;
        } else {
          node.removeAttribute("data-agpa-footer-tail-start");
        }
      }
      layout.footer.toggleAttribute("data-agpa-footer-busy", tailButtons >= 3);
      for (const node of layout.footer.querySelectorAll(
        "[data-agpa-footer-subagent]",
      )) {
        if (node !== layout.subagent) {
          node.removeAttribute("data-agpa-footer-subagent");
        }
      }
      if (layout.subagent) mark(layout.subagent, "data-agpa-footer-subagent");
      if (!layout.footer.querySelector(":scope > [data-agpa-footer-break]")) {
        layout.footer.append(
          element("span", {
            "data-agpa-footer-break": "",
            "aria-hidden": "true",
          }),
        );
      }
      if (footerResizeObserver && !observedFooters.has(layout.footer)) {
        observedFooters.add(layout.footer);
        footerResizeObserver.observe(layout.footer);
      }
      syncSubagentFooterDensity(layout.footer);
    }
    for (const footer of document.querySelectorAll(
      "[data-agpa-composer-footer]",
    )) {
      if (activeFooters.has(footer)) continue;
      footer.removeAttribute("data-agpa-composer-footer");
      footer.removeAttribute("data-agpa-footer-busy");
      footer.removeAttribute("data-agpa-footer-two-row");
      footer.removeAttribute("data-agpa-speed-compact");
      footer.style.removeProperty("--agpa-row2-reserve");
      for (const attr of [
        "data-agpa-footer-flat",
        "data-agpa-footer-tail",
        "data-agpa-footer-tail-start",
        "data-agpa-footer-model",
        "data-agpa-footer-subagent",
        "data-agpa-footer-permission",
      ]) {
        for (const node of footer.querySelectorAll(`[${attr}]`)) {
          node.removeAttribute(attr);
        }
      }
      for (const br of footer.querySelectorAll(
        ":scope > [data-agpa-footer-break]",
      )) {
        br.remove();
      }
      footerFlipState.delete(footer);
      if (footerResizeObserver && observedFooters.has(footer)) {
        observedFooters.delete(footer);
        footerResizeObserver.unobserve(footer);
      }
    }
    for (const [trigger, control] of swarmControls) {
      if (trigger.isConnected && swarm.editorFor(trigger)) continue;
      control.group.remove();
      control.menu.remove();
      control.error?.remove();
      swarmControls.delete(trigger);
    }
    syncFromVisibleSettings();
    hideNativeEfforts();
    syncPanelSession();
    const canProbeSettings =
      !settingsProbed &&
      !panelSession?.panel?.isConnected &&
      !document.querySelector("[data-testid=model-selector-panel]") &&
      !document.querySelector("[role=dialog]");
    if (canProbeSettings && hasOrchestratorActive) {
      scheduleSettingsProbe(120);
    } else if (
      canProbeSettings &&
      hasAnyTrigger &&
      !settingsAutoProbeAttempted &&
      !orchestratorSettings.orchestrator.model &&
      !orchestratorSettings.executor.model
    ) {
      settingsAutoProbeAttempted = true;
      scheduleSettingsProbe(350);
    }
  }
  function schedule() {
    if (!scheduled && !stopped) {
      scheduled = true;
      queueMicrotask(apply);
    }
  }

  const modes = [
    { id: "swarm", icon: "🐝", label: "Swarm" },
    { id: "boost", icon: "🚀", label: "Boost" },
    { id: "teamwork", image: teamworkIcon, label: "Teamwork" },
  ];
  function modeIcon(mode) {
    return mode.image
      ? element("img", { src: mode.image, alt: "", width: "16", height: "16" })
      : document.createTextNode(mode.icon || "");
  }
  function syncSwarm(trigger) {
    if (!swarm.editorFor(trigger)) return;
    let control = swarmControls.get(trigger);
    if (!control) {
      const group = element("div", { class: "agpa-multi-agent" });
      const button = element("button", {
        type: "button",
        class: "agpa-swarm-trigger",
        "data-agpa-swarm-trigger": "",
      });
      const glyph = element("span", {
        class: "agpa-mode-icon",
        "aria-hidden": "true",
      });
      button.append(glyph);
      const arrow = element("button", {
        type: "button",
        class: "agpa-multi-agent-arrow",
        "aria-label": t("Multi-agent modes"),
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        title: t("Multi-agent modes"),
      });
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 12 12");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("d", "M3 4.5 6 7.5 9 4.5");
      svg.append(path);
      arrow.append(svg);
      const menu = element("div", {
        class: "agpa-multi-agent-menu",
        popover: "auto",
        role: "menu",
        "aria-label": t("Multi-agent modes"),
      });
      const heading = element(
        "div",
        {
          class: "agpa-multi-agent-heading",
          "aria-hidden": "true",
        },
        t("Multi-agent modes"),
      );
      menu.append(heading);
      const rows = [];
      menu.id = "agpa-modes-" + crypto.randomUUID();
      arrow.setAttribute("popoverTarget", menu.id);
      arrow.setAttribute("aria-controls", menu.id);
      function positionMenu() {
        const rect = arrow.getBoundingClientRect();
        menu.style.left =
          Math.max(
            8,
            Math.min(
              rect.right - menu.offsetWidth,
              innerWidth - menu.offsetWidth - 8,
            ),
          ) + "px";
        menu.style.top =
          (rect.top >= menu.offsetHeight + 8
            ? rect.top - menu.offsetHeight - 6
            : Math.min(rect.bottom + 6, innerHeight - menu.offsetHeight - 8)) +
          "px";
      }
      menu.addEventListener("beforetoggle", (event) => {
        if (event.newState === "open") closeBridge();
      });
      menu.addEventListener("toggle", () => {
        const open = menu.matches(":popover-open");
        arrow.setAttribute("aria-expanded", String(open));
        if (open) {
          positionMenu();
          if (!menu.contains(document.activeElement)) {
            (menu.querySelector('[aria-checked="true"]') || rows[0]).focus();
          }
        }
      });
      menu.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          menu.hidePopover();
          arrow.focus();
          return;
        }
        const index = rows.indexOf(document.activeElement);
        if (event.key === "ArrowDown") rows[(index + 1) % rows.length].focus();
        else if (event.key === "ArrowUp")
          rows[(index + rows.length - 1) % rows.length].focus();
        else if (event.key === "Home") rows[0].focus();
        else if (event.key === "End") rows.at(-1).focus();
        else return;
        event.preventDefault();
        event.stopPropagation();
      });
      async function toggle(mode) {
        if (modeBusy) return;
        if (menu.matches(":popover-open")) menu.hidePopover();
        closeBridge();
        modeBusy = trigger;
        control.error?.remove();
        control.error = null;
        schedule();
        try {
          const changed = await swarm
            .set(trigger, !swarm.active(trigger, mode), mode)
            .catch(() => false);
          if (changed || !button.isConnected) return;
          control.error = element(
            "span",
            { role: "status", class: "agpa-swarm-error" },
            t("Could not change the mode. Use /{mode} in the message input.", {
              mode,
            }),
          );
          group.after(control.error);
        } finally {
          modeBusy = null;
          schedule();
        }
      }
      for (const mode of modes) {
        const item = element("button", {
          type: "button",
          role: "menuitemcheckbox",
          "aria-checked": "false",
          "data-mode": mode.id,
        });
        const icon = element("span", {
          class: "agpa-mode-icon",
          "aria-hidden": "true",
        });
        icon.append(modeIcon(mode));
        item.append(icon, mode.label);
        item.addEventListener("click", () => toggle(mode.id));
        rows.push(item);
        menu.append(item);
      }
      control = {
        group,
        button,
        glyph,
        arrow,
        menu,
        positionMenu,
        rows,
        displayedMode: null,
        error: null,
      };
      swarmControls.set(trigger, control);
      group.append(button, arrow);
      trigger.after(group);
      document.body.append(menu);
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      button.addEventListener("click", () => toggle(control.displayedMode.id));
    }
    const active = modes.find(({ id }) => swarm.active(trigger, id));
    const displayed = active || modes[0];
    if (control.displayedMode !== displayed) {
      control.displayedMode = displayed;
      control.glyph.replaceChildren(modeIcon(displayed));
      control.button.setAttribute("aria-label", displayed.label);
      control.button.title = displayed.label + " (/" + displayed.id + ")";
    }
    const menuLabel = t("Multi-agent modes");
    const heading = control.menu.firstElementChild;
    if (heading.textContent !== menuLabel) {
      heading.textContent = menuLabel;
      control.menu.setAttribute("aria-label", menuLabel);
      control.arrow.setAttribute("aria-label", menuLabel);
      control.arrow.title = menuLabel;
    }
    const pressed = String(Boolean(active));
    if (control.button.getAttribute("aria-pressed") !== pressed)
      control.button.setAttribute("aria-pressed", pressed);
    for (const item of control.rows)
      item.setAttribute(
        "aria-checked",
        String(swarm.active(trigger, item.dataset.mode)),
      );
    control.arrow.toggleAttribute(
      "data-active",
      Boolean(active && active.id !== "swarm"),
    );
    control.arrow.disabled = control.button.disabled =
      trigger.disabled || Boolean(modeBusy);
    control.button.toggleAttribute("aria-busy", modeBusy === trigger);
  }

  function outsidePointerDown(event) {
    const target = event.target;
    if (!(target instanceof Node)) return;
    // Never let a stale background bridge hide/block a real user click on triggers or Settings.
    if (!bypass && settingsBridgeSession) {
      if (
        target.closest?.(
          "[data-testid=model-selector-trigger],[data-testid=settings-button]",
        )
      ) {
        abortSettingsBridge();
        return;
      }
    }
    if (
      !bypass &&
      bridgeSession &&
      target.closest?.("[data-testid=model-selector-trigger]")
    ) {
      closeBridge({ native: false });
      return;
    }
    const current = panelSession;
    if (!current || !current.panel?.isConnected || current.committing) return;
    if (current.panel.contains(target) || target.closest?.("[role=menu]"))
      return;
    if (current.trigger?.contains(target)) {
      if (hasPendingChange(current)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        suppressTriggerClick = current.trigger;
        clearTimeout(suppressTriggerTimer);
        suppressTriggerTimer = setTimeout(() => {
          suppressTriggerClick = null;
        }, 400);
        commitPanelSession(current, { focusTrigger: true });
      }
      return;
    }
    // Clicking outside the model panel commits any previewed reasoning effort change cleanly.
    if (hasPendingChange(current)) {
      const targetOption = current.options[current.pendingIndex];
      const orchNeedsBridge =
        Boolean(current.origin?.masterSummary) &&
        ((Boolean(current.orchPendingModel) &&
          current.orchPendingModel !==
            (current.orchInitialModel ||
              current.master ||
              current.origin.master)) ||
          (Boolean(current.orchPendingEffort) &&
            current.orchPendingEffort !==
              (current.orchInitialEffort || current.activeLevel)));
      const needsBridge =
        orchNeedsBridge || (!current.isOrch && !targetOption?.row?.isConnected);
      if (needsBridge) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      commitPanelSession(current, { nativeClosing: !needsBridge });
    }
  }

  function click(event) {
    if (bypass) return;
    const clickedTrigger = event.target.closest?.(
      "[data-testid=model-selector-trigger]",
    );
    if (clickedTrigger && suppressTriggerClick === clickedTrigger) {
      suppressTriggerClick = null;
      clearTimeout(suppressTriggerTimer);
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (
      !clickedTrigger &&
      event.target.closest?.("[data-agpa-model-ui],[data-agpa-effort-ui]")
    )
      return;
    if (bridgeSession) {
      if (clickedTrigger) closeBridge({ native: false });
      else return;
    }
    if (settingsBridgeSession) {
      if (
        clickedTrigger ||
        event.target.closest?.("[data-testid=settings-button]")
      ) {
        abortSettingsBridge();
      } else {
        return;
      }
    }
    // Passively mirror manual Settings -> Models Orchestrator/Executor changes.
    if (
      document.querySelector("[role=dialog]") &&
      event.target.closest?.(
        "[role=dialog],[data-testid=orchestrator-picker-row],[data-testid=orchestrator-picker-effort]",
      )
    ) {
      setTimeout(() => syncFromVisibleSettings(), 120);
    }
    // Clicking the trigger while a pending effort change exists commits and closes.
    if (
      clickedTrigger &&
      panelSession?.trigger === clickedTrigger &&
      hasPendingChange(panelSession)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      commitPanelSession(panelSession, { focusTrigger: true });
      return;
    }

    // Selecting an Orchestrator master row honors the Settings-configured effort
    // shown on the Orchestrator row instead of falling back to the model's default.
    const masterRow = composerOrchestratorRow(event.target);
    if (
      masterRow &&
      masterRow.getAttribute("aria-disabled") !== "true" &&
      !masterRow.hasAttribute("data-disabled")
    ) {
      if (panelSession) {
        panelSession.pendingIndex = null;
        panelSession.orchPendingModel = null;
        panelSession.orchPendingEffort = null;
        panelSession.execPendingModel = null;
        panelSession.execPendingEffort = null;
        clearPreview(panelSession.trigger);
      }
      const settingsTarget = orchestratorSettingsEffort(masterRow);
      if (settingsTarget) {
        const trigger =
          document.querySelector(
            "[data-testid=model-selector-trigger][aria-expanded=true]",
          ) || document.querySelector("[data-testid=model-selector-trigger]");
        if (trigger) {
          event.preventDefault();
          event.stopImmediatePropagation();
          commitMasterSelection(
            trigger,
            masterRow,
            settingsTarget.master,
            settingsTarget.label,
          )
            .then((ok) => {
              if (!ok && masterRow.isConnected) clickBypass(masterRow);
            })
            .catch(() => {});
          return;
        }
      }
    }

    const option =
      event.target.closest?.("[data-testid=model-selector-effort-option]") ||
      event.target
        .closest?.("[role=menuitemradio]")
        ?.querySelector("[data-testid=model-selector-effort-option]");
    if (option) {
      const menu = option.closest("[role=menu]"),
        group = document.getElementById(menu?.getAttribute("aria-labelledby"));
      const base = group?.querySelector(
        "[data-testid=model-selector-effort-group]",
      )?.dataset.modelBase;
      if (base && !option.closest("[aria-disabled=true],[data-disabled]"))
        setTimeout(() => {
          const trigger = [
            ...document.querySelectorAll(
              "[data-testid=model-selector-trigger]",
            ),
          ].find((node) => selectedModel(node)?.base === base);
          if (selectedModel(trigger)?.effortLabel === option.textContent.trim())
            remember(base, option.dataset.effort).catch(() => {});
        }, 80);
      return;
    }

    const clickedRow = event.target.closest?.(
      "[data-testid=model-selector-panel] [role=menuitem]",
    );
    if (clickedRow && panelSession?.panel?.contains(clickedRow)) {
      const rowBase =
        clickedRow.querySelector("[data-testid=model-selector-effort-group]")
          ?.dataset.modelBase ||
        clickedRow
          .querySelector("[data-testid=model-selector-item]")
          ?.textContent?.trim();
      const sameRow =
        (rowBase && rowBase === panelSession.base) ||
        clickedRow.getAttribute("aria-checked") === "true";
      if (sameRow && hasPendingChange(panelSession)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        commitPanelSession(panelSession, { focusTrigger: true });
        return;
      }
      // Selecting another model discards any uncommitted effort preview on the old model
      panelSession.pendingIndex = null;
      panelSession.orchPendingModel = null;
      panelSession.orchPendingEffort = null;
      panelSession.execPendingModel = null;
      panelSession.execPendingEffort = null;
      clearPreview(panelSession.trigger);
    }

    const group = event.target.closest?.("[role=menuitem][aria-haspopup=menu]");
    const base = group?.querySelector(
        "[data-testid=model-selector-effort-group]",
      )?.dataset.modelBase,
      preferred = base && saved(base);
    if (
      !preferred ||
      unsupported.has(base) ||
      group.getAttribute("aria-disabled") === "true" ||
      group.hasAttribute("data-disabled")
    )
      return;
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger][aria-expanded=true]",
    );
    if (!trigger) return;
    const origin = selectedModel(trigger);
    if (!origin) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    commitViaBridge(
      trigger,
      base,
      origin,
      { value: preferred },
      {
        preferred: true,
        group,
      },
    )
      .then((ok) => {
        if (!ok && group.isConnected) clickBypass(group);
      })
      .catch(() => {});
  }

  // The host's click selects the master with its native effort. Only the
  // embedded dock should open the third level of the picker.
  const masterRowSelector = "[data-testid=orchestrator-picker-row]";
  function composerOrchestratorRow(target) {
    const row = target?.closest?.(masterRowSelector);
    if (!row) return null;
    const menu = row.closest("[role=menu]");
    const ownerId = menu?.getAttribute("aria-labelledby");
    const owner = ownerId ? document.getElementById(ownerId) : null;
    if (
      owner?.matches("[data-testid=model-selector-orchestrator]") ||
      (!owner && document.querySelector("[data-testid=model-selector-panel]"))
    )
      return row;
    return null;
  }
  const masterHoverEvents = [
    "pointerover",
    "pointerenter",
    "pointermove",
    "mouseover",
    "mouseenter",
    "mousemove",
  ];
  function suppressMasterHover(event) {
    if (
      !bridgeSession &&
      !panelSession?.probing &&
      composerOrchestratorRow(event.target)
    )
      event.stopImmediatePropagation();
  }

  function keyboard(event) {
    if (
      !bypass &&
      !settingsBridgeSession &&
      !bridgeSession &&
      !panelSession?.probing &&
      event.isTrusted
    ) {
      lastKeyTime = Date.now();
    }
    const master =
      !bridgeSession &&
      !panelSession?.probing &&
      composerOrchestratorRow(event.target);
    if (master && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const submenuKey =
        getComputedStyle(master).direction === "rtl"
          ? "ArrowLeft"
          : "ArrowRight";
      if ([submenuKey, "Enter", " "].includes(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (
          event.key !== submenuKey &&
          !event.repeat &&
          !master.matches("[aria-disabled=true],[data-disabled]")
        )
          master.click();
        return;
      }
    }

    const current = panelSession;
    if (current?.section?.isConnected) {
      const inEffort = Boolean(event.target.closest?.("[data-agpa-effort-ui]"));
      if (event.key === "Escape") {
        if (hasPendingChange(current)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          commitPanelSession(current, { focusTrigger: true });
          return;
        }
        if (inEffort) {
          event.preventDefault();
          event.stopImmediatePropagation();
          const trigger = current.trigger;
          destroyPanelSession(current);
          if (trigger?.getAttribute("aria-expanded") === "true")
            clickBypass(trigger);
          queueMicrotask(() => trigger?.isConnected && trigger.focus());
          return;
        }
      }
      if (inEffort && event.key === "Enter") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (hasPendingChange(current)) {
          commitPanelSession(current, { focusTrigger: true });
        } else {
          const trigger = current.trigger;
          destroyPanelSession(current);
          if (trigger?.getAttribute("aria-expanded") === "true")
            clickBypass(trigger);
          queueMicrotask(() => trigger?.isConnected && trigger.focus());
        }
        return;
      }
      if (
        inEffort &&
        event.target.matches?.("input[type=range]") &&
        [
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "Home",
          "End",
        ].includes(event.key)
      ) {
        event.stopImmediatePropagation();
        return;
      }
    }

    // CSS ordering does not change DOM Tab order. Match the visible toolbar order.
    if (event.key !== "Tab" || event.ctrlKey || event.altKey || event.metaKey)
      return;
    const footer = event.target.closest?.("[data-agpa-composer-footer]");
    if (!footer || document.querySelector("[role=menu][data-open]")) return;
    const buttons = [...footer.querySelectorAll("button:not(:disabled)")]
      .filter((node) => node.tabIndex >= 0 && node.getClientRects().length)
      .sort(
        (a, b) =>
          a.getBoundingClientRect().top - b.getBoundingClientRect().top ||
          a.getBoundingClientRect().left - b.getBoundingClientRect().left,
      );
    const index = buttons.indexOf(event.target),
      next = index + (event.shiftKey ? -1 : 1);
    if (index >= 0 && next >= 0 && next < buttons.length) {
      event.preventDefault();
      event.stopImmediatePropagation();
      buttons[next].focus();
    }
  }

  const style = element("style");
  style.textContent = `
  [data-agpa-composer-footer]{container-name:input-footer;container-type:inline-size;align-items:center!important;justify-content:flex-start!important;gap:4px!important;flex-wrap:wrap}
  [data-agpa-footer-flat]{display:contents!important}
  [data-agpa-footer-break]{display:none}
  [data-agpa-footer-model]{order:20;margin-inline-start:auto!important;height:28px!important;display:inline-flex!important;align-items:center!important;gap:5px!important;color:var(--foreground,#0a0a0c)!important;font-size:12px!important;line-height:16px!important;font-weight:500;max-width:min(56%,360px)!important;min-width:0;white-space:nowrap!important;overflow:hidden}
  [data-agpa-footer-subagent]{order:20;margin-inline-start:auto!important;height:28px!important;display:inline-flex!important;align-items:center!important;gap:4px!important;padding:0 6px!important;color:var(--muted-foreground,#71717a);font-size:12px!important;line-height:16px!important;font-weight:500;max-width:min(48%,220px)!important;min-width:0!important;white-space:nowrap!important;overflow:hidden!important}
  [data-agpa-footer-subagent] > :is(svg,img,[data-icon],.material-symbols,.material-icons,[class*=icon]){flex-shrink:0!important}
  [data-agpa-footer-subagent] > span:last-of-type{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  [data-agpa-composer-footer="subagent"] div:empty{display:none!important}
  [data-agpa-footer-permission]{order:25;flex-shrink:0}
  [data-agpa-footer-tail]{order:40;flex-shrink:0}
  [data-agpa-composer-footer]:not(:has([data-agpa-footer-model],[data-agpa-footer-subagent])) [data-agpa-footer-tail-start]{margin-inline-start:auto!important}
  [data-agpa-composer-footer][data-agpa-speed-compact] .agpa-multi-agent-arrow{width:16px!important}
  [data-agpa-composer-footer][data-agpa-speed-compact] .agpa-speed-pill{width:26px!important;padding:0!important;gap:0!important}
  [data-agpa-composer-footer][data-agpa-speed-compact] .agpa-speed-pill-val{display:none!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row] .agpa-context-pill,
  [data-agpa-composer-footer][data-agpa-footer-two-row] [data-testid=context-usage-indicator]:not([data-agpa-native-context-hidden]){margin-inline-start:auto!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row]:not(:has(.agpa-context-pill,[data-testid=context-usage-indicator]:not([data-agpa-native-context-hidden]))) .agpa-speed-pill{margin-inline-start:auto!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row] [data-agpa-footer-break]{display:block!important;flex:0 0 100%!important;height:0!important;margin-block:-2px!important;order:18!important;pointer-events:none!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row] [data-agpa-footer-model]{margin-inline-start:0!important;max-width:calc(100% - var(--agpa-row2-reserve,110px))!important;min-width:0!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row] [data-agpa-footer-subagent]{margin-inline-start:0!important;max-width:calc(100% - var(--agpa-row2-reserve,84px))!important;min-width:0!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row]:has([data-agpa-footer-permission]) [data-agpa-footer-model]{max-width:calc(100% - var(--agpa-row2-reserve,178px))!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row] [data-agpa-footer-permission]{margin-inline-start:auto!important}
  [data-agpa-composer-footer][data-agpa-footer-two-row]:not(:has([data-agpa-footer-permission])) [data-agpa-footer-tail-start]{margin-inline-start:auto!important}
  @container input-footer (max-width: 400px){
    .agpa-multi-agent-arrow{width:16px!important}
    [data-agpa-footer-permission][data-agpa-perm-expanded]{width:auto!important;min-width:max-content!important;padding-inline:8px!important;gap:4px!important}
    [data-agpa-footer-permission][data-agpa-perm-expanded] span:not(.sr-only):not([hidden]):not([data-agpa-model-ui]){display:inline!important;animation:agpa-footer-fade .18s cubic-bezier(.22,1,.36,1)}
    [data-agpa-footer-permission][data-agpa-perm-expanded] svg:not(.sr-only):not([hidden]):not([data-agpa-model-ui]){display:inline-block!important}
  }
  @keyframes agpa-footer-fade{from{opacity:0;transform:translateX(-3px)}to{opacity:1;transform:none}}
  [data-agpa-footer-model][data-agpa-model-compact-mode] > span:not([data-agpa-model-ui]):not([data-icon]){display:none!important}
  [data-agpa-footer-model][data-agpa-model-compact-mode] > :is(svg,img,[data-icon]){flex-shrink:0!important}
  [data-agpa-model-compact]{display:inline-flex!important;align-items:center;gap:4px;min-width:0;flex:0 1 auto;overflow:hidden;animation:agpa-footer-fade .18s cubic-bezier(.22,1,.36,1)}
  .agpa-compact-name{min-width:0;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-compact-effort{flex:0 0 auto!important;white-space:nowrap!important}
  [data-agpa-footer-permission][data-agpa-perm-compact]{width:28px!important;padding-inline:0!important;justify-content:center!important}
  [data-agpa-footer-permission][data-agpa-perm-compact] span:not([data-icon]):not(:has(svg)){display:none!important}
  [data-agpa-footer-permission][data-agpa-perm-compact] > svg:last-of-type:not(:first-of-type){display:none!important}
  [data-agpa-footer-permission][data-agpa-perm-compact][aria-disabled=true]::after{display:none!important}
  @media (prefers-reduced-motion:reduce){
    [data-agpa-footer-permission][data-agpa-perm-expanded] span,[data-agpa-model-compact]{animation:none!important}
  }
  [data-agpa-effort-suffix],[data-agpa-effort-preview-hide]{display:none!important}
  [data-agpa-master-label]{color:var(--muted-foreground,#71717a);font-weight:400}
  [data-agpa-effort-tone=neutral]{color:var(--muted-foreground,#71717a);font-weight:500}
  [data-agpa-effort-tone=high]{color:var(--primary,#2563eb)!important;opacity:1!important;font-weight:500}
  [data-agpa-effort-tone=extra]{color:#7c3aed!important;opacity:1!important;font-weight:500}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) [data-agpa-effort-tone=extra]{color:#d4b1ff!important}
  [data-agpa-native-effort-menu]{visibility:hidden!important;pointer-events:none!important}
  :root[data-agpa-effort-probe] [role=menu]:not(:has([data-testid=model-selector-panel])){opacity:0!important;pointer-events:none!important}
  /* The picker mounts before lazy effort submenus. Hide the native level on first paint. */
  [data-testid=model-selector-panel] [data-testid=model-selector-effort-group]+span.shrink-0:not(.rounded-full,[data-tooltip-id]):not(:has(*)),
  [data-agpa-native-model-row] [data-testid=model-selector-effort-group]+span{display:none!important}
  [data-testid=model-selector-panel] [role=menuitem]:has([data-testid=model-selector-effort-group]):not([data-agpa-keep-effort-chevron])
  > span:is(.opacity-50:has(>svg),:has(> svg path[d^="M517.85-480"])){display:none!important}
  [data-testid=model-selector-orchestrator] > span:is(.opacity-50:has(>svg),:has(> svg path[d^="M517.85-480"])){display:none!important}
  body:has([data-testid=model-selector-panel]) [data-testid=orchestrator-picker-row] > span:is(.opacity-50:has(>svg),:has(> svg path[d^="M517.85-480"])){
    visibility:hidden!important;pointer-events:none!important
  }
  body:has([data-testid=model-selector-panel]) [data-testid=orchestrator-picker-row] > span > span.shrink-0:not(:has(*)),
  :root:not([data-agpa-effort-bridge]):not([data-agpa-effort-probe]) body:has([data-testid=model-selector-panel]) [role=menu]:has([data-testid=orchestrator-picker-effort]){
    display:none!important
  }
  body:has([data-testid=model-selector-panel]) [data-testid=orchestrator-picker-row]:hover:not([data-disabled],[aria-disabled=true]){
    background:var(--secondary,#303030)
  }
  .agpa-multi-agent{order:10;display:inline-flex;align-items:center;height:28px;flex:none;border-radius:999px}
  .agpa-swarm-trigger{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;flex:none;border:0;border-radius:999px;background:transparent;color:inherit;font-family:inherit;font-size:14px;line-height:1;cursor:pointer;transition:background .15s}
  .agpa-mode-icon{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;line-height:1;flex:none}.agpa-mode-icon img{display:block;width:15px;height:15px;object-fit:contain}
  .agpa-swarm-trigger[aria-pressed=false]>span{opacity:.65}.agpa-swarm-trigger:hover,.agpa-swarm-trigger[aria-pressed=true]{background:#e3ad2426}.agpa-swarm-trigger[aria-pressed=true]{box-shadow:inset 0 0 0 1px #e3ad2466}.agpa-swarm-trigger:focus-visible{outline:2px solid var(--primary,#2f75c3)}.agpa-swarm-trigger[aria-busy]{cursor:progress}.agpa-swarm-error{order:50;color:#dc2626;font-size:11px;flex-basis:100%;padding:4px 8px}
  .agpa-multi-agent-arrow{display:inline-flex;align-items:center;justify-content:center;width:20px;height:28px;border:0;border-radius:999px;background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer;padding:0;transition:background .15s,color .15s}
  .agpa-multi-agent-arrow svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
  .agpa-multi-agent-arrow:is(:hover,[aria-expanded=true]){background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c)}
  .agpa-multi-agent-arrow[data-active]{color:#c78b10}
  .agpa-multi-agent-arrow:focus-visible,.agpa-multi-agent-menu button:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:-2px}
  .agpa-multi-agent-menu{position:fixed;inset:auto;margin:0;padding:4px;min-width:144px;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:12px;background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);box-shadow:0 8px 24px rgba(0,0,0,.14)}
  .agpa-multi-agent-heading{padding:5px 8px 4px;color:var(--muted-foreground,#71717a);font-family:inherit;font-size:11px;font-weight:500;line-height:1.35}
  .agpa-multi-agent-menu button{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:none;color:var(--foreground,#0a0a0c);font-family:inherit;font-size:13px;line-height:1.35;text-align:start;cursor:pointer}
  .agpa-multi-agent-menu button:is(:hover,:focus-visible){background:var(--secondary,rgba(10,10,12,.06))}
  .agpa-multi-agent-menu button[aria-checked=true]::after{content:"✓";margin-inline-start:auto;color:var(--primary,#2f75c3);font-weight:600}
  :root[data-agpa-effort-bridge] [role=menu],
  :root[data-agpa-effort-bridge] [data-testid=model-selector-panel],
  :root[data-agpa-settings-bridge] [role=dialog],
  :root[data-agpa-settings-bridge] [data-base-ui-backdrop],
  :root[data-agpa-settings-bridge] [data-backdrop],
  :root[data-agpa-settings-bridge] [data-radix-dialog-overlay],
  :root[data-agpa-settings-bridge] [data-floating-ui-portal]:not(:has([data-testid=sidebar-split],[data-testid=model-selector-trigger])),
  :root[data-agpa-settings-bridge] .fixed.inset-0:not(:has([data-testid=sidebar-split],[data-testid=model-selector-trigger])),
  :root[data-agpa-settings-bridge] [class*="inset-0"]:not(:has([data-testid=sidebar-split],[data-testid=model-selector-trigger])):not([data-testid=pane-titlebar-toolbar] *):not([data-testid=title-menu-bar] *):not([data-testid=sidebar-split] *):not(button):not(button *),
  :root[data-agpa-settings-bridge] body > div:has([role=dialog]):not(:has([data-testid=sidebar-split],[data-testid=model-selector-trigger])),
  :root[data-agpa-settings-bridge] [role=menu],
  :root[data-agpa-settings-bridge] [data-testid=model-selector-panel]{opacity:0!important;pointer-events:none!important;transition:none!important;animation:none!important}
  [data-testid=model-selector-panel]{box-sizing:border-box}
  .agpa-panel-effort{--effort-track:color-mix(in srgb,var(--foreground,#0a0a0c) 6.5%,var(--card,var(--background,#fff)));--effort-thumb:var(--card,var(--background,#fff));--effort-thumb-border:color-mix(in srgb,var(--foreground,#0a0a0c) 10%,transparent);--effort-thumb-shadow:0 2px 6px rgba(15,23,42,.11),0 1px 2px rgba(15,23,42,.06);--effort-thumb-drag-shadow:0 6px 16px rgba(15,23,42,.17),0 2px 4px rgba(15,23,42,.09);--effort-high-fg:var(--primary,#2563eb);--effort-high-border:color-mix(in srgb,var(--primary,#2563eb) 32%,transparent);--effort-high-thumb:color-mix(in srgb,var(--primary,#2563eb) 9%,var(--effort-thumb));--effort-extra-fg:#7c3aed;--effort-extra-border:rgba(124,58,237,.32);--effort-extra-thumb:color-mix(in srgb,#a464f6 10%,var(--effort-thumb));box-sizing:border-box;width:100%;margin-top:4px;padding:8px 8px 6px;border-top:1px solid var(--border,color-mix(in srgb,currentColor 11%,transparent));color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12px;line-height:1.4;user-select:none}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-panel-effort{--effort-track:color-mix(in srgb,#000 32%,var(--card,#1d1f24));--effort-thumb:color-mix(in srgb,#fff 10%,var(--card,#1d1f24));--effort-thumb-border:rgba(255,255,255,.12);--effort-thumb-shadow:0 2px 8px rgba(0,0,0,.44),0 1px 2px rgba(0,0,0,.3);--effort-thumb-drag-shadow:0 8px 20px rgba(0,0,0,.56),0 2px 6px rgba(0,0,0,.38);--effort-high-fg:var(--primary,#60a5fa);--effort-extra-fg:#d4b1ff;--effort-extra-border:rgba(164,100,246,.38);--effort-extra-thumb:color-mix(in srgb,#a464f6 18%,var(--effort-thumb))}
  .agpa-panel-effort[data-agpa-high-effort],.agpa-effort-role[data-agpa-high-effort]{--effort-color:var(--effort-high-fg)}
  .agpa-panel-effort[data-agpa-extra-effort],.agpa-effort-role[data-agpa-extra-effort]{--effort-color:#a464f6}
  .agpa-effort-role+.agpa-effort-role{margin-top:9px;padding-top:8px;border-top:1px solid color-mix(in srgb,var(--border,currentColor) 60%,transparent)}
  .agpa-panel-effort-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 0 6px}
  .agpa-panel-effort-title{font-family:inherit;font-size:12px;font-weight:500;line-height:1.35;color:var(--muted-foreground,#71717a);flex-shrink:0}
  .agpa-role-model-btn{display:inline-flex;align-items:center;gap:4px;max-width:68%;padding:2px 8px;border:0;border-radius:999px;background:var(--effort-track);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:11.5px;font-weight:500;line-height:1.35;cursor:pointer;transition:background .15s,color .15s}
  .agpa-role-model-btn:hover:not([data-static]),.agpa-role-model-btn[aria-expanded=true]{background:color-mix(in srgb,var(--foreground,#0a0a0c) 12%,var(--card,var(--background,#fff)))}
  .agpa-role-model-btn[data-static]{cursor:default;background:transparent;padding-inline:2px;color:var(--muted-foreground,#71717a)}
  .agpa-role-model-btn:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:1px}
  .agpa-role-model-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-role-model-chevron{font-size:11px;line-height:1;opacity:.65;flex-shrink:0;transition:transform .16s ease}
  .agpa-role-model-btn[aria-expanded=true] .agpa-role-model-chevron{transform:rotate(180deg)}
  .agpa-role-model-list{display:flex;flex-direction:column;gap:2px;margin:0 0 6px;padding:3px;border-radius:10px;background:var(--effort-track);border:1px solid var(--effort-thumb-border)}
  .agpa-role-model-list[hidden]{display:none}
  .agpa-role-model-option{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:4px 8px;border:0;border-radius:7px;background:transparent;color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12px;font-weight:400;line-height:1.35;text-align:start;cursor:pointer;transition:background .12s}
  .agpa-role-model-option:hover,.agpa-role-model-option:focus-visible{background:var(--effort-thumb);outline:none}
  .agpa-role-model-option[aria-selected=true]{background:var(--effort-thumb);font-weight:500}
  .agpa-role-model-option[aria-selected=true]::after{content:"✓";color:var(--effort-high-fg);font-weight:600;flex-shrink:0}
  .agpa-effort-track{position:relative;box-sizing:border-box;width:100%;display:grid;grid-template-columns:repeat(var(--agpa-stop-count,4),minmax(0,1fr));align-items:center;padding:3px;border-radius:11px;background:var(--effort-track);touch-action:none;cursor:grab;user-select:none;overflow:visible}
  .agpa-effort-track.dragging{cursor:grabbing}
  .agpa-effort-track:has(input:focus-visible){outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-effort-track input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none;z-index:0}
  .agpa-effort-thumb{position:absolute;top:3px;bottom:3px;left:3px;border-radius:8px;background:var(--effort-thumb);border:1px solid var(--effort-thumb-border);box-shadow:var(--effort-thumb-shadow);pointer-events:none;z-index:1;transform-origin:center center;transition:background .2s ease,border-color .2s ease,box-shadow .18s ease}
  .agpa-effort-track.dragging .agpa-effort-thumb{box-shadow:var(--effort-thumb-drag-shadow)}
  .agpa-panel-effort:not([data-agpa-dual-effort])[data-agpa-high-effort] .agpa-effort-thumb,
  .agpa-effort-role[data-agpa-high-effort] .agpa-effort-thumb{background:var(--effort-high-thumb);border-color:var(--effort-high-border)}
  .agpa-panel-effort:not([data-agpa-dual-effort])[data-agpa-extra-effort] .agpa-effort-thumb,
  .agpa-effort-role[data-agpa-extra-effort] .agpa-effort-thumb{background:var(--effort-extra-thumb);border-color:var(--effort-extra-border)}
  .agpa-effort-stop{position:relative;z-index:2;height:30px;padding:0 4px;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;font-family:inherit;font-size:12px;font-weight:500;line-height:1;color:var(--muted-foreground,#71717a);white-space:nowrap;pointer-events:none;transition:color .16s ease}
  .agpa-panel-effort[data-agpa-dual-effort] .agpa-effort-stop{height:28px}
  .agpa-effort-stop::after{content:attr(data-label);font-weight:600;height:0;overflow:hidden;visibility:hidden;user-select:none;pointer-events:none}
  .agpa-effort-stop[data-active]{color:var(--foreground,#0a0a0c);font-weight:600}
  .agpa-effort-stop[data-tone=high][data-active]{color:var(--effort-high-fg)}
  .agpa-effort-stop[data-tone=extra][data-active]{color:var(--effort-extra-fg)}
  .agpa-effort-dots{position:absolute;width:0;height:0;overflow:hidden;pointer-events:none}
  `;
  document.head.append(style);

  const observer = new MutationObserver((records) => {
    if (
      records.some((record) => {
        const target =
          record.target.nodeType === 1
            ? record.target
            : record.target.parentElement;
        if (target?.closest("[data-agpa-effort-ui]")) return false;
        const nodes = [...record.addedNodes, ...record.removedNodes];
        if (
          nodes.length &&
          nodes.every(
            (node) =>
              node.nodeType === 1 && node.hasAttribute("data-agpa-effort-ui"),
          )
        )
          return false;
        return (
          target?.closest(
            "[data-testid=model-selector-trigger],[data-testid=model-selector-panel],[data-agpa-composer-footer],.agy-composer-footer,[role=menu],[role=dialog],[contenteditable=true]",
          ) ||
          nodes.some(
            (node) =>
              node.nodeType === 1 &&
              (node.matches(
                "[data-testid=model-selector-trigger],[data-testid=model-selector-panel],[data-testid=permissions-selector-trigger],[data-agpa-context-budget],[data-agpa-speed-pill],.agy-composer-footer,[title=Subagent],[role=menu],[role=dialog],[contenteditable=true]",
              ) ||
                node.querySelector(
                  "[data-testid=model-selector-trigger],[data-testid=model-selector-panel],[data-testid=permissions-selector-trigger],[data-agpa-context-budget],[data-agpa-speed-pill],.agy-composer-footer,[title=Subagent],[role=menu],[role=dialog],[contenteditable=true]",
                )),
          )
        );
      })
    )
      schedule();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "aria-label", "disabled"],
  });
  document.addEventListener("pointerdown", outsidePointerDown, true);
  document.addEventListener("click", click, true);
  for (const event of masterHoverEvents)
    window.addEventListener(event, suppressMasterHover, true);
  window.addEventListener("keydown", keyboard, true);
  const reposition = () => {
    if (panelSession?.section?.isConnected) {
      panelSession.snapTo?.(undefined, true);
    }
    for (const control of swarmControls.values())
      if (control.menu.matches(":popover-open")) control.positionMenu();
  };
  window.addEventListener("resize", reposition);
  window.addEventListener("scroll", reposition, true);
  const unsubscribe = i18n.subscribe(() => {
    if (panelSession?.section?.isConnected) {
      const label = t("Reasoning effort");
      panelSession.section.setAttribute("aria-label", label);
      panelSession.range?.setAttribute("aria-label", label);
      if (!panelSession.section.hasAttribute("data-agpa-dual-effort")) {
        const heading = panelSession.section.querySelector(
          ".agpa-panel-effort-title",
        );
        if (heading) heading.textContent = label;
      }
    }
    schedule();
  });

  globalThis.__AGModelControls = {
    version: VERSION,
    setPowerSaveEnabled(next) {
      powerSaveEnabled = next !== false;
    },
    setPowerState(next) {
      if (next && typeof next === "object") {
        powerOnBattery = next.onBattery === true;
      }
    },
    status: () => ({
      open: !!panelSession?.section?.isConnected,
      unsupported: [...unsupported],
      modeBusy,
      orchestratorSettings,
      powerSaveEnabled,
      onBattery: powerOnBattery,
    }),
    destroy() {
      stopped = true;
      if (footerDensityRaf) cancelAnimationFrame(footerDensityRaf);
      footerDensityRaf = 0;
      footerResizeObserver?.disconnect();
      for (const footer of document.querySelectorAll(
        "[data-agpa-composer-footer]",
      )) {
        footer.style.removeProperty("--agpa-row2-reserve");
      }
      clearTimeout(suppressTriggerTimer);
      clearTimeout(settingsProbeTimer);
      suppressTriggerClick = null;
      abortSettingsBridge();
      closeBridge({ native: false });
      destroyPanelSession();
      swarm.destroy();
      observer.disconnect();
      unsubscribe();
      document.removeEventListener("pointerdown", outsidePointerDown, true);
      document.removeEventListener("click", click, true);
      for (const event of masterHoverEvents)
        window.removeEventListener(event, suppressMasterHover, true);
      window.removeEventListener("keydown", keyboard, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      for (const trigger of document.querySelectorAll(
        "[data-testid=model-selector-trigger]",
      )) {
        clearPreview(trigger);
        trigger.querySelector("[data-agpa-master-label]")?.remove();
        trigger.querySelector("[data-agpa-effort-inline]")?.remove();
        trigger.querySelector(":scope > [data-agpa-model-compact]")?.remove();
      }
      style.remove();
      for (const node of document.querySelectorAll("[data-agpa-footer-break]"))
        node.remove();
      for (const { group, menu, error } of swarmControls.values()) {
        group.remove();
        menu.remove();
        error?.remove();
      }
      swarmControls.clear();
      document.documentElement.removeAttribute("data-agpa-effort-bridge");
      document.documentElement.removeAttribute("data-agpa-effort-probe");
      document.documentElement.removeAttribute("data-agpa-settings-bridge");
      for (const attribute of attributes)
        for (const node of document.querySelectorAll("[" + attribute + "]"))
          node.removeAttribute(attribute);
      delete globalThis.__AGModelControls;
    },
  };
  schedule();
})();
