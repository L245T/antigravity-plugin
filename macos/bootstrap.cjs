"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const core = require("../common/bootstrap-core.cjs");

const HELPER_LABEL = "com.antigravity-plugin.helper";
const PLATFORM_KEY = "macos";
const MARKER_REL_PATH = "macos/launcher.cjs";

function computeSourceFingerprint(sourceDir) {
  return core.computeSourceFingerprint(sourceDir, PLATFORM_KEY);
}

function shouldSyncRuntime({
  sourceDir,
  runtimeDir,
  stateFile,
  sourceKind = "bundle",
}) {
  return core.shouldSyncRuntime({
    sourceDir,
    runtimeDir,
    stateFile,
    platformKey: PLATFORM_KEY,
    markerRelPath: MARKER_REL_PATH,
    sourceKind,
  });
}

function renderHelperPlist({ appExe, runtimeDir }) {
  const esc = (v) =>
    String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${HELPER_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${esc(appExe)}</string>
    <string>${esc(path.join(runtimeDir, "macos", "launcher.cjs"))}</string>
    <string>--watch</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>ELECTRON_RUN_AS_NODE</key>
    <string>1</string>
  </dict>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
</dict>
</plist>
`;
}

function syncRuntime({
  sourceDir,
  configDir,
  appExe,
  home = os.homedir(),
  sourceKind = "bundle",
  manageLaunchd = true,
  execRunner = spawnSync,
}) {
  const runtimeDir = path.join(configDir, "runtime");
  const stateFile = path.join(configDir, "bootstrap-state.json");
  const decision = shouldSyncRuntime({
    sourceDir,
    runtimeDir,
    stateFile,
    sourceKind,
  });
  const plistFile = path.join(
    home,
    "Library",
    "LaunchAgents",
    `${HELPER_LABEL}.plist`,
  );
  const plistMissing = manageLaunchd && !fs.existsSync(plistFile);

  if (!decision.sync && !plistMissing) {
    return { synced: false, reason: decision.reason, runtimeDir };
  }

  fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(runtimeDir, { recursive: true, mode: 0o700 });

  const uid =
    manageLaunchd && typeof process.getuid === "function"
      ? String(process.getuid())
      : "";
  let reloadPrepared = false;
  let launchdBootedOut = false;
  if (decision.sync) {
    const existingLauncher = path.join(runtimeDir, "macos", "launcher.cjs");
    const prepareReload = path.join(runtimeDir, "common", "prepare-reload.cjs");
    if (fs.existsSync(existingLauncher)) {
      if (fs.existsSync(prepareReload)) {
        execRunner(appExe, [prepareReload], {
          env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
          stdio: "ignore",
          timeout: 8000,
        });
        reloadPrepared = true;
      }
      // Unload launchd KeepAlive BEFORE stopping the old daemon so launchd cannot
      // respawn an intermediate daemon that would destroy the preserved Gemini webview.
      if (uid && fs.existsSync(plistFile)) {
        execRunner("launchctl", ["bootout", `gui/${uid}`, plistFile], {
          stdio: "ignore",
          timeout: 5000,
        });
        launchdBootedOut = true;
      }
      execRunner(appExe, [existingLauncher, "--stop"], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        stdio: "ignore",
        timeout: 5000,
      });
    }
    core.copyManifestFiles({ sourceDir, runtimeDir, platformKey: PLATFORM_KEY });
    const fingerprint =
      decision.fingerprint || computeSourceFingerprint(sourceDir);
    core.writeBootstrapState({
      stateFile,
      sourceDir,
      fingerprint,
      sourceKind,
      platformKey: PLATFORM_KEY,
    });
  }

  const existingInstall =
    core.readJsonSafe(path.join(configDir, "installation.json")) || {};
  const nextInstall = {
    version: 1,
    appExe,
    nativeIconsSupported: true,
    runtimeDir,
  };
  if (sourceKind === "source" && sourceDir) {
    nextInstall.sourceDir = path.resolve(sourceDir);
    nextInstall.sourceKind = "source";
  } else if (existingInstall.sourceDir) {
    nextInstall.sourceDir = existingInstall.sourceDir;
    if (existingInstall.sourceKind)
      nextInstall.sourceKind = existingInstall.sourceKind;
  }
  core.atomicWrite(
    path.join(configDir, "installation.json"),
    JSON.stringify(nextInstall, null, 2) + "\n",
    0o600,
  );

  const receiptCli = path.join(runtimeDir, "common", "plugin-update-cli.cjs");
  if (decision.sync && fs.existsSync(receiptCli)) {
    execRunner(appExe, [receiptCli, "receipt", runtimeDir], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: "ignore",
      timeout: 8000,
    });
  }

  if (manageLaunchd) {
    if (uid && !launchdBootedOut) {
      execRunner("launchctl", ["bootout", `gui/${uid}`, plistFile], {
        stdio: "ignore",
        timeout: 5000,
      });
    }
    core.atomicWrite(
      plistFile,
      renderHelperPlist({ appExe, runtimeDir }),
      0o644,
    );
    if (uid) {
      const boot = execRunner(
        "launchctl",
        ["bootstrap", `gui/${uid}`, plistFile],
        { stdio: "ignore", timeout: 5000 },
      );
      if (boot && boot.status !== 0) {
        execRunner("launchctl", ["load", "-w", plistFile], {
          stdio: "ignore",
          timeout: 5000,
        });
      }
    }
  }

  if (reloadPrepared) {
    const restoreReload = path.join(runtimeDir, "common", "prepare-reload.cjs");
    if (fs.existsSync(restoreReload)) {
      execRunner(appExe, [restoreReload, "--restore"], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        stdio: "ignore",
        timeout: 8000,
      });
    }
  }

  return {
    synced: decision.sync,
    plistUpdated: manageLaunchd,
    reason: decision.reason,
    runtimeDir,
  };
}

function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : "";
  };
  const sourceDir = getArg("--source") || path.join(__dirname, "..");
  const appExe = getArg("--app-exe") || process.execPath;
  const sourceKind = getArg("--source-kind") || "bundle";
  const configDir =
    getArg("--config-dir") ||
    path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "antigravity-plugin",
    );
  const noLaunchd = args.includes("--no-launchd");
  syncRuntime({
    sourceDir,
    configDir,
    appExe,
    sourceKind,
    manageLaunchd: !noLaunchd,
  });
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error?.message || String(error));
    process.exitCode = 1;
  }
}

module.exports = {
  compareSemver: core.compareSemver,
  readSuiteVersion: core.readSuiteVersion,
  computeSourceFingerprint,
  shouldSyncRuntime,
  syncRuntime,
  renderHelperPlist,
};
