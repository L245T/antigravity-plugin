<p align="center">
  <a href="../CONFIGURATION.md">English</a> · <a href="../zh/CONFIGURATION.md">简体中文</a> · <strong>繁體中文</strong>
</p>

# 配置與使用參考

安裝步驟請參閱[專案說明](../../README.zh-TW.md)、[macOS 指南](../../macos/README.zh-TW.md)、[Linux 指南](../../linux/README.md)與[Windows 指南](../../windows/README.md)。

## 設定項說明

![外觀偏好設定](../images/preferences.png)

![應用啟動偏好設定](../images/startup.png)

![補丁狀態與恢復](../images/integration.png)

### 外觀（Settings → Appearance）

- **應用圖示（Application icon）**：支援固定為 Antigravity、固定為 Gemini，或**動態（Dynamic）**模式。在動態模式下，任務欄/Dock（macOS Dock）與系統托盤圖示會自動跟隨目前所處視圖切換。
- **語言（Language）**：
  - **介面語言（Interface language）**：透過下拉選單選擇**跟隨系統**、**English**、**简体中文**或**繁體中文**。預設優先匹配作業系統顯示語言，並同步在地化外掛介面與 Antigravity 原生常見介面元素（可隨時切回原語言且不改動官方應用程式檔案）。
  - **同步Agent規劃、狀態與對話標題語言**：開啟後會在 `~/.gemini/GEMINI.md` 中維護一段帶標記的全域規則，使Agent的步驟規劃清單與即時狀態摘要自動跟隨目前介面語言，並於新對話首輪自動將非目標語言的預設對話標題更新為簡潔的目前語言標題（不會覆蓋你手動重新命名的標題）；關閉開關時自動移除，不影響你原有的其他全域規則。
- **側邊欄（Sidebar）**：支援展開、精簡（僅保留導覽與專案圖示）或**游標停駐展開**模式。
- **資料庫（Library）**：可開啟或隱藏側邊欄的「資料庫」入口，關閉時仍會保留收藏與手動新增的檔案路徑。

### 應用（Settings → Application）

- **啟動（Startup）**：
  - **啟動視圖（Start in）**：可選擇 Antigravity、Gemini 或**記住上次視圖**（跨視窗共享並在重新啟動後保留）。
  - **登入時啟動（Launch at desktop sign-in）**：設定開機/登入桌面時是否自動啟動應用程式（macOS 透過 `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist` 管理；Linux 透過 `~/.config/autostart/` 管理；Windows 透過使用者啟動資料夾捷徑管理）。
  - **背景預載 Gemini（Preload Gemini in background）**：預設開啟。應用程式啟動後在背景靜音載入內嵌 Gemini 頁面，首次點選頂部 Gemini 按鈕時無需等待 5–10 秒冷啟動。
- **外掛更新（Plugin updates）**：控制是否自動檢查/安裝更新、立即檢查更新，以及一鍵啟用/暫停外掛。

### 快捷鍵（Settings → Shortcuts）

可自訂視窗內切換 Antigravity 與 Gemini 的快捷鍵（預設 `Ctrl+Alt+G`）。按一下「更改快捷鍵」並按下 `Ctrl+Alt` 或 `Ctrl+Shift` 組合鍵後保存即可；按 `Esc` 取消錄制，也支援恢復預設或禁用快捷鍵。修改即時生效且不會重載頁面，不會註冊系統全局熱鍵，並自動忽略長按重復與輸入法組合態。

## 模型、推理深度與審批權限

