<p align="center">
  <strong>简体中文</strong> · <a href="en/CONFIGURATION.md">English</a> · <a href="zh-TW/CONFIGURATION.md">繁體中文</a>
</p>

# 配置与使用参考

安装步骤请参阅[项目说明](../README.md)、[macOS指南](../macos/README.md)、[Linux指南](../linux/README.md)与[Windows指南](../windows/README.md)。

## 设置项说明

![外观偏好设置](images/preferences.png)

![应用启动偏好设置](images/startup.png)

![补丁状态与恢复](images/integration.png)

### 外观（Settings → Appearance）

- **应用图标(Application icon)**：支持固定为Antigravity、固定为Gemini，或**动态(Dynamic)**模式。在动态模式下，任务栏/程序坞(macOS Dock)与系统托盘图标会自动跟随当前所处视图切换。
- **语言(Language)**：
  - **界面语言(Interface language)**：通过下拉框选择**跟随系统**、**English**、**简体中文**或**繁體中文**。默认优先匹配操作系统显示语言，并同步汉化插件界面与Antigravity原生常见界面元素（可随时切回原语言且不改动官方应用文件）。
  - **同步Agent规划语言**：默认开启，在`~/.gemini/GEMINI.md`中维护一段带标记的全局规则，使Agent的步骤规划清单、实时状态摘要与任务规划总结自动跟随当前界面语言，且不引入额外首轮工具调用延迟；关闭开关时自动移除，不影响你自己的其他全局规则。
  - **自动同步新对话标题**：默认关闭（避免给首轮对话带来额外延迟）。开启后，仅在多步任务的新对话中通过直接本地API将英文默认标题更新为当前语言标题，并自动跳过简单问候和短问答。
- **使用电池时启用动画省电**：位于原生**外观 → 节日点缀**下方（默认开启），通过系统原生电源接口（macOS `pmset` / Linux `power_supply` / Windows `PowerStatus`）检测供电状态，使用电池时将飘雪动画限频至30 FPS并在窗口失焦时静帧暂停。
- **接管原生上下文指示器**：位于原生**外观 → 高级设置 → 对话布局 → 上下文与配额指示器**下方（默认开启，并自动展开高级设置），直接读取原生上下文数据并按模型与思考档位自动校准上限，同时隐藏重复的原版图标；关闭后立即让位给原版控件。
- **侧边栏(Sidebar)**：支持展开、紧凑（仅保留导航与项目图标）或**悬停展开**模式。
- **资料库(Library)**：可开启或隐藏侧边栏的“资料库”入口，关闭时仍会保留收藏与手动添加的文件路径。

### 应用（Settings → Application）

- **启动(Startup)**：
  - **启动视图(Start in)**：可选择Antigravity、Gemini或**记住上次视图**（跨窗口共享并在重启后保留）。
  - **登录时启动(Launch at desktop sign-in)**：配置开机/登录桌面时是否自动启动应用（macOS通过`~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`管理；Linux通过`~/.config/autostart/`管理；Windows通过用户启动文件夹快捷方式管理）。
  - **后台预热Gemini(Preload Gemini in background)**：默认开启。应用启动后在后台静默预热内嵌Gemini页面（有缓存时直接静默预加载第一条对话，冷启动尚未完成时在右侧浮出「首次加载可能比较久…」提示），首次点击时显著缩短等待。
  - **侧边栏Gemini对话(Gemini sidebar conversations)**：默认选择**动态（不限数量）**，也可按需设为前5/10/20/30条或禁用。在Antigravity左侧栏`项目`上方独立挂载可折叠的**Gemini对话**区块（默认展示3条高度，底部支持拖拽分隔线调节并双击重置），支持滚动动态加载、悬停手动刷新`↻`与安全后台自动刷新（避开草稿输入与生成中状态），右键或`⋯`可执行打开、置顶、重命名与删除；本地以`0o600`权限持久化最近50条标题/链接缓存（`gemini-sidebar-cache.json`，退出登录自动清空），启动秒显缓存并通过`↻`转圈提示后台同步中。
  - **匹配Gemini工作区风格(Match Gemini workspace style)**：默认开启。点击左侧栏Gemini对话进入**融合双栏模式**（保留Antigravity左侧栏与顶部`Gemini`按钮，隐藏右侧重复内嵌边栏与「下载应用」按钮、保留新建对话渐变光晕与输入框模型选择器）；同时在融合双栏与原生全屏两种模式下实时同步Antigravity的浅色/深色/跟随系统主题（不刷新页面、不丢失草稿）。
  - **修复原版已知界面问题**：默认开启，修复macOS大图预览顶栏拖动、内联确认卡卸载后视口错位、侧边栏右击菜单兜底（在Antigravity 2.38.0上仍保持启用）及雪脊区域右击才显露「隐藏飘雪」；详见[原版已知问题追踪与退场策略](NATIVE_WORKAROUNDS.md)。
  - **修复原版已知功能问题**：默认开启，修复排队模式下遇到模型提问时发消息误取消提问并绕过排队的问题；详见[原版已知问题追踪与退场策略](NATIVE_WORKAROUNDS.md)。
  - **新建页本地用量概览卡片**：默认开启，在新建对话页居中展示6项本地KPI、正方形活跃热力图与名著换算（窗口高度不足`550px`时自动隐藏以始终保留输入框）；点击侧边栏**查看用量**可进入完整53周用量仪表盘，悬停弹出实时配额浮卡。
