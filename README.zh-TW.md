<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  為 Google Antigravity 桌面版補齊日常順手功能的外掛程式工具，不更動官方安裝包、數位簽章與本機資料庫。
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="CHANGELOG.zh-TW.md"><img src="https://img.shields.io/badge/version-2.1.0-2563eb?style=flat-square" alt="Version 2.1.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#安裝">安裝</a> ·
  <a href="#主要功能">主要功能</a> ·
  <a href="#桌面寵物">桌面寵物</a> ·
  <a href="#運作原理與邊界">運作原理</a> ·
  <a href="#專題文件">專題文件</a>
</p>

---

Antigravity 本身相當好用，但在日常重度使用時仍少了幾項順手功能：沒有多語系介面、長對話看不到上下文佔比與即時生成速度、拔掉電源後全視窗毛玻璃與動畫相當耗電、開多個視窗跑任務時也容易忘記哪個視窗正在等核准。

這個專案透過本機迴路除錯通道（`127.0.0.1`）在執行階段掛載這些擴充功能。官方的 `app.asar`、Electron 安全開關與對話資料庫一概不碰；設定頁內提供總開關，隨時都能停用並恢復原狀。

> 獨立開源專案，與 Google 無任何隸屬或背書關係（詳見 [NOTICE.md](NOTICE.md)）。使用前請先安裝官方 [Google Antigravity 桌面用戶端](https://antigravity.google/download)。

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="首頁本機用量概覽卡片與輸入列" /><br /><sub>首頁本機用量概覽與輸入列</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="設定 → 外掛程式總覽頁" /><br /><sub>獨立「設定 → 外掛程式」頁面</sub></td>
  </tr>
</table>

## 安裝

macOS 與 Windows 直接共用 Antigravity 內建的 Electron Node 執行環境，無需另外安裝 Node.js；Linux 則需本機具備 Node.js 22+。完整步驟與參數說明請見 [macOS](macos/README.zh-TW.md) · [Windows](windows/README.zh-TW.md) · [Linux](linux/README.zh-TW.md)。

<details>
<summary>展開檢視 macOS / Windows 11 / Linux 安裝與停用指令</summary>

<br />

### macOS（Apple Silicon & Intel）

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

安裝完成後請改由 `Antigravity (Customized).app` 啟動（直接開啟原版 `Antigravity.app` 不會啟用本機除錯連接埠，外掛程式也不會掛載）。若平常會跟著原始碼更新，安裝時加上 `--source-sync`，日後拉取新程式碼後重開或點選「熱重載」就會自動同步。停用請執行 `./macos/disable.sh`。詳見 [macos/README.zh-TW.md](macos/README.zh-TW.md)。

### Windows 11（x64 & ARM64）

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

安裝後請從開始功能表或桌面的 `Antigravity (customized)` 開啟；原始碼跟隨同步請加 `-SourceSync`。停用請執行 `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`。詳見 [windows/README.zh-TW.md](windows/README.zh-TW.md)。

### Linux（x86-64 & ARM64）

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

停用請執行 `./linux/disable.sh`。詳見 [linux/README.zh-TW.md](linux/README.zh-TW.md)。

</details>

## 桌面寵物

桌面寵物是完全獨立的原生處理程序（macOS 採用 Swift + Metal，Windows 採用 C++20 + D3D11，Linux 採用 C++20 + X11/EGL/GLES3），不佔用主視窗算繪執行緒。下方四組動態預覽直接由本機 Metal 引擎逐格錄製產生：

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="反重力拱實機 Metal 算繪" /><br />
      <strong>反重力拱（Prism）</strong><br />
      <sub>思考態 + Subagent 四芒星伴星</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="雙子星芒實機 Metal 算繪" /><br />
      <strong>雙子星芒（Gemini Spark）</strong><br />
      <sub>高速輸出（&gt;60 tok/s）順時針旋轉</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="流光靈珠實機 Metal 算繪" /><br />
      <strong>流光靈珠（Ferro）</strong><br />
      <sub>輸出態磁流波紋</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="莫比烏斯環實機 Metal 算繪" /><br />
      <strong>莫比烏斯環（Mobius）</strong><br />
      <sub>懸浮旋轉與脈動核心</sub>
    </td>
  </tr>
</table>

- **即時跟隨狀態，減少切換視窗**：待命時靜止於桌面角落並進入 `0 Draw/s` 休眠；思考、高速輸出、等待核准、完成或發生錯誤時會自動切換動畫與提示氣泡。出現核准、完成或錯誤的常駐氣泡時，**單擊桌寵**即可將對應視窗帶至前景並清除提醒；平時**雙擊**也能喚起目前活躍的工作階段。
- **子代理伴星**：執行 Subagent 時會有小四芒星從本體飛出繞行（最多 10 顆，具獨立傾角與速度），任務結束後落回本體並觸發回彈效果。
- **未接電源自動切換 2D**：接電時啟用 3D，切至電池供電自動降為 8fps 像素 2D，全螢幕觀看影片或簡報時也會自動避讓；外觀與供電模式皆可在 **設定 → 桌面寵物** 中手動指定。
- **初次引導**：預設啟用，若本機尚未安裝桌寵程式，啟動完成後會彈出一次安裝提示視窗，點擊即可下載對應架構的已簽章執行檔。

## 主要功能

### 8 語系介面與思考翻譯

- 在 **設定 → 外觀 → 語言** 支援跟隨系統，以及 `English`、`简体中文`、`繁體中文`、`日本語`、`한국어`、`Español`、`Français`、`Deutsch` 共 8 種語系。
- 介面翻譯於算繪層透過 `WeakMap` 記錄原文，切回英文或停用外掛程式時立即還原；偵測到官方內建 i18n 時會自動退讓，避免重複翻譯。
- 可選擇在 `~/.gemini/GEMINI.md` 插入帶標記的規則區塊，讓 Agent 的計畫與步驟摘要跟隨介面語言（關閉即移除，不會動到使用者原有規則）。
- 展開思考過程時可按段透過 Google Translate 自動翻譯，不消耗 Gemini 模型配額；主處理程序內建併發佇列、分段合併與 429/403 退避機制，避免長思考觸發速率限制，每個區塊都可點選「譯」檢視原文。

### 上下文、速度與本機用量

- **輸入列 HUD**：輸入框左側加入上下文佔用圓環（`70%` 黃、`90%` 紅，點擊檢視明細並可一鍵填入 `/compact`）與 3 秒瞬時 `tok/s` 速率表（支援 32MB+ 長對話降級解析，點擊可檢視整場工作階段的逐輪折線圖）。
- **窄視窗模型名稱縮寫**：無論舊命名或改名後的 `Gemini Neon`、`Gemini Helium`，視窗變窄時優先省略廠商前綴以保留完整型號與檔位，不再被截斷成 `Gem... High`。
- **模型選擇器與思考滑桿**：保留原版模型排序與重新整理按鈕位置，僅補上廠商圖示、分組細線及 **Orchestrator + Executor 雙分區**思考檔位滑桿。
- **本機用量看板**：新分頁提供精簡概覽卡片（視窗高度低於 550px 自動收合），點擊側邊欄 **檢視用量** 可進入 53 週完整看板，模型健康時間軸亦會自動跟進新上線的模型。詳見 [docs/zh-TW/CONTEXT_BUDGET.md](docs/zh-TW/CONTEXT_BUDGET.md)。

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="模型選擇器與思考檔位滑桿" /><br /><sub>模型選擇器與思考檔位</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="上下文視窗明細浮卡" /><br /><sub>上下文視窗明細</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="工作階段統計與即時速率折線圖" /><br /><sub>工作階段統計與即時速率</sub></td>
  </tr>
</table>

### 電池供電省電模式

筆電拔掉電源後，在 **設定 → 外掛程式 → 省電設定**（預設啟用）下會自動進行三項調整：

1. 將全站重度 `backdrop-filter` 毛玻璃替換為原生實體卡片底色，減輕 GPU 合成負擔；
2. 停用 60fps 掃光與持續脈衝動畫，並將側邊欄與步驟清單的 2×2 點陣與「正在工作」文字改為 **2.2Hz 純 CSS 步進跑馬燈與步進省略號**，省電的同時不致誤以為畫面卡死；
3. 共用 30fps 與失焦暫停的飄雪畫布節流，並拉長桌寵閒置輪詢與多項背景檢查的週期。

### Gemini 融合（實驗性）

- 在 **設定 → 外掛程式 → Gemini 融合**（已標註為實驗性功能，隨 Gemini 網頁改版可能需跟進適配）啟用後，左側欄會同步你的 Gemini 對話紀錄，支援本機加密快取秒顯、拖曳調整高度、無限捲動與右鍵置頂、重新命名、刪除；具備權限的帳號會自動顯示 **Gemini Agent** 入口。
- 融合雙欄與右上角全螢幕 Gemini 共用同一個背景預熱視窗與獨立登入狀態，切換幾乎無須等待，並自動跟隨 Antigravity 切換淺色/深色主題。

### Google Flow全模態創作（圖片 / 影片 / Lyria 4音樂）

- 於 **設定 → Google Flow** 提供圖片、影片與音樂三模態獨立開關，自動註冊本機`antigravity-plugin-google-flow` MCP與Skill。共用網頁端登入狀態，支援2K原圖/參考圖編輯、首尾幀/圖生影片與`www.flowmusic.app`（Lyria 4）原生生音樂，內建點數核准確認、雙獨立隱藏靜音槽位防並行衝突與持久化資產版本帳本。

### 環境設定、電腦操作、外部瀏覽器、資料庫與原版修復

- **環境設定**：於 **設定 → 環境設定** 一站式偵測並安裝外掛程式相依套件，清楚區分外部瀏覽器「Playwright擴充功能」與「遠端除錯」互斥模式。詳見 [docs/zh-TW/ENVIRONMENT_SETUP.md](docs/zh-TW/ENVIRONMENT_SETUP.md)。

- **電腦操作（Computer Use）**：在 **設定 → 電腦操作** 一鍵下載經 SHA-256 校驗的 Cua Driver `0.85.0`，可選擇「整個桌面」或「選定應用程式白名單」。詳見 [docs/zh-TW/COMPUTER_USE.md](docs/zh-TW/COMPUTER_USE.md)。
- **外部瀏覽器**：支援 Playwright 擴充功能（依任務建立彩色分頁群組）與遠端除錯（CDP）兩種模式，直接沿用日常已登入的瀏覽器。詳見 [docs/zh-TW/BROWSER_USE.md](docs/zh-TW/BROWSER_USE.md)。
- **離線資料庫（Library）**：在側邊欄集中檢視對話產出與上傳的檔案，支援圖片、PDF、Office、Markdown、影音及常見 3D 模型的本機離線預覽。詳見 [docs/zh-TW/LIBRARY.md](docs/zh-TW/LIBRARY.md)。
- **原版已知問題暫時修復**：在 **設定 → 外掛程式 → 原版相容與修復** 提供可逆開關，修補 macOS 預覽頂列拖曳遮擋、右鍵選單無法本地化、游標懸停誤觸「隱藏飄雪」、背景工作尚未結束即提前出現操作列等問題，並遵循官方修復後觀察 3 個版本、第 4 版移除的退場規則。詳見 [docs/zh-TW/NATIVE_WORKAROUNDS.md](docs/zh-TW/NATIVE_WORKAROUNDS.md)。

## 運作原理與邊界

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.zh-TW.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.zh-TW.svg" />
    <img src="docs/images/architecture-v2-light.zh-TW.svg" alt="雙處理程序架構與信任邊界" width="100%" />
  </picture>
</p>

- **不更動官方套件**：官方執行檔、`app.asar`、Electron Fuses、數位簽章與對話資料庫一律維持唯讀原狀。
- **不代理網路流量**：所有登入、對話與配額請求仍由 Antigravity 直連 Google，外掛程式不設代理也不中轉流量。
- **僅限本機迴路**：背景常駐程式透過 `ELECTRON_RUN_AS_NODE=1` 執行，僅連線 `127.0.0.1` 除錯連接埠，且只對通過校驗的主視窗掛載介面；內嵌 Gemini WebView 與預覽 iframe 均維持沙箱隔離。
- **隨時可退場**：設定頁內建「啟用外掛程式」總開關，各平台亦提供 `disable` 指令碼可徹底清理背景服務並還原原生圖示。隱私細節請見 [docs/zh-TW/PRIVACY.md](docs/zh-TW/PRIVACY.md)。

## 平台與簽章狀態

| 平台 | 指南 | 狀態 |
| --- | --- | --- |
| macOS（Apple Silicon / Intel） | [macos/README.zh-TW.md](macos/README.zh-TW.md) | 主力開發與實機完整驗證；通用桌寵與 `.app` 啟動器皆已完成 Apple Developer ID 簽章與公證 |
| Windows 11（x64 / ARM64） | [windows/README.zh-TW.md](windows/README.zh-TW.md) | 全部 `.ps1` 指令碼、雙架構啟動器與原生桌寵皆已完成 Certum 開源程式碼簽章；桌面進階功能持續收集實機回饋 |
| Linux（x86-64 / ARM64） | [linux/README.zh-TW.md](linux/README.zh-TW.md) | 共用功能與雙架構原生桌寵已就緒，通過自動化測試與 CI |

> 目前正式版本為`v2.1.0`。本機執行完整單元測試：`node --test tests/*.test.cjs`。

## 專題文件

- 平台安裝：[macOS](macos/README.zh-TW.md) · [Windows](windows/README.zh-TW.md) · [Linux](linux/README.zh-TW.md)
- 設定與功能：[設定參考](docs/zh-TW/CONFIGURATION.md) · [環境設定](docs/zh-TW/ENVIRONMENT_SETUP.md) · [上下文與Token預算](docs/zh-TW/CONTEXT_BUDGET.md) · [離線資料庫](docs/zh-TW/LIBRARY.md)
- 自動化擴充：[電腦操作 (Computer Use)](docs/zh-TW/COMPUTER_USE.md) · [外部瀏覽器](docs/zh-TW/BROWSER_USE.md)
- 相容與安全：[原版問題追蹤與退場](docs/zh-TW/NATIVE_WORKAROUNDS.md) · [宿主相容性](docs/HOST_COMPATIBILITY.md) · [隱私與資料邊界](docs/zh-TW/PRIVACY.md) · [外掛程式更新機制](docs/zh-TW/UPDATES.md)
- 參與開發：[開發文件](docs/DEVELOPMENT.md) · [貢獻指南](CONTRIBUTING.md)

## 致謝與授權條款

- 感謝 [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)，本專案最初以此儲存庫的跨平台零侵入方案起步，後續獨立演進並重構至 2.0。
- 感謝 [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) 與 [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) 在本機用量看板、上下文 HUD 與中文適配方面提供的靈感。
- 感謝 Playwright、Cua Driver 以及各平台圖形生態的開源維護者。

本儲存庫程式碼採用 [0BSD](LICENSE) 授權條款開源。Google、Antigravity 與 Gemini 的商標及官方軟體歸 Google 所有，詳見 [NOTICE.md](NOTICE.md)。
