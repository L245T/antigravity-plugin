简体中文 · [English](en/ENVIRONMENT_SETUP.md) · [繁體中文](zh-TW/ENVIRONMENT_SETUP.md)

# 环境配置与手动安装指引

本指南说明`antigravity-plugin`在**Windows**、**macOS**与**Linux**三端涉及的全部运行依赖。你可以在**设置 → 环境配置**中一键安装、启用或卸载；若受公司代理、防火墙或离线环境限制，可按本文手动完成安装与排查。

> 插件始终保留原功能页内的安装入口（如**浏览器 → 外部浏览器**、**桌面宠物**、**电脑操作**），**环境配置**页是对这些依赖的集中管理视图。

---

## 目录

- [1. Node.js(npx)运行时](#nodejs)
- [2. 桌面宠物原生程序](#desktop-pet)
- [3. 电脑操作(Cua Driver)](#computer-use)
- [4. Chrome DevTools MCP浏览器引擎](#chrome-devtools-mcp)
- [5. Playwright MCP Bridge扩展](#playwright-mcp)
- [6. 各平台系统级补充说明](#platform-extras)

---

<a id="nodejs"></a>
## 1. Node.js(npx)运行时

**用途**：外部浏览器「Playwright扩展」模式需要`node`与`npx`来启动`@playwright/mcp`。

### 插件一键安装（推荐）

在**设置 → 环境配置**中点击**一键安装**，插件会自动从官方`https://nodejs.org/dist/`下载LTS压缩包，通过官方`SHASUMS256.txt`核验SHA-256后解压至插件受管目录（不修改系统`PATH`，无需管理员/`sudo`密码）：

- **macOS**：`~/Library/Application Support/antigravity-plugin/runtime/node/`
- **Linux**：`${XDG_CONFIG_HOME:-~/.config}/antigravity-plugin/runtime/node/`
- **Windows**：`%APPDATA%\antigravity-plugin\runtime\node\`

### 手动安装（系统级兜底）

- **Windows（winget）**：
  ```powershell
  winget install --id OpenJS.NodeJS.LTS -e --source winget
  ```
  或前往[Node.js官网](https://nodejs.org/)下载`.msi`安装包。安装后建议重启Antigravity以刷新`PATH`。

- **macOS（Homebrew）**：
  ```bash
  brew install node@22
  ```
  或前往[Node.js官网](https://nodejs.org/)下载`.pkg`安装包。

- **Linux（fnm或发行版包管理器）**：
  ```bash
  # 通用免root方案（推荐）
  curl -fsSL https://fnm.vercel.app/install | bash && fnm install --lts
  ```
  Debian/Ubuntu用户也可通过NodeSource或`apt`安装Node.js 22+；Arch Linux可使用`sudo pacman -S nodejs npm`。

### 卸载

- 在**设置 → 环境配置**点击**卸载受管版**，仅删除插件受管目录，不会触碰你系统中已有的Node.js。

---

<a id="desktop-pet"></a>
## 2. 桌面宠物原生程序

**用途**：悬浮在桌面的原生3D/2D宠物进程（macOS Metal / Windows Direct3D 11 / Linux OpenGL ES）。

### 一键安装与管理

在**设置 → 环境配置**或**设置 → 桌面宠物**均可安装、重装、启用/停用或卸载。

### 手动安装（离线/代理兜底）

1. 前往[GitHub Releases](https://github.com/L245T/antigravity-plugin/releases)找到对应版本`pet-v*`下的归档：
   - macOS：`darwin-universal-binary.tar.gz`
   - Windows x64 / arm64：`win32-x64-binary.zip` / `win32-arm64-binary.zip`
   - Linux x64 / arm64：`linux-x64-binary.tar.gz` / `linux-arm64-binary.tar.gz`
2. 校验`SHA256SUMS.txt`后解压到插件受管目录`bin/pet/pet-<版本号>/`。
3. 也可直接点击**设置 → 桌面宠物 → 重新安装**重新拉取。

---

<a id="computer-use"></a>
## 3. 电脑操作(Cua Driver)

**用途**：让Agent在受控范围内查看窗口、点击与操作桌面应用。

- 在**设置 → 环境配置**可一键安装驱动、启用/停用或卸载。
- 详细权限配置、应用白名单与安全边界说明见[电脑操作文档](COMPUTER_USE.md)。

---

<a id="chrome-devtools-mcp"></a>
## 4. Chrome DevTools MCP浏览器引擎

**用途**：外部浏览器「远程调试」模式的底层协议引擎。

- 插件默认优先复用Antigravity官方安装包内置的`chrome-devtools-mcp`。
- 若宿主体缺失或版本较旧，可在**设置 → 环境配置**点击**一键安装**下载经SHA-512核验的插件受管副本（`browser/engine-<版本>/`），卸载时仅清理插件受管目录，不改动宿主文件。
- 手动验证命令：
  ```bash
  npx -y chrome-devtools-mcp@latest --version
  ```

---

<a id="playwright-mcp"></a>
## 5. Playwright MCP Bridge扩展

**用途**：推荐的外部浏览器连接模式，支持按对话自动隔离标签页组并免去反复授权弹窗。

### 手动配置步骤

1. 确保已安装**Node.js(npx)**（见第1节）。
2. 在Chrome/Edge/Brave中安装[Playwright MCP Bridge扩展](https://chromewebstore.google.com/detail/playwright-mcp-bridge/mmlmfjhmonkocbjadbfplnigmagldckm)。
3. 打开扩展管理页`chrome-extension://mmlmfjhmonkocbjadbfplnigmagldckm/manage.html`，复制Token。
4. 前往**设置 → 浏览器 → 外部浏览器**，切换到**Playwright扩展**模式，粘贴保存Token并点击**测试连接**。
5. 更多排查见[外部浏览器文档](BROWSER_USE.md)。

---

<a id="platform-extras"></a>
## 6. 各平台系统级补充说明

### macOS
- **电脑操作**需要在**系统设置 → 隐私与安全性**中授予**辅助功能**与**屏幕录制**权限，可在**设置 → 环境配置**一键跳转对应系统设置页。

### Linux
- 原生桌面宠物与托盘图标依赖EGL/GLES/GTK3/X11与`python3`：
  - **Debian / Ubuntu / UOS**：
    ```bash
    sudo apt install -y libegl1 libgles2 libgtk-3-0 libx11-6 libxext6 libxrandr2 libxfixes3 python3
    ```
  - **Fedora / RHEL**：
    ```bash
    sudo dnf install -y mesa-libEGL mesa-libGLES gtk3 libX11 libXext libXrandr libXfixes python3
    ```
  - **Arch Linux**：
    ```bash
    sudo pacman -S --needed libglvnd gtk3 libx11 libxext libxrandr libxfixes python
    ```
- 纯Wayland环境需确保已开启XWayland才能显示原生桌面宠物。

### Windows
- 插件受管Node.js与桌面宠物均解压至`%APPDATA%\antigravity-plugin\`，无需管理员权限。
- 若企业杀毒软件拦截了自动解压或可执行文件，请将该目录加入信任白名单后点击**重装**。
