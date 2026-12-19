# 功能相互关联与联动调整参照Check表格

> **用途**：本仓库模块高度协作，修改单一功能时常会隐性影响其他面板、主题、省电策略、多语言词库、原生桌宠或构建签名流程。**所有开发Agent在改动代码前后，必须先按本表核查关联项并补跑对应回归测试**，避免顾此失彼。
> **关联参照**：Antigravity官方宿主升级兼容核查见[UPGRADE_COMPATIBILITY_CHECKLIST.md](UPGRADE_COMPATIBILITY_CHECKLIST.md)。

---

## 一、核心功能关联与联动Check矩阵

| # | 当你调整以下功能/位置 | 必须同步核查的关联模块与文件 | 关键联动检查项（避免踩坑） | 必跑验证测试 |
| --- | --- | --- | --- | --- |
| 1 | **模型名称/新增模型/模型面板/思考档位** | `common/model-ui.js`<br>`common/model-controls.js`<br>`common/model-controls.cjs`<br>`common/usage-dashboard.js`<br>`common/context-budget.cjs`<br>`common/native-locales.json` | 1. 窄输入框渐进压缩`shortVariantName()`需兼容有/无版本号命名（统一优先丢弃厂商、保留模型名）<br>2. 模型健康时间线需自动纳入新模型，不漏显<br>3. 保留原版刷新按钮右侧布局，不渲染方框元素徽章、不回退已删除的「管理模型/收藏/隐藏」<br>4. 新模型Tooltip（如Helium）须补齐8语种译文 | `tests/i18n.test.cjs`<br>`tests/browser/model-controls.spec.cjs`<br>`tests/browser/model-preferences.spec.cjs` |
| 2 | **界面蓝色/主题强调色/浅深色切换** | `common/google-glow.js`<br>`common/model-ui.js`<br>`common/teamwork-badge.js`<br>`common/app-settings.js`<br>`common/computer-use-settings.js`<br>`common/gemini-inline.js`<br>`common/native-i18n.js`<br>`common/flow-image.js`<br>`common/renderer.js`<br>`common/library-ui.js`<br>`common/gemini-origin.js`<br>`common/pet-bridge.cjs` | 1. 全仓蓝色/强调色必须统一绑定官方`var(--primary)`，禁止散落写死`#4285F4`/`#2563EB`（仅作为fallback）<br>2. 明暗主题CSS统一「默认浅色，`:root.dark`/`[data-theme="dark"]`/`body.theme-dark`覆写深色」<br>3. 主题切换需联动桌宠`set_dark`更新气泡与Linux右键菜单配色 | `tests/google-glow.test.cjs`<br>`tests/teamwork-badge.test.cjs`<br>`tests/browser/model-preferences.spec.cjs` |
| 3 | **离电省电模式/供电状态(`AC ↔ Battery`)** | `common/power-state.cjs`<br>`common/app-preferences.cjs`<br>`common/app-settings.js`<br>`common/native-workarounds.js`<br>`common/right-panel-ui.js`<br>`common/google-glow.js`<br>`common/teamwork-badge.js`<br>`common/context-budget.js`<br>`common/computer-use-settings.js`<br>`common/plugin-update-settings.js`<br>`common/daemon.cjs`<br>三端桌宠源码 | 1. 独立总开关位于**设置 → 插件 → 省电设置**（`batteryPowerSave`，默认开启）<br>2. **严禁重复实现雪花省电**（必须复用原有`BATTERY_SNOW_FRAME_MS = 33`与失焦暂停逻辑）<br>3. 挂载官方`.no-animations`须用标记位防误删宿主原有类，并保留`animate-spin`<br>4. 离电下`google-glow`须走单段无断点`1600ms`渐出曲线，桌宠CDP轮询与各前端轮询联动降频 | `tests/google-glow.test.cjs`<br>`tests/browser/app-settings.spec.cjs`<br>`tests/pet.test.cjs` |
| 4 | **顶部标题栏按钮/Subagent与后台任务徽章/流光动画** | `common/teamwork-badge.js`<br>`common/teamwork-badge.cjs`<br>`common/google-glow.js`<br>`common/gemini-switch.js`/`css`<br>`common/header-placement.js`<br>`common/pet-bridge.cjs` | 1. 徽章插入/移除挤压相邻按钮时须调用`__AGGoogleGlow.syncNow()`，防止发光框错位套到旁边按钮<br>2. 按钮`:active`微缩、尺寸变动、悬停或点击**禁止调用`restartSweep()`打断正在运行的流光动画**（依赖`pathLength="100"`平滑贴合）<br>3. 后台任务与Subagent采集变更需同步核查桌宠伴星计数 | `tests/google-glow.test.cjs`<br>`tests/teamwork-badge.test.cjs`<br>`tests/browser/model-preferences.spec.cjs` |
| 5 | **设置页分组/开关迁移/独立设置页** | `common/app-settings.js`<br>`common/settings-navigation.js`<br>`common/app-preferences.cjs`<br>`common/computer-use-settings.js`<br>`common/plugin-update-settings.js`<br>`common/locales.json`<br>`common/native-i18n.js`<br>`tests/browser/app-settings.spec.cjs` | 1. 迁移或增删「插件」页卡片后，必须同步更新`app-settings.spec.cjs`中的`cardOrder`与原位置移除断言<br>2. 字体、字号、开关尺寸须继承`syncNativeSettingsTheme()`采样变量，禁写`system-ui`/`-apple-system`<br>3. 弹窗`<dialog>`必须直接挂在`document.body`并设`data-browser-occluder="true"`<br>4. 所有新增标题与描述必须补齐8语种词条 | `tests/i18n.test.cjs`<br>`tests/browser/app-settings.spec.cjs` |
| 6 | **多语言支持/语种增删/文案更新** | `common/app-preferences.cjs`<br>`common/i18n.js`<br>`common/locales.json`<br>`common/native-i18n.js`<br>`common/native-locales.json`<br>`common/daemon.cjs`<br>`{macos,linux,windows}/desktop.cjs`<br>`common/planning-language-rule.cjs`<br>三端桌宠`PetLocale` | 1. `app-preferences.cjs`的`LANGUAGES`白名单须与`daemon.cjs`、三端`desktop.cjs`保持一致（避免新语种被静默回退`en`）<br>2. 所有渲染器须动态读取`globalThis.__AGPAI18n`，禁止顶层静态缓存导致热重载后语言不刷新<br>3. 简中/繁中严禁中英数字间多余空格，`zh-TW`须用台湾用语<br>4. 宠物文案变更需同步`State.swift`与`state.hpp` | `tests/i18n.test.cjs`<br>`tests/pet.test.cjs` |
| 7 | **桌面宠物（形态/顺序/着色器/交互/IPC/发布）** | `native/pet/pet-macos/(State,Geometry,Shaders,PetView,main).swift`<br>`native/pet/pet-common/(state.hpp,geometry.hpp,test_core.cpp,PROTOCOL.md)`<br>`native/pet/pet-windows/(main.cpp,shaders_hlsl.hpp)`<br>`native/pet/pet-linux/(main.cpp,shaders_gles.hpp)`<br>`assets/icons/pet-*.png`<br>`common/app-settings.js`<br>`common/app-preferences.cjs`<br>`common/pet-bridge.cjs`<br>`common/pet-release.cjs`<br>`common/daemon.cjs`<br>`common/locales.json` | 1. **四宠顺序全仓统一**：`1.反重力拱(prism) → 2.双子星芒(gemini) → 3.流光灵珠(ferro) → 4.莫比乌斯环(mobius)`（下拉框、三端右键菜单、Tab/`1-4`快捷键、`test_core.cpp`、8语种描述）<br>2. 任一端修改着色器、切换球体动画、伴星轨道或IPC命令时，必须三端(`MSL`/`HLSL`/`GLES`)与`State.swift`/`state.hpp`同步<br>3. 常驻气泡状态单击/任意状态双击须三端统一回发带`state`的`activate_host`<br>4. 改动原生代码后须重跑`test_core.cpp`、6架构交叉编译、双端签名与刷新`SHA256SUMS.txt` | `clang++ -std=c++20 -Werror native/pet/pet-common/test_core.cpp`<br>`tests/pet.test.cjs`<br>`scripts/test-pet-{macos,linux}.sh`<br>`scripts/test-pet-windows.ps1` |
| 8 | **思考过程翻译/代理网络请求** | `common/translate-service.cjs`<br>`common/daemon.cjs`<br>`common/native-i18n.js`<br>`common/locales.json` | 1. 代理429/403**禁止静默回退直连**，直连429/403**禁止降级Daemon**，防止放大限流<br>2. 429/403须进入全局冷却退避且不污染`failedKeys`，前端展示`rateLimited`态<br>3. 流式输出期尾段防抖+全局并发队列上限`2`（队列清理用`.then(fn, fn)`防`unhandledRejection`）<br>4. 跳过`<pre>`代码块并在译文层原样保留 | `tests/thinking-translate.test.cjs`<br>`tests/i18n.test.cjs` |
| 9 | **输入框底栏布局/上下文圆环/速度胶囊/轮次耗时** | `common/model-controls.js`<br>`common/context-budget.js`/`cjs`<br>`common/usage-dashboard.js`<br>`common/native-i18n.js`<br>`common/window-polling.cjs`<br>`common/pet-bridge.cjs` | 1. 窄屏响应式两行流式布局（FLIP动画）须同步验证权限图标、模型紧凑名、思考档位不被裁剪、右侧尾控件不越界<br>2. 实时`tok/s`计算口径改动需同步检查桌宠`streaming`高速阈值(`> 60 tok/s`)<br>3. 消息底栏`#N`与耗时标签须保持无前导中点`·`与`tabular-nums` | `tests/browser/model-controls.spec.cjs`<br>`tests/pet.test.cjs` |
| 10 | **Gemini融合双栏/WCV透明挖空/外链** | `common/gemini-switch.js`/`css`<br>`common/gemini-sidebar.js`<br>`common/gemini-sidebar-cache.cjs`<br>`common/gemini-origin.js`/`cjs`<br>`common/gemini-inline.js`<br>`common/gemini-links.cjs`<br>`{macos,windows}/native-controller.cjs`<br>`common/app-settings.js` | 1. 切换视图严禁销毁重建guest（会丢失草稿与页面状态）<br>2. 任何悬浮弹窗/下拉框覆盖在WCV区域上方时须带`data-browser-occluder="true"`或列入挖空例外<br>3. 禁用「启用Gemini融合」实验开关后须完整释放侧栏、缓存与事件监听 | `tests/google-glow.test.cjs`<br>`tests/browser/app-settings.spec.cjs` |
| 11 | **任意渲染注入脚本改动/新增运行时文件** | 目标`common/*.js`顶部`const VERSION`<br>`common/versions.cjs`<br>`common/daemon.cjs`（注入守卫）<br>`common/distribution.json`<br>`common/prepare-reload.cjs` | 1. **改完任意`common/*.js`必须同步递增脚本内`VERSION`与`common/versions.cjs`对应字段**，否则热重载守卫跳过更新<br>2. 新增运行时文件必须登记进`common/distribution.json`（影响macOS `.app`与Windows `.exe`启动器打包内容）<br>3. 每个控制器`destroy()`须彻底释放DOM、样式、观察者与全局监听，确保热重载无残留 | `tests/runtime-versions.test.cjs`<br>`npm run lint && npm run typecheck` |
| 12 | **Computer Use/外部浏览器/Google Flow扩展** | `common/computer-use-*.cjs`/`js`<br>`common/computer-use-skill.md`<br>`common/browser-*.cjs`<br>`common/flow-*.cjs`/`js`<br>`common/flow-image-skill.md`<br>`common/daemon.cjs`<br>`docs/{COMPUTER_USE,BROWSER_USE}.md`（三语） | 1. 升级Cua Driver须在`computer-use-release.cjs`校验各平台SHA-256并保留旧版本以便清理<br>2. 修改`docs/COMPUTER_USE.md`路径须同步检查`computer-use-settings.js`在线跳转链接与`tests/macos.test.cjs`<br>3. 修改托管`SKILL.md`或MCP工具清单须验证`daemon.cjs`启动自动同步<br>4. Flow提示词默认保持用户请求语言，不擅自翻译或加英文前缀 | `tests/macos.test.cjs`<br>`tests/runtime-versions.test.cjs` |
| 13 | **文档更新/版本号正式提升/打包与双端代码签名** | `common/versions.cjs`(`suite`)<br>`package.json` & `package-lock.json`<br>`README.{md,en.md,zh-TW.md}`<br>`CHANGELOG.{zh-CN.md,md,zh-TW.md}`<br>`{macos,linux,windows}/README*.md`<br>`docs/{,en/,zh-TW/}*.md`<br>`common/pet-release.cjs`<br>`scripts/build-pet-all-local.sh`<br>`scripts/sign-windows-simplysign.sh`<br>`macos/build-app.sh`<br>`windows/build-launcher.sh` | 1. 正式升版须同步`versions.cjs`(`suite`)、`package.json`、`package-lock.json`及三语`README`/`CHANGELOG`<br>2. **打包先后顺序不可颠倒**：Windows必须先签`windows/*.ps1` → 再用已签名`.ps1`重建`win32-*.exe`启动器 → 再签启动器与桌宠`.exe` → 最后`--repack-only`刷新`SHA256SUMS.txt`<br>3. 只要改动了`common/`内任意JS或`windows/*.ps1`，发布前必须重打并重新签名macOS `.app`与Windows启动器`.exe`<br>4. 桌宠二进制重新编译签名后，正式发布前须将新`SHA256SUMS.txt`写入`common/pet-release.cjs` | `tests/release-notes.test.cjs`<br>`tests/runtime-versions.test.cjs`<br>`codesign --verify --deep --strict`<br>`spctl --assess` |

