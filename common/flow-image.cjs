"use strict";
const net = require("node:net");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { getPaths } = require("./platform-paths.cjs");
const { read, parse, atomic } = require("./computer-use.cjs");
const { peer, privateRead } = require("./companion-core.cjs");
const {
  targetMimeForPath,
  normalizeImageCount,
  ALLOWED_IMAGE_EDIT_MODES,
  ALLOWED_VIDEO_MODES,
  ALLOWED_SESSION_MODES,
  normalizeImageEditMode,
  normalizeVideoMode,
  normalizeSessionMode,
} = require("./flow-dom.cjs");

const SERVER = "antigravity-plugin-google-flow";
const BASE_TOOLS = Object.freeze([
  "flow_inspect",
  "flow_act",
  "flow_open_window",
  "flow_status",
  "flow_history",
]);
const FEATURE_TOOL_MAP = Object.freeze({
  image: "flow_generate_image",
  video: "flow_generate_video",
  audio: "flow_generate_music",
});
const DEFAULT_FEATURES = Object.freeze({
  image: true,
  video: true,
  audio: true,
});
const TOOLS = Object.freeze([
  "flow_generate_image",
  "flow_generate_video",
  "flow_generate_music",
  ...BASE_TOOLS,
]);
function normalizeFeatures(raw) {
  return {
    image: raw?.image !== false,
    video: raw?.video !== false,
    audio: raw?.audio !== false,
  };
}
function enabledToolsForFeatures(features) {
  const f = normalizeFeatures(features);
  const out = [];
  if (f.image) out.push(FEATURE_TOOL_MAP.image);
  if (f.video) out.push(FEATURE_TOOL_MAP.video);
  if (f.audio) out.push(FEATURE_TOOL_MAP.audio);
  return [...out, ...BASE_TOOLS];
}
function renderSkillForFeatures(template, features) {
  const f = normalizeFeatures(features);
  const enabledNames = [
    f.image ? "images (`flow_generate_image`)" : null,
    f.video ? "videos (`flow_generate_video`)" : null,
    f.audio ? "music/audio (`flow_generate_music`)" : null,
  ].filter(Boolean);
  const disabledNames = [
    !f.image ? "images (`flow_generate_image`)" : null,
    !f.video ? "videos (`flow_generate_video`)" : null,
    !f.audio ? "music/audio (`flow_generate_music`)" : null,
  ].filter(Boolean);
  const statusBlock =
    "\n## Active Media Toggles (Configured in Settings)\n" +
    `- Enabled: ${enabledNames.length ? enabledNames.join(", ") : "none (enable at least one media type in Settings -> Google Flow)"}\n` +
    (disabledNames.length
      ? `- Disabled (do NOT invoke these tools unless re-enabled by the user): ${disabledNames.join(", ")}\n`
      : "");
  if (disabledNames.length === 0) return template;
  return template.trimEnd() + "\n" + statusBlock;
}
const ALLOWED_RATIOS = new Set(["1:1", "16:9", "9:16", "4:3", "3:4"]);
const ALLOWED_PROMPT_MODES = new Set(["passthrough", "rewrite"]);
const ALLOWED_MEDIA_TYPES = new Set(["image", "video", "music"]);
const ALLOWED_IMAGE_EDIT_MODE_SET = new Set(ALLOWED_IMAGE_EDIT_MODES);
const ALLOWED_VIDEO_MODE_SET = new Set(ALLOWED_VIDEO_MODES);
const ALLOWED_SESSION_MODE_SET = new Set(ALLOWED_SESSION_MODES);
const ALLOWED_SESSION_ORIGINS = new Set([
  "https://flow.google.com",
  "https://labs.google",
  "https://www.flowmusic.app",
  "https://flowmusic.app",
  "https://flowmusic.google",
]);
const ALLOWED_UPLOAD_SLOTS = new Set([
  "reference",
  "start_frame",
  "end_frame",
  "ingredients",
  "media",
]);
const ALLOWED_SCROLL_DIRECTIONS = new Set(["down", "up", "top", "bottom"]);
const ALLOWED_ACTIONS = new Set([
  "click",
  "fill",
  "press",
  "navigate",
  "wait",
  "scroll",
  "new_project",
  "upload_files",
  "extract_image",
  "extract_media",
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
      "Generate or edit images via Google Flow (Nano Banana / Imagen) using the user's shared embedded Gemini browser session and Google Flow quota instead of Antigravity quota. Supports text-to-image, image-to-image / local reference image editing, style/character reference, and upscaling. Before calling, confirm with the user whether to use built-in shared-session Google Flow and whether to rewrite/refine the prompt or pass their original prompt through verbatim (prompt_mode).",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description:
            "Image generation or editing prompt written in the same language as the user's request by default (or the exact user prompt when prompt_mode is 'passthrough').",
        },
        prompt_mode: {
          type: "string",
          enum: ["passthrough", "rewrite"],
          description:
            "Whether to pass the prompt verbatim to Google Flow ('passthrough') or apply direct-generation guidance ('rewrite', default).",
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
        count: {
          type: "integer",
          minimum: 1,
          maximum: 4,
          description:
            "Optional number of images to generate (1-4). Defaults to 1 unless the user explicitly asks for multiple images.",
        },
        reference_images: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 4,
          description:
            "Optional absolute local file paths (1-4 images: .png, .jpg, .jpeg, .webp) to upload as reference/input images for image-to-image editing, style/character consistency, or upscaling.",
        },
        edit_mode: {
          type: "string",
          enum: ["generate", "edit", "style_reference", "character_reference", "upscale"],
          description:
            "Optional image workflow preset: 'generate' (default text-to-image), 'edit' (image-to-image/inpaint/background change, auto-selected when reference_images is provided), 'style_reference', 'character_reference', or 'upscale'.",
        },
        new_project: {
          type: "boolean",
          description:
            "Legacy alias for session_mode: 'new'. If true, starts a fresh Google Flow project/session before generating.",
        },
        session_mode: {
          type: "string",
          enum: ["auto", "new", "refine", "branch"],
          description:
            "Session routing mode: 'new' (fresh project/session), 'refine' (in-place edit of target_asset_id/session_url or current session), 'branch' (derive/reuse theme or cross-modal relay), or 'auto' (default: infers 'refine' when target_asset_id/session_url is set).",
        },
        target_asset_id: {
          type: "string",
          description:
            "Optional historical assetId from flow_history or a prior result to refine, branch from, or roll back to (works even after the window was closed or switched).",
        },
        session_url: {
          type: "string",
          description:
            "Optional explicit Google Flow project/session URL (flow.google.com, labs.google, or www.flowmusic.app) to navigate to directly.",
        },
        overwrite: {
          type: "boolean",
          description:
            "Default false. When false and output_path already exists, automatically saves to an incremented version path (e.g. name-v2.png) instead of overwriting the previous version.",
        },
        show_window: {
          type: "boolean",
          description:
            "Default false (runs hidden in the background). Only set true if the user explicitly asks to pop open the full Google Flow window.",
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
    name: "flow_generate_video",
    description:
      "Generate videos via Google Flow (Veo 3 / 3.1) using the user's shared embedded Gemini browser session and Google Flow quota. Supports text-to-video, image-to-video / frames-to-video (start frame + optional end frame), ingredients-to-video (up to 3 reference images for character/object/style consistency), clip extension, camera motion, and native audio. Before calling, confirm with the user whether to use built-in shared-session Google Flow and whether to rewrite/refine the prompt or pass their original prompt through verbatim (prompt_mode).",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description:
            "Video generation prompt in the user's language (or the exact original prompt when prompt_mode is 'passthrough').",
        },
        prompt_mode: {
          type: "string",
          enum: ["passthrough", "rewrite"],
          description:
            "Whether to pass the prompt verbatim ('passthrough') or apply direct-generation guidance ('rewrite', default).",
        },
        mode: {
          type: "string",
          enum: ["text_to_video", "frames_to_video", "ingredients_to_video", "extend"],
          description:
            "Optional video workflow preset: 'text_to_video' (default), 'frames_to_video' (auto-selected when start_frame_path/end_frame_path is provided), 'ingredients_to_video' (auto-selected when reference_images is provided), or 'extend' (continue/extend the current clip).",
        },
        start_frame_path: {
          type: "string",
          description:
            "Optional absolute local image path (.png, .jpg, .jpeg, .webp) for the starting frame (image-to-video / frames-to-video).",
        },
        end_frame_path: {
          type: "string",
          description:
            "Optional absolute local image path (.png, .jpg, .jpeg, .webp) for the ending frame (frames-to-video transition).",
        },
        reference_images: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 3,
          description:
            "Optional absolute local image paths (1-3 images) uploaded as Ingredients-to-Video assets to keep character/product/style consistency.",
        },
        camera_motion: {
          type: "string",
          description:
            "Optional camera movement guidance (e.g. 'slow zoom in', 'pan left', 'orbit', 'dolly forward', 'static').",
        },
        with_audio: {
          type: "boolean",
          description:
            "Optional toggle for Veo synchronized native audio/dialogue (true = include audio, false = silent).",
        },
        output_path: {
          type: "string",
          description:
            "Optional absolute file path where the generated video should be saved (.mp4, .webm, or .mov).",
        },
        aspect_ratio: {
          type: "string",
          enum: ["1:1", "16:9", "9:16", "4:3", "3:4"],
          description: "Optional target aspect ratio.",
        },
        duration: {
          type: "string",
          description: "Optional target duration label (e.g. '5s', '8s').",
        },
        model: {
          type: "string",
          description: "Optional video model label inside Google Flow (e.g. Veo 3).",
        },
        new_project: {
          type: "boolean",
          description:
            "Legacy alias for session_mode: 'new'. If true, starts a fresh Google Flow project/session before generating.",
        },
        session_mode: {
          type: "string",
          enum: ["auto", "new", "refine", "branch"],
          description:
            "Session routing mode: 'new' (fresh project), 'refine' (continue/extend/edit target_asset_id or current session), 'branch' (e.g. image-to-video relay from a target_asset_id), or 'auto' (default).",
        },
        target_asset_id: {
          type: "string",
          description:
            "Optional historical assetId from flow_history or a prior result to refine, extend, or branch from.",
        },
        session_url: {
          type: "string",
          description:
            "Optional explicit Google Flow project/session URL to navigate to directly.",
        },
        overwrite: {
          type: "boolean",
          description:
            "Default false. When false and output_path already exists, automatically saves to an incremented version path (e.g. clip-v2.mp4).",
        },
        show_window: {
          type: "boolean",
          description:
            "Default false (runs hidden in the background). Only set true if the user explicitly asks to pop open the full Google Flow window.",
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
    name: "flow_generate_music",
    description:
      "Generate music or audio via Google Flow Music (https://www.flowmusic.app/, Lyria 4) using the user's shared embedded Gemini browser session and Google Flow quota. Supports style/BPM guidance, instrumental vs. vocal control, custom lyrics, and optional reference media. Before calling, confirm with the user whether to use built-in shared-session Google Flow and whether to rewrite/refine the prompt or pass their original prompt through verbatim (prompt_mode).",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description:
            "Music generation prompt in the user's language (or the exact original prompt when prompt_mode is 'passthrough').",
        },
        prompt_mode: {
          type: "string",
          enum: ["passthrough", "rewrite"],
          description:
            "Whether to pass the prompt verbatim ('passthrough') or apply direct-generation guidance ('rewrite', default).",
        },
        instrumental: {
          type: "boolean",
          description:
            "Optional toggle: true for instrumental-only (no vocals), false for vocals included.",
        },
        style: {
          type: "string",
          description:
            "Optional genre, mood, instrumentation, or BPM guidance (e.g. 'cinematic synth, 118 BPM, energetic').",
        },
        lyrics: {
          type: "string",
          description: "Optional custom lyrics text when generating vocal music.",
        },
        reference_media: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 2,
          description:
            "Optional absolute local file paths (1-2 image/audio/video files) to upload as reference inspiration or video soundtrack context.",
        },
        output_path: {
          type: "string",
          description:
            "Optional absolute file path where the generated music/audio should be saved (.mp3, .wav, .ogg, .m4a, or .aac).",
        },
        duration: {
          type: "string",
          description: "Optional target duration label (e.g. '30s', '60s').",
        },
        model: {
          type: "string",
          description: "Optional audio/music model label inside Google Flow.",
        },
        new_project: {
          type: "boolean",
          description:
            "Legacy alias for session_mode: 'new'. If true, opens a fresh Flow Music chat/session before generating.",
        },
        session_mode: {
          type: "string",
          enum: ["auto", "new", "refine", "branch"],
          description:
            "Session routing mode: 'new' (fresh song in a blank Flow Music chat), 'refine' (in-place modification of target_asset_id/session_url keeping unmentioned melody/structure), 'branch' (new session inheriting style from target_asset_id without mixing old melody), or 'auto' (default).",
        },
        target_asset_id: {
          type: "string",
          description:
            "Optional historical music assetId from flow_history to refine, roll back to, or branch style from (automatically restores session even after window close).",
        },
        session_url: {
          type: "string",
          description:
            "Optional explicit Flow Music session URL (https://www.flowmusic.app/session/...) to open directly.",
        },
        overwrite: {
          type: "boolean",
          description:
            "Default false. When false and output_path already exists, automatically saves as an incremented version path (e.g. track-v2.m4a) so v1 is preserved.",
        },
        show_window: {
          type: "boolean",
          description:
            "Default false (runs hidden in the background). Only set true if the user explicitly asks to pop open the full Google Flow window.",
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
      "Inspect the live Google Flow window when preset tools fail, encounter a redesigned UI, or when performing advanced/specialized Flow workflows (SceneBuilder, 4K export, credits check, project/asset browsing). Returns visible interactive elements with refs (e1, e2, ...), activeModes, credits, fileInputs, attachmentCount, composer text, visible generated images/media, and an optional PNG screenshot path.",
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
          description:
            "Default false (inspects hidden in the background). Only set true if the user explicitly asks to show the Google Flow window.",
        },
        max_elements: {
          type: "integer",
          description: "Maximum number of visible interactive elements to list (10-120, default 60).",
        },
        slot: {
          type: "string",
          enum: ["flow", "flowmusic"],
          description:
            "Optional target window slot ('flow' for images/videos on flow.google.com, 'flowmusic' for music on www.flowmusic.app).",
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
      "Execute a model-chosen action inside the Google Flow window for intelligent fallback or specialized workflows beyond preset tools. Supports click, fill, press, scroll, new_project, upload_files (injects local image/video/audio files silently without OS file dialogs), navigate (Flow origins only), wait, extract_image, and extract_media.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "click",
            "fill",
            "press",
            "scroll",
            "new_project",
            "upload_files",
            "navigate",
            "wait",
            "extract_image",
            "extract_media",
          ],
          description: "Action to perform on the Google Flow page.",
        },
        ref: {
          type: "string",
          description: "Element ref from flow_inspect (e.g. 'e12') for click, fill, press, scroll, or upload_files.",
        },
        text: {
          type: "string",
          description:
            "Visible text/label to match for click or upload_files trigger, or text to type for fill when value is omitted.",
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
        scroll_direction: {
          type: "string",
          enum: ["down", "up", "top", "bottom"],
          description: "Scroll direction for action 'scroll' (default 'down').",
        },
        scroll_amount: {
          type: "integer",
          description: "Scroll pixels for action 'scroll' when direction is 'down' or 'up' (50-4000, default 500).",
        },
        file_paths: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 4,
          description: "Absolute local media file paths (1-4 files) to upload silently when action is 'upload_files'.",
        },
        upload_slot: {
          type: "string",
          enum: ["reference", "start_frame", "end_frame", "ingredients", "media"],
          description: "Target upload slot hint for action 'upload_files' (default 'reference').",
        },
        url: {
          type: "string",
          description: "Target Google Flow URL for 'navigate' (flow.google.com, labs.google, or www.flowmusic.app only).",
        },
        ms: {
          type: "integer",
          description: "Milliseconds to wait (100-15000) when action is 'wait'.",
        },
        image_index: {
          type: "integer",
          description: "Optional 0-based image index from flow_inspect for 'extract_image'.",
        },
        media_type: {
          type: "string",
          enum: ["image", "video", "music"],
          description: "Media type to extract when action is 'extract_media'.",
        },
        media_index: {
          type: "integer",
          description: "Optional 0-based media index from flow_inspect for 'extract_media'.",
        },
        output_path: {
          type: "string",
          description: "Optional absolute destination path when action is 'extract_image' or 'extract_media'.",
        },
        parent_asset_id: {
          type: "string",
          description:
            "Optional parent assetId to link version lineage in ledger.json when recovering output via 'extract_image' or 'extract_media'.",
        },
        prompt: {
          type: "string",
          description:
            "Optional prompt summary to record in ledger.json when recovering output via 'extract_image' or 'extract_media'.",
        },
        expected_session_url: {
          type: "string",
          description:
            "Optional expected Flow session URL guardrail. Prevents clicking stale refs if the page changed (returns code 'sessionChanged'), or navigates back before 'extract_image'/'extract_media'.",
        },
        overwrite: {
          type: "boolean",
          description:
            "Default false. For 'extract_image'/'extract_media', when false and output_path exists, writes an incremented version path (-v2/-v3) without overwriting.",
        },
        slot: {
          type: "string",
          enum: ["flow", "flowmusic"],
          description:
            "Optional target window slot ('flow' for flow.google.com, 'flowmusic' for www.flowmusic.app).",
        },
        include_screenshot: {
          type: "boolean",
          description: "If true, saves a PNG screenshot after the action completes.",
        },
        show_window: {
          type: "boolean",
          description:
            "Default false (runs hidden in the background). Only set true if the user explicitly asks to show the Google Flow window.",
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
      "Open the embedded Google Flow window visibly inside Antigravity. Only call this when the user explicitly asks to open Google Flow, or when a previous Flow call returned needsUserAction (sign-in, consent, or verification). Do NOT call before normal background generation.",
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
      "Inspect the current state of the embedded Google Flow window, integration, and recent session ledger summary.",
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
    name: "flow_history",
    description:
      "Search and list previously generated Google Flow images, videos, and music from the local persistent ledger so you can locate assetId and sessionUrl to refine, branch, or roll back even after closing or restarting the window.",
    inputSchema: {
      type: "object",
      properties: {
        media_type: {
          type: "string",
          enum: ["all", "image", "video", "music"],
          description: "Filter by media type (default 'all').",
        },
        query: {
          type: "string",
          description:
            "Optional keyword to fuzzy-match against title, prompt, style, localPaths, or assetId.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 30,
          description: "Maximum number of recent records to return (1-30, default 10).",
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
    ledgerFile: path.join(directory, "ledger.json"),
    outputsDir: path.join(directory, "outputs"),
    tmpDir: path.join(directory, "tmp"),
    endpoint:
      platform === "win32"
        ? "\\\\.\\pipe\\antigravity-plugin-flow-" + digest
        : Buffer.byteLength(unixEndpoint) >= 96
          ? path.join(os.tmpdir(), "agpa-f-" + digest.slice(0, 16) + ".sock")
          : unixEndpoint,
  };
}

function explicitAudioExtForMime(mimeType) {
  const m = String(mimeType || "").toLowerCase();
  if (!m) return "";
  if (m.includes("wav")) return ".wav";
  if (m.includes("ogg") || m.includes("opus")) return ".ogg";
  if (m.includes("m4a") || m.includes("audio/mp4") || m.includes("video/mp4")) {
    return ".m4a";
  }
  if (m.includes("aac")) return ".aac";
  if (m.includes("mpeg") || m.includes("mp3")) return ".mp3";
  return "";
}

function extensionForMime(mimeType, mediaType = "image") {
  const m = String(mimeType || "").toLowerCase();
  if (mediaType === "video") {
    if (m.includes("webm")) return ".webm";
    if (m.includes("quicktime") || m.includes("mov")) return ".mov";
    return ".mp4";
  }
  if (mediaType === "music") {
    if (m.includes("wav")) return ".wav";
    if (m.includes("ogg")) return ".ogg";
    if (m.includes("m4a") || m.includes("audio/mp4")) return ".m4a";
    if (m.includes("aac")) return ".aac";
    return ".mp3";
  }
  if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
  if (m.includes("webp")) return ".webp";
  return ".png";
}

const ALLOWED_EXTS_BY_MEDIA = Object.freeze({
  image: new Set([".png", ".jpg", ".jpeg", ".webp"]),
  video: new Set([".mp4", ".webm", ".mov"]),
  music: new Set([".mp3", ".wav", ".ogg", ".m4a", ".aac"]),
});
const BLOCKED_OUTPUT_SEGMENTS = new Set([
  ".ssh",
  ".gnupg",
  ".aws",
  ".kube",
  ".bashrc",
  ".zshrc",
  ".profile",
  ".zprofile",
  ".bash_profile",
]);
function sanitizeOutputPath(
  rawPath,
  outputsDir,
  mimeType,
  platform = process.platform,
  mediaType = "image",
) {
  const p = platform === "win32" ? path.win32 : path.posix;
  const type = ALLOWED_MEDIA_TYPES.has(mediaType) ? mediaType : "image";
  const allowedExts = ALLOWED_EXTS_BY_MEDIA[type];
  const ext = extensionForMime(mimeType, type);
  if (!rawPath) {
    return path.join(
      outputsDir,
      `flow-${type}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`,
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
  const currentExt = path.extname(normalized).toLowerCase();
  if (currentExt && !allowedExts.has(currentExt)) {
    throw Error(
      `output_path must use a valid ${type} extension (${[...allowedExts].join(", ")}).`,
    );
  }
  let finalPath = currentExt ? normalized : normalized + ext;
  if (type === "music" && currentExt) {
    const detectedAudioExt = explicitAudioExtForMime(mimeType);
    if (detectedAudioExt && detectedAudioExt !== currentExt) {
      finalPath = normalized.slice(0, -currentExt.length) + detectedAudioExt;
    }
  }
  const parts = finalPath.split(/[\\/]+/).filter(Boolean);
  if (parts.some((seg) => BLOCKED_OUTPUT_SEGMENTS.has(seg.toLowerCase()))) {
    throw Error("output_path points to a restricted system or configuration location.");
  }
  if (platform === "win32") {
    if (/^[a-z]:\\(?:windows|program files|program files \(x86\)|programdata)\\/i.test(finalPath)) {
      throw Error("output_path points to a restricted system location.");
    }
  } else if (/^\/(?:etc|usr|bin|sbin|lib|boot|dev|proc|sys|System|Library)(?:\/|$)/.test(finalPath)) {
    throw Error("output_path points to a restricted system location.");
  }
  return finalPath;
}

const BLOCKED_INPUT_SEGMENTS = new Set([
  ...BLOCKED_OUTPUT_SEGMENTS,
  ".env",
  ".env.local",
  "id_rsa",
  "id_ed25519",
  "credentials",
  "keychain",
]);

const MIME_BY_EXT = Object.freeze({
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
});

async function sanitizeInputFilePaths(
  rawPaths,
  {
    platform = process.platform,
    allowedMediaTypes = ["image"],
    maxFiles = 4,
    maxImageBytes = 20 * 1024 * 1024,
    maxMediaBytes = 50 * 1024 * 1024,
  } = {},
) {
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    throw Error("At least one local file path is required.");
  }
  if (rawPaths.length > maxFiles) {
    throw Error(`At most ${maxFiles} input files are allowed.`);
  }
  const p = platform === "win32" ? path.win32 : path.posix;
  const allowedExts = new Set();
  for (const t of allowedMediaTypes) {
    const set = ALLOWED_EXTS_BY_MEDIA[t];
    if (set) for (const ext of set) allowedExts.add(ext);
  }
  const validated = [];
  for (const raw of rawPaths) {
    if (
      typeof raw !== "string" ||
      !raw.trim() ||
      raw.length > 4096 ||
      /[\x00-\x1f]/.test(raw) ||
      !p.isAbsolute(raw)
    ) {
      throw Error("Input file path must be an absolute path.");
    }
    const normalized = path.resolve(raw);
    const parts = normalized.split(/[\\/]+/).filter(Boolean);
    if (parts.some((seg) => BLOCKED_INPUT_SEGMENTS.has(seg.toLowerCase()))) {
      throw Error("Input file path points to a restricted or sensitive location.");
    }
    if (platform === "win32") {
      if (/^[a-z]:\\(?:windows|program files|program files \(x86\)|programdata)\\/i.test(normalized)) {
        throw Error("Input file path points to a restricted system location.");
      }
    } else if (/^\/(?:etc|usr|bin|sbin|lib|boot|dev|proc|sys|System|Library)(?:\/|$)/.test(normalized)) {
      throw Error("Input file path points to a restricted system location.");
    }
    const ext = path.extname(normalized).toLowerCase();
    if (!ext || !allowedExts.has(ext)) {
      throw Error(
        `Input file must use a supported extension (${[...allowedExts].join(", ")}).`,
      );
    }
    let st;
    try {
      st = await fs.stat(normalized);
    } catch {
      throw Error(`Input file does not exist or cannot be read: ${path.basename(normalized)}`);
    }
    if (!st.isFile()) {
      throw Error(`Input path is not a regular file: ${path.basename(normalized)}`);
    }
    const isImg = ALLOWED_EXTS_BY_MEDIA.image.has(ext);
    const byteLimit = isImg ? maxImageBytes : maxMediaBytes;
    if (st.size <= 0 || st.size > byteLimit) {
      throw Error(
        `Input file size out of range (max ${Math.round(byteLimit / (1024 * 1024))}MB): ${path.basename(normalized)}`,
      );
    }
    validated.push({
      path: normalized,
      name: path.basename(normalized),
      ext,
      mimeType: MIME_BY_EXT[ext] || "application/octet-stream",
      bytes: st.size,
      mediaType: isImg
        ? "image"
        : ALLOWED_EXTS_BY_MEDIA.video.has(ext)
          ? "video"
          : "music",
    });
  }
  return validated;
}

function deriveIndexedOutputPath(basePath, index, platform = process.platform) {
  if (!Number.isInteger(index) || index <= 0) return basePath;
  const p = platform === "win32" ? path.win32 : path.posix;
  const parsed = p.parse(basePath);
  return p.join(parsed.dir, `${parsed.name}-${index + 1}${parsed.ext}`);
}

async function resolveNonOverwritingPath(
  dest,
  { overwrite = false, platform = process.platform } = {},
) {
  if (overwrite) return dest;
  const exists = async (candidate) => {
    try {
      await fs.access(candidate);
      return true;
    } catch {
      return false;
    }
  };
  if (!(await exists(dest))) return dest;
  const p = platform === "win32" ? path.win32 : path.posix;
  const parsed = p.parse(dest);
  const vMatch = /^(.*)-v(\d+)$/i.exec(parsed.name);
  const stem = vMatch ? vMatch[1] : parsed.name;
  let ver = vMatch ? Number(vMatch[2]) + 1 : 2;
  for (let i = 0; i < 200; i++, ver++) {
    const candidate = p.join(parsed.dir, `${stem}-v${ver}${parsed.ext}`);
    if (!(await exists(candidate))) return candidate;
  }
  return p.join(parsed.dir, `${stem}-v${Date.now()}${parsed.ext}`);
}

function validateSessionUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  let u;
  try {
    u = new URL(s);
  } catch {
    throw Error("session_url must be a valid URL.");
  }
  if (!ALLOWED_SESSION_ORIGINS.has(u.origin)) {
    throw Error(
      "session_url must use https://flow.google.com, https://labs.google, or https://www.flowmusic.app.",
    );
  }
  return u.href;
}

function platformForSession(sessionUrl = "", mediaType = "image") {
  try {
    const u = new URL(String(sessionUrl || ""));
    if (
      [
        "https://www.flowmusic.app",
        "https://flowmusic.app",
        "https://flowmusic.google",
      ].includes(u.origin)
    ) {
      return "flowmusic";
    }
    if (["https://flow.google.com", "https://labs.google"].includes(u.origin)) {
      return "flow";
    }
  } catch {}
  return mediaType === "music" ? "flowmusic" : "flow";
}

const MAX_LEDGER_ASSETS = 200;
const ledgerWriteChains = new Map();

function withLedgerLock(configDir, fn) {
  const key = configDir ? path.resolve(configDir) : "__default__";
  const prev = ledgerWriteChains.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  ledgerWriteChains.set(
    key,
    next.catch(() => {}),
  );
  return next;
}

function normalizeSessionKey(raw) {
  try {
    const u = new URL(String(raw || ""));
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

async function readFlowLedger(configDir) {
  const empty = {
    version: 1,
    lastSessions: { flow: "", flowmusic: "" },
    assets: [],
  };
  if (!configDir) return empty;
  const file = path.join(configDir, "flow-image", "ledger.json");
  try {
    const raw = JSON.parse(await fs.readFile(file, "utf8"));
    return {
      version: 1,
      lastSessions: {
        flow: typeof raw?.lastSessions?.flow === "string" ? raw.lastSessions.flow : "",
        flowmusic:
          typeof raw?.lastSessions?.flowmusic === "string"
            ? raw.lastSessions.flowmusic
            : "",
      },
      assets: Array.isArray(raw?.assets) ? raw.assets : [],
    };
  } catch {
    return empty;
  }
}

async function writeFlowLedger(configDir, ledger) {
  if (!configDir) return;
  const dir = path.join(configDir, "flow-image");
  const file = path.join(dir, "ledger.json");
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(ledger, null, 2) + "\n", { mode: 0o600 });
  await fs.rename(tmp, file);
}

async function updateLastSession(configDir, platformKey, sessionUrl) {
  const url = typeof sessionUrl === "string" ? sessionUrl.trim() : "";
  if (!configDir || !url || (platformKey !== "flow" && platformKey !== "flowmusic")) {
    return;
  }
  return withLedgerLock(configDir, async () => {
    const ledger = await readFlowLedger(configDir);
    ledger.lastSessions[platformKey] = url;
    await writeFlowLedger(configDir, ledger).catch(() => {});
  });
}

async function recordFlowLedgerAsset(configDir, entry = {}) {
  return withLedgerLock(configDir, async () => {
    const ledger = await readFlowLedger(configDir);
    const mediaType = ALLOWED_MEDIA_TYPES.has(entry.mediaType)
      ? entry.mediaType
      : "image";
    const sessionUrl = typeof entry.sessionUrl === "string" ? entry.sessionUrl.trim() : "";
    const platformKey = entry.platform || platformForSession(sessionUrl, mediaType);
    const parentAssetId =
      typeof entry.parentAssetId === "string" && entry.parentAssetId.trim()
        ? entry.parentAssetId.trim()
        : null;
    let version = 1;
    if (parentAssetId) {
      const parent = ledger.assets.find((a) => a?.assetId === parentAssetId);
      if (parent && Number.isInteger(parent.version) && parent.version >= 1) {
        version = parent.version + 1;
      } else {
        version = 2;
      }
    }
    const promptText = String(entry.prompt || "").trim().slice(0, 1200);
    const rawTitle = String(entry.title || "").trim();
    const title = (rawTitle || promptText.slice(0, 60) || `Flow ${mediaType}`).slice(0, 140);
    const asset = {
      assetId: `ast_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      parentAssetId,
      version,
      mediaType,
      platform: platformKey,
      sessionUrl,
      title,
      prompt: promptText,
      style: String(entry.style || "").trim().slice(0, 240),
      lyrics: String(entry.lyrics || "").trim().slice(0, 2500),
      localPaths: Array.isArray(entry.localPaths)
        ? entry.localPaths.filter((x) => typeof x === "string" && x)
        : [],
      remoteUrls: Array.isArray(entry.remoteUrls)
        ? [...new Set(entry.remoteUrls.filter((x) => typeof x === "string" && x))].slice(0, 12)
        : [],
      mimeType: String(entry.mimeType || ""),
      duration: Number(entry.duration || 0) || 0,
      width: Number(entry.width || 0) || 0,
      height: Number(entry.height || 0) || 0,
      createdAt: Date.now(),
    };
    if (sessionUrl) {
      ledger.lastSessions[platformKey] = sessionUrl;
    }
    ledger.assets.push(asset);
    if (ledger.assets.length > MAX_LEDGER_ASSETS) {
      ledger.assets = ledger.assets.slice(ledger.assets.length - MAX_LEDGER_ASSETS);
    }
    await writeFlowLedger(configDir, ledger).catch(() => {});
    return asset;
  });
}

async function findFlowLedgerAsset(configDir, assetId) {
  const needle = String(assetId || "").trim();
  if (!needle) return null;
  const ledger = await readFlowLedger(configDir);
  return ledger.assets.find((a) => a?.assetId === needle) || null;
}

async function queryFlowLedger(
  configDir,
  { mediaType = "all", query = "", limit = 10 } = {},
) {
  const ledger = await readFlowLedger(configDir);
  const typeFilter = String(mediaType || "all").trim().toLowerCase();
  const q = String(query || "").trim().toLowerCase();
  const cap = Math.max(1, Math.min(30, Number(limit) || 10));
  const filtered = [];
  for (let i = ledger.assets.length - 1; i >= 0; i--) {
    const a = ledger.assets[i];
    if (!a || typeof a !== "object") continue;
    if (typeFilter !== "all" && a.mediaType !== typeFilter) continue;
    if (q) {
      const hay = [
        a.assetId,
        a.title,
        a.prompt,
        a.style,
        ...(Array.isArray(a.localPaths) ? a.localPaths : []),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }
    filtered.push({
      assetId: a.assetId,
      parentAssetId: a.parentAssetId || null,
      version: a.version || 1,
      mediaType: a.mediaType,
      platform: a.platform,
      title: a.title,
      promptSnippet: String(a.prompt || "").slice(0, 140),
      sessionUrl: a.sessionUrl || "",
      localPaths: Array.isArray(a.localPaths) ? a.localPaths : [],
      ...(a.duration ? { duration: a.duration } : {}),
      ...(a.width ? { width: a.width } : {}),
      ...(a.height ? { height: a.height } : {}),
      createdAt: a.createdAt,
    });
    if (filtered.length >= cap) break;
  }
  return {
    total: ledger.assets.length,
    lastSessions: ledger.lastSessions,
    items: filtered,
  };
}

async function getRecentLedgerRemoteUrls(
  configDir,
  mediaType = "music",
  limit = 60,
) {
  const ledger = await readFlowLedger(configDir);
  const out = new Set();
  for (let i = ledger.assets.length - 1; i >= 0 && out.size < limit; i--) {
    const a = ledger.assets[i];
    if (!a || (mediaType !== "all" && a.mediaType !== mediaType)) continue;
    for (const u of a.remoteUrls || []) {
      if (typeof u === "string" && u) out.add(u);
      if (out.size >= limit) break;
    }
  }
  return [...out];
}

const SENSITIVE_EVENT_KEY_RE =
  /token|cookie|secret|password|authorization|base64|credential|sessionid/i;
const MAX_FLOW_EVENT_LINES = 200;

function sanitizeFlowEventData(value, depth = 0) {
  if (depth > 3 || value === null || value === undefined) return value;
  if (typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") {
    return value.length > 240 ? value.slice(0, 240) + "…" : value;
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 12)
      .map((item) => sanitizeFlowEventData(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_EVENT_KEY_RE.test(k)) continue;
      if (v === undefined) continue;
      out[k] = sanitizeFlowEventData(v, depth + 1);
    }
    return out;
  }
  return String(value).slice(0, 120);
}

async function appendFlowEvent(configDir, event, data = {}) {
  if (!configDir || !event) return;
  try {
    const dir = path.join(configDir, "flow-image");
    const file = path.join(dir, "events.jsonl");
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const entry = JSON.stringify({
      ts: new Date().toISOString(),
      event: String(event),
      ...sanitizeFlowEventData(data),
    });
    let lines = [];
    try {
      const existing = await fs.readFile(file, "utf8");
      lines = existing.split(/\r?\n/).filter(Boolean);
    } catch {}
    lines.push(entry);
    if (lines.length > MAX_FLOW_EVENT_LINES) {
      lines = lines.slice(lines.length - MAX_FLOW_EVENT_LINES);
    }
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
    await fs.writeFile(tmp, lines.join("\n") + "\n", { mode: 0o600 });
    await fs.rename(tmp, file);
  } catch {}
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
  cancelRenderer = async () => {},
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

  let state = {
    version: 1,
    enabled: false,
    skillHash: "",
    features: { ...DEFAULT_FEATURES },
  };
  let lastError = null;
  let closed = false;
  let mutation = Promise.resolve();
  let server = null;
  const peers = new Set();
  const activeCalls = new Map();

  // Independent per-platform slot queues (flow for image/video, flowmusic for music)
  // plus approval lease & recovery context caches for multi-window safety.
  const APPROVAL_LEASE_TTL_MS = 120 * 1000;
  const RECOVERY_CONTEXT_TTL_MS = 15 * 60 * 1000;
  const slotQueues = {
    flow: {
      chain: Promise.resolve(),
      queued: 0,
      running: null,
      pendingApprovalLease: null,
    },
    flowmusic: {
      chain: Promise.resolve(),
      queued: 0,
      running: null,
      pendingApprovalLease: null,
    },
  };
  const pendingRecoveryContexts = new Map();

  function getActiveApprovalLease(slotKey) {
    const q = slotQueues[slotKey];
    if (!q?.pendingApprovalLease) return null;
    if (Date.now() > q.pendingApprovalLease.expiresAt) {
      q.pendingApprovalLease = null;
      return null;
    }
    return q.pendingApprovalLease;
  }

  function setApprovalLease(slotKey, { sessionUrl = "", peerId = "", approveRef = "", rejectRef = "" } = {}) {
    const q = slotQueues[slotKey];
    if (!q) return;
    q.pendingApprovalLease = {
      sessionUrl: String(sessionUrl || ""),
      peerId: String(peerId || ""),
      approveRef: String(approveRef || ""),
      rejectRef: String(rejectRef || ""),
      expiresAt: Date.now() + APPROVAL_LEASE_TTL_MS,
    };
  }

  function releaseApprovalLease(slotKey, { peerId = "" } = {}) {
    const keys = slotKey && slotQueues[slotKey] ? [slotKey] : Object.keys(slotQueues);
    for (const k of keys) {
      const lease = slotQueues[k].pendingApprovalLease;
      if (!lease) continue;
      if (!peerId || !lease.peerId || lease.peerId === peerId) {
        slotQueues[k].pendingApprovalLease = null;
      }
    }
  }

  function checkApprovalLeaseBlock(slotKey, callerPeerId) {
    const lease = getActiveApprovalLease(slotKey);
    if (!lease) return null;
    const normCaller = String(callerPeerId || "__local__");
    if (lease.peerId && normCaller === lease.peerId) {
      return null;
    }
    const remainingSec = Math.max(
      1,
      Math.ceil((lease.expiresAt - Date.now()) / 1000),
    );
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: false,
              code: "slot_waiting_approval",
              slot: slotKey,
              approvalSessionUrl: lease.sessionUrl,
              leaseRemainingSeconds: remainingSec,
              message: `Another window is waiting for user credit approval on Google Flow slot '${slotKey}' (${remainingSec}s remaining). Wait until the user approves/rejects it before starting another task on this slot.`,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  function saveRecoveryContext(sessionUrl, ctx) {
    const key = normalizeSessionKey(sessionUrl);
    if (!key) return;
    const now = Date.now();
    for (const [k, v] of pendingRecoveryContexts.entries()) {
      if (now - Number(v?.at || 0) > RECOVERY_CONTEXT_TTL_MS) {
        pendingRecoveryContexts.delete(k);
      }
    }
    pendingRecoveryContexts.set(key, {
      parentAssetId: ctx?.parentAssetId || null,
      prompt: String(ctx?.prompt || "").slice(0, 1200),
      style: String(ctx?.style || "").slice(0, 240),
      lyrics: String(ctx?.lyrics || "").slice(0, 2500),
      mediaType: ctx?.mediaType || "image",
      sessionUrl: String(sessionUrl || ""),
      at: now,
    });
    if (pendingRecoveryContexts.size > 24) {
      const oldestKey = pendingRecoveryContexts.keys().next().value;
      if (oldestKey) pendingRecoveryContexts.delete(oldestKey);
    }
  }

  function consumeRecoveryContext(sessionUrl) {
    const key = normalizeSessionKey(sessionUrl);
    if (!key) return null;
    const hit = pendingRecoveryContexts.get(key);
    if (!hit) return null;
    pendingRecoveryContexts.delete(key);
    if (Date.now() - Number(hit.at || 0) > RECOVERY_CONTEXT_TTL_MS) {
      return null;
    }
    return hit;
  }

  function enqueueSlot(slotKey, { mediaType = "image", isGeneration = false } = {}, fn) {
    const q = slotQueues[slotKey] || slotQueues.flow;
    if (isGeneration && q.queued >= 2) {
      const runningSec = q.running
        ? Math.max(0, Math.round((Date.now() - q.running.startedAt) / 1000))
        : 0;
      return Promise.resolve({
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                ok: false,
                code: "busy_queued",
                slot: slotKey,
                runningMediaType: q.running?.mediaType || mediaType,
                runningSeconds: runningSec,
                queuedCount: q.queued,
                message: `Google Flow slot '${slotKey}' already has ${q.queued} active/queued jobs (running ${q.running?.mediaType || mediaType} for ${runningSec}s). Retry after the current job finishes to avoid client timeout.`,
              },
              null,
              2,
            ),
          },
        ],
      });
    }
    q.queued++;
    const run = async () => {
      q.running = { mediaType, startedAt: Date.now() };
      try {
        return await fn();
      } finally {
        q.running = null;
        q.queued = Math.max(0, q.queued - 1);
      }
    };
    const next = q.chain.then(run, run);
    q.chain = next.catch(() => {});
    return next;
  }

  async function abortPeerCalls(targetPeer, targetCallId = "", reason = "cancelled") {
    let matched = false;
    for (const [cid, entry] of [...activeCalls.entries()]) {
      if (targetCallId && cid !== targetCallId) continue;
      if (!targetCallId && targetPeer && entry.peer !== targetPeer) continue;
      matched = true;
      try {
        entry.controller.abort(reason);
      } catch {}
      activeCalls.delete(cid);
    }
    if (targetPeer?.__agpaPeerId) {
      releaseApprovalLease("", { peerId: targetPeer.__agpaPeerId });
    }
    if (matched && reason === "manager_closed") {
      await Promise.resolve(cancelRenderer(reason)).catch(() => {});
    }
    return matched;
  }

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
          features: normalizeFeatures(parsed.features),
        };
      }
    } catch {}
  }

  async function saveState(next) {
    await fs.mkdir(loc.directory, { recursive: true, mode: 0o700 });
    await atomic(loc.stateFile, JSON.stringify(next, null, 2) + "\n");
    state = next;
  }

  async function syncMcp(enabled, features = state.features) {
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
            enabledTools: enabledToolsForFeatures(features),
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

  async function syncSkill(enabled, features = state.features) {
    const rawTemplate = await read(skillTemplatePath);
    const template = renderSkillForFeatures(rawTemplate, features);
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
      features: normalizeFeatures(state.features),
    };
  }

  async function setEnabled(enabled) {
    return mutate(async () => {
      lastError = null;
      const target = Boolean(enabled);
      const features = normalizeFeatures(state.features);
      try {
        const skillHash = await syncSkill(target, features);
        await syncMcp(target, features);
        await saveState({ version: 1, enabled: target, skillHash, features });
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

  async function setFeatureEnabled(feature, enabled) {
    if (!Object.prototype.hasOwnProperty.call(FEATURE_TOOL_MAP, feature)) {
      throw Error("invalidFeature");
    }
    return mutate(async () => {
      lastError = null;
      const nextFeatures = {
        ...normalizeFeatures(state.features),
        [feature]: Boolean(enabled),
      };
      try {
        let skillHash = state.skillHash;
        if (state.enabled) {
          skillHash = await syncSkill(true, nextFeatures);
          await syncMcp(true, nextFeatures);
        }
        await saveState({
          version: 1,
          enabled: state.enabled,
          skillHash,
          features: nextFeatures,
        });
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

  async function persistMediaItem(item, dest) {
    await fs.mkdir(path.dirname(dest), { recursive: true });
    if (item?.tempFilePath && typeof item.tempFilePath === "string") {
      const resolvedSrc = path.resolve(item.tempFilePath);
      const allowedTmpPrefix = path.resolve(loc.tmpDir) + path.sep;
      if (!resolvedSrc.startsWith(allowedTmpPrefix)) {
        throw Error("Temporary media file path is outside Flow staging directory.");
      }
      try {
        await fs.rename(resolvedSrc, dest);
      } catch (err) {
        if (err?.code === "EXDEV") {
          await fs.copyFile(resolvedSrc, dest);
          await fs.unlink(resolvedSrc).catch(() => {});
        } else {
          throw err;
        }
      }
      const st = await fs.stat(dest);
      return st.size;
    }
    const bytes = Buffer.from(item.base64, "base64");
    await fs.writeFile(dest, bytes);
    return bytes.length;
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

  async function handleToolCall(name, args = {}, { signal, peerId = "" } = {}) {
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
      const [mgr, renderer, ledger] = await Promise.all([
        getStatus(),
        invokeRenderer("status", {}).catch(() => null),
        readFlowLedger(configDir),
      ]);
      const flowLease = getActiveApprovalLease("flow");
      const musicLease = getActiveApprovalLease("flowmusic");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                ...mgr,
                renderer,
                lastSessions: ledger.lastSessions,
                recentAssetCount: ledger.assets.length,
                slotQueues: {
                  flow: {
                    queued: slotQueues.flow.queued,
                    running: slotQueues.flow.running,
                    waitingApproval: Boolean(flowLease),
                  },
                  flowmusic: {
                    queued: slotQueues.flowmusic.queued,
                    running: slotQueues.flowmusic.running,
                    waitingApproval: Boolean(musicLease),
                  },
                },
              },
              null,
              2,
            ),
          },
        ],
      };
    }
    if (name === "flow_history") {
      const mType =
        args?.media_type &&
        ["all", "image", "video", "music"].includes(args.media_type)
          ? args.media_type
          : "all";
      const result = await queryFlowLedger(configDir, {
        mediaType: mType,
        query: typeof args?.query === "string" ? args.query.slice(0, 200) : "",
        limit: Number(args?.limit) || 10,
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ ok: true, ...result }, null, 2),
          },
        ],
      };
    }
    if (name === "flow_inspect") {
      const inspectSlot =
        args?.slot === "flow" || args?.slot === "flowmusic" ? args.slot : "";
      const runInspect = async () => {
        const res = await invokeRenderer("inspect", {
          includeScreenshot: args?.include_screenshot !== false,
          showWindow: Boolean(args?.show_window),
          maxElements: Number(args?.max_elements) || 60,
          ...(inspectSlot ? { slot: inspectSlot } : {}),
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
      };
      return runInspect();
    }
    if (name === "flow_act") {
      const action = String(args?.action || "").trim();
      if (!ALLOWED_ACTIONS.has(action)) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "action must be one of click, fill, press, scroll, new_project, upload_files, navigate, wait, extract_image, extract_media.",
            },
          ],
        };
      }
      const mediaType =
        action === "extract_media" && ALLOWED_MEDIA_TYPES.has(args?.media_type)
          ? args.media_type
          : "image";
      let uploadFiles = [];
      let uploadSlot = "reference";
      if (action === "upload_files") {
        if (args?.upload_slot && !ALLOWED_UPLOAD_SLOTS.has(args.upload_slot)) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "upload_slot must be one of reference, start_frame, end_frame, ingredients, media.",
              },
            ],
          };
        }
        uploadSlot = args?.upload_slot || "reference";
        try {
          uploadFiles = await sanitizeInputFilePaths(args?.file_paths, {
            platform,
            allowedMediaTypes: ["image", "video", "music"],
            maxFiles: 4,
          });
        } catch (err) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: err?.message || "Invalid file_paths for upload_files.",
              },
            ],
          };
        }
      }
      let expectedSessionUrl = "";
      if (args?.expected_session_url) {
        try {
          expectedSessionUrl = validateSessionUrl(args.expected_session_url);
        } catch (err) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: err?.message || "Invalid expected_session_url.",
              },
            ],
          };
        }
      }
      const actSlot =
        args?.slot === "flow" || args?.slot === "flowmusic"
          ? args.slot
          : platformForSession(
              expectedSessionUrl || args?.url || "",
              mediaType,
            );
      if (action === "navigate" || action === "new_project") {
        const leaseBlock = checkApprovalLeaseBlock(actSlot, peerId);
        if (leaseBlock) return leaseBlock;
      }
      const scrollDirection =
        args?.scroll_direction && ALLOWED_SCROLL_DIRECTIONS.has(args.scroll_direction)
          ? args.scroll_direction
          : "down";
      const runAct = async () => {
        const res = await invokeRenderer("act", {
          action,
          slot: actSlot,
          ref: typeof args?.ref === "string" ? args.ref.slice(0, 32) : "",
          text: typeof args?.text === "string" ? args.text.slice(0, 4000) : "",
          value: typeof args?.value === "string" ? args.value.slice(0, 4000) : undefined,
          clear: args?.clear !== false,
          x: typeof args?.x === "number" ? args.x : undefined,
          y: typeof args?.y === "number" ? args.y : undefined,
          key: typeof args?.key === "string" ? args.key.slice(0, 40) : "",
          scrollDirection,
          scrollAmount: typeof args?.scroll_amount === "number" ? args.scroll_amount : 500,
          filePaths: uploadFiles.map((f) => f.path),
          uploadFiles,
          uploadSlot,
          url: typeof args?.url === "string" ? args.url.slice(0, 2000) : "",
          ...(expectedSessionUrl ? { expectedSessionUrl } : {}),
          ms: typeof args?.ms === "number" ? args.ms : undefined,
          imageIndex: Number.isInteger(args?.image_index) ? args.image_index : null,
          mediaType,
          mediaIndex: Number.isInteger(args?.media_index) ? args.media_index : null,
          targetMime: targetMimeForPath(args?.output_path),
          includeScreenshot: Boolean(args?.include_screenshot),
          showWindow: Boolean(args?.show_window),
        });
        if (action === "click" && res?.ok) {
          // Clicking approve/reject or interacting on the approval slot releases any active approval lease
          releaseApprovalLease(actSlot);
        }
        if (action === "extract_image" || action === "extract_media") {
          const items =
            mediaType === "image" ? res?.images : res?.media;
          if (!res?.ok || !Array.isArray(items) || !items.length) {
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
                      code:
                        res?.code ||
                        (mediaType === "image" ? "noImageFound" : "noMediaFound"),
                      mediaType,
                      ...(res?.fetchError ? { fetchError: res.fetchError } : {}),
                      ...(res?.downloadUrl ? { downloadUrl: res.downloadUrl } : {}),
                      message:
                        res?.message ||
                        `No generated ${mediaType} found on Google Flow.`,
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
          releaseApprovalLease(actSlot);
          const first = items[0];
          const rawDest = sanitizeOutputPath(
            args?.output_path,
            loc.outputsDir,
            first.mimeType,
            platform,
            mediaType,
          );
          const dest = await resolveNonOverwritingPath(rawDest, {
            overwrite: Boolean(args?.overwrite),
            platform,
          });
          const byteLen = await persistMediaItem(first, dest);
          const remoteUrls = [
            ...(Array.isArray(res?.remoteUrls) ? res.remoteUrls : []),
            ...(res?.downloadUrl ? [res.downloadUrl] : []),
            ...(first?.remoteUrl ? [first.remoteUrl] : []),
          ].filter(Boolean);
          const effectiveSessionUrl = res?.url || expectedSessionUrl || "";
          const recoveredCtx = consumeRecoveryContext(effectiveSessionUrl);
          const explicitParentId =
            typeof args?.parent_asset_id === "string" && args.parent_asset_id.trim()
              ? args.parent_asset_id.trim()
              : null;
          const resolvedParentId = explicitParentId || recoveredCtx?.parentAssetId || null;
          const resolvedPrompt =
            typeof args?.prompt === "string" && args.prompt.trim()
              ? args.prompt.trim().slice(0, 1200)
              : recoveredCtx?.prompt || "";
          const ledgerAsset = await recordFlowLedgerAsset(configDir, {
            parentAssetId: resolvedParentId,
            mediaType,
            sessionUrl: effectiveSessionUrl,
            title: res?.title || first?.title || "",
            prompt: resolvedPrompt,
            style: recoveredCtx?.style || "",
            lyrics: recoveredCtx?.lyrics || "",
            localPaths: [dest],
            remoteUrls,
            mimeType: first.mimeType,
            width: first.width || 0,
            height: first.height || 0,
            duration: first.duration || 0,
          });
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    savedPath: dest,
                    savedPaths: [dest],
                    assetId: ledgerAsset.assetId,
                    version: ledgerAsset.version,
                    ...(ledgerAsset.parentAssetId
                      ? { parentAssetId: ledgerAsset.parentAssetId }
                      : {}),
                    ...(ledgerAsset.sessionUrl
                      ? { sessionUrl: ledgerAsset.sessionUrl }
                      : {}),
                    mediaType,
                    mimeType: first.mimeType,
                    ...(first.width ? { width: first.width } : {}),
                    ...(first.height ? { height: first.height } : {}),
                    ...(first.duration ? { duration: first.duration } : {}),
                    bytes: byteLen,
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
      return enqueueSlot(actSlot, { mediaType, isGeneration: false }, runAct);
    }
    if (
      name === "flow_generate_image" ||
      name === "flow_generate_video" ||
      name === "flow_generate_music"
    ) {
      const mediaType =
        name === "flow_generate_video"
          ? "video"
          : name === "flow_generate_music"
            ? "music"
            : "image";
      const featureKey = mediaType === "music" ? "audio" : mediaType;
      const features = normalizeFeatures(state.features);
      if (!features[featureKey]) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Google Flow ${featureKey} generation is currently disabled in Antigravity Plugin settings (Settings -> Google Flow).`,
            },
          ],
        };
      }
      const rendererAction =
        mediaType === "video"
          ? "generateVideo"
          : mediaType === "music"
            ? "generateMusic"
            : "generateImage";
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
      if (args?.prompt_mode && !ALLOWED_PROMPT_MODES.has(args.prompt_mode)) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "prompt_mode must be either 'passthrough' or 'rewrite'.",
            },
          ],
        };
      }
      const promptMode = args?.prompt_mode || "rewrite";
      if (
        mediaType === "image" &&
        args?.count !== undefined &&
        (!Number.isInteger(args.count) || args.count < 1 || args.count > 4)
      ) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "count must be an integer between 1 and 4.",
            },
          ],
        };
      }
      if (
        mediaType === "image" &&
        args?.edit_mode !== undefined &&
        !ALLOWED_IMAGE_EDIT_MODE_SET.has(args.edit_mode)
      ) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `edit_mode must be one of ${ALLOWED_IMAGE_EDIT_MODES.join(", ")}.`,
            },
          ],
        };
      }
      if (
        mediaType === "video" &&
        args?.mode !== undefined &&
        !ALLOWED_VIDEO_MODE_SET.has(args.mode)
      ) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `mode must be one of ${ALLOWED_VIDEO_MODES.join(", ")}.`,
            },
          ],
        };
      }

      let referenceImages = [];
      let startFrameFile = null;
      let endFrameFile = null;
      let referenceMedia = [];
      try {
        if (mediaType === "image" && args?.reference_images !== undefined) {
          referenceImages = await sanitizeInputFilePaths(args.reference_images, {
            platform,
            allowedMediaTypes: ["image"],
            maxFiles: 4,
          });
        }
        if (mediaType === "video") {
          if (args?.start_frame_path) {
            startFrameFile = (
              await sanitizeInputFilePaths([args.start_frame_path], {
                platform,
                allowedMediaTypes: ["image"],
                maxFiles: 1,
              })
            )[0];
          }
          if (args?.end_frame_path) {
            endFrameFile = (
              await sanitizeInputFilePaths([args.end_frame_path], {
                platform,
                allowedMediaTypes: ["image"],
                maxFiles: 1,
              })
            )[0];
          }
          if (args?.reference_images !== undefined) {
            referenceImages = await sanitizeInputFilePaths(args.reference_images, {
              platform,
              allowedMediaTypes: ["image"],
              maxFiles: 3,
            });
          }
        }
        if (mediaType === "music" && args?.reference_media !== undefined) {
          referenceMedia = await sanitizeInputFilePaths(args.reference_media, {
            platform,
            allowedMediaTypes: ["image", "video", "music"],
            maxFiles: 2,
          });
        }
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: err?.message || "Invalid reference/frame input file path.",
            },
          ],
        };
      }

      if (
        args?.session_mode !== undefined &&
        !ALLOWED_SESSION_MODE_SET.has(args.session_mode)
      ) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `session_mode must be one of ${ALLOWED_SESSION_MODES.join(", ")}.`,
            },
          ],
        };
      }
      let explicitSessionUrl = "";
      if (args?.session_url) {
        try {
          explicitSessionUrl = validateSessionUrl(args.session_url);
        } catch (err) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: err?.message || "Invalid session_url.",
              },
            ],
          };
        }
      }
      let parentAsset = null;
      if (args?.target_asset_id) {
        parentAsset = await findFlowLedgerAsset(configDir, args.target_asset_id);
        if (!parentAsset) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `Asset not found in local Flow ledger: ${args.target_asset_id}. Call flow_history to list available assets.`,
              },
            ],
          };
        }
      }
      const ledgerSnapshot = await readFlowLedger(configDir);
      const platformKey = mediaType === "music" ? "flowmusic" : "flow";
      const sessionMode = normalizeSessionMode(args?.session_mode, {
        newProject: Boolean(args?.new_project),
        hasTargetAsset: Boolean(parentAsset),
        hasSessionUrl: Boolean(explicitSessionUrl),
      });
      const forceNewSession =
        sessionMode === "new" ||
        (sessionMode === "branch" && platformKey === "flowmusic");
      const targetSessionUrl = forceNewSession
        ? ""
        : explicitSessionUrl ||
          (parentAsset?.sessionUrl &&
          platformForSession(parentAsset.sessionUrl, mediaType) === platformKey
            ? parentAsset.sessionUrl
            : "");
      const lastSessionUrl = ledgerSnapshot.lastSessions?.[platformKey] || "";

      // In branch mode: music inherits parent style if omitted; image->video relay auto-attaches local start frame if present
      const effectiveStyle =
        typeof args?.style === "string" && args.style.trim()
          ? args.style.trim().slice(0, 200)
          : sessionMode === "branch" &&
              mediaType === "music" &&
              parentAsset?.style
            ? parentAsset.style.slice(0, 200)
            : "";
      if (
        sessionMode === "branch" &&
        mediaType === "video" &&
        parentAsset?.mediaType === "image" &&
        !startFrameFile &&
        !referenceImages.length &&
        parentAsset.localPaths?.[0]
      ) {
        try {
          startFrameFile = (
            await sanitizeInputFilePaths([parentAsset.localPaths[0]], {
              platform,
              allowedMediaTypes: ["image"],
              maxFiles: 1,
            })
          )[0];
        } catch {}
      }

      const resolvedEditMode =
        mediaType === "image"
          ? normalizeImageEditMode(args?.edit_mode, {
              hasReferenceImages: referenceImages.length > 0,
            })
          : "";
      const resolvedVideoMode =
        mediaType === "video"
          ? normalizeVideoMode(args?.mode, {
              hasStartFrame: Boolean(startFrameFile),
              hasEndFrame: Boolean(endFrameFile),
              hasReferenceImages: referenceImages.length > 0,
            })
          : "";
      const requestedCount =
        mediaType === "image" ? normalizeImageCount(args?.count, 1) : 1;
      const uploadCount =
        referenceImages.length +
        (startFrameFile ? 1 : 0) +
        (endFrameFile ? 1 : 0) +
        referenceMedia.length;
      const leaseBlock = checkApprovalLeaseBlock(platformKey, peerId);
      if (leaseBlock) return leaseBlock;

      const runJob = async () => {
        const startedAt = Date.now();
        if (signal?.aborted) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "Google Flow generation was cancelled.",
              },
            ],
          };
        }
        const innerLeaseBlock = checkApprovalLeaseBlock(platformKey, peerId);
        if (innerLeaseBlock) return innerLeaseBlock;
        await appendFlowEvent(configDir, "flow.job_start", {
          mediaType,
          slot: platformKey,
          promptMode,
          sessionMode,
          ...(parentAsset ? { parentAssetId: parentAsset.assetId } : {}),
          requestedCount,
          ...(resolvedEditMode ? { editMode: resolvedEditMode } : {}),
          ...(resolvedVideoMode ? { videoMode: resolvedVideoMode } : {}),
          uploadCount,
          newProject: forceNewSession,
          aspectRatio: args?.aspect_ratio || "",
          model: typeof args?.model === "string" ? args.model.slice(0, 80) : "",
          showWindow: Boolean(args?.show_window),
        });
        const res = await invokeRenderer(rendererAction, {
          slot: platformKey,
          prompt,
          promptMode,
          mediaType,
          sessionMode,
          aspectRatio: args?.aspect_ratio || "",
          duration:
            typeof args?.duration === "string" ? args.duration.slice(0, 32) : "",
          model: typeof args?.model === "string" ? args.model.slice(0, 80) : "",
          showWindow: Boolean(args?.show_window),
          newProject: forceNewSession,
          ...(targetSessionUrl ? { targetSessionUrl } : {}),
          ...(lastSessionUrl ? { lastSessionUrl } : {}),
          ...(parentAsset
            ? {
                parentAsset: {
                  assetId: parentAsset.assetId,
                  mediaType: parentAsset.mediaType,
                  prompt: parentAsset.prompt || "",
                  style: parentAsset.style || "",
                  lyrics: parentAsset.lyrics || "",
                  localPaths: parentAsset.localPaths || [],
                },
              }
            : {}),
          targetMime: targetMimeForPath(args?.output_path),
          count: requestedCount,
          ...(resolvedEditMode ? { editMode: resolvedEditMode } : {}),
          ...(resolvedVideoMode ? { videoMode: resolvedVideoMode } : {}),
          ...(referenceImages.length ? { referenceImages } : {}),
          ...(startFrameFile ? { startFrameFile } : {}),
          ...(endFrameFile ? { endFrameFile } : {}),
          ...(referenceMedia.length ? { referenceMedia } : {}),
          ...(typeof args?.camera_motion === "string" && args.camera_motion.trim()
            ? { cameraMotion: args.camera_motion.trim().slice(0, 120) }
            : {}),
          ...(typeof args?.with_audio === "boolean"
            ? { withAudio: args.with_audio }
            : {}),
          ...(typeof args?.instrumental === "boolean"
            ? { instrumental: args.instrumental }
            : {}),
          ...(effectiveStyle ? { style: effectiveStyle } : {}),
          ...(typeof args?.lyrics === "string" && args.lyrics.trim()
            ? { lyrics: args.lyrics.trim().slice(0, 2500) }
            : {}),
          timeoutMs: mediaType === "image" ? 120000 : 180000,
          ...(signal ? { signal } : {}),
        });
        const items = mediaType === "image" ? res?.images : res?.media;
        if (!res?.ok || !Array.isArray(items) || !items.length) {
          const failureSessionUrl =
            res?.sessionUrl || res?.url || targetSessionUrl || "";
          if (res?.code === "needs_credit_approval") {
            setApprovalLease(platformKey, {
              sessionUrl: failureSessionUrl,
              peerId: peerId || "__local__",
              approveRef: res?.approveRef || "",
              rejectRef: res?.rejectRef || "",
            });
          }
          if (
            failureSessionUrl &&
            (res?.code === "timeout" ||
              res?.code === "needs_credit_approval" ||
              res?.canRecoverLatest)
          ) {
            saveRecoveryContext(failureSessionUrl, {
              parentAssetId: parentAsset?.assetId || null,
              prompt,
              style: effectiveStyle,
              lyrics: typeof args?.lyrics === "string" ? args.lyrics.trim() : "",
              mediaType,
            });
          }
          await appendFlowEvent(configDir, "flow.job_failed", {
            mediaType,
            code: res?.code || "generationFailed",
            reason: res?.reason || "",
            needsUserAction: Boolean(res?.needsUserAction),
            elapsedMs: Date.now() - startedAt,
          });
          const screenshotPath = await saveDiagnosticScreenshot(
            res?.screenshotBase64,
            "flow-error",
          );
          if (
            res?.pageSnapshot ||
            screenshotPath ||
            res?.canSelfDrive ||
            res?.needsUserAction ||
            res?.reason
          ) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    {
                      ok: false,
                      code: res?.code || "generationFailed",
                      mediaType,
                      needsUserAction: Boolean(res?.needsUserAction),
                      ...(res?.reason ? { reason: res.reason } : {}),
                      ...(res?.sessionUrl ? { sessionUrl: res.sessionUrl } : {}),
                      ...(Array.isArray(res?.baselineRemoteUrls) &&
                      res.baselineRemoteUrls.length
                        ? { baselineRemoteUrls: res.baselineRemoteUrls }
                        : {}),
                      ...(res?.canRecoverLatest ? { canRecoverLatest: true } : {}),
                      ...(res?.approvalPrompt ? { approvalPrompt: res.approvalPrompt } : {}),
                      ...(res?.approveRef ? { approveRef: res.approveRef } : {}),
                      ...(res?.approveAlwaysRef ? { approveAlwaysRef: res.approveAlwaysRef } : {}),
                      ...(res?.rejectRef ? { rejectRef: res.rejectRef } : {}),
                      ...(res?.latestAssistantText
                        ? { latestAssistantText: res.latestAssistantText }
                        : {}),
                      ...(res?.fetchError ? { fetchError: res.fetchError } : {}),
                      canSelfDrive: Boolean(res?.canSelfDrive),
                      message:
                        res?.message ||
                        `Google Flow ${mediaType} generation did not produce a result.`,
                      ...(res?.downloadUrl ? { downloadUrl: res.downloadUrl } : {}),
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
                  `Google Flow ${mediaType} generation did not produce a result.`,
              },
            ],
          };
        }
        const savedEntries = [];
        const baseDest = args?.output_path
          ? sanitizeOutputPath(
              args.output_path,
              loc.outputsDir,
              items[0].mimeType,
              platform,
              mediaType,
            )
          : "";
        const allowOverwrite = Boolean(args?.overwrite);
        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const rawDest = baseDest
            ? deriveIndexedOutputPath(baseDest, idx, platform)
            : sanitizeOutputPath(
                "",
                loc.outputsDir,
                item.mimeType,
                platform,
                mediaType,
              );
          const dest = await resolveNonOverwritingPath(rawDest, {
            overwrite: allowOverwrite,
            platform,
          });
          const byteLen = await persistMediaItem(item, dest);
          savedEntries.push({
            savedPath: dest,
            mimeType: item.mimeType,
            ...(item.width ? { width: item.width } : {}),
            ...(item.height ? { height: item.height } : {}),
            ...(item.duration ? { duration: item.duration } : {}),
            bytes: byteLen,
          });
        }
        const firstEntry = savedEntries[0];
        const savedPaths = savedEntries.map((entry) => entry.savedPath);
        const remoteUrls = [
          ...(Array.isArray(res?.remoteUrls) ? res.remoteUrls : []),
          ...(res?.downloadUrl ? [res.downloadUrl] : []),
          ...items.map((it) => it?.remoteUrl).filter(Boolean),
        ];
        const ledgerAsset = await recordFlowLedgerAsset(configDir, {
          parentAssetId: parentAsset?.assetId || null,
          mediaType,
          sessionUrl: res?.url || targetSessionUrl || "",
          title: res?.title || prompt.slice(0, 60),
          prompt,
          style: effectiveStyle,
          lyrics: typeof args?.lyrics === "string" ? args.lyrics.trim() : "",
          localPaths: savedPaths,
          remoteUrls,
          mimeType: firstEntry.mimeType,
          width: firstEntry.width || 0,
          height: firstEntry.height || 0,
          duration: firstEntry.duration || 0,
        });
        await appendFlowEvent(configDir, "flow.job_complete", {
          mediaType,
          sessionMode,
          assetId: ledgerAsset.assetId,
          version: ledgerAsset.version,
          requestedCount,
          extractedCount: savedEntries.length,
          savedPaths,
          dimensions: savedEntries.map((entry) =>
            entry.width && entry.height
              ? `${entry.width}x${entry.height}`
              : entry.duration
                ? `${entry.duration}s`
                : "",
          ),
          elapsedMs: Date.now() - startedAt,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  savedPath: firstEntry.savedPath,
                  savedPaths,
                  assetId: ledgerAsset.assetId,
                  version: ledgerAsset.version,
                  ...(ledgerAsset.parentAssetId
                    ? { parentAssetId: ledgerAsset.parentAssetId }
                    : {}),
                  ...(ledgerAsset.sessionUrl
                    ? { sessionUrl: ledgerAsset.sessionUrl }
                    : {}),
                  ...(res?.fallbackRebuilt ? { fallbackRebuilt: true } : {}),
                  requestedCount,
                  generatedCount: savedEntries.length,
                  ...(mediaType === "image" ? { images: savedEntries } : {}),
                  mediaType,
                  promptMode,
                  mimeType: firstEntry.mimeType,
                  ...(firstEntry.width ? { width: firstEntry.width } : {}),
                  ...(firstEntry.height ? { height: firstEntry.height } : {}),
                  ...(firstEntry.duration ? { duration: firstEntry.duration } : {}),
                  bytes: firstEntry.bytes,
                  source: "google-flow",
                },
                null,
                2,
              ),
            },
          ],
        };
      };
      return enqueueSlot(
        platformKey,
        { mediaType, isGeneration: true },
        runJob,
      );
    }
    throw Error("Unknown tool: " + name);
  }

  async function handleRpc(method, params, options = {}) {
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
    if (method === "tools/list") {
      const enabledSet = new Set(enabledToolsForFeatures(state.features));
      return {
        tools: TOOL_DEFINITIONS.filter((tool) => enabledSet.has(tool.name)),
      };
    }
    if (method === "resources/list") return { resources: [] };
    if (method === "resources/templates/list") return { resourceTemplates: [] };
    if (method === "prompts/list") return { prompts: [] };
    if (method === "tools/call") {
      return handleToolCall(params?.name, params?.arguments, options);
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
          if (message.action === "cancel") {
            const targetCallId =
              typeof message.value?.callId === "string"
                ? message.value.callId
                : "";
            const reason =
              typeof message.value?.reason === "string"
                ? message.value.reason
                : "cancelled";
            await abortPeerCalls(p, targetCallId, reason);
            p.send({ reply: message.id, result: { ok: true } });
            return;
          }
          if (message.action === "rpc") {
            const callId =
              typeof message.value?.callId === "string" && message.value.callId
                ? message.value.callId
                : message.value?.method === "tools/call"
                  ? crypto.randomUUID()
                  : "";
            const controller = callId ? new AbortController() : null;
            if (callId && controller) {
              activeCalls.set(callId, { controller, peer: p });
            }
            try {
              const result = await handleRpc(
                message.value?.method,
                message.value?.params,
                {
                  ...(controller ? { signal: controller.signal } : {}),
                  peerId: p.__agpaPeerId,
                },
              );
              p.send({ reply: message.id, result });
            } catch (e) {
              p.send({
                reply: message.id,
                error: e?.message || "Flow RPC failed.",
              });
            } finally {
              if (callId) activeCalls.delete(callId);
            }
          }
        },
        () => {
          peers.delete(p);
          void abortPeerCalls(p, "", "peer_disconnected");
        },
      );
      p.__agpaPeerId = crypto.randomUUID();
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
    await abortPeerCalls(null, "", "manager_closed").catch(() => {});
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
    setFeatureEnabled,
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
  sanitizeInputFilePaths,
  deriveIndexedOutputPath,
  resolveNonOverwritingPath,
  validateSessionUrl,
  readFlowLedger,
  updateLastSession,
  recordFlowLedgerAsset,
  findFlowLedgerAsset,
  queryFlowLedger,
  getRecentLedgerRemoteUrls,
  appendFlowEvent,
  connectFlowIpc,
  createFlowImageManager,
};
