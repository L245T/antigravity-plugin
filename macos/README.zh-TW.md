<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <strong>繁體中文</strong>
</p>

# Antigravity Plugin macOS使用指南

面向Apple Silicon(`arm64`)與Intel(`x64`)Mac的[Antigravity Plugin](https://github.com/L245T/antigravity-plugin)完整適配版（基於上游[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)）。

## 環境需求

- 已安裝官方**Google Antigravity** macOS應用程式（預設位於`/Applications/Antigravity.app`或`~/Applications/Antigravity.app`）。
- 執行時無需額外安裝Node.js —— 背景常駐程式直接使用Antigravity內建Electron Node執行階段（`ELECTRON_RUN_AS_NODE=1`）。
- 官方`Antigravity.app`套件、`app.asar`、程式碼簽章與對話資料庫**絕不會被修改**。

## 安裝步驟

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

常用安裝選項：

- `--app-path "/path/to/Antigravity.app"`：指定非預設位置的官方Antigravity路徑。
- `--source-sync`：將`~/Applications/Antigravity (Customized).app`關聯到目前本機儲存庫，日後拉取更新或修改程式碼後只需重新開啟應用程式即可自動增量同步，無需重跑`install.sh`。
- `--no-app-wrapper` / `--no-launchd`：略過建立包裝`.app`或LaunchAgent。

### 獨立自安裝`.app` / `.dmg`封裝

`Antigravity (Customized).app`已內建外掛執行階段與`macos/bootstrap.cjs`，首次開啟或檔案變更時自動同步至`~/Library/Application Support/antigravity-plugin/runtime`，並內建防降版保護（不會覆蓋應用內自動更新過的更高版本）：

```bash
./macos/build-app.sh --output ./dist --dmg
# 如需使用Apple Developer憑證簽署：
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## 啟動方式

安裝完成後，可透過以下任意方式啟動**Antigravity (Customized)**：

- **Spotlight搜尋**：`Cmd+Space`搜尋`Antigravity (Customized)`
- **Finder / 啟動台**：開啟`~/Applications/Antigravity (Customized).app`
- **終端機**：執行`./macos/start.sh`

> [!NOTE]
> 直接開啟原版`/Applications/Antigravity.app`不會啟用本機除錯通道（`--remote-debugging-port=0`），因此外掛不會自動附著。若原版Antigravity已在執行，請先按`Cmd+Q`完全結束，再透過**Antigravity (Customized)**啟動。

## macOS特性與適配

- **原生macOS視覺與介面在地化**：所有外掛設定區統一為原生Antigravity分組卡片樣式並標註`(plugin)`標籤；支援简体中文 / 繁體中文 / English下拉切換、446+條原生介面翻譯與Agent規劃/標題語言連動。
- **Gemini同視窗與背景預載**：預設於背景靜音預載Gemini檢視，切入後頂部列按鈕自動變為**Antigravity**一鍵返回。
- **動態Dock與單色選單列圖示**：透過本機回環臨時除錯通道（`--inspect=127.0.0.1:0`，附著完成後立即關閉）即時同步macOS Dock彩色圖示(`app.dock.setIcon`)與原生單色範本選單列圖示（`setTemplateImage(true)`）。
- **開機自啟與背景常駐**：使用標準使用者層級LaunchAgent管理：
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **外部瀏覽器**：自動偵測`/Applications`與`~/Applications`中的Brave、Chrome、Edge、Vivaldi、Opera、Chromium，免擴充功能接入Chrome DevTools MCP。
- **電腦操作(Computer use)**：自動下載並驗證官方macOS通用架構驅動(`cua-driver-rs-0.68.0-darwin-universal-binary.tar.gz`)，以直連模式(`--direct`)執行，並在設定頁內建**輔助使用**與**螢幕錄製與系統音訊錄製**快速開啟按鈕。詳見[電腦操作指南](../docs/zh-TW/COMPUTER_USE.md)。
- **外掛自動更新**：支援透過`L245T/antigravity-plugin`的`darwin-universal`發行套件檢查與安全更新，詳見[外掛更新說明](../docs/zh-TW/UPDATES.md)。

## 本機資料路徑

- 設定與狀態：`~/Library/Application Support/antigravity-plugin/`
- 已安裝執行階段：`~/Library/Application Support/antigravity-plugin/runtime/`
- 官方Antigravity設定：`~/Library/Application Support/Antigravity/`

## 停用與停止

```bash
./macos/disable.sh
```

該指令會停止背景常駐程式、移除LaunchAgent並還原原生圖示，同時完整保留你的個人偏好設定與Gemini登入工作階段。
