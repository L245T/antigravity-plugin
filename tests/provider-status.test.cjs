"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  GOOGLE_CLOUD_URL,
  GOOGLE_WORKSPACE_URL,
  ANTHROPIC_URL,
  OPENAI_URL,
  parseGoogleIncidents,
  parseStatuspageSummary,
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

test("createMonitor caches results within TTL and handles offline/partial endpoint failures", async () => {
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
              },
            ],
          };
        },
      };
    }
    if (url === OPENAI_URL) {
      return { ok: false, status: 503 };
    }
    throw new Error("unexpected url " + url);
  };

  const monitor = createMonitor({ fetch: mockFetch, ttlMs: 60000 });
  const first = await monitor.getStatus();
  assert.equal(calls, 4);
  assert.equal(first.providers.length, 3);
  assert.equal(first.providers[0].id, "google");
  assert.equal(first.providers[0].state, "operational");
  assert.equal(first.providers[1].id, "anthropic");
  assert.equal(first.providers[1].state, "degraded");
  assert.equal(first.providers[2].id, "openai");
  assert.equal(first.providers[2].state, "unknown");

  const cached = await monitor.getStatus();
  assert.equal(calls, 4);
  assert.strictEqual(cached, first);

  await monitor.getStatus({ force: true });
  assert.equal(calls, 8);

  const offline = await fetchOfficialProviderStatus({
    fetch: async () => {
      throw new Error("offline");
    },
  });
  assert.deepEqual(
    offline.providers.map((p) => p.state),
    ["unknown", "unknown", "unknown"],
  );
});
