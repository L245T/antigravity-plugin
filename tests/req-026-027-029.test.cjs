"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const vm = require("node:vm");

const { createPetBridge } = require("../common/pet-bridge.cjs");

test("REQ-026: usage-dashboard hides Gemini 3.5 Flash Lite, Gemini 3 Flash, and Gemini 3.1 Flash Lite from model health timeline", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "common", "usage-dashboard.js"),
    "utf8",
  );
  const fnStart = src.indexOf("function isHiddenHealthModel(");
  const fnEnd = src.indexOf("function buildMiniSparkline(", fnStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart, "health helper functions exist");

  const ctx = {
    availableModels: [
      { baseId: "claude-opus-5-5", displayName: "Claude Opus 5.5", ids: ["claude-opus-5-5"], baseIds: ["claude-opus-5-5"] },
      { baseId: "gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash Lite", ids: ["gemini-3.5-flash-lite"], baseIds: ["gemini-3.5-flash-lite"] },
      { baseId: "gemini-3-flash", displayName: "Gemini 3 Flash", ids: ["gemini-3-flash"], baseIds: ["gemini-3-flash"] },
      { baseId: "gemini-3.1-flash-lite", displayName: "Gemini 3.1 Flash Lite", ids: ["gemini-3.1-flash-lite"], baseIds: ["gemini-3.1-flash-lite"] },
      { baseId: "gemini-carbon", displayName: "Gemini Carbon", ids: ["gemini-carbon"], baseIds: ["gemini-carbon"] },
      { baseId: "gemini-neon", displayName: "Gemini Neon", ids: ["gemini-neon"], baseIds: ["gemini-neon"] },
      { baseId: "gemini-helium", displayName: "Gemini Helium", ids: ["gemini-helium-high", "gemini-helium-low"], baseIds: ["gemini-helium"] },
    ],
    formatModelName: (n) => String(n || ""),
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(fnStart, fnEnd), ctx);

  // With dynamic catalog (including gemini-4-helium -> Gemini Helium family match)
  const withCatalog = ctx.buildDynamicModelHealth([
    { name: "gemini-carbon", total: 10, ok: 9, errors: 1, recent: [] },
    { name: "gemini-4-helium", total: 496, ok: 496, errors: 0, recent: [{ t: 1, o: 1 }] },
    { name: "gemini-3-flash", total: 2, ok: 2, errors: 0, recent: [] },
  ]);
  const labelsWithCatalog = withCatalog.map((e) => e.label);
  assert.equal(labelsWithCatalog.includes("Gemini 3.5 Flash Lite"), false);
  assert.equal(labelsWithCatalog.includes("Gemini 3 Flash"), false);
  assert.equal(labelsWithCatalog.includes("Gemini 3.1 Flash Lite"), false);
  assert.deepEqual(labelsWithCatalog, [
    "Claude Opus 5.5",
    "Gemini Carbon",
    "Gemini Neon",
    "Gemini Helium",
  ]);
  const heliumBucket = withCatalog.find((e) => e.label === "Gemini Helium");
  assert.equal(heliumBucket.total, 496);
  assert.equal(heliumBucket.rate, 100);

  // Fallback without dynamic catalog
  ctx.availableModels = null;
  const withoutCatalog = ctx.buildDynamicModelHealth([
    { name: "Gemini 3.5 Flash Lite", total: 1, ok: 1, errors: 0, recent: [] },
    { name: "models/gemini-3-flash", total: 1, ok: 1, errors: 0, recent: [] },
    { name: "gemini_3.1_flash_lite", total: 1, ok: 1, errors: 0, recent: [] },
    { name: "Gemini Hydrogen", total: 5, ok: 5, errors: 0, recent: [] },
  ]);
  assert.deepEqual(
    withoutCatalog.map((e) => e.label),
    ["Gemini Hydrogen"],
  );

  // Dashboard now hides local per-model health list and renders official 30-day API status timeline
  assert.equal(src.includes("agpa-official-status-card"), true);
  assert.equal(src.includes("agpa-status-tl-list"), true);
  assert.equal(src.includes("agpa-status-bars"), true);
  assert.equal(src.includes("agpa-status-bar"), true);
  assert.equal(src.includes("formatUptimePct"), true);
  assert.equal(src.includes('el("div", { class: "agpa-health-list" })'), false);
});

