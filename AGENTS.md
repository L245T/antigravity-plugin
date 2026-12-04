# Project Guidelines (`AGENTS.md`)

## 1. 项目起源、独立定位与上游同步规则

- **原始上游仓库**：本项目最初衍生自[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)（采用`0BSD`开源许可），现已解除GitHub Fork关系，作为独立仓库(`L245T/antigravity-plugin`)持续维护与演进。
- **选择性吸收上游修复**：当Antigravity官方桌面端升级导致DOM结构、原生图标、设置页或第三方驱动版本变动时，可参考上游仓库的兼容补丁进行**选择性移植**；移植时必须完整保留本仓库既定架构与增强功能（例如完整`macos/`适配层、双分区物理弹簧思考滑块、本地用量概览与53周仪表盘、三语原生界面汉化、以及模型菜单内不渲染方框元素徽章等设计），切勿直接覆盖或回退自有能力。
- **表述与致谢规范**：所有文档应准确表述本项目为“衍生自`Riccardo-Vecchi/antigravity-plugin`的独立开源仓库”，不再使用“Fork”或“增强分支”等过时说法；同时保持对原始上游仓库及社区灵感来源（`WhiteBr1ck/agy-powertools`、`0DNANCY/agy-claude-style`）的客观致谢与许可声明([NOTICE.md](NOTICE.md))。

## 2. 多语言文档结构与主语言约定

- **简体中文为默认主语言**：
  - 根目录主文档：`README.md`（简体中文）、`README.en.md`（English）、`README.zh-TW.md`（繁體中文）
  - 平台指南：`{macos,linux,windows}/README.md`（简体中文）、`README.en.md`（English）、`README.zh-TW.md`（繁體中文）
  - 用户文档：`docs/*.md`（简体中文主文档：`BROWSER_USE.md`、`COMPUTER_USE.md`、`CONFIGURATION.md`、`CONTEXT_BUDGET.md`、`LIBRARY.md`、`PRIVACY.md`、`UPDATES.md`）、`docs/en/*.md`（English）、`docs/zh-TW/*.md`（繁體中文）
- **三语同步与链接完整**：
  - 顶部语言切换栏统一按**简体中文 · English · 繁體中文**排序。
  - 变更面向用户的功能、版本号、支持宿主版本或Cua Driver审核版本时，须同步更新三语对应文档，并校验所有相对路径链接与图片地址无断链。
  - 若修改`docs/`文档路径，须同步核查`common/computer-use-settings.js`中的在线文档跳转路径与`tests/macos.test.cjs`。

## 3. 中文排版与中英文混排规范

- **删除中英文之间非必要的空格**：在本项目的所有中文文档（`README.md`、`README.zh-TW.md`、`{macos,linux,windows}/README.md`、`{macos,linux,windows}/README.zh-TW.md`、`docs/*.md`、`docs/zh-TW/*.md`）、界面词库（`common/locales.json`、`common/native-locales.json`）、交互图与用户说明中，**中文与英文单词、数字、行内代码(`` `...` ``)、链接或加粗标记之间不要插入多余空格**。
  - 正确示例：`Electron双进程`、`100%完整`、`通过app.asar校验`、`720+条原生界面映射`、`同步Agent规划与对话标题`
  - 避免写法：`Electron 双进程`、`100% 完整`、`通过 app.asar 校验`、`720+ 条原生界面映射`
- **保留必要空格的场景**：
  - 纯英文短语内部（如`Main Process`、`Computer use`、`Thought for 12s`）
  - Markdown语法必需的分隔空格（标题`## `、列表`- ` / `1. `、引用`> `、表格分隔符）
  - 命令行、代码片段、文件路径与正则匹配规则内部
- **括号全角/半角规范**：
  - 括号内为纯英文、数字、代码、路径或符号时（含英文间/数字间），一律使用**半角括号`(...)`**（如`Main Process(Node)`、`Frame(127.0.0.1)`、`Thought/Worked`、`Apple Silicon(arm64)`、`Computer use`）。
  - 仅在括号内为**纯中文**（或中文为主的完整中文说明）时，使用**全角括号`（...）`**（如`（官方语言服务读取）`、`（跳过用户对话与代码）`）。
- **术语与繁简习惯**：
  - 保留常见开发者英文术语不强行直译（如`Agent`、`Subagent`、`Token`、`Prompt`、`Hooks`、`Skills`、`MCP`、`IDE`、`Emoji`、`Hex`、`Orchestrator`、`Executor`、`Swarm`、`Boost`、`Teamwork`）。
  - `zh-TW`必须使用台湾习惯用语（如「檔案」「設定」「複製」「剪貼簿」「瀏覽器」「重設」「重新整理」「外掛」「輔助使用」「螢幕錄製」）。
  - 词库规则由`tests/i18n.test.cjs`自动化校验。

## 4. 跨平台开发、安全边界与发布约定

- **共享层优先**：前端UI、样式、本地化与通用逻辑优先放在`common/`，以保证一次开发覆盖macOS、Linux、Windows三端；仅平台底层适配放入`macos/`、`linux/`、`windows/`。
- **零侵入边界**：不得修改官方Antigravity安装包、`app.asar`、数字签名或官方对话数据库；内嵌Gemini `<webview>`与预览`<iframe>`禁止暴露任何特权IPC绑定。
- **版本与部署清单同步**：
  - 修改`common/`下任何渲染进程注入脚本时，须同步更新脚本内`const VERSION`与`common/versions.cjs`中对应字段。
  - 新增运行时文件时，须同步登记到`common/distribution.json`。
  - 升级Cua Driver审核版本时，须在`common/computer-use-release.cjs`中核验各平台SHA-256并在`DRIVER_RELEASES`中保留旧版本条目以便受管目录安全清理。
- **提交前校验与推送纪律**：
  - 运行`npm run lint`、`npm run typecheck`、`npm run format:check`、`node --test tests/*.test.cjs`以及相关Playwright浏览器回归测试，确保全部通过。
  - 未经用户明确指令，不得自行执行`git push`或发布Tag。
