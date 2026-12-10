"use strict";

const DEFAULT_TIMEOUT_MS = 6000;
const DEFAULT_TTL_MS = 180000;

const GOOGLE_CLOUD_URL = "https://status.cloud.google.com/incidents.json";
const GOOGLE_WORKSPACE_URL =
  "https://www.google.com/appsstatus/dashboard/incidents.json";
const ANTHROPIC_URL = "https://status.claude.com/api/v2/summary.json";
const OPENAI_URL = "https://status.openai.com/api/v2/summary.json";

const GOOGLE_AI_PRODUCT_RE =
  /\b(?:vertex(?:\s+ai)?(?:\s+gemini)?|gemini|generative\s+language|ai\s+platform|antigravity)\b/i;
const ANTHROPIC_COMPONENT_RE =
  /claude\s+api|claude\s+models\s+on\s+google\s+cloud|claude\.ai/i;
const OPENAI_COMPONENT_RE =
  /chat\s+completions|responses|agents|api/i;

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

function parseGoogleIncidents(incidents, sourceBaseUrl) {
  if (!Array.isArray(incidents)) return null;
  const active = [];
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
    const state = impactRaw.includes("OUTAGE")
      ? "outage"
      : "degraded";
    const uri =
      typeof inc.uri === "string" && inc.uri
        ? inc.uri.startsWith("http")
          ? inc.uri
          : `${sourceBaseUrl.replace(/\/$/, "")}/${inc.uri.replace(/^\//, "")}`
        : sourceBaseUrl;
    const entry = {
      title: firstLine(desc) || products.join(", ") || "Google AI service incident",
      impact: state,
      startedAt: typeof inc.begin === "string" ? inc.begin : "",
      endedAt: typeof inc.end === "string" ? inc.end : "",
      url: uri,
    };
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
  };
}

function parseStatuspageSummary(json, { id, name, pageUrl, componentRe }) {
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
  const now = Date.now();
  if (typeof fetchImpl !== "function") {
    return { checkedAt: now, providers: [] };
  }

  const [cloudRes, workspaceRes, claudeRes, openaiRes] = await Promise.allSettled([
    fetchJson(GOOGLE_CLOUD_URL, fetchImpl, timeoutMs),
    fetchJson(GOOGLE_WORKSPACE_URL, fetchImpl, timeoutMs),
    fetchJson(ANTHROPIC_URL, fetchImpl, timeoutMs),
    fetchJson(OPENAI_URL, fetchImpl, timeoutMs),
  ]);

  // 1. Google Gemini / Vertex AI (merges Google Cloud Vertex AI + Workspace Gemini official incident feeds)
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
    googleProvider = {
      id: "google",
      name: "Google Gemini / Vertex",
      state: "unknown",
      summary: "",
      activeIncidents: [],
      pageUrl: "https://aistudio.google.com/status",
    };
  } else {
    const activeIncidents = [
      ...(cloudParsed?.activeIncidents || []),
      ...(wsParsed?.activeIncidents || []),
    ].slice(0, 3);
    let state = "operational";
    for (const p of [cloudParsed, wsParsed]) {
      if (p && severityRank(p.state) > severityRank(state)) state = p.state;
    }
    googleProvider = {
      id: "google",
      name: "Google Gemini / Vertex",
      state,
      summary:
        activeIncidents[0]?.title || "All Systems Operational",
      activeIncidents,
      pageUrl: "https://aistudio.google.com/status",
    };
  }

  // 2. Anthropic Claude
  const anthropicProvider =
    (claudeRes.status === "fulfilled" &&
      parseStatuspageSummary(claudeRes.value, {
        id: "anthropic",
        name: "Anthropic Claude",
        pageUrl: "https://status.claude.com/",
        componentRe: ANTHROPIC_COMPONENT_RE,
      })) || {
      id: "anthropic",
      name: "Anthropic Claude",
      state: "unknown",
      summary: "",
      activeIncidents: [],
      pageUrl: "https://status.claude.com/",
    };

  // 3. OpenAI
  const openaiProvider =
    (openaiRes.status === "fulfilled" &&
      parseStatuspageSummary(openaiRes.value, {
        id: "openai",
        name: "OpenAI",
        pageUrl: "https://status.openai.com/",
        componentRe: OPENAI_COMPONENT_RE,
      })) || {
      id: "openai",
      name: "OpenAI",
      state: "unknown",
      summary: "",
      activeIncidents: [],
      pageUrl: "https://status.openai.com/",
    };

  return {
    checkedAt: now,
    providers: [googleProvider, anthropicProvider, openaiProvider],
  };
}

function createMonitor(options = {}) {
  const ttlMs = Number(options.ttlMs) > 0 ? Number(options.ttlMs) : DEFAULT_TTL_MS;
  let cached = null;
  let inFlight = null;

  return {
    async getStatus({ force = false } = {}) {
      if (!force && cached && Date.now() - cached.checkedAt < ttlMs) {
        return cached;
      }
      if (inFlight) return inFlight;
      inFlight = fetchOfficialProviderStatus(options)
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
  OPENAI_URL,
  parseGoogleIncidents,
  parseStatuspageSummary,
  fetchOfficialProviderStatus,
  createMonitor,
};
