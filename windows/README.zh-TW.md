<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong>
</p>

# <img src="../assets/logos/windows.svg" width="24" alt="Windows"> Windows安裝指南（實驗性）

這是Antigravity Plugin的Windows伴隨程式，介面程式碼與macOS、Linux完全共用。官方Google應用程式、`app.asar`資源封裝、安全Fuses、帳號資料與對話資料庫**絕不被修改**。

**目前狀態**：安裝、開始選單捷徑、應用程式啟動與移除流程已由Windows 11使用者於Antigravity 2.27.0 + Windows PowerShell 5.1環境實測通過（PR #1）；更廣泛的桌面操作與瀏覽器自動化仍待實機驗證，目前Windows支援標記為實驗性。

## 系統需求

- Windows 11 x64。
- 從[Google官網](https://antigravity.google/download)安裝的**最新版官方Antigravity Windows x64應用程式**。
- Windows內建的Windows PowerShell 5.1或更高版本。
- 一般互動式Windows使用者工作階段，無需系統管理員權限。

由於官方Windows 2.27.0執行檔曾出現`NotSigned`未簽章情形，安裝指令碼允許未簽章建置；若檔案具備數位簽章，則會驗證簽章有效且歸屬Google LLC。未簽章執行檔無法透過簽章驗證真實性，請務必僅從Google官方管道下載。安裝指令碼亦會檢查伴隨程式所需的執行階段能力；若未來官方版本停用相關能力，安裝器會直接回報不相容，而不會修改原執行檔或其安全設定。

社群實測基線為Antigravity 2.27.0，較新版本須通過安裝器執行階段檢查。

## 安裝與啟動

複製或下載本儲存庫後，於根目錄執行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

如需啟用啟動時從本機儲存庫自動增量同步（更新程式碼後從開始選單開啟**Antigravity (customized)**即會自動同步，無需重跑`install.ps1`）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

亦可直接於解壓縮目錄執行`.\windows\start.ps1 -Launch`進行攜帶式首次自安裝；檔案未變更時自動略過複製，且絕不降版覆蓋透過應用程式內外掛更新安裝的較新版本。

若官方應用程式安裝於非預設路徑：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

指令中的執行原則僅套用於該次行程，不會變更系統全域PowerShell執行原則。

安裝指令碼預設會同時於**開始選單**與**使用者桌面**建立`Antigravity (customized)`自訂捷徑（如需略過桌面捷徑，可附加`-NoDesktopShortcut`參數）。

安裝後請由開始選單或桌面開啟**Antigravity (customized)**。自Antigravity 2.33.0起，自訂啟動器會於隨機本機回環連接埠明確啟用渲染行程偵錯（同時相容2.40.0+的`http://127.0.0.1:<port>`與先前版本的`https://127.0.0.1:<port>`本機頁面協定）。若應用程式先前透過預設捷徑開啟，請先完全關閉再以自訂捷徑重新啟動一次。若Antigravity已在執行中，啟動器只會聚焦現有視窗而不強制重啟（原生圖示變更將於下次由自訂捷徑啟動後生效，已開啟頁面與草稿不會被捨棄）。

跨平台共用功能位置如下：

- **設定 → 外觀**：固定Antigravity/Gemini或動態圖示；介面語言選單（**跟隨系統/English/简体中文/繁體中文**），支援零閃爍可逆原生介面在地化（720+條文案、即時倒數計時、懸停提示及內建`/`與`@`選單）與選用**同步Agent規劃、狀態與對話標題語言**（相容Windows CRLF）。
- **設定 → 應用程式 → 啟動**：啟動檢視、記住上次檢視、**背景預載Gemini**（切換檢視雙向自動聚焦輸入框）、登入桌面自動啟動，以及選用**修正已知原生介面問題**開關（預設開啟）。
- **設定 → 應用程式 → 外掛更新**：自動/手動更新檢查與可逆啟停開關。
- **設定 → 快速鍵**：可自訂檢視切換快速鍵（預設`Ctrl+Alt+G`），支援重設與停用。
- **輸入框與模型選擇器**：精簡模型列與自動分組細線、蘋果物理彈簧拖曳吸附思考檔位選擇器（點選/拖曳後保持展開）及多Agent模式快速切換。
- **專案 ⋯ → 編輯**：自訂專案圖示、Emoji、顏色與搜尋。

多語系翻譯與英文回退規則請參閱[主README](../README.zh-TW.md)。

## 原生視窗與系統匣圖示

自訂啟動器會於啟動瞬間在隨機`127.0.0.1`連接埠短暫啟用應用程式既有的主行程Inspector，向現有Electron視窗與系統匣物件附著輕量控制器後立刻關閉Inspector（並設有安全計時器保護）。僅於控制器確認Inspector已關閉後，介面才會回報原生圖示功能可用。

控制器僅讀取列舉白名單式的本機圖示請求並呼叫Electron原生圖示API，完整保留原有系統匣與選單。內嵌Gemini網頁不會獲得任何原生橋接、憑證或檔案系統存取權限，並與UI強化所用的渲染行程偵錯通道維持隔離。

後續圖示變更由該主行程控制器直接處理，無需再次開啟Inspector；控制器會保留官方原始圖示以便還原，並自動同步至新視窗，同時透過本機心跳避免舊狀態檔被誤判為存活執行個體。

Windows可能會快取釘選於工作列的捷徑圖示，建議透過自訂捷徑啟動並於目標Windows桌面確認釘選行為。

## 開機自動啟動行為

目前使用者登錄檔Run項目`AntigravityLocalCustomizations`會在登入時啟動待機背景服務，本身不會自動開啟Antigravity視窗。

設定頁中的**登入桌面時啟動**核取方塊獨立管理目前使用者啟動資料夾中的`Antigravity Customizations.lnk`捷徑，負責透過自訂入口啟動應用程式以套用啟動檢視與圖示模式。其他非本外掛建立的啟動項目不會被移除或覆寫。

## 本機檔案路徑

```text
%LOCALAPPDATA%\antigravity-plugin\          伴隨程式程式碼與圖示
%APPDATA%\antigravity-plugin\app.json       應用程式偏好設定
%APPDATA%\antigravity-plugin\projects.json  專案外觀樣式
%APPDATA%\antigravity-plugin\session.json   僅記錄上次檢視
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

官方應用程式設定檔維持於`%APPDATA%\Antigravity`。內嵌Gemini網頁工作階段與原生應用程式登入狀態及外部瀏覽器設定檔完全隔離，視需要於頁面內登入即可，不會匯入任何憑證或瀏覽器Cookie。

## 更新與停用

更新原始碼後，於儲存庫目錄重新執行`windows\install.ps1`即可（執行前請先完成進行中的設定儲存）。指令碼會重新啟動背景服務，不會自動關閉原生應用程式。

停用外掛：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

此指令會還原原生圖示、移除外掛自管的開始選單與桌面捷徑、應用程式開機自啟捷徑與背景服務Run項目並停止服務；以一般方式重新開啟Antigravity即可清除注入UI。個人偏好與Google工作階段保留於磁碟，已開啟的Gemini檢視會保留至應用程式關閉，避免遺失未傳送草稿。

## 驗證狀態

| 檢查項目 | 結果 |
| --- | --- |
| 共用程式碼與適配器測試 | 於Linux CI完整執行，涵蓋Windows路徑/狀態行為、原生控制器驗證/還原及Node測試夾具下真實回環Inspector附著與關閉 |
| PowerShell語法檢查 | 由Linux CI自動執行語法檢查（不實際呼叫Windows API） |
| Linux回歸驗證 | 升級背景服務保留專案樣式、偏好與官方AppImage，早期實機驗證保留Gemini工作階段並通過相容性檢查 |
| Windows實驗室環境 | 已於獨立乾淨的Windows 11虛擬機完成桌面啟動確認（僅建立測試環境） |
| 完整Windows實機整合 | **尚未實機驗證**：PowerShell 5.1安裝執行、原生視窗/系統匣圖示、工作列釘選捷徑、登入自啟與完整登入工作流 |

本版修訂未執行Windows桌面實機回歸，自動化測試以Windows API夾具驗證，並不代表工作列、系統匣或開機自啟已於當前版本通過Windows實機驗證。儲存庫不包含任何Microsoft或Google帳號資料。

## 🖱️ 電腦操作(Computer use)

開啟**設定 → 電腦操作**即可按需安裝Cua Driver、選擇整個桌面或選定應用程式存取範圍、執行MCP檢查或中斷連線。完整設定、系統權限與限制請參閱[電腦操作指南](../docs/zh-TW/COMPUTER_USE.md)。

### 信心度與待驗證項目

電腦操作已具備Windows x64適配器、官方驅動/UI Automation助手解壓縮邏輯，以及共用MCP橋接、存取範圍控制、安裝精靈與設定介面，開關、移除與狀態指示均沿用共用前端實作。

僅憑原始碼審查無法確保在Windows一般應用程式、提升權限視窗、高DPI縮放、多螢幕及互動/鎖定/遠端工作階段下的實機穩定度。本版本尚未於Windows實機或虛擬機執行端對端驗證，因此Windows電腦操作目前仍標記為**實驗性**。
