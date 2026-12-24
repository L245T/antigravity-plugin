"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const { createController, AUTOSTART_LABEL } = require("../macos/desktop.cjs");
const macosBrowser = require("../macos/browser.cjs");
const macosComputerUse = require("../macos/computer-use.cjs");
const {
  appBundleFromExecutable,
  buildLaunchSpec,
  captureExeIdentity,
  cleanEnvironment,
  discoverInspectorEndpoint,
  hasExeIdentityChanged,
} = require("../macos/launcher.cjs");
const { renderHelperPlist } = require("../macos/bootstrap.cjs");
const { profileRoot } = require("../common/browser-engine.cjs");
const {
  connectionChecks,
  shouldAutoCapture,
} = require("../common/computer-use-checks.cjs");
const cuaRelease = require("../common/computer-use-release.cjs");

test("macOS desktop controller persists preferences, LaunchAgent autostart, and native icon state", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-macos-home-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const configDir = path.join(
    home,
    "Library",
    "Application Support",
    "antigravity-plugin",
  );
  const controller = createController({
    paths: { configDir, profileDir: path.join(home, "profile") },
    home,
    runtime: "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
    pidAlive: () => {},
  });

  const initial = await controller.initialize();
  assert.equal(initial.platform, "darwin");
  assert.equal(initial.autostart, false);
  assert.equal(initial.desktopIconAvailable, false);

  const enabled = await controller.setAutostart(true);
  assert.equal(enabled.autostart, true);
  const plistPath = path.join(
    home,
    "Library",
    "LaunchAgents",
    `${AUTOSTART_LABEL}.plist`,
  );
  const plist = await fs.readFile(plistPath, "utf8");
  assert.ok(plist.includes(AUTOSTART_LABEL));
  assert.ok(plist.includes("ELECTRON_RUN_AS_NODE"));

  await fs.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({
      version: 1,
      pid: process.pid,
      active: true,
      dock: true,
      tray: true,
      updatedAt: Date.now(),
      inspectorClosed: true,
    }),
  );
  const withNative = await controller.apply("dynamic");
  assert.equal(withNative.desktopIconAvailable, true);
  assert.equal(withNative.trayAvailable, true);

  const geminiView = await controller.setView("gemini");
  assert.equal(geminiView.effectiveIcon, "gemini");
  const req = JSON.parse(
    await fs.readFile(path.join(configDir, "macos-icon-request.json"), "utf8"),
  );
  assert.equal(req.choice, "gemini");

  await controller.restoreIntegration();
  const afterRestore = await controller.initialize();
  assert.equal(afterRestore.autostart, false);
  assert.equal(afterRestore.taskbarIcon, "antigravity");
});

test("macOS browser adapter detects Chromium apps and resolves LaunchServices default", async (t) => {
  const appsRoot = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-macos-apps-"));
  t.after(() => fs.rm(appsRoot, { recursive: true, force: true }));
  const braveExe = path.join(
    appsRoot,
    "Brave Browser.app",
    "Contents",
    "MacOS",
    "Brave Browser",
  );
  const chromeExe = path.join(
    appsRoot,
    "Google Chrome.app",
    "Contents",
    "MacOS",
    "Google Chrome",
  );
  await fs.mkdir(path.dirname(braveExe), { recursive: true });
  await fs.mkdir(path.dirname(chromeExe), { recursive: true });
  await fs.writeFile(braveExe, "");
  await fs.writeFile(chromeExe, "");

  const detected = await macosBrowser.detect({
    roots: [appsRoot],
    command: async () => ({
      stdout: JSON.stringify({
        LSHandlers: [
          {
            LSHandlerURLScheme: "https",
            LSHandlerRoleAll: "com.google.chrome",
          },
        ],
      }),
    }),
  });
  assert.deepEqual(
    detected.available.map((b) => b.id),
    ["brave", "chrome"],
  );
  assert.equal(detected.defaultBrowser, "chrome");
});

