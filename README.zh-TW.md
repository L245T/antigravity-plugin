<p align="center">
  <img src="assets/logos/antigravity.svg?v=1.2.1" width="84" align="middle" alt="Antigravity logo">
  &nbsp;&nbsp;
  <img src="assets/logos/gemini.png" width="58" align="middle" alt="Gemini logo">
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong>
</p>

# 🧩 Antigravity Plugin

[![Version 1.28.14](https://img.shields.io/badge/version-1.28.14-blue)](CHANGELOG.zh-TW.md)
[![Checks](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml)
[![macOS verified](https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-blue)](macos/README.zh-TW.md)
[![Linux x86-64](https://img.shields.io/badge/Linux-x86--64-blue)](linux/README.zh-TW.md)
[![Windows 11 x64](https://img.shields.io/badge/Windows-11%20x64-blue)](windows/README.zh-TW.md)
[![Unofficial](https://img.shields.io/badge/Google-unofficial-lightgrey)](NOTICE.md)
[![License 0BSD](https://img.shields.io/badge/license-0BSD-blue)](LICENSE)

面向**macOS（Apple Silicon `arm64`與Intel `x64`）、Linux x86-64與Windows 11 x64**上Google Antigravity桌面應用程式的開源跨平台強化外掛（衍生自[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)，現作為獨立儲存庫維護）。使用前需先安裝官方Antigravity應用程式——此外掛**絕不修改**官方套件、程式碼簽章或對話資料庫。

> [!NOTE]
> - **即將發布版本預告（Upcoming `v1.29.0`）**：目前 `main` 分支已合入 `v1.29.0` 完整原始碼，包含全新**跨平台獨立原生 3D/2D 桌面寵物**（原始碼位於 [`native/pet/`](native/pet/)，涵蓋 macOS / Windows / Linux 六架構獨立執行檔）、**Google 流光動效與主題色多 Agent / 背景任務頂列角標**、**獨立「桌面寵物」設定頁與原生捲動條對齊**、**Google Flow 防空轉自動補催**及 **Antigravity `2.40.1+` 相容與熱重載即時狀態同步**。目前 macOS 通用二進位檔已完成簽章與 Apple 公證，待 Windows 開源程式碼簽章（供通過 Windows 11 智慧應用程式控制 / SmartScreen）就緒後即正式發布 `v1.29.0` Release；開發者已可直接從原始碼體驗。
> - 全部共用UI強化、三語完整在地化、Gemini背景預載、Redux MCP偵測修正與啟動自安裝/增量同步皆已移植至**macOS、Linux與Windows**三平台。其中**macOS**已完成實機完整驗證，**Linux與Windows**已完成自動化單元測試與CI檢查，歡迎於實機環境驗證回報。
> - 本專案為獨立開源專案，與Google無隸屬或背書關係。Antigravity與Gemini名稱及商標歸Google所有，詳見[NOTICE](NOTICE.md)。

## 🖥️ 平台說明

| 平台 | 使用指南 | 狀態 |
| --- | --- | --- |
| 🍎 macOS（Apple Silicon `arm64`與Intel `x64`） | [macOS使用指南](macos/README.zh-TW.md) | **已實測通過**(macOS + Antigravity 2.40.1) |
| 🐧 Linux x86-64 | [Linux使用指南](linux/README.zh-TW.md) | **已移植並通過單元測試**（全套共用強化 + `linux/bootstrap.cjs`與`linux/start.sh`） |
| <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64 | [Windows使用指南](windows/README.zh-TW.md) | **已移植並通過單元測試**（全套共用強化 + `windows/bootstrap.cjs`與`windows/start.ps1`） |

## 🛡️ 架構與合規邊界

<p align="center">
  <img src="docs/images/architecture.zh-TW.svg" alt="Electron雙行程信任邊界與受控互動拓撲" width="100%">
</p>

- **零套件修改、零流量代理**：官方Electron安裝套件、`app.asar`、安全Fuses、系統數位簽章、帳號憑證與對話資料庫100%維持原版；所有對話與額度請求皆由官方用戶端加密直連Google雲端，不經過任何代理或第三方服務。
- **僅限本機回環(`127.0.0.1`)的受控介面**：外掛透過`ELECTRON_RUN_AS_NODE=1`作為獨立行程執行；渲染層僅經Chromium CDP附著通過驗證的原生主視窗（9項白名單JSON繫結，內嵌Gemini `<webview>`與預覽`<iframe>`零特權隔離）；主行程圖示同步僅於啟動瞬間透過`--inspect=127.0.0.1:0`附著後立刻關閉連接埠。
- **可逆介面在地化與官方規則同步**：原生介面翻譯採用白名單過濾（略過使用者對話、程式碼區塊與輸入框）並由`WeakMap`記錄原文，切回英文或停用即無損還原；思考步驟規劃語言與可選的首輪對話標題同步拆分為兩個獨立開關，透過原子寫入官方`~/.gemini/GEMINI.md`中的`<!-- agpa-planning-language -->`隔離標記區塊原生引導模型輸出（規劃語言同步預設開啟且零額外工具耗時，標題自動同步預設關閉），關閉開關即精準移除。

## 🔀 與原始上游(`Riccardo-Vecchi/antigravity-plugin`)的差異與主要強化

本專案源自[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)，在選擇性吸收上游關鍵修正的基礎上獨立演進。以下共用強化項目均涵蓋**macOS、Linux與Windows**三平台（macOS底層適配位於`macos/`）：

| 項目 | 原始上游(`Riccardo-Vecchi/antigravity-plugin`) | 本專案(`L245T/antigravity-plugin`) |
| --- | --- | --- |
| **macOS平台支援** | 近期加入實驗性macOS支援 | 經完整實機驗證的macOS適配層(`macos/`)：使用者層級LaunchAgent背景常駐與登入自動啟動、Dock與單色範本選單列圖示同步、獨立自安裝`.app`/`.dmg`封裝、Chrome DevTools MCP瀏覽器自動偵測、通用架構`cua-driver`(`arm64`+`x64`)與Unix Socket 104位元組路徑相容 |
| **啟動自安裝與原始碼增量同步** | 每次更新程式碼皆需手動重跑安裝指令碼 | 抽取跨平台`common/bootstrap-core.cjs`核心，搭配`macos/bootstrap.cjs`、`windows/bootstrap.cjs`、`linux/bootstrap.cjs`於啟動時以SHA-256增量同步、內建防降版保護、macOS獨立自安裝`.app`與三平台`--source-sync` / `-SourceSync` |
| **電腦操作與Redux MCP修正** | 舊版React Context偵測 | 同步Cua Driver 0.73.6（含macOS通用架構`cua-driver mcp --direct`與輔助使用/螢幕錄製系統設定按鈕）；跨平台修正Antigravity 2.36.0+新版Redux(`mcpServerStatesApi`)偵測卡Pending問題 |
| **原生分組UI與響應式排版** | 偏深色自訂卡片樣式 | 左側設定新增獨立**外掛**一級面板（收納外掛更新/熱重載、Gemini融合、擴充能力、原版相容與修復四大卡片，`應用程式 → 啟動`精簡為純啟動2項）；全部外掛設定動態同步原生`.agy-card`圓角、內邊距與對稱開關滑塊；統一`28px`輸入框按鈕高度與窄面板雙行自適應排版；修正`High`/`Extra High`淺/深色對比度；Subagent專屬漸進式精簡輸入列與標題列**僅活躍子代理數量角標**；相容2.38/2.39原生模型圖示去重與**Orchestrator + Executor雙分區**彈簧檔位滑桿；重構扁平**上下文視窗**（`70%`黃/`90%`紅、原生`tokenGroups`精準明細無`不可用`、已壓縮輪次/使用詳情/更多統計統一右側純文字旋轉箭頭摺疊）與**工作階段統計**浮卡，並顯示`#N`精確輪次標示 |
| **本機用量概覽、官方狀態與完整儀表板** | 僅側邊欄配額彈窗 | 新對話頁問候區下方置中顯示極簡**本機用量概覽卡片**（6項KPI、正方形活躍熱力圖、依語系在地化的名著換算如《紅樓夢》、一鍵收合、矮視窗自動隱藏保護輸入框、可於**設定 → 外觀**開關）；點選側邊欄**查看用量**開啟**完整53週用量儀表板**（概覽/請求/錯誤/配額、串接**官方服務狀態監控**與修正後依篩選聯動的模型健康時間軸，支援標題列返回關閉，游標停駐仍顯示極簡配額浮卡）；基於純文字/最終回覆`gen_metadata`提供精準3秒瞬時`tok/s`更新、`0–110 tok/s`中性動態碼表與可橫向捲動全歷史真實後端路由折線圖 |
| **Gemini側邊欄融合與主題同步** | 僅支援整窗切換，首次點選冷啟動；固定頂部留白且不隨用戶端變色 | 新增**側邊欄Gemini對話同步與融合雙欄模式**（支援於**設定 → 外掛 → Gemini融合**一鍵切換總開關，關閉後左側欄不再顯示Gemini對話；獨立可收合區塊、預設3列高度+可拖曳記憶分隔線、無限捲動載入、右鍵/三點選單釘選重新命名刪除、磁碟`0o600`快取秒顯+啟動旋轉重新整理與靜默背景自動重新整理、新對話頁靜默暖駐留防冷啟動與「首次載入可能比較久…」提示、長時間閒置/重訪舊對話自動拉取雲端最新內容且保護草稿、WCV內建瀏覽器浮層遮擋適配、頂部標題列同步目前對話名、保留新對話漸層光暈與模型選擇器）；頂部列按鈕與左側欄清楚區分**原生全螢幕Gemini**與**融合雙欄**，雙模式均支援**深色/淺色/跟隨系統主題即時同步**與**雙向自動聚焦輸入框** |
| **Google Flow（Nano Banana）2K生圖** | 無 | 於**設定 → 外掛 → 擴充能力**開啟後自動註冊本機MCP（`antigravity-plugin-google-flow`）與Skill路由，引導Agent優先消耗Google Flow額度而非Antigravity生圖額度；預設沿用使用者原語言提示詞，沿用內建Gemini登入狀態於獨立原生視窗執行，預製提交具快速失敗診斷並附帶截圖與元素快照，遇介面改版可由模型透過`flow_inspect`/`flow_act`自主選取並無損下載2K原圖 |
| **雙模式外部瀏覽器** | 僅遠端除錯直連（閒置易中斷重彈窗） | 支援**Playwright擴充功能（推薦）**與**遠端除錯**雙模式一鍵切換：Playwright模式一次設定Token即可按需自動直連、免反覆彈窗授權、依對話自動隔離彩色Chrome分頁群組（`AGY·<任務>`）並支援一鍵開啟管理頁與即時連線測試；遠端除錯模式支援5分鐘滑動保活與自動重連 |
| **完整i18n與原生介面在地化** | 僅外掛控制項跟隨`<html lang>`，無語言選單且未翻譯原生介面 | 原生下拉語言選單（跟隨系統/简体中文/繁體中文/English），預設優先系統語言；零閃爍同步直譯**885+條Antigravity原生文案**（涵蓋2.38/2.39新版**環境/網路金鑰/環境變數**、**API金鑰**、**Agent表情**、**側邊追問**、**原生Computer Use權限**、即時倒數計時、40+組步驟動作詞、懸停提示、內建`/`與`@`選單、用量彈窗與外掛標籤）；拆分**同步Agent規劃語言**（零首輪延遲且熱重載不遺失）與可選的**自動同步新對話標題**兩個獨立開關（相容Windows CRLF） |
| **快取治理、記憶體回收與日誌輪替** | 無自動清理，快取與日誌長期累積 | 定期自動清理`persist:agpa-gemini`過期HTTP Cache與Code Cache；啟動時自動清除舊版`cua-driver`與外部瀏覽器引擎目錄；背景服務啟動日誌自動截斷輪替並去除重複雜訊；`transcript`/`viewer`/`library`記憶體快取套用LRU上限與非活躍閒置回收 |
| **選用原版問題修復與電池省電** | 無 | 跨三平台於**設定 → 外掛 → 原版相容與修復**獨立提供**修復原版已知介面問題**與**修復原版已知功能問題**可逆開關（逐條分行顯示修復清單並遵循[3+1退場策略](docs/zh-TW/NATIVE_WORKAROUNDS.md)）：涵蓋macOS大圖預覽頂部按鈕可點、確認/選擇卡收起及傳送訊息後視埠上移空白復原、側邊欄右鍵選單接管（2.39.0仍保持啟用）、雪脊右擊才顯示`隱藏飄雪`（相容2.39.0 `holiday-frost-dismiss-button`與雙節日畫布）、排隊模式下模型提問（`ask_question`）防誤取消與防插隊；另於**設定 → 外觀**提供**使用電池時啟用動畫省電**（原生OS電源偵測，電池限頻30 FPS且失焦靜幀暫停） |
| **獨立原生 3D/2D 桌面寵物（`v1.29.0` 預告）** | 無 | 純原生零第三方相依獨立執行檔（原始碼位於 [`native/pet/`](native/pet/)：macOS Swift+Metal 4×MSAA、Windows C++20+D3D11+DirectComposition、Linux C++20+X11/EGL/GLES3）；提供 3 款 Google 四色 3D 原創寵物（星拱靈/流光靈珠/莫比烏斯環）、側視角↔Gemini 雙視角、最多 10 顆順時針子代理伴星、外接高更新率 3D ↔ 電池 2D 像素 0.72s 降維過渡與閒置 `0 Draw/s` 休眠、多視窗優先順序編排與單視窗常駐完成/核准/錯誤氣泡、獨立「設定 → 桌面寵物」原生設定頁與熱重載中途即時狀態同步 |
| **Google 流光動效與背景任務角標（`v1.29.0` 預告）** | 無 | 透明 Gemini 流光膠囊（0.3s 持續懸停觸發）、Google Flow 2K 生圖狀態橫幅、頂列主題色 **Subagent** 與 **背景任務**雙角標（透過 `agentStateProvider` 免展開即可即時偵測背景任務數量，啟用時持續主題色流光並防止仍有背景任務時誤判對話結束） |
| **一鍵熱重載、獨立三平台自動更新與三語文件** | 僅英文文件，更新器指向原專案 | 獨立`L245T/antigravity-plugin`更新器，同時建置`darwin-universal`、`linux-x64`、`win32-x64`更新套件；外掛更新列新增**一鍵熱重載**（保留Gemini登入狀態與視窗極速重載外掛/本機原始碼並自癒執行狀態與樣式）；並附以简体中文為主的完整**简体中文 / English / 繁體中文（台灣用語）**文件 |

## ✨ 核心功能

- **側邊欄Gemini對話融合 + 新對話頁靜默預載 + 全模式主題同步**：於Antigravity左側欄`專案`上方獨立同步**Gemini對話**（預設3列高度、底部可拖曳調整並持久化、支援無限捲動與懸停/靜默背景自動重新整理、右鍵開啟/釘選/重新命名/刪除、磁碟快取啟動秒顯並旋轉同步）；點選左側欄對話進入**融合雙欄模式**（隱藏右側重複側欄與「下載應用程式」，完整保留新對話漸層光暈、模型選擇器與頂列`Gemini / 對話名`），點選右上角**Gemini**按鈕或快速鍵（預設`Ctrl+Alt+G`）進入**原生全螢幕Gemini**；啟動預設靜默預載新對話頁（`https://gemini.google.com/app`），長時間閒置或重訪舊對話時自動拉取雲端最新內容（不旋轉且保護未傳送草稿），冷啟動未完成時浮出「首次載入可能比較久…」，且雙模式均即時同步Antigravity深色/淺色/跟隨系統主題並適配2.39.0 WCV內建瀏覽器遮擋。
- **外掛+原生介面雙層零閃爍i18n（簡中/繁中/英文）**：於**設定 → 外觀 → 語言**透過下拉選單切換，預設跟隨系統語言；安全同步在地化外掛控制項（含用量彈窗與設定頁外掛標籤）與885+條Antigravity原生設定頁（含2.38/2.39**環境/網路金鑰/環境變數**、**API金鑰**、**Agent表情**、**側邊追問**與**原生Computer Use權限**）、權限選單、快速鍵、側邊欄、即時倒數計時、步驟動作詞、懸停提示與內建`/`、`@`選單（切回英文可無損還原），並拆分**同步Agent規劃語言**（預設開啟、零首輪延遲）與**自動同步新對話標題**（預設關閉）兩個獨立開關。
- **選用「修復原版已知介面/功能問題」與電池省電**：位於**設定 → 外掛**（逐條分行顯示清單）與**設定 → 外觀**（可隨時獨立開關），涵蓋macOS大圖預覽頂欄可點、確認/選擇卡收起及傳送訊息後視埠上移空白修正、側邊欄右鍵選單接管（2.39.0仍保持啟用）、雪脊右擊才顯示`隱藏飄雪`（適配2.39.0 `holiday-frost-dismiss-button`與雙節日畫布）、排隊模式下模型提問防誤取消與防插隊，以及基於系統原生電源API的電池動畫省電。[問題版本追蹤與3+1退場策略](docs/zh-TW/NATIVE_WORKAROUNDS.md)。
- **選用電腦操作（Computer use，Cua Driver 0.73.7）**：支援**整個桌面**或**選定的應用程式**白名單授權，內建SHA-256驗證、7項連線診斷、Redux MCP偵測修正與macOS系統權限一鍵跳轉。[電腦操作指南](docs/zh-TW/COMPUTER_USE.md)。
- **雙模式外部瀏覽器(External browser)**：支援**Playwright擴充功能（推薦，一次設定Token按需直連、免反覆彈窗授權、依對話自動隔離`AGY·<任務>`分頁群組並內建即時連線測試）**與**遠端除錯模式（自動偵測Chrome/Brave/Edge/Vivaldi/Opera/Chromium並透過`chrome-devtools-mcp`直連保活）**，完整沿用現有登入狀態。[外部瀏覽器指南](docs/zh-TW/BROWSER_USE.md)。
- **模型、雙區推理深度、Subagent與多Agent控制**：相容Antigravity 2.38/2.39原生模型圖示去重與Orchestrator管理/舊快速鍵移轉，精簡模型選擇器（自動分組細線、收藏/隱藏/排序/快速鍵）、**Orchestrator + Executor雙分區**蘋果物理彈簧拖曳吸附思考檔位選擇器（2~5+檔自適應、修正淺/深色對比度、靜默雙向同步`設定 → 模型`、依模型記憶檔位）、窄輸入面板雙行響應式自適應排版、藍色「自動」/全顯色無邊框權限按鈕、Subagent視窗精簡漸進式輸入列與頂部**僅活躍子代理數量角標**，及🐝 **Swarm** / 🚀 **Boost** / **Teamwork**快速切換。
- **本機用量儀表板、官方狀態監控、即時碼表與上下文視窗**：新對話頁置中顯示極簡**本機用量概覽卡片**（6項KPI、正方形活躍熱力圖、在地化名著換算、矮視窗自動隱藏保留輸入框），點選側邊欄**查看用量**開啟**完整53週用量儀表板**（含串接**官方服務狀態監控**、篩選聯動的模型健康時間軸、請求/錯誤/配額分頁，支援標題列返回關閉，游標停駐顯示配額浮卡）；輸入框左側提供純圓環**上下文視窗**指示器（`70%`黃/`90%`紅合理預警門檻，支援**接管原生上下文指示器**並自動同步各模型與思考檔位上限、保留對話內壓縮標記與`#輪次`跳轉晶片及一鍵插入`/compact`）與基於純文字/最終回覆`gen_metadata`的3秒即時`0–110 tok/s`中性動態碼表，點擊展開**全歷史可橫向捲動工作階段統計折線圖**（依真實對話輪次`#1..#N`記錄，並唯讀解析本機SQLite路由後真實後端模型名如`gemini-4-neon-r`）；並於每條助理回覆操作列時間戳旁顯示`#N`精確對話輪次與單輪任務耗時（游標停駐檢視模型/工具/等待/步數拆解）。[上下文視窗說明](docs/zh-TW/CONTEXT_BUDGET.md)。
- **離線資料庫、專案圖示、側邊欄模式與快取/記憶體治理**：內建**資料庫(Library)**支援圖片、PDF、Office、Markdown、音訊/影片、HTML與3D模型純本機離線預覽（[詳情](docs/zh-TW/LIBRARY.md)）；支援自訂專案圖示/Emoji/顏色（同步覆蓋側邊欄、選擇器與專案設定資料夾圖示）；支援展開、精簡與游標停駐展開側邊欄；背景自動執行Gemini磁碟HTTP/Code Cache清理、舊版驅動與瀏覽器引擎清理、日誌輪替降噪及非活躍記憶體LRU回收。
- **Google Flow（Nano Banana）共用登入狀態2K生圖**：於**設定 → 外掛 → 擴充能力**開啟後，自動註冊本機MCP（`antigravity-plugin-google-flow`）與Skill路由，引導Agent優先消耗Google Flow額度而非Antigravity生圖額度；預設保留使用者原語言提示詞，沿用內建Gemini登入狀態於獨立原生視窗執行，支援預製快速生圖並在介面異動或提交異常時自動附帶快照/截圖，交由模型透過`flow_inspect`與`flow_act`自主選取並抓取2K原圖依目標副檔名（`.png`/`.jpg`/`.webp`）無損儲存。
- **獨立原生 3D/2D 桌面寵物（Upcoming `v1.29.0`，原始碼位於 [`native/pet/`](native/pet/)）**：三平台純原生獨立執行檔（macOS [`pet-macos/`](native/pet/pet-macos/) Swift+Metal、Windows [`pet-windows/`](native/pet/pet-windows/) C++20+D3D11、Linux [`pet-linux/`](native/pet/pet-linux/) C++20+X11/GLES3 與共用核心 [`pet-common/`](native/pet/pet-common/)），零第三方相依；內建 3 款 Google 四色 3D 寵物（**星拱靈 / 流光靈珠 / 莫比烏斯環**），支援側視角↔Gemini 雙視角切換、最多 10 顆順時針子代理伴星、無閃爍連續角速度插值、`>60 tok/s` 高速輸出與完整對話輪次結束識別、多視窗狀態編排（10 秒跨視窗播報 + 單視窗常駐完成/核准/錯誤氣泡 + 點擊喚起主視窗）、外接高更新率 3D ↔ 電池 2D 像素 0.72s 降維過渡與 `0 Draw/s` 閒置休眠，並配有獨立原生「**設定 → 桌面寵物**」頁面（真實 Metal 渲染外觀圖示 + 熱重載中途即時同步）。
- **Google 流光動效、主題色背景任務角標與原生體驗對齊（Upcoming `v1.29.0`）**：新增透明 Gemini 流光膠囊（0.3s 持續懸停觸發）、Google Flow 生圖狀態橫幅，以及頂列主題色 **Subagent** 與 **背景任務**雙角標（直接訂閱 `agentStateProvider` 即時偵測執行中背景任務且支援電池省電流光，並防止仍有活躍背景任務時提前顯示對話結束操作列）；同步最佳化右側懸浮面板樣式與在地化、100% 沿用 Antigravity 原生設定捲動條容器、強化 Google Flow 預製動作防純文字空轉自動補催。
- **獨立外掛設定面板、動態圖示、開機自啟、一鍵熱重載與自動更新**：新增**設定 → 外掛**獨立一級面板集中管理外掛更新、Gemini融合總開關、擴充能力與原版修復；支援固定或隨檢視動態切換的應用程式與系統匣圖示（macOS提供單色範本選單列圖示）、開機自動啟動、**一鍵熱重載**（保留Gemini工作階段極速重載外掛與本機原始碼並自癒規劃語言/樣式狀態）、三平台啟動自同步與安全驗證更新。[外掛更新說明](docs/zh-TW/UPDATES.md)。

## 📸 介面預覽

<table width="100%">
  <tr>
    <th width="50%">強化後的Antigravity主介面</th>
    <th width="50%">同視窗內嵌Gemini檢視</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/antigravity-demo.png?v=1.22.0" width="560" alt="精簡側邊欄、Swarm模式與推理深度滑桿"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/gemini-demo.png" width="560" alt="同視窗內嵌Gemini頁面"></td>
  </tr>
  <tr>
    <th width="50%">應用程式與系統匣圖示設定</th>
    <th width="50%">啟動檢視與開機自啟</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/preferences.png" width="560" alt="固定或動態應用程式圖示設定"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/startup.png" width="560" alt="啟動檢視與開機自啟設定"></td>
  </tr>
  <tr>
    <th width="50%">離線資料庫（3D/文件預覽）</th>
    <th width="50%">電腦操作(Computer use)</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/library.png?v=1.10.1" width="560" alt="資料庫互動式3D模型預覽"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/computer-use.png?v=1.11.0" width="560" alt="電腦操作存取範圍與診斷介面"></td>
  </tr>
</table>

## 🚀 安裝方式

### 🍎 macOS（Apple Silicon與Intel）

請先安裝最新版官方[Antigravity for macOS](https://antigravity.google/download)。執行時直接沿用Antigravity內建Electron Node執行階段，無需額外安裝Node.js。

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

- **後續啟動**：透過Spotlight(`Cmd+Space`)或`~/Applications/Antigravity (Customized).app`開啟**Antigravity (Customized)**，或在終端機執行`./macos/start.sh`。
- **啟動自動同步本機原始碼**：安裝時加上`./macos/install.sh --source-sync`，日後更新程式碼只需重新開啟`Antigravity (Customized).app`即可自動增量同步，無需重跑安裝指令碼。
- **停用外掛背景服務**：執行`./macos/disable.sh`（完整保留偏好設定與Gemini登入狀態）。
- 更多設定（自訂應用程式路徑`--app-path`、獨立`.app`/`.dmg`封裝、系統權限說明）請參閱[macOS指南](macos/README.zh-TW.md)。

### 🐧 Linux x86-64

請先安裝最新版官方Antigravity AppImage與Node.js 22+。

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

- **啟動自動同步**：執行`./linux/install.sh --source-sync`後，透過`~/.local/share/antigravity-plugin/linux/start.sh`啟動即可依內容變更自動同步執行階段；亦可直接從原始碼/解壓目錄執行`./linux/start.sh`進行首次自安裝並啟動。
- **停用外掛背景服務**：執行`./linux/disable.sh`。詳見[Linux指南](linux/README.zh-TW.md)。

### <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64

請先安裝最新版官方Antigravity Windows x64應用程式（直接沿用內建Electron Node，無需另裝Node.js）。

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

- **啟動自動同步**：安裝時加上`-SourceSync`（`.\windows\install.ps1 -SourceSync -Launch`），日後從開始選單開啟**Antigravity (customized)**即會在啟動前自動偵測並同步本機儲存庫更新；亦可直接執行`.\windows\start.ps1 -Launch`攜帶式自安裝啟動。
- **停用外掛背景服務**：執行`%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`。詳見[Windows指南](windows/README.zh-TW.md)。

## 📚 完整文件

- [macOS使用指南](macos/README.zh-TW.md) · [简体中文](macos/README.md) · [English](macos/README.en.md)
- [Linux使用指南](linux/README.zh-TW.md) · [简体中文](linux/README.md) · [English](linux/README.en.md)
- [Windows使用指南](windows/README.zh-TW.md) · [简体中文](windows/README.md) · [English](windows/README.en.md)
- [電腦操作(Computer use)指南](docs/zh-TW/COMPUTER_USE.md) · [简体中文](docs/COMPUTER_USE.md) · [English](docs/en/COMPUTER_USE.md)
- [外部瀏覽器(External browser)指南](docs/zh-TW/BROWSER_USE.md) · [简体中文](docs/BROWSER_USE.md) · [English](docs/en/BROWSER_USE.md)
- [設定與使用參考](docs/zh-TW/CONFIGURATION.md) · [简体中文](docs/CONFIGURATION.md) · [English](docs/en/CONFIGURATION.md)
- [原版已知問題追蹤與退場策略](docs/zh-TW/NATIVE_WORKAROUNDS.md) · [简体中文](docs/NATIVE_WORKAROUNDS.md) · [English](docs/en/NATIVE_WORKAROUNDS.md)
- [上下文視窗與Token預算](docs/zh-TW/CONTEXT_BUDGET.md) · [简体中文](docs/CONTEXT_BUDGET.md) · [English](docs/en/CONTEXT_BUDGET.md)
- [離線資料庫(Library)說明](docs/zh-TW/LIBRARY.md) · [简体中文](docs/LIBRARY.md) · [English](docs/en/LIBRARY.md)
- [外掛更新與復原機制](docs/zh-TW/UPDATES.md) · [简体中文](docs/UPDATES.md) · [English](docs/en/UPDATES.md)
- [隱私與資料邊界](docs/zh-TW/PRIVACY.md) · [简体中文](docs/PRIVACY.md) · [English](docs/en/PRIVACY.md)

## 🛠️ 開發與驗證

`common/`包含跨平台執行階段、多語系詞庫、同步核心與UI控制器；`macos/`、`linux/`、`windows/`包含各平台適配器、啟動引導程式與指令碼；`common/distribution.json`定義部署檔案清單。執行`node --test tests/*.test.cjs`即可執行自動化測試。詳見[貢獻指南](CONTRIBUTING.md)與[開發文件](docs/DEVELOPMENT.md)。

## 📜 開源授權與致謝

本專案最初衍生自[Riccardo Vecchi](https://github.com/Riccardo-Vecchi/antigravity-plugin)的開源專案，現已解除Fork關係並作為獨立儲存庫持續維護，面向macOS、Linux與Windows三平台提供深度強化。原始與新增整合程式碼採用[0BSD](LICENSE)授權條款；Google相關品牌資產不包含於開源授權範圍內，詳見[NOTICE](NOTICE.md)。

### 社群與上游致謝

本專案承襲原始上游開源儲存庫的架構基礎，並於新對話頁本機統計概覽、53週用量熱力圖、模型健康時間軸、即時吞吐速率(`tok/s`)浮卡以及Antigravity 2.0中文介面在地化涵蓋等方面參考了社群專案的功能設計與互動理念（本儲存庫內新增的所有UI、動效與統計程式碼均依Antigravity原生極簡風格與嚴格唯讀邊界獨立實作）：

- [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)：原始上游專案架構、跨平台基礎與核心整合能力
- [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)：本機用量看板、53週熱力圖、上下文/快取與吞吐監控理念及介面在地化參考
- [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style)：新對話頁本機用量概覽卡片與緊湊Token HUD互動設計參考
