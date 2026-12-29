#!/usr/bin/env node
"use strict";

// Detached cross-platform Antigravity graceful close & plugin-aware relaunch script,
// plus host-process file snapshot/diff helpers to detect when hot reload / hot update
// requires restarting the Antigravity Electron host app.

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");
const { getPaths } = require("./platform-paths.cjs");
const { rotateLogFile } = require("./cache-maintenance.cjs");

const execFileAsync = promisify(execFile);

const HOST_RESTART_FILES_BY_PLATFORM = Object.freeze({
  darwin: Object.freeze([
    "macos/native-controller.cjs",
    "macos/native-attach.cjs",
    "macos/launcher.cjs",
    "macos/start.sh",
  ]),
  win32: Object.freeze([
    "windows/native-controller.cjs",
    "windows/native-attach.cjs",
    "windows/launcher.cjs",
    "windows/start.ps1",
  ]),
  linux: Object.freeze(["linux/start.sh", "linux/installation.cjs"]),
});

function hostRestartFilesForPlatform(platform = process.platform) {
  return HOST_RESTART_FILES_BY_PLATFORM[platform] || [];
}

function hashFileSync(filePath) {
  try {
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4 * 1024 * 1024) {
      return null;
    }
    return crypto
      .createHash("sha256")
      .update(fs.readFileSync(filePath))
      .digest("hex");
  } catch {
    return null;
  }
}

function snapshotHostFiles(rootDir, platform = process.platform) {
  const out = {};
  if (!rootDir) return out;
  for (const rel of hostRestartFilesForPlatform(platform)) {
    out[rel] = hashFileSync(path.join(rootDir, ...rel.split("/")));
  }
  return out;
}

function diffHostSnapshots(before = {}, after = {}) {
  const keys = new Set([
    ...Object.keys(before || {}),
    ...Object.keys(after || {}),
  ]);
  const changed = [];
  for (const key of keys) {
    if ((before?.[key] ?? null) !== (after?.[key] ?? null)) {
      changed.push(key);
    }
  }
  return changed.sort();
}

function isLinuxAntigravityPidSync(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try {
    const raw = fs.readFileSync(`/proc/${pid}/cmdline`);
    const cmd = raw.toString("utf8").replace(/\0+/g, " ").trim();
    if (!cmd) return false;
    if (
      /app-restart\.cjs|daemon\.cjs|launcher\.cjs|plugin-update-worker\.cjs|--type=/.test(
        cmd,
      )
    )
      return false;
    const envRaw = fs.readFileSync(`/proc/${pid}/environ`, "utf8");
    if (envRaw.includes("ELECTRON_RUN_AS_NODE=1")) return false;
    let base = "";
    try {
      base = path.basename(fs.readlinkSync(`/proc/${pid}/exe`)).toLowerCase();
    } catch {}
    return base === "antigravity" || /\bantigravity(?:\.appimage)?\b/i.test(cmd);
  } catch {
    return false;
  }
}

function findLinuxHostPidSync(configDir) {
  if (configDir) {
    try {
      const saved = JSON.parse(
        fs.readFileSync(
          path.join(configDir, "host-restart-baseline.json"),
          "utf8",
        ),
      );
      if (
        saved?.version === 1 &&
        saved.platform === "linux" &&
        Number.isInteger(saved.pid) &&
        isLinuxAntigravityPidSync(saved.pid)
      ) {
        return saved.pid;
      }
    } catch {}
  }
  try {
    const entries = fs.readdirSync("/proc");
    const pids = [];
    for (const name of entries) {
      if (!/^\d+$/.test(name)) continue;
      const pid = Number(name);
      if (isLinuxAntigravityPidSync(pid)) pids.push(pid);
    }
    pids.sort((a, b) => a - b);
    return pids[0] || null;
  } catch {
    return null;
  }
}

