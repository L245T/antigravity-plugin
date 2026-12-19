<p align="center">
  <a href="../LIBRARY.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/LIBRARY.md">繁體中文</a> · <a href="../ja/LIBRARY.md">日本語</a> · <a href="../ko/LIBRARY.md">한국어</a> · <a href="../es/LIBRARY.md">Español</a> · <a href="../fr/LIBRARY.md">Français</a> · <a href="../de/LIBRARY.md">Deutsch</a>
</p>

# Offline Library

Open **Library** directly below **Automations** in the sidebar. The default view is **Generated**; **Uploaded** lists conversation attachments and manually added files; **All** combines both. Search, file-type filters, and **Favorites** operate independently per view, with sorting by date, name, or size. Every card displays its source, and duplicate paths appear only once. Clicking **Add files** registers supported local files in place without copying them; **Remove from Library** only removes the index entry and never deletes the underlying file.

## Indexing Scope

Library scans only saved files inside Antigravity's local conversation artifact directories and supported output files referenced by file-writing tools or file links in assistant transcripts. It never scans your home directory, browser profiles, or full project trees. Supported local attachments under each conversation's `.user_uploaded` directory appear in **Uploaded**. Hidden metadata, internal logs, temporary directories, and symlinks are excluded. Remote-only attachments, files no longer on disk, or files outside the official upload directory can be registered manually via **Add files**.

Click **Refresh Library** to pick up new or updated files. To keep resource usage bounded, large transcript and directory scans have size caps; if a scan is truncated, the UI shows a notice and provides a shortcut to add files manually.

To hide Library, go to **Settings → Appearance → Library → Enable Library** and turn it off. This removes the sidebar entry, closes previews, and stops indexing while preserving your favorites and manually added paths without deleting any original files.

## Local Preview Capabilities

File cards load previews lazily as they enter the viewport: raster images (including images over 512 KB), PDF first pages, and self-contained 3D models render thumbnails; documents and HTML files show content excerpts. HTML card thumbnails never run scripts or fetch remote resources. Unsupported or oversized files keep a generic type icon. Previewing runs inside a single sandboxed renderer with a bounded in-memory thumbnail cache; closing or disabling Library tears down the renderer immediately, and thumbnails are never written to disk.

| Format | Built-in Preview |
| --- | --- |
| DOCX | Read-only paginated rendering with standard layout, images, and tables (complex Word features may vary slightly) |
| XLSX | Sheet tabs and saved cell values, capped at 1,000 rows × 100 columns per sheet (no formula recalculation or chart rendering) |
| PPTX | Slide text and embedded images (not a pixel-exact layout or animation player) |
| Markdown, Plain Text, TeX | Formatted Markdown or raw source view (TeX is not compiled) |
| Images, Audio & Video | Native local viewing and playback via Chromium's built-in codecs |
| PDF | Offline PDF.js viewer with pagination and text selection |
| GLB, self-contained glTF, STL, OBJ, PLY | Interactive 3D orbit, zoom, and pan (no external textures, external buffers, or compressed mesh extensions) |
| HTML | Isolated sandbox interactive preview; remote resources are blocked by default, with a per-session **Allow online resources** toggle for HTTPS assets |
| ODT, ODS, ODP, RTF | Listed in Library with Reveal in folder and open via your system default app |

Files larger than 25 MiB are still listed but skip the built-in viewer. Click **Show in folder** to reveal any file in your file manager; generated files also include **Open conversation** when their source thread is traceable.

For PDF, Markdown, audio, and video files that already have a matching file link in their source conversation, **Open in Antigravity** hands them straight to the native side panel.

Selecting text inside a supported document preview and clicking **Discuss selection** appends the file path and excerpt to the native composer draft without overwriting existing draft text or auto-sending.

## Strictly Local Processing

All preview engines are bundled offline with the plugin and loaded on demand; documents are never uploaded to online converters. Viewers run inside a sandboxed iframe with an opaque origin and have zero access to Node.js, native app APIs, or agent tools. HTML previews allow HTTPS fetches only after clicking **Allow online resources**, and that grant resets as soon as the preview closes.

Only favorites and manually added paths are persisted in the plugin-private `library.json`; indexed directories and transcript references live strictly in memory. Sidebar mode and the Library toggle are stored in private `workspace.json`. Official conversation files and original documents remain read-only.
