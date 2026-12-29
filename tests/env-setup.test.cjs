"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const fssync = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const envSetup = require("../common/env-setup.cjs");
const appRestart = require("../common/app-restart.cjs");
const { defaultResolveNpx } = require("../common/companion.cjs");
const petRelease = require("../common/pet-release.cjs");
const browserEngineInstall = require("../common/browser-engine-install.cjs");

test("nodeAssetFor, parseSha256FromSums, docUrlForLanguage, and manualCommandsFor cover all 3 OS platforms", () => {
  for (const [platform, arch, ext] of [
    ["darwin", "arm64", "tar.gz"],
    ["darwin", "x64", "tar.gz"],
    ["linux", "x64", "tar.gz"],
    ["linux", "arm64", "tar.gz"],
    ["win32", "x64", "zip"],
    ["win32", "arm64", "zip"],
  ]) {
    const asset = envSetup.nodeAssetFor(platform, arch);
    assert.ok(asset, `${platform}-${arch} asset exists`);
    assert.equal(asset.ext, ext);
    assert.match(asset.url, /^https:\/\/nodejs\.org\/dist\/v22\./);
  }
  assert.equal(envSetup.nodeAssetFor("freebsd", "x64"), null);

  const sha = "a".repeat(64);
  const parsed = envSetup.parseSha256FromSums(
    `${"b".repeat(64)}  other.tar.gz\n${sha}  node-v22.14.0-darwin-arm64.tar.gz\n`,
    "node-v22.14.0-darwin-arm64.tar.gz",
  );
  assert.equal(parsed, sha);

  assert.match(envSetup.docUrlForLanguage("zh"), /docs\/ENVIRONMENT_SETUP\.md$/);
  assert.match(envSetup.docUrlForLanguage("zh-TW"), /docs\/zh-TW\/ENVIRONMENT_SETUP\.md$/);
  assert.match(envSetup.docUrlForLanguage("en"), /docs\/en\/ENVIRONMENT_SETUP\.md$/);

  assert.match(envSetup.manualCommandsFor("win32").nodejs, /winget/i);
  assert.match(envSetup.manualCommandsFor("darwin").nodejs, /brew/i);
  assert.match(envSetup.manualCommandsFor("linux").nodejs, /fnm/i);
});