---

## 二、按修改文件路径5秒速查索引

改完下列任一路径后，直接回查上表对应编号：

- `common/model-ui.js` / `common/model-controls.js` / `common/model-controls.cjs` → 查 **#1、#2、#9、#11**
- `common/google-glow.js` / `common/teamwork-badge.js` → 查 **#2、#3、#4、#11**
- `common/app-settings.js` / `common/app-preferences.cjs` / `common/settings-navigation.js` → 查 **#2、#3、#5、#6、#11**
- `common/locales.json` / `common/native-locales.json` / `common/native-i18n.js` → 查 **#1、#5、#6、#8、#11**
- `common/native-workarounds.js` / `common/right-panel-ui.js` / `common/power-state.cjs` → 查 **#2、#3、#11**
- `common/translate-service.cjs` / `common/daemon.cjs` → 查 **#3、#6、#7、#8、#12**
- `common/gemini-*.js` / `common/gemini-*.cjs` / `common/flow-*.cjs` → 查 **#2、#4、#10、#11、#12**
- `native/pet/**` / `common/pet-bridge.cjs` / `common/pet-release.cjs` → 查 **#2、#3、#6、#7、#13**
- `windows/*.ps1` / `macos/build-app.sh` / `windows/build-launcher.sh` / `common/distribution.json` → 查 **#11、#13**
- `common/versions.cjs` / `package.json` / `CHANGELOG*.md` / `README*.md` → 查 **#11、#13**

---

## 三、所有改动通用的收尾守门清单

1. **版本守卫**：修改过`common/*.js`是否已同步递增文件内`VERSION`与`common/versions.cjs`？
2. **热重载卫生**：新加的DOM、`<style>`、定时器、事件监听与`MutationObserver`是否全部在`destroy()`中干净释放，且`MutationObserver`接入`__AGPAAffectsRegion`？
3. **跨平台闭环**：前端逻辑是否放在`common/`？涉及本地化/路径/托盘/桌宠的改动是否同步覆盖macOS、Windows、Linux三端？
4. **排版与规范**：新增中文文案与文档是否满足零多余空格与全半角括号规范？
5. **最小回归**：是否已跑通`npm run lint`、`npm run typecheck`、对应Node单测与Playwright浏览器测试？
