<p align="center">
  <a href="../BROWSER_USE.md">简体中文</a> · <a href="../en/BROWSER_USE.md">English</a> · <strong>繁體中文</strong> · <a href="../ja/BROWSER_USE.md">日本語</a> · <a href="../ko/BROWSER_USE.md">한국어</a> · <a href="../es/BROWSER_USE.md">Español</a> · <a href="../fr/BROWSER_USE.md">Français</a> · <a href="../de/BROWSER_USE.md">Deutsch</a>
</p>

# 外部瀏覽器（External Browser）

無需安裝瀏覽器擴充功能，也不需手動安裝套件，直接透過 Google 官方 Chrome DevTools MCP 工具連接你日常使用的 Chromium 瀏覽器與既有登入狀態。若要使用內建瀏覽器或其他原生後端，請參閱 Antigravity 官方 [瀏覽器設定文件](https://antigravity.google/docs/browser)。

## 連線步驟

1. 開啟 **設定 → 瀏覽器 → 外部瀏覽器（Settings → Browser → External browser）** 並啟用開關。
2. 選擇要連線的瀏覽器：
   - **macOS / Linux**：點擊 **連線瀏覽器（Connect browser）**，外掛程式會直接開啟瀏覽器的遠端除錯設定頁。
   - **Windows**：複製設定頁顯示的網址，貼至瀏覽器網址列並前往 **遠端除錯（Remote debugging）** 設定頁。
3. 於瀏覽器中勾選 **允許遠端除錯（Allow remote debugging）**。Windows 使用者請切回 Antigravity 點擊 **連線瀏覽器**。接著在瀏覽器彈出的授權提示中點擊允許。若開啟了多個設定檔、視窗或 PWA 應用程式，授權視窗可能出現在其他視窗，請逐一確認。連線成功後，設定頁狀態會自動更新。

連線完成後，即可於對話中直接請 Antigravity 操作已連線的瀏覽器，執行頁面導覽、點擊、填寫表單、檢視 DOM 結構、擷圖以及排查主控台與網路請求等工作。授權範圍對應整個已連線的瀏覽器實例，而非單一分頁個別共享。

首次連線可能需要稍候片刻以待官方元件初始化目前分頁，期間介面會顯示進度指示。若不小心關閉了瀏覽器授權提示，重新點擊 **連線瀏覽器** 即可。若瀏覽器中找不到遠端除錯選項，請先更新瀏覽器版本（各 Chromium 衍生瀏覽器對遠端除錯的支援略有不同）。目前不會自動掃描自訂設定檔目錄。外掛程式絕不會重啟瀏覽器、修改瀏覽器偏好設定、複製設定檔或在背景擅自開啟除錯連接埠。

## 控制選項

- **瀏覽器（Browser）**：切換連線目標，並自動結束先前的工具工作階段。
- **啟用／停用**：停用時會結束工具處理程序並移除其專屬 MCP 項目，頁面僅保留開關。

所選瀏覽器會記錄於本機。在瀏覽器允許的前提下會重複使用既有遠端除錯授權，必要時瀏覽器可能會再次詢問確認。Antigravity 原生的 MCP 工具核准規則同樣適用。外部瀏覽器工具僅對原生 Antigravity Agent 可見，不會暴露給內嵌的 Gemini 網頁。

### 瀏覽器自動化提示橫幅

瀏覽器頂部顯示的「正受到自動化測試軟體的控制」橫幅由瀏覽器本身提供，外掛程式無法修改或隱藏。Agent 內建 **release_browser** 工具，可於任務完成後主動釋放控制權；作為保底機制，外掛程式亦會在**無瀏覽器操作 60 秒後**（包含連線測試後）自動中斷連線，並等待執行中的操作完成。重新整理設定頁或探索工具不會維持連線或自動重連，已開啟的視窗與分頁皆會保留。日後發起新的瀏覽器任務時會按需重新連線。狀態顯示 **按需就緒（Ready when needed）** 代表設定已通過，目前處於已釋放控制狀態。若中斷後瀏覽器仍殘留橫幅，可於遠端除錯設定頁關閉再重新開啟 **允許遠端除錯** 以重設。請勿透過啟動參數隱藏瀏覽器提示橫幅。

## 相容性

外掛程式直接使用官方未分叉的 `chrome-devtools-mcp`（目前鎖定審核版本為 **1.12.0**）。當 Antigravity 內建版本較舊時，點擊連線會自動從 npm 下載該固定版本並校驗 SHA-512 完整性，再私密解壓縮至外掛程式設定目錄，不需本機 `npm` 指令、瀏覽器擴充功能或複製設定檔。若內建版本已符合要求則直接沿用。官方支援目標為 Chrome 與 Chrome for Testing；偵測到 Brave、Edge、Chromium、Vivaldi、Opera 時亦會列於清單中，以相同 DevTools 協定運作（實際相容性視各瀏覽器實作而定）。在 macOS 上會自動掃描 `/Applications` 與 `~/Applications` 中受支援的瀏覽器。

原生的 `/browser` 指令仍使用 Antigravity 本身的瀏覽器設定。本功能透過新增獨立 MCP 註冊提供官方 DevTools 工具，不劫持原生指令。

## 舊版擴充功能清理

外掛程式已不再部署或相依舊版 Antigravity Browser 擴充功能。既有使用者可直接於瀏覽器擴充功能管理頁將其移除，不會影響瀏覽器設定檔、登入狀態與瀏覽紀錄。

## 上游文件

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [瀏覽器連線設定說明](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)
- [Antigravity 原生 `/browser` 指令文件](https://antigravity.google/docs/commands/browser)
