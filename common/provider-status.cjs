"use strict";

const DEFAULT_TIMEOUT_MS = 6000;
const DEFAULT_TTL_MS = 180000;
const TIMELINE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const GOOGLE_CLOUD_URL = "https://status.cloud.google.com/incidents.json";
const GOOGLE_WORKSPACE_URL =
  "https://www.google.com/appsstatus/dashboard/incidents.json";
const ANTHROPIC_URL = "https://status.claude.com/api/v2/summary.json";
const ANTHROPIC_INCIDENTS_URL =
  "https://status.claude.com/api/v2/incidents.json";
const OPENAI_URL = "https://status.openai.com/api/v2/summary.json";
const OPENAI_INCIDENTS_URL = "https://status.openai.com/api/v2/incidents.json";

const GOOGLE_AI_PRODUCT_RE =
  /\b(?:vertex(?:\s+ai)?(?:\s+gemini)?|gemini|generative\s+language|ai\s+platform|antigravity)\b/i;
const ANTHROPIC_COMPONENT_RE =
  /claude\s+api|claude\s+models\s+on\s+google\s+cloud/i;
const ANTHROPIC_TITLE_RE =
  /\b(?:api|models?|claude\s+(?:opus|sonnet|haiku|mythos|fable)|vertex|bedrock)\b/i;
const OPENAI_COMPONENT_RE = /chat\s+completions|responses|agents|api/i;
const OPENAI_TITLE_RE =
  /\b(?:apis?|completions?|responses|codex|models?|realtime|embeddings?|batch|assistants?|fine-?tuning)\b/i;

function firstLine(text, maxLen = 140) {
  const clean = String(text || "")
    .replace(/\*\*[^*]*\*\*/g, (m) => m.replace(/\*\*/g, ""))
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^(?:title|summary):?$/i.test(l))[0];
  if (!clean) return "";
  return clean.length > maxLen ? clean.slice(0, maxLen - 1) + "…" : clean;
}

function severityRank(state) {
  if (state === "outage") return 3;
  if (state === "degraded") return 2;
  if (state === "operational") return 1;
  return 0;
}

