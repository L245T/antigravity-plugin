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

test("formatFlowPrompt keeps prompt language and instructs direct image generation without text confirmation", () => {
  const {
    formatFlowPrompt,
    buildAutoNudgePrompt,
  } = require("../common/flow-dom.cjs");
  assert.equal(
    formatFlowPrompt({ prompt: "水晶质感奶龙爆笑的3D图", aspectRatio: "1:1" }),
    "请立即直接调用生图工具生成图片，无需文字确认，比例1:1：水晶质感奶龙爆笑的3D图",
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
      prompt: "クリスタル風の恐竜キャラクター",
      aspectRatio: "1:1",
    }),
    "確認不要で今すぐ画像を直接生成、アスペクト比1:1：クリスタル風の恐竜キャラクター",
  );
  assert.equal(
    formatFlowPrompt({ prompt: "Glass banana icon", aspectRatio: "1:1" }),
    "Generate an image directly right now without text confirmation, aspect ratio 1:1: Glass banana icon",
  );
  assert.match(buildAutoNudgePrompt("微距摄影桌面宠物"), /立即调用生图工具/);
  assert.match(buildAutoNudgePrompt("クリスタル風"), /今すぐ画像生成ツール/);
  assert.match(
    buildAutoNudgePrompt("Macro photo of desk pet"),
    /invoke the image generation tool right now/i,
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
    assert.match(insertedTexts[1], /立即调用生图工具直接生成图片/);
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
