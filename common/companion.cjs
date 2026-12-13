"use strict";
const net = require("node:net"),
  fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path"),
  crypto = require("node:crypto");
const core = require("./companion-core.cjs"),
  { getPaths } = require("./platform-paths.cjs");
const { read, parse, atomic } = require("./computer-use.cjs"),
  { BROWSERS } = require("./browser-setup.cjs");
const official = require("./browser-engine.cjs");
const SERVER = "antigravity-plugin-browser",
  DEFAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000,
  PLAYWRIGHT_EXTENSION_ID = "mmlmfjhmonkocbjadbfplnigmagldckm",
  PLAYWRIGHT_STATUS_URL = `chrome-extension://${PLAYWRIGHT_EXTENSION_ID}/manage.html`,
  PLAYWRIGHT_STORE_URL = `https://chromewebstore.google.com/detail/playwright-mcp-bridge/${PLAYWRIGHT_EXTENSION_ID}`,
  PLAYWRIGHT_GROUP_COLORS = Object.freeze([
    "blue",
    "purple",
    "cyan",
    "green",
    "orange",
    "pink",
    "yellow",
    "red",
  ]),
  MAX_PLAYWRIGHT_SESSIONS = 8,
  RPC = new Set([
    "initialize",
    "ping",
    "tools/list",
    "tools/call",
    "resources/list",
    "resources/templates/list",
    "prompts/list",
  ]);
