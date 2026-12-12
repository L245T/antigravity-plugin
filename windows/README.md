<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# <img src="../assets/logos/windows.svg" width="24" alt="Windows"> Windows安装指南（实验性）

这是Antigravity Plugin的Windows伴侣程序，前端界面代码与macOS、Linux完全共享。官方Google应用程序、`app.asar`资源包、安全Fuses、账号数据与对话数据库**绝不会被修改**。

**当前状态**：安装、开始菜单快捷方式、应用启动与卸载流程已由Windows 11用户在Antigravity 2.27.0 + Windows PowerShell 5.1环境实测通过（PR #1）；更广泛的桌面操作与浏览器自动化仍待更多实机验证，目前Windows支持标记为实验性。

## 环境要求

- Windows 11 x64。
- 从[Google官网](https://antigravity.google/download)安装的**最新版官方Antigravity Windows x64应用**。
- Windows自带的Windows PowerShell 5.1或更高版本。
- 普通交互式Windows用户会话，无需管理员权限。

由于官方Windows 2.27.0可执行文件曾出现`NotSigned`未签名情况，安装脚本允许未签名构建；若存在数字签名，则会校验签名有效且归属Google LLC。未签名的可执行文件无法通过签名验真，请务必仅从Google官方渠道下载。安装脚本还会检查伴侣程序依赖的运行时能力；若未来官方版本禁用这些能力，安装脚本会直接提示不兼容，而不会修改原程序或其安全设置。

社区已验证基线为Antigravity 2.27.0，更高版本需通过安装器运行时校验。

## 安装与启动

克隆或下载本仓库后，在仓库根目录运行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

如需开启启动时从本地仓库自动增量同步（更新代码后直接从开始菜单打开**Antigravity (customized)**即可自动同步，无需重跑`install.ps1`）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

也可直接从解压目录运行`.\windows\start.ps1 -Launch`进行便携式首次自安装；文件无变动时自动跳过拷贝，且绝不降级通过应用内插件更新安装的更高版本。

若官方应用位于非默认路径：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

命令中的执行策略仅对当前进程生效，不会修改系统全局PowerShell执行策略。

安装脚本默认会同时在**开始菜单**与**用户桌面**创建`Antigravity (customized)`定制快捷方式（如需跳过桌面快捷方式，可追加`-NoDesktopShortcut`参数）。

安装后请通过开始菜单或桌面中的**Antigravity (customized)**启动。从Antigravity 2.33.0起，定制启动器会显式在随机本机回环端口启用渲染进程调试（同时兼容2.40.0+的`http://127.0.0.1:<port>`与早期版本的`https://127.0.0.1:<port>`本地页面协议）。若应用此前通过默认快捷方式打开，请先完全关闭再经由定制快捷方式重新打开一次。若Antigravity已在运行，启动器仅聚焦已有窗口而不会强行重启（原生图标变更将在下次经由定制快捷方式启动后生效，不会丢弃已打开的页面与草稿）。

跨平台共享功能入口如下：

- **设置 → 外观**：固定Antigravity/Gemini或动态图标；界面语言选择器（**跟随系统/English/简体中文/繁體中文**），支持零闪烁可逆原生界面汉化（720+条文案、实时计时器、浮层提示及内置`/`与`@`菜单）及可选**同步Agent规划、状态与对话标题语言**（兼容Windows CRLF）。
- **设置 → 应用 → 启动**：启动视图、记住上次视图、**后台预热Gemini**（切屏双向自动聚焦输入框）、登录桌面自启以及可选**修复已知原生界面问题**开关（默认开启）。
- **设置 → 应用 → 插件更新**：自动/手动更新检查与可逆启停开关。
- **设置 → 快捷键**：可自定义视图切换快捷键（默认`Ctrl+Alt+G`），支持重设与禁用。
- **输入框与模型选择器**：精简模型行与自动分组细线、苹果物理弹簧拖动吸附思考档位选择器（点选/拖动后保持展开）以及多Agent模式快捷切换。
- **项目 ⋯ → 编辑**：自定义项目图标、Emoji、颜色与搜索。

多语言翻译与英文回退机制说明请参阅[主README](../README.md)。

## 原生窗口与托盘图标

定制启动器会在启动瞬间于随机`127.0.0.1`端口短暂启用应用内置主进程Inspector，向现有Electron窗口与托盘对象附着轻量控制器后立即关闭Inspector（同时配有安全定时器兜底）。仅在控制器确认Inspector关闭后，界面才会标记原生图标功能可用。

控制器仅读取枚举白名单式的本地图标请求并调用Electron原生图标API，完整保留原始托盘与托盘菜单。内嵌Gemini网页不会获得任何原生桥接、凭据或文件系统权限，与用于UI增强的渲染进程调试通道保持隔离。

后续图标切换由该主进程控制器直接处理，无需再次打开Inspector；控制器同时保留官方原始图标用于还原，并自动同步至新建窗口，同时通过本地心跳避免旧状态文件被误判为存活实例。

Windows可能缓存已固定到任务栏的快捷方式图标，建议使用定制快捷方式启动并在目标Windows桌面核对固定项表现。

## 开机自启行为

当前用户注册表Run项`AntigravityLocalCustomizations`用于在登录时启动空闲后台助手，本身不会自动打开Antigravity窗口。

设置页中的**登录桌面时启动**复选框独立管理当前用户启动文件夹中的`Antigravity Customizations.lnk`快捷方式，用于通过定制入口自启应用以生效启动视图与图标模式。本插件以外创建的启动项不会被删除或覆盖。

## 本地文件路径

```text
%LOCALAPPDATA%\antigravity-plugin\          伴侣程序代码与图标
%APPDATA%\antigravity-plugin\app.json       应用偏好设置
%APPDATA%\antigravity-plugin\projects.json  项目外观样式
%APPDATA%\antigravity-plugin\session.json   仅记录上次视图
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

官方应用配置仍位于`%APPDATA%\Antigravity`。内嵌Gemini网页会话与原生应用登录态及外部浏览器配置完全隔离，按需在页面内登录即可，不会导入任何凭据或浏览器Cookie。

## 更新与停用

更新代码后在仓库目录重新运行`windows\install.ps1`即可（执行前请先完成正在进行的设置保存）。脚本会重启后台助手，不会自动关闭原生应用。

停用插件：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

该操作会还原原生图标、移除插件自管的开始菜单与桌面快捷方式、应用开机自启快捷方式与后台助手Run项并停止助手；正常重开Antigravity即可清除注入UI。个人偏好与Google会话保留在磁盘，且当前已打开的Gemini视图会保留至应用关闭，避免丢失未发送草稿。

## 验证状态

| 检查项 | 结果 |
| --- | --- |
| 共享代码与适配器测试 | 在Linux CI中完整运行，覆盖Windows路径/状态逻辑、原生控制器校验/还原及Node夹具下真实回环Inspector附着与关闭 |
| PowerShell语法检查 | 由Linux CI自动做语法校验（不实际调用Windows API） |
| Linux回归验证 | 升级助手保留项目样式、偏好与官方AppImage，早期实机验证保留Gemini会话并通过兼容性检查 |
| Windows实验室环境 | 已在独立干净的Windows 11虚拟机完成桌面启动验证（仅建立测试环境） |
| 完整Windows实机集成 | **待实机验证**：PowerShell 5.1安装执行、原生窗口/托盘图标、任务栏固定快捷方式、登录自启及完整登录态工作流 |

本轮修订未进行Windows桌面实机回归，自动化测试基于Windows API夹具，不代表任务栏、托盘或自启已在当前版本通过Windows实机验证。仓库不包含任何Microsoft或Google账号数据。

## 🖱️ 电脑操作(Computer use)

打开**设置 → 电脑操作**即可按需安装Cua Driver、选择整个桌面或选定应用访问范围、执行MCP自检或断开连接。完整配置、系统权限与限制请参阅[电脑操作指南](../docs/COMPUTER_USE.md)。

### 信心度与待验证项

电脑操作已具备Windows x64适配器、官方驱动/UI Automation助手解压逻辑，以及共享MCP桥接、访问范围控制、安装向导与设置界面，开关、卸载与状态指示均复用共享前端实现。

仅凭代码审查无法证明在Windows普通应用、提权窗口、高DPI缩放、多显示器及交互/锁屏/远程会话下的实机可靠性。本版本尚未在Windows实机或VM中运行端到端验证，因此Windows电脑操作目前仍标记为**实验性**。
