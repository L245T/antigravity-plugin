<p align="center">
  <strong>简体中文</strong> · <a href="en/CONFIGURATION.md">English</a> · <a href="zh-TW/CONFIGURATION.md">繁體中文</a> · <a href="ja/CONFIGURATION.md">日本語</a> · <a href="ko/CONFIGURATION.md">한국어</a> · <a href="es/CONFIGURATION.md">Español</a> · <a href="fr/CONFIGURATION.md">Français</a> · <a href="de/CONFIGURATION.md">Deutsch</a>
</p>

# 配置与使用参考

安装说明见 [主 README](../README.md)、[macOS 指南](../macos/README.md)、[Windows 指南](../windows/README.md) 和 [Linux 指南](../linux/README.md)。

## 设置页各项说明

### 外观（Settings → Appearance）

- **应用图标**：固定为 Antigravity、固定为 Gemini，或选 **动态**——任务栏/Dock 与系统托盘图标会自动跟着当前视图切换。
- **语言**：
  - **界面语言**：下拉支持跟随系统，以及 `English`、`简体中文`、`繁體中文`、`日本語`、`한국어`、`Español`、`Français`、`Deutsch` 共 8 种语言。本地化在渲染层完成，检测到官方自带 i18n 时自动退让；切回英文或关插件立刻还原。
  - **同步 Agent 规划语言**：默认开启。在 `~/.gemini/GEMINI.md` 里维护一段带起止注释的规则块，让 Agent 的计划清单、状态摘要和总结跟着当前界面语言走，不增加首轮工具调用耗时；关闭或切回英文时自动删掉该区块，不动你自己的规则。
  - **展开思考时自动翻译**：非英文界面下默认开启。展开思考折叠块时按段走 Google Translate 自动翻译，主进程统一调度并发队列、分段合并和 429/403 冷却退避，不消耗 Gemini 配额；已完成段落有独立 LRU 缓存不闪回，每段都能点「译」看原文。
  - **自动同步新对话标题**：默认关闭，避免拖慢首轮。开启后仅在多步任务新对话中把英文默认标题同步为当前语言。
- **扩展主题预设包（Dev Mode实验功能）**：在 **设置 → 插件 → 插件更新** 中连点版本区8次解锁 **Dev Mode** 后显示，可将三大系列共15套深浅双模主题（30份主题）同步至`~/.gemini/config/plugins/antigravity-plugin-themes/`，直接在原生 **设置 → 外观 → 预设（Preset）** 切换；关闭Dev Mode时自动清理受管主题包，绝不动用户自定义主题。
- **首页本地用量概览卡片**：默认开启，在新建页居中放 6 项本地 KPI、活跃热力图与字数换算（窗口高度低于 550px 自动收起留出输入框）；点侧边栏 **查看用量** 进 53 周完整看板，模型健康时间线自动跟随最新可用模型。
- **接管原生上下文指示器**：在原生 **外观 → 高级设置 → 对话布局** 下方（默认开启），直接读取原生上下文数据并按模型/思考档位校准上限；关闭后立刻让位给原版控件。
- **侧边栏**：展开、紧凑（仅保留导航与项目图标）或悬停展开。
- **资料库**：显示或隐藏侧边栏的「资料库」入口，隐藏时保留收藏和手动添加的文件路径。

### 插件（Settings → Plugin）

<p align="center">
  <img src="images/settings-plugin.png" width="760" alt="设置 → 插件总览页" />
</p>

