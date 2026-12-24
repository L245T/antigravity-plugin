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
    assert.equal(cmd.action, "setBusy");
    assert.equal(cmd.busy, false);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("flow-image manager supports flow_inspect, flow_act self-driving fallback, error diagnostics, and startup skill sync", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-selfdrive-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");

  try {
    const seenActions = [];
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (action, args) => {
        seenActions.push({ action, args });
        if (action === "generateImage") {
          return {
            ok: false,
            code: "submitNotConfirmed",
            canSelfDrive: true,
            message: "Prompt typed but submission not confirmed.",
            screenshotBase64: TINY_PNG_BASE64,
            pageSnapshot: {
              url: "https://flow.google.com/project/1",
              state: "ready",
              elements: [{ ref: "e1", tag: "button", text: "Send" }],
            },
          };
        }
        if (action === "inspect") {
          return {
            ok: true,
            standalone: true,
            screenshotBase64: TINY_PNG_BASE64,
            pageSnapshot: {
              url: "https://flow.google.com/project/1",
              state: "ready",
              elements: [
                { ref: "e1", tag: "textarea", isPrimaryInput: true },
                { ref: "e2", tag: "button", text: "Send", inComposer: true },
              ],
              images: [{ index: 0, width: 2048, height: 2048 }],
            },
          };
        }
        if (action === "act" && args.action === "click") {
          return {
            ok: true,
            action: "click",
            target: { found: true, ref: args.ref },
            pageSnapshot: { state: "ready", hasBusy: true },
          };
        }
        if (action === "act" && args.action === "extract_image") {
          return {
            ok: true,
            action: "extract_image",
            images: [
              {
                mimeType: "image/png",
                base64: TINY_PNG_BASE64,
                width: 2048,
                height: 2048,
              },
            ],
          };
        }
        return { ok: false };
      },
    });

    await mgr.setEnabled(true);

    // 1. Preset failure returns structured diagnostic + saved screenshot so model can self-drive
    const failRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: { prompt: "Crystal dinosaur" },
    });
    assert.equal(failRes.isError, true);
    const failPayload = JSON.parse(failRes.content[0].text);
    assert.equal(failPayload.code, "submitNotConfirmed");
    assert.equal(failPayload.canSelfDrive, true);
    assert.equal(failPayload.pageSnapshot.elements[0].ref, "e1");
    assert.ok(failPayload.screenshotPath && fs.existsSync(failPayload.screenshotPath));

    // 2. Model calls flow_inspect -> gets interactive refs + screenshot
    const inspectRes = await mgr.handleRpc("tools/call", {
      name: "flow_inspect",
      arguments: { include_screenshot: true },
    });
    assert.equal(inspectRes.isError, undefined);
    const inspectPayload = JSON.parse(inspectRes.content[0].text);
    assert.equal(inspectPayload.ok, true);
    assert.equal(inspectPayload.pageSnapshot.elements[1].ref, "e2");
    assert.ok(
      inspectPayload.screenshotPath && fs.existsSync(inspectPayload.screenshotPath),
    );

    // 3. Model calls flow_act click + extract_image -> saves full-res PNG
    const clickRes = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: { action: "click", ref: "e2" },
    });
    assert.equal(clickRes.isError, undefined);
    const outPath = path.join(root, "self-driven.png");
    const extRes = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: { action: "extract_image", image_index: 0, output_path: outPath },
    });
    assert.equal(extRes.isError, undefined);
    const extPayload = JSON.parse(extRes.content[0].text);
    assert.equal(extPayload.savedPath, outPath);
    assert.equal(extPayload.width, 2048);
    assert.equal(fs.existsSync(outPath), true);

    // 4. Reject invalid action safely
    const badAct = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: { action: "eval_arbitrary_js" },
    });
    assert.equal(badAct.isError, true);

    await mgr.close();

    // 5. Startup auto-syncs unmodified SKILL.md when template changes
    const oldContent = "# outdated skill";
    const oldHash = require("node:crypto")
      .createHash("sha256")
      .update(oldContent)
      .digest("hex");
    await fsp.writeFile(mgr.paths.skillFile, oldContent);
    const stData = JSON.parse(await fsp.readFile(mgr.paths.stateFile, "utf8"));
    stData.skillHash = oldHash;
    await fsp.writeFile(mgr.paths.stateFile, JSON.stringify(stData));

    const mgr2 = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
    });
    const refreshedSkill = await fsp.readFile(mgr2.paths.skillFile, "utf8");
    assert.ok(refreshedSkill.includes("flow_inspect"));
    assert.ok(refreshedSkill.includes("flow_act"));
    await mgr2.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("standalone Flow CDP driver fails fast with diagnostic snapshot when submission is unconfirmed and uses macOS selectAll command", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-fastfail-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(
    path.join(profileDir, "DevToolsActivePort"),
    "9223\n/devtools/browser/1\n",
  );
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
    const keyCalls = [];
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
              url: "https://flow.google.com/project/fastfail",
              webSocketDebuggerUrl: "ws://127.0.0.1:9223/devtools/page/FF1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Input.dispatchKeyEvent") {
            keyCalls.push(params);
            return {};
          }
          if (method === "Page.captureScreenshot") {
            return { data: TINY_PNG_BASE64 };
          }
          if (method.startsWith("Input.")) return {};
          const expr = params?.expression || "";
          if (expr.includes("data-agpa-flow-ref")) {
            return {
              result: {
                value: {
                  url: "https://flow.google.com/project/fastfail",
                  state: "ready",
                  elements: [{ ref: "e1", tag: "button", text: "Send" }],
                },
              },
            };
          }
          if (expr.includes("needs_human_check")) {
            return {
              result: {
                value: { state: "ready", url: "https://flow.google.com/project/fastfail" },
              },
            };
          }
          if (expr.includes("already-empty")) {
            return { result: { value: { ok: true, cleared: false, remaining: 42 } } };
          }
          if (expr.includes("naturalWidth >= 128")) {
            return { result: { value: [] } };
          }
          if (expr.includes("scrollIntoView")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 960, y: 700 } } };
          }
          if (expr.includes("composerTextLen")) {
            // Simulate stubborn composer that never clears on click or Enter
            return {
              result: {
                value: {
                  found: true,
                  method: "composer-bottom-right",
                  label: "",
                  composerTextLen: 120,
                  hasBusy: false,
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

    const t0 = Date.now();
    const res = await driver.generateImage({
      prompt: "Crystal dinosaur",
      timeoutMs: 60000,
    });
    const elapsed = Date.now() - t0;

    assert.equal(res.ok, false);
    assert.equal(res.code, "submitNotConfirmed");
    assert.equal(res.canSelfDrive, true);
    assert.equal(res.screenshotBase64, TINY_PNG_BASE64);
    assert.equal(res.pageSnapshot.elements[0].ref, "e1");
    assert.ok(elapsed < 12000, `Expected fast fail (<12s), took ${elapsed}ms`);
    assert.ok(
      keyCalls.some(
        (k) => Array.isArray(k.commands) && k.commands.includes("selectAll"),
      ),
      "macOS CDP clear must pass commands:['selectAll']",
    );
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("formatFlowPrompt keeps prompt language, enforces default single image without duplicating explicit count, and supports count override", () => {
  const {
    formatFlowPrompt,
    buildAutoNudgePrompt,
  } = require("../common/flow-dom.cjs");
  assert.equal(
    formatFlowPrompt({ prompt: "水晶质感奶龙爆笑的3D图", aspectRatio: "1:1" }),
    "请立即直接调用生图工具生成图片，无需文字确认，仅生成1张图片，比例1:1：水晶质感奶龙爆笑的3D图",
  );
  assert.equal(
    formatFlowPrompt({
      prompt: "生成一张水晶质感奶龙爆笑的图片",
      aspectRatio: "16:9",
    }),
    "请立即调用生图工具直接出图，无需文字确认，比例16:9：生成一张水晶质感奶龙爆笑的图片",
  );
  assert.equal(
    formatFlowPrompt({
      prompt: "水晶质感奶龙爆笑的3D图",
      aspectRatio: "1:1",
      count: 2,
    }),
    "请立即直接调用生图工具生成图片，无需文字确认，生成2张图片，比例1:1：水晶质感奶龙爆笑的3D图",
  );
  assert.equal(
    formatFlowPrompt({
      prompt: "クリスタル風の恐竜キャラクター",
      aspectRatio: "1:1",
    }),
    "確認不要で今すぐ画像を直接生成、画像は1枚のみ生成、アスペクト比1:1：クリスタル風の恐竜キャラクター",
  );
  assert.equal(
    formatFlowPrompt({ prompt: "Glass banana icon", aspectRatio: "1:1" }),
    "Generate an image directly right now without text confirmation, generate only 1 image, aspect ratio 1:1: Glass banana icon",
  );
  assert.equal(
    formatFlowPrompt({
      prompt: "Glass banana icon",
      promptMode: "passthrough",
      count: 3,
    }),
    "Glass banana icon",
  );
  assert.match(buildAutoNudgePrompt("微距摄影桌面宠物"), /立即调用生图工具.*1张图片/);
  assert.match(buildAutoNudgePrompt("微距摄影桌面宠物", "image", 3), /3张图片/);
  assert.match(buildAutoNudgePrompt("クリスタル風"), /今すぐ画像生成ツール.*1枚/);
  assert.match(
    buildAutoNudgePrompt("Macro photo of desk pet"),
    /invoke the image generation tool right now.*1 image/i,
  );
});

test("standalone Flow driver auto-nudges once on text-only assistant reply and succeeds when image appears", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-nudge-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(
    path.join(profileDir, "DevToolsActivePort"),
    "44124\n/devtools/browser/test\n",
  );
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({
      active: true,
      flowWindowSupported: true,
      updatedAt: Date.now(),
    }),
  );

  const insertedTexts = [];
  let extractCalls = 0;
  let locateCallsInTurn = 0;

  try {
    const driver = createStandaloneFlowDriver({
      configDir,
      profileDir,
      platform: "darwin",
      fetcher: async () => ({
        ok: true,
        json: async () => [
          {
            type: "page",
            url: "https://flow.google.com/project/nudge-ok",
            webSocketDebuggerUrl: "ws://127.0.0.1:44124/devtools/page/nudge",
          },
        ],
      }),
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Input.insertText") {
            insertedTexts.push(params.text);
            locateCallsInTurn = 0;
            return {};
          }
          if (method === "Page.captureScreenshot") {
            return { data: TINY_PNG_BASE64 };
          }
          if (method.startsWith("Input.")) return {};
          const expr = params?.expression || "";
          if (expr.includes("data-agpa-flow-ref")) {
            return {
              result: {
                value: {
                  url: "https://flow.google.com/project/nudge-ok",
                  state: "ready",
                  elements: [],
                  images: [],
                },
              },
            };
          }
          if (expr.includes("needs_human_check")) {
            return {
              result: {
                value: {
                  state: "ready",
                  url: "https://flow.google.com/project/nudge-ok",
                },
              },
            };
          }
          if (expr.includes("already-empty")) {
            return {
              result: {
                value: { ok: true, cleared: true, remaining: 0 },
              },
            };
          }
          if (expr.includes("naturalWidth >= 128")) {
            return { result: { value: [] } };
          }
          if (expr.includes("imgCount: findGeneratedImages().length")) {
            return {
              result: {
                value: {
                  feedbackCount: 0,
                  hasBusy: false,
                  hasProgress: false,
                  imgCount: 0,
                },
              },
            };
          }
          if (expr.includes("scrollIntoView") && expr.includes("r.left")) {
            return {
              result: {
                value: { found: true, tag: "DIV", x: 960, y: 700 },
              },
            };
          }
          if (expr.includes("bodyTextLen")) {
            locateCallsInTurn++;
            return {
              result: {
                value: {
                  found: true,
                  method: "explicit-local",
                  label: "arrow_forward 开始生成",
                  composerTextLen: locateCallsInTurn === 1 ? 42 : 0,
                  hasBusy: false,
                  bodyTextLen: 100,
                  x: 1120,
                  y: 780,
                },
              },
            };
          }
          if (expr.includes("candidateUrlsForImg")) {
            extractCalls++;
            if (insertedTexts.length === 1) {
              // First turn: Flow assistant replied text-only (thumb_up + thumb_down appeared) without generating
              return {
                result: {
                  value: {
                    found: false,
                    alertText: "",
                    imgCount: 0,
                    composerTextLen: 0,
                    hasBusy: false,
                    hasProgress: false,
                    feedbackCount: 2,
                  },
                },
              };
            }
            // After auto-nudge: generated image appears!
            return {
              result: {
                value: {
                  found: true,
                  images: [
                    {
                      mimeType: "image/png",
                      base64: TINY_PNG_BASE64,
                      width: 2336,
                      height: 1752,
                    },
                  ],
                  alertText: "",
                  imgCount: 2,
                },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    const res = await driver.generateImage({
      prompt: "桌面宠物微距实拍照片",
      aspectRatio: "4:3",
      timeoutMs: 30000,
    });
    assert.equal(res.ok, true);
    assert.equal(res.images.length, 1);
    assert.equal(res.images[0].width, 2336);
    assert.equal(insertedTexts.length, 2);
    assert.match(insertedTexts[0], /无需文字确认.*比例4:3/);
    assert.match(insertedTexts[1], /立即调用生图工具直接生成1张图片/);
    assert.ok(extractCalls >= 3);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("standalone Flow driver fast-fails with assistantRepliedWithoutGenerating if nudge also yields text-only reply", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-fastfail2-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(
    path.join(profileDir, "DevToolsActivePort"),
    "44125\n/devtools/browser/test\n",
  );
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({
      active: true,
      flowWindowSupported: true,
      updatedAt: Date.now(),
    }),
  );

  const insertedTexts = [];
  let locateCallsInTurn = 0;

  try {
    const driver = createStandaloneFlowDriver({
      configDir,
      profileDir,
      platform: "darwin",
      fetcher: async () => ({
        ok: true,
        json: async () => [
          {
            type: "page",
            url: "https://flow.google.com/project/text-only",
            webSocketDebuggerUrl: "ws://127.0.0.1:44125/devtools/page/txtonly",
          },
        ],
      }),
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Input.insertText") {
            insertedTexts.push(params.text);
            locateCallsInTurn = 0;
            return {};
          }
          if (method === "Page.captureScreenshot") {
            return { data: TINY_PNG_BASE64 };
          }
          if (method.startsWith("Input.")) return {};
          const expr = params?.expression || "";
          if (expr.includes("data-agpa-flow-ref")) {
            return {
              result: {
                value: {
                  url: "https://flow.google.com/project/text-only",
                  state: "ready",
                  elements: [],
                  images: [],
                },
              },
            };
          }
          if (expr.includes("needs_human_check")) {
            return {
              result: {
                value: {
                  state: "ready",
                  url: "https://flow.google.com/project/text-only",
                },
              },
            };
          }
          if (expr.includes("already-empty")) {
            return {
              result: { value: { ok: true, cleared: true, remaining: 0 } },
            };
          }
          if (expr.includes("naturalWidth >= 128")) {
            return { result: { value: [] } };
          }
          if (expr.includes("imgCount: findGeneratedImages().length")) {
            return {
              result: {
                value: {
                  feedbackCount: 0,
                  hasBusy: false,
                  hasProgress: false,
                  imgCount: 0,
                },
              },
            };
          }
          if (expr.includes("scrollIntoView") && expr.includes("r.left")) {
            return {
              result: { value: { found: true, tag: "DIV", x: 960, y: 700 } },
            };
          }
          if (expr.includes("bodyTextLen")) {
            locateCallsInTurn++;
            return {
              result: {
                value: {
                  found: true,
                  method: "explicit-local",
                  label: "arrow_forward 开始生成",
                  composerTextLen: locateCallsInTurn === 1 ? 30 : 0,
                  hasBusy: false,
                  bodyTextLen: 100,
                  x: 1120,
                  y: 780,
                },
              },
            };
          }
          if (expr.includes("candidateUrlsForImg")) {
            return {
              result: {
                value: {
                  found: false,
                  alertText: "",
                  imgCount: 0,
                  composerTextLen: 0,
                  hasBusy: false,
                  hasProgress: false,
                  feedbackCount: insertedTexts.length * 2,
                },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    const t0 = Date.now();
    const res = await driver.generateImage({
      prompt: "Original desk pet photo",
      timeoutMs: 60000,
    });
    const elapsed = Date.now() - t0;

    assert.equal(res.ok, false);
    assert.equal(res.code, "assistantRepliedWithoutGenerating");
    assert.equal(res.canSelfDrive, true);
    assert.equal(res.nudged, true);
    assert.equal(insertedTexts.length, 2);
    assert.ok(elapsed < 15000, `Expected fast fail (<15s), took ${elapsed}ms`);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("flow-dom formatFlowPrompt respects passthrough mode and supports video/music guidance", () => {
  const flowDom = require("../common/flow-dom.cjs");
  assert.equal(
    flowDom.formatFlowPrompt({
      prompt: "一段赛博朋克雨夜霓虹街景",
      mediaType: "video",
      promptMode: "passthrough",
      aspectRatio: "16:9",
    }),
    "一段赛博朋克雨夜霓虹街景",
  );
  const videoRewrite = flowDom.formatFlowPrompt({
    prompt: "海浪拍打礁石的延时镜头",
    mediaType: "video",
    promptMode: "rewrite",
    aspectRatio: "16:9",
    duration: "5s",
  });
  assert.match(videoRewrite, /视频生成工具/);
  assert.match(videoRewrite, /比例16:9/);
  assert.match(videoRewrite, /时长5s/);

  const musicRewrite = flowDom.formatFlowPrompt({
    prompt: "Upbeat synthwave track for product launch",
    mediaType: "music",
    promptMode: "rewrite",
    duration: "30s",
  });
  assert.match(musicRewrite, /Generate music directly/);
  assert.match(musicRewrite, /duration 30s/);
});

test("flow-image manager supports flow_generate_video, flow_generate_music, extract_media, and media extension checks", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-av-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const sampleBytes = Buffer.from("fake-media-payload").toString("base64");
  const seen = [];

  try {
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (action, args) => {
        seen.push({ action, args });
        if (action === "generateVideo") {
          return {
            ok: true,
            mediaType: "video",
            media: [
              { mimeType: "video/mp4", base64: sampleBytes, width: 1280, height: 720, duration: 5 },
            ],
          };
        }
        if (action === "generateMusic") {
          return {
            ok: true,
            mediaType: "music",
            media: [{ mimeType: "audio/mpeg", base64: sampleBytes, duration: 30 }],
          };
        }
        if (action === "act" && args.action === "extract_media") {
          return {
            ok: true,
            action: "extract_media",
            mediaType: args.mediaType,
            media: [{ mimeType: "audio/wav", base64: sampleBytes, duration: 15 }],
          };
        }
        return { ok: false };
      },
    });
    await mgr.setEnabled(true);

    const videoOut = path.join(root, "clip.mp4");
    const vidRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_video",
      arguments: {
        prompt: "Ocean waves at sunset",
        prompt_mode: "passthrough",
        aspect_ratio: "16:9",
        duration: "5s",
        output_path: videoOut,
      },
    });
    assert.equal(vidRes.isError, undefined);
    const vidData = JSON.parse(vidRes.content[0].text);
    assert.equal(vidData.savedPath, videoOut);
    assert.equal(vidData.mediaType, "video");
    assert.equal(vidData.promptMode, "passthrough");
    assert.equal(seen[0].action, "generateVideo");
    assert.equal(seen[0].args.promptMode, "passthrough");
    assert.equal(fs.existsSync(videoOut), true);

    const musicOut = path.join(root, "track.mp3");
    const musRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: {
        prompt: "Lo-fi piano loop",
        prompt_mode: "rewrite",
        duration: "30s",
        output_path: musicOut,
      },
    });
    assert.equal(musRes.isError, undefined);
    const musData = JSON.parse(musRes.content[0].text);
    assert.equal(musData.savedPath, musicOut);
    assert.equal(musData.mediaType, "music");
    assert.equal(seen[1].action, "generateMusic");
    assert.equal(fs.existsSync(musicOut), true);

    const extractedOut = path.join(root, "extracted.wav");
    const extRes = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: {
        action: "extract_media",
        media_type: "music",
        output_path: extractedOut,
      },
    });
    assert.equal(extRes.isError, undefined);
    assert.equal(fs.existsSync(extractedOut), true);

    assert.throws(
      () => sanitizeOutputPath(path.join(root, "bad.png"), root, "video/mp4", "darwin", "video"),
      /valid video extension/,
    );
    assert.throws(
      () => sanitizeOutputPath(path.join(root, "bad.mp4"), root, "audio/mpeg", "darwin", "music"),
      /valid music extension/,
    );

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("standalone Flow driver reports isolated_embedded_session sign-in reason while staying hidden in background by default", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-signin-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "9222\n/devtools/browser/1\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );
  try {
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
              url: "https://accounts.google.com/v3/signin/identifier",
              webSocketDebuggerUrl: "ws://127.0.0.1:9222/devtools/page/AUTH1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call() {
          return { result: { value: null } };
        },
        close() {},
      }),
    });
    const res = await driver.generateVideo({
      prompt: "Sunset timelapse",
      timeoutMs: 15000,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, "needs_sign_in");
    assert.equal(res.needsUserAction, true);
    assert.equal(res.reason, "isolated_embedded_session");
    assert.match(res.message, /does not share login state with your external browser/i);
    const reqCmd = JSON.parse(
      await fsp.readFile(path.join(configDir, "flow-image", "window-request.json"), "utf8"),
    );
    assert.notEqual(reqCmd.action, "show");
    assert.equal(reqCmd.busy, false);

    // Explicit showWindow: true still allows surfacing the window when requested
    await driver.generateVideo({
      prompt: "Sunset timelapse",
      timeoutMs: 15000,
      showWindow: true,
    });
    const reqCmdVisible = JSON.parse(
      await fsp.readFile(path.join(configDir, "flow-image", "window-request.json"), "utf8"),
    );
    assert.equal(reqCmdVisible.action, "show");
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("flow-image live banner exposes standalone window button and mediaType labels", async () => {
  const src = await fsp.readFile(path.join(__dirname, "../common/flow-image.js"), "utf8");
  assert.match(src, /data-agpa-flow-live-open/);
  assert.match(src, /Open in standalone window/);
  assert.match(src, /Generating video via Google Flow…/);
  assert.match(src, /Generating music via Google Flow…/);
  assert.match(src, /__agpaFlowAction/);
});

test("flow-image manager supports independent image/video/audio feature toggles and persists them", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-toggles-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const mcpFile = path.join(home, ".gemini", "config", "mcp_config.json");

  try {
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async () => ({ ok: true, images: [], media: [] }),
    });
    await mgr.setEnabled(true);
    let st = await mgr.status();
    assert.deepEqual(st.features, { image: true, video: true, audio: true });

    // Disable video and audio while keeping image enabled
    await mgr.setFeatureEnabled("video", false);
    st = await mgr.setFeatureEnabled("audio", false);
    assert.deepEqual(st.features, { image: true, video: false, audio: false });

    const mcpData = JSON.parse(await fsp.readFile(mcpFile, "utf8"));
    assert.equal(mcpData.mcpServers[SERVER].enabledTools.includes("flow_generate_image"), true);
    assert.equal(mcpData.mcpServers[SERVER].enabledTools.includes("flow_generate_video"), false);
    assert.equal(mcpData.mcpServers[SERVER].enabledTools.includes("flow_generate_music"), false);

    const listed = await mgr.handleRpc("tools/list");
    const toolNames = listed.tools.map((t) => t.name);
    assert.equal(toolNames.includes("flow_generate_image"), true);
    assert.equal(toolNames.includes("flow_generate_video"), false);
    assert.equal(toolNames.includes("flow_generate_music"), false);

    const blockedVideo = await mgr.handleRpc("tools/call", {
      name: "flow_generate_video",
      arguments: { prompt: "test video" },
    });
    assert.equal(blockedVideo.isError, true);
    assert.match(blockedVideo.content[0].text, /video generation is currently disabled/i);

    const blockedMusic = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: { prompt: "test music" },
    });
    assert.equal(blockedMusic.isError, true);
    assert.match(blockedMusic.content[0].text, /audio generation is currently disabled/i);

    const skillText = await fsp.readFile(mgr.paths.skillFile, "utf8");
    assert.match(skillText, /Disabled.*flow_generate_video/i);
    assert.match(skillText, /flow_generate_music/i);

    await mgr.close();

    // Restart preserves feature toggles
    const mgr2 = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
    });
    const restored = await mgr2.status();
    assert.deepEqual(restored.features, { image: true, video: false, audio: false });
    await mgr2.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("settings navigation places Google Flow directly below Computer use", async () => {
  const navSrc = await fsp.readFile(
    path.join(__dirname, "../common/settings-navigation.js"),
    "utf8",
  );
  const compIdx = navSrc.indexOf("['computer','Computer use','computer']");
  const flowIdx = navSrc.indexOf("['flow','Google Flow','flow']");
  const petIdx = navSrc.indexOf("['pet','Desktop pet','pet']");
  assert.ok(compIdx > 0 && flowIdx > compIdx && petIdx > flowIdx);
});

test("standalone Flow driver aborts immediately on cancel and closes the native window session", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-cancel-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "9222\n/devtools/browser/1\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );
  try {
    const controller = new AbortController();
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
              url: "https://flow.google.com/project/cancel-test",
              webSocketDebuggerUrl: "ws://127.0.0.1:9222/devtools/page/CANCEL1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call(_method, params) {
          const expr = params?.expression || "";
          if (expr.includes("needs_human_check")) {
            return { result: { value: { state: "loading", readyState: "interactive", url: "https://flow.google.com/project/cancel-test" } } };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    const t0 = Date.now();
    setTimeout(() => controller.abort("conversation_ended"), 120);
    const res = await driver.generateImage({
      prompt: "Long running generation",
      timeoutMs: 60000,
      signal: controller.signal,
    });
    const elapsed = Date.now() - t0;

    assert.equal(res.ok, false);
    assert.equal(res.code, "cancelled");
    assert.ok(elapsed < 3000, `Expected immediate cancellation (<3s), took ${elapsed}ms`);

    const reqFile = path.join(configDir, "flow-image", "window-request.json");
    const lastCmd = JSON.parse(await fsp.readFile(reqFile, "utf8"));
    // Guardrail: single-task cancellation clears busy & keeps shared hidden slot alive (never closes it)
    assert.equal(lastCmd.action, "setBusy");
    assert.equal(lastCmd.busy, false);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("native controllers hide Flow window instead of destroying it during active jobs, and MCP bridge handles cancellation", async () => {
  const macSrc = await fsp.readFile(
    path.join(__dirname, "../macos/native-controller.cjs"),
    "utf8",
  );
  const winSrc = await fsp.readFile(
    path.join(__dirname, "../windows/native-controller.cjs"),
    "utf8",
  );
  const mcpSrc = await fsp.readFile(
    path.join(__dirname, "../common/flow-image-mcp.cjs"),
    "utf8",
  );
  assert.match(macSrc, /flowWin\.on\("close"/);
  assert.match(macSrc, /e\.preventDefault\(\)/);
  assert.match(macSrc, /flowJobActive/);
  assert.match(macSrc, /forceCloseFlowWindow/);
  assert.match(macSrc, /ensureFlowWindow\(data\.url, data\.show === true\)/);

  assert.match(winSrc, /flowWin\.on\('close'/);
  assert.match(winSrc, /e\.preventDefault\(\)/);
  assert.match(winSrc, /flowJobActive/);
  assert.match(winSrc, /forceCloseFlowWindow/);
  assert.match(winSrc, /ensureFlowWindow\(data\.url,data\.show===true\)/);

  assert.match(mcpSrc, /notifications\/cancelled/);
  assert.match(mcpSrc, /notifyCancel/);
});

test("flow_generate_image saves all returned images with indexed filenames, validates count, and writes sanitized events.jsonl", async () => {
  const { appendFlowEvent, deriveIndexedOutputPath } = require("../common/flow-image.cjs");
  assert.equal(
    deriveIndexedOutputPath("/tmp/logo.png", 0, "darwin"),
    "/tmp/logo.png",
  );
  assert.equal(
    deriveIndexedOutputPath("/tmp/logo.png", 1, "darwin"),
    "/tmp/logo-2.png",
  );
  assert.equal(
    deriveIndexedOutputPath("C:\\out\\logo.png", 2, "win32"),
    "C:\\out\\logo-3.png",
  );

  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-multi-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const outPath = path.join(root, "antigravity-logo.png");
  let capturedRendererArgs = null;

  try {
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (_action, payload) => {
        capturedRendererArgs = payload;
        return {
          ok: true,
          mediaType: "image",
          images: [
            {
              base64: TINY_PNG_BASE64,
              mimeType: "image/png",
              width: 2048,
              height: 2048,
            },
            {
              base64: TINY_PNG_BASE64,
              mimeType: "image/png",
              width: 2048,
              height: 2048,
            },
          ],
        };
      },
    });
    await mgr.setEnabled(true);

    // Invalid count rejected
    const badCount = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: { prompt: "logo", count: 5 },
    });
    assert.equal(badCount.isError, true);
    assert.match(badCount.content[0].text, /between 1 and 4/);

    // Default count=1 requested, Flow returns 2 images -> both saved, backwards-compatible savedPath + savedPaths
    const res = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: {
        prompt: "3D Antigravity logo",
        output_path: outPath,
      },
    });
    assert.equal(res.isError, undefined);
    assert.equal(capturedRendererArgs.count, 1);
    assert.equal(capturedRendererArgs.showWindow, false);

    const parsed = JSON.parse(res.content[0].text);
    const secondPath = path.join(root, "antigravity-logo-2.png");
    assert.equal(parsed.savedPath, outPath);
    assert.deepEqual(parsed.savedPaths, [outPath, secondPath]);
    assert.equal(parsed.requestedCount, 1);
    assert.equal(parsed.generatedCount, 2);
    assert.equal(parsed.images.length, 2);
    assert.equal((await fsp.stat(outPath)).size > 0, true);
    assert.equal((await fsp.stat(secondPath)).size > 0, true);

    // Structured log exists and strips sensitive keys
    await appendFlowEvent(configDir, "flow.test_sanitize", {
      token: "secret-token",
      cookie: "SID=123",
      imageBase64: "AAAA",
      safeField: "ok",
    });
    const rawLog = await fsp.readFile(
      path.join(configDir, "flow-image", "events.jsonl"),
      "utf8",
    );
    const entries = rawLog
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line));
    assert.ok(entries.some((e) => e.event === "flow.job_start" && e.requestedCount === 1));
    assert.ok(entries.some((e) => e.event === "flow.job_complete" && e.extractedCount === 2));
    const sanitized = entries.find((e) => e.event === "flow.test_sanitize");
    assert.equal(sanitized.safeField, "ok");
    assert.equal("token" in sanitized, false);
    assert.equal("cookie" in sanitized, false);
    assert.equal("imageBase64" in sanitized, false);

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("buildExtractImagesExpression filters sidebar thumbnails, deduplicates /asb/<id> URLs, and defers while busy", async () => {
  const vm = require("node:vm");
  const { buildExtractImagesExpression } = require("../common/flow-dom.cjs");

  function makeImg({ src, alt = "", width = 512, height = 512, rectW = 320, rectH = 320, inSidebar = false, inMain = true }) {
    return {
      tagName: "IMG",
      src,
      currentSrc: src,
      complete: true,
      naturalWidth: width,
      naturalHeight: height,
      getAttribute(k) {
        return k === "alt" ? alt : null;
      },
      getBoundingClientRect() {
        return { width: rectW, height: rectH, left: inSidebar ? 10 : 300, top: 100, right: 300 + rectW, bottom: 100 + rectH };
      },
      closest(sel) {
        if (sel.includes("nav") && inSidebar) return {};
        if (sel.includes("main") && inMain) return {};
        return null;
      },
    };
  }

  const sidebarDup = makeImg({
    src: "https://flow.google.com/asb/AEOJRHeBYMe?w=128",
    alt: "",
    rectW: 48,
    rectH: 48,
    inSidebar: true,
    inMain: false,
  });
  const mainImg1 = makeImg({
    src: "https://flow.google.com/asb/AEOJRHeCOnTS",
    alt: "显示用户图片的图块",
  });
  const mainImg2 = makeImg({
    src: "https://flow.google.com/asb/AEOJRHeBYMe",
    alt: "显示用户图片的图块",
  });
  const mainImg2Dup = makeImg({
    src: "https://flow.google.com/asb/AEOJRHeBYMe?size=preview",
    alt: "",
    rectW: 160,
    rectH: 160,
  });

  const busyEl = {
    tagName: "DIV",
    isConnected: true,
    childElementCount: 0,
    innerText: "",
    getAttribute(k) {
      return k === "role" ? "progressbar" : null;
    },
    getBoundingClientRect() {
      return { width: 40, height: 40 };
    },
  };

  function runExtract(deferIfBusy, hasBusyNode) {
    const imgs = [sidebarDup, mainImg1, mainImg2, mainImg2Dup];
    const sandbox = {
      location: { href: "https://flow.google.com/project/p1/chat/c1" },
      URL,
      getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
      document: {
        body: { innerText: "" },
        querySelectorAll(sel) {
          if (sel === "*") return [];
          if (sel === "img") return imgs;
          if (sel.includes("progressbar")) return hasBusyNode ? [busyEl] : [];
          return [];
        },
      },
      setTimeout,
      Promise,
    };
    const expr = buildExtractImagesExpression([], 4, {
      deferIfBusy,
      minExpectedCount: 1,
    });
    return vm.runInNewContext(expr, sandbox);
  }

  // While busy and deferIfBusy=true, reports deduplicated count (2, not 4) and defers extraction
  const deferredRes = await runExtract(true, true);
  assert.equal(deferredRes.found, false);
  assert.equal(deferredRes.deferred, true);
  assert.equal(deferredRes.hasBusy, true);
  assert.equal(deferredRes.uniqueFreshCount, 2);
});

test("REQ-040: sanitizeInputFilePaths enforces absolute path, allowed extensions, existence, and blocks sensitive paths", async () => {
  const { sanitizeInputFilePaths } = require("../common/flow-image.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-input-"));
  const imgFile = path.join(root, "ref.png");
  const audioFile = path.join(root, "bgm.mp3");
  const envFile = path.join(root, ".env");
  const txtFile = path.join(root, "notes.txt");
  await fsp.writeFile(imgFile, Buffer.from(TINY_PNG_BASE64, "base64"));
  await fsp.writeFile(audioFile, Buffer.from("ID3mock"));
  await fsp.writeFile(envFile, "SECRET=1");
  await fsp.writeFile(txtFile, "hello");

  try {
    const okImgs = await sanitizeInputFilePaths([imgFile], {
      platform: "darwin",
      allowedMediaTypes: ["image"],
      maxFiles: 4,
    });
    assert.equal(okImgs.length, 1);
    assert.equal(okImgs[0].mimeType, "image/png");
    assert.equal(okImgs[0].mediaType, "image");

    const okMixed = await sanitizeInputFilePaths([imgFile, audioFile], {
      platform: "darwin",
      allowedMediaTypes: ["image", "music"],
      maxFiles: 4,
    });
    assert.equal(okMixed.length, 2);
    assert.equal(okMixed[1].mimeType, "audio/mpeg");

    await assert.rejects(
      () => sanitizeInputFilePaths(["relative/ref.png"], { platform: "darwin" }),
      /absolute path/,
    );
    await assert.rejects(
      () => sanitizeInputFilePaths([envFile], { platform: "darwin", allowedMediaTypes: ["image", "video", "music"] }),
      /restricted or sensitive/,
    );
    await assert.rejects(
      () => sanitizeInputFilePaths([txtFile], { platform: "darwin", allowedMediaTypes: ["image"] }),
      /supported extension/,
    );
    await assert.rejects(
      () => sanitizeInputFilePaths([path.join(root, "missing.png")], { platform: "darwin" }),
      /does not exist/,
    );
    await assert.rejects(
      () => sanitizeInputFilePaths([imgFile, imgFile, imgFile, imgFile, imgFile], { platform: "darwin", maxFiles: 4 }),
      /At most 4/,
    );
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("REQ-040: formatFlowPrompt covers image-to-image, frames/ingredients/extend video, music options, and preserves passthrough", () => {
  const { formatFlowPrompt } = require("../common/flow-dom.cjs");

  const imgEdit = formatFlowPrompt({
    prompt: "把背景换成赛博朋克夜景",
    mediaType: "image",
    editMode: "edit",
    referenceImageCount: 1,
    aspectRatio: "16:9",
  });
  assert.match(imgEdit, /基于已上传的参考图进行图生图编辑与重绘/);
  assert.match(imgEdit, /仅生成1张图片/);

  const charRef = formatFlowPrompt({
    prompt: "Render the hero standing on a rooftop",
    mediaType: "image",
    editMode: "character_reference",
    referenceImageCount: 2,
  });
  assert.match(charRef, /strict character consistency/i);

  const framesVid = formatFlowPrompt({
    prompt: "镜头缓缓推进，角色微笑转身",
    mediaType: "video",
    videoMode: "frames_to_video",
    hasStartFrame: true,
    hasEndFrame: true,
    cameraMotion: "slow zoom in",
    withAudio: true,
    duration: "8s",
  });
  assert.match(framesVid, /使用已上传的首帧与尾帧图片生成平滑过渡视频/);
  assert.match(framesVid, /镜头运动：slow zoom in/);
  assert.match(framesVid, /同步生成匹配的环境音效或对白/);

  const ingrVid = formatFlowPrompt({
    prompt: "Product showcase on a wooden table",
    mediaType: "video",
    videoMode: "ingredients_to_video",
    referenceImageCount: 2,
    withAudio: false,
  });
  assert.match(ingrVid, /uploaded reference ingredients/i);
  assert.match(ingrVid, /silent with no audio/i);

  const musicPrompt = formatFlowPrompt({
    prompt: "轻快科技感发布会片头配乐",
    mediaType: "music",
    instrumental: true,
    style: "modern synth, 118 BPM",
    duration: "30s",
  });
  assert.match(musicPrompt, /纯音乐无人声/);
  assert.match(musicPrompt, /曲风与节奏：modern synth, 118 BPM/);

  const vocalMusic = formatFlowPrompt({
    prompt: "Upbeat pop chorus",
    mediaType: "music",
    instrumental: false,
    lyrics: "Fly higher into the sky",
  });
  assert.match(vocalMusic, /with vocals/i);
  assert.match(vocalMusic, /Lyrics:\nFly higher into the sky/);

  assert.equal(
    formatFlowPrompt({
      prompt: "Exact user text",
      mediaType: "video",
      promptMode: "passthrough",
      videoMode: "frames_to_video",
      hasStartFrame: true,
    }),
    "Exact user text",
  );
});

test("REQ-040: MCP presets validate and forward image-to-image, frames-to-video, music options, and flow_act upload/scroll/new_project", async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-req40-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const startImg = path.join(root, "start.png");
  const endImg = path.join(root, "end.png");
  const outVid = path.join(root, "out.mp4");
  await fsp.writeFile(startImg, Buffer.from(TINY_PNG_BASE64, "base64"));
  await fsp.writeFile(endImg, Buffer.from(TINY_PNG_BASE64, "base64"));

  const calls = [];
  try {
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (action, payload) => {
        calls.push({ action, payload });
        if (action === "generateVideo") {
          return {
            ok: true,
            mediaType: "video",
            media: [{ base64: Buffer.from("mp4bytes").toString("base64"), mimeType: "video/mp4", duration: 5 }],
          };
        }
        return { ok: true, action: payload?.action || action };
      },
    });
    await mgr.setEnabled(true);

    // Frames-to-video auto-infers videoMode='frames_to_video' and validates both frames
    const vidRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_video",
      arguments: {
        prompt: "Smooth camera push between frames",
        start_frame_path: startImg,
        end_frame_path: endImg,
        camera_motion: "dolly in",
        with_audio: true,
        output_path: outVid,
      },
    });
    assert.equal(vidRes.isError, undefined);
    assert.equal(calls[0].action, "generateVideo");
    assert.equal(calls[0].payload.videoMode, "frames_to_video");
    assert.equal(calls[0].payload.startFrameFile.path, startImg);
    assert.equal(calls[0].payload.endFrameFile.path, endImg);
    assert.equal(calls[0].payload.cameraMotion, "dolly in");
    assert.equal(calls[0].payload.withAudio, true);

    // flow_act upload_files validates local paths and passes uploadFiles + uploadSlot
    const upRes = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: {
        action: "upload_files",
        file_paths: [startImg],
        upload_slot: "ingredients",
      },
    });
    assert.equal(upRes.isError, undefined);
    assert.equal(calls[1].payload.action, "upload_files");
    assert.equal(calls[1].payload.uploadSlot, "ingredients");
    assert.deepEqual(calls[1].payload.filePaths, [startImg]);

    // flow_act scroll + new_project
    const scrollRes = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: { action: "scroll", scroll_direction: "down", scroll_amount: 600 },
    });
    assert.equal(scrollRes.isError, undefined);
    assert.equal(calls[2].payload.scrollDirection, "down");
    assert.equal(calls[2].payload.scrollAmount, 600);

    const newProjRes = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: { action: "new_project" },
    });
    assert.equal(newProjRes.isError, undefined);
    assert.equal(calls[3].payload.action, "new_project");

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("REQ-040: standalone Flow CDP driver silently intercepts file chooser and injects files via DOM.setFileInputFiles", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-upload-cdp-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  const refImg = path.join(root, "character.png");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(refImg, Buffer.from(TINY_PNG_BASE64, "base64"));
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44199\n/devtools/browser/up\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  const cdpCalls = [];
  let attachCount = 0;

  try {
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
              url: "https://flow.google.com/project/upload-test",
              webSocketDebuggerUrl: "ws://127.0.0.1:44199/devtools/page/UP1",
            },
          ];
        },
      }),
      connectCdp: async (_ws, opts = {}) => ({
        async call(method, params) {
          cdpCalls.push({ method, params });
          if (method === "Input.dispatchMouseEvent" && params.type === "mouseReleased") {
            // Simulate Chromium firing Page.fileChooserOpened silently when '+' is clicked
            setTimeout(() => {
              opts.onEvent?.({
                method: "Page.fileChooserOpened",
                params: { backendNodeId: 7788, mode: "selectSingle" },
              });
            }, 20);
            return {};
          }
          if (method === "DOM.setFileInputFiles") {
            attachCount = params.files.length;
            return {};
          }
          if (method === "Runtime.evaluate") {
            const expr = params.expression || "";
            if (expr.includes("data-agpa-flow-file-input") && expr.includes("slotRegex")) {
              return {
                result: {
                  value: {
                    hasFileInput: false,
                    fileInputCount: 0,
                    trigger: { x: 120, y: 640, label: "Add image" },
                  },
                },
              };
            }
            if (expr.includes("removeBtns")) {
              return {
                result: {
                  value: { count: attachCount, thumbs: attachCount, removeBtns: attachCount, hasBusy: false },
                },
              };
            }
            if (expr.includes("activeModes") && expr.includes("credits")) {
              return {
                result: {
                  value: {
                    url: "https://flow.google.com/project/upload-test",
                    state: "ready",
                    credits: "120 credits",
                    activeModes: ["Images"],
                    fileInputs: [],
                    attachmentCount: attachCount,
                    elements: [],
                    images: [],
                    media: [],
                  },
                },
              };
            }
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    const res = await driver.act({
      action: "upload_files",
      filePaths: [refImg],
      uploadSlot: "reference",
    });

    assert.equal(res.ok, true);
    assert.equal(res.method, "cdp_file_chooser");
    assert.equal(res.fileCount, 1);
    assert.equal(res.attachmentCount, 1);
    assert.ok(
      cdpCalls.some(
        (c) =>
          c.method === "Page.setInterceptFileChooserDialog" &&
          c.params?.enabled === true,
      ),
      "must enable silent file chooser interception",
    );
    assert.ok(
      cdpCalls.some(
        (c) =>
          c.method === "DOM.setFileInputFiles" &&
          c.params?.backendNodeId === 7788 &&
          c.params?.files?.[0] === refImg,
      ),
      "must inject local file path via DOM.setFileInputFiles",
    );
    assert.ok(
      cdpCalls.some(
        (c) =>
          c.method === "Page.setInterceptFileChooserDialog" &&
          c.params?.enabled === false,
      ),
      "must restore file chooser interception in finally",
    );

    const rawLog = await fsp.readFile(
      path.join(configDir, "flow-image", "events.jsonl"),
      "utf8",
    );
    assert.match(rawLog, /"event":"flow\.files_uploaded"/);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("video pipeline: detects credit approval card immediately without waiting for timeout and exposes approve/reject refs", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-approval-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44210\n/devtools/browser/ap\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  let locateCalls = 0;
  try {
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
              url: "https://flow.google.com/project/approval-test",
              webSocketDebuggerUrl: "ws://127.0.0.1:44210/devtools/page/AP1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Page.captureScreenshot") return { data: TINY_PNG_BASE64 };
          if (method !== "Runtime.evaluate") return {};
          const expr = params.expression || "";
          if (expr.includes("tryDetailViewUpgrade")) {
            return {
              result: {
                value: {
                  found: true,
                  images: [{ base64: TINY_PNG_BASE64, mimeType: "image/png", width: 1024, height: 1024 }],
                },
              },
            };
          }
          if (expr.includes("needsHostDownload") && expr.includes("detectCreditApproval")) {
            return {
              result: {
                value: {
                  found: false,
                  creditApproval: {
                    needed: true,
                    prompt: "要消耗 12 个点数，生成 1 个视频吗？",
                  },
                  hasBusy: true,
                },
              },
            };
          }
          if (expr.includes("activeModes") && expr.includes("creditApproval")) {
            return {
              result: {
                value: {
                  url: "https://flow.google.com/project/approval-test",
                  state: "ready",
                  credits: "120 credits",
                  creditApproval: {
                    needed: true,
                    approvalPrompt: "要消耗 12 个点数，生成 1 个视频吗？",
                    approveRef: "e27",
                    approveAlwaysRef: "e28",
                    rejectRef: "e29",
                  },
                  elements: [],
                  images: [],
                  media: [],
                },
              },
            };
          }
          if (expr.includes("needs_human_check") && !expr.includes("activeModes")) {
            return { result: { value: { state: "ready", url: "https://flow.google.com/project/approval-test" } } };
          }
          if (expr.includes("isBenignTour")) {
            return { result: { value: { dismissed: [] } } };
          }
          if (expr.includes("findVideoThumbnailCards") && expr.includes("vthumb:")) {
            return { result: { value: [] } };
          }
          if (expr.includes("feedbackCount") && expr.includes("videoCount")) {
            return { result: { value: { feedbackCount: 0, hasBusy: false, hasProgress: false, imgCount: 0, videoCount: 0, audioCount: 0 } } };
          }
          if (expr.includes("scrollIntoView") && expr.includes("findPromptInputs")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 500, y: 600 } } };
          }
          if (expr.includes("already-empty")) {
            return { result: { value: { ok: true, cleared: true, remaining: 0 } } };
          }
          if (expr.includes("composerTextLen") && expr.includes("findSubmitButtonForInput")) {
            locateCalls++;
            return {
              result: {
                value:
                  locateCalls === 1
                    ? { found: true, method: "explicit-local", label: "开始生成", composerTextLen: 40, hasBusy: false, x: 900, y: 600 }
                    : { found: true, method: "explicit-local", label: "开始生成", composerTextLen: 0, hasBusy: true, x: 900, y: 600 },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    const t0 = Date.now();
    const res = await driver.generateVideo({
      prompt: "A golden retriever running on the beach",
      timeoutMs: 60000,
    });
    const elapsed = Date.now() - t0;

    assert.equal(res.ok, false);
    assert.equal(res.code, "needs_credit_approval");
    assert.equal(res.needsUserAction, true);
    assert.equal(res.canSelfDrive, true);
    assert.equal(res.approvalPrompt, "要消耗 12 个点数，生成 1 个视频吗？");
    assert.equal(res.approveRef, "e27");
    assert.equal(res.approveAlwaysRef, "e28");
    assert.equal(res.rejectRef, "e29");
    assert.ok(elapsed < 10000, `Expected immediate approval return (<10s), took ${elapsed}ms`);

    const rawLog = await fsp.readFile(path.join(configDir, "flow-image", "events.jsonl"), "utf8");
    assert.match(rawLog, /"event":"flow\.credit_approval_required"/);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("video pipeline: expands video thumbnail card when <video> is not mounted and returns needsHostDownload on CORS fetch error", async () => {
  const vm = require("node:vm");
  const {
    buildExtractMediaExpression,
    buildInteractiveSnapshotExpression,
  } = require("../common/flow-dom.cjs");

  let videoMounted = false;
  let cardClicked = false;
  const thumbImg = {
    tagName: "IMG",
    isConnected: true,
    src: "https://flow.google.com/asb/THUMB_NEW",
    currentSrc: "https://flow.google.com/asb/THUMB_NEW",
    complete: true,
    naturalWidth: 640,
    naturalHeight: 360,
    getAttribute(k) {
      return k === "alt" ? "生成的视频缩略图" : null;
    },
    getBoundingClientRect() {
      return { width: 320, height: 180, left: 200, top: 200 };
    },
    closest(sel) {
      if (sel.includes("button")) return thumbCard;
      return null;
    },
    click() {},
  };
  const thumbCard = {
    tagName: "BUTTON",
    isConnected: true,
    scrollIntoView() {},
    click() {
      cardClicked = true;
      videoMounted = true;
    },
  };
  const videoEl = {
    tagName: "VIDEO",
    isConnected: true,
    src: "https://flow.google.com/asb/VIDEO_STREAM_1",
    currentSrc: "https://flow.google.com/asb/VIDEO_STREAM_1",
    readyState: 4,
    videoWidth: 1280,
    videoHeight: 720,
    duration: 4,
    getAttribute(k) {
      return k === "src" ? "https://flow.google.com/asb/VIDEO_STREAM_1" : null;
    },
  };

  const sandbox = {
    location: { href: "https://flow.google.com/project/vid1" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
    document: {
      body: { innerText: "摘要 · 2 张图片 · 0 cr" },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel === "video") return videoMounted ? [videoEl] : [];
        if (sel === "img") return [thumbImg];
        return [];
      },
    },
    setTimeout,
    Promise,
  };

  const extracted = await vm.runInNewContext(
    buildExtractMediaExpression("video", [], {}),
    sandbox,
  );
  assert.equal(cardClicked, true);
  assert.equal(extracted.found, true);
  assert.equal(extracted.needsHostDownload, true);
  assert.equal(extracted.downloadUrl, "https://flow.google.com/asb/VIDEO_STREAM_1");
  assert.equal(extracted.width, 1280);
  assert.equal(extracted.height, 720);
  assert.equal(extracted.duration, 4);
  assert.match(extracted.fetchError, /Failed to fetch/);

  // Verify credits snapshot ignores conversation summary "0 cr" and reads header balance
  const headerCreditBtn = {
    tagName: "BUTTON",
    isConnected: true,
    innerText: "240 credits",
    className: "header-credits",
    attrs: {},
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    getBoundingClientRect() {
      return { left: 900, top: 20, width: 90, height: 32 };
    },
  };
  const snapSandbox = {
    window: { innerWidth: 1200, height: 800, innerHeight: 800 },
    location: { href: "https://flow.google.com/project/vid1" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      title: "Flow",
      body: { innerText: "摘要 · 2 张图片 · 0 cr\n240 credits" },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes("header") || sel.includes("button")) return [headerCreditBtn];
        return [];
      },
    },
  };
  const snap = vm.runInNewContext(buildInteractiveSnapshotExpression(), snapSandbox);
  assert.equal(snap.credits, "240 credits");

  // Verify real detectCreditApproval() matches Chinese "close 拒绝" on [role="radio"] and ignores disabled historical cards
  const makeRadio = (text, { disabled = false, parent = null } = {}) => ({
    tagName: "DIV",
    isConnected: true,
    innerText: text,
    disabled: false,
    parentElement: parent,
    attrs: { role: "radio", ...(disabled ? { "aria-disabled": "true" } : {}) },
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    closest() {
      return null;
    },
    getBoundingClientRect() {
      return { left: 300, top: 400, width: 120, height: 36 };
    },
  });
  const staleCard = {
    innerText: "要消耗 8 个点数，生成 1 个视频吗？",
    parentElement: null,
  };
  const staleApprove = makeRadio("check 批准", { disabled: true, parent: staleCard });
  const staleReject = makeRadio("close 拒绝", { disabled: true, parent: staleCard });

  const activeCard = {
    innerText: "要消耗 12 个点数，生成 1 个视频吗？",
    parentElement: null,
  };
  const activeApprove = makeRadio("check 批准", { parent: activeCard });
  const activeApproveAlways = makeRadio("check 在项目中一律批准", { parent: activeCard });
  const activeReject = makeRadio("close 拒绝", { parent: activeCard });

  // Case 1: Only stale disabled approval card exists -> must NOT trigger
  const staleSnap = vm.runInNewContext(buildInteractiveSnapshotExpression(), {
    window: { innerWidth: 1200, innerHeight: 800 },
    location: { href: "https://flow.google.com/project/p1/chat/c1" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      title: "Flow",
      body: { innerText: staleCard.innerText },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes('role="radio"')) return [staleApprove, staleReject];
        return [];
      },
    },
  });
  assert.equal(staleSnap.creditApproval, undefined);

  // Case 2: Active [role="radio"] Chinese approval card -> triggers and binds exact refs
  const activeSnap = vm.runInNewContext(buildInteractiveSnapshotExpression(), {
    window: { innerWidth: 1200, innerHeight: 800 },
    location: { href: "https://flow.google.com/project/p1/chat/c1" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      title: "Flow",
      body: { innerText: activeCard.innerText },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes('role="radio"')) {
          return [staleApprove, staleReject, activeApprove, activeApproveAlways, activeReject];
        }
        return [];
      },
    },
  });
  assert.equal(activeSnap.creditApproval?.needed, true);
  assert.match(activeSnap.creditApproval.approvalPrompt, /消耗 12 个点数/);
  assert.equal(activeSnap.creditApproval.approveRef, activeApprove.attrs["data-agpa-flow-ref"]);
  assert.equal(activeSnap.creditApproval.approveAlwaysRef, activeApproveAlways.attrs["data-agpa-flow-ref"]);
  assert.equal(activeSnap.creditApproval.rejectRef, activeReject.attrs["data-agpa-flow-ref"]);
});

