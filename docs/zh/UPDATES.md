<p align="center">
  <a href="../UPDATES.md">English</a> · <strong>简体中文</strong> · <a href="../zh-TW/UPDATES.md">繁體中文</a>
</p>

# 🔄 插件更新（Plugin updates）

使用对应平台（macOS、Linux 或 Windows）的安装脚本安装一次后，即可在**设置 → 应用 → 插件更新（Settings → Application → Plugin updates）**中管理插件版本。

- **自动安装插件更新**：受管稳定版默认开启。后台助手每 24 小时检查一次更新（首次安装后会在启动不久检查一次），上次检查时间跨重启保留，且仅在后台助手运行时执行。
- **检查插件更新**：随时立即连接 GitHub 查询最新版本，不受 24 小时周期限制，即使关闭自动更新也可手动触发。若遇到网络异常、暂无正式 Release 或 GitHub API 限流，页面会清晰提示。
- **安装更新**：可手动触发安装检测到的新版本。自动安装会等待插件设置页/编辑器关闭且电脑操作配置空闲后再执行。
- 页面展示当前已安装版本、最新稳定版本、上次检查时间及进度/错误详情，并自动跳过预发布版与降级版本。

## 🔒 安全校验与回滚恢复

更新器独立于 Antigravity 原生更新机制，从 **L245T/antigravity-plugin-macos** 的 GitHub Releases 拉取发行包。在替换任何已安装文件之前，会严格校验压缩包大小、SHA-256 摘要、解压后逐文件哈希、目标平台、版本号以及与 `common/distribution.json` 一致的部署清单，拒绝相对路径穿越、重复路径和符号链接目标。信任边界为 GitHub HTTPS 与仓库所有权（SHA-256 用于确保完整性，不等同于独立发布者代码签名）。

更新过程仅替换插件自身运行时目录内的文件，不会改动官方 Antigravity 应用、对话/配置文件或插件偏好设置。重启后台助手期间，原生页面与内嵌 Gemini 页面保持挂载。更新成功后自动清理临时事务目录；若新版后台助手启动失败，独立更新器会自动回滚到上一版本并重新拉起（若回滚也因系统异常中断，重新运行对应平台安装脚本即可恢复）。

安装回执用于检测安装后是否手动修改过代码。本地开发/魔改版本和 `-dev`/预发布构建依然支持**检查插件更新**，但会自动暂停自动覆盖，防止你未发布的自定义改动丢失。重新运行安装脚本会刷新安装回执。插件更新永远不会修改你的本地 Git 源码仓库。

## 🖥️ 平台实现

- **macOS**：使用独立脱离的子进程更新器配合 `launchctl bootout` / `bootstrap` 重启 `com.antigravity-plugin.helper` LaunchAgent，全程无需管理员权限；发行包采用通用架构 `darwin-universal`（同时支持 Apple Silicon `arm64` 与 Intel `x64`）。
- **Linux**：使用独立的用户级 systemd 更新任务，避免重启助手时中断自身安装。
- **Windows**：使用独立脱离的后台进程与当前用户启动器，无需管理员权限或特权服务。

更新配置与状态保存在插件配置目录的 `updates/` 下。发行包不包含任何个人配置、对话、凭据或 Cua Driver。正式发布版本号必须单调递增且不可覆盖复用。

## 🛠️ 维护者构建

`scripts/build-update.cjs` 根据 `common/distribution.json` 生成 `linux-x64`、`win32-x64` 与 `darwin-universal` 三端更新包以及 `plugin-update.json` 清单。GitHub Actions 发布工作流（`.github/workflows/release.yml`）会在推送 `vX.Y.Z` 标签时校验版本号一致、运行回归测试、打包三端产物并自动上传到 Release。终端用户升级时无需安装 Git 或构建工具。
