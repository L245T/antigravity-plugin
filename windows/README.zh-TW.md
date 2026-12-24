<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Windows 安裝與使用指南（x64 & ARM64）

這是 [Antigravity Plugin](../README.zh-TW.md) 的 Windows 伴隨程式，前端程式碼與 macOS、Linux 完全共用。官方應用程式、`app.asar`、Electron 安全開關、帳號資料與對話資料庫皆維持唯讀。

**目前狀態**：Windows 下所有 PowerShell 安裝與啟動指令碼、雙架構 GUI 啟動器（`x64` / `arm64`）與原生 C++20 D3D11 桌面寵物均已通過 **Certum 開源程式碼簽章**；一般安裝、捷徑、啟動與移除流程已在 Windows 11 驗證，電腦操作等進階功能仍持續收集社群實機回饋。

## 環境需求

- Windows 11（`x64` 或 `ARM64`）。
- 已從 [Google 官網](https://antigravity.google/download) 安裝最新版官方 Antigravity Windows 用戶端。
- 系統內建的 Windows PowerShell 5.1 或更新版本。
- 一般互動式使用者工作階段，無需系統管理員權限。

由於部分早期官方 Windows 建置曾出現未簽章（`NotSigned`）情形，安裝指令碼允許未簽章建置，但只要偵測到數位簽章就會嚴格校驗簽章有效且歸屬 Google LLC；請務必僅由官方管道下載用戶端。安裝程式亦會檢查執行環境前提，若未來官方版本停用所依賴的能力，安裝程式會直接提示不相容，絕不竄改原程式。

## 安裝與啟動

於儲存庫根目錄執行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

啟用本機儲存庫自動增量同步（日後更新程式碼後直接從開始功能表重開即可同步，不必重跑安裝指令碼）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

也可直接執行 `.\windows\start.ps1 -Launch` 進行可攜式首次自動安裝；檔案無異動會自動略過，且不會降級應用程式內已更新的較新版本。若官方用戶端位於自訂目錄：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

此處的 `-ExecutionPolicy Bypass` 僅套用於目前處理程序，不影響系統全域原則。指令碼預設會在開始功能表與桌面建立 `Antigravity (customized)` 捷徑（加上 `-NoDesktopShortcut` 可略過桌面圖示）。

安裝後請透過 `Antigravity (customized)` 啟動。啟動器會自動於隨機本機迴路連接埠啟用算繪除錯（同時相容 2.40+ 的 `http://127.0.0.1:<port>` 與早期 `https://` 協定）。若先前透過原版捷徑開啟，請先徹底關閉再改由自訂捷徑重新啟動一次；若應用程式已在執行中，啟動器只會聚焦既有視窗，不會強制重啟導致草稿遺失。

## 主要入口

- **設定 → 外觀**：應用程式與系統匣圖示模式；8 語系介面語言（跟隨系統、English、简体中文、繁體中文、日本語、한국어、Español、Français、Deutsch）、Agent 規劃語言同步（相容 CRLF）與展開思考時抗限流分段翻譯；首頁本機用量卡與原生上下文指示器接管。
- **設定 → 外掛程式**：外掛程式更新、一鍵熱重載與總開關；Gemini 融合（附實驗提示與背景預熱）；介面增強；**省電設定**（未接電源毛玻璃降級、2.2Hz 步進點陣與省略號、輪詢降頻）；原版相容與修復開關。
- **設定 → 桌面寵物**：獨立 C++20 + D3D11 + DirectComposition 原生桌寵（支援 WARP 軟體回退與高 DPI 自適應），透過下拉選單切換四寵形態與供電模式；預設啟用，未安裝時啟動後彈窗引導。
- **設定 → 電腦操作**：按需下載經校驗的 Cua Driver `0.85.0` 並設定存取範圍，詳見 [docs/zh-TW/COMPUTER_USE.md](../docs/zh-TW/COMPUTER_USE.md)。
- **設定 → 快速鍵**：自訂檢視切換快速鍵（預設 `Ctrl+Alt+G`），支援重設或停用。

## 原生視窗與系統匣圖示

啟動器會在啟動瞬間於隨機 `127.0.0.1` 連接埠開啟主處理程序 Inspector，掛載輕量圖示控制器後立即關閉（並具備逾時保護）。控制器僅接受白名單圖示列舉並呼叫 Electron 原生圖示 API，保留原版系統匣與選單；內嵌 Gemini 頁面與此通道完全隔離。

注意：Windows 有時會快取已釘選至工作列的捷徑圖示，建議直接從 `Antigravity (customized)` 啟動並於工作列確認實際呈現效果。

## 登入自動啟動說明

- 目前使用者登錄檔 Run 機碼 `AntigravityLocalCustomizations` 僅於登入時喚起閒置背景助手，不會自動彈出 Antigravity 主視窗。
- 設定中的「登入桌面時啟動」單獨管理使用者啟動資料夾內的 `Antigravity Customizations.lnk`，不影響其他自動啟動項目。

## 本機檔案路徑

```text
%LOCALAPPDATA%\antigravity-plugin\          外掛程式執行環境與圖示資源
%APPDATA%\antigravity-plugin\app.json       應用程式偏好設定
%APPDATA%\antigravity-plugin\projects.json  專案自訂圖示與色彩
%APPDATA%\antigravity-plugin\session.json   上次檢視紀錄
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

官方設定仍位於 `%APPDATA%\Antigravity`。內嵌 Gemini 工作階段與原版登入狀態、系統瀏覽器完全隔離，依需要於頁面內登入即可。

## 更新與停用

更新程式碼後於儲存庫目錄重跑 `.\windows\install.ps1` 即可（不會強制關閉執行中的主視窗）。停用並還原：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

此操作會還原原生圖示、移除外掛程式建立的捷徑與背景助手 Run 機碼並停止助手；正常重開 Antigravity 即可恢復純原版。個人偏好與登入工作階段均保留於本機。

## 驗證邊界

- 共用邏輯、Windows 路徑／狀態配接器、本機迴路 Inspector 附著與關閉、PowerShell 語法檢查均已納入 CI 自動化回歸測試。
- 電腦操作（Computer Use）已具備 Windows x64 驅動解壓與 UI Automation 橋接，但在提權視窗、高 DPI 多螢幕及鎖定螢幕／遠端桌面情境下仍待更多實機回饋，目前標註為實驗性。