function readLiveNativeStatus(
  configDir,
  platform = process.platform,
  { linuxHostPidResolver = findLinuxHostPidSync } = {},
) {
  if (!configDir) return null;
  if (platform === "linux") {
    const pid =
      typeof linuxHostPidResolver === "function"
        ? linuxHostPidResolver(configDir)
        : null;
    if (!Number.isInteger(pid) || pid <= 0) return null;
    return { pid, active: true, controllerSha256: null };
  }
  const statusFile =
    platform === "darwin"
      ? path.join(configDir, "macos-native-status.json")
      : platform === "win32"
        ? path.join(configDir, "windows-native-status.json")
        : "";
  if (!statusFile) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(statusFile, "utf8"));
    return {
      pid: Number.isInteger(raw?.pid) && raw.pid > 0 ? raw.pid : null,
      active: Boolean(raw?.active),
      controllerSha256:
        typeof raw?.controllerSha256 === "string" &&
        /^[a-f0-9]{64}$/.test(raw.controllerSha256)
          ? raw.controllerSha256
          : null,
    };
  } catch {
    return null;
  }
}

function readHostPid(configDir, platform = process.platform, opts) {
  return readLiveNativeStatus(configDir, platform, opts)?.pid || null;
}

function writeBaselineFile(baselineFile, payload) {
  try {
    fs.mkdirSync(path.dirname(baselineFile), { recursive: true, mode: 0o700 });
    const tmp = `${baselineFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload) + "\n", { mode: 0o600 });
    fs.renameSync(tmp, baselineFile);
  } catch {}
}

function recordLoadedHostSnapshot({
  configDir,
  rootDir,
  platform = process.platform,
  pid = null,
  controllerSha256 = null,
} = {}) {
  if (!configDir || !rootDir) return null;
  const snapshot = snapshotHostFiles(rootDir, platform);
  const ctrlRel =
    platform === "darwin"
      ? "macos/native-controller.cjs"
      : platform === "win32"
        ? "windows/native-controller.cjs"
        : "";
  if (ctrlRel && controllerSha256) {
    snapshot[ctrlRel] = controllerSha256;
  }
  const resolvedPid =
    Number.isInteger(pid) && pid > 0 ? pid : readHostPid(configDir, platform);
  const baselineFile = path.join(configDir, "host-restart-baseline.json");
  writeBaselineFile(baselineFile, {
    version: 1,
    platform,
    pid: resolvedPid,
    source: "native-attach",
    snapshot,
    updatedAt: Date.now(),
  });
  return snapshot;
}

function loadOrInitHostBaseline({
  configDir,
  rootDir,
  platform = process.platform,
} = {}) {
  const fresh = snapshotHostFiles(rootDir, platform);
  if (!configDir) return fresh;
  const baselineFile = path.join(configDir, "host-restart-baseline.json");
  const hostPid = readHostPid(configDir, platform);
  if (hostPid) {
    try {
      const saved = JSON.parse(fs.readFileSync(baselineFile, "utf8"));
      if (
        saved?.version === 1 &&
        saved.platform === platform &&
        saved.pid === hostPid &&
        saved.snapshot &&
        typeof saved.snapshot === "object"
      ) {
        return saved.snapshot;
      }
    } catch {}
    writeBaselineFile(baselineFile, {
      version: 1,
      platform,
      pid: hostPid,
      source: "daemon-init",
      snapshot: fresh,
      updatedAt: Date.now(),
    });
  }
  return fresh;
}

function evaluateHostRestartState({
  configDir,
  runtimeDir,
  sourceDir = null,
  platform = process.platform,
  fallbackBaseline = null,
  linuxHostPidResolver,
} = {}) {
  const liveStatus = readLiveNativeStatus(configDir, platform, {
    linuxHostPidResolver,
  });
  let baseline = fallbackBaseline;
  if (configDir && liveStatus?.pid) {
    try {
      const saved = JSON.parse(
        fs.readFileSync(
          path.join(configDir, "host-restart-baseline.json"),
          "utf8",
        ),
      );
      if (
        saved?.version === 1 &&
        saved.platform === platform &&
        saved.pid === liveStatus.pid &&
        saved.snapshot &&
        typeof saved.snapshot === "object"
      ) {
        baseline = saved.snapshot;
      }
    } catch {}
  }
  const base = baseline || snapshotHostFiles(runtimeDir, platform);
  const diff = detectHostRestartNeeded(base, runtimeDir, platform, sourceDir);
  const changed = new Set(diff.changedFiles);
  const ctrlRel =
    platform === "darwin"
      ? "macos/native-controller.cjs"
      : platform === "win32"
        ? "windows/native-controller.cjs"
        : "";
  if (ctrlRel && liveStatus?.active) {
    const runtimeSha = hashFileSync(path.join(runtimeDir, ...ctrlRel.split("/")));
    const sourceSha =
      sourceDir && path.resolve(sourceDir) !== path.resolve(runtimeDir)
        ? hashFileSync(path.join(sourceDir, ...ctrlRel.split("/")))
        : null;
    const expectedSha = sourceSha || runtimeSha;
    if (expectedSha && liveStatus.controllerSha256 !== expectedSha) {
      changed.add(ctrlRel);
    }
  }
  const changedFiles = [...changed].sort();
  return { required: changedFiles.length > 0, changedFiles };
}

function isProcessAliveSync(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

function readHostBaselineRecord(configDir, platform = process.platform) {
  if (!configDir) return null;
  try {
    const saved = JSON.parse(
      fs.readFileSync(
        path.join(configDir, "host-restart-baseline.json"),
        "utf8",
      ),
    );
    if (
      saved?.version === 1 &&
      saved.platform === platform &&
      saved.snapshot &&
      typeof saved.snapshot === "object"
    ) {
      return saved;
    }
  } catch {}
  return null;
}

function clearPendingUpdateRestart(configDir) {
  if (!configDir) return null;
  const resultFile = path.join(configDir, "updates", "result.json");
  try {
    const raw = JSON.parse(fs.readFileSync(resultFile, "utf8"));
    if (!raw || typeof raw !== "object" || raw.phase !== "done") return null;
    const hasPending =
      raw.requiresAppRestart === true ||
      raw.requiresFullRestart === true ||
      (Array.isArray(raw.restartFiles) && raw.restartFiles.length > 0);
    if (!hasPending) return null;
    const next = {
      ...raw,
      requiresAppRestart: false,
      requiresFullRestart: false,
      restartFiles: [],
      restartCompletedAt: Date.now(),
    };
    writeBaselineFile(resultFile, next);
    return next;
  } catch {
    return null;
  }
}

function resolveUpdateRestartState({
  configDir,
  runtimeDir,
  sourceDir = null,
  platform = process.platform,
  fallbackBaseline = null,
  updateResult = null,
  linuxHostPidResolver,
  isPidAlive = isProcessAliveSync,
} = {}) {
  const live = evaluateHostRestartState({
    configDir,
    runtimeDir,
    sourceDir,
    platform,
    fallbackBaseline,
    linuxHostPidResolver,
  });
  const hasUpdateFlag = Boolean(
    updateResult?.phase === "done" && updateResult?.requiresAppRestart,
  );
  if (!hasUpdateFlag) {
    return {
      required: live.required,
      fromUpdate: false,
      clearedStaleUpdate: false,
      requiresFullRestart: false,
      changedFiles: live.changedFiles,
      restartFiles: [...live.changedFiles],
    };
  }
  let satisfied = false;
  if (!live.required) {
    const updateAt =
      typeof updateResult.at === "number" && Number.isFinite(updateResult.at)
        ? updateResult.at
        : 0;
    const recordedHostPid =
      Number.isInteger(updateResult.hostPid) && updateResult.hostPid > 0
        ? updateResult.hostPid
        : null;
    const liveStatus = readLiveNativeStatus(configDir, platform, {
      linuxHostPidResolver,
    });
    const currentPid =
      Number.isInteger(liveStatus?.pid) && liveStatus.pid > 0
        ? liveStatus.pid
        : null;
    const baselineRecord = readHostBaselineRecord(configDir, platform);
    const completedFlag =
      typeof updateResult.restartCompletedAt === "number" &&
      updateResult.restartCompletedAt >= updateAt;
    const pidChanged = Boolean(
      recordedHostPid && currentPid && currentPid !== recordedHostPid,
    );
    const recordedPidExited = Boolean(
      recordedHostPid &&
      (!currentPid || currentPid === recordedHostPid) &&
      typeof isPidAlive === "function" &&
      !isPidAlive(recordedHostPid),
    );
    const baselineRefreshedAfterUpdate = Boolean(
      baselineRecord &&
      typeof baselineRecord.updatedAt === "number" &&
      updateAt > 0 &&
      baselineRecord.updatedAt > updateAt &&
      (!currentPid || baselineRecord.pid === currentPid),
    );
    const legacyPidExited = Boolean(
      !recordedHostPid &&
      currentPid &&
      typeof isPidAlive === "function" &&
      !isPidAlive(currentPid),
    );
    satisfied =
      completedFlag ||
      pidChanged ||
      recordedPidExited ||
      baselineRefreshedAfterUpdate ||
      legacyPidExited;
  }
  if (satisfied) {
    clearPendingUpdateRestart(configDir);
    return {
      required: false,
      fromUpdate: false,
      clearedStaleUpdate: true,
      requiresFullRestart: false,
      changedFiles: live.changedFiles,
      restartFiles: [],
    };
  }
  const files = [
    ...new Set([
      ...live.changedFiles,
      ...(Array.isArray(updateResult?.restartFiles)
        ? updateResult.restartFiles
        : []),
    ]),
  ];
  return {
    required: true,
    fromUpdate: true,
    clearedStaleUpdate: false,
    requiresFullRestart: Boolean(updateResult?.requiresFullRestart),
    changedFiles: live.changedFiles,
    restartFiles: files,
  };
}

function detectHostRestartNeeded(
  baseline,
  rootDir,
  platform = process.platform,
  extraDir = null,
) {
  const current = snapshotHostFiles(rootDir, platform);
  const changed = new Set(diffHostSnapshots(baseline, current));
  if (extraDir && path.resolve(extraDir) !== path.resolve(rootDir)) {
    const extraSnap = snapshotHostFiles(extraDir, platform);
    for (const f of diffHostSnapshots(baseline, extraSnap)) {
      changed.add(f);
    }
  }
  const changedFiles = [...changed].sort();
  return { required: changedFiles.length > 0, changedFiles };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveWindowsPowerShell(env = process.env) {
  const sysRoot = env.SystemRoot || env.WINDIR || "C:\\Windows";
  return path.win32.join(
    sysRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
}

function appendLog(configDir, message) {
  if (!configDir) return;
  try {
    fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
    const file = path.join(configDir, "restart.log");
    rotateLogFile(file);
    fs.appendFileSync(
      file,
      `${new Date().toISOString()} [pid:${process.pid}] ${message}\n`,
      { mode: 0o600 },
    );
  } catch {}
}

async function readInstallationRecord(configDir) {
  try {
    const raw = await fsp.readFile(
      path.join(configDir, "installation.json"),
      "utf8",
    );
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

async function isDebugPortAlive(profileDir) {
  if (!profileDir) return false;
  try {
    const raw = await fsp.readFile(
      path.join(profileDir, "DevToolsActivePort"),
      "utf8",
    );
    const port = raw.trim().split(/\r?\n/)[0];
    if (!/^\d{2,5}$/.test(port) || Number(port) > 65535) return false;
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(800),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function listMacGuiPids() {
  try {
    const { stdout } = await execFileAsync("/bin/ps", ["-axo", "pid=,args="], {
      timeout: 4000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const pids = [];
    for (const line of stdout.split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(.+)$/.exec(line);
      if (!m) continue;
      const pid = Number(m[1]);
      const cmd = m[2];
      if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) continue;
      if (!/Antigravity\.app\/Contents\/MacOS\/Antigravity(?:\s|$)/.test(cmd))
        continue;
      if (
        /app-restart\.cjs|daemon\.cjs|launcher\.cjs|plugin-update-worker\.cjs/.test(
          cmd,
        )
      )
        continue;
      pids.push(pid);
    }
    return pids;
  } catch {
    return [];
  }
}

async function listLinuxGuiPids() {
  const pids = [];
  let entries;
  try {
    entries = await fsp.readdir("/proc");
  } catch {
    return pids;
  }
  for (const name of entries) {
    if (!/^\d+$/.test(name)) continue;
    const pid = Number(name);
    if (pid === process.pid) continue;
    try {
      const raw = await fsp.readFile(`/proc/${pid}/cmdline`);
      const cmd = raw.toString("utf8").replace(/\0+/g, " ").trim();
      if (!cmd) continue;
      if (
        /app-restart\.cjs|daemon\.cjs|launcher\.cjs|plugin-update-worker\.cjs|--type=/.test(
          cmd,
        )
      )
        continue;
      const envRaw = await fsp
        .readFile(`/proc/${pid}/environ`, "utf8")
        .catch(() => "");
      if (envRaw.includes("ELECTRON_RUN_AS_NODE=1")) continue;
      const exe = await fsp.readlink(`/proc/${pid}/exe`).catch(() => "");
      const base = path.basename(exe).toLowerCase();
      if (base === "antigravity" || /\bantigravity(?:\.appimage)?\b/i.test(cmd)) {
        pids.push(pid);
      }
    } catch {}
  }
  return pids;
}

async function closeAndWaitMac({ configDir, profileDir, runtimeDir, appExe }) {
  appendLog(configDir, "macOS: requesting graceful quit via osascript");
  await execFileAsync(
    "/usr/bin/osascript",
    ["-e", 'tell application "Antigravity" to quit'],
    { timeout: 6000 },
  ).catch(() => {});

  const deadline = Date.now() + 10000;
  let sentTerm = false;
  while (Date.now() < deadline) {
    const pids = await listMacGuiPids();
    const alivePort = await isDebugPortAlive(profileDir);
    if (pids.length === 0 && !alivePort) break;
    if (!sentTerm && Date.now() > deadline - 2500 && pids.length > 0) {
      sentTerm = true;
      appendLog(configDir, `macOS: sending SIGTERM to remaining GUI PIDs: ${pids.join(",")}`);
      for (const pid of pids) {
        try {
          process.kill(pid, "SIGTERM");
        } catch {}
      }
    }
    await sleep(300);
  }

  // Stop existing launcher/daemon and refresh persistent LaunchAgent so
  // long-running launcher --watch processes pick up updated native-controller.cjs.
  const launcher = path.join(runtimeDir, "macos", "launcher.cjs");
  if (appExe && fs.existsSync(launcher)) {
    await execFileAsync(appExe, [launcher, "--stop"], {
      timeout: 8000,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    }).catch(() => {});
  }
  if (typeof process.getuid === "function") {
    const uid = process.getuid();
    await execFileAsync(
      "/bin/launchctl",
      ["kickstart", "-k", `gui/${uid}/com.antigravity-plugin.helper`],
      { timeout: 6000 },
    ).catch(() => {});
  }
}

async function relaunchMac({ configDir, runtimeDir, appExe }) {
  const launcher = path.join(runtimeDir, "macos", "launcher.cjs");
  if (appExe && fs.existsSync(launcher)) {
    appendLog(configDir, `macOS: relaunching via launcher.cjs --launch (${appExe})`);
    const child = spawn(appExe, [launcher, "--launch"], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    return;
  }
  const customizedApp = path.join(
    os.homedir(),
    "Applications",
    "Antigravity (Customized).app",
  );
  const target = fs.existsSync(customizedApp) ? customizedApp : "Antigravity";
  appendLog(configDir, `macOS: fallback relaunch via open -a ${target}`);
  const child = spawn("/usr/bin/open", ["-a", target], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

async function closeAndWaitWindows({ configDir, runtimeDir, appExe }) {
  const launcher = path.win32.join(runtimeDir, "windows", "launcher.cjs");
  if (appExe && fs.existsSync(launcher)) {
    appendLog(configDir, "Windows: stopping launcher/daemon");
    await execFileAsync(appExe, [launcher, "--stop"], {
      timeout: 8000,
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    }).catch(() => {});
  }

  const psExe = resolveWindowsPowerShell();
  const script = `
    $selfPid = [int]$env:AGPA_RESTART_SELF_PID
    function Get-GuiProcs {
      Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
          $_.ProcessId -ne $selfPid -and
          ($_.CommandLine -notmatch 'app-restart\\.cjs|launcher\\.cjs|daemon\\.cjs|plugin-update-worker\\.cjs')
        }
    }
    $procs = @(Get-GuiProcs)
    foreach ($p in $procs) {
      try {
        $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
        if ($gp -and $gp.MainWindowHandle -ne 0) { [void]$gp.CloseMainWindow() }
      } catch {}
    }
    $deadline = (Get-Date).AddSeconds(7)
    while ((Get-Date) -lt $deadline) {
      if (@(Get-GuiProcs).Count -eq 0) { break }
      Start-Sleep -Milliseconds 300
    }
    $left = @(Get-GuiProcs)
    foreach ($p in $left) {
      try { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } catch {}
    }
    $deadline2 = (Get-Date).AddSeconds(3)
    while ((Get-Date) -lt $deadline2) {
      if (@(Get-GuiProcs).Count -eq 0) { break }
      Start-Sleep -Milliseconds 250
    }
  `;
  appendLog(configDir, "Windows: closing Antigravity GUI processes");
  await execFileAsync(
    psExe,
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    {
      timeout: 16000,
      windowsHide: true,
      env: { ...process.env, AGPA_RESTART_SELF_PID: String(process.pid) },
    },
  ).catch((err) => appendLog(configDir, `Windows close warning: ${err?.message || err}`));
}

async function relaunchWindows({ configDir, runtimeDir, appExe }) {
  const launcher = path.win32.join(runtimeDir, "windows", "launcher.cjs");
  if (appExe && fs.existsSync(launcher)) {
    appendLog(configDir, `Windows: relaunching via launcher.cjs --launch (${appExe})`);
    const child = spawn(appExe, [launcher, "--launch"], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
    return;
  }
  if (appExe && fs.existsSync(appExe)) {
    appendLog(configDir, `Windows: fallback relaunch (${appExe})`);
    const child = spawn(appExe, ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.unref();
  }
}

async function closeAndWaitLinux({ configDir, profileDir }) {
  const pids = await listLinuxGuiPids();
  appendLog(configDir, `Linux: closing GUI PIDs: ${pids.join(",") || "none"}`);
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {}
  }
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const left = await listLinuxGuiPids();
    const alivePort = await isDebugPortAlive(profileDir);
    if (left.length === 0 && !alivePort) break;
    await sleep(300);
  }
  await execFileAsync(
    "systemctl",
    ["--user", "restart", "antigravity-plugin.service"],
    { timeout: 10000 },
  ).catch(() => {});
}

async function relaunchLinux({ configDir, runtimeDir }) {
  const startScript = path.join(runtimeDir, "linux", "start.sh");
  if (fs.existsSync(startScript)) {
    appendLog(configDir, `Linux: relaunching via ${startScript}`);
    const child = spawn("/bin/bash", [startScript], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
  }
}

async function restartHostApp({
  platform = process.platform,
  configDir,
  runtimeDir,
  profileDir,
  appExe = "",
  delayMs = 400,
} = {}) {
  const paths = getPaths({ platform });
  const cfg = configDir || paths.configDir;
  const prof = profileDir || paths.profileDir;
  const record = await readInstallationRecord(cfg);
  const resolvedRuntime = runtimeDir || record?.runtimeDir || paths.installDir;
  const resolvedExe = appExe || record?.appExe || paths.defaultExecutable || "";

  appendLog(
    cfg,
    `Starting host restart (platform=${platform}, runtimeDir=${resolvedRuntime})`,
  );
  if (delayMs > 0) await sleep(delayMs);

  if (platform === "darwin") {
    await closeAndWaitMac({
      configDir: cfg,
      profileDir: prof,
      runtimeDir: resolvedRuntime,
      appExe: resolvedExe,
    });
    clearPendingUpdateRestart(cfg);
    await sleep(700);
    await relaunchMac({
      configDir: cfg,
      runtimeDir: resolvedRuntime,
      appExe: resolvedExe,
    });
  } else if (platform === "win32") {
    await closeAndWaitWindows({
      configDir: cfg,
      runtimeDir: resolvedRuntime,
      appExe: resolvedExe,
    });
    clearPendingUpdateRestart(cfg);
    await sleep(700);
    await relaunchWindows({
      configDir: cfg,
      runtimeDir: resolvedRuntime,
      appExe: resolvedExe,
    });
  } else {
    await closeAndWaitLinux({ configDir: cfg, profileDir: prof });
    clearPendingUpdateRestart(cfg);
    await sleep(700);
    await relaunchLinux({ configDir: cfg, runtimeDir: resolvedRuntime });
  }
  appendLog(cfg, "Host restart sequence dispatched.");
}

function spawnAppRestart({
  platform = process.platform,
  configDir,
  runtimeDir,
  profileDir,
  appExe = "",
  execPath = process.execPath,
  delayMs = 400,
  spawnImpl = spawn,
} = {}) {
  const scriptPath = path.join(__dirname, "app-restart.cjs");
  const args = [
    scriptPath,
    "--platform",
    String(platform),
    "--config-dir",
    String(configDir || ""),
    "--runtime-dir",
    String(runtimeDir || ""),
    "--profile-dir",
    String(profileDir || ""),
    "--delay-ms",
    String(delayMs),
  ];
  if (appExe) args.push("--app-exe", String(appExe));
  const child = spawnImpl(execPath, args, {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref?.();
  return child;
}

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--platform") out.platform = argv[++i];
    else if (a === "--config-dir") out.configDir = argv[++i];
    else if (a === "--runtime-dir") out.runtimeDir = argv[++i];
    else if (a === "--profile-dir") out.profileDir = argv[++i];
    else if (a === "--app-exe") out.appExe = argv[++i];
    else if (a === "--delay-ms") out.delayMs = Number(argv[++i]) || 400;
  }
  return out;
}

if (require.main === module) {
  restartHostApp(parseCliArgs(process.argv.slice(2))).catch((err) => {
    const args = parseCliArgs(process.argv.slice(2));
    appendLog(args.configDir, `Host restart failed: ${err?.message || err}`);
    process.exitCode = 1;
  });
}

module.exports = {
  HOST_RESTART_FILES_BY_PLATFORM,
  hostRestartFilesForPlatform,
  snapshotHostFiles,
  diffHostSnapshots,
  readLiveNativeStatus,
  readHostPid,
  readHostBaselineRecord,
  isProcessAliveSync,
  clearPendingUpdateRestart,
  recordLoadedHostSnapshot,
  loadOrInitHostBaseline,
  detectHostRestartNeeded,
  evaluateHostRestartState,
  resolveUpdateRestartState,
  restartHostApp,
  spawnAppRestart,
};
