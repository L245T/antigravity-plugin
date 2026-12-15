<p align="center">
  <strong>简体中文</strong> · <a href="CHANGELOG.md">English</a> · <a href="CHANGELOG.zh-TW.md">繁體中文</a>
</p>

# 更新日志

## 1.29.0 - 即将发布

> 预声明版本：全部源码已合入 `main` 分支，待 Windows 独立桌宠可执行文件开源代码签名就绪后正式发布 Release。

- **独立原生 3D/2D 桌面宠物系统（`native/pet/`、`common/pet-release.cjs`、`common/pet-bridge.cjs`、`common/app-settings.js` `1.1.31`、`common/settings-navigation.js` `1.3.12`）**：
  - 合入三端零三方依赖纯原生桌宠源码与六架构构建流水线（`.github/workflows/pet-release.yml`）：macOS（Swift + Metal 4×MSAA，已签名并通过 Apple 公证）、Windows（C++20 + Win32 + D3D11 + DirectComposition）、Linux（C++20 + X11/EGL/GLES3），通过 NDJSON `stdin/stdout` 与守护进程实时联动。
  - 提供 3 款 Google 四色原创 3D 宠物（**星拱灵 / 流光灵珠 / 莫比乌斯环**）、侧视角↔Gemini 双视角（等待/完成态自动归位侧视角）、最多 10 颗顺时针子代理伴星、连续角速度/弹簧阻尼无闪烁动画、外接高刷 3D ↔ 离电 2D 像素 0.72s 全息降维过渡与 `0 Draw/s` 空闲休眠。
  - 实现多窗口优先级编排与状态机：`>60 tok/s` 进入高速输出（`<45 tok/s` 滞回退出）、仅完整对话轮次结束才庆祝、单窗口常驻完成/审批/报错气泡（点击拉起并激活主窗口后清除）、多窗口 10 秒轮播播报与跨对话防抖；修复热重载时对话进行中因 `ready` 竞态与首帧探测延迟导致桌宠无法同步的问题。
  - 独立新增一级「**设置 → 桌面宠物**」原生设置页（默认开启，内置真实 Metal 4×MSAA 渲染的宠物外观图标）并补齐 8 语种 i18n。
- **Google 流光动效与主题色多 Agent / 后台任务顶栏角标（`common/google-glow.js` `1.0.4`、`common/teamwork-badge.cjs`、`common/teamwork-badge.js` `1.0.10`、`common/flow-image.js` `1.0.10`）**：
  - 合入透明 Gemini 流光胶囊（无默认底色、持续悬浮 0.3s 触发、点击后按 Antigravity 视图尺寸续播）、轻盈多 Agent 动效以及简洁版 Google Flow 生图状态横幅（「正在通过Google Flow生成图片中……」）。
  - 新增顶栏主题色 **后台任务** 角标，并与 **Subagent** 角标统一采用按钮主题色流光（离电仅首帧流光、外接电源持续缓流）；直接订阅 Antigravity `2.40.1+` `agentStateProvider` 实时读取运行中后台任务（无需点开弹框即可显示），同时阻止仍有活跃后台任务时提前显示会话结束操作栏。
- **右侧面板、原生设置滚动条对齐、Google Flow 预制增强与 `2.40.1+` 兼容修复（`common/right-panel-ui.js` `1.0.11`、`common/flow-dom.cjs`、`common/flow-window-cdp.cjs`、`common/usage-dashboard.js` `1.0.11`、`common/context-budget.js` `1.5.19`、`common/native-workarounds.js` `1.1.9`）**：
  - 优化右侧浮动面板样式、去冗余边框与搜索框文字左对齐，补齐 `Artifacts`（产物）/`Subagents` 等三语本地化；移除用量面板重复的模型配额区块并统一最新外部模型图标。
  - 将插件设置页直接挂载至原生 `[data-testid="settings-main-scroller"]` 容器，100% 复用原生滚动条与圆角裁切，彻底消除右上角圆角溢出。
  - 强化 Google Flow `flow_generate_image` 预制动作：提示词约束直接调用生图工具无需文字确认，轮询期间若检测到 Flow 助手仅回复纯文本而未启动生图，自动补发一次强制执行指令，并对齐新图增量检测口径。

## 1.28.14

- **修复长对话压缩与后台通知后偶现英文思考/执行链，并汉化后台任务状态后缀**：
  - 强化全局规划语言规则（`~/.gemini/GEMINI.md`），采用英文精确字段名+中文强制声明的双语锚定，补齐对 Antigravity `2.40+` 新增可见字块的约束——涵盖 `run_command` `toolSummary`、`invoke_subagent` `Role`、`run_workflow` `Description`、`swarm` `title`、步骤过渡进度说明、后台任务等待播报与最终回复，显式要求在长对话经历英文 `<CONTEXT_SUMMARY>` 压缩或 `<SYSTEM_MESSAGE>` 后台唤醒后依然保持中文。
  - 在 `common/native-i18n.js`（`1.2.12`）步骤动作区补齐后台任务状态后缀汉化（`finished` → `已完成`、`failed` → `已失败`、`timed out` → `已超时`、`canceled` → `已取消`，简繁双语同步支持）。
