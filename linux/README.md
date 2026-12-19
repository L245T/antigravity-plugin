<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Linux 安装与使用指南（x86-64 & ARM64）

快速上手见 [主 README](../README.md)，所有设置项见 [配置参考](../docs/CONFIGURATION.md)。

## 已测试环境与依赖

- 官方 Antigravity Linux `x86-64` / `ARM64` AppImage。
- 实测桌面基准：Zorin OS（GNOME Shell 46、Wayland、Zorin 任务栏与 AppIndicator）。
- Node.js **22+**（需内置 `fetch` 与 `WebSocket`）。
- Python 3（带 PyGObject/Gio）、用户级 `systemd` 会话、`update-desktop-database`、`gtk-update-icon-cache`；原生桌面宠物基于 X11 + EGL/GLES3 + Cairo/Pango。

插件通过本机回环调试端口附着渲染层，并在检测到的应用启动器及自管开机项中显式启用本机调试参数。托盘图标按桌面环境自动检测，不承诺覆盖所有 Linux 托盘实现。

## 安装

先安装最新版官方 Antigravity AppImage。自动发现会优先检查 XDG 用户与系统目录中的 `.desktop` 启动器（对系统级启动器只生成用户级覆盖，不碰系统目录）；若未找到，则继续扫描 `~/.local/opt`、`~/.local/bin`、`~/Applications`、`~/AppImages` 和下载目录（仅在唯一镜像时自动生成启动器，遇到多个不同版本不猜测）。

如需显式指定路径，执行 `systemctl --user edit antigravity-plugin.service` 加入：

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

保存后执行 `systemctl --user restart antigravity-plugin.service`。若启动器尚未带调试参数，插件会自动追加 `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0`，停用时自动还原。

> 注意：官方 AppImage 自动更新后重启时可能漏掉本机调试参数。收到插件桌面提示后，先保存工作，从菜单选 **退出（Quit）**，再从应用菜单重新打开即可重连。

克隆仓库并安装：

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

如果需要每次启动自动同步本地仓库改动：

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

直接从仓库运行 `./linux/start.sh` 也会首次自动安装，文件没变自动跳过，且不会降级应用内已更新的更高版本。安装过程不需要 `root` 或额外 npm 依赖，查看后台服务状态：

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

安装后请从应用启动器打开 Antigravity（若此前未带调试参数运行，先彻底退出重开一次）。

## 主要入口

- **设置 → 外观**：应用与托盘图标模式；8 语种界面语言（跟随系统及 8 种语言）、Agent 规划语言同步与展开思考时抗限流按段翻译；首页本地用量卡与原生上下文指示器接管。
- **设置 → 插件**：插件更新、热重载与总开关；Gemini 融合（实验性）与后台预热；界面增强；**省电设置**（离电毛玻璃降级、2.2Hz 步进点阵与省略号、轮询降频）；原版兼容与修复开关。
- **设置 → 桌面宠物**：独立 C++20 + X11/EGL/GLES3 + Cairo/Pango 原生多语右键菜单桌宠，支持全屏避让、四宠与供电模式下拉切换及离电 8fps 像素 2D 降维。
- **设置 → 电脑操作**：按需安装官方 Linux `x86-64`/`ARM64` Cua Driver `0.77.0`，详见 [docs/COMPUTER_USE.md](../docs/COMPUTER_USE.md)。
- **设置 → 快捷键**：自定义视图切换快捷键（默认 `Ctrl+Alt+G`）。

## 动态图标如何工作

插件保留原版应用身份和稳定图标路径，备份原始图标用于还原。针对 GNOME 图标缓存问题，后台助手会短暂切换到一个继承当前主题的空临时主题再切回，以此无感刷新图标缓存（不重启 Shell）。托盘图标通过 Zorin/GNOME AppIndicator 的 `custom-icons` 匹配 Antigravity 指示器 ID，保留其他应用指示器。

## 本地文件路径

```text
~/.local/share/antigravity-plugin/       插件运行时与图标资源
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  上次视图记录
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  仅开启自启时存在
~/.config/Antigravity/Partitions/agpa-gemini/   独立的 Gemini 网页会话
```

官方 AppImage、项目文件与对话数据库均不被修改。请勿手动删除 `icon-originals/`，以便随时精确还原原图标。

## 更新与停用

拉取新代码后重跑 `./linux/install.sh` 即可。停用并还原图标：

```bash
./linux/disable.sh
```

停用会停止后台服务并移除自启项，保留偏好、图标备份与 Gemini 登录态；操作前请先保存未发送的 Gemini 草稿。
