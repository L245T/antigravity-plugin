# Project Guidelines (`AGENTS.md`)

## 1. 项目起源、独立定位与上游同步规则

- **原始上游仓库**：本项目最初衍生自[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)（采用`0BSD`开源许可），现已解除GitHub Fork关系，作为独立仓库(`L245T/antigravity-plugin`)持续维护与演进。
- **选择性吸收上游修复**：当Antigravity官方桌面端升级导致DOM结构、原生图标、设置页或第三方驱动版本变动时，可参考上游仓库的兼容补丁进行**选择性移植**；移植时必须完整保留本仓库既定架构与增强功能（例如完整`macos/`适配层、双分区物理弹簧思考滑块、侧边栏Gemini融合双栏模式、独立「插件」设置页、本地用量概览与53周仪表盘、消息底栏`#N`轮次与单轮任务耗时、双模式外部浏览器、Google Flow 2K生图与模型自主回退、三端缓存治理、三语原生界面汉化、以及模型菜单内不渲染方框元素徽章等设计），切勿直接覆盖或回退自有能力。
- **表述与致谢规范**：所有文档应准确表述本项目为“衍生自`Riccardo-Vecchi/antigravity-plugin`的独立开源仓库”，不再使用“Fork”或“增强分支”等过时说法；同时保持对原始上游仓库及社区灵感来源（`WhiteBr1ck/agy-powertools`、`0DNANCY/agy-claude-style`）的客观致谢与许可声明([NOTICE.md](NOTICE.md))。

## 2. 多语言文档结构与主语言约定

- **简体中文为默认主语言**：
  - 根目录主文档：`README.md`（简体中文）、`README.en.md`（English）、`README.zh-TW.md`（繁體中文）
  - 根目录更新日志：`CHANGELOG.zh-CN.md`（简体中文）、`CHANGELOG.md`（English，保持GitHub约定文件名）、`CHANGELOG.zh-TW.md`（繁體中文）
  - 平台指南：`{macos,linux,windows}/README.md`（简体中文）、`README.en.md`（English）、`README.zh-TW.md`（繁體中文）
  - 用户文档：`docs/*.md`（简体中文主文档：`BROWSER_USE.md`、`COMPUTER_USE.md`、`CONFIGURATION.md`、`CONTEXT_BUDGET.md`、`LIBRARY.md`、`NATIVE_WORKAROUNDS.md`、`PRIVACY.md`、`UPDATES.md`）、`docs/en/*.md`（English）、`docs/zh-TW/*.md`（繁體中文）
- **三语同步与自动Release Notes**：
  - 顶部语言切换栏统一按**简体中文 · English · 繁體中文**排序。
  - 变更面向用户的功能、版本号、支持宿主版本或Cua Driver审核版本时，须同步更新三语对应文档与三语`CHANGELOG`，并校验所有相对路径链接与图片地址无断链。
  - 每次发版必须在`CHANGELOG.zh-CN.md`、`CHANGELOG.md`、`CHANGELOG.zh-TW.md`中同步补齐`## <版本号>`段落；GitHub发布工作流(`.github/workflows/release.yml`)通过`scripts/build-release-notes.cjs`自动提取三语当版说明写入Release正文，并由`tests/release-notes.test.cjs`在CI中强制校验。
  - 若修改`docs/`文档路径，须同步核查`common/computer-use-settings.js`中的在线文档跳转路径与`tests/macos.test.cjs`。

## 3. 中文排版与中英文混排规范