- **更新项目 Agent 开发须知（`AGENTS.md`）**：
  - 补充并固化三语 `CHANGELOG` 与自动 Release Notes 校验、跨平台原生字体对齐、独立弹窗居中与持久化防重复提示、3+1 原版修复退场机制、流式性能守卫与缓存治理、外部浏览器多窗口隔离以及 Google Flow 预制优先+模型自主回退等工程规范。

## 1.28.13

- **修复更新提示弹窗独立居中显示并消除重复弹窗**：
  - 将插件更新、原生重启更新与停用确认弹窗统一独立挂载至 `document.body`，补充 `data-browser-occluder="true"` 与显式 `position: fixed; inset: 0; margin: auto; height: fit-content;` 居中规则，解决受 Tailwind `* { margin: 0 }` 影响导致弹窗顶在左上角盖住 macOS 窗口控制按钮的问题。
  - 在持久化 `updates/preferences.json` 中记录已确认的跨版本提示（`acknowledgedNotice: "2.40"`），确认过一次后后续小版本插件更新直接安装、不再重复弹出 `2.39 → 2.40+` 提示；同时防止原生「重启以更新」弹窗连点重复触发。
- **修复外部浏览器多窗口/多任务并发冲突（防打架）**：
  - 为全部 Playwright 扩展会话默认启用 `--background`，彻底避免多任务同时操作 Chrome 时互相抢窗口焦点与激活标签页。
  - 改造 `getBrowserSessionContext()` 并行探测所有 Antigravity 窗口，优先选用当前聚焦/可见窗口并附带 `windowId` 兜底，修复多开窗口始终撞进第一个窗口会话的问题。
  - 为每个 `browser-mcp.cjs` 进程分配独立 `clientId`，进行中任务锁定归属防切换窗口劫持；不同活跃 Peer 冲突时自动隔离至独立引擎、分配全局唯一 `--session-name` 与不同分组颜色（上限提升至 8 并发会话）；支持 MCP `_meta` 显式会话 ID，同会话内请求串行（跨会话保持完全并行），并为共享单实例的远程调试模式增加并发调用串行队列。

## 1.28.12

- **同步上游 `v1.26.0` + `v1.27.0` 与 Antigravity `2.40.0+` 原生 `wcvBrowser` Gemini 支持**：
  - 接入 Antigravity `2.40+` 原生 `wcvBrowser` 承载内置 Gemini，通过 L 形透明挖空（`data-agpa-wcv-visible`）同时支持原生全屏与侧边栏双栏融合，不遮挡顶栏与左侧边栏；同步带来 `gemini-tools.js`（`Ctrl+F` 页内查找 / `Ctrl+J` 下载记录 / 右键保存图片）、双分区缓存治理（`persist:hub-browser-agpa-gemini` + `persist:agpa-gemini`）以及 `2.40+` 共享 Google Flow 登录态分区。
  - 引入事件驱动窗口轮询（`window-polling.cjs`）、单次探针渲染态检测（`renderer-state.cjs`）及 `__AGPAAffectsRegion` 变更守卫（流式输出期间零全局 DOM 查询）、集中式 CDP 绑定白名单，并将电脑操作驱动升级至 **Cua Driver `0.73.7`**。
- **消息底栏单轮任务耗时（紧跟 `#N` 轮次号）**：
  - 结合 `transcript.jsonl` 与本地 `.db` `gen_metadata`（`ttftMs + streamingDurationMs`）精准计算每轮端到端任务耗时（拆解模型推理、工具执行、超 10 秒人工等待与总步数，排除轮间阅读停顿），并支持缓存持久化与按需回填。
  - 在每条助手回复操作栏 `#N` 轮次号右侧展示轻量耗时（不带中点前缀，如 `#214  耗时10分28秒` / `#74  Took 2m 18s`，完整适配 8 种语言），悬停显示完整拆解明细；同步修复 `context-budget.js` 缓存旧 i18n 引用导致热重载或动态切换语言不刷新的问题。
- **全平台设置页字体对齐（Windows / Linux / macOS）**：
  - 增强 `syncNativeSettingsTheme()` 实时采样 Antigravity 原生字体栈、标题与控件字号及行高（`--agpa-settings-font` / `--agpa-page-title-*` / `--agpa-control-font-*`），移除硬编码 `system-ui` 与 5 处无效 `font: ... inherit` CSS 简写，修正 `text-sm` 说明文字误判，并对齐电脑操作设置页（`.agpa-cu-panel` / `.agpa-cu-summary`）在 Windows、Linux 与 macOS 上的排版与字号。
