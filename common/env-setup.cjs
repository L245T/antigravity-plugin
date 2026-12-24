"use strict";

// Cross-platform Environment Setup manager:
// - Managed portable Node.js LTS installer (official nodejs.org dist + SHASUMS256.txt SHA-256 verification)
// - Unified status & one-click install / enable / disable / uninstall orchestration across all plugin dependencies:
//   1. Node.js (npx) runtime
//   2. Desktop pet native binary
//   3. Computer use (Cua Driver + Linux helper)
//   4. External browser Chrome DevTools MCP engine
//   5. External browser Playwright MCP Bridge extension
//   6. OS-specific platform environment readiness & copyable manual commands + GitHub guide links.

const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { getPaths } = require("./platform-paths.cjs");
const browserEngine = require("./browser-engine.cjs");
const browserEngineInstall = require("./browser-engine-install.cjs");
const { defaultResolveNpx } = require("./companion.cjs");

const execFileAsync = promisify(execFile);

const NODE_LTS_VERSION = "v22.14.0";
const NODE_DIST_BASE = `https://nodejs.org/dist/${NODE_LTS_VERSION}`;
const MAX_NODE_ARCHIVE_BYTES = 120 * 1024 * 1024;
const DOC_BASE_URL = "https://github.com/L245T/antigravity-plugin/blob/main";

function docUrlForLanguage(lang) {
  if (lang === "zh") return `${DOC_BASE_URL}/docs/ENVIRONMENT_SETUP.md`;
  if (lang === "zh-TW") return `${DOC_BASE_URL}/docs/zh-TW/ENVIRONMENT_SETUP.md`;
  return `${DOC_BASE_URL}/docs/en/ENVIRONMENT_SETUP.md`;
}

function nodeAssetFor(
  platform = process.platform,
  arch = process.arch,
  version = NODE_LTS_VERSION,
) {
  const base = `https://nodejs.org/dist/${version}`;
  const key = `${platform}-${arch}`;
  const map = {
    "darwin-arm64": `node-${version}-darwin-arm64.tar.gz`,
    "darwin-x64": `node-${version}-darwin-x64.tar.gz`,
    "linux-x64": `node-${version}-linux-x64.tar.gz`,
    "linux-arm64": `node-${version}-linux-arm64.tar.gz`,
    "win32-x64": `node-${version}-win-x64.zip`,
    "win32-arm64": `node-${version}-win-arm64.zip`,
  };
  const archive = map[key];
  if (!archive) return null;
  return {
    key,
    version,
    archive,
    url: `${base}/${archive}`,
    shasumsUrl: `${base}/SHASUMS256.txt`,
    ext: archive.endsWith(".zip") ? "zip" : "tar.gz",
  };
}

function parseSha256FromSums(text, filename) {
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = /^([a-f0-9]{64})\s+\*?(.+)$/i.exec(line.trim());
    if (m && m[2].trim() === filename) return m[1].toLowerCase();
  }
  return null;
}

function managedNodeRoot(configDir) {
  return path.join(configDir, "runtime", "node");
}

function managedNodeBinPaths(configDir, platform = process.platform) {
  const root = managedNodeRoot(configDir);
  if (platform === "win32") {
    return {
      root,
      binDir: root,
      node: path.join(root, "node.exe"),
      npx: path.join(root, "npx.cmd"),
      npxCli: path.join(root, "node_modules", "npm", "bin", "npx-cli.js"),
    };
  }
  return {
    root,
    binDir: path.join(root, "bin"),
    node: path.join(root, "bin", "node"),
    npx: path.join(root, "bin", "npx"),
    npxCli: path.join(root, "lib", "node_modules", "npm", "bin", "npx-cli.js"),
  };
}

