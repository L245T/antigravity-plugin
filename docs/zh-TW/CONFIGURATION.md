<p align="center">
  <a href="../CONFIGURATION.md">简体中文</a> · <a href="../en/CONFIGURATION.md">English</a> · <strong>繁體中文</strong> · <a href="../ja/CONFIGURATION.md">日本語</a> · <a href="../ko/CONFIGURATION.md">한국어</a> · <a href="../es/CONFIGURATION.md">Español</a> · <a href="../fr/CONFIGURATION.md">Français</a> · <a href="../de/CONFIGURATION.md">Deutsch</a>
</p>

# 設定與使用參考

安裝說明請見 [主 README](../../README.zh-TW.md)、[macOS 指南](../../macos/README.zh-TW.md)、[Windows 指南](../../windows/README.zh-TW.md) 與 [Linux 指南](../../linux/README.zh-TW.md)。

## 設定頁各項說明

### 外觀（Settings → Appearance）

- **應用程式圖示**：固定為 Antigravity、固定為 Gemini，或選擇 **動態**——工作列／Dock 與系統匣圖示會自動跟隨目前檢視切換。
- **語言**：
  - **介面語言**：下拉選單支援跟隨系統，以及 `English`、`简体中文`、`繁體中文`、`日本語`、`한국어`、`Español`、`Français`、`Deutsch` 共 8 種語系。在地化於算繪層完成，偵測到官方內建 i18n 時自動退讓；切回英文或停用外掛程式時立即還原。
  - **同步 Agent 規劃語言**：預設啟用。於 `~/.gemini/GEMINI.md` 維護一段帶起訖註解的規則區塊，讓 Agent 的計畫清單、狀態摘要與總結跟隨目前介面語言，不增加首輪工具呼叫耗時；關閉或切回英文時自動移除該區塊，不動到你原有的規則。
  - **展開思考時自動翻譯**：非英文介面下預設啟用。展開思考摺疊區塊時按段透過 Google Translate 自動翻譯，由主處理程序統一排程併發佇列、分段合併與 429/403 冷卻退避，不消耗 Gemini 配額；已完成段落具備獨立 LRU 快取不會閃回，每段皆可點擊「譯」檢視原文。
  - **自動同步新對話標題**：預設停用，避免拖慢首輪回應。啟用後僅於多步驟任務的新對話中將英文預設標題同步為目前語言。
- **首頁本機用量概覽卡片**：預設啟用，於新分頁置中顯示 6 項本機 KPI、活躍熱力圖與字數換算（視窗高度低於 550px 自動收合以留出輸入框空間）；點擊側邊欄 **檢視用量** 可進入 53 週完整看板，模型健康時間軸亦會自動跟隨最新可用模型。
- **接管原生上下文指示器**：位於原生 **外觀 → 進階設定 → 對話版面配置** 下方（預設啟用），直接讀取原生上下文資料並依模型／思考檔位校準上限；關閉後立即讓位給原版控制項。
- **側邊欄**：展開、精簡（僅保留導覽與專案圖示）或游標懸停展開。
- **資料庫**：顯示或隱藏側邊欄的「資料庫」入口，隱藏時仍保留收藏與手動加入的檔案路徑。

### 外掛程式（Settings → Plugin）

<p align="center">
  <img src="../images/settings-plugin.png" width="760" alt="設定 → 外掛程式總覽頁" />
</p>

- **外掛程式更新**：控制自動檢查與安裝、手動檢查、依目前生效介面語言顯示多語系更新說明、保留Gemini視窗與狀態的**一鍵熱重載**，以及**啟用外掛程式**總開關；若更新涵蓋主行程控制器異動，會自動提示完全結束並自客製入口重新開啟；於版本區連點8次可解鎖**Dev Mode**體驗未評審實驗功能。
- **Gemini 融合（實驗性）**：此卡片標註為實驗性功能，並提示網頁結構異動可能帶來的適配風險：
  - **啟用 Gemini 融合**：在左側欄掛載 **Gemini 對話** 與 **Gemini Agent**（依帳號權限自動偵測）。
  - **背景預熱 Gemini**：預設啟用，啟動後於背景預熱內嵌頁面，縮短首次點開的等待時間。
  - **側邊欄 Gemini 對話**：預設動態不限數量，亦可限定前 5/10/20/30 筆或關閉；本機以 `0o600` 權限快取最近 50 筆標題與連結供秒開顯示，支援底部拖曳調高、捲動載入、手動／背景安全重新整理與右鍵置頂、重新命名、刪除。
  - **匹配 Gemini 工作區風格**：預設啟用，進入融合雙欄（保留左側欄與頂部按鈕，隱藏重複的內嵌側欄與下載提示）並即時同步用戶端淺／深色主題。

