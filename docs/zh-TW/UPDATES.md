<p align="center">
  <a href="../UPDATES.md">English</a> · <a href="../zh/UPDATES.md">简体中文</a> · <strong>繁體中文</strong>
</p>

# 🔄 外掛程式更新（Plugin updates）

使用對應平台（macOS、Linux 或 Windows）的安裝腳本安裝一次後，即可在**設定 → 應用 → 外掛程式更新（Settings → Application → Plugin updates）**中管理外掛程式版本。

- **自動安裝外掛程式更新**：受管穩定版預設開啟。背景助手每 24 小時檢查一次更新（首次安裝後會在啟動不久檢查一次），上次檢查時間跨重新啟動保留，且僅在背景助手執行時執行。
- **檢查外掛程式更新**：隨時立即連接 GitHub 查詢最新版本，不受 24 小時週期限制，即使關閉自動更新也可手動觸發。若遇到網路異常、暫無正式 Release 或 GitHub API 限流，頁面會清晰提示。
- **安裝更新**：可手動觸發安裝檢測到的新版本。自動安裝會等待外掛程式設定頁/編輯器關閉且電腦操作配置空閒後再執行。
- 頁面展示目前已安裝版本、最新穩定版本、上次檢查時間及進度/錯誤詳情，並自動跳過預發佈版與降級版本。

## 🔒 安全驗證與回滾恢復

更新器獨立於 Antigravity 原生更新機制，從 **L245T/antigravity-plugin-macos** 的 GitHub Releases 拉取發行包。在替換任何已安裝檔案之前，會嚴格驗證壓縮包大小、SHA-256 摘要、解壓後逐檔案哈希、目標平台、版本號以及與 `common/distribution.json` 一致的部署清單，拒絕相對路徑穿越、重復路徑和符號連結目標。信任邊界為 GitHub HTTPS 與倉庫所有權（SHA-256 用於確保完整性，不等同於獨立發佈者程式碼簽名）。

更新過程僅替換外掛程式自身執行時目錄內的檔案，不會改動官方 Antigravity 應用、對話/設定檔或外掛程式偏好設定。重新啟動背景助手期間，原生頁面與內嵌 Gemini 頁面保持掛載。更新成功後自動清理臨時事務目錄；若新版背景助手啟動失敗，獨立更新器會自動回滾到上一版本並重新拉起（若回滾也因系統異常中斷，重新執行對應平台安裝腳本即可恢復）。

安裝回執用於檢測安裝後是否手動修改過程式碼。本地開發/魔改版本和 `-dev`/預發佈構建依然支援**檢查外掛程式更新**，但會自動暫停自動覆蓋，防止你未發佈的自訂改動丟失。重新執行安裝腳本會重新整理安裝回執。外掛程式更新永遠不會修改你的本地 Git 原始碼倉庫。

## 🖥️ 平台實現

- **macOS**：使用獨立脫離的子處理程序更新器配合 `launchctl bootout` / `bootstrap` 重新啟動 `com.antigravity-plugin.helper` LaunchAgent，全程無需管理員權限；發行包採用通用架構 `darwin-universal`（同時支援 Apple Silicon `arm64` 與 Intel `x64`）。
- **Linux**：使用獨立的使用者級 systemd 更新任務，避免重新啟動助手時中斷自身安裝。
- **Windows**：使用獨立脫離的背景處理程序與目前使用者啟動器，無需管理員權限或特權服務。

更新配置與狀態保存在外掛程式配置目錄的 `updates/` 下。發行包不包含任何個人配置、對話、憑據或 Cua Driver。正式發佈版本號必須單調遞增且不可覆蓋復用。

## 🛠️ 維護者構建

`scripts/build-update.cjs` 根據 `common/distribution.json` 生成 `linux-x64`、`win32-x64` 與 `darwin-universal` 三端更新包以及 `plugin-update.json` 清單。GitHub Actions 發佈工作流（`.github/workflows/release.yml`）會在推送 `vX.Y.Z` 標籤時驗證版本號一致、執行回歸測試、打包三端產物並自動上傳到 Release。終端使用者升級時無需安裝 Git 或構建工具。
