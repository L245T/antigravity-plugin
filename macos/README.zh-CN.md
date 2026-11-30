<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# Antigravity Plugin macOS 使用指南

面向 Apple Silicon（`arm64`）与 Intel（`x64`）Mac 的 [Antigravity Plugin](https://github.com/L245T/antigravity-plugin-macos) 完整适配版（基于上游 [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)）。

## 环境要求

- 已安装官方 **Google Antigravity** macOS 应用（默认位于 `/Applications/Antigravity.app` 或 `~/Applications/Antigravity.app`）。
- 运行时无需额外安装 Node.js —— 后台助手直接使用 Antigravity 内置 Electron Node 运行时（`ELECTRON_RUN_AS_NODE=1`）。
- 官方 `Antigravity.app` 包体、`app.asar`、代码签名与对话数据库**绝不会被修改**。

## 安装步骤

```bash
git clone https://github.com/L245T/antigravity-plugin-macos.git
cd antigravity-plugin-macos
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

若官方 Antigravity 安装在非默认位置，可手动指定路径：

```bash
./macos/install.sh --app-path "/path/to/Antigravity.app" --launch
```

## 启动方式

安装完成后，可通过以下任意方式启动 **Antigravity (Customized)**：

- **聚焦搜索（Spotlight）**：`Cmd+Space` 搜索 `Antigravity (Customized)`
- **访达 / 启动台**：打开 `~/Applications/Antigravity (Customized).app`
- **终端**：运行 `./macos/start.sh`

> [!NOTE]
> 直接打开原版 `/Applications/Antigravity.app` 不会启用本地调试通道（`--remote-debugging-port=0`），因此插件不会自动附着。若原版 Antigravity 已在运行，请先按 `Cmd+Q` 完全退出，再通过 **Antigravity (Customized)** 启动。

## macOS 专属特性与适配

- **原生 macOS 视觉与界面汉化**：所有插件设置区统一为原生 Antigravity 分组卡片样式并标注 `(plugin)` 标签；支持简体中文 / 繁體中文 / English 下拉切换、常用原生界面汉化与规划语言联动。
- **Gemini 同窗与热静默预热**：默认在后台静默预热 Gemini 视图，切入后顶部栏按钮自动变为 **Antigravity** 一键返回。
- **动态 Dock 与菜单栏托盘图标**：通过本地回环临时调试通道（`--inspect=127.0.0.1:0`，附着完成后立即关闭）实时同步 macOS 程序坞（`app.dock.setIcon`）与菜单栏图标。
- **开机自启与后台守护**：使用标准用户级 LaunchAgent 管理：
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **外部浏览器**：自动发现 `/Applications` 与 `~/Applications` 中的 Brave、Chrome、Edge、Vivaldi、Opera、Chromium，免扩展接入 Chrome DevTools MCP。
- **电脑操作（Computer use）**：自动下载并校验官方 macOS 通用架构驱动（`cua-driver-rs-0.68.0-darwin-universal-binary.tar.gz`），以直连模式（`--direct`）运行，并在设置页内置**辅助功能**与**录屏与系统录音**快捷跳转按钮。详见[电脑操作指南](../docs/zh/COMPUTER_USE.md)。
- **插件自动更新**：支持通过 `L245T/antigravity-plugin-macos` 的 `darwin-universal` 发行包检查与安全更新，详见[插件更新说明](../docs/zh/UPDATES.md)。

## 本地数据路径

- 配置与状态：`~/Library/Application Support/antigravity-plugin/`
- 已安装运行时：`~/Library/Application Support/antigravity-plugin/runtime/`
- 官方 Antigravity 配置：`~/Library/Application Support/Antigravity/`

## 停用与停止

```bash
./macos/disable.sh
```

该命令会停止后台守护进程、移除 LaunchAgent 并恢复原生图标，同时完整保留你的个人偏好设置与 Gemini 登录会话。
