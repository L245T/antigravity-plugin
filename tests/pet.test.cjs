"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");

const petRelease = require("../common/pet-release.cjs");
const petBridge = require("../common/pet-bridge.cjs");
const appPrefs = require("../common/app-preferences.cjs");

test("pet-release maps all 6 architectures with pinned SHA256 hashes and rejects unsupported platforms", () => {
  const keys = [
    ["darwin", "arm64", "darwin-universal-binary.tar.gz"],
    ["darwin", "x64", "darwin-universal-binary.tar.gz"],
    ["win32", "x64", "win32-x64-binary.zip"],
    ["win32", "arm64", "win32-arm64-binary.zip"],
    ["linux", "x64", "linux-x64-binary.tar.gz"],
    ["linux", "arm64", "linux-arm64-binary.tar.gz"],
  ];
  for (const [platform, arch, expectedArchive] of keys) {
    const asset = petRelease.assetFor(platform, arch);
    assert.ok(asset, `asset exists for ${platform}-${arch}`);
    assert.equal(asset.archive, expectedArchive);
    assert.match(asset.sha256, /^[0-9a-f]{64}$/);
    assert.ok(asset.executables.length >= 1);
    assert.ok(
      asset.url.includes(`/pet-v${petRelease.VERSION}/${expectedArchive}`),
    );
  }
  assert.equal(petRelease.assetFor("freebsd", "x64"), null);
});

test("pet-release verifies downloaded archives, rejects tampered SHA256, and writes valid receipt", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-pet-rel-"));
  try {
    const payloadBytes = Buffer.from("fake-pet-archive-bytes");
    const expectedHash = crypto
      .createHash("sha256")
      .update(payloadBytes)
      .digest("hex");

    // 1. Tampered archive must be rejected before extraction
    const badFetcher = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => String(payloadBytes.length) },
      body: (async function* () {
        yield payloadBytes;
      })(),
    });
    await assert.rejects(
      () =>
        petRelease.downloadVerified(
          path.join(tmpDir, "bad.tar.gz"),
          "linux",
          "x64",
          badFetcher,
        ),
      /checksum verification failed/i,
    );

    // 2. Installed binary with valid receipt is discovered; tampered receipt is ignored
    const binFolder = path.join(
      petRelease.binRoot(tmpDir),
      `pet-${petRelease.VERSION}`,
    );
    await fs.mkdir(binFolder, { recursive: true });
    const exePath = path.join(binFolder, "antigravity-pet-linux-x64");
    await fs.writeFile(exePath, "#!/bin/sh\n", { mode: 0o755 });
    const linuxAsset = petRelease.assetFor("linux", "x64");
    await fs.writeFile(
      path.join(binFolder, "receipt.json"),
      JSON.stringify({
        version: petRelease.VERSION,
        sha256: linuxAsset.sha256,
      }),
    );
    const found = await petRelease.installedBinary(tmpDir, {
      platform: "linux",
      arch: "x64",
    });
    assert.ok(found);
    assert.equal(found.file, exePath);
    assert.equal(found.source, "installed");

    // Tamper receipt sha256 -> ignored
    await fs.writeFile(
      path.join(binFolder, "receipt.json"),
      JSON.stringify({ version: petRelease.VERSION, sha256: expectedHash }),
    );
    const tampered = await petRelease.installedBinary(tmpDir, {
      platform: "linux",
      arch: "x64",
    });
    assert.equal(tampered, null);

    // 3. AGPA_PET_BINARY env override takes top precedence
    const envBin = path.join(tmpDir, "custom-pet");
    await fs.writeFile(envBin, "#!/bin/sh\n");
    const envFound = await petRelease.findLocalBinary({
      configDir: tmpDir,
      platform: "linux",
      arch: "x64",
      env: { AGPA_PET_BINARY: envBin },
    });
    assert.equal(envFound?.file, envBin);
    assert.equal(envFound?.source, "env");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("pet-bridge derivePetState enforces priority, keeps thinking during background tasks, and clears persistent celebrate on return", () => {
  const t0 = 100000;
  // Streaming -> working
  const s1 = petBridge.derivePetState(
    {
      now: t0,
      isStreaming: true,
      subagents: 14,
      tokPerSec: 63.4,
      isDark: true,
    },
    {},
  );
  assert.equal(s1.state, "streaming");
  assert.equal(s1.subagents, 10, "clamps subagents to max 10");
  assert.equal(s1.tokPerSec, 63);
  assert.equal(s1.dark, true);

  // Active background tasks OR active subagents keep state in thinking (do NOT prematurely celebrate)
  const s2 = petBridge.derivePetState(
    {
      now: t0 + 1000,
      isStreaming: false,
      isThinking: false,
      hasActiveTasks: true,
    },
    s1.nextContext,
  );
  assert.equal(s2.state, "thinking");

  const s2b = petBridge.derivePetState(
    {
      now: t0 + 1500,
      isStreaming: false,
      isThinking: false,
      hasActiveTasks: false,
      subagents: 2,
    },
    s2.nextContext,
  );
  assert.equal(s2b.state, "thinking");
  assert.equal(s2b.subagents, 2);

  // Attention preempts everything
  const s3 = petBridge.derivePetState(
    {
      now: t0 + 2000,
      hasAttention: true,
      attentionBubble: "等你确认一下~",
      isStreaming: true,
    },
    s2.nextContext,
  );
  assert.equal(s3.state, "attention");
  assert.equal(s3.bubble, "等你确认一下~");

  // All work finishes -> enters persistent celebrate
  const s4 = petBridge.derivePetState(
    {
      now: t0 + 3000,
      isStreaming: false,
      isThinking: false,
      hasActiveTasks: false,
    },
    s3.nextContext,
  );
  assert.equal(s4.state, "celebrate");

  // Still celebrates while user has not returned
  const s5 = petBridge.derivePetState(
    { now: t0 + 6000, userReturnedToHost: false },
    s4.nextContext,
  );
  assert.equal(s5.state, "celebrate");

  // User returns to Antigravity after >=1.5s -> clears celebrate back to idle
  const s6 = petBridge.derivePetState(
    { now: t0 + 7000, userReturnedToHost: true },
    s5.nextContext,
  );
  assert.equal(s6.state, "idle");

  // After 5 minutes idle -> sleep
  const s7 = petBridge.derivePetState(
    { now: t0 + 7000 + petBridge.SLEEP_IDLE_MS },
    s6.nextContext,
  );
  assert.equal(s7.state, "sleep");

  // Error triggers persistent error state
  const s8 = petBridge.derivePetState(
    { now: t0 + 8000, hasError: true, errorBubble: "工具执行报错" },
    s7.nextContext,
  );
  assert.equal(s8.state, "error");
  assert.equal(s8.bubble, "工具执行报错");
});

