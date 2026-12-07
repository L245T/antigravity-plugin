<p align="center">
  <a href="../CONFIGURATION.md">简体中文</a> · <a href="../en/CONFIGURATION.md">English</a> · <strong>繁體中文</strong>
</p>

# 配置與使用參考

安裝步驟請參閱[專案說明](../../README.zh-TW.md)、[macOS指南](../../macos/README.zh-TW.md)、[Linux指南](../../linux/README.zh-TW.md)與[Windows指南](../../windows/README.zh-TW.md)。

## 設定項說明

![外觀偏好設定](../images/preferences.png)

![應用啟動偏好設定](../images/startup.png)

![補丁狀態與恢復](../images/integration.png)

### 外觀（Settings → Appearance）

- **應用圖示(Application icon)**：支援固定為Antigravity、固定為Gemini，或**動態(Dynamic)**模式。在動態模式下，任務欄/Dock(macOS Dock)與系統托盤圖示會自動跟隨目前所處視圖切換。
- **語言(Language)**：
  - **介面語言(Interface language)**：透過下拉選單選擇**跟隨系統**、**English**、**简体中文**或**繁體中文**。預設優先匹配作業系統顯示語言，並同步在地化外掛介面與Antigravity原生常見介面元素（可隨時切回原語言且不改動官方應用程式檔案）。
  - **同步Agent規劃語言**：預設開啟，在`~/.gemini/GEMINI.md`中維護一段帶標記的全域規則，使Agent的步驟規劃清單、即時狀態摘要與任務規劃總結自動跟隨目前介面語言，且不引入額外首輪工具呼叫延遲；關閉開關時自動移除，不影響你原有的其他全域規則。
  - **自動同步新對話標題**：預設關閉（避免為首輪對話帶來額外延遲）。開啟後僅於多步任務的新對話透過直接本機API將英文預設標題更新為目前語言標題，並自動略過簡短問候與短問答。
- **使用電池時啟用動畫省電**：位於原生**外觀 → 節日點綴**下方（預設開啟），透過系統原生電源介面偵測供電狀態，使用電池時將飄雪動畫限頻至30 FPS並於視窗失焦時靜幀暫停。
- **接管原生上下文指示器**：位於原生**外觀 → 進階設定 → 對話版面 → 上下文與配額指示器**下方（預設開啟，並自動展開進階設定），直接讀取原生上下文資料並依模型與思考檔位自動校準上限，同時隱藏重複的原版圖示；關閉後立即讓位給原版控制項。
- **側邊欄(Sidebar)**：支援展開、精簡（僅保留導覽與專案圖示）或**游標停駐展開**模式。
- **資料庫(Library)**：可開啟或隱藏側邊欄的「資料庫」入口，關閉時仍會保留收藏與手動新增的檔案路徑。

### 應用（Settings → Application）

- **啟動(Startup)**：
  - **啟動視圖(Start in)**：可選擇Antigravity、Gemini或**記住上次視圖**（跨視窗共享並在重新啟動後保留）。
  - **登入時啟動(Launch at desktop sign-in)**：設定開機/登入桌面時是否自動啟動應用程式（macOS透過`~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`管理；Linux透過`~/.config/autostart/`管理；Windows透過使用者啟動資料夾捷徑管理）。
  - **背景預載Gemini(Preload Gemini in background)**：預設開啟。應用程式啟動後在背景靜默預熱內嵌Gemini頁面（有快取時直接靜默預載第一條對話，冷啟動尚未完成時於右側浮出「首次載入可能比較久…」提示），首次點選大幅縮短等待時間。
  - **側邊欄Gemini對話(Gemini sidebar conversations)**：預設為**動態（不限數量）**，亦可設為前5/10/20/30則或停用。於Antigravity左側欄`專案`上方獨立掛載可收合的**Gemini對話**區塊（預設顯示3列高度，底部支援拖曳分隔線調整並雙擊重設），支援捲動動態載入、懸停手動重新整理`↻`與安全背景自動重新整理（自動避開草稿輸入與生成中狀態），右鍵或`⋯`可執行開啟、釘選、重新命名與刪除；本機以`0o600`權限持久化最近50則標題/連結快取（`gemini-sidebar-cache.json`，登出時自動清除），啟動秒顯快取並以`↻`旋轉提示背景同步中。
  - **比對Gemini工作區風格(Match Gemini workspace style)**：預設開啟。點選左側欄Gemini對話進入**融合雙欄模式**（保留Antigravity左側欄與頂部`Gemini`按鈕，隱藏右側重複內嵌側欄與「下載應用程式」按鈕、保留新對話漸層光暈與輸入框模型選擇器）；同時於融合雙欄與原生全螢幕兩種模式下即時同步Antigravity的淺色/深色/跟隨系統主題（不重新載入頁面、不遺失草稿）。
  - **修復原版已知介面問題**：預設開啟，修復macOS大圖預覽頂部列拖曳、內嵌確認卡卸載後視埠錯位、側邊欄右擊選單備援（於Antigravity 2.38.0仍保持啟用）及雪脊區域右擊才顯示「隱藏飄雪」；詳見[原版已知問題追蹤與退場策略](NATIVE_WORKAROUNDS.md)。
  - **修復原版已知功能問題**：預設開啟，修復排隊模式下遇到模型提問時送出訊息誤取消提問並繞過排隊的問題；詳見[原版已知問題追蹤與退場策略](NATIVE_WORKAROUNDS.md)。
  - **新對話頁本機用量概覽卡片**：預設開啟，於新對話頁置中顯示6項本機KPI、正方形活躍熱力圖與名著換算（視窗高度低於`550px`時自動隱藏以始終保留輸入框）；點選側邊欄**查看用量**可開啟完整53週用量儀表板，游標停駐彈出即時配額浮卡。
