"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os");
const {
    createCompanion,
    SERVER,
    DEFAULT_IDLE_TIMEOUT_MS,
  } = require("../common/companion.cjs"),
  {
    connect,
    createSettings,
    locations,
  } = require("../common/companion-core.cjs");
async function fixture(
  t,
  {
    foreign = false,
    idleTimeout = 60000,
    request,
    testPlaywright,
    getSessionLabel,
    getSessionContext,
    playwrightRequest,
  } = {},
) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-comp-")),
    configDir = path.join(home, ".config/antigravity-plugin"),
    mcp = path.join(home, ".gemini/config/mcp_config.json");
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  await fs.mkdir(path.dirname(mcp), { recursive: true });
  await fs.writeFile(
    mcp,
    JSON.stringify({
      other: "preserve",
      mcpServers: {
        other: { command: "unrelated" },
        ...(foreign ? { [SERVER]: { command: "foreign" } } : {}),
      },
    }),
  );
  let ready = false,
    opened = 0,
    closed = 0,
    created = 0;
  const openedUrls = [];
  const playwrightSpawns = [];
  const options = {
    home,
    configDir,
    idleTimeout,
    adapter: {
      detect: async () => ({
        available: [
          { id: "brave", label: "Brave" },
          { id: "edge", label: "Edge" },
        ],
        defaultBrowser: "brave",
      }),
      openDebug: async () => {
        opened++;
      },
      openUrl: async (_id, url) => {
        openedUrls.push(url);
      },
    },
    resolve: async () => ({ entry: "/official/engine.js", version: "1.12.0" }),
    resolveNpx: async () => ({
      command: "/opt/homebrew/bin/npx",
      dir: "/opt/homebrew/bin",
    }),
    getSessionLabel: getSessionLabel || (async () => "H3C Server Configuration Assistant"),
    getSessionContext,
    playwrightEngineFactory: (opts) => {
      created++;
      playwrightSpawns.push(opts);
      return {
        request: async (method, params, timeout) =>
          playwrightRequest
            ? playwrightRequest(method, params, timeout, opts)
            : method === "initialize"
              ? { protocolVersion: "2024-11-05", capabilities: { tools: {} } }
              : method === "tools/list"
                ? { tools: [{ name: "browser_tabs" }, { name: "browser_snapshot" }] }
                : { content: [{ type: "text", text: "playwright ok" }] },
        close() {
          closed++;
        },
      };
    },
    testPlaywright:
      testPlaywright ||
      (async () => ({
        ok: true,
      })),
    probe: async () => ready,
    engineFactory: () => {
      created++;
      return {
        request: async (method, params, timeout) =>
          request
            ? request(method, params, timeout)
            : method === "initialize"
              ? { protocolVersion: "2024-11-05", capabilities: { tools: {} } }
              : method === "tools/list"
                ? { tools: [{ name: "list_pages" }, { name: "take_snapshot" }] }
                : (timeout !== undefined && assert.equal(timeout, 240000),
                  { content: [{ type: "text", text: "fixture only" }] }),
        close() {
          closed++;
        },
      };
    },
  };
  const broker = await createCompanion(options);
  t.after(() => broker.close());
  return {
    broker,
    configDir,
    mcp,
    setReady: () => (ready = true),
    get opened() {
      return opened;
    },
    get closed() {
      return closed;
    },
    get created() {
      return created;
    },
    get openedUrls() {
      return openedUrls;
    },
    get playwrightSpawns() {
      return playwrightSpawns;
    },
  };
}
test("one browser choice replaces extension setup; native consent auto-completes after the debug endpoint appears", async (t) => {
  const f = await fixture(t);
  let s = await f.broker.perform("setupBrowser", true);
  assert.equal(s.browser.enabled, true);
  assert.equal(s.browser.selectedBrowser, "brave");
  assert.equal(s.browser.registered, true);
  assert.equal(s.browser.connected, false);
  await f.broker.perform("connectBrowser", true);
  assert.equal(f.opened, 1);
  f.setReady();
  await f.broker.perform("connectBrowser", true);
  await new Promise(setImmediate);
  s = await f.broker.snapshot();
  assert.equal(s.browser.connected, true);
  const m = JSON.parse(await fs.readFile(f.mcp, "utf8"));
  assert.equal(m.other, "preserve");
  assert.equal(m.mcpServers.other.command, "unrelated");
  assert.equal(m.mcpServers[SERVER].enabledTools, undefined);
  await assert.rejects(
    connect(
      "browser",
      () => {},
      () => {},
      f.configDir,
    ),
    /Unauthorized/,
  );
  const client = await connect(
    "mcp",
    () => {},
    () => {},
    f.configDir,
  );
  t.after(() => client.close());
  assert.deepEqual(
    (await client.request("rpc", { method: "tools/list" })).tools.map(
      (t) => t.name,
    ),
    ["list_pages", "take_snapshot", "release_browser"],
  );
  await assert.rejects(
    client.request("rpc", { method: "eval" }),
    /Unsupported/,
  );
});
test("disable immediately closes the engine, removes only the owned MCP registration and does not regrant browser access", async (t) => {
  const f = await fixture(t);
  await f.broker.perform("setupBrowser", true);
  await f.broker.rpc("tools/list", {});
  assert.equal(f.created, 1);
  await f.broker.perform("disableBrowser", true);
  assert.equal(f.closed, 1);
  await assert.rejects(f.broker.rpc("tools/call", {}), /disabled/);
  assert.equal(
    JSON.parse(await fs.readFile(f.mcp)).mcpServers[SERVER],
    undefined,
  );
  const s = await f.broker.perform("setupBrowser", true);
  assert.equal(s.browser.connected, false);
  assert.equal(f.created, 1);
});
test("switching browsers closes the previous session and keeps choice across restarts", async (t) => {
  const f = await fixture(t);
  await f.broker.perform("setupBrowser", true);
  await f.broker.rpc("initialize", {});
  await f.broker.perform("selectBrowser", "edge");
  assert.equal(f.closed, 1);
  assert.equal(
    (await createSettings(f.configDir)).settings.selectedBrowser,
    "edge",
  );
  await assert.rejects(
    f.broker.perform("selectBrowser", "arbitrary-path"),
    /Unsupported/,
  );
});
test("foreign MCP entries are never overwritten", async (t) => {
  const f = await fixture(t, { foreign: true });
  await assert.rejects(
    f.broker.perform("setupBrowser", true),
    /belongs to another/,
  );
  assert.equal(
    JSON.parse(await fs.readFile(f.mcp)).mcpServers[SERVER].command,
    "foreign",
  );
});
test("settings migration drops old Activity state and retains only browser choice and activation", async (t) => {
  const f = await fixture(t),
    loc = locations(f.configDir);
  await fs.writeFile(
    loc.settings,
    JSON.stringify({
      browserEnabled: true,
      selectedBrowser: "edge",
      recordActivity: true,
      retentionDays: 30,
    }),
  );
  await fs.writeFile(path.join(loc.directory, "activity.json"), "[]");
  const s = await createSettings(f.configDir);
  assert.deepEqual(s.settings, {
    browserEnabled: true,
    selectedBrowser: "edge",
    connectionMode: "debugger",
    playwrightToken: "",
  });
  await assert.rejects(fs.stat(path.join(loc.directory, "activity.json")), {
    code: "ENOENT",
  });
});

