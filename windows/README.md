<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Windows 安装与使用指南（x64 & ARM64）

这是 [Antigravity Plugin](../README.md) 的 Windows 伴侣程序，前端代码与 macOS、Linux 完全共享。官方应用、`app.asar`、Electron 安全开关、账号数据和对话数据库均保持只读。

**当前状态**：Windows 下全部 PowerShell 安装/启动脚本、双架构 GUI 启动器（`x64` / `arm64`）与原生 C++20 D3D11 桌面宠物均已通过 **Certum 开源代码签名**；常规安装、快捷方式、启动与卸载已在 Windows 11 验证，电脑操作等高级特性仍持续收集社区真机反馈。

## 环境要求

- Windows 11（`x64` 或 `ARM64`）。
- 已从 [Google 官网](https://antigravity.google/download) 安装最新版官方 Antigravity Windows 客户端。
- 系统自带的 Windows PowerShell 5.1 或更高版本。
- 普通交互式用户会话，不需要管理员权限。

由于部分早期官方 Windows 构建曾出现未签名（`NotSigned`）情况，安装脚本允许未签名构建，但若检测到数字签名会严格校验签名有效且归属 Google LLC；请务必仅从官方渠道下载客户端。安装器同时会校验运行时前提，若未来官方版本禁用依赖能力，安装器会直接提示不兼容，不会篡改原程序。

## 安装与启动

在仓库根目录执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

开启本地仓库自动增量同步（后面更新代码后直接从开始菜单重开即可同步，不用重跑安装脚本）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

也可以直接运行 `.\windows\start.ps1 -Launch` 便携首次自安装；文件无变动自动跳过，且不会降级应用内已更新的更高版本。若官方客户端在自定义目录：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

这里的 `-ExecutionPolicy Bypass` 仅对当前进程生效，不改系统全局策略。脚本默认会在开始菜单和桌面创建 `Antigravity (customized)` 快捷方式（加 `-NoDesktopShortcut` 可跳过桌面图标）。

安装后请通过 `Antigravity (customized)` 启动。启动器会自动在随机本机回环端口启用渲染调试（同时兼容 2.40+ 的 `http://127.0.0.1:<port>` 与早期 `https://` 协议）。若此前通过原版快捷方式打开，请先彻底关闭再经由定制快捷方式重新启动一次；如果应用已经在运行，启动器只会聚焦现有窗口，不会强行重启丢草稿。

## 主要入口

- **设置 → 外观**：应用与托盘图标模式；8 语种界面语言（跟随系统、English、简体中文、繁體中文、日本語、한국어、Español、Français、Deutsch）、Agent 规划语言同步（兼容 CRLF）与展开思考时抗限流按段翻译；首页本地用量卡与原生上下文指示器接管。
- **设置 → 插件**：插件更新、一键热重载与总开关；Gemini 融合（带实验提示与后台预热）；界面增强；**省电设置**（离电毛玻璃降级、2.2Hz 步进点阵与省略号、轮询降频）；原版兼容与修复开关。
- **设置 → 桌面宠物**：独立 C++20 + D3D11 + DirectComposition 原生桌宠（支持 WARP 软件回退与高 DPI 自适应），通过下拉菜单切换四宠形态与供电模式；默认开启，未安装时启动后弹窗引导。
- **设置 → 电脑操作**：按需拉取经校验的 Cua Driver `0.77.0` 并配置访问范围，详见 [docs/COMPUTER_USE.md](../docs/COMPUTER_USE.md)。
- **设置 → 快捷键**：自定义视图切换快捷键（默认 `Ctrl+Alt+G`），支持重设或禁用。

## 原生窗口与托盘图标

启动器会在启动瞬间于随机 `127.0.0.1` 端口开启主进程 Inspector，挂上轻量图标控制器后立即关闭（并带超时兜底）。控制器只接受白名单图标枚举并调用 Electron 原生图标 API，保留原版托盘和菜单；内嵌 Gemini 页面与该通道完全隔离。

注意：Windows 有时会缓存已固定到任务栏的快捷方式图标，建议直接从 `Antigravity (customized)` 启动并在任务栏确认实际效果。

## 开机自启说明

- 当前用户注册表 Run 项 `AntigravityLocalCustomizations` 只在登录时拉起空闲后台助手，不会自动弹出 Antigravity 主窗口。
- 设置里的「登录桌面时启动」单独管理用户启动文件夹中的 `Antigravity Customizations.lnk`，不影响其他自启项。

## 本地文件路径

```text
%LOCALAPPDATA%\antigravity-plugin\          插件运行时与图标资源
%APPDATA%\antigravity-plugin\app.json       应用偏好设置
%APPDATA%\antigravity-plugin\projects.json  项目自定义图标与颜色
%APPDATA%\antigravity-plugin\session.json   上次视图记录
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

官方配置仍在 `%APPDATA%\Antigravity`。内嵌 Gemini 会话与原版登录态、系统浏览器完全隔离，按需在页面内登录即可。

## 更新与停用

更新代码后在仓库目录重跑 `.\windows\install.ps1` 即可（不会强行关闭正在运行的主窗口）。停用并还原：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

该操作会还原原生图标、移除插件自建快捷方式与后台助手 Run 项并停止助手；正常重开 Antigravity 即可恢复纯原版。个人偏好与登录会话保留在本地。

## 验证边界

- 共享逻辑、Windows 路径/状态适配器、本地回环 Inspector 附着与关闭、PowerShell 语法校验均在 CI 自动化回归覆盖。
- 电脑操作（Computer Use）已具备 Windows x64 驱动解压与 UI Automation 桥接，但在提权窗口、高 DPI 多屏与锁屏/远程桌面场景下仍待更多真机反馈，目前标为实验性。