### Google Flow（Settings → Google Flow）

- 獨立一級設定頁，提供**圖片、影片、音樂**三模態獨立開關與共用工作階段狀態檢視。啟用任一模態後自動註冊本機`antigravity-plugin-google-flow` MCP與Skill，共用網頁端登入狀態，支援2K生圖/參考圖編輯、首尾幀/圖生影片與`www.flowmusic.app`（Lyria 4）生音樂，內建點數核准確認、雙獨立隱藏靜音槽位及持久化資產版本帳本。

### 環境設定（Settings → Environment Setup）

- 跨平台一鍵偵測並安裝外掛程式相依套件（含外部瀏覽器「Playwright擴充功能」與「遠端除錯」互斥二選一區），詳見 [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md)。
- **介面增強**：右側擴充工作區樣式美化、全域主題強調色跟隨原生 `var(--primary)` 淺／深切換，以及流光邊框效果。
- **省電設定**：
  - **電池供電省電模式**：預設啟用。透過系統原生電源介面（macOS `pmset`／Linux `power_supply`／Windows `PowerStatus`）偵測拔掉電源後自動啟用：
    1. 將全站重度 `backdrop-filter` 毛玻璃降級為原生實體卡片底色；
    2. 停用 60fps 掃光與脈衝動畫，同時將側邊欄／步驟清單的 2×2 執行點陣與「正在工作」文字改為 **2.2Hz 純 CSS 步進跑馬燈與步進省略號**，省電且避免看似卡死；
    3. 共用 30fps／失焦暫停的飄雪節流、未接電源流光漸出，並拉長桌寵閒置輪詢與背景定時監測週期。
- **原版相容與修復**：
  - **修復原版已知介面問題**：預設啟用，修補 macOS 預覽頂列拖曳遮擋、確認卡收合後視口錯位、側邊欄可本地化右鍵選單、游標懸停誤觸「隱藏飄雪」、背景工作尚未結束提前出現輪次操作列、側邊欄本機專案冗餘 `This computer` 標籤。
  - **修復原版已知功能問題**：預設啟用，修補排隊模式下有活躍模型提問時送出新訊息誤取消提問並插隊的問題。
  - 全部項目的版本矩陣與 3+1 退場規則請見 [NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md)。

### 桌面寵物（Settings → Desktop Pet）

- **啟用桌面寵物**：預設啟用；首次啟用且本機未安裝原生桌寵程式時，啟動後會自動彈出引導視窗，亦可隨時於頁面內點擊 **安裝／修復程式** 或 **摸一摸**。
- **外觀與供電**：透過附圖示下拉選單切換4款3D形態（**反重力拱／雙子星芒／流光靈珠／莫比烏斯環**）與供電模式（**跟隨系統／外接3D／未接電源2D像素**）；切至獨立Gemini檢視時僅插電態「反重力拱」自動切換角度。開啟**Dev Mode**後亦可體驗實驗性2D精靈桌寵與`<設定目錄>/pet-custom/<petId>/atlas.png`自訂替換。
- **互動操作**：出現等待確認、完成或錯誤的常駐氣泡時**單擊桌寵**直達對應主視窗並清除提醒；平時**雙擊**喚起 Antigravity 並跳至活躍工作階段；右鍵拖曳旋轉，右鍵選單可切換形態、視角、尺寸與模式。

### 應用程式啟動（Settings → Application → Startup）

- **啟動檢視**：選擇 Antigravity、Gemini 或 **記住上次檢視**（跨視窗共用、重新啟動保留）。
- **登入時啟動**：設定登入桌面是否自動啟動（macOS 使用 LaunchAgent，Linux 使用 `~/.config/autostart/`，Windows 使用使用者啟動資料夾捷徑）。

### 快速鍵（Settings → Shortcuts）

