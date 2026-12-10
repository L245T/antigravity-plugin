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

test("modelHealth uses full request/error totals instead of truncated 30-event slice", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agpa-health-"));
  const convId = "22222222-3333-4444-5555-666666666666";
  const logsDir = path.join(tmp, convId, ".system_generated", "logs");
  fs.mkdirSync(logsDir, { recursive: true });
  const lines = [];
  for (let i = 0; i < 50; i++) {
    const sec = String(i % 60).padStart(2, "0");
    lines.push(
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        step_index: i,
        created_at: `2026-12-03T10:00:${sec}Z`,
        model: "gemini-4-neon-high",
        input_tokens: 1000,
        cache_read_tokens: 9000,
        output_tokens: 200,
        content: `Step ${i}`,
      }),
    );
  }
  for (let e = 0; e < 2; e++) {
    lines.push(
      JSON.stringify({
        type: "ERROR_MESSAGE",
        step_index: 50 + e,
        created_at: `2026-12-03T10:01:0${e}Z`,
        error: "Rate limit",
      }),
    );
  }
  fs.writeFileSync(path.join(logsDir, "transcript.jsonl"), lines.join("\n"));

  try {
    const analytics = readUsageAnalytics({ brainDir: tmp });
    const h = analytics.modelHealth["gemini-4-neon-high"];
    assert.equal(h.ok, 50);
    assert.equal(h.errors, 2);
    assert.equal(h.total, 52);
    assert.equal(h.rate, 96);
    assert.equal(h.recent.length, 40);
    assert.equal(h.recent.filter((v) => v === 0).length, 2);
    assert.equal(h.recent.filter((v) => v === 1).length, 38);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("ERROR_MESSAGE on effort-suffixed requested model attributes to routed base model instead of 0% phantom row", () => {
  const { DatabaseSync } = require("node:sqlite");
  const encodeVarint = (n) => {
    const out = [];
    let v = n >>> 0;
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v);
    return Buffer.from(out);
  };
  const encodeLenField = (fieldNum, payload) =>
    Buffer.concat([
      encodeVarint((fieldNum << 3) | 2),
      encodeVarint(payload.length),
      payload,
    ]);
  const encodeGenMetadataBlob = (steps, routedModel) =>
    Buffer.concat([
      encodeLenField(2, Buffer.concat(steps.map(encodeVarint))),
      encodeLenField(1, encodeLenField(19, Buffer.from(routedModel, "utf8"))),
    ]);

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agpa-effort-err-"));
  const brainDir = path.join(tmpRoot, "brain");
  const convDir = path.join(tmpRoot, "conversations");
  const conv1 = "33333333-4444-5555-6666-777777777777";
  const conv2 = "44444444-5555-6666-7777-888888888888";
  const logs1 = path.join(brainDir, conv1, ".system_generated", "logs");
  const logs2 = path.join(brainDir, conv2, ".system_generated", "logs");
  fs.mkdirSync(logs1, { recursive: true });
  fs.mkdirSync(logs2, { recursive: true });
  fs.mkdirSync(convDir, { recursive: true });

  const db = new DatabaseSync(path.join(convDir, `${conv1}.db`));
  db.exec("CREATE TABLE gen_metadata (idx integer PRIMARY KEY, data blob)");
  db.prepare("INSERT INTO gen_metadata (idx, data) VALUES (?, ?)").run(
    1,
    encodeGenMetadataBlob([1, 2], "gemini-4-neon"),
  );
  db.close();

  // Session 1: PLANNER_RESPONSE resolves gemini-4-neon-high -> gemini-4-neon via SQLite gen_metadata, then errors
  fs.writeFileSync(
    path.join(logs1, "transcript.jsonl"),
    [
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        step_index: 1,
        created_at: "2026-12-09T10:00:00Z",
        model: "gemini-4-neon-high",
        input_tokens: 1000,
        cache_read_tokens: 9000,
        output_tokens: 200,
        content: "ok 1",
      }),
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        step_index: 2,
        created_at: "2026-12-09T10:00:05Z",
        model: "gemini-4-neon-high",
        input_tokens: 1000,
        cache_read_tokens: 9000,
        output_tokens: 200,
        content: "ok 2",
      }),
      JSON.stringify({
        type: "ERROR_MESSAGE",
        step_index: 3,
        created_at: "2026-12-09T10:00:10Z",
        model: "gemini-4-neon-high",
        error: "Transient 503",
      }),
    ].join("\n"),
  );

  // Session 2: Immediate error on gemini-4-neon-high before any PLANNER_RESPONSE in that session
  fs.writeFileSync(
    path.join(logs2, "transcript.jsonl"),
    [
      JSON.stringify({
        type: "ERROR_MESSAGE",
        step_index: 1,
        created_at: "2026-12-09T10:05:00Z",
        model: "gemini-4-neon-high",
        error: "Immediate upstream 503",
      }),
    ].join("\n"),
  );

  try {
    const analytics = readUsageAnalytics({ brainDir });
    assert.equal(analytics.modelHealth["gemini-4-neon-high"], undefined);
    const h = analytics.modelHealth["gemini-4-neon"];
    assert.ok(h, "expected errors folded into routed base model gemini-4-neon");
    assert.equal(h.ok, 2);
    assert.equal(h.errors, 2);
    assert.equal(h.total, 4);
    assert.equal(h.rate, 50);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
