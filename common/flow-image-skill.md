---
name: antigravity-plugin-google-flow
description: Generate and edit images, videos, and music via Google Flow (Nano Banana / Imagen / Veo 3 / Lyria) using the user's shared embedded Gemini browser session and Google Flow quota instead of Antigravity's built-in quota. Supports text-to-image, image-to-image/reference editing, upscaling, text-to-video, frames-to-video (start/end frames), ingredients-to-video (multi-reference assets), clip extension, music/audio with style & lyrics, plus intelligent fallback via flow_inspect + flow_act for specialized Flow workflows. Trigger whenever the user asks to generate, edit, upscale, animate, extend, compose, or design an image, video, clip, music track, soundtrack, icon, banner, poster, mockup, or Nano Banana / Veo / Lyria visual or audio asset.
---

# Google Flow Full-Capability Generation & Editing (Images, Video & Music)

When the user asks to generate, edit, animate, extend, or compose an **image**, **video**, or **music/audio** asset, **prefer the `antigravity-plugin-google-flow` MCP server** so that generation uses the user's built-in shared Gemini browser session and Google Flow quota.

## Pre-Execution Confirmation & Experience Tiers

1. **New creations (`session_mode: "new"` or `session_mode: "branch"`) — Ask Every Time**:
   Unless the user has already explicitly stated BOTH choices in the current turn, you **MUST** first confirm two decisions with the user (prefer `ask_question` or a concise two-item confirmation):
   - **Execution channel**: Confirm whether to run this generation via the plugin's **built-in shared-session Google Flow** (note: the built-in browser uses an isolated shared Gemini session inside Antigravity and does **not** share login state with external browsers).
   - **Prompt handling (`prompt_mode`)**:
     - **Rewrite & refine (`prompt_mode: "rewrite"`)**: Let the model optimize/expand the prompt in the user's language and apply direct-generation or targeted-refinement guidance.
     - **Pass through verbatim (`prompt_mode: "passthrough"`)**: Send the user's exact original prompt directly to Google Flow without rewriting or adding prefixes.
2. **Iterative refinements on the same work (`session_mode: "refine"`)**:
   - When the user is iterating continuously on the **same asset** within the same conversation and has already confirmed the execution channel and `prompt_mode` for that work, you may reuse those confirmed choices directly without repeatedly interrupting them (unless they ask to change channel or prompt mode).
3. **Paid credit approval (`needs_credit_approval`) — HARD GATE in ALL Modes**:
   - Regardless of `session_mode` (`new` / `refine` / `branch`), whenever Google Flow returns `needs_credit_approval`, you **MUST NEVER** auto-approve. Always show `approvalPrompt` to the user and wait for explicit confirmation.

When the user supplies local reference image/video/audio file paths, pass them directly to the tool parameters without adding extra upload-confirmation prompts.

## Session Routing Decision Tree (`session_mode`, `target_asset_id`, `flow_history`)

Every successful `flow_generate_*` and `flow_act(extract_*)` call is automatically recorded in the persistent local ledger (`assetId`, `parentAssetId`, `version`, `sessionUrl`, `localPaths`), so you can reliably resume or roll back even after the Flow window is closed, Antigravity restarts, or you switch between `flow.google.com` and `www.flowmusic.app`.

Always pick `session_mode` explicitly according to user intent:

1. **Brand-new creation / "Nice, generate another new one"** → `session_mode: "new"`
   - Guarantees a clean new project on `flow.google.com` or a clean new chat/session on `www.flowmusic.app` (never leaks the previous track/project).
2. **Same-style sibling / cross-modal handoff ("Make another in this style" / "Turn that image into a video" / "Draw this character in a new scene")** → `session_mode: "branch"` + `target_asset_id`
   - For image→video on `flow.google.com`: reopens the parent project and attaches the parent image as `start_frame_path` / `reference_images` if not already supplied.
   - For music on `www.flowmusic.app`: forces a clean new chat (so old melody/lyrics never bleed in) while inheriting the parent track's `style` unless overridden, and records `parentAssetId`.
