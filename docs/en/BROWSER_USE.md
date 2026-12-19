<p align="center">
  <a href="../BROWSER_USE.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/BROWSER_USE.md">繁體中文</a> · <a href="../ja/BROWSER_USE.md">日本語</a> · <a href="../ko/BROWSER_USE.md">한국어</a> · <a href="../es/BROWSER_USE.md">Español</a> · <a href="../fr/BROWSER_USE.md">Français</a> · <a href="../de/BROWSER_USE.md">Deutsch</a>
</p>

# External Browser

Connect Antigravity directly to your regular Chromium browser and its existing logins using Google's official Chrome DevTools MCP server — no browser extension or manual package installation needed. For the built-in browser or other native backends, see Antigravity's official [browser docs](https://antigravity.google/docs/browser).

## Connection Steps

1. Open **Settings → Browser → External browser** and turn the switch on.
2. Select the browser you want to connect:
   - **macOS / Linux**: Click **Connect browser** to open your browser's remote debugging settings page directly.
   - **Windows**: Copy the address shown on the settings page, paste it into your browser's address bar, and open the **Remote debugging** settings page.
3. Enable **Allow remote debugging** in the browser. On Windows, return to Antigravity and click **Connect browser**. Approve the authorization prompt shown by your browser. If you have multiple profiles, windows, or PWAs open, the prompt may appear in another window — check each one. Once connected, the settings page updates automatically.

You can then ask Antigravity in any conversation to navigate pages, click elements, fill forms, inspect the DOM, take screenshots, or examine console logs and network requests in your connected browser. Authorization applies to the connected browser instance, not individual tabs.

The first connection may take a moment while the official component initializes the active tabs; the UI displays a progress indicator in the meantime. If you accidentally dismiss the browser prompt, click **Connect browser** again. If the remote debugging toggle is missing in your browser, update the browser first (support varies across Chromium derivatives). Custom user-data directories are not scanned automatically yet. The plugin never restarts your browser, edits browser preferences, copies your profile, or exposes a debugging port silently in the background.

## Controls

- **Browser**: Switch the target browser; automatically shuts down the previous tool session.
- **Enable / Disable**: Disabling terminates the tool process, removes its dedicated MCP entry, and collapses the page back to the toggle.

Your chosen browser is remembered locally. Existing remote debugging approval is reused whenever the browser permits it; the browser may prompt again when required. Antigravity's native MCP tool-approval rules apply as usual. External browser tools are exposed only to the native Antigravity agent and never to embedded Gemini web pages.

### Browser Automation Banner

The "controlled by automated test software" banner at the top of the browser window comes from Chromium itself; the plugin cannot alter or hide it. The agent has a **`release_browser`** tool to release control once a task finishes. As a safety net, the plugin also disconnects automatically after **60 seconds of browser inactivity** (including after connection tests), waiting for any active operation to finish first. Refreshing the settings page or listing tools neither keeps the connection alive nor triggers a reconnect, and your open windows and tabs stay untouched. The next browser task reconnects on demand. A status of **Ready when needed** means configuration passed and control is currently released. If the banner lingers after disconnect, toggle **Allow remote debugging** off and back on in your browser settings to reset it. Do not pass launch flags to suppress Chromium's automation banner.

## Compatibility

The plugin runs the official unmodified `chrome-devtools-mcp` package (currently pinned to vetted version **1.12.0**). When Antigravity's bundled version is older, clicking Connect downloads that pinned version from npm, checks its SHA-512 integrity hash, and extracts it privately into the plugin config directory — no `npm` CLI, browser extension, or profile copying required. If the bundled version already meets the requirement, it is reused directly. Official support targets Chrome and Chrome for Testing; detected Brave, Edge, Chromium, Vivaldi, and Opera installations are also listed and communicate over the same DevTools protocol (exact behavior depends on each browser's implementation). On macOS, supported browsers are discovered automatically in `/Applications` and `~/Applications`.

The native `/browser` command continues using Antigravity's own browser setup. This feature registers a separate MCP server for the official DevTools tools without hijacking native commands.

## Legacy Extension Cleanup

The plugin no longer deploys or depends on the old Antigravity Browser extension. Existing users can remove that extension from their browser's extensions page without affecting profiles, logins, or browsing history.

## Upstream Documentation

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [Browser connection configuration](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)
- [Antigravity native `/browser` command docs](https://antigravity.google/docs/commands/browser)
