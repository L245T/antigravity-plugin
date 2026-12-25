/* Updates belong to the plugin, independently of Antigravity's updater. */
(() => {
  "use strict";
  const VERSION = "1.2.21";
  if (globalThis.__AGPluginUpdates?.version === VERSION) return;
  globalThis.__AGPluginUpdates?.destroy();
  const getI18n = () => globalThis.__AGPAI18n;
  const pending = new Map();
  const translatePending = new Map();
  const releaseTranslationCache = new Map();
  const releaseTranslationState = new Map();
  let showOriginalNotes = false;
  let sectionNotesBox = null;
  let dialogNotesBox = null;
  let section,
    state = {},
    busy = false,
    stopped = false,
    queued = false,
    mountTimer = null,
    mountBurst = 0,
    mountBurstAt = 0,
    currentAction = null,
    disableDialog,
    installDialog,
    appUpdateDialog,
    restartAppDialog,
    lastPromptedRestartKey = "",
    pendingAppUpdateTarget = null,
    bypassAppUpdateGuard = false,
    crossVersionNoticeAckLocal = false,
    versionTapCount = 0,
    versionTapLastAt = 0,
    versionTapTimer = null,
    devModeUnlockedLocal = false;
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
      "Automatic updates support Linux, macOS, and Windows (x64 & ARM64).",
  };
  function setHidden(el, hidden) {
    if (!el) return;
    const next = Boolean(hidden);
    if (el.hidden !== next) el.hidden = next;
  }
  function setAttr(el, name, value) {
    if (!el) return;
    const str = String(value);
    if (el.getAttribute(name) !== str) el.setAttribute(name, str);
  }
  function node(tag, key, attrs = {}) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (key) getI18n()?.set(e, key);
    return e;
  }
  function normalizeLangCode(raw) {
    const s = String(raw || "")
      .trim()
      .replace(/_/g, "-")
      .toLowerCase();
    if (/^zh-(?:hant|tw|hk|mo)(?:-|$)/.test(s)) return "zh-TW";
    if (s === "zh" || s.startsWith("zh-")) return "zh";
    return s.split("-")[0] || "en";
  }
  function pickReleaseNotes(nextState) {
    const notes = nextState?.releaseNotes;
    if (!notes || typeof notes !== "object") return null;
    const zh = typeof notes.zh === "string" ? notes.zh.trim() : "";
    const zhTW =
      typeof notes["zh-TW"] === "string" ? notes["zh-TW"].trim() : "";
    const en = typeof notes.en === "string" ? notes.en.trim() : "";
    if (!zh && !zhTW && !en) return null;
    const targetLang = normalizeLangCode(getI18n()?.language || "en");
    if (targetLang === "zh") {
      if (zh)
        return {
          text: zh,
          sourceLang: "zh",
          targetLang,
          needsTranslate: false,
        };
      if (zhTW)
        return {
          text: zhTW,
          sourceLang: "zh-TW",
          targetLang,
          needsTranslate: false,
        };
      return { text: en, sourceLang: "en", targetLang, needsTranslate: true };
    }
    if (targetLang === "zh-TW") {
      if (zhTW)
        return {
          text: zhTW,
          sourceLang: "zh-TW",
          targetLang,
          needsTranslate: false,
        };
      if (zh)
        return {
          text: zh,
          sourceLang: "zh",
          targetLang,
          needsTranslate: false,
        };
      return { text: en, sourceLang: "en", targetLang, needsTranslate: true };
    }
    if (targetLang === "en") {
      if (en)
        return {
          text: en,
          sourceLang: "en",
          targetLang,
          needsTranslate: false,
        };
      return {
        text: zh || zhTW,
        sourceLang: zh ? "zh" : "zh-TW",
        targetLang,
        needsTranslate: true,
      };
    }
    const fallbackText = en || zh || zhTW;
    const sourceLang = en ? "en" : zh ? "zh" : "zh-TW";
    return {
      text: fallbackText,
      sourceLang,
      targetLang,
      needsTranslate: true,
    };
  }
  function appendInlineMarkdown(parent, line) {
    const tokenRe = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`)/g;
    let last = 0;
    let m;
    while ((m = tokenRe.exec(line)) !== null) {
      if (m.index > last) {
        parent.append(document.createTextNode(line.slice(last, m.index)));
      }
      const token = m[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.append(strong);
      } else if (token.startsWith("`") && token.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.append(code);
      } else {
        parent.append(document.createTextNode(token));
      }
      last = m.index + token.length;
    }
    if (last < line.length) {
      parent.append(document.createTextNode(line.slice(last)));
    }
  }
  function renderMarkdownNodes(container, markdown) {
    container.textContent = "";
    const lines = String(markdown || "")
      .replace(/\r\n?/g, "\n")
      .split("\n");
    let listEl = null;
    const flushList = () => {
      if (listEl) {
        container.append(listEl);
        listEl = null;
      }
    };
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || /^---+$/.test(trimmed)) {
        flushList();
        continue;
      }
      const headingMatch = /^(#{2,4})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        flushList();
        const h = document.createElement("h4");
        h.className = "agpa-pu-notes-heading";
        appendInlineMarkdown(h, headingMatch[2].trim());
        container.append(h);
        continue;
      }
      const bulletMatch = /^(?:[-*•]|\d+\.)\s+(.+)$/.exec(trimmed);
      if (bulletMatch) {
        if (!listEl) {
          listEl = document.createElement("ul");
          listEl.className = "agpa-pu-notes-list";
        }
        const li = document.createElement("li");
        appendInlineMarkdown(li, bulletMatch[1].trim());
        listEl.append(li);
        continue;
      }
      flushList();
      const p = document.createElement("p");
      p.className = "agpa-pu-notes-para";
      appendInlineMarkdown(p, trimmed);
      container.append(p);
    }
    flushList();
  }
  function requestReleaseTranslation(text, targetLang) {
    return new Promise((resolve, reject) => {
      if (typeof globalThis.__agpaTranslate !== "function") {
        reject(Error("unavailable"));
        return;
      }
      const requestId = crypto.randomUUID();
      const timer = setTimeout(() => {
        translatePending.delete(requestId);
        reject(Error("timeout"));
      }, 25000);
      translatePending.set(requestId, { resolve, reject, timer });
      try {
        globalThis.__agpaTranslate(
          JSON.stringify({
            requestId,
            text: String(text || "").slice(0, 11500),
            targetLang,
            channel: "updates",
          }),
        );
      } catch (err) {
        clearTimeout(timer);
        translatePending.delete(requestId);
        reject(err);
      }
    });
  }
  function openReleaseExternal(url) {
    if (
      typeof url !== "string" ||
      !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/releases\/tag\/[A-Za-z0-9_.-]+$/.test(
        url,
      )
    ) {
      return;
    }
    try {
      globalThis.electronNative?.openExternal?.(url);
    } catch {}
  }
  function createReleaseNotesBox(variant = "section") {
    const root = node("div", null, {
      class:
        variant === "dialog"
          ? "agpa-pu-notes agpa-pu-notes-dialog"
          : "agpa-pu-notes",
      "data-pu-notes": variant,
      hidden: "",
    });
    const head = node("div", null, { class: "agpa-pu-notes-head" });
    const title = node("span", null, {
      class: "agpa-pu-notes-title",
      "data-pu-notes-title": "",
    });
    const tools = node("div", null, { class: "agpa-pu-notes-tools" });
    const translateBtn = node("button", "Google Translate", {
      type: "button",
      class: "agpa-pu-notes-btn",
      "data-pu-notes-translate": "",
      hidden: "",
    });
    const originalBtn = node("button", "Show English original", {
      type: "button",
      class: "agpa-pu-notes-btn",
      "data-pu-notes-original": "",
      hidden: "",
    });
    const githubBtn = node("button", "View on GitHub", {
      type: "button",
      class: "agpa-pu-notes-btn",
      "data-pu-notes-github": "",
      hidden: "",
    });
    tools.append(translateBtn, originalBtn, githubBtn);
    head.append(title, tools);
    const meta = node("p", null, {
      class: "agpa-pu-notes-meta",
      "data-pu-notes-meta": "",
      hidden: "",
    });
    const body = node("div", null, {
      class: "agpa-pu-notes-body",
      "data-pu-notes-body": "",
    });
    const origWrap = node("div", null, {
      class: "agpa-pu-notes-original",
      "data-pu-notes-original-wrap": "",
      hidden: "",
    });
    const origLabel = node("div", "Original (English)", {
      class: "agpa-pu-notes-original-label",
      "data-pu-notes-original-label": "",
    });
    const origBody = node("div", null, {
      class: "agpa-pu-notes-body",
      "data-pu-notes-original-body": "",
    });
    origWrap.append(origLabel, origBody);
    root.append(head, meta, body, origWrap);

    translateBtn.onclick = async () => {
      const picked = pickReleaseNotes(state);
      if (!picked || !picked.needsTranslate) return;
      const cacheKey = `${state.latest || "latest"}:${picked.targetLang}`;
      if (releaseTranslationState.get(cacheKey)?.status === "loading") return;
      releaseTranslationState.set(cacheKey, { status: "loading", error: "" });
      paintAllReleaseNotes();
      try {
        const res = await requestReleaseTranslation(
          picked.text,
          picked.targetLang,
        );
        if (res?.ok && typeof res.text === "string" && res.text.trim()) {
          releaseTranslationCache.set(cacheKey, res.text.trim());
          releaseTranslationState.set(cacheKey, { status: "done", error: "" });
        } else {
          releaseTranslationState.set(cacheKey, {
            status: "error",
            error: res?.rateLimited ? "rateLimited" : "failed",
          });
        }
      } catch {
        releaseTranslationState.set(cacheKey, {
          status: "error",
          error: "failed",
        });
      }
      paintAllReleaseNotes();
    };
    originalBtn.onclick = () => {
      showOriginalNotes = !showOriginalNotes;
      paintAllReleaseNotes();
    };
    githubBtn.onclick = () => {
      openReleaseExternal(state.releaseUrl);
    };

    let lastRenderSig = "";
    function update() {
      const i18n = getI18n();
      const picked = pickReleaseNotes(state);
      const visible = Boolean(state.available && picked);
      setHidden(root, !visible);
      if (!visible) return;
      const ver = state.latest || "";
      i18n?.set(
        title,
        ver ? "What's new in v{version}" : "Release notes",
        ver ? { version: ver } : undefined,
      );
      setHidden(githubBtn, !state.releaseUrl);
      const cacheKey = `${ver || "latest"}:${picked.targetLang}`;
      const translated = releaseTranslationCache.get(cacheKey) || "";
      const trState = releaseTranslationState.get(cacheKey) || {
        status: "idle",
        error: "",
      };
      const isLoading = trState.status === "loading";
      const showTranslateBtn = picked.needsTranslate && !translated;
      setHidden(translateBtn, !showTranslateBtn);
      translateBtn.disabled = isLoading;
      i18n?.set(translateBtn, isLoading ? "Translating…" : "Google Translate");
      const hasTranslated = Boolean(picked.needsTranslate && translated);
      setHidden(originalBtn, !hasTranslated);
      i18n?.set(
        originalBtn,
        showOriginalNotes ? "Hide English original" : "Show English original",
      );
      if (trState.status === "error") {
        setHidden(meta, false);
        i18n?.set(
          meta,
          trState.error === "rateLimited"
            ? "Google Translate is temporarily rate-limited. Showing English notes."
            : "Translation failed. Showing English notes.",
        );
      } else if (hasTranslated) {
        setHidden(meta, false);
        i18n?.set(meta, "Translated via Google Translate");
      } else if (picked.needsTranslate) {
        setHidden(meta, false);
        i18n?.set(
          meta,
          "Showing English release notes. Use Google Translate for your current language.",
        );
      } else {
        setHidden(meta, true);
        meta.textContent = "";
      }
      const displayText = hasTranslated ? translated : picked.text;
      const renderSig = `${cacheKey}|${hasTranslated ? "tr" : "raw"}|${showOriginalNotes ? "1" : "0"}|${displayText.length}|${picked.text.length}`;
      if (renderSig !== lastRenderSig) {
        lastRenderSig = renderSig;
        renderMarkdownNodes(body, displayText);
        if (hasTranslated && showOriginalNotes) {
          renderMarkdownNodes(origBody, picked.text);
        } else {
          origBody.textContent = "";
        }
      }
      setHidden(origWrap, !(hasTranslated && showOriginalNotes));
    }
    return { root, update };
  }
  function paintAllReleaseNotes() {
    sectionNotesBox?.update();
    dialogNotesBox?.update();
    const notesRow = section?.querySelector("[data-pu-notes-row]");
    if (notesRow) {
      setHidden(notesRow, !(state.available && pickReleaseNotes(state)));
    }
  }
  function detectPlatform() {
    if (
      state.platform === "darwin" ||
      state.platform === "win32" ||
      state.platform === "linux"
    ) {
      return state.platform;
    }
    const nav = String(
      navigator?.userAgentData?.platform ||
        navigator?.platform ||
        navigator?.userAgent ||
        "",
    ).toLowerCase();
    if (nav.includes("mac")) return "darwin";
    if (nav.includes("win")) return "win32";
    return "linux";
  }
  function platformUpdateKeys() {
    const platform = detectPlatform();
    if (platform === "darwin") {
      return {
        summary:
          "This update supports Antigravity 2.40+ and improves hot-reload stability.",
        crossVersion:
          "Cross-version note (2.39 → 2.40+): After Antigravity upgrades and restarts automatically, macOS opens the official app without local debugging. Press Cmd+Q to quit completely, then reopen Antigravity (Customized) from Spotlight or ~/Applications.",
        appRestart:
          "After Antigravity finishes installing the update and restarts, macOS opens the official app without local debugging, so the plugin will temporarily pause. Please press Cmd+Q to quit completely, then reopen Antigravity (Customized) from Spotlight or ~/Applications.",
        preRestart:
          "This update requires a full restart after installation. Once installed, completely quit Antigravity (Cmd+Q) and reopen Antigravity (Customized), or use the automatic restart button.",
        postRestart:
          "This update requires a full restart to take effect. Click Close & restart Antigravity below to relaunch automatically, or press Cmd+Q to quit completely and reopen Antigravity (Customized) from Spotlight or ~/Applications.",
      };
    }
    if (platform === "win32") {
      return {
        summary:
          "This update supports Antigravity 2.40+, improves Windows hot-reload stability, and adds a default Desktop shortcut.",
        crossVersion:
          "Cross-version note (2.39 → 2.40+): If you upgraded Antigravity from 2.39 to 2.40+, or if the window feels unresponsive after updating, completely close Antigravity (including the system tray icon) and reopen Antigravity (customized) from the Start menu or Desktop.",
        appRestart:
          "After Antigravity finishes installing the update and restarts, it may launch without local debugging or need a clean restart after a cross-version upgrade. Please completely close Antigravity (including the system tray icon), then reopen Antigravity (customized) from the Start menu or Desktop.",
        preRestart:
          "This update requires a full restart after installation. Once installed, completely close Antigravity (including the system tray icon) and reopen Antigravity (customized) from the Start menu or Desktop, or use the automatic restart button.",
        postRestart:
          "This update requires a full restart to take effect. Click Close & restart Antigravity below to relaunch automatically, or completely close Antigravity (including the system tray icon) and reopen Antigravity (customized) from the Start menu or Desktop.",
      };
    }
    return {
      summary:
        "This update supports Antigravity 2.40+ and improves hot-reload and reconnection stability.",
      crossVersion:
        "Cross-version note (2.39 → 2.40+): If an official Antigravity AppImage upgrade auto-restarts without local debugging, choose Quit from the Antigravity menu and reopen it from your applications menu to reconnect.",
      appRestart:
        "After an official Antigravity AppImage update finishes and restarts, it may launch without local debugging. Please choose Quit from the Antigravity menu and reopen Antigravity from your applications menu to reconnect the plugin.",
      preRestart:
        "This update requires a full restart after installation. Once installed, choose Quit from the Antigravity menu and reopen Antigravity from your applications menu, or use the automatic restart button.",
      postRestart:
        "This update requires a full restart to take effect. Click Close & restart Antigravity below to relaunch automatically, or choose Quit from the Antigravity menu and reopen Antigravity from your applications menu.",
    };
  }
  function paintInstallDialog() {
    if (!installDialog) return;
    const i18n = getI18n();
    const keys = platformUpdateKeys();
    const hasNotes = Boolean(state.available && pickReleaseNotes(state));
    const needsFullRestart = Boolean(
      state.available && state.requiresFullRestart,
    );
    const showCrossVersion =
      !needsFullRestart &&
      !(state.crossVersionNoticeAck || crossVersionNoticeAckLocal);
    const titleEl = installDialog.querySelector("#agpa-pu-install-title");
    if (titleEl) {
      if ((hasNotes || needsFullRestart) && state.latest) {
        i18n?.set(titleEl, "Update to v{version}", { version: state.latest });
      } else {
        i18n?.set(titleEl, "Before installing this update");
      }
    }
    const summaryEl = installDialog.querySelector("[data-pu-install-summary]");
    if (summaryEl) {
      i18n?.set(summaryEl, keys.summary);
      setHidden(summaryEl, hasNotes || needsFullRestart);
    }
    const noteEl = installDialog.querySelector("[data-pu-install-note]");
    if (noteEl) {
      i18n?.set(noteEl, needsFullRestart ? keys.preRestart : keys.crossVersion);
      setHidden(noteEl, !(needsFullRestart || showCrossVersion));
    }
    dialogNotesBox?.update();
  }
  function ensureAppUpdateDialog() {
    if (appUpdateDialog?.isConnected) return appUpdateDialog;
    appUpdateDialog?.remove();
    const cancel = node("button", "Cancel", { type: "button" });
    const confirm = node("button", "Confirm and update", {
      type: "button",
      class: "agpa-pu-primary",
      "data-pu-app-update-confirm": "",
    });
    cancel.onclick = () => {
      pendingAppUpdateTarget = null;
      appUpdateDialog.close();
    };
    confirm.onclick = () => {
      const target = pendingAppUpdateTarget;
      pendingAppUpdateTarget = null;
      appUpdateDialog.close();
      if (target?.isConnected) {
        bypassAppUpdateGuard = true;
        try {
          target.click();
        } finally {
          bypassAppUpdateGuard = false;
        }
      }
    };
    appUpdateDialog = node("dialog", null, {
      class: "agpa-pu-confirm",
      "data-pu-app-update-dialog": "",
      "data-browser-occluder": "true",
      "aria-labelledby": "agpa-pu-app-update-title",
    });
    const note = node("p", null, {
      class: "agpa-pu-callout",
      "data-pu-app-update-note": "",
    });
    const footer = node("div", null, { class: "agpa-pu-actions" });
    footer.append(cancel, confirm);
    appUpdateDialog.append(
      node("h3", "Reopen Antigravity after updating", {
        id: "agpa-pu-app-update-title",
      }),
      note,
      node(
        "p",
        "Click Confirm and update to continue installing the Antigravity update now.",
      ),
      footer,
    );
    appUpdateDialog.addEventListener("cancel", () => {
      pendingAppUpdateTarget = null;
    });
    document.body.append(appUpdateDialog);
    return appUpdateDialog;
  }
  function openAppUpdateDialog(target) {
    const dlg = ensureAppUpdateDialog();
    if (dlg.open) return;
    const keys = platformUpdateKeys();
    getI18n()?.set(
      dlg.querySelector("[data-pu-app-update-note]"),
      keys.appRestart,
    );
    pendingAppUpdateTarget = target;
    dlg.showModal();
    dlg.querySelector("[data-pu-app-update-confirm]")?.focus();
  }
  function ensureRestartAppDialog() {
    if (restartAppDialog?.isConnected) return restartAppDialog;
    restartAppDialog?.remove();
    const cancel = node("button", "Cancel", { type: "button" });
    const hotOnly = node("button", "Hot reload only", {
      type: "button",
      "data-pu-restart-hot-only": "",
    });
    const confirm = node("button", "Close & restart Antigravity", {
      type: "button",
      class: "agpa-pu-primary",
      "data-pu-restart-confirm": "",
    });
    cancel.onclick = () => {
      restartAppDialog.close();
      paint();
    };
    hotOnly.onclick = () => {
      restartAppDialog.close();
      act("reload");
    };
    confirm.onclick = () => {
      restartAppDialog.close();
      act("restartApp");
    };
    restartAppDialog = node("dialog", null, {
      class: "agpa-pu-confirm",
      "data-pu-restart-dialog": "",
      "data-browser-occluder": "true",
      "aria-labelledby": "agpa-pu-restart-title",
    });
    const note = node("p", null, {
      class: "agpa-pu-callout",
      "data-pu-restart-note": "",
    });
    const filesEl = node("p", null, {
      class: "agpa-pu-restart-files",
      "data-pu-restart-files": "",
    });
    const footer = node("div", null, { class: "agpa-pu-actions" });
    footer.append(cancel, hotOnly, confirm);
    restartAppDialog.append(
      node("h3", "Restart Antigravity required", {
        id: "agpa-pu-restart-title",
      }),
      note,
      filesEl,
      node(
        "p",
        "Confirm to automatically close Antigravity and relaunch it with the plugin enabled.",
      ),
      footer,
    );
    restartAppDialog.addEventListener("cancel", () => queueMicrotask(paint));
    document.body.append(restartAppDialog);
    return restartAppDialog;
  }
  function openRestartAppDialog(mode = "update", nextState = state) {
    const dlg = ensureRestartAppDialog();
    if (dlg.open) return;
    const keys = platformUpdateKeys();
    const isMarkedFullRestart = Boolean(
      mode !== "reload" &&
      (nextState?.requiresFullRestart ||
        nextState?.result?.requiresFullRestart),
    );
    getI18n()?.set(
      dlg.querySelector("[data-pu-restart-note]"),
      mode === "reload"
        ? "Detected changes to Antigravity host or launcher files. Hot reload alone cannot apply them; Antigravity needs to be closed and restarted."
        : isMarkedFullRestart
          ? keys.postRestart
          : "This plugin update modified Antigravity host or launcher files. Close and restart Antigravity so all changes take full effect.",
    );
    const files = Array.isArray(nextState?.restartFiles)
      ? nextState.restartFiles
      : [];
    const filesEl = dlg.querySelector("[data-pu-restart-files]");
    if (filesEl) {
      filesEl.textContent = files.length ? files.join(", ") : "";
      setHidden(filesEl, !files.length);
    }
    setHidden(
      dlg.querySelector("[data-pu-restart-hot-only]"),
      mode !== "reload",
    );
    dlg.showModal();
    dlg.querySelector("[data-pu-restart-confirm]")?.focus();
  }
  const RESTART_PROMPTED_STORAGE_KEY = "agpa.pluginUpdate.promptedRestartKey";
  function readPromptedRestartKey() {
    try {
      return localStorage.getItem(RESTART_PROMPTED_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  }
  function savePromptedRestartKey(key) {
    lastPromptedRestartKey = key;
    try {
      localStorage.setItem(RESTART_PROMPTED_STORAGE_KEY, key);
    } catch {}
  }
  function maybePromptPostUpdateRestart(next) {
    if (!next?.requiresAppRestart) return;
    if (next.result?.phase !== "done" || !next.result?.requiresAppRestart)
      return;
    const key = `${next.result.version || ""}:${next.result.at || ""}`;
    if (
      !key ||
      key === lastPromptedRestartKey ||
      key === readPromptedRestartKey()
    ) {
      return;
    }
    savePromptedRestartKey(key);
    openRestartAppDialog("update", next);
  }
  function paint() {
    if (!section) return;
    const i = getI18n();
    i?.set(section.querySelector("[data-pu-current]"), "Installed: {version}", {
      version: state.current || "…",
    });
    i?.set(
      section.querySelector("[data-pu-latest]"),
      state.latest ? "Latest release: {version}" : "",
      { version: state.latest },
    );
    const summary =
      (busy && currentAction === "restartApp") || state.restartingApp
        ? "Closing and restarting Antigravity…"
        : busy && currentAction === "reload"
          ? "Hot reloading plugin…"
          : busy &&
              ["enabled", "devMode", "unlockDevMode"].includes(currentAction)
            ? "Applying…"
            : state.installing
              ? "Installing plugin update…"
              : state.checking || busy
                ? "Checking for plugin updates…"
                : state.reloaded
                  ? "Hot reloading plugin…"
                  : state.requiresAppRestart
                    ? "Restart Antigravity required to apply host changes."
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
    i?.set(section.querySelector("[data-pu-summary]"), summary);
    i?.set(
      section.querySelector("[data-pu-checked]"),
      state.lastChecked ? "Last checked: {time}" : "",
      {
        time: () =>
          new Intl.DateTimeFormat(i?.language || "en", {
            dateStyle: "short",
            timeStyle: "medium",
          }).format(new Date(state.lastChecked)),
      },
    );
    setHidden(section.querySelector("[data-pu-latest]"), !state.available);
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
          (busy &&
            !["enabled", "reload", "devMode", "unlockDevMode"].includes(
              currentAction,
            )) ||
          state.checking ||
          state.installing
        ),
      );
    const install = section.querySelector("[data-pu-install]");
    setHidden(
      install,
      !state.available || !!state.paused || state.pluginEnabled === false,
    );
    install.disabled = busy || state.installing;
    const restartBtn = section.querySelector("[data-pu-restart-app]");
    if (restartBtn) {
      setHidden(
        restartBtn,
        !state.requiresAppRestart || state.pluginEnabled === false,
      );
      restartBtn.disabled = busy || state.installing || !!state.restartingApp;
    }
    const preRestartNote = section.querySelector("[data-pu-pre-restart-note]");
    if (preRestartNote) {
      const showPreRestart = Boolean(
        state.available &&
        state.requiresFullRestart &&
        state.pluginEnabled !== false,
      );
      if (showPreRestart) {
        i?.set(preRestartNote, platformUpdateKeys().preRestart);
      }
      setHidden(preRestartNote, !showPreRestart);
    }
    const enabled = section.querySelector("[data-pu-enabled]");
    enabled.checked = state.pluginEnabled !== false;
    enabled.disabled = busy || state.installing;
    i?.set(
      section.querySelector("[data-pu-enabled-description]"),
      state.pluginEnabled === false
        ? "Plugin disabled. Enable it here to restore customizations. Desktop and browser access must be enabled separately."
        : "Pause all customizations without uninstalling. Your settings and sessions are kept.",
    );
    const devUnlocked = Boolean(
      state.devModeUnlocked || state.devMode || devModeUnlockedLocal,
    );
    const devRow = section.querySelector("[data-pu-dev-row]");
    if (devRow) setHidden(devRow, !devUnlocked);
    const devInput = section.querySelector("[data-pu-dev-mode]");
    if (devInput) {
      devInput.checked = state.devMode === true;
      devInput.disabled =
        busy || state.installing || state.pluginEnabled === false;
    }
    const devHint = section.querySelector("[data-pu-dev-hint]");
    if (devHint) {
      if (!devUnlocked && versionTapCount >= 5 && versionTapCount < 8) {
        i?.set(devHint, "Tap {count} more times to unlock Dev Mode", {
          count: 8 - versionTapCount,
        });
      } else {
        i?.set(devHint, "");
      }
    }
    setAttr(section, "aria-busy", String(!!(busy || state.installing)));
    paintAllReleaseNotes();
    paintInstallDialog();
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
      maybePromptPostUpdateRestart(state);
    } catch {}
  }
  function findSettingsAnchorNav() {
    return (
      document.querySelector("[data-testid=settings-nav-item-App]") ||
      document.querySelector("[data-testid=settings-nav-item-General]")
    );
  }
  function navLabelText(nav) {
    if (!nav) return "";
    const span = nav.querySelector?.(
      ':scope > span:not([data-agpa-settings-icon]):not([aria-hidden="true"]):not(.google-symbols)',
    );
    return (span?.textContent ?? nav.textContent ?? "").trim();
  }
  async function openAndCheck() {
    if (!findSettingsAnchorNav())
      document.querySelector("[data-testid=settings-button]")?.click();
    for (let n = 0; n < 30; n++) {
      const nav = findSettingsAnchorNav();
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
    const rawNative = String(
      nativeLabels.get(label) || label.textContent || "",
    ).trim();
    const isRestartUpdate = /restart\s+to\s+update|重启.*更新|重啟.*更新/i.test(
      rawNative,
    );
    getI18n()?.set(
      label,
      isRestartUpdate
        ? "Restart Antigravity to Update"
        : "Check Antigravity Updates",
    );
    if (isRestartUpdate) {
      official.setAttribute("data-pu-native-restart-update", "");
    } else {
      official.removeAttribute("data-pu-native-restart-update");
    }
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
    if (event.key !== "Escape") return;
    if (restartAppDialog?.open) {
      event.preventDefault();
      event.stopImmediatePropagation();
      restartAppDialog.close();
      paint();
      return;
    }
    if (appUpdateDialog?.open) {
      event.preventDefault();
      event.stopImmediatePropagation();
      pendingAppUpdateTarget = null;
      appUpdateDialog.close();
      return;
    }
    if (installDialog?.open) {
      event.preventDefault();
      event.stopImmediatePropagation();
      installDialog.close();
      paint();
      return;
    }
    if (disableDialog?.open) {
      event.preventDefault();
      event.stopImmediatePropagation();
      disableDialog.close();
      paint();
    }
  }
  const RESTART_UPDATE_TEXT_RE =
    /^(?:restart\s+(?:antigravity\s+)?to\s+update|重启(?:antigravity)?(?:以|并)?更新|重啟(?:antigravity)?(?:以|並)?更新)$/i;
  function onNativeRestartUpdateClick(event) {
    if (bypassAppUpdateGuard || stopped) return;
    const btn = event.target?.closest?.("button,[role=menuitem]");
    if (!btn) return;
    if (
      btn.closest(
        "[data-agpa-plugin-updates],[data-pu-app-update-dialog],[data-pu-install-dialog]",
      )
    )
      return;
    const isMarked = btn.hasAttribute("data-pu-native-restart-update");
    const text = String(btn.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!isMarked && !RESTART_UPDATE_TEXT_RE.test(text)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openAppUpdateDialog(btn);
  }
  document.addEventListener("click", onNativeRestartUpdateClick, true);
  window.addEventListener("keydown", escape, true);
  function mount() {
    if (stopped) return;
    updateMenu();
    const pluginPage =
      globalThis.__AGSettingsNavigation?.getPage?.("plugin") || null;
    const nav = findSettingsAnchorNav(),
      navLabel = navLabelText(nav),
      heading = navLabel
        ? [...document.querySelectorAll("[role=dialog] h2")].find(
            (h) => h.textContent.trim() === navLabel,
          )
        : null,
      appHost = heading?.closest("div.p-6,div.p-4");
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
      reload.onclick = async () => {
        if (busy || state.installing) return;
        try {
          const latest = await request("status");
          if (latest) {
            state = latest;
            paint();
            if (latest.requiresAppRestart) {
              openRestartAppDialog("reload", latest);
              return;
            }
          }
        } catch {}
        act("reload");
      };
      const restartAppBtn = node("button", "Close & restart Antigravity", {
        type: "button",
        class: "agpa-pu-primary",
        "data-pu-restart-app": "",
        hidden: "",
      });
      restartAppBtn.onclick = () => {
        if (busy || state.installing) return;
        openRestartAppDialog("update", state);
      };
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
      const installCancel = node("button", "Cancel", { type: "button" }),
        installConfirm = node("button", "Confirm and install", {
          type: "button",
          class: "agpa-pu-primary",
          "data-pu-install-confirm": "",
        });
      installCancel.onclick = () => {
        installDialog.close();
        paint();
      };
      installConfirm.onclick = () => {
        crossVersionNoticeAckLocal = true;
        installDialog.close();
        act("install");
      };
      installDialog = node("dialog", null, {
        class: "agpa-pu-confirm agpa-pu-install-dialog",
        "data-pu-install-dialog": "",
        "data-browser-occluder": "true",
        "aria-labelledby": "agpa-pu-install-title",
      });
      dialogNotesBox = createReleaseNotesBox("dialog");
      installDialog.append(
        node("h3", "Before installing this update", {
          id: "agpa-pu-install-title",
        }),
        node("p", null, { "data-pu-install-summary": "" }),
        dialogNotesBox.root,
        node("p", null, {
          class: "agpa-pu-callout",
          "data-pu-install-note": "",
        }),
        node(
          "p",
          "Click Confirm and install to update the plugin now. Your settings and open pages will be kept.",
        ),
        node("div", null, { class: "agpa-pu-actions" }),
      );
      installDialog.lastElementChild.append(installCancel, installConfirm);
      installDialog.addEventListener("cancel", () => queueMicrotask(paint));
      document.body.append(installDialog);
      install.onclick = () => {
        if (busy || state.installing) return;
        const hasNotes = Boolean(state.available && pickReleaseNotes(state));
        const needsFullRestart = Boolean(
          state.available && state.requiresFullRestart,
        );
        if (
          !hasNotes &&
          !needsFullRestart &&
          (state.crossVersionNoticeAck || crossVersionNoticeAckLocal)
        ) {
          act("install");
          return;
        }
        paintInstallDialog();
        if (!installDialog.open) installDialog.showModal();
        installConfirm.focus();
      };
      const actions = node("div", null, { class: "agpa-pu-actions" });
      actions.append(reload, check, install, restartAppBtn);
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
        "data-browser-occluder": "true",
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
      document.body.append(disableDialog);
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
        statusCopy = node("div", null, {
          class: "agpa-pu-copy agpa-pu-version-trigger",
          "data-pu-version-trigger": "",
        });
      statusCopy.append(
        node("p", null, { "data-pu-current": "", class: "agpa-pu-title" }),
        node("p", null, { "data-pu-latest": "" }),
        node("p", null, {
          "data-pu-summary": "",
          role: "status",
          "aria-live": "polite",
        }),
        node("p", null, { "data-pu-checked": "" }),
        node("p", null, {
          "data-pu-pre-restart-note": "",
          class: "agpa-pu-callout",
          hidden: "",
        }),
        node("p", null, {
          "data-pu-dev-hint": "",
          class: "agpa-pu-dev-hint",
          role: "status",
          "aria-live": "polite",
        }),
      );
      statusCopy.addEventListener("click", () => {
        if (
          stopped ||
          state.devModeUnlocked ||
          state.devMode ||
          devModeUnlockedLocal
        ) {
          return;
        }
        const now = Date.now();
        if (now - versionTapLastAt > 1500) versionTapCount = 0;
        versionTapLastAt = now;
        versionTapCount++;
        if (versionTapTimer) {
          clearTimeout(versionTapTimer);
          versionTapTimer = null;
        }
        if (versionTapCount >= 8) {
          versionTapCount = 0;
          devModeUnlockedLocal = true;
          paint();
          void act("unlockDevMode", true);
          return;
        }
        if (versionTapCount >= 5) {
          paint();
        }
        versionTapTimer = setTimeout(() => {
          versionTapTimer = null;
          if (versionTapCount > 0) {
            versionTapCount = 0;
            paint();
          }
        }, 1600);
      });
      statusRow.append(statusCopy, actions);
      const notesRow = node("div", null, {
        class: "agpa-pu-row agpa-pu-notes-row",
        "data-pu-notes-row": "",
        hidden: "",
      });
      sectionNotesBox = createReleaseNotesBox("section");
      notesRow.append(sectionNotesBox.root);
      const devRow = node("div", null, {
          class: "agpa-pu-row",
          "data-pu-dev-row": "",
          hidden: "",
        }),
        devLabel = node("label", null, { class: "agpa-pu-toggle" }),
        devCopy = node("div", null, { class: "agpa-pu-copy" }),
        devInput = node("input", null, {
          type: "checkbox",
          "data-pu-dev-mode": "",
        });
      devInput.addEventListener("change", () =>
        act("devMode", devInput.checked),
      );
      devCopy.append(
        node("span", "Dev Mode", { class: "agpa-pu-title" }),
        node(
          "p",
          "Show unreviewed experimental features (anime pets, custom 2D sprites, and extended themes). Turning off reverts to standard defaults.",
        ),
      );
      devLabel.append(devCopy, devInput);
      devRow.append(devLabel);
      const card = node("div", null, { class: "agpa-pu-card" });
      card.append(control, autoRow, statusRow, notesRow, devRow);
      section.append(node("h3", "Plugin updates"), card);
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
    observer?.takeRecords?.();
  }
  const style = node("style");
  style.textContent =
    ".agpa-plugin-update-section{display:flex;flex-direction:column;gap:8px;margin-top:20px;font-family:var(--agpa-settings-font,inherit);font-size:13px;color:var(--foreground,#0a0a0c)}.agpa-plugin-update-section>h3{display:inline-flex;align-items:center;gap:6px;font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:var(--agpa-section-title-lh,1.4);margin:0;color:var(--foreground,#0a0a0c)}.agpa-plugin-update-section>h3::after{content:var(--agpa-plugin-badge,'(plugin)') / '';font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3)}.agpa-pu-card{display:flex;flex-direction:column;border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}.agpa-pu-row{box-sizing:border-box;width:100%;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3))}.agpa-pu-row+.agpa-pu-row{border-top:1px solid var(--border,rgba(10,10,12,.08))}.agpa-pu-status-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.agpa-pu-copy{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}.agpa-pu-title{font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);line-height:var(--agpa-row-title-lh,1.4);color:var(--foreground,#0a0a0c);margin:0}.agpa-plugin-update-section p{font-size:var(--agpa-row-desc-size,12.25px);line-height:var(--agpa-row-desc-lh,1.45);color:var(--muted-foreground,#71717a);margin:0}.agpa-plugin-update-section p.agpa-pu-title{font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);line-height:var(--agpa-row-title-lh,1.4);color:var(--foreground,#0a0a0c)}.agpa-plugin-update-section p:empty{display:none}.agpa-pu-toggle{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;cursor:pointer}.agpa-pu-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex-shrink:0}.agpa-pu-actions button{display:inline-flex;gap:6px;align-items:center;background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;border:0;border-radius:999px;padding:6px 14px;cursor:pointer}.agpa-pu-actions button:hover:not(:disabled){background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}.agpa-pu-actions button.agpa-pu-primary{background:var(--primary,#2f75c3);color:var(--primary-foreground,#fff);border-radius:8px}.agpa-pu-actions button[hidden]{display:none}.agpa-pu-actions button:disabled{opacity:.5;cursor:wait}.agpa-pu-spin{display:inline-block;animation:agpa-plugin-update-spin 1s linear infinite}@keyframes agpa-plugin-update-spin{to{transform:rotate(360deg)}}";
  style.textContent +=
    "body[data-agpa-plugin-disabled] [data-agpa-open-gemini]{display:none!important}.agpa-pu-toggle input{appearance:none;-webkit-appearance:none;position:relative;width:var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11));height:var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6));border-radius:9999px;background:var(--agpa-switch-off-bg,color-mix(in srgb,var(--foreground,#0a0a0c) 16%,var(--card,var(--background,#fff))));cursor:pointer;flex-shrink:0;transition:background-color .2s ease-in-out;border:0;margin:0}.agpa-pu-toggle input::after{content:'';position:absolute;top:50%;left:0;width:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));height:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transform:translate(var(--agpa-switch-off-x,calc((var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%);transition:transform .2s ease-in-out}.agpa-pu-toggle input:checked{background:var(--agpa-switch-on-bg,var(--color-primary,var(--primary,#2f71e3)))}.agpa-pu-toggle input:checked::after{transform:translate(var(--agpa-switch-on-x,calc(var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4)) - (var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%)}.agpa-pu-toggle input:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}.agpa-pu-confirm{position:fixed!important;inset:0!important;margin:auto!important;width:min(480px,calc(100vw - 40px));max-width:calc(100vw - 40px);height:fit-content;max-height:calc(100vh - 48px);overflow:auto;box-sizing:border-box;padding:24px;border-radius:14px;border:1px solid var(--border,rgba(10,10,12,.12));background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit);font-size:13px;line-height:1.6;box-shadow:0 20px 56px rgba(0,0,0,.24);z-index:2147483000}.agpa-pu-confirm.agpa-pu-install-dialog{width:min(560px,calc(100vw - 40px))}.agpa-pu-confirm:not([open]){display:none!important}.agpa-pu-confirm h3{font-size:16px;font-weight:600;margin:0 0 10px}.agpa-pu-confirm p{margin:0 0 10px;color:var(--muted-foreground,#71717a);font-size:13px;line-height:1.55}.agpa-pu-confirm .agpa-pu-callout{padding:10px 12px;border-radius:10px;border:1px solid color-mix(in srgb,var(--primary,#2f75c3) 26%,transparent);background:color-mix(in srgb,var(--primary,#2f75c3) 7%,transparent);color:var(--foreground,#0a0a0c)}.agpa-pu-confirm::backdrop{background:rgba(0,0,0,.42)}.agpa-pu-confirm .agpa-pu-actions{justify-content:flex-end;margin-top:18px}.agpa-pu-danger{background:#dc2626!important;color:#fff!important;border-radius:8px!important}.agpa-pu-row[hidden]{display:none!important}.agpa-pu-version-trigger{user-select:none}.agpa-pu-dev-hint{font-size:11.5px!important;color:var(--primary,#2f75c3)!important}.agpa-pu-restart-files{font-size:11.5px!important;word-break:break-all}.agpa-pu-notes{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:10px;border:1px solid var(--border,rgba(10,10,12,.08));background:color-mix(in srgb,var(--secondary,rgba(10,10,12,.04)) 65%,transparent)}.agpa-pu-notes[hidden]{display:none!important}.agpa-pu-notes-dialog{margin:0 0 12px}.agpa-pu-notes-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.agpa-pu-notes-title{font-size:12.5px;font-weight:600;color:var(--foreground,#0a0a0c)}.agpa-pu-notes-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.agpa-pu-notes-btn{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;border:1px solid var(--border,rgba(10,10,12,.12));background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:11.5px;font-weight:500;line-height:1.35;cursor:pointer}.agpa-pu-notes-btn:hover:not(:disabled){background:var(--secondary,rgba(10,10,12,.06))}.agpa-pu-notes-btn:disabled{opacity:.55;cursor:wait}.agpa-pu-notes-btn[hidden]{display:none!important}.agpa-pu-notes-meta{font-size:11.5px!important;color:var(--muted-foreground,#71717a)!important;margin:0!important}.agpa-pu-notes-meta[hidden]{display:none!important}.agpa-pu-notes-body{max-height:220px;overflow:auto;display:flex;flex-direction:column;gap:6px;color:var(--foreground,#0a0a0c);font-size:12.5px;line-height:1.55;padding-right:2px}.agpa-pu-notes-heading{font-size:12.5px;font-weight:600;margin:4px 0 0;color:var(--foreground,#0a0a0c)}.agpa-pu-notes-heading:first-child{margin-top:0}.agpa-pu-notes-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px}.agpa-pu-notes-list li{color:var(--foreground,#0a0a0c)}.agpa-pu-notes-para{margin:0!important;color:var(--foreground,#0a0a0c)!important;font-size:12.5px!important;line-height:1.55!important}.agpa-pu-notes-body code{font-family:inherit;font-size:11.5px;padding:1px 4px;border-radius:4px;background:color-mix(in srgb,var(--foreground,#0a0a0c) 8%,transparent)}.agpa-pu-notes-original{margin-top:6px;padding-top:8px;border-top:1px dashed var(--border,rgba(10,10,12,.14));display:flex;flex-direction:column;gap:6px}.agpa-pu-notes-original[hidden]{display:none!important}.agpa-pu-notes-original-label{font-size:11.5px;font-weight:600;color:var(--muted-foreground,#71717a)}";
  document.head.append(style);
  function runMount() {
    queued = false;
    mountTimer = null;
    if (stopped) return;
    mount();
  }
  const scheduleMount = () => {
    if (queued || mountTimer || stopped) return;
    const now = Date.now();
    if (now - mountBurstAt > 16) {
      mountBurst = 0;
      mountBurstAt = now;
    }
    mountBurst++;
    if (mountBurst <= 4 && typeof queueMicrotask === "function") {
      queued = true;
      queueMicrotask(runMount);
    } else {
      const delay = mountBurst > 24 ? 120 : 16;
      mountTimer = setTimeout(runMount, delay);
    }
  };
  const observer = new MutationObserver((records) => {
    if (
      globalThis.__AGPAAffectsRegion?.(
        records,
        "[role=dialog],[data-testid^=settings-nav-item-],[data-agpa-plugin-page],[data-testid=title-menu-bar-item],[data-testid=title-menu-bar-option]",
      ) === false
    )
      return;
    scheduleMount();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("agpa:settings-page", scheduleMount);
  let pollTick = 0;
  const interval = setInterval(() => {
    pollTick++;
    if (
      document.documentElement?.getAttribute?.(
        "data-agpa-battery-power-save",
      ) === "true" &&
      pollTick % 2 === 1
    ) {
      return;
    }
    if (!document.hidden && section?.getClientRects().length) refresh();
  }, 1500);
  const unsubscribe = getI18n()?.subscribe?.(paint) || (() => {});
  globalThis.__AGPluginUpdates = {
    version: VERSION,
    onResult(id, ok, next) {
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      clearTimeout(p.timer);
      ok ? p.resolve(next) : p.reject(Error("failed"));
    },
    onTranslateResult(res) {
      const id = res?.requestId;
      if (!id) return;
      const p = translatePending.get(id);
      if (!p) return;
      translatePending.delete(id);
      clearTimeout(p.timer);
      p.resolve(res);
    },
    status: () => state,
    openAndCheck,
    destroy() {
      stopped = true;
      if (mountTimer) {
        clearTimeout(mountTimer);
        mountTimer = null;
      }
      if (versionTapTimer) {
        clearTimeout(versionTapTimer);
        versionTapTimer = null;
      }
      observer.disconnect();
      clearInterval(interval);
      unsubscribe();
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error("closed"));
      }
      pending.clear();
      for (const p of translatePending.values()) {
        clearTimeout(p.timer);
        p.reject(Error("closed"));
      }
      translatePending.clear();
      disableDialog?.close();
      disableDialog?.remove();
      installDialog?.close();
      installDialog?.remove();
      appUpdateDialog?.close();
      appUpdateDialog?.remove();
      restartAppDialog?.close();
      restartAppDialog?.remove();
      pendingAppUpdateTarget = null;
      document.removeEventListener("click", onNativeRestartUpdateClick, true);
      window.removeEventListener("keydown", escape, true);
      for (const el of document.querySelectorAll(
        "[data-pu-native-restart-update]",
      ))
        el.removeAttribute("data-pu-native-restart-update");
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
