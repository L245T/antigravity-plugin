"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  SERVER,
  TOOLS,
  createFlowImageManager,
  sanitizeOutputPath,
} = require("../common/flow-image.cjs");

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN2gAAAAASUVORK5CYII=";

test("flow-image manager registers/unregisters owned MCP entry and Skill without touching other servers", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-mgr-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const mcpFile = path.join(home, ".gemini", "config", "mcp_config.json");
  await fsp.mkdir(path.dirname(mcpFile), { recursive: true });
  await fsp.writeFile(
    mcpFile,
    JSON.stringify(
      { mcpServers: { "other-server": { command: "/usr/bin/true" } } },
      null,
      2,
    ),
  );

  try {
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (action, args) => {
        if (action === "open") return { ok: true, url: "https://labs.google/fx/tools/flow" };
        if (action === "status") return { mounted: true, state: "ready" };
        if (action === "generateImage") {
          return {
            ok: true,
            url: "https://labs.google/fx/tools/flow/project/1",
            images: [
              {
                mimeType: "image/png",
                base64: TINY_PNG_BASE64,
                width: 1024,
                height: 1024,
              },
            ],
            echoPrompt: args.prompt,
          };
        }
        return { ok: false };
      },
    });

    const initial = await mgr.status();
    assert.equal(initial.enabled, false);
    assert.equal(initial.registered, false);

    // Enable -> registers MCP & writes Skill
    const enabled = await mgr.setEnabled(true);
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.registered, true);
    assert.equal(enabled.skillReady, true);

    const mcpData = JSON.parse(await fsp.readFile(mcpFile, "utf8"));
    assert.ok(mcpData.mcpServers["other-server"], "preserves unrelated MCP servers");
    assert.equal(mcpData.mcpServers[SERVER].command, "/mock/node");
    assert.deepEqual(mcpData.mcpServers[SERVER].enabledTools, [...TOOLS]);
    assert.equal(fs.existsSync(mgr.paths.skillFile), true);

    // MCP RPC flow: initialize -> tools/list -> tools/call flow_generate_image
    const init = await mgr.handleRpc("initialize", {
      protocolVersion: "2024-11-05",
    });
    assert.equal(init.serverInfo.name, SERVER);
    const listed = await mgr.handleRpc("tools/list");
    assert.deepEqual(
      listed.tools.map((t) => t.name),
      [...TOOLS],
    );

    const outPath = path.join(root, "out", "hero.png");
    const genRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: {
        prompt: "Minimalist isometric icon of a neon banana",
        output_path: outPath,
        aspect_ratio: "1:1",
      },
    });
    assert.equal(genRes.isError, undefined);
    const parsed = JSON.parse(genRes.content[0].text);
    assert.equal(parsed.savedPath, outPath);
    assert.equal(parsed.mimeType, "image/png");
    assert.equal(parsed.source, "google-flow");
    assert.equal(fs.existsSync(outPath), true);
    assert.deepEqual(
      await fsp.readFile(outPath),
      Buffer.from(TINY_PNG_BASE64, "base64"),
    );

    // Invalid aspect_ratio rejected safely
    const badRatio = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: { prompt: "test", aspect_ratio: "21:9" },
    });
    assert.equal(badRatio.isError, true);

    // Disable -> removes owned MCP entry and unmodified Skill, keeps unrelated server
    const disabled = await mgr.setEnabled(false);
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.registered, false);
    const mcpAfter = JSON.parse(await fsp.readFile(mcpFile, "utf8"));
    assert.equal(mcpAfter.mcpServers[SERVER], undefined);
    assert.ok(mcpAfter.mcpServers["other-server"]);
    assert.equal(fs.existsSync(mgr.paths.skillFile), false);

    // Tool call while disabled returns error
    const disabledCall = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: { prompt: "test" },
    });
    assert.equal(disabledCall.isError, true);

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("flow-image manager refuses foreign MCP conflict and rejects relative output paths", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-conflict-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const mcpFile = path.join(home, ".gemini", "config", "mcp_config.json");
  await fsp.mkdir(path.dirname(mcpFile), { recursive: true });
  await fsp.writeFile(
    mcpFile,
    JSON.stringify({
      mcpServers: {
        [SERVER]: { command: "/foreign/server", args: [] },
      },
    }),
  );

  try {
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
    });
    await assert.rejects(() => mgr.setEnabled(true), /serverConflict/);
    const st = await mgr.status();
    assert.equal(st.conflict, true);
    assert.equal(st.error, "serverConflict");
    await mgr.close();

    assert.throws(
      () => sanitizeOutputPath("relative/out.png", root, "image/png", "darwin"),
      /absolute path/,
    );
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("standalone Flow CDP driver sends independent BrowserWindow commands and generates images", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-win-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "9222\n/devtools/browser/1\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({
      version: 1,
      active: true,
      flowWindowSupported: true,
      updatedAt: Date.now(),
    }),
  );

  try {
    const methods = [];
    let insertedText = "";
    const driver = createStandaloneFlowDriver({
      configDir,
      profileDir,
      platform: "darwin",
      fetcher: async () => ({
        ok: true,
        async json() {
          return [
            {
              type: "page",
              url: "https://flow.google.com/project/11111111-2222-3333-4444-555555555555",
              webSocketDebuggerUrl: "ws://127.0.0.1:9222/devtools/page/FLOW1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call(method, params) {
          methods.push(method);
          if (method === "Input.insertText") {
            insertedText = params.text;
            return {};
          }
          if (method.startsWith("Input.")) return {};
          const expr = params?.expression || "";
          if (expr.includes("freshImgs")) {
            return {
              result: {
                value: {
                  found: true,
                  images: [
                    {
                      mimeType: "image/png",
                      base64: TINY_PNG_BASE64,
                      width: 1024,
                      height: 1024,
                    },
                  ],
                  alertText: "",
                },
              },
            };
          }
          if (expr.includes("needs_human_check")) {
            return { result: { value: { state: "ready", url: "https://flow.google.com/project/11111111-2222-3333-4444-555555555555" } } };
          }
          if (expr.includes("naturalWidth >= 128")) {
            return { result: { value: [] } };
          }
          if (expr.includes("scrollIntoView")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 960, y: 700 } } };
          }
          if (expr.includes("composerTextLen") && !expr.includes("composerNotFound")) {
            const cleared = methods.filter((m) => m === "Input.dispatchMouseEvent").length >= 6;
            return {
              result: {
                value: {
                  found: true,
                  method: "composer-bottom-right",
                  label: "",
                  composerTextLen: cleared ? 0 : insertedText.length,
                  x: 1120,
                  y: 780,
                },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    assert.equal(await driver.isSupported(), true);
    const res = await driver.generateImage({
      prompt: "Glass banana icon",
      aspectRatio: "1:1",
      showWindow: true,
      timeoutMs: 15000,
    });
    assert.equal(res.ok, true);
    assert.equal(res.standalone, true);
    assert.equal(res.images.length, 1);
    assert.equal(res.images[0].base64, TINY_PNG_BASE64);
    assert.ok(insertedText.includes("Generate an image"));
    assert.ok(insertedText.includes("1:1"));
    assert.ok(methods.includes("Input.insertText"));
    assert.ok(methods.includes("Input.dispatchMouseEvent"));

    const reqFile = path.join(configDir, "flow-image", "window-request.json");
    const cmd = JSON.parse(await fsp.readFile(reqFile, "utf8"));
    assert.equal(cmd.action, "open");
    assert.equal(cmd.show, true);
    assert.equal(cmd.url, "https://flow.google.com/");
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});