function formatDayKey(ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfLocalDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function buildDailyTimeline(
  incidents,
  {
    days = TIMELINE_DAYS,
    now = Date.now(),
    currentState = "operational",
    available = true,
  } = {},
) {
  const count = Math.max(1, Math.min(90, Math.floor(days || TIMELINE_DAYS)));
  const todayStart = startOfLocalDay(now);
  const windowStart = todayStart - (count - 1) * DAY_MS;
  const windowEnd = Math.max(now, todayStart + 60 * 1000);

  const buckets = [];
  for (let i = 0; i < count; i++) {
    const dayStart = windowStart + i * DAY_MS;
    buckets.push({
      date: formatDayKey(dayStart),
      dayStart,
      dayEnd: Math.min(dayStart + DAY_MS, windowEnd),
      state: available ? "operational" : "unknown",
      incidents: [],
      degradedMs: 0,
      outageMs: 0,
    });
  }

  if (!available) {
    return {
      timeline: buckets.map((b) => ({
        date: b.date,
        state: "unknown",
        incidents: [],
      })),
      uptimePct: null,
    };
  }

  const list = Array.isArray(incidents) ? incidents : [];
  for (const inc of list) {
    if (!inc || typeof inc !== "object") continue;
    const impact = inc.impact === "outage" ? "outage" : "degraded";
    const sRaw = Date.parse(inc.startedAt || "");
    if (!Number.isFinite(sRaw)) continue;
    const hasEnded = Boolean(inc.endedAt);
    const eRaw = hasEnded ? Date.parse(inc.endedAt) : now;
    let rawStart = sRaw;
    let rawEnd = windowEnd;
    if (hasEnded) {
      if (Number.isFinite(eRaw)) {
        rawStart = Math.min(sRaw, eRaw);
        rawEnd = Math.max(sRaw, eRaw);
        if (rawEnd === rawStart) rawEnd = rawStart + 60 * 1000;
      } else {
        rawEnd = sRaw + 60 * 1000;
      }
    }
    const startMs = Math.max(rawStart, windowStart);
    const endMs = Math.min(rawEnd, windowEnd);
    if (endMs <= windowStart || startMs >= windowEnd) continue;

    const summaryItem = {
      title: String(inc.title || "").slice(0, 140),
      impact,
      startedAt: inc.startedAt || "",
      endedAt: inc.endedAt || "",
      url: inc.url || "",
    };

    for (const b of buckets) {
      const ovStart = Math.max(startMs, b.dayStart);
      const ovEnd = Math.min(endMs, b.dayEnd);
      if (ovEnd <= ovStart) continue;
      if (severityRank(impact) > severityRank(b.state)) {
        b.state = impact;
      }
      const dur = ovEnd - ovStart;
      if (impact === "outage") b.outageMs = Math.min(b.dayEnd - b.dayStart, b.outageMs + dur);
      else b.degradedMs = Math.min(b.dayEnd - b.dayStart, b.degradedMs + dur);

      if (
        b.incidents.length < 3 &&
        !b.incidents.some(
          (x) =>
            (x.url && summaryItem.url && x.url === summaryItem.url) ||
            x.title === summaryItem.title,
        )
      ) {
        b.incidents.push(summaryItem);
      }
    }
  }

  const todayBucket = buckets[buckets.length - 1];
  if (todayBucket && severityRank(currentState) > severityRank(todayBucket.state)) {
    todayBucket.state = currentState;
  }

  const totalWindowMs = Math.max(1, windowEnd - windowStart);
  let weightedDownMs = 0;
  for (const b of buckets) {
    const cap = Math.max(0, b.dayEnd - b.dayStart);
    const effOutage = Math.min(cap, b.outageMs);
    const effDegraded = Math.min(Math.max(0, cap - effOutage), b.degradedMs);
    weightedDownMs += effOutage + effDegraded * 0.5;
  }
  const rawPct = Math.max(0, Math.min(100, ((totalWindowMs - weightedDownMs) / totalWindowMs) * 100));
  const uptimePct =
    rawPct >= 99.95 && weightedDownMs === 0
      ? 100
      : Math.round(rawPct * 10) / 10;

  return {
    timeline: buckets.map((b) => ({
      date: b.date,
      state: b.state,
      incidents: b.incidents,
    })),
    uptimePct,
  };
}

function parseGoogleIncidents(incidents, sourceBaseUrl) {
  if (!Array.isArray(incidents)) return null;
  const active = [];
  const history = [];
  let latestResolved = null;
  for (const inc of incidents) {
    if (!inc || typeof inc !== "object") continue;
    const products = Array.isArray(inc.affected_products)
      ? inc.affected_products.map((p) => String(p?.title || "")).filter(Boolean)
      : [];
    const desc = String(inc.external_desc || "");
    const matchesAi =
      products.some((p) => GOOGLE_AI_PRODUCT_RE.test(p)) ||
      /\b(?:gemini|vertex\s+ai|antigravity)\b/i.test(desc);
    if (!matchesAi) continue;
    const isOngoing = !inc.end;
    const impactRaw = String(inc.status_impact || inc.severity || "").toUpperCase();
    const state = impactRaw.includes("OUTAGE") ? "outage" : "degraded";
    const uri =
      typeof inc.uri === "string" && inc.uri
        ? inc.uri.startsWith("http")
          ? inc.uri
          : `${sourceBaseUrl.replace(/\/$/, "")}/${inc.uri.replace(/^\//, "")}`
        : sourceBaseUrl;
    const entry = {
      title: firstLine(desc) || products.join(", ") || "Google AI service incident",
      impact: state,
      startedAt: typeof inc.begin === "string" ? inc.begin : inc.created || "",
      endedAt: typeof inc.end === "string" ? inc.end : "",
      url: uri,
    };
    history.push(entry);
    if (isOngoing) {
      active.push(entry);
    } else if (
      !latestResolved ||
      Date.parse(entry.startedAt || 0) > Date.parse(latestResolved.startedAt || 0)
    ) {
      latestResolved = entry;
    }
  }
  let state = "operational";
  for (const item of active) {
    if (severityRank(item.impact) > severityRank(state)) state = item.impact;
  }
  return {
    state,
    activeIncidents: active.slice(0, 3),
    latestResolved,
    history,
  };
}

function parseStatuspageIncidents(
  json,
  { name = "", pageUrl = "", componentRe = null, titleRe = null } = {},
) {
  const rawList = Array.isArray(json?.incidents)
    ? json.incidents
    : Array.isArray(json)
      ? json
      : null;
  if (!rawList) return [];
  const baseUrl = String(pageUrl || "").replace(/\/$/, "");
  const out = [];
  for (const inc of rawList) {
    if (!inc || typeof inc !== "object") continue;
    const impactRaw = String(inc.impact || "").toLowerCase();
    const statusRaw = String(inc.status || "").toLowerCase();
    if (
      impactRaw === "none" &&
      (statusRaw === "resolved" || statusRaw === "postmortem" || statusRaw === "completed")
    ) {
      continue;
    }
    const comps = Array.isArray(inc.components) ? inc.components : [];
    const titleStr = String(inc.name || "");
    if (componentRe && comps.length > 0) {
      const relevant = comps.some((c) => componentRe.test(String(c?.name || "")));
      if (!relevant) continue;
    } else if (titleRe && comps.length === 0) {
      if (!titleRe.test(titleStr)) continue;
    }
    const impact =
      impactRaw === "critical" || impactRaw === "major" ? "outage" : "degraded";
    const startedAt =
      (typeof inc.started_at === "string" && inc.started_at) ||
      (typeof inc.created_at === "string" && inc.created_at) ||
      "";
    const endedAt =
      (typeof inc.resolved_at === "string" && inc.resolved_at) || "";
    const url =
      (typeof inc.shortlink === "string" && inc.shortlink) ||
      (typeof inc.id === "string" && inc.id && baseUrl
        ? `${baseUrl}/incidents/${inc.id}`
        : pageUrl);
    out.push({
      title: firstLine(inc.name) || `${name || "Service"} incident`,
      impact,
      startedAt,
      endedAt,
      url,
    });
  }
  return out;
}

function parseStatuspageSummary(json, { id, name, pageUrl, componentRe, titleRe }) {
  if (!json || typeof json !== "object") return null;
  const indicator = String(json.status?.indicator || "").toLowerCase();
  const description = String(json.status?.description || "").trim();
  const components = Array.isArray(json.components) ? json.components : [];
  const relevant = components.filter((c) => componentRe.test(String(c?.name || "")));
  const checkList = relevant.length ? relevant : components;

  let state = "operational";
  if (indicator === "critical" || indicator === "major") state = "outage";
  else if (indicator === "minor" || indicator === "maintenance") state = "degraded";

  const degradedComponents = [];
  for (const c of checkList) {
    const st = String(c?.status || "").toLowerCase();
    if (st === "major_outage") {
      state = "outage";
      degradedComponents.push(String(c.name || ""));
    } else if (
      st === "partial_outage" ||
      st === "degraded_performance" ||
      st === "under_maintenance"
    ) {
      if (severityRank("degraded") > severityRank(state)) state = "degraded";
      degradedComponents.push(String(c.name || ""));
    }
  }

  const rawIncidents = Array.isArray(json.incidents) ? json.incidents : [];
  const activeIncidents = rawIncidents
    .filter((i) => i && i.status !== "resolved" && i.status !== "postmortem")
    .slice(0, 3)
    .map((i) => ({
      title: firstLine(i.name || description) || `${name} incident`,
      impact:
        i.impact === "critical" || i.impact === "major" ? "outage" : "degraded",
      startedAt: typeof i.started_at === "string" ? i.started_at : i.created_at || "",
      url: typeof i.shortlink === "string" && i.shortlink ? i.shortlink : pageUrl,
    }));

  const summary =
    activeIncidents[0]?.title ||
    (degradedComponents.length
      ? `${degradedComponents.slice(0, 2).join(", ")}`
      : description || "All Systems Operational");

  return {
    id,
    name,
    state,
    summary,
    activeIncidents,
    pageUrl,
    history: parseStatuspageIncidents(rawIncidents, { name, pageUrl, componentRe, titleRe }),
  };
}

async function fetchJson(url, fetchImpl, timeoutMs) {
  const res = await fetchImpl(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchOfficialProviderStatus(options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const days = Number.isFinite(options.days) ? options.days : TIMELINE_DAYS;
  if (typeof fetchImpl !== "function") {
    return { checkedAt: now, days, providers: [] };
  }

  const [
    cloudRes,
    workspaceRes,
    claudeRes,
    claudeIncRes,
    openaiRes,
    openaiIncRes,
  ] = await Promise.allSettled([
    fetchJson(GOOGLE_CLOUD_URL, fetchImpl, timeoutMs),
    fetchJson(GOOGLE_WORKSPACE_URL, fetchImpl, timeoutMs),
    fetchJson(ANTHROPIC_URL, fetchImpl, timeoutMs),
    fetchJson(ANTHROPIC_INCIDENTS_URL, fetchImpl, timeoutMs),
    fetchJson(OPENAI_URL, fetchImpl, timeoutMs),
    fetchJson(OPENAI_INCIDENTS_URL, fetchImpl, timeoutMs),
  ]);

  // 1. Google Gemini / Vertex AI
  const cloudParsed =
    cloudRes.status === "fulfilled"
      ? parseGoogleIncidents(cloudRes.value, "https://status.cloud.google.com")
      : null;
  const wsParsed =
    workspaceRes.status === "fulfilled"
      ? parseGoogleIncidents(
          workspaceRes.value,
          "https://www.google.com/appsstatus/dashboard",
        )
      : null;

  let googleProvider;
  if (!cloudParsed && !wsParsed) {
    const tl = buildDailyTimeline([], { days, now, currentState: "unknown", available: false });
    googleProvider = {
      id: "google",
      name: "Google Gemini / Vertex",
      state: "unknown",
      summary: "",
      activeIncidents: [],
      pageUrl: "https://aistudio.google.com/status",
      timeline: tl.timeline,
      uptimePct: tl.uptimePct,
    };
  } else {
    const activeIncidents = [
      ...(cloudParsed?.activeIncidents || []),
      ...(wsParsed?.activeIncidents || []),
    ].slice(0, 3);
    const history = [
      ...(cloudParsed?.history || []),
      ...(wsParsed?.history || []),
    ];
    let state = "operational";
    for (const p of [cloudParsed, wsParsed]) {
      if (p && severityRank(p.state) > severityRank(state)) state = p.state;
    }
    const tl = buildDailyTimeline(history, { days, now, currentState: state, available: true });
    googleProvider = {
      id: "google",
      name: "Google Gemini / Vertex",
      state,
      summary: activeIncidents[0]?.title || "All Systems Operational",
      activeIncidents,
      pageUrl: "https://aistudio.google.com/status",
      timeline: tl.timeline,
      uptimePct: tl.uptimePct,
    };
  }

  // 2. Anthropic Claude
  const claudeBase =
    claudeRes.status === "fulfilled"
      ? parseStatuspageSummary(claudeRes.value, {
          id: "anthropic",
          name: "Anthropic Claude",
          pageUrl: "https://status.claude.com/",
          componentRe: ANTHROPIC_COMPONENT_RE,
          titleRe: ANTHROPIC_TITLE_RE,
        })
      : null;
  const claudeHistory =
    claudeIncRes.status === "fulfilled"
      ? parseStatuspageIncidents(claudeIncRes.value, {
          name: "Anthropic Claude",
          pageUrl: "https://status.claude.com/",
          componentRe: ANTHROPIC_COMPONENT_RE,
          titleRe: ANTHROPIC_TITLE_RE,
        })
      : claudeBase?.history || [];
  let anthropicProvider;
  if (!claudeBase) {
    const tl = buildDailyTimeline([], { days, now, currentState: "unknown", available: false });
    anthropicProvider = {
      id: "anthropic",
      name: "Anthropic Claude",
      state: "unknown",
      summary: "",
      activeIncidents: [],
      pageUrl: "https://status.claude.com/",
      timeline: tl.timeline,
      uptimePct: tl.uptimePct,
    };
  } else {
    const mergedHistory = [...claudeHistory, ...(claudeBase.activeIncidents || [])];
    const tl = buildDailyTimeline(mergedHistory, {
      days,
      now,
      currentState: claudeBase.state,
      available: true,
    });
    anthropicProvider = {
      id: claudeBase.id,
      name: claudeBase.name,
      state: claudeBase.state,
      summary: claudeBase.summary,
      activeIncidents: claudeBase.activeIncidents,
      pageUrl: claudeBase.pageUrl,
      timeline: tl.timeline,
      uptimePct: tl.uptimePct,
    };
  }

  // 3. OpenAI
  const openaiBase =
    openaiRes.status === "fulfilled"
      ? parseStatuspageSummary(openaiRes.value, {
          id: "openai",
          name: "OpenAI",
          pageUrl: "https://status.openai.com/",
          componentRe: OPENAI_COMPONENT_RE,
          titleRe: OPENAI_TITLE_RE,
        })
      : null;
  const openaiHistory =
    openaiIncRes.status === "fulfilled"
      ? parseStatuspageIncidents(openaiIncRes.value, {
          name: "OpenAI",
          pageUrl: "https://status.openai.com/",
          componentRe: OPENAI_COMPONENT_RE,
          titleRe: OPENAI_TITLE_RE,
        })
      : openaiBase?.history || [];
  let openaiProvider;
  if (!openaiBase) {
    const tl = buildDailyTimeline([], { days, now, currentState: "unknown", available: false });
    openaiProvider = {
      id: "openai",
      name: "OpenAI",
      state: "unknown",
      summary: "",
      activeIncidents: [],
      pageUrl: "https://status.openai.com/",
      timeline: tl.timeline,
      uptimePct: tl.uptimePct,
    };
  } else {
    const mergedHistory = [...openaiHistory, ...(openaiBase.activeIncidents || [])];
    const tl = buildDailyTimeline(mergedHistory, {
      days,
      now,
      currentState: openaiBase.state,
      available: true,
    });
    openaiProvider = {
      id: openaiBase.id,
      name: openaiBase.name,
      state: openaiBase.state,
      summary: openaiBase.summary,
      activeIncidents: openaiBase.activeIncidents,
      pageUrl: openaiBase.pageUrl,
      timeline: tl.timeline,
      uptimePct: tl.uptimePct,
    };
  }

  return {
    checkedAt: now,
    days,
    providers: [googleProvider, anthropicProvider, openaiProvider],
  };
}

function createMonitor(options = {}) {
  const ttlMs = Number(options.ttlMs) > 0 ? Number(options.ttlMs) : DEFAULT_TTL_MS;
  const resolveNow = () =>
    typeof options.now === "function"
      ? options.now()
      : Number.isFinite(options.now)
        ? options.now
        : Date.now();
  let cached = null;
  let inFlight = null;

  return {
    async getStatus({ force = false } = {}) {
      if (!force && cached && resolveNow() - cached.checkedAt < ttlMs) {
        return cached;
      }
      if (inFlight) return inFlight;
      inFlight = fetchOfficialProviderStatus({ ...options, now: resolveNow() })
        .then((res) => {
          cached = res;
          return res;
        })
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    },
    clearCache() {
      cached = null;
    },
  };
}

module.exports = {
  GOOGLE_CLOUD_URL,
  GOOGLE_WORKSPACE_URL,
  ANTHROPIC_URL,
  ANTHROPIC_INCIDENTS_URL,
  OPENAI_URL,
  OPENAI_INCIDENTS_URL,
  TIMELINE_DAYS,
  parseGoogleIncidents,
  parseStatuspageIncidents,
  parseStatuspageSummary,
  buildDailyTimeline,
  fetchOfficialProviderStatus,
  createMonitor,
};