test("idle release preserves setup and polling does not reconnect; next tool reconnects", async (t) => {
  const f = await fixture(t, { idleTimeout: 25 });
  await f.broker.perform("setupBrowser", true);
  f.setReady();
  await f.broker.perform("connectBrowser", true);
  await new Promise(setImmediate);
  assert.equal((await f.broker.snapshot()).browser.active, true);
  await new Promise((r) => setTimeout(r, 60));
  let s = await f.broker.snapshot();
  assert.equal(s.browser.connected, true);
  assert.equal(s.browser.active, false);
  assert.equal(f.closed, 1);
  await f.broker.snapshot();
  await f.broker.snapshot();
  assert.equal(f.created, 1);
  await f.broker.rpc("tools/call", { name: "take_snapshot" });
  assert.equal(f.created, 2);
  s = await f.broker.snapshot();
  assert.equal(s.browser.active, true);
});
test("release_browser closes control without opening or closing browser tabs", async (t) => {
  const f = await fixture(t);
  await f.broker.perform("setupBrowser", true);
  await f.broker.rpc("tools/call", { name: "take_snapshot" });
  const result = await f.broker.rpc("tools/call", { name: "release_browser" });
  assert.equal(result.isError, undefined);
  assert.equal(f.closed, 1);
  assert.equal(f.opened, 0);
  await f.broker.rpc("tools/call", { name: "release_browser" });
  assert.equal(f.created, 1);
});
test("idle timeout never interrupts an operation; release refuses concurrent work", async (t) => {
  let finish;
  const f = await fixture(t, {
    idleTimeout: 25,
    request: async (method) => {
      if (method !== "tools/call") return {};
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  await f.broker.perform("setupBrowser", true);
  const job = f.broker.rpc("tools/call", { name: "take_snapshot" });
  while (!finish) await new Promise(setImmediate);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(f.closed, 0);
  assert.equal(
    (await f.broker.rpc("tools/call", { name: "release_browser" })).isError,
    true,
  );
  finish({ content: [] });
  await job;
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(f.closed, 1);
});
test("startup and metadata requests never verify the browser in the background", async (t) => {
  const f = await fixture(t, { idleTimeout: 25 });
  await f.broker.perform("setupBrowser", true);
  await f.broker.perform("disableBrowser", true);
  await f.broker.perform("setupBrowser", true);
  f.setReady();
  await f.broker.rpc("tools/list");
  await new Promise((r) => setTimeout(r, 60));
  await f.broker.snapshot();
  assert.equal(f.closed, 1);
  assert.equal(f.created, 1);
});

test("default idle timeout is 5 minutes and release_browser instructs agents not to auto-disconnect after tasks", async (t) => {
  assert.equal(DEFAULT_IDLE_TIMEOUT_MS, 5 * 60 * 1000);
  const f = await fixture(t);
  await f.broker.perform("setupBrowser", true);
  const list = await f.broker.rpc("tools/list", {});
  const releaseTool = list.tools.find((tool) => tool.name === "release_browser");
  assert.ok(releaseTool);
  assert.match(releaseTool.description, /do NOT call it automatically/i);
  assert.match(releaseTool.description, /explicitly asks/i);
});

test("switching to Playwright MCP mode routes through unified bridge with per-conversation AGY tab groups, live token updates, and auth guidance", async (t) => {
  let testArgs = null;
  let simulateAuthError = false;
  let currentConv = { id: "conv-h3c", title: "H3C Server Configuration Assistant" };
  const f = await fixture(t, {
    getSessionContext: async () => currentConv,
    testPlaywright: async (opts) => {
      testArgs = opts;
      return { ok: true };
    },
    playwrightRequest: async (method) => {
      if (method === "tools/list")
        return { tools: [{ name: "browser_tabs" }, { name: "browser_click" }] };
      if (method === "tools/call" && simulateAuthError) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: 'Playwright extension did not connect within 30s after opening the connect page. Make sure the extension is installed in the Chrome profile "Default", and allow the connection on the connect page.',
            },
          ],
        };
      }
      return { content: [{ type: "text", text: "pw-ok" }] };
    },
  });
  await f.broker.perform("setupBrowser", true);
  assert.equal(f.broker.consumeMcpRefreshNeeded(), true);
  assert.equal(f.broker.consumeMcpRefreshNeeded(), false);
  let s = await f.broker.perform("setConnectionMode", "playwright");
  assert.equal(s.browser.connectionMode, "playwright");
  assert.equal(s.browser.registered, true);
  assert.equal(s.browser.playwrightTokenSet, false);
  assert.equal(s.browser.playwrightRuntimeAvailable, true);
  assert.equal(
    s.browser.playwrightStatusUrl,
    "chrome-extension://mmlmfjhmonkocbjadbfplnigmagldckm/manage.html",
  );
  await f.broker.perform("openPlaywrightPage", true);
  await f.broker.perform("openPlaywrightStore", true);
  assert.deepEqual(f.openedUrls, [
    "chrome-extension://mmlmfjhmonkocbjadbfplnigmagldckm/manage.html",
    "https://chromewebstore.google.com/detail/playwright-mcp-bridge/mmlmfjhmonkocbjadbfplnigmagldckm",
  ]);
  // Unified bridge stays registered in mcp_config.json without exposing token
  let m = JSON.parse(await fs.readFile(f.mcp, "utf8"));
  assert.equal(m.mcpServers[SERVER].env.ELECTRON_RUN_AS_NODE, "1");
  assert.equal(
    m.mcpServers[SERVER].env.PLAYWRIGHT_MCP_EXTENSION_TOKEN,
    undefined,
  );
  // Saving token immediately takes effect on the next RPC without restarting Antigravity MCP
  s = await f.broker.perform(
    "setPlaywrightToken",
    'export PLAYWRIGHT_MCP_EXTENSION_TOKEN="secret-token-9876"',
  );
  assert.equal(s.browser.playwrightTokenSet, true);
  assert.equal(s.browser.playwrightTokenHint, "••••9876");
  assert.equal(JSON.stringify(s).includes("secret-token-9876"), false);
  const tested = await f.broker.perform("testBrowser", true);
  assert.equal(tested.browser.testStatus.ok, true);
  assert.equal(tested.browser.testStatus.mode, "playwright");
  assert.ok(testArgs.args.includes("--close-tabs-on-disconnect"));
  assert.ok(testArgs.args.includes("--background"));
  assert.equal(testArgs.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN, "secret-token-9876");
  // tools/list uses dedicated meta engine without creating a per-conversation tab group
  const listed = await f.broker.rpc("tools/list", {});
  assert.deepEqual(
    listed.tools.map((tool) => tool.name),
    ["browser_tabs", "browser_click"],
  );
  assert.equal(f.playwrightSpawns.length, 1);
  // First conversation spawns its own blue AGY · H3C tab group
  await f.broker.rpc("tools/call", {
    name: "browser_tabs",
    arguments: { action: "list" },
  });
  assert.equal(f.playwrightSpawns.length, 2);
  const convASpawn = f.playwrightSpawns[1];
  assert.equal(convASpawn.command, "/opt/homebrew/bin/npx");
  assert.equal(convASpawn.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN, "secret-token-9876");
  assert.ok(convASpawn.args.includes("--cdp-timeout"));
  assert.ok(convASpawn.args.includes("180000"));
  assert.ok(convASpawn.args.includes("--resume-session"));
  assert.equal(
    convASpawn.args[convASpawn.args.indexOf("--session-color") + 1],
    "blue",
  );
  assert.match(
    convASpawn.args[convASpawn.args.indexOf("--session-name") + 1],
    /^AGY·H3C Server/,
  );
  // Second conversation spawns a separate purple tab group with its own title
  currentConv = { id: "conv-uni", title: "某大学算力捐赠项目" };
  await f.broker.rpc("tools/call", {
    name: "browser_tabs",
    arguments: { action: "list" },
  });
  assert.equal(f.playwrightSpawns.length, 3);
  const convBSpawn = f.playwrightSpawns[2];
  assert.equal(
    convBSpawn.args[convBSpawn.args.indexOf("--session-color") + 1],
    "purple",
  );
  assert.equal(
    convBSpawn.args[convBSpawn.args.indexOf("--session-name") + 1],
    "AGY·某大学算力捐赠项目",
  );
  // Returning to conversation A reuses its existing session (no extra spawn)
  currentConv = { id: "conv-h3c", title: "H3C Server Configuration Assistant" };
  simulateAuthError = true;
  const authRes = await f.broker.rpc("tools/call", {
    name: "browser_tabs",
    arguments: { action: "list" },
  });
  assert.equal(f.playwrightSpawns.length, 3);
  assert.equal(authRes.isError, true);
  assert.match(authRes.content[0].text, /ask_question/i);
  // Updating token resets all sessions so next call immediately uses the new token
  await f.broker.perform("setPlaywrightToken", "next-token-4321");
  simulateAuthError = false;
  await f.broker.rpc("tools/call", {
    name: "browser_tabs",
    arguments: { action: "list" },
  });
  assert.equal(f.playwrightSpawns.length, 4);
  assert.equal(
    f.playwrightSpawns[3].env.PLAYWRIGHT_MCP_EXTENSION_TOKEN,
    "next-token-4321",
  );
  // Switching back to debugger retains token and cleanly disables when turned off
  s = await f.broker.perform("setConnectionMode", "debugger");
  assert.equal(s.browser.connectionMode, "debugger");
  assert.equal(s.browser.registered, true);
  assert.equal(s.browser.playwrightTokenSet, true);
  await f.broker.perform("setConnectionMode", "playwright");
  await f.broker.perform("disableBrowser", true);
  m = JSON.parse(await fs.readFile(f.mcp, "utf8"));
  assert.equal(m.mcpServers[SERVER], undefined);
});