async function isRegularFile(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function installedManagedNode(
  configDir,
  { platform = process.platform } = {},
) {
  const paths = managedNodeBinPaths(configDir, platform);
  try {
    const rootStat = await fs.lstat(paths.root);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) return null;
    const receiptPath = path.join(paths.root, ".receipt.json");
    const rStat = await fs.lstat(receiptPath);
    if (!rStat.isFile() || rStat.isSymbolicLink() || rStat.size > 4096)
      return null;
    const receipt = JSON.parse(await fs.readFile(receiptPath, "utf8"));
    if (typeof receipt?.version !== "string" || !receipt.version) return null;
    const hasNode = await isRegularFile(paths.node);
    const hasNpx =
      (await isRegularFile(paths.npxCli)) || (await isRegularFile(paths.npx));
    if (!hasNode || !hasNpx) return null;
    return {
      version: receipt.version,
      sha256: receipt.sha256 || "",
      root: paths.root,
      node: paths.node,
      npx: paths.npx,
      npxCli: paths.npxCli,
    };
  } catch {
    return null;
  }
}

async function probeNodeVersion(nodeBinary) {
  try {
    const { stdout } = await execFileAsync(nodeBinary, ["-v"], {
      timeout: 5000,
      windowsHide: true,
      maxBuffer: 16384,
    });
    const trimmed = String(stdout || "").trim();
    return /^v\d+\.\d+\.\d+/.test(trimmed) ? trimmed : "";
  } catch {
    return "";
  }
}

async function detectNodeRuntime({
  configDir,
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
  resolveNpxImpl = defaultResolveNpx,
  probeVersionImpl = probeNodeVersion,
} = {}) {
  const managed = await installedManagedNode(configDir, { platform });
  const systemNpx = await resolveNpxImpl({
    platform,
    env,
    home,
    configDir: "",
  }).catch(() => null);
  const resolved = await resolveNpxImpl({
    platform,
    env,
    home,
    configDir,
  }).catch(() => null);

  let systemVersion = "";
  if (systemNpx) {
    const nodeCandidate =
      platform === "win32"
        ? path.win32.join(systemNpx.dir, "node.exe")
        : path.join(systemNpx.dir, "node");
    if (await isRegularFile(nodeCandidate)) {
      systemVersion = await probeVersionImpl(nodeCandidate);
    }
  }

  const source = managed
    ? systemNpx
      ? "managed+system"
      : "managed"
    : systemNpx
      ? "system"
      : "none";

  return {
    installed: Boolean(managed || systemNpx || resolved),
    managedInstalled: Boolean(managed),
    systemInstalled: Boolean(systemNpx),
    source,
    version: managed?.version || systemVersion || "",
    managedVersion: managed?.version || "",
    systemVersion,
    path: managed?.node || systemNpx?.command || resolved?.command || "",
  };
}

function resolveWindowsPowerShell(env = process.env) {
  const sysRoot = env.SystemRoot || env.WINDIR || "C:\\Windows";
  return path.win32.join(
    sysRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
}

async function defaultExtractNodeArchive(archivePath, destDir, platform, env = process.env) {
  if (platform === "win32") {
    const psExe = resolveWindowsPowerShell(env);
    const staging = destDir + "-unzip";
    await fs.mkdir(staging, { recursive: true, mode: 0o700 });
    try {
      await execFileAsync(
        psExe,
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          "Expand-Archive -LiteralPath $env:AGPA_NODE_ARCHIVE -DestinationPath $env:AGPA_NODE_STAGE -Force",
        ],
        {
          timeout: 180000,
          windowsHide: true,
          env: {
            ...env,
            AGPA_NODE_ARCHIVE: archivePath,
            AGPA_NODE_STAGE: staging,
          },
        },
      );
      const entries = await fs.readdir(staging, { withFileTypes: true });
      const inner = entries.find((e) => e.isDirectory() && e.name.startsWith("node-"));
      const srcDir = inner ? path.join(staging, inner.name) : staging;
      await fs.rm(destDir, { recursive: true, force: true }).catch(() => {});
      await fs.rename(srcDir, destDir);
    } finally {
      await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
    }
    return;
  }
  await fs.mkdir(destDir, { recursive: true, mode: 0o700 });
  await execFileAsync(
    "tar",
    ["-xzf", archivePath, "-C", destDir, "--strip-components=1"],
    { timeout: 180000, windowsHide: true },
  );
}

