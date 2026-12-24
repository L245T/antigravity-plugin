<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <a href="../en/CONTEXT_BUDGET.md">English</a> · <strong>繁體中文</strong> · <a href="../ja/CONTEXT_BUDGET.md">日本語</a> · <a href="../ko/CONTEXT_BUDGET.md">한국어</a> · <a href="../es/CONTEXT_BUDGET.md">Español</a> · <a href="../fr/CONTEXT_BUDGET.md">Français</a> · <a href="../de/CONTEXT_BUDGET.md">Deutsch</a>
</p>

# 上下文視窗與 Token 預算

輸入框左下角狀態區提供兩項即時指標：上下文佔用圓環（`<70%` 灰、`70%–89%` 黃、`≥90%` 紅）以及一旁的 `tok/s` 瞬時速率表。新建空白對話時自動隱藏，取得資料後才會顯示。

- **游標懸停圓環**：快速檢視目前佔比與已使用 Token 數。
- **點擊圓環**：展開明細浮卡，檢視系統指令／工具、對話佔用、剩餘空間、快取命中率、壓縮輪次 `#N` 跳轉標籤，以及一鍵將 `/compact` 填入輸入框草稿（不會自動送出）。
- **點擊速率表**：依末尾活躍輪次每 3 秒計算即時生成速度（自動排除捲動歷史紀錄與計時器抖動），展開整場工作階段可橫向捲動的逐輪吞吐折線圖、真實後端路由模型 ID（如 `gemini-4-neon-r`）與時間戳記。
- **每則回覆輪次編號**：於助理回覆底列時間戳記旁顯示目前精確輪次（如 `#75`），支援長對話虛擬清單且不受上下文接管開關影響。

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top"><img src="../images/context-window.png" width="290" alt="上下文視窗明細彈窗" /><br /><sub>上下文視窗明細</sub></td>
    <td width="50%" align="center" valign="top"><img src="../images/session-stats.png" width="290" alt="工作階段統計與即時速率折線圖" /><br /><sub>工作階段統計與即時速率</sub></td>
  </tr>
</table>

## 原生資料接管與上限校準

在 **設定 → 外觀 → 進階設定 → 對話版面配置** 中，原生「上下文與配額指示器」下方提供 **接管原生上下文指示器**（預設啟用）：

- **啟用時**：直接讀取 Antigravity 原生 `ContextWindowUsage`、`TrajectoriesContextProvider` 與 Redux `clientModelConfigs` 即時資料，依模型與思考檔位自動校準上限（相容 `Gemini Neon` / `Gemini Helium` / `Carbon` / `Hydrogen` 等新舊命名），並隱藏重複的原版圖示。同時 53 週用量儀表板中的**模型健康時間軸**也會自動跟隨最新可用模型動態更新。
- **停用時**：立即隱藏外掛程式圓環，將位置交還原版 `context-usage-indicator`（回覆底列的 `#N` 輪次編號維持保留）。
- 不修改任何官方灰度開關或帳號設定。

當無法取得原生即時資料時的回退估算說明：

- 由模型名稱推斷的容量與系統提示詞／工具開銷僅供參考近似；
- 快取 Token 不會重複累計；
- 缺少的指令統計會直接標示為不可用，不會偽造為 0。

對於已知壓縮門檻的模型，圓環以壓縮門檻計算進度，彈窗同時顯示距離壓縮剩餘量與模型總容量估算；其他模型則直接依總容量計算：

- **Gemini Argon / Carbon / Hydrogen**：估算壓縮門檻 **512,000 tokens**（參考 [Antigravity 官方說明](https://x.com/_mohansolo/status/2122119826575646918)）。
- **Gemini 3.8 Flash、Claude Opus / Sonnet 5.5 及部分 Orchestrator 模型**：依歷史目錄觀測估算為 **256,000 tokens**。
- **Gemini Neon**：官方公布容量為 **[100 萬（1M）tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**，於專屬壓縮門檻明確前，回退檢視以 1M 呈現。

## 實作方式

- `common/transcript-reader.cjs`：以唯讀、有界方式讀取本機對話轉錄檔（支援 32MB+ 超長對話自動降級解析，避免長工作階段遺失速率），並透過內建 `node:sqlite` 唯讀解析 `~/.gemini/antigravity/conversations/<uuid>.db` 中的 `gen_metadata`（真實路由模型 ID、`time_to_first_token`、`streaming_duration`）；未異動檔案直接命中快取，絕不主動捲動畫面。
- `common/context-budget.cjs`：維護全域對話統計與雙錨點校準，自動忽略舊版逐輪遙測。
- `common/context-budget.js`：負責圓環與明細彈窗的算繪，支援 `Esc` 關閉與視口邊界自適應。
- 外掛程式停用或忙碌時，背景常駐程式會拒絕轉錄讀取；卸載時完整清理 DOM 與監聽器。

## 測試覆蓋

回歸測試涵蓋全域計數保留、舊遙測捨棄、空白對話自動隱藏、原生讓位、底列位置、明細算繪、壓縮輪次標記與視口自適應定位。