- **Google Flow（Nano Banana）生图修复、原语言提示词与模型自主回退**：
  - 修复新版 Google Flow 页面提交按钮优先级，确保输入框右下角 `→` 发送按钮始终优先于侧边栏/建议卡片（避免误点「了解生成费用」「创建集合」）；修复 macOS 下 CDP 清空失效导致的提示词拼接乱码（优先点输入框 `×` 清空按钮，并补充 `commands: ["selectAll"]` / `["deleteBackward"]`）；提交后自动校验生效状态，未提交成功时约 4 秒快速失败（`submitNotConfirmed`）而非干等 120 秒。
  - 新增 **`flow_inspect`** 与 **`flow_act`** 两个 MCP 工具（同时支持独立原生窗口与 `<webview>` 回退模式），预制生图失败时自动附带交互元素清单与自动轮转的窗口截图，让模型能直接查看界面并自主选择模式、点击按钮、等待与提取 2K 原图；daemon 启动时自动同步未改动的 `SKILL.md`。
  - 生图提示词默认保留用户发出请求的语言，不再强制翻译为英文；`formatFlowPrompt` 按中文/日文/英文自动匹配对应前缀。

## 1.28.11

- **修复 Windows 热重载/内建更新后窗口卡死**：
  - 隔离 `Client.destroy()` 中各模块销毁异常与超时，强制清理残留 `<dialog>` 与指针拦截属性；销毁 `native-workarounds.js` 时恢复被节流的原生 `requestAnimationFrame`，热重载期间保留 `__AGPAI18n` 并自动还原打开的「插件」设置页。
  - Windows `launcher.cjs --stop` 改用优雅 `stdin` 关机握手（带超时与 `taskkill /T /F` 兜底），清理 `powerMonitor` 子进程与命名管道，补充命名管道重启重试退避，并去重热重载时的冗余图标写入。
- **跨版本更新（`2.39 → 2.40+`）弹窗确认与三端重开提醒**：
  - 在 macOS、Windows、Linux 安装插件更新或触发原生「重启并更新」前弹出分平台确认框，清晰提示跨版本后需完全退出并从定制入口重新启动，点击确认后同步执行更新。
  - 为 macOS（`osascript`）与 Windows（托盘气泡）补齐与 Linux 一致的按 PID 去重桌面提醒，检测未使用调试端口启动时主动提示。

## 1.28.10

- **融合模式未登录 Gemini 即时识别与登录提示**：
  - 宿主 `<webview>` 捕获跳转至 Google 登录/授权页时立即通知侧边栏停止转圈，扩展网页内多语言未登录态检测并避免 20 次无效重试。
  - 侧边栏同步超时由 90 秒缩短为 20 秒，关闭预热时不再空转，未登录时直接展示可点击的「请登录Gemini以同步对话」提示。

## 1.28.9

- **Antigravity `2.40.0+` 双协议本地回环兼容（`http://` + `https://`）**：
  - 在 `cdp-connection.cjs`、`daemon.cjs`、`compatibility.cjs` 中同时兼容 `2.40.0+` 的 `http://127.0.0.1:<port>` 与旧版 `https://127.0.0.1:<port>`，保持严格本地回环与端口校验，修复三端升级 `2.40.0` 后守护进程停在 `service.waiting` 的问题。
- **Windows / macOS Electron 44 主进程附着容错**：
  - 重试早期 V8 Inspector 上下文竞态错误，扩宽托盘对象发现并在无托盘版本优雅降级（`tray = null`），保留窗口图标与独立 Google Flow 窗口能力；Windows 补充内置 `antigravity.png` 兜底。
- **Windows 安装默认生成桌面快捷方式**：
  - `windows/install.ps1` 默认同时在开始菜单与桌面创建 `Antigravity (customized).lnk`（提供 `-NoDesktopShortcut` 可选跳过），`windows/disable.ps1` 停用时按归属安全清理。

## 1.28.8

- **双模式外部浏览器（Playwright 扩展 + 远程调试）**：
  - 在**设置 → 浏览器 → 外部浏览器**新增推荐的 **Playwright 扩展**模式，Token 以 `0o600` 本地安全存储、按对话隔离彩色 Chrome 标签页组（`AGY·<任务>`）、支持一键打开管理页与实时连接测试；远程调试模式保活延长至 5 分钟并支持自动重连。
- **独立「插件」一级设置页与 Gemini 融合总开关**：
  - 新增顶层**插件**设置页，集中收纳插件更新（含统一 `↻` 热重载按钮）、Gemini 融合（新增总开关）、扩展能力与逐条分行的原版修复清单；精简**应用 → 启动**，将新建页用量概览开关移至**外观**。
