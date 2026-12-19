"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const core = require("../common/bootstrap-core.cjs");
const winBootstrap = require("../windows/bootstrap.cjs");
const linuxBootstrap = require("../linux/bootstrap.cjs");
const planningRule = require("../common/planning-language-rule.cjs");
const REPO_ROOT = path.resolve(__dirname, "..");

function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("bootstrap-core resolves valid manifests for linux, windows, and macos", () => {
  for (const platform of ["linux", "windows", "macos"]) {
    const entries = core.manifestEntries(REPO_ROOT, platform);
    assert.ok(entries.length > 50, platform);
    assert.ok(entries.some((e) => e.outRel === "common/bootstrap-core.cjs"));
    assert.ok(entries.some((e) => e.outRel === `${platform}/bootstrap.cjs`));
  }
  assert.throws(() => core.manifestEntries(REPO_ROOT, "solaris"));
});

test("Windows bootstrap performs fresh install, skips up-to-date, syncs changes, and prevents downgrade", (t) => {
  const dir = makeTempDir(t, "agpa-win-boot-");
  const configDir = path.join(dir, "roaming", "antigravity-plugin");
  const runtimeDir = path.join(dir, "local", "antigravity-plugin");
  const fakeExe = "C:\\Apps\\Antigravity\\Antigravity.exe";
  const calls = [];
  const execRunner = (cmd, args) => {
    calls.push([cmd, ...args]);
    return { status: 0 };
  };

  // 1. Fresh install with source-sync recorded
  const first = winBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    appExe: fakeExe,
    nativeIconsSupported: true,
    sourceKind: "source",
    recordSource: true,
    execRunner,
  });
  assert.equal(first.synced, true);
  assert.equal(first.reason, "fresh-install");
  assert.ok(fs.existsSync(path.join(runtimeDir, "windows", "launcher.cjs")));
  assert.ok(fs.existsSync(path.join(runtimeDir, "windows", "bootstrap.cjs")));
  assert.ok(fs.existsSync(path.join(runtimeDir, "common", "bootstrap-core.cjs")));
  const install = JSON.parse(
    fs.readFileSync(path.join(configDir, "installation.json"), "utf8"),
  );
  assert.equal(install.appExe, fakeExe);
  assert.equal(install.runtimeDir, runtimeDir);
  assert.equal(install.sourceDir, REPO_ROOT);
  assert.equal(install.sourceKind, "source");
  assert.ok(calls.some((c) => c[1]?.endsWith("plugin-update-cli.cjs")));

  // 2. Up-to-date launch skips sync without stopping helper
  calls.length = 0;
  const second = winBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    appExe: fakeExe,
    sourceKind: "source",
    execRunner,
  });
  assert.equal(second.synced, false);
  assert.equal(second.reason, "up-to-date");
  assert.equal(calls.length, 0);

  // 3. Content change triggers prepare-reload, launcher --stop, and re-sync
  const statePath = path.join(configDir, "bootstrap-state.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.fingerprint = "0".repeat(64);
  fs.writeFileSync(statePath, JSON.stringify(state));

  const third = winBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    appExe: fakeExe,
    sourceKind: "source",
    execRunner,
  });
  assert.equal(third.synced, true);
  assert.equal(third.reason, "content-changed");
  assert.ok(calls.some((c) => c[1]?.endsWith("prepare-reload.cjs")));
  assert.ok(
    calls.some(
      (c) => c[1]?.endsWith("launcher.cjs") && c[2] === "--stop",
    ),
  );
  assert.ok(calls.some((c) => c[1]?.endsWith("plugin-update-cli.cjs")));

  // 4. Anti-downgrade guard for bundle sourceKind
  const versionsPath = path.join(runtimeDir, "common", "versions.cjs");
  fs.writeFileSync(
    versionsPath,
    fs.readFileSync(versionsPath, "utf8").replace(/suite:\s*"[^"]+"/, 'suite: "99.0.0"'),
  );
  calls.length = 0;
  const fourth = winBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    appExe: fakeExe,
    sourceKind: "bundle",
    execRunner,
  });
  assert.equal(fourth.synced, false);
  assert.equal(fourth.reason, "installed-newer");
  assert.equal(calls.length, 0);
});

