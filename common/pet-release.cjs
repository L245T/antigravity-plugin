"use strict";

// Managed native 3D/2D desktop pet binary distribution & SHA256 verification.
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

const VERSION = "2.1.0";
const REPO = "L245T/antigravity-plugin";
const TAG_PREFIX = "pet-v";
const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;

// Pinned 6-architecture release matrix (hashes from native/pet build SHA256SUMS.txt).
const ASSETS = Object.freeze({
  "darwin-arm64": Object.freeze([
    "darwin-universal-binary.tar.gz",
    "5cb8179ee36f04c4e1576e0e27dff0e1bc08878456f8b743eec3dec06cac805f",
    Object.freeze([
      "antigravity-pet-darwin-universal",
      "antigravity-pet-macos",
    ]),
  ]),
  "darwin-x64": Object.freeze([
    "darwin-universal-binary.tar.gz",
    "5cb8179ee36f04c4e1576e0e27dff0e1bc08878456f8b743eec3dec06cac805f",
    Object.freeze([
      "antigravity-pet-darwin-universal",
      "antigravity-pet-macos",
    ]),
  ]),
  "win32-x64": Object.freeze([
    "win32-x64-binary.zip",
    "fcf1fc68b75914c654b503a6a03624e3c30bae5cbad54b81b9bd0dc94826f8b0",
    Object.freeze([
      "antigravity-pet-win32-x64.exe",
      "antigravity-pet-windows.exe",
    ]),
  ]),
  "win32-arm64": Object.freeze([
    "win32-arm64-binary.zip",
    "bb8876828d65da200f68f138de4dfd3edce920f95dff21d58f684f1a310b160c",
    Object.freeze([
      "antigravity-pet-win32-arm64.exe",
      "antigravity-pet-windows.exe",
    ]),
  ]),
  "linux-x64": Object.freeze([
    "linux-x64-binary.tar.gz",
    "5b62793dc0bf921c2216b3e21537c055d047309b29aed352238b2d69dd64e1df",
    Object.freeze(["antigravity-pet-linux-x64", "antigravity-pet-linux"]),
  ]),
  "linux-arm64": Object.freeze([
    "linux-arm64-binary.tar.gz",
    "b2507a307a56a4cc7cf43f80b56f5b81832862f7e30428b0695e17757ed533b1",
    Object.freeze(["antigravity-pet-linux-arm64", "antigravity-pet-linux"]),
  ]),
});

const PREVIOUS_ASSETS_2_0_0 = Object.freeze({
  "darwin-arm64": Object.freeze([
    "darwin-universal-binary.tar.gz",
    "914ce05575817d570f6bd568d17a28c6aac57e03ed4ee7c5b6938f45457395ab",
    Object.freeze([
      "antigravity-pet-darwin-universal",
      "antigravity-pet-macos",
    ]),
  ]),
  "darwin-x64": Object.freeze([
    "darwin-universal-binary.tar.gz",
    "914ce05575817d570f6bd568d17a28c6aac57e03ed4ee7c5b6938f45457395ab",
    Object.freeze([
      "antigravity-pet-darwin-universal",
      "antigravity-pet-macos",
    ]),
  ]),
  "win32-x64": Object.freeze([
    "win32-x64-binary.zip",
    "be0bfcaffd8cfd02f7cd395da4d8e2e99017bc7d86179ea5d8f04fffb81bd578",
    Object.freeze([
      "antigravity-pet-win32-x64.exe",
      "antigravity-pet-windows.exe",
    ]),
  ]),
  "win32-arm64": Object.freeze([
    "win32-arm64-binary.zip",
    "c442c5d8d4add57e472bf94868f0c36389ce9205c3311d27e485dfbd27a317a6",
    Object.freeze([
      "antigravity-pet-win32-arm64.exe",
      "antigravity-pet-windows.exe",
    ]),
  ]),
  "linux-x64": Object.freeze([
    "linux-x64-binary.tar.gz",
    "2fcec0f745ae4fd5106e8a78c04db569a014e7def2e1efdad6d2b7da3009af23",
    Object.freeze(["antigravity-pet-linux-x64", "antigravity-pet-linux"]),
  ]),
  "linux-arm64": Object.freeze([
    "linux-arm64-binary.tar.gz",
    "64c10938bc650a1e746dd0db946ee65c0feda737f114f0220ae9948d39a71bc4",
    Object.freeze(["antigravity-pet-linux-arm64", "antigravity-pet-linux"]),
  ]),
});