test("video pipeline: host download follows cross-origin 302 redirect without leaking cookies and persists via zero-copy rename", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-hostdl-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  const outPath = path.join(root, "final-video.mp4");
  const fakeMp4 = Buffer.from("00000018ftypmp42FAKE_VIDEO_PAYLOAD");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44220\n/devtools/browser/dl\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  const fetchLog = [];
  try {
    const driver = createStandaloneFlowDriver({
      configDir,
      profileDir,
      platform: "darwin",
      fetcher: async (url, init = {}) => {
        if (url.includes("/json/list")) {
          return {
            ok: true,
            async json() {
              return [
                {
                  type: "page",
                  url: "https://flow.google.com/project/dl-test",
                  webSocketDebuggerUrl: "ws://127.0.0.1:44220/devtools/page/DL1",
                },
              ];
            },
          };
        }
        fetchLog.push({ url, headers: init.headers || {}, redirect: init.redirect });
        if (url === "https://flow.google.com/asb/VID_302") {
          return {
            ok: false,
            status: 302,
            headers: new Headers({
              location: "https://storage.googleapis.com/signed-media/out.mp4?token=signed",
            }),
          };
        }
        if (url === "https://storage.googleapis.com/signed-media/out.mp4?token=signed") {
          return {
            ok: true,
            status: 200,
            headers: new Headers({
              "content-type": "video/mp4",
              "content-length": String(fakeMp4.length),
            }),
            async arrayBuffer() {
              return fakeMp4.buffer.slice(fakeMp4.byteOffset, fakeMp4.byteOffset + fakeMp4.byteLength);
            },
          };
        }
        return { ok: false, status: 404, headers: new Headers() };
      },
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Network.getCookies") {
            return {
              cookies: [{ name: "SID", value: "session_secret_cookie" }],
            };
          }
          if (method === "Runtime.evaluate" && (params.expression || "").includes("needsHostDownload")) {
            return {
              result: {
                value: {
                  found: true,
                  needsHostDownload: true,
                  downloadUrl: "https://flow.google.com/asb/VID_302",
                  mimeType: "video/mp4",
                  width: 1280,
                  height: 720,
                  duration: 4,
                  fetchError: "Failed to fetch",
                  media: [],
                },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    // End-to-end through flow-image manager: flow_act extract_media -> host download -> persistMediaItem rename
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (_action, payload) => driver.act(payload),
    });
    await mgr.setEnabled(true);

    const res = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: {
        action: "extract_media",
        media_type: "video",
        output_path: outPath,
      },
    });
    assert.equal(res.isError, undefined);
    const parsed = JSON.parse(res.content[0].text);
    assert.equal(parsed.savedPath, outPath);
    assert.equal(parsed.mimeType, "video/mp4");
    assert.equal(parsed.width, 1280);
    assert.equal(parsed.height, 720);
    assert.equal(parsed.duration, 4);
    assert.equal(parsed.bytes, fakeMp4.length);
    assert.deepEqual(await fsp.readFile(outPath), fakeMp4);

    // Cookie sent on flow.google.com hop 1, stripped on cross-origin storage.googleapis.com hop 2
    assert.equal(fetchLog.length, 2);
    assert.equal(fetchLog[0].headers.Cookie, "SID=session_secret_cookie");
    assert.equal(fetchLog[1].headers.Cookie, undefined);

    // Verify cancellation reason propagation in abortResult
    const cancelCtrl = new AbortController();
    cancelCtrl.abort("conversation_ended");
    const cancelledRes = await driver.generateVideo({
      prompt: "test cancel reason",
      signal: cancelCtrl.signal,
    });
    assert.equal(cancelledRes.ok, false);
    assert.equal(cancelledRes.code, "cancelled");
    assert.equal(cancelledRes.reason, "conversation_ended");

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("music & video fixes: cleans approvalPrompt button text, auto-switches to Deep thinking, and exposes mode cards in flow_inspect", async () => {
  const vm = require("node:vm");
  const {
    buildInteractiveSnapshotExpression,
    buildPrepareComposerExpression,
  } = require("../common/flow-dom.cjs");

  // 1. detectCreditApproval strips trailing button text from approvalPrompt
  const makeRadio = (text, parent) => ({
    nodeType: 1,
    tagName: "DIV",
    isConnected: true,
    innerText: text,
    disabled: false,
    parentElement: parent,
    attrs: { role: "radio" },
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    closest() {
      return null;
    },
    getBoundingClientRect() {
      return { left: 200, top: 300, width: 140, height: 34 };
    },
  });
  const card = {
    nodeType: 1,
    tagName: "DIV",
    innerText: "要消耗 15 个点数，开始生成这 1 个视频吗？ check 批准 check 在项目中一律批准 close 拒绝",
    parentElement: null,
    childNodes: [],
    getAttribute() {
      return "";
    },
  };
  const rApprove = makeRadio("check 批准", card);
  const rAlways = makeRadio("check 在项目中一律批准", card);
  const rReject = makeRadio("close 拒绝", card);
  card.childNodes = [
    { nodeType: 3, nodeValue: "要消耗 15 个点数，开始生成这 1 个视频吗？" },
    rApprove,
    rAlways,
    rReject,
  ];
  const snapApproval = vm.runInNewContext(buildInteractiveSnapshotExpression(), {
    window: { innerWidth: 1200, innerHeight: 800 },
    location: { href: "https://flow.google.com/project/p/chat/c" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      title: "Flow",
      body: { innerText: card.innerText },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes('role="radio"')) return [rApprove, rAlways, rReject];
        return [];
      },
    },
  });
  assert.equal(
    snapApproval.creditApproval?.approvalPrompt,
    "要消耗 15 个点数，开始生成这 1 个视频吗？",
  );

  // 2. Music mode auto-switches Standard -> Deep thinking even when option is plain <div> without role
  let panelOpen = false;
  let currentMode = "标准";
  const settingsBtn = {
    tagName: "BUTTON",
    isConnected: true,
    get innerText() {
      return `${currentMode} settings_2`;
    },
    getAttribute(k) {
      if (k === "aria-label") return `Agent settings, ${currentMode === "深度思考" ? "Deep thinking" : "Standard"}`;
      return this.attrs?.[k] || "";
    },
    attrs: {},
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    getBoundingClientRect() {
      return { left: 720, top: 700, width: 110, height: 34 };
    },
    click() {
      panelOpen = !panelOpen;
    },
  };
  const stdCard = {
    tagName: "DIV",
    isConnected: true,
    innerText: "radio_button_checked 标准 快速回复与常见生成",
    attrs: {},
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    contains() {
      return false;
    },
    getBoundingClientRect() {
      return { left: 600, top: 520, width: 260, height: 64 };
    },
    click() {
      currentMode = "标准";
    },
  };
  const deepCard = {
    tagName: "DIV",
    isConnected: true,
    innerText: "radio_button_unchecked 深度思考 支持音乐生成与复杂创作",
    attrs: {},
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    contains() {
      return false;
    },
    getBoundingClientRect() {
      return { left: 600, top: 590, width: 260, height: 64 };
    },
    click() {
      currentMode = "深度思考";
      panelOpen = false;
    },
  };
  const promptInput = {
    tagName: "TEXTAREA",
    isConnected: true,
    value: "",
    attrs: { placeholder: "Describe your idea" },
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    scrollIntoView() {},
    focus() {},
    getBoundingClientRect() {
      return { left: 200, top: 680, width: 500, height: 48 };
    },
  };
  const makeModeSandbox = () => ({
    window: { innerWidth: 1200, innerHeight: 800 },
    location: { href: "https://flow.google.com/project/p/chat/c" },
    URL,
    KeyboardEvent: class KeyboardEvent {
      constructor(type, opts) {
        this.type = type;
        Object.assign(this, opts);
      }
    },
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      title: "Flow",
      body: { innerText: "" },
      dispatchEvent() {},
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes("textarea")) return [promptInput];
        if (sel.includes("div,li,label")) return panelOpen ? [stdCard, deepCard] : [];
        if (sel.includes("button")) return [settingsBtn];
        return [];
      },
    },
    setTimeout,
    Promise,
  });

  // When settings panel is open, flow_inspect includes plain <div> mode cards as clickable refs
  panelOpen = true;
  const inspectOpen = vm.runInNewContext(buildInteractiveSnapshotExpression(), makeModeSandbox());
  assert.ok(
    inspectOpen.elements.some((e) => /深度思考/.test(e.text || "")),
    "flow_inspect must expose Deep thinking mode card even without role=radio",
  );

  // Reset panel closed and Standard mode -> buildPrepareComposerExpression(music) auto-switches to Deep thinking
  panelOpen = false;
  currentMode = "标准";
  const prepRes = await vm.runInNewContext(
    buildPrepareComposerExpression({ mediaType: "music" }),
    makeModeSandbox(),
  );
  assert.equal(prepRes.found, true);
  assert.equal(currentMode, "深度思考");
  assert.equal(prepRes.agentModeSwitch?.switched, true);
  assert.equal(prepRes.agentModeSwitch?.confirmed, true);
});

