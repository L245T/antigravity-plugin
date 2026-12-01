"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const HELPER_LABEL = "com.antigravity-plugin.helper";

function compareSemver(a, b) {
  const pa = String(a || "0.0.0")
    .split("-")[0]
    .split(".")
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b || "0.0.0")
    .split("-")[0]
    .split(".")
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function readSuiteVersion(dir) {
  try {
    const file = path.join(dir, "common", "versions.cjs");
    const src = fs.readFileSync(file, "utf8");
    const m = /suite\s*:\s*["']([^"']+)["']/.exec(src);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function manifestEntries(sourceDir) {
  const manifestPath = path.join(sourceDir, "common", "distribution.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const entries = [...manifest.common, ...manifest.macos];
  const mappings = Object.entries(manifest.mappings || {});
  return entries.map((rel) => {
    const mapping = mappings.find(([prefix]) => rel.startsWith(prefix));
    const outRel = mapping ? mapping[1] + rel.slice(mapping[0].length) : rel;
    return {
      rel,
      outRel,
      src: path.join(sourceDir, rel),
      bundledSrc: path.join(sourceDir, outRel),
    };
  });
}

function resolveSourceFile(item) {
  if (fs.existsSync(item.src)) return item.src;
  if (fs.existsSync(item.bundledSrc)) return item.bundledSrc;
  return null;
}

function computeSourceFingerprint(sourceDir) {
  const hash = crypto.createHash("sha256");
  const items = manifestEntries(sourceDir);
  for (const item of items) {
    const file = resolveSourceFile(item);
    if (!file) throw Error(`Missing source file: ${item.outRel}`);
    hash.update(item.outRel + "\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function atomicWrite(file, content, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, { mode });
  fs.renameSync(tmp, file);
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
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
</dict>
</plist>
`;
}

function shouldSyncRuntime({
  sourceDir,
  runtimeDir,
  stateFile,
  sourceKind = "bundle",
}) {
  const launcherExists = fs.existsSync(
    path.join(runtimeDir, "macos", "launcher.cjs"),
  );
  if (!launcherExists) return { sync: true, reason: "fresh-install" };
  const sourceVersion = readSuiteVersion(sourceDir);
  const installedVersion = readSuiteVersion(runtimeDir);
  if (sourceVersion && installedVersion) {
    const cmp = compareSemver(sourceVersion, installedVersion);
    if (cmp < 0 && sourceKind === "bundle") {
      // Never downgrade a runtime that was already upgraded via in-app Plugin Updates.
      return { sync: false, reason: "installed-newer" };
    }
    if (cmp > 0) return { sync: true, reason: "version-upgrade" };
  }
  const currentFingerprint = computeSourceFingerprint(sourceDir);
  const saved = readJsonSafe(stateFile);
  if (!saved || saved.fingerprint !== currentFingerprint) {
    return {
      sync: true,
      reason: "content-changed",
      fingerprint: currentFingerprint,
    };
  }
  return { sync: false, reason: "up-to-date", fingerprint: currentFingerprint };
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

  if (decision.sync) {
    const existingLauncher = path.join(runtimeDir, "macos", "launcher.cjs");
    if (fs.existsSync(existingLauncher)) {
      execRunner(appExe, [existingLauncher, "--stop"], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        stdio: "ignore",
        timeout: 5000,
      });
    }
    for (const item of manifestEntries(sourceDir)) {
      const src = resolveSourceFile(item);
      if (!src) throw Error(`Missing source file: ${item.outRel}`);
      const dst = path.join(runtimeDir, item.outRel);
      fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
      fs.copyFileSync(src, dst);
      fs.chmodSync(dst, item.outRel.endsWith(".sh") ? 0o700 : 0o600);
    }
    const fingerprint =
      decision.fingerprint || computeSourceFingerprint(sourceDir);
    atomicWrite(
      stateFile,
      JSON.stringify(
        {
          version: 1,
          suite: readSuiteVersion(sourceDir),
          fingerprint,
          sourceKind,
          syncedAt: new Date().toISOString(),
        },
        null,
        2,
      ) + "\n",
      0o600,
    );
  }

  atomicWrite(
    path.join(configDir, "installation.json"),
    JSON.stringify(
      {
        version: 1,
        appExe,
        nativeIconsSupported: true,
        runtimeDir,
      },
      null,
      2,
    ) + "\n",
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
    const uid =
      typeof process.getuid === "function" ? String(process.getuid()) : "";
    if (uid) {
      execRunner("launchctl", ["bootout", `gui/${uid}`, plistFile], {
        stdio: "ignore",
        timeout: 5000,
      });
    }
    atomicWrite(plistFile, renderHelperPlist({ appExe, runtimeDir }), 0o644);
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

  return { synced: decision.sync, plistUpdated: manageLaunchd, reason: decision.reason, runtimeDir };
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
    path.join(os.homedir(), "Library", "Application Support", "antigravity-plugin");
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
  compareSemver,
  readSuiteVersion,
  computeSourceFingerprint,
  shouldSyncRuntime,
  syncRuntime,
  renderHelperPlist,
};
