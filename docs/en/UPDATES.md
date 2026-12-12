<p align="center">
  <a href="../UPDATES.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/UPDATES.md">繁體中文</a>
</p>

# 🔄 Plugin updates

Install version 1.2.3 or later once using the macOS, Linux, or Windows installer (or self-installing launcher). Then open **Settings → Plugin → Plugin updates**.

- **Automatically install plugin updates** is enabled by default for managed stable installations. The helper checks every 24 hours, with the first check shortly after startup on a fresh installation. The last-check timestamp is preserved across restarts. Checks run only while the helper is running.
- **Hot reload** re-injects updated renderer modules while preserving open Gemini sessions and syncing local source checkouts when installed from source; on Windows it uses graceful shutdown and named-pipe retry backoff to prevent freezes.
- **Check for updates** always contacts GitHub immediately, independently of the scheduled-check timestamp. It also works with automatic updates disabled. Network errors and GitHub rate limiting are shown in the page.
- **Install update (with cross-version confirmation dialog)** shows a platform-specific notice for macOS, Windows, or Linux (covering `2.39 → 2.40+` reopen guidance) and starts installing synchronously upon confirmation. Official Antigravity **Restart to Update** prompts also display a pre-restart reminder, and all three platforms send a one-shot desktop notification if Antigravity relaunches without `--remote-debugging-port`. Automatic installation waits until plugin settings/editors are closed and Computer use setup is idle.
- The page shows the installed version, latest stable release, last-check time and progress/errors. Prereleases and downgrades are excluded.

## 🔒 Preservation and recovery

The updater uses release assets from **L245T/antigravity-plugin**, independently of Antigravity's own updater. It verifies compressed size, SHA-256, decoded file hashes, platform, version and the exact distribution manifest before changing installed files. Relative traversal, duplicate paths and symlink destinations are rejected. GitHub HTTPS and repository ownership are the trust boundary; a SHA-256 digest provides integrity, not independent publisher signing.

Only files inside the plugin installation are replaced. The official app, conversation/profile data and plugin preferences are preserved. The service keeps native/Gemini documents mounted during restart. Temporary transaction data is removed after success. If the new helper does not start, the worker restores the previous payload and restarts it; a failed rollback or OS/process interruption still requires rerunning the platform installer.

An installation receipt detects code modifications made after installation. Custom source/fork builds should use a prerelease version to retain preview protection. Modified installations and `-dev`/prerelease builds continue to support **Check for updates**, but automatic replacement is paused so unpublished customizations are not lost. The receipt is refreshed when you rerun the installer. Updates do not modify a source Git checkout.

## 🖥️ Platforms

macOS uses a detached worker with user-level `launchctl` LaunchAgent restart (`darwin-universal`). Linux uses an independent user-systemd update worker (`linux-x64`) so restarting the plugin does not terminate its installer. Windows uses a detached worker and the current-user launcher (`win32-x64`). None requires administrator rights or a separate privileged service.

Configuration and status live in the plugin configuration directory under `updates/`. Packages contain no personal configuration, conversations, credentials or Cua Driver installation. Releases must be immutable: publish a higher version instead of replacing an existing tag/package.

## 🛠️ Maintainers

`scripts/build-update.cjs` creates all three platform payloads (`darwin-universal`, `linux-x64`, `win32-x64`) and `plugin-update.json` from `common/distribution.json`. The release workflow checks the version against its `vX.Y.Z` tag, runs the regression suite, builds the payloads and uploads them to that release. No build tools or Git are needed on installed clients.

## One-time folder migration

Version 1.5 moves older `antigravity-project-appearance` installations and settings to `antigravity-plugin`. Linux uses `~/.local/share/antigravity-plugin` and `~/.config/antigravity-plugin`; Windows uses `%LOCALAPPDATA%\antigravity-plugin` and `%APPDATA%\antigravity-plugin`. The extension stays inside the installation root. There are no permanent compatibility-directory aliases.

A client updating from an older release first completes the existing updater’s health check. An independent migration worker then stops the owned helper, verifies and moves its files, updates owned MCP/launcher/Native Messaging references and starts the canonical helper. Conflicting destination files stop migration; failures retain recoverable data rather than replacing conflicting user settings. Native Antigravity profiles and conversations are not relocated. Source installers perform the same migration.

An unpacked extension that still points into the removed folder needs to be loaded from the new folder through the guided setup. Existing native icon watchers on Windows are stopped before moving their paths; the running Antigravity app stays open. Native Windows icon switching becomes available again after the next customized app launch. Enabled desktop leases are paused long enough for the owned driver to close before its files move; the saved scope and enabled choice are then restored. Windows source/adapter checks do not replace a target-machine runtime test.
