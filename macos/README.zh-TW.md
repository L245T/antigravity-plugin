<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <strong>繁體中文</strong>
</p>

# Antigravity Plugin macOS 使用指南

面向 Apple Silicon（`arm64`）與 Intel（`x64`）Mac 的 [Antigravity Plugin](https://github.com/L245T/antigravity-plugin-macos) 完整適配版（基於上游 [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)）。

## 環境要求

- 已安裝官方 **Google Antigravity** macOS 應用（預設位於 `/Applications/Antigravity.app` 或 `~/Applications/Antigravity.app`）。
- 執行時無需額外安裝 Node.js —— 背景助手直接使用 Antigravity 內置 Electron Node 執行時（`ELECTRON_RUN_AS_NODE=1`）。
- 官方 `Antigravity.app` 包體、`app.asar`、程式碼簽名與對話資料庫**絕不會被修改**。

## 安裝步驟

```bash
git clone https://github.com/L245T/antigravity-plugin-macos.git
cd antigravity-plugin-macos
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

若官方 Antigravity 安裝在非預設位置，可手動指定路徑：

```bash
./macos/install.sh --app-path "/path/to/Antigravity.app" --launch
```

## 啟動方式

安裝完成後，可通過以下任意方式啟動 **Antigravity (Customized)**：

- **Spotlight 搜尋（Spotlight）**：`Cmd+Space` 搜索 `Antigravity (Customized)`
- **Finder / 啟動台**：打開 `~/Applications/Antigravity (Customized).app`
- **終端**：執行 `./macos/start.sh`

> [!NOTE]
> 直接打開原版 `/Applications/Antigravity.app` 不會啟用本地除錯通道（`--remote-debugging-port=0`），因此外掛程式不會自動附著。若原版 Antigravity 已在執行，請先按 `Cmd+Q` 完全退出，再通過 **Antigravity (Customized)** 啟動。

## macOS 專屬特性與適配

- **原生 macOS 視覺與介面漢化**：所有外掛程式設定區統一為原生 Antigravity 分組卡片樣式並標注 `(plugin)` 標籤；支援简体中文 / 繁體中文 / English 下拉切換、常用原生介面漢化與規劃語言聯動。
- **Gemini 同窗與熱靜默預熱**：預設在背景靜默預熱 Gemini 視圖，切入後頂部欄按鈕自動變為 **Antigravity** 一鍵返回。
- **動態 Dock 與選單列托盤圖示**：通過本地回環臨時除錯通道（`--inspect=127.0.0.1:0`，附著完成後立即關閉）實時同步 macOS Dock（`app.dock.setIcon`）與選單列圖示。
- **開機自啟與背景守護**：使用標準使用者級 LaunchAgent 管理：
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **外部瀏覽器**：自動發現 `/Applications` 與 `~/Applications` 中的 Brave、Chrome、Edge、Vivaldi、Opera、Chromium，免擴展接入 Chrome DevTools MCP。
- **電腦操作（Computer use）**：自動下載並驗證官方 macOS 通用架構驅動（`cua-driver-rs-0.68.0-darwin-universal-binary.tar.gz`），以直連模式（`--direct`）執行，並在設定頁內置**輔助使用**與**螢幕錄製與系統音訊錄製**快捷跳轉按鈕。詳見[電腦操作指南](../docs/zh-TW/COMPUTER_USE.md)。
- **外掛程式自動更新**：支援通過 `L245T/antigravity-plugin-macos` 的 `darwin-universal` 發行包檢查與安全更新，詳見[外掛程式更新說明](../docs/zh-TW/UPDATES.md)。

## 本地資料路徑

- 配置與狀態：`~/Library/Application Support/antigravity-plugin/`
- 已安裝執行時：`~/Library/Application Support/antigravity-plugin/runtime/`
- 官方 Antigravity 配置：`~/Library/Application Support/Antigravity/`

## 停用與停止

```bash
./macos/disable.sh
```

該命令會停止背景背景常駐程式、移除 LaunchAgent 並恢復原生圖示，同時完整保留你的個人偏好設定與 Gemini 登入會話。