test("installManagedNode verifies SHA-256, integrates with defaultResolveNpx, and uninstalls cleanly", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-env-test-"));
  try {
    const fakeArchive = Buffer.from("fake-node-archive-payload");
    const goodSha = crypto.createHash("sha256").update(fakeArchive).digest("hex");
    const asset = envSetup.nodeAssetFor("darwin", "arm64");

    // 1. Checksum mismatch must fail before extraction
    let extractCalled = false;
    await assert.rejects(
      () =>
        envSetup.installManagedNode(tmpDir, {
          platform: "darwin",
          arch: "arm64",
          fetcher: async (url) => {
            if (url === asset.shasumsUrl) {
              return { ok: true, async text() { return `${"0".repeat(64)}  ${asset.archive}\n`; } };
            }
            return { ok: true, headers: new Headers(), async arrayBuffer() { return fakeArchive; } };
          },
          extract: async () => { extractCalled = true; },
        }),
      /SHA-256 verification failed/i,
    );
    assert.equal(extractCalled, false);
    assert.equal(await envSetup.installedManagedNode(tmpDir, { platform: "darwin" }), null);

    // 2. Valid install creates managed runtime recognized by defaultResolveNpx
    const installed = await envSetup.installManagedNode(tmpDir, {
      platform: "darwin",
      arch: "arm64",
      fetcher: async (url) => {
        if (url === asset.shasumsUrl) {
          return { ok: true, async text() { return `${goodSha}  ${asset.archive}\n`; } };
        }
        return {
          ok: true,
          headers: new Headers({ "content-length": String(fakeArchive.length) }),
          async arrayBuffer() { return fakeArchive; },
        };
      },
      extract: async (_archive, dest) => {
        await fs.mkdir(path.join(dest, "bin"), { recursive: true });
        await fs.mkdir(path.join(dest, "lib", "node_modules", "npm", "bin"), { recursive: true });
        await fs.writeFile(path.join(dest, "bin", "node"), "#!/bin/sh\necho v22.14.0\n", { mode: 0o755 });
        await fs.writeFile(path.join(dest, "bin", "npx"), "#!/bin/sh\necho npx\n", { mode: 0o755 });
        await fs.writeFile(path.join(dest, "lib", "node_modules", "npm", "bin", "npx-cli.js"), "// stub\n");
      },
      probeVersionImpl: async () => "v22.14.0",
    });

    assert.ok(installed);
    assert.equal(installed.version, "v22.14.0");
    assert.equal(installed.sha256, goodSha);

    // Companion defaultResolveNpx automatically discovers the plugin-managed runtime even with empty PATH
    const resolvedNpx = await defaultResolveNpx({
      platform: "darwin",
      env: { PATH: "" },
      home: tmpDir,
      configDir: tmpDir,
    });
    assert.ok(resolvedNpx);
    assert.equal(resolvedNpx.dir, path.join(tmpDir, "runtime", "node", "bin"));

    // 3. Uninstall removes only managed runtime
    const removed = await envSetup.uninstallManagedNode(tmpDir, { platform: "darwin" });
    assert.equal(removed.removed, true);
    assert.equal(await envSetup.installedManagedNode(tmpDir, { platform: "darwin" }), null);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("createEnvSetupManager aggregates all 5 plugin dependencies and dispatches install/enable/disable/uninstall", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-env-mgr-"));
  try {
    let petEnabled = false;
    let petInstalled = true;
    let cuEnabled = false;
    let cuInstalled = false;
    let browserEnabled = false;
    let browserMode = "playwright";
    let pwToken = "";
    const actionsLog = [];

    const mgr = envSetup.createEnvSetupManager({
      platform: "darwin",
      arch: "arm64",
      configDir: tmpDir,
      env: { PATH: "" },
      home: tmpDir,
      resolveNpxImpl: async () => null,
      desktopIcon: {
        getState: () => ({ desktopPet: { enabled: petEnabled } }),
        setDesktopPet: async (patch) => {
          if ("enabled" in patch) petEnabled = patch.enabled;
        },
      },
      desktopPet: {
        status: async () => ({
          supported: true,
          installed: petInstalled,
          running: petEnabled && petInstalled,
          version: "2.0.0",
          binarySource: "installed",
        }),
        setEnabled: async (v) => {
          actionsLog.push(`pet:setEnabled:${v}`);
          petEnabled = v;
        },
        reinstall: async () => {
          actionsLog.push("pet:reinstall");
          petInstalled = true;
        },
        uninstall: async () => {
          actionsLog.push("pet:uninstall");
          petEnabled = false;
          petInstalled = false;
        },
      },
      computerUse: {
        status: async () => ({
          installed: cuInstalled,
          enabled: cuEnabled,
          driverVersion: "0.85.0",
          scope: "desktop",
          apps: [],
        }),
        perform: async (act) => {
          actionsLog.push(`cu:${act}`);
          if (act === "install") cuInstalled = true;
          if (act === "setup" || act === "connect") {
            cuInstalled = true;
            cuEnabled = true;
          }
          if (act === "disconnect") cuEnabled = false;
          if (act === "uninstall") {
            cuInstalled = false;
            cuEnabled = false;
          }
          return {};
        },
      },
      companion: {
        perform: async (act, val) => {
          actionsLog.push(`comp:${act}:${val}`);
          if (act === "setConnectionMode") browserMode = val;
          if (act === "setupBrowser") browserEnabled = true;
          if (act === "disableBrowser") browserEnabled = false;
          if (act === "setPlaywrightToken") pwToken = val;
          return {
            browser: {
              enabled: browserEnabled,
              connectionMode: browserMode,
              playwrightTokenSet: Boolean(pwToken),
            },
          };
        },
      },
    });

    const initial = await mgr.status();
    assert.deepEqual(
      initial.items.map((i) => i.id),
      ["nodejs", "pet", "computerUse", "playwrightBridge", "browserEngine"],
    );
    const pwItem = initial.items.find((i) => i.id === "playwrightBridge");
    const cdpItem = initial.items.find((i) => i.id === "browserEngine");
    assert.equal(pwItem.group, "browserMode");
    assert.equal(pwItem.mutuallyExclusive, true);
    assert.equal(pwItem.recommended, true);
    assert.equal(cdpItem.group, "browserMode");
    assert.equal(cdpItem.mutuallyExclusive, true);

    // Enable & uninstall pet
    await mgr.perform("enable", { id: "pet" });
    assert.equal(petEnabled, true);
    await mgr.perform("uninstall", { id: "pet" });
    assert.equal(petInstalled, false);

    // Enable & disable computer use
    await mgr.perform("enable", { id: "computerUse" });
    assert.equal(cuEnabled, true);
    await mgr.perform("disable", { id: "computerUse" });
    assert.equal(cuEnabled, false);

    // Enable & reset Playwright bridge
    await mgr.perform("enable", { id: "playwrightBridge" });
    assert.equal(browserEnabled, true);
    assert.equal(browserMode, "playwright");
    const afterPw = await mgr.status();
    assert.equal(
      afterPw.items.find((i) => i.id === "browserEngine").otherModeEnabled,
      true,
    );
    await mgr.perform("uninstall", { id: "playwrightBridge" });
    assert.equal(browserEnabled, false);
    assert.equal(pwToken, "");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("petRelease.uninstallAll and browserEngineInstall.uninstall remove managed folders safely", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-uninstall-"));
  try {
    const petVerDir = path.join(tmpDir, "bin", "pet", "pet-2.0.0");
    await fs.mkdir(petVerDir, { recursive: true });
    await fs.writeFile(path.join(petVerDir, "receipt.json"), "{}");
    const petRes = await petRelease.uninstallAll(tmpDir);
    assert.deepEqual(petRes.removed, ["pet-2.0.0"]);

    const engDir = path.join(tmpDir, "browser", "engine-0.21.0");
    await fs.mkdir(engDir, { recursive: true });
    await fs.writeFile(path.join(engDir, "package.json"), "{}");
    const engRes = await browserEngineInstall.uninstall(tmpDir);
    assert.deepEqual(engRes.removed, ["engine-0.21.0"]);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("settings-navigation registers env page publicly and keeps existing feature entries intact", () => {
  const navSrc = fssync.readFileSync(
    path.join(__dirname, "..", "common", "settings-navigation.js"),
    "utf8",
  );
  assert.match(navSrc, /\['env','Environment setup','env'\]/);
  assert.match(navSrc, /DEV_ONLY_PAGES\s*=\s*new Set\(\[\]\)/);
  assert.match(navSrc, /setDevMode\(next\)/);

  // Original install entry in External browser page remains intact
  const compUi = fssync.readFileSync(
    path.join(__dirname, "..", "common", "companion-ui.js"),
    "utf8",
  );
  assert.equal(compUi.includes("openPlaywrightStore"), true);
  assert.equal(compUi.includes("Node.js (npx)"), true);
});

test("app-restart detects host/launcher changes and dispatches detached cross-platform restart script", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-restart-test-"));
  try {
    await fs.mkdir(path.join(tmpDir, "macos"), { recursive: true });
    const targetFile = path.join(tmpDir, "macos", "native-controller.cjs");
    await fs.writeFile(targetFile, "// v1\n", "utf8");

    const base = appRestart.snapshotHostFiles(tmpDir, "darwin");
    assert.equal(
      appRestart.detectHostRestartNeeded(base, tmpDir, "darwin").required,
      false,
    );

    await fs.writeFile(targetFile, "// v2\n", "utf8");
    const changed = appRestart.detectHostRestartNeeded(base, tmpDir, "darwin");
    assert.equal(changed.required, true);
    assert.deepEqual(changed.changedFiles, ["macos/native-controller.cjs"]);

    let spawned = null;
    appRestart.spawnAppRestart({
      platform: "darwin",
      configDir: tmpDir,
      runtimeDir: tmpDir,
      profileDir: tmpDir,
      execPath: "/fake/Antigravity",
      delayMs: 300,
      spawnImpl: (cmd, args, opts) => {
        spawned = { cmd, args, opts };
        return { unref() {} };
      },
    });
    assert.ok(spawned);
    assert.equal(spawned.cmd, "/fake/Antigravity");
    assert.equal(spawned.opts.detached, true);
    assert.equal(spawned.opts.env.ELECTRON_RUN_AS_NODE, "1");
    assert.ok(spawned.args[0].endsWith("app-restart.cjs"));
    assert.ok(spawned.args.includes("--platform"));

    // Verify plugin-update-settings exposes restart confirmation dialog & action
    const puSrc = fssync.readFileSync(
      path.join(__dirname, "..", "common", "plugin-update-settings.js"),
      "utf8",
    );
    assert.equal(puSrc.includes("data-pu-restart-dialog"), true);
    assert.equal(puSrc.includes('act("restartApp")'), true);
    assert.equal(puSrc.includes("Close & restart Antigravity"), true);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("app-restart persists host baseline by Electron PID across daemon reloads and detects local source edits", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-baseline-test-"));
  const configDir = path.join(tmpDir, "config");
  const runtimeDir = path.join(tmpDir, "runtime");
  const sourceDir = path.join(tmpDir, "source");
  try {
    await fs.mkdir(configDir, { recursive: true });
    await fs.mkdir(path.join(runtimeDir, "macos"), { recursive: true });
    await fs.mkdir(path.join(sourceDir, "macos"), { recursive: true });
    await fs.writeFile(
      path.join(configDir, "macos-native-status.json"),
      JSON.stringify({ version: 1, pid: 55555, active: true }),
    );
    await fs.writeFile(path.join(runtimeDir, "macos", "native-controller.cjs"), "// v1\n");
    await fs.writeFile(path.join(sourceDir, "macos", "native-controller.cjs"), "// v1\n");

    const base1 = appRestart.loadOrInitHostBaseline({
      configDir,
      rootDir: runtimeDir,
      platform: "darwin",
    });
    assert.equal(
      appRestart.detectHostRestartNeeded(base1, runtimeDir, "darwin", sourceDir).required,
      false,
    );

    // Edit source before syncing into runtime -> detected immediately on hot-reload click
    await fs.writeFile(path.join(sourceDir, "macos", "native-controller.cjs"), "// v2\n");
    const preSync = appRestart.detectHostRestartNeeded(
      base1,
      runtimeDir,
      "darwin",
      sourceDir,
    );
    assert.equal(preSync.required, true);
    assert.deepEqual(preSync.changedFiles, ["macos/native-controller.cjs"]);

    // After hot reload copies v2 into runtime while host Electron PID is still 55555,
    // new daemon must keep v1 baseline and still report restart needed.
    await fs.writeFile(path.join(runtimeDir, "macos", "native-controller.cjs"), "// v2\n");
    const baseAfterDaemonReload = appRestart.loadOrInitHostBaseline({
      configDir,
      rootDir: runtimeDir,
      platform: "darwin",
    });
    const postReload = appRestart.detectHostRestartNeeded(
      baseAfterDaemonReload,
      runtimeDir,
      "darwin",
      sourceDir,
    );
    assert.equal(postReload.required, true);

    // Once host Electron actually restarts with a new PID, baseline refreshes cleanly.
    await fs.writeFile(
      path.join(configDir, "macos-native-status.json"),
      JSON.stringify({ version: 1, pid: 66666, active: true }),
    );
    const baseAfterAppRestart = appRestart.loadOrInitHostBaseline({
      configDir,
      rootDir: runtimeDir,
      platform: "darwin",
    });
    assert.equal(
      appRestart.detectHostRestartNeeded(
        baseAfterAppRestart,
        runtimeDir,
        "darwin",
        sourceDir,
      ).required,
      false,
    );

    // Live controllerSha256 verification: even if baseline matches disk, an older
    // running Electron process without matching controllerSha256 triggers restart.
    const liveMissingSha = appRestart.evaluateHostRestartState({
      configDir,
      runtimeDir,
      sourceDir,
      platform: "darwin",
      fallbackBaseline: baseAfterAppRestart,
    });
    assert.equal(liveMissingSha.required, true);
    assert.deepEqual(liveMissingSha.changedFiles, [
      "macos/native-controller.cjs",
    ]);

    // Once native-attach records matching controllerSha256 into status & baseline,
    // restart requirement clears immediately.
    const currentSha = appRestart.snapshotHostFiles(runtimeDir, "darwin")[
      "macos/native-controller.cjs"
    ];
    appRestart.recordLoadedHostSnapshot({
      configDir,
      rootDir: runtimeDir,
      platform: "darwin",
      pid: 66666,
      controllerSha256: currentSha,
    });
    await fs.writeFile(
      path.join(configDir, "macos-native-status.json"),
      JSON.stringify({
        version: 1,
        pid: 66666,
        active: true,
        controllerSha256: currentSha,
      }),
    );
    const liveMatched = appRestart.evaluateHostRestartState({
      configDir,
      runtimeDir,
      sourceDir,
      platform: "darwin",
      fallbackBaseline: baseAfterAppRestart,
    });
    assert.equal(liveMatched.required, false);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("app-restart binds Linux start.sh snapshot to host GUI PID across daemon reloads", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-linux-base-"));
  const configDir = path.join(tmpDir, "config");
  const runtimeDir = path.join(tmpDir, "runtime");
  try {
    await fs.mkdir(configDir, { recursive: true });
    await fs.mkdir(path.join(runtimeDir, "linux"), { recursive: true });
    await fs.writeFile(path.join(runtimeDir, "linux", "start.sh"), "#!/usr/bin/env bash\n# v1\n");
    await fs.writeFile(path.join(runtimeDir, "linux", "installation.cjs"), "// v1\n");

    // Simulate linux/start.sh recording snapshot for its exec PID 77777
    appRestart.recordLoadedHostSnapshot({
      configDir,
      rootDir: runtimeDir,
      platform: "linux",
      pid: 77777,
    });
    assert.equal(
      appRestart.evaluateHostRestartState({
        configDir,
        runtimeDir,
        platform: "linux",
        linuxHostPidResolver: () => 77777,
      }).required,
      false,
    );

    // Update linux/start.sh while GUI PID 77777 is still running -> must require restart
    await fs.writeFile(path.join(runtimeDir, "linux", "start.sh"), "#!/usr/bin/env bash\n# v2\n");
    const afterEdit = appRestart.evaluateHostRestartState({
      configDir,
      runtimeDir,
      platform: "linux",
      linuxHostPidResolver: () => 77777,
    });
    assert.equal(afterEdit.required, true);
    assert.deepEqual(afterEdit.changedFiles, ["linux/start.sh"]);

    // After Antigravity restarts under new PID 88888, start.sh records fresh snapshot
    appRestart.recordLoadedHostSnapshot({
      configDir,
      rootDir: runtimeDir,
      platform: "linux",
      pid: 88888,
    });
    assert.equal(
      appRestart.evaluateHostRestartState({
        configDir,
        runtimeDir,
        platform: "linux",
        linuxHostPidResolver: () => 88888,
      }).required,
      false,
    );

    const startSh = await fs.readFile(
      path.join(__dirname, "..", "linux", "start.sh"),
      "utf8",
    );
    assert.match(startSh, /recordLoadedHostSnapshot/);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("app-restart clears stale update result.json restart flags after host restart while preserving prompt before restart", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-stale-restart-"));
  const configDir = path.join(tmpDir, "config");
  const runtimeDir = path.join(tmpDir, "runtime");
  const updatesDir = path.join(configDir, "updates");
  const resultFile = path.join(updatesDir, "result.json");
  const statusFile = path.join(configDir, "windows-native-status.json");
  try {
    await fs.mkdir(updatesDir, { recursive: true });
    await fs.mkdir(path.join(runtimeDir, "windows"), { recursive: true });
    const ctrlFile = path.join(runtimeDir, "windows", "native-controller.cjs");
    const launcherFile = path.join(runtimeDir, "windows", "launcher.cjs");
    const attachFile = path.join(runtimeDir, "windows", "native-attach.cjs");
    await fs.writeFile(ctrlFile, "// ctrl v1\n", "utf8");
    await fs.writeFile(launcherFile, "// launcher v1\n", "utf8");
    await fs.writeFile(attachFile, "// attach v1\n", "utf8");

    const v1Sha = appRestart.snapshotHostFiles(runtimeDir, "win32")[
      "windows/native-controller.cjs"
    ];
    await fs.writeFile(
      statusFile,
      JSON.stringify({ version: 1, pid: 10001, active: true, controllerSha256: v1Sha }),
    );
    appRestart.recordLoadedHostSnapshot({
      configDir,
      rootDir: runtimeDir,
      platform: "win32",
      pid: 10001,
      controllerSha256: v1Sha,
    });

    // Simulate plugin update modifying launcher + attach + controller while old PID 10001 is still alive
    await fs.writeFile(ctrlFile, "// ctrl v2\n", "utf8");
    await fs.writeFile(launcherFile, "// launcher v2\n", "utf8");
    await fs.writeFile(attachFile, "// attach v2\n", "utf8");
    const v2Sha = appRestart.snapshotHostFiles(runtimeDir, "win32")[
      "windows/native-controller.cjs"
    ];
    const updateAt = Date.now() + 50;
    const legacyResult = {
      schema: 1,
      phase: "done",
      version: "2.1.4",
      at: updateAt,
      requiresAppRestart: true,
      requiresFullRestart: false,
      restartFiles: [
        "windows/launcher.cjs",
        "windows/native-attach.cjs",
        "windows/native-controller.cjs",
      ],
    };
    await fs.writeFile(resultFile, JSON.stringify(legacyResult), "utf8");

    // 1. Before host restarts (same PID 10001 alive, v1Sha still loaded) -> still required
    const beforeRestart = appRestart.resolveUpdateRestartState({
      configDir,
      runtimeDir,
      platform: "win32",
      updateResult: legacyResult,
      isPidAlive: (pid) => pid === 10001,
    });
    assert.equal(beforeRestart.required, true);
    assert.equal(beforeRestart.clearedStaleUpdate, false);

    // 2. Even if live diff were temporarily clean while same PID 10001 is still alive
    //    and baseline.updatedAt <= updateAt (e.g. requiresFullRestart update before restart),
    //    prompt must stay active until host actually restarts.
    await fs.writeFile(
      statusFile,
      JSON.stringify({ version: 1, pid: 10001, active: true, controllerSha256: v2Sha }),
    );
    const samePidAlive = appRestart.resolveUpdateRestartState({
      configDir,
      runtimeDir,
      platform: "win32",
      fallbackBaseline: appRestart.snapshotHostFiles(runtimeDir, "win32"),
      updateResult: { ...legacyResult, hostPid: 10001, requiresFullRestart: true },
      isPidAlive: (pid) => pid === 10001,
    });
    assert.equal(samePidAlive.required, true);
    assert.equal(samePidAlive.requiresFullRestart, true);

    // 3. After Antigravity restarts under new PID 20002 (even with legacy result.json lacking hostPid),
    //    native-attach writes fresh baseline (updatedAt > updateAt) and v2Sha -> auto-clears result.json!
    await new Promise((r) => setTimeout(r, 70));
    await fs.writeFile(
      statusFile,
      JSON.stringify({ version: 1, pid: 20002, active: true, controllerSha256: v2Sha }),
    );
    appRestart.recordLoadedHostSnapshot({
      configDir,
      rootDir: runtimeDir,
      platform: "win32",
      pid: 20002,
      controllerSha256: v2Sha,
    });
    const afterRestart = appRestart.resolveUpdateRestartState({
      configDir,
      runtimeDir,
      platform: "win32",
      updateResult: legacyResult,
      isPidAlive: (pid) => pid === 20002,
    });
    assert.equal(afterRestart.required, false);
    assert.equal(afterRestart.clearedStaleUpdate, true);
    assert.deepEqual(afterRestart.restartFiles, []);
    const persisted = JSON.parse(await fs.readFile(resultFile, "utf8"));
    assert.equal(persisted.requiresAppRestart, false);
    assert.equal(persisted.requiresFullRestart, false);
    assert.deepEqual(persisted.restartFiles, []);
    assert.equal(typeof persisted.restartCompletedAt, "number");

    // 4. Direct clearPendingUpdateRestart also clears stale result.json cleanly
    await fs.writeFile(
      resultFile,
      JSON.stringify({ ...legacyResult, hostPid: 20002, requiresFullRestart: true }),
      "utf8",
    );
    const cleared = appRestart.clearPendingUpdateRestart(configDir);
    assert.equal(cleared?.requiresAppRestart, false);
    assert.equal(cleared?.requiresFullRestart, false);
    assert.deepEqual(cleared?.restartFiles, []);
    assert.equal(appRestart.clearPendingUpdateRestart(configDir), null);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
