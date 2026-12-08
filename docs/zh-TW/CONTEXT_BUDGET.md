<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <a href="../en/CONTEXT_BUDGET.md">English</a> · <strong>繁體中文</strong>
</p>

# 🧭 上下文視窗(Context window)

純圓環上下文視窗指示器（`<70%`中性灰、`70%–89%`黃色預警、`≥90%`紅色飽和）與相鄰的`0–110 tok/s`中性動態速率碼表位於輸入框底部左側狀態區。新建空對話時預設隱藏，待對話產生資料後自動顯示。滑鼠游標停駐圓環可快速預覽使用率與已用token；按一下圓環可展開扁平明細浮卡，查看指令與工具、對話、剩餘空間、快取命中率進度條、壓縮輪次`#turn`跳轉晶片（保留對話內壓縮標記）及一鍵插入`/compact`。按一下速率膠囊（生成期間依末尾活躍輪次每3秒計算即時速率，自動略過上翻歷史虛擬掛載與思考計時文字抖動，並定時輪詢本機轉錄）可查看**工作階段統計**與**全歷史可橫向捲動的依輪次吞吐折線圖**（`#1..#N`與真實對話輪次一一對應，頂部採2×2對稱排版顯示輪次、速率、後端路由後的真實模型ID如`gemini-4-neon-r`與完整時間戳）。此外，每條助理回覆底部操作列的時間戳旁皆會顯示精確對話輪次標示（如`#75`，支援長對話虛擬清單且不受接管開關影響）。

## 🔎 原生資料接管與全模型上限自動校準

在**設定 → 外觀 → 對話版面**的原生**上下文與配額指示器**下方提供**接管原生上下文指示器**開關（預設開啟）：

- **開啟接管時**：直接讀取Antigravity原生的`ContextWindowUsage`、`TrajectoriesContextProvider`與Redux `clientModelConfigs`即時資料，並於啟動、切換對話或切換模型/思考檔位時自動校準對應上下文上限（如`Gemini 4 Neon High = 512K`、`Argon / Carbon / Hydrogen = 512K`等），同時隱藏重複的原版圖示。
- **關閉接管時**：外掛立即讓位給Antigravity原生`context-usage-indicator`與彈出視窗（回覆操作列的`#N`輪次標示維持顯示）。
- 外掛不會改動任何官方灰度開關或帳號設定。

在回退模式下，元件結合最新可用的本地轉錄API統計與本地估算計算使用量：
- 從模型名稱推斷的上下文上限，以及本地估算的系統提示詞/工具/規則開銷均為近似值，僅供參考，不代表服務端實時精確值；
- 快取計數不會重復疊加計算；
- 缺失的指令統計會顯示為不可用，而不會偽造為0。

對於存在明確或已觀測壓縮閾值(compaction threshold)的模型，圓環進度條按壓縮閾值計算進度，並在按一下面板中展示距離壓縮前剩餘token及模型總容量估算；對於其他模型則直接按模型上下文容量計算。

- **Gemini 4 Argon / Carbon / Hydrogen**：估算壓縮閾值為**512,000 tokens**（參考[11月16日Antigravity官方說明](https://x.com/_mohansolo/status/2122119826575646918)）。
- **Gemini 3.8 Flash、Claude Opus / Sonnet 5.5及部分Orchestrator模型**：基於歷史IDE目錄觀測估算為**256,000 tokens**。
- **Gemini 4 Neon**：Google官方文檔公佈的模型上下文容量為**[100萬(1M)tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**。在Neon的專屬壓縮閾值確認之前，回退視圖預設以1M容量展示。

## ⚙️ 實現機制

- `common/transcript-reader.cjs`：以唯讀、有界的方式讀取本地常規對話轉錄檔案，並透過內建`node:sqlite`唯讀解析`~/.gemini/antigravity/conversations/<uuid>.db`中的`gen_metadata`中繼資料（真實路由模型ID、`time_to_first_token`與`streaming_duration`），提取最新輸入/快取/輸出計數、純文字與末輪回覆精確速率、全歷史依輪次吞吐序列與真實後端模型名，對未變更檔案啟用快取，從不主動捲動對話介面。
- `common/context-budget.cjs`：維護全局對話統計與雙錨點校准邏輯，自動忽略舊版逐輪遙測資料。
- `common/context-budget.js`：渲染緊湊的全局指示環與符合原生Antigravity視覺風格的詳情彈出視窗，支援`Esc`關閉、無障礙標籤、視口邊界自適應，並在佔用偏高時提供一鍵插入`/compact`按鈕。
- 當外掛程式停用或繁忙時，背景常駐程式會拒絕轉錄讀取請求；解除安裝控制器時會完整清理注入元素和事件監聽，不干擾原生控件。

彈出視窗中的**插入`/compact`**按鈕僅將`/compact`寫入原生輸入框草稿，絕不會替你自動發送。所有估算和快取統計均保留在本地，原始對話轉錄檔案始終以唯讀方式存取。

## ✅ 測試覆蓋

回歸測試覆蓋全局計數保留、舊版逐輪資料丟棄、空對話自動隱藏、原生控件自動讓位、位於模型選擇器左側的佈局位置、彈出視窗明細渲染（已快取/活動提示詞/輸出）、壓縮輪次標記及視口自適應定位。
