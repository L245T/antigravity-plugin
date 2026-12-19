<p align="center">
  <strong>简体中文</strong> · <a href="en/BROWSER_USE.md">English</a> · <a href="zh-TW/BROWSER_USE.md">繁體中文</a> · <a href="ja/BROWSER_USE.md">日本語</a> · <a href="ko/BROWSER_USE.md">한국어</a> · <a href="es/BROWSER_USE.md">Español</a> · <a href="fr/BROWSER_USE.md">Français</a> · <a href="de/BROWSER_USE.md">Deutsch</a>
</p>

# 外部浏览器（External Browser）

无需安装浏览器扩展，也无需手动安装包，直接通过Google官方Chrome DevTools MCP工具连接你常用的Chromium浏览器与现有登录态。若需使用内置浏览器或其他原生后端，请参阅Antigravity官方[浏览器设置文档](https://antigravity.google/docs/browser)。

## 连接步骤

1. 打开**设置 → 浏览器 → 外部浏览器（Settings → Browser → External browser）**并开启开关。
2. 选择要连接的浏览器：
   - **macOS / Linux**：点击**连接浏览器(Connect browser)**，插件会直接打开浏览器的远程调试设置页。
   - **Windows**：复制设置页中显示的地址，粘贴到浏览器地址栏并进入**远程调试(Remote debugging)**设置页。
3. 在浏览器中启用**允许远程调试(Allow remote debugging)**。在Windows上返回Antigravity点击**连接浏览器**。随后在浏览器弹出的授权提示中点击允许。如果开启了多个配置文件、窗口或PWA应用，授权弹窗可能出现在其他窗口，请逐一确认。连接成功后，设置页状态会自动更新。

连接完成后，就可以在对话中直接让Antigravity使用你已连接的浏览器，执行页面导航、点击、填表、检查DOM结构、截图以及排查控制台和网络请求等操作。授权范围对应已连接的浏览器实例，而非逐个标签页单独共享。

首次连接可能需要稍作等待以让官方组件初始化当前标签页，期间界面会显示进度指示。如果误关了浏览器授权弹窗，再次点击**连接浏览器**即可。如果浏览器中未出现远程调试选项，请先升级浏览器（不同Chromium衍生版对远程调试的支持存在差异）。目前暂不自动扫描自定义配置目录。插件绝不会重启浏览器、修改浏览器偏好设置、复制配置文件或在后台擅自暴露调试端口。

## 控制选项

- **浏览器(Browser)**：切换连接目标，并自动关闭之前的工具会话。
- **启用/ 停用**：停用时会关闭工具进程并移除其专属MCP条目，页面仅保留开关。

所选浏览器会在本地记住。在浏览器允许的情况下会复用已有远程调试授权，必要时浏览器可能会再次请求确认。Antigravity原生的MCP工具审批规则同样适用。外部浏览器工具仅对原生Antigravity智能体可见，不会暴露给内嵌的Gemini网页。

### 浏览器自动化提示横幅

浏览器顶部显示的“正受到自动测试软件的控制”横幅由浏览器自身提供，插件无法修改或隐藏它。智能体配有**release_browser**工具，可在完成任务后主动释放控制；作为兜底机制，插件也会在**无浏览器操作60秒后**（含连接测试后）自动断开连接，并等待正在运行的操作完成。刷新设置页或发现工具不会保持连接或自动重连，已打开的窗口与标签页都会保留。后续发起新的浏览器任务时会按需重连。状态显示**按需就绪(Ready when needed)**表示配置已通过，当前处于已释放控制状态。如果断开后浏览器仍残留横幅，可在远程调试设置页关闭再重新打开**允许远程调试**以重置。请勿使用启动参数隐藏浏览器提示横幅。

## 兼容性

插件直接使用官方未分叉的`chrome-devtools-mcp`（当前固定审核版本为**1.12.0**）。当Antigravity自带版本较旧时，点击连接会自动从npm下载该固定版本并校验SHA-512完整性，然后私密解压到插件配置目录，无需npm命令、浏览器扩展或复制配置文件。如果内置版本已满足要求则直接复用。官方支持目标为Chrome与Chrome for Testing；检测到Brave、Edge、Chromium、Vivaldi、Opera时也会在列表中提供，通过相同的DevTools协议工作（具体兼容性取决于各浏览器的实现）。在macOS上会自动扫描`/Applications`与`~/Applications`中的受支持浏览器。

原生的`/browser`命令仍使用Antigravity自身的浏览器配置。本功能通过新增独立MCP注册提供官方DevTools工具，不劫持原生命令。

## 旧版扩展清理

插件已不再部署或依赖旧版Antigravity Browser扩展。老用户可以直接在浏览器扩展管理页卸载该扩展，不会影响浏览器配置、登录态和历史记录。

## 上游文档

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [浏览器连接配置说明](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)
- [Antigravity原生`/browser`命令文档](https://antigravity.google/docs/commands/browser)