test("music & video fixes: detects assistant reply without thumb_up/down via assistantTurnCount and handles refusal & musicRequiresVideoExport immediately", async () => {
  const { createStandaloneFlowDriver, parseMp4Metadata } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-music-turn-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44230\n/devtools/browser/mt\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  // Also test parseMp4Metadata directly on a minimal synthetic MP4 moov/mvhd/trak/tkhd buffer
  const mvhd = Buffer.alloc(32);
  mvhd.writeUInt32BE(32, 0);
  mvhd.write("mvhd", 4, "ascii");
  mvhd.writeUInt32BE(1000, 20); // timescale = 1000 (bodyStart=8, +12=20)
  mvhd.writeUInt32BE(5000, 24); // duration = 5000 -> 5.0s
  const tkhd = Buffer.alloc(92);
  tkhd.writeUInt32BE(92, 0);
  tkhd.write("tkhd", 4, "ascii");
  tkhd.writeUInt32BE(1280 << 16, 84); // bodyStart=8, +76=84
  tkhd.writeUInt32BE(720 << 16, 88);
  const trak = Buffer.alloc(8 + tkhd.length);
  trak.writeUInt32BE(trak.length, 0);
  trak.write("trak", 4, "ascii");
  tkhd.copy(trak, 8);
  const moov = Buffer.alloc(8 + mvhd.length + trak.length);
  moov.writeUInt32BE(moov.length, 0);
  moov.write("moov", 4, "ascii");
  mvhd.copy(moov, 8);
  trak.copy(moov, 8 + mvhd.length);
  const mp4Meta = parseMp4Metadata(moov);
  assert.equal(mp4Meta.width, 1280);
  assert.equal(mp4Meta.height, 720);
  assert.equal(mp4Meta.duration, 5);

  let modeScenario = "refusal";
  let locateCalls = 0;
  try {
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
              url: "https://flow.google.com/project/music-test",
              webSocketDebuggerUrl: "ws://127.0.0.1:44230/devtools/page/MT1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Page.captureScreenshot") return { data: TINY_PNG_BASE64 };
          if (method !== "Runtime.evaluate") return {};
          const expr = params.expression || "";
          if (expr.includes("tryDetailViewUpgrade")) {
            return {
              result: {
                value: {
                  found: true,
                  images: [{ base64: TINY_PNG_BASE64, mimeType: "image/png", width: 1024, height: 1024 }],
                },
              },
            };
          }
          if (expr.includes("needsHostDownload") && expr.includes("detectCreditApproval")) {
            return {
              result: {
                value: {
                  found: false,
                  composerTextLen: 0,
                  hasBusy: false,
                  hasProgress: false,
                  feedbackCount: 0, // No thumb_up/down buttons in new Flow UI
                  assistantTurnCount: 1,
                  chatTextLen: 260,
                  latestAssistantText:
                    modeScenario === "refusal"
                      ? "当前处于标准模式，无法生成音乐。请切换到 Deep thinking 模式后再试。"
                      : "音乐生成结果属于临时配乐素材，不会直接以独立音频文件保存到项目素材库中。我可以基于这首曲子为你合成带配乐的视频。",
                },
              },
            };
          }
          if (expr.includes("activeModes") && expr.includes("creditApproval")) {
            return {
              result: {
                value: {
                  url: "https://flow.google.com/project/music-test",
                  state: "ready",
                  elements: [],
                  images: [],
                  media: [],
                },
              },
            };
          }
          if (expr.includes("needs_human_check")) {
            return { result: { value: { state: "ready", url: "https://flow.google.com/project/music-test" } } };
          }
          if (expr.includes("isBenignTour")) {
            return { result: { value: { dismissed: [] } } };
          }
          if (expr.includes("assistantTurnCount") && expr.includes("videoCount")) {
            return {
              result: {
                value: {
                  feedbackCount: 0,
                  assistantTurnCount: 0,
                  chatTextLen: 40,
                  latestAssistantText: "",
                  hasBusy: false,
                  hasProgress: false,
                },
              },
            };
          }
          if (expr.includes("scrollIntoView") && expr.includes("findPromptInputs")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 500, y: 600 } } };
          }
          if (expr.includes("already-empty")) {
            return { result: { value: { ok: true, cleared: true, remaining: 0 } } };
          }
          if (expr.includes("composerTextLen") && expr.includes("findSubmitButtonForInput")) {
            locateCalls++;
            return {
              result: {
                value:
                  locateCalls % 2 === 1
                    ? { found: true, method: "explicit-local", label: "开始生成", composerTextLen: 40, hasBusy: false, x: 900, y: 600 }
                    : { found: true, method: "explicit-local", label: "开始生成", composerTextLen: 0, hasBusy: true, x: 900, y: 600 },
              },
            };
          }
          if (expr.includes("findGeneratedAudios") && !expr.includes("needsHostDownload")) {
            return { result: { value: [] } };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    // Scenario 1: Standard mode refusal -> fails fast without nudging and exposes latestAssistantText
    const t0 = Date.now();
    const res1 = await driver.generateMusic({
      prompt: "90s uplifting electronic soundtrack",
      timeoutMs: 60000,
    });
    assert.equal(res1.ok, false);
    assert.equal(res1.code, "assistantRepliedWithoutGenerating");
    assert.equal(res1.nudged, false);
    assert.match(res1.latestAssistantText, /Deep thinking/);
    assert.match(res1.message, /Deep thinking/);
    assert.ok(Date.now() - t0 < 12000, "Must fail fast instead of hanging 180s");

    // Scenario 2: Temporary soundtrack reply -> fails fast with musicRequiresVideoExport
    modeScenario = "temp_music";
    const t1 = Date.now();
    const res2 = await driver.generateMusic({
      prompt: "90s uplifting electronic soundtrack",
      timeoutMs: 60000,
    });
    assert.equal(res2.ok, false);
    assert.equal(res2.code, "musicRequiresVideoExport");
    assert.equal(res2.nudged, false);
    assert.match(res2.latestAssistantText, /临时配乐素材/);
    assert.ok(Date.now() - t1 < 12000, "Must return musicRequiresVideoExport fast");
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("flowmusic.app upgrade: allowlists www.flowmusic.app, routes music vs image/video, uses dynamic Referer, and avoids redundant nudge on 临时预览音频", async () => {
  const { createStandaloneFlowDriver, classifyUrl } = require("../common/flow-window-cdp.cjs");
  const { FLOW_URL, FLOW_MUSIC_URL } = require("../common/flow-dom.cjs");

  assert.equal(FLOW_URL, "https://flow.google.com/");
  assert.equal(FLOW_MUSIC_URL, "https://www.flowmusic.app/");
  assert.equal(classifyUrl("https://www.flowmusic.app/"), "flow");
  assert.equal(classifyUrl("https://flowmusic.app/track/123"), "flow");
  assert.equal(classifyUrl("https://flowmusic.google/"), "flow");
  assert.equal(classifyUrl("https://evil.example.com/"), "other");

  // Verify macOS & Windows native controllers allowlist flowmusic.app
  const macSrc = await fsp.readFile(path.join(__dirname, "../macos/native-controller.cjs"), "utf8");
  const winSrc = await fsp.readFile(path.join(__dirname, "../windows/native-controller.cjs"), "utf8");
  assert.match(macSrc, /https:\/\/www\.flowmusic\.app/);
  assert.match(winSrc, /https:\/\/www\.flowmusic\.app/);

  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flowmusic-route-"));
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44240\n/devtools/browser/fm\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  let currentPageUrl = "https://flow.google.com/project/existing";
  const reqHistory = [];
  let locateCalls = 0;
  let cookieCallUrls = null;
  let downloadHeaders = null;

  try {
    const driver = createStandaloneFlowDriver({
      configDir,
      profileDir,
      platform: "darwin",
      fetcher: async (url, init = {}) => {
        if (url.includes("/json/list")) {
          // Record latest window-request command to simulate native navigation
          try {
            const cmd = JSON.parse(
              await fsp.readFile(path.join(configDir, "flow-image", "window-request.json"), "utf8"),
            );
            if (!reqHistory.length || reqHistory[reqHistory.length - 1].seq !== cmd.seq) {
              reqHistory.push(cmd);
              if (cmd.action === "navigate" && cmd.url) {
                currentPageUrl = cmd.url;
              }
            }
          } catch {}
          return {
            ok: true,
            async json() {
              return [
                {
                  type: "page",
                  url: currentPageUrl,
                  webSocketDebuggerUrl: "ws://127.0.0.1:44240/devtools/page/FM1",
                },
              ];
            },
          };
        }
        downloadHeaders = init.headers || {};
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "audio/mpeg" }),
          async arrayBuffer() {
            return Buffer.from("ID3_LYRIA4_MOCK").buffer;
          },
        };
      },
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Network.getCookies") {
            cookieCallUrls = params?.urls || [];
            return { cookies: [{ name: "SID", value: "music_sid" }] };
          }
          if (method === "Page.captureScreenshot") return { data: TINY_PNG_BASE64 };
          if (method !== "Runtime.evaluate") return {};
          const expr = params.expression || "";
          if (expr.includes("tryDetailViewUpgrade")) {
            return {
              result: {
                value: {
                  found: true,
                  images: [{ base64: TINY_PNG_BASE64, mimeType: "image/png", width: 1024, height: 1024 }],
                },
              },
            };
          }
          if (expr.includes("needsHostDownload") && expr.includes("detectCreditApproval")) {
            // Test 临时预览音频 / 不会单独保存 fast path on music, or host download on extract_media
            if (currentPageUrl.includes("extract-audio")) {
              return {
                result: {
                  value: {
                    found: true,
                    needsHostDownload: true,
                    downloadUrl: "https://www.flowmusic.app/api/audio/track1.mp3",
                    mimeType: "audio/mpeg",
                    duration: 45,
                    media: [],
                  },
                },
              };
            }
            return {
              result: {
                value: {
                  found: false,
                  composerTextLen: 0,
                  hasBusy: false,
                  hasProgress: false,
                  feedbackCount: 0,
                  assistantTurnCount: 1,
                  chatTextLen: 220,
                  latestAssistantText: "这是临时预览音频，不会单独保存到素材库。",
                },
              },
            };
          }
          if (expr.includes("activeModes") && expr.includes("creditApproval")) {
            return { result: { value: { url: currentPageUrl, state: "ready", elements: [], images: [], media: [] } } };
          }
          if (expr.includes("needs_human_check")) {
            return { result: { value: { state: "ready", url: currentPageUrl } } };
          }
          if (expr.includes("isBenignTour")) {
            return { result: { value: { dismissed: [] } } };
          }
          if (expr.includes("assistantTurnCount") && expr.includes("videoCount")) {
            return { result: { value: { feedbackCount: 0, assistantTurnCount: 0, chatTextLen: 20 } } };
          }
          if (expr.includes("scrollIntoView") && expr.includes("findPromptInputs")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 500, y: 600 } } };
          }
          if (expr.includes("already-empty")) {
            return { result: { value: { ok: true, cleared: true, remaining: 0 } } };
          }
          if (expr.includes("composerTextLen") && expr.includes("findSubmitButtonForInput")) {
            locateCalls++;
            return {
              result: {
                value:
                  locateCalls % 2 === 1
                    ? { found: true, method: "explicit-local", label: "Generate", composerTextLen: 30, hasBusy: false, x: 900, y: 600 }
                    : { found: true, method: "explicit-local", label: "Generate", composerTextLen: 0, hasBusy: true, x: 900, y: 600 },
              },
            };
          }
          if (expr.includes("naturalWidth >= 128") || expr.includes("resolveMediaSrc(aud)")) {
            return { result: { value: [] } };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    // 1. act: navigate allows https://www.flowmusic.app/ and rejects untrusted URL
    const badNav = await driver.act({ action: "navigate", url: "https://example.com/" });
    assert.equal(badNav.ok, false);
    assert.match(badNav.message, /www\.flowmusic\.app/);

    // 2. Starting on flow.google.com and calling generateMusic -> auto-navigates to https://www.flowmusic.app/
    //    and recognizes "临时预览音频 / 不会单独保存" without redundant auto-nudge
    currentPageUrl = "https://flow.google.com/project/existing";
    const musicRes = await driver.generateMusic({
      prompt: "Uplifting synth intro",
      timeoutMs: 30000,
    });
    assert.equal(musicRes.code, "musicRequiresVideoExport");
    assert.equal(musicRes.nudged, false);
    assert.ok(
      reqHistory.some((c) => c.action === "navigate" && c.url === "https://www.flowmusic.app/"),
      "generateMusic must auto-navigate from flow.google.com to https://www.flowmusic.app/",
    );

    // 3. Starting on www.flowmusic.app and calling generateImage -> auto-navigates back to https://flow.google.com/
    currentPageUrl = "https://www.flowmusic.app/studio";
    const imgRes = await driver.generateImage({
      prompt: "Minimalist glass icon",
      timeoutMs: 30000,
    });
    assert.equal(imgRes.ok, true);
    assert.ok(
      reqHistory.some((c) => c.action === "navigate" && c.url === "https://flow.google.com/"),
      "generateImage must auto-navigate from www.flowmusic.app back to https://flow.google.com/",
    );

    // 4. Host audio download on www.flowmusic.app fetches cookies for flowmusic.app and sets dynamic Referer
    currentPageUrl = "https://www.flowmusic.app/extract-audio";
    const dlRes = await driver.act({ action: "extract_media", mediaType: "music" });
    assert.equal(dlRes.ok, true);
    assert.ok(cookieCallUrls.includes("https://www.flowmusic.app/"));
    assert.equal(downloadHeaders.Referer, "https://www.flowmusic.app/");
    assert.equal(downloadHeaders.Cookie, "SID=music_sid");
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("polish: native Flow windows mute audio when hidden/minimized and unmute on show/restore (macOS & Windows), plus webview fallback", async () => {
  const vm = require("node:vm");
  const { installNativeController: installMac } = require("../macos/native-controller.cjs");
  const { installNativeController: installWin } = require("../windows/native-controller.cjs");

  for (const [label, installer, globalKey] of [
    ["macos", installMac, "__AGPAMacOSNativeIcons__"],
    ["windows", installWin, "__AGPAWindowsNativeIcons__"],
  ]) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), `agpa-flow-mute-${label}-`));
    try {
      const requestFile = path.join(dir, "icon-req.json");
      const statusFile = path.join(dir, "icon-status.json");
      const flowRequestFile = path.join(dir, "flow-req.json");
      const flowStatusFile = path.join(dir, "flow-status.json");
      fs.writeFileSync(requestFile, JSON.stringify({ version: 1, choice: "antigravity" }));

      let flowWatchCb = null;
      const fakeFs = {
        ...fs,
        watchFile(file, _opts, fn) {
          if (file === flowRequestFile) flowWatchCb = fn;
        },
        unwatchFile(file) {
          if (file === flowRequestFile) flowWatchCb = null;
        },
      };

      const createdWins = [];
      function FakeBrowserWindow(opts) {
        const listeners = new Map();
        const emit = (ev, ...args) => {
          for (const fn of listeners.get(ev) || []) fn(...args);
        };
        let visible = Boolean(opts.show);
        let minimized = false;
        let destroyed = false;
        let muted = false;
        let loadedUrl = "";
        const muteHistory = [];
        const win = {
          opts,
          muteHistory,
          emit,
          isDestroyed: () => destroyed,
          isVisible: () => visible,
          isMinimized: () => minimized,
          show() {
            visible = true;
            emit("show");
          },
          hide() {
            visible = false;
            emit("hide");
          },
          focus() {},
          restore() {
            minimized = false;
            emit("restore");
          },
          destroy() {
            destroyed = true;
            emit("closed");
          },
          close() {
            let prevented = false;
            emit("close", { preventDefault: () => { prevented = true; } });
            if (!prevented) {
              destroyed = true;
              emit("closed");
            }
          },
          setIcon() {},
          loadURL(u) {
            loadedUrl = u;
          },
          on(ev, fn) {
            if (!listeners.has(ev)) listeners.set(ev, []);
            listeners.get(ev).push(fn);
          },
          webContents: {
            setWindowOpenHandler() {},
            on() {},
            getURL: () => loadedUrl,
            setAudioMuted(v) {
              muted = Boolean(v);
              muteHistory.push(muted);
            },
            isAudioMuted: () => muted,
          },
        };
        createdWins.push(win);
        return win;
      }
      FakeBrowserWindow.getAllWindows = () => [];

      const makeNativeImg = () => ({
        isEmpty: () => false,
        resize: () => makeNativeImg(),
        toPNG: () => Buffer.from(TINY_PNG_BASE64, "base64"),
        addRepresentation() {},
        setTemplateImage() {},
      });
      const electron = {
        app: {
          dock: { setIcon() {} },
          getVersion: () => "2.42.0",
          on() {},
          removeListener() {},
        },
        BrowserWindow: FakeBrowserWindow,
        nativeImage: {
          createFromPath: () => makeNativeImg(),
          createEmpty: () => makeNativeImg(),
        },
        shell: { openExternal() {} },
      };

      const context = {
        URL,
        setInterval: () => ({ unref() {} }),
        clearInterval() {},
        setTimeout: () => ({ unref() {} }),
        clearTimeout() {},
        process: {
          pid: 999,
          resourcesPath: "/res",
          mainModule: {
            require: (name) =>
              name === "electron"
                ? electron
                : name === "node:fs"
                  ? fakeFs
                  : require(name),
          },
        },
        options: {
          requestFile,
          statusFile,
          flowRequestFile,
          flowStatusFile,
          antigravityPng: "/icons/ag.png",
          geminiPng: "/icons/gm.png",
          nonce: "n1",
        },
      };
      vm.createContext(context);
      vm.runInContext(`(${installer.toString()}).call(null, options)`, context);

      const sendFlow = (payload) => {
        fs.writeFileSync(flowRequestFile, JSON.stringify({ version: 1, ...payload }));
        flowWatchCb?.();
      };
      const readFlowStatus = () => JSON.parse(fs.readFileSync(flowStatusFile, "utf8"));

      // 1. Hidden open -> muted immediately before loadURL
      sendFlow({ seq: 1, action: "open", show: false, url: "https://www.flowmusic.app/" });
      assert.equal(createdWins.length, 1, `${label}: should create Flow window`);
      const win = createdWins[0];
      assert.equal(win.muteHistory[0], true, `${label}: initial hidden window must be muted`);
      assert.equal(readFlowStatus().muted, true);

      // 2. Show window -> unmutes
      sendFlow({ seq: 2, action: "show" });
      assert.equal(win.webContents.isAudioMuted(), false, `${label}: visible window must unmute`);
      assert.equal(readFlowStatus().muted, false);

      // 3. Minimize -> mutes; restore -> unmutes
      win.isMinimized = () => true;
      win.emit("minimize");
      assert.equal(win.webContents.isAudioMuted(), true, `${label}: minimized window must mute`);
      assert.equal(readFlowStatus().muted, true);

      win.isMinimized = () => false;
      win.emit("restore");
      assert.equal(win.webContents.isAudioMuted(), false, `${label}: restored window must unmute`);

      // 4. Close intercepted into hide -> mutes
      win.close();
      assert.equal(win.isDestroyed(), false);
      assert.equal(win.webContents.isAudioMuted(), true, `${label}: hidden-on-close window must mute`);
      assert.equal(readFlowStatus().muted, true);

      // 5. Explicit show then action="hide" -> mutes again
      sendFlow({ seq: 3, action: "show" });
      assert.equal(win.webContents.isAudioMuted(), false);
      sendFlow({ seq: 4, action: "hide" });
      assert.equal(win.webContents.isAudioMuted(), true);
      assert.equal(readFlowStatus().muted, true);

      context[globalKey].destroy();
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }

  // Verify webview fallback in common/flow-image.js syncs setAudioMuted on dom-ready/show/park/close
  const rendererSrc = await fsp.readFile(path.join(__dirname, "../common/flow-image.js"), "utf8");
  assert.match(rendererSrc, /guest\?\.setAudioMuted\?\.\(!dialogVisible\)/);
  assert.match(rendererSrc, /guest\?\.setAudioMuted\?\.\(false\)/);
});

