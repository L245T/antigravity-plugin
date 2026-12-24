"use strict";
const fs = require("node:fs/promises"),
  path = require("node:path");
const { BROWSERS } = require("../common/browser-setup.cjs");
const { spawn, execFile } = require("node:child_process"),
  { promisify } = require("node:util");
const os = require("node:os");
const FLATPAK_APPS = Object.freeze({
  chrome: ["com.google.Chrome"],
  chromium: ["org.chromium.Chromium"],
  brave: ["com.brave.Browser"],
  edge: ["com.microsoft.Edge"],
  vivaldi: ["com.vivaldi.Vivaldi"],
  opera: ["com.opera.Opera"],
});
function searchFolders(env = process.env, home = os.homedir()) {
  const pathDirs = (env.PATH || "").split(path.delimiter).filter(Boolean);
  const extra = [
    "/var/lib/flatpak/exports/bin",
    home ? path.join(home, ".local/share/flatpak/exports/bin") : "",
  ].filter(Boolean);
  return [...new Set([...pathDirs, ...extra])];
}
function candidateNames(spec) {
  return [...spec.linux, ...(FLATPAK_APPS[spec.id] || [])];
}
async function detect({ env = process.env, home = os.homedir() } = {}) {
  const folders = searchFolders(env, home);
  const found = [];
  for (const b of BROWSERS) {
    let executable;
    for (const name of candidateNames(b)) {
      for (const folder of folders) {
        const file = path.join(folder, name);
        try {
          await fs.access(file, require("node:fs").constants.X_OK);
          if ((await fs.stat(file)).isFile()) {
            executable = file;
            break;
          }
        } catch {}
      }
      if (executable) break;
    }
    if (executable) found.push({ id: b.id, label: b.label });
  }
  let preferred = "";
  try {
    preferred = (
      await promisify(execFile)(
        "xdg-settings",
        ["get", "default-web-browser"],
        { env, timeout: 1500 },
      )
    ).stdout.toLowerCase();
  } catch {}
  const defaultBrowser =
    found.find((b) => preferred.includes(b.id))?.id || found[0]?.id || null;
  return {
    available: found.map(({ id, label }) => ({ id, label })),
    defaultBrowser,
  };
}
async function openUrl(id, url, { env = process.env, home = os.homedir() } = {}) {
  const spec = BROWSERS.find((b) => b.id === id);
  if (!spec) throw Error("Unsupported browser.");
  const folders = searchFolders(env, home);
  for (const name of candidateNames(spec))
    for (const folder of folders) {
      const executable = path.join(folder, name);
      try {
        await fs.access(executable, require("node:fs").constants.X_OK);
      } catch {
        continue;
      }
      const clean = { ...env };
      delete clean.ELECTRON_RUN_AS_NODE;
      delete clean.NODE_OPTIONS;
      const child = spawn(executable, [url], {
        env: clean,
        detached: true,
        stdio: "ignore",
      });
      await new Promise((r, j) => {
        child.once("spawn", r);
        child.once("error", j);
      });
      child.unref();
      return true;
    }
  throw Error("Browser executable not found.");
}
async function openDebug(id, options = {}) {
  const spec = BROWSERS.find((b) => b.id === id);
  if (!spec) throw Error("Unsupported browser.");
  return openUrl(id, spec.debugUrl, options);
}
module.exports = { detect, openDebug, openUrl };

// Historical profile roots are retained solely for owned-path migration.
module.exports.browsers = [
  ["Chrome", "google-chrome"],
  ["Chrome Beta", "google-chrome-beta"],
  ["Chromium", "chromium"],
  ["Chrome for Testing", "google-chrome-for-testing"],
  ["Brave", "BraveSoftware/Brave-Browser"],
  ["Edge", "microsoft-edge"],
  ["Vivaldi", "vivaldi"],
  ["Opera", "opera"],
];