test("pet-bridge speaks NDJSON over stdin/stdout, blocks context_warn, handles activate_host & fallback, and quits cleanly", async () => {
  const sentLines = [];
  const activated = [];
  const petChanges = [];
  const powerChanges = [];
  let userQuits = 0;
  const fallbacks = [];

  const mockSpawn = () => {
    const proc = new EventEmitter();
    proc.pid = 42424;
    proc.killed = false;
    proc.exitCode = null;
    proc.stdin = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stderr = new PassThrough();
    proc.stdin.on("data", (chunk) => {
      for (const line of String(chunk).split("\n")) {
        if (line.trim()) sentLines.push(JSON.parse(line));
      }
    });
    proc.kill = () => {
      proc.killed = true;
      proc.exitCode = 0;
      proc.emit("exit", 0, null);
    };
    return proc;
  };

  let spawnedProc = null;
  const bridge = petBridge.createPetBridge({
    platform: "darwin",
    spawnImpl: (...args) => {
      spawnedProc = mockSpawn(...args);
      return spawnedProc;
    },
    onActivateHost: (ev) => activated.push(ev),
    onPetChanged: (ev) => petChanges.push(ev),
    onPowerChanged: (ev) => powerChanges.push(ev),
    onUserQuit: () => {
      userQuits++;
    },
    onFallback: (ev) => fallbacks.push(ev),
  });

  await bridge.start({
    binaryPath: "/fake/antigravity-pet-macos",
    pet: "ferro",
    powerMode: "auto",
    dark: true,
  });

  assert.equal(bridge.status().running, true);
  assert.deepEqual(sentLines[0], { cmd: "set_dev_mode", enabled: false });
  assert.equal(sentLines[1].cmd, "set_pet");
  assert.equal(sentLines[1].pet, "ferro");
  // powerMode=auto must NOT send set_power so OS native power monitor stays in control
  assert.equal(
    sentLines.some((c) => c.cmd === "set_power"),
    false,
  );

  // Forbidden context commands must be silently dropped
  assert.equal(bridge.send({ cmd: "set_context", ratio: 0.9 }), false);
  assert.equal(bridge.send({ cmd: "set_state", state: "context_warn" }), false);

  // Ready & power_changed & activate_host events from stdout
  spawnedProc.stdout.write(
    JSON.stringify({
      event: "ready",
      platform: "macos",
      arch: "arm64",
      engine: "swift-metal",
      power_tier: "battery",
    }) + "\n",
  );
  spawnedProc.stdout.write(
    JSON.stringify({ event: "activate_host", reason: "attention" }) + "\n",
  );
  spawnedProc.stdout.write(
    JSON.stringify({ event: "pet_changed", pet: "mobius" }) + "\n",
  );
  spawnedProc.stdout.write(
    JSON.stringify({ event: "power_changed", tier: "ac", manual: true }) + "\n",
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(bridge.status().ready, true);
  assert.equal(bridge.status().pet, "mobius");
  assert.equal(bridge.status().powerTier, "ac");
  assert.equal(bridge.status().powerMode, "ac");
  assert.deepEqual(activated, [{ reason: "attention" }]);
  assert.deepEqual(petChanges, [{ pet: "mobius" }]);
  assert.deepEqual(powerChanges, [{ tier: "ac", manual: true }]);

  // user_quit event notifies host cleanly without recording crash
  spawnedProc.stdout.write(JSON.stringify({ event: "user_quit" }) + "\n");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(userQuits, 1);

  // Sync streaming state + subagents
  bridge.sync({
    state: "streaming",
    subagents: 4,
    tokPerSec: 84,
    dark: true,
    geminiView: false,
  });
  assert.ok(sentLines.some((c) => c.cmd === "set_subagents" && c.count === 4));
  assert.ok(
    sentLines.some((c) => c.cmd === "set_state" && c.state === "streaming"),
  );
  assert.ok(
    sentLines.some((c) => c.cmd === "set_tok_per_sec" && c.tok_per_sec === 84),
  );

  // Graceful stop sends {"cmd":"quit"} and resolves when child exits
  const stopPromise = bridge.stop();
  spawnedProc.exitCode = 0;
  spawnedProc.emit("exit", 0, null);
  await stopPromise;
  assert.equal(sentLines.at(-1).cmd, "quit");
  assert.equal(bridge.status().running, false);

  // Fallback event stops child and prevents blind restarts
  await bridge.start({ binaryPath: "/fake/antigravity-pet-macos" });
  spawnedProc.stdout.write(
    JSON.stringify({
      event: "fallback_recommended",
      reason: "no_argb_visual",
    }) + "\n",
  );
  spawnedProc.exitCode = 0;
  spawnedProc.emit("exit", 0, null);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(fallbacks, [{ reason: "no_argb_visual" }]);
  assert.equal(bridge.status().fallbackReason, "no_argb_visual");
  await assert.rejects(
    () => bridge.start({ binaryPath: "/fake/antigravity-pet-macos" }),
    /fallback/i,
  );
});

test("pet-bridge performs real child-process NDJSON spawn/ready/quit lifecycle with zero orphans", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-pet-proc-"));
  const fakePetScript = path.join(tmpDir, "fake-pet.cjs");
  await fs.writeFile(
    fakePetScript,
    `
      const readline = require("node:readline");
      console.log(JSON.stringify({ event: "ready", platform: process.platform, power_tier: "ac" }));
      const rl = readline.createInterface({ input: process.stdin });
      rl.on("line", (line) => {
        const msg = JSON.parse(line);
        if (msg.cmd === "pat") {
          console.log(JSON.stringify({ event: "pat", pet: "prism", state: "idle" }));
        } else if (msg.cmd === "quit") {
          process.exit(0);
        }
      });
    `,
  );
  const events = [];
  const bridge = petBridge.createPetBridge({
    platform: "linux",
    spawnImpl: (_bin, _args, opts) =>
      require("node:child_process").spawn(
        process.execPath,
        [fakePetScript],
        opts,
      ),
    onEvent: (ev) => events.push(ev),
  });
  try {
    await bridge.start({ binaryPath: fakePetScript, pet: "mobius" });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(bridge.status().ready, true);
    bridge.pat();
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(events.some((e) => e.event === "pat"));
    const pid = bridge.status().pid;
    await bridge.stop();
    assert.equal(bridge.status().running, false);
    // Confirm child process is truly gone (no orphan)
    assert.throws(() => process.kill(pid, 0));
  } finally {
    await bridge.stop().catch(() => {});
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("app-preferences validates desktopPet with backward-compatible defaults", () => {
  const legacy = appPrefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  });
  assert.deepEqual(legacy.desktopPet, {
    enabled: true,
    pet: "prism",
    powerMode: "auto",
  });

  const disabled = appPrefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    desktopPet: { enabled: false },
  });
  assert.deepEqual(disabled.desktopPet, {
    enabled: false,
    pet: "prism",
    powerMode: "auto",
  });

  const custom = appPrefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    desktopPet: { enabled: true, pet: "mobius", powerMode: "battery" },
  });
  assert.deepEqual(custom.desktopPet, {
    enabled: true,
    pet: "mobius",
    powerMode: "battery",
  });

  assert.throws(
    () =>
      appPrefs.validate({
        version: 2,
        taskbarIcon: "antigravity",
        startupView: "antigravity",
        desktopPet: { enabled: true, pet: "claude", powerMode: "auto" },
      }),
    /Unsupported desktop pet style/,
  );
  assert.throws(
    () =>
      appPrefs.validate({
        version: 2,
        taskbarIcon: "antigravity",
        startupView: "antigravity",
        desktopPet: { enabled: true, pet: "prism", powerMode: "turbo" },
      }),
    /Unsupported desktop pet power mode/,
  );
});

test("pet-bridge requires tok/s > 60 for high-speed streaming and only celebrates when a full conversation turn finishes", () => {
  const t0 = 500000;
  // Normal working output at 45 tok/s and 60 tok/s stays in normal working mode ("thinking")
  const n1 = petBridge.derivePetState(
    {
      now: t0,
      conversationKey: "conv-1",
      isWorking: true,
      isStreaming: false,
      tokPerSec: 45,
      completedTurnCount: 3,
      lastTurnFinished: false,
      lastTurnStamp: "#258",
    },
    {},
  );
  assert.equal(n1.state, "thinking");

  const n2 = petBridge.derivePetState(
    {
      now: t0 + 900,
      conversationKey: "conv-1",
      isWorking: true,
      isStreaming: true,
      tokPerSec: 60,
      completedTurnCount: 3,
      lastTurnFinished: false,
      lastTurnStamp: "#258",
    },
    n1.nextContext,
  );
  assert.equal(
    n2.state,
    "thinking",
    "60 tok/s must stay in normal working mode",
  );

  // >60 tok/s switches to high-speed output ("streaming")
  const hs = petBridge.derivePetState(
    {
      now: t0 + 1800,
      conversationKey: "conv-1",
      isWorking: true,
      isStreaming: true,
      tokPerSec: 61,
      completedTurnCount: 3,
      lastTurnFinished: false,
      lastTurnStamp: "#258",
    },
    n2.nextContext,
  );
  assert.equal(hs.state, "streaming");

  // Brief subtask boundary / gap without a new final turn-end bar must NOT trigger celebrate
  const gap = petBridge.derivePetState(
    {
      now: t0 + 2700,
      conversationKey: "conv-1",
      isWorking: false,
      hasActiveTasks: false,
      subagents: 0,
      completedTurnCount: 3,
      lastTurnFinished: false,
      lastTurnStamp: "#258",
    },
    hs.nextContext,
  );
  assert.equal(gap.state, "idle", "subtask gap must not prematurely celebrate");

  // Real turn-end action bar appears (#259, completedTurnCount 4, no idle-status-text) -> celebrate!
  const done = petBridge.derivePetState(
    {
      now: t0 + 3600,
      conversationKey: "conv-1",
      isWorking: false,
      hasActiveTasks: false,
      subagents: 0,
      completedTurnCount: 4,
      lastTurnFinished: true,
      lastTurnStamp: "#259",
    },
    gap.nextContext,
  );
  assert.equal(done.state, "celebrate");

  // Switching to another conversation while working must NOT falsely trigger celebrate
  const wOther = petBridge.derivePetState(
    {
      now: t0 + 5000,
      conversationKey: "conv-1",
      isWorking: true,
      tokPerSec: 80,
      completedTurnCount: 4,
      lastTurnFinished: false,
      lastTurnStamp: "#259",
    },
    done.nextContext,
  );
  assert.equal(wOther.state, "streaming");
  const switched = petBridge.derivePetState(
    {
      now: t0 + 5900,
      conversationKey: "conv-2",
      isWorking: false,
      completedTurnCount: 10,
      lastTurnFinished: true,
      lastTurnStamp: "#10",
    },
    wOther.nextContext,
  );
  assert.equal(switched.state, "idle");
});