- **删除中英文之间非必要的空格**：在本项目的所有中文文档（`README.md`、`README.zh-TW.md`、`CHANGELOG.zh-CN.md`、`CHANGELOG.zh-TW.md`、`{macos,linux,windows}/README.md`、`{macos,linux,windows}/README.zh-TW.md`、`docs/*.md`、`docs/zh-TW/*.md`）、界面词库（`common/locales.json`、`common/native-locales.json`）、交互图与用户说明中，**中文与英文单词、数字、行内代码(`` `...` ``)、链接或加粗标记之间不要插入多余空格**。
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
  - 发版时须同步更新`common/versions.cjs`、`package.json`、`package-lock.json`、三语`README`与三语`CHANGELOG`。
  - 运行`npm run lint`、`npm run typecheck`、`npm run format:check`、`node --test tests/*.test.cjs`（含`tests/release-notes.test.cjs`与`tests/runtime-versions.test.cjs`）以及相关Playwright浏览器回归测试，确保全部通过。
  - 未经用户明确指令，不得自行执行`git push`或发布Tag；推送版本标签时仅显式推送目标标签（如`git push origin main v1.28.13`），不得使用`git push --tags`。

## 5. UI视觉、跨平台字体对齐与弹窗交互规范

- **跨平台原生字体严格对齐**：
  - Windows、Linux、macOS三端的所有插件设置页、卡片与弹窗必须复用`common/app-settings.js`中`syncNativeSettingsTheme()`实时采样的原生样式变量（`--agpa-settings-font`、`--agpa-page-title-*`、`--agpa-section-title-*`、`--agpa-row-title-*`、`--agpa-row-desc-*`、`--agpa-control-font-*`），保证字族、字号、字重与行高与Antigravity原版一致。
  - 禁止在插件UI中硬编码`system-ui`或`-apple-system`覆盖宿主字体，禁止使用无效CSS`font`简写（如`font: 500 12px/1 inherit`，会导致整条声明被浏览器丢弃）。
- **独立弹窗居中、防遮挡与防重复提醒**：
  - 所有面向用户的确认弹窗`<dialog>`必须直接挂载在`document.body`上（不得嵌套在设置页`<section>`内），显式声明`position: fixed !important; inset: 0 !important; margin: auto !important; height: fit-content;`以抵御宿主Tailwind `* { margin: 0 }`重置，并设置`data-browser-occluder="true"`防止WCV内置浏览器穿透遮挡；独立功能窗口（如Google Flow）在macOS/Windows下优先使用独立Electron `BrowserWindow`，不与Antigravity主窗重叠。
  - 一次性跨版本/引导类提示**禁止仅依赖`localStorage`去重**（Antigravity使用随机本地回环端口，重启后存储隔离），必须持久化写入`configDir`下的受管JSON（如`updates/preferences.json`）；后台缺失调试端口等桌面提醒须按PID严格去重。
- **控件布局、元数据与主题极性细节**：
  - 弹窗与面板中的折叠展开控件统一采用「左侧纯文字标签不可点 + 右侧带旋转箭头`⌄`/`^`切换按钮」样式，展开内容左对齐无多余缩进。
  - 消息底栏的轮次号(`#N`)与单轮任务耗时（如`耗时10分28秒` / `Took 2m 18s`，八语种均带显式文字标签）紧跟时间戳，统一使用继承字体与`tabular-nums`，**不加前导中点`·`**。
  - 上下文圆环预警阈值统一为`70%`黄、`90%`红；明暗主题CSS须采用「默认浅色、`:root.dark`/`[data-theme="dark"]`/`body.theme-dark`覆写深色」的统一极性；给宿主自带透明度的原生节点上色时须显式重置`opacity: 1 !important`。
- **热重载与i18n动态绑定**：
  - 渲染层脚本访问本地化接口时须动态读取`globalThis.__AGPAI18n`（不得在脚本顶层缓存静态`const i18n = globalThis.__AGPAI18n`），并在`destroy()`中彻底移除挂载在`body`的弹窗、样式表与根指针拦截属性，防止热重载后语言不刷新或界面卡死。

## 6. 原版兼容、退场机制、性能与资源治理