自訂視窗內切換 Antigravity 與 Gemini 的快速鍵（預設 `Ctrl+Alt+G`）。支援錄製 `Ctrl+Alt` 或 `Ctrl+Shift` 組合、恢復預設或停用，設定後立即生效且不會註冊系統全域熱鍵。

## 模型選單、思考滑桿與核准配色

- **模型選擇器**：保留原版模型排序與重新整理按鈕位置，僅加入廠商圖示、分組細線、模型簡介多語提示與 **Orchestrator + Executor 雙分區**彈簧思考滑桿（依模型個別記憶思考檔位，寫入私有 `models.json`）。
- **底列配置與窄視窗縮寫**：輸入框左側整合 `+`、多代理按鈕、上下文圓環與 3 秒瞬時 `tok/s` 速率表；右側為模型選擇器、無邊框語意著色核准權限（藍＝請求審查、綠＝預設、琥珀＝自動、紅＝極速）、語音與送出按鈕。視窗變窄時，所有新舊模型統一優先省略廠商前綴並保留完整型號（例如 `Gemini Neon High` → `Neon High`）。

## 啟用、暫停與徹底停用

於 **設定 → 外掛程式 → 外掛程式更新** 關閉 **啟用外掛程式** 並確認後，外掛程式會中斷電腦操作與外部瀏覽器連線、停止桌面寵物、移除注入介面並還原原生圖示，同時保留所有偏好設定、工作階段與草稿；隨時可在同一位置重新開啟（桌面與瀏覽器權限不會靜默恢復，需手動重新授權）。

徹底停止背景常駐服務：

- macOS：`./macos/disable.sh`
- Linux：`./linux/disable.sh`
- Windows：請見 [windows/README.zh-TW.md#更新與停用](../../windows/README.zh-TW.md#更新與停用)

## Gemini 工作階段與兩種檢視模式

Gemini 執行於獨立的持久化 WebView 工作階段中：外部連結交由系統預設瀏覽器開啟，Google 登入導向留在嵌入式工作階段內，不匯入系統瀏覽器 Cookie，也不共用原生 Antigravity 憑證。

- **融合雙欄**：點擊左側欄的 Gemini 對話或 `+` 新增時，保留 Antigravity 左側欄，右側載入真實 Gemini 頁面，右上角按鈕維持 **Gemini**。
- **全螢幕原生 Gemini**：點擊右上角 **Gemini** 按鈕切入全螢幕 Gemini（保留 Gemini 原生側欄並同步淺／深色主題），右上角按鈕切換為 **Antigravity** 供一鍵返回；兩個檢視維持掛載狀態，切換不會遺失草稿。

WebView 沙箱與上下文隔離全程保持開啟，Gemini 頁面無法存取 Node.js、Antigravity 預載介面或外掛程式設定橋接。

## 本機資料目錄與儲存庫結構

- macOS：`~/Library/Application Support/antigravity-plugin/`（執行環境位於其中的 `runtime/`）
- Linux：`~/.config/antigravity-plugin/` 與 `~/.local/share/antigravity-plugin/`
- Windows：`%APPDATA%\antigravity-plugin\` 與 `%LOCALAPPDATA%\antigravity-plugin\`

儲存庫主要目錄：

- `common/`：跨平台共用算繪注入、設定頁、8 語系詞庫、抗限流翻譯服務、偏好設定與背景常駐程式。
- `native/pet/`：macOS（Swift/Metal）、Windows（C++20/D3D11）、Linux（C++20/X11/EGL/GLES3）三端桌面寵物原始碼與共用狀態協定。
- `native/launcher-windows/`：Windows 圖形化啟動器原始碼（`x64` / `arm64`）。
- `macos/`、`linux/`、`windows/`：各平台啟動器、圖示附著、自動啟動與安裝停用指令碼。
- `tests/`：Node 單元測試與 Playwright 瀏覽器回歸測試；`common/distribution.json` 列出實際發佈檔案清單。

## 電腦操作與聲明

- 電腦操作設定與權限說明請見 [COMPUTER_USE.md](COMPUTER_USE.md)。
- 商標與資產歸屬請見 [NOTICE.md](../../NOTICE.md) 與 [assets/SOURCES.md](../../assets/SOURCES.md)。