- **外掛更新(Plugin updates)**：控制是否自動檢查/安裝更新、立即檢查更新，以及一鍵啟用/暫停外掛。

### 快捷鍵（Settings → Shortcuts）

可自訂視窗內切換Antigravity與Gemini的快捷鍵（預設`Ctrl+Alt+G`）。按一下「更改快捷鍵」並按下`Ctrl+Alt`或`Ctrl+Shift`組合鍵後保存即可；按`Esc`取消錄制，也支援恢復預設或禁用快捷鍵。修改即時生效且不會重載頁面，不會註冊系統全局熱鍵，並自動忽略長按重復與輸入法組合態。

## 模型、推理深度與審批權限

- **模型選單與管理**：按一下模型旁的星標即可置頂收藏；在**管理模型(Manage models)**中可設定收藏/隱藏、用上下箭頭調整分組內排序、重置順序，或為單個模型綁定`Ctrl+Alt+字母`快捷鍵。偏好保存在外掛程式私有`models.json`中，與Antigravity原生模型配置互不干擾。
- **雙區推理深度滑桿與底列配置**：輸入框底部左側聚合狀態項（`+`、多代理🐝按鈕、純圓環上下文指示器與3秒瞬時更新`0–110 tok/s`中性動態碼表），右側聚合操作項（模型選擇器、無邊框語意著色審批權限、語音與傳送）；開啟模型選單可使用蘋果物理彈簧思考檔位滑桿，並支援**Orchestrator + Executor雙分區**靜默同步`設定 → 模型`，依模型單獨記憶推理深度。調整控制項不會觸發模型呼叫或修改審批權限。
- **審批權限配色**：以無邊框文字配色區分原生審批檔位——藍色（請求審查）、綠色（預設）、琥珀色（自動）和紅色（極速），對話執行停用態維持完整顯色，不改變原有審批邏輯。

## 啟用或暫停外掛程式

開啟**設定 → 應用 → 外掛程式更新 → 啟用外掛程式**。關閉開關並確認後，外掛程式會斷開電腦操作與外部瀏覽器、移除注入控件並恢復原生圖示，同時保留所有偏好、對話資料、開機啟動選項以及內嵌Gemini的會話與草稿。系統會保留極簡管理層，方便隨時在同一位置重新開啟（包括重新啟動應用後）；停用後再啟用時，桌面和瀏覽器存取權限不會靜默恢復，需手動重新打開。

如需徹底停止背景助手服務，請執行對應平台的停用腳本：
- **macOS**：`./macos/disable.sh`
- **Linux**：`./linux/disable.sh`
- **Windows**：參閱[Windows停用說明](../../windows/README.zh-TW.md)

## Gemini會話與頂部視圖切換

Gemini執行在獨立的持久化WebView會話中。使用者按一下的外部連結會在系統預設瀏覽器打開，而Google登入跳轉保留在嵌入式會話內，不會導入瀏覽器Cookie或密碼，也不復用原生Antigravity憑據。

頂部欄提供與原生按鈕風格一致的**Gemini / Antigravity**切換按鈕，並與左側欄**Gemini對話**區分兩種互補檢視模式：
- **融合雙欄模式**：自左側欄點選任意Gemini對話或`+`新增按鈕時，Antigravity左側欄保持可見，右側以隔離`<webview>`承載真實Gemini頁面，頂部路徑同步顯示`Gemini / 目前對話標題`，右上角按鈕仍維持**Gemini**（工作列圖示維持Antigravity）；
- **原生全螢幕Gemini模式**：點選右上角**Gemini**按鈕（無論由Antigravity或融合雙欄模式）皆切入100%全螢幕原生Gemini檢視（顯示Gemini原生側欄並同步用戶端深/淺色主題），右上角按鈕變為**Antigravity**，按一下即可返回；雙方檢視均保持掛載狀態，未送出草稿不會遺失。

網頁安全策略、上下文隔離與沙盒均保持啟用，Gemini頁面無法存取Node.js、Antigravity預載入API或本地設定橋接介面。

## 資料目錄與原始碼結構

- **macOS資料目錄**：`~/Library/Application Support/antigravity-plugin/`（執行時位於其中的`runtime/`）
- **Linux資料目錄**：`~/.config/antigravity-plugin/`與`~/.local/share/antigravity-plugin/`
- **Windows資料目錄**：`%APPDATA%\antigravity-plugin\`與`%LOCALAPPDATA%\antigravity-plugin\`

原始碼目錄結構：
- `common/`：跨平台共享渲染注入腳本、設定介面、多語言詞庫、偏好設定與背景常駐程式。
- `macos/`：macOS啟動器、Dock/選單列圖示附著、LaunchAgent、瀏覽器與電腦操作適配器及安裝/停用腳本。
- `linux/`：GNOME/托盤集成與Linux安裝/停用腳本。
- `windows/`：原生圖示附著、啟動器、開機自啟與PowerShell腳本。
- `tests/`：共享與各平台自動化單元測試；`common/distribution.json`定義實際部署的檔案清單。

## 品牌與歸屬聲明

請參閱[NOTICE.md](../../NOTICE.md) 與[assets/SOURCES.md](../../assets/SOURCES.md)。Antigravity與Gemini商標及官方應用歸Google所有，本倉庫不授予任何Google品牌或專有軟體權利。

## 🖱️ 電腦操作

開啟**設定 → 電腦操作**即可按需安裝Cua Driver並管理全桌面或指定應用權限。詳細說明請參閱[電腦操作指南](COMPUTER_USE.md)。