test("macOS browser profileRoot uses ~/Library/Application Support", () => {
  assert.equal(
    profileRoot("chrome", { platform: "darwin", home: "/Users/test", env: {} }),
    "/Users/test/Library/Application Support/Google/Chrome",
  );
  assert.equal(
    profileRoot("brave", { platform: "darwin", home: "/Users/test", env: {} }),
    "/Users/test/Library/Application Support/BraveSoftware/Brave-Browser",
  );
});

test("macOS computer-use adapter, checks, and universal release asset are wired", async (t) => {
  const env = await macosComputerUse.environment();
  assert.equal(env.platform, "darwin");
  assert.equal(env.session, "macos");
  assert.equal(env.needsHelper, false);

  const state = {
    platform: "darwin",
    session: "macos",
    needsHelper: false,
    helperState: "notRequired",
    enabled: true,
    installed: true,
    registered: true,
    skillReady: true,
    scope: "desktop",
    protocol: { ok: true, desktop: { ok: true } },
  };
  const checks = connectionChecks(state, { detected: true });
  assert.ok(checks.every((c) => c.passed));
  assert.equal(shouldAutoCapture(state), true);

  for (const key of ["darwin-arm64", "darwin-x64"]) {
    assert.ok(cuaRelease.ASSETS[key], `missing asset for ${key}`);
    assert.equal(cuaRelease.ASSETS[key][0], "darwin-universal-binary.tar.gz");
    assert.match(cuaRelease.ASSETS[key][1], /^[a-f0-9]{64}$/);
  }

  const target = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-macos-cua-"));
  t.after(() => fs.rm(target, { recursive: true, force: true }));
  await macosComputerUse.extract("fake.tar.gz", target, async (_bin, args) => {
    if (args[0] === "-tzf") return { stdout: "./cua-driver\nREADME.md\n" };
    return { stdout: Buffer.from("#!/bin/sh\necho ok\n") };
  });
  const stat = await fs.stat(path.join(target, "cua-driver"));
  assert.ok(stat.isFile());
  assert.equal(stat.mode & 0o100, 0o100);
});

