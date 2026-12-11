"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);
const { BROWSERS } = require("../common/browser-setup.cjs");

const BUNDLE_IDS = Object.freeze({
  brave: "com.brave.browser",
  chrome: "com.google.chrome",
  edge: "com.microsoft.edgemac",
  vivaldi: "com.vivaldi.vivaldi",
  opera: "com.operasoftware.opera",
  chromium: "org.chromium.chromium",
});

async function executableFor(spec, { roots }) {
  for (const root of roots) {
    for (const rel of spec.macos || []) {
      const exe = path.join(root, ...rel.split("/"));
      try {
        if ((await fs.stat(exe)).isFile()) return exe;
      } catch {}
    }
  }
  return null;
}

async function detect({
  env = process.env,
  home = os.homedir(),
  roots = ["/Applications", path.join(home, "Applications")],
  command = run,
} = {}) {
  const available = [];
  for (const b of BROWSERS) {
    if (await executableFor(b, { roots }))
      available.push({ id: b.id, label: b.label });
  }
  let preferred = "";
  try {
    const plist = path.join(
      home,
      "Library",
      "Preferences",
      "com.apple.LaunchServices",
      "com.apple.launchservices.secure.plist",
    );
    const { stdout } = await command(
      "/usr/bin/plutil",
      ["-convert", "json", "-o", "-", plist],
      { env, timeout: 1500, maxBuffer: 512 * 1024 },
    );
    const parsed = JSON.parse(stdout);
    const handlers = Array.isArray(parsed?.LSHandlers) ? parsed.LSHandlers : [];
    const https = handlers.find(
      (h) =>
        String(h?.LSHandlerURLScheme || "").toLowerCase() === "https" &&
        typeof h?.LSHandlerRoleAll === "string",
    );
    if (https) preferred = https.LSHandlerRoleAll.toLowerCase();
  } catch {}
  const matched = available.find((b) => {
    const bundle = BUNDLE_IDS[b.id];
    return preferred && (preferred === bundle || preferred.includes(b.id));
  });
  return {
    available,
    defaultBrowser: matched?.id || available[0]?.id || "other",
  };
}

async function openUrl(
  id,
  url,
  {
    env = process.env,
    home = os.homedir(),
    roots = ["/Applications", path.join(home, "Applications")],
    command = run,
    spawnProcess = spawn,
  } = {},
) {
  const spec = BROWSERS.find((b) => b.id === id);
  if (!spec) throw Error("Unsupported browser.");
  const executable = await executableFor(spec, { roots });
  if (executable) {
    const clean = { ...env };
    delete clean.ELECTRON_RUN_AS_NODE;
    delete clean.NODE_OPTIONS;
    const child = spawnProcess(executable, [url], {
      env: clean,
      detached: true,
      stdio: "ignore",
    });
    await new Promise((r, j) => {
      child.once("spawn", r);
      child.once("error", j);
    });
    child.unref();
    const bundle = BUNDLE_IDS[id];
    if (bundle) {
      await command("/usr/bin/open", ["-b", bundle], {
        env,
        timeout: 3000,
      }).catch(() => {});
    }
    return true;
  }
  const bundle = BUNDLE_IDS[id];
  if (!bundle) throw Error("Browser executable not found.");
  await command("/usr/bin/open", ["-b", bundle, url], {
    env,
    timeout: 5000,
  });
  return true;
}

async function openDebug(id, options = {}) {
  const spec = BROWSERS.find((b) => b.id === id);
  if (!spec) throw Error("Unsupported browser.");
  return openUrl(id, spec.debugUrl, options);
}

module.exports = { detect, openDebug, openUrl, BUNDLE_IDS };
