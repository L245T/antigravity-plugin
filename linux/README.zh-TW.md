<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <strong>繁體中文</strong>
</p>

# 🐧 Linux安裝與桌面整合指南

快速上手請參閱[主README](../README.zh-TW.md)，共用設定與工作階段說明請參閱[設定參考](../docs/zh-TW/CONFIGURATION.md)。

## 已測試Linux環境

- 官方Antigravity Linux x86-64 AppImage（具體測試版本請參閱[主README](../README.zh-TW.md)平台說明表）。
- Zorin OS（**GNOME Shell 46**、Wayland、Zorin工作列與Zorin AppIndicator）。
- Node.js **22+**（須內建`fetch`與`WebSocket`）。
- Python 3（含PyGObject/Gio）、使用者層級systemd工作階段、`update-desktop-database`與`gtk-update-icon-cache`。

外掛透過本機回環偵錯連接埠附著渲染層。自Antigravity 2.33.0起，外掛會在偵測到的應用程式啟動器及其託管的登入啟動項目中明確啟用本機偵錯參數。其他版本、封裝格式、桌面環境或後續Google介面異動可能需要相應調整。系統匣圖示自訂會在執行階段依環境自動偵測且為選用功能，不保證適用於所有Linux系統匣實作。

## 在Linux上安裝

請先安裝最新版官方Antigravity AppImage。

Linux自動偵測會優先讀取XDG使用者與系統應用程式目錄中有效的Antigravity `.desktop`項目，接受具備AppImage標頭的可執行檔（相容含引號路徑與啟動引數）。對系統層級啟動器僅建立使用者層級覆寫項目，不會修改系統檔案。

若未找到相符啟動器，偵測邏輯會繼續掃描常見AppImage位置（`~/.local/opt`、`~/.local/bin`、`~/Applications`、`~/AppImages`及系統下載資料夾）。僅於存在單一映像檔時自動建立使用者啟動器；若有多個不同映像檔則不會猜測版本。

如需手動指定安裝路徑，請執行`systemctl --user edit antigravity-plugin.service`並加入：

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

啟動器須直接指向該AppImage（保留引號路徑與既有引數）。若尚未設定偵錯連接埠，外掛會自動附加`--remote-debugging-address=127.0.0.1 --remote-debugging-port=0`；停用時若指令仍符合外掛託管值則自動還原。儲存後執行`systemctl --user restart antigravity-plugin.service`重新啟動背景服務。若明確指定的路徑無效將直接回報錯誤，不會逕自切換為其他應用程式；即使桌面偵測失敗，其餘共用控制項仍可正常運作。

官方Antigravity AppImage更新後自動重啟時，可能會略過啟動器的本機偵錯旗標。看到外掛桌面通知後，請先儲存目前工作，從Antigravity選單選擇**結束(Quit)**，再從應用程式選單重新開啟，外掛即會自動重新連線。

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

如需於每次啟動時從本機儲存庫自動增量同步（拉取更新後無需重複執行`install.sh`），安裝時加上`--source-sync`並透過`linux/start.sh`啟動：

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

直接從複製或解壓縮的儲存庫執行`./linux/start.sh`亦會於首次啟動時自動安裝，檔案未異動時略過複製（且內建防降版保護，絕不覆蓋應用程式內已更新的較新版本）。

安裝指令碼會使用目前的`node`執行檔並建立使用者層級systemd服務，無需root權限或額外npm相依套件，請確保所選Node.js執行階段持續可用。

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

安裝完成後請透過偵測到的應用程式啟動器開啟Antigravity。若先前已在未啟用偵錯的狀態下執行，請先完全關閉再重新開啟一次。應用程式關閉期間背景服務會自動等待，並於新視窗開啟時重新套用UI強化。

跨平台共用控制項位置與macOS、Windows一致：

- **設定 → 外觀**：固定Antigravity/Gemini或動態圖示；語言選單（**跟隨系統/English/简体中文/繁體中文**），支援零閃爍可逆原生介面在地化（720+條文案、即時倒數計時、懸停提示與內建`/`與`@`選單）及選用**同步Agent規劃、狀態與對話標題語言**。
- **設定 → 應用程式 → 啟動**：啟動檢視、記住上次檢視、**背景預載Gemini**（切換檢視時雙向自動聚焦輸入框）、登入桌面自動啟動，以及選用**修正已知原生介面問題**開關（預設開啟）。
- **設定 → 應用程式 → 外掛更新**：自動/手動更新檢查與可逆啟停開關。
- **設定 → 快速鍵**：可自訂檢視切換快速鍵（預設`Ctrl+Alt+G`），支援重設與停用。
- **輸入框與模型選擇器**：精簡模型列與自動分組細線、蘋果物理彈簧拖曳吸附思考檔位選擇器（點選/拖曳後保持展開）及多Agent模式快速切換。
- **專案 ⋯ → 編輯**：自訂專案圖示、Emoji、顏色與搜尋。

## Linux動態圖示運作方式

啟動器保留既有應用程式身分並使用穩定的圖示檔案路徑，視需要同步相容路徑與使用者hicolor佈景主題中的現有Antigravity圖示；原始圖檔會完整備份以供還原，Gemini來源素材與可變顯示檔案分開存放。

GNOME在圖示檔案更新後仍可能保留舊快取。背景服務會短暫切換至繼承目前主題的空白內部主題再恢復原設定，以無感重新整理圖示快取（無需重啟Shell），同時記錄還原資訊以因應中斷或使用者同步變更主題的情況。

系統匣支援沿用Zorin/GNOME AppIndicator的`custom-icons`設定對應Antigravity指示器ID，保留其他應用程式指示器並備份原始覆寫項，不取代原生系統匣行程或選單。

## Linux本機檔案與資料路徑

```text
~/.local/share/antigravity-plugin/       已安裝程式碼與圖示資源
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  僅記錄上次檢視
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  僅啟用開機自啟時存在
~/.config/Antigravity/Partitions/agpa-gemini/         Chromium託管的Gemini獨立工作階段
```

專案檔案、對話資料庫與官方AppImage皆不被修改。圖示選擇僅更新本機啟動器與圖示資源；開機自啟僅維護本外掛標記的啟動項目。

個人偏好與原始圖示備份存放於本機且排除於儲存庫之外。如需精準還原原始圖示，請勿刪除`icon-originals/`備份資料夾。

## 在Linux上更新、停用與還原

更新原始碼後執行：

```bash
./linux/install.sh
```

安裝指令碼在重新啟動背景服務時會盡量保留已開啟的Antigravity/Gemini頁面。若官方應用程式更新變更了DOM、preload介面、偵錯連接埠或封裝方式，外掛可能需要對應更新。

如需停用整合並還原原始桌面與系統匣圖示：

```bash
./linux/disable.sh
```

此指令會停用背景服務並移除本外掛的桌面自啟項目；程式碼、偏好設定、圖示備份與Google持久網頁工作階段仍保留於磁碟以供後續啟用。停用會移除內嵌檢視，操作前請先儲存或傳送未送出的Gemini草稿。

## 🖱️ 電腦操作(Computer use)

開啟**設定 → 電腦操作**即可按需安裝Cua Driver、選擇整個桌面或選定應用程式存取範圍、執行MCP檢查或中斷連線。完整設定流程、系統權限與限制請參閱[電腦操作指南](../docs/zh-TW/COMPUTER_USE.md)。
