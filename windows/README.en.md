<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Windows Installation & Usage Guide (x64 & ARM64)

Windows companion for [Antigravity Plugin](../README.en.md). All frontend code is shared with macOS and Linux. The official app, `app.asar`, Electron security fuses, account data, and conversation databases remain strictly read-only.

**Current status**: All PowerShell install/launch scripts, dual-arch GUI launchers (`x64` / `arm64`), and the native C++20 D3D11 desktop pet are signed with **Certum open-source code signing**. Standard install, shortcuts, launch, and uninstall have been verified on Windows 11; advanced features like Computer Use are still gathering community hardware feedback.

## Requirements

- Windows 11 (`x64` or `ARM64`).
- Latest official Antigravity Windows client from the [official Google download page](https://antigravity.google/download).
- Built-in Windows PowerShell 5.1 or newer.
- Regular interactive user session; no administrator privileges required.

Because some early official Windows builds shipped unsigned (`NotSigned`), the installer accepts unsigned builds, but if a digital signature is present it strictly verifies that the signature is valid and belongs to Google LLC. Always download the client from the official site. The installer also validates runtime prerequisites; if a future official build disables a required capability, the installer reports the incompatibility instead of modifying the official app.

## Installation & Launch

From the repository root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

To enable automatic incremental sync from your local repository (so pulling updates and reopening from the Start menu syncs automatically without re-running the installer):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

You can also run `.\windows\start.ps1 -Launch` for portable first-time self-installation; unchanged files are skipped automatically, and it never downgrades a newer version installed through in-app updates. If the official client lives in a custom directory:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

`-ExecutionPolicy Bypass` applies only to that single process and does not alter system policy. By default, the script creates `Antigravity (customized)` shortcuts in the Start menu and on the Desktop (pass `-NoDesktopShortcut` to skip the Desktop shortcut).

After installation, launch via `Antigravity (customized)`. The launcher enables renderer debugging on a random loopback port automatically (compatible with both `http://127.0.0.1:<port>` on 2.40+ and earlier `https://` setups). If you previously opened Antigravity from the stock shortcut, close it completely and launch once through the customized shortcut. If the app is already running, the launcher simply focuses the existing window rather than forcing a restart that could lose drafts.

## Main Entry Points

- **Settings → Appearance**: App and tray icon modes; 8-language UI selector (Follow System, English, 简体中文, 繁體中文, 日本語, 한국어, Español, Français, Deutsch), agent planning language sync (CRLF-safe), and rate-limit-aware paragraph thinking translation; home local usage card and native context indicator takeover.
- **Settings → Plugin**: Plugin updates, one-click hot reload, and master switch; Gemini Fusion (marked experimental, with background pre-warming); UI enhancements; **Power saving** (blur fallback on battery, 2.2Hz stepped dot matrix and ellipsis, reduced polling); native compatibility & workaround switches.
- **Settings → Desktop Pet**: Standalone C++20 + D3D11 + DirectComposition native pet (with WARP software fallback and high-DPI scaling), dropdown pickers for all four forms and power modes; enabled by default with a first-run install prompt when missing.
- **Settings → Computer use**: On-demand download of verified Cua Driver `0.77.0` and access-scope controls; see [docs/en/COMPUTER_USE.md](../docs/en/COMPUTER_USE.md).
- **Settings → Shortcuts**: Custom view-toggle shortcut (default `Ctrl+Alt+G`), with reset or disable options.

## Native Window & Tray Icons

At startup, the launcher briefly opens the main-process Inspector on a random `127.0.0.1` port, attaches a lightweight icon controller, and closes it immediately (with a timeout fallback). The controller only accepts whitelisted icon enum values and calls native Electron icon APIs, keeping the stock tray and menu intact. Embedded Gemini pages have zero access to this channel.

Note: Windows sometimes caches icons for shortcuts already pinned to the taskbar. Launch from `Antigravity (customized)` directly and check the live taskbar icon.

## Startup Behavior

- The current-user Registry Run entry `AntigravityLocalCustomizations` only starts the idle background helper at sign-in; it does not pop open the Antigravity main window.
- **Launch at sign-in** inside Settings separately manages `Antigravity Customizations.lnk` in the user Startup folder without touching other startup items.

## Local File Paths

```text
%LOCALAPPDATA%\antigravity-plugin\          Plugin runtime and icon assets
%APPDATA%\antigravity-plugin\app.json       App preferences
%APPDATA%\antigravity-plugin\projects.json  Custom project icons and colors
%APPDATA%\antigravity-plugin\session.json   Last active view
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

Official configuration stays in `%APPDATA%\Antigravity`. Embedded Gemini sessions are completely isolated from stock Antigravity credentials and your system browser — sign in inside the embedded page as needed.

## Updating and Disabling

After pulling new code, re-run `.\windows\install.ps1` from the repository root (it will not force-close a running main window). To disable and restore stock behavior:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

This restores stock icons, removes plugin-created shortcuts and the background helper Run entry, and stops the helper. Reopening Antigravity normally returns to the stock client while keeping your preferences and login sessions on disk.

## Verification Scope

- Shared logic, Windows path/state adapters, loopback Inspector attach/close, and PowerShell syntax checks are covered by CI automated regression tests.
- Computer Use includes Windows x64 driver extraction and UI Automation bridging, but elevated windows, mixed-DPI multi-monitor setups, and lock-screen/RDP cases still need more real-world testing and remain marked experimental.
