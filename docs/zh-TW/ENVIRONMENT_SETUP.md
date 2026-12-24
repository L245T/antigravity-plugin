[简体中文](../ENVIRONMENT_SETUP.md) · [English](../en/ENVIRONMENT_SETUP.md) · 繁體中文

# 環境設定與手動安裝指引

本指南說明`antigravity-plugin`在**Windows**、**macOS**與**Linux**三端涉及的全部執行依賴。你可以在**設定 → 環境設定**中一鍵安裝、啟用或解除安裝；若受公司代理、防火牆或離線環境限制，可依本文手動完成安裝與排查。

> 外掛程式始終保留原功能頁內的安裝入口（如**瀏覽器 → 外部瀏覽器**、**桌面寵物**、**電腦操作**），**環境設定**頁是對這些依賴的集中管理檢視。

---

## 目錄

- [1. Node.js(npx)執行環境](#nodejs)
- [2. 桌面寵物原生程式](#desktop-pet)
- [3. 電腦操作(Cua Driver)](#computer-use)
- [4. Chrome DevTools MCP瀏覽器引擎](#chrome-devtools-mcp)
- [5. Playwright MCP Bridge擴充功能](#playwright-mcp)
- [6. 各平台系統級補充說明](#platform-extras)

---

<a id="nodejs"></a>
## 1. Node.js(npx)執行環境

**用途**：外部瀏覽器「Playwright擴充功能」模式需要`node`與`npx`來啟動`@playwright/mcp`。

### 外掛程式一鍵安裝（建議）

在**設定 → 環境設定**中點擊**一鍵安裝**，外掛程式會自動從官方`https://nodejs.org/dist/`下載LTS壓縮檔，透過官方`SHASUMS256.txt`驗證SHA-256後解壓至外掛程式受管目錄（不修改系統`PATH`，無須系統管理員/`sudo`密碼）：

- **macOS**：`~/Library/Application Support/antigravity-plugin/runtime/node/`
- **Linux**：`${XDG_CONFIG_HOME:-~/.config}/antigravity-plugin/runtime/node/`
- **Windows**：`%APPDATA%\antigravity-plugin\runtime\node\`

### 手動安裝（系統級備援）

- **Windows（winget）**：
  ```powershell
  winget install --id OpenJS.NodeJS.LTS -e --source winget
  ```
  或前往[Node.js官網](https://nodejs.org/)下載`.msi`安裝檔，安裝後建議重新啟動Antigravity。

- **macOS（Homebrew）**：
  ```bash
  brew install node@22
  ```
  或前往[Node.js官網](https://nodejs.org/)下載`.pkg`安裝檔。

- **Linux（fnm或發行版套件管理員）**：
  ```bash
  # 通用免root方案（建議）
  curl -fsSL https://fnm.vercel.app/install | bash && fnm install --lts
  ```
  Debian/Ubuntu使用者亦可透過NodeSource或`apt`安裝Node.js 22+；Arch Linux可使用`sudo pacman -S nodejs npm`。

### 解除安裝

- 在**設定 → 環境設定**點擊**解除安裝受管版**，僅刪除外掛程式受管目錄，不會影響系統中既有的Node.js。

---

<a id="desktop-pet"></a>
## 2. 桌面寵物原生程式

**用途**：懸浮於桌面的原生3D/2D寵物程式（macOS Metal / Windows Direct3D 11 / Linux OpenGL ES）。

### 手動安裝（離線/代理備援）

1. 前往[GitHub Releases](https://github.com/L245T/antigravity-plugin/releases)找到對應版本`pet-v*`下的壓縮檔：
   - macOS：`darwin-universal-binary.tar.gz`
   - Windows x64 / arm64：`win32-x64-binary.zip` / `win32-arm64-binary.zip`
   - Linux x64 / arm64：`linux-x64-binary.tar.gz` / `linux-arm64-binary.tar.gz`
2. 核對`SHA256SUMS.txt`後解壓至外掛程式受管目錄`bin/pet/pet-<版本號>/`。

---

<a id="computer-use"></a>
## 3. 電腦操作(Cua Driver)

**用途**：讓Agent在受控範圍內檢視視窗、點擊與操作桌面應用程式。

- 在**設定 → 環境設定**可一鍵安裝驅動程式、啟用/停用或解除安裝。
- 詳細權限設定與安全邊界說明請見[電腦操作文件](COMPUTER_USE.md)。

---

<a id="chrome-devtools-mcp"></a>
## 4. Chrome DevTools MCP瀏覽器引擎

**用途**：外部瀏覽器「遠端偵錯」模式的底層協定引擎。

- 預設優先沿用Antigravity官方安裝包內建的`chrome-devtools-mcp`。
- 若缺乏或版本過舊，可在**設定 → 環境設定**點擊**一鍵安裝**下載經SHA-512驗證的受管副本（`browser/engine-<版本>/`）；解除安裝時僅清除受管目錄。
- 手動驗證指令：
  ```bash
  npx -y chrome-devtools-mcp@latest --version
  ```

---

<a id="playwright-mcp"></a>
## 5. Playwright MCP Bridge擴充功能

**用途**：建議使用的外部瀏覽器連線模式，支援依對話自動隔離分頁群組並免除反覆授權彈窗。

1. 確認已安裝**Node.js(npx)**（見第1節）。
2. 於Chrome/Edge/Brave安裝[Playwright MCP Bridge擴充功能](https://chromewebstore.google.com/detail/playwright-mcp-bridge/mmlmfjhmonkocbjadbfplnigmagldckm)。
3. 開啟擴充功能管理頁`chrome-extension://mmlmfjhmonkocbjadbfplnigmagldckm/manage.html`並複製Token。
4. 前往**設定 → 瀏覽器 → 外部瀏覽器**，切換至**Playwright擴充功能**模式，貼上儲存Token並點擊**測試連線**。
5. 更多排查見[外部瀏覽器文件](BROWSER_USE.md)。

---

<a id="platform-extras"></a>
## 6. 各平台系統級補充說明

### macOS
- **電腦操作**需於**系統設定 → 隱私權與安全性**授予**輔助使用**與**螢幕錄製**權限，可於**設定 → 環境設定**一鍵開啟系統設定頁。

### Linux
- 原生桌面寵物與系統匣圖示依賴EGL/GLES/GTK3/X11與`python3`：
  - **Debian / Ubuntu**：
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
- 純Wayland桌面需確保已啟用XWayland方可顯示原生桌面寵物。

### Windows
- 受管Node.js與桌面寵物均解壓至`%APPDATA%\antigravity-plugin\`，無須系統管理員權限。
- 若防毒軟體攔截自動解壓或執行檔，請將該目錄加入白名單後點擊**重新安裝**。