async function downloadToFileVerified(
  url,
  expectedSha256,
  destPath,
  { fetcher = fetch, signal, onProgress = () => {} } = {},
) {
  const res = await fetcher(url, {
    redirect: "follow",
    signal: signal || AbortSignal.timeout(180000),
  });
  if (!res.ok) throw Error(`Download failed (HTTP ${res.status}).`);
  const totalHeader = Number(res.headers?.get?.("content-length"));
  const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : null;
  const hash = crypto.createHash("sha256");
  const handle = await fs.open(destPath, "w", 0o600);
  let received = 0;
  try {
    if (res.body && typeof res.body[Symbol.asyncIterator] === "function") {
      for await (const chunk of res.body) {
        const buf = Buffer.from(chunk);
        received += buf.length;
        if (received > MAX_NODE_ARCHIVE_BYTES) {
          throw Error("Node.js archive exceeds maximum allowed size.");
        }
        hash.update(buf);
        await handle.write(buf);
        onProgress({ phase: "download", received, total });
      }
    } else {
      const buf = Buffer.from(await res.arrayBuffer());
      received = buf.length;
      if (received > MAX_NODE_ARCHIVE_BYTES) {
        throw Error("Node.js archive exceeds maximum allowed size.");
      }
      hash.update(buf);
      await handle.write(buf);
      onProgress({ phase: "download", received, total: total || received });
    }
  } finally {
    await handle.close();
  }
  onProgress({ phase: "verify", received, total });
  const actual = hash.digest("hex");
  if (expectedSha256 && actual !== expectedSha256.toLowerCase()) {
    throw Error("Node.js archive SHA-256 verification failed.");
  }
  return actual;
}

