"use strict";
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const net = require("node:net");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const paths = require("../common/platform-paths.cjs").getPaths();
const { attachNative, closeInspector } = require("./native-attach.cjs");
const { nativePageTarget } = require("../common/cdp-connection.cjs");
const { rotateLogFile } = require("../common/cache-maintenance.cjs");

const rawSocketPath = path.join(paths.configDir, "launcher.sock");
const socketPath =
  Buffer.byteLength(rawSocketPath) >= 96
    ? path.join(
        os.tmpdir(),
        "agpa-l-" +
          crypto
            .createHash("sha256")
            .update(paths.configDir)
            .digest("hex")
            .slice(0, 16) +
          ".sock",
      )
    : rawSocketPath;
let daemon = null,
  launching = null,
  server = null,
  initialExeIdentity = null,
  relaunching = false,
  exeCheckTimer = null;

async function captureExeIdentity(appExe, statFn = fsp.stat) {
  try {
    const stat = await statFn(appExe);
    return {
      path: appExe,
      dev: Number(stat.dev),
      ino: Number(stat.ino),
      size: Number(stat.size),
    };
  } catch {
    return null;
  }
}

function hasExeIdentityChanged(previous, current) {
  if (!previous || !current) return false;
  if (previous.path && current.path && previous.path !== current.path) {
    return true;
  }
  return previous.dev !== current.dev || previous.ino !== current.ino;
}

async function relaunchIfAppExecutableChanged() {
  if (relaunching || !initialExeIdentity) return false;
  let data;
  try {
    data = await installation();
  } catch {
    return false;
  }
  const current = await captureExeIdentity(data.appExe);
  if (!hasExeIdentityChanged(initialExeIdentity, current)) return false;
  relaunching = true;
  log(
    "Antigravity executable changed on disk (e.g. host auto-update); restarting watcher to refresh macOS code-signature/TCC identity.",
  );
  await shutdown();
  const managedByLaunchd =
    process.env.XPC_SERVICE_NAME === "com.antigravity-plugin.helper";
  if (!managedByLaunchd) {
    try {
      const next = spawn(data.appExe, [__filename, "--watch"], {
        cwd: __dirname,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        detached: true,
        stdio: "ignore",
      });
      next.unref();
    } catch (error) {
      log("Watcher handoff spawn failed: " + error.message);
    }
  }
  process.exit(0);
}

function appBundleFromExecutable(appExe) {
  const contentsDir = path.dirname(path.dirname(appExe));
  if (path.basename(contentsDir) === "Contents") {
    const bundle = path.dirname(contentsDir);
    if (bundle.endsWith(".app")) return bundle;
  }
  return null;
}

async function installation() {
  const file = path.join(paths.configDir, "installation.json");
  const stat = await fsp.stat(file);
  if (stat.size > 4096) throw Error("Invalid installation record.");
  const data = JSON.parse(await fsp.readFile(file, "utf8"));
  if (
    data.version !== 1 ||
    typeof data.appExe !== "string" ||
    !path.isAbsolute(data.appExe) ||
    path.basename(data.appExe) !== "Antigravity"
  )
    throw Error("Invalid application executable.");
  await fsp.access(data.appExe, fs.constants.X_OK);
  return data;
}

function log(message) {
  try {
    fs.mkdirSync(paths.configDir, { recursive: true, mode: 0o700 });
    const logPath = path.join(paths.configDir, "launcher.log");
    rotateLogFile(logPath);
    fs.appendFileSync(
      logPath,
      new Date().toISOString() + " " + message + "\n",
      { mode: 0o600 },
    );
  } catch {}
}

async function appRunning() {
  try {
    const value = (
      await fsp.readFile(
        path.join(paths.profileDir, "DevToolsActivePort"),
        "utf8",
      )
    )
      .trim()
      .split(/\r?\n/)[0];
    if (!/^\d{2,5}$/.test(value) || Number(value) > 65535) return false;
    const targets = await fetch(`http://127.0.0.1:${value}/json/list`, {
      signal: AbortSignal.timeout(1200),
    }).then((r) => r.json());
    return targets.some((t) => nativePageTarget(t, value));
  } catch {
    return false;
  }
}

function cleanEnvironment() {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  delete env.NODE_INSPECT_RESUME_ON_START;
  return env;
}

function findFreeLoopbackPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close((err) => {
        if (err || !port) reject(err || Error("No loopback port available."));
        else resolve(port);
      });
    });
  });
}

