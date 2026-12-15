<p align="center">
  <a href="CHANGELOG.zh-CN.md">简体中文</a> · <a href="CHANGELOG.md">English</a> · <strong>繁體中文</strong>
</p>

# 更新日誌

## 1.29.0 - 即將發布

> 預告版本：全部原始碼已合入 `main` 分支，待 Windows 獨立桌寵執行檔開源程式碼簽章就緒後正式發布 Release。

- **獨立原生 3D/2D 桌面寵物系統（`native/pet/`、`common/pet-release.cjs`、`common/pet-bridge.cjs`、`common/app-settings.js` `1.1.31`、`common/settings-navigation.js` `1.3.12`）**：
  - 合入三平台零第三方相依純原生桌寵原始碼與六架構建置流水線（`.github/workflows/pet-release.yml`）：macOS（Swift + Metal 4×MSAA，已簽章並通過 Apple 公證）、Windows（C++20 + Win32 + D3D11 + DirectComposition）、Linux（C++20 + X11/EGL/GLES3），透過 NDJSON `stdin/stdout` 與背景服務即時聯動。
  - 提供 3 款 Google 四色原創 3D 寵物（**星拱靈 / 流光靈珠 / 莫比烏斯環**）、側視角↔Gemini 雙視角（等待/完成態自動歸位側視角）、最多 10 顆順時針子代理伴星、連續角速度/彈簧阻尼無閃爍動畫、外接高更新率 3D ↔ 電池 2D 像素 0.72s 降維過渡與 `0 Draw/s` 閒置休眠。
  - 實作多視窗優先順序編排與狀態機：`>60 tok/s` 進入高速輸出（`<45 tok/s` 遲滯退出）、僅完整對話輪次結束才慶祝、單視窗常駐完成/核准/錯誤氣泡（點擊喚起並啟用主視窗後清除）、多視窗 10 秒輪播播報與跨對話防抖；修正熱重載時對話進行中因 `ready` 競態與首幀偵測延遲導致桌寵無法同步的問題。
  - 獨立新增一級「**設定 → 桌面寵物**」原生設定頁（預設開啟，內建真實 Metal 4×MSAA 渲染的寵物外觀圖示）並補齊 8 語系在地化。
- **Google 流光動效與主題色多 Agent / 背景任務頂列角標（`common/google-glow.js` `1.0.4`、`common/teamwork-badge.cjs`、`common/teamwork-badge.js` `1.0.10`、`common/flow-image.js` `1.0.10`）**：
  - 合入透明 Gemini 流光膠囊（無預設底色、持續懸停 0.3s 觸發、點擊後依 Antigravity 檢視尺寸續播）、輕盈多 Agent 動效及簡潔版 Google Flow 生圖狀態橫幅。
  - 新增頂列主題色 **背景任務** 角標，並與 **Subagent** 角標統一採用按鈕主題色流光（電池模式僅首次流光、外接電源持續緩流）；直接訂閱 Antigravity `2.40.1+` `agentStateProvider` 即時讀取執行中背景任務（免點開彈框即可顯示），同時防止仍有活躍背景任務時提前顯示對話結束操作列。
- **右側面板、原生設定捲動條對齊、Google Flow 預製強化與 `2.40.1+` 相容修正（`common/right-panel-ui.js` `1.0.11`、`common/flow-dom.cjs`、`common/flow-window-cdp.cjs`、`common/usage-dashboard.js` `1.0.11`、`common/context-budget.js` `1.5.19`、`common/native-workarounds.js` `1.1.9`）**：
  - 最佳化右側懸浮面板樣式、去冗餘邊框與搜尋框文字靠左對齊，補齊 `Artifacts`（產物）/`Subagents` 等三語在地化；移除用量面板重複的模型配額區塊並統一最新外部模型圖示。
  - 將外掛設定頁直接掛載至原生 `[data-testid="settings-main-scroller"]` 容器，100% 沿用原生捲動條與圓角裁切，徹底消除右上角圓角溢出。
  - 強化 Google Flow `flow_generate_image` 預製動作：提示詞約束直接呼叫生圖工具無需文字確認，輪詢期間若偵測到 Flow 助手僅回覆純文字而未啟動生圖，自動補發一次強制執行指令，並對齊新圖增量偵測口徑。

