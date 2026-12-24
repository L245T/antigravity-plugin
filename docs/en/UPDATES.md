<p align="center">
  <a href="../UPDATES.md">简体中文</a> · <strong>English</strong> · <a href="../zh-TW/UPDATES.md">繁體中文</a> · <a href="../ja/UPDATES.md">日本語</a> · <a href="../ko/UPDATES.md">한국어</a> · <a href="../es/UPDATES.md">Español</a> · <a href="../fr/UPDATES.md">Français</a> · <a href="../de/UPDATES.md">Deutsch</a>
</p>

# Plugin Update Mechanism

After running your platform's install script once (macOS, Linux, or Windows), manage plugin versions from **Settings → Plugin → Plugin updates**.

- **Auto-install plugin updates**: Enabled by default on managed stable installs. The background helper checks every 24 hours (plus once shortly after initial installation); the last-checked timestamp persists across restarts, and checks run only while the helper is active.
- **Hot reload**: Re-injects the latest renderer modules while preserving open Gemini sessions. In source-sync installs, local repo changes are synced first. On Windows, hot reload uses graceful shutdown with named-pipe backoff retries to avoid UI stalls.
- **Check for updates (localized release notes)**: Queries GitHub immediately regardless of the 24-hour interval, even when auto-updates are disabled. Displays release notes in the active UI language (`zh`, `en`, `zh-TW` natively; other locales fall back to English with on-demand translation). Network failures, missing stable releases, or GitHub API rate limits are reported clearly on the page.
- **Install update (full-restart & cross-version guidance)**: When a release declares `requiresFullRestart: true` in its manifest, includes `<!-- agpa:requires-restart -->` in the GitHub Release body, or changes host launcher/controller file hashes, the updater informs you beforehand and provides a one-click full quit-and-relaunch flow after installation. The plugin also intercepts stock Antigravity's "Restart to update" action to show relaunch guidance beforehand. If an official client auto-update restarts without local debugging flags, all three platforms post a desktop notification reminding you to reopen via the customized launcher. Auto-install waits until plugin settings/editors are closed and Computer Use setup is idle.
- The page displays the installed version, latest stable version, last check time, and progress/error details, automatically skipping prereleases and downgrades.

## Verification & Rollback

The updater runs independently from Antigravity's native updater and pulls release archives from **L245T/antigravity-plugin** on GitHub Releases. Before replacing any installed file, it verifies archive size, SHA-256 digest, per-file hashes after extraction, target platform, version number, and exact manifest parity with `common/distribution.json`, rejecting path traversal, duplicate paths, and symlink targets. The trust boundary is GitHub HTTPS and repository ownership (SHA-256 guarantees integrity, distinct from independent publisher code signing).

Updates replace only files inside the plugin's own runtime directory — official Antigravity binaries, conversations/profiles, and plugin preferences are never modified. Native and embedded Gemini views stay mounted while the background helper restarts. Temporary transaction directories are removed on success; if the new helper fails to start, the detached updater rolls back automatically to the previous version and restarts it (if rollback itself is interrupted by an OS failure, re-running your platform's install script recovers cleanly).

An install receipt detects manual post-install edits. Local development builds and `-dev`/prerelease installs can still run **Check for updates**, but automatic overwrites are paused so uncommitted custom edits are never clobbered. Re-running the install script refreshes the receipt. Plugin updates never touch your local Git working tree.

## Platform Implementation

- **macOS**: Uses a detached child updater paired with `launchctl bootout` / `bootstrap` to restart the `com.antigravity-plugin.helper` LaunchAgent without admin privileges. Release packages ship as universal `darwin-universal` builds (both Apple Silicon `arm64` and Intel `x64`).
- **Linux**: Uses a separate user-level `systemd` update unit so restarting the helper never kills the active update job.
- **Windows**: Uses a detached background process with the current-user launcher — no administrator privileges or elevated services required.

Update state and metadata live under `updates/` in the plugin config directory. Release packages contain no personal configs, conversations, credentials, or Cua Driver binaries. Stable release versions must increase monotonically and are never overwritten or reused.

## Maintainer Builds

`scripts/build-update.cjs` builds the `linux-x64`, `win32-x64`, and `darwin-universal` update bundles plus the `plugin-update.json` manifest from `common/distribution.json` (pass `--requires-restart` when main-process launchers or native controllers change). Native desktop pet builds run via `scripts/build-pet-all-local.sh` to produce all 6 architecture archives (`darwin-universal`, `win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`) and `SHA256SUMS.txt` (macOS artifacts are Apple Developer ID signed and notarized; Windows scripts, launchers, and pet binaries are signed with Certum open-source code signing). GitHub Actions (`.github/workflows/checks.yml`) continuously runs version parity, unit, and regression checks, while signed and notarized release artifacts are built locally and published to GitHub Releases. End users need neither Git nor build tools to upgrade.
