/* Centralized cross-platform plugin dependency & environment setup page in native Settings. */
(() => {
  "use strict";
  const VERSION = "1.0.1";
  if (globalThis.__AGEnvSetup?.version === VERSION) return;
  globalThis.__AGEnvSetup?.destroy();

  const t = (key, values) => {
    const cur = globalThis.__AGPAI18n;
    if (cur && typeof cur.t === "function") return cur.t(key, values);
    if (!values) return key;
    let out = key;
    for (const [k, v] of Object.entries(values)) {
      out = out.split("{" + k + "}").join(String(v));
    }
    return out;
  };
  const currentLang = () => globalThis.__AGPAI18n?.language || "en";

  const pending = new Map();
  let state = null;
  let root = null;
  let loading = false;
  let destroyed = false;
  let pollTimer = null;
  let copyTimers = new Set();
  const expandedCmds = new Set();

  const style = document.createElement("style");
  style.id = "agpa-env-setup-styles";
  style.textContent = `
  .agpa-env-root {display:flex;flex-direction:column;gap:16px;color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit)}
  .agpa-env-root :is(button,input,select,textarea,a) {font-family:inherit}
  .agpa-env-overview {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid var(--border,rgba(10,10,12,.09));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:var(--muted,rgba(10,10,12,.025))}
  .agpa-env-overview-copy {display:flex;flex-direction:column;gap:3px;min-width:0}
  .agpa-env-overview-title {font-size:var(--agpa-row-title-size,14px);font-weight:500;color:var(--foreground,#0a0a0c);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .agpa-env-overview-sub {font-size:var(--agpa-row-desc-size,12.25px);color:var(--muted-foreground,#71717a)}
  .agpa-env-overview-actions {display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
  .agpa-env-section {display:flex;flex-direction:column;gap:8px}
  .agpa-env-section-head {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .agpa-env-section > h3,.agpa-env-section-head > h3 {margin:0;font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:var(--agpa-section-title-lh,1.4);color:var(--foreground,#0a0a0c)}
  .agpa-env-exclusive-banner {padding:9px 14px;font-size:12px;line-height:1.45;color:var(--muted-foreground,#71717a);background:var(--muted,rgba(10,10,12,.025));border-bottom:1px solid var(--border,rgba(10,10,12,.08))}
  .agpa-env-card {display:flex;flex-direction:column;border:1px solid var(--border,rgba(10,10,12,.09));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}
  .agpa-env-row {display:flex;flex-direction:column;gap:10px;padding:12px 14px}
  .agpa-env-row + .agpa-env-row {border-top:1px solid var(--border,rgba(10,10,12,.08))}
  .agpa-env-row-top {display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .agpa-env-row-copy {display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 260px}
  .agpa-env-row-title-line {display:flex;align-items:center;gap:7px;flex-wrap:wrap}
  .agpa-env-dot {width:8px;height:8px;border-radius:999px;flex:0 0 auto;background:#9ca3af}
  .agpa-env-dot[data-state=ready] {background:#22c55e}
  .agpa-env-dot[data-state=installed] {background:var(--primary,#2f75c3)}
  .agpa-env-dot[data-state=missing] {background:#f59e0b}
  .agpa-env-dot[data-state=error] {background:#ef4444}
  .agpa-env-dot[data-state=working] {background:var(--primary,#2f75c3);opacity:.7}
  .agpa-env-row-title {font-size:var(--agpa-row-title-size,14px);font-weight:500;line-height:var(--agpa-row-title-lh,1.4);color:var(--foreground,#0a0a0c)}
  .agpa-env-badge {display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:500;line-height:1.4;background:var(--secondary,rgba(10,10,12,.06));color:var(--muted-foreground,#71717a);white-space:nowrap}
  .agpa-env-badge[data-tone=ok] {background:rgba(34,197,94,.14);color:#15803d}
  .agpa-env-badge[data-tone=warn] {background:rgba(245,158,11,.15);color:#b45309}
  .agpa-env-badge[data-tone=accent] {background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3)}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-env-badge[data-tone=ok] {background:rgba(34,197,94,.18);color:#4ade80}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-env-badge[data-tone=warn] {background:rgba(245,158,11,.2);color:#fbbf24}
  .agpa-env-desc {font-size:var(--agpa-row-desc-size,12.25px);line-height:var(--agpa-row-desc-lh,1.45);color:var(--muted-foreground,#71717a);margin:0}
  .agpa-env-meta {font-size:11.5px;color:var(--muted-foreground,#71717a);word-break:break-all}
  .agpa-env-progress {font-size:11.5px;color:var(--primary,#2f75c3);font-weight:500}
  .agpa-env-error {font-size:11.5px;color:#dc2626}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-env-error {color:#f87171}
  .agpa-env-actions {display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;flex-shrink:0}
  .agpa-env-btn {display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:5px 12px;border-radius:999px;border:0;background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c);font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);line-height:1.35;cursor:pointer;text-decoration:none;white-space:nowrap;transition:background .15s,opacity .15s}
  .agpa-env-btn:hover:not(:disabled) {background:color-mix(in srgb,var(--foreground,#0a0a0c) 11%,transparent)}
  .agpa-env-btn:disabled {opacity:.5;cursor:wait}
  .agpa-env-btn-primary {background:var(--primary,#2f75c3);color:#fff}
  .agpa-env-btn-primary:hover:not(:disabled) {filter:brightness(1.06);background:var(--primary,#2f75c3)}
  .agpa-env-btn-danger {color:#dc2626}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-env-btn-danger {color:#f87171}
  .agpa-env-btn-ghost {background:transparent;color:var(--muted-foreground,#71717a);padding:4px 8px;font-size:11.5px}
  .agpa-env-btn-ghost:hover:not(:disabled) {color:var(--foreground,#0a0a0c);background:var(--secondary,rgba(10,10,12,.06))}
  .agpa-env-row-footer {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:2px}
  .agpa-env-footer-links {display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}
  .agpa-env-cmd-box {display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:8px;border:1px solid var(--border,rgba(10,10,12,.09));background:var(--muted,rgba(10,10,12,.03))}
  .agpa-env-cmd-input {flex:1;min-width:0;border:0;background:transparent;color:var(--foreground,#0a0a0c);font-size:11.5px;outline:none}
  .agpa-env-guide-note {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:11px 14px;border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));border:1px dashed var(--border,rgba(10,10,12,.14));font-size:12px;color:var(--muted-foreground,#71717a)}
  .agpa-env-guide-link {color:var(--primary,#2f75c3);text-decoration:none;font-weight:500}
  .agpa-env-guide-link:hover {text-decoration:underline}
  `;
  document.head.append(style);

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "text") node.textContent = String(v);
      else node.setAttribute(k, String(v));
    }
    for (const c of children) if (c) node.append(c);
    return node;
  }

  function docUrl(anchor) {
    const lang = currentLang();
    const base = state?.docBaseUrl || "https://github.com/L245T/antigravity-plugin/blob/main";
    const rel =
      lang === "zh"
        ? "docs/ENVIRONMENT_SETUP.md"
        : lang === "zh-TW"
          ? "docs/zh-TW/ENVIRONMENT_SETUP.md"
          : "docs/en/ENVIRONMENT_SETUP.md";
    return `${base}/${rel}${anchor ? `#${anchor}` : ""}`;
  }

  function platformLabel(platform, arch) {
    const osName =
      platform === "darwin"
        ? "macOS"
        : platform === "win32"
          ? "Windows"
          : platform === "linux"
            ? "Linux"
            : String(platform || "");
    return arch ? `${osName} · ${arch}` : osName;
  }

  function formatProgress(busy) {
    if (!busy) return "";
    if (busy.label) return t(busy.label);
    const pct =
      Number.isFinite(busy.received) && Number.isFinite(busy.total) && busy.total > 0
        ? ` ${Math.min(100, Math.round((busy.received / busy.total) * 100))}%`
        : "";
    if (busy.phase === "download") return `${t("Downloading…")}${pct}`;
    if (busy.phase === "verify") return t("Verifying…");
    if (busy.phase === "extract") return t("Extracting…");
    if (busy.action === "uninstall") return t("Uninstalling…");
    if (busy.action === "enable") return t("Enabling…");
    if (busy.action === "disable") return t("Disabling…");
    return t("Working…");
  }

  function itemMetaCopy(item) {
    switch (item.id) {
      case "nodejs":
        return {
          title: "Node.js (npx)",
          desc: t(
            "Required by Playwright MCP Bridge for external browser automation. Installs an isolated official LTS runtime inside the plugin folder without modifying system PATH.",
          ),
          installLabel: item.canReinstall ? t("Reinstall") : t("One-click install"),
          enableLabel: t("Enable"),
          disableLabel: t("Disable"),
          uninstallLabel: t("Uninstall managed"),
        };
      case "pet":
        return {
          title: t("Desktop pet"),
          desc: t(
            "Native 3D/2D floating desktop pet binary (Metal / D3D11 / OpenGL ES) synced with live agent status.",
          ),
          installLabel: item.installed ? t("Reinstall") : t("One-click install"),
          enableLabel: t("Enable"),
          disableLabel: t("Disable"),
          uninstallLabel: t("Uninstall"),
        };
      case "computerUse":
        return {
          title: t("Computer use (Cua Driver)"),
          desc: t(
            "Desktop automation MCP driver for inspecting windows and controlling desktop apps.",
          ),
          installLabel: item.installed ? t("Update driver") : t("One-click install"),
          enableLabel: t("Enable"),
          disableLabel: t("Disable"),
          uninstallLabel: t("Uninstall"),
        };
      case "browserEngine":
        return {
          title: t("Chrome DevTools MCP engine"),
          desc: t(
            "Protocol engine for External browser Remote debugging mode. Uses Antigravity's bundled copy when available, or installs a verified managed copy.",
          ),
          installLabel: t("One-click install"),
          enableLabel: t("Enable"),
          disableLabel: t("Disable"),
          uninstallLabel: t("Uninstall managed"),
        };
      case "playwrightBridge":
        return {
          title: t("Playwright MCP Bridge extension"),
          desc: t(
            "Recommended external browser mode with per-conversation tab groups and token auth. Requires Node.js (npx) and the Chrome Web Store extension.",
          ),
          installLabel: t("Chrome Web Store"),
          enableLabel: t("Enable"),
          disableLabel: t("Disable"),
          uninstallLabel: t("Reset config"),
        };
      default:
        return {
          title: item.id,
          desc: "",
          installLabel: t("One-click install"),
          enableLabel: t("Enable"),
          disableLabel: t("Disable"),
          uninstallLabel: t("Uninstall"),
        };
    }
  }

  function itemStatusInfo(item) {
    if (item.busy) {
      return { dot: "working", tone: "accent", label: formatProgress(item.busy) };
    }
    if (item.error) {
      return { dot: "error", tone: "warn", label: t("Needs attention") };
    }
    if (item.id === "nodejs") {
      if (item.managedInstalled && item.systemInstalled) {
        return { dot: "ready", tone: "ok", label: t("Managed + System") };
      }
      if (item.managedInstalled) {
        return { dot: "ready", tone: "ok", label: t("Plugin-managed") };
      }
      if (item.systemInstalled) {
        return { dot: "ready", tone: "ok", label: t("System installed") };
      }
      return { dot: "missing", tone: "warn", label: t("Not installed") };
    }
    if (item.id === "playwrightBridge") {
      if (!item.nodeReady) {
        return { dot: "missing", tone: "warn", label: t("Needs Node.js (npx)") };
      }
      if (item.enabled && item.tokenSet) {
        return { dot: "ready", tone: "ok", label: t("Enabled") };
      }
      if (item.enabled) {
        return { dot: "installed", tone: "accent", label: t("Enabled (no token)") };
      }
      if (item.tokenSet) {
        return { dot: "installed", tone: "", label: t("Configured") };
      }
      return { dot: "missing", tone: "warn", label: t("Not configured") };
    }
    if (item.enabled) {
      return { dot: "ready", tone: "ok", label: t("Enabled") };
    }
    if (item.installed) {
      return { dot: "installed", tone: "accent", label: t("Installed") };
    }
    return { dot: "missing", tone: "warn", label: t("Not installed") };
  }

  function request(action, value = true) {
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error(t("The plugin did not respond. Try again.")));
      }, 65000);
      pending.set(id, { resolve, reject, timer });
      try {
        globalThis.__agpaEnvSetup(
          JSON.stringify({ requestId: id, action, value }),
        );
      } catch {
        clearTimeout(timer);
        pending.delete(id);
        reject(Error(t("The plugin is unavailable.")));
      }
    });
  }

  function isVisible() {
    return Boolean(globalThis.__AGSettingsNavigation?.isOpen?.("env"));
  }

  function syncPolling() {
    const hasBusy = Boolean(state?.items?.some((it) => it.busy));
    if (hasBusy && isVisible() && !destroyed) {
      if (!pollTimer) {
        pollTimer = setInterval(() => {
          if (!isVisible() || destroyed) {
            stopPolling();
            return;
          }
          refresh(false);
        }, 900);
      }
    } else {
      stopPolling();
    }
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function refresh(force = false) {
    if (loading || destroyed) return;
    loading = true;
    try {
      const next = await request(force ? "refresh" : "status", true);
      if (next && !destroyed) {
        state = next;
        render();
        syncPolling();
      }
    } catch {
      // Keep last good state
    } finally {
      loading = false;
    }
  }

  async function runAction(action, payload) {
    try {
      const next = await request(action, payload);
      if (next && !destroyed) {
        state = next;
        render();
        syncPolling();
      }
    } catch {}
  }

  function copyWithFeedback(text, btn) {
    const done = () => {
      btn.textContent = t("Copied");
      const timer = setTimeout(() => {
        copyTimers.delete(timer);
        if (btn.isConnected) btn.textContent = t("Copy command");
      }, 1600);
      copyTimers.add(timer);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => {
        try {
          const tmp = document.createElement("textarea");
          tmp.value = text;
          document.body.append(tmp);
          tmp.select();
          document.execCommand("copy");
          tmp.remove();
          done();
        } catch {}
      });
    }
  }

  function buildCommandBox(cmdText) {
    const input = el("input", {
      type: "text",
      class: "agpa-env-cmd-input",
      value: cmdText,
      readonly: "",
      "aria-label": t("Manual installation command"),
    });
    const copyBtn = el("button", {
      type: "button",
      class: "agpa-env-btn",
      text: t("Copy command"),
    });
    copyBtn.onclick = () => copyWithFeedback(cmdText, copyBtn);
    return el("div", { class: "agpa-env-cmd-box" }, input, copyBtn);
  }

  function render() {
    if (destroyed) return;
    const host = globalThis.__AGSettingsNavigation?.getPage?.("env");
    if (!host) return;
    if (!root || root.parentElement !== host) {
      root?.remove();
      root = el("div", {
        class: "agpa-env-root",
        "data-agpa-env-setup": "",
      });
      host.append(root);
    }
    root.textContent = "";

    if (!state) {
      root.append(
        el(
          "div",
          { class: "agpa-env-overview" },
          el(
            "div",
            { class: "agpa-env-overview-copy" },
            el("div", {
              class: "agpa-env-overview-title",
              text: t("Checking environment dependencies…"),
            }),
          ),
        ),
      );
      return;
    }

    const items = Array.isArray(state.items) ? state.items : [];
    const coreItems = items.filter((it) => it.group !== "browserMode");
    const browserModeItems = items.filter((it) => it.group === "browserMode");
    const readyCount =
      coreItems.filter((it) => it.installed || it.enabled).length +
      (browserModeItems.some((it) => it.installed || it.enabled) ? 1 : 0);
    const totalCount = coreItems.length + (browserModeItems.length ? 1 : 0);

    // 1. Overview bar
    const refreshBtn = el("button", {
      type: "button",
      class: "agpa-env-btn",
      text: t("Refresh status"),
    });
    refreshBtn.onclick = () => refresh(true);

    const guideBtn = el("a", {
      class: "agpa-env-btn",
      href: docUrl(""),
      target: "_blank",
      rel: "noopener noreferrer",
      text: t("Manual setup guide (GitHub)"),
    });

    root.append(
      el(
        "div",
        { class: "agpa-env-overview" },
        el(
          "div",
          { class: "agpa-env-overview-copy" },
          el(
            "div",
            { class: "agpa-env-overview-title" },
            el("span", { text: platformLabel(state.platform, state.arch) }),
            el("span", {
              class: "agpa-env-badge",
              "data-tone": readyCount === totalCount ? "ok" : "accent",
              text: t("{ready}/{total} ready", {
                ready: readyCount,
                total: totalCount,
              }),
            }),
          ),
          el("div", {
            class: "agpa-env-overview-sub",
            text: t(
              "Install, enable, or uninstall all plugin runtime dependencies in one place. Original entries in each feature page remain available.",
            ),
          }),
        ),
        el("div", { class: "agpa-env-overview-actions" }, refreshBtn, guideBtn),
      ),
    );

    function buildDependencyRow(item) {
      const copy = itemMetaCopy(item);
      const st = itemStatusInfo(item);
      const isBusy = Boolean(item.busy);

      const titleLine = el(
        "div",
        { class: "agpa-env-row-title-line" },
        el("span", {
          class: "agpa-env-dot",
          "data-state": st.dot,
          "aria-hidden": "true",
        }),
        el("span", { class: "agpa-env-row-title", text: copy.title }),
      );
      if (item.recommended) {
        titleLine.append(
          el("span", {
            class: "agpa-env-badge",
            "data-tone": "accent",
            text: t("Recommended"),
          }),
        );
      }
      titleLine.append(
        el("span", {
          class: "agpa-env-badge",
          "data-tone": st.tone || undefined,
          text: st.label,
        }),
      );
      if (item.version) {
        titleLine.append(
          el("span", { class: "agpa-env-badge", text: item.version }),
        );
      }

      const infoCol = el(
        "div",
        { class: "agpa-env-row-copy" },
        titleLine,
        el("p", { class: "agpa-env-desc", text: copy.desc }),
      );
      if (item.id === "nodejs" && item.path) {
        infoCol.append(
          el("div", { class: "agpa-env-meta", text: item.path }),
        );
      }
      if (item.id === "browserEngine" && item.source === "bundled") {
        infoCol.append(
          el("div", {
            class: "agpa-env-meta",
            text: t("Using Antigravity's bundled browser engine."),
          }),
        );
      }
      if (isBusy) {
        infoCol.append(
          el("div", {
            class: "agpa-env-progress",
            text: formatProgress(item.busy),
          }),
        );
      }
      if (item.error) {
        infoCol.append(
          el("div", { class: "agpa-env-error", text: String(item.error) }),
        );
      }

      const actions = el("div", { class: "agpa-env-actions" });

      if (item.canInstall || item.canReinstall) {
        const primary = !item.installed && !item.otherModeEnabled;
        const installBtn = el("button", {
          type: "button",
          class: primary ? "agpa-env-btn agpa-env-btn-primary" : "agpa-env-btn",
          disabled: isBusy ? "" : undefined,
          "data-env-action": `install:${item.id}`,
          text: copy.installLabel,
        });
        installBtn.onclick = () => runAction("install", { id: item.id });
        actions.append(installBtn);
      }

      if (item.canEnable) {
        const isSwitch = Boolean(item.mutuallyExclusive && item.otherModeEnabled);
        const primary = item.installed && !item.enabled && !isSwitch;
        const enableBtn = el("button", {
          type: "button",
          class: primary ? "agpa-env-btn agpa-env-btn-primary" : "agpa-env-btn",
          disabled: isBusy ? "" : undefined,
          "data-env-action": `enable:${item.id}`,
          text: isSwitch ? t("Switch to this mode") : copy.enableLabel,
        });
        enableBtn.onclick = () => runAction("enable", { id: item.id });
        actions.append(enableBtn);
      } else if (item.canDisable) {
        const disableBtn = el("button", {
          type: "button",
          class: "agpa-env-btn",
          disabled: isBusy ? "" : undefined,
          "data-env-action": `disable:${item.id}`,
          text: copy.disableLabel,
        });
        disableBtn.onclick = () => runAction("disable", { id: item.id });
        actions.append(disableBtn);
      }

      if (item.id === "computerUse" && item.needsHelper && !item.helperInstalled) {
        const helperBtn = el("button", {
          type: "button",
          class: "agpa-env-btn",
          disabled: isBusy ? "" : undefined,
          text: t("Repair desktop helper"),
        });
        helperBtn.onclick = () => runAction("repairHelper", true);
        actions.append(helperBtn);
      }

      if (item.canUninstall) {
        const uninstallBtn = el("button", {
          type: "button",
          class: "agpa-env-btn agpa-env-btn-danger",
          disabled: isBusy ? "" : undefined,
          "data-env-action": `uninstall:${item.id}`,
          text: copy.uninstallLabel,
        });
        uninstallBtn.onclick = () => runAction("uninstall", { id: item.id });
        actions.append(uninstallBtn);
      }

      const row = el(
        "div",
        { class: "agpa-env-row", "data-env-item": item.id },
        el("div", { class: "agpa-env-row-top" }, infoCol, actions),
      );

      // Footer with copy-command toggle, original settings page shortcut, and GitHub doc anchor
      const footerLinks = el("div", { class: "agpa-env-footer-links" });
      if (item.manualCommand) {
        const isOpen = expandedCmds.has(item.id);
        const cmdToggle = el("button", {
          type: "button",
          class: "agpa-env-btn agpa-env-btn-ghost",
          text: isOpen ? t("Hide command") : t("Manual command"),
        });
        cmdToggle.onclick = () => {
          if (expandedCmds.has(item.id)) expandedCmds.delete(item.id);
          else expandedCmds.add(item.id);
          render();
        };
        footerLinks.append(cmdToggle);
      }
      if (item.settingsPage) {
        const pageBtn = el("button", {
          type: "button",
          class: "agpa-env-btn agpa-env-btn-ghost",
          text: t("Open feature page"),
        });
        pageBtn.onclick = () =>
          globalThis.__AGSettingsNavigation?.open?.(item.settingsPage);
        footerLinks.append(pageBtn);
      }
      footerLinks.append(
        el("a", {
          class: "agpa-env-btn agpa-env-btn-ghost",
          href: docUrl(item.docAnchor),
          target: "_blank",
          rel: "noopener noreferrer",
          text: t("Manual guide"),
        }),
      );
      row.append(el("div", { class: "agpa-env-row-footer" }, footerLinks));

      if (item.manualCommand && expandedCmds.has(item.id)) {
        row.append(buildCommandBox(item.manualCommand));
      }

      return row;
    }

    // 2. Core runtime dependencies card
    const coreCard = el("div", { class: "agpa-env-card" });
    for (const item of coreItems) {
      coreCard.append(buildDependencyRow(item));
    }
    root.append(
      el(
        "div",
        { class: "agpa-env-section" },
        el("h3", { text: t("Core runtime dependencies") }),
        coreCard,
      ),
    );

    // 3. Dedicated mutually-exclusive External browser mode card (Choose one)
    if (browserModeItems.length) {
      const browserCard = el(
        "div",
        {
          class: "agpa-env-card",
          "data-env-browser-modes": "",
        },
        el("div", {
          class: "agpa-env-exclusive-banner",
          text: t(
            "Choose one of the two external browser modes below (mutually exclusive). Enabling one automatically disables the other.",
          ),
        }),
      );
      for (const item of browserModeItems) {
        browserCard.append(buildDependencyRow(item));
      }
      root.append(
        el(
          "div",
          { class: "agpa-env-section" },
          el(
            "div",
            { class: "agpa-env-section-head" },
            el("h3", { text: t("External browser mode") }),
            el("span", {
              class: "agpa-env-badge",
              "data-tone": "warn",
              text: t("Choose one · Mutually exclusive"),
            }),
          ),
          browserCard,
        ),
      );
    }

    // 3. OS-specific platform environment & fallback commands
    const extras = state.platformExtras;
    if (extras) {
      const extraCard = el("div", { class: "agpa-env-card" });
      if (extras.platform === "darwin" && extras.macos) {
        const accBtn = el("button", {
          type: "button",
          class: "agpa-env-btn",
          text: t("Accessibility settings"),
        });
        accBtn.onclick = () =>
          runAction("openPermission", { kind: "accessibility" });
        const scrBtn = el("button", {
          type: "button",
          class: "agpa-env-btn",
          text: t("Screen recording settings"),
        });
        scrBtn.onclick = () =>
          runAction("openPermission", { kind: "screenRecording" });
        extraCard.append(
          el(
            "div",
            { class: "agpa-env-row" },
            el(
              "div",
              { class: "agpa-env-row-top" },
              el(
                "div",
                { class: "agpa-env-row-copy" },
                el("span", {
                  class: "agpa-env-row-title",
                  text: t("macOS system permissions"),
                }),
                el("p", {
                  class: "agpa-env-desc",
                  text: t(
                    "Computer use requires Accessibility and Screen Recording permissions in macOS System Settings.",
                  ),
                }),
              ),
              el("div", { class: "agpa-env-actions" }, accBtn, scrBtn),
            ),
          ),
        );
      } else if (extras.platform === "linux" && extras.linux) {
        const lx = extras.linux;
        const summary = `${t("Display session")}: ${lx.session} · python3: ${lx.hasPython3 ? t("Installed") : t("Not installed")}`;
        extraCard.append(
          el(
            "div",
            { class: "agpa-env-row" },
            el(
              "div",
              { class: "agpa-env-row-copy" },
              el("span", {
                class: "agpa-env-row-title",
                text: t("Linux system libraries"),
              }),
              el("p", {
                class: "agpa-env-desc",
                text: t(
                  "Desktop pet and tray icons use EGL/GLES/GTK3/X11 and Python 3 on Linux. Copy the command below if the native pet or tray fails to start.",
                ),
              }),
              el("div", { class: "agpa-env-meta", text: summary }),
            ),
            buildCommandBox(extras.manualCommand),
          ),
        );
      } else if (extras.platform === "win32") {
        extraCard.append(
          el(
            "div",
            { class: "agpa-env-row" },
            el(
              "div",
              { class: "agpa-env-row-copy" },
              el("span", {
                class: "agpa-env-row-title",
                text: t("Windows manual fallback (winget)"),
              }),
              el("p", {
                class: "agpa-env-desc",
                text: t(
                  "Prefer a system-wide Node.js installation? Copy and run the winget command in Windows Terminal.",
                ),
              }),
            ),
            buildCommandBox(extras.manualCommand),
          ),
        );
      }
      if (extraCard.childElementCount) {
        root.append(
          el(
            "div",
            { class: "agpa-env-section" },
            el("h3", { text: t("System environment") }),
            extraCard,
          ),
        );
      }
    }

    // 4. GitHub manual setup fallback banner
    root.append(
      el(
        "div",
        { class: "agpa-env-guide-note" },
        el("span", {
          text: t(
            "If one-click installation is blocked by a proxy, firewall, or corporate policy, follow the step-by-step manual instructions on GitHub.",
          ),
        }),
        el("a", {
          class: "agpa-env-guide-link",
          href: docUrl(""),
          target: "_blank",
          rel: "noopener noreferrer",
          text: t("Open GitHub manual guide"),
        }),
      ),
    );
  }

  function onSettingsPage(event) {
    if (destroyed) return;
    if (event?.detail?.page === "env") {
      render();
      refresh(true);
    } else {
      stopPolling();
    }
  }

  function onLanguageChange() {
    if (!destroyed && isVisible()) render();
  }

  window.addEventListener("agpa:settings-page", onSettingsPage);
  window.addEventListener("agpa:language-change", onLanguageChange);

  globalThis.__AGEnvSetup = {
    version: VERSION,
    onResult(id, ok, next) {
      const entry = pending.get(id);
      if (entry) {
        clearTimeout(entry.timer);
        pending.delete(id);
        if (ok) entry.resolve(next);
        else entry.reject(Error(next?.error || t("Operation failed.")));
      }
      if (ok && next && !destroyed) {
        state = next;
        render();
        syncPolling();
      }
    },
    setState(next) {
      if (next && !destroyed) {
        state = next;
        if (isVisible()) render();
        syncPolling();
      }
    },
    destroy() {
      destroyed = true;
      stopPolling();
      for (const timer of copyTimers) clearTimeout(timer);
      copyTimers.clear();
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(Error("Destroyed."));
      }
      pending.clear();
      window.removeEventListener("agpa:settings-page", onSettingsPage);
      window.removeEventListener("agpa:language-change", onLanguageChange);
      root?.remove();
      root = null;
      style.remove();
      delete globalThis.__AGEnvSetup;
    },
  };

  if (isVisible()) {
    render();
    refresh(true);
  }
})();
