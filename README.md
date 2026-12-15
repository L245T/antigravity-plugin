<p align="center">
  <img src="assets/logos/antigravity.svg?v=1.2.1" width="84" align="middle" alt="Antigravity logo">
  &nbsp;&nbsp;
  <img src="assets/logos/gemini.png" width="58" align="middle" alt="Gemini logo">
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# 🧩 Antigravity Plugin

[![Version 1.28.14](https://img.shields.io/badge/version-1.28.14-blue)](CHANGELOG.zh-CN.md)
[![Checks](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml)
[![macOS verified](https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-blue)](macos/README.md)
[![Linux x86-64](https://img.shields.io/badge/Linux-x86--64-blue)](linux/README.md)
[![Windows 11 x64](https://img.shields.io/badge/Windows-11%20x64-blue)](windows/README.md)
[![Unofficial](https://img.shields.io/badge/Google-unofficial-lightgrey)](NOTICE.md)
[![License 0BSD](https://img.shields.io/badge/license-0BSD-blue)](LICENSE)

面向**macOS（Apple Silicon `arm64`与Intel `x64`）、Linux x86-64与Windows 11 x64**上Google Antigravity桌面应用的开源跨平台增强插件（衍生自[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)，现作为独立仓库维护）。使用前需先单独安装官方Antigravity应用——本插件**绝不修改**官方程序包体、代码签名或对话数据库。

> [!NOTE]
> - **即将发布版本预声明（Upcoming `v1.29.0`）**：当前 `main` 分支已合入 `v1.29.0` 全部源码，包含全新**跨平台独立原生 3D/2D 桌面宠物**（源码位于 [`native/pet/`](native/pet/)，支持 macOS / Windows / Linux 六架构独立可执行文件）、**Google 流光动效与主题色多 Agent / 后台任务顶栏角标**、**独立「桌面宠物」设置页与原生滚动条对齐**、**Google Flow 防空转自动补催**及 **Antigravity `2.40.1+` 兼容与热重载实时状态同步**。目前 macOS 通用二进制已完成签名与 Apple 公证，待 Windows 开源代码签名（用于通过 Windows 11 智能应用控制/SmartScreen）就绪后即正式发布 `v1.29.0` Release；本机开发者已可直接从源码体验。
> - 全部共享UI增强、三语全链路汉化、Gemini后台预热、Redux MCP检测修复与启动自安装/增量同步均已移植并适配**macOS、Linux与Windows**三端。其中**macOS**已完成实机全量验证，**Linux与Windows**已完成全量自动化单测与CI校验，欢迎在实机环境验证反馈。
> - 本项目为独立开源项目，与Google无隶属或背书关系。Antigravity与Gemini名称及商标归Google所有，详见[NOTICE](NOTICE.md)。

## 🖥️ 平台说明

| 平台 | 使用指南 | 状态 |
| --- | --- | --- |
| 🍎 macOS（Apple Silicon `arm64`与Intel `x64`） | [macOS使用指南](macos/README.md) | **已实测通过**(macOS + Antigravity 2.40.1) |
| 🐧 Linux x86-64 | [Linux使用指南](linux/README.md) | **已移植并通过单测**（全套共享增强 + `linux/bootstrap.cjs`与`linux/start.sh`） |
| <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64 | [Windows使用指南](windows/README.md) | **已移植并通过单测**（全套共享增强 + `windows/bootstrap.cjs`与`windows/start.ps1`） |

## 🛡️ 架构与合规边界

<p align="center">
  <img src="docs/images/architecture.zh-CN.svg" alt="Electron双进程信任边界与受控交互拓扑" width="100%">
</p>

- **零包体修改、零流量代理**：官方Electron安装包、`app.asar`、安全Fuses、系统数字签名、账号凭据与会话数据库100%保持原版；所有对话与额度请求均由官方客户端加密直连Google云端，不经过任何代理或第三方服务。
- **仅限本机回环(`127.0.0.1`)的受控接口**：插件通过`ELECTRON_RUN_AS_NODE=1`作为独立进程运行；渲染层仅通过Chromium CDP附着校验通过的原生主窗口（9项白名单JSON绑定，内嵌Gemini `<webview>`与预览`<iframe>`零特权隔离）；主进程图标同步仅在启动瞬间通过`--inspect=127.0.0.1:0`附着后立刻关闭端口。
- **可逆界面汉化与官方规则同步**：原生界面汉化采用白名单过滤（跳过用户对话、代码块与输入框）并由`WeakMap`记录原文，切回英文或停用即无损还原；思考步骤规划语言与可选的首轮对话标题同步拆分为两个独立开关，通过原子写入官方`~/.gemini/GEMINI.md`中的`<!-- agpa-planning-language -->`隔离标记块原生引导模型输出（规划语言同步默认开启且零额外工具耗时，标题自动同步默认关闭），关闭开关即精准剥离。

## 🔀 与原始上游(`Riccardo-Vecchi/antigravity-plugin`)的区别与核心增强

本项目源自[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)，在保留兼容上游关键修复的基础上独立演进。以下共享增强功能均覆盖**macOS、Linux与Windows**三端（macOS底层适配位于`macos/`）：

| 模块 | 原始上游(`Riccardo-Vecchi/antigravity-plugin`) | 本项目(`L245T/antigravity-plugin`) |
| --- | --- | --- |
| **macOS平台支持** | 近期加入实验性macOS支持 | 经完整实机验证的macOS适配层(`macos/`)：用户级LaunchAgent后台守护与开机自启、Dock与单色模板菜单栏图标同步、独立自安装`.app`/`.dmg`打包、Chrome DevTools MCP自动发现、通用架构`cua-driver`(`arm64`+`x64`)及Unix Socket 104字节路径兼容 |
| **启动自安装与源码增量同步** | 每次更新代码都需手动重跑安装脚本 | 抽取跨平台`common/bootstrap-core.cjs`内核，配合`macos/bootstrap.cjs`、`windows/bootstrap.cjs`、`linux/bootstrap.cjs`实现启动时SHA-256内容比对增量同步、防降级保护、macOS独立自安装`.app`以及三端`--source-sync` / `-SourceSync` |
| **电脑操作与Redux MCP修复** | 旧版React Context检测 | 同步Cua Driver 0.73.6（含macOS通用架构`cua-driver mcp --direct`与辅助功能/录屏系统设置快捷按钮）；全平台修复Antigravity 2.36.0+新版Redux(`mcpServerStatesApi`)检测卡Pending问题 |
| **原生分组UI与响应式排版** | 偏暗色自定义卡片样式 | 左侧设置新增独立**插件**一级面板（收纳插件更新/热重载、Gemini融合、扩展能力、原版兼容与修复四大卡片，`应用 → 启动`精简为纯启动2项）；全部插件设置动态同步原生`.agy-card`圆角、内边距与对称开关滑块；统一`28px`输入框按钮高度与窄面板双行自适应响应式布局（`+`·🐝·上下文环·动态速率码表 ↔ 模型·蓝色「自动」/全显色无边框权限·语音·发送）；修复`High`/`Extra High`浅/深色对比度；Subagent专属渐进式精简输入栏与标题栏**仅活跃子代理数量角标**；兼容2.38/2.39原生模型图标去重与**Orchestrator + Executor双分区**弹簧档位滑块；重构扁平**上下文窗口**（`70%`黄/`90%`红、原生`tokenGroups`精准明细无`不可用`、已压缩轮次/使用详情/更多统计统一右侧纯文字旋转箭头折叠）与**会话统计**浮卡，并显示`#N`精确轮次标识 |
| **本地用量概览、官方状态与完整仪表盘** | 仅侧边栏配额弹窗 | 新建页问候区下方居中展示极简**本地用量概览卡片**（6项KPI、正方形活跃热力图、按语言具象化的名著换算如《红楼梦》、一键折叠、矮窗口自动隐藏保护输入框、可在**设置 → 外观**开关）；点击侧边栏**查看用量**打开**完整53周用量仪表盘**（概览/请求/错误/配额、接入**官方服务状态监控**与修复后按筛选联动的模型健康时间线，支持标题栏返回关闭，悬停仍展示极简配额浮卡）；基于纯文本/最终回复`gen_metadata`提供精准3秒瞬时`tok/s`刷新、`0–110 tok/s`中性动态码表与可横向滑动全历史真实后端路由折线图 |
| **Gemini侧边栏融合与主题同步** | 仅支持整窗切换，首次点击冷启动；固定顶部留白且不随客户端变色 | 新增**侧边栏Gemini对话同步与融合双栏模式**（支持在**设置 → 插件 → Gemini融合**一键开关总开关，关闭后左侧栏不显示Gemini对话；独立可折叠区块、默认3条高度+可拖拽记忆分隔线、无限滚动加载、右键/三点菜单置顶重命名删除、磁盘`0o600`缓存秒显+启动转圈刷新与静默后台自动刷新、新建页静默暖驻留防冷启动与「首次加载可能比较久…」提示、长时闲置/旧会话点击自动拉取云端最新内容且保护草稿、WCV内置浏览器浮层遮挡适配、顶部标题栏同步当前对话名、保留新建页渐变光晕与模型选择器）；顶栏按钮与左侧栏清晰分离**原生全屏Gemini**与**融合双栏**，双模式均支持**深色/浅色/自适应主题实时同步**与**双向自动聚焦输入框** |
| **Google Flow（Nano Banana）2K生图** | 无 | 在**设置 → 插件 → 扩展能力**开启后自动注册本地MCP（`antigravity-plugin-google-flow`）与Skill路由，让Agent优先消耗Google Flow额度而非Antigravity生图额度；默认沿用用户原语言提示词，复用内置Gemini登录态在独立原生窗口运行，预制提交自动校验并快速失败，遇界面改版或异常可自动附带截图与元素快照交由模型通过`flow_inspect`/`flow_act`自主选按钮并抓取2K原图无损落盘 |
| **双模式外部浏览器** | 仅远程调试直连（空闲易断开重弹窗） | 支持**Playwright扩展（推荐）**与**远程调试**双模式一键切换：Playwright模式一次配置Token即可按需自动直连、免反复弹窗授权、按对话自动隔离彩色Chrome标签页组（`AGY·<任务>`）并支持一键打开管理页与实时连接测试；远程调试模式支持5分钟滑动保活与自动重连 |
| **全链路i18n与原生界面汉化** | 仅插件控件跟随`<html lang>`，无语言选择器且不汉化原生界面 | 原生下拉语言选择（跟随系统/简体中文/繁體中文/English），默认优先系统语言；零闪烁同步直译**885+条Antigravity原生文案**（涵盖2.38/2.39新版**环境/网络密钥/环境变量**、**API密钥**、**Agent表情**、**侧边追问**、**原生Computer Use权限**、实时计时器、40+组步骤动作词、悬停提示、内置`/`与`@`菜单、用量弹窗与插件标签）；拆分**同步Agent规划语言**（零首轮耗时且热重载不丢失）与可选的**自动同步新对话标题**两个独立开关（兼容Windows CRLF） |
| **缓存治理、内存裁剪与日志轮转** | 无自动清理，缓存与日志长期累积 | 自动定期清理`persist:agpa-gemini`过期HTTP Cache与Code Cache；启动时自动裁剪旧版本`cua-driver`与外部浏览器引擎目录；守护进程启动日志自动截断轮转并消除重复噪音；`transcript`/`viewer`/`library`内存缓存实施LRU封顶与非活跃闲置回收 |
| **可选原版问题修复与电池省电** | 无 | 跨三端在**设置 → 插件 → 原版兼容与修复**独立提供**修复原版已知界面问题**与**修复原版已知功能问题**可逆开关（逐条分行展示修复清单并遵循[3+1退场策略](docs/NATIVE_WORKAROUNDS.md)）：涵盖macOS大图预览顶栏可点、确认/选择卡收起及发送消息后视口上移空白恢复、侧边栏右键菜单接管（2.39.0仍保持启用）、雪脊右击才显露`隐藏飘雪`（兼容2.39.0 `holiday-frost-dismiss-button`与双节日画布）、排队模式下模型提问（`ask_question`）防误取消与防插队；另在**设置 → 外观**提供**使用电池时启用动画省电**（原生OS电源检测，电池限频30 FPS且失焦静帧暂停） |
| **独立原生 3D/2D 桌面宠物（`v1.29.0` 预声明）** | 无 | 纯原生零三方依赖独立可执行文件（源码位于 [`native/pet/`](native/pet/)：macOS Swift+Metal 4×MSAA、Windows C++20+D3D11+DirectComposition、Linux C++20+X11/EGL/GLES3）；提供 3 款 Google 四色 3D 原创宠物（星拱灵/流光灵珠/莫比乌斯环）、侧视角↔Gemini 双视角、最多 10 颗顺时针子代理伴星、外接高刷 3D ↔ 离电 2D 像素 0.72s 降维动画与空闲 `0 Draw/s` 休眠、多窗口优先级编排与单窗口常驻完成/审批/报错气泡、独立「设置 → 桌面宠物」原生设置页与热重载中途即时状态同步 |
| **Google 流光动效与后台任务角标（`v1.29.0` 预声明）** | 无 | 透明 Gemini 流光胶囊（0.3s 持续悬浮触发）、Google Flow 2K 生图状态横幅、顶栏主题色 **Subagent** 与 **后台任务**双角标（基于 `agentStateProvider` 无需展开弹框即可实时检测后台任务数量，激活时持续主题色流光并阻止未结束后台任务时误判会话完成） |
| **一键热重载、独立三端自动更新与三语文档** | 仅英文文档，更新器指向原仓库 | 独立`L245T/antigravity-plugin`更新器，同时构建`darwin-universal`、`linux-x64`、`win32-x64`更新包；插件更新栏新增**一键热重载**（保留Gemini登录态与窗口快速重载插件/本地源码并自愈运行态与样式）；配齐以简体中文为主的**简体中文 / English / 繁體中文**全套三语文档 |

## ✨ 核心功能

- **侧边栏Gemini对话融合 + 新建页静默预加载 + 全模式主题同步**：在Antigravity左侧栏`项目`上方独立同步**Gemini对话**（默认3条高度、底部可拖拽调节并持久化、支持无限滚动与悬停/静默后台自动刷新、右键打开/置顶/重命名/删除、磁盘缓存启动秒显并转圈同步）；点击左侧栏对话进入**融合双栏模式**（隐藏右侧重复边栏与「下载应用」，完整保留新建页渐变光晕、模型选择器与顶栏`Gemini / 对话名`），点击右上角**Gemini**按钮或快捷键（默认`Ctrl+Alt+G`）进入**原生全屏Gemini**；启动默认静默预加载新建对话页（`https://gemini.google.com/app`），长时闲置或重访旧会话时自动拉取云端最新内容（不转圈且保护未发送草稿），冷启动未完成时浮出「首次加载可能比较久…」，且双模式均实时同步Antigravity深色/浅色/自适应主题并适配2.39.0 WCV内置浏览器遮挡。
- **插件+原生界面双层零闪烁i18n（简中/繁中/英文）**：在**设置 → 外观 → 语言**通过下拉框切换，默认跟随系统语言；安全同步汉化插件控件（含用量弹窗与设置页插件标签）与885+条Antigravity原生设置页（含2.38/2.39**环境/网络密钥/环境变量**、**API密钥**、**Agent表情**、**侧边追问**与**原生Computer Use权限**）、权限弹窗、快捷键、侧边栏、实时计时器、步骤动作词、悬停提示与内置`/`、`@`菜单（切回英文可无损还原），并拆分**同步Agent规划语言**（默认开启、零首轮延迟）与**自动同步新对话标题**（默认关闭）两个独立开关。
- **可选「修复原版已知界面/功能问题」与电池省电**：位于**设置 → 插件**（逐条分行展示清单）与**设置 → 外观**（可随时独立开关），涵盖macOS大图预览顶栏可点、确认/选择卡收起及发送消息后视口上移空白修复、侧边栏右击菜单接管（2.39.0仍保持启用）、雪脊右击才显露`隐藏飘雪`（适配2.39.0 `holiday-frost-dismiss-button`与双节日画布）、排队模式下模型提问防误取消与防插队，以及基于系统原生电源API的电池动画省电。[问题版本追踪与3+1退场策略](docs/NATIVE_WORKAROUNDS.md)。
- **可选电脑操作（Computer use，Cua Driver 0.73.7）**：支持**整个桌面**或**选定的应用**白名单授权，内置SHA-256校验、7项连接自检、Redux MCP检测修复与macOS系统权限一键直达。[电脑操作指南](docs/COMPUTER_USE.md)。
- **双模式外部浏览器(External browser)**：支持**Playwright扩展（推荐，一次配置Token按需直连、免反复弹窗授权、按对话自动隔离`AGY·<任务>`标签页组并内置实时连接测试）**与**远程调试模式（自动发现Chrome/Brave/Edge/Vivaldi/Opera/Chromium并通过`chrome-devtools-mcp`直连保活）**，完整复用已有登录态。[外部浏览器指南](docs/BROWSER_USE.md)。
- **模型、双区推理深度、Subagent与多Agent增强**：兼容Antigravity 2.38/2.39原生模型图标去重与Orchestrator管理/旧快捷键迁移，精简模型选择器（自动分组细线、收藏/隐藏/排序/快捷键）、**Orchestrator + Executor双分区**苹果物理弹簧拖动吸附思考档位选择器（2~5+档自适应、修复浅/深色模式对比度、静默双向同步`设置 → 模型`、按模型记忆档位）、窄输入面板双行响应式自适应排版、蓝色「自动」/全显色无边框权限按钮、Subagent窗口精简渐进式输入栏与顶部**仅活跃子代理数量角标**，以及🐝 **Swarm** / 🚀 **Boost** / **Teamwork**一键切换。
- **本地用量仪表盘、官方状态监控、实时码表与上下文窗口**：新建页居中展示极简**本地用量概览卡片**（6项KPI、正方形活跃热力图、本地化名著换算、矮窗口自动隐藏保留输入框），点击侧边栏**查看用量**直达**完整53周用量仪表盘**（含接入**官方服务状态监控**、筛选联动的模型健康时间线、请求/错误/配额分页，支持标题栏返回关闭，悬停弹出配额浮卡）；输入框左侧提供纯圆环**上下文窗口**指示器（`70%`黄/`90%`红合理预警阈值，支持**接管原生上下文指示器**并自动同步各模型与思考档位上限、保留对话内压缩标记与`#轮次`跳转芯片及一键插入`/compact`）与基于纯文本/最终回复`gen_metadata`的3秒实时`0–110 tok/s`中性动态码表，点击展开**全历史可横向滑动会话统计折线图**（按真实对话轮次`#1..#N`记录，并只读解析本地SQLite路由后真实后端模型名如`gemini-4-neon-r`）；并在每条助手回复操作栏时间戳旁展示`#N`精确对话轮次与单轮任务耗时（悬停查看模型/工具/等待/步数拆解）。[上下文窗口说明](docs/CONTEXT_BUDGET.md)。
- **离线资料库、项目图标、侧边栏模式与缓存/内存治理**：内置**资料库(Library)**支持图片、PDF、Office、Markdown、音视频、HTML与3D模型纯本地离线预览（[详情](docs/LIBRARY.md)）；支持自定义项目图标/Emoji/颜色（同步覆盖侧边栏、选择器与项目设置文件夹图标）；支持展开、紧凑与悬停展开侧边栏；后台自动执行Gemini磁盘HTTP/Code Cache清理、旧版驱动与浏览器引擎清理、日志轮转降噪及非活跃内存LRU回收。
- **Google Flow（Nano Banana）共享登录态2K生图**：在**设置 → 插件 → 扩展能力**开启后，自动注册本地MCP（`antigravity-plugin-google-flow`）与Skill路由，引导Agent优先消耗Google Flow额度而非Antigravity生图额度；默认保留用户原语言提示词，复用内置Gemini登录态在独立原生窗口运行，支持预制快速生图并在界面变化或提交异常时自动附带现场快照/截图，交由模型通过`flow_inspect`与`flow_act`自主选控件、等待并拉取2K原图按目标后缀（`.png`/`.jpg`/`.webp`）无损落盘。
- **独立原生 3D/2D 桌面宠物（Upcoming `v1.29.0`，源码位于 [`native/pet/`](native/pet/)）**：三端纯原生独立可执行文件（macOS [`pet-macos/`](native/pet/pet-macos/) Swift+Metal、Windows [`pet-windows/`](native/pet/pet-windows/) C++20+D3D11、Linux [`pet-linux/`](native/pet/pet-linux/) C++20+X11/GLES3 与共享核心 [`pet-common/`](native/pet/pet-common/)），零三方依赖；内置 3 款 Google 四色 3D 宠物（**星拱灵 / 流光灵珠 / 莫比乌斯环**），支持侧视角↔Gemini 双视角切换、最多 10 颗顺时针子代理伴星、无闪烁连续角速度插值、`>60 tok/s` 高速输出与完整对话轮次结束识别、多窗口状态编排（10 秒跨窗口播报 + 单窗口常驻完成/审批/报错气泡 + 点击拉起主窗口）、外接高刷 3D ↔ 离电 2D 像素 0.72s 降维过渡与 `0 Draw/s` 空闲休眠，并配备独立的原生「**设置 → 桌面宠物**」页面（真实 Metal 渲染外观图标 + 热重载中途即时同步）。
- **Google 流光动效、主题色后台任务角标与原生体验对齐（Upcoming `v1.29.0`）**：新增透明 Gemini 流光胶囊（0.3s 持续悬浮触发）、Google Flow 生图状态横幅（「正在通过Google Flow生成图片中……」），以及顶栏主题色 **Subagent** 与 **后台任务**双角标（直接订阅 `agentStateProvider` 实时检测运行中后台任务且支持离电节流流光，并阻止存在活跃后台任务时提前结束对话展示）；同步优化右侧悬浮面板视觉与汉化、100% 复用 Antigravity 原生设置滚动条容器、升级 Google Flow 预制动作防纯文字空转自动补催。
- **独立插件设置面板、动态图标、开机自启、一键热重载与自动更新**：新增**设置 → 插件**独立一级面板集中管理插件更新、Gemini融合总开关、扩展能力与原版修复；支持固定或随视图动态切换的应用与托盘图标（macOS提供单色模板菜单栏图标）、桌面开机自启、**一键热重载**（保留Gemini会话极速重载插件与本地源码并自愈规划语言/样式状态）、三端启动自同步与安全校验更新。[插件更新说明](docs/UPDATES.md)。

## 📸 界面预览

<table width="100%">
  <tr>
    <th width="50%">增强后的Antigravity主界面</th>
    <th width="50%">同窗口内嵌Gemini视图</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/antigravity-demo.png?v=1.22.0" width="560" alt="紧凑侧边栏、Swarm模式与推理深度滑块"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/gemini-demo.png" width="560" alt="同窗口内嵌Gemini页面"></td>
  </tr>
  <tr>
    <th width="50%">应用与托盘图标设置</th>
    <th width="50%">启动视图与开机自启</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/preferences.png" width="560" alt="固定或动态应用图标设置"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/startup.png" width="560" alt="启动视图与开机自启设置"></td>
  </tr>
  <tr>
    <th width="50%">离线资料库（3D/文档预览）</th>
    <th width="50%">电脑操作(Computer use)</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/library.png?v=1.10.1" width="560" alt="资料库交互式3D模型预览"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/computer-use.png?v=1.11.0" width="560" alt="电脑操作访问范围与自检界面"></td>
  </tr>
</table>

## 🚀 安装指南

### 🍎 macOS（Apple Silicon与Intel）

请先安装最新版官方[Antigravity for macOS](https://antigravity.google/download)。运行时直接复用Antigravity内置Electron Node环境，无需单独安装Node.js。

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

- **后续启动**：通过Spotlight(`Cmd+Space`)或`~/Applications/Antigravity (Customized).app`打开**Antigravity (Customized)**，或在终端运行`./macos/start.sh`。
- **启动自动同步本地源码**：安装时附加`./macos/install.sh --source-sync`，此后更新代码只需重开`Antigravity (Customized).app`即可自动增量同步，无需手动重跑安装脚本。
- **停用插件助手**：运行`./macos/disable.sh`（完整保留个人偏好与Gemini登录态）。
- 更多配置（自定义应用路径`--app-path`、独立`.app`/`.dmg`打包、系统权限说明）请参阅[macOS指南](macos/README.md)。

### 🐧 Linux x86-64

请先安装最新版官方Antigravity AppImage与Node.js 22+。

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

- **启动自动同步**：运行`./linux/install.sh --source-sync`后，使用`~/.local/share/antigravity-plugin/linux/start.sh`启动即可在每次启动时按变更自动同步运行时；也可直接从源码/解压目录运行`./linux/start.sh`完成首次自安装并启动。
- **停用插件助手**：运行`./linux/disable.sh`。详见[Linux指南](linux/README.md)。

### <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64

请先安装最新版官方Antigravity Windows x64应用（运行时直接复用应用内置Electron Node，无需另装Node.js）。

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

- **启动自动同步**：安装时附加`-SourceSync`（`.\windows\install.ps1 -SourceSync -Launch`），此后从开始菜单打开**Antigravity (customized)**即会在启动前自动检测并同步本地仓库改动；也可直接运行`.\windows\start.ps1 -Launch`便携自安装启动。
- **停用插件助手**：运行`%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`。详见[Windows指南](windows/README.md)。

## 📚 完整文档

- [macOS使用指南](macos/README.md) · [English](macos/README.en.md) · [繁體中文](macos/README.zh-TW.md)
- [Linux使用指南](linux/README.md) · [English](linux/README.en.md) · [繁體中文](linux/README.zh-TW.md)
- [Windows使用指南](windows/README.md) · [English](windows/README.en.md) · [繁體中文](windows/README.zh-TW.md)
- [电脑操作(Computer use)指南](docs/COMPUTER_USE.md) · [English](docs/en/COMPUTER_USE.md) · [繁體中文](docs/zh-TW/COMPUTER_USE.md)
- [外部浏览器(External browser)指南](docs/BROWSER_USE.md) · [English](docs/en/BROWSER_USE.md) · [繁體中文](docs/zh-TW/BROWSER_USE.md)
- [配置与使用参考](docs/CONFIGURATION.md) · [English](docs/en/CONFIGURATION.md) · [繁體中文](docs/zh-TW/CONFIGURATION.md)
- [原版已知问题追踪与退场策略](docs/NATIVE_WORKAROUNDS.md) · [English](docs/en/NATIVE_WORKAROUNDS.md) · [繁體中文](docs/zh-TW/NATIVE_WORKAROUNDS.md)
- [上下文窗口与Token预算](docs/CONTEXT_BUDGET.md) · [English](docs/en/CONTEXT_BUDGET.md) · [繁體中文](docs/zh-TW/CONTEXT_BUDGET.md)
- [离线资料库(Library)说明](docs/LIBRARY.md) · [English](docs/en/LIBRARY.md) · [繁體中文](docs/zh-TW/LIBRARY.md)
- [插件更新与回滚机制](docs/UPDATES.md) · [English](docs/en/UPDATES.md) · [繁體中文](docs/zh-TW/UPDATES.md)
- [隐私与数据边界](docs/PRIVACY.md) · [English](docs/en/PRIVACY.md) · [繁體中文](docs/zh-TW/PRIVACY.md)

## 🛠️ 开发与验证

`common/`包含跨平台运行时、多语言词库、同步内核与UI控制器；`macos/`、`linux/`、`windows/`包含各平台适配器、启动引导器与脚本；`common/distribution.json`定义部署文件清单。运行`node --test tests/*.test.cjs`可执行自动化测试。详见[贡献指南](CONTRIBUTING.md)与[开发文档](docs/DEVELOPMENT.md)。

## 📜 开源许可与致谢

本项目最初衍生自[Riccardo Vecchi](https://github.com/Riccardo-Vecchi/antigravity-plugin)的开源项目，现已解除Fork关系并作为独立仓库持续维护，面向macOS、Linux与Windows三端提供深度增强。集成代码遵循[0BSD](LICENSE)许可协议；Google相关品牌资产不在开源许可范围内，详见[NOTICE](NOTICE.md)。

### 社区与上游致谢

本项目承袭原始上游开源仓库的架构基础，并在新建页本地统计概览、53周用量热力图、模型健康时间线、实时吞吐速率(`tok/s`)浮卡以及Antigravity 2.0中文界面本地化覆盖等方面参考了社区项目的功能设计与交互理念（本仓库内新增的全部UI、动效与统计代码均按Antigravity原生极简风格与严格只读边界独立实现）：

- [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)：原始上游项目架构、跨平台基础与核心集成能力
- [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)：本地用量看板、53周热力图、上下文/缓存与吞吐监控理念及界面本地化覆盖参考
- [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style)：新建页本地用量概览卡片与紧凑Token HUD交互设计参考
