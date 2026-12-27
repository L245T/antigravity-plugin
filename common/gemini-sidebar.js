/* Synced Gemini conversations section mounted in the native left sidebar. */
(() => {
  "use strict";
  const VERSION = "1.0.24";
  const i18n = globalThis.__AGPAI18n;
  const initialLimit = globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__;
  const initialCache = globalThis.__AGPA_GEMINI_SIDEBAR_CACHE__;
  delete globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__;
  delete globalThis.__AGPA_GEMINI_SIDEBAR_CACHE__;
  if (globalThis.__AGGeminiSidebar?.version === VERSION) {
    if (typeof initialLimit === "number")
      globalThis.__AGGeminiSidebar.setLimit(initialLimit);
    return;
  }
  globalThis.__AGGeminiSidebar?.destroy();
  const handoff = globalThis.__AGPA_GEMINI_SIDEBAR_HANDOFF__;
  delete globalThis.__AGPA_GEMINI_SIDEBAR_HANDOFF__;
  const validHandoff =
    handoff &&
    typeof handoff === "object" &&
    Date.now() - (handoff.at || 0) < 5000
      ? handoff
      : null;
  if (!i18n) return;

  const CACHE_KEY = "agpa.gemini.sidebar.cache.v1";
  const COLLAPSED_KEY = "agpa.gemini.sidebar.collapsed.v1";
  const HEIGHT_KEY = "agpa.gemini.sidebar.height.v1";
  const normalizeLimit = (v) =>
    v === -1 ? -1 : Number.isInteger(v) ? Math.max(0, Math.min(100, v)) : -1;
  const sanitizeCachedItems = (raw) =>
    Array.isArray(raw)
      ? raw
          .slice(0, 50)
          .filter((it) => it && typeof it.title === "string" && it.title.trim())
          .map((it, idx) => ({
            id: typeof it.id === "string" ? it.id.slice(0, 128) : "",
            href:
              typeof it.href === "string" &&
              /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app\/[a-zA-Z0-9_-]{4,}$/.test(
                it.href,
              )
                ? it.href
                : null,
            title: it.title.replace(/\s+/g, " ").trim().slice(0, 160),
            pinned: !!it.pinned,
            index: Number.isInteger(it.index) ? it.index : idx,
          }))
      : [];
  let limit = normalizeLimit(initialLimit);
  let collapsed =
    typeof initialCache?.collapsed === "boolean"
      ? initialCache.collapsed
      : false;
  let savedHeight =
    Number.isInteger(initialCache?.height) &&
    initialCache.height >= 54 &&
    initialCache.height <= 800
      ? initialCache.height
      : null;
  try {
    if (typeof initialCache?.collapsed !== "boolean") {
      collapsed = localStorage.getItem(COLLAPSED_KEY) === "1";
    }
    if (savedHeight === null && initialCache?.height !== null) {
      const h = Number.parseInt(localStorage.getItem(HEIGHT_KEY) || "", 10);
      if (Number.isFinite(h) && h >= 54 && h <= 800) savedHeight = h;
    }
  } catch {}
  const GEMINI_AGENT_URL =
    /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?agent(?:\/|$)/i;
  const sanitizeAgentHref = (raw) =>
    typeof raw === "string" && GEMINI_AGENT_URL.test(raw) ? raw : null;
  const sanitizeAgent = (raw, signedOut = false) => {
    if (signedOut || !raw || typeof raw !== "object") {
      return { available: false, active: false, href: null };
    }
    const available = !!raw.available;
    return {
      available,
      active: available && !!raw.active,
      href: available ? sanitizeAgentHref(raw.href) : null,
    };
  };
  let snapshot = {
    signedOut: false,
    activeId: "",
    items: [],
    ready: false,
    agent: { available: false, active: false, href: null },
  };
  const diskCachedItems = sanitizeCachedItems(initialCache?.items);
  if (diskCachedItems.length) {
    snapshot.items = diskCachedItems;
  } else {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      snapshot.items = sanitizeCachedItems(raw?.items);
      if (raw?.agentAvailable === true) {
        snapshot.agent = {
          available: true,
          active: false,
          href: sanitizeAgentHref(raw?.agentHref),
        };
      }
    } catch {}
  }
  if (typeof initialCache?.agentAvailable === "boolean") {
    snapshot.agent = initialCache.agentAvailable
      ? {
          available: true,
          active: false,
          href: sanitizeAgentHref(initialCache.agentHref),
        }
      : { available: false, active: false, href: null };
  }
  let hasLiveSync = false;
  if (
    validHandoff?.snapshot &&
    (validHandoff.snapshot.items?.length ||
      validHandoff.snapshot.signedOut ||
      validHandoff.snapshot.agent?.available)
  ) {
    snapshot = {
      signedOut: !!validHandoff.snapshot.signedOut,
      activeId:
        typeof validHandoff.snapshot.activeId === "string"
          ? validHandoff.snapshot.activeId
          : "",
      items: Array.isArray(validHandoff.snapshot.items)
        ? validHandoff.snapshot.items
        : [],
      ready: !!validHandoff.snapshot.ready,
      agent: sanitizeAgent(
        validHandoff.snapshot.agent,
        !!validHandoff.snapshot.signedOut,
      ),
    };
    hasLiveSync = !!validHandoff.hasLiveSync;
    if (typeof validHandoff.collapsed === "boolean")
      collapsed = validHandoff.collapsed;
    if (
      validHandoff.savedHeight === null ||
      (Number.isInteger(validHandoff.savedHeight) &&
        validHandoff.savedHeight >= 54 &&
        validHandoff.savedHeight <= 800)
    ) {
      savedHeight = validHandoff.savedHeight;
    }
  }
  const liveInitial = globalThis.__AGGeminiInline?.getSnapshot?.();
  if (
    liveInitial?.ready &&
    (liveInitial.items?.length ||
      liveInitial.signedOut ||
      liveInitial.agent?.available)
  ) {
    snapshot = {
      signedOut: !!liveInitial.signedOut,
      activeId: typeof liveInitial.activeId === "string" ? liveInitial.activeId : "",
      items: Array.isArray(liveInitial.items) ? liveInitial.items : [],
      ready: true,
      agent: sanitizeAgent(liveInitial.agent, !!liveInitial.signedOut),
    };
    hasLiveSync = true;
  } else {
    if (liveInitial?.activeId) snapshot.activeId = liveInitial.activeId;
    if (liveInitial?.agent?.available) {
      snapshot.agent = sanitizeAgent(liveInitial.agent, false);
    }
  }

  let lastPersistedItemsSig = JSON.stringify(snapshot.items.slice(0, 50));
  let lastPersistedAgentSig = JSON.stringify([
    !!snapshot.agent?.available,
    snapshot.agent?.href || null,
  ]);
  function persistCache(patch) {
    try {
      if (Object.hasOwn(patch, "collapsed")) {
        localStorage.setItem(COLLAPSED_KEY, patch.collapsed ? "1" : "0");
      }
      if (Object.hasOwn(patch, "height")) {
        if (patch.height === null) localStorage.removeItem(HEIGHT_KEY);
        else localStorage.setItem(HEIGHT_KEY, String(patch.height));
      }
      if (
        Object.hasOwn(patch, "items") ||
        Object.hasOwn(patch, "agentAvailable") ||
        Object.hasOwn(patch, "agentHref")
      ) {
        let existing = {};
        try {
          const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
          if (parsed && typeof parsed === "object") existing = parsed;
        } catch {}
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            updatedAt: Date.now(),
            items: Object.hasOwn(patch, "items")
              ? patch.items
              : existing.items || [],
            agentAvailable: Object.hasOwn(patch, "agentAvailable")
              ? !!patch.agentAvailable
              : !!existing.agentAvailable,
            agentHref: Object.hasOwn(patch, "agentHref")
              ? patch.agentHref
              : existing.agentHref || null,
          }),
        );
      }
    } catch {}
    try {
      globalThis.__agpaGeminiSidebarCache?.(JSON.stringify(patch));
    } catch {}
  }

  let stopped = false;
  let queued = false;
  let noticeTimer = null;
  let loadingMore = false;
  let loadingMoreTimer = null;
  let lastLoadMoreAt = 0;
  let menuItemTarget = null;
  let syncing = false;
  let syncSafetyTimer = null;
  let syncMinUntil = 0;
  let syncEndTimer = null;
  let agentHoverTimer = null;
  let pointerDownInList = false;
  let pendingPaint = false;
  const normalizeConnectionState = (raw) => {
    if (typeof raw === "string") {
      return ["connected", "offline", "stale", "recovering"].includes(raw)
        ? raw
        : "connected";
    }
    if (raw && typeof raw === "object") {
      if (raw.online === false) return "offline";
      if (
        typeof raw.state === "string" &&
        ["connected", "offline", "stale", "recovering"].includes(raw.state)
      ) {
        return raw.state;
      }
      if (raw.needsRecovery) return "stale";
    }
    return "connected";
  };
  let connectionState = normalizeConnectionState(
    validHandoff?.connectionState ||
      globalThis.__AGGeminiInline?.status?.()?.connectionState,
  );
  const listeners = [];

  const on = (node, event, fn, opts) => {
    node.addEventListener(event, fn, opts);
    listeners.push(() => node.removeEventListener(event, fn, opts));
  };

  const ICON_PATHS = {
    chevron: "M9 6l6 6-6 6",
    plus: "M12 5v14M5 12h14",
    refresh: "M21 4v6h-6M20 10a8 8 0 1 0 0 6",
    pin: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1v3.76Z",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    open: "M14 5h5v5M10 14 19 5M19 14v5H5V5h5",
    rename: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
    delete: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  };

  function makeIcon(name, size = 14) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({
      viewBox: "0 0 24 24",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.8",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    }))
      svg.setAttribute(k, v);
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", ICON_PATHS[name] || ICON_PATHS.plus);
    svg.append(path);
    return svg;
  }

  const style = document.createElement("style");
  style.id = "agpa-gemini-sidebar-styles";
  style.textContent = `
    [role="navigation"] > div:has(+ [data-agpa-gemini-sidebar]:not([hidden])){margin-top:2px!important}
    [data-agpa-gemini-sidebar]:not([hidden]) + div{padding-top:2px!important}
    [data-agpa-gemini-sidebar]:not([hidden]) + div > div.py-3{padding-top:2px!important}
    .agpa-gemini-sidebar{flex-shrink:0;display:flex;flex-direction:column;margin:0 8px 0;padding-bottom:0;color:var(--foreground,#0a0a0c);font-family:inherit;user-select:none}
    .agpa-gemini-sidebar[data-collapsed="true"]{padding-bottom:4px;border-bottom:1px solid color-mix(in srgb,var(--border,rgba(128,128,128,.22)) 85%,transparent)}
    .agpa-gemini-sidebar[hidden]{display:none!important}
    .agpa-gs-resizer{position:relative;flex-shrink:0;height:7px;margin:0;cursor:row-resize;touch-action:none}
    .agpa-gs-resizer::after{content:"";position:absolute;left:0;right:0;top:50%;height:1px;transform:translateY(-50%);background:color-mix(in srgb,var(--border,rgba(128,128,128,.22)) 85%,transparent);transition:height .12s ease,background-color .12s ease,opacity .12s ease}
    .agpa-gs-resizer:hover::after,.agpa-gs-resizer[data-dragging="true"]::after{height:2px;background:var(--primary,#2f75c3);opacity:.75}
    .agpa-gemini-sidebar[data-collapsed="true"] .agpa-gs-resizer{display:none}
    .agpa-gs-agent-wrap{display:flex;flex-direction:column;padding:0 0 3px;margin:0 0 1px;border-bottom:1px solid color-mix(in srgb,var(--border,rgba(128,128,128,.22)) 75%,transparent)}
    .agpa-gs-agent-wrap[hidden]{display:none!important}
    .agpa-gs-agent{display:flex;align-items:center;gap:6px;width:100%;height:30px;padding:0 6px;border:0;border-radius:7px;background:transparent;color:var(--foreground,#0a0a0c);font-family:inherit;font-size:13px;font-weight:400;line-height:1.35;text-align:left;cursor:pointer;transition:background .12s,color .12s}
    .agpa-gs-agent:hover{background:color-mix(in srgb,var(--foreground,#0a0a0c) 5.5%,transparent)}
    .agpa-gs-agent[data-active="true"]{background:color-mix(in srgb,var(--foreground,#0a0a0c) 9%,transparent);font-weight:500}
    .agpa-gs-agent-title{display:inline-flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .agpa-gs-agent-title::after{content:var(--agpa-plugin-badge,"(plugin)") / "";font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3);flex-shrink:0}
    .agpa-gs-header{display:flex;align-items:center;justify-content:space-between;gap:4px;height:32px;padding:0 4px 0 6px}
    .agpa-gs-toggle{display:inline-flex;align-items:center;gap:6px;min-width:0;padding:0;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground,#71717a);font-family:inherit;font-size:13px;font-weight:400;line-height:1.35;text-align:left;cursor:pointer;transition:color .15s}
    .agpa-gs-toggle:hover{color:var(--foreground,#0a0a0c)}
    .agpa-gs-title{display:inline-flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}
    .agpa-gs-title::after{content:var(--agpa-plugin-badge,"(plugin)") / "";font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3);flex-shrink:0}
    .agpa-gs-chevron{flex-shrink:0;transition:opacity .15s ease,transform .15s ease;opacity:.7}
    .agpa-gemini-sidebar:not([data-collapsed="true"]) .agpa-gs-chevron{transform:rotate(90deg);opacity:0}
    .agpa-gemini-sidebar:not([data-collapsed="true"]) .agpa-gs-header:is(:hover,:focus-within) .agpa-gs-chevron{opacity:.7}
    .agpa-gs-head-actions{display:inline-flex;align-items:center;gap:2px;flex-shrink:0}
    .agpa-gs-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:9999px;background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer;transition:background .15s,color .15s,opacity .15s}
    .agpa-gs-icon-btn:hover{background:color-mix(in srgb,var(--foreground,#0a0a0c) 8%,transparent);color:var(--foreground,#0a0a0c)}
    .agpa-gs-refresh{position:relative;opacity:0}
    .agpa-gs-header:is(:hover,:focus-within) .agpa-gs-refresh,.agpa-gs-refresh[data-spinning="true"],.agpa-gs-refresh[data-conn="offline"],.agpa-gs-refresh[data-conn="stale"],.agpa-gs-refresh[data-conn="recovering"]{opacity:1}
    .agpa-gs-refresh[data-conn="offline"]::after,.agpa-gs-refresh[data-conn="stale"]::after,.agpa-gs-refresh[data-conn="recovering"]::after{content:"";position:absolute;top:3px;right:3px;width:6px;height:6px;border-radius:9999px;box-shadow:0 0 0 1.5px var(--background,#fff);pointer-events:none}
    .agpa-gs-refresh[data-conn="offline"]::after{background:#ef4444}
    .agpa-gs-refresh[data-conn="stale"]::after,.agpa-gs-refresh[data-conn="recovering"]::after{background:#f59e0b}
    .agpa-gs-refresh[data-spinning="true"] svg{animation:agpa-gs-spin .75s linear infinite}
    @keyframes agpa-gs-spin{to{transform:rotate(360deg)}}
    .agpa-gs-icon-btn:focus-visible,.agpa-gs-toggle:focus-visible,.agpa-gs-agent:focus-visible,.agpa-gs-row-btn:focus-visible,.agpa-gs-empty:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:1px}
    .agpa-gs-body{display:flex;flex-direction:column;gap:2px;margin-top:0}
    .agpa-gemini-sidebar[data-collapsed="true"] .agpa-gs-body{display:none}
    .agpa-gs-list{display:flex;flex-direction:column;gap:1px;max-height:84px;overflow-y:auto;overscroll-behavior:contain;padding-right:1px}
    .agpa-gs-list::-webkit-scrollbar{width:5px}
    .agpa-gs-list::-webkit-scrollbar-track{background:transparent}
    .agpa-gs-list::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--foreground,#0a0a0c) 16%,transparent);border-radius:999px}
    .agpa-gs-row{position:relative;display:flex;align-items:center;border-radius:7px;min-height:27px;transition:background .12s}
    .agpa-gs-row:hover{background:color-mix(in srgb,var(--foreground,#0a0a0c) 5.5%,transparent)}
    .agpa-gs-row[data-active="true"]{background:color-mix(in srgb,var(--foreground,#0a0a0c) 9%,transparent)}
    .agpa-gs-row-btn{display:flex;align-items:center;gap:6px;flex:1;min-width:0;height:27px;padding:0 28px 0 8px;border:0;border-radius:7px;background:transparent;color:var(--foreground,#0a0a0c);font-family:inherit;font-size:13px;font-weight:400;line-height:1.35;text-align:left;cursor:pointer}
    .agpa-gs-row[data-active="true"] .agpa-gs-row-btn{font-weight:500}
    .agpa-gs-pin{flex-shrink:0;color:var(--muted-foreground,#71717a);opacity:.8}
    .agpa-gs-row-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}
    .agpa-gs-more{position:absolute;right:3px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:9999px;background:transparent;color:var(--muted-foreground,#71717a);opacity:0;cursor:pointer;transition:opacity .12s,background .12s,color .12s}
    .agpa-gs-row:hover .agpa-gs-more,.agpa-gs-row:focus-within .agpa-gs-more,.agpa-gs-more[aria-expanded="true"]{opacity:1}
    .agpa-gs-more:hover{background:color-mix(in srgb,var(--foreground,#0a0a0c) 10%,transparent);color:var(--foreground,#0a0a0c)}
    .agpa-gs-empty{display:flex;align-items:center;gap:6px;width:100%;padding:5px 8px;border:0;border-radius:7px;background:transparent;color:var(--muted-foreground,#71717a);font-family:inherit;font-size:12px;font-weight:400;line-height:1.35;text-align:left;cursor:pointer}
    .agpa-gs-empty:hover{background:color-mix(in srgb,var(--foreground,#0a0a0c) 5.5%,transparent);color:var(--foreground,#0a0a0c)}
    .agpa-gs-loading-more{padding:4px 8px;font-family:inherit;font-size:11px;font-weight:400;line-height:1.3;color:var(--muted-foreground,#71717a);text-align:center}
    .agpa-gs-notice{margin:2px 6px 0;font-family:inherit;font-size:11.5px;font-weight:400;line-height:1.35;color:var(--muted-foreground,#71717a)}
    .agpa-gs-notice:empty{display:none}
    .agpa-gs-menu{position:fixed;inset:auto;margin:0;min-width:152px;padding:4px;box-sizing:border-box;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:10px;background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);font-family:inherit;font-size:13px;font-weight:400;line-height:1.35;box-shadow:0 8px 24px rgba(0,0,0,.16)}
    .agpa-gs-menu button{display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
    .agpa-gs-menu button:is(:hover,:focus-visible){background:var(--accent,color-mix(in srgb,var(--foreground,#0a0a0c) 8%,transparent));outline:none}
    .agpa-gs-menu button[data-danger="true"]:is(:hover,:focus-visible){color:#ef4444;background:rgba(239,68,68,.12)}
    .agpa-gs-menu svg{flex-shrink:0;opacity:.8}
    .agpa-gs-menu-sep{height:1px;margin:4px 6px;background:var(--border,rgba(128,128,128,.2))}
  `;
  document.head.append(style);

  const root = document.createElement("section");
  root.className = "agpa-gemini-sidebar";
  root.setAttribute("data-agpa-gemini-sidebar", "");

  const agentWrap = document.createElement("div");
  agentWrap.className = "agpa-gs-agent-wrap";
  agentWrap.setAttribute("data-agpa-gs-agent-wrap", "");
  agentWrap.hidden = true;

  const agentBtn = document.createElement("button");
  agentBtn.type = "button";
  agentBtn.className = "agpa-gs-agent";
  agentBtn.setAttribute("data-agpa-gs-agent", "");
  i18n.set(agentBtn, "Open Gemini Agent", {}, "aria-label");
  i18n.set(agentBtn, "Open Gemini Agent", {}, "title");
  const agentTitleSpan = document.createElement("span");
  agentTitleSpan.className = "agpa-gs-agent-title";
  i18n.set(agentTitleSpan, "Gemini Agent");
  agentBtn.append(agentTitleSpan);
  agentWrap.append(agentBtn);

  const header = document.createElement("div");
  header.className = "agpa-gs-header";

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "agpa-gs-toggle";
  const titleSpan = document.createElement("span");
  titleSpan.className = "agpa-gs-title";
  i18n.set(titleSpan, "Gemini chats");
  const chevronIcon = makeIcon("chevron", 12);
  chevronIcon.classList.add("agpa-gs-chevron");
  toggleBtn.append(titleSpan, chevronIcon);

  const headActions = document.createElement("div");
  headActions.className = "agpa-gs-head-actions";

  const refreshBtn = document.createElement("button");
  refreshBtn.type = "button";
  refreshBtn.className = "agpa-gs-icon-btn agpa-gs-refresh";
  refreshBtn.setAttribute("data-agpa-gs-refresh", "");
  refreshBtn.append(makeIcon("refresh", 13));

  function applyConnectionStateUI() {
    if (connectionState === "offline") {
      refreshBtn.setAttribute("data-conn", "offline");
      i18n.set(
        refreshBtn,
        "Gemini offline — waiting to reconnect",
        {},
        "aria-label",
      );
      i18n.set(refreshBtn, "Gemini offline — waiting to reconnect", {}, "title");
      return;
    }
    if (connectionState === "stale" || connectionState === "recovering") {
      refreshBtn.setAttribute("data-conn", connectionState);
      i18n.set(
        refreshBtn,
        "Gemini connection paused — click to refresh",
        {},
        "aria-label",
      );
      i18n.set(
        refreshBtn,
        "Gemini connection paused — click to refresh",
        {},
        "title",
      );
      return;
    }
    refreshBtn.removeAttribute("data-conn");
    i18n.set(refreshBtn, "Refresh Gemini chats", {}, "aria-label");
    i18n.set(refreshBtn, "Refresh Gemini chats", {}, "title");
  }
  applyConnectionStateUI();

  const newChatBtn = document.createElement("button");
  newChatBtn.type = "button";
  newChatBtn.className = "agpa-gs-icon-btn";
  newChatBtn.setAttribute("data-agpa-gs-new-chat", "");
  i18n.set(newChatBtn, "New Gemini chat", {}, "aria-label");
  i18n.set(newChatBtn, "New Gemini chat", {}, "title");
  newChatBtn.append(makeIcon("plus", 14));

  headActions.append(refreshBtn, newChatBtn);
  header.append(toggleBtn, headActions);

  const body = document.createElement("div");
  body.className = "agpa-gs-body";

  const list = document.createElement("div");
  list.className = "agpa-gs-list";
  list.setAttribute("role", "list");

  const notice = document.createElement("p");
  notice.className = "agpa-gs-notice";
  notice.setAttribute("role", "status");
  notice.setAttribute("aria-live", "polite");

  const resizer = document.createElement("div");
  resizer.className = "agpa-gs-resizer";
  resizer.setAttribute("role", "separator");
  resizer.setAttribute("aria-orientation", "horizontal");
  resizer.setAttribute("data-agpa-gs-resizer", "");

  body.append(list, notice);
  root.append(agentWrap, header, body, resizer);

  function applyListHeight() {
    if (savedHeight !== null) {
      const clamped = Math.max(
        54,
        Math.min(Math.max(160, Math.round(window.innerHeight * 0.6)), savedHeight),
      );
      list.style.height = `${clamped}px`;
      list.style.maxHeight = `${clamped}px`;
    } else {
      list.style.height = "";
      list.style.maxHeight = "";
    }
  }
  applyListHeight();

  on(resizer, "dblclick", () => {
    savedHeight = null;
    persistCache({ height: null });
    applyListHeight();
  });

  on(resizer, "pointerdown", (event) => {
    if (event.button !== 0 || collapsed) return;
    event.preventDefault();
    const startY = event.clientY;
    const startH = list.getBoundingClientRect().height || 84;
    const maxH = Math.max(160, Math.round(window.innerHeight * 0.6));
    resizer.setAttribute("data-dragging", "true");
    try {
      resizer.setPointerCapture(event.pointerId);
    } catch {}
    const onMove = (moveEvent) => {
      const next = Math.max(
        54,
        Math.min(maxH, Math.round(startH + (moveEvent.clientY - startY))),
      );
      savedHeight = next;
      applyListHeight();
    };
    const onUp = () => {
      resizer.removeAttribute("data-dragging");
      resizer.removeEventListener("pointermove", onMove);
      resizer.removeEventListener("pointerup", onUp);
      resizer.removeEventListener("pointercancel", onUp);
      if (savedHeight !== null) {
        persistCache({ height: savedHeight });
      }
    };
    resizer.addEventListener("pointermove", onMove);
    resizer.addEventListener("pointerup", onUp);
    resizer.addEventListener("pointercancel", onUp);
  });

  const menu = document.createElement("div");
  menu.className = "agpa-gs-menu";
  menu.setAttribute("popover", "manual");
  menu.setAttribute("role", "menu");
  menu.setAttribute("data-agpa-gs-menu", "");

  function showNotice(key) {
    if (noticeTimer) clearTimeout(noticeTimer);
    i18n.set(notice, key);
    noticeTimer = setTimeout(() => {
      noticeTimer = null;
      notice.textContent = "";
    }, 3000);
  }

  function closeMenu() {
    if (menu.isConnected && menu.matches(":popover-open")) {
      try {
        menu.hidePopover();
      } catch {}
    }
    menu.removeAttribute("data-browser-occluder");
    if (menuItemTarget?.moreBtn) {
      menuItemTarget.moreBtn.setAttribute("aria-expanded", "false");
    }
    menuItemTarget = null;
  }

  function getSidebarRightBound() {
    const nav =
      root.closest?.(
        '[data-sidebar-scroll-container],aside,nav,[role="navigation"]',
      ) || root;
    const rect = nav?.getBoundingClientRect?.();
    if (rect && rect.right > 40) return rect.right;
    return window.innerWidth;
  }

  function openMenu(item, x, y, moreBtn = null, alignRight = false) {
    closeMenu();
    if (!menu.isConnected) document.body.append(menu);
    menu.replaceChildren();
    menuItemTarget = { item, moreBtn };
    if (moreBtn) moreBtn.setAttribute("aria-expanded", "true");

    const entries = [
      {
        label: "Open chat",
        icon: "open",
        run: () => globalThis.__AGGeminiInline?.openConversation?.(item),
      },
      { sep: true },
      {
        label: item.pinned ? "Unpin" : "Pin",
        icon: "pin",
        run: async () => {
          const res = await globalThis.__AGGeminiInline?.conversationAction?.({
            action: "pin",
            id: item.id,
            index: item.index,
            title: item.title,
          });
          if (!res?.ok) showNotice("Gemini action unavailable right now.");
        },
      },
      {
        label: "Rename",
        icon: "rename",
        run: async () => {
          const res = await globalThis.__AGGeminiInline?.conversationAction?.({
            action: "rename",
            id: item.id,
            index: item.index,
            title: item.title,
          });
          if (!res?.ok) showNotice("Gemini action unavailable right now.");
        },
      },
      { sep: true },
      {
        label: "Delete",
        icon: "delete",
        danger: true,
        run: async () => {
          const res = await globalThis.__AGGeminiInline?.conversationAction?.({
            action: "delete",
            id: item.id,
            index: item.index,
            title: item.title,
          });
          if (!res?.ok) showNotice("Gemini action unavailable right now.");
        },
      },
    ];

    for (const entry of entries) {
      if (entry.sep) {
        const sep = document.createElement("div");
        sep.className = "agpa-gs-menu-sep";
        menu.append(sep);
        continue;
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "menuitem");
      if (entry.danger) btn.setAttribute("data-danger", "true");
      const text = document.createElement("span");
      i18n.set(text, entry.label);
      btn.append(makeIcon(entry.icon, 14), text);
      btn.onclick = () => {
        closeMenu();
        Promise.resolve(entry.run()).catch(() => {});
      };
      menu.append(btn);
    }

    try {
      menu.showPopover();
    } catch {
      return;
    }
    const menuWidth = menu.offsetWidth || 152;
    const menuHeight = menu.offsetHeight || 140;
    const sidebarRight = getSidebarRightBound();
    const wcvActive =
      document.documentElement?.dataset?.agpaWcvVisible === "true" ||
      document.documentElement?.dataset?.agpaGeminiDocked === "true";
    const clampToSidebar =
      sidebarRight > menuWidth + 12 &&
      (wcvActive || sidebarRight < window.innerWidth - 40);
    const maxRight = clampToSidebar
      ? Math.min(window.innerWidth, sidebarRight)
      : window.innerWidth;
    const rawLeft = alignRight ? x - menuWidth : x;
    const left = Math.max(6, Math.min(rawLeft, maxRight - menuWidth - 6));
    const top = Math.max(6, Math.min(y, window.innerHeight - menuHeight - 6));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    if (wcvActive && left + menuWidth > sidebarRight + 1) {
      menu.setAttribute("data-browser-occluder", "true");
    } else {
      menu.removeAttribute("data-browser-occluder");
    }
    menu.querySelector('button[role="menuitem"]')?.focus({
      preventScroll: true,
    });
  }

  on(menu, "keydown", (event) => {
    const items = [...menu.querySelectorAll('button[role="menuitem"]')];
    if (!items.length) return;
    const index = items.indexOf(document.activeElement);
    if (event.key === "Escape" || event.key === "Tab") {
      closeMenu();
    } else if (event.key === "ArrowDown") {
      items[(index + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      items[(index - 1 + items.length) % items.length].focus();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  });

  on(
    document,
    "pointerdown",
    (event) => {
      if (!menu.isConnected || !menu.matches(":popover-open")) return;
      if (
        !menu.contains(event.target) &&
        event.target !== menuItemTarget?.moreBtn
      )
        closeMenu();
    },
    true,
  );
  on(window, "blur", closeMenu);
  on(window, "resize", closeMenu);

  const SYNC_SAFETY_MS = 20000;
  function setSyncing(active, { minDuration = 0, safetyMs = SYNC_SAFETY_MS } = {}) {
    if (stopped) return;
    if (syncEndTimer) {
      clearTimeout(syncEndTimer);
      syncEndTimer = null;
    }
    if (active) {
      if (syncSafetyTimer) {
        clearTimeout(syncSafetyTimer);
        syncSafetyTimer = null;
      }
      syncing = true;
      if (minDuration > 0) {
        syncMinUntil = Math.max(syncMinUntil, Date.now() + minDuration);
      }
      refreshBtn.setAttribute("data-spinning", "true");
      refreshBtn.setAttribute("aria-busy", "true");
      if (safetyMs > 0) {
        syncSafetyTimer = setTimeout(() => {
          syncSafetyTimer = null;
          syncMinUntil = 0;
          setSyncing(false);
          if (!snapshot.items.length) paint();
        }, safetyMs);
      }
      return;
    }
    if (syncSafetyTimer) {
      clearTimeout(syncSafetyTimer);
      syncSafetyTimer = null;
    }
    const remaining = syncMinUntil - Date.now();
    if (remaining > 0) {
      syncEndTimer = setTimeout(() => {
        syncEndTimer = null;
        syncMinUntil = 0;
        syncing = false;
        refreshBtn.removeAttribute("data-spinning");
        refreshBtn.removeAttribute("aria-busy");
        if (!snapshot.items.length) paint();
      }, remaining);
      return;
    }
    syncMinUntil = 0;
    syncing = false;
    refreshBtn.removeAttribute("data-spinning");
    refreshBtn.removeAttribute("aria-busy");
    if (!snapshot.items.length) paint();
  }

  on(toggleBtn, "click", () => {
    collapsed = !collapsed;
    persistCache({ collapsed });
    paint();
  });

  on(refreshBtn, "click", () => {
    setSyncing(true, { minDuration: 550, safetyMs: SYNC_SAFETY_MS });
    Promise.resolve(
      globalThis.__AGGeminiInline?.refreshConversations?.({ force: true }),
    )
      .then((res) => {
        if (!res?.reloaded) setSyncing(false);
      })
      .catch(() => {
        setSyncing(false);
      });
  });

  on(newChatBtn, "click", () => {
    newChatBtn.blur?.();
    globalThis.__AGGeminiInline?.newChat?.();
  });

  on(agentBtn, "click", () => {
    if (agentHoverTimer) {
      clearTimeout(agentHoverTimer);
      agentHoverTimer = null;
    }
    globalThis.__AGGeminiInline?.openAgent?.({
      href: snapshot.agent?.href || undefined,
    });
  });

  on(agentBtn, "pointerenter", () => {
    if (stopped || isGeminiVisible() || !snapshot.agent?.available) return;
    if (agentHoverTimer) clearTimeout(agentHoverTimer);
    agentHoverTimer = setTimeout(() => {
      agentHoverTimer = null;
      if (stopped || isGeminiVisible() || !snapshot.agent?.available) return;
      globalThis.__AGGeminiInline?.prewarmAgent?.();
    }, 180);
  });

  on(agentBtn, "pointerleave", () => {
    if (agentHoverTimer) {
      clearTimeout(agentHoverTimer);
      agentHoverTimer = null;
    }
  });

  on(list, "pointerdown", () => {
    pointerDownInList = true;
  });
  const endListPointer = () => {
    if (!pointerDownInList) return;
    pointerDownInList = false;
    if (pendingPaint) {
      pendingPaint = false;
      paint();
    }
  };
  on(window, "pointerup", endListPointer, true);
  on(window, "pointercancel", endListPointer, true);
  on(window, "blur", endListPointer);

  on(
    list,
    "scroll",
    () => {
      if (stopped || limit !== -1 || collapsed) return;
      const now = Date.now();
      if (now - lastLoadMoreAt < 900) return;
      if (list.scrollTop + list.clientHeight < list.scrollHeight - 40) return;
      lastLoadMoreAt = now;
      loadingMore = true;
      if (loadingMoreTimer) clearTimeout(loadingMoreTimer);
      loadingMoreTimer = setTimeout(() => {
        loadingMoreTimer = null;
        if (loadingMore) {
          loadingMore = false;
          paint();
        }
      }, 1500);
      paint();
      Promise.resolve(
        globalThis.__AGGeminiInline?.loadMoreConversations?.(),
      ).catch(() => {});
    },
    { passive: true },
  );

  function isGeminiVisible() {
    return !!globalThis.__AGGeminiSwitch?.status?.().visible;
  }

  let lastRenderSig = "";
  let lastItemsSig = "";
  function paint() {
    if (stopped) return;
    root.hidden = limit === 0;
    root.setAttribute("data-collapsed", collapsed ? "true" : "false");
    toggleBtn.setAttribute("aria-expanded", String(!collapsed));

    const visibleItems =
      limit === 0
        ? []
        : limit < 0
          ? snapshot.items
          : snapshot.items.slice(0, limit);

    if (limit === 0) {
      lastRenderSig = "";
      lastItemsSig = "";
      list.replaceChildren();
      return;
    }

    const geminiOpen = isGeminiVisible();
    const agentAvailable =
      limit !== 0 && !snapshot.signedOut && !!snapshot.agent?.available;
    const agentActive = agentAvailable && geminiOpen && !!snapshot.agent?.active;
    agentWrap.hidden = !agentAvailable;
    if (agentActive) agentBtn.setAttribute("data-active", "true");
    else agentBtn.removeAttribute("data-active");

    const emptyKey = snapshot.signedOut
      ? "Sign in to Gemini to sync chats"
      : syncing
        ? "Syncing Gemini chats…"
        : !snapshot.ready
          ? "Sign in to Gemini to sync chats"
          : "No recent Gemini chats";
    const itemsSig = JSON.stringify({
      limit,
      hasItems: visibleItems.length > 0,
      emptyKey: visibleItems.length ? "" : emptyKey,
      loadingMore: loadingMore && limit === -1,
      items: visibleItems.map((it) => [it.id, it.title, it.pinned ? 1 : 0]),
    });
    const renderSig = `${itemsSig}|${geminiOpen ? 1 : 0}|${agentActive ? "" : snapshot.activeId}|${agentAvailable ? 1 : 0}|${agentActive ? 1 : 0}`;
    if (renderSig === lastRenderSig && list.childElementCount > 0) {
      return;
    }
    // If only the active row highlight changed, update attributes in place so we never
    // destroy a <button> mid-click (between mousedown and click)!
    if (
      visibleItems.length > 0 &&
      itemsSig === lastItemsSig &&
      list.childElementCount > 0
    ) {
      lastRenderSig = renderSig;
      for (const row of list.querySelectorAll(".agpa-gs-row")) {
        const id = row.getAttribute("data-agpa-gs-id") || "";
        const isActive =
          geminiOpen &&
          !agentActive &&
          !!snapshot.activeId &&
          id === snapshot.activeId;
        if (isActive) row.setAttribute("data-active", "true");
        else row.removeAttribute("data-active");
      }
      return;
    }

    if (pointerDownInList && list.childElementCount > 0) {
      pendingPaint = true;
      return;
    }
    const prevScrollTop = list.scrollTop;
    lastItemsSig = itemsSig;
    lastRenderSig = renderSig;
    list.replaceChildren();

    if (!visibleItems.length) {
      const emptyBtn = document.createElement("button");
      emptyBtn.type = "button";
      emptyBtn.className = "agpa-gs-empty";
      i18n.set(emptyBtn, emptyKey);
      emptyBtn.onclick = () =>
        globalThis.__AGGeminiSwitch?.open?.({ mode: "docked" });
      list.append(emptyBtn);
      return;
    }

    for (const item of visibleItems) {
      const row = document.createElement("div");
      row.className = "agpa-gs-row";
      row.setAttribute("role", "listitem");
      row.setAttribute("data-agpa-gs-id", item.id || "");
      const isActive =
        geminiOpen &&
        !agentActive &&
        !!snapshot.activeId &&
        item.id === snapshot.activeId;
      if (isActive) row.setAttribute("data-active", "true");

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "agpa-gs-row-btn";
      btn.title = item.title;
      if (item.pinned) {
        const pin = makeIcon("pin", 11);
        pin.classList.add("agpa-gs-pin");
        btn.append(pin);
      }
      const span = document.createElement("span");
      span.className = "agpa-gs-row-title";
      span.textContent = item.title;
      btn.append(span);
      btn.onclick = () => {
        globalThis.__AGGeminiInline?.openConversation?.(item);
      };

      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "agpa-gs-more";
      moreBtn.setAttribute("aria-haspopup", "menu");
      moreBtn.setAttribute("aria-expanded", "false");
      i18n.set(moreBtn, "More actions", {}, "aria-label");
      i18n.set(moreBtn, "More actions", {}, "title");
      moreBtn.append(makeIcon("more", 13));
      moreBtn.onclick = (event) => {
        event.stopPropagation();
        const rect = moreBtn.getBoundingClientRect();
        openMenu(item, rect.right, rect.bottom + 4, moreBtn, true);
      };

      row.oncontextmenu = (event) => {
        event.preventDefault();
        event.stopPropagation();
        openMenu(item, event.clientX, event.clientY, moreBtn, false);
      };

      row.append(btn, moreBtn);
      list.append(row);
    }

    if (loadingMore && limit === -1) {
      const moreHint = document.createElement("div");
      moreHint.className = "agpa-gs-loading-more";
      i18n.set(moreHint, "Loading more…");
      list.append(moreHint);
    }
    if (prevScrollTop > 0) list.scrollTop = prevScrollTop;
  }

  function findMountTarget() {
    const scrollContainer = document.querySelector(
      '[data-sidebar-scroll-container="true"]',
    );
    if (scrollContainer) {
      const nav = scrollContainer.closest('[role="navigation"]');
      if (nav) {
        let host = scrollContainer;
        while (host.parentElement && host.parentElement !== nav) {
          host = host.parentElement;
        }
        if (host.parentElement === nav) return { mode: "before", anchor: host };
      }
      const flexHost = scrollContainer.closest(".flex-1") || scrollContainer;
      if (flexHost.parentElement) return { mode: "before", anchor: flexHost };
    }
    const navBtn =
      document.querySelector('[data-testid="plugins-button"]') ||
      document.querySelector('[data-testid="automations-button"]');
    if (navBtn) {
      let node = navBtn;
      while (node.parentElement && node.parentElement !== document.body) {
        if (node.classList?.contains("px-2")) {
          return { mode: "after", anchor: node };
        }
        node = node.parentElement;
      }
      return { mode: "after", anchor: navBtn.parentElement || navBtn };
    }
    return null;
  }

  function mount() {
    if (stopped) return;
    if (limit === 0) {
      if (root.isConnected) root.remove();
      closeMenu();
      return;
    }
    const target = findMountTarget();
    if (!target) return;
    let moved = false;
    if (target.mode === "before") {
      if (root.nextElementSibling !== target.anchor) {
        target.anchor.before(root);
        moved = true;
      }
    } else if (root.previousElementSibling !== target.anchor) {
      target.anchor.after(root);
      moved = true;
    }
    if (moved || !list.childElementCount) paint();
  }

  const scheduleMount = (records) => {
    if (stopped || queued) return;
    if (
      Array.isArray(records) &&
      records.length &&
      records.every(
        (r) =>
          root.contains(r.target) ||
          menu.contains(r.target) ||
          r.target === menu,
      )
    )
      return;
    if (
      Array.isArray(records) &&
      globalThis.__AGPAAffectsRegion?.(
        records,
        '[data-sidebar-scroll-container],[data-testid="plugins-button"],[data-testid="automations-button"],[data-testid="sidebar-toggle"],[data-agpa-gemini-sidebar]',
      ) === false
    )
      return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      mount();
    });
  };

  const observer = new MutationObserver(scheduleMount);
  observer.observe(document.body, { childList: true, subtree: true });
  on(document, "agpa:gemini-view-change", paint);
  const unsubI18n = i18n.subscribe(() => {
    lastRenderSig = "";
    lastItemsSig = "";
    paint();
  });

  globalThis.__AGGeminiSidebar = {
    version: VERSION,
    setLimit(next) {
      limit = normalizeLimit(next);
      if (limit === 0) setSyncing(false);
      else if (!hasLiveSync) setSyncing(true, { safetyMs: SYNC_SAFETY_MS });
      mount();
      paint();
    },
    setSyncing(active, opts) {
      if (limit === 0) return;
      setSyncing(!!active, opts || {});
    },
    setConnectionState(next) {
      if (stopped) return;
      const normalized = normalizeConnectionState(next);
      if (normalized === connectionState) return;
      connectionState = normalized;
      applyConnectionStateUI();
    },
    setSnapshot(next) {
      if (!next || typeof next !== "object") return;
      const items = Array.isArray(next.items) ? next.items : [];
      const signedOut = !!next.signedOut;
      const hasAgentField = Object.hasOwn(next, "agent");
      const nextAgent = hasAgentField
        ? sanitizeAgent(next.agent, signedOut)
        : signedOut
          ? { available: false, active: false, href: null }
          : snapshot.agent;
      const isReady =
        !!next.ready || items.length > 0 || nextAgent.available || signedOut;
      const activeId = nextAgent.active
        ? ""
        : typeof next.activeId === "string"
          ? next.activeId
          : "";
      if (!items.length && !signedOut && !isReady) {
        if (activeId && activeId !== snapshot.activeId) {
          snapshot = { ...snapshot, activeId };
          paint();
        }
        return;
      }
      // Never wipe an existing non-empty chat list due to a transient empty DOM
      // hydrate (e.g. during reload, Agent view, or drawer collapse); only clear
      // on explicit sign-out.
      if (!items.length && !signedOut && snapshot.items.length > 0) {
        const agentChanged =
          hasAgentField &&
          (nextAgent.available !== snapshot.agent?.available ||
            nextAgent.active !== snapshot.agent?.active ||
            nextAgent.href !== snapshot.agent?.href);
        if (agentChanged || activeId !== snapshot.activeId) {
          snapshot = { ...snapshot, activeId, agent: nextAgent };
          const nextAgentSig = JSON.stringify([
            !!nextAgent.available,
            nextAgent.href || null,
          ]);
          if (nextAgentSig !== lastPersistedAgentSig) {
            lastPersistedAgentSig = nextAgentSig;
            persistCache({
              agentAvailable: !!nextAgent.available,
              agentHref: nextAgent.available ? nextAgent.href : null,
            });
          }
          paint();
        }
        setSyncing(false);
        return;
      }
      if (items.length > snapshot.items.length) {
        loadingMore = false;
        if (loadingMoreTimer) {
          clearTimeout(loadingMoreTimer);
          loadingMoreTimer = null;
        }
      }
      hasLiveSync = true;
      setSyncing(false);
      snapshot = {
        signedOut,
        activeId,
        items:
          !items.length && !signedOut && nextAgent.available && snapshot.items.length > 0
            ? snapshot.items
            : items,
        ready: true,
        agent: nextAgent,
      };
      const cacheItems = signedOut
        ? []
        : snapshot.items.slice(0, 50).map((it) => ({
            id: it.id,
            href: it.href,
            title: it.title,
            pinned: !!it.pinned,
            index: it.index,
          }));
      const nextSig = JSON.stringify(cacheItems);
      const nextAgentSig = JSON.stringify([
        !!nextAgent.available,
        nextAgent.href || null,
      ]);
      const cachePatch = {};
      if (nextSig !== lastPersistedItemsSig) {
        lastPersistedItemsSig = nextSig;
        cachePatch.items = cacheItems;
      }
      if (nextAgentSig !== lastPersistedAgentSig) {
        lastPersistedAgentSig = nextAgentSig;
        cachePatch.agentAvailable = !!nextAgent.available;
        cachePatch.agentHref = nextAgent.available ? nextAgent.href : null;
      }
      if (Object.keys(cachePatch).length > 0) {
        persistCache(cachePatch);
      }
      paint();
    },
    status() {
      const agentAvailable =
        limit !== 0 && !snapshot.signedOut && !!snapshot.agent?.available;
      return {
        version: VERSION,
        mounted: root.isConnected,
        visible: root.isConnected && !root.hidden,
        limit,
        collapsed,
        syncing,
        connectionState,
        hasLiveSync,
        cached: !hasLiveSync && snapshot.items.length > 0,
        count:
          limit === 0
            ? 0
            : limit < 0
              ? snapshot.items.length
              : Math.min(limit, snapshot.items.length),
        signedOut: snapshot.signedOut,
        ready: snapshot.ready,
        agentAvailable,
        agentActive: agentAvailable && isGeminiVisible() && !!snapshot.agent?.active,
      };
    },
    destroy() {
      if (
        snapshot.items.length ||
        snapshot.signedOut ||
        snapshot.agent?.available
      ) {
        globalThis.__AGPA_GEMINI_SIDEBAR_HANDOFF__ = {
          at: Date.now(),
          snapshot,
          hasLiveSync,
          collapsed,
          savedHeight,
          connectionState,
        };
      }
      stopped = true;
      if (noticeTimer) {
        clearTimeout(noticeTimer);
        noticeTimer = null;
      }
      if (syncSafetyTimer) {
        clearTimeout(syncSafetyTimer);
        syncSafetyTimer = null;
      }
      if (syncEndTimer) {
        clearTimeout(syncEndTimer);
        syncEndTimer = null;
      }
      if (agentHoverTimer) {
        clearTimeout(agentHoverTimer);
        agentHoverTimer = null;
      }
      if (loadingMoreTimer) {
        clearTimeout(loadingMoreTimer);
        loadingMoreTimer = null;
      }
      closeMenu();
      observer.disconnect();
      unsubI18n();
      for (const remove of listeners) remove();
      root.remove();
      menu.remove();
      style.remove();
      delete globalThis.__AGGeminiSidebar;
    },
  };

  const swStatus = globalThis.__AGGeminiSwitch?.status?.();
  const shouldInitialSync =
    limit !== 0 &&
    !hasLiveSync &&
    (!swStatus ||
      swStatus.guestCreated ||
      swStatus.visible ||
      swStatus.prewarmEnabled !== false);
  if (shouldInitialSync) {
    setSyncing(true, { safetyMs: SYNC_SAFETY_MS });
  }
  mount();
})();