const PET_RELEASES = Object.freeze([
  [VERSION, ASSETS],
  ["2.0.0", PREVIOUS_ASSETS_2_0_0],
]);

function assetFor(
  platform = process.platform,
  arch = process.arch,
  assets = ASSETS,
) {
  const key = `${platform}-${arch}`;
  const entry = assets?.[key];
  if (!entry) return null;
  const [archive, sha256, executables, platformVersion] = entry;
  const version =
    typeof platformVersion === "string" && platformVersion.trim()
      ? platformVersion.trim()
      : VERSION;
  return {
    key,
    version,
    archive,
    sha256,
    executables,
    url: `https://github.com/${REPO}/releases/download/${TAG_PREFIX}${version}/${archive}`,
  };
}

function binRoot(configDir) {
  return path.join(configDir, "bin", "pet");
}

async function isFile(filePath) {
  try {
    const stat = await fs.lstat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function findExecutableInDir(dir, candidates) {
  for (const name of candidates) {
    const full = path.join(dir, name);
    if (await isFile(full)) return full;
  }
  return null;
}

async function installedBinary(
  configDir,
  { platform = process.platform, arch = process.arch, assets = ASSETS } = {},
) {
  const root = binRoot(configDir);
  const asset = assetFor(platform, arch, assets);
  if (!asset) return null;
  const { version, sha256: expectedSha, executables } = asset;
  const folder = path.join(root, `pet-${version}`);
  let stat;
  try {
    stat = await fs.lstat(folder);
  } catch {
    return null;
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) return null;
  try {
    const receiptPath = path.join(folder, "receipt.json");
    const receiptStat = await fs.lstat(receiptPath);
    if (!receiptStat.isFile() || receiptStat.size > 4096) return null;
    const receipt = JSON.parse(await fs.readFile(receiptPath, "utf8"));
    if (receipt.version !== version || receipt.sha256 !== expectedSha)
      return null;
  } catch {
    return null;
  }
  const file = await findExecutableInDir(folder, executables);
  if (file) {
    return {
      version,
      sha256: expectedSha,
      folder,
      file,
      source: "installed",
    };
  }
  return null;
}

async function hasPreviousInstallation(
  configDir,
  { platform = process.platform, arch = process.arch, assets = ASSETS } = {},
) {
  if (!configDir) return false;
  const asset = assetFor(platform, arch, assets);
  if (!asset) return false;
  const root = binRoot(configDir);
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
    if (!ent.name.startsWith("pet-")) continue;
    const folder = path.join(root, ent.name);
    const exe = await findExecutableInDir(folder, asset.executables);
    if (exe) return true;
    try {
      const receiptPath = path.join(folder, "receipt.json");
      const rStat = await fs.lstat(receiptPath);
      if (rStat.isFile() && rStat.size <= 4096) {
        const receipt = JSON.parse(await fs.readFile(receiptPath, "utf8"));
        if (typeof receipt?.version === "string" && typeof receipt?.sha256 === "string") {
          return true;
        }
      }
    } catch {}
  }
  return false;
}

async function pruneOldInstallations(
  configDir,
  keepVersion = VERSION,
  { keepPreviousCount = 1 } = {},
) {
  if (!configDir) return 0;
  const root = binRoot(configDir);
  const keepName = `pet-${keepVersion}`;
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return 0;
  }
  const staleCandidates = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
    if (!ent.name.startsWith("pet-") || ent.name === keepName) continue;
    const full = path.join(root, ent.name);
    let mtimeMs = 0;
    try {
      mtimeMs = (await fs.stat(full)).mtimeMs || 0;
    } catch {}
    staleCandidates.push({ name: ent.name, full, mtimeMs });
  }
  staleCandidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const keepN = Math.max(0, Number(keepPreviousCount) || 0);
  const toDelete = staleCandidates.slice(keepN);
  let removed = 0;
  for (const item of toDelete) {
    try {
      await fs.rm(item.full, { recursive: true, force: true });
      removed++;
    } catch {}
  }
  return removed;
}