test("Linux bootstrap performs fresh install, creates systemd unit, syncs changes, and prevents downgrade", (t) => {
  const dir = makeTempDir(t, "agpa-linux-boot-");
  const configDir = path.join(dir, ".config", "antigravity-plugin");
  const runtimeDir = path.join(dir, ".local", "share", "antigravity-plugin");
  const unitDir = path.join(dir, ".config", "systemd", "user");
  const calls = [];
  const execRunner = (cmd, args) => {
    calls.push([cmd, ...args]);
    return { status: 0 };
  };

  // 1. Fresh install
  const first = linuxBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    unitDir,
    nodeBin: "/usr/bin/node",
    sourceKind: "source",
    recordSource: true,
    manageSystemd: true,
    execRunner,
  });
  assert.equal(first.synced, true);
  assert.equal(first.unitUpdated, true);
  assert.equal(first.reason, "fresh-install");
  assert.ok(fs.existsSync(path.join(runtimeDir, "linux", "bootstrap.cjs")));
  assert.ok(fs.existsSync(path.join(runtimeDir, "linux", "start.sh")));
  assert.ok(fs.existsSync(path.join(runtimeDir, "common", "daemon.cjs")));
  const unitFile = path.join(unitDir, "antigravity-plugin.service");
  assert.ok(fs.existsSync(unitFile));
  const unitText = fs.readFileSync(unitFile, "utf8");
  assert.ok(unitText.includes(`ExecStart=/usr/bin/node ${path.join(runtimeDir, "common", "daemon.cjs")}`));
  const install = JSON.parse(
    fs.readFileSync(path.join(configDir, "installation.json"), "utf8"),
  );
  assert.equal(install.sourceDir, REPO_ROOT);
  assert.ok(calls.some((c) => c[0] === "systemctl" && c[2] === "restart"));

  // 2. Up-to-date launch is a fast no-op
  calls.length = 0;
  const second = linuxBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    unitDir,
    nodeBin: "/usr/bin/node",
    sourceKind: "source",
    manageSystemd: true,
    execRunner,
  });
  assert.equal(second.synced, false);
  assert.equal(second.unitUpdated, false);
  assert.equal(second.reason, "up-to-date");
  assert.equal(calls.length, 0);

  // 3. Content change triggers prepare-reload, service restart, and restore
  const statePath = path.join(configDir, "bootstrap-state.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.fingerprint = "1".repeat(64);
  fs.writeFileSync(statePath, JSON.stringify(state));
  const third = linuxBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    unitDir,
    nodeBin: "/usr/bin/node",
    sourceKind: "source",
    manageSystemd: true,
    execRunner,
  });
  assert.equal(third.synced, true);
  assert.equal(third.reason, "content-changed");
  assert.ok(calls.some((c) => c[1]?.endsWith("prepare-reload.cjs") && c.length === 2));
  assert.ok(calls.some((c) => c[1]?.endsWith("prepare-reload.cjs") && c[2] === "--restore"));

  // 4. Anti-downgrade guard
  const versionsPath = path.join(runtimeDir, "common", "versions.cjs");
  fs.writeFileSync(
    versionsPath,
    fs.readFileSync(versionsPath, "utf8").replace(/suite:\s*"[^"]+"/, 'suite: "99.0.0"'),
  );
  calls.length = 0;
  const fourth = linuxBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    runtimeDir,
    configDir,
    unitDir,
    nodeBin: "/usr/bin/node",
    sourceKind: "bundle",
    manageSystemd: true,
    execRunner,
  });
  assert.equal(fourth.synced, false);
  assert.equal(fourth.reason, "installed-newer");
  assert.equal(calls.length, 0);
});

test("planning-language-rule handles Windows CRLF GEMINI.md cleanly", async (t) => {
  const home = makeTempDir(t, "agpa-crlf-");
  const geminiDir = path.join(home, ".gemini");
  fs.mkdirSync(geminiDir, { recursive: true });
  const file = path.join(geminiDir, "GEMINI.md");
  fs.writeFileSync(file, "# Custom Rule\r\nAlways be concise.\r\n\r\n");

  const added = await planningRule.sync({ enabled: true, language: "zh", home });
  assert.equal(added.changed, true);
  const content = fs.readFileSync(file, "utf8");
  assert.ok(content.includes("# Custom Rule"));
  assert.ok(content.includes("Simplified Chinese"));
  assert.ok(!content.includes("\r\n\n\n"));

  const stripped = await planningRule.sync({ enabled: false, language: "zh", home });
  assert.equal(stripped.changed, true);
  const afterStrip = fs.readFileSync(file, "utf8");
  assert.ok(afterStrip.includes("# Custom Rule"));
  assert.ok(!afterStrip.includes(planningRule.START_MARKER));
});

test("Linux desktop controller initializes with cross-platform language and prewarm defaults", () => {
  const linuxDesktop = require("../linux/desktop.cjs");
  const s = linuxDesktop.getState();
  assert.equal(s.language, "system");
  assert.equal(s.syncPlanningLanguage, true);
  assert.equal(s.geminiPrewarm, true);
});

