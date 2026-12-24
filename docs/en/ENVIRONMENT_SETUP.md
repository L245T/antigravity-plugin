[简体中文](../ENVIRONMENT_SETUP.md) · English · [繁體中文](../zh-TW/ENVIRONMENT_SETUP.md)

# Environment Setup & Manual Installation Guide

This guide covers all runtime dependencies used by `antigravity-plugin` on **Windows**, **macOS**, and **Linux**. You can install, enable, or uninstall them in one click under **Settings → Environment setup**. If a proxy, firewall, or corporate policy blocks automatic downloads, follow the manual fallback instructions below.

> Original install buttons and notices inside individual feature pages (**Browser → External browser**, **Desktop pet**, **Computer use**) are always kept intact. **Environment setup** provides a centralized overview and one-click management console.

---

## Contents

- [1. Node.js (npx) Runtime](#nodejs)
- [2. Desktop Pet Native Binary](#desktop-pet)
- [3. Computer Use (Cua Driver)](#computer-use)
- [4. Chrome DevTools MCP Browser Engine](#chrome-devtools-mcp)
- [5. Playwright MCP Bridge Extension](#playwright-mcp)
- [6. OS-Specific Notes](#platform-extras)

---

<a id="nodejs"></a>
## 1. Node.js (npx) Runtime

**Used by**: External browser **Playwright MCP** mode (`npx @playwright/mcp`).

### One-Click Managed Install (Recommended)

Click **One-click install** in **Settings → Environment setup**. The plugin downloads the official Node.js LTS archive from `https://nodejs.org/dist/`, verifies its SHA-256 against the official `SHASUMS256.txt`, and extracts it into an isolated plugin-managed folder (no `sudo` or admin UAC prompt, and your system `PATH` is untouched):

- **macOS**: `~/Library/Application Support/antigravity-plugin/runtime/node/`
- **Linux**: `${XDG_CONFIG_HOME:-~/.config}/antigravity-plugin/runtime/node/`
- **Windows**: `%APPDATA%\antigravity-plugin\runtime\node\`

### Manual Installation (System Fallback)

- **Windows (winget)**:
  ```powershell
  winget install --id OpenJS.NodeJS.LTS -e --source winget
  ```
  Or download the official `.msi` installer from [nodejs.org](https://nodejs.org/) and restart Antigravity.

- **macOS (Homebrew)**:
  ```bash
  brew install node@22
  ```
  Or download the `.pkg` installer from [nodejs.org](https://nodejs.org/).

- **Linux (fnm or distro package manager)**:
  ```bash
  # Rootless user-level install (recommended)
  curl -fsSL https://fnm.vercel.app/install | bash && fnm install --lts
  ```
  You can also install Node.js 22+ via NodeSource/`apt` (Debian/Ubuntu) or `sudo pacman -S nodejs npm` (Arch).

### Uninstall

- Clicking **Uninstall managed** in **Settings → Environment setup** removes only the plugin-managed runtime folder and never touches any system-wide Node.js installation.

---

<a id="desktop-pet"></a>
## 2. Desktop Pet Native Binary

**Used by**: Native 3D/2D floating desktop pet (Metal on macOS, Direct3D 11 on Windows, OpenGL ES on Linux).

### Manual Fallback

1. Download the matching `pet-v*` release archive from [GitHub Releases](https://github.com/L245T/antigravity-plugin/releases):
   - macOS: `darwin-universal-binary.tar.gz`
   - Windows x64 / arm64: `win32-x64-binary.zip` / `win32-arm64-binary.zip`
   - Linux x64 / arm64: `linux-x64-binary.tar.gz` / `linux-arm64-binary.tar.gz`
2. Verify against `SHA256SUMS.txt` and extract into `bin/pet/pet-<version>/` under the plugin config directory.

---

<a id="computer-use"></a>
## 3. Computer Use (Cua Driver)

**Used by**: Desktop automation MCP server for inspecting windows and controlling desktop apps.

- Install, enable, disable, or uninstall in **Settings → Environment setup** or **Settings → Computer use**.
- See the [Computer Use Guide](COMPUTER_USE.md) for permissions, allowlists, and security boundaries.

---

<a id="chrome-devtools-mcp"></a>
## 4. Chrome DevTools MCP Browser Engine

**Used by**: External browser **Remote debugging** mode.

- Automatically reuses Antigravity's bundled `chrome-devtools-mcp` when present and up to date.
- When missing or outdated, click **One-click install** to download a SHA-512 verified managed copy into `browser/engine-<version>/`. Uninstalling removes only the managed copy.
- Manual check command:
  ```bash
  npx -y chrome-devtools-mcp@latest --version
  ```

---

<a id="playwright-mcp"></a>
## 5. Playwright MCP Bridge Extension

**Used by**: Recommended external browser mode with per-conversation tab groups and persistent token authentication.

1. Ensure **Node.js (npx)** is installed (Section 1).
2. Install [Playwright MCP Bridge](https://chromewebstore.google.com/detail/playwright-mcp-bridge/mmlmfjhmonkocbjadbfplnigmagldckm) in Chrome/Edge/Brave.
3. Open `chrome-extension://mmlmfjhmonkocbjadbfplnigmagldckm/manage.html` and copy your extension token.
4. Paste and save the token in **Settings → Browser → External browser**, then click **Test connection**.
5. See [External Browser Guide](BROWSER_USE.md) for troubleshooting.

---

<a id="platform-extras"></a>
## 6. OS-Specific Notes

### macOS
- **Computer use** requires **Accessibility** and **Screen Recording** permissions in System Settings. Shortcuts are provided directly in **Settings → Environment setup**.

### Linux
- The native desktop pet and tray icon rely on EGL/GLES/GTK3/X11 and `python3`:
  - **Debian / Ubuntu**:
    ```bash
    sudo apt install -y libegl1 libgles2 libgtk-3-0 libx11-6 libxext6 libxrandr2 libxfixes3 python3
    ```
  - **Fedora / RHEL**:
    ```bash
    sudo dnf install -y mesa-libEGL mesa-libGLES gtk3 libX11 libXext libXrandr libXfixes python3
    ```
  - **Arch Linux**:
    ```bash
    sudo pacman -S --needed libglvnd gtk3 libx11 libxext libxrandr libxfixes python
    ```
- On Wayland desktops, XWayland must be enabled for the native desktop pet overlay.

### Windows
- Managed Node.js and desktop pet binaries are stored under `%APPDATA%\antigravity-plugin\` with no admin elevation required.
- If endpoint antivirus software quarantines extracted binaries, allowlist that directory and click **Reinstall**.