async function cleanupStaleTempDirs(
  configDir,
  { maxAgeMs = 60 * 60 * 1000, now = Date.now() } = {},
) {
  if (!configDir) return 0;
  const root = binRoot(configDir);
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return 0;
  }
  let removed = 0;
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
    if (
      !ent.name.startsWith(".pet-install-") &&
      !ent.name.startsWith(".pet-backup-")
    ) {
      continue;
    }
    const full = path.join(root, ent.name);
    try {
      const stat = await fs.lstat(full);
      if (now - stat.mtimeMs < maxAgeMs) continue;
      await fs.rm(full, { recursive: true, force: true });
      removed++;
    } catch {}
  }
  return removed;
}

function localSearchRoots({ runtimeDir, sourceDir } = {}) {
  const roots = [];
  const add = (p) => {
    if (p && !roots.includes(p)) roots.push(p);
  };
  const repoRoot = path.resolve(__dirname, "..");
  add(sourceDir);
  add(repoRoot);
  add(runtimeDir);
  return roots;
}

async function isDevSourceCheckout(root) {
  if (!root) return false;
  return isFile(path.join(root, "native", "pet", "pet-common", "state.hpp"));
}

async function findLocalBinary({
  configDir,
  platform = process.platform,
  arch = process.arch,
  runtimeDir = "",
  sourceDir = "",
  env = process.env,
} = {}) {
  const envPath = String(env?.AGPA_PET_BINARY || "").trim();
  if (envPath && (await isFile(envPath))) {
    return { version: "local", file: envPath, source: "env" };
  }

  const asset = assetFor(platform, arch);
  if (!asset) return null;

  // Prefer freshly compiled in-repo native build ONLY inside an actual source checkout.
  // Production installs without native/pet/pet-common/state.hpp always resolve the verified installed binary.
  const roots = localSearchRoots({ runtimeDir, sourceDir });
  const devBuiltCandidates = [];
  if (platform === "darwin") {
    devBuiltCandidates.push(
      path.join("native", "pet", "pet-macos", "antigravity-pet-macos"),
      path.join("pet-macos", "antigravity-pet-macos"),
    );
  } else if (platform === "linux") {
    devBuiltCandidates.push(
      path.join("native", "pet", "pet-linux", "antigravity-pet-linux"),
      path.join("pet-linux", "antigravity-pet-linux"),
    );
  } else if (platform === "win32") {
    const cmakeArch = arch === "arm64" ? "ARM64" : "x64";
    devBuiltCandidates.push(
      path.join(
        "native",
        "pet",
        "pet-windows",
        `build-${cmakeArch}`,
        "Release",
        "antigravity-pet-windows.exe",
      ),
      path.join(
        "pet-windows",
        `build-${cmakeArch}`,
        "Release",
        "antigravity-pet-windows.exe",
      ),
    );
  }
  const devRoots = [];
  for (const root of roots) {
    if (await isDevSourceCheckout(root)) {
      devRoots.push(root);
      for (const rel of devBuiltCandidates) {
        const candidate = path.join(root, rel);
        if (await isFile(candidate)) {
          return { version: asset.version, file: candidate, source: "local" };
        }
      }
    }
  }

  if (configDir) {
    const installed = await installedBinary(configDir, { platform, arch });
    if (installed) return installed;
  }

  const distCandidates = [];
  for (const exe of asset.executables) {
    distCandidates.push(path.join("pet-dist", exe));
    distCandidates.push(path.join("native", "pet", "pet-dist", exe));
  }
  for (const root of devRoots) {
    for (const rel of distCandidates) {
      const candidate = path.join(root, rel);
      if (await isFile(candidate)) {
        return { version: asset.version, file: candidate, source: "local" };
      }
    }
  }
  return null;
}

async function sha256File(filePath) {
  const data = await fs.readFile(filePath);
  if (data.length > MAX_ARCHIVE_BYTES) {
    throw Error("Desktop pet archive is too large.");
  }
  return crypto.createHash("sha256").update(data).digest("hex");
}

async function findLocalVerifiedArchive({
  platform = process.platform,
  arch = process.arch,
  runtimeDir = "",
  sourceDir = "",
} = {}) {
  const asset = assetFor(platform, arch);
  if (!asset) return null;
  for (const root of localSearchRoots({ runtimeDir, sourceDir })) {
    for (const rel of [
      path.join("pet-dist", asset.archive),
      path.join("native", "pet", "pet-dist", asset.archive),
    ]) {
      const candidate = path.join(root, rel);
      if (!(await isFile(candidate))) continue;
      const digest = await sha256File(candidate).catch(() => "");
      if (digest === asset.sha256) return candidate;
    }
  }
  return null;
}