test("writeBootstrapState persists sourceDir for source installs and resolveLocalSourceDir falls back across metadata files", (t) => {
  const dir = makeTempDir(t, "agpa-hot-reload-src-");
  const configDir = path.join(dir, "config");
  const runtimeDir = path.join(dir, "runtime");
  const home = path.join(dir, "home");
  fs.mkdirSync(configDir, { recursive: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  const stateFile = path.join(configDir, "bootstrap-state.json");

  // 1. Source installs persist sourceDir into bootstrap-state.json
  core.writeBootstrapState({
    stateFile,
    sourceDir: REPO_ROOT,
    fingerprint: "abc",
    sourceKind: "source",
    platformKey: "macos",
  });
  const saved = core.readJsonSafe(stateFile);
  assert.equal(saved.sourceDir, REPO_ROOT);
  assert.equal(
    core.resolveLocalSourceDir({
      configDir,
      runtimeDir,
      platformKey: "macos",
      home,
    }),
    REPO_ROOT,
  );

  // 2. Legacy bootstrap-state.json without sourceDir falls back to installation.json
  delete saved.sourceDir;
  fs.writeFileSync(stateFile, JSON.stringify(saved));
  fs.writeFileSync(
    path.join(configDir, "installation.json"),
    JSON.stringify({ version: 1, sourceDir: REPO_ROOT, sourceKind: "source" }),
  );
  assert.equal(
    core.resolveLocalSourceDir({
      configDir,
      runtimeDir,
      platformKey: "macos",
      home,
    }),
    REPO_ROOT,
  );

  // 3. Legacy macOS installs without installation.json sourceDir fall back to source-sync.txt
  fs.rmSync(path.join(configDir, "installation.json"));
  const marker = path.join(
    home,
    "Applications",
    "Antigravity (Customized).app",
    "Contents",
    "Resources",
    "source-sync.txt",
  );
  fs.mkdirSync(path.dirname(marker), { recursive: true });
  fs.writeFileSync(marker, REPO_ROOT + "\n");
  assert.equal(
    core.resolveLocalSourceDir({
      configDir,
      runtimeDir,
      platformKey: "macos",
      home,
    }),
    REPO_ROOT,
  );

  // 4. Bundle installs never persist sourceDir
  core.writeBootstrapState({
    stateFile,
    sourceDir: REPO_ROOT,
    fingerprint: "def",
    sourceKind: "bundle",
    platformKey: "macos",
  });
  assert.equal(core.readJsonSafe(stateFile).sourceDir, undefined);
});

test("macOS bootstrap boots out launchd KeepAlive before stopping daemon so preserved Gemini views are never destroyed twice", (t) => {
  const macBootstrap = require("../macos/bootstrap.cjs");
  const dir = makeTempDir(t, "agpa-mac-boot-");
  const configDir = path.join(dir, "config");
  const home = path.join(dir, "home");
  const fakeExe = path.join(dir, "Antigravity");
  fs.writeFileSync(fakeExe, "#!/bin/sh\n");
  const calls = [];
  const execRunner = (cmd, args) => {
    calls.push([cmd, ...args]);
    return { status: 0 };
  };

  // Fresh install creates plist and runtime
  macBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    configDir,
    appExe: fakeExe,
    home,
    sourceKind: "source",
    manageLaunchd: true,
    execRunner,
  });

  // Trigger a source-sync hot reload
  const statePath = path.join(configDir, "bootstrap-state.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.fingerprint = "2".repeat(64);
  fs.writeFileSync(statePath, JSON.stringify(state));
  calls.length = 0;

  macBootstrap.syncRuntime({
    sourceDir: REPO_ROOT,
    configDir,
    appExe: fakeExe,
    home,
    sourceKind: "source",
    manageLaunchd: true,
    execRunner,
  });

  const prepareIdx = calls.findIndex(
    (c) => c[1]?.endsWith("prepare-reload.cjs") && c.length === 2,
  );
  const bootoutIdx = calls.findIndex(
    (c) => c[0] === "launchctl" && c[1] === "bootout",
  );
  const stopIdx = calls.findIndex(
    (c) => c[1]?.endsWith("launcher.cjs") && c[2] === "--stop",
  );
  const bootstrapIdx = calls.findIndex(
    (c) => c[0] === "launchctl" && c[1] === "bootstrap",
  );
  assert.ok(prepareIdx >= 0, "prepare-reload must run");
  assert.ok(bootoutIdx > prepareIdx, "launchctl bootout must run after prepare-reload");
  assert.ok(stopIdx > bootoutIdx, "launcher --stop must run after launchctl bootout");
  assert.ok(bootstrapIdx > stopIdx, "launchctl bootstrap must run last after syncing");
});