- **上下文窗口与会话统计弹窗优化**：
  - 直接读取原生 `tokenGroups` 拆分系统 Prompt / 工具 / 规则（消除「不可用」项）；「已压缩 N 次」、使用详情与更多统计统一改为右侧展开/收起切换样式。
- **发送消息与选择卡片视口空白恢复**：
  - 扩展空白视口自动恢复至发送消息与内联选择卡片交互场景，并响应手动滚轮立即取消。

## 1.28.7

- **Google Flow（Nano Banana）独立原生窗口 2K 生图**：
  - 复用内置 Gemini 登录态在独立原生 `BrowserWindow` 运行 Google Flow，注册本地 MCP（`antigravity-plugin-google-flow`）与 Skill 路由，优先使用 Google Flow 额度并自动抓取 2K 原图按目标后缀无损落盘。
- **插件更新栏新增一键热重载按钮**：
  - 在**插件更新**旁增加热重载按钮，保留已打开的 Gemini 会话与窗口，自动同步本地源码并极速重启守护进程。

## 1.28.6

- **内置 Gemini 磁盘缓存治理与旧版组件自动清理**：
  - 放宽后台自动刷新频率并跳过闲置刷新，启动与每 6 小时自动清理过期的 HTTP/Code Cache（严守登录态文件不动）；自动清理旧版 `cua-driver` 与外部浏览器引擎目录。
- **日志轮转、内存缓存封顶与仅活跃 Subagent 角标**：
  - `helper.log` / `launcher.log` 达到 1 MB 自动单备份轮转并消除重复日志噪音；核心内存缓存增加 LRU 上限与闲置释放；右上角 Subagent 角标仅显示活跃数量，全部空闲时自动隐藏。

## 1.28.5

- **热重载与守护进程重启自愈修复**：
  - 修复 macOS `launchd` 热重载后规划语言回退英文的问题，为注入样式补齐版本标记并完善热重载后的完整运行态同步。
- **模型健康归因修正与官方服务状态监控**：
  - 将错误步骤正确归因至后端真实路由模型，消除模型健康时间线全红幽灵行；在时间线上方接入 Google Gemini / Vertex、Anthropic Claude 与 OpenAI 官方只读状态监控。

## 1.28.4

- **消除长时闲置后 Gemini 冷启动重载**：改用按会话粒度的云端新鲜度刷新，首次点击未访问会话、新建对话或顶栏切换均保持瞬时暖切。
- **Subagent 输入栏渐进式响应式排版与去重**：对齐主 Agent 渐进式双行排版并消除重复上下文圆环；基于原生 Redux 修正顶部 Subagent 计数与深浅色对比度。
- **同步上游 `v1.25.0`**：升级 Cua Driver 至 `0.73.6`，优化更新错误清理与原生上下文弹窗兼容。

## 1.28.3

- **纯文本/最终回复精准 `tok/s` 测速**：从本地 SQLite `gen_metadata` 解析官方 `time_to_first_token` 与 `streaming_duration`，修复纯文本对话与末轮回复缺失速率的问题。
- **上下文圆环阈值与对比度优化**：调整圆环预警阈值为 `70%` 黄 / `90%` 红；修复 `High` / `Extra High` 推理档位文字透明度与深浅主题配色反转，并将「自动」权限改用清晰蓝色。

## 1.28.2

- **Antigravity `2.39.0` 适配与原生汉化扩展**：适配 `2.39.0` 节日飘雪按钮与双画布、WCV 浮层遮挡属性与新版设置项图标，新增 23 条原生汉化词条。
- **真实路由模型名与全历史可横向滑动速度折线图**：只读解析本地 SQLite 后端真实路由模型名，保留全历史轮次 `#1..#N` 并修复滚动虚拟列表导致的瞬时测速尖峰。
- **Gemini 新建页预热与云端过期内容自动刷新**。

## 1.28.1

- **修复 Gemini 侧边栏单击稳定性与停靠态高亮**：停靠浏览 Gemini 时隐藏原生选中高亮，采用 `visibility: hidden` 暖驻留保持合成器在线，并修复 `lr26` 侧栏折叠误判。

## 1.28.0

- **侧边栏 Gemini 对话融合双栏模式与实时主题同步**：在左侧栏「项目」上方同步 Gemini 对话列表（支持拖拽高度、无限滚动、右键菜单、本地磁盘缓存秒显与新建页暖预热），清晰区分融合双栏与原生全屏模式，并在双模式下实时同步深色/浅色/跟随系统主题与顶栏标题。

---

> 更早版本（`1.0.0` – `1.27.2`）的完整英文变更历史请参阅 [CHANGELOG.md](CHANGELOG.md)。
