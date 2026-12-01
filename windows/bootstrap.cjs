"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const core = require("../common/bootstrap-core.cjs");

const PLATFORM_KEY = "windows";
const MARKER_REL_PATH = "windows/launcher.cjs";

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

function defaultDirs(env = process.env, home = os.homedir()) {
  const localAppData =
    env.LOCALAPPDATA || path.join(home, "AppData", "Local");
  const appData = env.APPDATA || path.join(home, "AppData", "Roaming");
  return {
    runtimeDir: path.join(localAppData, "antigravity-plugin"),
    configDir: path.join(appData, "antigravity-plugin"),
  };
}

function syncRuntime({
  sourceDir,
  runtimeDir,
  configDir,
  appExe,
  nativeIconsSupported,
  sourceKind = "bundle",
  recordSource = false,
  execRunner = spawnSync,
}) {
  const stateFile = path.join(configDir, "bootstrap-state.json");
  const installFile = path.join(configDir, "installation.json");
  const existingInstall = core.readJsonSafe(installFile) || {};
  const decision = shouldSyncRuntime({
    sourceDir,
    runtimeDir,
    stateFile,
    sourceKind,
  });
  const installMissing = !fs.existsSync(installFile);

  if (!decision.sync && !installMissing && !recordSource) {
    return { synced: false, reason: decision.reason, runtimeDir };
  }

  fs.mkdirSync(configDir, { recursive: true });
  fs.mkdirSync(runtimeDir, { recursive: true });

  const nodeEnv = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };

  if (decision.sync) {
    const existingLauncher = path.join(runtimeDir, "windows", "launcher.cjs");
    if (fs.existsSync(existingLauncher)) {
      const prepareReload = fs.existsSync(
        path.join(sourceDir, "common", "prepare-reload.cjs"),
      )
        ? path.join(sourceDir, "common", "prepare-reload.cjs")
        : path.join(runtimeDir, "common", "prepare-reload.cjs");
      if (fs.existsSync(prepareReload)) {
        execRunner(appExe, [prepareReload], {
          env: nodeEnv,
          stdio: "ignore",
          timeout: 8000,
          windowsHide: true,
        });
      }
      execRunner(appExe, [existingLauncher, "--stop"], {
        env: nodeEnv,
        stdio: "ignore",
        timeout: 5000,
        windowsHide: true,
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

  const nextInstall = {
    version: 1,
    appExe: appExe || existingInstall.appExe,
    nativeIconsSupported:
      typeof nativeIconsSupported === "boolean"
        ? nativeIconsSupported
        : existingInstall.nativeIconsSupported !== false,
    runtimeDir,
  };
  if (recordSource) {
    nextInstall.sourceDir = path.resolve(sourceDir);
    nextInstall.sourceKind = sourceKind;
  } else if (existingInstall.sourceDir) {
    nextInstall.sourceDir = existingInstall.sourceDir;
    if (existingInstall.sourceKind) {
      nextInstall.sourceKind = existingInstall.sourceKind;
    }
  }
  core.atomicWrite(
    installFile,
    JSON.stringify(nextInstall, null, 2) + "\n",
    0o600,
  );

  const receiptCli = path.join(runtimeDir, "common", "plugin-update-cli.cjs");
  if (decision.sync && fs.existsSync(receiptCli)) {
    execRunner(appExe, [receiptCli, "receipt", runtimeDir], {
      env: nodeEnv,
      stdio: "ignore",
      timeout: 8000,
      windowsHide: true,
    });
  }

  return {
    synced: decision.sync,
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
  const defaults = defaultDirs();
  const sourceDir = getArg("--source") || path.join(__dirname, "..");
  const runtimeDir = getArg("--runtime-dir") || defaults.runtimeDir;
  const configDir = getArg("--config-dir") || defaults.configDir;
  const appExe = getArg("--app-exe") || process.execPath;
  const sourceKind = getArg("--source-kind") || "bundle";
  const nativeIconsRaw = getArg("--native-icons");
  const nativeIconsSupported =
    nativeIconsRaw === "false"
      ? false
      : nativeIconsRaw === "true"
        ? true
        : undefined;
  const recordSource = args.includes("--record-source");
  syncRuntime({
    sourceDir,
    runtimeDir,
    configDir,
    appExe,
    nativeIconsSupported,
    sourceKind,
    recordSource,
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
  defaultDirs,
};
