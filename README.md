<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  给 Google Antigravity 桌面端补齐日常顺手功能的桌面插件，不改官方安装包、签名和本地数据库。
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="CHANGELOG.zh-CN.md"><img src="https://img.shields.io/badge/version-2.1.0-2563eb?style=flat-square" alt="Version 2.1.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#安装">安装</a> ·
  <a href="#主要功能">主要功能</a> ·
  <a href="#桌面宠物">桌面宠物</a> ·
  <a href="#工作原理与边界">工作原理</a> ·
  <a href="#专题文档">专题文档</a>
</p>

---

Antigravity 本身很好用，但日常重度使用时会缺几件顺手的东西：没有多语言界面、长会话看不到上下文占比和实时生成速度、拔掉电源时全屏毛玻璃和动画掉电很快、开多窗口跑任务时容易忘掉哪个窗口在等审批。

这个项目通过本机回环调试通道（`127.0.0.1`）在运行时挂接这些扩展。官方的 `app.asar`、Electron 安全开关和会话数据库一概不碰；设置里有一个总开关，随时可以关掉恢复原样。

> 独立开源项目，和 Google 没有隶属或背书关系（见 [NOTICE.md](NOTICE.md)）。使用前需要先安装官方 [Google Antigravity 桌面客户端](https://antigravity.google/download)。

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="首页本地用量概览卡片与输入栏" /><br /><sub>首页本地用量概览与输入栏</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="设置 → 插件总览页" /><br /><sub>独立「设置 → 插件」页面</sub></td>
  </tr>
</table>

## 安装

macOS 和 Windows 直接复用 Antigravity 自带的 Electron Node 运行时，不需要单独装 Node.js；Linux 需要本机有 Node.js 22+。完整步骤与参数说明见 [macOS](macos/README.md) · [Windows](windows/README.md) · [Linux](linux/README.md)。

<details>
<summary>展开查看 macOS / Windows 11 / Linux 安装与停用命令</summary>

<br />

### macOS（Apple Silicon & Intel）

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

装完后请用 `Antigravity (Customized).app` 启动（直接点原版 `Antigravity.app` 不会开本机调试端口，插件不会挂载）。如果平时跟着源码更新，装的时候加 `--source-sync`，后面拉完代码重开或点「热重载」就会自动同步。停用跑 `./macos/disable.sh`。详见 [macos/README.md](macos/README.md)。

### Windows 11（x64 & ARM64）

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

装完后从开始菜单或桌面的 `Antigravity (customized)` 打开；源码跟随同步加 `-SourceSync`。停用跑 `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`。详见 [windows/README.md](windows/README.md)。

### Linux（x86-64 & ARM64）

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

停用跑 `./linux/disable.sh`。详见 [linux/README.md](linux/README.md)。

</details>

## 桌面宠物

桌面宠物是一个完全独立的原生进程（macOS 用 Swift + Metal，Windows 用 C++20 + D3D11，Linux 用 C++20 + X11/EGL/GLES3），不占主窗口渲染线程。下面四个动画直接由本机 Metal 引擎逐帧录屏生成：

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="反重力拱实机 Metal 渲染" /><br />
      <strong>反重力拱（Prism）</strong><br />
      <sub>思考态 + Subagent 四芒星伴星</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="双子星芒实机 Metal 渲染" /><br />
      <strong>双子星芒（Gemini Spark）</strong><br />
      <sub>高速输出（&gt;60 tok/s）顺时针旋转</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="流光灵珠实机 Metal 渲染" /><br />
      <strong>流光灵珠（Ferro）</strong><br />
      <sub>输出态磁流波纹</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="莫比乌斯环实机 Metal 渲染" /><br />
      <strong>莫比乌斯环（Mobius）</strong><br />
      <sub>悬浮旋转与脉动核心</sub>
    </td>
  </tr>
</table>

- **跟住状态，少切窗口**：待命时停在桌面角落且 `0 Draw/s` 休眠；思考、高速输出、等审批、完成或报错时自动切换动画与气泡。出现审批/完成/报错常驻气泡时，**单击桌宠**直接把对应窗口拉到前台并清掉提醒；平时**双击**也能唤起活跃会话。
- **子代理伴星**：跑 Subagent 时会有小四芒星从本体飞出绕行（最多 10 颗，带独立倾角和速度），任务结束落回本体并触发回弹。
- **拔电自动降 2D**：插电跑 3D，切到电池自动换成 8fps 像素 2D，全屏看视频或演示时自动避让；外观和供电模式都能在 **设置 → 桌面宠物** 里手动指定。
- **首次引导**：默认开启，如果本机还没装桌宠程序，启动完会弹一次安装框，点一下即可拉取对应架构的签名二进制。

## 主要功能

### 8 语种界面与思考翻译

- 在 **设置 → 外观 → 语言** 支持跟随系统，以及 `English`、`简体中文`、`繁體中文`、`日本語`、`한국어`、`Español`、`Français`、`Deutsch` 共 8 种语言。
- 界面翻译在渲染层用 `WeakMap` 记原文，切回英文或关插件立刻还原；检测到官方自带 i18n 时会自动退让，不重复翻译。
- 可选在 `~/.gemini/GEMINI.md` 里插入带标记的规则块，让 Agent 的计划和步骤摘要跟着界面语言走（关掉即删，不碰你自己的规则）。
- 展开思考过程时可按段走 Google Translate 自动翻译，不消耗 Gemini 模型额度；主进程内置并发队列、分段合并和 429/403 退避，避免长思考被限流，每块都能点「译」看原文。

### 上下文、速度与本地用量

- **输入栏 HUD**：输入框左侧增加上下文占用圆环（`70%` 黄、`90%` 红，点击看明细并可一键填入 `/compact`）和 3 秒瞬时 `tok/s` 码表（支持 32MB+ 长对话降级解析，点击看整场会话按轮次折线图）。
- **窄窗口模型名缩写**：不管是旧命名还是改名后的 `Gemini Neon`、`Gemini Helium`，窗口变窄时优先省掉厂商前缀保留完整型号和档位，不再截成 `Gem... High`。
- **模型选择器与思考滑块**：保留原版模型排序和刷新按钮位置，只补厂商图标、分组细线和 **Orchestrator + Executor 双分区**思考档位滑块。
- **本地用量看板**：新建页放一张紧凑概览卡（窗口高度低于 550px 自动收起），点侧边栏 **查看用量** 进 53 周完整看板，模型健康时间线会自动跟进新上线模型。详见 [docs/CONTEXT_BUDGET.md](docs/CONTEXT_BUDGET.md)。

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="模型选择器与思考档位滑块" /><br /><sub>模型选择器与思考档位</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="上下文窗口明细浮卡" /><br /><sub>上下文窗口明细</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="会话统计与实时速率折线图" /><br /><sub>会话统计与实时速率</sub></td>
  </tr>
</table>

### 离电省电模式

笔记本拔掉电源后，在 **设置 → 插件 → 省电设置**（默认开启）下会自动做三件事：

1. 把全站重度 `backdrop-filter` 毛玻璃换成原生实体卡片底色，减轻 GPU 合成压力；
2. 停掉 60fps 扫光和无休止脉冲动画，同时把侧边栏/步骤清单的 2×2 点阵和「正在工作」文字换成 **2.2Hz 纯 CSS 步进跑马灯与步进省略号**，省电又不至于以为界面卡死；
3. 复用 30fps / 失焦暂停的飘雪画布节流，把桌宠空闲轮询和几个后台检查的周期拉长。

### Gemini 融合（实验性）

- 在 **设置 → 插件 → Gemini 融合**（已标注实验性功能，随 Gemini 网页改动可能需跟进适配）开启后，左侧栏会同步你的 Gemini 对话历史，支持本地加密缓存秒显、拖拽调高、无限滚动与右键置顶、改名、删除；有权限的账号会自动显示 **Gemini Agent** 入口。
- 融合双栏与右上角全屏 Gemini 共用同一个后台预热窗口和独立登录态，切换几乎无等待，并自动跟随 Antigravity 切换浅色/深色主题。

### Google Flow全模态创作（图片 / 视频 / Lyria 4音乐）

- 在 **设置 → Google Flow** 提供图片、视频与音乐三模态独立开关，自动注册本地`antigravity-plugin-google-flow` MCP与Skill。复用共享网页端登录态，支持2K原图/参考图编辑、首尾帧/图生视频与`www.flowmusic.app`（Lyria 4）原生生音乐，内置点数审批确认、双独立隐藏静音槽位防并发冲突与持久化资产版本账本。

### 环境配置、电脑操作、外部浏览器、资料库与原版修复

- **环境配置**：在 **设置 → 环境配置** 一站式检测并安装插件依赖，清晰区分外部浏览器「Playwright扩展」与「远程调试」互斥模式。详见 [docs/ENVIRONMENT_SETUP.md](docs/ENVIRONMENT_SETUP.md)。

- **电脑操作（Computer Use）**：在 **设置 → 电脑操作** 一键拉取经 SHA-256 校验的 Cua Driver `0.85.0`，可选「整个桌面」或「选定应用白名单」。详见 [docs/COMPUTER_USE.md](docs/COMPUTER_USE.md)。
- **外部浏览器**：支持 Playwright 扩展（按任务分彩色标签页组）和远程调试（CDP）两种模式，直接复用你平常登录好的浏览器。详见 [docs/BROWSER_USE.md](docs/BROWSER_USE.md)。
- **离线资料库（Library）**：在侧边栏集中查看对话生成和上传的文件，支持图片、PDF、Office、Markdown、音视频和常见 3D 模型本地离线预览。详见 [docs/LIBRARY.md](docs/LIBRARY.md)。
- **原版已知问题临时修复**：在 **设置 → 插件 → 原版兼容与修复** 提供可逆开关，修补 macOS 预览顶栏拖动遮挡、右键菜单无法汉化、悬停误触「隐藏飘雪」、后台任务未结束提前出操作栏等问题，遵循官方修复后 3 版观察、第 4 版移除的退场规则。详见 [docs/NATIVE_WORKAROUNDS.md](docs/NATIVE_WORKAROUNDS.md)。

## 工作原理与边界

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.zh-CN.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.zh-CN.svg" />
    <img src="docs/images/architecture-v2-light.zh-CN.svg" alt="双进程架构与信任边界" width="100%" />
  </picture>
</p>

- **不碰官方包体**：官方二进制、`app.asar`、Electron Fuses、数字签名和会话数据库保持只读原样。
- **不代理网络**：所有登录、对话、配额请求仍由 Antigravity 直连 Google，插件不设代理也不中转流量。
- **仅限本机回环**：后台守护进程通过 `ELECTRON_RUN_AS_NODE=1` 运行，只连 `127.0.0.1` 调试端口且仅给校验通过的主窗口挂载接口；内嵌 Gemini WebView 和预览 iframe 保持沙盒隔离。
- **随时可退**：设置页有「启用插件」总开关，也支持各平台 `disable` 脚本彻底清理后台服务并恢复原生图标。隐私细则见 [docs/PRIVACY.md](docs/PRIVACY.md)。

## 平台与签名状态

| 平台 | 指南 | 状态 |
| --- | --- | --- |
| macOS（Apple Silicon / Intel） | [macos/README.md](macos/README.md) | 主力开发与实机全量验证；通用桌宠与 `.app` 启动器均已完成 Apple Developer ID 签名与公证 |
| Windows 11（x64 / ARM64） | [windows/README.md](windows/README.md) | 全部 `.ps1` 脚本、双架构启动器与原生桌宠均已完成 Certum 开源代码签名；桌面高级特性持续收集真机反馈 |
| Linux（x86-64 / ARM64） | [linux/README.md](linux/README.md) | 共享功能与双架构原生桌宠已就绪，通过自动化测试与 CI |

> 当前正式版本为`v2.1.0`。本地运行完整单元测试：`node --test tests/*.test.cjs`。

## 专题文档

- 平台安装：[macOS](macos/README.md) · [Windows](windows/README.md) · [Linux](linux/README.md)
- 配置与功能：[配置参考](docs/CONFIGURATION.md) · [环境配置](docs/ENVIRONMENT_SETUP.md) · [上下文与Token预算](docs/CONTEXT_BUDGET.md) · [离线资料库](docs/LIBRARY.md)
- 自动化扩展：[电脑操作 (Computer Use)](docs/COMPUTER_USE.md) · [外部浏览器](docs/BROWSER_USE.md)
- 兼容与安全：[原版问题追踪与退场](docs/NATIVE_WORKAROUNDS.md) · [宿主兼容性](docs/HOST_COMPATIBILITY.md) · [隐私与数据边界](docs/PRIVACY.md) · [插件更新机制](docs/UPDATES.md)
- 参与开发：[开发文档](docs/DEVELOPMENT.md) · [贡献指南](CONTRIBUTING.md)

## 致谢与协议

- 感谢 [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)，本项目最初由该仓库的跨平台零侵入方案起步，后续独立演进并重构至 2.0。
- 感谢 [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) 与 [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) 在本地用量看板、上下文 HUD 与中文适配上提供的思路。
- 感谢 Playwright、Cua Driver 以及各平台图形生态的开源维护者。

本仓库代码采用 [0BSD](LICENSE) 协议开源。Google、Antigravity 与 Gemini 的商标与官方软件归 Google 所有，详见 [NOTICE.md](NOTICE.md)。
