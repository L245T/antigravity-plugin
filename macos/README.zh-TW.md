<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# macOS 安裝與使用指南

適用 Apple Silicon（`arm64`）與 Intel（`x64`）Mac 的 [Antigravity Plugin](../README.zh-TW.md) 安裝與操作說明。

## 安裝前準備

- 已安裝官方 **Google Antigravity** macOS 用戶端（預設位於 `/Applications/Antigravity.app` 或 `~/Applications/Antigravity.app`）。
- 無需單獨安裝 Node.js —— 背景處理程序直接共用 Antigravity 內建的 Electron Node 執行環境（`ELECTRON_RUN_AS_NODE=1`）。
- 官方 `Antigravity.app`、`app.asar`、程式碼簽章與對話資料庫全程保持唯讀。

## 安裝

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

常用參數：

- `--app-path "/path/to/Antigravity.app"`：指定自訂路徑的官方用戶端位置。
- `--source-sync`：將 `~/Applications/Antigravity (Customized).app` 綁定至目前本機儲存庫；後續拉取或修改原始碼後，直接重開應用程式或點選「熱重載」即可自動增量同步，無需重跑 `install.sh`。
- `--no-app-wrapper` / `--no-launchd`：略過建立包裝 `.app` 或背景 LaunchAgent。

### 自行打包獨立 `.app` / `.dmg`

`Antigravity (Customized).app` 內建執行環境與 `macos/bootstrap.cjs`，首次開啟或檔案異動時會自動同步至 `~/Library/Application Support/antigravity-plugin/runtime`，並內建防降級保護（不會覆蓋應用程式內已更新的較新版本）：

```bash
./macos/build-app.sh --output ./dist --dmg
# 使用 Apple Developer ID 簽章：
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## 日常啟動

安裝完成後，請透過以下任一方式開啟 **Antigravity (Customized)**：

- 使用 Spotlight 搜尋（`Cmd+Space`）輸入 `Antigravity (Customized)`
- 在 Finder 開啟 `~/Applications/Antigravity (Customized).app`
- 於終端機執行 `./macos/start.sh`

> 直接開啟原版 `/Applications/Antigravity.app` 不會帶入本機除錯參數（`--remote-debugging-port=0`），外掛程式不會掛載。若原版正在執行，請先按 `Cmd+Q` 徹底結束，再從 `Antigravity (Customized)` 啟動即可。

## macOS 專屬說明

- **8 語系介面與思考翻譯**：支援跟隨系統與 8 種介面語言，另提供 Agent 規劃語言同步與展開思考時 Google Translate 抗限流分段翻譯。
- **原生 3D/2D 桌面寵物**：獨立 Swift + Metal 4×MSAA 通用架構執行檔（`arm64` & `x64`，已完成 Apple Developer ID 簽章與公證）。支援反重力拱、雙子星芒、流光靈珠、莫比烏斯環四種形態、四芒星 Subagent 伴星、拔掉電源自動切為 8fps 像素 2D，以及點擊提示氣泡直達主視窗；預設啟用，未安裝時啟動後會彈出引導視窗。
- **全站電池省電**：於 **設定 → 外掛程式 → 省電設定** 獨立開關，透過 `pmset` 偵測未接電源後自動將全站毛玻璃換成實體卡片底色、以 2.2Hz 步進點陣與省略號取代 60fps 掃光，並同步降低飄雪與背景輪詢頻率。
- **動態 Dock 與選單列系統匣圖示**：啟動瞬間透過本機臨時 Inspector（`--inspect=127.0.0.1:0`，附著完成即關閉）同步 Dock 彩色圖示與單色範本選單列圖示。
- **Gemini 融合（實驗性）**：於 **設定 → 外掛程式 → Gemini 融合** 管理，預設在背景預熱內嵌 Gemini 頁面，切回主介面後右上角按鈕自動切換為 **Antigravity**。
- **背景常駐與登入自動啟動**：透過標準使用者層級 LaunchAgent 管理：
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **電腦操作（Computer Use）**：自動下載並校驗官方 macOS 通用架構驅動 `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz`，直接執行；設定頁內建**輔助使用**與**螢幕錄製與系統音訊錄製**系統設定直達按鈕。詳見 [docs/zh-TW/COMPUTER_USE.md](../docs/zh-TW/COMPUTER_USE.md)。
- **外部瀏覽器**：自動偵測 `/Applications` 與 `~/Applications` 內的 Chrome、Brave、Edge、Vivaldi、Opera、Chromium，支援 Playwright 擴充功能與遠端除錯雙模式。詳見 [docs/zh-TW/BROWSER_USE.md](../docs/zh-TW/BROWSER_USE.md)。
- **外掛程式更新**：基於 `L245T/antigravity-plugin` 的 `darwin-universal` 發行套件進行檢查與安全回滾更新，詳見 [docs/zh-TW/UPDATES.md](../docs/zh-TW/UPDATES.md)。

## 本機資料目錄

- 外掛程式設定與狀態：`~/Library/Application Support/antigravity-plugin/`
- 外掛程式執行環境：`~/Library/Application Support/antigravity-plugin/runtime/`
- 官方 Antigravity 資料（唯讀不改）：`~/Library/Application Support/Antigravity/`

## 停用與還原

```bash
./macos/disable.sh
```

此指令碼會停止背景常駐程式、移除 LaunchAgent 並還原原生圖示，同時保留你的個人偏好設定與 Gemini 登入狀態。
