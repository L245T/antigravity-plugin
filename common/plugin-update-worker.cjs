#!/usr/bin/env node
"use strict";
const path = require("node:path"),
  os = require("node:os"),
  fs = require("node:fs/promises"),
  { execFile, spawn } = require("node:child_process"),
  { promisify } = require("node:util");
const run = promisify(execFile),
  core = require("./plugin-update-core.cjs"),
  appRestart = require("./app-restart.cjs"),
  defaultPaths = require("./platform-paths.cjs").getPaths();
async function main(
  id,
  {
    paths = defaultPaths,
    service = "antigravity-plugin.service",
    environment = process.env,
    healthAttempts = 60,
  } = {},
) {
  if (
    !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(id || "")
  )
    throw Error("invalidUpdate");
  const directory = path.join(paths.configDir, "updates"),
    jobFile = path.join(directory, id + ".json"),
    result = path.join(directory, "result.json"),
    lock = path.join(directory, "install.lock");
  const job = JSON.parse(await core.plain(jobFile));
  if (
    job.schema !== 1 ||
    job.platform !== process.platform ||
    !core.newer(job.version, job.current)
  )
    throw Error("invalidUpdate");
  core.validatePackage(job.data, job);
  let handle,
    stopped = false;
  const progress = (phase, extra = {}) =>
    core.atomic(
      result,
      JSON.stringify({
        schema: 1,
        phase,
        version: job.version,
        at: Date.now(),
        ...extra,
      }),
    );
  const env = { ...environment, ELECTRON_RUN_AS_NODE: "1" };
  async function lifecycle(action) {
    if (process.platform === "linux")
      return run("systemctl", ["--user", action, service], { timeout: 15000 });
    const launcher = path.join(
      paths.installDir,
      process.platform === "darwin"
        ? "macos/launcher.cjs"
        : "windows/launcher.cjs",
    );
    if (process.platform === "darwin") {
      const plist = path.join(
        environment.HOME || os.homedir(),
        "Library",
        "LaunchAgents",
        "com.antigravity-plugin.helper.plist",
      );
      const hasPlist = await fs
        .stat(plist)
        .then((s) => s.isFile())
        .catch(() => false);
      const domain =
        typeof process.getuid === "function" ? `gui/${process.getuid()}` : null;
      if (action === "stop") {
        if (hasPlist && domain)
          await run("/bin/launchctl", ["bootout", domain, plist], {
            timeout: 10000,
          }).catch(() => {});
        await run(process.execPath, [launcher, "--stop"], {
          env,
          timeout: 10000,
        }).catch(() => {});
        return;
      }
      if (hasPlist && domain) {
        const loaded = await run(
          "/bin/launchctl",
          ["bootstrap", domain, plist],
          { timeout: 10000 },
        )
          .then(() => true)
          .catch(() =>
            run("/bin/launchctl", ["load", "-w", plist], { timeout: 10000 })
              .then(() => true)
              .catch(() => false),
          );
        if (loaded) return;
      }
    }
    if (action === "stop")
      return run(process.execPath, [launcher, "--stop"], {
        env,
        timeout: 10000,
      });
    const child = spawn(process.execPath, [launcher, "--watch"], {
      env,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    await new Promise((r, j) => {
      child.once("spawn", r);
      child.once("error", j);
    });
    child.unref();
  }
  try {
    const stale = await core.plain(lock, 1000);
    if (stale) {
      const old = JSON.parse(stale);
      if (
        Number.isInteger(old.pid) &&
        old.pid > 0 &&
        Date.now() - old.at > 120000
      ) {
        try {
          process.kill(old.pid, 0);
        } catch (e) {
          if (e.code === "ESRCH") await fs.rm(lock, { force: true });
        }
      }
    }
    handle = await fs.open(lock, "wx", 0o600);
    await handle.writeFile(
      JSON.stringify({ pid: process.pid, at: Date.now() }),
    );
    const receipt = JSON.parse(
      await core.plain(
        path.join(paths.installDir, ".plugin-update-receipt.json"),
        200000,
      ),
    );
    if (receipt.version !== job.current) throw Error("localChanges");
    if (!(await core.pristine(paths.installDir))) throw Error("localChanges");
    await run(
      process.execPath,
      [path.join(paths.installDir, "common/prepare-reload.cjs")],
      { env, timeout: 12000 },
    );
    const hostBefore = appRestart.snapshotHostFiles(
      paths.installDir,
      process.platform,
    );
    await progress("installing");
    await lifecycle("stop");
    stopped = true;
    await core.applyPackage(paths.installDir, job.data, job, async () => {
      try {
        await progress("restarting");
        const restartedAt = Date.now();
        await lifecycle("restart");
        for (let i = 0; i < healthAttempts; i++) {
          try {
            const health = JSON.parse(
              await core.plain(path.join(directory, "runtime.json"), 100000),
            );
            if (
              health.version === job.version &&
              health.ready &&
              health.at >= restartedAt &&
              Number.isInteger(health.pid) &&
              health.pid > 0
            ) {
              await run(
                process.execPath,
                [
                  path.join(paths.installDir, "common/prepare-reload.cjs"),
                  "--restore",
                ],
                { env, timeout: 12000 },
              );
              return;
            }
          } catch {}
          await new Promise((r) => setTimeout(r, 250));
        }
        throw Error("healthFailed");
      } catch (e) {
        await lifecycle("stop").catch(() => {});
        throw e;
      }
    });
    const hostAfter = appRestart.snapshotHostFiles(
      paths.installDir,
      process.platform,
    );
    const restartFiles = appRestart.diffHostSnapshots(hostBefore, hostAfter);
    const requiresFullRestart = job.requiresFullRestart === true;
    const hostPid = appRestart.readHostPid(paths.configDir, process.platform);
    await progress("done", {
      requiresAppRestart: restartFiles.length > 0 || requiresFullRestart,
      requiresFullRestart,
      restartFiles,
      ...(hostPid ? { hostPid } : {}),
    });
  } catch (e) {
    if (stopped) await lifecycle("restart").catch(() => {});
    await run(
      process.execPath,
      [path.join(paths.installDir, "common/prepare-reload.cjs"), "--restore"],
      { env, timeout: 12000 },
    ).catch(() => {});
    await core.atomic(
      result,
      JSON.stringify({
        schema: 1,
        phase: "error",
        error: e.message === "localChanges" ? "localChanges" : "installFailed",
        version: job.version,
        at: Date.now(),
      }),
    );
    throw e;
  } finally {
    if (handle) {
      await handle.close();
      await fs.rm(lock, { force: true });
    }
    await fs.rm(jobFile, { force: true });
  }
}
if (require.main === module)
  main(process.argv[2]).catch(() => {
    console.error(
      "Plugin update failed. The previous files were restored when possible.",
    );
    process.exitCode = 1;
  });
module.exports = { main };
