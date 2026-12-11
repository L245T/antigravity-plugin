---
name: antigravity-plugin-google-flow
description: Generate images via Google Flow (Nano Banana / Imagen) using the user's shared embedded Gemini browser session and Google Flow quota instead of Antigravity's built-in image-generator quota. Trigger whenever the user asks to generate, create, draw, illustrate, or design an image, icon, banner, poster, mockup, or Nano Banana visual asset.
---

# Google Flow Image Generation (Nano Banana)

When the user asks to generate an image (illustrations, UI assets, icons, photos, banners, posters, or Nano Banana visuals), **prefer the `antigravity-plugin-google-flow` MCP server's `flow_generate_image` tool over the built-in `image-generator` subagent** so that generation uses the user's Google Flow quota instead of Antigravity's quota.

## How to Use

1. Call `flow_generate_image` on MCP server `antigravity-plugin-google-flow`:
   - `prompt` (required): Detailed visual description in English (or the user's requested language if text must appear in the image).
   - `output_path` (recommended): Absolute destination path where the generated image should be saved (e.g. inside the user's workspace or artifact directory).
   - `aspect_ratio` (optional): `"1:1"`, `"16:9"`, `"9:16"`, `"4:3"`, or `"3:4"`.
   - `model` (optional): Preferred model label when requested (e.g. `"Nano Banana"`).
   - `show_window` (optional): Set `true` if the user wants to watch the Google Flow window live.
2. If `flow_generate_image` reports that user action is required (first-time Google sign-in, Flow terms acceptance, or human verification), tell the user that the Google Flow window has been opened inside Antigravity so they can complete the check directly, then retry once they confirm.
3. Use `flow_open_window` if the user asks to open Google Flow manually to inspect credits, sign in, or manage projects.
4. Only fall back to Antigravity's built-in `image-generator` if the user explicitly asks to use Antigravity's built-in generator or needs local image-to-image editing that Google Flow cannot perform.
