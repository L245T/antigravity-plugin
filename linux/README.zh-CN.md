<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# 🐧 Linux安装与桌面集成指南

快速上手请参阅[主README](../README.zh-CN.md)，共享配置与会话说明请参阅[配置参考](../docs/zh/CONFIGURATION.md)。

## 已测试Linux环境

- 官方Antigravity Linux x86-64 AppImage（具体测试版本请参阅[主README](../README.zh-CN.md)平台说明表）。
- Zorin OS（**GNOME Shell 46**、Wayland、Zorin任务栏与Zorin AppIndicator）。
- Node.js **22+**（需内置`fetch`与`WebSocket`）。
- Python 3（带PyGObject/Gio）、用户级systemd会话、`update-desktop-database`与`gtk-update-icon-cache`。

插件通过本机回环调试端口附着渲染层。从Antigravity 2.33.0起，插件会在检测到的应用启动器及其自管登录启动项中显式启用本机调试参数。其他应用版本、打包格式、桌面环境或后续Google界面变动可能需要相应调整。托盘图标自定义会在运行时按环境自动检测且为可选项，不承诺覆盖所有Linux托盘实现。

## 在Linux上安装

请先安装最新版官方Antigravity AppImage。

Linux自动发现会优先读取XDG用户与应用系统目录中有效的Antigravity `.desktop`条目，接受带AppImage文件头的可执行文件（兼容带引号路径及启动参数）。对系统级启动器仅创建用户级覆盖条目，不会修改系统文件。

若未找到匹配启动器，发现逻辑会继续扫描常见AppImage目录（`~/.local/opt`、`~/.local/bin`、`~/Applications`、`~/AppImages`及系统下载目录）。仅当存在唯一镜像时才会自动生成用户启动器，遇到多个不同镜像时不会猜测版本。

如需手动指定安装路径，可运行`systemctl --user edit antigravity-plugin.service`并添加：

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

启动器需直接指向该AppImage（保留引号路径与既有参数）。若尚未配置调试端口，插件会自动追加`--remote-debugging-address=127.0.0.1 --remote-debugging-port=0`；停用时若命令仍匹配插件托管值则自动还原。保存后执行`systemctl --user restart antigravity-plugin.service`重启助手。若显式指定的路径无效会直接报错，而不会悄悄回退到其他应用；即使未检测到桌面启动器，其余共享控件依然保持可用。

官方Antigravity AppImage更新后自动重启时可能会遗漏本机调试启动参数。看到插件桌面通知后，请先保存当前工作，从Antigravity菜单选择**退出(Quit)**，再从应用菜单重新打开，插件即可自动重连。

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

如需在每次启动时从本地仓库自动增量同步（拉取新代码后无需重复执行`install.sh`），安装时加上`--source-sync`并通过`linux/start.sh`启动：

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

直接从克隆或解压后的仓库运行`./linux/start.sh`也会在首次启动时自动完成安装，文件未变化时跳过拷贝（且内置防降级保护，绝不会覆盖应用内已更新的更高版本）。

安装脚本会使用当前`node`可执行文件并创建用户级systemd服务，无需root权限或额外npm依赖，请保持所选Node.js运行时可用。

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

安装后请通过检测到的应用启动器打开Antigravity。若此前已在无调试参数状态下运行，请先完全关闭再重新打开一次。应用关闭期间后台助手会自动等待，并在新窗口打开时重新应用UI增强。

跨平台共享功能入口与macOS、Windows保持一致：

- **设置 → 外观**：固定Antigravity/Gemini或动态图标；语言选择器（**跟随系统/English/简体中文/繁體中文**），支持零闪烁可逆原生界面汉化（720+条文案、实时计时器、浮层提示及内置`/`与`@`菜单）及可选**同步Agent规划、状态与对话标题语言**。
- **设置 → 应用 → 启动**：启动视图、记住上次视图、**后台预热Gemini**（切屏双向自动聚焦输入框）、登录桌面自启以及可选**修复已知原生界面问题**开关（默认开启）。
- **设置 → 应用 → 插件更新**：自动/手动更新检查与可逆启停开关。
- **设置 → 快捷键**：可自定义视图切换快捷键（默认`Ctrl+Alt+G`），支持重设与禁用。
- **输入框与模型选择器**：精简模型行与自动分组细线、苹果物理弹簧拖动吸附思考档位选择器（点选/拖动后保持展开）以及多Agent模式快捷切换。
- **项目 ⋯ → 编辑**：自定义项目图标、Emoji、颜色与搜索。

## Linux动态图标工作原理

启动器保留原有应用身份并使用稳定的图标文件路径，按需同步兼容路径及用户hicolor主题中的现有Antigravity图标；原始图片完整备份以便还原，Gemini源素材与可变显示文件隔离存放。

GNOME在图标文件更新后仍可能保留缓存。后台助手会短暂切换到一个继承当前主题的空内部主题再恢复原偏好，以无感刷新图标缓存（无需重启Shell），并记录恢复状态以兼容中断或用户并发切主题的场景。

托盘支持复用Zorin/GNOME AppIndicator的`custom-icons`设置来匹配Antigravity指示器ID，保留其他应用指示器并备份原有覆盖项，不替换原生托盘进程或菜单。

## Linux本地文件与数据路径

```text
~/.local/share/antigravity-plugin/       已安装代码与图标资源
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  仅记录上次视图
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  仅启用自启时存在
~/.config/Antigravity/Partitions/agpa-gemini/         Chromium托管的Gemini独立会话
```

项目文件、对话数据库与官方AppImage均不被修改。图标设置仅更新本地启动器与图标资源；开机自启仅维护本插件标记的启动项。

个人偏好与原始图标备份保存在本地且不纳入仓库。如需精确还原原始图标，请勿删除`icon-originals/`备份目录。

## 在Linux上更新、停用与还原

拉取最新代码后运行：

```bash
./linux/install.sh
```

安装脚本在重启后台助手时会尽量保留已打开的Antigravity/Gemini页面。若官方应用更新导致DOM、preload接口、调试端口或打包结构变化，可能需要同步更新插件适配。

如需停用插件并还原原始桌面与托盘图标：

```bash
./linux/disable.sh
```

该操作会停止后台助手并移除本插件的开机自启项；代码、偏好设置、图标备份与Google持久化网页会话仍保留在磁盘以便后续重新启用。停用会卸载内嵌Gemini视图，操作前请先保存或发送未提交的Gemini草稿。

## 🖱️ 电脑操作(Computer use)

打开**设置 → 电脑操作**即可按需安装Cua Driver、选择整个桌面或选定应用访问范围、执行MCP自检或断开连接。完整配置步骤、系统权限与限制请参阅[电脑操作指南](../docs/zh/COMPUTER_USE.md)。
