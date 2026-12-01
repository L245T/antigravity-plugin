"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const core = require("../common/bootstrap-core.cjs");

const PLATFORM_KEY = "linux";
const MARKER_REL_PATH = "common/daemon.cjs";
const SERVICE_NAME = "antigravity-plugin.service";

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
  const dataHome =
    env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME)
      ? env.XDG_DATA_HOME
      : path.join(home, ".local", "share");
  const configHome =
    env.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME)
      ? env.XDG_CONFIG_HOME
      : path.join(home, ".config");
  return {
    runtimeDir: path.join(dataHome, "antigravity-plugin"),
    configDir: path.join(configHome, "antigravity-plugin"),
    unitDir: path.join(configHome, "systemd", "user"),
  };
}

function renderSystemdUnit({ nodeBin, runtimeDir }) {
  return `[Unit]
Description=Local icons and colors for Antigravity projects

[Service]
Type=simple
ExecStart=${nodeBin} ${path.join(runtimeDir, "common", "daemon.cjs")}
WorkingDirectory=${runtimeDir}
Restart=on-failure
RestartSec=4
UMask=0077
NoNewPrivileges=yes
TimeoutStopSec=8

[Install]
WantedBy=default.target
`;
}

function syncRuntime({
  sourceDir,
  runtimeDir,
  configDir,
  unitDir,
  nodeBin = process.execPath,
  sourceKind = "bundle",
  recordSource = false,
  manageSystemd = true,
  execRunner = spawnSync,
}) {
  const stateFile = path.join(configDir, "bootstrap-state.json");
  const installFile = path.join(configDir, "installation.json");
  const existingInstall = core.readJsonSafe(installFile) || {};
  const resolvedUnitDir =
    unitDir || path.join(path.dirname(configDir), "systemd", "user");
  const unitFile = path.join(resolvedUnitDir, SERVICE_NAME);
  const decision = shouldSyncRuntime({
    sourceDir,
    runtimeDir,
    stateFile,
    sourceKind,
  });
  const unitMissing = manageSystemd && !fs.existsSync(unitFile);
  const installMissing = !fs.existsSync(installFile);

  if (!decision.sync && !unitMissing && !installMissing && !recordSource) {
    return {
      synced: false,
      unitUpdated: false,
      reason: decision.reason,
      runtimeDir,
    };
  }

  fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(runtimeDir, { recursive: true, mode: 0o700 });

  if (decision.sync) {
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
    runtimeDir,
    nodeBin,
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
    execRunner(nodeBin, [receiptCli, "receipt", runtimeDir], {
      stdio: "ignore",
      timeout: 8000,
    });
  }

  if (manageSystemd) {
    if (unitMissing) {
      fs.mkdirSync(resolvedUnitDir, { recursive: true, mode: 0o755 });
      core.atomicWrite(
        unitFile,
        renderSystemdUnit({ nodeBin, runtimeDir }),
        0o644,
      );
    }
    execRunner("systemctl", ["--user", "daemon-reload"], {
      stdio: "ignore",
      timeout: 8000,
    });
    execRunner("systemctl", ["--user", "enable", SERVICE_NAME], {
      stdio: "ignore",
      timeout: 8000,
    });
    if (decision.sync || unitMissing) {
      const prepareReload = path.join(runtimeDir, "common", "prepare-reload.cjs");
      const active = execRunner(
        "systemctl",
        ["--user", "is-active", "--quiet", SERVICE_NAME],
        { stdio: "ignore", timeout: 5000 },
      );
      if (active && active.status === 0 && fs.existsSync(prepareReload)) {
        execRunner(nodeBin, [prepareReload], {
          stdio: "ignore",
          timeout: 8000,
        });
      }
      execRunner("systemctl", ["--user", "restart", SERVICE_NAME], {
        stdio: "ignore",
        timeout: 10000,
      });
      if (fs.existsSync(prepareReload)) {
        execRunner(nodeBin, [prepareReload, "--restore"], {
          stdio: "ignore",
          timeout: 8000,
        });
      }
    }
  }

  return {
    synced: decision.sync,
    unitUpdated: unitMissing,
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
  const unitDir = getArg("--unit-dir") || defaults.unitDir;
  const nodeBin = getArg("--node-bin") || process.execPath;
  const sourceKind = getArg("--source-kind") || "bundle";
  const recordSource = args.includes("--record-source");
  const noSystemd = args.includes("--no-systemd");
  syncRuntime({
    sourceDir,
    runtimeDir,
    configDir,
    unitDir,
    nodeBin,
    sourceKind,
    recordSource,
    manageSystemd: !noSystemd,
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
  renderSystemdUnit,
  syncRuntime,
  defaultDirs,
};