test("REQ-027: plugin UI CSS does not force platform/monospace fonts and inherits host typography on inputs", () => {
  const commonDir = path.join(__dirname, "..", "common");
  const uiFiles = fs.readdirSync(commonDir).filter((f) => f.endsWith(".js"));
  const forbidden =
    /(?:ui-monospace|SFMono-Regular|Menlo|Consolas|Monaco|Google Sans|Segoe UI|Microsoft YaHei|PingFang|SimSun|font:\s*[^;]*system-ui)/i;

  for (const file of uiFiles) {
    const content = fs.readFileSync(path.join(commonDir, file), "utf8");
    const lines = content.split("\n");
    lines.forEach((line, idx) => {
      if (!/font-family|font\s*:/i.test(line)) return;
      assert.equal(
        forbidden.test(line),
        false,
        `${file}:${idx + 1} should not hardcode forced font: ${line.trim()}`,
      );
    });
  }

  const companionUi = fs.readFileSync(path.join(commonDir, "companion-ui.js"), "utf8");
  assert.match(
    companionUi,
    /\.agpa-comp-browser-address input\{[^}]*font-family:inherit/,
    "external browser token/address input must inherit host font",
  );
  const cuUi = fs.readFileSync(path.join(commonDir, "computer-use-settings.js"), "utf8");
  assert.match(
    cuUi,
    /\.agpa-cu-apps\{[^}]*font-family:inherit/,
    "computer-use apps textarea must inherit host font",
  );
  const settingsUi = fs.readFileSync(path.join(commonDir, "app-settings.js"), "utf8");
  assert.match(
    settingsUi,
    /\.agpa-shortcut-key\s*\{[^}]*font-family:inherit/,
    "shortcut input must inherit host font",
  );
});

test("REQ-029: only Prism switches angle on standalone Gemini view, and never on battery power", async () => {
  const writes = [];
  let proc = null;

  const bridge = createPetBridge({
    platform: "darwin",
    spawnImpl: () => {
      const p = new EventEmitter();
      p.exitCode = null;
      p.killed = false;
      p.pid = 7777;
      p.stdout = new EventEmitter();
      p.stdout.setEncoding = () => {};
      p.stderr = new EventEmitter();
      p.stderr.setEncoding = () => {};
      p.stdin = new EventEmitter();
      p.stdin.write = (line) => {
        writes.push(JSON.parse(line.trim()));
        return true;
      };
      p.stdin.end = () => {
        if (p.exitCode === null) {
          p.exitCode = 0;
          p.emit("exit", 0, null);
        }
      };
      p.kill = () => {
        p.killed = true;
        p.exitCode = 0;
        p.emit("exit", 0, null);
      };
      proc = p;
      return p;
    },
  });

  // 1) Non-prism pet (ferro) must never receive set_view
  await bridge.start({ binaryPath: "/fake/pet", pet: "ferro", powerMode: "ac" });
  proc.stdout.emit("data", JSON.stringify({ event: "ready", power_tier: "ac" }) + "\n");
  writes.length = 0;
  bridge.sync({ state: "thinking", geminiView: true });
  assert.equal(writes.some((w) => w.cmd === "set_view"), false);

  // 2) Prism on AC receives set_view
  bridge.setPet("prism");
  writes.length = 0;
  bridge.sync({ state: "thinking", geminiView: true });
  assert.deepEqual(
    writes.filter((w) => w.cmd === "set_view"),
    [{ cmd: "set_view", gemini: true }],
  );

  // 3) Prism on Battery must never receive set_view
  proc.stdout.emit(
    "data",
    JSON.stringify({ event: "power_changed", tier: "battery" }) + "\n",
  );
  writes.length = 0;
  bridge.sync({ state: "thinking", geminiView: false });
  assert.equal(writes.some((w) => w.cmd === "set_view"), false);
  await bridge.stop();

  // 4) Verify standalone-only probe in daemon and native guards across all 3 platforms
  const daemonSrc = fs.readFileSync(
    path.join(__dirname, "..", "common", "daemon.cjs"),
    "utf8",
  );
  assert.match(
    daemonSrc,
    /const isGeminiView = Boolean\(switchStatus\.visible && !switchStatus\.docked\);/,
  );
  for (const rel of [
    "../native/pet/pet-common/state.hpp",
    "../native/pet/pet-macos/main.swift",
    "../native/pet/pet-macos/PetView.swift",
    "../native/pet/pet-windows/main.cpp",
    "../native/pet/pet-linux/main.cpp",
  ]) {
    const nativeSrc = fs.readFileSync(path.join(__dirname, rel), "utf8");
    assert.match(
      nativeSrc,
      /(?:PowerTier::Battery|\.battery)/,
      `${rel} must check battery power tier before angle switch`,
    );
  }
});
