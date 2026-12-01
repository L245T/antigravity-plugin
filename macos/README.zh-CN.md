<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# Antigravity Plugin macOS使用指南

面向Apple Silicon（`arm64`）与Intel（`x64`）Mac的[Antigravity Plugin](https://github.com/L245T/antigravity-plugin)完整适配版（基于上游[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)）。

## 环境要求

- 已安装官方**Google Antigravity** macOS应用（默认位于`/Applications/Antigravity.app`或`~/Applications/Antigravity.app`）。
- 运行时无需额外安装Node.js —— 后台助手直接使用Antigravity内置Electron Node运行时（`ELECTRON_RUN_AS_NODE=1`）。
- 官方`Antigravity.app`包体、`app.asar`、代码签名与对话数据库**绝不会被修改**。

## 安装步骤

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

常用安装选项：

- `--app-path "/path/to/Antigravity.app"`：指定非默认位置的官方Antigravity路径。
- `--source-sync`：将`~/Applications/Antigravity (Customized).app`关联到当前本地仓库，此后拉取更新或修改代码后只需重新打开应用即可自动增量同步，无需手动重跑`install.sh`。
- `--no-app-wrapper` / `--no-launchd`：跳过创建包装`.app`或LaunchAgent。

### 独立自安装`.app` / `.dmg`打包

`Antigravity (Customized).app`已内置插件运行时与`macos/bootstrap.cjs`，首次打开或文件变更时自动同步到`~/Library/Application Support/antigravity-plugin/runtime`，且内置防降级保护（不会覆盖应用内自动更新过的更高版本）：

```bash
./macos/build-app.sh --output ./dist --dmg
# 如需使用Apple Developer证书签名：
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## 启动方式

安装完成后，可通过以下任意方式启动**Antigravity (Customized)**：

- **聚焦搜索（Spotlight）**：`Cmd+Space`搜索`Antigravity (Customized)`
- **访达 / 启动台**：打开`~/Applications/Antigravity (Customized).app`
- **终端**：运行`./macos/start.sh`

> [!NOTE]
> 直接打开原版`/Applications/Antigravity.app`不会启用本地调试通道（`--remote-debugging-port=0`），因此插件不会自动附着。若原版Antigravity已在运行，请先按`Cmd+Q`完全退出，再通过**Antigravity (Customized)**启动。

## macOS特性与适配

- **原生macOS视觉与界面汉化**：所有插件设置区统一为原生Antigravity分组卡片样式并标注`(plugin)`标签；支持简体中文 / 繁體中文 / English下拉切换、446+条原生界面汉化与Agent规划/标题语言联动。
- **Gemini同窗与热静默预热**：默认在后台静默预热Gemini视图，切入后顶部栏按钮自动变为**Antigravity**一键返回。
- **动态Dock与单色菜单栏托盘图标**：通过本地回环临时调试通道（`--inspect=127.0.0.1:0`，附着完成后立即关闭）实时同步macOS程序坞彩色图标（`app.dock.setIcon`）与原生单色模板菜单栏图标（`setTemplateImage(true)`）。
- **开机自启与后台守护**：使用标准用户级LaunchAgent管理：
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **外部浏览器**：自动发现`/Applications`与`~/Applications`中的Brave、Chrome、Edge、Vivaldi、Opera、Chromium，免扩展接入Chrome DevTools MCP。
- **电脑操作（Computer use）**：自动下载并校验官方macOS通用架构驱动（`cua-driver-rs-0.68.0-darwin-universal-binary.tar.gz`），以直连模式（`--direct`）运行，并在设置页内置**辅助功能**与**录屏与系统录音**快捷跳转按钮。详见[电脑操作指南](../docs/zh/COMPUTER_USE.md)。
- **插件自动更新**：支持通过`L245T/antigravity-plugin`的`darwin-universal`发行包检查与安全更新，详见[插件更新说明](../docs/zh/UPDATES.md)。

## 本地数据路径

- 配置与状态：`~/Library/Application Support/antigravity-plugin/`
- 已安装运行时：`~/Library/Application Support/antigravity-plugin/runtime/`
- 官方Antigravity配置：`~/Library/Application Support/Antigravity/`

## 停用与停止

```bash
./macos/disable.sh
```

该命令会停止后台守护进程、移除LaunchAgent并恢复原生图标，同时完整保留你的个人偏好设置与Gemini登录会话。
