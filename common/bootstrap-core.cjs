"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const VALID_PLATFORMS = new Set(["linux", "windows", "macos"]);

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

function isSafeRelativePath(rel) {
  return (
    typeof rel === "string" &&
    rel.length > 0 &&
    !path.posix.isAbsolute(rel) &&
    !rel.includes("\\") &&
    !rel.split("/").some((part) => !part || part === "." || part === "..")
  );
}

function manifestEntries(sourceDir, platformKey) {
  if (!VALID_PLATFORMS.has(platformKey)) {
    throw Error(`Unsupported bootstrap platform: ${platformKey}`);
  }
  const manifestPath = path.join(sourceDir, "common", "distribution.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.version !== 1) {
    throw Error("Unsupported distribution manifest.");
  }
  const entries = [...(manifest.common || []), ...(manifest[platformKey] || [])];
  const mappings = Object.entries(manifest.mappings || {});
  const seenTargets = new Set();
  return entries.map((rel) => {
    if (!isSafeRelativePath(rel)) {
      throw Error(`Invalid distribution file: ${rel}`);
    }
    const mapping = mappings.find(([prefix]) => rel.startsWith(prefix));
    const outRel = mapping ? mapping[1] + rel.slice(mapping[0].length) : rel;
    if (!isSafeRelativePath(outRel) || seenTargets.has(outRel)) {
      throw Error(`Invalid deployment target: ${outRel}`);
    }
    seenTargets.add(outRel);
    return {
      rel,
      outRel,
      src: path.join(sourceDir, ...rel.split("/")),
      bundledSrc: path.join(sourceDir, ...outRel.split("/")),
    };
  });
}

function resolveSourceFile(item) {
  if (fs.existsSync(item.src)) return item.src;
  if (fs.existsSync(item.bundledSrc)) return item.bundledSrc;
  return null;
}

function computeSourceFingerprint(sourceDir, platformKey) {
  const hash = crypto.createHash("sha256");
  const items = manifestEntries(sourceDir, platformKey);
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
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, content, { mode });
  fs.renameSync(tmp, file);
}

function shouldSyncRuntime({
  sourceDir,
  runtimeDir,
  stateFile,
  platformKey,
  markerRelPath,
  sourceKind = "bundle",
}) {
  const markerPath = path.join(runtimeDir, ...markerRelPath.split("/"));
  if (!fs.existsSync(markerPath)) {
    return { sync: true, reason: "fresh-install" };
  }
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
  const currentFingerprint = computeSourceFingerprint(sourceDir, platformKey);
  const saved = readJsonSafe(stateFile);
  if (
    !saved ||
    saved.fingerprint !== currentFingerprint ||
    (saved.platform && saved.platform !== platformKey)
  ) {
    return {
      sync: true,
      reason: "content-changed",
      fingerprint: currentFingerprint,
    };
  }
  return { sync: false, reason: "up-to-date", fingerprint: currentFingerprint };
}

function copyManifestFiles({ sourceDir, runtimeDir, platformKey }) {
  const items = manifestEntries(sourceDir, platformKey);
  for (const item of items) {
    const src = resolveSourceFile(item);
    if (!src) throw Error(`Missing source file: ${item.outRel}`);
    const dst = path.join(runtimeDir, ...item.outRel.split("/"));
    fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
    fs.copyFileSync(src, dst);
    if (process.platform !== "win32") {
      fs.chmodSync(dst, item.outRel.endsWith(".sh") ? 0o700 : 0o600);
    }
  }
  return items.length;
}

function writeBootstrapState({
  stateFile,
  sourceDir,
  fingerprint,
  sourceKind,
  platformKey,
}) {
  atomicWrite(
    stateFile,
    JSON.stringify(
      {
        version: 1,
        platform: platformKey,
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

module.exports = {
  compareSemver,
  readSuiteVersion,
  manifestEntries,
  resolveSourceFile,
  computeSourceFingerprint,
  readJsonSafe,
  atomicWrite,
  shouldSyncRuntime,
  copyManifestFiles,
  writeBootstrapState,
};
