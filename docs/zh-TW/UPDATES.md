<p align="center">
  <a href="../UPDATES.md">简体中文</a> · <a href="../en/UPDATES.md">English</a> · <strong>繁體中文</strong> · <a href="../ja/UPDATES.md">日本語</a> · <a href="../ko/UPDATES.md">한국어</a> · <a href="../es/UPDATES.md">Español</a> · <a href="../fr/UPDATES.md">Français</a> · <a href="../de/UPDATES.md">Deutsch</a>
</p>

# 外掛程式更新機制

使用對應平台（macOS、Linux 或 Windows）的安裝指令碼安裝一次後，即可於 **設定 → 外掛程式 → 外掛程式更新（Settings → Plugin → Plugin updates）** 管理外掛程式版本。

- **自動安裝外掛程式更新**：受管穩定版預設啟用。背景助手每 24 小時檢查一次更新（初次安裝後會於啟動後不久檢查一次），上次檢查時間跨重啟保留，且僅在背景助手執行期間運作。
- **熱重載**：保留已開啟的 Gemini 工作階段並重新注入最新算繪層模組，原始碼安裝模式會先自動同步本機異動；Windows 下採用優雅停機與命名管線退避重試，避免視窗卡頓。
- **檢查外掛程式更新（多語系更新說明）**：隨時立即連線GitHub查詢最新版本，不受24小時週期限制，即使關閉自動更新亦可手動觸發。檢查到新版本後自動依目前生效介面語言顯示對應更新說明（简体中文/English/繁體中文直顯，其餘語系回退英文並支援一鍵對照翻譯）。若遇網路異常、尚無正式Release或GitHub API速率限制，頁面會明確提示。
- **安裝更新（含主行程異動強制重啟與跨版本指引）**：當新版本清單宣告`requiresFullRestart: true`、Release正文包含`<!-- agpa:requires-restart -->`標記，或偵測到主行程啟動器/控制器檔案雜湊異動時，安裝前明確告知需要完全重啟，安裝完成後提供一鍵結束並自客製入口重新開啟引導。同時攔截原版Antigravity「重新啟動以更新」入口並於更新前提供重開指引；若官方用戶端更新後自動重啟遺漏本機除錯參數，三端均會彈出系統桌面通知，提醒重新由客製入口開啟。自動安裝會等待外掛程式設定頁/編輯器關閉且電腦操作設定閒置後再執行。
- 頁面顯示目前安裝版本、最新穩定版本、上次檢查時間及進度／錯誤詳情，並自動略過預發布版與降級版本。

## 安全校驗與回滾復原

更新器獨立於 Antigravity 原生更新機制，從 **L245T/antigravity-plugin** 的 GitHub Releases 下載發行封裝。在替換任何已安裝檔案前，會嚴格校驗壓縮檔大小、SHA-256 摘要、解壓縮後逐檔雜湊、目標平台、版本號以及與 `common/distribution.json` 一致的部署清單，拒絕相對路徑穿越、重複路徑與符號連結目標。信任邊界為 GitHub HTTPS 與儲存庫所有權（SHA-256 旨在確保完整性，不等同於獨立發布者程式碼簽章）。

更新流程僅替換外掛程式自身執行環境目錄內的檔案，不會更動官方 Antigravity 應用程式、對話／設定檔或外掛程式偏好設定。重新啟動背景助手期間，原生頁面與內嵌 Gemini 頁面維持掛載。更新成功後會自動清理暫存交易目錄；若新版背景助手啟動失敗，獨立更新器會自動回滾至上一版本並重新喚起（若回滾亦因系統異常中斷，重新執行對應平台安裝指令碼即可復原）。

安裝回執用於偵測安裝後是否曾手動修改程式碼。本機開發／自改版本與 `-dev`／預發布建置依然支援 **檢查外掛程式更新**，但會自動暫停自動覆寫，避免未發布的自訂修改遺失。重新執行安裝指令碼會刷新安裝回執。外掛程式更新絕不會修改你的本機 Git 原始碼儲存庫。

## 平台實作

- **macOS**：透過獨立脫離的子處理程序更新器配合 `launchctl bootout`／`bootstrap` 重新啟動 `com.antigravity-plugin.helper` LaunchAgent，全程不需系統管理員權限；發行封裝採用通用架構 `darwin-universal`（同時支援 Apple Silicon `arm64` 與 Intel `x64`）。
- **Linux**：透過獨立的使用者層級 `systemd` 更新工作，避免重啟助手時中斷自身安裝。
- **Windows**：透過獨立脫離的背景處理程序與目前使用者啟動器運作，不需系統管理員權限或特權服務。

更新設定與狀態保存於外掛程式設定目錄下的 `updates/`。發行封裝不含任何個人設定、對話、憑證或 Cua Driver。正式發布版本號必須單調遞增且不可覆蓋重複使用。

## 維護者建置

`scripts/build-update.cjs`依`common/distribution.json`產出`linux-x64`、`win32-x64`與`darwin-universal`三端更新封裝以及`plugin-update.json`清單（涉及主行程啟動器/控制器更新時傳入`--requires-restart`寫入`requiresFullRestart: true`）；原生桌面寵物則透過`scripts/build-pet-all-local.sh`輸出全6架構封裝（`darwin-universal`、`win32-x64`、`win32-arm64`、`linux-x64`、`linux-arm64`）與`SHA256SUMS.txt`（macOS經Apple Developer ID簽章與公證，Windows指令碼、啟動器與桌寵執行檔經Certum開源程式碼簽章）。GitHub Actions（`.github/workflows/checks.yml`）於提交與PR階段持續執行版本一致性、單元與回歸測試，正式簽章與公證產物於本機完成打包後統一發布至GitHub Release。終端使用者升級時無需安裝Git或建置工具。