test("createPetOrchestrator keeps single-window completion/error persistent until window focus and clears immediately on activation", () => {
  const orch = petBridge.createPetOrchestrator();
  let t = 1_000_000;

  // Working in unfocused window A
  let res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          windowLabel: "plugin",
          hostFocused: false,
          isWorking: true,
          tokPerSec: 30,
          completedTurnCount: 1,
          lastTurnFinished: false,
          lastTurnStamp: "#1",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "thinking");

  // Finishes while unfocused -> persistent celebrate
  t += 2000;
  res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          windowLabel: "plugin",
          hostFocused: false,
          isWorking: false,
          completedTurnCount: 2,
          lastTurnFinished: true,
          lastTurnStamp: "#2",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(
    res.bubble,
    undefined,
    "single window uses default concise bubble",
  );
  assert.equal(res.ownerWindowId, "win-a");

  // Still persistent even 20 minutes later while unfocused
  t += 20 * 60 * 1000;
  res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          windowLabel: "plugin",
          hostFocused: false,
          isWorking: false,
          completedTurnCount: 2,
          lastTurnFinished: true,
          lastTurnStamp: "#2",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");

  // User activates (focuses) win-a -> immediately acknowledged and switches to idle
  t += 1000;
  res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          windowLabel: "plugin",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 2,
          lastTurnFinished: true,
          lastTurnStamp: "#2",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "idle");

  // Focused completion shows brief 4s celebration then auto-clears to idle
  t += 1000;
  orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: true,
          tokPerSec: 80,
          completedTurnCount: 2,
          lastTurnFinished: false,
          lastTurnStamp: "#2",
        },
      },
    ],
    t,
  );
  t += 1000;
  res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 3,
          lastTurnFinished: true,
          lastTurnStamp: "#3",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  t += petBridge.FOCUSED_COMPLETE_MS;
  res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 3,
          lastTurnFinished: true,
          lastTurnStamp: "#3",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "idle");

  // Unfocused error stays persistent until user focuses win-a
  t += 1000;
  res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          hostFocused: false,
          isWorking: false,
          hasError: true,
          errorStamp: "c1:3:boom",
          completedTurnCount: 3,
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "error");
  t += 1000;
  res = orch.reconcile(
    [
      {
        windowId: "win-a",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: false,
          hasError: true,
          errorStamp: "c1:3:boom",
          completedTurnCount: 3,
        },
      },
    ],
    t,
  );
  assert.equal(
    res.state,
    "idle",
    "activating window acknowledges unread error",
  );
});

test("createPetOrchestrator coordinates multi-window 10s completion/error announcements, priority, subagent totals, and window removal", () => {
  const orch = petBridge.createPetOrchestrator();
  let t = 2_000_000;

  const snapAWorking = {
    conversationKey: "ca",
    windowLabel: "projA",
    hostFocused: false,
    isWorking: true,
    tokPerSec: 40,
    subagents: 6,
    completedTurnCount: 1,
    lastTurnFinished: false,
    lastTurnStamp: "#1",
  };
  const snapBWorking = {
    conversationKey: "cb",
    windowLabel: "projB",
    hostFocused: true,
    isWorking: true,
    tokPerSec: 90,
    subagents: 7,
    completedTurnCount: 1,
    lastTurnFinished: false,
    lastTurnStamp: "#1",
  };

  // Both working: P3 streaming wins (win-b at 90 tok/s) and subagents sum clamps to 10 (6+7->10)
  let res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapAWorking },
      { windowId: "win-b", snapshot: snapBWorking },
    ],
    t,
  );
  assert.equal(res.state, "streaming");
  assert.equal(res.ownerWindowId, "win-b");
  assert.equal(res.subagents, 10);

  // Window A finishes while Window B is still working -> A announces for 10s with project label
  t += 2000;
  const snapADone = {
    ...snapAWorking,
    isWorking: false,
    tokPerSec: 0,
    subagents: 0,
    completedTurnCount: 2,
    lastTurnFinished: true,
    lastTurnStamp: "#2",
  };
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapADone },
      { windowId: "win-b", snapshot: snapBWorking },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.ownerWindowId, "win-a");
  assert.equal(res.bubble, "任务已完成 · projA");

  // Still announcing at +9s
  t += 9000;
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapADone },
      { windowId: "win-b", snapshot: snapBWorking },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.ownerWindowId, "win-a");

  // At +10s, A yields back to B's streaming state!
  t += 1000;
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapADone },
      { windowId: "win-b", snapshot: snapBWorking },
    ],
    t,
  );
  assert.equal(res.state, "streaming");
  assert.equal(res.ownerWindowId, "win-b");

  // P0 attention on win-a immediately preempts B's streaming
  t += 1000;
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: { ...snapADone, hasAttention: true } },
      { windowId: "win-b", snapshot: snapBWorking },
    ],
    t,
  );
  assert.equal(res.state, "attention");
  assert.equal(res.ownerWindowId, "win-a");
  assert.equal(res.bubble, "等你确认 · projA");

  // Window A errors while Window B is still working -> 10s error announce, yields to B, then resurfaces when B becomes idle
  t += 1000;
  const snapAError = {
    ...snapADone,
    hasAttention: false,
    hasError: true,
    errorStamp: "ca:2:fail",
  };
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapAError },
      { windowId: "win-b", snapshot: snapBWorking },
    ],
    t,
  );
  assert.equal(res.state, "error");
  assert.equal(res.ownerWindowId, "win-a");
  assert.equal(res.bubble, "执行报错 · projA");

  t += petBridge.MULTI_WINDOW_ANNOUNCE_MS;
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapAError },
      { windowId: "win-b", snapshot: snapBWorking },
    ],
    t,
  );
  assert.equal(res.state, "streaming");
  assert.equal(res.ownerWindowId, "win-b");

  // B becomes idle while still focused -> pet yields to focused Window B's idle state
  t += 1000;
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapAError },
      {
        windowId: "win-b",
        snapshot: {
          ...snapBWorking,
          isWorking: false,
          tokPerSec: 0,
          subagents: 0,
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "idle");
  assert.equal(res.ownerWindowId, "win-b");

  // Once user leaves Antigravity (all windows unfocused & idle) -> unread error from A resurfaces persistently (P5)
  t += 1000;
  res = orch.reconcile(
    [
      { windowId: "win-a", snapshot: snapAError },
      {
        windowId: "win-b",
        snapshot: {
          ...snapBWorking,
          hostFocused: false,
          isWorking: false,
          tokPerSec: 0,
          subagents: 0,
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "error");
  assert.equal(res.ownerWindowId, "win-a");

  // Closing window A removes it cleanly
  t += 1000;
  res = orch.reconcile(
    [
      {
        windowId: "win-b",
        snapshot: {
          ...snapBWorking,
          isWorking: false,
          tokPerSec: 0,
          subagents: 0,
        },
      },
    ],
    t,
  );
  assert.equal(orch.windowCount(), 1);
  assert.equal(res.state, "idle");
});

test("createPetOrchestrator queues back-to-back multi-window completions for 10s each and yields to focused idle window", () => {
  const orch = petBridge.createPetOrchestrator();
  let t = 3_000_000;

  const work = (conv, label, focused = false) => ({
    conversationKey: conv,
    windowLabel: label,
    hostFocused: focused,
    isWorking: true,
    tokPerSec: 35,
    completedTurnCount: 1,
    lastTurnFinished: false,
    lastTurnStamp: "#1",
  });
  const done = (conv, label, focused = false) => ({
    conversationKey: conv,
    windowLabel: label,
    hostFocused: focused,
    isWorking: false,
    tokPerSec: 0,
    completedTurnCount: 2,
    lastTurnFinished: true,
    lastTurnStamp: "#2",
  });
  const idle = (conv, label, focused = false) => ({
    conversationKey: conv,
    windowLabel: label,
    hostFocused: focused,
    isWorking: false,
    tokPerSec: 0,
    completedTurnCount: 1,
    lastTurnFinished: true,
    lastTurnStamp: "#1",
  });

  // Three windows working
  orch.reconcile(
    [
      { windowId: "a", snapshot: work("ca", "appA") },
      { windowId: "b", snapshot: work("cb", "appB") },
      { windowId: "c", snapshot: work("cc", "appC", true) },
    ],
    t,
  );

  // Window A finishes at t+1s -> starts 10s announcement
  t += 1000;
  let res = orch.reconcile(
    [
      { windowId: "a", snapshot: done("ca", "appA") },
      { windowId: "b", snapshot: work("cb", "appB") },
      { windowId: "c", snapshot: work("cc", "appC", true) },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.ownerWindowId, "a");
  assert.equal(res.bubble, "任务已完成 · appA");

  // Window B finishes 2s later while A is still announcing -> A stays until its 10s ends
  t += 2000;
  res = orch.reconcile(
    [
      { windowId: "a", snapshot: done("ca", "appA") },
      { windowId: "b", snapshot: done("cb", "appB") },
      { windowId: "c", snapshot: work("cc", "appC", true) },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.ownerWindowId, "a");

  // At A's 10s boundary (+8s more) -> B immediately takes its own full 10s slot
  t += 8000;
  res = orch.reconcile(
    [
      { windowId: "a", snapshot: done("ca", "appA") },
      { windowId: "b", snapshot: done("cb", "appB") },
      { windowId: "c", snapshot: work("cc", "appC", true) },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.ownerWindowId, "b");
  assert.equal(res.bubble, "任务已完成 · appB");

  // After B's 10s slot ends -> switches cleanly back to working Window C
  t += petBridge.MULTI_WINDOW_ANNOUNCE_MS;
  res = orch.reconcile(
    [
      { windowId: "a", snapshot: done("ca", "appA") },
      { windowId: "b", snapshot: done("cb", "appB") },
      { windowId: "c", snapshot: work("cc", "appC", true) },
    ],
    t,
  );
  assert.equal(res.state, "thinking");
  assert.equal(res.ownerWindowId, "c");

  // Focused idle window scenario: user is focused on idle Window B while Window A finishes
  const orch2 = petBridge.createPetOrchestrator();
  let t2 = 4_000_000;
  orch2.reconcile(
    [
      { windowId: "a", snapshot: work("ca", "appA", false) },
      { windowId: "b", snapshot: idle("cb", "appB", true) },
    ],
    t2,
  );
  t2 += 1000;
  res = orch2.reconcile(
    [
      { windowId: "a", snapshot: done("ca", "appA", false) },
      { windowId: "b", snapshot: idle("cb", "appB", true) },
    ],
    t2,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.ownerWindowId, "a");

  // After 10s, since user is still focused on idle Window B, pet yields to Window B's idle state
  t2 += petBridge.MULTI_WINDOW_ANNOUNCE_MS;
  res = orch2.reconcile(
    [
      { windowId: "a", snapshot: done("ca", "appA", false) },
      { windowId: "b", snapshot: idle("cb", "appB", true) },
    ],
    t2,
  );
  assert.equal(res.state, "idle");
  assert.equal(res.ownerWindowId, "b");

  // Once user leaves Antigravity (all windows unfocused), unread A completion resurfaces persistently
  t2 += 1000;
  res = orch2.reconcile(
    [
      { windowId: "a", snapshot: done("ca", "appA", false) },
      { windowId: "b", snapshot: idle("cb", "appB", false) },
    ],
    t2,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.ownerWindowId, "a");
});

test("createPetOrchestrator applies streaming hysteresis and forces Paws view on celebrate/waiting states", () => {
  const orch = petBridge.createPetOrchestrator();
  let t = 5_000_000;

  // Enter high-speed streaming at >60 tok/s while in Gemini view
  let res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: true,
          isStreaming: true,
          isGeminiView: true,
          tokPerSec: 68,
          completedTurnCount: 1,
          lastTurnFinished: false,
          lastTurnStamp: "#1",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "streaming");
  assert.equal(res.geminiView, true);

  // Brief dip to 52 tok/s stays in streaming (hysteresis prevents flickering back to thinking)
  t += 600;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: true,
          isStreaming: true,
          isGeminiView: true,
          tokPerSec: 52,
          completedTurnCount: 1,
          lastTurnFinished: false,
          lastTurnStamp: "#1",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "streaming");

  // Drop below exit threshold (<45 tok/s) smoothly returns to normal thinking
  t += 600;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: true,
          isStreaming: true,
          isGeminiView: true,
          tokPerSec: 40,
          completedTurnCount: 1,
          lastTurnFinished: false,
          lastTurnStamp: "#1",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "thinking");

  // Standalone Gemini view stays reported through attention/celebrate/idle (REQ-029: Prism flips whenever standalone Gemini is active on AC)
  t += 600;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          hostFocused: false,
          hasAttention: true,
          isGeminiView: true,
          completedTurnCount: 1,
          lastTurnFinished: false,
          lastTurnStamp: "#1",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "attention");
  assert.equal(res.geminiView, true);

  t += 600;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          hostFocused: false,
          isWorking: false,
          isGeminiView: true,
          completedTurnCount: 2,
          lastTurnFinished: true,
          lastTurnStamp: "#2",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
  assert.equal(res.geminiView, true);

  // Returning to Antigravity view reports geminiView: false
  t += 600;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          hostFocused: true,
          isWorking: false,
          isGeminiView: false,
          completedTurnCount: 2,
          lastTurnFinished: true,
          lastTurnStamp: "#2",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "idle");
  assert.equal(res.geminiView, false);
});