3. **Targeted modification of an existing work ("Change the chorus of that song" / "Edit the background of that image" / "Extend that video")** → `session_mode: "refine"` + `target_asset_id`
   - If the asset was created earlier or in another conversation and you don't have its `assetId`, call `flow_history` first (`media_type`, `query`) to locate it.
   - In `prompt_mode: "rewrite"`, clearly state what to keep unchanged and what specific region/section to modify.
   - Non-destructive versioning: unless `overwrite: true` is passed, saving to an existing `output_path` automatically writes `-v2`, `-v3`, etc., preserving earlier versions for A/B comparison.
4. **Rollback to an earlier version ("v1 was better, edit based on v1")** → call `flow_history` to find v1's `assetId`, then pass `session_mode: "refine"` + `target_asset_id: <v1 assetId>` (for images/videos, also pass v1's local file in `reference_images` / `start_frame_path` to anchor the model).
5. **User provides an external local file to edit/animate** → `session_mode: "new"` + `reference_images` / `start_frame_path` / `reference_media`.
6. **Timeout / recovery without re-spending credits**:
   - If a call returns `code: "timeout"` with `canRecoverLatest: true` and `sessionUrl`, check `flow_inspect` (or pass `expected_session_url: sessionUrl` to `flow_act(action: "extract_media" / "extract_image")`) to retrieve any finished output instead of blindly regenerating. The host automatically preserves version lineage (`parentAssetId` / `version`) for 15 minutes (or you may pass `parent_asset_id` and `prompt` explicitly).
7. **Multi-window concurrency & guardrails**:
   - Visual (`flow`: images/videos on `flow.google.com`) and Music (`flowmusic`: Lyria 4 on `www.flowmusic.app`) run in **two separate hidden muted slots** and execute in parallel without colliding.
   - When calling `flow_act` (`click`/`fill`/`press`/`extract_*`) after `flow_inspect` or `needs_credit_approval`, pass `expected_session_url` so the plugin never clicks stale refs if another task changed the page (returns `code: "sessionChanged"` instead of mis-clicking).
   - If a call returns `code: "slot_waiting_approval"` or `code: "busy_queued"`, inform the user clearly (another window is awaiting credit approval or the slot queue is full) rather than retrying in a tight loop.

## Default Single-Image, Background Mode & Multi-Image Handling Rules

- **Always run silently in the background by default**:
  - Do **NOT** pass `show_window: true` on `flow_generate_image`, `flow_generate_video`, `flow_generate_music`, `flow_inspect`, or `flow_act`, and do **NOT** call `flow_open_window` before generation unless the user explicitly asks to open/watch the Google Flow window. The top live banner already provides an "Open in standalone window" button if the user wants to peek.
- **Default to 1 image unless the user asks for multiple**:
  - When `prompt_mode: "rewrite"` and the user did not specify an image count, explicitly include a single-image instruction in `prompt` in the user's language (e.g. `仅生成1张图片`, `generate only 1 image`, `画像は1枚のみ生成`) and pass `count: 1` (or omit `count`).
  - Only when the user explicitly requests multiple images (e.g. "生成 2 张" / "generate 4 variations"), write the requested count into `prompt` and pass `count: 2..4`.
  - When `prompt_mode: "passthrough"`, strictly keep the user's original prompt untouched without adding count instructions.
- **Report all saved images when multiple are generated**:
  - If Google Flow outputs more than 1 image (e.g. due to account defaults), all deduplicated images are saved automatically and returned in `savedPaths` and `images`.
  - Whenever `savedPaths.length > 1`, present **every** saved file path to the user (never silently hide extra generated images).

## Strategy: High-Frequency Presets First, Agent Intelligent Fallback for Complex / Niche Tasks

### 1. High-Frequency Preset Tools