async function downloadVerified(
  destination,
  platform = process.platform,
  arch = process.arch,
  fetcher = fetch,
  signal,
  onProgress = () => {},
  assets = ASSETS,
) {
  const asset = assetFor(platform, arch, assets);
  if (!asset) throw Error("Unsupported desktop pet platform.");
  const combinedSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(120000)])
    : AbortSignal.timeout(120000);
  const response = await fetcher(asset.url, { signal: combinedSignal });
  if (!response.ok || !response.body) {
    throw Error(`Desktop pet download failed (HTTP ${response.status || 0}).`);
  }
  const file = await fs.open(destination, "wx", 0o600);
  const hash = crypto.createHash("sha256");
  let size = 0;
  const length = Number(response.headers?.get?.("content-length"));
  const total = Number.isSafeInteger(length) && length > 0 ? length : null;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_ARCHIVE_BYTES) {
        throw Error("Desktop pet archive is too large.");
      }
      hash.update(chunk);
      await file.writeFile(chunk);
      onProgress({ phase: "download", received: size, total });
    }
    await file.sync();
  } finally {
    await file.close();
  }
  onProgress({ phase: "verify", received: size, total });
  if (hash.digest("hex") !== asset.sha256) {
    throw Error("Desktop pet checksum verification failed.");
  }
  return { version: asset.version, sha256: asset.sha256, archive: asset.archive };
}

async function defaultExtract(
  archivePath,
  destDir,
  platform = process.platform,
  execFn = execFileAsync,
) {
  if (platform === "win32") {
    const sysRoot = process.env.SystemRoot || "C:\\Windows";
    const tarExe = path.join(sysRoot, "System32", "tar.exe");
    try {
      await execFn(tarExe, ["-xf", archivePath, "-C", destDir], {
        timeout: 60000,
        windowsHide: true,
      });
      return;
    } catch {
      // Fall back to PowerShell Expand-Archive via env vars (Windows PowerShell 5.1 -Command ignores positional $args).
    }
    const psExe = path.join(
      sysRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    await execFn(
      psExe,
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Expand-Archive -LiteralPath $env:AGPA_ZIP_SRC -DestinationPath $env:AGPA_ZIP_DST -Force",
      ],
      {
        timeout: 60000,
        windowsHide: true,
        env: {
          ...process.env,
          AGPA_ZIP_SRC: archivePath,
          AGPA_ZIP_DST: destDir,
        },
      },
    );
    return;
  }
  await execFn("tar", ["-xzf", archivePath, "-C", destDir], {
    timeout: 60000,
  });
}

async function pathExists(p) {
  try {
    await fs.lstat(p);
    return true;
  } catch {
    return false;
  }
}

