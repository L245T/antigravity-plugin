"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  parseTranscriptContent,
  readUsageAnalytics,
} = require("../common/transcript-reader.cjs");

test("parseTranscriptContent extracts throughput series, durations, cost, and errors", () => {
  const lines = [
    JSON.stringify({
      type: "USER_INPUT",
      step_index: 0,
      created_at: "2026-12-01T10:00:00Z",
      content: "<USER_REQUEST>Build analytics</USER_REQUEST>",
    }),
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      step_index: 1,
      created_at: "2026-12-01T10:00:00Z",
      model: "gemini-4-neon-high",
      input_tokens: 10000,
      cache_read_tokens: 90000,
      output_tokens: 500,
      content: "Done step 1",
    }),
    JSON.stringify({
      type: "GENERIC",
      step_index: 2,
      created_at: "2026-12-01T10:00:10Z",
      content: "Tool output",
    }),
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      step_index: 3,
      created_at: "2026-12-01T10:00:14Z",
      model: "gemini-4-neon-high",
      input_tokens: 5000,
      cache_read_tokens: 95000,
      output_tokens: 800,
      content: "Done step 2",
    }),
    JSON.stringify({
      type: "ERROR_MESSAGE",
      step_index: 4,
      created_at: "2026-12-01T10:00:22Z",
      error: "Transient rate limit",
    }),
  ].join("\n");

  const parsed = parseTranscriptContent(lines);
  assert.equal(parsed.steps, 2);
  assert.equal(parsed.turns, 1);
  assert.equal(parsed.totalInputTokens, 15000);
  assert.equal(parsed.totalCacheReadTokens, 185000);
  assert.equal(parsed.totalOutputTokens, 1300);
  assert.equal(parsed.totalTokens, 201300);
  assert.equal(parsed.cacheHitRate, 92.5);
  assert.equal(parsed.errorCount, 1);
  assert.equal(parsed.throughputSeries.length, 2);
  assert.equal(parsed.throughputSeries[0].tokPerSec, 50);
  assert.equal(parsed.throughputSeries[1].tokPerSec, 100);
  assert.equal(parsed.avgTokPerSec, 75);
  assert.equal(parsed.peakTokPerSec, 100);
  assert.equal(parsed.latestTokPerSec, 100);
  assert.equal(parsed.modelDurationMs, 18000);
  assert.equal(parsed.toolDurationMs, 4000);
  assert.ok(parsed.estimatedCostUsd > 0);
});

test("readUsageAnalytics aggregates local sessions, daily heatmap buckets, and model health", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agpa-analytics-"));
  const convId = "11111111-2222-3333-4444-555555555555";
  const logsDir = path.join(tmp, convId, ".system_generated", "logs");
  fs.mkdirSync(logsDir, { recursive: true });
  fs.writeFileSync(
    path.join(logsDir, "transcript.jsonl"),
    [
      JSON.stringify({
        type: "USER_INPUT",
        step_index: 0,
        created_at: "2026-12-02T08:00:00Z",
        content: "<USER_REQUEST>Hello</USER_REQUEST>",
      }),
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        step_index: 1,
        created_at: "2026-12-02T08:00:00Z",
        model: "claude-sonnet-5-5",
        input_tokens: 2000,
        cache_read_tokens: 18000,
        output_tokens: 400,
        content: "World",
      }),
      JSON.stringify({
        type: "GENERIC",
        step_index: 2,
        created_at: "2026-12-02T08:00:08Z",
        content: "OK",
      }),
    ].join("\n"),
  );

  try {
    const analytics = readUsageAnalytics({
      brainDir: tmp,
      projectMap: { [convId]: "antigravity-plugin" },
    });
    assert.equal(analytics.sessions.length, 1);
    assert.deepEqual(analytics.projects, ["antigravity-plugin"]);
    assert.equal(analytics.sessions[0].totalTokens, 20400);
    assert.equal(analytics.sessions[0].topModel, "claude-sonnet-5-5");
    assert.equal(analytics.recentEvents.length, 1);
    assert.equal(analytics.modelHealth["claude-sonnet-5-5"].rate, 100);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
