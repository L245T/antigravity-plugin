<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# macOS 安装与使用指南

面向 Apple Silicon（`arm64`）和 Intel（`x64`）Mac 的 [Antigravity Plugin](../README.md) 说明。

## 安装前准备

- 已安装官方 **Google Antigravity** macOS 客户端（默认在 `/Applications/Antigravity.app` 或 `~/Applications/Antigravity.app`）。
- 不需要单独安装 Node.js —— 后台进程直接复用 Antigravity 内置的 Electron Node 运行时（`ELECTRON_RUN_AS_NODE=1`）。
- 官方 `Antigravity.app`、`app.asar`、代码签名和会话数据库全程保持只读。

## 安装

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

常用参数：

- `--app-path "/path/to/Antigravity.app"`：指定自定义位置的官方客户端路径。
- `--source-sync`：把 `~/Applications/Antigravity (Customized).app` 绑定到当前本地仓库；后面拉取或修改源码后，直接重开应用或点「热重载」即可自动增量同步，不用重跑 `install.sh`。
- `--no-app-wrapper` / `--no-launchd`：跳过创建包装 `.app` 或后台 LaunchAgent。

### 自行打包独立 `.app` / `.dmg`

`Antigravity (Customized).app` 内置运行时和 `macos/bootstrap.cjs`，首次打开或文件变动时会自动同步到 `~/Library/Application Support/antigravity-plugin/runtime`，并带防降级保护（不会覆盖应用内已更新的更高版本）：

```bash
./macos/build-app.sh --output ./dist --dmg
# 使用 Apple Developer ID 签名：
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## 日常启动

安装完成后，请用以下任意方式打开 **Antigravity (Customized)**：

- 聚焦搜索（`Cmd+Space`）输入 `Antigravity (Customized)`
- 在访达打开 `~/Applications/Antigravity (Customized).app`
- 终端执行 `./macos/start.sh`

> 直接打开原版 `/Applications/Antigravity.app` 不会带本机调试参数（`--remote-debugging-port=0`），插件不会挂载。如果原版正在运行，先 `Cmd+Q` 彻底退出，再从 `Antigravity (Customized)` 启动即可。

## macOS 专属说明

- **8 语种界面与思考翻译**：支持跟随系统及 8 种界面语言，外加 Agent 规划语言同步与展开思考时 Google Translate 抗限流按段翻译。
- **原生 3D/2D 桌面宠物**：独立 Swift + Metal 4×MSAA 通用架构二进制（`arm64` & `x64`，已完成 Apple Developer ID 签名与公证）。支持反重力拱、双子星芒、流光灵珠、莫比乌斯环四种形态、四芒星 Subagent 伴星、拔电自动切 8fps 像素 2D 以及气泡单击直达主窗口；默认开启，未安装时启动后会弹出引导窗。
- **全站离电省电**：在 **设置 → 插件 → 省电设置** 独立开关，通过 `pmset` 检测拔电后自动将全站毛玻璃换成实体卡片色、用 2.2Hz 步进点阵与省略号替代 60fps 扫光、同时限频飘雪和后台轮询。
- **动态 Dock 与菜单栏托盘图标**：启动瞬间通过本机临时 Inspector（`--inspect=127.0.0.1:0`，附着完立刻关闭）同步 Dock 彩色图标和单色模板菜单栏图标。
- **Gemini 融合（实验性）**：在 **设置 → 插件 → Gemini 融合** 管理，默认后台预热内嵌 Gemini 页面，切换回主界面后右上角按钮自动切为 **Antigravity**。
- **后台守护与开机自启**：通过标准用户级 LaunchAgent 管理：
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **电脑操作（Computer Use）**：自动拉取并校验官方 macOS 通用架构驱动 `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz`，直连运行；设置页内置**辅助功能**与**录屏与系统录音**系统设置直达按钮。详见 [docs/COMPUTER_USE.md](../docs/COMPUTER_USE.md)。
- **外部浏览器**：自动发现 `/Applications` 与 `~/Applications` 中的 Chrome、Brave、Edge、Vivaldi、Opera、Chromium，支持 Playwright 扩展与远程调试双模式。详见 [docs/BROWSER_USE.md](../docs/BROWSER_USE.md)。
- **插件更新**：基于 `L245T/antigravity-plugin` 的 `darwin-universal` 发行包检查与安全回滚更新，详见 [docs/UPDATES.md](../docs/UPDATES.md)。

## 本地数据目录

- 插件配置与状态：`~/Library/Application Support/antigravity-plugin/`
- 插件运行时：`~/Library/Application Support/antigravity-plugin/runtime/`
- 官方 Antigravity 数据（只读不改）：`~/Library/Application Support/Antigravity/`

## 停用与还原

```bash
./macos/disable.sh
```

脚本会停止后台守护、移除 LaunchAgent 并还原原生图标，同时保留你的个人偏好和 Gemini 登录态。