- **Images (`flow_generate_image`)** — Text-to-Image, Image-to-Image / Reference Edit, Style & Character Reference, Upscale:
  - `prompt` (required): Prompt text in the user's language (verbatim when `prompt_mode: "passthrough"`).
  - `prompt_mode`: `"rewrite"` (default) | `"passthrough"`.
  - `count` (optional integer `1..4`, default `1`): Target image count.
  - `reference_images` (optional array of 1–4 absolute local image paths `.png/.jpg/.jpeg/.webp`): Uploaded silently to Google Flow for image-to-image editing, background swap, style transfer, character consistency, or upscaling.
  - `edit_mode` (optional): `"generate"` (default) | `"edit"` (auto-selected when `reference_images` is given) | `"style_reference"` | `"character_reference"` | `"upscale"`.
  - `aspect_ratio` (optional): `"1:1"`, `"16:9"`, `"9:16"`, `"4:3"`, `"3:4"`.
  - `model` (optional): e.g. `"Nano Banana"`.
  - `session_mode` (optional): `"auto"` | `"new"` | `"refine"` | `"branch"`.
  - `target_asset_id` / `session_url` (optional): Resume a tracked asset from `flow_history` or navigate directly to an allowed Flow URL.
  - `overwrite` (optional boolean, default `false`): When `false`, existing `output_path` files are preserved by saving incremented `-v2`, `-v3` files.
  - `new_project` (optional boolean, default `false`): Legacy alias for `session_mode: "new"`.
  - `output_path` (recommended): Absolute path ending in `.png`, `.jpg`, `.jpeg`, or `.webp` (extra outputs auto-saved as `<name>-2.<ext>`, etc.).

- **Videos (`flow_generate_video`)** — Text-to-Video, Frames-to-Video (Start / Start+End), Ingredients-to-Video (Multi-Reference), Clip Extension:
  - `prompt` (required), `prompt_mode` (`"rewrite"` | `"passthrough"`).
  - `mode` (optional): `"text_to_video"` (default) | `"frames_to_video"` (auto-selected when `start_frame_path` or `end_frame_path` is provided) | `"ingredients_to_video"` (auto-selected when `reference_images` is provided) | `"extend"` (continue/extend the current video).
  - `start_frame_path` / `end_frame_path` (optional absolute local image paths): Animate a still image or interpolate smoothly between a start frame and an end frame.
  - `reference_images` (optional array of 1–3 absolute local image paths): Ingredients-to-Video assets (characters, products, environments, styles) to maintain cross-shot consistency.
  - `camera_motion` (optional): e.g. `"slow zoom in"`, `"pan left"`, `"orbit"`, `"dolly forward"`, `"static"`.
  - `with_audio` (optional boolean): Enable or mute Veo native synchronized audio/dialogue.
  - `aspect_ratio`, `duration` (e.g. `"5s"`, `"8s"`), `model` (e.g. `"Veo 3"`), `session_mode`, `target_asset_id`, `session_url`, `overwrite`, `new_project`, `output_path` (`.mp4`, `.webm`, `.mov`).

