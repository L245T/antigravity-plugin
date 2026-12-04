"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

const WINDOWS_POWER_SCRIPT = [
  "Add-Type -AssemblyName System.Windows.Forms;",
  "$p = [System.Windows.Forms.SystemInformation]::PowerStatus;",
  'Write-Output "$($p.PowerLineStatus)|$($p.BatteryChargeStatus)|$($p.BatteryLifePercent)"',
].join(" ");

const WINDOWS_POWER_WATCH_SCRIPT = [
  "Add-Type -AssemblyName System.Windows.Forms;",
  "function Emit-Power {",
  "  $p = [System.Windows.Forms.SystemInformation]::PowerStatus;",
  '  [Console]::Out.WriteLine("$($p.PowerLineStatus)|$($p.BatteryChargeStatus)|$($p.BatteryLifePercent)");',
  "  [Console]::Out.Flush();",
  "}",
  "Emit-Power;",
  "$handler = [Microsoft.Win32.PowerModeChangedEventHandler]{",
  "  param($s, $e)",
  "  if ($e.Mode -eq [Microsoft.Win32.PowerModes]::StatusChange) { Emit-Power }",
  "};",
  "[Microsoft.Win32.SystemEvents]::add_PowerModeChanged($handler);",
  "[System.Windows.Forms.Application]::Run()",
].join(" ");

function clampPercent(value) {
  if (!Number.isFinite(value)) return null;
  if (value < 0 || value > 100) return null;
  return Math.round(value);
}