test("createPetOrchestrator stays idle when navigating to new chat or switching to historical/errored conversations, and celebrates first turn of new chat", () => {
  const orch = petBridge.createPetOrchestrator();
  let t = 6_000_000;

  // Start in an existing finished conversation A
  let res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "conv-A",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 5,
          lastTurnFinished: true,
          lastTurnStamp: "#5",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "idle");

  // Switch to historical conversation B that has a pre-existing error card & async-loading turns (0 -> 8)
  t += 900;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "conv-B",
          hostFocused: true,
          isWorking: false,
          hasError: true,
          errorStamp: "conv-B:0:old-err",
          completedTurnCount: 0,
          lastTurnFinished: false,
          lastTurnStamp: "",
        },
      },
    ],
    t,
  );
  assert.equal(
    res.state,
    "idle",
    "pre-existing historical error on switched conversation must not alert",
  );

  // 800ms later historical DOM finishes hydrating (turns 0 -> 8, error card visible) -> still idle!
  t += 800;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "conv-B",
          hostFocused: true,
          isWorking: false,
          hasError: true,
          errorStamp: "conv-B:8:old-err",
          completedTurnCount: 8,
          lastTurnFinished: true,
          lastTurnStamp: "#8",
        },
      },
    ],
    t,
  );
  assert.equal(
    res.state,
    "idle",
    "hydrating historical turns/error on switched conversation must stay idle",
  );

  // Navigate to New Conversation (__new__) -> stays idle
  t += 900;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "__new__",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 0,
          lastTurnFinished: false,
          lastTurnStamp: "",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "idle");

  // From __new__, clicking another old finished conversation C stays idle (not treated as promotedFromNew)
  t += 900;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "conv-C",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 3,
          lastTurnFinished: true,
          lastTurnStamp: "#3",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "idle");

  // Go back to __new__, send first message -> URL promotes __new__ -> conv-NEW while working -> finishes -> celebrates!
  t += 900;
  orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "__new__",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 0,
          lastTurnFinished: false,
          lastTurnStamp: "",
        },
      },
    ],
    t,
  );
  t += 900;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "conv-NEW",
          hostFocused: false,
          isWorking: true,
          tokPerSec: 85,
          completedTurnCount: 0,
          lastTurnFinished: false,
          lastTurnStamp: "",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "streaming");
  t += 2000;
  res = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "conv-NEW",
          hostFocused: false,
          isWorking: false,
          completedTurnCount: 1,
          lastTurnFinished: true,
          lastTurnStamp: "#1",
        },
      },
    ],
    t,
  );
  assert.equal(res.state, "celebrate");
});

test("native pet sources contain no dev-mode simulation context menus", async () => {
  const files = [
    path.join(__dirname, "../native/pet/pet-macos/PetView.swift"),
    path.join(__dirname, "../native/pet/pet-windows/main.cpp"),
    path.join(__dirname, "../native/pet/pet-linux/main.cpp"),
  ];
  for (const file of files) {
    const src = await fs.readFile(file, "utf8");
    assert.ok(
      !src.includes("切换模拟状态"),
      `${path.basename(file)} must not contain dev state submenu`,
    );
    assert.ok(
      !src.includes("活跃子代理伴星"),
      `${path.basename(file)} must not contain dev subagent submenu`,
    );
    assert.ok(
      !src.includes("切换深色气泡"),
      `${path.basename(file)} must not contain dev dark toggle`,
    );
  }
});

test("pet-bridge buffers sync before ready and flushes active mid-turn state on ready (hot-reload regression)", async () => {
  const sentLines = [];
  let spawnedProc = null;
  const mockSpawn = () => {
    const proc = new EventEmitter();
    proc.pid = 43434;
    proc.killed = false;
    proc.exitCode = null;
    proc.stdin = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stderr = new PassThrough();
    proc.stdin.on("data", (chunk) => {
      for (const line of String(chunk).split("\n")) {
        if (line.trim()) sentLines.push(JSON.parse(line));
      }
    });
    proc.kill = () => {
      proc.killed = true;
      proc.exitCode = 0;
      proc.emit("exit", 0, null);
    };
    return proc;
  };

  const bridge = petBridge.createPetBridge({
    platform: "darwin",
    spawnImpl: () => {
      spawnedProc = mockSpawn();
      return spawnedProc;
    },
  });

  await bridge.start({
    binaryPath: "/fake/antigravity-pet-macos",
    pet: "prism",
    powerMode: "auto",
  });
  sentLines.length = 0;

  // Simulate immediate pollOnce() right after hot reload while conversation is mid-turn, before native pet emits ready
  const early1 = bridge.sync({
    state: "thinking",
    subagents: 1,
    tokPerSec: 0,
    dark: true,
    geminiView: false,
  });
  const early2 = bridge.sync({
    state: "streaming",
    subagents: 3,
    tokPerSec: 96,
    dark: true,
    geminiView: false,
  });
  assert.equal(early1, false);
  assert.equal(early2, false);
  assert.equal(
    sentLines.length,
    0,
    "must not send state commands prematurely or poison lastSent before ready",
  );

  // Native pet finishes startup and emits ready -> buffered active state must flush right after set_pet
  spawnedProc.stdout.write(
    JSON.stringify({
      event: "ready",
      platform: "macos",
      arch: "arm64",
      engine: "swift-metal",
      power_tier: "ac",
    }) + "\n",
  );
  await new Promise((r) => setTimeout(r, 15));

  const petIdx = sentLines.findIndex(
    (c) => c.cmd === "set_pet" && c.pet === "prism",
  );
  const subIdx = sentLines.findIndex(
    (c) => c.cmd === "set_subagents" && c.count === 3,
  );
  const stateIdx = sentLines.findIndex(
    (c) => c.cmd === "set_state" && c.state === "streaming",
  );
  const tokIdx = sentLines.findIndex(
    (c) => c.cmd === "set_tok_per_sec" && c.tok_per_sec === 96,
  );
  assert.ok(petIdx >= 0, "set_pet sent on ready");
  assert.ok(subIdx > petIdx, "set_subagents flushed after set_pet on ready");
  assert.ok(stateIdx > petIdx, "set_state(streaming) flushed after set_pet");
  assert.ok(tokIdx > stateIdx, "set_tok_per_sec flushed after set_state");
  assert.equal(bridge.status().state, "streaming");
  assert.equal(bridge.status().subagents, 3);

  const stopPromise = bridge.stop();
  spawnedProc.exitCode = 0;
  spawnedProc.emit("exit", 0, null);
  await stopPromise;
});