test("polish: buildExtractMediaExpression pauses page audio/video elements and music saves align .mp3 -> .m4a for audio/mp4", async () => {
  const vm = require("node:vm");
  const { buildExtractMediaExpression } = require("../common/flow-dom.cjs");

  let audioPaused = false;
  let videoPaused = false;
  const audioEl = {
    tagName: "AUDIO",
    isConnected: true,
    src: "https://www.flowmusic.app/audio/song.m4a",
    currentSrc: "https://www.flowmusic.app/audio/song.m4a",
    duration: 42.3,
    pause() {
      audioPaused = true;
    },
    getAttribute(k) {
      return k === "src" ? this.src : null;
    },
  };
  const videoEl = {
    tagName: "VIDEO",
    pause() {
      videoPaused = true;
    },
  };
  const sandbox = {
    location: { href: "https://www.flowmusic.app/" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
    document: {
      body: { innerText: "" },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel === "audio") return [audioEl];
        if (sel === "audio,video") return [audioEl, videoEl];
        return [];
      },
    },
    setTimeout,
    Promise,
  };

  const extracted = await vm.runInNewContext(buildExtractMediaExpression("music", [], {}), sandbox);
  assert.equal(extracted.found, true);
  assert.equal(extracted.needsHostDownload, true);
  assert.equal(audioPaused, true, "must pause playing <audio> after extraction");
  assert.equal(videoPaused, true, "must pause playing <video> after extraction");

  // Music container extension alignment: audio/mp4 with requested .mp3 -> saved as .m4a
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-m4a-align-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const reqMp3 = path.join(root, "lyria-track.mp3");
  const expectedM4a = path.join(root, "lyria-track.m4a");
  const fakeM4a = Buffer.from("00000018ftypM4A_LYRIA_DATA");

  try {
    assert.equal(
      sanitizeOutputPath(reqMp3, root, "audio/mp4", "darwin", "music"),
      expectedM4a,
    );
    assert.equal(
      sanitizeOutputPath(reqMp3, root, "audio/mpeg", "darwin", "music"),
      reqMp3,
    );
    assert.equal(
      sanitizeOutputPath(reqMp3, root, "audio/wav", "darwin", "music"),
      path.join(root, "lyria-track.wav"),
    );

    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async () => ({
        ok: true,
        mediaType: "music",
        media: [
          {
            base64: fakeM4a.toString("base64"),
            mimeType: "audio/mp4",
            duration: 42.3,
          },
        ],
      }),
    });
    await mgr.setEnabled(true);

    const genRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: {
        prompt: "Uplifting synth theme",
        output_path: reqMp3,
      },
    });
    assert.equal(genRes.isError, undefined);
    const parsed = JSON.parse(genRes.content[0].text);
    assert.equal(parsed.savedPath, expectedM4a);
    assert.deepEqual(parsed.savedPaths, [expectedM4a]);
    assert.equal(parsed.mimeType, "audio/mp4");
    assert.deepEqual(await fsp.readFile(expectedM4a), fakeM4a);
    await assert.rejects(() => fsp.stat(reqMp3));

    const eventsRaw = await fsp.readFile(
      path.join(configDir, "flow-image", "events.jsonl"),
      "utf8",
    );
    assert.match(eventsRaw, /lyria-track\.m4a/);

    // Also verify flow_act extract_media aligns .mp3 -> .m4a
    const reqMp3Act = path.join(root, "act-track.mp3");
    const expectedM4aAct = path.join(root, "act-track.m4a");
    const actRes = await mgr.handleRpc("tools/call", {
      name: "flow_act",
      arguments: {
        action: "extract_media",
        media_type: "music",
        output_path: reqMp3Act,
      },
    });
    assert.equal(actRes.isError, undefined);
    const actParsed = JSON.parse(actRes.content[0].text);
    assert.equal(actParsed.savedPath, expectedM4aAct);
    assert.equal(actParsed.mimeType, "audio/mp4");
    assert.deepEqual(await fsp.readFile(expectedM4aAct), fakeM4a);

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("P0-1: flowmusic.app detects Producer Thinking busy state, blocks stale-track race, clicks new track card on v2, and opens real new chat", async () => {
  const vm = require("node:vm");
  const {
    buildExtractMediaExpression,
    buildNewProjectActionExpression,
    buildSnapshotMusicContextExpression,
    formatFlowPrompt,
  } = require("../common/flow-dom.cjs");

  // 1. formatFlowPrompt distinguishes refine vs new while keeping passthrough untouched
  const refineMusicZh = formatFlowPrompt({
    prompt: "把副歌改成更轻快的鼓点",
    mediaType: "music",
    promptMode: "rewrite",
    sessionMode: "refine",
  });
  assert.match(refineMusicZh, /上一版音乐进行定向修改/);
  assert.doesNotMatch(refineMusicZh, /请立即直接生成音乐/);
  const refineImageZh = formatFlowPrompt({
    prompt: "把背景换成海边日落",
    mediaType: "image",
    promptMode: "rewrite",
    sessionMode: "refine",
  });
  assert.match(refineImageZh, /上一版图片进行定向修改/);
  const refineVideoZh = formatFlowPrompt({
    prompt: "镜头拉远并延长3秒",
    mediaType: "video",
    promptMode: "rewrite",
    sessionMode: "refine",
  });
  assert.match(refineVideoZh, /上一版视频进行定向修改/);
  const passthroughRefine = formatFlowPrompt({
    prompt: "Keep exact prompt",
    mediaType: "music",
    promptMode: "passthrough",
    sessionMode: "refine",
  });
  assert.equal(passthroughRefine, "Keep exact prompt");

  // 2. Producer Thinking busy state blocks early extraction when requireIdle=true
  let thinkingVisible = true;
  let currentAudioSrc = "https://media.flowmusic.app/clips/old-track-v1.m4a";
  let v2CardClicked = false;
  const thinkingBadge = {
    tagName: "DIV",
    isConnected: true,
    innerText: "Producer Thinking",
    className: "status-pill",
    getAttribute: () => "",
    getBoundingClientRect: () =>
      thinkingVisible
        ? { left: 20, top: 20, width: 150, height: 24 }
        : { left: 0, top: 0, width: 0, height: 0 },
  };
  const audioEl = {
    tagName: "AUDIO",
    isConnected: true,
    get src() {
      return currentAudioSrc;
    },
    get currentSrc() {
      return currentAudioSrc;
    },
    duration: 118.4,
    pause() {},
    getAttribute(k) {
      return k === "src" ? currentAudioSrc : null;
    },
  };
  const makeTrackCard = (title, onPlay) => {
    const card = {
      tagName: "ARTICLE",
      isConnected: true,
      innerText: `${title}\n01:58`,
      className: "track-card",
      parentElement: null,
      getAttribute: () => "",
      getBoundingClientRect: () => ({ left: 240, top: 300, width: 320, height: 84 }),
      scrollIntoView() {},
      click() {
        onPlay?.();
      },
    };
    const playBtn = {
      tagName: "BUTTON",
      isConnected: true,
      innerText: "play_arrow",
      parentElement: card,
      getAttribute: (k) => (k === "aria-label" ? `Play ${title}` : ""),
      closest: () => null,
      getBoundingClientRect: () => ({ left: 260, top: 320, width: 32, height: 32 }),
      click() {
        onPlay?.();
      },
    };
    card.playBtn = playBtn;
    return card;
  };
  const cardV1 = makeTrackCard("Ethereal Dawn v1");
  const cardV2 = makeTrackCard("Ethereal Dawn v2", () => {
    v2CardClicked = true;
    currentAudioSrc = "https://media.flowmusic.app/clips/new-track-v2.m4a";
  });

  const makeMusicSandbox = (cards) => ({
    window: { innerHeight: 820 },
    location: { href: "https://www.flowmusic.app/session/s-1", hostname: "www.flowmusic.app" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
    document: {
      body: { innerText: thinkingVisible ? "Producer Thinking" : "Ethereal Dawn v2" },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel === "audio") return [audioEl];
        if (sel === "audio,video") return [audioEl];
        if (sel === 'button,[role="button"]') return cards.map((c) => c.playBtn);
        if (sel.includes("div,span,p")) return [thinkingBadge];
        return [];
      },
    },
    setTimeout,
    Promise,
  });

  // Snapshot music context captures baseline audio & card count
  const snapCtx = vm.runInNewContext(
    buildSnapshotMusicContextExpression(),
    makeMusicSandbox([cardV1]),
  );
  assert.deepEqual([...snapCtx.audioUrls], ["https://media.flowmusic.app/clips/old-track-v1.m4a"]);
  assert.equal(snapCtx.trackCardCount, 1);

  // While Producer Thinking is visible, requireIdle=true must defer and NOT steal v1 or early output
  const deferredRes = await vm.runInNewContext(
    buildExtractMediaExpression("music", [], { knownCardCount: 1, requireIdle: true }),
    makeMusicSandbox([cardV1, cardV2]),
  );
  assert.equal(deferredRes.found, false);
  assert.equal(deferredRes.deferred, true);
  assert.equal(deferredRes.hasBusy, true);

  // Once idle, global player still holds old v1 src -> auto-clicks new v2 card and extracts v2 clip + title
  thinkingVisible = false;
  const extractedV2 = await vm.runInNewContext(
    buildExtractMediaExpression("music", ["https://media.flowmusic.app/clips/old-track-v1.m4a"], {
      knownCardCount: 1,
      requireIdle: true,
    }),
    makeMusicSandbox([cardV1, cardV2]),
  );
  assert.equal(v2CardClicked, true, "must click newest track card to switch global player to v2");
  assert.equal(extractedV2.found, true);
  assert.equal(extractedV2.downloadUrl, "https://media.flowmusic.app/clips/new-track-v2.m4a");
  assert.equal(extractedV2.trackTitle, "Ethereal Dawn v2");

  // 3. buildNewProjectActionExpression opens Sessions panel and clicks New chat on www.flowmusic.app
  let drawerOpen = false;
  let newChatClicked = false;
  const sessionsBtn = {
    tagName: "BUTTON",
    isConnected: true,
    innerText: "Sessions",
    getAttribute: (k) => (k === "aria-label" ? "Sessions" : ""),
    getBoundingClientRect: () => ({ left: 12, top: 16, width: 80, height: 32 }),
    click() {
      drawerOpen = true;
    },
  };
  const newChatBtn = {
    tagName: "BUTTON",
    isConnected: true,
    innerText: "New chat",
    getAttribute: (k) => (k === "aria-label" ? "New chat" : ""),
    getBoundingClientRect: () =>
      drawerOpen
        ? { left: 16, top: 68, width: 120, height: 32 }
        : { left: 0, top: 0, width: 0, height: 0 },
    click() {
      newChatClicked = true;
    },
  };
  const npRes = await vm.runInNewContext(buildNewProjectActionExpression(), {
    location: { href: "https://www.flowmusic.app/session/old-1", hostname: "www.flowmusic.app" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes("button")) return [sessionsBtn, newChatBtn];
        return [];
      },
    },
    setTimeout,
    Promise,
  });
  assert.equal(drawerOpen, true);
  assert.equal(newChatClicked, true);
  assert.equal(npRes.clicked, true);
  assert.equal(npRes.site, "flowmusic");
});