- **多版本宿主双协议与优雅降级**：
  - 本地回环目标发现与校验须同时兼容Antigravity `2.40+`的`http://127.0.0.1:<port>`与旧版`https://127.0.0.1:<port>`；Electron主进程附着须对早期V8 Inspector上下文竞态做重试并在无托盘环境下优雅降级(`tray = null`)；内嵌Gemini同时兼容`2.40+`原生`wcvBrowser`（L形透明挖空）与旧版`<webview>`。
- **原版缺陷绕过的3+1退场策略**：
  - 针对Antigravity原版界面/功能Bug的修复必须置于可逆开关下（**设置 → 插件 → 原版兼容与修复**），说明文案逐条分行展示并在三语`NATIVE_WORKAROUNDS.md`登记追踪；官方修复后遵循「3个官方版本条件保留 → 第4个版本移除」退场周期。
- **渲染性能守卫与缓存/日志治理**：
  - 所有渲染层`MutationObserver`回调须接入`__AGPAAffectsRegion`区域守卫，流式输出期间禁止触发全局DOM查询（由`tests/browser/renderer-performance.spec.cjs`守门）。
  - 磁盘缓存（双分区Gemini HTTP/Code Cache）、旧版驱动/浏览器引擎目录与诊断截图须设上限自动清理，且严禁触碰登录态Cookie/Storage；`helper.log`/`launcher.log`须保持1MB单备份轮转；内存缓存须实施LRU封顶与闲置释放。

## 7. 扩展能力（外部浏览器与Google Flow）工程规范

- **外部浏览器多窗口并发隔离**：
  - Playwright扩展模式必须默认启用`--background`防多任务抢焦点与切标签页；多开Antigravity窗口须探测当前聚焦窗口并按MCP进程`clientId`隔离归属，保证`--session-name`全局唯一（避免`--resume-session`撞入同一标签组），实现「同会话内串行、跨窗口/跨会话完全并行」；远程调试模式须对共享单实例`tools/call`做队列串行保护。
  - 扩展Token等敏感凭据仅以`0o600`存于受管私有配置，绝不写入`mcp_config.json`或日志。
- **Google Flow生图「预制优先 + 模型自主回退」与语言保持**：
  - 预制自动化须先可靠清空旧词（含macOS CDP `commands: ["selectAll"]`）并在提交后立即校验生效，未确认提交时在数秒内快速失败并返回交互元素快照与轮转截图，严禁静默干等超时；预制失败或官网改版时通过`flow_inspect`/`flow_act`交由模型自主查看并选择控件，但登录、条款确认与人机验证始终交由用户手动完成，绝不绕过。
  - **提示词语言默认保持用户发出请求的语言**，不得擅自翻译成英文或向中文/日文提示词拼接英文前缀；daemon启动时须自动同步未手动改动的托管`SKILL.md`与MCP工具清单。

## 8. 宿主升级兼容与功能联动必查清单（Agent强制遵循）

- **Antigravity新版本升级兼容Checklist**：每次Antigravity官方发布新版本（或处理新版本导致的UI/功能异常）时，**必须先按[docs/UPGRADE_COMPATIBILITY_CHECKLIST.md](docs/UPGRADE_COMPATIBILITY_CHECKLIST.md)逐阶段（阶段0–10）排查**，涵盖零侵入静态基线对比、双协议回环、新模型改名与压缩、8语种i18n退让、设置页挂载、标题栏流光、Gemini双栏/Flow、三端原生桌宠、Cua Driver与3+1退场审查。
- **功能相互关联与联动调整Check表格**：修改任意模块前与提交自检前，**必须对照[docs/FEATURE_DEPENDENCY_MATRIX.md](docs/FEATURE_DEPENDENCY_MATRIX.md)中的13类功能耦合矩阵与文件路径速查索引**，逐一核验关联模块（如模型改名联动压缩/仪表盘、主题强调色联动全仓`var(--primary)`、离电省电复用雪花、设置卡片迁移联动`app-settings.spec.cjs`、桌宠四宠顺序与三端同步、改前端JS联动重打启动器等），并执行对应必跑回归测试。