test("macOS launcher helpers resolve .app bundle, use LaunchServices open -a, and sanitize Electron env", async () => {
  assert.equal(
    appBundleFromExecutable(
      "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
    ),
    "/Applications/Antigravity.app",
  );
  assert.equal(appBundleFromExecutable("/usr/local/bin/Antigravity"), null);
  const env = cleanEnvironment();
  assert.equal(env.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(env.NODE_OPTIONS, undefined);

  const spec = buildLaunchSpec({
    appExe: "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
    nativeIconsSupported: true,
    inspectPort: 45123,
  });
  assert.equal(spec.command, "/usr/bin/open");
  assert.equal(spec.usesLaunchServices, true);
  assert.equal(spec.inspectPort, 45123);
  assert.deepEqual(spec.args, [
    "-a",
    "/Applications/Antigravity.app",
    "--args",
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0",
    "--inspect=127.0.0.1:45123",
  ]);

  const fallbackSpec = buildLaunchSpec({
    appExe: "/usr/local/bin/Antigravity",
    nativeIconsSupported: true,
    inspectPort: 45123,
  });
  assert.equal(fallbackSpec.command, "/usr/local/bin/Antigravity");
  assert.equal(fallbackSpec.usesLaunchServices, false);

  let calls = 0;
  const ws = await discoverInspectorEndpoint(45123, {
    attempts: 3,
    delayMs: 1,
    fetchImpl: async () => {
      calls++;
      if (calls < 2) throw Error("ECONNREFUSED");
      return {
        ok: true,
        json: async () => [
          { webSocketDebuggerUrl: "ws://127.0.0.1:45123/abc-uuid" },
        ],
      };
    },
  });
  assert.equal(ws, "ws://127.0.0.1:45123/abc-uuid");

  const helperPlist = renderHelperPlist({
    appExe: "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
    runtimeDir: "/Users/test/Library/Application Support/antigravity-plugin/runtime",
  });
  assert.ok(helperPlist.includes("<key>LimitLoadToSessionType</key>"));
  assert.ok(helperPlist.includes("<string>Aqua</string>"));
  assert.ok(helperPlist.includes("<key>ProcessType</key>"));
  assert.ok(helperPlist.includes("<string>Interactive</string>"));
});

test("macOS openPermission only invokes /usr/bin/open with allowlisted System Settings URLs", async () => {
  const calls = [];
  const fakeRun = async (bin, args) => {
    calls.push([bin, args]);
  };
  await macosComputerUse.openPermission("accessibility", fakeRun);
  await macosComputerUse.openPermission("screenRecording", fakeRun);
  assert.deepEqual(calls, [
    [
      "/usr/bin/open",
      [
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
      ],
    ],
    [
      "/usr/bin/open",
      [
        "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
      ],
    ],
  ]);
  await assert.rejects(
    () => macosComputerUse.openPermission("unknown", fakeRun),
    /invalidAction/,
  );
});

test("native-mcp detects antigravity-plugin-computer-use from Redux mcpServerStatesApi", async () => {
  const vm = require("node:vm");
  const source = await fs.readFile(
    path.join(__dirname, "../common/native-mcp.js"),
    "utf8",
  );
  const root = {
    __reactContainer$test: {
      current: {
        memoizedProps: {
          value: {
            store: {
              getState: () => ({
                mcpServerStatesApi: {
                  queries: {
                    all: {
                      data: {
                        isInitialized: true,
                        states: [
                          {
                            spec: {
                              serverName: "antigravity-plugin-computer-use",
                            },
                            status: 2,
                          },
                        ],
                      },
                    },
                  },
                },
              }),
            },
          },
        },
      },
    },
  };
  const context = {
    document: {
      getElementById: () => root,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  assert.deepEqual({ ...context.__AGNativeMcp.status() }, {
    available: true,
    detected: true,
  });
});

test("planning-language global rule updates and cleans up without touching user content", async (t) => {
  const rule = require("../common/planning-language-rule.cjs");
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-rule-home-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const geminiFile = path.join(home, ".gemini", "GEMINI.md");
  await fs.mkdir(path.dirname(geminiFile), { recursive: true });
  await fs.writeFile(geminiFile, "# User Custom Rules\nKeep code clean.\n");

  // Default: planning/status language only (zero extra tool calls / zero first-turn latency)
  const zhRes = await rule.sync({ enabled: true, language: "zh", home });
  assert.equal(zhRes.changed, true);
  let text = await fs.readFile(geminiFile, "utf8");
  assert.ok(text.includes("# User Custom Rules"));
  assert.ok(text.includes("Simplified Chinese (简体中文)"));
  assert.ok(text.includes("`toolSummary`"));
  assert.ok(text.includes("<CONTEXT_SUMMARY>"));
  assert.ok(text.includes("<SYSTEM_MESSAGE>"));
  assert.ok(!text.includes("ConversationService/UpdateConversation"));
  assert.ok(!text.includes("conversations` skill"));

  // Opt-in title sync: inlines direct curl call, skips trivial/short Q&A, never mentions conversations skill
  const zhTitleRes = await rule.sync({
    enabled: true,
    syncTitle: true,
    language: "zh",
    home,
  });
  assert.equal(zhTitleRes.changed, true);
  text = await fs.readFile(geminiFile, "utf8");
  assert.ok(text.includes("Simplified Chinese (简体中文)"));
  assert.ok(text.includes("ConversationService/UpdateConversation"));
  assert.ok(text.includes("$ANTIGRAVITY_CONVERSATION_ID"));
  assert.ok(text.includes("skip trivial greetings"));
  assert.ok(!text.includes("conversations` skill"));

  const twRes = await rule.sync({
    enabled: true,
    syncTitle: true,
    language: "zh-TW",
    home,
  });
  assert.equal(twRes.changed, true);
  text = await fs.readFile(geminiFile, "utf8");
  assert.ok(text.includes("# User Custom Rules"));
  assert.ok(text.includes("Traditional Chinese (繁體中文, Taiwan usage)"));
  assert.ok(text.includes("ConversationService/UpdateConversation"));
  assert.ok(!text.includes("Simplified Chinese"));

  // Independent title-only mode works even when planning sync is disabled
  const titleOnlyRes = await rule.sync({
    enabled: false,
    syncTitle: true,
    language: "zh",
    home,
  });
  assert.equal(titleOnlyRes.changed, true);
  text = await fs.readFile(geminiFile, "utf8");
  assert.ok(!text.includes("update_steps"));
  assert.ok(text.includes("ConversationService/UpdateConversation"));

  const offRes = await rule.sync({
    enabled: false,
    syncTitle: false,
    language: "zh-TW",
    home,
  });
  assert.equal(offRes.changed, true);
  text = await fs.readFile(geminiFile, "utf8");
  assert.equal(text, "# User Custom Rules\nKeep code clean.\n");
});

test("computer-use guide link targets L245T/antigravity-plugin and localized docs exist", async () => {
  const repoRoot = path.join(__dirname, "..");
  const cuSettings = await fs.readFile(
    path.join(repoRoot, "common", "computer-use-settings.js"),
    "utf8",
  );
  assert.ok(
    cuSettings.includes(
      "https://github.com/L245T/antigravity-plugin/blob/main/",
    ),
  );
  assert.ok(cuSettings.includes("docs/COMPUTER_USE.md"));
  assert.ok(cuSettings.includes("docs/en/COMPUTER_USE.md"));
  assert.ok(cuSettings.includes("docs/zh-TW/COMPUTER_USE.md"));
  assert.ok(!cuSettings.includes("Riccardo-Vecchi/antigravity-plugin"));

  const localizedDocs = [
    "COMPUTER_USE.md",
    "BROWSER_USE.md",
    "CONFIGURATION.md",
    "CONTEXT_BUDGET.md",
    "LIBRARY.md",
    "UPDATES.md",
    "PRIVACY.md",
  ];
  for (const name of localizedDocs) {
    await fs.access(path.join(repoRoot, "docs", name));
    await fs.access(path.join(repoRoot, "docs", "en", name));
    await fs.access(path.join(repoRoot, "docs", "zh-TW", name));
  }
  await fs.access(path.join(repoRoot, "README.md"));
  await fs.access(path.join(repoRoot, "README.en.md"));
  await fs.access(path.join(repoRoot, "README.zh-TW.md"));
  await fs.access(path.join(repoRoot, "macos", "README.md"));
  await fs.access(path.join(repoRoot, "macos", "README.en.md"));
  await fs.access(path.join(repoRoot, "macos", "README.zh-TW.md"));
});

test("macOS native controller uses monochrome template images for menu bar tray icons", async () => {
  const { installNativeController } = require("../macos/native-controller.cjs");
  const src = installNativeController.toString();
  assert.ok(src.includes("trayTemplate.png"));
  assert.ok(src.includes("setTemplateImage(true)"));
  assert.ok(src.includes("scaleFactor: 2"));
});

test("macOS bootstrap installs runtime once, skips when up-to-date, and never downgrades newer runtime", async (t) => {
  const bootstrap = require("../macos/bootstrap.cjs");
  const root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), "agpa-bootstrap-")),
  );
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const repoRoot = path.join(__dirname, "..");
  const configDir = path.join(root, "config");
  const home = path.join(root, "home");
  const calls = [];
  const fakeExec = (cmd, args) => {
    calls.push([cmd, ...args]);
    return { status: 0 };
  };

  // 1. Fresh install deploys runtime, installation.json, and LaunchAgent plist
  const first = bootstrap.syncRuntime({
    sourceDir: repoRoot,
    configDir,
    appExe: "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
    home,
    sourceKind: "bundle",
    manageLaunchd: true,
    execRunner: fakeExec,
  });
  assert.equal(first.synced, true);
  assert.equal(first.reason, "fresh-install");
  await fs.access(path.join(configDir, "runtime", "macos", "launcher.cjs"));
  await fs.access(
    path.join(
      home,
      "Library",
      "LaunchAgents",
      "com.antigravity-plugin.helper.plist",
    ),
  );

  // 2. Second launch with identical payload is a fast no-op
  const second = bootstrap.syncRuntime({
    sourceDir: repoRoot,
    configDir,
    appExe: "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
    home,
    sourceKind: "bundle",
    manageLaunchd: true,
    execRunner: fakeExec,
  });
  assert.equal(second.synced, false);
  assert.equal(second.reason, "up-to-date");

  // 3. Simulate in-app Plugin Update to a newer version (9.9.9) -> older bundle must NOT downgrade it
  const versionsFile = path.join(configDir, "runtime", "common", "versions.cjs");
  const versionsText = await fs.readFile(versionsFile, "utf8");
  await fs.writeFile(
    versionsFile,
    versionsText.replace(/suite:\s*["'][^"']+["']/, 'suite: "9.9.9"'),
  );
  const third = bootstrap.syncRuntime({
    sourceDir: repoRoot,
    configDir,
    appExe: "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
    home,
    sourceKind: "bundle",
    manageLaunchd: true,
    execRunner: fakeExec,
  });
  assert.equal(third.synced, false);
  assert.equal(third.reason, "installed-newer");
});

