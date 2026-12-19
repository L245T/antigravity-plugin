# Antigravity新版本发布后兼容性检查Checklist

> **适用范围**：每次Google Antigravity官方桌面端发布新版本（如`2.40.x → 2.41.x → 2.42.x`）后，开发与维护Agent必须按本Checklist逐项审计、定位破坏性变化并补齐兼容与回归测试。
> **关联参照**：修改任意模块前，须同时对照[功能相互关联与联动调整参照Check表格](FEATURE_DEPENDENCY_MATRIX.md)排查耦合项；排查历史版本结论参见[HOST_COMPATIBILITY.md](HOST_COMPATIBILITY.md)与[NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md)。

---

## 阶段0：零侵入静态基线采集（必做）

- [ ] **确认官方新版本号与渠道**：读取本地已安装Antigravity的`Info.plist`/`package.json`版本号，并核对[官方更新日志](https://antigravity.google/docs/changelog?tab=hub)。
- [ ] **只读解包对比（严禁改动官方包）**：将新版前端静态资源只读解包至临时目录（或`scratch/`，绝不写入仓库），与上一版本对比以下差异：
  - 新增/改名/移除的`data-testid`、关键容器类名、Tailwind变量（`--primary`、`--card`、`--border`、`.surface-glass`、`.no-animations`）
  - 新增/改名的模型名称、默认思考档位、模型介绍Tooltip与上下文窗口上限
  - 新增/改动的设置页分组、导航项与官方实验开关（如`enable-i18n`、官方`computer-use`等；**遵循不强开官方隐藏开关原则**，仅评估共存与退让逻辑）
  - 新增的静态与动态英文界面文案（含状态栏、步骤摘要、弹窗、时间格式）
- [ ] **选择性核对上游仓库**：检查原始上游仓库`Riccardo-Vecchi/antigravity-plugin`是否有新宿主兼容补丁；如需借鉴，严格按[AGENTS.md](../AGENTS.md)第1节**选择性移植**，绝不覆盖本仓库自有能力。

---

## 阶段1：启动链路、双协议回环与主进程附着

- [ ] **远程调试端口与协议双兼容**：确认官方新版本是否变更`--remote-debugging-port`启动参数、回环协议（`2.40+`的`http://127.0.0.1:<port>`与旧版`https://127.0.0.1:<port>`）或`DevToolsActivePort`格式。
  - 核查文件：`common/cdp-connection.cjs`、`common/daemon.cjs`、`{macos,linux,windows}/launcher.cjs`
- [ ] **Electron主进程附着与托盘降级**：验证早期V8 Inspector上下文竞态重试、无托盘环境优雅降级(`tray = null`)以及多窗口热重载不阻塞主界面。
  - 核查文件：`macos/native-attach.cjs`、`windows/native-attach.cjs`、`common/prepare-reload.cjs`
- [ ] **安全边界零回退**：确认特权绑定仅授予官方主帧本地回环默认执行上下文，绝不泄露给Gemini `<webview>`/`wcvBrowser`或预览`<iframe>`。

---

## 阶段2：模型目录、选择器、思考滑块与输入框自适应

- [ ] **新模型上线与改名适配**（历史高发坑：如`Gemini 4 Neon → Gemini Neon`、新增`Helium`）：
  - `common/model-ui.js`：核查`providerFor`、图标匹配、Tooltip介绍（`geminiVariants`）、分组分割线、原生配额图标(`decorateQuota`)；确认**不覆盖原版刷新按钮位置**、**不渲染方框元素徽章**、**不回退已移除的「管理模型/收藏/隐藏/其他」控件**。
  - `common/model-controls.js`：核查`shortVariantName()`在窄输入框下是否对全部新旧模型统一「优先丢弃厂商、保留具体模型名」（避免出现`Gem... High`），核查`selectionFor()`与双分区物理弹簧思考滑块（`Low`/`Medium`/`High`/`Extra High`及`Extra`紫色映射）、`Orchestrator`主/执行模型联动。
- [ ] **用量仪表盘健康时间线自动跟随**：确认`common/usage-dashboard.js`能自动纳入新上线模型，无硬编码白名单漏项。
- [ ] **上下文圆环与原生优先权**：核查`common/context-budget.cjs`的新模型上限与自动校准；当官方原生上下文指示器存在时优先让位于官方控件，预警阈值保持`70%`黄、`90%`红。

---

## 阶段3：多语言界面本地化（8语种）与官方i18n退让

- [ ] **官方内置i18n共存检查**：核查新版官方是否扩大了`enable-i18n`覆盖范围；确认`common/native-i18n.js`在官方已本地化页面正确退让、不发生双重翻译冲突，且跳过宠物页等插件自有页面。
- [ ] **补齐新增原生UI词条**：将阶段0提取的新增静态文案、动态正则（如`idle-status-text`运行计数、耗时、设置页新分组与描述、新模型Tooltip）补全至`common/native-locales.json`与`common/locales.json`（覆盖全部8语种：`en`/`zh`/`zh-TW`/`ja`/`ko`/`es`/`fr`/`de`）。
- [ ] **思考过程翻译保护**：确认官方思考过程DOM结构未破坏翻译按钮挂载、`<pre>`代码块原样保留、流式尾段防抖与429/403冷却退避（`common/translate-service.cjs`、`common/native-i18n.js`）。
- [ ] **排版与术语门禁**：核查中文零多余空格、半角/全角括号规范及台湾`zh-TW`习惯用语（运行`node --test tests/i18n.test.cjs`）。

---

## 阶段4：设置页入口、导航与原生主题字体对齐

- [ ] **设置入口防丢失检查**（历史高发坑：官方调整设置导航DOM导致插件设置页消失）：
  - 验证**设置 → 插件**（含更新、Gemini融合、界面增强、省电设置、原版兼容与修复）、**设置 → 桌面宠物**、**设置 → 电脑操作**、**设置 → 外观**（首页用量概览等）入口全部正常挂载、顺序正确、无重复分割线。
  - 核查文件：`common/app-settings.js`、`common/settings-navigation.js`、`common/computer-use-settings.js`、`common/plugin-update-settings.js`
- [ ] **原生字体、开关与主题强调色采样**：确认`syncNativeSettingsTheme()`仍能准确采样宿主字体、字号、开关几何与`var(--primary)`浅/深主题强调色，开关滑块对称、无硬编码蓝色残留。
- [ ] **弹窗居中与防遮挡**：确认`<dialog>`仍直接挂载于`document.body`、居中不被宿主Tailwind重置、带`data-browser-occluder="true"`不遭WCV穿透。

---

## 阶段5：标题栏、徽章、侧边栏与右侧面板

- [ ] **侧边栏项目虚拟化与图标恢复**：核查`common/project-presentation.js`、`common/renderer.js`对虚拟化项目`sectionId`、置顶/分组对话副标题、远程徽章、项目编辑入口及紧凑图标栏的识别是否正常。
- [ ] **顶部标题栏徽章与流光特效**：
  - 核查`common/teamwork-badge.js`/`cjs`对Redux `trajectorySummaries`、`agentStateProvider`与DOM的Subagent/后台任务采集是否仍然准确；
  - 核查`common/google-glow.js`在徽章动态插入导致按钮位移、按下`:active`缩放或点击弹窗时，流光边框贴合准确且不中断巡航动画。
- [ ] **消息底栏元数据**：核查轮次号(`#N`)、单轮任务耗时（无前导中点`·`）与实时`tok/s`速度指示器挂载位置及数值准确。
- [ ] **离电省电模式兼容**：核查官方新版新增的毛玻璃类名/持续动画类名是否需补充至`common/native-workarounds.js`与`common/right-panel-ui.js`；确认官方`.no-animations`仍受支持且不误停核心加载旋转动画(`animate-spin`)。

---

## 阶段6：Gemini融合双栏与Google Flow生图

- [ ] **Gemini双栏模式**：同时验证`2.40+`原生`wcvBrowser`L形透明挖空与旧版`<webview>`下的单点切换、冷启动预热、未登录提示、深浅主题同步、外链安全放行(`gemini-links.cjs`)与关闭融合开关后的完整回退。
- [ ] **Google Flow独立窗口与生图MCP**：核查官方内置图像生成或Google Flow页面DOM变化，验证预制清空/输入/提交与失败快速回退至`flow_inspect`/`flow_act`正常；确认托管`flow-image-skill.md`启动同步无异常。

---

## 阶段7：独立原生桌面宠物（3端×6架构）

- [ ] **宿主状态桥接采集**：核查`common/window-polling.cjs`、`common/pet-bridge.cjs`与`common/daemon.cjs`在新版官方DOM下能否准确识别`idle`/`thinking`/`streaming`/`attention`/`celebrate`/`error`、实时`tok/s`、Subagent数量与多窗口状态编排。
- [ ] **三端桌宠与默认引导**：确认安装/未安装提示弹窗、点击常驻气泡拉起主窗口并清除提醒、离电2D自动降维与`set_power("auto")`工作正常。

---

## 阶段8：第三方驱动与外部浏览器引擎

- [ ] **Cua Driver审核版本核验**：检查Cua Driver上游是否有新稳定版或与新版Antigravity的MCP握手变化；若升级，须更新`common/computer-use-release.cjs`各平台SHA-256并保留旧版本条目以便受管目录清理，同步更新三语`COMPUTER_USE.md`。
- [ ] **外部浏览器引擎与多窗口隔离**：检查新版官方内置Chrome DevTools MCP版本及外部浏览器（Playwright扩展`--background`与远程调试模式）多开窗口并行隔离是否正常（`common/browser-engine-release.cjs`、`common/browser-mcp.cjs`）。

---

## 阶段9：原版缺陷绕过的3+1退场审查

- [ ] **逐项复测已登记缺陷**：对照[NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md)中的每一项绕过开关，在官方新版本中关闭对应开关复测是否已由官方根治。
- [ ] **执行3+1退场周期**：
  - 官方首次修复当版：标记「已于官方`X.Y.Z`修复」，保留条件兼容；
  - 连续3个官方版本确认稳定无回退后，在第4个版本移除绕过代码并更新三语`NATIVE_WORKAROUNDS.md`。

---

## 阶段10：版本守门、全量校验与实机边界记录

- [ ] **版本与清单一致性**：凡修改了`common/*.js`渲染注入脚本，均已同步递增脚本内`VERSION`与`common/versions.cjs`对应字段；新增运行时文件已登记至`common/distribution.json`。
- [ ] **必跑自动化校验**：
  ```bash
  npm run lint
  npm run typecheck
  npm run format:check
  node --test tests/*.test.cjs
  npx playwright test tests/browser/model-controls.spec.cjs tests/browser/model-preferences.spec.cjs tests/browser/app-settings.spec.cjs tests/browser/renderer-performance.spec.cjs
  ```
- [ ] **流式性能守门**：确认`tests/browser/renderer-performance.spec.cjs`全绿，无`MutationObserver`绕过`__AGPAAffectsRegion`在流式输出期做全树查询。
- [ ] **实机验收与结论归档**：在真实新版Antigravity客户端上抽检启动、设置页、模型切换、i18n、Gemini融合、桌宠与离电省电；将本次兼容结论及「已实机验证 vs 仅自动测试覆盖」边界记录至[HOST_COMPATIBILITY.md](HOST_COMPATIBILITY.md)与三语`CHANGELOG`。
