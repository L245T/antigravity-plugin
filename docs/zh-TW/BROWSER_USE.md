<p align="center">
  <a href="../BROWSER_USE.md">English</a> · <a href="../zh/BROWSER_USE.md">简体中文</a> · <strong>繁體中文</strong>
</p>

# 🌐 外部瀏覽器（External browser）

無需安裝瀏覽器擴充功能，也無需手動安裝包，直接通過 Google 官方 Chrome DevTools MCP 工具連接你常用的 Chromium 瀏覽器與現有登入態。若需使用內置瀏覽器或其他原生後端，請參閱 Antigravity 官方[瀏覽器設定文檔](https://antigravity.google/docs/browser)。

## 🔌 連接步驟

1. 開啟**設定 → 瀏覽器 → 外部瀏覽器（Settings → Browser → External browser）**並開啟開關。
2. 選擇要連接的瀏覽器：
   - **macOS / Linux**：按一下**連接瀏覽器（Connect browser）**，外掛程式會直接打開瀏覽器的遠程除錯設定頁。
   - **Windows**：複製設定頁中顯示的地址，貼上到瀏覽器地址欄並進入**遠程除錯（Remote debugging）**設定頁。
3. 在瀏覽器中啟用**允許遠程除錯（Allow remote debugging）**。在 Windows 上返回 Antigravity 按一下**連接瀏覽器**。隨後在瀏覽器彈出的授權提示中按一下允許。如果開啟了多個設定檔、視窗或 PWA 應用，授權彈出視窗可能出現在其他視窗，請逐一確認。連接成功後，設定頁狀態會自動更新。

連接完成後，就可以在對話中直接讓 Antigravity 使用你已連接的瀏覽器，執行頁面導航、按一下、填表、檢查 DOM 結構、截圖以及排查控制台和網路請求等操作。授權範圍對應已連接的瀏覽器實例，而非逐個分頁單獨共享。

首次連接可能需要稍作等待以讓官方元件初始化目前分頁，期間介面會顯示進度指示。如果誤關了瀏覽器授權彈出視窗，再次按一下**連接瀏覽器**即可。如果瀏覽器中未出現遠程除錯選項，請先升級瀏覽器（不同 Chromium 衍生版對遠程除錯的支援存在差異）。目前暫不自動掃描自訂配置目錄。外掛程式絕不會重新啟動瀏覽器、修改瀏覽器偏好設定、複製設定檔或在背景擅自暴露除錯端口。

## ⚙️ 控制選項

- **瀏覽器（Browser）**：切換連接目標，並自動關閉之前的工具會話。
- **啟用 / 停用**：停用時會關閉工具處理程序並移除其專屬 MCP 條目，頁面僅保留開關。

所選瀏覽器會在本地記住。在瀏覽器允許的情況下會復用已有遠程除錯授權，必要時瀏覽器可能會再次請求確認。Antigravity 原生的 MCP 工具審批規則同樣適用。外部瀏覽器工具僅對原生 Antigravity 代理程式可見，不會暴露給內嵌的 Gemini 網頁。

### 瀏覽器自動化提示橫幅

瀏覽器頂部顯示的「正受到自動測試軟體的控制」橫幅由瀏覽器自身提供，外掛程式無法修改或隱藏它。代理程式配有 **release_browser** 工具，可在完成任務後主動釋放控制；作為兜底機制，外掛程式也會在**無瀏覽器操作 60 秒後**（含連接測試後）自動斷開連接，並等待正在執行的操作完成。重新整理設定頁或發現工具不會保持連接或自動重連，已打開的視窗與分頁都會保留。後續發起新的瀏覽器任務時會按需重連。狀態顯示**按需就緒（Ready when needed）**表示配置已通過，目前處於已釋放控制狀態。如果斷開後瀏覽器仍殘留橫幅，可在遠程除錯設定頁關閉再重新打開**允許遠程除錯**以重置。請勿使用啟動參數隱藏瀏覽器提示橫幅。

## 🧩 相容性

外掛程式直接使用官方未分叉的 `chrome-devtools-mcp`（目前固定審核版本為 **1.12.0**）。當 Antigravity 自帶版本較舊時，按一下連接會自動從 npm 下載該固定版本並驗證 SHA-512 完整性，然後私密解壓到外掛程式配置目錄，無需 npm 命令、瀏覽器擴充功能或複製設定檔。如果內置版本已滿足要求則直接復用。官方支援目標為 Chrome 與 Chrome for Testing；檢測到 Brave、Edge、Chromium、Vivaldi、Opera 時也會在清單中提供，通過相同的 DevTools 協議工作（具體相容性取決於各瀏覽器的實現）。在 macOS 上會自動掃描 `/Applications` 與 `~/Applications` 中的受支援瀏覽器。

原生的 `/browser` 命令仍使用 Antigravity 自身的瀏覽器配置。本功能通過新增獨立 MCP 註冊提供官方 DevTools 工具，不劫持原生命令。

## 🧹 舊版擴充功能清理

外掛程式已不再部署或依賴舊版 Antigravity Browser 擴展。老使用者可以直接在瀏覽器擴充功能管理頁解除安裝該擴充功能，不會影響瀏覽器配置、登入態和歷史記錄。

## 📚 上游文檔

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [瀏覽器連接配置說明](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)
- [Antigravity 原生 `/browser` 命令文檔](https://antigravity.google/docs/commands/browser)