const RELEASE_TOOL = {
  name: "release_browser",
  description:
    "Manually release control of the user's browser and disconnect the current debugging session. Only call this when the user explicitly asks to disconnect or release the browser; do NOT call it automatically after finishing a browser task so the approved debugging session stays connected for follow-up tasks. Leaves all windows and tabs open.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: {
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};
function isRecoverableEngineError(error) {
  const message = error?.message || "";
  return (
    /Browser connection closed\.|Target closed|Session closed|Connection closed|WebSocket is not open|Protocol error/i.test(
      message,
    ) ||
    ["EPIPE", "ECONNRESET", "ERR_STREAM_DESTROYED"].includes(error?.code)
  );
}
function isTimeoutError(error) {
  return /timed out/i.test(error?.message || "");
}
async function defaultResolveNpx({
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
} = {}) {
  const names = platform === "win32" ? ["npx.cmd", "npx.exe"] : ["npx"];
  const dirs = [];
  for (const part of (env.PATH || "").split(path.delimiter)) {
    if (part) dirs.push(part);
  }
  if (platform === "win32") {
    for (const root of [
      env.ProgramFiles,
      env["ProgramFiles(x86)"],
      env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "Programs") : "",
    ]) {
      if (root) dirs.push(path.win32.join(root, "nodejs"));
    }
  } else {
    dirs.push(
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/usr/bin",
      path.join(home, ".volta", "bin"),
      path.join(home, ".asdf", "shims"),
      path.join(home, ".local", "share", "mise", "shims"),
    );
    try {
      const nvmBase = path.join(home, ".nvm", "versions", "node");
      const versions = (await fs.readdir(nvmBase))
        .filter((v) => /^v\d+/.test(v))
        .sort()
        .reverse();
      for (const ver of versions) dirs.push(path.join(nvmBase, ver, "bin"));
    } catch {}
  }
  const p = platform === "win32" ? path.win32 : path;
  for (const dir of new Set(dirs)) {
    for (const name of names) {
      const candidate = p.join(dir, name);
      try {
        const stat = await fs.stat(candidate);
        if (stat.isFile()) return { command: candidate, dir };
      } catch {}
    }
  }
  return null;
}
function maskToken(token) {
  if (!token) return "";
  return token.length > 6 ? "••••" + token.slice(-4) : "••••";
}
function formatPlaywrightSessionName(label) {
  const clean = String(label || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "AGY";
  const maxLen = 20;
  const shortened =
    clean.length > maxLen ? clean.slice(0, maxLen - 1).trimEnd() + "…" : clean;
  return `AGY·${shortened}`;
}
function enrichPlaywrightAuthError(text) {
  const value = String(text || "");
  if (
    !/did not connect within|allow the connection|extension token|connect page|Playwright Extension not found/i.test(
      value,
    )
  )
    return value;
  const guidance =
    "\n\n[Antigravity Plugin] Chrome Playwright Extension requires user authorization (or saving PLAYWRIGHT_MCP_EXTENSION_TOKEN in Settings → Browser → External browser). Please ask the user (e.g. via ask_question) to approve the Chrome prompt or update the token, wait for their reply without disconnecting, and then retry this browser tool.";
  return value.includes("[Antigravity Plugin]") ? value : value + guidance;
}
function extractToolText(result) {
  const parts = Array.isArray(result?.content) ? result.content : [];
  for (const part of parts) {
    if (part?.type === "text" && typeof part.text === "string" && part.text.trim())
      return part.text.trim();
  }
  return "";
}
function summarizeTestError(error) {
  const raw =
    typeof error === "string" ? error : error?.message || "Connection test failed.";
  const firstLine = raw.split(/\r?\n/).find((line) => line.trim()) || raw;
  return firstLine.trim().slice(0, 180);
}
async function defaultTestPlaywright({
  command,
  args,
  env,
  timeout = 35000,
  spawnProcess = require("node:child_process").spawn,
}) {
  return new Promise((resolve) => {
    let settled = false;
    let nextId = 0;
    let stdoutBuf = Buffer.alloc(0);
    let stderrBuf = "";
    const pending = new Map();
    const child = spawnProcess(command, args, {
      env: { ...process.env, ...env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(overallTimer);
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error("Test finished."));
      }
      pending.clear();
      try {
        child.stdin?.destroy();
        child.kill();
      } catch {}
      resolve(outcome);
    };
    const overallTimer = setTimeout(() => {
      finish({
        ok: false,
        error: summarizeTestError(
          stderrBuf || "Timed out waiting for Playwright MCP Bridge.",
        ),
      });
    }, timeout);
    const sendRpc = (method, params, rpcTimeout = 20000) =>
      new Promise((res, rej) => {
        if (settled || child.killed || child.exitCode !== null) {
          rej(Error("Playwright MCP exited before responding."));
          return;
        }
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(Error("Timed out waiting for browser response."));
        }, rpcTimeout);
        pending.set(id, { resolve: res, reject: rej, timer });
        child.stdin.write(
          JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
          (err) => {
            if (err) {
              clearTimeout(timer);
              pending.delete(id);
              rej(err);
            }
          },
        );
      });
    child.on("error", (err) =>
      finish({ ok: false, error: summarizeTestError(err) }),
    );
    child.on("exit", (code) => {
      if (!settled) {
        finish({
          ok: false,
          error: summarizeTestError(
            stderrBuf || `Playwright MCP exited (${code ?? "closed"}).`,
          ),
        });
      }
    });
    child.stderr?.on("data", (chunk) => {
      stderrBuf = (stderrBuf + chunk.toString("utf8")).slice(-2000);
    });
    child.stdout?.on("data", (chunk) => {
      stdoutBuf = Buffer.concat([stdoutBuf, chunk]);
      if (stdoutBuf.length > 4 * 1024 * 1024) {
        finish({ ok: false, error: "Unexpected response size." });
        return;
      }
      for (;;) {
        const end = stdoutBuf.indexOf(10);
        if (end < 0) break;
        const line = stdoutBuf.subarray(0, end).toString("utf8").trim();
        stdoutBuf = stdoutBuf.subarray(end + 1);
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        const p = pending.get(msg.id);
        if (!p) continue;
        pending.delete(msg.id);
        clearTimeout(p.timer);
        msg.error
          ? p.reject(Error(msg.error.message || "Playwright MCP error."))
          : p.resolve(msg.result);
      }
    });
    (async () => {
      await sendRpc(
        "initialize",
        {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: {
            name: "AGY",
            version: require("./versions.cjs").suite,
          },
        },
        25000,
      );
      child.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          method: "notifications/initialized",
        }) + "\n",
      );
      const list = await sendRpc("tools/list", {}, 15000);
      const names = new Set(
        Array.isArray(list?.tools) ? list.tools.map((t) => t?.name) : [],
      );
      const callParams = names.has("browser_tabs")
        ? { name: "browser_tabs", arguments: { action: "list" } }
        : names.has("browser_tab_list")
          ? { name: "browser_tab_list", arguments: {} }
          : names.has("browser_snapshot")
            ? { name: "browser_snapshot", arguments: {} }
            : null;
      if (!callParams) {
        finish({
          ok: false,
          error: "Playwright MCP returned no browser tools.",
        });
        return;
      }
      const result = await sendRpc("tools/call", callParams, 20000);
      const text = extractToolText(result);
      if (result?.isError) {
        finish({
          ok: false,
          error: summarizeTestError(text || "Browser call returned an error."),
        });
        return;
      }
      finish({ ok: true });
    })().catch((err) => finish({ ok: false, error: summarizeTestError(err) }));
  });
}
function publicError(error) {
  if (["EACCES", "EPERM"].includes(error?.code)) return "permission";
  if (error?.code === "ENOSPC") return "space";
  if (/config|configuration/i.test(error?.message || "")) return "config";
  if (/belongs to another/.test(error?.message || "")) return "serverConflict";
  if (/engine|bundled/.test(error?.message || "")) return "engine";
  return "operation";
}
async function createCompanion({
  configDir = getPaths().configDir,
  home = os.homedir(),
  runtime = process.execPath,
  platform = process.platform,
  env = process.env,
  onChange = () => {},
  adapter = require(
    platform === "win32"
      ? "../windows/browser.cjs"
      : platform === "darwin"
        ? "../macos/browser.cjs"
        : "../linux/browser.cjs",
  ),
  resolve = official.resolveEngine,
  probe = official.probeEndpoint,
  engineFactory = official.createEngine,
  playwrightEngineFactory = official.createPlaywrightEngine,
  getSessionLabel = async () => "",
  getSessionContext = null,
  profilePath = official.profileRoot,
  prepareEngine = require("./browser-engine-install.cjs").prepare,
  resolveNpx = defaultResolveNpx,
  testPlaywright = defaultTestPlaywright,
  idleTimeout = DEFAULT_IDLE_TIMEOUT_MS,
} = {}) {
  const loc = core.locations(configDir, platform),
    store = await core.createSettings(configDir),
    peers = new Set();
  const mcpFile = path.join(home, ".gemini/config/mcp_config.json"),
    script = path.join(__dirname, "browser-mcp.cjs");
  let detected = await adapter
    .detect()
    .catch(() => ({ available: [], defaultBrowser: null }));
  let generation = 0;
  let engine = null,
    verified = false,
    connecting = null,
    closed = false,
    mutation = Promise.resolve(),
    error = null,
    requested = false;
  let idleTimer = null,
    pendingRequests = 0,
    controlling = false;
  const playwrightSessions = new Map(),
    livePeerIds = new Set(),
    peerSessionMap = new Map();
  let playwrightMetaEngine = null,
    playwrightColorCursor = 0,
    debuggerQueue = Promise.resolve(),
    mcpRefreshNeeded = false;
  let component = null,
    npxInfo = null,
    testStatus = null,
    lastResolve = 0,
    lastNpxResolve = 0,
    lastProbe = 0,
    endpoint = false;
  if (!store.settings.selectedBrowser)
    await store.configure({
      selectedBrowser:
        detected.defaultBrowser || detected.available[0]?.id || null,
    });
  function owned(e) {
    if (
      e?.command === runtime &&
      Array.isArray(e.args) &&
      e.args.length === 1 &&
      e.args[0] === script
    )
      return true;
    return (
      e?.env?.AGPA_BROWSER_MODE === "playwright" &&
      Array.isArray(e.args) &&
      e.args.includes("@playwright/mcp@latest") &&
      e.args.includes("--extension")
    );
  }
  function buildPlaywrightServerEntry(
    resolvedNpx,
    { sessionName = "AGY", sessionColor = "blue", forTest = false } = {},
  ) {
    const serverEnv = { AGPA_BROWSER_MODE: "playwright" };
    if (resolvedNpx?.dir) {
      const parts =
        platform === "win32"
          ? [resolvedNpx.dir, ...(env.PATH || "").split(path.delimiter)]
          : [
              resolvedNpx.dir,
              "/opt/homebrew/bin",
              "/usr/local/bin",
              "/usr/bin",
              "/bin",
              ...(env.PATH || "").split(path.delimiter),
            ];
      serverEnv.PATH = [...new Set(parts.filter(Boolean))].join(path.delimiter);
    }
    if (store.settings.playwrightToken) {
      serverEnv.PLAYWRIGHT_MCP_EXTENSION_TOKEN = store.settings.playwrightToken;
    }
    const args = [
      "-y",
      "@playwright/mcp@latest",
      "--extension",
      "--background",
      "--cdp-timeout",
      forTest ? "25000" : "180000",
      "--session-name",
      sessionName,
      "--session-color",
      sessionColor,
    ];
    if (forTest) {
      args.push("--close-tabs-on-disconnect");
    } else if (store.settings.playwrightToken) {
      args.push("--resume-session");
    }
    return {
      command: resolvedNpx
        ? resolvedNpx.command
        : platform === "win32"
          ? "npx.cmd"
          : "npx",
      args,
      env: serverEnv,
    };
  }
  async function register(enabled) {
    if (enabled && store.settings.connectionMode === "playwright") {
      npxInfo = await resolveNpx({ platform, env, home });
      lastNpxResolve = Date.now();
    }
    for (let i = 0; ; i++)
      try {
        const previous = await read(mcpFile),
          data = parse(previous);
        data.mcpServers ||= {};
        if (
          typeof data.mcpServers !== "object" ||
          Array.isArray(data.mcpServers)
        )
          throw Error("Invalid MCP configuration.");
        if (data.mcpServers[SERVER] && !owned(data.mcpServers[SERVER]))
          throw Error("Browser server belongs to another installation.");
        if (enabled)
          data.mcpServers[SERVER] = {
            command: runtime,
            args: [script],
            env: { ELECTRON_RUN_AS_NODE: "1" },
          };
        else delete data.mcpServers[SERVER];
        const text = JSON.stringify(data, null, 2) + "\n";
        if (text !== previous) {
          await atomic(mcpFile, text, previous);
          mcpRefreshNeeded = true;
        }
        return;
      } catch (e) {
        if ((e.code !== "EEXIST" && e.message !== "configChanged") || i >= 4)
          throw e;
        await new Promise((r) => setTimeout(r, 100));
      }
  }
  function changed() {
    if (!closed) onChange();
  }
  function closePlaywrightSession(session) {
    if (!session) return;
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
    if (playwrightSessions.get(session.key) === session)
      playwrightSessions.delete(session.key);
    for (const [pid, key] of [...peerSessionMap.entries()]) {
      if (key === session.key) peerSessionMap.delete(pid);
    }
    const prev = session.engine;
    session.engine = null;
    prev?.close();
  }
  function closeAllPlaywrightSessions() {
    for (const session of [...playwrightSessions.values()]) {
      closePlaywrightSession(session);
    }
    playwrightSessions.clear();
    peerSessionMap.clear();
    const prevMeta = playwrightMetaEngine;
    playwrightMetaEngine = null;
    prevMeta?.close();
    playwrightColorCursor = 0;
  }
  function allocateUniqueSessionName(baseName, excludeSession = null) {
    const used = new Set();
    for (const s of playwrightSessions.values()) {
      if (s !== excludeSession && s.sessionName) used.add(s.sessionName);
    }
    if (!used.has(baseName)) return baseName;
    for (let n = 2; n < 100; n++) {
      const candidate =
        baseName === "AGY" ? `AGY·#${n}` : `${baseName}·${n}`;
      if (!used.has(candidate)) return candidate;
    }
    return `${baseName}·${Date.now() % 1000}`;
  }
  function enqueueWork(chainRef, task) {
    const run = chainRef.current.then(task, task);
    chainRef.current = run.catch(() => {});
    return run;
  }
  function schedulePlaywrightSessionRelease(session) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
    const effectiveTimeout = Math.max(idleTimeout, 30 * 60 * 1000);
    if (!session.engine || session.pendingRequests) return;
    session.idleTimer = setTimeout(() => {
      session.idleTimer = null;
      if (!session.pendingRequests) {
        closePlaywrightSession(session);
        changed();
      }
    }, effectiveTimeout);
    session.idleTimer.unref?.();
  }
  function evictOldestPlaywrightSessionIfNeeded() {
    while (playwrightSessions.size >= MAX_PLAYWRIGHT_SESSIONS) {
      let oldest = null;
      for (const s of playwrightSessions.values()) {
        if (s.pendingRequests) continue;
        if (!oldest || s.lastUsedAt < oldest.lastUsedAt) oldest = s;
      }
      if (!oldest) break;
      closePlaywrightSession(oldest);
    }
  }
  async function resolveSessionContext(params) {
    const meta = params && typeof params === "object" ? params._meta : null;
    if (meta && typeof meta === "object") {
      const explicitId = String(
        meta.conversationId ||
          meta.sessionId ||
          meta.threadId ||
          meta.chatId ||
          "",
      ).trim();
      const explicitTitle = String(
        meta.conversationTitle || meta.title || "",
      ).trim();
      if (explicitId) {
        return { key: explicitId, title: explicitTitle };
      }
    }
    try {
      if (typeof getSessionContext === "function") {
        const ctx = await Promise.resolve(getSessionContext());
        if (ctx && typeof ctx === "object") {
          const title = String(ctx.title || "").trim();
          const id = String(ctx.id || "").trim();
          const windowId = String(ctx.windowId || "").trim();
          return {
            key: id || (windowId ? `win:${windowId}` : "") || title || "default",
            title,
          };
        }
      }
      const label = String(await Promise.resolve(getSessionLabel()) || "").trim();
      return { key: label || "default", title: label };
    } catch {
      return { key: "default", title: "" };
    }
  }
  function reset() {
    generation++;
    requested = false;
    clearTimeout(idleTimer);
    idleTimer = null;
    engine?.close();
    engine = null;
    closeAllPlaywrightSessions();
    controlling = false;
    verified = false;
    connecting = null;
    error = null;
    testStatus = null;
    lastProbe = 0;
    endpoint = false;
  }
  function release() {
    clearTimeout(idleTimer);
    idleTimer = null;
    requested = false;
    const previous = engine;
    engine = null;
    closeAllPlaywrightSessions();
    controlling = false;
    // Retain the successful setup check, not an active debugging connection.
    previous?.close();
    changed();
  }
  function scheduleRelease() {
    clearTimeout(idleTimer);
    idleTimer = null;
    if (
      !engine ||
      pendingRequests ||
      !Number.isFinite(idleTimeout) ||
      idleTimeout <= 0
    )
      return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (!pendingRequests) release();
    }, idleTimeout);
    idleTimer.unref?.();
  }
  function spawnEngine() {
    const current = engineFactory({
      entry: component.entry,
      profile: profile(),
      runtime,
      onClose() {
        if (engine !== current) return;
        engine = null;
        controlling = false;
        verified = false;
        changed();
      },
    });
    engine = current;
    return current;
  }
  function spawnPlaywrightMetaEngine() {
    const entry = buildPlaywrightServerEntry(npxInfo, {
      sessionName: "AGY",
      sessionColor: "blue",
    });
    const current = playwrightEngineFactory({
      command: entry.command,
      args: entry.args,
      env: entry.env,
      onClose() {
        if (playwrightMetaEngine === current) playwrightMetaEngine = null;
      },
    });
    playwrightMetaEngine = current;
    return current;
  }
  function spawnPlaywrightSessionEngine(session) {
    const entry = buildPlaywrightServerEntry(npxInfo, {
      sessionName: session.sessionName,
      sessionColor: session.color,
    });
    const current = playwrightEngineFactory({
      command: entry.command,
      args: entry.args,
      env: entry.env,
      onClose() {
        if (session.engine !== current) return;
        session.engine = null;
        clearTimeout(session.idleTimer);
        session.idleTimer = null;
        if (playwrightSessions.get(session.key) === session)
          playwrightSessions.delete(session.key);
        changed();
      },
    });
    session.engine = current;
    return current;
  }
  function profile() {
    return profilePath(store.settings.selectedBrowser, { platform, home, env });
  }
  async function inspect(force = false) {
    if (force || Date.now() - lastResolve > 15000) {
      component = await resolve({ platform, home, env });
      lastResolve = Date.now();
    }
    if (
      store.settings.connectionMode === "playwright" &&
      (force || Date.now() - lastNpxResolve > 15000)
    ) {
      npxInfo = await resolveNpx({ platform, env, home });
      lastNpxResolve = Date.now();
    }
    if (
      store.settings.connectionMode === "debugger" &&
      store.settings.selectedBrowser &&
      (force || Date.now() - lastProbe > 2000)
    ) {
      endpoint = await probe(profile());
      lastProbe = Date.now();
      if (!endpoint) verified = false;
    }
  }
  async function rpc(method, params, { timeout, peerId = "" } = {}) {
    if (!store.settings.browserEnabled) throw Error("Browser use is disabled.");
    if (!RPC.has(method)) throw Error("Unsupported browser request.");
    if (method === "tools/call" && params?.name === RELEASE_TOOL.name) {
      if (pendingRequests || connecting)
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Browser operations are still running. Release after they finish.",
            },
          ],
        };
      release();
      return {
        content: [
          {
            type: "text",
            text: "Browser control released. Windows and tabs remain open.",
          },
        ],
      };
    }
    const revision = generation;
    await inspect();
    if (revision !== generation || !store.settings.browserEnabled)
      throw Error("Browser connection changed.");
    const isPlaywright = store.settings.connectionMode === "playwright";
    if (isPlaywright) {
      if (!npxInfo)
        throw Error(
          "Node.js (npx) is required for Playwright MCP Bridge mode.",
        );
      if (method !== "tools/call") {
        const reusedMeta = !!playwrightMetaEngine;
        let meta = playwrightMetaEngine || spawnPlaywrightMetaEngine();
        pendingRequests++;
        let result;
        try {
          try {
            result = await meta.request(method, params, timeout);
          } catch (err) {
            if (
              reusedMeta &&
              isRecoverableEngineError(err) &&
              revision === generation &&
              store.settings.browserEnabled &&
              !closed
            ) {
              if (playwrightMetaEngine === meta) playwrightMetaEngine = null;
              meta.close();
              await inspect(true);
              if (
                revision !== generation ||
                !store.settings.browserEnabled ||
                !npxInfo
              )
                throw Error("Browser connection changed.", { cause: err });
              meta = spawnPlaywrightMetaEngine();
              result = await meta.request(method, params, timeout);
            } else {
              throw err;
            }
          }
        } catch (err) {
          if (isTimeoutError(err)) {
            if (playwrightMetaEngine === meta) playwrightMetaEngine = null;
            meta.close();
          }
          if (err?.message) err.message = enrichPlaywrightAuthError(err.message);
          throw err;
        } finally {
          pendingRequests--;
        }
        if (revision !== generation || !store.settings.browserEnabled)
          throw Error("Browser connection changed.");
        return result;
      }
      const ctx = await resolveSessionContext(params);
      if (revision !== generation || !store.settings.browserEnabled)
        throw Error("Browser connection changed.");
      let session = null;
      // 1. If this peer already owns a live session that is currently mid-task, keep it pinned so
      //    switching Antigravity windows/chats never hijacks an in-flight browser workflow.
      if (peerId) {
        const pinnedKey = peerSessionMap.get(peerId);
        const pinned = pinnedKey ? playwrightSessions.get(pinnedKey) : null;
        if (pinned && (pinned.pendingRequests > 0 || pinned.key === ctx.key)) {
          session = pinned;
        }
      }
      // 2. Look up by resolved conversation/window key — but never share a session owned by a
      //    different live peer (or currently busy with another window's task).
      if (!session) {
        const existing = playwrightSessions.get(ctx.key);
        const conflictWithOtherPeer = Boolean(
          existing &&
            peerId &&
            existing.ownerPeerId &&
            existing.ownerPeerId !== peerId &&
            (livePeerIds.has(existing.ownerPeerId) ||
              existing.pendingRequests > 0 ||
              !!existing.engine),
        );
        if (existing && !conflictWithOtherPeer) {
          session = existing;
        } else {
          const isolatedKey =
            conflictWithOtherPeer && peerId
              ? `${ctx.key}::${peerId.slice(0, 8)}`
              : ctx.key;
          session = playwrightSessions.get(isolatedKey) || null;
          if (!session) {
            evictOldestPlaywrightSessionIfNeeded();
            const baseName = formatPlaywrightSessionName(ctx.title);
            session = {
              key: isolatedKey,
              sessionName: allocateUniqueSessionName(baseName),
              color:
                PLAYWRIGHT_GROUP_COLORS[
                  playwrightColorCursor++ % PLAYWRIGHT_GROUP_COLORS.length
                ],
              ownerPeerId: peerId || "",
              engine: null,
              idleTimer: null,
              pendingRequests: 0,
              queue: { current: Promise.resolve() },
              lastUsedAt: Date.now(),
            };
            playwrightSessions.set(isolatedKey, session);
          }
        }
      }
      if (peerId) {
        session.ownerPeerId = peerId;
        peerSessionMap.set(peerId, session.key);
      }
      if (ctx.title && /^AGY(?:·#\d+)?$/.test(session.sessionName)) {
        session.sessionName = allocateUniqueSessionName(
          formatPlaywrightSessionName(ctx.title),
          session,
        );
      }
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
      session.lastUsedAt = Date.now();
      pendingRequests++;
      session.pendingRequests++;
      let result;
      try {
        result = await enqueueWork(session.queue, async () => {
          if (revision !== generation || !store.settings.browserEnabled || closed)
            throw Error("Browser connection changed.");
          const reusedSession = !!session.engine;
          let current =
            session.engine || spawnPlaywrightSessionEngine(session);
          try {
            return await current.request(method, params, timeout);
          } catch (err) {
            if (
              reusedSession &&
              isRecoverableEngineError(err) &&
              revision === generation &&
              store.settings.browserEnabled &&
              !closed
            ) {
              if (session.engine === current) session.engine = null;
              current.close();
              await inspect(true);
              if (
                revision !== generation ||
                !store.settings.browserEnabled ||
                !npxInfo
              )
                throw Error("Browser connection changed.", { cause: err });
              current = spawnPlaywrightSessionEngine(session);
              return await current.request(method, params, timeout);
            }
            throw err;
          }
        });
      } catch (err) {
        if (isTimeoutError(err)) {
          closePlaywrightSession(session);
          changed();
        }
        if (err?.message) err.message = enrichPlaywrightAuthError(err.message);
        throw err;
      } finally {
        session.pendingRequests--;
        pendingRequests--;
        session.lastUsedAt = Date.now();
        schedulePlaywrightSessionRelease(session);
      }
      if (revision !== generation || !store.settings.browserEnabled)
        throw Error("Browser connection changed.");
      if (result?.isError) {
        const content = Array.isArray(result.content)
          ? result.content.map((part) =>
              part?.type === "text" && typeof part.text === "string"
                ? { ...part, text: enrichPlaywrightAuthError(part.text) }
                : part,
            )
          : result.content;
        result = { ...result, content };
      } else {
        error = null;
        changed();
      }
      return result;
    }
    if (!component) {
      throw Error(
        "The bundled browser engine is unavailable. Update Antigravity.",
      );
    }
    clearTimeout(idleTimer);
    idleTimer = null;
    const wasControlling = controlling;
    if (method === "tools/call") controlling = true;
    pendingRequests++;
    const runDebugger = async () => {
      if (revision !== generation || !store.settings.browserEnabled || closed)
        throw Error("Browser connection changed.");
      const reusedEngine = !!engine;
      let current = engine || spawnEngine();
      try {
        return await current.request(method, params, timeout);
      } catch (err) {
        if (
          reusedEngine &&
          isRecoverableEngineError(err) &&
          revision === generation &&
          store.settings.browserEnabled &&
          !closed
        ) {
          if (engine === current) {
            engine = null;
            controlling = false;
          }
          current.close();
          await inspect(true);
          if (
            revision !== generation ||
            !store.settings.browserEnabled ||
            !component
          )
            throw Error("Browser connection changed.", { cause: err });
          current = spawnEngine();
          if (method === "tools/call") controlling = true;
          return await current.request(method, params, timeout);
        }
        throw err;
      }
    };
    let result;
    try {
      if (method === "tools/call") {
        const queued = debuggerQueue.then(runDebugger, runDebugger);
        debuggerQueue = queued.catch(() => {});
        result = await queued;
      } else {
        result = await runDebugger();
      }
    } catch (err) {
      if (isTimeoutError(err)) {
        if (engine) {
          const wedged = engine;
          engine = null;
          controlling = false;
          verified = false;
          wedged.close();
        }
        changed();
      } else if (!wasControlling && pendingRequests <= 1) {
        controlling = false;
      }
      throw err;
    } finally {
      pendingRequests--;
      scheduleRelease();
    }
    if (revision !== generation || !store.settings.browserEnabled)
      throw Error("Browser connection changed.");
    if (method === "tools/call" && !result?.isError) {
      verified = true;
      error = null;
      changed();
    } else if (method === "tools/call" && result?.isError && !wasControlling) {
      controlling = false;
    }
    return method === "tools/list"
      ? { ...result, tools: [...(result.tools || []), RELEASE_TOOL] }
      : result;
  }
  function verify() {
    if (connecting || !store.settings.browserEnabled || !endpoint || !requested)
      return;
    const revision = generation;
    requested = false;
    connecting = (async () => {
      try {
        const r = await rpc(
          "tools/call",
          {
            name: "list_pages",
            arguments: {},
          },
          { timeout: 240000 },
        );
        if (r?.isError) throw Error("Browser permission required.");
      } catch {
        if (revision === generation) {
          verified = false;
          error = "browserPermission";
          if (engine && !pendingRequests) {
            const previous = engine;
            engine = null;
            controlling = false;
            previous.close();
          }
        }
      } finally {
        if (revision === generation) {
          connecting = null;
          changed();
        }
      }
    })();
  }
  async function snapshot() {
    await inspect();
    if (
      store.settings.connectionMode === "debugger" &&
      endpoint &&
      !verified &&
      !error
    )
      verify();
    let registered = false;
    try {
      registered = owned(parse(await read(mcpFile)).mcpServers?.[SERVER]);
    } catch {
      error = "config";
    }
    return {
      browser: {
        enabled: store.settings.browserEnabled,
        connectionMode: store.settings.connectionMode,
        selectedBrowser: store.settings.selectedBrowser,
        debugUrl:
          BROWSERS.find(
            (browser) => browser.id === store.settings.selectedBrowser,
          )?.debugUrl || null,
        available: detected.available,
        defaultBrowser: detected.defaultBrowser,
        registered,
        engineVersion: component?.version || null,
        engineAvailable: !!component,
        connected: !!(verified && endpoint),
        active: !!(verified && endpoint && controlling),
        connecting: !!connecting,
        debugging: !!endpoint,
        playwrightTokenSet: !!store.settings.playwrightToken,
        playwrightTokenHint: maskToken(store.settings.playwrightToken),
        playwrightRuntimeAvailable: !!npxInfo,
        playwrightStatusUrl: PLAYWRIGHT_STATUS_URL,
        playwrightStoreUrl: PLAYWRIGHT_STORE_URL,
        testStatus,
        error,
        platform,
      },
    };
  }
  try {
    await register(store.settings.browserEnabled);
  } catch (e) {
    error = publicError(e);
  }
  await fs.mkdir(loc.directory, { recursive: true, mode: 0o700 });
  if (platform !== "win32") {
    const stat = await fs
      .lstat(loc.endpoint)
      .catch((e) => (e.code === "ENOENT" ? null : Promise.reject(e)));
    if (stat) {
      if (!stat.isSocket() || stat.isSymbolicLink())
        throw Error("Unsafe local bridge path.");
      const alive = await new Promise((r) => {
        const s = net.createConnection(loc.endpoint);
        s.once("connect", () => {
          s.destroy();
          r(true);
        });
        s.once("error", () => r(false));
      });
      if (alive) throw Error("A plugin bridge is already running.");
      await fs.unlink(loc.endpoint);
    }
  }
  const token = crypto.randomBytes(32).toString("hex");
  await fs.writeFile(loc.token, token + "\n", { mode: 0o600 });
  await fs.chmod(loc.token, 0o600);
  const server = net.createServer((socket) => {
    const socketPeerId = crypto.randomUUID();
    let authenticated = false,
      activePeerId = socketPeerId,
      p;
    const timer = setTimeout(() => socket.destroy(), 2000);
    p = core.peer(
      socket,
      async (m) => {
        try {
          let result;
          if (!authenticated) {
            if (
              m.action !== "hello" ||
              m.value?.role !== "mcp" ||
              typeof m.value.token !== "string" ||
              m.value.token.length !== token.length ||
              !crypto.timingSafeEqual(
                Buffer.from(m.value.token),
                Buffer.from(token),
              )
            )
              throw Error("Unauthorized local connection.");
            authenticated = true;
            livePeerIds.add(activePeerId);
            clearTimeout(timer);
            result = true;
          } else if (m.action === "rpc" && typeof m.value?.method === "string") {
            const clientId =
              typeof m.value.clientId === "string" && m.value.clientId.trim()
                ? m.value.clientId.trim().slice(0, 64)
                : socketPeerId;
            if (clientId !== activePeerId) {
              livePeerIds.delete(activePeerId);
              activePeerId = clientId;
              livePeerIds.add(activePeerId);
            }
            result = await rpc(m.value.method, m.value.params, {
              peerId: activePeerId,
            });
          } else throw Error("Unsupported browser request.");
          if (m.id) p.send({ reply: m.id, result });
        } catch (e) {
          if (m.id)
            p.send({
              reply: m.id,
              error: authenticated
                ? e.message
                : "Unauthorized local connection.",
            });
          if (!authenticated) p.close();
        }
      },
      () => {
        clearTimeout(timer);
        livePeerIds.delete(activePeerId);
        for (const s of playwrightSessions.values()) {
          if (s.ownerPeerId === activePeerId) s.ownerPeerId = "";
        }
        peerSessionMap.delete(activePeerId);
        peers.delete(p);
      },
    );
    peers.add(p);
  });
  const maxListenAttempts = platform === "win32" ? 10 : 1;
  for (let attempt = 1; ; attempt++) {
    try {
      await new Promise((r, j) => {
        const onError = (err) => {
          server.off("listening", onListening);
          j(err);
        };
        const onListening = () => {
          server.off("error", onError);
          r();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(loc.endpoint);
      });
      break;
    } catch (err) {
      if (
        attempt >= maxListenAttempts ||
        !["EADDRINUSE", "EACCES"].includes(err?.code)
      )
        throw err;
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  if (platform !== "win32") await fs.chmod(loc.endpoint, 0o600);
  return {
    store,
    snapshot,
    rpc,
    consumeMcpRefreshNeeded() {
      if (!mcpRefreshNeeded) return false;
      mcpRefreshNeeded = false;
      return true;
    },
    async perform(action, value) {
      if (action === "status") return snapshot();
      if (
        ![
          "setupBrowser",
          "disableBrowser",
          "selectBrowser",
          "connectBrowser",
          "releaseBrowser",
          "setConnectionMode",
          "setPlaywrightToken",
          "openPlaywrightPage",
          "openPlaywrightStore",
          "testBrowser",
        ].includes(action)
      )
        throw Error("Unsupported browser action.");
      const job = mutation.then(async () => {
        if (action === "disableBrowser") {
          await store.configure({ browserEnabled: false });
          reset();
          await register(false);
        } else if (action === "releaseBrowser") {
          if (pendingRequests || connecting)
            throw Error("Browser operations are still running.");
          release();
        } else if (
          action === "openPlaywrightPage" ||
          action === "openPlaywrightStore"
        ) {
          if (typeof adapter.openUrl !== "function")
            throw Error("Browser launch is unavailable on this platform.");
          const targetUrl =
            action === "openPlaywrightStore"
              ? PLAYWRIGHT_STORE_URL
              : PLAYWRIGHT_STATUS_URL;
          const targetBrowser =
            store.settings.selectedBrowser ||
            detected.defaultBrowser ||
            detected.available[0]?.id ||
            "chrome";
          await adapter.openUrl(targetBrowser, targetUrl, { env, home });
        } else if (action === "setConnectionMode") {
          if (!core.CONNECTION_MODES.includes(value))
            throw Error("Unsupported browser connection mode.");
          reset();
          await store.configure({ connectionMode: value });
          if (store.settings.browserEnabled) await register(true);
          if (value === "playwright") await inspect(true);
        } else if (action === "setPlaywrightToken") {
          if (typeof value !== "string")
            throw Error("Invalid extension token.");
          await store.configure({ playwrightToken: value });
          reset();
          if (
            store.settings.browserEnabled &&
            store.settings.connectionMode === "playwright"
          )
            await register(true);
          error = null;
        } else if (action === "testBrowser") {
          if (!store.settings.browserEnabled)
            throw Error("Browser use is disabled.");
          const mode = store.settings.connectionMode;
          if (mode === "playwright") {
            await inspect(true);
            if (!npxInfo) {
              testStatus = {
                ok: false,
                mode,
                testedAt: Date.now(),
                error: "Node.js (npx) is required.",
              };
            } else {
              const entry = buildPlaywrightServerEntry(npxInfo, {
                sessionName: "AGY·Test",
                forTest: true,
              });
              const outcome = await testPlaywright({
                command: entry.command,
                args: entry.args,
                env: entry.env,
              });
              testStatus = {
                ok: !!outcome?.ok,
                mode,
                testedAt: Date.now(),
                ...(outcome?.ok
                  ? {}
                  : { error: summarizeTestError(outcome?.error) }),
              };
            }
          } else {
            await inspect(true);
            try {
              const res = await rpc(
                "tools/call",
                { name: "list_pages", arguments: {} },
                { timeout: 20000 },
              );
              if (res?.isError) {
                testStatus = {
                  ok: false,
                  mode,
                  testedAt: Date.now(),
                  error: summarizeTestError(
                    extractToolText(res) || "Browser call returned an error.",
                  ),
                };
              } else {
                testStatus = {
                  ok: true,
                  mode,
                  testedAt: Date.now(),
                };
              }
            } catch (err) {
              testStatus = {
                ok: false,
                mode,
                testedAt: Date.now(),
                error: summarizeTestError(err),
              };
            }
          }
        } else if (action === "setupBrowser") {
          await register(true);
          await store.configure({ browserEnabled: true });
          requested =
            store.settings.connectionMode === "debugger" &&
            platform !== "win32";
          error = null;
          if (store.settings.connectionMode === "playwright")
            await inspect(true);
        } else if (action === "selectBrowser") {
          detected = await adapter.detect();
          if (
            !BROWSERS.some((b) => b.id === value) ||
            !detected.available.some((b) => b.id === value)
          )
            throw Error("Unsupported browser.");
          reset();
          await store.configure({ selectedBrowser: value });
        } else {
          if (!store.settings.browserEnabled)
            throw Error("Browser use is disabled.");
          await inspect(true);
          if (
            !component ||
            !require("./browser-engine-install.cjs").atLeast(
              component.version,
              require("./browser-engine-release.cjs").version,
            )
          ) {
            const prepared = await prepareEngine({ configDir });
            if (!prepared)
              throw Error("The official browser engine could not be prepared.");
            reset();
            component = prepared;
            lastResolve = Date.now();
            endpoint = await probe(profile());
            lastProbe = Date.now();
          }
          requested = true;
          error = null;
          if (engine && !connecting && !pendingRequests) {
            const previous = engine;
            engine = null;
            controlling = false;
            previous.close();
          }
          if (endpoint) verify();
          else if (platform !== "win32" && typeof adapter.openDebug === "function")
            await adapter.openDebug(store.settings.selectedBrowser, { env });
        }
        changed();
        return snapshot();
      });
      mutation = job.catch(() => {});
      return job;
    },
    async close() {
      closed = true;
      reset();
      for (const p of peers) p.close();
      await Promise.race([
        new Promise((r) => server.close(r)),
        new Promise((r) => setTimeout(r, 1500).unref?.()),
      ]);
      if (platform !== "win32") await fs.rm(loc.endpoint, { force: true });
    },
  };
}
module.exports = {
  createCompanion,
  SERVER,
  publicError,
  DEFAULT_IDLE_TIMEOUT_MS,
  PLAYWRIGHT_EXTENSION_ID,
  PLAYWRIGHT_STATUS_URL,
  PLAYWRIGHT_STORE_URL,
  defaultResolveNpx,
  defaultTestPlaywright,
  formatPlaywrightSessionName,
  enrichPlaywrightAuthError,
};
