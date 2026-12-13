"use strict";
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

const GEMINI_PARTITION_NAME = "agpa-gemini";
const GEMINI_PARTITION_NAMES = Object.freeze([
  "agpa-gemini",
  "hub-browser-agpa-gemini",
]);
const GEMINI_CACHE_SUBDIRS = Object.freeze([
  "Cache",
  "Code Cache",
  "GPUCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
]);
const DEFAULT_GEMINI_MAX_BYTES = 150 * 1024 * 1024;
const DEFAULT_GEMINI_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_LOG_MAX_BYTES = 1024 * 1024;

// Preserve Chromium's live index/blockfile metadata so pruning never breaks an open cache.
function isProtectedCacheMeta(name, relDir) {
  const lower = String(name || "").toLowerCase();
  if (
    lower === "index" ||
    lower === "the-real-index" ||
    lower === "lock" ||
    /^data_\d+$/.test(lower)
  ) {
    return true;
  }
  if (
    relDir &&
    relDir
      .split(/[\\/]/)
      .some((part) => part.toLowerCase() === "index-dir")
  ) {
    return true;
  }
  return false;
}

async function collectCacheFiles(rootDir, relDir = "", out = []) {
  let entries;
  try {
    entries = await fsp.readdir(rootDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    const full = path.join(rootDir, ent.name);
    const nextRel = relDir ? `${relDir}/${ent.name}` : ent.name;
    if (ent.isSymbolicLink()) continue;
    if (ent.isDirectory()) {
      await collectCacheFiles(full, nextRel, out);
      continue;
    }
    if (!ent.isFile()) continue;
    if (isProtectedCacheMeta(ent.name, relDir)) continue;
    try {
      const stat = await fsp.lstat(full);
      if (!stat.isFile() || stat.isSymbolicLink()) continue;
      out.push({ path: full, size: stat.size, mtimeMs: stat.mtimeMs });
    } catch {}
  }
  return out;
}

/**
 * Safely prunes expired and over-budget HTTP/Code/GPU cache files inside Electron's
 * persist:agpa-gemini partition without touching Cookies, Local Storage, or Preferences.
 */
async function pruneGeminiPartitionCache({
  profileDir,
  maxBytes = DEFAULT_GEMINI_MAX_BYTES,
  maxAgeMs = DEFAULT_GEMINI_MAX_AGE_MS,
  now = Date.now(),
} = {}) {
  const result = {
    scannedFiles: 0,
    removedFiles: 0,
    freedBytes: 0,
    remainingBytes: 0,
  };
  if (!profileDir || typeof profileDir !== "string") return result;

  const files = [];
  for (const partitionName of GEMINI_PARTITION_NAMES) {
    const partitionDir = path.join(profileDir, "Partitions", partitionName);
    const partStat = await fsp.lstat(partitionDir).catch(() => null);
    if (!partStat || !partStat.isDirectory() || partStat.isSymbolicLink()) {
      continue;
    }
    for (const sub of GEMINI_CACHE_SUBDIRS) {
      const subDir = path.join(partitionDir, sub);
      const subStat = await fsp.lstat(subDir).catch(() => null);
      if (!subStat || !subStat.isDirectory() || subStat.isSymbolicLink()) {
        continue;
      }
      await collectCacheFiles(subDir, "", files);
    }
  }

  result.scannedFiles = files.length;
  if (!files.length) return result;

  const cutoff = maxAgeMs > 0 ? now - maxAgeMs : 0;
  const survivors = [];

  for (const item of files) {
    if (cutoff > 0 && item.mtimeMs < cutoff) {
      const ok = await fsp
        .unlink(item.path)
        .then(() => true)
        .catch(() => false);
      if (ok) {
        result.removedFiles++;
        result.freedBytes += item.size;
        continue;
      }
    }
    survivors.push(item);
  }

  let totalBytes = survivors.reduce((acc, f) => acc + f.size, 0);
  if (maxBytes > 0 && totalBytes > maxBytes) {
    // Hysteresis target (75% of cap) avoids re-pruning on every single cycle.
    const targetBytes = Math.floor(maxBytes * 0.75);
    survivors.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const item of survivors) {
      if (totalBytes <= targetBytes) break;
      const ok = await fsp
        .unlink(item.path)
        .then(() => true)
        .catch(() => false);
      if (ok) {
        totalBytes -= item.size;
        result.removedFiles++;
        result.freedBytes += item.size;
      }
    }
  }

  result.remainingBytes = Math.max(0, totalBytes);
  return result;
}

/**
 * Removes sibling versioned directories matching `<prefix>*` except `keepName`.
 * Refuses symlinks and non-directories.
 */
async function pruneStaleVersionDirs(parentDir, prefix, keepName) {
  const removed = [];
  if (!parentDir || !prefix || !keepName) return removed;
  let entries;
  try {
    entries = await fsp.readdir(parentDir, { withFileTypes: true });
  } catch {
    return removed;
  }
  for (const ent of entries) {
    if (!ent.name.startsWith(prefix) || ent.name === keepName) continue;
    const full = path.join(parentDir, ent.name);
    const stat = await fsp.lstat(full).catch(() => null);
    if (!stat || !stat.isDirectory() || stat.isSymbolicLink()) continue;
    const ok = await fsp
      .rm(full, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
      .then(() => true)
      .catch(() => false);
    if (ok) removed.push(ent.name);
  }
  return removed;
}

/**
 * Synchronous startup/append log rotation: when `filePath` reaches `maxBytes`,
 * atomically rolls it to `${filePath}.1` (at most 1 backup, bounding disk usage to <= 2x maxBytes).
 */
function rotateLogFile(filePath, { maxBytes = DEFAULT_LOG_MAX_BYTES } = {}) {
  try {
    if (!filePath || !(maxBytes > 0)) return false;
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size < maxBytes) {
      return false;
    }
    const backup = `${filePath}.1`;
    try {
      fs.unlinkSync(backup);
    } catch {}
    fs.renameSync(filePath, backup);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  GEMINI_PARTITION_NAME,
  GEMINI_PARTITION_NAMES,
  GEMINI_CACHE_SUBDIRS,
  DEFAULT_GEMINI_MAX_BYTES,
  DEFAULT_GEMINI_MAX_AGE_MS,
  DEFAULT_LOG_MAX_BYTES,
  pruneGeminiPartitionCache,
  pruneStaleVersionDirs,
  rotateLogFile,
};