test("P0+P1 E2E: two independent new songs never race stale clip, refine writes -v2 without overwriting, and flow_history recovers after switching sites", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-p0p1-e2e-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44290\n/devtools/browser/p0p1\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  let currentPageUrl = "https://www.flowmusic.app/";
  const navLog = [];
  let genRound = 0;
  let roundPoll = 0;
  let locateCalls = 0;
  const clipPayloads = {
    "https://media.flowmusic.app/clips/song-a.m4a": Buffer.from("00000018ftypM4A_SONG_A_V1"),
    "https://media.flowmusic.app/clips/song-b.m4a": Buffer.from("00000018ftypM4A_SONG_B_NEW"),
    "https://media.flowmusic.app/clips/song-a-v2.m4a": Buffer.from("00000018ftypM4A_SONG_A_V2"),
    "https://media.flowmusic.app/clips/song-a-v3.m4a": Buffer.from("00000018ftypM4A_SONG_A_V3"),
  };

  try {
    const driver = createStandaloneFlowDriver({
      configDir,
      profileDir,
      platform: "darwin",
      fetcher: async (url) => {
        if (url.includes("/json/list")) {
          return {
            ok: true,
            async json() {
              return [
                {
                  type: "page",
                  url: currentPageUrl,
                  webSocketDebuggerUrl: "ws://127.0.0.1:44290/devtools/page/M1",
                },
              ];
            },
          };
        }
        if (clipPayloads[url]) {
          const buf = clipPayloads[url];
          return {
            ok: true,
            status: 200,
            headers: new Headers({
              "content-type": "audio/mp4",
              "content-length": String(buf.length),
            }),
            async arrayBuffer() {
              return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
            },
          };
        }
        return { ok: false, status: 404, headers: new Headers() };
      },
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "Network.getCookies") return { cookies: [] };
          if (method !== "Runtime.evaluate") return {};
          const expr = params.expression || "";
          if (expr.includes("tryDetailViewUpgrade")) {
            return {
              result: {
                value: {
                  found: true,
                  images: [
                    {
                      base64: TINY_PNG_BASE64,
                      mimeType: "image/png",
                      width: 1024,
                      height: 1024,
                      src: "https://flow.google.com/asb/IMG_BETWEEN",
                    },
                  ],
                },
              },
            };
          }
          if (expr.includes("needsHostDownload") && expr.includes("detectCreditApproval")) {
            roundPoll++;
            // Round 2 (Song B): verify ledger merged Song A's URL into baseline, and poll 1 sees Producer Thinking busy!
            if (genRound === 2) {
              assert.ok(
                expr.includes("https://media.flowmusic.app/clips/song-a.m4a"),
                "Song B baseline must include Song A historical clip URL from ledger",
              );
              if (roundPoll === 1) {
                return {
                  result: {
                    value: {
                      found: false,
                      deferred: true,
                      hasBusy: true,
                      hasProgress: false,
                      rawFreshCount: 0,
                      uniqueFreshCount: 0,
                      composerTextLen: 0,
                    },
                  },
                };
              }
              currentPageUrl = "https://www.flowmusic.app/session/song-b";
              return {
                result: {
                  value: {
                    found: true,
                    needsHostDownload: true,
                    downloadUrl: "https://media.flowmusic.app/clips/song-b.m4a",
                    mimeType: "audio/mp4",
                    duration: 95.2,
                    trackTitle: "Neon Pulse B",
                    pageUrl: currentPageUrl,
                    media: [],
                  },
                },
              };
            }
            if (genRound === 1) {
              currentPageUrl = "https://www.flowmusic.app/session/song-a";
              return {
                result: {
                  value: {
                    found: true,
                    needsHostDownload: true,
                    downloadUrl: "https://media.flowmusic.app/clips/song-a.m4a",
                    mimeType: "audio/mp4",
                    duration: 118.9,
                    trackTitle: "Ethereal Echo A",
                    pageUrl: currentPageUrl,
                    media: [],
                  },
                },
              };
            }
            if (genRound === 3) {
              return {
                result: {
                  value: {
                    found: true,
                    needsHostDownload: true,
                    downloadUrl: "https://media.flowmusic.app/clips/song-a-v2.m4a",
                    mimeType: "audio/mp4",
                    duration: 120.1,
                    trackTitle: "Ethereal Echo A v2",
                    pageUrl: currentPageUrl,
                    media: [],
                  },
                },
              };
            }
            if (genRound === 5) {
              return {
                result: {
                  value: {
                    found: true,
                    needsHostDownload: true,
                    downloadUrl: "https://media.flowmusic.app/clips/song-a-v3.m4a",
                    mimeType: "audio/mp4",
                    duration: 121.5,
                    trackTitle: "Ethereal Echo A v3",
                    pageUrl: currentPageUrl,
                    media: [],
                  },
                },
              };
            }
            return { result: { value: { found: false, hasBusy: false } } };
          }
          if (expr.includes("trackCardCount") && expr.includes("playerTitle")) {
            return {
              result: {
                value: { audioUrls: [], trackCardCount: genRound >= 3 ? 1 : 0, playerTitle: "" },
              },
            };
          }
          if (expr.includes("beforeUrl") && expr.includes("afterUrl")) {
            const before = currentPageUrl;
            currentPageUrl = currentPageUrl.includes("flowmusic")
              ? "https://www.flowmusic.app/"
              : "https://flow.google.com/project/new-img";
            return {
              result: {
                value: {
                  clicked: true,
                  site: currentPageUrl.includes("flowmusic") ? "flowmusic" : "flow",
                  beforeUrl: before,
                  afterUrl: currentPageUrl,
                },
              },
            };
          }
          if (expr.includes("needs_human_check") && !expr.includes("activeModes")) {
            return { result: { value: { state: "ready", url: currentPageUrl } } };
          }
          if (expr.includes("isBenignTour")) return { result: { value: { dismissed: [] } } };
          if (
            (expr.includes("findVideoThumbnailCards") && expr.includes("vthumb:")) ||
            (expr.includes("naturalWidth >= 128") && expr.includes("normalizeImageDedupKey") && !expr.includes("tryDetailViewUpgrade"))
          ) {
            return { result: { value: [] } };
          }
          if (expr.includes("feedbackCount") && expr.includes("videoCount")) {
            return { result: { value: { feedbackCount: 0, assistantTurnCount: 0, chatTextLen: 0 } } };
          }
          if (expr.includes("scrollIntoView") && expr.includes("findPromptInputs")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 500, y: 600 } } };
          }
          if (expr.includes("already-empty")) {
            return { result: { value: { ok: true, cleared: true, remaining: 0 } } };
          }
          if (expr.includes("composerTextLen") && expr.includes("findSubmitButtonForInput")) {
            locateCalls++;
            const isFirst = locateCalls % 2 === 1;
            return {
              result: {
                value: {
                  found: true,
                  method: "explicit-local",
                  label: "Generate",
                  composerTextLen: isFirst ? 40 : 0,
                  hasBusy: !isFirst,
                  x: 900,
                  y: 600,
                },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    // Track window-request commands written by driver to simulate Electron window navigation
    const origSend = driver.sendCommand;
    const wrappedInvoke = async (action, payload) => {
      if (action === "generateMusic" || action === "generateImage") {
        genRound++;
        roundPoll = 0;
        const p = { ...payload, hydrationWaitMs: 0 };
        const reqPath = path.join(configDir, "flow-image", "window-request.json");
        const pollReq = setInterval(() => {
          try {
            const raw = JSON.parse(fs.readFileSync(reqPath, "utf8"));
            if (raw.url && (raw.action === "navigate" || raw.action === "open")) {
              if (navLog[navLog.length - 1]?.seq !== raw.seq) {
                navLog.push({ seq: raw.seq, action: raw.action, url: raw.url, show: raw.show });
                if (raw.action === "navigate") {
                  currentPageUrl = raw.url;
                }
              }
            }
          } catch {}
        }, 15);
        try {
          return action === "generateMusic"
            ? await driver.generateMusic(p)
            : await driver.generateImage(p);
        } finally {
          clearInterval(pollReq);
        }
      }
      if (action === "status") return driver.status();
      return { ok: true };
    };
    void origSend;

    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: wrappedInvoke,
    });
    await mgr.setEnabled(true);

    // Scenario 1: Song A (session_mode: "new") -> Song B (session_mode: "new")
    const songAPath = path.join(root, "ethereal-song.m4a");
    const resA = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: {
        prompt: "Ethereal female vocal electronic",
        style: "dreamy synthwave, 110 BPM",
        session_mode: "new",
        output_path: songAPath,
      },
    });
    assert.equal(resA.isError, undefined, resA.content?.[0]?.text || "");
    const a = JSON.parse(resA.content[0].text);
    assert.equal(a.savedPath, songAPath);
    assert.equal(a.version, 1);
    assert.equal(a.sessionUrl, "https://www.flowmusic.app/session/song-a");
    assert.match(a.assetId, /^ast_/);

    const songBPath = path.join(root, "neon-rock.m4a");
    const resB = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: {
        prompt: "High-energy cyber rock",
        session_mode: "new",
        output_path: songBPath,
      },
    });
    assert.equal(resB.isError, undefined);
    const b = JSON.parse(resB.content[0].text);
    assert.equal(b.savedPath, songBPath);
    assert.notEqual(b.assetId, a.assetId);
    assert.equal(b.sessionUrl, "https://www.flowmusic.app/session/song-b");
    assert.deepEqual(await fsp.readFile(songBPath), clipPayloads["https://media.flowmusic.app/clips/song-b.m4a"]);

    const eventsRaw = await fsp.readFile(
      path.join(configDir, "flow-image", "events.jsonl"),
      "utf8",
    );
    assert.match(eventsRaw, /"event":"flow\.poll_state"[^}]*"hasBusy":true/);

    // Scenario 2: Refine Song A with identical output_path -> navigates back to song-a, saves -v2.m4a without overwriting v1
    const resAv2 = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: {
        prompt: "Make the chorus brighter",
        session_mode: "refine",
        target_asset_id: a.assetId,
        output_path: songAPath,
      },
    });
    assert.equal(resAv2.isError, undefined);
    const av2 = JSON.parse(resAv2.content[0].text);
    const expectedV2Path = path.join(root, "ethereal-song-v2.m4a");
    assert.equal(av2.savedPath, expectedV2Path);
    assert.equal(av2.parentAssetId, a.assetId);
    assert.equal(av2.version, 2);
    assert.equal(av2.sessionUrl, "https://www.flowmusic.app/session/song-a");
    assert.deepEqual(await fsp.readFile(songAPath), clipPayloads["https://media.flowmusic.app/clips/song-a.m4a"]);
    assert.deepEqual(await fsp.readFile(expectedV2Path), clipPayloads["https://media.flowmusic.app/clips/song-a-v2.m4a"]);

    // Scenario 3: Switch to flow.google.com to generate an image, then use flow_history to recover Song A and produce v3
    const imgRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: {
        prompt: "Minimalist glass icon",
        session_mode: "new",
        output_path: path.join(root, "between.png"),
      },
    });
    assert.equal(imgRes.isError, undefined);
    const imgParsed = JSON.parse(imgRes.content[0].text);
    assert.equal(imgParsed.version, 1);

    const histRes = await mgr.handleRpc("tools/call", {
      name: "flow_history",
      arguments: { media_type: "music", query: "Ethereal", limit: 5 },
    });
    assert.equal(histRes.isError, undefined);
    const hist = JSON.parse(histRes.content[0].text);
    assert.equal(hist.ok, true);
    assert.ok(hist.items.length >= 2);
    const recoveredA = hist.items.find((item) => item.assetId === a.assetId);
    assert.ok(recoveredA, "flow_history must locate original Song A by keyword");
    assert.equal(recoveredA.sessionUrl, "https://www.flowmusic.app/session/song-a");

    const statusRes = await mgr.handleRpc("tools/call", {
      name: "flow_status",
      arguments: {},
    });
    const statusJson = JSON.parse(statusRes.content[0].text);
    assert.equal(statusJson.lastSessions.flowmusic, "https://www.flowmusic.app/session/song-a");
    assert.ok(statusJson.recentAssetCount >= 4);

    // Refine recovered Song A again after switching sites -> navigates straight back to song-a and writes -v3.m4a
    const resAv3 = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: {
        prompt: "Extend outro by 10 seconds",
        session_mode: "refine",
        target_asset_id: recoveredA.assetId,
        output_path: expectedV2Path,
      },
    });
    assert.equal(resAv3.isError, undefined);
    const av3 = JSON.parse(resAv3.content[0].text);
    assert.equal(av3.savedPath, path.join(root, "ethereal-song-v3.m4a"));
    assert.equal(av3.sessionUrl, "https://www.flowmusic.app/session/song-a");
    assert.ok(
      navLog.some((n) => n.action === "navigate" && n.url === "https://www.flowmusic.app/session/song-a"),
      "must navigate back to Song A session URL after switching sites",
    );

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("P0-3+P1-3: branch inherits music style in fresh session, 404 refine falls back with local image, and approval/timeout expose sessionUrl & recovery metadata", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const {
    recordFlowLedgerAsset,
    resolveNonOverwritingPath,
    validateSessionUrl,
  } = require("../common/flow-image.cjs");

  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-branch-recover-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44295\n/devtools/browser/br\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  try {
    // 1. validateSessionUrl allowlist & resolveNonOverwritingPath versioning
    assert.equal(
      validateSessionUrl("https://www.flowmusic.app/session/abc"),
      "https://www.flowmusic.app/session/abc",
    );
    assert.throws(
      () => validateSessionUrl("https://evil.example.com/session/1"),
      /must use https:\/\/flow\.google\.com/,
    );

    const existingV1 = path.join(root, "demo.m4a");
    await fsp.writeFile(existingV1, "v1");
    assert.equal(
      await resolveNonOverwritingPath(existingV1, { overwrite: false }),
      path.join(root, "demo-v2.m4a"),
    );
    assert.equal(
      await resolveNonOverwritingPath(existingV1, { overwrite: true }),
      existingV1,
    );

    // 2. Branch music forces newProject=true and inherits parent style; branch image->video attaches parent local file
    const parentMusic = await recordFlowLedgerAsset(configDir, {
      mediaType: "music",
      sessionUrl: "https://www.flowmusic.app/session/p-music",
      prompt: "Warm lofi beats",
      style: "lofi hip-hop, vinyl crackle, 82 BPM",
      localPaths: [existingV1],
    });
    const parentImgPath = path.join(root, "hero-v1.png");
    await fsp.writeFile(parentImgPath, Buffer.from(TINY_PNG_BASE64, "base64"));
    const parentImg = await recordFlowLedgerAsset(configDir, {
      mediaType: "image",
      sessionUrl: "https://flow.google.com/project/p-hero",
      prompt: "3D crystal cube",
      localPaths: [parentImgPath],
    });

    const forwarded = [];
    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (action, payload) => {
        forwarded.push({ action, payload });
        if (action === "generateMusic") {
          return {
            ok: true,
            mediaType: "music",
            url: "https://www.flowmusic.app/session/branch-new",
            media: [{ base64: Buffer.from("M4A").toString("base64"), mimeType: "audio/mp4" }],
          };
        }
        if (action === "generateVideo") {
          return {
            ok: false,
            code: "needs_credit_approval",
            needsUserAction: true,
            canSelfDrive: true,
            sessionUrl: payload.targetSessionUrl || "https://flow.google.com/project/p-hero",
            approvalPrompt: "要消耗 12 个点数，生成 1 个视频吗？",
            approveRef: "e12",
            rejectRef: "e13",
          };
        }
        if (action === "generateImage") {
          return {
            ok: false,
            code: "timeout",
            canSelfDrive: true,
            sessionUrl: "https://flow.google.com/project/p-hero",
            baselineRemoteUrls: ["https://flow.google.com/asb/OLD1"],
            canRecoverLatest: true,
            message: "Timed out",
          };
        }
        return { ok: true };
      },
    });
    await mgr.setEnabled(true);

    // Branch music
    const branchMusicRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_music",
      arguments: {
        prompt: "Rainy midnight study track",
        session_mode: "branch",
        target_asset_id: parentMusic.assetId,
        output_path: path.join(root, "branch-song.m4a"),
      },
    });
    assert.equal(branchMusicRes.isError, undefined);
    assert.equal(forwarded[0].payload.newProject, true);
    assert.equal(forwarded[0].payload.style, "lofi hip-hop, vinyl crackle, 82 BPM");
    assert.equal(JSON.parse(branchMusicRes.content[0].text).parentAssetId, parentMusic.assetId);

    // Branch image -> video auto-attaches parent image as startFrameFile and returns sessionUrl on needs_credit_approval
    const branchVidRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_video",
      arguments: {
        prompt: "Rotate the cube slowly",
        session_mode: "branch",
        target_asset_id: parentImg.assetId,
      },
    });
    assert.equal(branchVidRes.isError, true);
    assert.equal(forwarded[1].payload.startFrameFile?.path, parentImgPath);
    assert.equal(forwarded[1].payload.videoMode, "frames_to_video");
    const vidErr = JSON.parse(branchVidRes.content[0].text);
    assert.equal(vidErr.code, "needs_credit_approval");
    assert.equal(vidErr.sessionUrl, "https://flow.google.com/project/p-hero");

    // Timeout exposes sessionUrl + baselineRemoteUrls + canRecoverLatest
    const toRes = await mgr.handleRpc("tools/call", {
      name: "flow_generate_image",
      arguments: { prompt: "Slow render test" },
    });
    assert.equal(toRes.isError, true);
    const toJson = JSON.parse(toRes.content[0].text);
    assert.equal(toJson.code, "timeout");
    assert.equal(toJson.sessionUrl, "https://flow.google.com/project/p-hero");
    assert.deepEqual(toJson.baselineRemoteUrls, ["https://flow.google.com/asb/OLD1"]);
    assert.equal(toJson.canRecoverLatest, true);

    // 3. Standalone driver fallback rebuild when refined cloud session URL fails to load (404/deleted)
    let pageUrl = "https://flow.google.com/project/deleted-404";
    let uploadedFiles = [];
    let hasPromptText = false;
    let clickedSend = false;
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
              url: pageUrl,
              webSocketDebuggerUrl: "ws://127.0.0.1:44295/devtools/page/FB1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "DOM.setFileInputFiles") {
            uploadedFiles = params.files || [];
            return {};
          }
          if (method === "Input.insertText") {
            hasPromptText = true;
            return {};
          }
          if (method === "Input.dispatchMouseEvent" && params.type === "mouseReleased" && params.x === 900) {
            clickedSend = true;
            hasPromptText = false;
            return {};
          }
          if (method === "DOM.getDocument") return { root: { nodeId: 1 } };
          if (method === "DOM.requestNode") return { nodeId: 99 };
          if (method === "DOM.querySelector") return { nodeId: 99 };
          if (method !== "Runtime.evaluate") return {};
          if (params.returnByValue === false) {
            return { result: { objectId: "mock-file-input-obj" } };
          }
          const expr = params.expression || "";
          if (expr.includes("tryDetailViewUpgrade")) {
            return {
              result: {
                value: {
                  found: true,
                  images: [{ base64: TINY_PNG_BASE64, mimeType: "image/png", width: 1024, height: 1024 }],
                },
              },
            };
          }
          if (expr.includes("data-agpa-flow-file-input") && expr.includes("slotRegex")) {
            return { result: { value: { hasFileInput: true, fileInputCount: 1, trigger: null } } };
          }
          if (expr.includes("removeBtns")) {
            return { result: { value: { count: uploadedFiles.length, hasBusy: false } } };
          }
          if (expr.includes("needs_human_check") && !expr.includes("activeModes")) {
            // Simulate deleted session returning loading/complete, then ready after driver navigates back to flow.google.com
            const reqPath = path.join(configDir, "flow-image", "window-request.json");
            try {
              const req = JSON.parse(fs.readFileSync(reqPath, "utf8"));
              if (req.action === "navigate" && req.url === "https://flow.google.com/") {
                pageUrl = "https://flow.google.com/project/rebuilt-new";
              }
            } catch {}
            if (pageUrl.includes("deleted-404")) {
              return { result: { value: { state: "unknown", readyState: "complete", url: pageUrl } } };
            }
            return { result: { value: { state: "ready", url: pageUrl } } };
          }
          if (expr.includes("isBenignTour")) return { result: { value: { dismissed: [] } } };
          if (
            expr.includes("naturalWidth >= 128") &&
            expr.includes("normalizeImageDedupKey") &&
            !expr.includes("tryDetailViewUpgrade")
          ) {
            return { result: { value: [] } };
          }
          if (expr.includes("feedbackCount") && expr.includes("videoCount")) {
            return { result: { value: { feedbackCount: 0 } } };
          }
          if (expr.includes("scrollIntoView") && expr.includes("findPromptInputs")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 500, y: 600 } } };
          }
          if (expr.includes("already-empty")) {
            return { result: { value: { ok: true, cleared: true, remaining: 0 } } };
          }
          if (expr.includes("composerTextLen") && expr.includes("findSubmitButtonForInput")) {
            return {
              result: {
                value: {
                  found: true,
                  disabled: false,
                  method: "explicit-local",
                  label: "Generate",
                  composerTextLen: hasPromptText ? 30 : 0,
                  hasBusy: clickedSend,
                  x: 900,
                  y: 600,
                },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    const rebuiltRes = await driver.generateImage({
      prompt: "Change color to emerald green",
      sessionMode: "refine",
      targetSessionUrl: "https://flow.google.com/project/deleted-404",
      parentAsset: {
        assetId: parentImg.assetId,
        mediaType: "image",
        prompt: "3D crystal cube",
        localPaths: [parentImgPath],
      },
      timeoutMs: 25000,
    });
    assert.equal(rebuiltRes.ok, true);
    assert.equal(rebuiltRes.fallbackRebuilt, true);
    assert.deepEqual(uploadedFiles, [parentImgPath]);

    // 4. Verify SKILL.md rules synced with session routing decision tree & confirmation tiers
    const skillText = await fsp.readFile(
      path.join(__dirname, "../common/flow-image-skill.md"),
      "utf8",
    );
    assert.match(skillText, /session_mode: "new"/);
    assert.match(skillText, /session_mode: "refine"/);
    assert.match(skillText, /session_mode: "branch"/);
    assert.match(skillText, /flow_history/);
    assert.match(skillText, /needs_credit_approval.*HARD GATE/i);

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("Hardening 1-3: flowmusic.app opens offscreen 新建侧边对话 via ≡ 对话 drawer, switches player via Library/new card without nudge, and flow_inspect prioritizes viewport & tail textSnippet", async () => {
  const vm = require("node:vm");
  const {
    buildNewProjectActionExpression,
    buildExtractMediaExpression,
    buildInteractiveSnapshotExpression,
    buildSnapshotMusicContextExpression,
  } = require("../common/flow-dom.cjs");

  // 1. Offscreen button[aria-label="新建侧边对话"] (rect.x < 0) -> clicks visible top-left "≡ 对话" drawer button -> clicks 新建侧边对话
  let drawerOpened = false;
  let newSideChatClicked = false;
  let pageHref = "https://www.flowmusic.app/session/old-session-111";
  const drawerToggle = {
    tagName: "BUTTON",
    isConnected: true,
    innerText: "≡ 对话",
    getAttribute: (k) => (k === "aria-label" ? "对话" : ""),
    getBoundingClientRect: () => ({ left: 16, top: 18, right: 86, bottom: 50, width: 70, height: 32 }),
    click() {
      drawerOpened = true;
    },
  };
  const newSideChatBtn = {
    tagName: "BUTTON",
    isConnected: true,
    innerText: "",
    getAttribute: (k) => (k === "aria-label" ? "新建侧边对话" : ""),
    getBoundingClientRect: () =>
      drawerOpened
        ? { left: 20, top: 72, right: 160, bottom: 108, width: 140, height: 36 }
        : { left: -240, top: 72, right: -100, bottom: 108, width: 140, height: 36 },
    click() {
      newSideChatClicked = true;
      pageHref = "https://www.flowmusic.app/";
    },
  };
  const np = await vm.runInNewContext(buildNewProjectActionExpression(), {
    window: { innerWidth: 1200, innerHeight: 820 },
    location: {
      get href() {
        return pageHref;
      },
      hostname: "www.flowmusic.app",
    },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes("button")) return [drawerToggle, newSideChatBtn];
        return [];
      },
    },
    setTimeout,
    Promise,
  });
  assert.equal(drawerOpened, true, "must click visible ≡ 对话 drawer when 新建侧边对话 is offscreen at x < 0");
  assert.equal(newSideChatClicked, true, "must click button[aria-label=新建侧边对话]");
  assert.equal(np.clicked, true);
  assert.equal(np.chatCleared, true);

  // 2. Right-hand Library top entry detection & clicking Library top entry to switch <audio> when refined chorus card arrives
  let activeAudioSrc = "https://media.flowmusic.app/clips/starlight-v1.m4a";
  let libraryClicked = false;
  const audioNode = {
    tagName: "AUDIO",
    isConnected: true,
    get src() {
      return activeAudioSrc;
    },
    get currentSrc() {
      return activeAudioSrc;
    },
    duration: 112.5,
    pause() {},
    getAttribute: (k) => (k === "src" ? activeAudioSrc : null),
  };
  const makeLibEntry = (text, onClick) => ({
    tagName: "DIV",
    isConnected: true,
    innerText: text,
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 820, top: 120, right: 1160, bottom: 184, width: 340, height: 64 }),
    querySelector: () => null,
    querySelectorAll: () => [],
    click() {
      onClick?.();
    },
  });
  const libV1 = makeLibEntry("星光余韵\n01:52");
  const libV2 = makeLibEntry("星光余韵\nReplaced chorus 0:30 to 0:48\n01:52", () => {
    libraryClicked = true;
    activeAudioSrc = "https://media.flowmusic.app/clips/starlight-v2.m4a";
  });

  const makeLibSandbox = (libNode) => ({
    window: { innerWidth: 1200, innerHeight: 820 },
    location: { href: "https://www.flowmusic.app/session/starlight", hostname: "www.flowmusic.app" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
    document: {
      body: { innerText: "星光余韵 Replaced chorus 0:30 to 0:48" },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel === "audio" || sel === "audio,video") return [audioNode];
        if (sel.includes("aside,section")) return [libNode];
        return [];
      },
    },
    setTimeout,
    Promise,
  });

  const baselineCtx = vm.runInNewContext(buildSnapshotMusicContextExpression(), makeLibSandbox(libV1));
  assert.match(baselineCtx.libraryTopSig, /星光余韵/);

  const refinedExtracted = await vm.runInNewContext(
    buildExtractMediaExpression("music", ["https://media.flowmusic.app/clips/starlight-v1.m4a"], {
      knownCardCount: 0,
      knownLibraryTopSig: baselineCtx.libraryTopSig,
      requireIdle: true,
    }),
    makeLibSandbox(libV2),
  );
  assert.equal(libraryClicked, true, "must click updated Library top entry when global <audio> is stuck on v1");
  assert.equal(refinedExtracted.found, true);
  assert.equal(refinedExtracted.downloadUrl, "https://media.flowmusic.app/clips/starlight-v2.m4a");

  // 3. flow_inspect prioritizes composer + viewport-visible elements over scrolled-off y < 0 history & keeps tail of textSnippet
  const oldOffscreenButtons = Array.from({ length: 70 }, (_, idx) => ({
    tagName: "BUTTON",
    isConnected: true,
    innerText: `Old History Button ${idx}`,
    attrs: {},
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    getBoundingClientRect: () => ({ left: 100, top: -900 + idx * 10, right: 220, bottom: -870 + idx * 10, width: 120, height: 30 }),
  }));
  const latestVisibleCardBtn = {
    tagName: "BUTTON",
    isConnected: true,
    innerText: "Latest Chorus Card Play",
    attrs: {},
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    getBoundingClientRect: () => ({ left: 180, top: 480, right: 380, bottom: 520, width: 200, height: 40 }),
  };
  const longHistoryText = `${"OLD_HEADER ".repeat(10)}${"ANCIENT_CHAT_LOG ".repeat(180)}LATEST_REFINED_CHORUS_READY`;
  const snap = vm.runInNewContext(buildInteractiveSnapshotExpression({ maxElements: 20 }), {
    window: { innerWidth: 1200, innerHeight: 820 },
    location: { href: "https://www.flowmusic.app/session/long-chat", hostname: "www.flowmusic.app" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      title: "Flow Music",
      body: { innerText: longHistoryText },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes('a[href]')) return [...oldOffscreenButtons, latestVisibleCardBtn];
        return [];
      },
    },
  });
  assert.equal(snap.elements.length, 20);
  assert.ok(
    snap.elements.some((el) => el.text === "Latest Chorus Card Play"),
    "viewport-visible latest button must never be truncated by 70 offscreen y<0 history buttons",
  );
  assert.match(snap.textSnippet, /LATEST_REFINED_CHORUS_READY/, "textSnippet must preserve latest conversation tail");
});