test("sliding RPC activity extends idle deadline and manual releaseBrowser disconnects without disabling", async (t) => {
  const f = await fixture(t, { idleTimeout: 60 });
  await f.broker.perform("setupBrowser", true);
  f.setReady();
  await f.broker.perform("connectBrowser", true);
  await new Promise(setImmediate);
  await new Promise((r) => setTimeout(r, 35));
  await f.broker.rpc("ping", {});
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(f.closed, 0);
  assert.equal((await f.broker.snapshot()).browser.active, true);
  const released = await f.broker.perform("releaseBrowser", true);
  assert.equal(released.browser.enabled, true);
  assert.equal(released.browser.connected, true);
  assert.equal(released.browser.active, false);
  assert.equal(f.closed, 1);
});

test("stale engine auto-recovers once on transport failure and timeout closes wedged engine", async (t) => {
  let attempt = 0;
  const f = await fixture(t, {
    request: async (method) => {
      if (method !== "tools/call") return {};
      attempt++;
      if (attempt === 1) return { content: [{ type: "text", text: "ok1" }] };
      if (attempt === 2) throw Error("Browser connection closed.");
      if (attempt === 3) return { content: [{ type: "text", text: "recovered" }] };
      if (attempt === 4)
        throw Error(
          "Browser request timed out. Check the browser permission prompt.",
        );
      return { content: [{ type: "text", text: "fresh" }] };
    },
  });
  await f.broker.perform("setupBrowser", true);
  f.setReady();
  await f.broker.rpc("tools/call", { name: "list_pages" });
  assert.equal(f.created, 1);
  // Stale engine drops on attempt 2 -> automatically closes & retries on fresh engine (attempt 3)
  const recovered = await f.broker.rpc("tools/call", { name: "take_snapshot" });
  assert.equal(recovered.content[0].text, "recovered");
  assert.equal(f.created, 2);
  assert.equal(f.closed, 1);
  assert.equal((await f.broker.snapshot()).browser.active, true);
  // Timeout on attempt 4 closes the wedged engine so attempt 5 spawns cleanly
  await assert.rejects(
    f.broker.rpc("tools/call", { name: "take_snapshot" }),
    /timed out/,
  );
  assert.equal(f.closed, 2);
  const fresh = await f.broker.rpc("tools/call", { name: "take_snapshot" });
  assert.equal(fresh.content[0].text, "fresh");
  assert.equal(f.created, 3);
});

