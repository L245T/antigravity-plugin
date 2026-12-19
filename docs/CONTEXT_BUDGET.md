<p align="center">
  <strong>简体中文</strong> · <a href="en/CONTEXT_BUDGET.md">English</a> · <a href="zh-TW/CONTEXT_BUDGET.md">繁體中文</a> · <a href="ja/CONTEXT_BUDGET.md">日本語</a> · <a href="ko/CONTEXT_BUDGET.md">한국어</a> · <a href="es/CONTEXT_BUDGET.md">Español</a> · <a href="fr/CONTEXT_BUDGET.md">Français</a> · <a href="de/CONTEXT_BUDGET.md">Deutsch</a>
</p>

# 上下文窗口与 Token 预算

输入框左下角状态区放着两个实时指标：上下文占用圆环（`<70%` 灰、`70%–89%` 黄、`≥90%` 红）和旁边的 `tok/s` 瞬时速率码表。新建空对话时自动隐藏，有数据后出现。

- **悬停圆环**：快速看当前占比与已用 Token 数。
- **点击圆环**：展开明细，查看系统指令/工具、对话占用、剩余空间、缓存命中率、压缩轮次 `#N` 跳转芯片，以及一键把 `/compact` 填进输入框草稿（不会自动发送）。
- **点击速率码表**：按末尾活跃轮次每 3 秒计算实时生成速度（自动屏蔽翻历史记录和计时器抖动），展开整场会话按轮次可横向滑动的吞吐折线图、真实后端路由模型 ID（如 `gemini-4-neon-r`）与时间戳。
- **每条回复轮次号**：在助手回复底栏时间戳旁显示当前精确轮次（如 `#75`），支持长对话虚拟列表且不受上下文接管开关影响。

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top"><img src="images/context-window.png" width="290" alt="上下文窗口明细弹窗" /><br /><sub>上下文窗口明细</sub></td>
    <td width="50%" align="center" valign="top"><img src="images/session-stats.png" width="290" alt="会话统计与实时速率折线图" /><br /><sub>会话统计与实时速率</sub></td>
  </tr>
</table>

## 原生数据接管与上限校准

在 **设置 → 外观 → 高级设置 → 对话布局** 里原生「上下文与配额指示器」下方提供 **接管原生上下文指示器**（默认开启）：

- **开启时**：直接读取 Antigravity 原生 `ContextWindowUsage`、`TrajectoriesContextProvider` 与 Redux `clientModelConfigs` 实时数据，按模型与思考档位自动校准上限（兼容 `Gemini Neon` / `Gemini Helium` / `Carbon` / `Hydrogen` 等新旧命名），并隐藏重复的原版图标。同时 53 周用量仪表盘中的**模型健康时间线**会自动跟随最新可用模型动态更新。
- **关闭时**：立刻隐藏插件圆环，把位置还给原版 `context-usage-indicator`（回复底栏的 `#N` 轮次号保留）。
- 不修改任何官方灰度开关或账号配置。

在无法拿到原生实时数据时的回退估算说明：

- 由模型名推断的容量和系统提示词/工具开销仅为参考近似值；
- 缓存 Token 不会重复累加；
- 缺失的指令统计直接标为不可用，不伪造为 0。

对于已知压缩阈值的模型，圆环按压缩阈值算进度，弹窗同时展示距离压缩剩余量和模型总容量估算；其他模型直接按总容量算：

- **Gemini Argon / Carbon / Hydrogen**：估算压缩阈值 **512,000 tokens**（参考 [Antigravity 官方说明](https://x.com/_mohansolo/status/2122119826575646918)）。
- **Gemini 3.8 Flash、Claude Opus / Sonnet 5.5 及部分 Orchestrator 模型**：按历史目录观测估算为 **256,000 tokens**。
- **Gemini Neon**：官方公布容量为 **[100 万（1M）tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**，在专属压缩阈值明确前回退视图按 1M 展示。

## 实现方式

- `common/transcript-reader.cjs`：只读、有界读取本地对话转录文件（支持 32MB+ 超长对话自动降级解析，防止长会话丢失速率），并通过内置 `node:sqlite` 只读解析 `~/.gemini/antigravity/conversations/<uuid>.db` 里的 `gen_metadata`（真实路由模型 ID、`time_to_first_token`、`streaming_duration`），未变更文件走缓存，绝不主动滚动界面。
- `common/context-budget.cjs`：维护全局对话统计与双锚点校准，自动忽略旧版逐轮遥测。
- `common/context-budget.js`：渲染圆环和详情弹窗，支持 `Esc` 关闭和视口边界自适应。
- 插件停用或繁忙时守护进程拒绝转录读取，卸载时完整清理 DOM 和监听器。

## 测试覆盖

回归测试覆盖全局计数保留、旧遥测丢弃、空对话自动隐藏、原生让位、底栏位置、明细渲染、压缩轮次标记及视口自适应定位。
