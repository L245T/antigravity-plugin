<p align="center">
  <strong>简体中文</strong> · <a href="en/CONTEXT_BUDGET.md">English</a> · <a href="zh-TW/CONTEXT_BUDGET.md">繁體中文</a>
</p>

# 🧭 上下文窗口(Context window)

纯圆环上下文窗口指示器（`<70%`中性灰、`70%–89%`黄色预警、`≥90%`红色饱和）与相邻的`0–110 tok/s`中性动态速率码表位于输入框底部左侧状态区。新建空对话时默认隐藏，待对话产生数据后自动显示。鼠标悬停圆环可快速预览使用率与已用token；点击圆环可展开扁平明细浮卡，查看指令与工具、对话、剩余空间、缓存命中率进度条、压缩轮次`#turn`跳转芯片（保留对话内压缩标记）及一键插入`/compact`。点击速率胶囊（生成期间按末尾活跃轮次每3秒计算实时速率，自动屏蔽上翻历史虚拟挂载与思考耗时计时文本抖动，并定时轮询本地转录）可查看**会话统计**与**全历史可横向滑动的按轮次吞吐折线图**（`#1..#N`与真实对话轮次一一对应，头部采用2×2对称排版展示轮次、速率、后端路由后的真实模型ID如`gemini-4-neon-r`与完整时间戳）。此外，在每条助手回复底部操作栏的时间戳（如`just now`）旁会展示当前对话的精确轮次标识（如`#75`，支持长对话虚拟列表且不受接管开关影响）。

## 🔎 原生数据接管与全模型上限自动校准

在**设置 → 外观 → 对话布局**中原生**上下文与配额指示器**下方提供**接管原生上下文指示器**开关（默认开启）：

- **接管开启时**：直接读取Antigravity原生的`ContextWindowUsage`、`TrajectoriesContextProvider`与Redux `clientModelConfigs`（含各模型/思考档位的`contextWindowOptions`）实时数据，并在启动、切换对话或切换模型/思考档位时自动校准对应上下文上限（如`Gemini 4 Neon High = 512K`、`Argon / Carbon / Hydrogen = 512K`等），用插件的增强圆环与明细弹窗展示并隐藏重复的原版图标。
- **接管关闭时**：插件立刻隐藏自身上下文环，完全让位给Antigravity原生`context-usage-indicator`及其弹窗（对话回复栏的`#N`轮次标识保持显示）。
- 插件不会改动任何官方灰度开关或账号配置。

在回退模式下，组件结合最新可用的本地转录API统计与本地估算计算使用量：
- 从模型名称推断的上下文上限，以及本地估算的系统提示词/工具/规则开销均为近似值，仅供参考，不代表服务端实时精确值；
- 缓存计数不会重复叠加计算；
- 缺失的指令统计会显示为不可用，而不会伪造为0。

对于存在明确或已观测压缩阈值(compaction threshold)的模型，圆环进度条按压缩阈值计算进度，并在点击面板中展示距离压缩前剩余token及模型总容量估算；对于其他模型则直接按模型上下文容量计算。

- **Gemini 4 Argon / Carbon / Hydrogen**：估算压缩阈值为**512,000 tokens**（参考[11月16日Antigravity官方说明](https://x.com/_mohansolo/status/2122119826575646918)）。
- **Gemini 3.8 Flash、Claude Opus / Sonnet 5.5及部分Orchestrator模型**：基于历史IDE目录观测估算为**256,000 tokens**。
- **Gemini 4 Neon**：Google官方文档公布的模型上下文容量为**[100万(1M)tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**。在Neon的专属压缩阈值确认之前，回退视图默认以1M容量展示。

## ⚙️ 实现机制

- `common/transcript-reader.cjs`：以只读、有界的方式读取本地常规对话转录文件，并通过内置`node:sqlite`只读解析`~/.gemini/antigravity/conversations/<uuid>.db`中的`gen_metadata`元数据（真实路由模型ID、`time_to_first_token`与`streaming_duration`），提取最新输入/缓存/输出计数、纯文本与末轮回复精确速率、全历史按轮次吞吐序列与真实后端模型名，对未变更文件启用缓存，从不主动滚动对话界面。
- `common/context-budget.cjs`：维护全局对话统计与双锚点校准逻辑，自动忽略旧版逐轮遥测数据。
- `common/context-budget.js`：渲染紧凑的全局指示环与符合原生Antigravity视觉风格的详情弹窗，支持`Esc`关闭、无障碍标签、视口边界自适应，并在占用偏高时提供一键插入`/compact`按钮。
- 当插件停用或繁忙时，守护进程会拒绝转录读取请求；卸载控制器时会完整清理注入元素和事件监听，不干扰原生控件。

弹窗中的**插入`/compact`**按钮仅将`/compact`写入原生输入框草稿，绝不会替你自动发送。所有估算和缓存统计均保留在本地，原始对话转录文件始终以只读方式访问。

## ✅ 测试覆盖

回归测试覆盖全局计数保留、旧版逐轮数据丢弃、空对话自动隐藏、原生控件自动让位、位于模型选择器左侧的布局位置、弹窗明细渲染（已缓存/活动提示词/输出）、压缩轮次标记及视口自适应定位。
