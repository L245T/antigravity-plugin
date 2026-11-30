<p align="center">
  <img src="assets/logos/antigravity.svg?v=1.2.1" width="84" align="middle" alt="Antigravity logo">
  &nbsp;&nbsp;
  <img src="assets/logos/gemini.png" width="58" align="middle" alt="Gemini logo">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <strong>繁體中文</strong>
</p>

# 🧩 Antigravity Plugin for macOS

[![Version 1.24.0](https://img.shields.io/badge/version-1.24.0-blue)](CHANGELOG.md)
[![Checks](https://github.com/L245T/antigravity-plugin-macos/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/L245T/antigravity-plugin-macos/actions/workflows/checks.yml)
[![macOS verified](https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-blue)](macos/README.zh-TW.md)
[![Upstream Linux & Windows](https://img.shields.io/badge/Linux%20%26%20Windows-upstream%20repo-lightgrey)](https://github.com/Riccardo-Vecchi/antigravity-plugin)
[![Unofficial](https://img.shields.io/badge/Google-unofficial-lightgrey)](NOTICE.md)
[![License 0BSD](https://img.shields.io/badge/license-0BSD-blue)](LICENSE)

基於上游[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)深度強化打造的**macOS專屬移植與增強分支**，專為**macOS（Apple Silicon `arm64`與Intel `x64`）**上的Google Antigravity桌面應用程式設計。使用前需先安裝官方Antigravity macOS應用程式——此外掛**絕不修改**官方`Antigravity.app`套件、Apple程式碼簽章或對話資料庫。

> [!NOTE]
> - 本分支的所有客製化改動、介面調整與實機測試皆以**macOS**為主（共用UI程式碼雖位於`common/`，但未於Linux/Windows執行實機驗證）。**Linux與Windows使用者**請直接前往上游原專案：[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)。
> - 本專案為獨立開源專案，與Google無隸屬或背書關係。Antigravity與Gemini名稱及商標歸Google所有，詳見[NOTICE](NOTICE.md)。

## 🖥️ 平台說明

| 平台 | 建議儲存庫 | 狀態 |
| --- | --- | --- |
| 🍎 macOS（Apple Silicon `arm64`與Intel `x64`） | **本儲存庫**（[macOS使用指南](macos/README.zh-TW.md)） | **已實測通過**（macOS + Antigravity 2.36.0） |
| 🐧 Linux x86-64 | [上游原專案（Riccardo-Vecchi/antigravity-plugin）](https://github.com/Riccardo-Vecchi/antigravity-plugin) | 由上游專案維護（[Linux指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/linux/README.md)） |
| <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64 | [上游原專案（Riccardo-Vecchi/antigravity-plugin）](https://github.com/Riccardo-Vecchi/antigravity-plugin) | 由上游專案維護（[Windows指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/windows/README.md)） |

## 🔀 與原版（`Riccardo-Vecchi/antigravity-plugin`）的差異與主要改動

本分支的所有調整與驗證均以**macOS**為核心目標：

| 項目 | 上游原版（`antigravity-plugin`） | 本分支（`antigravity-plugin-macos`） |
| --- | --- | --- |
| **macOS平台支援** | 僅支援Linux與Windows | 完整macOS適配層（`macos/`）：使用者層級LaunchAgent背景常駐與登入自動啟動、Dock與選單列系統匣圖示同步、Chrome DevTools MCP瀏覽器自動偵測、通用架構`cua-driver`（`arm64`+`x64`）與Unix Socket 104位元組路徑相容 |
| **macOS電腦操作（Computer use）** | 不支援 | 整合官方macOS通用二進位檔，以`cua-driver mcp --direct`直連執行（無需`CuaDriver.app`）；修復Antigravity新版Redux（`mcpServerStatesApi`）偵測卡Pending問題；設定頁內建**輔助使用**與**螢幕錄製與系統音訊錄製**一鍵開啟系統設定按鈕 |
| **原生macOS介面與淺色模式修正** | 偏深色自訂卡片樣式 | 全部外掛設定區重構為Antigravity原生分組卡片並標註`(plugin)`標籤；修正淺色模式殘留深色區塊；統一輸入框與頂部工具列按鈕高度（`28px`）；重構**上下文視窗**彈出面板為克制原生風格 |
| **Gemini檢視切換體驗** | 首次點選需等待5–10秒冷啟動；頁內懸浮返回按鈕 | 新增**啟動時背景預載Gemini**（預設開啟），首次切換零等待；頂部列按鈕於**Gemini**與**Antigravity**間動態切換，自動隱藏頁內多餘返回按鈕 |
| **完整i18n與原生介面在地化** | 僅外掛控制項跟隨`<html lang>`，無語言選單且未翻譯原生介面 | 新增原生下拉語言選單（跟隨系統/简体中文/繁體中文/English），預設優先匹配系統語言；新增安全可逆的**Antigravity原生介面在地化**（涵蓋446+條設定、權限、快速鍵、側邊欄文案與對話區耗時/步驟/檔案變更/輸入提示）；支援**同步Agent規劃、狀態與對話標題語言** |
| **外掛自動更新** | 僅支援Linux/Windows拉取上游Release | 獨立重寫為`L245T/antigravity-plugin-macos`更新器，支援`darwin-universal`封裝與macOS `launchctl`安全熱更新與失敗自動復原 |
| **多語系文件** | 僅英文文件 | 完整補齊**English / 简体中文 / 繁體中文（台灣用語）**三語文件，設定頁內的指南連結隨目前語言自動切換 |

## ✨ 核心功能

- **同視窗內嵌Gemini + 背景預載**：點選頂部列按鈕（自動於**Gemini**與**Antigravity**間切換）或自訂快速鍵（預設`Ctrl+Alt+G`）即可瞬間切換檢視；預設背景靜音預載，外部連結由系統預設瀏覽器開啟。
- **外掛+原生介面雙層i18n（簡中/繁中/英文）**：於**設定 → 外觀 → 語言**透過下拉選單切換，預設跟隨系統語言；安全在地化外掛與Antigravity原生設定頁、權限選單、快速鍵、側邊欄、步驟摘要與檔案變更列（切回英文可無損還原），並可選開啟**同步Agent規劃、狀態與對話標題語言**（透過`~/.gemini/GEMINI.md`維護帶標記規則）。
- **選用電腦操作（Computer use，Cua Driver 0.68.0）**：支援**整個桌面**或**選定的應用程式**白名單授權，內建SHA-256驗證、7項連線診斷與macOS系統權限一鍵跳轉。[電腦操作指南](docs/zh-TW/COMPUTER_USE.md)。
- **免擴充功能外部瀏覽器（External browser）**：自動偵測`/Applications`與`~/Applications`中的Chrome、Brave、Edge、Vivaldi、Opera或Chromium，透過Google官方`chrome-devtools-mcp`直連並沿用現有登入狀態。[外部瀏覽器指南](docs/zh-TW/BROWSER_USE.md)。
- **模型、推理深度與多Agent控制**：獨立模型選擇器與分段推理深度滑桿（依模型記憶檔位）、模型收藏/隱藏/排序/快速鍵、🐝 **Swarm** / 🚀 **Boost** / **Teamwork**快速切換。
- **即時用量面板與原生風上下文視窗**：側邊欄獨立**查看用量**彈出面板，輸入框旁提供原生風格的**上下文視窗與Token預算**明細及一鍵插入`/compact`。[上下文視窗說明](docs/zh-TW/CONTEXT_BUDGET.md)。
- **離線資料庫、專案圖示與側邊欄模式**：內建**資料庫（Library）**支援圖片、PDF、Office、Markdown、音訊/影片、HTML與3D模型純本機離線預覽（[詳情](docs/zh-TW/LIBRARY.md)）；支援自訂專案圖示/Emoji/顏色；支援展開、精簡與游標停駐展開側邊欄。
- **動態Dock與選單列圖示、開機自啟與自動更新**：支援固定或隨檢視動態切換的macOS Dock與選單列圖示，支援LaunchAgent開機自動啟動與安全驗證更新。[外掛更新說明](docs/zh-TW/UPDATES.md)。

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
    <th width="50%">電腦操作（Computer use）</th>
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
git clone https://github.com/L245T/antigravity-plugin-macos.git
cd antigravity-plugin-macos
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

- **後續啟動**：透過Spotlight（`Cmd+Space`）或`~/Applications/Antigravity (Customized).app`開啟**Antigravity (Customized)**，或在終端機執行`./macos/start.sh`。
- **更新/熱重新載入本機改動**：執行`./macos/install.sh`，將自動重新啟動背景常駐程式並即時更新執行中的Antigravity介面。
- **停用外掛背景服務**：執行`./macos/disable.sh`（完整保留偏好設定與Gemini登入狀態）。
- 更多設定（自訂應用程式路徑`--app-path`、Dock圖示、系統權限說明）請參閱[macOS指南](macos/README.zh-TW.md)。

### 🐧 Linux與<img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows

請前往上游原專案**[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)**安裝：

- **Linux**：[上游Linux安裝指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/linux/README.md)
- **Windows**：[上游Windows安裝指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/windows/README.md)

## 📚 完整文件

- [macOS使用指南](macos/README.zh-TW.md) · [English](macos/README.md) · [简体中文](macos/README.zh-CN.md)
- [電腦操作（Computer use）指南](docs/zh-TW/COMPUTER_USE.md) · [English](docs/COMPUTER_USE.md) · [简体中文](docs/zh/COMPUTER_USE.md)
- [外部瀏覽器（External browser）指南](docs/zh-TW/BROWSER_USE.md) · [English](docs/BROWSER_USE.md) · [简体中文](docs/zh/BROWSER_USE.md)
- [設定與使用參考](docs/zh-TW/CONFIGURATION.md) · [English](docs/CONFIGURATION.md) · [简体中文](docs/zh/CONFIGURATION.md)
- [上下文視窗與Token預算](docs/zh-TW/CONTEXT_BUDGET.md) · [English](docs/CONTEXT_BUDGET.md) · [简体中文](docs/zh/CONTEXT_BUDGET.md)
- [離線資料庫（Library）說明](docs/zh-TW/LIBRARY.md) · [English](docs/LIBRARY.md) · [简体中文](docs/zh/LIBRARY.md)
- [外掛更新與復原機制](docs/zh-TW/UPDATES.md) · [English](docs/UPDATES.md) · [简体中文](docs/zh/UPDATES.md)
- [隱私與資料邊界](docs/zh-TW/PRIVACY.md) · [English](docs/PRIVACY.md) · [简体中文](docs/zh/PRIVACY.md)

## 🛠️ 開發與驗證

`common/`包含跨平台執行階段、多語系詞庫與UI控制器；`macos/`包含macOS平台適配器與指令碼；`common/distribution.json`定義部署檔案清單。執行`node --test tests/*.test.cjs`即可執行自動化測試。詳見[貢獻指南](https://github.com/L245T/antigravity-plugin-macos/blob/main/CONTRIBUTING.md)與[開發文件](docs/DEVELOPMENT.md)。

## 📜 開源授權與致謝

本專案衍生自[Riccardo Vecchi](https://github.com/Riccardo-Vecchi/antigravity-plugin)的開源整合程式碼，並於本儲存庫完成macOS移植與功能強化。原始整合程式碼採用[0BSD](LICENSE)授權條款；Google相關品牌資產不包含於開源授權範圍內，詳見[NOTICE](NOTICE.md)。
