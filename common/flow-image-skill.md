---
name: antigravity-plugin-google-flow
description: Generate images via Google Flow (Nano Banana / Imagen) using the user's shared embedded Gemini browser session and Google Flow quota instead of Antigravity's built-in image-generator quota. Trigger whenever the user asks to generate, create, draw, illustrate, or design an image, icon, banner, poster, mockup, or Nano Banana visual asset.
---

# Google Flow Image Generation (Nano Banana)

When the user asks to generate an image (illustrations, UI assets, icons, photos, banners, posters, or Nano Banana visuals), **prefer the `antigravity-plugin-google-flow` MCP server over the built-in `image-generator` subagent** so that generation uses the user's Google Flow quota instead of Antigravity's quota.

## Strategy: Preset First, Model-Driven Fallback on Failure

### 1. Fast Preset Path (`flow_generate_image`)
Start by calling `flow_generate_image` on MCP server `antigravity-plugin-google-flow`:
- `prompt` (required): Detailed visual description in **the same language as the user's request by default** (do NOT translate Chinese or other user languages into English unless the user explicitly asks for English).
- `output_path` (recommended): Absolute destination path where the generated image should be saved (e.g. inside the user's workspace or artifact directory).
- `aspect_ratio` (optional): `"1:1"`, `"16:9"`, `"9:16"`, `"4:3"`, or `"3:4"`.
- `model` (optional): Preferred model label when requested (e.g. `"Nano Banana"`).
- `show_window` (optional): Set `true` if the user wants to watch the Google Flow window live.

### 2. Model-Driven Self-Selection Fallback (`flow_inspect` + `flow_act`)
If `flow_generate_image` fails (`canSelfDrive: true`, e.g. `submitNotConfirmed`, `composerNotFound`, `timeout`, `flowError`, or Google Flow updated its UI / opened an interactive choice):
- **Do NOT blindly repeat the identical `flow_generate_image` call.**
- Inspect the returned `pageSnapshot` (visible interactive `elements` with refs `e1`, `e2`, ..., `composer`, `images`, `alerts`, `textSnippet`) and, when `screenshotPath` is returned, inspect it with `read_file` to see the exact live Flow UI.
- Call `flow_inspect` anytime to refresh element refs and capture a fresh screenshot.
- Use `flow_act` to choose and drive the right steps yourself:
  - `action: "click"` (`ref`, `text`, or `x`/`y`): open a project, switch to Images mode, select a model/aspect ratio, answer a Flow assistant prompt, or click the real send button (`→`).
  - `action: "fill"` (`ref`, `value`, `clear: true`): cleanly clear and type the prompt without concatenating old text.
  - `action: "press"` (`key`, e.g. `"Enter"`, `"Meta+Enter"`, `"Escape"`).
  - `action: "wait"` (`ms`, up to `15000`): wait for image generation to finish, then re-inspect.
  - `action: "navigate"` (`url` on `flow.google.com` or `labs.google`): return to the Flow home/project page if needed.
  - `action: "extract_image"` (`output_path`, optional `image_index`): download the generated full-resolution image (2K/4K when available) and save it to disk.

### 3. Human Action & Built-in Fallback Rules
- If Flow reports `needs_sign_in`, `needs_consent`, or `needs_human_check` (CAPTCHA / verification), **never attempt to bypass verification** — tell the user the Google Flow window is open so they can complete sign-in/verification directly, then retry once they confirm.
- Use `flow_open_window` if the user asks to open Google Flow manually to inspect credits, sign in, or manage projects.
- Fall back to Antigravity's built-in `image-generator` only if the user explicitly asks for it, needs local image-to-image editing Flow cannot perform, or Google Flow is genuinely unavailable/out of credits after inspecting the error.