## 1.28.14

- **修正長對話壓縮與背景通知後偶現英文思考/執行鏈，並在地化背景任務狀態後綴**：
  - 強化全域規劃語言規則（`~/.gemini/GEMINI.md`），採用英文精確欄位名稱+繁體中文強制聲明的雙語錨定，補齊對 Antigravity `2.40+` 新增可見區塊的約束——涵蓋 `run_command` `toolSummary`、`invoke_subagent` `Role`、`run_workflow` `Description`、`swarm` `title`、步驟過渡進度說明、背景任務等待播報與最終回覆，明確要求在長對話經歷英文 `<CONTEXT_SUMMARY>` 壓縮或 `<SYSTEM_MESSAGE>` 背景喚醒後仍維持繁體中文。
  - 於 `common/native-i18n.js`（`1.2.12`）步驟動作區補齊背景任務狀態後綴翻譯（`finished` → `已完成`、`failed` → `已失敗`、`timed out` → `已逾時`、`canceled` → `已取消`）。
- **更新專案 Agent 開發須知（`AGENTS.md`）**：
  - 補充並固化三語 `CHANGELOG` 與自動 Release Notes 驗證、跨平台原生字體對齊、獨立彈窗置中與持久化防重複提示、3+1 原版修復退場機制、串流效能守衛與快取治理、外部瀏覽器多視窗隔離以及 Google Flow 預製優先+模型自主接手等工程規範。

## 1.28.13

- **修正更新提示彈窗獨立置中顯示並消除重複彈窗**：
  - 將外掛更新、原生重新啟動更新與停用確認彈窗統一獨立掛載至 `document.body`，補上 `data-browser-occluder="true"` 與明確 `position: fixed; inset: 0; margin: auto; height: fit-content;` 置中樣式，解決受 Tailwind `* { margin: 0 }` 影響導致彈窗卡在左上角蓋住 macOS 視窗按鈕的問題。
  - 於持久化 `updates/preferences.json` 記錄已確認的跨版本提示（`acknowledgedNotice: "2.40"`），確認一次後後續小版本外掛更新直接安裝、不再重複跳出 `2.39 → 2.40+` 提示；同時防止原生「重新啟動以更新」彈窗連點重複觸發。
- **修正外部瀏覽器多視窗/多任務並行衝突（防互相搶焦點）**：
  - 為全部 Playwright 擴充功能工作階段預設啟用 `--background`，徹底避免多任務同時操作 Chrome 時互相搶奪視窗焦點與切換分頁。
  - 調整 `getBrowserSessionContext()` 平行偵測所有 Antigravity 視窗，優先選取目前聚焦/可見視窗並附上 `windowId` 備援，修正多開視窗總是撞進第一個視窗工作階段的問題。
  - 為每個 `browser-mcp.cjs` 處理程序配置獨立 `clientId`，執行中任務鎖定歸屬防切換視窗劫持；不同活躍 Peer 衝突時自動隔離至獨立引擎、配置全域唯一 `--session-name` 與不同群組顏色（上限提升至 8 並行工作階段）；支援 MCP `_meta` 明確工作階段 ID，同工作階段請求序列執行（跨工作階段維持完全平行），並為共用單執行個體的遠端除錯模式加入並行呼叫佇列。

## 1.28.12