test("Hardening 4-5 + Concurrency: upload waits for enabled submit & retries once, dual slots run in parallel with serialized ledger, approval lease blocks cross-window collisions, and timeout recovery preserves parentAssetId", async () => {
  const { createStandaloneFlowDriver } = require("../common/flow-window-cdp.cjs");
  const { installNativeController: installMac } = require("../macos/native-controller.cjs");
  const { installNativeController: installWin } = require("../windows/native-controller.cjs");
  const vm = require("node:vm");

  // 1. Native controllers support independent dual hidden muted slots ("flow" + "flowmusic") & batched commands without dropping concurrent writes
  for (const [label, installer, globalKey] of [
    ["macOS", installMac, "__AGPAMacOSNativeIcons__"],
    ["Windows", installWin, "__AGPAWindowsNativeIcons__"],
  ]) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), `agpa-flow-dualslot-${label}-`));
    try {
      const requestFile = path.join(dir, "icon-req.json");
      const statusFile = path.join(dir, "icon-status.json");
      const flowRequestFile = path.join(dir, "flow-req.json");
      const flowStatusFile = path.join(dir, "flow-status.json");
      fs.writeFileSync(requestFile, JSON.stringify({ version: 1, choice: "antigravity" }));

      let flowWatchCb = null;
      const fakeFs = {
        ...fs,
        watchFile(file, _opts, fn) {
          if (file === flowRequestFile) flowWatchCb = fn;
        },
        unwatchFile(file) {
          if (file === flowRequestFile) flowWatchCb = null;
        },
      };
      const wins = [];
      function FakeBW(opts) {
        let visible = Boolean(opts.show);
        let muted = false;
        let url = "";
        const w = {
          opts,
          isDestroyed: () => false,
          isVisible: () => visible,
          isMinimized: () => false,
          show() { visible = true; },
          hide() { visible = false; },
          focus() {},
          restore() {},
          destroy() {},
          close() {},
          setIcon() {},
          loadURL(u) { url = u; },
          on() {},
          webContents: {
            setWindowOpenHandler() {},
            on() {},
            getURL: () => url,
            setAudioMuted(v) { muted = Boolean(v); },
            isAudioMuted: () => muted,
          },
        };
        wins.push(w);
        return w;
      }
      FakeBW.getAllWindows = () => [];
      const makeImg = () => ({ isEmpty: () => false, resize: () => makeImg(), toPNG: () => Buffer.from(TINY_PNG_BASE64, "base64"), addRepresentation() {}, setTemplateImage() {} });
      const ctx = {
        URL,
        setInterval: () => ({ unref() {} }),
        clearInterval() {},
        setTimeout: () => ({ unref() {} }),
        clearTimeout() {},
        process: {
          pid: 1001,
          resourcesPath: "/res",
          mainModule: {
            require: (n) => (n === "electron" ? { app: { dock: { setIcon() {} }, getVersion: () => "2.42.0", on() {}, removeListener() {} }, BrowserWindow: FakeBW, nativeImage: { createFromPath: () => makeImg(), createEmpty: () => makeImg() }, shell: { openExternal() {} } } : n === "node:fs" ? fakeFs : require(n)),
          },
        },
        options: { requestFile, statusFile, flowRequestFile, flowStatusFile, antigravityPng: "/a.png", geminiPng: "/g.png", nonce: "n2" },
      };
      vm.createContext(ctx);
      vm.runInContext(`(${installer.toString()}).call(null, options)`, ctx);

      // Deliver batched commands for both slots in one watchFile tick
      fs.writeFileSync(
        flowRequestFile,
        JSON.stringify({
          version: 1,
          seq: 2,
          action: "open",
          slot: "flowmusic",
          show: false,
          url: "https://www.flowmusic.app/",
          commands: [
            { seq: 1, action: "open", slot: "flow", show: false, url: "https://flow.google.com/", busy: true },
            { seq: 2, action: "open", slot: "flowmusic", show: false, url: "https://www.flowmusic.app/", busy: true },
          ],
        }),
      );
      flowWatchCb?.();
      assert.equal(wins.length, 2, `${label}: must create two isolated BrowserWindows for flow & flowmusic`);
      assert.equal(wins[0].webContents.isAudioMuted(), true);
      assert.equal(wins[1].webContents.isAudioMuted(), true);
      const st = JSON.parse(fs.readFileSync(flowStatusFile, "utf8"));
      assert.equal(st.slots.flow.open, true);
      assert.equal(st.slots.flow.url, "https://flow.google.com/");
      assert.equal(st.slots.flowmusic.open, true);
      assert.equal(st.slots.flowmusic.url, "https://www.flowmusic.app/");
      ctx[globalKey].destroy();
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }

  // 2. Dual-slot parallel execution + ledger write lock + approval lease + busy_queued + timeout recovery lineage + expected_session_url guardrail
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "agpa-flow-concur-"));
  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const profileDir = path.join(root, "profile");
  await fsp.mkdir(configDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.writeFile(path.join(profileDir, "DevToolsActivePort"), "44310\n/devtools/browser/cc\n");
  await fsp.writeFile(
    path.join(configDir, "macos-native-status.json"),
    JSON.stringify({ version: 1, active: true, flowWindowSupported: true, updatedAt: Date.now() }),
  );

  try {
    let activeParallel = 0;
    let maxParallel = 0;
    let releaseSlowFlow = null;
    let slowFlowEntered = null;
    const slowFlowEnteredPromise = new Promise((r) => {
      slowFlowEntered = r;
    });
    let mode = "parallel";

    const mgr = await createFlowImageManager({
      home,
      configDir,
      runtime: "/mock/node",
      enableIpc: false,
      invokeRenderer: async (action, payload) => {
        if (mode === "parallel") {
          activeParallel++;
          maxParallel = Math.max(maxParallel, activeParallel);
          await new Promise((r) => setTimeout(r, 80));
          activeParallel--;
          if (action === "generateImage") {
            return {
              ok: true,
              mediaType: "image",
              url: "https://flow.google.com/project/par-img",
              images: [{ base64: TINY_PNG_BASE64, mimeType: "image/png", width: 1024, height: 1024 }],
            };
          }
          if (action === "generateMusic") {
            return {
              ok: true,
              mediaType: "music",
              url: "https://www.flowmusic.app/session/par-music",
              media: [{ base64: Buffer.from("M4A_PAR").toString("base64"), mimeType: "audio/mp4", duration: 60 }],
            };
          }
        }
        if (mode === "approval") {
          if (action === "generateVideo") {
            return {
              ok: false,
              code: "needs_credit_approval",
              needsUserAction: true,
              canSelfDrive: true,
              sessionUrl: "https://flow.google.com/project/approval-slot",
              approvalPrompt: "要消耗 15 个点数，生成 1 个视频吗？",
              approveRef: "e10",
              rejectRef: "e11",
            };
          }
          if (action === "act" && payload.action === "click") {
            return { ok: true, action: "click", target: { ref: payload.ref } };
          }
          if (action === "generateImage") {
            return {
              ok: true,
              mediaType: "image",
              url: "https://flow.google.com/project/after-lease",
              images: [{ base64: TINY_PNG_BASE64, mimeType: "image/png", width: 1024, height: 1024 }],
            };
          }
        }
        if (mode === "timeout_recover") {
          if (action === "generateMusic") {
            return {
              ok: false,
              code: "timeout",
              canSelfDrive: true,
              sessionUrl: "https://www.flowmusic.app/session/par-music",
              canRecoverLatest: true,
              message: "Timed out",
            };
          }
          if (action === "act" && payload.action === "extract_media") {
            return {
              ok: true,
              mediaType: "music",
              url: "https://www.flowmusic.app/session/par-music",
              media: [{ base64: Buffer.from("M4A_RECOVERED_V2").toString("base64"), mimeType: "audio/mp4", duration: 62 }],
            };
          }
        }
        if (mode === "queue_full") {
          await new Promise((r) => {
            if (!releaseSlowFlow) {
              releaseSlowFlow = r;
              slowFlowEntered?.();
            } else {
              setTimeout(r, 20);
            }
          });
          return {
            ok: true,
            mediaType: "image",
            url: "https://flow.google.com/project/q-ok",
            images: [{ base64: TINY_PNG_BASE64, mimeType: "image/png", width: 512, height: 512 }],
          };
        }
        return { ok: true };
      },
    });
    await mgr.setEnabled(true);

    // 2A. Visual ("flow") and Music ("flowmusic") execute truly in parallel & both persist to ledger without race loss
    const [imgParRes, musParRes] = await Promise.all([
      mgr.handleRpc(
        "tools/call",
        { name: "flow_generate_image", arguments: { prompt: "Parallel glass sphere", output_path: path.join(root, "par.png") } },
        { peerId: "win-A" },
      ),
      mgr.handleRpc(
        "tools/call",
        { name: "flow_generate_music", arguments: { prompt: "Parallel synthwave", output_path: path.join(root, "par.m4a") } },
        { peerId: "win-B" },
      ),
    ]);
    assert.equal(imgParRes.isError, undefined);
    assert.equal(musParRes.isError, undefined);
    assert.equal(maxParallel, 2, "flow and flowmusic slots must run concurrently");
    const musPar = JSON.parse(musParRes.content[0].text);
    const ledgerAfterPar = JSON.parse(
      await fsp.readFile(path.join(configDir, "flow-image", "ledger.json"), "utf8"),
    );
    assert.equal(ledgerAfterPar.assets.length, 2, "serialized ledger lock must persist both concurrent assets");

    // 2B. Same-slot approval lease: Window A triggers needs_credit_approval -> Window B blocked with slot_waiting_approval -> Window A clicks reject -> Window B succeeds
    mode = "approval";
    const apRes = await mgr.handleRpc(
      "tools/call",
      { name: "flow_generate_video", arguments: { prompt: "Rotate glass sphere" } },
      { peerId: "win-A" },
    );
    assert.equal(apRes.isError, true);
    assert.equal(JSON.parse(apRes.content[0].text).code, "needs_credit_approval");

    const blockedRes = await mgr.handleRpc(
      "tools/call",
      { name: "flow_generate_image", arguments: { prompt: "Another project image", session_mode: "new" } },
      { peerId: "win-B" },
    );
    assert.equal(blockedRes.isError, true);
    assert.equal(JSON.parse(blockedRes.content[0].text).code, "slot_waiting_approval");

    // Release lease by clicking reject in Window A
    const rejectClick = await mgr.handleRpc(
      "tools/call",
      { name: "flow_act", arguments: { action: "click", ref: "e11", expected_session_url: "https://flow.google.com/project/approval-slot" } },
      { peerId: "win-A" },
    );
    assert.equal(rejectClick.isError, undefined);

    const afterLeaseRes = await mgr.handleRpc(
      "tools/call",
      { name: "flow_generate_image", arguments: { prompt: "Unblocked image", output_path: path.join(root, "unblocked.png") } },
      { peerId: "win-B" },
    );
    assert.equal(afterLeaseRes.isError, undefined);

    // 2C. Timeout recovery automatically inherits parentAssetId & prompt -> records version: 2
    mode = "timeout_recover";
    const toRefineRes = await mgr.handleRpc(
      "tools/call",
      {
        name: "flow_generate_music",
        arguments: {
          prompt: "Refine chorus brighter",
          session_mode: "refine",
          target_asset_id: musPar.assetId,
          output_path: path.join(root, "par.m4a"),
        },
      },
      { peerId: "win-B" },
    );
    assert.equal(toRefineRes.isError, true);
    assert.equal(JSON.parse(toRefineRes.content[0].text).code, "timeout");

    const recoveredActRes = await mgr.handleRpc(
      "tools/call",
      {
        name: "flow_act",
        arguments: {
          action: "extract_media",
          media_type: "music",
          expected_session_url: "https://www.flowmusic.app/session/par-music",
          output_path: path.join(root, "par.m4a"),
        },
      },
      { peerId: "win-B" },
    );
    assert.equal(recoveredActRes.isError, undefined);
    const recJson = JSON.parse(recoveredActRes.content[0].text);
    assert.equal(recJson.savedPath, path.join(root, "par-v2.m4a"));
    assert.equal(recJson.parentAssetId, musPar.assetId);
    assert.equal(recJson.version, 2);

    // 2D. Single-slot queue congestion (>= 2 active/queued) returns busy_queued immediately
    mode = "queue_full";
    const q1 = mgr.handleRpc("tools/call", { name: "flow_generate_image", arguments: { prompt: "Job 1" } }, { peerId: "win-1" });
    await slowFlowEnteredPromise;
    const q2 = mgr.handleRpc("tools/call", { name: "flow_generate_image", arguments: { prompt: "Job 2" } }, { peerId: "win-2" });
    await new Promise((r) => setTimeout(r, 30));
    const q3 = await mgr.handleRpc("tools/call", { name: "flow_generate_image", arguments: { prompt: "Job 3" } }, { peerId: "win-3" });
    assert.equal(q3.isError, true);
    assert.equal(JSON.parse(q3.content[0].text).code, "busy_queued");
    releaseSlowFlow?.();
    await Promise.all([q1, q2]);

    // 3. CDP Driver: expected_session_url returns sessionChanged on click mismatch; upload waits for submit button enabled & retries click once after attachment upload
    const refFile = path.join(root, "first-frame.png");
    await fsp.writeFile(refFile, Buffer.from(TINY_PNG_BASE64, "base64"));
    let disabledChecks = 0;
    let submitClickAttempts = 0;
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
              url: "https://flow.google.com/project/current-other",
              webSocketDebuggerUrl: "ws://127.0.0.1:44310/devtools/page/S1",
            },
          ];
        },
      }),
      connectCdp: async () => ({
        async call(method, params) {
          if (method === "DOM.setFileInputFiles" || method === "DOM.getDocument" || method === "DOM.requestNode") {
            return method === "DOM.requestNode" ? { nodeId: 88 } : { root: { nodeId: 1 } };
          }
          if (method === "Input.dispatchMouseEvent" && params.type === "mouseReleased" && params.x === 900) {
            submitClickAttempts++;
            return {};
          }
          if (method !== "Runtime.evaluate") return {};
          if (params.returnByValue === false) return { result: { objectId: "file-inp" } };
          const expr = params.expression || "";
          if (expr.includes("needsHostDownload") && expr.includes("detectCreditApproval")) {
            return {
              result: {
                value: {
                  found: false,
                  creditApproval: { needed: true, prompt: "要消耗 15 个点数，生成 1 个视频吗？" },
                  hasBusy: true,
                },
              },
            };
          }
          if (expr.includes("activeModes") && expr.includes("creditApproval")) {
            return {
              result: {
                value: {
                  url: "https://flow.google.com/project/current-other",
                  state: "ready",
                  creditApproval: { needed: true, approvalPrompt: "要消耗 15 个点数，生成 1 个视频吗？", approveRef: "e5", rejectRef: "e6" },
                  elements: [],
                  images: [],
                  media: [],
                },
              },
            };
          }
          if (expr.includes("needs_human_check") && !expr.includes("activeModes")) {
            return { result: { value: { state: "ready", url: "https://flow.google.com/project/current-other" } } };
          }
          if (expr.includes("isBenignTour")) return { result: { value: { dismissed: [] } } };
          if (expr.includes("data-agpa-flow-file-input") && expr.includes("slotRegex")) {
            return { result: { value: { hasFileInput: true, fileInputCount: 1, trigger: null } } };
          }
          if (expr.includes("removeBtns")) {
            return { result: { value: { count: 1, hasBusy: false } } };
          }
          if (expr.includes("findVideoThumbnailCards") && expr.includes("vthumb:")) {
            return { result: { value: [] } };
          }
          if (expr.includes("feedbackCount") && expr.includes("videoCount")) {
            return { result: { value: { feedbackCount: 0 } } };
          }
          if (expr.includes("scrollIntoView") && expr.includes("findPromptInputs")) {
            return { result: { value: { found: true, tag: "TEXTAREA", x: 500, y: 600 } } };
          }
          if (expr.includes("already-empty")) {
            return { result: { value: { ok: true, cleared: true, remaining: 0 } } };
          }
          if (expr.includes("composerTextLen") && expr.includes("findSubmitButtonForInput")) {
            disabledChecks++;
            // Simulate button disabled during upload decode for 2 polls, then first click doesn't clear composer (still decoding), retry click succeeds!
            if (disabledChecks <= 2) {
              return { result: { value: { found: true, disabled: true, method: "explicit-local", label: "arrow_forward", composerTextLen: 0, hasBusy: false, x: 900, y: 600 } } };
            }
            const cleared = submitClickAttempts >= 2;
            return {
              result: {
                value: {
                  found: true,
                  disabled: false,
                  method: "explicit-local",
                  label: "arrow_forward",
                  composerTextLen: cleared ? 0 : 42,
                  hasBusy: cleared,
                  x: 900,
                  y: 600,
                },
              },
            };
          }
          return { result: { value: null } };
        },
        close() {},
      }),
    });

    // Guardrail: click with mismatched expectedSessionUrl must NOT click stale ref
    const mismatchAct = await driver.act({
      action: "click",
      ref: "e5",
      expectedSessionUrl: "https://flow.google.com/project/old-expected",
    });
    assert.equal(mismatchAct.ok, false);
    assert.equal(mismatchAct.code, "sessionChanged");

    // Upload + transient disabled submit + single 800ms retry -> submits cleanly and reaches credit approval gate (zero submitNotConfirmed)
    const vidWithFrameRes = await driver.generateVideo({
      prompt: "Animate this frame smoothly",
      startFrameFile: refFile,
      videoMode: "frames_to_video",
      timeoutMs: 30000,
    });
    assert.equal(vidWithFrameRes.code, "needs_credit_approval");
    assert.equal(submitClickAttempts, 2, "must retry submit click once after 800ms when attachment is still settling");

    await mgr.close();
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});