async function discoverInspectorEndpoint(
  port,
  { attempts = 80, delayMs = 150, fetchImpl = fetch } = {},
) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetchImpl(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(800),
      });
      if (res.ok) {
        const list = await res.json();
        const ws = Array.isArray(list)
          ? list.find((item) =>
              /^ws:\/\/127\.0\.0\.1:\d+\//.test(
                String(item?.webSocketDebuggerUrl || ""),
              ),
            )?.webSocketDebuggerUrl
          : null;
        if (ws) return ws;
      }
    } catch {}
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return null;
}

function buildLaunchSpec({ appExe, nativeIconsSupported = true, inspectPort = 0 }) {
  const appArgs = [
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0",
  ];
  if (nativeIconsSupported !== false) {
    appArgs.push(
      inspectPort > 0 ? `--inspect=127.0.0.1:${inspectPort}` : "--inspect=127.0.0.1:0",
    );
  }
  const bundle = appBundleFromExecutable(appExe);
  if (bundle) {
    return {
      command: "/usr/bin/open",
      args: ["-a", bundle, "--args", ...appArgs],
      usesLaunchServices: true,
      inspectPort: nativeIconsSupported !== false ? inspectPort : 0,
    };
  }
  return {
    command: appExe,
    args: appArgs,
    usesLaunchServices: false,
    inspectPort: 0,
  };
}

async function launch() {
  if (launching) return launching;
  launching = (async () => {
    const data = await installation();
    if (await appRunning()) {
      const bundle = appBundleFromExecutable(data.appExe);
      if (bundle) {
        spawn("/usr/bin/open", ["-a", bundle], {
          env: cleanEnvironment(),
          detached: true,
          stdio: "ignore",
        }).unref();
      } else {
        spawn(data.appExe, [], {
          env: cleanEnvironment(),
          detached: true,
          stdio: "ignore",
        }).unref();
      }
      log("Focused existing Antigravity; no process was restarted.");
      return;
    }
    const wantInspect = data.nativeIconsSupported !== false;
    const bundle = appBundleFromExecutable(data.appExe);
    let inspectPort = 0;
    if (bundle && wantInspect) {
      try {
        inspectPort = await findFreeLoopbackPort();
      } catch (error) {
        log("Loopback port probe failed: " + error.message);
      }
    }
    const spec = buildLaunchSpec({
      appExe: data.appExe,
      nativeIconsSupported: wantInspect && (!bundle || inspectPort > 0),
      inspectPort,
    });
    if (spec.usesLaunchServices) {
      // Launch via macOS LaunchServices (`open -a`) so Antigravity receives a genuine
      // Aqua GUI app context, Interactive QoS, TCC responsible process, and CoreAudio VPIO
      // voice-isolation pipeline identical to launching stock Antigravity.app.
      const child = spawn(spec.command, spec.args, {
        env: cleanEnvironment(),
        stdio: "ignore",
        detached: true,
      });
      child.unref();
      child.on("error", (error) =>
        log("Application launch failed: " + error.code),
      );
      await new Promise((resolve) => {
        child.once("spawn", resolve);
        child.once("error", resolve);
      });
      if (spec.inspectPort > 0) {
        void discoverInspectorEndpoint(spec.inspectPort)
          .then(async (wsUrl) => {
            if (!wsUrl) {
              log("Native icon setup unavailable: Inspector endpoint did not appear.");
              return;
            }
            try {
              await attachNative(wsUrl, paths);
              log("Native icon controller attached; inspector cleanup scheduled.");
            } catch (error) {
              await closeInspector(wsUrl).catch(() => {});
              log("Native icon setup unavailable: " + error.message);
            }
          })
          .catch((error) =>
            log("Native icon setup unavailable: " + error.message),
          );
      }
      return;
    }
    const child = spawn(spec.command, spec.args, {
      env: cleanEnvironment(),
      stdio: ["ignore", "ignore", "pipe"],
      detached: true,
    });
    child.unref();
    child.stderr.unref();
    let attached = false,
      buffer = "";
    child.on("error", (error) =>
      log("Application launch failed: " + error.code),
    );
    child.stderr.on("data", async (chunk) => {
      buffer = (buffer + chunk.toString()).slice(-12000);
      const match = buffer.match(
        /Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/,
      );
      if (!match || attached) return;
      attached = true;
      try {
        await attachNative(match[1], paths);
        log("Native icon controller attached; inspector cleanup scheduled.");
      } catch (error) {
        await closeInspector(match[1]).catch(() => {});
        log("Native icon setup unavailable: " + error.message);
      }
      child.stderr.destroy();
    });
    setTimeout(() => {
      if (!attached) {
        attached = true;
        try { child.stderr.destroy(); } catch {}
      }
    }, 60000).unref();
    child.stderr.on("error", () => {});
    await new Promise((resolve) => {
      child.once("spawn", resolve);
      child.once("error", resolve);
    });
  })().finally(() => {
    launching = null;
  });
  return launching;
}

