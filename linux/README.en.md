<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Linux Installation & Usage Guide (x86-64 & ARM64)

Quick overview in the [main README](../README.en.md); all settings in the [Configuration Reference](../docs/en/CONFIGURATION.md).

## Tested Environment & Dependencies

- Official Antigravity Linux `x86-64` / `ARM64` AppImage.
- Tested desktop baseline: Zorin OS (GNOME Shell 46, Wayland, Zorin Taskbar, and AppIndicator).
- Node.js **22+** (needs built-in `fetch` and `WebSocket`).
- Python 3 (with PyGObject/Gio), a user `systemd` session, `update-desktop-database`, and `gtk-update-icon-cache`. The native desktop pet uses X11 + EGL/GLES3 + Cairo/Pango.

The plugin attaches to the renderer over a local loopback debugging port and explicitly adds loopback debugging flags to the detected desktop launcher and its own autostart entry. Tray icon integration auto-detects the desktop environment and does not claim coverage for every Linux tray implementation.

## Installation

Install the latest official Antigravity AppImage first. Auto-discovery checks XDG user and system `.desktop` launchers first (for system-level launchers it writes a user override only and never edits system directories). If none is found, it scans `~/.local/opt`, `~/.local/bin`, `~/Applications`, `~/AppImages`, and your Downloads folder (generating a launcher only when a single unique AppImage is found; if multiple versions exist, it will not guess).

To set explicit paths, run `systemctl --user edit antigravity-plugin.service` and add:

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

Save and run `systemctl --user restart antigravity-plugin.service`. If the launcher does not include debugging flags yet, the plugin appends `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0` and reverts them automatically when disabled.

> Note: When the official AppImage auto-updates and restarts itself, it may drop the local debugging flags. When the desktop notification appears, save your work, choose **Quit** from the app menu, and reopen Antigravity from your app launcher to reconnect.

Clone the repository and install:

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

To sync local repository edits automatically on every launch:

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

Running `./linux/start.sh` directly from the checkout also performs first-time self-install, skips unchanged files, and never downgrades a newer version installed via in-app updates. Installation needs neither `root` nor extra npm packages. Check service status with:

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

After installation, launch Antigravity from your app launcher (if it was already running without debugging flags, quit completely and reopen once).

## Main Entry Points

- **Settings → Appearance**: App and tray icon modes; 8-language UI selector (Follow System plus 8 languages), agent planning language sync, and rate-limit-aware paragraph thinking translation; home local usage card and native context indicator takeover.
- **Settings → Plugin**: Plugin updates, hot reload, and master switch; Gemini Fusion (experimental) and background pre-warming; UI enhancements; **Power saving** (blur fallback on battery, 2.2Hz stepped dot matrix and ellipsis, reduced polling); native compatibility & workaround switches.
- **Settings → Desktop Pet**: Standalone C++20 + X11/EGL/GLES3 + Cairo/Pango native pet with a localized right-click menu, fullscreen dodge, form and power-mode dropdowns, and 8fps pixel 2D fallback on battery.
- **Settings → Computer use**: On-demand install of official Linux `x86-64`/`ARM64` Cua Driver `0.77.0`; see [docs/en/COMPUTER_USE.md](../docs/en/COMPUTER_USE.md).
- **Settings → Shortcuts**: Custom view-toggle shortcut (default `Ctrl+Alt+G`).

## How Dynamic Icons Work

The plugin keeps the original application identity and stable icon path, backing up the stock icons for clean restoration. To work around GNOME icon caching, the helper briefly switches to an empty temporary icon theme inheriting from your active theme and switches right back, refreshing the icon cache silently without restarting GNOME Shell. Tray icons match the Antigravity indicator ID via Zorin/GNOME AppIndicator `custom-icons`, leaving other app indicators untouched.

## Local File Paths

```text
~/.local/share/antigravity-plugin/       Plugin runtime and icon assets
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  Last active view
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  Present only when autostart is enabled
~/.config/Antigravity/Partitions/agpa-gemini/   Isolated Gemini web session
```

The official AppImage, your project files, and conversation databases are never modified. Do not delete `icon-originals/` manually so stock icons can always be restored accurately.

## Updating & Disabling

Pull new code and re-run `./linux/install.sh`. To disable and restore stock icons:

```bash
./linux/disable.sh
```

This stops the background service and removes the autostart entry while preserving preferences, icon backups, and your Gemini login session. Save any unsent Gemini drafts beforehand.