test("pet-bridge localizes multi-window bubbles and syncs set_locale over IPC", async () => {
  const orch = petBridge.createPetOrchestrator();
  let t = 5000;
  orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          windowLabel: "Alpha",
          hostFocused: false,
          isWorking: true,
          completedTurnCount: 1,
        },
      },
      {
        windowId: "w2",
        snapshot: {
          conversationKey: "c2",
          windowLabel: "Beta",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 1,
        },
      },
    ],
    t,
    { locale: "en" },
  );
  t += 1500;
  const enRes = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          windowLabel: "Alpha",
          hostFocused: false,
          isWorking: false,
          completedTurnCount: 2,
          lastTurnFinished: true,
          lastTurnStamp: "#2",
        },
      },
      {
        windowId: "w2",
        snapshot: {
          conversationKey: "c2",
          windowLabel: "Beta",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 1,
        },
      },
    ],
    t,
    { locale: "en" },
  );
  assert.equal(enRes.state, "celebrate");
  assert.equal(enRes.bubble, "Task complete · Alpha");

  const twRes = orch.reconcile(
    [
      {
        windowId: "w1",
        snapshot: {
          conversationKey: "c1",
          windowLabel: "Alpha",
          hostFocused: false,
          isWorking: false,
          completedTurnCount: 2,
          lastTurnFinished: true,
          lastTurnStamp: "#2",
        },
      },
      {
        windowId: "w2",
        snapshot: {
          conversationKey: "c2",
          windowLabel: "Beta",
          hostFocused: true,
          isWorking: false,
          completedTurnCount: 1,
        },
      },
    ],
    t + 500,
    { locale: "zh-TW" },
  );
  assert.equal(twRes.bubble, "任務已完成 · Alpha");

  const sentLines = [];
  let spawnedArgs = [];
  let spawnedProc = null;
  const bridge = petBridge.createPetBridge({
    platform: "darwin",
    spawnImpl: (_bin, args) => {
      spawnedArgs = args;
      const proc = new EventEmitter();
      proc.pid = 44444;
      proc.killed = false;
      proc.exitCode = null;
      proc.stdin = new PassThrough();
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.stdin.on("data", (chunk) => {
        for (const line of String(chunk).split("\n")) {
          if (line.trim()) sentLines.push(JSON.parse(line));
        }
      });
      proc.kill = () => {
        proc.killed = true;
        proc.exitCode = 0;
        proc.emit("exit", 0, null);
      };
      spawnedProc = proc;
      return proc;
    },
  });
  await bridge.start({
    binaryPath: "/fake/antigravity-pet-macos",
    pet: "prism",
    locale: "en",
  });
  assert.ok(spawnedArgs.includes("--locale") && spawnedArgs.includes("en"));
  const localeIdx = sentLines.findIndex(
    (c) => c.cmd === "set_locale" && c.locale === "en",
  );
  const petIdx = sentLines.findIndex((c) => c.cmd === "set_pet");
  assert.ok(localeIdx !== -1 && (petIdx === -1 || localeIdx < petIdx));
  bridge.setLocale("zh-TW");
  assert.ok(
    sentLines.some((c) => c.cmd === "set_locale" && c.locale === "zh-TW"),
  );
  const stopPromise = bridge.stop();
  spawnedProc.exitCode = 0;
  spawnedProc.emit("exit", 0, null);
  await stopPromise;
});

test("native pet binaries exit cleanly on host stdin EOF and daemon gates pet on host online state", async () => {
  const macMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-macos/main.swift"),
    "utf8",
  );
  const winMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-windows/main.cpp"),
    "utf8",
  );
  const linuxMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-linux/main.cpp"),
    "utf8",
  );
  const daemonSrc = await fs.readFile(
    path.resolve(__dirname, "../common/daemon.cjs"),
    "utf8",
  );
  assert.match(macMain, /isatty\(STDIN_FILENO\)\s*==\s*0/);
  assert.match(macMain, /if stdinIsPipe[\s\S]*NSApp\.terminate\(nil\)/);
  assert.match(winMain, /FILE_TYPE_PIPE/);
  assert.match(winMain, /if \(stdin_is_pipe\)[\s\S]*WM_CLOSE/);
  assert.match(linuxMain, /isatty\(STDIN_FILENO\)\s*==\s*0/);
  assert.match(linuxMain, /POLLHUP \| POLLERR/);
  assert.match(daemonSrc, /setHostOnline\(false,\s*\{\s*immediate:\s*true\s*\}\)/);
  assert.match(daemonSrc, /pluginControl\.enabled && pref\.enabled && hostOnline/);
  // Fullscreen avoidance across macOS, Windows, and Linux
  assert.match(macMain, /panel\.collectionBehavior\s*=\s*\[\.canJoinAllSpaces,\s*\.ignoresCycle\]/);
  assert.match(macMain, /installFullscreenAvoidance/);
  assert.match(winMain, /detect_win_fullscreen_on_pet_monitor/);
  assert.match(linuxMain, /_NET_WM_STATE_FULLSCREEN/);
  // Window position & size persistence across macOS, Windows, and Linux
  assert.match(macMain, /pet-window\.json/);
  assert.match(macMain, /loadSavedWindowState/);
  assert.match(macMain, /saveWindowStateNow/);
  assert.match(winMain, /pet-window\.json/);
  assert.match(winMain, /WM_EXITSIZEMOVE/);
  assert.match(linuxMain, /pet-window\.json/);
  assert.match(linuxMain, /save_window_state/);
});

test("macOS glazed-gummy pets support standalone gemini style, keep prism default, and double-click jumps to stateful host session", async () => {
  const appPrefs = require("../common/app-preferences.cjs");
  const validDefault = appPrefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  });
  assert.equal(validDefault.desktopPet.pet, "prism");

  const validGemini = appPrefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    desktopPet: { enabled: true, pet: "gemini", powerMode: "auto" },
  });
  assert.equal(validGemini.desktopPet.pet, "gemini");
  assert.ok(petBridge.PET_STYLES.includes("gemini"));

  const petViewSrc = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-macos/PetView.swift"),
    "utf8",
  );
  const shadersSrc = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-macos/Shaders.swift"),
    "utf8",
  );
  const daemonSrc = await fs.readFile(
    path.resolve(__dirname, "../common/daemon.cjs"),
    "utf8",
  );

  // Double-click no longer flips prism angle preset; it activates host to jump to stateful session
  assert.doesNotMatch(petViewSrc, /if isDouble && state\.pet == \.prism/);
  assert.match(petViewSrc, /if isDouble[\s\S]*?"activate_host"[\s\S]*?"double_click"/);
  // Right-click drag rotation and context menu stay intact
  assert.match(petViewSrc, /override func rightMouseDragged/);
  assert.match(petViewSrc, /func flipPrismAngle/);
  // Glazed-gummy shader pipeline and standalone Gemini spark shader exist
  assert.match(shadersSrc, /glazed_gummy_shade/);
  assert.match(shadersSrc, /vertex PetOut vs_gemini/);
  assert.match(shadersSrc, /fragment float4 fs_gemini/);
  assert.match(shadersSrc, /inline float gemini_2d_radius/);
  assert.match(daemonSrc, /PET_JUMP_STATEFUL_SESSION_EXPR/);

  // Standalone Gemini spark spins clockwise in both 3D & 2D (slow <60 tok/s, fast >60 tok/s)
  const stateSrc = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-macos/State.swift"),
    "utf8",
  );
  assert.match(stateSrc, /var geminiCwAngle: Float/);
  assert.match(stateSrc, /tokPerSec > 60\.0/);
  assert.match(stateSrc, /return "反重力拱"/);
  assert.match(stateSrc, /return "双子星芒"/);
  assert.match(stateSrc, /if !\(wasWork && isWork && !hasExplicitBubble\)/);
  assert.match(petViewSrc, /-state\.geminiCwAngle/);
  assert.match(petViewSrc, /q3:\s*SIMD4\(state\.geminiCwAngle/);
});

