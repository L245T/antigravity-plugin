# Project Guidelines (`AGENTS.md`)

## 1. 中文排版与中英文混排规范

- **删除中英文之间非必要的空格**：在本项目的所有中文文档（`README.zh-CN.md`、`README.zh-TW.md`、`macos/README.zh-*.md`、`docs/zh/*.md`、`docs/zh-TW/*.md`）、界面词库（`common/locales.json`、`common/native-locales.json`）、交互图与用户说明中，**中文与英文单词、数字、行内代码(`` `...` ``)、链接或加粗标记之间不要插入多余空格**。
  - 正确示例：`Electron双进程`、`100%完整`、`通过app.asar校验`、`446+条原生界面映射`、`同步Agent规划与对话标题`
  - 避免写法：`Electron 双进程`、`100% 完整`、`通过 app.asar 校验`、`446+ 条原生界面映射`
- **保留必要空格的场景**：
  - 纯英文短语内部（如`Main Process`、`Computer use`、`Thought for 12s`）
  - Markdown语法必需的分隔空格（标题`## `、列表`- ` / `1. `、引用`> `、表格分隔符）
  - 命令行、代码片段、文件路径与正则匹配规则内部
- **括号全角/半角规范**：
  - 括号内为纯英文、数字、代码、路径或符号时（含英文间/数字间），一律使用**半角括号`(...)`**（如`Main Process(Node)`、`Frame(127.0.0.1)`、`Thought/Worked`、`Apple Silicon(arm64)`、`Computer use`）。
  - 仅在括号内为**纯中文**（或中文为主的完整中文说明）时，使用**全角括号`(...)`**（如`（官方语言服务读取）`、`（跳过用户对话与代码）`）。
- **术语与繁简习惯**：
  - 保留常见开发者英文术语不强行直译（如`Agent`、`Subagent`、`Token`、`Prompt`、`Hooks`、`Skills`、`MCP`、`IDE`、`Emoji`、`Hex`、`Orchestrator`、`Executor`、`Swarm`、`Boost`、`Teamwork`）。
  - `zh-TW`必须使用台湾习惯用语（如「檔案」「設定」「複製」「剪貼簿」「瀏覽器」「重設」「重新整理」「外掛」「輔助使用」「螢幕錄製」）。
  - 词库规则由`tests/i18n.test.cjs`自动化校验。

## 2. 跨平台开发与发布约定

- **共享层优先**：前端UI、样式、本地化与通用逻辑优先放在`common/`，以保证一次开发覆盖macOS、Linux、Windows三端；仅平台底层适配放入`macos/`、`linux/`、`windows/`。
- **零侵入边界**：不得修改官方Antigravity安装包、`app.asar`、数字签名或官方对话数据库；内嵌Gemini `<webview>`与预览`<iframe>`禁止暴露任何特权IPC绑定。
- **版本与部署清单同步**：
  - 修改`common/`下任何渲染进程注入脚本时，须同步更新脚本内`const VERSION`与`common/versions.cjs`中对应字段。
  - 新增运行时文件时，须同步登记到`common/distribution.json`。
- **提交前校验**：运行`npm run lint`、`npm run typecheck`、`npm run format:check`与`node --test tests/*.test.cjs`，确保全部通过。
