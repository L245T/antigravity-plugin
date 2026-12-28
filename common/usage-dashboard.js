/* Local usage analytics: minimalist home overview card and full usage dashboard. */
(() => {
  "use strict";
  const VERSION = "1.0.23";
  if (globalThis.__AGUsageDashboard?.version === VERSION) return;
  globalThis.__AGUsageDashboard?.destroy();

  const i18n = globalThis.__AGPAI18n;
  const t = (key, values) => {
    if (i18n && typeof i18n.t === "function") return i18n.t(key, values);
    if (!values) return key;
    let out = key;
    for (const [k, v] of Object.entries(values)) {
      out = out.split("{" + k + "}").join(v);
    }
    return out;
  };

  const HOME_COLLAPSED_KEY = "agpa.usage.homeCollapsed.v1";
  const HOME_ENABLED_KEY = "agpa.usage.homeEnabled.v1";
  const UUID_RE =
    /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/i;
  const BOOK_TOKENS_BY_LANG = {
    zh: 800000,
    "zh-TW": 800000,
    en: 780000,
    ja: 800000,
    de: 500000,
    es: 560000,
    fr: 750000,
    it: 420000,
  };

  let stopped = false,
    scheduled = 0,
    analyticsData = null,
    analyticsLoading = false,
    analyticsFetchedAt = 0,
    providerStatusData = null,
    providerStatusLoading = false,
    providerStatusFetchedAt = 0,
    quotaGroups = null,
    quotaBankedResets = [],
    quotaLoading = false,
    homeCardWasVisible = false,
    availableModels = null,
    availableModelsLoading = false,
    availableModelsFetchedAt = 0,
    dashboardOpen = false,
    dashboardOpenedUrl = "",
    dashboardPanel = null,
    dashboardHost = null,
    homeCard = null,
    homeTab = "overview",
    homeRange = "all",
    homeProject = "all",
    dashTab = "overview",
    dashRange = "all",
    dashProject = "all",
    dashHeatMetric = "tokens",
    homeCollapsed = false,
    homeEnabled = true;

  try {
    homeCollapsed = localStorage.getItem(HOME_COLLAPSED_KEY) === "true";
    homeEnabled = localStorage.getItem(HOME_ENABLED_KEY) !== "false";
  } catch {}

  const pendingRequests = new Map();
  const pendingStatusRequests = new Map();
  const listeners = [];
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    listeners.push(() => target.removeEventListener(type, fn, opts));
  };

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    node.setAttribute("data-agpa-usage-ui", "");
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") node.textContent = v;
      else if (v !== undefined && v !== null && v !== false)
        node.setAttribute(k, v === true ? "" : String(v));
    }
    for (const child of children) {
      if (child !== null && child !== undefined && child !== false)
        node.append(child);
    }
    return node;
  }

  function formatCompact(n) {
    const val = Number(n) || 0;
    if (val >= 1e9) return (val / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
    if (val >= 1e6) return (val / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
    if (val >= 1e3) return (val / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(Math.round(val));
  }

  function formatNumber(n) {
    return (Number(n) || 0).toLocaleString();
  }

  function formatCost(usd) {
    const v = Number(usd) || 0;
    if (v === 0) return "$0.00";
    if (v < 0.01) return "$" + v.toFixed(3);
    return "$" + v.toFixed(2);
  }

  function formatModelName(raw) {
    if (!raw || raw === "unknown") return "—";
    return String(raw)
      .replace(/^models\//i, "")
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function formatShortTime(iso) {
    if (!iso) return "—";
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return "—";
    const d = new Date(ts);
    return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function collectSidebarProjectMap() {
    const map = {};
    let currentProject = "";
    const sidebar = document.querySelector("[data-testid=sidebar-split]");
    if (!sidebar) return map;
    for (const node of sidebar.querySelectorAll(
      "[data-testid=project-header],[data-testid=conversation-row-sidebar]",
    )) {
      if (node.dataset.testid === "project-header") {
        currentProject = (node.textContent || "").trim();
      } else if (currentProject) {
        const href =
          node.getAttribute("href") ||
          node.querySelector("a[href]")?.getAttribute("href") ||
          node.dataset.conversationId ||
          node.id ||
          "";
        const match = UUID_RE.exec(href);
        if (match) map[match[0]] = currentProject;
      }
    }
    return map;
  }

  let analyticsInFlight = null;
  let analyticsBackoffUntil = 0;
  function requestAnalytics(force = false, maxAgeMs = 15000) {
    if (stopped) return Promise.resolve(analyticsData);
    if (analyticsInFlight) return analyticsInFlight;
    const now = Date.now();
    if (!force && now < analyticsBackoffUntil) {
      return Promise.resolve(analyticsData);
    }
    const effectiveMaxAge = Number.isFinite(maxAgeMs) && maxAgeMs >= 0 ? maxAgeMs : 15000;
    if (
      !force &&
      analyticsData &&
      now - analyticsFetchedAt < effectiveMaxAge &&
      !analyticsLoading
    ) {
      return Promise.resolve(analyticsData);
    }
    if (typeof globalThis.__agpaTranscriptRequest !== "function") {
      return Promise.resolve(analyticsData);
    }
    analyticsLoading = true;
    const requestId =
      "usage-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    analyticsInFlight = new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        analyticsLoading = false;
        analyticsInFlight = null;
        analyticsBackoffUntil = Date.now() + 10000;
        resolve(analyticsData);
      }, 15000);
      pendingRequests.set(requestId, {
        resolve: (data) => {
          clearTimeout(timer);
          analyticsLoading = false;
          analyticsInFlight = null;
          analyticsBackoffUntil = 0;
          if (data) {
            analyticsData = data;
            analyticsFetchedAt = Date.now();
          }
          renderAll();
          resolve(analyticsData);
        },
      });
      try {
        globalThis.__agpaTranscriptRequest(
          JSON.stringify({
            action: "analytics",
            requestId,
            projectMap: collectSidebarProjectMap(),
          }),
        );
      } catch {
        clearTimeout(timer);
        pendingRequests.delete(requestId);
        analyticsLoading = false;
        analyticsInFlight = null;
        analyticsBackoffUntil = Date.now() + 10000;
        resolve(analyticsData);
      }
    });
    return analyticsInFlight;
  }

  function refreshAvailableModels(force = false) {
    if (stopped) return Promise.resolve(availableModels);
    if (
      !force &&
      availableModels &&
      Date.now() - availableModelsFetchedAt < 60000 &&
      !availableModelsLoading
    ) {
      return Promise.resolve(availableModels);
    }
    const fetcher = globalThis.__AGModelUI?.getAvailableModels;
    if (typeof fetcher !== "function") {
      return Promise.resolve(availableModels);
    }
    availableModelsLoading = true;
    return Promise.resolve()
      .then(() => fetcher(force))
      .then((list) => {
        availableModelsLoading = false;
        if (Array.isArray(list) && list.length) {
          availableModels = list;
          availableModelsFetchedAt = Date.now();
          if (dashboardOpen) renderDashboard();
        }
        return availableModels;
      })
      .catch(() => {
        availableModelsLoading = false;
        return availableModels;
      });
  }

  function isHiddenHealthModel(entry) {
    const candidates = [
      entry?.label,
      entry?.name,
      entry?.baseId,
      entry?.displayName,
      ...(Array.isArray(entry?.ids) ? entry.ids : []),
      ...(Array.isArray(entry?.baseIds) ? entry.baseIds : []),
    ];
    for (const raw of candidates) {
      const norm = String(raw || "")
        .toLowerCase()
        .replace(/^models\//, "")
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (
        norm === "gemini 3.5 flash lite" ||
        norm === "gemini 3 flash" ||
        norm === "gemini 3.1 flash lite"
      ) {
        return true;
      }
    }
    return false;
  }

  function buildDynamicModelHealth(rawHealthList) {
    const source = Array.isArray(rawHealthList) ? rawHealthList : [];
    const catalog = Array.isArray(availableModels) && availableModels.length
      ? availableModels
      : null;
    if (!catalog) {
      return source
        .map((h) => ({
          ...h,
          label: formatModelName(h.name),
        }))
        .filter((h) => !isHiddenHealthModel(h));
    }
    const visibleCatalog = catalog.filter((entry) => !isHiddenHealthModel(entry));
    const stripVariant = (raw) =>
      String(raw || "")
        .toLowerCase()
        .replace(/^models\//, "")
        .replace(
          /-(?:tiered-)?(?:extra-high|xhigh|extra|high|medium|low|minimal|thinking|r)$/i,
          "",
        )
        .trim();
    const buckets = visibleCatalog.map((entry) => ({
      entry,
      name: entry.baseId || entry.displayName,
      label: entry.displayName,
      total: 0,
      ok: 0,
      errors: 0,
      recent: [],
    }));
    const normalizeFamily = (raw) =>
      String(raw || "")
        .toLowerCase()
        .replace(/^models\//, "")
        .replace(/^gemini-\d+(?:\.\d+)?-/, "gemini-")
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const findBucket = (rawName) => {
      const lower = String(rawName || "").toLowerCase().replace(/^models\//, "");
      const stripped = stripVariant(lower);
      const formatted = formatModelName(rawName).toLowerCase();
      const normStripped = normalizeFamily(stripped);
      return (
        buckets.find((b) => (b.entry.ids || []).includes(lower)) ||
        buckets.find(
          (b) =>
            (b.entry.baseIds || []).includes(stripped) ||
            (b.entry.baseIds || []).includes(lower),
        ) ||
        buckets.find(
          (b) => String(b.label || "").toLowerCase() === formatted,
        ) ||
        buckets.find(
          (b) =>
            (b.entry.baseIds || []).some(
              (id) => normalizeFamily(id) === normStripped,
            ) || normalizeFamily(b.label) === normStripped,
        ) ||
        null
      );
    };
    for (const h of source) {
      const bucket = findBucket(h.name);
      if (!bucket) continue;
      bucket.ok += h.ok || 0;
      bucket.errors += h.errors || 0;
      bucket.total += h.total || 0;
      if (Array.isArray(h.recent) && h.recent.length) {
        bucket.recent.push(...h.recent);
      }
    }
    return buckets.map((b) => {
      const sortedRecent = b.recent
        .slice()
        .sort((a, c) => (a?.t || 0) - (c?.t || 0))
        .slice(-40);
      return {
        name: b.name,
        label: b.label,
        total: b.total,
        ok: b.ok,
        errors: b.errors,
        rate: b.total > 0 ? Math.round((b.ok / b.total) * 100) : null,
        recent: sortedRecent,
      };
    });
  }

  function requestProviderStatus(force = false) {
    if (stopped) return Promise.resolve(providerStatusData);
    if (
      !force &&
      providerStatusData &&
      Date.now() - providerStatusFetchedAt < 180000 &&
      !providerStatusLoading
    ) {
      return Promise.resolve(providerStatusData);
    }
    if (typeof globalThis.__agpaTranscriptRequest !== "function") {
      return Promise.resolve(providerStatusData);
    }
    providerStatusLoading = true;
    const requestId =
      "status-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingStatusRequests.delete(requestId);
        providerStatusLoading = false;
        renderDashboard();
        resolve(providerStatusData);
      }, 9000);
      pendingStatusRequests.set(requestId, {
        resolve: (data) => {
          clearTimeout(timer);
          providerStatusLoading = false;
          if (data) {
            providerStatusData = data;
            providerStatusFetchedAt = Date.now();
          }
          renderDashboard();
          resolve(providerStatusData);
        },
      });
      try {
        globalThis.__agpaTranscriptRequest(
          JSON.stringify({
            action: "providerStatus",
            requestId,
            force: Boolean(force),
          }),
        );
      } catch {
        clearTimeout(timer);
        pendingStatusRequests.delete(requestId);
        providerStatusLoading = false;
        resolve(providerStatusData);
      }
    });
  }

  function openExternalUrl(url) {
    if (!url) return;
    try {
      if (typeof globalThis.electronNative?.openExternal === "function") {
        Promise.resolve(globalThis.electronNative.openExternal(url)).catch(
          () => {},
        );
        return;
      }
    } catch {}
    try {
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {}
  }

  function statusStateLabel(state) {
    if (state === "operational") return t("Operational");
    if (state === "degraded") return t("Degraded");
    if (state === "outage") return t("Outage");
    return t("Unavailable");
  }

  function formatUptimePct(pct) {
    if (!Number.isFinite(pct)) return "—";
    if (pct >= 100) return "100%";
    return `${pct.toFixed(1)}%`;
  }

  function buildFallbackProviderTimeline(state, days = 30) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const baseMs = today.getTime();
    const out = [];
    const fillState = state && state !== "unknown" ? "operational" : "unknown";
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(baseMs - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      out.push({
        date: key,
        state: i === 0 ? state || "unknown" : fillState,
        incidents: [],
      });
    }
    return out;
  }

  function buildProviderStatusStrip() {
    const providers = Array.isArray(providerStatusData?.providers)
      ? providerStatusData.providers
      : [];
    if (!providers.length && !providerStatusLoading) return null;

    const wrap = el("div", {
      class: "agpa-status-strip",
      "data-agpa-provider-status": "",
    });
    const headRow = el(
      "div",
      { class: "agpa-dash-section-head agpa-status-head" },
      el("h2", {
        class: "agpa-dash-section-title",
        text: t("Official service status"),
      }),
    );

    if (!providers.length) {
      headRow.append(
        el("span", {
          class: "agpa-status-loading",
          text: t("Checking official status…"),
        }),
      );
      wrap.append(headRow);
      return wrap;
    }

    const validUptimes = providers
      .map((p) => p?.uptimePct)
      .filter((v) => Number.isFinite(v));
    let summaryText = t("Last 30 days");
    if (validUptimes.length) {
      const allPerfect = validUptimes.every((v) => v >= 100);
      const avg = validUptimes.reduce((s, v) => s + v, 0) / validUptimes.length;
      const avgLabel = allPerfect ? "100%" : formatUptimePct(avg);
      summaryText = `${t("Last 30 days")} · ${avgLabel}`;
    }
    headRow.append(
      el("span", {
        class: "agpa-status-summary",
        text: summaryText,
      }),
    );
    wrap.append(headRow);

    const list = el("div", { class: "agpa-status-tl-list" });
    const alerts = [];
    for (const p of providers) {
      const state = p.state || "unknown";
      const stateText = statusStateLabel(state);
      const targetUrl = p.activeIncidents?.[0]?.url || p.pageUrl;
      const tipParts = [
        `${p.name}: ${p.summary || stateText}`,
        t("Open official status page"),
      ];

      const providerBtn = el(
        "button",
        {
          type: "button",
          class: "agpa-status-provider-btn",
          "data-provider": p.id || "",
          "data-state": state,
          title: tipParts.join(" — "),
        },
        el("span", { class: "agpa-status-dot", "aria-hidden": "true" }),
        el("span", { class: "agpa-status-provider-name", text: p.name }),
      );
      providerBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openExternalUrl(targetUrl);
      };

      const timeline =
        Array.isArray(p.timeline) && p.timeline.length
          ? p.timeline.slice(-30)
          : buildFallbackProviderTimeline(state, 30);
      const bars = el("div", {
        class: "agpa-status-bars",
        style: { gridTemplateColumns: `repeat(${timeline.length}, minmax(0, 1fr))` },
      });

      for (const day of timeline) {
        const dayState = day?.state || "unknown";
        const dayIncidents = Array.isArray(day?.incidents) ? day.incidents : [];
        const hasIssue =
          dayIncidents.length > 0 ||
          dayState === "degraded" ||
          dayState === "outage";
        const tipLines = [
          day?.date
            ? `${day.date} · ${statusStateLabel(dayState)}`
            : statusStateLabel(dayState),
        ];
        for (const inc of dayIncidents.slice(0, 3)) {
          if (inc?.title) tipLines.push(`• ${inc.title}`);
        }
        if (hasIssue) {
          tipLines.push(t("Open official status page"));
        }
        const tip = tipLines.join("\n");

        if (hasIssue) {
          const barBtn = el("button", {
            type: "button",
            class: "agpa-status-bar agpa-status-bar-link",
            "data-state": dayState,
            "data-date": day?.date || "",
            "aria-label": tipLines[0],
            title: tip,
          });
          const incUrl = dayIncidents[0]?.url || p.pageUrl;
          barBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            openExternalUrl(incUrl);
          };
          bars.append(barBtn);
        } else {
          bars.append(
            el("span", {
              class: "agpa-status-bar",
              "data-state": dayState,
              "data-date": day?.date || "",
              title: tip,
            }),
          );
        }
      }

      const uptimeEl = el("span", {
        class: "agpa-status-uptime",
        "data-state": state,
        text: formatUptimePct(p.uptimePct),
      });

      list.append(
        el(
          "div",
          {
            class: "agpa-status-tl-row",
            "data-provider": p.id || "",
            "data-state": state,
          },
          providerBtn,
          bars,
          uptimeEl,
        ),
      );

      if (
        (state === "degraded" || state === "outage") &&
        Array.isArray(p.activeIncidents) &&
        p.activeIncidents.length
      ) {
        for (const inc of p.activeIncidents.slice(0, 2)) {
          alerts.push({
            provider: p.name,
            state: inc.impact || state,
            title: inc.title || p.summary || stateText,
            url: inc.url || p.pageUrl,
          });
        }
      }
    }
    wrap.append(list);

    const legend = el(
      "div",
      { class: "agpa-status-legend" },
      el(
        "span",
        { class: "agpa-status-legend-item" },
        el("span", {
          class: "agpa-status-legend-dot",
          "data-state": "operational",
          "aria-hidden": "true",
        }),
        el("span", { text: t("Operational") }),
      ),
      el(
        "span",
        { class: "agpa-status-legend-item" },
        el("span", {
          class: "agpa-status-legend-dot",
          "data-state": "degraded",
          "aria-hidden": "true",
        }),
        el("span", { text: t("Degraded") }),
      ),
      el(
        "span",
        { class: "agpa-status-legend-item" },
        el("span", {
          class: "agpa-status-legend-dot",
          "data-state": "outage",
          "aria-hidden": "true",
        }),
        el("span", { text: t("Outage") }),
      ),
    );
    wrap.append(
      el(
        "div",
        { class: "agpa-status-axis" },
        el("span", { text: t("30 days ago") }),
        legend,
        el("span", { text: t("Today") }),
      ),
    );

    if (alerts.length) {
      const alertBox = el("div", { class: "agpa-status-alerts" });
      for (const a of alerts.slice(0, 3)) {
        const item = el(
          "button",
          {
            type: "button",
            class: "agpa-status-alert",
            "data-state": a.state,
            title: t("Open official status page"),
          },
          el("span", { class: "agpa-status-alert-tag", text: a.provider }),
          el("span", { class: "agpa-status-alert-text", text: a.title }),
        );
        item.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          openExternalUrl(a.url);
        };
        alertBox.append(item);
      }
      wrap.append(alertBox);
    }

    return wrap;
  }

  function makeRefreshSvg(size = 14) {
    if (typeof document.createElementNS !== "function") {
      return "↻";
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({
      viewBox: "0 0 24 24",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.9",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })) {
      svg.setAttribute(k, v);
    }
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", "M21 4v6h-6M20 10a8 8 0 1 0 0 6");
    svg.append(path);
    return svg;
  }

  function hydrateCachedQuota() {
    if (quotaGroups) return;
    const cached = globalThis.__AGModelUI?.getCachedQuota?.();
    if (cached && Array.isArray(cached.groups) && cached.groups.length) {
      quotaGroups = cached.groups;
      if (Array.isArray(cached.bankedResets)) {
        quotaBankedResets = cached.bankedResets;
      }
    }
  }

  async function refreshQuota(force = false, maxAgeMs = 0) {
    hydrateCachedQuota();
    if (quotaLoading && !force) return quotaGroups;
    const getter = globalThis.__AGModelUI?.getQuota;
    if (typeof getter !== "function") return null;
    quotaLoading = true;
    renderAll();
    try {
      const next = await getter(force, maxAgeMs);
      if (next) quotaGroups = next;
      const banked = globalThis.__AGModelUI?.getBankedResets?.();
      if (Array.isArray(banked)) quotaBankedResets = banked;
    } catch {}
    quotaLoading = false;
    renderAll();
    return quotaGroups;
  }

  function cutoffMsForRange(range) {
    const now = Date.now();
    if (range === "7d") return now - 7 * 86400000;
    if (range === "30d") return now - 30 * 86400000;
    return 0;
  }

  function aggregateUsage(data, range, project) {
    const empty = {
      sessions: 0,
      messages: 0,
      requests: 0,
      errors: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      mainTokens: 0,
      subagentTokens: 0,
      costUsd: 0,
      cacheHitRate: 0,
      activeDays: 0,
      topModel: "",
      models: [],
      daily: Object.create(null),
      events: [],
      errorList: [],
      modelHealth: [],
    };
    if (!data?.sessions) return empty;
    const cutoff = cutoffMsForRange(range);
    const cutoffDay = cutoff
      ? new Date(cutoff).toISOString().slice(0, 10)
      : "";
    const activeDaySet = new Set();
    const modelAgg = Object.create(null);
    const outcomeAgg = Object.create(null);

    for (const s of data.sessions) {
      if (project !== "all" && (s.project || "") !== project) continue;
      const lastTs = Date.parse(s.lastAt || s.firstAt || "");
      if (cutoff && Number.isFinite(lastTs) && lastTs < cutoff) continue;

      let sTokens = 0;
      let sIn = 0;
      let sCache = 0;
      let sOut = 0;
      let sReq = 0;
      let sErr = 0;
      let sCost = 0;

      if (cutoffDay && s.daily && Object.keys(s.daily).length) {
        for (const [day, d] of Object.entries(s.daily)) {
          if (day < cutoffDay) continue;
          activeDaySet.add(day);
          const bucket =
            empty.daily[day] ||
            (empty.daily[day] = {
              tokens: 0,
              requests: 0,
              costUsd: 0,
              errors: 0,
            });
          bucket.tokens += d.tokens || 0;
          bucket.requests += d.requests || 0;
          bucket.costUsd += d.costUsd || 0;
          bucket.errors += d.errors || 0;
          sTokens += d.tokens || 0;
          sIn += d.inputTokens || 0;
          sCache += d.cacheReadTokens || 0;
          sOut += d.outputTokens || 0;
          sReq += d.requests || 0;
          sErr += d.errors || 0;
          sCost += d.costUsd || 0;
        }
        if (sReq === 0 && sTokens === 0 && sErr === 0) continue;
      } else {
        sTokens = s.totalTokens || 0;
        sIn = s.inputTokens || 0;
        sCache = s.cacheReadTokens || 0;
        sOut = s.outputTokens || 0;
        sReq = s.steps || 0;
        sErr = s.errorCount || 0;
        sCost = s.costUsd || 0;
        for (const [day, d] of Object.entries(s.daily || {})) {
          activeDaySet.add(day);
          const bucket =
            empty.daily[day] ||
            (empty.daily[day] = {
              tokens: 0,
              requests: 0,
              costUsd: 0,
              errors: 0,
            });
          bucket.tokens += d.tokens || 0;
          bucket.requests += d.requests || 0;
          bucket.costUsd += d.costUsd || 0;
          bucket.errors += d.errors || 0;
        }
      }

      empty.sessions += 1;
      empty.messages += s.messages || 0;
      empty.requests += sReq;
      empty.errors += sErr;
      empty.inputTokens += sIn;
      empty.cacheReadTokens += sCache;
      empty.outputTokens += sOut;
      empty.totalTokens += sTokens;
      empty.costUsd += sCost;
      if (s.isSubagent) empty.subagentTokens += sTokens;
      else empty.mainTokens += sTokens;

      for (const [mName, mStat] of Object.entries(s.models || {})) {
        const target =
          modelAgg[mName] ||
          (modelAgg[mName] = {
            name: mName,
            requests: 0,
            errors: 0,
            inputTokens: 0,
            cacheReadTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            costUsd: 0,
            speedSum: 0,
            speedCount: 0,
          });
        target.requests += mStat.requests || 0;
        target.errors += mStat.errors || 0;
        target.inputTokens += mStat.inputTokens || 0;
        target.cacheReadTokens += mStat.cacheReadTokens || 0;
        target.outputTokens += mStat.outputTokens || 0;
        target.totalTokens += mStat.totalTokens || 0;
        target.costUsd += mStat.costUsd || 0;
        target.speedSum += mStat.speedSum || 0;
        target.speedCount += mStat.speedCount || 0;
      }
      for (const [mName, list] of Object.entries(s.modelOutcomes || {})) {
        if (!mName || mName === "unknown" || !Array.isArray(list)) continue;
        const bucket = outcomeAgg[mName] || (outcomeAgg[mName] = []);
        for (const item of list) {
          if (cutoff && item.t && item.t < cutoff) continue;
          bucket.push(item);
        }
      }
    }

    const cacheDenom = empty.inputTokens + empty.cacheReadTokens;
    empty.cacheHitRate =
      cacheDenom > 0
        ? Math.round((empty.cacheReadTokens / cacheDenom) * 1000) / 10
        : 0;
    empty.activeDays = activeDaySet.size;
    empty.models = Object.values(modelAgg)
      .map((m) => {
        const denom = m.inputTokens + m.cacheReadTokens;
        return {
          ...m,
          cacheHitRate:
            denom > 0
              ? Math.round((m.cacheReadTokens / denom) * 1000) / 10
              : 0,
          avgTokPerSec:
            m.speedCount > 0
              ? Math.round((m.speedSum / m.speedCount) * 10) / 10
              : 0,
        };
      })
      .sort((a, b) => b.totalTokens - a.totalTokens);
    empty.topModel = empty.models[0]?.name || "";

    empty.events = (data.recentEvents || []).filter((e) => {
      if (project !== "all" && (e.project || "") !== project) return false;
      if (cutoff && e.at && Date.parse(e.at) < cutoff) return false;
      return true;
    });
    empty.errorList = (data.recentErrors || []).filter((e) => {
      if (project !== "all" && (e.project || "") !== project) return false;
      if (cutoff && e.at && Date.parse(e.at) < cutoff) return false;
      return true;
    });

    const healthList = [];
    for (const m of empty.models) {
      if (!m.name || m.name === "unknown") continue;
      const ok = m.requests || 0;
      const err = m.errors || 0;
      const total = ok + err;
      if (total <= 0) continue;
      const rawOutcomes = outcomeAgg[m.name];
      let recent;
      if (rawOutcomes && rawOutcomes.length) {
        recent = rawOutcomes
          .slice()
          .sort((a, b) => (a.t || 0) - (b.t || 0))
          .slice(-40);
      } else if (data.modelHealth?.[m.name]?.recent) {
        recent = data.modelHealth[m.name].recent.map((o) =>
          typeof o === "object" ? o : { t: 0, o },
        );
      } else {
        recent = [];
      }
      healthList.push({
        name: m.name,
        total,
        ok,
        errors: err,
        rate: Math.round((ok / total) * 100),
        recent,
      });
    }
    healthList.sort((a, b) => b.total - a.total);
    empty.modelHealth = healthList;

    return empty;
  }

  function buildMiniSparkline(values, color = "var(--primary, #2563eb)") {
    const NS = "http://www.w3.org/2000/svg";
    const w = 180,
      h = 26,
      pad = 2;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("class", "agpa-dash-spark");
    svg.setAttribute("aria-hidden", "true");
    const list = values.length ? values : [0, 0];
    const max = Math.max(...list, 1);
    const pts = list.map((v, idx) => {
      const x =
        list.length === 1
          ? w / 2
          : pad + (idx / (list.length - 1)) * (w - pad * 2);
      const y = h - pad - (v / max) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const path = document.createElementNS(NS, "path");
    path.setAttribute(
      "d",
      pts.map((p, i) => (i === 0 ? "M" : "L") + p).join(" "),
    );
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  function buildHeatmap(dailyMap, weeks = 26, metric = "tokens") {
    const wrap = el("div", { class: "agpa-heat-wrap" });
    const grid = el("div", { class: "agpa-heat-grid" });
    grid.style.setProperty("--agpa-heat-cols", String(weeks));

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDow = today.getDay();
    const totalDays = weeks * 7;
    const start = new Date(today.getTime() - (totalDays - 1) * 86400000);
    // Align start to Sunday so columns represent calendar weeks cleanly.
    start.setDate(start.getDate() - start.getDay());
    const cells = [];
    let maxVal = 0;
    const totalCols = Math.ceil(
      ((today.getTime() - start.getTime()) / 86400000 + (6 - endDow) + 1) / 7,
    );
    const effectiveWeeks = Math.min(weeks, totalCols);
    const alignedStart = new Date(today.getTime());
    alignedStart.setDate(
      alignedStart.getDate() - (effectiveWeeks - 1) * 7 - endDow,
    );

    for (let col = 0; col < effectiveWeeks; col++) {
      for (let row = 0; row < 7; row++) {
        const d = new Date(alignedStart.getTime());
        d.setDate(alignedStart.getDate() + col * 7 + row);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const bucket = dailyMap[key];
        const value =
          metric === "requests"
            ? bucket?.requests || 0
            : metric === "cost"
              ? bucket?.costUsd || 0
              : bucket?.tokens || 0;
        if (value > maxVal) maxVal = value;
        cells.push({
          key,
          value,
          bucket,
          future: d.getTime() > today.getTime(),
          col,
          row,
        });
      }
    }

    const tooltip = el("div", { class: "agpa-heat-tip", hidden: true });
    for (const c of cells) {
      let level = 0;
      if (!c.future && c.value > 0 && maxVal > 0) {
        const ratio = c.value / maxVal;
        level = ratio > 0.72 ? 4 : ratio > 0.42 ? 3 : ratio > 0.18 ? 2 : 1;
      }
      const cell = el("span", {
        class: "agpa-heat-cell",
        "data-level": String(level),
        "data-future": c.future ? "true" : undefined,
      });
      cell.style.gridColumn = String(c.col + 1);
      cell.style.gridRow = String(c.row + 1);
      if (!c.future) {
        cell.addEventListener("pointerenter", () => {
          const desc =
            c.value > 0
              ? `${c.key} · ${formatCompact(c.bucket?.tokens || 0)} tok · ${c.bucket?.requests || 0} ${t("requests")} · ${formatCost(c.bucket?.costUsd || 0)}`
              : `${c.key} · ${t("No activity")}`;
          tooltip.textContent = desc;
          tooltip.hidden = false;
        });
        cell.addEventListener("pointerleave", () => {
          tooltip.hidden = true;
        });
      }
      grid.append(cell);
    }

    const axis = el("div", { class: "agpa-heat-axis" });
    const axisIndices = [
      0,
      Math.floor(effectiveWeeks / 3),
      Math.floor((effectiveWeeks * 2) / 3),
      effectiveWeeks - 1,
    ];
    for (const idx of axisIndices) {
      const d = new Date(alignedStart.getTime());
      d.setDate(alignedStart.getDate() + idx * 7);
      axis.append(
        el("span", {
          text: `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`,
        }),
      );
    }

    wrap.append(grid, axis, tooltip);
    return wrap;
  }

  function renderQuotaBlocks(container, compact = false) {
    container.replaceChildren();
    hydrateCachedQuota();
    if (!quotaGroups) {
      if (!quotaLoading) refreshQuota(false, 15000);
      if (quotaLoading) {
        container.append(
          el(
            "div",
            { class: "agpa-quota-skel-grid", "aria-busy": "true" },
            el("div", { class: "agpa-quota-skel-card" }),
            el("div", { class: "agpa-quota-skel-card" }),
          ),
        );
      } else {
        container.append(
          el("p", {
            class: "agpa-usage-empty",
            text: t("No quota information available."),
          }),
        );
      }
      return;
    }
    const modelUI = globalThis.__AGModelUI;
    const bankedTotal = Array.isArray(quotaBankedResets)
      ? quotaBankedResets.reduce(
          (sum, item) => sum + (Number(item?.remainingCount) || 0),
          0,
        )
      : 0;
    if (bankedTotal > 0) {
      const firstLabel = quotaBankedResets.find((item) => item?.displayLabel)
        ?.displayLabel;
      const countLabel =
        bankedTotal === 1
          ? t("{count} banked reset available", { count: bankedTotal })
          : t("{count} banked resets available", { count: bankedTotal });
      const banner = el(
        "div",
        {
          class: "agpa-banked-banner",
          "data-agpa-banked-resets": String(bankedTotal),
        },
        el(
          "div",
          { class: "agpa-banked-banner-copy" },
          el("strong", { text: countLabel }),
          firstLabel ? el("small", { text: firstLabel }) : null,
        ),
      );
      if (typeof modelUI?.openModelsSettings === "function") {
        const manageBtn = el("button", {
          type: "button",
          class: "agpa-banked-banner-btn",
          text: t("Manage in Settings"),
        });
        manageBtn.onclick = () => {
          if (dashboardOpen) closeDashboard();
          modelUI.openModelsSettings();
        };
        banner.append(manageBtn);
      }
      container.append(banner);
    }
    const grid = el("div", {
      class: compact ? "agpa-quota-grid-compact" : "agpa-quota-grid",
    });
    for (const group of quotaGroups) {
      if (!Array.isArray(group.buckets) || !group.buckets.length) continue;
      const card = el("div", { class: "agpa-quota-card" });
      if (group.displayName)
        card.append(
          el("div", { class: "agpa-quota-card-title", text: group.displayName }),
        );
      for (const bucket of group.buckets) {
        const label =
          bucket.window === "weekly"
            ? t("Weekly limit")
            : bucket.window === "daily"
              ? t("Daily limit")
              : /^\d+[smhd]$/i.test(bucket.window || "")
                ? t("{window} limit", {
                    window:
                      modelUI?.formatQuotaWindow?.(bucket.window) ||
                      bucket.window,
                  })
                : bucket.displayName || bucket.bucketId;
        const remaining =
          bucket.remaining?.case === "remainingFraction"
            ? bucket.remaining.value
            : undefined;
        const known =
          typeof remaining === "number" && Number.isFinite(remaining);
        const percent = known
          ? Math.round(Math.max(0, Math.min(1, remaining)) * 100)
          : null;
        const color =
          percent === null
            ? "var(--muted-foreground,#94a3b8)"
            : percent < 10
              ? "#dc2626"
              : percent < 30
                ? "#d97706"
                : "#16a34a";
        const reset = modelUI?.quotaReset?.(bucket) || "";
        const top = el(
          "div",
          { class: "agpa-quota-item-top" },
          el("span", { class: "agpa-quota-item-label", text: label }),
          el(
            "span",
            { class: "agpa-quota-item-meta" },
            el("strong", {
              style: `color:${color}`,
              text: known ? `${percent}%` : "—",
            }),
            reset ? el("small", { text: reset }) : null,
          ),
        );
        const bar = el("div", { class: "agpa-quota-item-bar" });
        const fill = el("span", { class: "agpa-quota-item-fill" });
        fill.style.width = known ? `${percent}%` : "0%";
        fill.style.background = color;
        bar.append(fill);
        card.append(el("div", { class: "agpa-quota-item" }, top, bar));
      }
      grid.append(card);
    }
    container.append(grid);
  }

  function renderModelsTable(container, models) {
    container.replaceChildren();
    if (!models.length) {
      container.append(
        el("p", { class: "agpa-usage-empty", text: t("No local usage yet.") }),
      );
      return;
    }
    const table = el("div", { class: "agpa-usage-table" });
    table.append(
      el(
        "div",
        { class: "agpa-usage-tr agpa-usage-th" },
        el("span", { text: t("Model") }),
        el("span", { text: t("Requests") }),
        el("span", { text: t("Total tokens") }),
        el("span", { text: t("Cache hit rate") }),
        el("span", { text: t("Average speed") }),
        el("span", { text: t("Est. API cost") }),
      ),
    );
    for (const m of models) {
      table.append(
        el(
          "div",
          { class: "agpa-usage-tr" },
          el("span", {
            class: "agpa-usage-model-cell",
            text: formatModelName(m.name),
          }),
          el("span", { text: formatNumber(m.requests) }),
          el("span", { text: formatCompact(m.totalTokens) }),
          el("span", { text: m.cacheHitRate.toFixed(1) + "%" }),
          el("span", {
            text: m.avgTokPerSec ? m.avgTokPerSec.toFixed(1) + " tok/s" : "—",
          }),
          el("span", { text: formatCost(m.costUsd) }),
        ),
      );
    }
    container.append(table);
  }

  // ---- Home page minimalist overview card (Figure 1) ----

  function isNewConversationHome() {
    if (dashboardOpen) return false;
    if (document.querySelector("[data-agpa-library-view]")) return false;
    const trigger = document.querySelector("[data-testid=model-selector-trigger]");
    if (!trigger?.isConnected) return false;
    const viewport = document.querySelector("[data-testid=autoscroll-viewport]");
    if (viewport) {
      const hasMessages = Boolean(
        viewport.querySelector(
          '[data-testid*=user-input],[data-testid*=message-content],[data-testid="cascade-system-message-toolbar"],article,[role=article]',
        ) ||
          viewport.querySelector(
            'button[aria-pressed],button[aria-label*="Good response" i],button[aria-label="答得好"],button[aria-label*="Copy" i],button[aria-label="复制"],button[aria-label="複製"]',
          ),
      );
      if (hasMessages) return false;
    }
    const urlPath = location.pathname || "";
    if (UUID_RE.test(urlPath)) return false;
    return true;
  }

  function findComposerContainer() {
    const trigger = document.querySelector("[data-testid=model-selector-trigger]");
    if (!trigger) return null;
    const mainHost = findMainPaneHost(trigger);
    let node = trigger.parentElement;
    let inner = null;
    for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement || node === mainHost) break;
      if (node.querySelector("[contenteditable=true],textarea")) {
        inner = node;
        const rect = node.getBoundingClientRect();
        if (rect.height >= 64 && rect.height <= 420 && rect.width >= 300) {
          break;
        }
      }
    }
    if (!inner) return null;
    // Climb past the outer composer frame (which may wrap workspace/checkout selectors
    // above the text editor) so the overview card renders cleanly above the composer box.
    const innerRect = inner.getBoundingClientRect();
    let outer = inner;
    for (let depth = 0; depth < 4; depth++) {
      const parent = outer.parentElement;
      if (
        !parent ||
        parent === document.body ||
        parent === document.documentElement ||
        parent === mainHost
      )
        break;
      if (parent.querySelector("h1,h2,[data-agpa-home-overview]")) break;
      const pRect = parent.getBoundingClientRect();
      const cs = getComputedStyle(parent);
      const hasShellChrome =
        (cs.backgroundColor &&
          cs.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          cs.backgroundColor !== "transparent") ||
        parseFloat(cs.borderTopWidth) > 0 ||
        parseFloat(cs.borderRadius) >= 10;
      if (
        pRect.width <= innerRect.width + 64 &&
        pRect.height <= 440 &&
        hasShellChrome
      ) {
        outer = parent;
      } else {
        break;
      }
    }
    return outer;
  }

  const HOME_LAYOUT_ATTRS = [
    "data-agpa-home-centered",
    "data-agpa-home-hero",
    "data-agpa-home-no-auto",
    "data-agpa-home-stack",
    "data-agpa-home-stack-top",
    "data-agpa-home-stack-card",
    "data-agpa-home-stack-bottom",
    "data-agpa-home-stack-spacer",
    "data-agpa-home-expand",
    "data-agpa-home-expand-parent",
  ];

  const VISUAL_SELECTOR = "svg,img,canvas,button,input,textarea";

  function isEmptySpacerNode(node) {
    if (!node || node.nodeType !== 1) return false;
    return (
      !(node.textContent || "").trim() &&
      !node.matches(VISUAL_SELECTOR) &&
      !node.querySelector(VISUAL_SELECTOR)
    );
  }

  function clearHomeCentering() {
    const sel = HOME_LAYOUT_ATTRS.map((a) => `[${a}]`).join(",");
    for (const elNode of document.querySelectorAll(sel)) {
      for (const a of HOME_LAYOUT_ATTRS) elNode.removeAttribute(a);
      elNode.style.removeProperty("--agpa-home-hero-pb");
    }
  }

  function findGreetingElement(mainHost, composer) {
    if (!mainHost || !composer) return null;
    const composerRect = composer.getBoundingClientRect();
    let best = null;
    let bestScore = -1;
    for (const elNode of mainHost.querySelectorAll("h1,h2,h3,p,div,span")) {
      if (
        elNode.closest(
          "[data-agpa-usage-ui],[data-testid=pane-titlebar-toolbar],[data-testid=title-menu-bar],header,nav,button,select,textarea,[contenteditable=true]",
        )
      ) {
        continue;
      }
      if (composer.contains(elNode) || elNode.contains(composer)) continue;
      let directText = "";
      for (const ch of elNode.childNodes) {
        if (ch.nodeType === 3) directText += ch.nodeValue || "";
      }
      const isHeadingTag = /^(H1|H2|H3|P)$/.test(elNode.tagName);
      if (
        !isHeadingTag &&
        elNode.children.length > 0 &&
        directText.trim().length < 4
      ) {
        continue;
      }
      const text = (isHeadingTag ? elNode.textContent : directText || elNode.textContent || "").trim();
      if (text.length < 4 || text.length > 160) continue;
      const r = elNode.getBoundingClientRect();
      if (r.width < 60 || r.height < 16 || r.height > 120) continue;
      if (r.top < 40 || r.bottom > composerRect.top + 24) continue;
      const fs = parseFloat(getComputedStyle(elNode).fontSize) || 0;
      if (fs < 17) continue;
      const score = fs * 10 + (elNode.tagName === "H1" || elNode.tagName === "H2" ? 50 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = elNode;
      }
    }
    return best;
  }

  function findHomePlacement(composer) {
    const mainHost = findMainPaneHost(composer);
    if (!composer || !mainHost) return { mode: "fallback" };
    const greetingEl = findGreetingElement(mainHost, composer);
    if (!greetingEl) return { mode: "fallback" };

    const composerAncestors = new Map();
    let cur = composer;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.parentElement) composerAncestors.set(cur.parentElement, cur);
      if (cur === mainHost) break;
      cur = cur.parentElement;
    }

    let greetingBranch = greetingEl;
    let lca = null;
    while (
      greetingBranch &&
      greetingBranch !== document.body &&
      greetingBranch !== document.documentElement
    ) {
      const parent = greetingBranch.parentElement;
      if (parent && composerAncestors.has(parent)) {
        lca = parent;
        break;
      }
      greetingBranch = parent;
    }
    if (!lca || !greetingBranch) return { mode: "fallback" };

    const composerBranch = composerAncestors.get(lca);
    const branchRect = greetingBranch.getBoundingClientRect();
    const composerRect = composer.getBoundingClientRect();

    // Case 1: Greeting lives inside a tall upper hero pane (flex-1 or full-height canvas).
    if (branchRect.height >= 200 && branchRect.width >= 300) {
      let host = greetingBranch;
      for (let depth = 0; depth < 6; depth++) {
        const visibleKids = Array.from(host.children).filter(
          (c) =>
            !c.hasAttribute("data-agpa-home-overview") &&
            getComputedStyle(c).display !== "none",
        );
        if (visibleKids.length !== 1) break;
        const kid = visibleKids[0];
        const kr = kid.getBoundingClientRect();
        if (
          kr.height >= branchRect.height * 0.72 &&
          kr.width >= Math.min(580, branchRect.width * 0.8)
        ) {
          host = kid;
        } else {
          break;
        }
      }
      const hostRect = host.getBoundingClientRect();
      const overlap =
        hostRect.bottom > composerRect.top + 8
          ? Math.round(hostRect.bottom - composerRect.top)
          : 0;
      return { mode: "hero", mainHost, lca, host, overlap };
    }

    // Case 2: Greeting block and composer branch share the same vertical column (possibly with spacers or a tall logo wrapper).
    const lcaRect = lca.getBoundingClientRect();
    if (lcaRect.height >= 260 && composerBranch && composerBranch !== greetingBranch) {
      let stackTop = greetingBranch;
      const logoNodes = [];
      let prev = greetingBranch.previousElementSibling;
      while (prev) {
        if (prev.hasAttribute("data-agpa-home-overview")) {
          prev = prev.previousElementSibling;
          continue;
        }
        if (isEmptySpacerNode(prev)) break;
        const pr = prev.getBoundingClientRect();
        if (pr.top < 52 && pr.height <= 64) break; // Top header bar
        if (prev.matches("svg,img,canvas") || prev.querySelector("svg,img,canvas")) {
          stackTop = prev;
          logoNodes.push(prev);
          prev = prev.previousElementSibling;
        } else if (pr.height <= 180) {
          stackTop = prev;
          prev = prev.previousElementSibling;
        } else {
          break;
        }
      }
      return {
        mode: "stack",
        mainHost,
        lca,
        stackTop,
        logoNodes,
        greetingBranch,
        composerBranch,
      };
    }

    return { mode: "fallback" };
  }

  function expandChainToMainHost(node, mainHost) {
    if (!node || !mainHost || node === mainHost) return;
    const mainRect = mainHost.getBoundingClientRect();
    let cur = node;
    for (let depth = 0; cur && cur !== mainHost && depth < 6; depth++) {
      const parent = cur.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) break;
      const curRect = cur.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      if (parentRect.height > curRect.height + 60 || mainRect.height > curRect.height + 60) {
        cur.setAttribute("data-agpa-home-expand", "");
        const pcs = getComputedStyle(parent);
        if (pcs.display === "flex" && pcs.flexDirection.startsWith("column")) {
          parent.setAttribute("data-agpa-home-expand-parent", "");
          for (const sib of parent.children) {
            if (sib !== cur && isEmptySpacerNode(sib)) {
              sib.setAttribute("data-agpa-home-stack-spacer", "");
            }
          }
        }
      }
      cur = parent;
    }
  }

  function applyHomeCentering(card, placement) {
    clearHomeCentering();
    if (!card?.isConnected) return;
    if (placement.mode === "hero" && placement.host) {
      const heroHost = placement.host;
      if (placement.lca && placement.mainHost) {
        expandChainToMainHost(placement.lca, placement.mainHost);
        expandChainToMainHost(heroHost, placement.lca);
      }
      heroHost.setAttribute("data-agpa-home-hero", "");
      if (placement.overlap > 0) {
        heroHost.style.setProperty(
          "--agpa-home-hero-pb",
          `${placement.overlap + 20}px`,
        );
      }
      for (const child of heroHost.children) {
        if (child === card) continue;
        if (isEmptySpacerNode(child)) {
          child.setAttribute("data-agpa-home-stack-spacer", "");
          continue;
        }
        const cls = typeof child.className === "string" ? child.className : "";
        const cs = getComputedStyle(child);
        if (
          /\bm[tyb]-auto\b/.test(cls) ||
          parseFloat(cs.marginTop) > 48 ||
          parseFloat(cs.marginBottom) > 48
        ) {
          child.setAttribute("data-agpa-home-no-auto", "");
        }
      }
      return;
    }
    if (placement.mode === "stack" && placement.lca) {
      const { mainHost, lca, stackTop, logoNodes, greetingBranch, composerBranch } =
        placement;
      expandChainToMainHost(lca, mainHost);
      lca.setAttribute("data-agpa-home-stack", "");
      (stackTop || greetingBranch).setAttribute("data-agpa-home-stack-top", "");
      for (const ln of logoNodes || []) {
        if (ln !== stackTop) ln.setAttribute("data-agpa-home-no-auto", "");
      }
      card.setAttribute("data-agpa-home-stack-card", "");
      composerBranch.setAttribute("data-agpa-home-stack-bottom", "");
      for (const child of lca.children) {
        if (
          child === stackTop ||
          child === greetingBranch ||
          child === card ||
          child === composerBranch ||
          (logoNodes && logoNodes.includes(child))
        )
          continue;
        if (isEmptySpacerNode(child)) {
          child.setAttribute("data-agpa-home-stack-spacer", "");
        }
      }
      return;
    }
    if (homeCollapsed) return;
    const mainHost = findMainPaneHost(card);
    let node = card.parentElement;
    for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      const cs = getComputedStyle(node);
      if (cs.display === "flex" && cs.flexDirection.startsWith("column")) {
        node.setAttribute("data-agpa-home-centered", "");
      }
      if (node === mainHost) break;
    }
  }

  const MIN_HEIGHT_EXPANDED = 550;
  const MIN_HEIGHT_COLLAPSED = 340;

  function hasRoomForHomeCard(composer) {
    const mainHost = findMainPaneHost(composer);
    const paneHeight = mainHost?.getBoundingClientRect?.().height || 0;
    const availHeight =
      paneHeight > 0 ? Math.min(paneHeight, window.innerHeight || paneHeight) : window.innerHeight || 900;
    const threshold = homeCollapsed ? MIN_HEIGHT_COLLAPSED : MIN_HEIGHT_EXPANDED;
    return availHeight >= threshold;
  }

  function renderHomeCard() {
    if (!homeEnabled || !isNewConversationHome()) {
      homeCardWasVisible = false;
      clearHomeCentering();
      homeCard?.remove();
      homeCard = null;
      return;
    }
    const composer = findComposerContainer();
    if (!composer || !composer.parentElement) {
      homeCardWasVisible = false;
      return;
    }
    if (!hasRoomForHomeCard(composer)) {
      homeCardWasVisible = false;
      clearHomeCentering();
      homeCard?.remove();
      homeCard = null;
      return;
    }
    const justBecameVisible = !homeCardWasVisible;
    homeCardWasVisible = true;
    if (!analyticsData && !analyticsLoading) {
      requestAnalytics(false);
    } else if (
      justBecameVisible &&
      !analyticsLoading &&
      Date.now() - analyticsFetchedAt >= 10000
    ) {
      requestAnalytics(false, 10000);
    }

    const placement = findHomePlacement(composer);
    if (!homeCard) {
      homeCard = el("section", {
        class: "agpa-home-overview",
        "data-agpa-home-overview": "",
        "aria-label": t("Local usage overview"),
      });
    }
    if (placement.mode === "hero" && placement.host) {
      if (homeCard.parentElement !== placement.host) {
        placement.host.append(homeCard);
      }
    } else if (placement.mode === "stack" && placement.greetingBranch) {
      if (homeCard.previousElementSibling !== placement.greetingBranch) {
        placement.greetingBranch.after(homeCard);
      }
    } else if (
      !homeCard.isConnected ||
      homeCard.nextElementSibling !== composer
    ) {
      composer.before(homeCard);
    }
    applyHomeCentering(homeCard, placement);

    const agg = aggregateUsage(analyticsData, homeRange, homeProject);
    homeCard.replaceChildren();
    homeCard.toggleAttribute("data-collapsed", homeCollapsed);

    if (homeCollapsed) {
      const bar = el(
        "div",
        { class: "agpa-home-collapsed-bar" },
        el("span", {
          class: "agpa-home-collapsed-summary",
          text: `${t("Local usage")} · ${formatNumber(agg.sessions)} ${t("sessions")} · ${formatCompact(agg.totalTokens)} Token · ${t("Cache")} ${agg.cacheHitRate.toFixed(1)}%`,
        }),
        el(
          "div",
          { class: "agpa-home-collapsed-actions" },
          (() => {
            const btn = el("button", {
              type: "button",
              class: "agpa-home-link-btn",
              text: t("Dashboard"),
            });
            btn.onclick = () => openDashboard();
            return btn;
          })(),
          (() => {
            const btn = el("button", {
              type: "button",
              class: "agpa-home-link-btn",
              text: t("Expand"),
            });
            btn.onclick = () => {
              homeCollapsed = false;
              try {
                localStorage.setItem(HOME_COLLAPSED_KEY, "false");
              } catch {}
              renderHomeCard();
            };
            return btn;
          })(),
        ),
      );
      homeCard.append(bar);
      return;
    }

    // Header bar: Tabs | Project Select | Range Pills | Dashboard + Collapse
    const head = el("div", { class: "agpa-home-head" });
    const tabs = el("div", { class: "agpa-seg-tabs", role: "tablist" });
    for (const [id, label] of [
      ["overview", t("Overview")],
      ["models", t("Models")],
    ]) {
      const tab = el("button", {
        type: "button",
        role: "tab",
        class: "agpa-seg-tab",
        "aria-selected": String(homeTab === id),
        text: label,
      });
      tab.onclick = () => {
        homeTab = id;
        renderHomeCard();
      };
      tabs.append(tab);
    }

    const projectSelect = el("select", {
      class: "agpa-home-select",
      "aria-label": t("Project filter"),
    });
    projectSelect.append(el("option", { value: "all", text: t("All projects") }));
    for (const proj of analyticsData?.projects || []) {
      projectSelect.append(el("option", { value: proj, text: proj }));
    }
    projectSelect.value = homeProject;
    projectSelect.onchange = () => {
      homeProject = projectSelect.value;
      renderHomeCard();
    };

    const ranges = el("div", { class: "agpa-seg-tabs" });
    for (const [id, label] of [
      ["all", t("All")],
      ["30d", t("30d")],
      ["7d", t("7d")],
    ]) {
      const btn = el("button", {
        type: "button",
        class: "agpa-seg-tab",
        "aria-pressed": String(homeRange === id),
        text: label,
      });
      btn.onclick = () => {
        homeRange = id;
        renderHomeCard();
      };
      ranges.append(btn);
    }

    const actions = el("div", { class: "agpa-home-actions" });
    const dashBtn = el("button", {
      type: "button",
      class: "agpa-home-icon-btn",
      title: t("Open usage dashboard"),
      "aria-label": t("Open usage dashboard"),
      text: "↗",
    });
    dashBtn.onclick = () => openDashboard();
    const collapseBtn = el("button", {
      type: "button",
      class: "agpa-home-icon-btn",
      title: t("Collapse"),
      "aria-label": t("Collapse"),
      text: "−",
    });
    collapseBtn.onclick = () => {
      homeCollapsed = true;
      try {
        localStorage.setItem(HOME_COLLAPSED_KEY, "true");
      } catch {}
      renderHomeCard();
    };
    actions.append(dashBtn, collapseBtn);
    head.append(tabs, projectSelect, ranges, actions);
    homeCard.append(head);

    const body = el("div", { class: "agpa-home-body" });
    if (homeTab === "overview") {
      const mainPct =
        agg.totalTokens > 0
          ? Math.round((agg.mainTokens / agg.totalTokens) * 100)
          : 100;
      const subPct = Math.max(0, 100 - mainPct);
      const kpis = el("div", { class: "agpa-home-kpis" });
      const card = (label, value, sub = "") =>
        el(
          "div",
          { class: "agpa-home-kpi" },
          el("div", { class: "agpa-home-kpi-label", text: label }),
          el("div", { class: "agpa-home-kpi-val", text: value }),
          sub ? el("div", { class: "agpa-home-kpi-sub", text: sub }) : null,
        );
      kpis.append(
        card(t("Sessions"), formatNumber(agg.sessions)),
        card(t("Messages"), formatNumber(agg.messages)),
        card(
          t("Total tokens"),
          formatCompact(agg.totalTokens),
          agg.subagentTokens > 0
            ? t("Main {main}% · Subagent {sub}%", {
                main: String(mainPct),
                sub: String(subPct),
              })
            : t("Est. {cost}", { cost: formatCost(agg.costUsd) }),
        ),
        card(t("Active days"), formatNumber(agg.activeDays)),
        card(t("Cache hit rate"), agg.cacheHitRate.toFixed(1) + "%", t("Local only")),
        card(t("Top model"), formatModelName(agg.topModel)),
      );
      body.append(kpis, buildHeatmap(agg.daily, 42, "tokens"));

      const lang = i18n?.language || "en";
      const bookTokens = BOOK_TOKENS_BY_LANG[lang] || BOOK_TOKENS_BY_LANG.en;
      const booksRaw = agg.totalTokens / bookTokens;
      const booksText =
        booksRaw >= 10
          ? formatNumber(Math.round(booksRaw))
          : booksRaw >= 1
            ? booksRaw.toFixed(1).replace(/\.0$/, "")
            : booksRaw.toFixed(1);
      const footer = el("div", { class: "agpa-home-foot" });
      if (agg.totalTokens >= 50000) {
        footer.append(
          el("span", {
            class: "agpa-home-book",
            text: t("Equivalent to ~{count} books of text", {
              count: booksText,
            }),
          }),
        );
      }
      footer.append(
        el("span", {
          class: "agpa-home-note",
          text: t("Counts locally saved conversations only (excludes cloud)."),
        }),
      );
      body.append(footer);
    } else {
      renderModelsTable(body, agg.models);
    }
    homeCard.append(body);
  }

  // ---- Full Usage Dashboard Page (Figure 4) ----

  function findMainPaneHost(anchor) {
    const split = document.querySelector("[data-testid=sidebar-split]");
    if (split && split.children.length >= 2) {
      if (anchor) {
        for (const child of split.children) {
          if (child.contains(anchor)) return child;
        }
      }
      return split.children[split.children.length - 1];
    }
    const main = document.querySelector("main");
    if (main && (!anchor || main.contains(anchor))) return main;
    return (
      document.querySelector("[data-testid=autoscroll-viewport]")?.parentElement ||
      document.body
    );
  }

  function measureDashboardTopOffset(host) {
    if (!host) return 0;
    const hostRect = host.getBoundingClientRect();
    const titlebar =
      document.querySelector("[data-testid=pane-titlebar-toolbar]") ||
      document.querySelector("[data-testid=titlebar-more-actions]") ||
      document.querySelector("[data-testid=title-menu-bar]");
    if (!titlebar) return 0;
    const barRect = (titlebar.parentElement || titlebar).getBoundingClientRect();
    if (barRect.height > 0 && barRect.height <= 88 && barRect.bottom > hostRect.top) {
      return Math.max(0, Math.round(barRect.bottom - hostRect.top));
    }
    return 0;
  }

  function renderDashboard() {
    if (!dashboardOpen) {
      dashboardPanel?.remove();
      dashboardPanel = null;
      return;
    }
    const host = findMainPaneHost();
    if (!host) return;
    if (dashboardHost !== host) {
      dashboardHost = host;
      if (getComputedStyle(host).position === "static") {
        host.style.position = "relative";
      }
    }
    if (!dashboardPanel || dashboardPanel.parentElement !== host) {
      dashboardPanel?.remove();
      dashboardPanel = el("div", {
        class: "agpa-usage-dashboard",
        "data-agpa-usage-dashboard": "",
        "data-browser-occluder": "true",
        role: "region",
        "aria-label": t("Usage dashboard"),
      });
      host.append(dashboardPanel);
    }
    const topOffset = measureDashboardTopOffset(host);
    dashboardPanel.style.top = topOffset + "px";

    const agg = aggregateUsage(analyticsData, dashRange, dashProject);
    dashboardPanel.replaceChildren();

    const inner = el("div", { class: "agpa-dash-inner" });

    // Top bar
    const topBar = el("div", { class: "agpa-dash-topbar" });
    topBar.append(
      el("h1", { class: "agpa-dash-title", text: t("Usage dashboard") }),
    );
    const navTabs = el("div", { class: "agpa-seg-tabs", role: "tablist" });
    for (const [id, label] of [
      ["overview", t("Overview")],
      ["requests", t("Requests")],
      ["errors", t("Errors")],
      ["quota", t("Quota")],
    ]) {
      const btn = el("button", {
        type: "button",
        role: "tab",
        class: "agpa-seg-tab",
        "aria-selected": String(dashTab === id),
        text: label,
      });
      btn.onclick = () => {
        dashTab = id;
        if (id === "quota") refreshQuota(false, 15000);
        renderDashboard();
      };
      navTabs.append(btn);
    }
    const isRefreshing = analyticsLoading || quotaLoading || providerStatusLoading;
    const refreshBtn = el("button", {
      type: "button",
      class: "agpa-dash-icon-btn agpa-dash-refresh",
      "aria-label": t("Refresh usage"),
      title: t("Refresh usage"),
    });
    refreshBtn.append(makeRefreshSvg(14));
    if (isRefreshing) {
      refreshBtn.setAttribute("data-spinning", "true");
      refreshBtn.setAttribute("aria-busy", "true");
    }
    refreshBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    refreshBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isRefreshing) return;
      requestAnalytics(true);
      requestProviderStatus(true);
      refreshQuota(true);
    };
    const closeBtn = el("button", {
      type: "button",
      class: "agpa-dash-icon-btn",
      "aria-label": t("Close"),
      title: t("Close"),
      text: "×",
    });
    closeBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    closeBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeDashboard();
    };
    const topRight = el(
      "div",
      { class: "agpa-dash-top-right" },
      navTabs,
      refreshBtn,
      closeBtn,
    );
    topBar.append(topRight);
    inner.append(topBar);

    // Filters
    if (dashTab !== "quota") {
      const filters = el("div", { class: "agpa-dash-filters" });
      const rangeSel = el("select", {
        class: "agpa-home-select",
        "aria-label": t("Time range"),
      });
      for (const [val, label] of [
        ["all", t("All time")],
        ["30d", t("Last 30 days")],
        ["7d", t("Last 7 days")],
      ]) {
        rangeSel.append(el("option", { value: val, text: label }));
      }
      rangeSel.value = dashRange;
      rangeSel.onchange = () => {
        dashRange = rangeSel.value;
        renderDashboard();
      };

      const projSel = el("select", {
        class: "agpa-home-select",
        "aria-label": t("Project filter"),
      });
      projSel.append(el("option", { value: "all", text: t("All projects") }));
      for (const proj of analyticsData?.projects || []) {
        projSel.append(el("option", { value: proj, text: proj }));
      }
      projSel.value = dashProject;
      projSel.onchange = () => {
        dashProject = projSel.value;
        renderDashboard();
      };

      filters.append(
        rangeSel,
        projSel,
        el("span", {
          class: "agpa-dash-scope-note",
          text: `${formatNumber(agg.sessions)} ${t("sessions")} · ${formatNumber(agg.activeDays)} ${t("active days")}`,
        }),
      );
      inner.append(filters);
    }

    if (dashTab === "overview") {
      // Build 30-day sparkline arrays
      const sortedDays = Object.keys(agg.daily).sort().slice(-30);
      const reqSeries = sortedDays.map((d) => agg.daily[d].requests || 0);
      const tokSeries = sortedDays.map((d) => agg.daily[d].tokens || 0);
      const costSeries = sortedDays.map((d) => agg.daily[d].costUsd || 0);
      const avgCost = agg.requests > 0 ? agg.costUsd / agg.requests : 0;
      const okRequests = agg.requests;
      const totalAttempts = agg.requests + agg.errors;

      const heroGrid = el("div", { class: "agpa-dash-kpi-grid" });
      heroGrid.append(
        el(
          "div",
          { class: "agpa-dash-card" },
          el("div", { class: "agpa-dash-card-label", text: t("Requests") }),
          el("div", {
            class: "agpa-dash-card-val",
            text: formatNumber(totalAttempts),
          }),
          el(
            "div",
            { class: "agpa-dash-card-sub" },
            el("span", {
              class: "agpa-dot-ok",
              text: `${formatNumber(okRequests)} ${t("succeeded")}`,
            }),
            agg.errors > 0
              ? el("span", {
                  class: "agpa-dot-err",
                  text: ` · ${formatNumber(agg.errors)} ${t("errors")}`,
                })
              : null,
          ),
          buildMiniSparkline(reqSeries),
        ),
        el(
          "div",
          { class: "agpa-dash-card" },
          el("div", { class: "agpa-dash-card-label", text: t("Total tokens") }),
          el("div", {
            class: "agpa-dash-card-val",
            text: formatCompact(agg.totalTokens),
          }),
          el("div", {
            class: "agpa-dash-card-sub",
            text: `${formatCompact(agg.inputTokens + agg.cacheReadTokens)} ${t("in")} / ${formatCompact(agg.outputTokens)} ${t("out")} · ${t("Cache")} ${agg.cacheHitRate.toFixed(1)}%`,
          }),
          buildMiniSparkline(tokSeries),
        ),
        el(
          "div",
          { class: "agpa-dash-card" },
          el("div", {
            class: "agpa-dash-card-label",
            text: t("Est. API cost"),
          }),
          el("div", {
            class: "agpa-dash-card-val",
            text: formatCost(agg.costUsd),
          }),
          el("div", {
            class: "agpa-dash-card-sub",
            text: t("Avg {cost} / request", { cost: formatCost(avgCost) }),
          }),
          buildMiniSparkline(costSeries),
        ),
      );
      inner.append(heroGrid);

      // 53-week Heatmap Card
      const heatCard = el("div", { class: "agpa-dash-card agpa-dash-section" });
      const heatHead = el("div", { class: "agpa-dash-section-head" });
      heatHead.append(
        el("h2", { class: "agpa-dash-section-title", text: t("Usage heatmap") }),
      );
      const metricTabs = el("div", { class: "agpa-seg-tabs" });
      for (const [mId, mLabel] of [
        ["tokens", "Token"],
        ["requests", t("Requests")],
        ["cost", t("Cost")],
      ]) {
        const b = el("button", {
          type: "button",
          class: "agpa-seg-tab",
          "aria-pressed": String(dashHeatMetric === mId),
          text: mLabel,
        });
        b.onclick = () => {
          dashHeatMetric = mId;
          renderDashboard();
        };
        metricTabs.append(b);
      }
      heatHead.append(metricTabs);
      heatCard.append(heatHead, buildHeatmap(agg.daily, 53, dashHeatMetric));
      inner.append(heatCard);

      // Official API Service Status Card (local per-model health timeline disabled pending REQ-031 cloud health)
      const statusStrip = buildProviderStatusStrip();
      if (statusStrip) {
        const statusCard = el(
          "div",
          {
            class: "agpa-dash-card agpa-dash-section agpa-status-card",
            "data-agpa-official-status-card": "",
          },
          statusStrip,
        );
        inner.append(statusCard);
      }

      // Model Breakdown table
      const modelCard = el("div", {
        class: "agpa-dash-card agpa-dash-section",
      });
      modelCard.append(
        el(
          "div",
          { class: "agpa-dash-section-head" },
          el("h2", {
            class: "agpa-dash-section-title",
            text: t("Model breakdown"),
          }),
        ),
      );
      const tableHost = el("div");
      renderModelsTable(tableHost, agg.models);
      modelCard.append(tableHost);
      inner.append(modelCard);
    } else if (dashTab === "requests") {
      const card = el("div", { class: "agpa-dash-card agpa-dash-section" });
      if (!agg.events.length) {
        card.append(
          el("p", {
            class: "agpa-usage-empty",
            text: t("No request events recorded."),
          }),
        );
      } else {
        const table = el("div", { class: "agpa-usage-table agpa-events-table" });
        table.append(
          el(
            "div",
            { class: "agpa-usage-tr agpa-usage-th" },
            el("span", { text: t("Time") }),
            el("span", { text: t("Model") }),
            el("span", { text: t("Input / Cache") }),
            el("span", { text: t("Output") }),
            el("span", { text: t("Speed") }),
            el("span", { text: t("Cost") }),
          ),
        );
        for (const ev of agg.events.slice(0, 80)) {
          table.append(
            el(
              "div",
              { class: "agpa-usage-tr" },
              el("span", { text: formatShortTime(ev.at) }),
              el("span", {
                class: "agpa-usage-model-cell",
                text: formatModelName(ev.model),
              }),
              el("span", {
                text: `${formatCompact(ev.inputTokens)} / ${formatCompact(ev.cacheReadTokens)}`,
              }),
              el("span", { text: formatCompact(ev.outputTokens) }),
              el("span", {
                text: ev.tokPerSec ? `${ev.tokPerSec.toFixed(1)} tok/s` : "—",
              }),
              el("span", { text: formatCost(ev.costUsd) }),
            ),
          );
        }
        card.append(table);
      }
      inner.append(card);
    } else if (dashTab === "errors") {
      const card = el("div", { class: "agpa-dash-card agpa-dash-section" });
      if (!agg.errorList.length) {
        card.append(
          el("p", {
            class: "agpa-usage-empty",
            text: t("No error events recorded."),
          }),
        );
      } else {
        const list = el("div", { class: "agpa-error-list" });
        for (const er of agg.errorList.slice(0, 60)) {
          const copyBtn = el("button", {
            type: "button",
            class: "agpa-home-link-btn",
            text: t("Copy"),
          });
          copyBtn.onclick = () => {
            navigator.clipboard?.writeText(er.message || "").catch(() => {});
            copyBtn.textContent = t("Copied");
            setTimeout(() => {
              copyBtn.textContent = t("Copy");
            }, 1200);
          };
          list.append(
            el(
              "div",
              { class: "agpa-error-row" },
              el(
                "div",
                { class: "agpa-error-meta" },
                el("span", { text: formatShortTime(er.at) }),
                el("span", { text: formatModelName(er.model) }),
                copyBtn,
              ),
              el("div", { class: "agpa-error-msg", text: er.message }),
            ),
          );
        }
        card.append(list);
      }
      inner.append(card);
    } else {
      const card = el("div", { class: "agpa-dash-card agpa-dash-section" });
      renderQuotaBlocks(card, false);
      inner.append(card);
    }

    dashboardPanel.append(inner);
  }

  function currentUrlKey() {
    return `${location.pathname || ""}${location.search || ""}${location.hash || ""}`;
  }

  function renderAll() {
    if (stopped) return;
    if (dashboardOpen && dashboardOpenedUrl && currentUrlKey() !== dashboardOpenedUrl) {
      dashboardOpen = false;
      dashboardOpenedUrl = "";
    }
    renderHomeCard();
    renderDashboard();
  }

  function openDashboard() {
    dashboardOpen = true;
    dashboardOpenedUrl = currentUrlKey();
    requestAnalytics(false, 2000);
    requestProviderStatus(false);
    refreshQuota(false, 15000);
    refreshAvailableModels(false);
    renderAll();
    globalThis.__AGGeminiSwitch?.syncOverlay?.();
  }

  function closeDashboard() {
    if (!dashboardOpen) return;
    dashboardOpen = false;
    dashboardOpenedUrl = "";
    renderAll();
    globalThis.__AGGeminiSwitch?.syncOverlay?.();
  }

  function toggleDashboard() {
    if (dashboardOpen) closeDashboard();
    else openDashboard();
  }

  function schedule() {
    if (scheduled || stopped) return;
    scheduled = setTimeout(() => {
      scheduled = 0;
      if (!stopped) renderAll();
    }, 120);
  }

  const style = el("style", { id: "agpa-usage-dashboard-styles" });
  style.textContent = `
  [data-agpa-home-hero]{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;padding-top:16px!important;padding-bottom:var(--agpa-home-hero-pb,16px)!important}
  [data-agpa-home-hero] > :not([data-agpa-home-overview]){flex:0 0 auto!important;min-height:0!important}
  [data-agpa-home-hero] > :not([data-agpa-home-overview]):not(svg):not(img):not(canvas){height:auto!important}
  [data-agpa-home-no-auto]{margin-top:0!important;margin-bottom:0!important;flex:0 0 auto!important;min-height:0!important}
  [data-agpa-home-no-auto]:not(svg):not(img):not(canvas){height:auto!important}
  [data-agpa-home-hero] > [data-agpa-home-overview]{margin:20px auto 0!important;align-self:center!important}
  [data-agpa-home-expand-parent]{display:flex!important;flex-direction:column!important}
  [data-agpa-home-expand]{flex:1 1 auto!important;min-height:0!important}
  [data-agpa-home-stack]{display:flex!important;flex-direction:column!important;align-items:center!important}
  [data-agpa-home-stack-top]{margin-top:auto!important;margin-bottom:0!important;flex:0 0 auto!important;min-height:0!important}
  [data-agpa-home-stack-top]:not(svg):not(img):not(canvas){height:auto!important}
  [data-agpa-home-stack-card]{margin:20px auto auto!important;align-self:center!important}
  [data-agpa-home-stack-bottom]{margin-top:0!important;flex:0 0 auto!important}
  [data-agpa-home-stack-spacer]{display:none!important}
  [data-agpa-home-centered]{justify-content:center!important;padding-top:12px!important;padding-bottom:24px!important}
  [data-agpa-home-centered] > :has(svg,h1,h2):not([data-agpa-home-overview]):not(:has([contenteditable=true])){flex:0 0 auto!important;min-height:0!important;margin-top:0!important}
  .agpa-home-overview{box-sizing:border-box;width:100%;max-width:600px;margin:0 auto 10px;align-self:center;padding:8px 11px;border:1px solid var(--border,rgba(10,10,12,.09));border-radius:12px;background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);font-family:inherit;font-size:11.5px;line-height:1.35;font-variant-numeric:tabular-nums}
  .agpa-home-overview[data-collapsed]{padding:6px 11px}
  .agpa-home-collapsed-bar{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .agpa-home-collapsed-summary{color:var(--muted-foreground,#71717a);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-home-collapsed-actions{display:inline-flex;align-items:center;gap:8px;flex-shrink:0}
  .agpa-home-link-btn{border:0;background:transparent;color:var(--primary,#2563eb);font-family:inherit;font-size:11px;font-weight:500;line-height:1.3;cursor:pointer;padding:2px 4px;border-radius:6px}
  .agpa-home-link-btn:hover{background:var(--secondary,rgba(10,10,12,.06))}
  .agpa-home-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:6px}
  .agpa-seg-tabs{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:8px;background:var(--secondary,rgba(10,10,12,.06))}
  .agpa-seg-tab{border:0;background:transparent;color:var(--muted-foreground,#71717a);font-family:inherit;font-size:11px;font-weight:500;line-height:1.2;padding:2.5px 8px;border-radius:6px;cursor:pointer;transition:background .12s,color .12s}
  .agpa-seg-tab:hover{color:var(--foreground,#0a0a0c)}
  .agpa-seg-tab[aria-selected=true],.agpa-seg-tab[aria-pressed=true]{background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);box-shadow:0 1px 2px rgba(0,0,0,.08)}
  .agpa-home-select{height:22px;padding:0 7px;border:1px solid var(--border,rgba(10,10,12,.11));border-radius:7px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:11px;line-height:1;cursor:pointer;max-width:150px}
  .agpa-home-actions{margin-inline-start:auto;display:inline-flex;align-items:center;gap:3px}
  .agpa-home-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground,#71717a);font-family:inherit;font-size:13px;line-height:1;cursor:pointer}
  .agpa-dash-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--muted-foreground,#71717a);font-family:inherit;font-size:15px;line-height:1;cursor:pointer;-webkit-app-region:no-drag}
  .agpa-dash-refresh[data-spinning=true]{color:var(--foreground,#0a0a0c)}
  .agpa-dash-refresh[data-spinning=true] svg{animation:agpa-dash-spin .75s linear infinite}
  @keyframes agpa-dash-spin{to{transform:rotate(360deg)}}
  @media(prefers-reduced-motion:reduce){.agpa-dash-refresh[data-spinning=true] svg{animation:none}}
  .agpa-quota-skel-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
  .agpa-quota-skel-card{height:76px;border-radius:10px;border:1px solid var(--border,rgba(10,10,12,.08));background:var(--muted,rgba(10,10,12,.03))}
  .agpa-home-icon-btn:hover,.agpa-dash-icon-btn:hover{background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c)}
  .agpa-home-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-bottom:6px}
  .agpa-home-kpi{padding:4px 8px;border-radius:8px;border:1px solid var(--border,rgba(10,10,12,.07));background:var(--muted,rgba(10,10,12,.025))}
  .agpa-home-kpi-label{font-size:10px;line-height:1.2;color:var(--muted-foreground,#71717a);margin-bottom:1px}
  .agpa-home-kpi-val{font-size:13px;font-weight:600;line-height:1.2;color:var(--foreground,#0a0a0c);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-home-kpi-sub{font-size:9.5px;line-height:1.15;color:var(--muted-foreground,#71717a);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-home-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-top:4px;font-size:10px;color:var(--muted-foreground,#71717a)}
  .agpa-home-book{font-weight:500;color:var(--secondary-foreground,#3f3f46)}
  .agpa-heat-wrap{position:relative;display:flex;flex-direction:column;gap:3px}
  .agpa-heat-grid{display:grid;grid-template-columns:repeat(var(--agpa-heat-cols,42),minmax(0,1fr));grid-template-rows:repeat(7,auto);gap:2.5px;width:100%}
  .agpa-heat-cell{display:block;width:100%;aspect-ratio:1/1;border-radius:2.5px;background:var(--secondary,rgba(10,10,12,.07));transition:transform .1s}
  .agpa-home-overview .agpa-heat-grid{gap:2.5px}
  .agpa-home-overview .agpa-heat-cell{border-radius:2px}
  .agpa-heat-cell[data-future=true]{opacity:.22}
  .agpa-heat-cell[data-level="1"]{background:color-mix(in srgb,var(--primary,#2563eb) 22%,var(--secondary,rgba(10,10,12,.06)))}
  .agpa-heat-cell[data-level="2"]{background:color-mix(in srgb,var(--primary,#2563eb) 46%,var(--secondary,rgba(10,10,12,.06)))}
  .agpa-heat-cell[data-level="3"]{background:color-mix(in srgb,var(--primary,#2563eb) 72%,transparent)}
  .agpa-heat-cell[data-level="4"]{background:var(--primary,#2563eb)}
  .agpa-heat-cell:hover:not([data-future=true]){transform:scale(1.18)}
  .agpa-heat-axis{display:flex;justify-content:space-between;font-size:10.5px;color:var(--muted-foreground,#71717a)}
  .agpa-heat-tip{position:absolute;top:-26px;right:0;padding:2px 8px;border-radius:6px;background:var(--card,var(--background,#fff));border:1px solid var(--border,rgba(10,10,12,.12));font-size:11px;color:var(--foreground,#0a0a0c);box-shadow:0 4px 12px rgba(0,0,0,.08);pointer-events:none;white-space:nowrap}
  .agpa-usage-dashboard{position:absolute;inset:0;z-index:50;overflow:auto;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12.5px;line-height:1.45;font-variant-numeric:tabular-nums;-webkit-app-region:no-drag}
  .agpa-usage-dashboard button,.agpa-usage-dashboard select,.agpa-usage-dashboard a{-webkit-app-region:no-drag}
  .agpa-usage-dashboard :is(button,input,select,textarea){font-family:inherit}
  .agpa-dash-inner{max-width:960px;margin:0 auto;padding:18px 28px 40px;display:flex;flex-direction:column;gap:14px}
  .agpa-dash-topbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
  .agpa-dash-title{margin:0;font-size:18px;font-weight:600;letter-spacing:-.01em}
  .agpa-dash-top-right{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
  .agpa-dash-filters{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .agpa-dash-scope-note{font-size:11.5px;color:var(--muted-foreground,#71717a);margin-inline-start:4px}
  .agpa-dash-kpi-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  .agpa-dash-card{padding:14px 16px;border-radius:12px;border:1px solid var(--border,rgba(10,10,12,.09));background:var(--card,var(--background,#fff))}
  .agpa-dash-card-label{font-size:11.5px;color:var(--muted-foreground,#71717a);margin-bottom:4px}
  .agpa-dash-card-val{font-size:22px;font-weight:600;line-height:1.2;margin-bottom:4px}
  .agpa-dash-card-sub{font-size:11.5px;color:var(--muted-foreground,#71717a);margin-bottom:8px}
  .agpa-dot-ok{color:#16a34a;font-weight:500}.agpa-dot-err{color:#dc2626;font-weight:500}
  .agpa-dash-spark{display:block;width:100%;height:26px}
  .agpa-dash-section{display:flex;flex-direction:column;gap:10px}
  .agpa-dash-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .agpa-dash-section-title{margin:0;font-size:13px;font-weight:600}
  .agpa-health-list{display:flex;flex-direction:column;gap:7px}
  .agpa-health-row{display:grid;grid-template-columns:minmax(120px,170px) 1fr 40px;align-items:center;gap:10px}
  .agpa-health-model{font-size:12px;color:var(--secondary-foreground,#3f3f46);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-health-bars{display:grid;grid-template-columns:repeat(40,minmax(0,1fr));gap:2px}
  .agpa-health-bar{height:12px;border-radius:2px;background:var(--secondary,rgba(10,10,12,.08))}
  .agpa-health-bar[data-state=ok]{background:#22c55e}
  .agpa-health-bar[data-state=err]{background:#ef4444}
  .agpa-health-rate{text-align:right;font-size:11.5px;color:var(--muted-foreground,#71717a)}
  .agpa-status-strip{display:flex;flex-direction:column;gap:10px}
  .agpa-status-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
  .agpa-status-loading,.agpa-status-summary{font-size:11.5px;color:var(--muted-foreground,#71717a)}
  .agpa-status-tl-list{display:flex;flex-direction:column;gap:8px}
  .agpa-status-tl-row{display:grid;grid-template-columns:minmax(150px,195px) 1fr 48px;align-items:center;gap:10px}
  .agpa-status-provider-btn{display:inline-flex;align-items:center;gap:7px;min-width:0;padding:2px 4px 2px 0;border:0;background:transparent;color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12px;text-align:left;cursor:pointer;border-radius:6px;transition:color .12s,opacity .12s}
  .agpa-status-provider-btn:hover{opacity:.78}
  .agpa-status-provider-name{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-status-dot{width:7px;height:7px;border-radius:999px;flex:0 0 auto;background:#9ca3af}
  .agpa-status-provider-btn[data-state=operational] .agpa-status-dot{background:#22c55e}
  .agpa-status-provider-btn[data-state=degraded] .agpa-status-dot{background:#f59e0b}
  .agpa-status-provider-btn[data-state=outage] .agpa-status-dot{background:#ef4444}
  .agpa-status-bars{display:grid;grid-template-columns:repeat(30,minmax(0,1fr));gap:3px;align-items:center}
  .agpa-status-bar{display:block;height:16px;padding:0;border:0;border-radius:3px;background:var(--secondary,rgba(10,10,12,.09));transition:transform .12s,filter .12s}
  .agpa-status-bar[data-state=operational]{background:#22c55e}
  .agpa-status-bar[data-state=degraded]{background:#f59e0b}
  .agpa-status-bar[data-state=outage]{background:#ef4444}
  .agpa-status-bar:hover{transform:scaleY(1.16);filter:brightness(1.06)}
  .agpa-status-bar-link{cursor:pointer}
  .agpa-status-uptime{text-align:right;font-size:11.5px;color:var(--muted-foreground,#71717a);white-space:nowrap}
  .agpa-status-uptime[data-state=degraded]{color:#b45309;font-weight:500}
  .agpa-status-uptime[data-state=outage]{color:#dc2626;font-weight:500}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-status-uptime[data-state=degraded]{color:#fbbf24}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-status-uptime[data-state=outage]{color:#f87171}
  .agpa-status-axis{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px;color:var(--muted-foreground,#71717a);padding-top:2px}
  .agpa-status-legend{display:inline-flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:center}
  .agpa-status-legend-item{display:inline-flex;align-items:center;gap:4px}
  .agpa-status-legend-dot{width:7px;height:7px;border-radius:2px;display:inline-block;background:#9ca3af}
  .agpa-status-legend-dot[data-state=operational]{background:#22c55e}
  .agpa-status-legend-dot[data-state=degraded]{background:#f59e0b}
  .agpa-status-legend-dot[data-state=outage]{background:#ef4444}
  .agpa-status-alerts{display:flex;flex-direction:column;gap:4px}
  .agpa-status-alert{display:flex;align-items:baseline;gap:6px;width:100%;text-align:left;padding:5px 8px;border-radius:7px;border:1px solid color-mix(in srgb,#f59e0b 32%,transparent);background:color-mix(in srgb,#f59e0b 10%,transparent);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:11.5px;line-height:1.35;cursor:pointer}
  .agpa-status-alert[data-state=outage]{border-color:color-mix(in srgb,#ef4444 35%,transparent);background:color-mix(in srgb,#ef4444 10%,transparent)}
  .agpa-status-alert:hover{filter:brightness(.97)}
  .agpa-status-alert-tag{flex:0 0 auto;font-size:10.5px;font-weight:600;color:#b45309}
  .agpa-status-alert[data-state=outage] .agpa-status-alert-tag{color:#dc2626}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-status-alert-tag{color:#fbbf24}
  :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-status-alert[data-state=outage] .agpa-status-alert-tag{color:#f87171}
  .agpa-status-alert-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-usage-table{display:flex;flex-direction:column;gap:2px;overflow-x:auto}
  .agpa-usage-tr{display:grid;grid-template-columns:minmax(130px,1.6fr) repeat(5,minmax(68px,1fr));align-items:center;gap:8px;padding:6px 8px;border-radius:8px;font-size:12px}
  .agpa-usage-th{font-size:11px;font-weight:500;color:var(--muted-foreground,#71717a);border-bottom:1px solid var(--border,rgba(10,10,12,.08));border-radius:0;padding-bottom:7px}
  .agpa-usage-tr:not(.agpa-usage-th):hover{background:var(--secondary,rgba(10,10,12,.04))}
  .agpa-usage-model-cell{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .agpa-error-list{display:flex;flex-direction:column;gap:8px}
  .agpa-error-row{padding:10px 12px;border-radius:9px;border:1px solid var(--border,rgba(10,10,12,.08));background:var(--muted,rgba(10,10,12,.025))}
  .agpa-error-meta{display:flex;align-items:center;gap:10px;font-size:11px;color:var(--muted-foreground,#71717a);margin-bottom:4px}
  .agpa-error-meta button{margin-inline-start:auto}
  .agpa-error-msg{font-size:12px;color:var(--foreground,#0a0a0c);word-break:break-word}
  .agpa-quota-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
  .agpa-quota-grid-compact{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
  .agpa-quota-card{padding:11px 13px;border-radius:10px;border:1px solid var(--border,rgba(10,10,12,.08));background:var(--muted,rgba(10,10,12,.025));display:flex;flex-direction:column;gap:8px}
  .agpa-quota-card-title{font-size:12.5px;font-weight:600}
  .agpa-quota-item{display:flex;flex-direction:column;gap:4px}
  .agpa-quota-item-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11.5px}
  .agpa-quota-item-label{color:var(--secondary-foreground,#3f3f46)}
  .agpa-quota-item-meta{display:inline-flex;align-items:baseline;gap:6px}
  .agpa-quota-item-meta small{font-size:10.5px;color:var(--muted-foreground,#71717a)}
  .agpa-quota-item-bar{height:4px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.1));overflow:hidden}
  .agpa-quota-item-fill{display:block;height:100%;border-radius:999px}
  .agpa-banked-banner{margin-bottom:10px;padding:9px 12px;border-radius:10px;border:1px solid color-mix(in srgb,var(--primary,#2f75c3) 26%,var(--border,rgba(10,10,12,.08)));background:color-mix(in srgb,var(--primary,#2f75c3) 6%,var(--muted,rgba(10,10,12,.025)));display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .agpa-banked-banner-copy{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;font-size:12px}
  .agpa-banked-banner-copy strong{font-weight:600;color:var(--foreground,#0a0a0c)}
  .agpa-banked-banner-copy small{font-size:11px;color:var(--muted-foreground,#71717a)}
  .agpa-banked-banner-btn{border:1px solid var(--border,rgba(10,10,12,.12));background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);border-radius:7px;padding:4px 9px;font-family:inherit;font-size:11.5px;font-weight:500;cursor:pointer}
  .agpa-banked-banner-btn:hover{background:var(--secondary,rgba(10,10,12,.06))}
  .agpa-usage-empty{margin:12px 0;font-size:12px;color:var(--muted-foreground,#71717a);text-align:center}
  @media(max-width:680px){.agpa-home-kpis,.agpa-dash-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.agpa-health-row{grid-template-columns:110px 1fr 34px}.agpa-status-tl-row{grid-template-columns:124px 1fr 42px;gap:8px}.agpa-status-bars{gap:2px}}
  @media(max-height:549px){.agpa-home-overview:not([data-collapsed]){display:none!important}}
  @media(max-height:339px){.agpa-home-overview{display:none!important}}
  `;
  document.head.append(style);

  const BACK_NAV_RE =
    /^(?:go\s+back|back|navigate\s+back|后退|返回|上一页|上一頁|後退|戻る|zurück|indietro|atrás|retour)(?:\s*\(|$)/i;

  function isBackNavButton(node) {
    if (!node || node.nodeType !== 1) return false;
    const btn = node.closest?.("button,[role=button]");
    if (!btn || btn.closest?.("[data-agpa-usage-dashboard]")) return false;
    const rect = btn.getBoundingClientRect?.();
    if (!rect || rect.top > 84 || rect.height === 0) return false;
    const label = (
      btn.getAttribute("aria-label") ||
      btn.getAttribute("title") ||
      ""
    ).trim();
    const testId = btn.getAttribute("data-testid") || "";
    return BACK_NAV_RE.test(label) || /\bgo\s+back\b/i.test(label) || /back/i.test(testId);
  }

  function findBackButtonAtPoint(e) {
    if (isBackNavButton(e.target)) return e.target.closest?.("button,[role=button]") || e.target;
    if (
      typeof e.clientX === "number" &&
      typeof e.clientY === "number" &&
      e.clientY <= 84 &&
      typeof document.elementsFromPoint === "function"
    ) {
      for (const hit of document.elementsFromPoint(e.clientX, e.clientY)) {
        if (isBackNavButton(hit)) return hit.closest?.("button,[role=button]") || hit;
      }
    }
    return null;
  }

  let swallowBackClickUntil = 0;

  // Close dashboard cleanly when user clicks top-left Back, sidebar navigation, or presses Escape / Back shortcut.
  on(
    document,
    "pointerdown",
    (e) => {
      if (!dashboardOpen) return;
      if (findBackButtonAtPoint(e)) {
        swallowBackClickUntil = Date.now() + 450;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeDashboard();
      }
    },
    true,
  );
  on(
    document,
    "click",
    (e) => {
      if (Date.now() < swallowBackClickUntil && findBackButtonAtPoint(e)) {
        swallowBackClickUntil = 0;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return;
      }
      if (!dashboardOpen) return;
      if (findBackButtonAtPoint(e)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeDashboard();
        return;
      }
      const target = e.target;
      if (target?.closest?.("[data-agpa-usage-dashboard],[data-agpa-view-usage]"))
        return;
      if (
        target?.closest?.(
          "[data-testid=conversation-row-sidebar],[data-testid=new-conversation-button],[data-agpa-library-nav],[data-testid=settings-button],[data-testid*=automation],[data-testid*=plugin]",
        )
      ) {
        closeDashboard();
      }
    },
    true,
  );
  on(
    window,
    "keydown",
    (e) => {
      if (!dashboardOpen) return;
      if (
        e.key === "Escape" ||
        (e.metaKey && e.key === "[") ||
        (e.altKey && e.key === "ArrowLeft")
      ) {
        e.preventDefault();
        e.stopPropagation();
        closeDashboard();
      }
    },
    true,
  );
  on(window, "popstate", () => {
    if (dashboardOpen) closeDashboard();
  });
  on(window, "resize", () => {
    if (!stopped) {
      renderHomeCard();
      if (dashboardOpen && dashboardPanel && dashboardHost) {
        dashboardPanel.style.top = measureDashboardTopOffset(dashboardHost) + "px";
      }
    }
  });

  const observer = new MutationObserver((records) => {
    if (
      globalThis.__AGPAAffectsRegion?.(
        records,
        "[data-testid=automations-button],[data-testid=plugins-button],[data-testid=settings-button],[data-testid=agpa-library-button],[data-testid=agpa-usage-trigger],[data-agpa-usage-ui],[data-testid=autoscroll-viewport],[data-testid=conversation-view],[data-testid=composer],[contenteditable=true]",
      ) === false
    )
      return;
    for (const r of records) {
      const target =
        r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (target?.closest?.("[data-agpa-usage-ui]")) continue;
      schedule();
      break;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  const unsubscribe = i18n?.subscribe ? i18n.subscribe(() => renderAll()) : () => {};

  globalThis.__AGUsageDashboard = {
    version: VERSION,
    open: openDashboard,
    close: closeDashboard,
    toggle: toggleDashboard,
    refresh: () => {
      requestAnalytics(true);
      requestProviderStatus(true);
      refreshQuota(true);
      refreshAvailableModels(true);
    },
    getHomeEnabled: () => homeEnabled,
    setHomeEnabled: (val) => {
      homeEnabled = Boolean(val);
      try {
        localStorage.setItem(HOME_ENABLED_KEY, String(homeEnabled));
      } catch {}
      renderAll();
    },
    onAnalyticsResult(requestId, ok, data) {
      const entry = pendingRequests.get(requestId);
      if (entry) {
        pendingRequests.delete(requestId);
        entry.resolve(ok ? data : null);
      } else if (ok && data) {
        analyticsData = data;
        analyticsFetchedAt = Date.now();
        renderAll();
      }
    },
    onProviderStatusResult(requestId, ok, data) {
      const entry = pendingStatusRequests.get(requestId);
      if (entry) {
        pendingStatusRequests.delete(requestId);
        entry.resolve(ok ? data : null);
      } else if (ok && data) {
        providerStatusData = data;
        providerStatusFetchedAt = Date.now();
        renderDashboard();
      }
    },
    buildDynamicModelHealth,
    status: () => ({
      open: dashboardOpen,
      homeVisible: Boolean(homeCard?.isConnected),
      homeCollapsed,
      homeEnabled,
      sessions: analyticsData?.sessions?.length || 0,
    }),
    destroy() {
      stopped = true;
      clearTimeout(scheduled);
      scheduled = 0;
      observer.disconnect();
      unsubscribe();
      for (const fn of listeners) fn();
      listeners.length = 0;
      clearHomeCentering();
      homeCard?.remove();
      homeCard = null;
      dashboardPanel?.remove();
      dashboardPanel = null;
      style.remove();
      delete globalThis.__AGUsageDashboard;
    },
  };

  schedule();
})();
