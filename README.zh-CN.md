<p align="center">
  <img src="assets/logos/antigravity.svg?v=1.2.1" width="84" align="middle" alt="Antigravity logo">
  &nbsp;&nbsp;
  <img src="assets/logos/gemini.png" width="58" align="middle" alt="Gemini logo">
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="README.zh-TW.md">繁體中文</a>
</p>

# 🧩 Antigravity Plugin for macOS

[![Version 1.24.1](https://img.shields.io/badge/version-1.24.1-blue)](CHANGELOG.md)
[![Checks](https://github.com/L245T/antigravity-plugin-macos/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/L245T/antigravity-plugin-macos/actions/workflows/checks.yml)
[![macOS verified](https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-blue)](macos/README.zh-CN.md)
[![Upstream Linux & Windows](https://img.shields.io/badge/Linux%20%26%20Windows-upstream%20repo-lightgrey)](https://github.com/Riccardo-Vecchi/antigravity-plugin)
[![Unofficial](https://img.shields.io/badge/Google-unofficial-lightgrey)](NOTICE.md)
[![License 0BSD](https://img.shields.io/badge/license-0BSD-blue)](LICENSE)

基于上游[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)深度定制的**macOS专属移植与增强分支**，面向**macOS（Apple Silicon `arm64`与Intel `x64`）**上的Google Antigravity桌面应用。使用前需先单独安装官方Antigravity macOS应用——本插件**绝不修改**官方`Antigravity.app`包体、Apple代码签名或对话数据库。

> [!NOTE]
> - 本分支的所有定制、界面适配与实机测试均面向**macOS**（共享UI代码虽位于`common/`，但未在Linux/Windows做实机回归）。**Linux与Windows用户**请直接前往上游原仓库：[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)。
> - 本项目为独立开源项目，与Google无隶属或背书关系。Antigravity与Gemini名称及商标归Google所有，详见[NOTICE](NOTICE.md)。

## 🖥️ 平台说明

| 平台 | 推荐仓库 | 状态 |
| --- | --- | --- |
| 🍎 macOS（Apple Silicon `arm64`与Intel `x64`） | **本仓库**（[macOS使用指南](macos/README.zh-CN.md)） | **已实测通过**（macOS + Antigravity 2.36.0） |
| 🐧 Linux x86-64 | [上游原仓库（Riccardo-Vecchi/antigravity-plugin）](https://github.com/Riccardo-Vecchi/antigravity-plugin) | 由原项目维护（[Linux指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/linux/README.md)） |
| <img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows 11 x64 | [上游原仓库（Riccardo-Vecchi/antigravity-plugin）](https://github.com/Riccardo-Vecchi/antigravity-plugin) | 由原项目维护（[Windows指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/windows/README.md)） |

## 🔀 与原版（`Riccardo-Vecchi/antigravity-plugin`）的区别与核心改动

本分支的所有定制与验证均围绕**macOS**展开：

| 模块 | 上游原版（`antigravity-plugin`） | 本分支（`antigravity-plugin-macos`） |
| --- | --- | --- |
| **macOS平台支持** | 仅支持Linux与Windows | 完整macOS适配层（`macos/`）：用户级LaunchAgent后台守护与开机自启、Dock与菜单栏托盘图标同步、Chrome DevTools MCP浏览器自动发现、通用架构`cua-driver`（`arm64`+`x64`）及Unix Socket 104字节路径兼容 |
| **macOS电脑操作（Computer use）** | 不支持 | 适配官方macOS通用二进制包，以`cua-driver mcp --direct`直连运行（无需`CuaDriver.app`）；修复Antigravity新版Redux（`mcpServerStatesApi`）检测状态卡Pending的问题；设置页新增**辅助功能**与**录屏与系统录音**一键跳转按钮 |
| **原生macOS界面与浅色模式修复** | 偏暗色自定义卡片样式 | 全部插件设置区重构为Antigravity原生分组卡片样式并统一标注`(plugin)`标签；修复浅色模式残留黑色块；统一输入框与顶部工具栏按钮高度（`28px`）；重构**上下文窗口**弹窗为克制原生风格 |
| **Gemini视图切换体验** | 首次点击需等待5–10秒冷启动；页内悬浮返回按钮 | 新增**启动时后台预热Gemini**（默认开启），首次切换零等待；顶部栏按钮在**Gemini**与**Antigravity**间动态切换，自动隐藏页内冗余返回按钮 |
| **全链路i18n与原生界面汉化** | 仅插件控件跟随`<html lang>`，无语言选择器且不汉化原生界面 | 新增原生下拉语言选择（跟随系统/简体中文/繁體中文/English），默认优先匹配系统语言；新增安全可逆的**Antigravity原生界面汉化**（覆盖446+条设置、权限、快捷键、侧边栏文案与聊天区耗时/步数/文件变更/占位符）；支持**同步Agent规划、状态与对话标题语言** |
| **插件自动更新** | 仅面向Linux/Windows拉取原仓库Release | 独立重写为`L245T/antigravity-plugin-macos`更新器，支持`darwin-universal`打包与macOS `launchctl`安全热更新/失败自动回滚 |
| **多语言文档** | 仅英文文档 | 补齐**English / 简体中文 / 繁體中文（台湾习惯）**三语文档，设置页内的指南链接按当前语言自动跳转对应版本 |

## ✨ 核心功能

- **同窗口内嵌Gemini + 后台热预热**：点击顶部栏按钮（自动在**Gemini**与**Antigravity**间切换）或自定义快捷键（默认`Ctrl+Alt+G`）即可瞬间切换视图；默认后台静默预热，外部链接由系统默认浏览器打开。
- **插件+原生界面双层i18n（简中/繁中/英文）**：在**设置 → 外观 → 语言**通过下拉框切换，默认跟随系统语言；安全汉化插件与Antigravity原生设置页、权限弹窗、快捷键、侧边栏、步骤摘要与文件变更栏（切回英文可无损还原），并可选开启**同步Agent规划、状态与对话标题语言**（通过`~/.gemini/GEMINI.md`维护带标记规则）。
- **可选电脑操作（Computer use，Cua Driver 0.68.0）**：支持**整个桌面**或**选定的应用**白名单授权，内置SHA-256校验、7项连接自检与macOS系统权限一键直达。[电脑操作指南](docs/zh/COMPUTER_USE.md)。
- **免扩展外部浏览器（External browser）**：自动发现`/Applications`与`~/Applications`中的Chrome、Brave、Edge、Vivaldi、Opera或Chromium，通过Google官方`chrome-devtools-mcp`直连并复用已有登录态。[外部浏览器指南](docs/zh/BROWSER_USE.md)。
- **模型、推理深度与多Agent增强**：独立模型选择器与分段推理深度滑块（按模型记忆档位）、模型收藏/隐藏/排序/快捷键、🐝 **Swarm** / 🚀 **Boost** / **Teamwork**一键切换。
- **实时用量面板与原生风上下文窗口**：侧边栏独立**查看用量**弹窗，输入框旁提供克制原生风格的**上下文窗口与Token预算**明细及一键插入`/compact`。[上下文窗口说明](docs/zh/CONTEXT_BUDGET.md)。
- **离线资料库、项目图标与侧边栏模式**：内置**资料库（Library）**支持图片、PDF、Office、Markdown、音视频、HTML与3D模型纯本地离线预览（[详情](docs/zh/LIBRARY.md)）；支持自定义项目图标/Emoji/颜色；支持展开、紧凑与悬停展开侧边栏。
- **动态Dock与菜单栏图标、开机自启与自动更新**：支持固定或动态随视图切换的macOS Dock与菜单栏图标，支持LaunchAgent开机自启与安全校验更新。[插件更新说明](docs/zh/UPDATES.md)。

## 📸 界面预览

<table width="100%">
  <tr>
    <th width="50%">增强后的Antigravity主界面</th>
    <th width="50%">同窗口内嵌Gemini视图</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/antigravity-demo.png?v=1.22.0" width="560" alt="紧凑侧边栏、Swarm模式与推理深度滑块"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/gemini-demo.png" width="560" alt="同窗口内嵌Gemini页面"></td>
  </tr>
  <tr>
    <th width="50%">应用与托盘图标设置</th>
    <th width="50%">启动视图与开机自启</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/preferences.png" width="560" alt="固定或动态应用图标设置"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/startup.png" width="560" alt="启动视图与开机自启设置"></td>
  </tr>
  <tr>
    <th width="50%">离线资料库（3D/文档预览）</th>
    <th width="50%">电脑操作（Computer use）</th>
  </tr>
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/library.png?v=1.10.1" width="560" alt="资料库交互式3D模型预览"></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/computer-use.png?v=1.11.0" width="560" alt="电脑操作访问范围与自检界面"></td>
  </tr>
</table>

## 🚀 安装指南

### 🍎 macOS（Apple Silicon与Intel）

请先安装最新版官方[Antigravity for macOS](https://antigravity.google/download)。运行时直接复用Antigravity内置Electron Node环境，无需单独安装Node.js。

```bash
git clone https://github.com/L245T/antigravity-plugin-macos.git
cd antigravity-plugin-macos
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

- **后续启动**：通过Spotlight（`Cmd+Space`）或`~/Applications/Antigravity (Customized).app`打开**Antigravity (Customized)**，或在终端运行`./macos/start.sh`。
- **更新/热重载本地改动**：运行`./macos/install.sh`，会自动重启后台助手并将最新UI热更新到运行中的Antigravity。
- **停用插件助手**：运行`./macos/disable.sh`（完整保留个人偏好与Gemini登录态）。
- 更多配置（自定义应用路径`--app-path`、Dock图标、系统权限说明）请参阅[macOS指南](macos/README.zh-CN.md)。

### 🐧 Linux与<img src="assets/logos/windows.svg" width="18" alt="Windows"> Windows

请前往上游原仓库**[Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)**安装：

- **Linux**：[上游Linux安装指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/linux/README.md)
- **Windows**：[上游Windows安装指南](https://github.com/Riccardo-Vecchi/antigravity-plugin/blob/main/windows/README.md)

## 📚 完整文档

- [macOS使用指南](macos/README.zh-CN.md) · [English](macos/README.md) · [繁體中文](macos/README.zh-TW.md)
- [电脑操作（Computer use）指南](docs/zh/COMPUTER_USE.md) · [English](docs/COMPUTER_USE.md) · [繁體中文](docs/zh-TW/COMPUTER_USE.md)
- [外部浏览器（External browser）指南](docs/zh/BROWSER_USE.md) · [English](docs/BROWSER_USE.md) · [繁體中文](docs/zh-TW/BROWSER_USE.md)
- [配置与使用参考](docs/zh/CONFIGURATION.md) · [English](docs/CONFIGURATION.md) · [繁體中文](docs/zh-TW/CONFIGURATION.md)
- [上下文窗口与Token预算](docs/zh/CONTEXT_BUDGET.md) · [English](docs/CONTEXT_BUDGET.md) · [繁體中文](docs/zh-TW/CONTEXT_BUDGET.md)
- [离线资料库（Library）说明](docs/zh/LIBRARY.md) · [English](docs/LIBRARY.md) · [繁體中文](docs/zh-TW/LIBRARY.md)
- [插件更新与回滚机制](docs/zh/UPDATES.md) · [English](docs/UPDATES.md) · [繁體中文](docs/zh-TW/UPDATES.md)
- [隐私与数据边界](docs/zh/PRIVACY.md) · [English](docs/PRIVACY.md) · [繁體中文](docs/zh-TW/PRIVACY.md)

## 🛠️ 开发与验证

`common/`包含跨平台运行时、多语言词库与UI控制器；`macos/`包含macOS平台适配器与脚本；`common/distribution.json`定义部署文件清单。运行`node --test tests/*.test.cjs`可执行自动化测试。详见[贡献指南](https://github.com/L245T/antigravity-plugin-macos/blob/main/CONTRIBUTING.md)与[开发文档](docs/DEVELOPMENT.md)。

## 📜 开源许可与致谢

本项目基于[Riccardo Vecchi](https://github.com/Riccardo-Vecchi/antigravity-plugin)的开源集成代码衍生，并在本仓库完成macOS移植与增强。集成代码遵循[0BSD](LICENSE)许可协议；Google相关品牌资产不在开源许可范围内，详见[NOTICE](NOTICE.md)。
