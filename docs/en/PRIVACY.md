<p align="center">
  <a href="../PRIVACY.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/PRIVACY.md">繁體中文</a> · <a href="../ja/PRIVACY.md">日本語</a> · <a href="../ko/PRIVACY.md">한국어</a> · <a href="../es/PRIVACY.md">Español</a> · <a href="../fr/PRIVACY.md">Français</a> · <a href="../de/PRIVACY.md">Deutsch</a>
</p>

# Privacy & Data Boundaries

This repository contains only plugin integration code, generic test fixtures, and documentation screenshots. It holds no Google/Microsoft credentials, cookies, conversation transcripts, local project paths, or private user configs.

Local diagnostic logs, temporary build artifacts, and personal configs are excluded via `.gitignore`. Platform install scripts copy only the managed files explicitly listed in `common/distribution.json` rather than the entire repository.

## Optional Computer Use

The optional Cua Driver integration stores only your access scope, selected executable paths, capability manifest, and its dedicated MCP config entry locally. Disabling removes the MCP entry while preserving local preferences; none of these files are ever uploaded or published.

- **Full desktop** runs under the driver's standard `standard` permissions. Screen contents, window metadata, and screenshots captured during a task are passed back to your active Antigravity model — be mindful of sensitive content visible on screen.
- **Selected apps** runs in `bounded` mode with an enforced app allowlist.
- The plugin forces telemetry off for every driver process it spawns (`CUA_DRIVER_RS_TELEMETRY_ENABLED=0`, `CUA_TELEMETRY_ENABLED=0`), adds no global auto-approve rules, and filters out direct shell/filesystem tools and browser-profile attachment.
- **Screenshot self-test** captures a single frame inside the local driver process, discards the image immediately in memory, and reports only pass/pending status — it is never sent to any model or saved to disk.
- **Check Cua Driver updates** queries only the public GitHub Releases API for `trycua/cua` without sending credentials, screenshots, or local paths.

## External Browser

External browser connects to the browser chosen in Settings via the official `chrome-devtools-mcp` package. When the bundled version is older, the plugin downloads the SHA-512-verified pinned release from npm and unpacks it privately inside the plugin config directory, requiring no browser extension. The plugin reads only the target browser's `DevToolsActivePort` discovery file and connects over loopback; it never copies cookies, passwords, history, or browser profiles, and disables usage metrics, update checks, and CrUX requests by default. Authorization is governed by the browser's own remote debugging switch. Disabling or switching browsers terminates the previous tool process immediately and removes its MCP entry. Embedded Gemini web pages have no access to these tools.

## Plugin Updates, UI Language & Thinking Translation

- **Plugin updates**: Automatic and manual update checks contact only the public GitHub Releases API and release-asset CDN for `L245T/antigravity-plugin` using a generic User-Agent, carrying no conversation, account, project, or Computer Use data.
- **8-language UI & planning language sync**: Language preferences are stored strictly locally. UI localization happens entirely inside the local renderer and reverts to English in one click. Only when **Sync agent planning language** is enabled (and a non-English language is active) does the plugin write a comment-delimited language rule block to local `~/.gemini/GEMINI.md`, removing it automatically when toggled off or switched back to English without touching your other global rules.
- **Paragraph-by-paragraph thinking translation (optional)**: Only when enabled and when you manually expand a thinking block does the main-process translation service send those thinking paragraphs through a rate-limited queue to Google Translate's public endpoint. Requests carry no account credentials, cookies, code context, or session metadata and consume zero Gemini quota; translations live only in an in-memory LRU cache.

## Desktop Pet, Library, Model Preferences & Logs

- **Native desktop pet**: The standalone pet process receives only compact state enums over local stdio (idle/thinking/output throughput/satellite count/bubble prompt). It never accesses the network, workspace data, or account credentials. It downloads a SHA-256-verified signed release archive from this repository's GitHub Releases only when you click install or confirm the first-run prompt.
- **Library**: Performs on-demand read-only scans of local artifact directories, `.user_uploaded` attachments, and bounded transcript references without copying files or uploading anything to online converters. Only favorites and manually added paths are saved locally in `library.json`.
- **Model preferences**: Per-model thinking depth preferences are saved locally in `models.json`.
- **Background logs**: Helper daemon logs record only bounded event codes and standard OS error codes — never raw exception text, stack traces, local paths, URLs, or document/request bodies.
- **Gemini external links**: External links open in your system default browser without transferring embedded WebView cookies or login state and without logging link URLs.