- **插件更新**：控制自动检查与安装、手动检查、按界面生效语言展示多语种更新说明、保留Gemini窗口与状态的**一键热重载**，以及**启用插件**总开关；当更新包含主进程控制器改动时自动提示完全退出并从定制入口重启；版本区连点8次可解锁**Dev Mode**体验未评审实验功能。
- **Gemini 融合（实验性）**：该卡片注明实验性功能及网页结构变动可能带来的适配风险：
  - **启用 Gemini 融合**：在左侧栏挂载 **Gemini 对话** 与 **Gemini Agent**（按账号权限自动检测）。
  - **后台预热 Gemini**：默认开启，启动后在后台预热内嵌页面，减少首次点开的等待。
  - **侧边栏 Gemini 对话**：默认动态不限数量，也可限定前 5/10/20/30 条或关闭；本地以 `0o600` 权限缓存最近 50 条标题和链接秒开显示，支持底部拖高度、滚动加载、手动/后台安全刷新与右键置顶、改名、删除。
  - **匹配 Gemini 工作区风格**：默认开启，进入融合双栏（保留左侧栏与顶部按钮，隐藏重复的内嵌边栏与下载提示）并实时同步客户端深浅主题。

### Google Flow（Settings → Google Flow）

- 独立一级设置页，提供**图片、视频、音乐**三模态独立开关与共享会话状态查看。开启任一模态后自动注册本地`antigravity-plugin-google-flow` MCP与Skill，复用共享网页端登录态，支持2K生图/参考图编辑、首尾帧/图生视频与`www.flowmusic.app`（Lyria 4）生音乐，内置点数审批确认、双独立隐藏静音槽位及持久化资产版本账本。

### 环境配置（Settings → Environment Setup）

- 跨平台一键检测并安装插件运行依赖（含外部浏览器「Playwright扩展」与「远程调试」互斥二选一区），详见 [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md)。
- **界面增强**：右侧扩展工作区样式美化、全局主题强调色跟随原生 `var(--primary)` 浅/深切换以及流光边框效果。
- **省电设置**：
  - **离电省电模式**：默认开启。通过系统原生电源接口（macOS `pmset` / Linux `power_supply` / Windows `PowerStatus`）感知拔电后自动启用：
    1. 将全站重度 `backdrop-filter` 毛玻璃降级为原生实体卡片色；
    2. 停掉 60fps 扫光与脉冲动画，同时把侧边栏/步骤清单的 2×2 运行点阵和「正在工作」文字替换为 **2.2Hz 纯 CSS 步进跑马灯与步进省略号**，省电且避免卡死错觉；
    3. 复用 30fps / 失焦静帧的飘雪节流、离电流光渐出，并拉长桌宠空闲轮询及后台定时监测周期。
- **原版兼容与修复**：
  - **修复原版已知界面问题**：默认开启，修补 macOS 预览顶栏拖动遮挡、确认卡收起后视口错位、侧边栏可本地化右键菜单、悬停误触「隐藏飘雪」、后台任务未结束提前出轮次操作栏、侧边栏本地项目冗余 `This computer` 标签。
  - **修复原版已知功能问题**：默认开启，修补排队模式下有活跃模型提问时发新消息误取消提问并插队的问题。
  - 全部条目的版本矩阵和 3+1 退场规则见 [NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md)。

### 桌面宠物（Settings → Desktop Pet）

- **启用桌面宠物**：默认开启；首次启用且本地未安装原生桌宠程序时，启动完自动弹出引导窗，也可随时在页面内点 **安装/修复程序** 或 **摸一摸**。
- **外观与供电**：带图标下拉菜单切换4款果冻质感3D形态（**反重力拱 / 双子星芒 / 流光灵珠 / 莫比乌斯环**）以及供电模式（**跟随系统 / 外接3D / 离电2D像素**）；切至独立Gemini视图时仅插电态「反重力拱」自动切换角度。开启**Dev Mode**后还可体验4款Q版二次元2D精灵桌宠（**Gemini娘 / 星糖猫娘 / 柴犬团子 / 晴天幽灵**）及`<配置目录>/pet-custom/<petId>/atlas.png`自定义精灵替换。
- **交互**：出现等待确认、完成或报错常驻气泡时**单击桌宠**直达对应主窗口并清掉提醒；平时**双击**唤起 Antigravity 并跳到活跃会话；右键拖动旋转，右键菜单切形态、视角、尺寸与模式。

### 应用启动（Settings → Application → Startup）

