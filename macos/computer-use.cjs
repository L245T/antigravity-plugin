"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);

async function extract(archive, target, command = run) {
  // Inspect archive members first and extract only the verified cua-driver binary.
  const { stdout: listing } = await command(
    "/usr/bin/tar",
    ["-tzf", archive],
    { timeout: 15000, maxBuffer: 1024 * 1024 },
  );
  const members = listing
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const binaryMember = members.find((m) => {
    const normalized = m.replace(/^\.\//, "");
    if (
      normalized.startsWith("/") ||
      normalized.split("/").includes("..") ||
      normalized.includes("\\")
    )
      return false;
    return path.posix.basename(normalized) === "cua-driver";
  });
  if (!binaryMember) throw Error("Driver binary missing from archive.");
  const { stdout } = await command(
    "/usr/bin/tar",
    ["-xOzf", archive, "--", binaryMember],
    { encoding: "buffer", maxBuffer: 180 * 1024 * 1024, timeout: 45000 },
  );
  const destination = path.join(target, "cua-driver");
  await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  await fs.writeFile(destination, stdout, { mode: 0o700 });
}

async function environment() {
  return {
    platform: "darwin",
    session: "macos",
    needsHelper: false,
    helperInstalled: false,
    helperState: "notRequired",
    environment: {},
    experimental: true,
  };
}

async function defaultApps() {
  for (const file of [
    "/System/Applications/Calculator.app/Contents/MacOS/Calculator",
    "/System/Applications/TextEdit.app/Contents/MacOS/TextEdit",
  ]) {
    try {
      await fs.access(file, 1);
      return [await fs.realpath(file)];
    } catch {}
  }
  return [];
}

async function applications() {
  const choices = [];
  for (const [name, file] of [
    [
      "Calculator",
      "/System/Applications/Calculator.app/Contents/MacOS/Calculator",
    ],
    [
      "TextEdit",
      "/System/Applications/TextEdit.app/Contents/MacOS/TextEdit",
    ],
    ["Notes", "/System/Applications/Notes.app/Contents/MacOS/Notes"],
    ["Preview", "/System/Applications/Preview.app/Contents/MacOS/Preview"],
    [
      "Terminal",
      "/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal",
    ],
  ]) {
    try {
      await fs.access(file, 1);
      choices.push({ name, executable: await fs.realpath(file) });
    } catch {}
  }
  return choices;
}

async function stopRuntime(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    child.kill("SIGTERM");
  } catch {}
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        if (child.exitCode === null && child.signalCode === null)
          child.kill("SIGKILL");
      } catch {}
      resolve();
    }, 3000);
    timer.unref();
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const PERMISSION_URLS = Object.freeze({
  accessibility:
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
  screenRecording:
    "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
});

async function openPermission(kind, command = run) {
  const url = PERMISSION_URLS[kind];
  if (!url) throw Error("invalidAction");
  await command("/usr/bin/open", [url], { timeout: 5000 });
}

module.exports = {
  extract,
  environment,
  defaultApps,
  applications,
  stopRuntime,
  openPermission,
  PERMISSION_URLS,
  executable: "cua-driver",
};