- **同步上游 `v1.26.0` + `v1.27.0` 與 Antigravity `2.40.0+` 原生 `wcvBrowser` Gemini 支援**：
  - 串接 Antigravity `2.40+` 原生 `wcvBrowser` 承載內建 Gemini，透過 L 形透明挖空（`data-agpa-wcv-visible`）同時支援原生全螢幕與側邊欄雙欄融合，不遮擋頂部列與左側邊欄；同步加入 `gemini-tools.js`（`Ctrl+F` 頁內搜尋 / `Ctrl+J` 下載紀錄 / 右鍵另存圖片）、雙分區快取清理（`persist:hub-browser-agpa-gemini` + `persist:agpa-gemini`）以及 `2.40+` 共用 Google Flow 登入分區。
  - 導入事件驅動視窗輪詢（`window-polling.cjs`）、單次探針渲染狀態檢查（`renderer-state.cjs`）與 `__AGPAAffectsRegion` 異動守衛（串流輸出期間零全域 DOM 查詢）、集中式 CDP 繫結白名單，並將電腦操作驅動程式升級至 **Cua Driver `0.73.7`**。
- **訊息底列單輪任務耗時（緊貼 `#N` 輪次標示）**：
  - 結合 `transcript.jsonl` 與本機 `.db` `gen_metadata`（`ttftMs + streamingDurationMs`）精準計算每輪端對端任務耗時（拆解模型推理、工具執行、超過 10 秒人工等待與總步數，排除輪間閱讀停頓），並支援快取持久化與按需回填。
  - 於每條助理回覆操作列 `#N` 輪次標示右側顯示輕量耗時（不帶中點前綴，如 `#214  耗時10分28秒` / `#74  Took 2m 18s`，完整支援 8 種語言），游標停駐檢視完整拆解明細；同步修正 `context-budget.js` 快取舊 i18n 參照導致熱重載或動態切換語言未更新的問題。
- **跨平台設定頁字體對齊（Windows / Linux / macOS）**：
  - 強化 `syncNativeSettingsTheme()` 即時取樣 Antigravity 原生字體堆疊、標題與控制項字級及行高（`--agpa-settings-font` / `--agpa-page-title-*` / `--agpa-control-font-*`），移除寫死的 `system-ui` 與 5 處無效 `font: ... inherit` CSS 簡寫，修正 `text-sm` 說明文字誤判，並對齊電腦操作設定頁（`.agpa-cu-panel` / `.agpa-cu-summary`）於 Windows、Linux 與 macOS 上的排版與字級。
- **Google Flow（Nano Banana）生圖修正、原語言提示詞與模型自主接手**：
  - 修正新版 Google Flow 頁面送出按鈕優先序，確保輸入框右下角 `→` 送出按鈕一律優先於側邊欄/建議卡片（避免誤點「了解生成費用」「建立集合」）；修正 macOS 下 CDP 清空失效導致的提示詞拼接亂碼（優先點擊輸入框 `×` 清除按鈕，並補上 `commands: ["selectAll"]` / `["deleteBackward"]`）；送出後自動驗證生效狀態，未送出成功時約 4 秒快速失敗（`submitNotConfirmed`）而非乾等 120 秒。
  - 新增 **`flow_inspect`** 與 **`flow_act`** 兩個 MCP 工具（同時支援獨立原生視窗與 `<webview>` 備援模式），預製生圖失敗時自動附上互動元素清單與自動輪替的視窗截圖，讓模型能直接檢視畫面並自主選模式、點按鈕、等待與擷取 2K 原圖；背景服務啟動時自動同步未修改的 `SKILL.md`。
  - 生圖提示詞預設保留使用者發出請求的語言，不再強制翻譯為英文；`formatFlowPrompt` 依中文/日文/英文自動套用對應前綴。

## 1.28.11

- **修正 Windows 熱重載/內建更新後視窗卡死**：
  - 隔離 `Client.destroy()` 各模組卸載例外與逾時，強制清理殘留 `<dialog>` 與指標攔截屬性；卸載 `native-workarounds.js` 時還原被節流的原生 `requestAnimationFrame`，熱重載期間保留 `__AGPAI18n` 並自動還原開啟中的「外掛」設定頁。
  - Windows `launcher.cjs --stop` 改用優雅 `stdin` 關機握手（附逾時與 `taskkill /T /F` 備援），清理 `powerMonitor` 子處理程序與命名管道，補上命名管道重啟退避重試，並去除熱重載時的冗餘圖示寫入。
