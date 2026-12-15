"use strict";

// Managed native 3D/2D desktop pet binary distribution & SHA256 verification.
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

const VERSION = "1.0.0";
const REPO = "L245T/antigravity-plugin";
const TAG_PREFIX = "pet-v";
const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;

// Pinned 6-architecture release matrix (hashes from native/pet build SHA256SUMS.txt).
const ASSETS = Object.freeze({
  "darwin-arm64": Object.freeze([
    "darwin-universal-binary.tar.gz",
    "dc7d897f27a887a9dea21bbd81381b9d9c92396fc035fd1191583b6667a90adf",
    Object.freeze([
      "antigravity-pet-darwin-universal",
      "antigravity-pet-macos",
    ]),
  ]),
  "darwin-x64": Object.freeze([
    "darwin-universal-binary.tar.gz",
    "dc7d897f27a887a9dea21bbd81381b9d9c92396fc035fd1191583b6667a90adf",
    Object.freeze([
      "antigravity-pet-darwin-universal",
      "antigravity-pet-macos",
    ]),
  ]),
  "win32-x64": Object.freeze([
    "win32-x64-binary.zip",
    "80ee8e11a526f7c8969a95e572af25da5bb056b0060ece484d9c77d157197e55",
    Object.freeze([
      "antigravity-pet-win32-x64.exe",
      "antigravity-pet-windows.exe",
    ]),
  ]),
  "win32-arm64": Object.freeze([
    "win32-arm64-binary.zip",
    "0380ec0f4e2ae11f93b93c6951da2aa29a8034ac450e936ecd3136a0257dc072",
    Object.freeze([
      "antigravity-pet-win32-arm64.exe",
      "antigravity-pet-windows.exe",
    ]),
  ]),
  "linux-x64": Object.freeze([
    "linux-x64-binary.tar.gz",
    "ea807fbfd90f53dd6912b9b530fef1ff1bd457923ed902664ea313e0062fe36e",
    Object.freeze(["antigravity-pet-linux-x64", "antigravity-pet-linux"]),
  ]),
  "linux-arm64": Object.freeze([
    "linux-arm64-binary.tar.gz",
    "09638bafcf3d71af7a10bd047f59c151a5d5f696fc091ebcd8642d7722b3fe4c",
    Object.freeze(["antigravity-pet-linux-arm64", "antigravity-pet-linux"]),
  ]),
});

const PET_RELEASES = Object.freeze([[VERSION, ASSETS]]);

function assetFor(platform = process.platform, arch = process.arch) {
  const key = `${platform}-${arch}`;
  const entry = ASSETS[key];
  if (!entry) return null;
  const [archive, sha256, executables] = entry;
  return {
    key,
    version: VERSION,
    archive,
    sha256,
    executables,
    url: `https://github.com/${REPO}/releases/download/${TAG_PREFIX}${VERSION}/${archive}`,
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
  { platform = process.platform, arch = process.arch } = {},
) {
  const root = binRoot(configDir);
  for (const [version, assets] of PET_RELEASES) {
    const entry = assets[`${platform}-${arch}`];
    if (!entry) continue;
    const [, expectedSha, executables] = entry;
    const folder = path.join(root, `pet-${version}`);
    let stat;
    try {
      stat = await fs.lstat(folder);
    } catch {
      continue;
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
    try {
      const receiptPath = path.join(folder, "receipt.json");
      const receiptStat = await fs.lstat(receiptPath);
      if (!receiptStat.isFile() || receiptStat.size > 4096) continue;
      const receipt = JSON.parse(await fs.readFile(receiptPath, "utf8"));
      if (receipt.version !== version || receipt.sha256 !== expectedSha)
        continue;
    } catch {
      continue;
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
  }
  return null;
}

function localSearchRoots({ runtimeDir, sourceDir } = {}) {
  const roots = [];
  const add = (p) => {
    if (p && !roots.includes(p)) roots.push(p);
  };
  const repoRoot = path.resolve(__dirname, "..");
  add(sourceDir);
  if (sourceDir) add(path.dirname(sourceDir));
  add(repoRoot);
  add(path.dirname(repoRoot));
  add(runtimeDir);
  return roots;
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

  // Prefer freshly compiled in-repo native build during source development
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
  for (const root of roots) {
    for (const rel of devBuiltCandidates) {
      const candidate = path.join(root, rel);
      if (await isFile(candidate)) {
        return { version: VERSION, file: candidate, source: "local" };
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
  for (const root of roots) {
    for (const rel of distCandidates) {
      const candidate = path.join(root, rel);
      if (await isFile(candidate)) {
        return { version: VERSION, file: candidate, source: "local" };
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
) {
  const asset = assetFor(platform, arch);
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
  return { version: VERSION, sha256: asset.sha256, archive: asset.archive };
}

async function defaultExtract(
  archivePath,
  destDir,
  platform = process.platform,
) {
  if (platform === "win32") {
    const psExe = path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    await execFileAsync(
      psExe,
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Expand-Archive -LiteralPath $args[0] -DestinationPath $args[1] -Force",
        archivePath,
        destDir,
      ],
      { timeout: 60000, windowsHide: true },
    );
    return;
  }
  await execFileAsync("tar", ["-xzf", archivePath, "-C", destDir], {
    timeout: 60000,
  });
}

async function install(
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
  } = {},
) {
  const asset = assetFor(platform, arch);
  if (!asset) throw Error("Unsupported desktop pet platform.");
  const root = binRoot(configDir);
  const targetDir = path.join(root, `pet-${VERSION}`);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const tempDir = await fs.mkdtemp(path.join(root, ".pet-install-"));
  try {
    const archiveDest = path.join(
      tempDir,
      platform === "win32" ? "pet-release.zip" : "pet-release.tar.gz",
    );
    let receipt;
    const localArchive = await findLocalVerifiedArchive({
      platform,
      arch,
      runtimeDir,
      sourceDir,
    });
    if (localArchive) {
      onProgress({ phase: "verify" });
      await fs.copyFile(localArchive, archiveDest);
      receipt = {
        version: VERSION,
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
    await fs.rm(targetDir, { recursive: true, force: true });
    await fs.rename(payload, targetDir);
    const installedFile = path.join(targetDir, path.basename(exePath));
    return {
      ...receipt,
      folder: targetDir,
      file: installedFile,
      source: "installed",
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

module.exports = {
  VERSION,
  REPO,
  TAG_PREFIX,
  ASSETS,
  assetFor,
  binRoot,
  installedBinary,
  findLocalBinary,
  findLocalVerifiedArchive,
  downloadVerified,
  install,
};