- **模型選單與管理**：按一下模型旁的星標即可置頂收藏；在**管理模型（Manage models）**中可設定收藏/隱藏、用上下箭頭調整分組內排序、重置順序，或為單個模型綁定 `Ctrl+Alt+字母` 快捷鍵。偏好保存在外掛程式私有 `models.json` 中，與 Antigravity 原生模型配置互不干擾。
- **推理深度滑塊**：輸入框右側將模型與推理深度拆分為獨立控件，使用僅包含目前模型原生支援檔位的分段滑塊，並按模型單獨記憶上次選擇的推理深度。調整控件不會觸發模型調用或修改審批權限。
- **多代理程式快捷按鈕**：位於推理深度旁，新對話預設指向 🐝 **Swarm**，按一下箭頭可切換 🐝 **Swarm**、🚀 **Boost** 與 **Teamwork**。按鈕圖示自動同步目前草稿中的命令，保留已輸入提示詞和推理深度。
- **上下文視窗指示器**：顯示目前對話的估算 token 佔用比例與明細，詳見[上下文視窗說明](CONTEXT_BUDGET.md)。
- **審批權限配色**：用藍色（請求審查）、綠色（預設）、琥珀色（自動）和紅色（極速）區分原生審批檔位，不改變原有審批邏輯。

## 啟用或暫停外掛程式

開啟**設定 → 應用 → 外掛程式更新 → 啟用外掛程式**。關閉開關並確認後，外掛程式會斷開電腦操作與外部瀏覽器、移除注入控件並恢復原生圖示，同時保留所有偏好、對話資料、開機啟動選項以及內嵌 Gemini 的會話與草稿。系統會保留極簡管理層，方便隨時在同一位置重新開啟（包括重新啟動應用後）；停用後再啟用時，桌面和瀏覽器存取權限不會靜默恢復，需手動重新打開。

如需徹底停止背景助手服務，請執行對應平台的停用腳本：
- **macOS**：`./macos/disable.sh`
- **Linux**：`./linux/disable.sh`
- **Windows**：參閱 [Windows 停用說明](../../windows/README.md#update-and-disable)

## Gemini 會話與頂部視圖切換

Gemini 執行在獨立的持久化 WebView 會話中。使用者按一下的外部連結會在系統預設瀏覽器打開，而 Google 登入跳轉保留在嵌入式會話內，不會導入瀏覽器 Cookie 或密碼，也不復用原生 Antigravity 憑據。

頂部欄提供與原生按鈕風格一致的 **Gemini / Antigravity** 切換按鈕：
- 在 Antigravity 視圖下顯示 **Gemini**，按一下後切入內嵌 Gemini 視圖；
- 切入 Gemini 視圖後，頂部按鈕自動變為 **Antigravity**，按一下即可返回（同時自動隱藏頁面內多餘的懸浮返回按鈕），雙方視圖均保持掛載狀態，未發送草稿不會丟失。

網頁安全策略、上下文隔離與沙盒均保持啟用，Gemini 頁面無法存取 Node.js、Antigravity 預載入 API 或本地設定橋接介面。

## 資料目錄與原始碼結構

- **macOS 資料目錄**：`~/Library/Application Support/antigravity-plugin/`（執行時位於其中的 `runtime/`）
- **Linux 資料目錄**：`~/.config/antigravity-plugin/` 與 `~/.local/share/antigravity-plugin/`
- **Windows 資料目錄**：`%APPDATA%\antigravity-plugin\` 與 `%LOCALAPPDATA%\antigravity-plugin\`

原始碼目錄結構：
- `common/`：跨平台共享渲染注入腳本、設定介面、多語言詞庫、偏好設定與背景常駐程式。
- `macos/`：macOS 啟動器、Dock/選單列圖示附著、LaunchAgent、瀏覽器與電腦操作適配器及安裝/停用腳本。
- `linux/`：GNOME/托盤集成與 Linux 安裝/停用腳本。
- `windows/`：原生圖示附著、啟動器、開機自啟與 PowerShell 腳本。
- `tests/`：共享與各平台自動化單元測試；`common/distribution.json` 定義實際部署的檔案清單。

## 品牌與歸屬聲明

請參閱 [NOTICE.md](../../NOTICE.md) 與 [assets/SOURCES.md](../../assets/SOURCES.md)。Antigravity 與 Gemini 商標及官方應用歸 Google 所有，本倉庫不授予任何 Google 品牌或專有軟體權利。

## 🖱️ 電腦操作

開啟**設定 → 電腦操作**即可按需安裝 Cua Driver 並管理全桌面或指定應用權限。詳細說明請參閱[電腦操作指南](COMPUTER_USE.md)。