test("testBrowser reports failure details in Playwright mode and clears status on token change", async (t) => {
  const f = await fixture(t, {
    testPlaywright: async () => ({
      ok: false,
      error: "Extension token mismatch.",
    }),
  });
  await f.broker.perform("setupBrowser", true);
  await f.broker.perform("setConnectionMode", "playwright");
  await f.broker.perform("setPlaywrightToken", "bad-token-1111");
  const failed = await f.broker.perform("testBrowser", true);
  assert.equal(failed.browser.testStatus.ok, false);
  assert.equal(failed.browser.testStatus.error, "Extension token mismatch.");
  const cleared = await f.broker.perform("setPlaywrightToken", "");
  assert.equal(cleared.browser.testStatus, null);
});

test("multi-window Playwright tasks stay isolated with --background, unique session names, and per-session serialization without blocking other windows", async (t) => {
  const inflightBySpawn = new Map();
  const maxOverlapBySpawn = new Map();
  let spawnCounter = 0;
  let sharedCtx = { id: "same-task", title: "调研任务" };
  let releaseFirst;
  const firstEntered = new Promise((r) => {
    releaseFirst = r;
  });
  let finishFirst;
  let spawnIdxForCall = 0;

  const f = await fixture(t, {
    getSessionContext: async () => sharedCtx,
    playwrightRequest: async (method, params) => {
      if (method !== "tools/call") return { tools: [] };
      const tag = params?.arguments?.tag || "default";
      const cur = (inflightBySpawn.get(tag) || 0) + 1;
      inflightBySpawn.set(tag, cur);
      maxOverlapBySpawn.set(
        tag,
        Math.max(maxOverlapBySpawn.get(tag) || 0, cur),
      );
      try {
        if (tag === "win1-first") {
          releaseFirst();
          await new Promise((r) => {
            finishFirst = r;
          });
        } else {
          await new Promise((r) => setTimeout(r, 15));
        }
        spawnIdxForCall++;
        return { content: [{ type: "text", text: `ok:${tag}` }] };
      } finally {
        inflightBySpawn.set(tag, (inflightBySpawn.get(tag) || 1) - 1);
      }
    },
  });
  await f.broker.perform("setupBrowser", true);
  await f.broker.perform("setConnectionMode", "playwright");
  await f.broker.perform("setPlaywrightToken", "tok-multi-window");

  // Window 1 starts a long browser call
  const win1First = f.broker.rpc(
    "tools/call",
    { name: "browser_navigate", arguments: { tag: "win1-first" } },
    { peerId: "peer-window-1" },
  );
  await firstEntered;

  // Even while Window 1 is still running AND both resolve identical ctx, Window 2 gets its OWN
  // separate engine, distinct color, unique session name, and --background (runs in parallel!)
  const win2Result = await f.broker.rpc(
    "tools/call",
    { name: "browser_navigate", arguments: { tag: "win2" } },
    { peerId: "peer-window-2" },
  );
  assert.equal(win2Result.content[0].text, "ok:win2");
  assert.equal(f.playwrightSpawns.length, 2);

  const [spawn1, spawn2] = f.playwrightSpawns;
  assert.ok(spawn1.args.includes("--background"));
  assert.ok(spawn2.args.includes("--background"));
  const name1 = spawn1.args[spawn1.args.indexOf("--session-name") + 1];
  const name2 = spawn2.args[spawn2.args.indexOf("--session-name") + 1];
  const color1 = spawn1.args[spawn1.args.indexOf("--session-color") + 1];
  const color2 = spawn2.args[spawn2.args.indexOf("--session-color") + 1];
  assert.equal(name1, "AGY·调研任务");
  assert.equal(name2, "AGY·调研任务·2");
  assert.notEqual(color1, color2);

  // If the user switches UI to another conversation while Window 1 is still mid-flight,
  // Window 1's queued second call stays pinned to Window 1's session (no new spawn, no hijack)
  sharedCtx = { id: "other-chat", title: "另一个对话" };
  const win1Second = f.broker.rpc(
    "tools/call",
    { name: "browser_click", arguments: { tag: "win1-second" } },
    { peerId: "peer-window-1" },
  );
  // Second call on Window 1 must wait until win1-first completes (serialized within session)
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(f.playwrightSpawns.length, 2);
  finishFirst();
  const [r1, r2] = await Promise.all([win1First, win1Second]);
  assert.equal(r1.content[0].text, "ok:win1-first");
  assert.equal(r2.content[0].text, "ok:win1-second");
  assert.equal(f.playwrightSpawns.length, 2);
  assert.ok(spawnIdxForCall >= 3);
  void spawnCounter;
});

test("debugger mode serializes concurrent tools/call requests so tasks never interleave on the shared page", async (t) => {
  const order = [];
  let active = 0;
  let maxActive = 0;
  const f = await fixture(t, {
    request: async (method, params) => {
      if (method !== "tools/call") return {};
      const label = params?.arguments?.label || "x";
      active++;
      maxActive = Math.max(maxActive, active);
      order.push(`start:${label}`);
      await new Promise((r) => setTimeout(r, label === "A" ? 35 : 10));
      order.push(`end:${label}`);
      active--;
      return { content: [{ type: "text", text: label }] };
    },
  });
  await f.broker.perform("setupBrowser", true);
  const [a, b] = await Promise.all([
    f.broker.rpc("tools/call", { name: "click", arguments: { label: "A" } }),
    f.broker.rpc("tools/call", { name: "click", arguments: { label: "B" } }),
  ]);
  assert.equal(a.content[0].text, "A");
  assert.equal(b.content[0].text, "B");
  assert.equal(maxActive, 1);
  assert.deepEqual(order, ["start:A", "end:A", "start:B", "end:B"]);
});
