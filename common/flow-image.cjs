"use strict";
const net = require("node:net");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { getPaths } = require("./platform-paths.cjs");
const { read, parse, atomic } = require("./computer-use.cjs");
const { peer, privateRead } = require("./companion-core.cjs");
const { targetMimeForPath } = require("./flow-dom.cjs");

const SERVER = "antigravity-plugin-google-flow";
const TOOLS = Object.freeze([
  "flow_generate_image",
  "flow_inspect",
  "flow_act",
  "flow_open_window",
  "flow_status",
]);
const ALLOWED_RATIOS = new Set(["1:1", "16:9", "9:16", "4:3", "3:4"]);
const ALLOWED_ACTIONS = new Set([
  "click",
  "fill",
  "press",
  "navigate",
  "wait",
  "extract_image",
]);
const RPC_METHODS = new Set([
  "initialize",
  "ping",
  "tools/list",
  "tools/call",
  "resources/list",
  "resources/templates/list",
  "prompts/list",
]);

const TOOL_DEFINITIONS = Object.freeze([
  {
    name: "flow_generate_image",
    description:
      "Generate an image via Google Flow (Nano Banana / Imagen) using the user's shared embedded Gemini browser session and Google Flow quota instead of Antigravity quota. Saves the generated image to disk and returns the saved absolute file path.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description:
            "Detailed image generation prompt written in the same language as the user's request by default (do not translate into English unless the user explicitly asks for English).",
        },
        output_path: {
          type: "string",
          description:
            "Optional absolute file path where the generated image should be saved (e.g. /path/to/image.png).",
        },
        aspect_ratio: {
          type: "string",
          enum: ["1:1", "16:9", "9:16", "4:3", "3:4"],
          description: "Optional target aspect ratio.",
        },
        model: {
          type: "string",
          description:
            "Optional model label to select inside Google Flow (e.g. Nano Banana).",
        },
        show_window: {
          type: "boolean",
          description:
            "If true, opens the embedded Google Flow window visibly while generating.",
        },
      },
      required: ["prompt"],
      additionalProperties: false,
    },
    annotations: {
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  {
    name: "flow_inspect",
    description:
      "Inspect the live Google Flow window when preset flow_generate_image fails or encounters a redesigned/interactive UI. Returns visible interactive elements with refs (e1, e2, ...), current composer/chat text, visible generated images, and an optional PNG screenshot path so the model can decide what to click or fill itself.",
    inputSchema: {
      type: "object",
      properties: {
        include_screenshot: {
          type: "boolean",
          description:
            "If true (default), saves a PNG screenshot of the Google Flow window and returns its file path for visual inspection.",
        },
        show_window: {
          type: "boolean",
          description: "If true, brings the Google Flow window to the foreground.",
        },
        max_elements: {
          type: "integer",
          description: "Maximum number of visible interactive elements to list (10-120, default 60).",
        },
      },
      additionalProperties: false,
    },
    annotations: {
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "flow_act",
    description:
      "Execute a model-chosen action inside the Google Flow window when preset flow_generate_image fails or requires choosing UI modes/options/buttons. Supports click, fill, press, navigate (Flow origins only), wait, and extract_image (downloads full-resolution image to disk).",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["click", "fill", "press", "navigate", "wait", "extract_image"],
          description: "Action to perform on the Google Flow page.",
        },
        ref: {
          type: "string",
          description: "Element ref from flow_inspect (e.g. 'e12') for click, fill, or press.",
        },
        text: {
          type: "string",
          description:
            "Visible text/label to match for click, or text to type for fill when value is omitted.",
        },
        value: {
          type: "string",
          description: "Text to enter when action is 'fill'.",
        },
        clear: {
          type: "boolean",
          description: "For 'fill', clear existing input text first (default true).",
        },
        x: {
          type: "number",
          description: "Optional viewport X coordinate for 'click' when ref/text is not used.",
        },
        y: {
          type: "number",
          description: "Optional viewport Y coordinate for 'click' when ref/text is not used.",
        },
        key: {
          type: "string",
          description: "Key or chord for 'press' (e.g. 'Enter', 'Meta+Enter', 'Escape').",
        },
        url: {
          type: "string",
          description: "Target Google Flow URL for 'navigate' (flow.google.com or labs.google only).",
        },
        ms: {
          type: "integer",
          description: "Milliseconds to wait (100-15000) when action is 'wait'.",
        },
        image_index: {
          type: "integer",
          description: "Optional 0-based image index from flow_inspect for 'extract_image'.",
        },
        output_path: {
          type: "string",
          description: "Optional absolute destination path when action is 'extract_image'.",
        },
        include_screenshot: {
          type: "boolean",
          description: "If true, saves a PNG screenshot after the action completes.",
        },
        show_window: {
          type: "boolean",
          description: "If true, shows the Google Flow window visibly.",
        },
      },
      required: ["action"],
      additionalProperties: false,
    },
    annotations: {
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  {
    name: "flow_open_window",
    description:
      "Open the embedded Google Flow window (sharing the signed-in Gemini session) inside Antigravity so the user can sign in, accept terms, complete verification, or inspect credits.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "flow_status",
    description:
      "Inspect the current state of the embedded Google Flow window and integration.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
]);