- **插件更新(Plugin updates)**：控制是否自动检查/安装更新、立即检查更新，以及一键启用/暂停插件。

### 快捷键（Settings → Shortcuts）

可自定义窗口内切换Antigravity与Gemini的快捷键（默认`Ctrl+Alt+G`）。点击“更改快捷键”并按下`Ctrl+Alt`或`Ctrl+Shift`组合键后保存即可；按`Esc`取消录制，也支持恢复默认或禁用快捷键。修改即时生效且不会重载页面，不会注册系统全局热键，并自动忽略长按重复与输入法组合态。

## 模型、推理深度与审批权限

- **模型菜单与管理**：点击模型旁的星标即可置顶收藏；在**管理模型(Manage models)**中可设置收藏/隐藏、用上下箭头调整分组内排序、重置顺序，或为单个模型绑定`Ctrl+Alt+字母`快捷键。偏好保存在插件私有`models.json`中，与Antigravity原生模型配置互不干扰。
- **双区推理深度滑块与底栏布局**：输入框底部左侧聚合状态项（`+`、多智能体🐝按钮、纯圆环上下文指示器与3秒瞬时刷新`0–110 tok/s`中性动态码表），右侧聚合操作项（模型选择器、无边框语义着色审批权限、语音与发送）；打开模型菜单可使用苹果物理弹簧思考档位滑块，并支持**Orchestrator + Executor双分区**静默同步`设置 → 模型`，按模型单独记忆推理深度。调整控件不会触发模型调用或修改审批权限。
- **审批权限配色**：以无边框文字配色区分原生审批档位——蓝色（请求审查）、绿色（默认）、琥珀色（自动）和红色（极速），对话运行禁用态保持完整显色，不改变原有审批逻辑。

## 启用或暂停插件

打开**设置 → 应用 → 插件更新 → 启用插件**。关闭开关并确认后，插件会断开电脑操作与外部浏览器、移除注入控件并恢复原生图标，同时保留所有偏好、对话数据、开机启动选项以及内嵌Gemini的会话与草稿。系统会保留极简管理层，方便随时在同一位置重新开启（包括重启应用后）；停用后再启用时，桌面和浏览器访问权限不会静默恢复，需手动重新打开。

如需彻底停止后台助手服务，请运行对应平台的停用脚本：
- **macOS**：`./macos/disable.sh`
- **Linux**：`./linux/disable.sh`
- **Windows**：参阅[Windows停用说明](../windows/README.md#更新与停用)

## Gemini会话与顶部视图切换

Gemini运行在独立的持久化WebView会话中。用户点击的外部链接会在系统默认浏览器打开，而Google登录跳转保留在嵌入式会话内，不会导入浏览器Cookie或密码，也不复用原生Antigravity凭据。

顶部栏提供与原生按钮风格一致的**Gemini / Antigravity**切换按钮，并与左侧栏**Gemini对话**区分两种互补视图模式：
- **融合双栏模式**：从左侧栏点击任意Gemini对话或`+`新建按钮时，Antigravity左侧栏保持可见，右侧以隔离`<webview>`承载真实Gemini页面，顶部面包屑同步显示`Gemini / 当前对话标题`，右上角按钮仍保持**Gemini**（任务栏图标保持Antigravity）；
- **原生全屏Gemini模式**：点击右上角**Gemini**按钮（无论是从Antigravity还是融合双栏模式）均切入100%全屏原生Gemini视图（展示Gemini原生侧栏并同步客户端深/浅色主题），右上角按钮变为**Antigravity**，点击即可返回；双方视图均保持挂载状态，未发送草稿不会丢失。

网页安全策略、上下文隔离与沙盒均保持启用，Gemini页面无法访问Node.js、Antigravity预加载API或本地设置桥接接口。

## 数据目录与源码结构

- **macOS数据目录**：`~/Library/Application Support/antigravity-plugin/`（运行时位于其中的`runtime/`）
- **Linux数据目录**：`~/.config/antigravity-plugin/`与`~/.local/share/antigravity-plugin/`
- **Windows数据目录**：`%APPDATA%\antigravity-plugin\`与`%LOCALAPPDATA%\antigravity-plugin\`

源码目录结构：
- `common/`：跨平台共享渲染注入脚本、设置界面、多语言词库、偏好设置与守护进程。
- `macos/`：macOS启动器、Dock/菜单栏图标附着、LaunchAgent、浏览器与电脑操作适配器及安装/停用脚本。
- `linux/`：GNOME/托盘集成与Linux安装/停用脚本。
- `windows/`：原生图标附着、启动器、开机自启与PowerShell脚本。
- `tests/`：共享与各平台自动化单元测试；`common/distribution.json`定义实际部署的文件清单。

## 品牌与归属声明

请参阅[NOTICE.md](../NOTICE.md) 与[assets/SOURCES.md](../assets/SOURCES.md)。Antigravity与Gemini商标及官方应用归Google所有，本仓库不授予任何Google品牌或专有软件权利。

## 🖱️ 电脑操作

打开**设置 → 电脑操作**即可按需安装Cua Driver并管理全桌面或指定应用权限。详细说明请参阅[电脑操作指南](COMPUTER_USE.md)。
