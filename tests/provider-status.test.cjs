"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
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
} = require("../common/provider-status.cjs");

test("parseGoogleIncidents filters AI/Gemini incidents and classifies ongoing severity", () => {
  const parsed = parseGoogleIncidents(
    [
      {
        affected_products: [{ title: "Google Compute Engine" }],
        external_desc: "Unrelated VM networking issue",
        status_impact: "SERVICE_OUTAGE",
        begin: "2026-12-10T01:00:00Z",
        uri: "incidents/unrelated",
      },
      {
        affected_products: [{ title: "Vertex AI Gemini API" }],
        external_desc: "Resolved latency spike",
        status_impact: "SERVICE_DISRUPTION",
        begin: "2026-12-09T01:00:00Z",
        end: "2026-12-09T02:00:00Z",
        uri: "incidents/resolved",
      },
      {
        affected_products: [{ title: "Vertex AI Online Prediction" }],
        external_desc: "**Summary**\nElevated error rates for Gemini models",
        status_impact: "SERVICE_DISRUPTION",
        begin: "2026-12-10T04:00:00Z",
        uri: "incidents/active-gemini",
      },
    ],
    "https://status.cloud.google.com",
  );

  assert.equal(parsed.state, "degraded");
  assert.equal(parsed.activeIncidents.length, 1);
  assert.equal(
    parsed.activeIncidents[0].title,
    "Elevated error rates for Gemini models",
  );
  assert.equal(
    parsed.activeIncidents[0].url,
    "https://status.cloud.google.com/incidents/active-gemini",
  );
  assert.equal(parsed.latestResolved.title, "Resolved latency spike");
});

test("parseStatuspageSummary evaluates Anthropic and OpenAI operational, degraded, and outage states", () => {
  const ok = parseStatuspageSummary(
    {
      status: { indicator: "none", description: "All Systems Operational" },
      components: [
        { name: "Claude API", status: "operational" },
        {
          name: "Claude Models on Google Cloud (Anthropic managed)",
          status: "operational",
        },
      ],
      incidents: [],
    },
    {
      id: "anthropic",
      name: "Anthropic Claude",
      pageUrl: "https://status.claude.com/",
      componentRe: /claude\s+api|claude\s+models\s+on\s+google\s+cloud/i,
    },
  );
  assert.equal(ok.state, "operational");
  assert.equal(ok.activeIncidents.length, 0);

  const outage = parseStatuspageSummary(
    {
      status: { indicator: "major", description: "Partial System Outage" },
      components: [
        { name: "Chat Completions", status: "major_outage" },
        { name: "Files", status: "operational" },
      ],
      incidents: [
        {
          name: "Elevated API errors on Chat Completions",
          status: "investigating",
          impact: "major",
          shortlink: "https://stspg.io/openai-1",
        },
        {
          name: "Old resolved issue",
          status: "resolved",
          impact: "minor",
        },
      ],
    },
    {
      id: "openai",
      name: "OpenAI",
      pageUrl: "https://status.openai.com/",
      componentRe: /chat\s+completions|responses|api/i,
    },
  );
  assert.equal(outage.state, "outage");
  assert.equal(outage.activeIncidents.length, 1);
  assert.equal(
    outage.activeIncidents[0].title,
    "Elevated API errors on Chat Completions",
  );
  assert.equal(outage.activeIncidents[0].url, "https://stspg.io/openai-1");
});

test("parseStatuspageIncidents filters unrelated components and constructs fallback incident links", () => {
  const list = parseStatuspageIncidents(
    {
      incidents: [
        {
          id: "inc-none",
          name: "Scheduled informational notice",
          status: "resolved",
          impact: "none",
          created_at: "2026-12-10T01:00:00Z",
          resolved_at: "2026-12-10T02:00:00Z",
        },
        {
          id: "inc-unrelated",
          name: "Billing portal slow",
          status: "resolved",
          impact: "minor",
          components: [{ name: "Billing Portal" }],
          created_at: "2026-12-10T03:00:00Z",
          resolved_at: "2026-12-10T04:00:00Z",
        },
        {
          id: "inc-unrelated-title",
          name: "Delays opening and sharing files in ChatGPT",
          status: "resolved",
          impact: "minor",
          components: [],
          created_at: "2026-12-10T05:00:00Z",
          resolved_at: "2026-12-10T06:00:00Z",
        },
        {
          id: "inc-openai-api",
          name: "Elevated Chat Completions error rate",
          status: "resolved",
          impact: "major",
          components: [{ name: "Chat Completions" }],
          created_at: "2026-12-11T05:00:00Z",
          resolved_at: "2026-12-11T06:30:00Z",
        },
      ],
    },
    {
      name: "OpenAI",
      pageUrl: "https://status.openai.com/",
      componentRe: /chat\s+completions|responses|api/i,
      titleRe: /\b(?:apis?|completions?|responses|codex|models?)\b/i,
    },
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].impact, "outage");
  assert.equal(list[0].url, "https://status.openai.com/incidents/inc-openai-api");
});