- **Music & Audio (`flow_generate_music`)** — Google Flow Music (`https://www.flowmusic.app/`, Lyria 4): Text-to-Music, Instrumental/Vocal, Lyrics, Reference Soundtrack:
  - Automatically routes to Google's official standalone Lyria 4 music studio (`https://www.flowmusic.app/`) using the shared embedded Google session (`persist:agpa-gemini`), and switches back to `https://flow.google.com/` when generating images or videos.
  - `prompt` (required), `prompt_mode` (`"rewrite"` | `"passthrough"`).
  - `instrumental` (optional boolean): `true` for instrumental-only, `false` for vocals.
  - `style` (optional): Genre, mood, instrumentation, or BPM (e.g. `"cinematic synth, 118 BPM, energetic"`).
  - `lyrics` (optional): Custom song lyrics.
  - `reference_media` (optional array of 1–2 local image/video/audio paths): Reference context for scoring or style matching.
  - `duration` (e.g. `"30s"`, `"60s"`), `model`, `session_mode`, `target_asset_id`, `session_url`, `overwrite`, `new_project`, `output_path` (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.aac`; extension is automatically aligned to the actual returned audio container such as `.m4a` for `audio/mp4`).
  - **Self-driving fallback & temporary soundtrack fallback**: If `www.flowmusic.app` uses an updated control/download flow or if operating inside `flow.google.com` returns `code: "musicRequiresVideoExport"`, inspect `pageSnapshot` / `screenshotPath` via `flow_inspect` and drive the page with `flow_act` (or pair the temporary track with a minimal video and extract audio).

- **History Lookup (`flow_history`)** — Read-only Local Asset & Session Ledger:
  - `media_type` (`"all"` | `"image"` | `"video"` | `"music"`), `query` (optional keyword matching title, prompt, local paths, or `assetId`), `limit` (`1..30`, default `10`).
  - Returns matching assets in reverse chronological order with `assetId`, `parentAssetId`, `version`, `mediaType`, `title`, `promptSnippet`, `sessionUrl`, `localPaths`, dimensions/duration, and `createdAt`.

### 2. Intelligent Agent Fallback (`flow_inspect` + `flow_act`)

Use `flow_inspect` + `flow_act` whenever:
- A preset tool fails with `canSelfDrive: true` (e.g. `submitNotConfirmed`, `uploadFailed`, `composerNotFound`, `timeout`, `flowError`, or redesigned UI); **OR**
- The user requests a **complex / niche Google Flow workflow** not covered by a single preset call (e.g. SceneBuilder multi-shot assembly, 4K upscale export button, video-to-video object removal, stem isolation, browsing past projects/assets, or checking remaining Flow credits).

How to self-drive cleanly:
1. Inspect the returned `pageSnapshot` (`elements` with refs `e1..eN`, `activeModes`, `credits`, `fileInputs`, `attachmentCount`, `composer`, `images`, `media`, `alerts`, `textSnippet`) and view `screenshotPath` via `read_file`. Call `flow_inspect` anytime for a fresh snapshot + screenshot.
2. Execute targeted steps with `flow_act`:
   - `action: "click"` (`ref`, `text`, or `x`/`y`): switch modes, pick models/options, open detail views, trigger 4K download/extend/SceneBuilder controls.
   - `action: "fill"` (`ref`, `value`, `clear: true`): enter prompts or settings text.
   - `action: "press"` (`key`, e.g. `"Enter"`, `"Meta+Enter"`, `"Escape"`).
   - `action: "upload_files"` (`file_paths`, optional `upload_slot`: `"reference"|"start_frame"|"end_frame"|"ingredients"|"media"`, optional `ref`/`text` for the trigger button): silently upload local files without popping an OS file picker.
   - `action: "scroll"` (`scroll_direction`: `"down"|"up"|"top"|"bottom"`, `scroll_amount`, optional `ref`): scroll canvas, history, or project lists.
   - `action: "new_project"`: start a fresh Google Flow project/session.
   - `action: "navigate"` (`url` on `flow.google.com`, `labs.google`, or `www.flowmusic.app`) / `action: "wait"` (`ms`, up to `15000`).
   - `action: "extract_image"` / `action: "extract_media"` (`media_type`: `"image"|"video"|"music"`, `output_path`, optional `image_index`/`media_index`, optional `expected_session_url`, `parent_asset_id`, `prompt`, `overwrite`): save generated output to disk and record version lineage in the local ledger.

### 3. Credit Approval Gate (`needs_credit_approval`), Sign-In & Human Action Rules

- **Credit Approval Gate (`needs_credit_approval`) — NEVER Auto-Approve**:
  - For paid video/media generations, Google Flow may display a credit-spending approval card (e.g. "Spend 12 credits to generate 1 video?"). The tool immediately stops waiting and returns `code: "needs_credit_approval"` with `sessionUrl`, `approvalPrompt`, `approveRef`, `approveAlwaysRef`, and `rejectRef`.
  - **You MUST NOT click approve automatically.** Present `approvalPrompt` clearly to the user and ask whether to approve (once / always in project) or reject.
  - Only after the user explicitly confirms, call `flow_act(action: "click", ref: approveRef, expected_session_url: sessionUrl)` (or `approveAlwaysRef` / `rejectRef`), then wait and retrieve the finished asset via `flow_act(action: "extract_media", media_type: "video", expected_session_url: sessionUrl, output_path: ...)`.
- Because Flow runs hidden in the background by default, if a call reports `needs_sign_in` (`reason: "isolated_embedded_session"`), **explain clearly to the user why re-login is needed**: the plugin's built-in Google Flow browser uses an isolated shared Gemini session inside Antigravity and **does not share login state with external browsers**. Offer to call `flow_open_window` (or guide them to click "Open Google Flow" in Settings) so they can sign in, then retry once they confirm.
- If Flow reports `needs_consent` or `needs_human_check` (CAPTCHA / verification), **never attempt to bypass verification** — ask the user to open the Google Flow window (via Settings or `flow_open_window` after asking) and complete it directly, then retry.
- Use `flow_open_window` only when the user explicitly asks to open the Google Flow window or needs to complete sign-in / verification / inspect credits visually.
- Fall back to Antigravity's built-in `image-generator` only if the user explicitly asks for it, declines using Google Flow, or Google Flow is genuinely unavailable/out of credits.