function parseDarwinPmset(stdout) {
  const text = String(stdout || "");
  const drawingBattery = /Now drawing from ['"]Battery Power['"]/i.test(text);
  const drawingAc = /Now drawing from ['"]AC Power['"]/i.test(text);
  const hasBattery =
    drawingBattery ||
    /InternalBattery|Battery Power|\bdischarging\b|\bcharging\b|\bcharged\b/i.test(
      text,
    );
  const pctMatch = text.match(/(\d{1,3})%/);
  const percent = pctMatch ? clampPercent(Number(pctMatch[1])) : null;
  const onBattery = drawingBattery && !drawingAc;
  return {
    onBattery,
    hasBattery,
    percent,
    source: "pmset",
    platform: "darwin",
  };
}

function parseWindowsPowerStatus(stdout) {
  const line = String(stdout || "")
    .trim()
    .split(/\r?\n/)
    .pop();
  if (!line || !line.includes("|")) {
    return {
      onBattery: false,
      hasBattery: false,
      percent: null,
      source: "win32-power-status",
      platform: "win32",
    };
  }
  const [rawLineStatus = "", rawChargeStatus = "", rawPct = ""] =
    line.split("|");
  const lineStatus = rawLineStatus.trim().toLowerCase();
  const chargeStatus = rawChargeStatus.trim();
  const hasBattery =
    !/nosystembattery/i.test(chargeStatus) &&
    (lineStatus === "offline" ||
      chargeStatus.length > 0 ||
      rawPct.trim().length > 0);
  const normalizedPct = Number(rawPct.trim().replace(",", "."));
  const percent =
    Number.isFinite(normalizedPct) && normalizedPct >= 0 && normalizedPct <= 1
      ? clampPercent(normalizedPct * 100)
      : null;
  const onBattery = lineStatus === "offline" && hasBattery;
  return {
    onBattery,
    hasBattery,
    percent,
    source: "win32-power-status",
    platform: "win32",
  };
}

async function readLinuxPowerSupply({
  sysfsRoot = "/sys/class/power_supply",
  readdir = (dir) => fs.readdir(dir),
  readFile = (file) => fs.readFile(file, "utf8"),
} = {}) {
  let entries;
  try {
    entries = await readdir(sysfsRoot);
  } catch {
    return {
      onBattery: false,
      hasBattery: false,
      percent: null,
      source: "sysfs",
      platform: "linux",
    };
  }

  let acOnline = false;
  let hasBattery = false;
  let batteryDischarging = false;
  let percent = null;

  for (const name of entries) {
    const dir = path.join(sysfsRoot, name);
    let type;
    try {
      type = (await readFile(path.join(dir, "type"))).trim().toLowerCase();
    } catch {
      continue;
    }

    if (
      type === "mains" ||
      type === "usb" ||
      type === "usb_pd" ||
      type === "usb_c"
    ) {
      try {
        const online = (await readFile(path.join(dir, "online"))).trim();
        if (online === "1") acOnline = true;
      } catch {}
    } else if (type === "battery") {
      hasBattery = true;
      try {
        const status = (await readFile(path.join(dir, "status")))
          .trim()
          .toLowerCase();
        if (status === "discharging") batteryDischarging = true;
      } catch {}
      if (percent === null) {
        try {
          const cap = Number(
            (await readFile(path.join(dir, "capacity"))).trim(),
          );
          percent = clampPercent(cap);
        } catch {}
      }
    }
  }

  const onBattery = hasBattery && (batteryDischarging || !acOnline);
  return {
    onBattery,
    hasBattery,
    percent,
    source: "sysfs",
    platform: "linux",
  };
}

async function detectPowerState({
  platform = process.platform,
  runProgram = execFileAsync,
  sysfsRoot = "/sys/class/power_supply",
  readdir,
  readFile,
} = {}) {
  const checkedAt = Date.now();
  try {
    if (platform === "darwin") {
      const { stdout } = await runProgram("/usr/bin/pmset", ["-g", "ps"], {
        timeout: 3000,
      });
      return { ...parseDarwinPmset(stdout), checkedAt };
    }
    if (platform === "linux") {
      const res = await readLinuxPowerSupply({ sysfsRoot, readdir, readFile });
      return { ...res, checkedAt };
    }
    if (platform === "win32") {
      const { stdout } = await runProgram(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_POWER_SCRIPT],
        { windowsHide: true, timeout: 5000 },
      );
      return { ...parseWindowsPowerStatus(stdout), checkedAt };
    }
  } catch {}
  return {
    onBattery: false,
    hasBattery: false,
    percent: null,
    source: "unknown",
    platform,
    checkedAt,
  };
}

function getWatcherSpecs(platform) {
  if (platform === "darwin") {
    return [
      {
        cmd: "/usr/bin/pmset",
        args: ["-g", "pslog"],
        options: { stdio: ["ignore", "pipe", "ignore"] },
        kind: "darwin-pmset",
      },
    ];
  }
  if (platform === "linux") {
    return [
      {
        cmd: "udevadm",
        args: ["monitor", "--udev", "--subsystem-match=power_supply"],
        options: { stdio: ["ignore", "pipe", "ignore"] },
        kind: "linux-udev",
      },
      {
        cmd: "upower",
        args: ["--monitor"],
        options: { stdio: ["ignore", "pipe", "ignore"] },
        kind: "linux-upower",
      },
    ];
  }
  if (platform === "win32") {
    return [
      {
        cmd: "powershell.exe",
        args: [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          WINDOWS_POWER_WATCH_SCRIPT,
        ],
        options: { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
        kind: "win32-power-events",
      },
    ];
  }
  return [];
}

function createMonitor({
  platform = process.platform,
  intervalMs = platform === "win32" ? 45000 : 30000,
  watchEvents = true,
  spawnProgram = spawn,
  detect = (opts) => detectPowerState({ platform, ...opts }),
  onChange = () => {},
} = {}) {
  let state = {
    onBattery: false,
    hasBattery: false,
    percent: null,
    source: "pending",
    platform,
    checkedAt: 0,
  };
  let timer = null;
  let inflight = null;
  let running = false;
  let watcherChild = null;
  let watcherRestartTimer = null;
  let watcherDebounceTimer = null;
  let watcherRetries = 0;
  let watcherSpecIndex = 0;
  let watcherActive = false;

  function applyState(next) {
    if (!next || typeof next !== "object") return getState();
    const changed =
      state.source === "pending" || next.onBattery !== state.onBattery;
    state = {
      onBattery: next.onBattery === true,
      hasBattery: next.hasBattery === true,
      percent: clampPercent(next.percent),
      source: String(next.source || "unknown"),
      platform: String(next.platform || platform),
      checkedAt: Number(next.checkedAt) || Date.now(),
    };
    if (changed) {
      Promise.resolve(onChange(getState())).catch(() => {});
    }
    return getState();
  }

  async function refresh() {
    if (inflight) return inflight;
    inflight = Promise.resolve()
      .then(() => detect())
      .then((next) => applyState(next))
      .catch(() => getState())
      .finally(() => {
        inflight = null;
      });
    return inflight;
  }

  function scheduleEventRefresh(delayMs = 120) {
    if (!running || watcherDebounceTimer) return;
    watcherDebounceTimer = setTimeout(() => {
      watcherDebounceTimer = null;
      if (!running) return;
      refresh().catch(() => {});
    }, delayMs);
    watcherDebounceTimer.unref?.();
  }

  function handleWatcherChunk(kind, chunk) {
    const text = String(chunk || "");
    if (!text.trim()) return;
    if (kind === "win32-power-events") {
      const lines = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.includes("|"));
      if (lines.length > 0) {
        const parsed = parseWindowsPowerStatus(lines[lines.length - 1]);
        applyState({
          ...parsed,
          source: "win32-power-events",
          checkedAt: Date.now(),
        });
      }
      return;
    }
    if (kind === "darwin-pmset") {
      if (/Now drawing from ['"](?:Battery|AC) Power['"]/i.test(text)) {
        const parsed = parseDarwinPmset(text);
        applyState({
          ...parsed,
          source: "pmset-pslog",
          checkedAt: Date.now(),
        });
      }
      // Also trigger a quick authoritative pmset -g ps refresh on any power callback timestamp
      if (
        /Now drawing from|InternalBattery|Battery Power|AC Power|\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/i.test(
          text,
        )
      ) {
        scheduleEventRefresh(120);
      }
      return;
    }
    if (kind === "linux-udev" || kind === "linux-upower") {
      if (
        /power_supply|battery|line_power|ac|change|device changed/i.test(text)
      ) {
        scheduleEventRefresh(120);
      }
    }
  }

  function startWatcher() {
    if (!running || !watchEvents || watcherChild) return;
    const specs = getWatcherSpecs(platform);
    if (specs.length === 0) return;
    const spec = specs[Math.min(watcherSpecIndex, specs.length - 1)];
    let child;
    try {
      child = spawnProgram(spec.cmd, spec.args, spec.options);
    } catch {
      if (watcherSpecIndex + 1 < specs.length) {
        watcherSpecIndex += 1;
        startWatcher();
      }
      return;
    }
    if (!child) return;
    watcherChild = child;
    watcherActive = true;
    child.unref?.();
    let sawOutput = false;

    child.stdout?.on("data", (chunk) => {
      sawOutput = true;
      watcherRetries = 0;
      handleWatcherChunk(spec.kind, chunk);
    });

    const onEnd = (errored) => {
      if (watcherChild !== child) return;
      watcherChild = null;
      watcherActive = false;
      if (!running) return;
      if (errored && !sawOutput && watcherSpecIndex + 1 < specs.length) {
        watcherSpecIndex += 1;
        startWatcher();
        return;
      }
      if (watcherRetries >= 5) return;
      const backoff = Math.min(30000, 3000 * 2 ** watcherRetries);
      watcherRetries += 1;
      watcherRestartTimer = setTimeout(() => {
        watcherRestartTimer = null;
        startWatcher();
      }, backoff);
      watcherRestartTimer.unref?.();
    };

    child.on?.("error", () => onEnd(true));
    child.on?.("exit", () => onEnd(false));
  }

  function stopWatcher() {
    if (watcherRestartTimer) {
      clearTimeout(watcherRestartTimer);
      watcherRestartTimer = null;
    }
    if (watcherDebounceTimer) {
      clearTimeout(watcherDebounceTimer);
      watcherDebounceTimer = null;
    }
    const child = watcherChild;
    watcherChild = null;
    watcherActive = false;
    if (child) {
      try {
        child.kill?.();
      } catch {}
    }
  }

  function getState() {
    return { ...state, watcherActive };
  }

  function start() {
    if (running) return;
    running = true;
    watcherRetries = 0;
    watcherSpecIndex = 0;
    refresh().catch(() => {});
    startWatcher();
    timer = setInterval(() => {
      refresh().catch(() => {});
    }, intervalMs);
    timer.unref?.();
  }

  function stop() {
    running = false;
    stopWatcher();
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  }

  return {
    getState,
    refresh,
    start,
    stop,
  };
}

module.exports = {
  WINDOWS_POWER_SCRIPT,
  WINDOWS_POWER_WATCH_SCRIPT,
  getWatcherSpecs,
  parseDarwinPmset,
  parseWindowsPowerStatus,
  readLinuxPowerSupply,
  detectPowerState,
  createMonitor,
};