test("buildDailyTimeline aggregates multi-day incidents, severity precedence, and uptime percentage", () => {
  const now = new Date(2026, 11, 22, 12, 0, 0).getTime();
  const dayStart = (daysAgo, hour = 0) =>
    new Date(2026, 11, 22 - daysAgo, hour, 0, 0).toISOString();

  const res = buildDailyTimeline(
    [
      {
        title: "Minor latency spike",
        impact: "degraded",
        startedAt: dayStart(5, 10),
        endedAt: dayStart(5, 14),
        url: "https://example.com/inc/1",
      },
      {
        title: "Major regional outage",
        impact: "outage",
        startedAt: dayStart(5, 12),
        endedAt: dayStart(4, 2),
        url: "https://example.com/inc/2",
      },
    ],
    { days: 30, now, currentState: "operational", available: true },
  );

  assert.equal(res.timeline.length, 30);
  // index 29 is today, index 24 is 5 days ago, index 25 is 4 days ago
  assert.equal(res.timeline[24].state, "outage");
  assert.equal(res.timeline[24].incidents.length, 2);
  assert.equal(res.timeline[25].state, "outage");
  assert.equal(res.timeline[29].state, "operational");
  assert.ok(res.uptimePct < 100 && res.uptimePct > 95);

  const clean = buildDailyTimeline([], {
    days: 30,
    now,
    currentState: "operational",
    available: true,
  });
  assert.equal(clean.uptimePct, 100);
  assert.ok(clean.timeline.every((d) => d.state === "operational"));

  // Inverted resolved timestamp (endedAt < startedAt) must not extend to today
  const inverted = buildDailyTimeline(
    [
      {
        title: "Backfilled incident with inverted timestamps",
        impact: "degraded",
        startedAt: dayStart(8, 14),
        endedAt: dayStart(8, 13),
        url: "https://example.com/inc/inv",
      },
    ],
    { days: 30, now, currentState: "operational", available: true },
  );
  assert.equal(inverted.timeline[21].state, "degraded");
  assert.equal(inverted.timeline[22].state, "operational");
  assert.equal(inverted.timeline[29].state, "operational");
  assert.ok(inverted.uptimePct > 99.5);

  const unavail = buildDailyTimeline([], {
    days: 30,
    now,
    currentState: "unknown",
    available: false,
  });
  assert.equal(unavail.uptimePct, null);
  assert.ok(unavail.timeline.every((d) => d.state === "unknown"));
});

test("createMonitor caches results within TTL and handles offline/partial endpoint failures", async () => {
  const fixedNow = new Date(2026, 11, 22, 12, 0, 0).getTime();
  const twoDaysAgoStart = new Date(2026, 11, 20, 8, 0, 0).toISOString();
  const twoDaysAgoEnd = new Date(2026, 11, 20, 10, 0, 0).toISOString();
  let calls = 0;
  const mockFetch = async (url) => {
    calls++;
    if (url === GOOGLE_CLOUD_URL) {
      return {
        ok: true,
        async json() {
          return [];
        },
      };
    }
    if (url === GOOGLE_WORKSPACE_URL) {
      throw new Error("network down");
    }
    if (url === ANTHROPIC_URL) {
      return {
        ok: true,
        async json() {
          return {
            status: {
              indicator: "minor",
              description: "Minor Service Outage",
            },
            components: [
              {
                name: "Claude Models on Google Cloud (Anthropic managed)",
                status: "degraded_performance",
              },
            ],
            incidents: [
              {
                name: "Elevated latency on Claude Vertex endpoints",
                status: "identified",
                impact: "minor",
                started_at: new Date(2026, 11, 22, 10, 0, 0).toISOString(),
              },
            ],
          };
        },
      };
    }
    if (url === ANTHROPIC_INCIDENTS_URL) {
      return {
        ok: true,
        async json() {
          return {
            incidents: [
              {
                id: "anth-1",
                name: "Resolved API errors",
                status: "resolved",
                impact: "minor",
                started_at: twoDaysAgoStart,
                resolved_at: twoDaysAgoEnd,
                shortlink: "https://stspg.io/anth-1",
              },
            ],
          };
        },
      };
    }
    if (url === OPENAI_URL || url === OPENAI_INCIDENTS_URL) {
      return { ok: false, status: 503 };
    }
    throw new Error("unexpected url " + url);
  };

  const monitor = createMonitor({ fetch: mockFetch, ttlMs: 60000, now: fixedNow });
  const first = await monitor.getStatus();
  assert.equal(calls, 6);
  assert.equal(first.days, TIMELINE_DAYS);
  assert.equal(first.providers.length, 3);
  assert.equal(first.providers[0].id, "google");
  assert.equal(first.providers[0].state, "operational");
  assert.equal(first.providers[0].timeline.length, TIMELINE_DAYS);
  assert.equal(first.providers[0].uptimePct, 100);
  assert.equal(first.providers[1].id, "anthropic");
  assert.equal(first.providers[1].state, "degraded");
  assert.equal(first.providers[1].timeline.length, TIMELINE_DAYS);
  assert.equal(first.providers[1].timeline[TIMELINE_DAYS - 3].state, "degraded");
  assert.equal(first.providers[1].timeline[TIMELINE_DAYS - 1].state, "degraded");
  assert.ok(first.providers[1].uptimePct < 100);
  assert.equal(first.providers[2].id, "openai");
  assert.equal(first.providers[2].state, "unknown");
  assert.equal(first.providers[2].uptimePct, null);
  assert.ok(first.providers[2].timeline.every((d) => d.state === "unknown"));

  const cached = await monitor.getStatus();
  assert.equal(calls, 6);
  assert.strictEqual(cached, first);

  await monitor.getStatus({ force: true });
  assert.equal(calls, 12);

  const offline = await fetchOfficialProviderStatus({
    fetch: async () => {
      throw new Error("offline");
    },
  });
  assert.deepEqual(
    offline.providers.map((p) => p.state),
    ["unknown", "unknown", "unknown"],
  );
  assert.deepEqual(
    offline.providers.map((p) => p.uptimePct),
    [null, null, null],
  );
});
