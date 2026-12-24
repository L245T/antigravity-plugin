<p align="center">
  <strong>简体中文</strong> · <a href="en/UPDATES.md">English</a> · <a href="zh-TW/UPDATES.md">繁體中文</a> · <a href="ja/UPDATES.md">日本語</a> · <a href="ko/UPDATES.md">한국어</a> · <a href="es/UPDATES.md">Español</a> · <a href="fr/UPDATES.md">Français</a> · <a href="de/UPDATES.md">Deutsch</a>
</p>

# 插件更新机制

使用对应平台（macOS、Linux或Windows）的安装脚本安装一次后，即可在**设置 → 插件 → 插件更新（Settings → Plugin → Plugin updates）**中管理插件版本。

- **自动安装插件更新**：受管稳定版默认开启。后台助手每24小时检查一次更新（首次安装后会在启动不久检查一次），上次检查时间跨重启保留，且仅在后台助手运行时执行。
- **热重载**：保留已打开的Gemini会话并重新注入最新渲染层模块，源码安装模式会先自动同步本地改动；Windows下采用优雅停机与命名管道退避重试以防止窗口卡顿。
- **检查插件更新（多语种更新说明）**：随时立即连接GitHub查询最新版本，不受24小时周期限制，即使关闭自动更新也可手动触发。检查到新版本后自动按界面生效语言展示对应更新内容（简体中文/English/繁體中文直显，其余语言回退英文并支持一键对照翻译）。若遇到网络异常、暂无正式Release或GitHub API限流，页面会清晰提示。
- **安装更新（含主进程变更强制重启与跨版本指引）**：当新版本清单声明`requiresFullRestart: true`、Release正文包含`<!-- agpa:requires-restart -->`标记，或检测到主进程启动器/控制器文件哈希变更时，安装前清晰告知需要完全重启，安装完成后提供一键退出并从定制版入口重启引导。同时拦截原版Antigravity「重启以更新」入口并在更新前给出重开指引；若官方客户端更新后自动重启遗漏本机调试参数，三端均会弹出系统桌面通知提醒重新通过定制入口打开。自动安装会等待插件设置页/编辑器关闭且电脑操作配置空闲后再执行。
- 页面展示当前已安装版本、最新稳定版本、上次检查时间及进度/错误详情，并自动跳过预发布版与降级版本。

## 安全校验与回滚恢复

更新器独立于Antigravity原生更新机制，从**L245T/antigravity-plugin**的GitHub Releases拉取发行包。在替换任何已安装文件之前，会严格校验压缩包大小、SHA-256摘要、解压后逐文件哈希、目标平台、版本号以及与`common/distribution.json`一致的部署清单，拒绝相对路径穿越、重复路径和符号链接目标。信任边界为GitHub HTTPS与仓库所有权（SHA-256用于确保完整性，不等同于独立发布者代码签名）。

更新过程仅替换插件自身运行时目录内的文件，不会改动官方Antigravity应用、对话/配置文件或插件偏好设置。重启后台助手期间，原生页面与内嵌Gemini页面保持挂载。更新成功后自动清理临时事务目录；若新版后台助手启动失败，独立更新器会自动回滚到上一版本并重新拉起（若回滚也因系统异常中断，重新运行对应平台安装脚本即可恢复）。

安装回执用于检测安装后是否手动修改过代码。本地开发/魔改版本和`-dev`/预发布构建依然支持**检查插件更新**，但会自动暂停自动覆盖，防止你未发布的自定义改动丢失。重新运行安装脚本会刷新安装回执。插件更新永远不会修改你的本地Git源码仓库。

## 平台实现

- **macOS**：使用独立脱离的子进程更新器配合`launchctl bootout` / `bootstrap`重启`com.antigravity-plugin.helper` LaunchAgent，全程无需管理员权限；发行包采用通用架构`darwin-universal`（同时支持Apple Silicon `arm64`与Intel `x64`）。
- **Linux**：使用独立的用户级systemd更新任务，避免重启助手时中断自身安装。
- **Windows**：使用独立脱离的后台进程与当前用户启动器，无需管理员权限或特权服务。

更新配置与状态保存在插件配置目录的`updates/`下。发行包不包含任何个人配置、对话、凭据或Cua Driver。正式发布版本号必须单调递增且不可覆盖复用。

## 维护者构建

`scripts/build-update.cjs`根据`common/distribution.json`生成`linux-x64`、`win32-x64`与`darwin-universal`三端更新包以及`plugin-update.json`清单（涉及主进程启动器/控制器更新时传入`--requires-restart`写入`requiresFullRestart: true`）；原生桌面宠物通过`scripts/build-pet-all-local.sh`输出全6架构归档（`darwin-universal`、`win32-x64`、`win32-arm64`、`linux-x64`、`linux-arm64`）与`SHA256SUMS.txt`（macOS经Apple Developer ID签名与公证，Windows脚本、启动器与桌宠二进制经Certum开源代码签名）。GitHub Actions(`.github/workflows/checks.yml`)在提交与PR阶段持续运行版本一致性、单测与回归检查，正式签名与公证产物在本地完成打包后统一发布到GitHub Release。终端用户升级时无需安装Git或构建工具。