test("desktop pet defaults enabled, prompts via modal when not installed, and stays aligned across Win/Linux native sources", async () => {
  const def = appPrefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  });
  assert.equal(def.desktopPet.enabled, true);

  const disabled = appPrefs.validate({
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    desktopPet: { enabled: false, pet: "gemini", powerMode: "auto" },
  });
  assert.equal(disabled.desktopPet.enabled, false);

  const daemonSrc = await fs.readFile(
    path.resolve(__dirname, "../common/daemon.cjs"),
    "utf8",
  );
  const settingsSrc = await fs.readFile(
    path.resolve(__dirname, "../common/app-settings.js"),
    "utf8",
  );
  const locales = JSON.parse(
    await fs.readFile(path.resolve(__dirname, "../common/locales.json"), "utf8"),
  );
  assert.match(daemonSrc, /needsInstall:\s*Boolean\(asset && !found\)/);
  assert.match(settingsSrc, /function syncPetInstallModal\(/);
  assert.match(settingsSrc, /data-agpa-pet-install-modal/);
  assert.match(settingsSrc, /action === "setDesktopPetEnabled" && value === true[\s\S]*?petInstallDismissed = false/);
  for (const lang of ["en", "zh", "zh-TW"]) {
    assert.ok(locales[lang].strings["Desktop Pet isn't installed yet"]);
    assert.ok(locales[lang].strings["Install & launch"]);
    assert.ok(locales[lang].strings["Turn off Desktop Pet"]);
  }

  const winMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-windows/main.cpp"),
    "utf8",
  );
  const linMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-linux/main.cpp"),
    "utf8",
  );
  assert.match(winMain, /PetId::Gemini/);
  assert.match(winMain, /plan\.show_orb_only/);
  assert.match(linMain, /PetId::Gemini/);
  assert.match(linMain, /plan\.show_orb_only/);
});

test("desktop pet resists focus-stealing single-key quits, avoids Metal fatalError, and auto-restarts on unexpected exit", async () => {
  const macMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-macos/main.swift"),
    "utf8",
  );
  const macView = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-macos/PetView.swift"),
    "utf8",
  );
  const winMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-windows/main.cpp"),
    "utf8",
  );
  const linMain = await fs.readFile(
    path.resolve(__dirname, "../native/pet/pet-linux/main.cpp"),
    "utf8",
  );
  const daemonSrc = await fs.readFile(
    path.resolve(__dirname, "../common/daemon.cjs"),
    "utf8",
  );

  // Never steal keyboard focus or quit on single Esc/Q presses
  assert.match(macMain, /override var canBecomeKey:\s*Bool\s*\{\s*false\s*\}/);
  assert.match(macView, /override var acceptsFirstResponder:\s*Bool\s*\{\s*false\s*\}/);
  assert.doesNotMatch(macView, /case 53:\s*\/\/\s*Esc/);
  assert.doesNotMatch(macView, /case "q", "Q":/);
  assert.match(winMain, /WS_EX_NOACTIVATE/);
  assert.match(winMain, /case WM_MOUSEACTIVATE:\s*return MA_NOACTIVATE;/);
  assert.doesNotMatch(winMain, /case VK_ESCAPE:\s*case 'Q':/);
  assert.doesNotMatch(linMain, /ks == XK_Escape \|\| ks == XK_q/);

  // No fatalError / try! on Metal shader compile or pipeline creation
  assert.doesNotMatch(macView, /fatalError\("Metal shader compile failed/);
  assert.doesNotMatch(macView, /try!\s*dev\.makeRenderPipelineState/);
  assert.match(macView, /PRECOMPILED_METALLIB_BYTES/);
  assert.match(macView, /compileMetalLibrary/);
  assert.match(macMain, /autoreleasepool/);

  // daemon schedules backoff restart and logs unexpected exit + user_quit
  assert.match(daemonSrc, /pet\.exited_unexpectedly/);
  assert.match(daemonSrc, /pet\.restart_scheduled/);
  assert.match(daemonSrc, /pet\.restart_circuit_open/);
  assert.match(daemonSrc, /pet\.user_quit/);

  // pet-bridge passes stderr, crashCount, and maxCrashes on unexpected exit
  let spawnedProc = null;
  const exits = [];
  const bridge = petBridge.createPetBridge({
    platform: "darwin",
    spawnImpl: () => {
      const proc = new EventEmitter();
      proc.pid = 42425;
      proc.killed = false;
      proc.exitCode = null;
      proc.stdin = new PassThrough();
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.kill = () => {
        proc.killed = true;
      };
      spawnedProc = proc;
      return proc;
    },
    onExit: (info) => exits.push(info),
  });
  await bridge.start({ binaryPath: "/fake/antigravity-pet-macos" });
  spawnedProc.stderr.write("Metal shader compile retry failed\n");
  spawnedProc.exitCode = 2;
  spawnedProc.emit("exit", 2, null);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(exits.length, 1);
  assert.equal(exits[0].expected, false);
  assert.equal(exits[0].code, 2);
  assert.equal(exits[0].crashCount, 1);
  assert.equal(exits[0].maxCrashes, 3);
  assert.match(exits[0].stderr, /Metal shader compile retry failed/);
});

test("REQ-009: 2D pixel shaders across macOS/Windows/Linux distinguish thinking and streaming states for prism, ferro, and mobius", async () => {
  const macShader = await fs.readFile(
    path.join(__dirname, "../native/pet/pet-macos/Shaders.swift"),
    "utf8",
  );
  const winShader = await fs.readFile(
    path.join(__dirname, "../native/pet/pet-windows/shaders_hlsl.hpp"),
    "utf8",
  );
  const linShader = await fs.readFile(
    path.join(__dirname, "../native/pet/pet-linux/shaders_gles.hpp"),
    "utf8",
  );

  for (const [label, src] of [
    ["macOS Metal", macShader],
    ["Windows HLSL", winShader],
    ["Linux GLES", linShader],
  ]) {
    // Unified crisp 36-cell pixel grid & glazed candy outline matching Gemini Spark across all 4 pets
    assert.match(src, /1\.62 \/ 36\.0/, `${label} should use unified 36-cell 2D pixel grid`);
    assert.doesNotMatch(src, /1\.62 \/ 24\.0/, `${label} must not keep coarse 24-cell pixel grid`);
    // Prism (pet 0): scaled to match Gemini Spark, clean body sway in thinking, vertical boost in streaming, no inner orb
    assert.match(src, /sin\(qt \* 2\.6\) \* 0\.16/, `${label} prism thinking sway missing`);
    assert.doesNotMatch(src, /-0\.24 \+ 0\.045 \* sin\(qt \* 4\.2\)/, `${label} prism inner orb should be removed`);
    assert.match(src, /sin\(qt \* 13\.0\) \* 0\.07/, `${label} prism streaming thrust missing`);
    // Ferro (pet 1): scaled orb with 4-lobe pulse in thinking, 6-spike turbo burst in streaming, no outer bubbles or center blob
    assert.match(src, /ang \* 4\.0 \+ qt \* 3\.6/, `${label} ferro thinking 4-lobe pulse missing`);
    assert.match(src, /ang \* 6\.0 - qt \* 11\.5/, `${label} ferro streaming 6-spike burst missing`);
    assert.doesNotMatch(src, /7\.5, 7\.5 \+ /, `${label} ferro outer thinking bubble should be removed`);
    // Mobius (pet 2): petite center core, pendulum thinking rotation + dual scanners, 3.65x turbo rotation + triple pulses
    assert.match(src, /0\.086 \+ 0\.012 \* sin\(qt \* 4\.8\)/, `${label} mobius petite core missing`);
    assert.match(src, /sin\(qt \* 1\.6\) \* 0\.95 \+ qt \* 0\.25/, `${label} mobius thinking pendulum rotation missing`);
    assert.match(src, /qt \* 3\.65/, `${label} mobius streaming turbo rotation missing`);
    assert.match(src, /ang \* 3\.0 - qt \* 2\.2/, `${label} mobius streaming triple pulse missing`);
  }
});