async function swapDirectoryAtomic(sourceDir, targetDir) {
  const parent = path.dirname(targetDir);
  const backupDir = path.join(
    parent,
    `.node-old-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  let hadExisting = false;
  try {
    await fs.lstat(targetDir);
    hadExisting = true;
  } catch {}
  if (hadExisting) {
    await fs.rename(targetDir, backupDir);
  }
  try {
    await fs.rename(sourceDir, targetDir);
  } catch (err) {
    if (hadExisting) {
      await fs.rename(backupDir, targetDir).catch(() => {});
    }
    throw err;
  }
  if (hadExisting) {
    await fs.rm(backupDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function installManagedNode(
  configDir,
  {
    platform = process.platform,
    arch = process.arch,
    version = NODE_LTS_VERSION,
    fetcher = fetch,
    extract = defaultExtractNodeArchive,
    probeVersionImpl = probeNodeVersion,
    signal,
    onProgress = () => {},
  } = {},
) {
  const asset = nodeAssetFor(platform, arch, version);
  if (!asset) throw Error("Unsupported platform for managed Node.js installation.");
  const runtimeDir = path.join(configDir, "runtime");
  await fs.mkdir(runtimeDir, { recursive: true, mode: 0o700 });
  const tempDir = await fs.mkdtemp(path.join(runtimeDir, ".node-install-"));
  try {
    onProgress({ phase: "verify", received: 0, total: null });
    const sumsRes = await fetcher(asset.shasumsUrl, {
      redirect: "follow",
      signal: signal || AbortSignal.timeout(30000),
    });
    if (!sumsRes.ok) {
      throw Error(`Unable to fetch official Node.js SHASUMS256.txt (HTTP ${sumsRes.status}).`);
    }
    const sumsText = await sumsRes.text();
    const expectedSha = parseSha256FromSums(sumsText, asset.archive);
    if (!expectedSha) {
      throw Error("Official Node.js checksum entry was not found.");
    }

    const archiveDest = path.join(tempDir, asset.archive);
    const actualSha = await downloadToFileVerified(
      asset.url,
      expectedSha,
      archiveDest,
      { fetcher, signal, onProgress },
    );

    const payloadDir = path.join(tempDir, "payload");
    onProgress({ phase: "extract" });
    await extract(archiveDest, payloadDir, platform);

    const candidateNode =
      platform === "win32"
        ? path.join(payloadDir, "node.exe")
        : path.join(payloadDir, "bin", "node");
    const candidateNpxCli =
      platform === "win32"
        ? path.join(payloadDir, "node_modules", "npm", "bin", "npx-cli.js")
        : path.join(payloadDir, "lib", "node_modules", "npm", "bin", "npx-cli.js");
    const candidateNpx =
      platform === "win32"
        ? path.join(payloadDir, "npx.cmd")
        : path.join(payloadDir, "bin", "npx");
    if (
      !(await isRegularFile(candidateNode)) ||
      (!(await isRegularFile(candidateNpxCli)) && !(await isRegularFile(candidateNpx)))
    ) {
      throw Error("Extracted Node.js archive is incomplete.");
    }
    if (platform !== "win32") {
      await fs.chmod(candidateNode, 0o755).catch(() => {});
    }
    const probed = await probeVersionImpl(candidateNode);
    if (probed && !probed.startsWith(version.split(".")[0])) {
      throw Error("Extracted Node.js version mismatch.");
    }

    await fs.writeFile(
      path.join(payloadDir, ".receipt.json"),
      JSON.stringify({
        version: probed || version,
        archive: asset.archive,
        sha256: actualSha,
        installedAt: new Date().toISOString(),
      }) + "\n",
      { mode: 0o600 },
    );

    const targetDir = managedNodeRoot(configDir);
    await swapDirectoryAtomic(payloadDir, targetDir);
    return await installedManagedNode(configDir, { platform });
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function uninstallManagedNode(configDir, { platform = process.platform } = {}) {
  const existing = await installedManagedNode(configDir, { platform });
  if (!existing) return { removed: false };
  await fs.rm(existing.root, {
    recursive: true,
    force: true,
    maxRetries: 6,
    retryDelay: 150,
  });
  await fs.rmdir(path.dirname(existing.root)).catch(() => {});
  return { removed: true };
}

function manualCommandsFor(platform = process.platform) {
  if (platform === "win32") {
    return {
      nodejs: "winget install --id OpenJS.NodeJS.LTS -e --source winget",
      pet: "irm https://github.com/L245T/antigravity-plugin/releases/latest | Out-Null",
      computerUse:
        "Start-Process https://github.com/L245T/antigravity-plugin/blob/main/docs/ENVIRONMENT_SETUP.md#computer-use",
      browserEngine: "npx -y chrome-devtools-mcp@latest --version",
      playwrightBridge: "npx -y @playwright/mcp@latest --extension --help",
      platformExtras: "winget install --id OpenJS.NodeJS.LTS -e --source winget",
    };
  }
  if (platform === "darwin") {
    return {
      nodejs: "brew install node@22",
      pet: "open https://github.com/L245T/antigravity-plugin/releases",
      computerUse:
        "open https://github.com/L245T/antigravity-plugin/blob/main/docs/ENVIRONMENT_SETUP.md#computer-use",
      browserEngine: "npx -y chrome-devtools-mcp@latest --version",
      playwrightBridge: "npx -y @playwright/mcp@latest --extension --help",
      platformExtras:
        'open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"',
    };
  }
  return {
    nodejs:
      "curl -fsSL https://fnm.vercel.app/install | bash && fnm install --lts",
    pet: "sudo apt install -y libegl1 libgles2 libgtk-3-0 libx11-6 libxext6 libxrandr2 libxfixes3",
    computerUse:
      "xdg-open https://github.com/L245T/antigravity-plugin/blob/main/docs/ENVIRONMENT_SETUP.md#computer-use",
    browserEngine: "npx -y chrome-devtools-mcp@latest --version",
    playwrightBridge: "npx -y @playwright/mcp@latest --extension --help",
    platformExtras:
      "sudo apt install -y libegl1 libgles2 libgtk-3-0 libx11-6 libxext6 libxrandr2 libxfixes3 python3",
  };
}

async function detectLinuxExtras({ env = process.env } = {}) {
  const hasDisplay = Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
  const hasX11 = Boolean(env.DISPLAY);
  const hasWayland = Boolean(env.WAYLAND_DISPLAY);
  let hasPython3 = false;
  try {
    await execFileAsync("python3", ["--version"], {
      timeout: 3000,
      windowsHide: true,
    });
    hasPython3 = true;
  } catch {}
  return {
    session: hasWayland && hasX11 ? "wayland+xwayland" : hasWayland ? "wayland" : hasX11 ? "x11" : "headless",
    hasDisplay,
    hasX11,
    hasWayland,
    hasPython3,
  };
}

function createEnvSetupManager({
  platform = process.platform,
  arch = process.arch,
  home = os.homedir(),
  env = process.env,
  configDir = getPaths({ platform, home, env }).configDir,
  fetcher = fetch,
  extractNode = defaultExtractNodeArchive,
  resolveNpxImpl = defaultResolveNpx,
  probeNodeVersionImpl = probeNodeVersion,
  desktopPet = null,
  computerUse = null,
  companion = null,
  desktopIcon = null,
  onBroadcast = () => {},
} = {}) {
  const ops = new Map(); // id -> { action, phase, received, total }
  const errors = new Map(); // id -> string
  const inFlight = new Map(); // id -> Promise

  function setBusy(id, info) {
    if (info) ops.set(id, info);
    else ops.delete(id);
    onBroadcast();
  }

  async function snapshot() {
    const commands = manualCommandsFor(platform);
    const [
      nodeInfo,
      petStatus,
      cuStatus,
      compStatus,
      managedEngine,
      resolvedEngine,
      linuxExtras,
    ] = await Promise.all([
      detectNodeRuntime({
        configDir,
        platform,
        env,
        home,
        resolveNpxImpl,
        probeVersionImpl: probeNodeVersionImpl,
      }).catch(() => ({
        installed: false,
        managedInstalled: false,
        systemInstalled: false,
        source: "none",
        version: "",
        managedVersion: "",
        systemVersion: "",
        path: "",
      })),
      desktopPet?.status?.().catch(() => null) ?? null,
      computerUse?.status?.().catch(() => null) ?? null,
      companion?.perform?.("status", true).catch(() => null) ?? null,
      browserEngineInstall.installed(configDir).catch(() => null),
      browserEngine
        .resolveEngine({ platform, home, env })
        .catch(() => null),
      platform === "linux" ? detectLinuxExtras({ env }).catch(() => null) : null,
    ]);

    const appPrefs = desktopIcon?.getState?.() || {};
    const petEnabled = appPrefs.desktopPet?.enabled !== false;
    const browserState = compStatus?.browser || {};
    const browserEnabled = Boolean(browserState.enabled);
    const browserMode = browserState.connectionMode || "playwright";
    const playwrightTokenSet = Boolean(browserState.playwrightTokenSet);
    const engineInstalled = Boolean(resolvedEngine || managedEngine);
    const engineManaged = Boolean(managedEngine);
    const engineSource = managedEngine
      ? resolvedEngine && resolvedEngine.entry !== managedEngine.entry
        ? "bundled+managed"
        : "managed"
      : resolvedEngine
        ? "bundled"
        : "none";

    const items = [
      {
        id: "nodejs",
        group: "core",
        installed: nodeInfo.installed,
        enabled: nodeInfo.installed && browserEnabled && browserMode === "playwright",
        managedInstalled: nodeInfo.managedInstalled,
        systemInstalled: nodeInfo.systemInstalled,
        source: nodeInfo.source,
        version: nodeInfo.version || (nodeInfo.installed ? "" : NODE_LTS_VERSION),
        targetVersion: NODE_LTS_VERSION,
        path: nodeInfo.path,
        canInstall: Boolean(nodeAssetFor(platform, arch)) && !nodeInfo.managedInstalled,
        canReinstall: Boolean(nodeAssetFor(platform, arch)) && nodeInfo.managedInstalled,
        canEnable: nodeInfo.installed && !(browserEnabled && browserMode === "playwright") && Boolean(companion),
        canDisable: browserEnabled && browserMode === "playwright" && Boolean(companion),
        canUninstall: nodeInfo.managedInstalled,
        busy: ops.get("nodejs") || null,
        error: errors.get("nodejs") || "",
        manualCommand: commands.nodejs,
        docAnchor: "nodejs",
        settingsPage: "browser",
      },
      {
        id: "pet",
        group: "core",
        installed: Boolean(petStatus?.installed),
        enabled: Boolean(petEnabled && petStatus?.installed),
        running: Boolean(petStatus?.running),
        supported: petStatus ? Boolean(petStatus.supported) : true,
        version: petStatus?.version || "",
        source: petStatus?.binarySource || "",
        canInstall: Boolean(desktopPet) && (!petStatus || petStatus.supported !== false),
        canReinstall: Boolean(desktopPet) && Boolean(petStatus?.installed),
        canEnable: Boolean(desktopPet && desktopIcon) && !petEnabled,
        canDisable: Boolean(desktopPet && desktopIcon) && petEnabled,
        canUninstall: Boolean(desktopPet) && Boolean(petStatus?.installed) && petStatus?.binarySource !== "dev",
        busy:
          ops.get("pet") ||
          (petStatus?.installing
            ? { action: "install", phase: petStatus.installPhase || "download" }
            : null),
        error: errors.get("pet") || petStatus?.error || "",
        manualCommand: commands.pet,
        docAnchor: "desktop-pet",
        settingsPage: "pet",
      },
      {
        id: "computerUse",
        group: "core",
        installed: Boolean(cuStatus?.installed),
        enabled: Boolean(cuStatus?.enabled),
        version: cuStatus?.driverVersion || "",
        needsHelper: Boolean(cuStatus?.needsHelper),
        helperInstalled: Boolean(cuStatus?.helperInstalled),
        canInstall: Boolean(computerUse) && (!cuStatus?.installed || Boolean(cuStatus?.driverUpgrade)),
        canEnable: Boolean(computerUse) && !cuStatus?.enabled,
        canDisable: Boolean(computerUse) && Boolean(cuStatus?.enabled),
        canUninstall: Boolean(computerUse) && Boolean(cuStatus?.installed || cuStatus?.enabled),
        busy:
          ops.get("computerUse") ||
          (cuStatus?.operation
            ? {
                action: cuStatus.operation,
                phase: cuStatus.progress?.step || cuStatus.operation,
                label: cuStatus.progress?.label || "",
                received: cuStatus.progress?.download?.received,
                total: cuStatus.progress?.download?.total,
              }
            : null),
        error: errors.get("computerUse") || cuStatus?.error || "",
        manualCommand: commands.computerUse,
        docAnchor: "computer-use",
        settingsPage: "computer",
      },
      {
        id: "playwrightBridge",
        group: "browserMode",
        mutuallyExclusive: true,
        recommended: true,
        installed: Boolean(nodeInfo.installed && playwrightTokenSet),
        enabled: browserEnabled && browserMode === "playwright",
        otherModeEnabled: browserEnabled && browserMode === "debugger",
        nodeReady: nodeInfo.installed,
        tokenSet: playwrightTokenSet,
        canInstall: Boolean(companion), // opens Chrome Web Store for Playwright MCP Bridge extension
        canEnable: Boolean(companion) && !(browserEnabled && browserMode === "playwright"),
        canDisable: Boolean(companion) && browserEnabled && browserMode === "playwright",
        canUninstall: Boolean(companion) && (playwrightTokenSet || (browserEnabled && browserMode === "playwright")),
        busy: ops.get("playwrightBridge") || null,
        error: errors.get("playwrightBridge") || "",
        manualCommand: commands.playwrightBridge,
        docAnchor: "playwright-mcp",
        settingsPage: "browser",
      },
      {
        id: "browserEngine",
        group: "browserMode",
        mutuallyExclusive: true,
        installed: engineInstalled,
        enabled: browserEnabled && browserMode === "debugger",
        otherModeEnabled: browserEnabled && browserMode === "playwright",
        managedInstalled: engineManaged,
        source: engineSource,
        version: resolvedEngine?.version || managedEngine?.version || "",
        canInstall: !engineInstalled,
        canEnable: Boolean(companion) && !(browserEnabled && browserMode === "debugger"),
        canDisable: Boolean(companion) && browserEnabled && browserMode === "debugger",
        canUninstall: engineManaged,
        busy: ops.get("browserEngine") || null,
        error: errors.get("browserEngine") || "",
        manualCommand: commands.browserEngine,
        docAnchor: "chrome-devtools-mcp",
        settingsPage: "browser",
      },
    ];

    return {
      platform,
      arch,
      docBaseUrl: DOC_BASE_URL,
      items,
      platformExtras: {
        platform,
        arch,
        manualCommand: commands.platformExtras,
        linux: linuxExtras,
        macos:
          platform === "darwin"
            ? {
                canOpenAccessibility: Boolean(computerUse),
                canOpenScreenRecording: Boolean(computerUse),
              }
            : null,
      },
    };
  }

  function runExclusive(id, action, fn) {
    if (inFlight.has(id)) return inFlight.get(id);
    errors.delete(id);
    setBusy(id, { action, phase: "working" });
    const job = Promise.resolve()
      .then(fn)
      .catch((err) => {
        errors.set(id, err?.message || "Operation failed.");
      })
      .finally(() => {
        inFlight.delete(id);
        setBusy(id, null);
      });
    inFlight.set(id, job);
    return job;
  }

  async function perform(action, payload = {}) {
    if (action === "status" || action === "refresh") {
      if (action === "refresh") {
        await Promise.allSettled([
          companion?.perform?.("refresh", true),
          computerUse?.perform?.("refresh", true),
        ]);
      }
      return snapshot();
    }

    const id = typeof payload === "string" ? payload : payload?.id;
    if (action === "openPermission" && platform === "darwin" && computerUse) {
      await computerUse.perform("openPermission", payload?.kind || "accessibility");
      return snapshot();
    }
    if (action === "repairHelper" && platform === "linux" && computerUse) {
      await computerUse.perform("setupHelper", true);
      return snapshot();
    }

    if (!["install", "enable", "disable", "uninstall"].includes(action)) {
      throw Error("Unsupported environment action.");
    }

    if (id === "nodejs") {
      if (action === "install") {
        // Start asynchronously so UI can poll download/verify/extract progress smoothly
        void runExclusive("nodejs", "install", async () => {
          await installManagedNode(configDir, {
            platform,
            arch,
            fetcher,
            extract: extractNode,
            probeVersionImpl: probeNodeVersionImpl,
            onProgress: (p) => setBusy("nodejs", { action: "install", ...p }),
          });
          await companion?.perform?.("refresh", true).catch(() => {});
        });
        return snapshot();
      }
      if (action === "enable") {
        await runExclusive("nodejs", "enable", async () => {
          await companion?.perform?.("setConnectionMode", "playwright");
          await companion?.perform?.("setupBrowser", true);
        });
        return snapshot();
      }
      if (action === "disable") {
        await runExclusive("nodejs", "disable", async () => {
          await companion?.perform?.("disableBrowser", true);
        });
        return snapshot();
      }
      if (action === "uninstall") {
        await runExclusive("nodejs", "uninstall", async () => {
          await uninstallManagedNode(configDir, { platform });
          await companion?.perform?.("refresh", true).catch(() => {});
        });
        return snapshot();
      }
    }

    if (id === "pet") {
      if (!desktopPet) throw Error("Desktop pet controller unavailable.");
      if (action === "install") {
        void runExclusive("pet", "install", async () => {
          await desktopPet.reinstall();
        });
        return snapshot();
      }
      if (action === "enable") {
        await runExclusive("pet", "enable", async () => {
          await desktopIcon?.setDesktopPet?.({ enabled: true });
          await desktopPet.setEnabled(true);
        });
        return snapshot();
      }
      if (action === "disable") {
        await runExclusive("pet", "disable", async () => {
          await desktopIcon?.setDesktopPet?.({ enabled: false });
          await desktopPet.setEnabled(false);
        });
        return snapshot();
      }
      if (action === "uninstall") {
        await runExclusive("pet", "uninstall", async () => {
          await desktopIcon?.setDesktopPet?.({ enabled: false });
          if (typeof desktopPet.uninstall === "function") {
            await desktopPet.uninstall();
          } else {
            await desktopPet.setEnabled(false);
            await require("./pet-release.cjs").uninstallAll(configDir);
          }
        });
        return snapshot();
      }
    }

    if (id === "computerUse") {
      if (!computerUse) throw Error("Computer-use controller unavailable.");
      if (action === "install") {
        await computerUse.perform("install", true);
        return snapshot();
      }
      if (action === "enable") {
        const cur = await computerUse.status();
        const value =
          cur.scope === "apps" && Array.isArray(cur.apps) && cur.apps.length
            ? { scope: "apps", apps: cur.apps }
            : { scope: "desktop", apps: [] };
        await computerUse.perform(cur.installed ? "connect" : "setup", value);
        return snapshot();
      }
      if (action === "disable") {
        await computerUse.perform("disconnect", true);
        return snapshot();
      }
      if (action === "uninstall") {
        await computerUse.perform("uninstall", true);
        return snapshot();
      }
    }

    if (id === "browserEngine") {
      if (action === "install") {
        void runExclusive("browserEngine", "install", async () => {
          await browserEngineInstall.prepare({ configDir, fetcher });
          await companion?.perform?.("refresh", true).catch(() => {});
        });
        return snapshot();
      }
      if (action === "enable") {
        await runExclusive("browserEngine", "enable", async () => {
          await companion?.perform?.("setConnectionMode", "debugger");
          await companion?.perform?.("setupBrowser", true);
        });
        return snapshot();
      }
      if (action === "disable") {
        await runExclusive("browserEngine", "disable", async () => {
          await companion?.perform?.("disableBrowser", true);
        });
        return snapshot();
      }
      if (action === "uninstall") {
        await runExclusive("browserEngine", "uninstall", async () => {
          const st = await companion?.perform?.("status", true).catch(() => null);
          if (st?.browser?.enabled && st?.browser?.connectionMode === "debugger") {
            await companion?.perform?.("disableBrowser", true).catch(() => {});
          }
          await browserEngineInstall.uninstall(configDir);
          await companion?.perform?.("refresh", true).catch(() => {});
        });
        return snapshot();
      }
    }

    if (id === "playwrightBridge") {
      if (!companion) throw Error("External browser controller unavailable.");
      if (action === "install") {
        await companion.perform("openPlaywrightStore", true);
        return snapshot();
      }
      if (action === "enable") {
        await runExclusive("playwrightBridge", "enable", async () => {
          await companion.perform("setConnectionMode", "playwright");
          await companion.perform("setupBrowser", true);
        });
        return snapshot();
      }
      if (action === "disable") {
        await runExclusive("playwrightBridge", "disable", async () => {
          await companion.perform("disableBrowser", true);
        });
        return snapshot();
      }
      if (action === "uninstall") {
        await runExclusive("playwrightBridge", "uninstall", async () => {
          await companion.perform("setPlaywrightToken", "");
          const st = await companion.perform("status", true).catch(() => null);
          if (st?.browser?.enabled && st?.browser?.connectionMode === "playwright") {
            await companion.perform("disableBrowser", true);
          }
        });
        return snapshot();
      }
    }

    throw Error("Unknown environment dependency.");
  }

  return {
    status: snapshot,
    perform,
  };
}

module.exports = {
  NODE_LTS_VERSION,
  NODE_DIST_BASE,
  DOC_BASE_URL,
  docUrlForLanguage,
  nodeAssetFor,
  parseSha256FromSums,
  managedNodeRoot,
  managedNodeBinPaths,
  installedManagedNode,
  detectNodeRuntime,
  installManagedNode,
  uninstallManagedNode,
  manualCommandsFor,
  createEnvSetupManager,
};
