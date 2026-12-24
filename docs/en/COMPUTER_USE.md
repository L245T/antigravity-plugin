<p align="center">
  <a href="../COMPUTER_USE.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/COMPUTER_USE.md">繁體中文</a> · <a href="../ja/COMPUTER_USE.md">日本語</a> · <a href="../ko/COMPUTER_USE.md">한국어</a> · <a href="../es/COMPUTER_USE.md">Español</a> · <a href="../fr/COMPUTER_USE.md">Français</a> · <a href="../de/COMPUTER_USE.md">Deutsch</a>
</p>

# Computer Use

Provides desktop-control tools to the **native Antigravity agent** via the maintained [Cua Driver](https://github.com/trycua/cua/tree/main/libs/cua-driver). The agent uses whatever model you currently have selected; the driver itself needs no separate model API key. Embedded Gemini web pages remain in an isolated web session and never receive these desktop tools.

## Quick Start

1. Open **Settings → Computer use**, a dedicated page in the Settings sidebar. The Settings sidebar shows icons, and its "Projects" section is collapsible while keeping your configured project appearances.
2. Turn on the **Computer use** toggle at the top. It reuses your previously saved access scope, defaulting to **Full desktop** on first setup. Once enabled, if you want to restrict access to an allowlist of apps, switch to **Selected apps** and click **Apply access changes**.
3. A centered progress dialog displays the current step, status indicator, per-check progress, and actual download size (MB). Click **Continue in background** or press `Esc` to hide the dialog while setup finishes; click **Cancel setup** to abort and roll back. Setup downloads the pinned driver, verifies its SHA-256 digest, installs the GNOME desktop extension when needed, writes the plugin-owned MCP config and skill files, checks the protocol handshake, and asks Antigravity to refresh only this server.
4. Complete the OS permission prompts:
   - **macOS**: In **System Settings → Privacy & Security**, grant Antigravity **Accessibility** and **Screen & System Audio Recording**. The **macOS system permissions** card on the settings page includes one-click **Open System Settings** buttons. Once granted, click **Refresh status** or **Test screenshot** inside **Connection details** to verify.
   - **Linux (GNOME/Wayland)**: The desktop extension requires **logging out and back into your Linux session once** to load. Save your work, log out from the system menu, log back in, reopen Antigravity, and click **Refresh status** in **Connection details**. Locking/unlocking the screen, restarting the app, or signing out of Google will not load the extension. The wizard never logs you out or restarts your apps automatically.
5. Start a new **Antigravity conversation** and describe the goal (existing threads may still cache the previous tool list).

Try: *"Open Calculator, compute 6 × 7, and verify the result shown on screen."* The agent should actually **see 42** in the app, not just report that tool calls returned success.

**Connection details** starts collapsed with the overall connection status shown on the right of its header. Expand it for driver update checks, per-item diagnostics, and the uninstall button. The checklist reports each check row by row (green checkmark = passed, orange dot = pending): driver installation, MCP registration, agent skill, MCP protocol handshake, native Antigravity server detection, and desktop extension status. In **Full desktop** mode, the screenshot self-test runs once automatically as soon as system access is ready; if it fails, it stays pending without background polling, and you can retry manually via **Test screenshot**. The plugin discards the returned screenshot immediately after verification, reports only pass/pending status, and never simulates mouse or keyboard input. **Selected apps** mode skips the full-desktop screenshot test, and a passing MCP handshake alone never marks screenshot verification as passed.

If an upstream Antigravity update prevents automatic MCP refresh, refresh manually under native **Customizations → Installed → MCP servers** (or the equivalent Settings view), or reopen Antigravity when convenient.

On Linux, if the background service starts before the graphical login finishes, it recovers only the required display environment variables from the user `systemd` session so the driver detects Wayland/X11 and the GNOME extension accurately. Unknown sessions stay pending and manual screenshot tests report the detection error instead of silently downgrading to MCP-only checks.

## Checking for Cua Driver Updates

Click the refresh icon next to the driver version inside **Connection details** to query upstream releases. The icon spins while querying, then opens a dialog showing the current pinned version, the latest upstream release, release notes, or any network error. The check reads official GitHub Releases for `trycua/cua` and matches only standard numeric tags `cua-driver-rs-vX.Y.Z`, filtering out other components, drafts, nightlies, and suffixed previews; if a numeric release is flagged as prerelease on GitHub, the dialog notes that clearly. Successful results are cached for 1 minute.

This check never downloads or runs a new version automatically. Setup always installs only the SHA-256-pinned vetted release; support for newer driver releases ships with plugin updates.

## Access Scope

| Mode | Capabilities |
| --- | --- |
| **Full desktop** | Discovers apps and windows, captures desktop and window frames, moves/clicks/drags the pointer, types keyboard input, and launches apps. The driver runs in its regular `standard` permission mode, preserving normal protected-target and authorization checks. |
| **Selected apps** | Restricts access to allowlisted executable paths, their windows, and launching them. Uses the driver's `bounded` mode with a capability manifest, excluding global app enumeration and full-desktop screenshots. Includes a detected-apps picker for quick selection alongside manual absolute path entry. |

After changing the scope, click **Apply access changes** to take effect. The old lease is revoked before restarting under the new scope. Choosing **Full desktop** does not bypass approvals — Antigravity's native tool-approval policies remain in force.

In either mode, the bridge exposes only the vetted GUI tool set (in driver `0.85.0`: 17 tools for **Full desktop**, 14 tools for **Selected apps**), explicitly excluding direct shell execution, arbitrary scripting, filesystem tools, process termination, and browser-profile attachment. Still, operating apps through their GUI can modify files, accounts, or logged-in app state, and visible screen content may be sent to Antigravity's active model. These limits apply only to this driver and do not affect Antigravity's own terminal tools or other processes on your machine.

## Enabling, Disabling & State Transitions

The top switch reflects live connection state directly. Turning it **OFF** revokes desktop access and disconnects the native agent while keeping the installed driver and saved scope on disk. Turning it **ON** reconnects or sets up using your saved config (defaulting to **Full desktop** on first run) and reuses the already-installed vetted driver. When enabled, scope edits are saved by clicking **Apply access changes**.

The top toggle acts as the single connection master control; even after sending the progress dialog to the background, you can use it to cancel setup. The progress dialog also includes **Cancel setup**. The red **Remove Computer use** button deletes managed components after confirmation.

When the selected scope and app list match the saved configuration, **Apply access changes** stays disabled; it activates only when the scope or app set actually changes. Reordering apps or adding duplicate paths does not count as a permission change.

When disabled, the page collapses to just the top switch and a short description, hiding scope controls, diagnostics, version checks, uninstall, and examples. Re-enabling restores the full page and saved settings. Any setup error stays visible rather than failing silently.

Even when the OS "Reduce motion" accessibility setting is enabled, the task-loading spinner stays animated so background progress remains clear; all other system motion preferences are respected.

## Disconnecting & Canceling Setup

Turning off the switch aborts any in-flight setup, revokes the lease, and removes only the plugin-owned MCP entry without touching unrelated MCP servers. The bridge checks revocation every 300 ms, exiting cleanly first and terminating forcefully if needed (an individual action already dispatched cannot be undone). The driver binary, saved access scope, and bundled skill stay on disk for quick reconnection later.

Platform disable scripts (such as `./macos/disable.sh` and `./linux/disable.sh`) also disconnect Computer Use. In **Selected apps** mode, capability sessions last 8 hours with a 30-minute idle timeout (reconnect to start a fresh session); **Full desktop** uses the driver's standard session lifetime.

## Uninstalling & Reinstalling

Go to **Settings → Computer use → Connection details → Remove Computer use** (red button) and confirm; clicking Cancel or pressing `Esc` leaves everything intact. Removal revokes the connection, deletes only the plugin-owned MCP entry, and cleans up the managed driver, state files, and any unmodified auto-generated skill. Flipping the top toggle back on downloads and configures everything again.

Other MCP servers, conversation history, Antigravity/Gemini data, independent Cua installs on your system, and the shared **WinRects GNOME extension** on Linux are untouched. If you edited the skill file manually, removal keeps it and prompts you to rename or delete it yourself. If the driver directory is unrecognized or the install receipt is missing/invalid, cleanup halts to avoid deleting unknown files.

## macOS

Setup downloads and verifies the official macOS universal binary (`arm64` Apple Silicon & `x64` Intel) `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz` and runs the MCP bridge in direct mode (`cua-driver mcp --direct`), with no separate `CuaDriver.app` or desktop extension required.

Before first use, grant Antigravity two permissions in **System Settings → Privacy & Security**:

- **Accessibility**: Allows Antigravity to click, type, and interact with desktop windows.
- **Screen & System Audio Recording**: Allows Antigravity to capture desktop and window frames.

On macOS, **Settings → Computer use** includes a **macOS system permissions** section with **Open System Settings** buttons that jump straight to each pane. After granting both, click **Refresh status** or **Test screenshot** in **Connection details** to verify all 7 checks pass.

## Linux

Setup installs the official `x86-64` or `ARM64` driver archive. It requires an active graphical session and AT-SPI support (`at-spi2-core` and `libxi6` on some distributions). Setup never invokes `sudo`, never edits `PATH`, and never installs the deprecated `cua-agent` or vision-model packages.

GNOME/Mutter Wayland uses the bundled WinRects Shell extension and may request system Portal approval. The installer preserves newer versions of the shared extension and leaves your other enabled extensions alone. Until GNOME loads the extension, the page shows a compact activation banner with explicit logout/login instructions. Support varies across X11, GNOME, KDE, and other compositors; see the [upstream platform support guide](https://cua.ai/docs/cua-driver/concepts/platform-support).

Note: A passing MCP handshake only confirms the protocol and tool list — it **does not** guarantee OS screen-capture/input permissions are granted or that a GUI task will succeed. The page reports these statuses separately.

## Windows (Experimental)

Setup uses the official Windows x64 ZIP package with Antigravity's built-in runtime — no separate Node.js, Python, administrator privileges, or scheduled tasks required. The extracted archive includes the UI Automation helper. Launch via **Antigravity (customized)** in an interactive desktop session and keep target app windows visible; apps running as Administrator may reject non-elevated input.

Windows is covered by adapter, configuration, archive-layout, and PowerShell syntax tests; end-to-end Windows GUI tasks are still awaiting broader community verification.

## Installation, Privacy & Compatibility

- **Pinned driver version**: **0.85.0**, strictly verified via official release SHA-256 digests. If both Computer Use and automatic plugin updates are enabled and an older managed driver is present, the helper upgrades it to the pinned version on startup while preserving your access scope.
- **No remote install scripts**: The driver is a separate upstream MIT-licensed dependency and is not relicensed under this plugin's 0BSD license. This repository ships neither driver binaries nor private configs. SHA-256 pinning guarantees archive integrity; it is not Sigstore attestation.
- **Telemetry disabled**: Every driver invocation launched by the plugin sets `CUA_DRIVER_RS_TELEMETRY_ENABLED=0` and `CUA_TELEMETRY_ENABLED=0`, without affecting any independent Cua installation on your machine.
- **Local storage**: Stored under `computer-use/` in the plugin config directory (`~/Library/Application Support/antigravity-plugin/computer-use/` on macOS), containing `state.json`, `capabilities.json`, and `driver-0.85.0/`. These files may contain local app paths — do not commit or share them.
- **MCP & skill merging**: Safely merges `~/.gemini/config/mcp_config.json` and installs the bundled skill into `~/.gemini/config/skills/antigravity-plugin-computer-use/`. Unrelated MCP entries and user-edited skills are preserved. Setup aborts if it encounters invalid JSON, symlinks, naming collisions, or concurrent modifications.
- **Native MCP refresh**: Uses a restricted native Antigravity state bridge to refresh only this plugin's server, falling back cleanly to manual refresh if the native Redux state layout changes.

## Verification Scope

- **macOS**: Verified end-to-end on Apple Silicon — dedicated settings page, macOS permission shortcuts, universal driver download and hash check, `--direct` MCP handshake, native Antigravity MCP server detection, screenshot self-test, disable, uninstall, and reinstall (all 7 checks passing).
- **Linux**: Verified settings page, collapsible sidebar groups, full-desktop and app-allowlist setup, native tool discovery, protocol handshake, disable, uninstall/reinstall, and GNOME/Wayland desktop tasks.
- **Windows**: Experimental.

## References

- [Google Antigravity MCP docs](https://antigravity.google/docs/mcp)
- [Cua with Antigravity / Gemini guide](https://cua.ai/docs/cua-driver/guides/gemini)
- [Cua permission model](https://cua.ai/docs/cua-driver/guides/permissions)
- [Cua Driver 0.85.0 release](https://github.com/trycua/cua/releases/tag/cua-driver-rs-v0.85.0)
