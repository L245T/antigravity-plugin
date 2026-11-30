<p align="center">
  <a href="../CONTEXT_BUDGET.md">English</a> · <strong>简体中文</strong> · <a href="../zh-TW/CONTEXT_BUDGET.md">繁體中文</a>
</p>

# 🧭 上下文窗口（Context window）

全局上下文窗口指示器位于输入框底部的模型选择器左侧。新建空对话时默认隐藏，待对话产生数据后自动显示。鼠标悬停可快速预览使用率与已用 token；点击后可查看指令和工具、对话与剩余可用空间分布，以及缓存、活动提示词、输出、视觉、文档等细分统计。该组件不在单条消息上附加冗余徽章，也不做逐轮增量装饰。

## 🔎 优先采用原生控件

当 Antigravity 原生界面提供了 `context-usage-indicator` 时，插件会直接优先使用原生数值与弹窗，自动隐藏回退指示器并停止本地估算和对话转录读取。插件不会改动任何灰度开关或账号配置。

在回退模式下，组件结合最新可用的本地转录 API 统计与本地估算计算使用量：
- 从模型名称推断的上下文上限，以及本地估算的系统提示词/工具/规则开销均为近似值，仅供参考，不代表服务端实时精确值；
- 缓存计数不会重复叠加计算；
- 缺失的指令统计会显示为不可用，而不会伪造为 0。

对于存在明确或已观测压缩阈值（compaction threshold）的模型，圆环进度条按压缩阈值计算进度，并在点击面板中展示距离压缩前剩余 token 及模型总容量估算；对于其他模型则直接按模型上下文容量计算。

- **Gemini 4 Argon / Carbon / Hydrogen**：估算压缩阈值为 **512,000 tokens**（参考 [11 月 16 日 Antigravity 官方说明](https://x.com/_mohansolo/status/2122119826575646918)）。
- **Gemini 3.8 Flash、Claude Opus / Sonnet 5.5 及部分 Orchestrator 模型**：基于历史 IDE 目录观测估算为 **256,000 tokens**。
- **Gemini 4 Neon**：Google 官方文档公布的模型上下文容量为 **[100 万（1M）tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**。在 Neon 的专属压缩阈值确认之前，回退视图默认以 1M 容量展示。

## ⚙️ 实现机制

- `common/transcript-reader.cjs`：以只读、有界的方式读取本地常规对话转录文件，提取最新输入/缓存/输出计数与文本/图片汇总，并对未变更文件启用缓存，从不主动滚动对话界面。
- `common/context-budget.cjs`：维护全局对话统计与双锚点校准逻辑，自动忽略旧版逐轮遥测数据。
- `common/context-budget.js`：渲染紧凑的全局指示环与符合原生 Antigravity 视觉风格的详情弹窗，支持 `Esc` 关闭、无障碍标签、视口边界自适应，并在占用偏高时提供一键插入 `/compact` 按钮。
- 当插件停用或繁忙时，守护进程会拒绝转录读取请求；卸载控制器时会完整清理注入元素和事件监听，不干扰原生控件。

弹窗中的**插入 `/compact`** 按钮仅将 `/compact` 写入原生输入框草稿，绝不会替你自动发送。所有估算和缓存统计均保留在本地，原始对话转录文件始终以只读方式访问。

## ✅ 测试覆盖

回归测试覆盖全局计数保留、旧版逐轮数据丢弃、空对话自动隐藏、原生控件自动让位、位于模型选择器左侧的布局位置、弹窗明细渲染（已缓存/活动提示词/输出）、压缩轮次标记及视口自适应定位。