- **启动视图**：选 Antigravity、Gemini 或 **记住上次视图**（跨窗口共享、重启保留）。
- **登录时启动**：配置登录桌面是否自启（macOS 走 LaunchAgent，Linux 走 `~/.config/autostart/`，Windows 走用户启动目录快捷方式）。

### 快捷键（Settings → Shortcuts）

自定义窗口内切换 Antigravity 与 Gemini 的快捷键（默认 `Ctrl+Alt+G`）。支持录制 `Ctrl+Alt` 或 `Ctrl+Shift` 组合、恢复默认或禁用，立即生效且不注册系统全局热键。

## 模型菜单、思考滑块与审批配色

- **模型选择器**：保留原版模型排序和刷新按钮位，只加厂商图标、分组细线、模型简介多语提示和 **Orchestrator + Executor 双分区**弹簧思考滑块（按模型单独记忆思考档位，写入私有 `models.json`）。
- **底栏布局与窄窗缩写**：输入框左侧聚合 `+`、多智能体按钮、上下文圆环与 3 秒瞬时 `tok/s` 码表；右侧为模型选择器、无边框语义着色审批权限（蓝=请求审查、绿=默认、琥珀=自动、红=极速）、语音和发送。窗口变窄时，所有新旧模型统一优先省掉厂商前缀保留完整型号（例如 `Gemini Neon High` → `Neon High`）。

## 启用、暂停与彻底停用

在 **设置 → 插件 → 插件更新** 关闭 **启用插件** 并确认后，插件会断开电脑操作和外部浏览器、停掉桌面宠物、移除注入界面并还原原生图标，保留所有偏好、会话和草稿；随时可在同一位置重新开启（桌面和浏览器权限不会静默恢复，需手动再开）。

彻底停止后台守护服务：

- macOS：`./macos/disable.sh`
- Linux：`./linux/disable.sh`
- Windows：见 [windows/README.md#更新与停用](../windows/README.md#更新与停用)

## Gemini 会话与两种视图模式

Gemini 跑在独立的持久化 WebView 会话里：外部链接交由系统默认浏览器打开，Google 登录跳转留在嵌入式会话内，不导入系统浏览器 Cookie 或复用原生 Antigravity 凭据。

- **融合双栏**：点左侧栏的 Gemini 对话或 `+` 新建时，保留 Antigravity 左侧栏，右侧加载真实 Gemini 页面，右上角仍为 **Gemini**。
- **全屏原生 Gemini**：点右上角 **Gemini** 按钮切入全屏 Gemini（带 Gemini 原生侧栏并同步深浅主题），右上角按钮变为 **Antigravity** 一键返回；两个视图保持挂载，切换不丢草稿。

WebView 沙盒和上下文隔离保持开启，Gemini 页面拿不到 Node.js、Antigravity 预加载接口或插件设置桥接。

## 本地数据目录与仓库结构

- macOS：`~/Library/Application Support/antigravity-plugin/`（运行时在其中的 `runtime/`）
- Linux：`~/.config/antigravity-plugin/` 与 `~/.local/share/antigravity-plugin/`
- Windows：`%APPDATA%\antigravity-plugin\` 与 `%LOCALAPPDATA%\antigravity-plugin\`

仓库主要目录：

- `common/`：跨平台共享渲染注入、设置页、8 语种词库、抗限流翻译服务、偏好与守护进程。
- `native/pet/`：macOS（Swift/Metal）、Windows（C++20/D3D11）、Linux（C++20/X11/EGL/GLES3）三端桌面宠物源码与共享状态协议。
- `native/launcher-windows/`：Windows 图形化启动器源码（`x64` / `arm64`）。
- `macos/`、`linux/`、`windows/`：各平台启动器、图标附着、自启与安装停用脚本。
- `tests/`：Node 单元测试与 Playwright 浏览器回归测试；`common/distribution.json` 列出实际分发文件。

## 电脑操作与声明

- 电脑操作配置与权限说明见 [COMPUTER_USE.md](COMPUTER_USE.md)。
- 商标与资产归属见 [NOTICE.md](../NOTICE.md) 和 [assets/SOURCES.md](../assets/SOURCES.md)。