async function moveDirectoryWithRetry(
  srcDir,
  targetDir,
  platform,
  { renameFn = fs.rename, cpFn = fs.cp, rmFn = fs.rm } = {},
) {
  const transientCodes = new Set(["EPERM", "EACCES", "EBUSY", "ENOTEMPTY"]);
  const maxAttempts = platform === "win32" ? 5 : 2;
  const hadExisting = await pathExists(targetDir);
  const backupDir = hadExisting
    ? path.join(
        path.dirname(targetDir),
        `.pet-backup-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
      )
    : "";

  const retryOp = async (fn) => {
    let lastErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await fn();
        return;
      } catch (error) {
        lastErr = error;
        if (!transientCodes.has(error?.code) || attempt === maxAttempts) break;
        await new Promise((r) => setTimeout(r, 150 * attempt));
      }
    }
    throw lastErr;
  };

  let movedExistingToBackup = false;
  if (hadExisting) {
    await retryOp(() => renameFn(targetDir, backupDir));
    movedExistingToBackup = true;
  }

  try {
    try {
      await retryOp(() => renameFn(srcDir, targetDir));
    } catch (renameErr) {
      if (platform === "win32" && transientCodes.has(renameErr?.code)) {
        await rmFn(targetDir, { recursive: true, force: true }).catch(() => {});
        await cpFn(srcDir, targetDir, { recursive: true, force: true });
        await rmFn(srcDir, { recursive: true, force: true }).catch(() => {});
      } else {
        throw renameErr;
      }
    }
  } catch (installErr) {
    // Roll back: restore the previous working installation if placing the new directory failed.
    if (movedExistingToBackup) {
      await rmFn(targetDir, { recursive: true, force: true }).catch(() => {});
      await renameFn(backupDir, targetDir).catch(() => {});
    }
    throw installErr;
  }

  if (movedExistingToBackup) {
    await rmFn(backupDir, { recursive: true, force: true }).catch(() => {});
  }
}

const inFlightInstalls = new Map();

async function installImpl(
  configDir,
  {
    platform = process.platform,
    arch = process.arch,
    runtimeDir = "",
    sourceDir = "",
    fetcher = fetch,
    signal,
    onProgress = () => {},
    extract = defaultExtract,
    assets = ASSETS,
    keepPreviousCount = 1,
  } = {},
) {
  const asset = assetFor(platform, arch, assets);
  if (!asset) throw Error("Unsupported desktop pet platform.");
  const root = binRoot(configDir);
  const targetDir = path.join(root, `pet-${asset.version}`);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  await cleanupStaleTempDirs(configDir).catch(() => {});
  const tempDir = await fs.mkdtemp(path.join(root, ".pet-install-"));
  try {
    const archiveDest = path.join(
      tempDir,
      platform === "win32" ? "pet-release.zip" : "pet-release.tar.gz",
    );
    let receipt;
    const localArchive =
      assets === ASSETS
        ? await findLocalVerifiedArchive({
            platform,
            arch,
            runtimeDir,
            sourceDir,
          })
        : null;
    if (localArchive) {
      onProgress({ phase: "verify" });
      await fs.copyFile(localArchive, archiveDest);
      receipt = {
        version: asset.version,
        sha256: asset.sha256,
        archive: asset.archive,
        source: "local-archive",
      };
    } else {
      onProgress({ phase: "download", received: 0, total: null });
      receipt = await downloadVerified(
        archiveDest,
        platform,
        arch,
        fetcher,
        signal,
        onProgress,
        assets,
      );
    }
    const payload = path.join(tempDir, "payload");
    await fs.mkdir(payload, { mode: 0o700 });
    onProgress({ phase: "extract" });
    await extract(archiveDest, payload, platform);
    const exePath = await findExecutableInDir(payload, asset.executables);
    if (!exePath) {
      throw Error("Desktop pet executable was not found in release archive.");
    }
    if (platform !== "win32") {
      await fs.chmod(exePath, 0o755);
    }
    await fs.writeFile(
      path.join(payload, "receipt.json"),
      JSON.stringify(receipt) + "\n",
      { mode: 0o600 },
    );
    await moveDirectoryWithRetry(payload, targetDir, platform);
    await pruneOldInstallations(configDir, asset.version, {
      keepPreviousCount,
    }).catch(() => {});
    const installedFile = path.join(targetDir, path.basename(exePath));
    return {
      ...receipt,
      folder: targetDir,
      file: installedFile,
      source: "installed",
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function install(configDir, options = {}) {
  const platform = options.platform || process.platform;
  const arch = options.arch || process.arch;
  const lockKey = `${path.resolve(String(configDir || ""))}::${platform}-${arch}`;
  const prev = inFlightInstalls.get(lockKey);
  const run = (prev ? prev.catch(() => {}) : Promise.resolve()).then(() =>
    installImpl(configDir, options),
  );
  inFlightInstalls.set(lockKey, run);
  try {
    return await run;
  } finally {
    if (inFlightInstalls.get(lockKey) === run) {
      inFlightInstalls.delete(lockKey);
    }
  }
}

async function uninstallAll(configDir) {
  if (!configDir) return { removed: [] };
  const root = binRoot(configDir);
  let stat;
  try {
    stat = await fs.lstat(root);
  } catch {
    return { removed: [] };
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) return { removed: [] };
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const removed = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
    if (
      !ent.name.startsWith("pet-") &&
      !ent.name.startsWith(".pet-install-") &&
      !ent.name.startsWith(".pet-old-")
    ) {
      continue;
    }
    const target = path.join(root, ent.name);
    await fs.rm(target, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    removed.push(ent.name);
  }
  await fs.rmdir(root).catch(() => {});
  return { removed };
}

module.exports = {
  VERSION,
  REPO,
  TAG_PREFIX,
  ASSETS,
  PET_RELEASES,
  assetFor,
  binRoot,
  installedBinary,
  hasPreviousInstallation,
  pruneOldInstallations,
  cleanupStaleTempDirs,
  uninstallAll,
  moveDirectoryWithRetry,
  findLocalBinary,
  findLocalVerifiedArchive,
  downloadVerified,
  defaultExtract,
  install,
};
