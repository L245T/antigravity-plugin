<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Linux 安裝與使用指南（x86-64 & ARM64）

快速上手請見 [主 README](../README.zh-TW.md)，完整設定項目請見 [設定參考](../docs/zh-TW/CONFIGURATION.md)。

## 已測試環境與相依套件

- 官方 Antigravity Linux `x86-64` / `ARM64` AppImage。
- 實測桌面基準：Zorin OS（GNOME Shell 46、Wayland、Zorin 工作列與 AppIndicator）。
- Node.js **22+**（需內建 `fetch` 與 `WebSocket`）。
- Python 3（含 PyGObject/Gio）、使用者層級 `systemd` 工作階段、`update-desktop-database`、`gtk-update-icon-cache`；原生桌面寵物基於 X11 + EGL/GLES3 + Cairo/Pango。

外掛程式透過本機迴路除錯連接埠附著算繪層，並在偵測到的應用程式啟動器與自管開機項目中明確啟用本機除錯參數。系統匣圖示依桌面環境自動偵測，不保證涵蓋所有 Linux 系統匣實作。

## 安裝

請先安裝最新版官方 Antigravity AppImage。自動探索會優先檢查 XDG 使用者與系統目錄中的 `.desktop` 啟動器（對系統層級啟動器僅建立使用者層級覆寫，不更動系統目錄）；若未找到，則繼續掃描 `~/.local/opt`、`~/.local/bin`、`~/Applications`、`~/AppImages` 與下載目錄（僅於找到唯一映像檔時自動建立啟動器，遇到多個不同版本不會猜測）。

如需明確指定路徑，請執行 `systemctl --user edit antigravity-plugin.service` 加入：

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

儲存後執行 `systemctl --user restart antigravity-plugin.service`。若啟動器尚未附帶除錯參數，外掛程式會自動補上 `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0`，停用時會自動還原。

> 注意：官方 AppImage 自動更新後重新啟動時，可能會漏掉本機除錯參數。收到外掛程式桌面提示後，請先儲存工作，從選單點選 **結束（Quit）**，再從應用程式選單重新開啟即可重新連線。

複製儲存庫並安裝：

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

若希望每次啟動自動同步本機儲存庫變更：

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

直接於儲存庫執行 `./linux/start.sh` 也會在首次啟動時自動安裝，檔案無異動自動略過，且不會降級應用程式內已更新的較新版本。安裝流程不需 `root` 或額外 npm 套件，檢視背景服務狀態：

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

安裝完成後請從應用程式啟動器開啟 Antigravity（若先前未帶除錯參數執行，請先徹底結束再重開一次）。

## 主要入口

- **設定 → 外觀**：應用程式與系統匣圖示模式；8 語系介面語言（跟隨系統及 8 種語系）、Agent 規劃語言同步與展開思考時抗限流分段翻譯；首頁本機用量卡與原生上下文指示器接管。
- **設定 → 外掛程式**：外掛程式更新、熱重載與總開關；Gemini 融合（實驗性）與背景預熱；介面增強；**省電設定**（未接電源毛玻璃降級、2.2Hz 步進點陣與省略號、輪詢降頻）；原版相容與修復開關。
- **設定 → 桌面寵物**：獨立 C++20 + X11/EGL/GLES3 + Cairo/Pango 原生多語右鍵選單桌寵，支援全螢幕避讓、四寵與供電模式下拉切換及未接電源 8fps 像素 2D 降維。
- **設定 → 電腦操作**：按需安裝官方 Linux `x86-64`/`ARM64` Cua Driver `0.85.0`，詳見 [docs/zh-TW/COMPUTER_USE.md](../docs/zh-TW/COMPUTER_USE.md)。
- **設定 → 快速鍵**：自訂檢視切換快速鍵（預設 `Ctrl+Alt+G`）。

## 動態圖示運作方式

外掛程式保留原版應用程式身分與穩定圖示路徑，並備份原始圖示以便還原。針對 GNOME 圖示快取問題，背景助手會短暫切換至繼承目前主題的空白臨時主題再切回，藉此無感重新整理圖示快取（不重啟 Shell）。系統匣圖示透過 Zorin/GNOME AppIndicator 的 `custom-icons` 比對 Antigravity 指示器 ID，保留其他應用程式指示器。

## 本機檔案路徑

```text
~/.local/share/antigravity-plugin/       外掛程式執行環境與圖示資源
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  上次檢視紀錄
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  僅啟用開機自啟時存在
~/.config/Antigravity/Partitions/agpa-gemini/   獨立的 Gemini 網頁工作階段
```

官方 AppImage、專案檔案與對話資料庫皆不會被修改。請勿手動刪除 `icon-originals/`，以便隨時精確還原原圖示。

## 更新與停用

拉取新程式碼後重跑 `./linux/install.sh` 即可。停用並還原圖示：

```bash
./linux/disable.sh
```

停用會停止背景服務並移除自動啟動項目，保留偏好設定、圖示備份與 Gemini 登入狀態；操作前請先儲存尚未送出的 Gemini 草稿。