test("pet-release win32 extraction uses tar.exe first, falls back to PowerShell env vars (no broken $args[0]), and daemon captures install errors", async () => {
  const tarCalls = [];
  await petRelease.defaultExtract(
    "C:\\Users\\Alice Smith\\pet-release.zip",
    "C:\\Users\\Alice Smith\\payload",
    "win32",
    async (exe, args, opts) => {
      tarCalls.push({ exe, args, opts });
    },
  );
  assert.equal(tarCalls.length, 1);
  assert.match(tarCalls[0].exe, /tar\.exe$/i);
  assert.deepEqual(tarCalls[0].args, [
    "-xf",
    "C:\\Users\\Alice Smith\\pet-release.zip",
    "-C",
    "C:\\Users\\Alice Smith\\payload",
  ]);

  const fallbackCalls = [];
  await petRelease.defaultExtract(
    "C:\\Users\\Alice's PC\\pet-release.zip",
    "C:\\Users\\Alice's PC\\payload",
    "win32",
    async (exe, args, opts) => {
      fallbackCalls.push({ exe, args, opts });
      if (/tar\.exe$/i.test(exe)) throw Error("tar unavailable");
    },
  );
  assert.equal(fallbackCalls.length, 2);
  assert.match(fallbackCalls[1].exe, /powershell\.exe$/i);
  assert.ok(
    fallbackCalls[1].args.includes(
      "Expand-Archive -LiteralPath $env:AGPA_ZIP_SRC -DestinationPath $env:AGPA_ZIP_DST -Force",
    ),
  );
  assert.ok(!fallbackCalls[1].args.some((a) => String(a).includes("$args[0]")));
  assert.equal(
    fallbackCalls[1].opts.env.AGPA_ZIP_SRC,
    "C:\\Users\\Alice's PC\\pet-release.zip",
  );
  assert.equal(
    fallbackCalls[1].opts.env.AGPA_ZIP_DST,
    "C:\\Users\\Alice's PC\\payload",
  );

  const daemonSrc = await fs.readFile(
    path.resolve(__dirname, "../common/daemon.cjs"),
    "utf8",
  );
  assert.match(daemonSrc, /pet\.install_failed/);
});

test("pet-release supports per-platform version overrides, detects previous installations, and prunes obsolete versions on upgrade", async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-pet-upgrade-"));
  t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

  const newArchiveBytes = Buffer.from("linux-arm64-pet-2.0.1-archive");
  const newHash = crypto
    .createHash("sha256")
    .update(newArchiveBytes)
    .digest("hex");

  const customAssets = {
    ...petRelease.ASSETS,
    "linux-arm64": [
      "linux-arm64-binary.tar.gz",
      newHash,
      ["antigravity-pet-linux-arm64", "antigravity-pet-linux"],
      "2.0.1",
    ],
  };

  // Per-platform version: linux-arm64 uses pet-v2.0.1 while darwin-arm64 remains pinned to pet-v2.0.0
  const linuxAsset = petRelease.assetFor("linux", "arm64", customAssets);
  const macAsset = petRelease.assetFor("darwin", "arm64", customAssets);
  assert.equal(linuxAsset.version, "2.0.1");
  assert.ok(linuxAsset.url.includes("/pet-v2.0.1/linux-arm64-binary.tar.gz"));
  assert.equal(macAsset.version, petRelease.VERSION);
  assert.ok(macAsset.url.includes(`/pet-v${petRelease.VERSION}/darwin-universal-binary.tar.gz`));

  // Fresh user has no previous installation
  assert.equal(
    await petRelease.hasPreviousInstallation(tmpDir, {
      platform: "linux",
      arch: "arm64",
      assets: customAssets,
    }),
    false,
  );

  // Simulate two obsolete installations (1.9.0 older, 2.0.0 newer)
  const oldestDir = path.join(petRelease.binRoot(tmpDir), "pet-1.9.0");
  const oldDir = path.join(petRelease.binRoot(tmpDir), "pet-2.0.0");
  await fs.mkdir(oldestDir, { recursive: true });
  await fs.writeFile(
    path.join(oldestDir, "antigravity-pet-linux-arm64"),
    "#!/bin/sh\n",
    { mode: 0o755 },
  );
  const pastTime = new Date(Date.now() - 120000);
  await fs.utimes(oldestDir, pastTime, pastTime);
  await fs.mkdir(oldDir, { recursive: true });
  await fs.writeFile(
    path.join(oldDir, "antigravity-pet-linux-arm64"),
    "#!/bin/sh\n",
    { mode: 0o755 },
  );
  await fs.writeFile(
    path.join(oldDir, "receipt.json"),
    JSON.stringify({ version: "2.0.0", sha256: petRelease.ASSETS["linux-arm64"][1] }),
  );

  // Under 2.0.1 manifest, installedBinary returns null (upgrade needed) while hasPreviousInstallation is true
  assert.equal(
    await petRelease.installedBinary(tmpDir, {
      platform: "linux",
      arch: "arm64",
      assets: customAssets,
    }),
    null,
  );
  assert.equal(
    await petRelease.hasPreviousInstallation(tmpDir, {
      platform: "linux",
      arch: "arm64",
      assets: customAssets,
    }),
    true,
  );

  // Upgrading installs pet-2.0.1, keeps the most recent previous version (pet-2.0.0) for plugin rollback,
  // and prunes older obsolete versions (pet-1.9.0).
  const fetcher = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => String(newArchiveBytes.length) },
    body: (async function* () {
      yield newArchiveBytes;
    })(),
  });
  const extract = async (_archive, destDir) => {
    await fs.writeFile(
      path.join(destDir, "antigravity-pet-linux-arm64"),
      "#!/bin/sh\necho upgraded\n",
      { mode: 0o755 },
    );
  };
  const installed = await petRelease.install(tmpDir, {
    platform: "linux",
    arch: "arm64",
    fetcher,
    extract,
    assets: customAssets,
  });
  assert.equal(installed.version, "2.0.1");
  assert.equal(installed.sha256, newHash);
  await assert.rejects(fs.stat(oldestDir), { code: "ENOENT" });
  assert.ok((await fs.stat(oldDir)).isDirectory());
  const verified = await petRelease.installedBinary(tmpDir, {
    platform: "linux",
    arch: "arm64",
    assets: customAssets,
  });
  assert.ok(verified);
  assert.equal(verified.version, "2.0.1");

  // Guard: daemon silent auto-upgrade, background cancel/backoff, app-settings modal suppression, and Linux EGL_PLATFORM=x11
  const [daemonSrc, settingsSrc, bridgeSrc, linuxMainSrc, buildScriptSrc] = await Promise.all([
    fs.readFile(path.resolve(__dirname, "../common/daemon.cjs"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../common/app-settings.js"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../common/pet-bridge.cjs"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-linux/main.cpp"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../scripts/build-pet-all-local.sh"), "utf8"),
  ]);
  assert.match(daemonSrc, /hasPreviousInstallation/);
  assert.match(daemonSrc, /pet\.auto_upgrade_started/);
  assert.match(daemonSrc, /AUTO_UPGRADE_BACKOFF_MS/);
  assert.match(daemonSrc, /new AbortController\(\)/);
  assert.match(daemonSrc, /startBackgroundAutoUpgrade/);
  assert.match(settingsSrc, /!petStatus\.autoUpgrading/);
  assert.match(settingsSrc, /!petStatus\.hasPreviousInstallation/);
  assert.match(bridgeSrc, /EGL_PLATFORM:\s*"x11"/);
  assert.match(bridgeSrc, /incompatible_system_libs/);
  assert.match(linuxMainSrc, /next_frame_deadline/);
  assert.match(linuxMainSrc, /XRRGetMonitors/);
  assert.doesNotMatch(linuxMainSrc, /sw\s*>=\s*3000/);
  assert.match(linuxMainSrc, /eglGetProcAddress\("eglGetPlatformDisplay"\)/);
  assert.match(linuxMainSrc, /_NET_WM_CM_S/);
  assert.match(linuxMainSrc, /std::signal\(SIGTERM/);
  assert.match(buildScriptSrc, /ubuntu:20\.04/);
  assert.match(buildScriptSrc, /-static-libstdc\+\+/);
});