function locations(
  configDir = getPaths().configDir,
  platform = process.platform,
) {
  const directory = path.join(configDir, "flow-image");
  const digest = crypto
    .createHash("sha256")
    .update(configDir)
    .digest("hex")
    .slice(0, 24);
  const unixEndpoint = path.join(directory, "bridge.sock");
  return {
    directory,
    token: path.join(directory, "ipc-token"),
    stateFile: path.join(directory, "state.json"),
    outputsDir: path.join(directory, "outputs"),
    endpoint:
      platform === "win32"
        ? "\\\\.\\pipe\\antigravity-plugin-flow-" + digest
        : Buffer.byteLength(unixEndpoint) >= 96
          ? path.join(os.tmpdir(), "agpa-f-" + digest.slice(0, 16) + ".sock")
          : unixEndpoint,
  };
}

function extensionForMime(mimeType) {
  const m = String(mimeType || "").toLowerCase();
  if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
  if (m.includes("webp")) return ".webp";
  return ".png";
}

function sanitizeOutputPath(rawPath, outputsDir, mimeType, platform = process.platform) {
  const p = platform === "win32" ? path.win32 : path.posix;
  const ext = extensionForMime(mimeType);
  if (!rawPath) {
    return path.join(
      outputsDir,
      `flow-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`,
    );
  }
  if (
    typeof rawPath !== "string" ||
    rawPath.length > 4096 ||
    /[\x00-\x1f]/.test(rawPath) ||
    !p.isAbsolute(rawPath)
  ) {
    throw Error("output_path must be an absolute path.");
  }
  const normalized = path.resolve(rawPath);
  return path.extname(normalized) ? normalized : normalized + ext;
}

async function connectFlowIpc({
  configDir = getPaths().configDir,
  platform = process.platform,
  onClose = () => {},
} = {}) {
  const loc = locations(configDir, platform);
  const token = (await privateRead(loc.token)).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw Error("Google Flow bridge is unavailable. Enable it in Settings.");
  }
  const socket = net.createConnection(loc.endpoint);
  await new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("error", reject);
  });
  const p = peer(socket, () => {}, onClose);
  try {
    await p.request("auth", { token }, 5000);
  } catch (e) {
    p.close();
    throw e;
  }
  return p;
}