- **跨版本更新（`2.39 → 2.40+`）彈窗確認與三平台重開提醒**：
  - 於 macOS、Windows、Linux 安裝外掛更新或觸發原生「重新啟動並更新」前顯示分平台確認視窗，清楚說明跨版本後需完全結束並自客製入口重新開啟，點擊確認後同步開始安裝。
  - 為 macOS（`osascript`）與 Windows（系統匣氣泡）補齊與 Linux 一致的依 PID 去重桌面通知，偵測未使用除錯連接埠啟動時主動提醒。

## 1.28.10

- **融合模式未登入 Gemini 即時偵測與登入提示**：
  - 宿主 `<webview>` 偵測重新導向至 Google 登入/授權頁時立即通知側邊欄停止旋轉，擴大網頁內多語言未登入狀態辨識並避免 20 次無效重試。
  - 側邊欄同步逾時由 90 秒縮短至 20 秒，關閉預載時不再空轉，未登入時直接顯示可點擊的「請登入Gemini以同步對話」提示。

## 1.28.9

- **Antigravity `2.40.0+` 雙協定本機迴環相容（`http://` + `https://`）**：
  - 於 `cdp-connection.cjs`、`daemon.cjs`、`compatibility.cjs` 同時相容 `2.40.0+` 的 `http://127.0.0.1:<port>` 與舊版 `https://127.0.0.1:<port>`，維持嚴格本機迴環與連接埠檢查，修正三平台升級 `2.40.0` 後背景服務停在 `service.waiting` 的問題。
- **Windows / macOS Electron 44 主處理程序附著容錯**：
  - 重試啟動初期 V8 Inspector 上下文競態錯誤，擴充系統匣物件偵測並於無系統匣版本優雅降級（`tray = null`），維持視窗圖示與獨立 Google Flow 視窗運作；Windows 補上內建 `antigravity.png` 備援。
- **Windows 安裝預設建立桌面捷徑**：
  - `windows/install.ps1` 預設同時於開始功能表與桌面建立 `Antigravity (customized).lnk`（提供 `-NoDesktopShortcut` 選項略過），`windows/disable.ps1` 停用時依歸屬安全清除。

## 1.28.8

- **雙模式外部瀏覽器（Playwright 擴充功能 + 遠端除錯）**：
  - 於**設定 → 瀏覽器 → 外部瀏覽器**新增推薦的 **Playwright 擴充功能**模式，Token 以 `0o600` 本機安全儲存、依對話隔離彩色 Chrome 分頁群組（`AGY·<任務>`）、支援一鍵開啟管理頁與即時連線測試；遠端除錯模式保活延長至 5 分鐘並支援自動重連。
- **獨立「外掛」一級設定頁與 Gemini 融合總開關**：
  - 新增頂層**外掛**設定頁，集中整理外掛更新（含統一 `↻` 熱重載按鈕）、Gemini 融合（新增總開關）、擴充能力與逐條分行的原版修復清單；精簡**應用程式 → 啟動**，將新對話頁用量概覽開關移至**外觀**。
- **上下文視窗與工作階段統計彈窗最佳化**：
  - 直接讀取原生 `tokenGroups` 拆分系統 Prompt / 工具 / 規則（消除「不可用」項目）；「已壓縮 N 次」、使用詳情與更多統計統一改為右側展開/收合切換樣式。
- **傳送訊息與選項卡片視埠空白復原**：
  - 延伸空白視埠自動復原至傳送訊息與內嵌選項卡片互動情境，並於手動捲動時立即取消。

## 1.28.7

- **Google Flow（Nano Banana）獨立原生視窗 2K 生圖**：
  - 沿用內建 Gemini 登入狀態於獨立原生 `BrowserWindow` 執行 Google Flow，自動註冊本機 MCP（`antigravity-plugin-google-flow`）與 Skill 路由，優先使用 Google Flow 額度並自動下載 2K 原圖依目標副檔名無損儲存。