test("Bugfix 1-2 + Viewport Zones: flowmusic side-chat SVG card & Library Today switch without nudge, Flow asset-picker overlay auto-dismisses & excludes modal thumbs, and flow_inspect preserves chat + Library top", async () => {
  const vm = require("node:vm");
  const {
    buildExtractMediaExpression,
    buildDismissAssetPickerOverlayExpression,
    buildCountAttachmentsExpression,
    buildInteractiveSnapshotExpression,
  } = require("../common/flow-dom.cjs");

  // 1. Bug 1: ?side=1 new session generates pure-SVG chat card《簡單的夢想》(2:57 • Bright acoustic Mandopop)
  //    while bottom <audio> is still on previous session's Starry Drift -> auto-switches to new clip without nudge!
  let currentAudio = "https://media.flowmusic.app/clips/starry-drift-old.m4a";
  let svgCardClicked = false;
  const chatInput = {
    tagName: "TEXTAREA",
    isConnected: true,
    value: "",
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 20, top: 720, right: 360, bottom: 770, width: 340, height: 50 }),
  };
  const svgPlayBtn = {
    tagName: "BUTTON",
    isConnected: true,
    innerText: "", // pure SVG icon without text or play_arrow
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 40, top: 340, right: 72, bottom: 372, width: 32, height: 32 }),
    click() {
      svgCardClicked = true;
      currentAudio = "https://media.flowmusic.app/clips/simple-dream-new.m4a";
    },
  };
  const sideChatCard = {
    tagName: "DIV",
    isConnected: true,
    innerText: "簡單的夢想\n2:57 • Bright acoustic Mandopop",
    getAttribute: () => "",
    closest: () => null,
    contains: (other) => other === svgPlayBtn,
    querySelector: (sel) => (sel.includes("button") ? svgPlayBtn : null),
    querySelectorAll: (sel) => (sel.includes("button") ? [svgPlayBtn] : []),
    getBoundingClientRect: () => ({ left: 24, top: 320, right: 350, bottom: 400, width: 326, height: 80 }),
    click() {
      svgCardClicked = true;
      currentAudio = "https://media.flowmusic.app/clips/simple-dream-new.m4a";
    },
  };
  const libHeaderToolbar = {
    tagName: "DIV",
    isConnected: true,
    innerText: "库\nToday",
    getAttribute: () => "",
    contains: () => false,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 420, top: 64, right: 1160, bottom: 110, width: 740, height: 46 }),
  };
  let libRowClicked = false;
  const libTodayNewRow = {
    tagName: "DIV",
    isConnected: true,
    innerText: "簡單的夢想\n2:57 • Bright acoustic Mandopop",
    getAttribute: () => "",
    contains: () => false,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 420, top: 130, right: 1160, bottom: 196, width: 740, height: 66 }),
    click() {
      libRowClicked = true;
      currentAudio = "https://media.flowmusic.app/clips/simple-dream-lib.m4a";
    },
  };
  const audioEl = {
    tagName: "AUDIO",
    isConnected: true,
    get src() {
      return currentAudio;
    },
    get currentSrc() {
      return currentAudio;
    },
    duration: 177.2,
    pause() {},
    getAttribute: (k) => (k === "src" ? currentAudio : null),
  };

  const extractedSideNew = await vm.runInNewContext(
    buildExtractMediaExpression("music", ["https://media.flowmusic.app/clips/starry-drift-old.m4a"], {
      knownCardCount: 0,
      knownPlayerTitle: "Starry Drift",
      trySwitchIfBusyEnded: true,
      requireIdle: true,
    }),
    {
      window: { innerWidth: 1200, innerHeight: 820 },
      location: { href: "https://www.flowmusic.app/session/new-side?side=1", hostname: "www.flowmusic.app" },
      URL,
      getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
      document: {
        body: { innerText: "簡單的夢想 2:57 • Bright acoustic Mandopop" },
        querySelectorAll(sel) {
          if (sel === "*") return [];
          if (sel === "audio" || sel === "audio,video") return [audioEl];
          if (sel.includes("textarea")) return [chatInput];
          if (sel.includes("article,section,div,li,button")) return [sideChatCard];
          if (sel.includes("aside,section,div,li")) return [libHeaderToolbar, libTodayNewRow];
          return [];
        },
      },
      setTimeout,
      Promise,
    },
  );
  assert.equal(svgCardClicked, true, "must detect and click pure-SVG duration card in ?side=1 chat");
  assert.equal(extractedSideNew.found, true);
  assert.equal(extractedSideNew.downloadUrl, "https://media.flowmusic.app/clips/simple-dream-new.m4a");

  // Also test Library fallback when chat has no card: ignores static "库 / Today" header and clicks Today's first real track row
  currentAudio = "https://media.flowmusic.app/clips/starry-drift-old.m4a";
  const extractedLibFallback = await vm.runInNewContext(
    buildExtractMediaExpression("music", ["https://media.flowmusic.app/clips/starry-drift-old.m4a"], {
      knownCardCount: 0,
      knownLibraryTopSig: "Starry Drift | 1:00",
      knownPlayerTitle: "Starry Drift",
      trySwitchIfBusyEnded: true,
      requireIdle: true,
    }),
    {
      window: { innerWidth: 1200, innerHeight: 820 },
      location: { href: "https://www.flowmusic.app/session/new-side?side=1", hostname: "www.flowmusic.app" },
      URL,
      getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
      document: {
        body: { innerText: "库 Today 簡單的夢想 2:57 • Bright acoustic Mandopop" },
        querySelectorAll(sel) {
          if (sel === "*") return [];
          if (sel === "audio" || sel === "audio,video") return [audioEl];
          if (sel.includes("textarea")) return [chatInput];
          if (sel.includes("aside,section,div,li")) return [libHeaderToolbar, libTodayNewRow];
          return [];
        },
      },
      setTimeout,
      Promise,
    },
  );
  assert.equal(libRowClicked, true, "must skip static Library header and click Today's top track row");
  assert.equal(extractedLibFallback.found, true);
  assert.equal(extractedLibFallback.downloadUrl, "https://media.flowmusic.app/clips/simple-dream-lib.m4a");

  // 2. Bug 2: Lingering "添加素材" modal overlay auto-dismisses via close button & its images are excluded from composer attachment count
  let overlayOpen = true;
  const assetModal = {
    tagName: "DIV",
    isConnected: true,
    innerText: "搜索资源 全部 上传媒体 添加到提示",
    parentElement: null,
    getAttribute: () => "dialog",
    getBoundingClientRect: () =>
      overlayOpen
        ? { left: 340, top: 110, right: 1120, bottom: 710, width: 780, height: 600 }
        : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
  };
  const modalThumb1 = {
    tagName: "IMG",
    isConnected: true,
    src: "https://flow.google.com/asb/MODAL_THUMB_1",
    currentSrc: "https://flow.google.com/asb/MODAL_THUMB_1",
    parentElement: assetModal,
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 480, top: 180, width: 64, height: 64 }),
  };
  const modalPreview = {
    tagName: "IMG",
    isConnected: true,
    src: "https://flow.google.com/asb/MODAL_PREVIEW",
    currentSrc: "https://flow.google.com/asb/MODAL_PREVIEW",
    parentElement: assetModal,
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 740, top: 220, width: 280, height: 280 }),
  };
  const composerBox = {
    tagName: "DIV",
    isConnected: true,
    innerText: "",
    parentElement: null,
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 400, top: 720, width: 660, height: 96 }),
  };
  const composerThumb = {
    tagName: "IMG",
    isConnected: true,
    src: "https://flow.google.com/asb/ATTACHED_START_FRAME",
    currentSrc: "https://flow.google.com/asb/ATTACHED_START_FRAME",
    parentElement: composerBox,
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 440, top: 736, width: 48, height: 48 }),
  };
  const closePickerBtn = {
    tagName: "BUTTON",
    isConnected: true,
    get innerText() {
      return overlayOpen ? "close" : "add";
    },
    parentElement: composerBox,
    getAttribute: (k) => (k === "aria-label" ? "在提示框中添加素材" : ""),
    getBoundingClientRect: () => ({ left: 416, top: 740, width: 32, height: 32 }),
    click() {
      overlayOpen = false;
    },
  };
  const flowPromptInput = {
    tagName: "TEXTAREA",
    isConnected: true,
    value: "Rotate diamond",
    parentElement: composerBox,
    getAttribute: () => "",
    getBoundingClientRect: () => ({ left: 480, top: 736, width: 460, height: 48 }),
  };
  composerBox.querySelectorAll = (sel) => {
    if (sel.includes("img")) return [composerThumb, modalThumb1, modalPreview];
    if (sel.includes("button")) return [closePickerBtn];
    return [];
  };

  // Before closing overlay, countAttachments must ignore modal thumbs and report exact count=1
  const attachSnap = vm.runInNewContext(buildCountAttachmentsExpression(), {
    window: { innerWidth: 1200, innerHeight: 820 },
    location: { href: "https://flow.google.com/project/vid-branch", hostname: "flow.google.com" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes("textarea")) return [flowPromptInput];
        return [];
      },
    },
  });
  assert.equal(attachSnap.count, 1, "must exclude asset-picker modal thumbnails from composer attachment count");

  // buildDismissAssetPickerOverlayExpression clicks close button and clears the modal
  const dismissRes = await vm.runInNewContext(buildDismissAssetPickerOverlayExpression(), {
    window: { innerWidth: 1200, innerHeight: 820 },
    location: { href: "https://flow.google.com/project/vid-branch", hostname: "flow.google.com" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      dispatchEvent() {},
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel === 'button,[role="button"]') return [closePickerBtn];
        if (sel.includes('[role="dialog"]')) return overlayOpen ? [assetModal] : [];
        return [];
      },
    },
    KeyboardEvent: function KeyboardEvent(type, opts) {
      return { type, ...opts };
    },
    setTimeout,
    Promise,
  });
  assert.equal(dismissRes.hadOverlay, true);
  assert.equal(dismissRes.dismissed, true);
  assert.equal(dismissRes.stillOpen, false);
  assert.equal(dismissRes.method, "close-button");

  // 3. Viewport zoning optimization: flow_inspect on flowmusic keeps composer + latest chat card + bottom player + Library TOP (not just bottom rows)
  const makeBtn = (text, rect) => ({
    tagName: "BUTTON",
    isConnected: true,
    innerText: text,
    attrs: {},
    getAttribute(k) {
      return this.attrs[k] || "";
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height }),
  });
  const chatLatestCardBtn = makeBtn("Chat Latest Song Card", { left: 40, top: 460, width: 260, height: 50 });
  const playerPlayBtn = makeBtn("Global Player Play", { left: 560, top: 760, width: 40, height: 40 });
  const libRowButtons = [];
  for (let row = 0; row < 12; row++) {
    const top = 120 + row * 52;
    for (let col = 0; col < 5; col++) {
      libRowButtons.push(
        makeBtn(`Lib Row ${row} Btn ${col}`, { left: 480 + col * 80, top, width: 64, height: 32 }),
      );
    }
  }
  const zoneSnap = vm.runInNewContext(buildInteractiveSnapshotExpression({ maxElements: 36 }), {
    window: { innerWidth: 1200, innerHeight: 820 },
    location: { href: "https://www.flowmusic.app/session/s1?side=1", hostname: "www.flowmusic.app" },
    URL,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    document: {
      title: "Flow Music",
      body: { innerText: "Chat Latest Song Card" },
      querySelectorAll(sel) {
        if (sel === "*") return [];
        if (sel.includes('a[href]')) {
          return [chatInput, chatLatestCardBtn, ...libRowButtons, playerPlayBtn];
        }
        if (sel.includes("textarea")) return [chatInput];
        return [];
      },
    },
  });
  assert.equal(zoneSnap.elements.length, 36);
  assert.ok(
    zoneSnap.elements.some((e) => e.text === "Chat Latest Song Card"),
    "flow_inspect must keep latest chat card inside viewport budget",
  );
  assert.ok(
    zoneSnap.elements.some((e) => e.text === "Global Player Play"),
    "flow_inspect must keep bottom global player controls",
  );
  assert.ok(
    zoneSnap.elements.some((e) => e.text === "Lib Row 0 Btn 0"),
    "flow_inspect must prioritize TOP Library row (Today's newest track) instead of bottom history rows",
  );
});