test("pet-release rolls back on failed same-version replacement, serializes concurrent installs, cleans stale temp dirs, and pet-bridge detects GLIBC mismatch", async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-pet-atomic-"));
  t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

  // 1. Atomic rollback when moving new payload over existing target fails
  const existingDir = path.join(tmpDir, "pet-2.0.0");
  const stagingDir = path.join(tmpDir, "staging");
  await fs.mkdir(existingDir, { recursive: true });
  await fs.mkdir(stagingDir, { recursive: true });
  await fs.writeFile(path.join(existingDir, "marker.txt"), "old-good-version");
  await fs.writeFile(path.join(stagingDir, "marker.txt"), "new-version");

  let renameCalls = 0;
  await assert.rejects(
    petRelease.moveDirectoryWithRetry(stagingDir, existingDir, "linux", {
      renameFn: async (src, dst) => {
        renameCalls++;
        if (src === stagingDir && dst === existingDir) {
          const err = Error("simulated rename failure");
          err.code = "EXDEV";
          throw err;
        }
        return fs.rename(src, dst);
      },
    }),
    /simulated rename failure/,
  );
  assert.ok(renameCalls >= 2);
  // Original installation must still be intact after rollback!
  assert.equal(
    await fs.readFile(path.join(existingDir, "marker.txt"), "utf8"),
    "old-good-version",
  );

  // 2. Stale .pet-install-* and .pet-backup-* directories are cleaned up
  const root = petRelease.binRoot(tmpDir);
  await fs.mkdir(root, { recursive: true });
  const staleInstall = path.join(root, ".pet-install-deadbeef");
  const staleBackup = path.join(root, ".pet-backup-1234");
  const freshInstall = path.join(root, ".pet-install-fresh");
  await fs.mkdir(staleInstall, { recursive: true });
  await fs.mkdir(staleBackup, { recursive: true });
  await fs.mkdir(freshInstall, { recursive: true });
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await fs.utimes(staleInstall, twoHoursAgo, twoHoursAgo);
  await fs.utimes(staleBackup, twoHoursAgo, twoHoursAgo);

  const cleaned = await petRelease.cleanupStaleTempDirs(tmpDir);
  assert.equal(cleaned, 2);
  await assert.rejects(fs.stat(staleInstall), { code: "ENOENT" });
  await assert.rejects(fs.stat(staleBackup), { code: "ENOENT" });
  assert.ok((await fs.stat(freshInstall)).isDirectory());

  // 3. Concurrent install() calls are serialized safely without corrupting each other
  const archiveBytes = Buffer.from("concurrent-archive-bytes");
  const hash = crypto.createHash("sha256").update(archiveBytes).digest("hex");
  const assets = {
    ...petRelease.ASSETS,
    "linux-x64": [
      "linux-x64-binary.tar.gz",
      hash,
      ["antigravity-pet-linux-x64", "antigravity-pet-linux"],
      "2.0.2",
    ],
  };
  let activeExtract = 0;
  let maxConcurrentExtract = 0;
  const fetcher = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => String(archiveBytes.length) },
    body: (async function* () {
      yield archiveBytes;
    })(),
  });
  const extract = async (_arch, dest) => {
    activeExtract++;
    maxConcurrentExtract = Math.max(maxConcurrentExtract, activeExtract);
    await new Promise((r) => setTimeout(r, 25));
    await fs.writeFile(path.join(dest, "antigravity-pet-linux-x64"), "#!/bin/sh\n", {
      mode: 0o755,
    });
    activeExtract--;
  };
  const [r1, r2] = await Promise.all([
    petRelease.install(tmpDir, { platform: "linux", arch: "x64", fetcher, extract, assets }),
    petRelease.install(tmpDir, { platform: "linux", arch: "x64", fetcher, extract, assets }),
  ]);
  assert.equal(maxConcurrentExtract, 1);
  assert.equal(r1.version, "2.0.2");
  assert.equal(r2.version, "2.0.2");

  // 4. pet-bridge immediately marks incompatible_system_libs fallback on GLIBC error without crash-looping
  const fallbacks = [];
  const exits = [];
  const fakeBridge = petBridge.createPetBridge({
    platform: "linux",
    onFallback: (ev) => fallbacks.push(ev),
    onExit: (ev) => exits.push(ev),
    spawnImpl: () => {
      const { EventEmitter } = require("node:events");
      const proc = new EventEmitter();
      proc.stdin = Object.assign(new EventEmitter(), { writable: true, write: () => true, end: () => {} });
      proc.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      proc.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      proc.exitCode = null;
      setImmediate(() => {
        proc.stderr.emit("data", "/path/antigravity-pet: /lib/x86_64-linux-gnu/libc.so.6: version `GLIBC_2.34' not found\n");
        proc.exitCode = 127;
        proc.emit("exit", 127, null);
      });
      return proc;
    },
  });
  await fakeBridge.start({ binaryPath: "/fake/pet" });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(fallbacks.length, 1);
  assert.equal(fallbacks[0].reason, "incompatible_system_libs");
  assert.equal(exits[0].expected, true);
  assert.equal(fakeBridge.status().fallbackReason, "incompatible_system_libs");

  // 5. pet-bridge serializes concurrent start() calls and ignores stale exit events from superseded processes
  const { EventEmitter } = require("node:events");
  const procs = [];
  const bridge2Exits = [];
  const bridge2 = petBridge.createPetBridge({
    platform: "linux",
    onExit: (ev) => bridge2Exits.push(ev),
    spawnImpl: () => {
      const p = new EventEmitter();
      p.stdin = Object.assign(new EventEmitter(), { writable: true, write: () => true, end: () => {} });
      p.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      p.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      p.exitCode = null;
      p.kill = () => {
        p.killed = true;
      };
      procs.push(p);
      return p;
    },
  });
  await bridge2.start({ binaryPath: "/fake/pet-1" });
  const firstProc = procs[0];
  // Force-mark exitCode so stop() resolves, then simulate a delayed exit event from the superseded process
  firstProc.exitCode = 0;
  await bridge2.start({ binaryPath: "/fake/pet-2" });
  assert.equal(procs.length, 2);
  // Late crash event from firstProc must be ignored and never corrupt crashCount of active second proc
  firstProc.emit("exit", 1, null);
  assert.equal(bridge2Exits.length, 0);
  assert.equal(bridge2.status().crashCount, 0);
  assert.equal(bridge2.status().running, true);
  procs[1].exitCode = 0;
  await bridge2.stop();

  // 6. Cross-platform hardening guards: Windows Go launcher env-passing, Windows D3D11 recoverable device loss, macOS low-power GPU & Info.plist
  const [goMainSrc, winPetSrc, macViewSrc, macBuildSrc] = await Promise.all([
    fs.readFile(path.resolve(__dirname, "../native/launcher-windows/main.go"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-windows/main.cpp"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-macos/PetView.swift"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-macos/build.sh"), "utf8"),
  ]);
  assert.match(goMainSrc, /\$env:AGPA_LNK_TARGET/);
  assert.match(goMainSrc, /\$env:AGPA_OWNED_EXE/);
  assert.doesNotMatch(winPetSrc, /d3d11_device_lost/);
  assert.match(winPetSrc, /_exit\(exit_code\)/);
  assert.match(macViewSrc, /isLowPower/);
  assert.match(macBuildSrc, /NSSupportsAutomaticGraphicsSwitching/);
});

test("Q-version 2D anime sprite pets (REQ-019 / REQ-020) are wired across bridge, preferences, assets, and all 3 native backends", async () => {
  const newPets = ["gemini_chan", "neko_chan", "shiba_chan", "ghost_chan"];
  for (const id of newPets) {
    assert.ok(appPrefs.PET_STYLES.includes(id), `app-preferences includes ${id}`);
    assert.ok(petBridge.PET_STYLES.includes(id), `pet-bridge includes ${id}`);
    const iconStat = await fs.stat(
      path.resolve(__dirname, `../assets/icons/pet-${id}.png`),
    );
    assert.ok(iconStat.size > 500, `icon pet-${id}.png exists and non-empty`);
    const atlasStat = await fs.stat(
      path.resolve(__dirname, `../native/pet/pet-common/sprites/${id}_atlas.png`),
    );
    assert.ok(atlasStat.size > 10000, `atlas ${id}_atlas.png exists and non-empty`);
  }

  // Verify bridge passes --custom-sprites-dir and AGPET_CUSTOM_SPRITES_DIR
  let capturedArgs = null;
  let capturedEnv = null;
  const fakeBridge = petBridge.createPetBridge({
    platform: "darwin",
    spawnImpl: (_bin, args, opts) => {
      capturedArgs = args;
      capturedEnv = opts?.env || {};
      const p = new EventEmitter();
      p.stdin = Object.assign(new EventEmitter(), { writable: true, write: () => true, end: () => {} });
      p.stdout = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      p.stderr = Object.assign(new EventEmitter(), { setEncoding: () => {} });
      p.exitCode = 0;
      p.kill = () => {};
      return p;
    },
  });
  await fakeBridge.start({
    binaryPath: "/fake/pet",
    pet: "gemini_chan",
    devMode: true,
    customSpritesDir: "/tmp/agpa-custom-pets",
  });
  assert.ok(capturedArgs.includes("--pet"));
  assert.ok(capturedArgs.includes("gemini_chan"));
  assert.ok(capturedArgs.includes("--dev-mode"));
  assert.ok(capturedArgs.includes("--custom-sprites-dir"));
  assert.ok(capturedArgs.includes("/tmp/agpa-custom-pets"));
  assert.equal(capturedEnv.AGPET_CUSTOM_SPRITES_DIR, "/tmp/agpa-custom-pets");
  await fakeBridge.stop();

  // Verify macOS, Windows, Linux native sources all implement 2D sprite rendering & all 4 new pets
  const [commonState, macState, macView, winMain, linMain] = await Promise.all([
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-common/state.hpp"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-macos/State.swift"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-macos/PetView.swift"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-windows/main.cpp"), "utf8"),
    fs.readFile(path.resolve(__dirname, "../native/pet/pet-linux/main.cpp"), "utf8"),
  ]);
  for (const id of newPets) {
    assert.ok(commonState.includes(id), `state.hpp includes ${id}`);
    assert.ok(macState.includes(id), `State.swift includes ${id}`);
  }
  assert.match(macView, /fs_sprite2d/);
  assert.match(winMain, /ps_sprite2d/);
  assert.match(linMain, /GLES_FS_SPRITE2D/);
});