async function createFlowImageManager({
  configDir = getPaths().configDir,
  home = os.homedir(),
  runtime = process.execPath,
  platform = process.platform,
  invokeRenderer = async () => ({
    ok: false,
    code: "noWindow",
    message: "No active Antigravity window is attached.",
  }),
  onChange = () => {},
  enableIpc = true,
} = {}) {
  const loc = locations(configDir, platform);
  const mcpFile = path.join(home, ".gemini", "config", "mcp_config.json");
  const skillFile = path.join(
    home,
    ".gemini",
    "config",
    "skills",
    SERVER,
    "SKILL.md",
  );
  const mcpScript = path.join(__dirname, "flow-image-mcp.cjs");
  const skillTemplatePath = path.join(__dirname, "flow-image-skill.md");

  let state = { version: 1, enabled: false, skillHash: "" };
  let lastError = null;
  let closed = false;
  let mutation = Promise.resolve();
  let jobChain = Promise.resolve();
  let server = null;
  const peers = new Set();

  function mutate(fn) {
    const next = mutation.then(fn);
    mutation = next.catch(() => {});
    return next;
  }

  function owned(entry) {
    return (
      entry?.command === runtime &&
      Array.isArray(entry.args) &&
      entry.args.length === 1 &&
      entry.args[0] === mcpScript
    );
  }

  async function loadState() {
    try {
      const parsed = parse(await read(loc.stateFile));
      if (parsed.version === 1) {
        state = {
          version: 1,
          enabled: parsed.enabled === true,
          skillHash: typeof parsed.skillHash === "string" ? parsed.skillHash : "",
        };
      }
    } catch {}
  }

  async function saveState(next) {
    await fs.mkdir(loc.directory, { recursive: true, mode: 0o700 });
    await atomic(loc.stateFile, JSON.stringify(next, null, 2) + "\n");
    state = next;
  }

  async function syncMcp(enabled) {
    for (let i = 0; ; i++) {
      try {
        const previous = await read(mcpFile);
        const data = parse(previous);
        if (
          data.mcpServers !== undefined &&
          (!data.mcpServers ||
            typeof data.mcpServers !== "object" ||
            Array.isArray(data.mcpServers))
        ) {
          throw Error("invalidConfig");
        }
        data.mcpServers ||= {};
        const current = data.mcpServers[SERVER];
        if (current && !owned(current)) throw Error("serverConflict");
        if (enabled) {
          data.mcpServers[SERVER] = {
            command: runtime,
            args: [mcpScript],
            env: { ELECTRON_RUN_AS_NODE: "1" },
            disabled: false,
            enabledTools: [...TOOLS],
          };
        } else {
          delete data.mcpServers[SERVER];
        }
        const text = JSON.stringify(data, null, 2) + "\n";
        if (text !== previous) await atomic(mcpFile, text, previous);
        return;
      } catch (e) {
        if ((e.code !== "EEXIST" && e.message !== "configChanged") || i >= 4) {
          throw e;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  }

  async function syncSkill(enabled) {
    const template = await read(skillTemplatePath);
    const templateHash = crypto
      .createHash("sha256")
      .update(template)
      .digest("hex");
    const existing = await read(skillFile);
    if (enabled) {
      if (
        existing &&
        existing !== template &&
        state.skillHash &&
        crypto.createHash("sha256").update(existing).digest("hex") !==
          state.skillHash
      ) {
        throw Error("skillConflict");
      }
      await atomic(skillFile, template, existing);
      return templateHash;
    }
    if (
      existing &&
      state.skillHash &&
      crypto.createHash("sha256").update(existing).digest("hex") ===
        state.skillHash
    ) {
      await fs.rm(skillFile, { force: true });
      await fs.rmdir(path.dirname(skillFile)).catch(() => {});
    }
    return "";
  }

  async function getStatus() {
    let registered = false;
    let conflict = false;
    let skillReady = false;
    try {
      const data = parse(await read(mcpFile));
      const cur = data.mcpServers?.[SERVER];
      conflict = Boolean(cur && !owned(cur));
      registered = Boolean(cur && owned(cur) && cur.disabled !== true);
    } catch {}
    try {
      const existing = await read(skillFile);
      skillReady = Boolean(existing.trim());
    } catch {}
    return {
      enabled: state.enabled && registered,
      registered,
      skillReady,
      conflict,
      error: lastError || (conflict ? "serverConflict" : null),
      serverName: SERVER,
    };
  }

  async function setEnabled(enabled) {
    return mutate(async () => {
      lastError = null;
      const target = Boolean(enabled);
      try {
        const skillHash = await syncSkill(target);
        await syncMcp(target);
        await saveState({ version: 1, enabled: target, skillHash });
        onChange();
      } catch (e) {
        lastError = /^[a-zA-Z]+$/.test(e?.message || "")
          ? e.message
          : "operationFailed";
        onChange();
        throw e;
      }
      return getStatus();
    });
  }

  async function openWindow() {
    return invokeRenderer("open", {});
  }

  async function saveDiagnosticScreenshot(base64, prefix = "flow-inspect") {
    if (!base64 || typeof base64 !== "string") return "";
    try {
      await fs.mkdir(loc.outputsDir, { recursive: true });
      const file = path.join(
        loc.outputsDir,
        `${prefix}-${Date.now()}-${crypto.randomBytes(2).toString("hex")}.png`,
      );
      await fs.writeFile(file, Buffer.from(base64, "base64"));
      // Keep diagnostic screenshots bounded (latest 12) without touching generated images.
      const entries = (await fs.readdir(loc.outputsDir).catch(() => []))
        .filter((f) => /^flow-(?:inspect|error|act)-\d+/.test(f))
        .sort();
      if (entries.length > 12) {
        for (const stale of entries.slice(0, entries.length - 12)) {
          await fs.rm(path.join(loc.outputsDir, stale), { force: true }).catch(() => {});
        }
      }
      return file;
    } catch {
      return "";
    }
  }

  async function handleToolCall(name, args = {}) {
    if (!state.enabled) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Google Flow image generation is currently disabled in Antigravity Plugin settings.",
          },
        ],
      };
    }
    if (name === "flow_open_window") {
      const res = await invokeRenderer("open", {});
      return {
        isError: !res?.ok,
        content: [
          {
            type: "text",
            text: res?.ok
              ? `Opened Google Flow window inside Antigravity (${res.url || "https://flow.google.com/"}).`
              : res?.message || "Could not open Google Flow window.",
          },
        ],
      };
    }
    if (name === "flow_status") {
      const [mgr, renderer] = await Promise.all([
        getStatus(),
        invokeRenderer("status", {}).catch(() => null),
      ]);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ ...mgr, renderer }, null, 2),
          },
        ],
      };
    }
    if (name === "flow_inspect") {
      const res = await invokeRenderer("inspect", {
        includeScreenshot: args?.include_screenshot !== false,
        showWindow: Boolean(args?.show_window),
        maxElements: Number(args?.max_elements) || 60,
      });
      if (!res?.ok) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: res?.message || "Could not inspect Google Flow window.",
            },
          ],
        };
      }
      const screenshotPath = await saveDiagnosticScreenshot(
        res.screenshotBase64,
        "flow-inspect",
      );
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                ok: true,
                standalone: Boolean(res.standalone),
                ...(screenshotPath ? { screenshotPath } : {}),
                pageSnapshot: res.pageSnapshot || null,
              },
              null,
              2,
            ),
          },
        ],
      };
    }
    if (name === "flow_act") {
      const action = String(args?.action || "").trim();
      if (!ALLOWED_ACTIONS.has(action)) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "action must be one of click, fill, press, navigate, wait, extract_image.",
            },
          ],
        };
      }
      const runAct = async () => {
        const res = await invokeRenderer("act", {
          action,
          ref: typeof args?.ref === "string" ? args.ref.slice(0, 32) : "",
          text: typeof args?.text === "string" ? args.text.slice(0, 4000) : "",
          value: typeof args?.value === "string" ? args.value.slice(0, 4000) : undefined,
          clear: args?.clear !== false,
          x: typeof args?.x === "number" ? args.x : undefined,
          y: typeof args?.y === "number" ? args.y : undefined,
          key: typeof args?.key === "string" ? args.key.slice(0, 40) : "",
          url: typeof args?.url === "string" ? args.url.slice(0, 2000) : "",
          ms: typeof args?.ms === "number" ? args.ms : undefined,
          imageIndex: Number.isInteger(args?.image_index) ? args.image_index : null,
          targetMime: targetMimeForPath(args?.output_path),
          includeScreenshot: Boolean(args?.include_screenshot),
          showWindow: Boolean(args?.show_window),
        });
        if (action === "extract_image") {
          if (!res?.ok || !Array.isArray(res.images) || !res.images.length) {
            const screenshotPath = await saveDiagnosticScreenshot(
              res?.screenshotBase64,
              "flow-error",
            );
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    {
                      ok: false,
                      code: res?.code || "noImageFound",
                      message:
                        res?.message || "No generated image found on Google Flow.",
                      ...(screenshotPath ? { screenshotPath } : {}),
                      ...(res?.pageSnapshot ? { pageSnapshot: res.pageSnapshot } : {}),
                    },
                    null,
                    2,
                  ),
                },
              ],
            };
          }
          const first = res.images[0];
          const dest = sanitizeOutputPath(
            args?.output_path,
            loc.outputsDir,
            first.mimeType,
            platform,
          );
          await fs.mkdir(path.dirname(dest), { recursive: true });
          const bytes = Buffer.from(first.base64, "base64");
          await fs.writeFile(dest, bytes);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    savedPath: dest,
                    mimeType: first.mimeType,
                    width: first.width,
                    height: first.height,
                    bytes: bytes.length,
                    source: "google-flow",
                  },
                  null,
                  2,
                ),
              },
            ],
          };
        }
        const screenshotPath = await saveDiagnosticScreenshot(
          res?.screenshotBase64,
          "flow-act",
        );
        const { screenshotBase64: _drop, ...clean } = res || {};
        return {
          ...(res?.ok ? {} : { isError: true }),
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  ...clean,
                  ...(screenshotPath ? { screenshotPath } : {}),
                },
                null,
                2,
              ),
            },
          ],
        };
      };
      const queued = jobChain.then(runAct, runAct);
      jobChain = queued.catch(() => {});
      return queued;
    }
    if (name === "flow_generate_image") {
      const prompt = String(args?.prompt || "").trim();
      if (!prompt) {
        return {
          isError: true,
          content: [{ type: "text", text: "prompt is required." }],
        };
      }
      if (args?.aspect_ratio && !ALLOWED_RATIOS.has(args.aspect_ratio)) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "aspect_ratio must be one of 1:1, 16:9, 9:16, 4:3, 3:4.",
            },
          ],
        };
      }
      const runJob = async () => {
        const res = await invokeRenderer("generateImage", {
          prompt,
          aspectRatio: args?.aspect_ratio || "",
          model: typeof args?.model === "string" ? args.model.slice(0, 80) : "",
          showWindow: Boolean(args?.show_window),
          targetMime: targetMimeForPath(args?.output_path),
          count: 1,
          timeoutMs: 120000,
        });
        if (!res?.ok || !Array.isArray(res.images) || !res.images.length) {
          const screenshotPath = await saveDiagnosticScreenshot(
            res?.screenshotBase64,
            "flow-error",
          );
          if (res?.pageSnapshot || screenshotPath || res?.canSelfDrive) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    {
                      ok: false,
                      code: res?.code || "generationFailed",
                      needsUserAction: Boolean(res?.needsUserAction),
                      canSelfDrive: Boolean(res?.canSelfDrive),
                      message:
                        res?.message ||
                        "Google Flow image generation did not produce an image.",
                      ...(screenshotPath ? { screenshotPath } : {}),
                      ...(res?.pageSnapshot ? { pageSnapshot: res.pageSnapshot } : {}),
                    },
                    null,
                    2,
                  ),
                },
              ],
            };
          }
          return {
            isError: true,
            content: [
              {
                type: "text",
                text:
                  res?.message ||
                  "Google Flow image generation did not produce an image.",
              },
            ],
          };
        }
        const first = res.images[0];
        const dest = sanitizeOutputPath(
          args?.output_path,
          loc.outputsDir,
          first.mimeType,
          platform,
        );
        await fs.mkdir(path.dirname(dest), { recursive: true });
        const bytes = Buffer.from(first.base64, "base64");
        await fs.writeFile(dest, bytes);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  savedPath: dest,
                  mimeType: first.mimeType,
                  width: first.width,
                  height: first.height,
                  bytes: bytes.length,
                  source: "google-flow",
                },
                null,
                2,
              ),
            },
          ],
        };
      };
      const queued = jobChain.then(runJob, runJob);
      jobChain = queued.catch(() => {});
      return queued;
    }
    throw Error("Unknown tool: " + name);
  }

  async function handleRpc(method, params) {
    if (!RPC_METHODS.has(method)) throw Error("Unsupported MCP method.");
    if (method === "initialize") {
      return {
        protocolVersion:
          typeof params?.protocolVersion === "string"
            ? params.protocolVersion
            : "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: {
          name: SERVER,
          version: require("./versions.cjs").suite,
        },
      };
    }
    if (method === "ping") return {};
    if (method === "tools/list") return { tools: TOOL_DEFINITIONS };
    if (method === "resources/list") return { resources: [] };
    if (method === "resources/templates/list") return { resourceTemplates: [] };
    if (method === "prompts/list") return { prompts: [] };
    if (method === "tools/call") {
      return handleToolCall(params?.name, params?.arguments);
    }
    return {};
  }

  await loadState();
  // Ensure MCP registration and unmodified Skill stay in sync with persisted enabled toggle on startup.
  if (state.enabled) {
    await syncMcp(true).catch(() => {});
    try {
      const nextSkillHash = await syncSkill(true);
      if (nextSkillHash && nextSkillHash !== state.skillHash) {
        await saveState({ ...state, skillHash: nextSkillHash });
      }
    } catch {}
  }

  if (enableIpc) {
    await fs.mkdir(loc.directory, { recursive: true, mode: 0o700 });
    const token = crypto.randomBytes(32).toString("hex");
    await fs.writeFile(loc.token, token + "\n", { mode: 0o600 });
    if (platform !== "win32") {
      await fs.rm(loc.endpoint, { force: true }).catch(() => {});
    }
    server = net.createServer((socket) => {
      let authed = false;
      const p = peer(
        socket,
        async (message) => {
          if (!message || typeof message !== "object") return;
          if (!authed) {
            if (
              message.action === "auth" &&
              typeof message.value?.token === "string" &&
              message.value.token.length === token.length &&
              crypto.timingSafeEqual(
                Buffer.from(message.value.token),
                Buffer.from(token),
              )
            ) {
              authed = true;
              p.send({ reply: message.id, result: { ok: true } });
            } else {
              p.send({ reply: message.id, error: "Unauthorized." });
              p.close();
            }
            return;
          }
          if (message.action === "rpc") {
            try {
              const result = await handleRpc(
                message.value?.method,
                message.value?.params,
              );
              p.send({ reply: message.id, result });
            } catch (e) {
              p.send({
                reply: message.id,
                error: e?.message || "Flow RPC failed.",
              });
            }
          }
        },
        () => peers.delete(p),
      );
      peers.add(p);
    });
    const maxListenAttempts = platform === "win32" ? 10 : 1;
    for (let attempt = 1; ; attempt++) {
      try {
        await new Promise((resolve, reject) => {
          const onError = (err) => {
            server.off("listening", onListening);
            reject(err);
          };
          const onListening = () => {
            server.off("error", onError);
            resolve();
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
        ) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    if (platform !== "win32") {
      await fs.chmod(loc.endpoint, 0o600).catch(() => {});
    }
  }

  async function close() {
    if (closed) return;
    closed = true;
    for (const p of peers) p.close();
    peers.clear();
    if (server) {
      await Promise.race([
        new Promise((r) => server.close(() => r())),
        new Promise((r) => setTimeout(r, 1500).unref?.()),
      ]);
      server = null;
    }
    if (enableIpc && platform !== "win32") {
      await fs.rm(loc.endpoint, { force: true }).catch(() => {});
    }
  }

  return {
    SERVER,
    TOOLS,
    status: getStatus,
    setEnabled,
    openWindow,
    handleRpc,
    close,
    paths: { ...loc, mcpFile, skillFile, mcpScript },
  };
}

module.exports = {
  SERVER,
  TOOLS,
  TOOL_DEFINITIONS,
  locations,
  sanitizeOutputPath,
  connectFlowIpc,
  createFlowImageManager,
};