async function startDaemon() {
  if (await relaunchIfAppExecutableChanged()) return;
  const data = await installation();
  if (!initialExeIdentity) {
    initialExeIdentity = await captureExeIdentity(data.appExe);
  }
  await fsp.mkdir(paths.configDir, { recursive: true, mode: 0o700 });
  const helperLog = path.join(paths.configDir, "helper.log");
  rotateLogFile(helperLog);
  const output = fs.openSync(helperLog, "a", 0o600);
  daemon = spawn(data.appExe, [path.join(__dirname, "..", "common", "daemon.cjs")], {
    cwd: __dirname,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    stdio: ["ignore", output, output],
  });
  fs.closeSync(output);
  daemon.on("exit", (code) => {
    daemon = null;
    if (server)
      setTimeout(
        () => startDaemon().catch((e) => log(e.message)),
        code === 75 ? 250 : 3000,
      ).unref();
  });
}

function send(command) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(socketPath);
    socket.once("connect", () => socket.end(command));
    socket.once("error", reject);
    socket.once("close", resolve);
  });
}

async function connectAndSend(command, retries = 0, delayMs = 150) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await send(command);
      return true;
    } catch (error) {
      if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      } else {
        if (error.code === "ECONNREFUSED") {
          await fsp.rm(socketPath, { force: true }).catch(() => {});
        }
        return false;
      }
    }
  }
  return false;
}

async function shutdown() {
  if (exeCheckTimer) {
    clearInterval(exeCheckTimer);
    exeCheckTimer = null;
  }
  if (server) {
    const active = server;
    server = null;
    active.close();
  }
  daemon?.kill();
  await fsp.rm(socketPath, { force: true }).catch(() => {});
}

async function main() {
  if (process.platform !== "darwin") throw Error("This launcher is for macOS.");
  const command = process.argv.includes("--stop")
    ? "stop"
    : process.argv.includes("--launch")
      ? "launch"
      : "watch";
  if (command === "stop") {
    await connectAndSend("stop", 0);
    return;
  }
  if (command === "launch") {
    // Wait briefly in case LaunchAgent is restarting right after bootstrap sync.
    if (await connectAndSend("launch", 12, 150)) return;
    // Fallback when LaunchAgent is not installed (--no-launchd): spawn a detached
    // watcher so the short-lived .app launcher process always exits immediately
    // instead of lingering without a Cocoa/AppleEvent loop.
    const data = await installation();
    const watcher = spawn(data.appExe, [__filename, "--watch"], {
      cwd: __dirname,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      detached: true,
      stdio: "ignore",
    });
    watcher.unref();
    if (await connectAndSend("launch", 20, 150)) return;
    await launch();
    return;
  }
  if (await connectAndSend("watch", 0)) return;
  await fsp.mkdir(paths.configDir, { recursive: true, mode: 0o700 });
  server = net.createServer((socket) => {
    let data = "";
    socket.on("data", (chunk) => {
      data += chunk.toString();
      if (data.length > 32) socket.destroy();
    });
    socket.on("end", () => {
      if (data === "launch") launch().catch((e) => log(e.message));
      if (data === "stop") shutdown();
    });
  });
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, resolve);
    });
    await fsp.chmod(socketPath, 0o600).catch(() => {});
  } catch (error) {
    server = null;
    if (error.code !== "EADDRINUSE") throw error;
    await send(command);
    return;
  }
  process.on("SIGTERM", () => {
    shutdown().finally(() => process.exit(0));
  });
  process.on("SIGINT", () => {
    shutdown().finally(() => process.exit(0));
  });
  await startDaemon();
  exeCheckTimer = setInterval(() => {
    relaunchIfAppExecutableChanged().catch((e) => log(e.message));
  }, 30000);
  exeCheckTimer.unref();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  appBundleFromExecutable,
  buildLaunchSpec,
  captureExeIdentity,
  cleanEnvironment,
  discoverInspectorEndpoint,
  hasExeIdentityChanged,
};
