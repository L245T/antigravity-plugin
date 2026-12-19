/* On-demand Google Flow webview sharing persist:agpa-gemini for Nano Banana image generation. */
(() => {
  "use strict";
  const VERSION = "1.0.11";
  if (globalThis.__AGFlowImage?.version === VERSION) return;
  globalThis.__AGFlowImage?.destroy();

  const i18n = globalThis.__AGPAI18n;
  const flowDom = globalThis.__AGPA_FLOW_DOM__ || null;
  const t = (key, values) => (i18n ? i18n.t(key, values) : key);
  const useNativeGemini =
    location.protocol === "http:" &&
    typeof globalThis.electronNative?.wcvBrowser?.acquire === "function";
  const PARTITION = useNativeGemini
    ? "persist:hub-browser-agpa-gemini"
    : "persist:agpa-gemini";
  const FLOW_URL = flowDom?.FLOW_URL || "https://flow.google.com/";
  const ISOLATED_WORLD = 6733;

  let destroyed = false;
  let dialog = null;
  let guest = null;
  let banner = null;
  let liveBanner = null;
  let liveHideTimer = null;
  let originBadge = null;
  let statusBadge = null;
  let guestReady = false;
  let dialogVisible = false;
  let activeJob = null;
  const listeners = [];

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    listeners.push(() => target.removeEventListener(type, fn, opts));
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") node.textContent = v;
      else if (v !== null && v !== undefined && v !== false)
        node.setAttribute(k, v === true ? "" : String(v));
    }
    for (const c of children) if (c) node.append(c);
    if (i18n?.attrs) i18n.attrs(node, attrs);
    return node;
  }

  const style = el("style", { id: "agpa-flow-image-styles" });
  style.textContent = `
    .agpa-flow-dialog{position:fixed;inset:42px 24px 24px 24px;width:auto;height:auto;max-width:none;max-height:none;margin:0;padding:0;border:1px solid var(--border,rgba(10,10,12,.14));border-radius:14px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);box-shadow:0 20px 56px rgba(0,0,0,.28);z-index:2147483000;display:flex;flex-direction:column;overflow:hidden;font-family:inherit;font-size:12.5px;line-height:1.4}
    .agpa-flow-dialog::backdrop{background:rgba(0,0,0,.35)}
    .agpa-flow-dialog[data-parked="true"]{position:fixed;left:-200vw;top:0;width:1180px;height:820px;inset:auto;visibility:hidden;pointer-events:none;box-shadow:none;z-index:-1}
    .agpa-flow-bar{display:flex;align-items:center;gap:6px;padding:8px 12px;border-bottom:1px solid var(--border,rgba(10,10,12,.09));background:var(--card,var(--background,#fff));flex:0 0 auto;-webkit-app-region:no-drag}
    .agpa-flow-title{font-weight:600;font-size:13px;margin-inline-end:4px}
    .agpa-flow-pill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06));color:var(--muted-foreground,#71717a);font-size:11px;white-space:nowrap}
    .agpa-flow-spacer{flex:1 1 auto}
    .agpa-flow-btn{display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 9px;border:1px solid var(--border,rgba(10,10,12,.1));border-radius:7px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12px;font-weight:500;line-height:1;cursor:pointer;white-space:nowrap}
    .agpa-flow-btn:hover{background:var(--secondary,rgba(10,10,12,.06))}
    .agpa-flow-banner{position:relative;overflow:hidden;display:flex;align-items:center;gap:8px;padding:8px 12px;background:color-mix(in srgb,var(--primary,#2f75c3) 5%,var(--background,#fff));border-bottom:1px solid color-mix(in srgb,var(--primary,#2f75c3) 20%,var(--border,rgba(10,10,12,.08)));color:var(--foreground,#0a0a0c);font-size:12px;flex:0 0 auto;transition:background-color 240ms ease,border-color 240ms ease}
    :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-flow-banner{background:color-mix(in srgb,var(--primary,#2f71e3) 10%,var(--background,#181a1f));border-bottom-color:color-mix(in srgb,var(--primary,#2f71e3) 26%,var(--border,rgba(255,255,255,.1)))}
    .agpa-flow-banner:not([data-tone="warn"])::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,rgba(66,133,244,.86),rgba(52,168,83,.82),rgba(250,187,5,.86),rgba(234,67,53,.84),rgba(139,92,246,.86),rgba(66,133,244,.86));background-size:200% 100%;opacity:.94;pointer-events:none;animation:agpa-flow-ribbon 2.5s linear infinite}
    :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-flow-banner:not([data-tone="warn"])::after{opacity:1}
    :root[data-agpa-glow-static="true"] .agpa-flow-banner:not([data-tone="warn"])::after{animation:none!important}
    @media(prefers-reduced-motion:reduce){.agpa-flow-banner:not([data-tone="warn"])::after{animation:none!important}}
    @keyframes agpa-flow-ribbon{0%{background-position:0% 50%}100%{background-position:200% 50%}}
    .agpa-flow-banner[data-tone="warn"]{background:color-mix(in srgb,#f59e0b 12%,var(--background,#fff));border-bottom-color:color-mix(in srgb,#f59e0b 32%,transparent)}
    :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-flow-banner[data-tone="warn"]{background:color-mix(in srgb,#f59e0b 16%,var(--background,#181a1f));border-bottom-color:color-mix(in srgb,#fbbf24 38%,transparent)}
    .agpa-flow-banner[hidden]{display:none}
    .agpa-flow-body{position:relative;flex:1 1 auto;min-height:0;background:var(--background,#fff)}
    .agpa-flow-body webview{width:100%;height:100%;border:0;display:flex}
    .agpa-flow-live-banner{position:fixed;top:calc(var(--agpa-titlebar-height,36px) + 10px);left:50%;transform:translateX(-50%) translateY(-6px);z-index:2147483000;overflow:hidden;display:inline-flex;align-items:center;gap:9px;max-width:min(420px,calc(100vw - 32px));padding:8px 14px 10px;border-radius:12px;border:1px solid color-mix(in srgb,var(--primary,#2f75c3) 24%,var(--border,rgba(15,23,42,.1)));background:color-mix(in srgb,var(--primary,#2f75c3) 5%,var(--card,var(--background,rgba(255,255,255,.94))));backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:var(--foreground,#0f172a);font-family:inherit;font-size:12.5px;line-height:1.35;box-shadow:0 12px 30px -10px rgba(15,23,42,.16),0 2px 6px rgba(15,23,42,.04);opacity:0;pointer-events:none;transition:opacity 220ms ease,transform 220ms cubic-bezier(.22,1,.36,1)}
    :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-flow-live-banner{border-color:color-mix(in srgb,var(--primary,#2f71e3) 30%,var(--border,rgba(255,255,255,.12)));background:color-mix(in srgb,var(--primary,#2f71e3) 10%,var(--card,var(--background,rgba(24,26,31,.92))));color:var(--foreground,#f3f4f6);box-shadow:0 16px 36px -10px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.3)}
    .agpa-flow-live-banner[data-visible="true"]{opacity:1;transform:translateX(-50%) translateY(0)}
    .agpa-flow-live-banner::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,rgba(66,133,244,.88),rgba(52,168,83,.84),rgba(250,187,5,.88),rgba(234,67,53,.86),rgba(139,92,246,.88),rgba(66,133,244,.88));background-size:200% 100%;opacity:.96;pointer-events:none;animation:agpa-flow-ribbon 2.5s linear infinite}
    .agpa-flow-live-ring{width:14px;height:14px;border-radius:9999px;background:conic-gradient(from 0deg,#4285f4,#34a853,#fbbc05,#ea4335,#4285f4);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 calc(100% - 1.8px));mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 calc(100% - 1.8px));animation:agpa-flow-ring-spin 1.05s linear infinite;flex-shrink:0}
    .agpa-flow-live-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
    @keyframes agpa-flow-ring-spin{to{transform:rotate(360deg)}}
    :root[data-agpa-glow-static="true"] .agpa-flow-live-banner::after,:root[data-agpa-glow-static="true"] .agpa-flow-live-ring{animation:none!important}
    @media(prefers-reduced-motion:reduce){.agpa-flow-live-banner::after,.agpa-flow-live-ring{animation:none!important}}
  `;
  document.head.append(style);

  function classifyFlowUrl(rawUrl) {
    try {
      const u = new URL(String(rawUrl || ""));
      if (!["https:", "http:"].includes(u.protocol))
        return { kind: "other", origin: "" };
      if (
        u.origin === "https://labs.google" ||
        u.origin === "https://flow.google.com"
      ) {
        return { kind: "flow", origin: u.origin };
      }
      if (
        [
          "https://accounts.google.com",
          "https://consent.google.com",
          "https://myaccount.google.com",
        ].includes(u.origin)
      ) {
        return { kind: "auth", origin: u.origin };
      }
      return { kind: "other", origin: u.origin };
    } catch {
      return { kind: "other", origin: "" };
    }
  }

  function safeUrl() {
    try {
      return guest?.getURL?.() || guest?.getAttribute?.("src") || "";
    } catch {
      return "";
    }
  }

  function syncToolbar() {
    if (!originBadge || !statusBadge) return;
    const url = safeUrl();
    const info = classifyFlowUrl(url);
    originBadge.textContent =
      info.kind === "flow"
        ? "Google Flow"
        : info.kind === "auth"
          ? t("Google sign-in")
          : info.origin || "Google Flow";
  }

  function setBanner(text, tone = "info") {
    if (!banner) return;
    if (!text) {
      banner.textContent = "";
      banner.hidden = true;
      banner.removeAttribute("data-tone");
      return;
    }
    banner.textContent = text;
    banner.setAttribute("data-tone", tone);
    banner.hidden = false;
  }

  function setJobProgress(state) {
    if (destroyed) return;
    if (liveHideTimer && typeof clearTimeout === "function") {
      clearTimeout(liveHideTimer);
      liveHideTimer = null;
    }
    if (state?.active) {
      if (!liveBanner || !liveBanner.isConnected) {
        const ring = el("span", {
          class: "agpa-flow-live-ring",
          "aria-hidden": "true",
        });
        const label = el("span", {
          class: "agpa-flow-live-text",
          text: "Generating via Google Flow…",
        });
        liveBanner = el(
          "div",
          {
            class: "agpa-flow-live-banner",
            "data-agpa-flow-live": "",
            role: "status",
            "aria-live": "polite",
          },
          ring,
          label,
        );
        document.body?.append(liveBanner);
        void liveBanner.offsetWidth;
      }
      liveBanner.setAttribute("data-visible", "true");
      return;
    }
    if (!liveBanner) return;
    liveBanner.removeAttribute("data-visible");
    liveHideTimer = setTimeout(() => {
      liveHideTimer = null;
      if (liveBanner && !liveBanner.hasAttribute("data-visible")) {
        liveBanner.remove();
        liveBanner = null;
      }
    }, 240);
  }

  function ensureGuest(initialUrl = FLOW_URL) {
    if (destroyed) return null;
    if (dialog?.isConnected && guest?.isConnected) return guest;

    const backBtn = el("button", {
      type: "button",
      class: "agpa-flow-btn",
      "aria-label": "Back",
      title: "Back",
      text: "←",
    });
    const fwdBtn = el("button", {
      type: "button",
      class: "agpa-flow-btn",
      "aria-label": "Forward",
      title: "Forward",
      text: "→",
    });
    const reloadBtn = el("button", {
      type: "button",
      class: "agpa-flow-btn",
      "aria-label": "Reload",
      title: "Reload",
      text: "↻",
    });
    const extBtn = el("button", {
      type: "button",
      class: "agpa-flow-btn",
      "aria-label": "Open in browser",
      title: "Open in browser",
      text: "↗",
    });
    const hideBtn = el("button", {
      type: "button",
      class: "agpa-flow-btn",
      "data-agpa-flow-hide": "",
      text: t("Hide"),
    });
    const closeBtn = el("button", {
      type: "button",
      class: "agpa-flow-btn",
      "data-agpa-flow-close": "",
      "aria-label": "Close",
      title: "Close",
      text: "×",
    });

    originBadge = el("span", {
      class: "agpa-flow-pill",
      text: "Google Flow",
    });
    statusBadge = el("span", {
      class: "agpa-flow-pill",
      text: t("Shared Gemini session"),
    });
    banner = el("div", {
      class: "agpa-flow-banner",
      role: "status",
      "aria-live": "polite",
      hidden: true,
    });

    const bar = el(
      "div",
      { class: "agpa-flow-bar" },
      el("span", { class: "agpa-flow-title", text: "Google Flow" }),
      originBadge,
      statusBadge,
      el("span", { class: "agpa-flow-spacer" }),
      backBtn,
      fwdBtn,
      reloadBtn,
      extBtn,
      hideBtn,
      closeBtn,
    );

    guest = el("webview", {
      partition: PARTITION,
      webpreferences:
        "nodeIntegration=no,contextIsolation=yes,sandbox=yes,webSecurity=yes,allowRunningInsecureContent=no",
      "aria-label": "Google Flow",
    });
    const body = el("div", { class: "agpa-flow-body" }, guest);

    dialog = el(
      "dialog",
      {
        class: "agpa-flow-dialog",
        "data-agpa-flow-dialog": "",
        "data-parked": "true",
      },
      bar,
      banner,
      body,
    );
    document.body.append(dialog);

    listen(backBtn, "click", () => {
      try {
        if (guest?.canGoBack?.()) guest.goBack();
      } catch {}
    });
    listen(fwdBtn, "click", () => {
      try {
        if (guest?.canGoForward?.()) guest.goForward();
      } catch {}
    });
    listen(reloadBtn, "click", () => {
      try {
        guest?.reload?.();
      } catch {}
    });
    listen(extBtn, "click", () => {
      const url = safeUrl() || FLOW_URL;
      try {
        globalThis.electronNative?.openExternal?.(url);
      } catch {}
    });
    listen(hideBtn, "click", () => parkDialog());
    listen(closeBtn, "click", () => {
      if (activeJob) {
        parkDialog();
      } else {
        closeDialog();
      }
    });
    listen(dialog, "cancel", (e) => {
      e.preventDefault();
      if (activeJob) parkDialog();
      else closeDialog();
    });
    listen(guest, "dom-ready", () => {
      guestReady = true;
      syncToolbar();
    });
    listen(guest, "did-navigate", syncToolbar);
    listen(guest, "did-navigate-in-page", syncToolbar);

    guest.setAttribute("src", initialUrl);
    return guest;
  }

  function showDialog(bannerText = "", tone = "info") {
    ensureGuest();
    if (!dialog) return;
    dialogVisible = true;
    dialog.removeAttribute("data-parked");
    dialog.setAttribute("data-browser-occluder", "true");
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }
    if (bannerText) setBanner(bannerText, tone);
    syncToolbar();
  }

  function parkDialog() {
    if (!dialog) return;
    dialogVisible = false;
    dialog.removeAttribute("data-browser-occluder");
    if (dialog.open) {
      try {
        dialog.close();
      } catch {
        dialog.removeAttribute("open");
      }
    }
    dialog.setAttribute("data-parked", "true");
    dialog.setAttribute("open", "");
  }

  function closeDialog() {
    if (!dialog) return;
    dialogVisible = false;
    dialog.removeAttribute("data-browser-occluder");
    setBanner("");
    if (dialog.open) {
      try {
        dialog.close();
      } catch {
        dialog.removeAttribute("open");
      }
    }
    dialog.setAttribute("data-parked", "true");
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitGuestReady(timeoutMs = 20000) {
    const start = Date.now();
    while (!destroyed && Date.now() - start < timeoutMs) {
      if (guestReady && guest?.isConnected) return true;
      await sleep(200);
    }
    return guestReady && Boolean(guest?.isConnected);
  }

  async function execInGuest(code) {
    if (!guest?.isConnected) {
      throw Error("flowGuestUnavailable");
    }
    if (
      typeof globalThis.electronNative?.executeJavaScriptInIsolatedWorld ===
        "function" &&
      typeof guest.getWebContentsId === "function"
    ) {
      const wcId = guest.getWebContentsId();
      if (Number.isInteger(wcId) && wcId > 0) {
        return globalThis.electronNative.executeJavaScriptInIsolatedWorld(
          wcId,
          ISOLATED_WORLD,
          code,
        );
      }
    }
    if (typeof guest.executeJavaScript === "function") {
      return guest.executeJavaScript(code, true);
    }
    throw Error("flowGuestUnavailable");
  }

  async function inspectGuestState() {
    const url = safeUrl();
    const info = classifyFlowUrl(url);
    if (info.kind === "auth") {
      return { state: "needs_sign_in", url };
    }
    if (info.kind !== "flow") {
      return { state: "loading", url };
    }
    try {
      const expr = flowDom?.buildInspectExpression
        ? flowDom.buildInspectExpression()
        : `(() => {
            const isVisible = (el) => {
              if (!el || !el.isConnected) return false;
              const s = getComputedStyle(el);
              if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
              const r = el.getBoundingClientRect();
              return r.width > 6 && r.height > 6;
            };
            const bodyText = (document.body?.innerText || '').slice(0, 8000);
            const challengeIframe = [...document.querySelectorAll('iframe[src*="recaptcha"],iframe[src*="captcha"],iframe[title*="challenge"]')].find(isVisible);
            const challengeText = /(?:verify\\s+you\\s+are\\s+human|i'm\\s+not\\s+a\\s+robot|recaptcha\\s+(?:evaluation|check|failed)|人机验证|请完成验证)/i.test(bodyText);
            if (challengeIframe || challengeText) return { state: 'needs_human_check', url: location.href };
            const inputs = [...document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]')].filter((el) => {
              if (!isVisible(el)) return false;
              const label = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('placeholder') || '')).toLowerCase();
              if (/search|搜索/.test(label)) return false;
              const r = el.getBoundingClientRect();
              return r.width >= 80 && r.height >= 16;
            });
            if (inputs.length > 0) return { state: 'ready', url: location.href };
            const buttons = [...document.querySelectorAll('button,[role="button"],a')].filter(isVisible);
            const newProjBtn = buttons.find((b) => /(?:^\\+?\\s*new\\s+project$|create\\s+new\\s+project|新建项目|新專案)/i.test((b.innerText || b.getAttribute('aria-label') || '').trim()));
            if (newProjBtn) return { state: 'needs_project', url: location.href };
            const signInBtn = buttons.find((b) => /^(?:sign\\s*in|log\\s*in|登录|登入)$/i.test((b.innerText || b.getAttribute('aria-label') || '').trim()));
            if (signInBtn) return { state: 'needs_sign_in', url: location.href };
            const consentBtn = buttons.find((b) => /^(?:i\\s*agree|accept|accept\\s*all|continue|get\\s*started|create\\s*with\\s*flow|同意|接受|开始使用)$/i.test((b.innerText || '').trim()));
            if (consentBtn) return { state: 'needs_consent', url: location.href };
            return { state: 'loading', url: location.href, readyState: document.readyState };
          })()`;
      return (await execInGuest(expr)) || { state: "loading", url };
    } catch (err) {
      return {
        state: "loading",
        url,
        error: err?.message || "inspectFailed",
      };
    }
  }

  async function clickNewProjectIfPresent() {
    try {
      const expr = flowDom?.buildClickNewProjectExpression
        ? flowDom.buildClickNewProjectExpression()
        : `(() => {
            const btn = [...document.querySelectorAll('button,[role="button"],a')]
              .find((b) => /(?:^\\+?\\s*new\\s+project$|create\\s+new\\s+project|新建项目|新專案)/i.test((b.innerText || b.getAttribute('aria-label') || '').trim()));
            if (!btn) return false;
            btn.click();
            return true;
          })()`;
      return Boolean(await execInGuest(expr));
    } catch {
      return false;
    }
  }

  async function snapshotImages() {
    try {
      const expr = flowDom?.buildSnapshotImagesExpression
        ? flowDom.buildSnapshotImagesExpression()
        : `(() => {
            const out = [];
            for (const img of document.querySelectorAll('img')) {
              const src = img.currentSrc || img.src || '';
              if (src && img.naturalWidth >= 128 && img.naturalHeight >= 128) out.push(src);
            }
            return out;
          })()`;
      return (await execInGuest(expr)) || [];
    } catch {
      return [];
    }
  }

  async function submitPromptInGuest({ prompt, aspectRatio, model, rawPrompt }) {
    if (flowDom?.buildSubmitPromptExpression) {
      return execInGuest(
        flowDom.buildSubmitPromptExpression({
          prompt,
          aspectRatio,
          model,
          rawPrompt,
        }),
      );
    }
    const payload = JSON.stringify({
      prompt: String(prompt || ""),
      aspectRatio: String(aspectRatio || ""),
      model: String(model || ""),
    });
    return execInGuest(`(async () => {
      const cfg = ${payload};
      const isVisible = (el) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return r.width > 6 && r.height > 6;
      };
      const inputs = [...document.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]')].filter((el) => isVisible(el));
      const input = inputs[0];
      if (!input) return { ok: false, error: 'composerNotFound' };
      input.focus();
      if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
        input.value = cfg.prompt;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        input.textContent = cfg.prompt;
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: cfg.prompt }));
      }
      return { ok: true, method: 'fallback' };
    })()`);
  }

  async function extractNewImages(
    baselineList,
    maxCount = 1,
    targetMime = "",
    imageIndex = null,
  ) {
    if (flowDom?.buildExtractImagesExpression) {
      return execInGuest(
        flowDom.buildExtractImagesExpression(baselineList, maxCount, {
          targetMime,
          imageIndex,
        }),
      );
    }
    const baselineJson = JSON.stringify(baselineList || []);
    return execInGuest(`(async () => {
      const baseline = new Set(${baselineJson});
      const freshImgs = [...document.querySelectorAll('img')].filter((img) => {
        const src = img.currentSrc || img.src || '';
        return src && !baseline.has(src) && img.complete && img.naturalWidth >= 256 && img.naturalHeight >= 256;
      });
      return { found: false, images: [], alertText: '' };
    })()`);
  }

  async function captureGuestSnapshot(maxElements = 60) {
    if (!guest?.isConnected || !flowDom?.buildInteractiveSnapshotExpression) {
      return null;
    }
    try {
      return await execInGuest(
        flowDom.buildInteractiveSnapshotExpression({ maxElements }),
      );
    } catch {
      return null;
    }
  }

  async function generateImage(options = {}) {
    if (destroyed) {
      return { ok: false, code: "destroyed", message: "Flow controller stopped." };
    }
    if (activeJob) {
      return {
        ok: false,
        code: "busy",
        message: "Another Google Flow image generation is already running.",
      };
    }
    const prompt = String(options.prompt || "").trim();
    if (!prompt) {
      return { ok: false, code: "invalidPrompt", message: "Prompt is required." };
    }
    const timeoutMs = Math.max(
      15000,
      Math.min(140000, Number(options.timeoutMs) || 120000),
    );
    const deadline = Date.now() + timeoutMs;
    activeJob = { prompt, startedAt: Date.now() };

    try {
      ensureGuest(FLOW_URL);
      if (options.showWindow) {
        showDialog(t("Generating image via Google Flow…"), "info");
      } else if (!dialogVisible) {
        parkDialog();
      }

      const ready = await waitGuestReady(25000);
      if (!ready) {
        return {
          ok: false,
          code: "loadTimeout",
          message: "Google Flow page did not finish loading.",
        };
      }

      // If guest drifted away from Flow / Google auth, navigate back to Flow
      const curInfo = classifyFlowUrl(safeUrl());
      if (curInfo.kind === "other") {
        try {
          guest.loadURL(FLOW_URL);
        } catch {
          guest.setAttribute("src", FLOW_URL);
        }
        await sleep(1500);
      }

      // Phase 1: Wait until Flow composer is ready (surfacing dialog if user sign-in / terms / human check is required)
      let clickedProject = false;
      let userPrompted = false;
      while (!destroyed && Date.now() < deadline) {
        const st = await inspectGuestState();
        if (st.state === "ready") {
          if (userPrompted && !options.showWindow) {
            setBanner(t("Generating image via Google Flow…"), "info");
          }
          break;
        }
        if (st.state === "needs_project" && !clickedProject) {
          clickedProject = await clickNewProjectIfPresent();
          await sleep(1200);
          continue;
        }
        if (
          st.state === "needs_sign_in" ||
          st.state === "needs_consent" ||
          st.state === "needs_human_check"
        ) {
          userPrompted = true;
          const msg =
            st.state === "needs_sign_in"
              ? t("Sign in to Google Flow below to continue image generation.")
              : st.state === "needs_human_check"
                ? t("Complete the verification check below to continue generating.")
                : t("Accept Google Flow terms below to continue image generation.");
          showDialog(msg, "warn");
        }
        await sleep(1200);
      }

      const preCheck = await inspectGuestState();
      if (preCheck.state !== "ready") {
        const pageSnapshot = await captureGuestSnapshot();
        return {
          ok: false,
          code: preCheck.state,
          needsUserAction:
            preCheck.state === "needs_sign_in" ||
            preCheck.state === "needs_human_check" ||
            preCheck.state === "needs_consent",
          canSelfDrive:
            preCheck.state !== "needs_sign_in" &&
            preCheck.state !== "needs_human_check",
          message:
            preCheck.state === "needs_sign_in"
              ? "Google Flow requires sign-in. Complete sign-in in the open Flow window inside Antigravity and retry."
              : preCheck.state === "needs_human_check"
                ? "Google Flow requires human verification. Complete the check in the open Flow window inside Antigravity and retry."
                : "Google Flow composer is not ready yet. Inspect pageSnapshot and use flow_inspect / flow_act to choose the right control.",
          ...(pageSnapshot ? { pageSnapshot } : {}),
        };
      }

      const baseline = await snapshotImages();
      const turnBaseline =
        (flowDom?.buildSnapshotTurnStateExpression
          ? await execInGuest(flowDom.buildSnapshotTurnStateExpression()).catch(
              () => null,
            )
          : null) || { feedbackCount: 0 };
      const submitted = await submitPromptInGuest({
        prompt,
        aspectRatio: options.aspectRatio,
        model: options.model,
      });
      if (!submitted?.ok) {
        showDialog(
          t("Could not locate Google Flow prompt box. Please check the Flow window."),
          "warn",
        );
        const pageSnapshot = await captureGuestSnapshot();
        return {
          ok: false,
          code: submitted?.error || "submitFailed",
          canSelfDrive: true,
          message:
            "Could not submit prompt to Google Flow via preset automation. Inspect pageSnapshot and use flow_inspect / flow_act.",
          ...(pageSnapshot ? { pageSnapshot } : {}),
        };
      }

      // Phase 2: Poll for newly generated high-res images (auto-nudge once on text-only reply)
      let feedbackBaseline = Number(turnBaseline.feedbackCount || 0);
      let idleAfterReplyPolls = 0;
      let nudgeCount = 0;
      while (!destroyed && Date.now() < deadline) {
        await sleep(1500);
        const st = await inspectGuestState();
        if (st.state === "needs_human_check" || st.state === "needs_sign_in") {
          showDialog(
            t("Complete the verification check below to continue generating."),
            "warn",
          );
          idleAfterReplyPolls = 0;
          continue;
        }
        const extracted = await extractNewImages(
          baseline,
          options.count || 1,
          options.targetMime || "",
        );
        if (extracted?.found && extracted.images?.length) {
          if (!options.showWindow) closeDialog();
          else setBanner("");
          return {
            ok: true,
            images: extracted.images,
            url: safeUrl(),
          };
        }
        if (extracted?.alertText) {
          showDialog(extracted.alertText, "warn");
          const pageSnapshot = await captureGuestSnapshot();
          return {
            ok: false,
            code: "flowError",
            canSelfDrive: true,
            message: extracted.alertText,
            ...(pageSnapshot ? { pageSnapshot } : {}),
          };
        }
        const repliedWithoutGenerating = Boolean(
          extracted &&
            !extracted.hasBusy &&
            !extracted.hasProgress &&
            extracted.composerTextLen === 0 &&
            Number(extracted.feedbackCount || 0) > feedbackBaseline,
        );
        if (repliedWithoutGenerating) {
          idleAfterReplyPolls++;
          if (idleAfterReplyPolls >= 2) {
            if (
              nudgeCount < 1 &&
              deadline - Date.now() > 10000 &&
              flowDom?.buildAutoNudgePrompt
            ) {
              nudgeCount++;
              feedbackBaseline = Number(extracted.feedbackCount || 0);
              idleAfterReplyPolls = 0;
              await submitPromptInGuest({
                rawPrompt: flowDom.buildAutoNudgePrompt(prompt),
              }).catch(() => null);
              continue;
            }
            const pageSnapshot = await captureGuestSnapshot();
            return {
              ok: false,
              code: "assistantRepliedWithoutGenerating",
              canSelfDrive: true,
              nudged: nudgeCount > 0,
              message: `Google Flow assistant finished a text reply without starting image generation (nudged=${nudgeCount}, imgCount=${extracted.imgCount ?? 0}). Inspect pageSnapshot and use flow_act to follow up.`,
              ...(pageSnapshot ? { pageSnapshot } : {}),
            };
          }
        } else {
          idleAfterReplyPolls = 0;
        }
      }

      const pageSnapshot = await captureGuestSnapshot();
      return {
        ok: false,
        code: "timeout",
        canSelfDrive: true,
        message:
          "Timed out waiting for Google Flow to generate the image. Inspect pageSnapshot and use flow_act to continue or extract.",
        ...(pageSnapshot ? { pageSnapshot } : {}),
      };
    } catch (error) {
      return {
        ok: false,
        code: "operationFailed",
        message: error?.message || "Google Flow image generation failed.",
      };
    } finally {
      activeJob = null;
    }
  }

  globalThis.__AGFlowImage = {
    version: VERSION,
    open(url) {
      showDialog("", "info");
      if (url && typeof url === "string" && classifyFlowUrl(url).kind === "flow") {
        try {
          guest?.loadURL?.(url);
        } catch {}
      }
      return { ok: true, url: safeUrl() };
    },
    hide: parkDialog,
    close: closeDialog,
    generateImage,
    async inspect(options = {}) {
      ensureGuest(FLOW_URL);
      if (options.showWindow) showDialog("", "info");
      else if (!dialogVisible) parkDialog();
      const ready = await waitGuestReady(15000);
      if (!ready) {
        return {
          ok: false,
          code: "loadTimeout",
          message: "Google Flow page did not finish loading.",
        };
      }
      const pageSnapshot = await captureGuestSnapshot(options.maxElements || 60);
      return {
        ok: Boolean(pageSnapshot),
        standalone: false,
        ...(pageSnapshot ? { pageSnapshot } : { code: "inspectFailed", message: "Could not inspect Google Flow DOM." }),
      };
    },
    async act(options = {}) {
      const action = String(options.action || "").trim();
      ensureGuest(FLOW_URL);
      if (options.showWindow) showDialog("", "info");
      else if (!dialogVisible) parkDialog();
      const ready = await waitGuestReady(15000);
      if (!ready) {
        return {
          ok: false,
          code: "loadTimeout",
          message: "Google Flow page did not finish loading.",
        };
      }
      if (action === "wait") {
        const ms = Math.max(100, Math.min(15000, Number(options.ms) || 2000));
        await sleep(ms);
        const pageSnapshot = await captureGuestSnapshot();
        return { ok: true, action: "wait", waitedMs: ms, ...(pageSnapshot ? { pageSnapshot } : {}) };
      }
      if (action === "navigate") {
        const rawUrl = String(options.url || "").trim();
        if (classifyFlowUrl(rawUrl).kind !== "flow") {
          return {
            ok: false,
            code: "invalidUrl",
            message: "Navigation is restricted to https://flow.google.com or https://labs.google.",
          };
        }
        try { guest?.loadURL?.(rawUrl); } catch { guest?.setAttribute?.("src", rawUrl); }
        await sleep(1500);
        const pageSnapshot = await captureGuestSnapshot();
        return { ok: true, action: "navigate", url: rawUrl, ...(pageSnapshot ? { pageSnapshot } : {}) };
      }
      if (action === "extract_image") {
        const extracted = await extractNewImages(
          [],
          1,
          options.targetMime || "",
          Number.isInteger(options.imageIndex) ? options.imageIndex : null,
        );
        if (!extracted?.found || !extracted.images?.length) {
          const pageSnapshot = await captureGuestSnapshot();
          return {
            ok: false,
            code: "noImageFound",
            message: extracted?.alertText || "No generated image (>=256x256) was found on the Google Flow page yet.",
            ...(pageSnapshot ? { pageSnapshot } : {}),
          };
        }
        return { ok: true, standalone: false, action: "extract_image", images: extracted.images, url: safeUrl() };
      }
      if (!flowDom?.buildDomActExpression) {
        return { ok: false, code: "unavailable", message: "Flow DOM action helper unavailable." };
      }
      const res = await execInGuest(
        flowDom.buildDomActExpression({
          action,
          ref: options.ref || "",
          text: options.text || options.targetText || "",
          value: options.value ?? options.text ?? "",
          key: options.key || "",
        }),
      );
      await sleep(350);
      const pageSnapshot = await captureGuestSnapshot();
      return { ...(res || { ok: false }), ...(pageSnapshot ? { pageSnapshot } : {}) };
    },
    setJobProgress,
    async status() {
      const mounted = Boolean(guest?.isConnected);
      const url = mounted ? safeUrl() : "";
      const guestState = mounted && guestReady ? await inspectGuestState() : { state: "idle", url };
      return {
        version: VERSION,
        mounted,
        visible: dialogVisible,
        busy: Boolean(activeJob),
        partition: PARTITION,
        url,
        state: guestState.state,
        ...(guestState.debugHint ? { debugHint: guestState.debugHint } : {}),
        ...(guestState.error ? { error: guestState.error } : {}),
      };
    },
    destroy() {
      destroyed = true;
      activeJob = null;
      if (liveHideTimer && typeof clearTimeout === "function") {
        clearTimeout(liveHideTimer);
        liveHideTimer = null;
      }
      try {
        liveBanner?.remove();
      } catch {}
      liveBanner = null;
      for (const remove of listeners) remove();
      listeners.length = 0;
      try {
        dialog?.remove();
      } catch {}
      dialog = null;
      guest = null;
      banner = null;
      originBadge = null;
      statusBadge = null;
      style.remove();
      delete globalThis.__AGFlowImage;
    },
  };
})();