- **外掛更新列新增一鍵熱重載按鈕**：
  - 於**外掛更新**旁新增熱重載按鈕，保留已開啟的 Gemini 工作階段與視窗，自動同步本機原始碼並快速重啟背景服務。

## 1.28.6

- **內建 Gemini 磁碟快取清理與舊版元件自動移除**：
  - 放寬背景自動重新整理頻率並略過閒置重載，啟動與每 6 小時自動清理過期 HTTP/Code Cache（嚴格保留登入狀態檔案）；自動清除舊版 `cua-driver` 與外部瀏覽器引擎目錄。
- **日誌輪替、記憶體快取上限與僅活躍 Subagent 角標**：
  - `helper.log` / `launcher.log` 達 1 MB 自動單檔備份輪替並消除重複噪音；核心記憶體快取加入 LRU 上限與閒置釋放；右上角 Subagent 角標僅顯示活躍數量，全數閒置時自動隱藏。

## 1.28.5

- **熱重載與背景服務重啟自癒修正**：
  - 修正 macOS `launchd` 熱重載後規劃語言退回英文的問題，為注入樣式補上版本標記並完善熱重載後的完整執行狀態同步。
- **模型健康歸因修正與官方服務狀態監控**：
  - 將錯誤步驟正確歸因至後端真實路由模型，消除模型健康時間軸全紅幽靈列；於時間軸上方串接 Google Gemini / Vertex、Anthropic Claude 與 OpenAI 官方唯讀狀態監控。

## 1.28.4

- **消除長時間閒置後 Gemini 冷啟動重載**：改用依對話粒度的雲端新鮮度更新，首次點擊未造訪對話、新對話或頂列切換均維持即時暖切。
- **Subagent 輸入列漸進式響應排版與去重**：對齊主 Agent 漸進式雙列排版並消除重複上下文圓環；透過原生 Redux 修正頂部 Subagent 計數與深淺色對比度。
- **同步上游 `v1.25.0`**：升級 Cua Driver 至 `0.73.6`，改善更新錯誤清理與原生上下文彈窗相容性。

## 1.28.3

- **純文字/最終回覆精準 `tok/s` 測速**：自本機 SQLite `gen_metadata` 解析官方 `time_to_first_token` 與 `streaming_duration`，修正純文字對話與末輪回覆缺少速率的問題。
- **上下文圓環門檻與對比度調整**：調整圓環預警門檻為 `70%` 黃 / `90%` 紅；修正 `High` / `Extra High` 推理檔位文字透明度與深淺主題配色反轉，並將「自動」權限改為清晰藍色。

## 1.28.2

- **Antigravity `2.39.0` 相容與原生在地化擴充**：適配 `2.39.0` 節日飄雪按鈕與雙畫布、WCV 浮層遮擋屬性與新版設定項目圖示，新增 23 筆原生翻譯詞條。
- **真實路由模型名稱與全歷史可橫向捲動速度折線圖**：唯讀解析本機 SQLite 後端真實路由模型名稱，保留全歷史輪次 `#1..#N` 並修正捲動虛擬清單造成的瞬時測速尖峰。
- **Gemini 新對話頁預載與雲端過期內容自動更新**。

## 1.28.1

- **修正 Gemini 側邊欄單擊穩定性與停靠態高光**：停靠瀏覽 Gemini 時隱藏原生選取高光，採用 `visibility: hidden` 暖駐留維持合成器線上，並修正 `lr26` 側欄收合誤判。

## 1.28.0

- **側邊欄 Gemini 對話融合雙欄模式與即時主題同步**：於左側欄「專案」上方同步 Gemini 對話清單（支援拖曳高度、無限捲動、右鍵選單、本機磁碟快取秒顯與新對話頁暖預載），清楚區分融合雙欄與原生全螢幕模式，並於雙模式下即時同步深色/淺色/跟隨系統主題與頂列標題。

---

> 更早版本（`1.0.0` – `1.27.2`）的完整英文變更歷史請參閱 [CHANGELOG.md](CHANGELOG.md)。