test("macOS desktop controller notifies once when Antigravity runs without remote debugging", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-macos-notify-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const configDir = path.join(home, "config");
  const notifications = [];
  let psStdout =
    "  555 /Applications/Antigravity.app/Contents/MacOS/Antigravity\n" +
    "  556 /Applications/Antigravity.app/Contents/MacOS/Antigravity --type=renderer\n";
  const realNow = Date.now;
  let now = 1_700_000_000_000;
  Date.now = () => now;
  t.after(() => {
    Date.now = realNow;
  });

  const controller = createController({
    paths: { configDir, profileDir: path.join(home, "profile") },
    home,
    runProgram: async (exe, args) => {
      if (exe === "/bin/ps") return { stdout: psStdout };
      if (exe === "/usr/bin/osascript") {
        notifications.push(args[1]);
        return { stdout: "" };
      }
      throw Error(`unexpected exec: ${exe}`);
    },
  });
  await controller.initialize();
  await controller.setLanguage("zh");

  // First detection starts the 6-second grace timer without notifying yet
  assert.equal(await controller.checkMissingDebugPort(), false);
  assert.equal(notifications.length, 0);

  // After 7 seconds, notification fires once with Cmd+Q & Antigravity (Customized) guidance
  now += 7000;
  assert.equal(await controller.checkMissingDebugPort(), true);
  assert.equal(notifications.length, 1);
  assert.match(notifications[0], /Cmd\+Q/);
  assert.match(notifications[0], /Antigravity \(Customized\)/);

  // Same PID is deduplicated
  now += 10000;
  assert.equal(await controller.checkMissingDebugPort(), false);
  assert.equal(notifications.length, 1);

  // Process with --remote-debugging-port is ignored
  psStdout =
    "  777 /Applications/Antigravity.app/Contents/MacOS/Antigravity --remote-debugging-port=0\n";
  now += 10000;
  assert.equal(await controller.checkMissingDebugPort(), false);
  assert.equal(notifications.length, 1);
});

test("macOS launcher detects host executable replacement (dev/ino change) for TCC identity refresh", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-macos-exe-id-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const exe = path.join(dir, "Antigravity");
  await fs.writeFile(exe, "v1");
  const id1 = await captureExeIdentity(exe);
  assert.ok(id1 && id1.ino > 0);
  assert.equal(hasExeIdentityChanged(id1, id1), false);
  assert.equal(hasExeIdentityChanged(id1, null), false);

  // Replace via unlink + recreate (simulating Squirrel/ShipIt bundle swap)
  const tmp = path.join(dir, "Antigravity.new");
  await fs.writeFile(tmp, "v2-updated");
  await fs.rename(tmp, exe);
  const id2 = await captureExeIdentity(exe);
  assert.ok(id2);
  assert.equal(hasExeIdentityChanged(id1, id2), true);

  // Missing file returns null safely without triggering false restart
  const missing = await captureExeIdentity(path.join(dir, "missing"));
  assert.equal(missing, null);
  assert.equal(hasExeIdentityChanged(id1, missing), false);
});
