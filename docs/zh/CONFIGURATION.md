<p align="center">
  <a href="../CONFIGURATION.md">English</a> · <strong>简体中文</strong> · <a href="../zh-TW/CONFIGURATION.md">繁體中文</a>
</p>

# 配置与使用参考

安装步骤请参阅[项目说明](../../README.zh-CN.md)、[macOS 指南](../../macos/README.zh-CN.md)、[Linux 指南](../../linux/README.md)与[Windows 指南](../../windows/README.md)。

## 设置项说明

![外观偏好设置](../images/preferences.png)

![应用启动偏好设置](../images/startup.png)

![补丁状态与恢复](../images/integration.png)

### 外观（Settings → Appearance）

- **应用图标（Application icon）**：支持固定为 Antigravity、固定为 Gemini，或**动态（Dynamic）**模式。在动态模式下，任务栏/程序坞（macOS Dock）与系统托盘图标会自动跟随当前所处视图切换。
- **语言（Language）**：
  - **界面语言（Interface language）**：通过下拉框选择**跟随系统**、**English**、**简体中文**或**繁體中文**。默认优先匹配操作系统显示语言，并同步汉化插件界面与 Antigravity 原生常见界面元素（可随时切回原语言且不改动官方应用文件）。
  - **同步Agent规划、状态与对话标题语言**：开启后会在 `~/.gemini/GEMINI.md` 中维护一段带标记的全局规则，使Agent的步骤规划清单、实时状态摘要自动匹配当前界面语言，并在新对话首轮自动将非目标语言的默认对话标题更新为简洁的当前语言标题（不覆盖你手动重命名的标题）；关闭开关时自动移除，不影响你自己的其他全局规则。
- **侧边栏（Sidebar）**：支持展开、紧凑（仅保留导航与项目图标）或**悬停展开**模式。
- **资料库（Library）**：可开启或隐藏侧边栏的“资料库”入口，关闭时仍会保留收藏与手动添加的文件路径。

### 应用（Settings → Application）

- **启动（Startup）**：
  - **启动视图（Start in）**：可选择 Antigravity、Gemini 或**记住上次视图**（跨窗口共享并在重启后保留）。
  - **登录时启动（Launch at desktop sign-in）**：配置开机/登录桌面时是否自动启动应用（macOS 通过 `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist` 管理；Linux 通过 `~/.config/autostart/` 管理；Windows 通过用户启动文件夹快捷方式管理）。
  - **后台预热 Gemini（Preload Gemini in background）**：默认开启。应用启动后在后台静默加载内嵌 Gemini 页面，首次点击顶部 Gemini 按钮时无需等待 5–10 秒冷启动。
- **插件更新（Plugin updates）**：控制是否自动检查/安装更新、立即检查更新，以及一键启用/暂停插件。

### 快捷键（Settings → Shortcuts）

可自定义窗口内切换 Antigravity 与 Gemini 的快捷键（默认 `Ctrl+Alt+G`）。点击“更改快捷键”并按下 `Ctrl+Alt` 或 `Ctrl+Shift` 组合键后保存即可；按 `Esc` 取消录制，也支持恢复默认或禁用快捷键。修改即时生效且不会重载页面，不会注册系统全局热键，并自动忽略长按重复与输入法组合态。

## 模型、推理深度与审批权限

- **模型菜单与管理**：点击模型旁的星标即可置顶收藏；在**管理模型（Manage models）**中可设置收藏/隐藏、用上下箭头调整分组内排序、重置顺序，或为单个模型绑定 `Ctrl+Alt+字母` 快捷键。偏好保存在插件私有 `models.json` 中，与 Antigravity 原生模型配置互不干扰。
- **推理深度滑块**：输入框右侧将模型与推理深度拆分为独立控件，使用仅包含当前模型原生支持档位的分段滑块，并按模型单独记忆上次选择的推理深度。调整控件不会触发模型调用或修改审批权限。
- **多智能体快捷按钮**：位于推理深度旁，新对话默认指向 🐝 **Swarm**，点击箭头可切换 🐝 **Swarm**、🚀 **Boost** 与 **Teamwork**。按钮图标自动同步当前草稿中的命令，保留已输入提示词和推理深度。
- **上下文窗口指示器**：显示当前对话的估算 token 占用比例与明细，详见[上下文窗口说明](CONTEXT_BUDGET.md)。
- **审批权限配色**：用蓝色（请求审查）、绿色（默认）、琥珀色（自动）和红色（极速）区分原生审批档位，不改变原有审批逻辑。

## 启用或暂停插件

打开**设置 → 应用 → 插件更新 → 启用插件**。关闭开关并确认后，插件会断开电脑操作与外部浏览器、移除注入控件并恢复原生图标，同时保留所有偏好、对话数据、开机启动选项以及内嵌 Gemini 的会话与草稿。系统会保留极简管理层，方便随时在同一位置重新开启（包括重启应用后）；停用后再启用时，桌面和浏览器访问权限不会静默恢复，需手动重新打开。

如需彻底停止后台助手服务，请运行对应平台的停用脚本：
- **macOS**：`./macos/disable.sh`
- **Linux**：`./linux/disable.sh`
- **Windows**：参阅 [Windows 停用说明](../../windows/README.md#update-and-disable)

## Gemini 会话与顶部视图切换

Gemini 运行在独立的持久化 WebView 会话中。用户点击的外部链接会在系统默认浏览器打开，而 Google 登录跳转保留在嵌入式会话内，不会导入浏览器 Cookie 或密码，也不复用原生 Antigravity 凭据。

顶部栏提供与原生按钮风格一致的 **Gemini / Antigravity** 切换按钮：
- 在 Antigravity 视图下显示 **Gemini**，点击后切入内嵌 Gemini 视图；
- 切入 Gemini 视图后，顶部按钮自动变为 **Antigravity**，点击即可返回（同时自动隐藏页面内多余的悬浮返回按钮），双方视图均保持挂载状态，未发送草稿不会丢失。

网页安全策略、上下文隔离与沙盒均保持启用，Gemini 页面无法访问 Node.js、Antigravity 预加载 API 或本地设置桥接接口。

## 数据目录与源码结构

- **macOS 数据目录**：`~/Library/Application Support/antigravity-plugin/`（运行时位于其中的 `runtime/`）
- **Linux 数据目录**：`~/.config/antigravity-plugin/` 与 `~/.local/share/antigravity-plugin/`
- **Windows 数据目录**：`%APPDATA%\antigravity-plugin\` 与 `%LOCALAPPDATA%\antigravity-plugin\`

源码目录结构：
- `common/`：跨平台共享渲染注入脚本、设置界面、多语言词库、偏好设置与守护进程。
- `macos/`：macOS 启动器、Dock/菜单栏图标附着、LaunchAgent、浏览器与电脑操作适配器及安装/停用脚本。
- `linux/`：GNOME/托盘集成与 Linux 安装/停用脚本。
- `windows/`：原生图标附着、启动器、开机自启与 PowerShell 脚本。
- `tests/`：共享与各平台自动化单元测试；`common/distribution.json` 定义实际部署的文件清单。

## 品牌与归属声明

请参阅 [NOTICE.md](../../NOTICE.md) 与 [assets/SOURCES.md](../../assets/SOURCES.md)。Antigravity 与 Gemini 商标及官方应用归 Google 所有，本仓库不授予任何 Google 品牌或专有软件权利。

## 🖱️ 电脑操作

打开**设置 → 电脑操作**即可按需安装 Cua Driver 并管理全桌面或指定应用权限。详细说明请参阅[电脑操作指南](COMPUTER_USE.md)。
