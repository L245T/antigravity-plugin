"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  pruneGeminiPartitionCache,
  pruneStaleVersionDirs,
  rotateLogFile,
} = require("../common/cache-maintenance.cjs");
const { createViewerBundleLoader } = require("../common/viewer-bundle.cjs");
const {
  readTranscriptStats,
  pruneCaches,
  cacheStats,
} = require("../common/transcript-reader.cjs");
const browserEngineInstall = require("../common/browser-engine-install.cjs");
const browserEngineRelease = require("../common/browser-engine-release.cjs");

test("pruneGeminiPartitionCache removes expired and over-budget cache files while preserving login state and Chromium index metadata", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-cache-test-"));
  try {
    const part = path.join(root, "Partitions", "agpa-gemini");
    const cacheData = path.join(part, "Cache", "Cache_Data");
    const indexDir = path.join(cacheData, "index-dir");
    const codeCache = path.join(part, "Code Cache", "js");
    await fsp.mkdir(indexDir, { recursive: true });
    await fsp.mkdir(codeCache, { recursive: true });

    // Protected auth & metadata files
    await fsp.writeFile(path.join(part, "Cookies"), "secret-session");
    await fsp.writeFile(path.join(part, "Preferences"), "{}");
    await fsp.writeFile(path.join(cacheData, "index"), "idx");
    await fsp.writeFile(path.join(indexDir, "the-real-index"), "real-idx");

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    // Expired file (10 days old)
    const oldFile = path.join(cacheData, "aaaa0001_0");
    await fsp.writeFile(oldFile, Buffer.alloc(1000, 1));
    await fsp.utimes(oldFile, (now - 10 * dayMs) / 1000, (now - 10 * dayMs) / 1000);

    // Recent files totaling 3000 bytes (over 2000 byte cap -> prune oldest down to <= 1500)
    const f1 = path.join(cacheData, "bbbb0001_0");
    const f2 = path.join(codeCache, "cccc0001_0");
    const f3 = path.join(codeCache, "dddd0001_0");
    await fsp.writeFile(f1, Buffer.alloc(1000, 2));
    await fsp.writeFile(f2, Buffer.alloc(1000, 3));
    await fsp.writeFile(f3, Buffer.alloc(1000, 4));
    await fsp.utimes(f1, (now - 3 * dayMs) / 1000, (now - 3 * dayMs) / 1000);
    await fsp.utimes(f2, (now - 2 * dayMs) / 1000, (now - 2 * dayMs) / 1000);
    await fsp.utimes(f3, (now - 1 * dayMs) / 1000, (now - 1 * dayMs) / 1000);

    const res = await pruneGeminiPartitionCache({
      profileDir: root,
      maxBytes: 2000,
      maxAgeMs: 7 * dayMs,
      now,
    });

    assert.equal(res.scannedFiles, 4);
    assert.equal(res.removedFiles, 3); // oldFile (expired) + f1 + f2 (oldest over budget)
    assert.equal(res.freedBytes, 3000);
    assert.equal(res.remainingBytes, 1000);

    // Survivors & protected files still intact
    assert.equal(fs.existsSync(oldFile), false);
    assert.equal(fs.existsSync(f1), false);
    assert.equal(fs.existsSync(f2), false);
    assert.equal(fs.existsSync(f3), true);
    assert.equal(fs.existsSync(path.join(part, "Cookies")), true);
    assert.equal(fs.existsSync(path.join(part, "Preferences")), true);
    assert.equal(fs.existsSync(path.join(cacheData, "index")), true);
    assert.equal(fs.existsSync(path.join(indexDir, "the-real-index")), true);

    // Also prunes Antigravity 2.40 hub-browser-agpa-gemini partition
    const nativePart = path.join(root, "Partitions", "hub-browser-agpa-gemini");
    const nativeCache = path.join(nativePart, "Cache", "Cache_Data");
    await fsp.mkdir(nativeCache, { recursive: true });
    const nativeOld = path.join(nativeCache, "eeee0001_0");
    await fsp.writeFile(nativeOld, Buffer.alloc(1200, 5));
    await fsp.utimes(
      nativeOld,
      (now - 9 * dayMs) / 1000,
      (now - 9 * dayMs) / 1000,
    );
    await fsp.writeFile(path.join(nativePart, "Cookies"), "native-session");
    const res2 = await pruneGeminiPartitionCache({
      profileDir: root,
      maxBytes: 2000,
      maxAgeMs: 7 * dayMs,
      now,
    });
    assert.equal(res2.removedFiles, 1);
    assert.equal(fs.existsSync(nativeOld), false);
    assert.equal(fs.existsSync(path.join(nativePart, "Cookies")), true);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("pruneStaleVersionDirs and pruneStaleEngines delete old version folders while keeping active version", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-ver-prune-"));
  try {
    const cuDir = path.join(root, "computer-use");
    await fsp.mkdir(path.join(cuDir, "driver-0.68.0"), { recursive: true });
    await fsp.mkdir(path.join(cuDir, "driver-0.73.0"), { recursive: true });
    await fsp.mkdir(path.join(cuDir, "driver-0.73.6"), { recursive: true });
    await fsp.writeFile(path.join(cuDir, "state.json"), "{}");

    const removedDrivers = await pruneStaleVersionDirs(
      cuDir,
      "driver-",
      "driver-0.73.6",
    );
    assert.deepEqual(removedDrivers.sort(), ["driver-0.68.0", "driver-0.73.0"]);
    assert.equal(fs.existsSync(path.join(cuDir, "driver-0.73.6")), true);
    assert.equal(fs.existsSync(path.join(cuDir, "state.json")), true);

    // Browser engine prune
    const activeEngine = path.join(
      root,
      "browser",
      "engine-" + browserEngineRelease.version,
    );
    const oldEngine = path.join(root, "browser", "engine-0.1.0");
    await fsp.mkdir(path.join(activeEngine, "build/src/bin"), {
      recursive: true,
    });
    await fsp.writeFile(
      path.join(activeEngine, "package.json"),
      JSON.stringify({
        name: "chrome-devtools-mcp",
        version: browserEngineRelease.version,
      }),
    );
    await fsp.writeFile(
      path.join(activeEngine, ".receipt.json"),
      JSON.stringify({
        version: browserEngineRelease.version,
        integrity: browserEngineRelease.integrity,
      }),
    );
    await fsp.writeFile(
      path.join(activeEngine, "build/src/bin/chrome-devtools-mcp.js"),
      "// ok",
    );
    await fsp.mkdir(oldEngine, { recursive: true });

    const removedEngines = await browserEngineInstall.pruneStaleEngines(root);
    assert.deepEqual(removedEngines, ["engine-0.1.0"]);
    assert.equal(fs.existsSync(oldEngine), false);
    assert.equal(fs.existsSync(activeEngine), true);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("rotateLogFile rolls oversized logs to single backup and skips small files", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-log-rot-"));
  try {
    const logPath = path.join(root, "helper.log");
    await fsp.writeFile(logPath, "small");
    assert.equal(rotateLogFile(logPath, { maxBytes: 100 }), false);
    assert.equal(fs.existsSync(logPath), true);

    await fsp.writeFile(logPath, "x".repeat(150));
    assert.equal(rotateLogFile(logPath, { maxBytes: 100 }), true);
    assert.equal(fs.existsSync(logPath), false);
    assert.equal(fs.readFileSync(logPath + ".1", "utf8").length, 150);

    // Rolling again replaces previous .1 backup instead of accumulating .2/.3
    await fsp.writeFile(logPath, "y".repeat(200));
    assert.equal(rotateLogFile(logPath, { maxBytes: 100 }), true);
    assert.equal(fs.readFileSync(logPath + ".1", "utf8").length, 200);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("transcript-reader enforces LRU cache cap and releases RAM on idle/aggressive prune; viewer bundle clears cleanly", async () => {
  pruneCaches({ aggressive: true });
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-mem-cap-"));
  try {
    for (let i = 0; i < 40; i++) {
      const hex = String(i).padStart(12, "0");
      const convId = `11111111-2222-4333-8444-${hex}`;
      const logs = path.join(root, convId, ".system_generated", "logs");
      await fsp.mkdir(logs, { recursive: true });
      await fsp.writeFile(
        path.join(logs, "transcript.jsonl"),
        JSON.stringify({
          type: "USER_INPUT",
          step_index: 0,
          content: "hello " + i,
        }) + "\n",
      );
      readTranscriptStats(`/c/${convId}`, { brainDir: root });
    }
    assert.ok(cacheStats().transcripts <= 32);

    pruneCaches({ idle: true });
    assert.ok(cacheStats().transcripts <= 4);

    pruneCaches({ aggressive: true });
    assert.deepEqual(cacheStats(), { transcripts: 0, analytics: 0, routedDb: 0 });

    let reads = 0;
    const loader = createViewerBundleLoader("ignored", async () => {
      reads++;
      return "bundle-" + reads;
    });
    assert.equal(await loader(), "bundle-1");
    assert.equal(await loader(), "bundle-1");
    loader.clear();
    assert.equal(await loader(), "bundle-2");
  } finally {
    pruneCaches({ aggressive: true });
    await fsp.rm(root, { recursive: true, force: true });
  }
});
