/* Safe, reversible zh/zh-TW localization for native Antigravity UI chrome. */
(() => {
  "use strict";
  const VERSION = "1.2.30";
  let catalogs = globalThis.__AGPA_NATIVE_TRANSLATIONS__;
  delete globalThis.__AGPA_NATIVE_TRANSLATIONS__;
  const initialAutoTranslateThinking =
    globalThis.__AGPA_AUTO_TRANSLATE_THINKING__ === true;
  delete globalThis.__AGPA_AUTO_TRANSLATE_THINKING__;
  if (globalThis.__AGPANativeI18n?.version === VERSION) {
    globalThis.__AGPANativeI18n.setCatalogs(catalogs);
    globalThis.__AGPANativeI18n.setAutoTranslateThinking?.(
      initialAutoTranslateThinking,
    );
    return;
  }
  globalThis.__AGPANativeI18n?.destroy();
  const i18n = globalThis.__AGPAI18n;
  if (!i18n || !catalogs) return;

  const TOOLTIP_SELECTOR = [
    "[role=tooltip]",
    "[data-tooltip-popup]",
    "[data-preview-card-popup]",
    "[data-hover-card-popup]",
    ".react-tooltip",
  ].join(",");

  const POPUP_SELECTOR = [
    "[role=dialog]",
    "[role=menu]",
    "[role=listbox]",
    "[role=tooltip]",
    "[data-select-popup]",
    "[data-popover-popup]",
    "[data-tooltip-popup]",
    "[data-menu-popup]",
    "[data-preview-card-popup]",
    "[data-hover-card-popup]",
    "[data-popup]",
    "[data-floating-ui-portal]",
    "[data-radix-popper-content-wrapper]",
    "[data-side]",
    ".react-tooltip",
  ].join(",");

  const CHROME_SELECTOR = [
    "[data-testid=sidebar-split]",
    "[data-testid=pane-titlebar-toolbar]",
    "[data-testid=title-menu-bar]",
    POPUP_SELECTOR,
  ].join(",");

  const SKIP_SELECTOR = [
    "[data-agpa-gemini]",
    "[data-agpa-app-icon-setting]",
    "[data-agpa-language-setting]",
    "[data-agpa-startup-setting]",
    "[data-agpa-battery-power-setting]",
    "[data-agpa-context-override-setting]",
    "[data-agpa-shortcut-setting]",
    "[data-agpa-sidebar-setting]",
    "[data-agpa-plugin-updates]",
    "[data-agpa-computer-use-setting]",
    "[data-agpa-external-browser]",
    "[data-agpa-plugin-page]",
    "[data-agpa-pet-page]",
    "[data-agpa-pet-setting]",
    "[data-agpa-library-view]",
    "[data-agpa-effort-ui]",
    "[data-agpa-context-ui]",
    "[data-agpa-usage-ui]",
    "[data-agpa-model-ui]",
    "[data-agpa-thinking-translate-btn]",
    "[data-agpa-thinking-translation]",
    "[data-testid=conversation-row-sidebar]",
    "[data-testid=project-header]",
    "[data-testid=model-selector-trigger]",
    "[data-testid=model-selector-panel]",
    "[data-testid=model-selector-effort-option]",
    "[data-testid=orchestrator-picker-row]",
    "[data-testid=orchestrator-picker-effort]",
    "pre",
    "code",
    "textarea",
    "input",
    "script",
    "style",
    "[contenteditable=true]",
  ].join(",");

  const MODEL_PANEL_CHROME_ALLOWED = new Set([
    "Model",
    "Upgrade",
    "Upgrade for highest rate limits",
  ]);

  const PROSE_SKIP_SELECTOR =
    ".prose,[class*=markdown],[class*=Markdown],[data-testid*=user-input],[data-testid*=message-content],[data-testid=thinking-collapsible-content]";

  const MAIN_EXACT_ALLOWED = new Set([
    "Ask anything, @ to mention, / for actions",
    "Ask anything, @ to mention",
    "Message subagent, @ to mention, / for actions",
    "Message subagent, @ to mention",
    "Stop & send",
    "Stop current turn and send now",
    "Environment paused",
    "Resuming…",
    "Resume environment to load media",
    "Using computer · Thinking…",
    "Open automation",
    "Just now",
    "just now",
    "No automations yet",
    "No conversations yet",
    "Waiting for user input",
    "Waiting for approval",
    "Waiting for your approval",
    "Waiting for permission",
    "Waiting for command",
    "Waiting for background task",
    "Waiting for subagent",
    "Waiting for timer",
    "Running in background",
    "Background task",
    "Background Tasks",
    "No background tasks",
    "Cancel Task",
    "Overview",
    "Customize Sections",
    "Proceeded with",
    "Artifacts",
    "Subagents",
    "Subagent",
    "Side Questions",
    "Goals",
    "Documents",
    "Links",
    "Modified Files",
    "Uploads",
    "Skills Used",
    "Thinking",
    "Working",
    "Worked",
    "Waiting",
    "Completed",
    "Cancelled",
    "Canceled",
    "Failed",
    "Skipped",
    "Pending",
    "In progress",
    "Timed out",
    "Outside of Project",
    "Not in Project",
    "Yes, allow this time",
    "No (tell the agent what to do instead)",
    "Queued Messages",
    "Queued Message",
    "Sends after agent finishes working",
    "Quote",
    "Side Question",
    "Ask anything",
    "Ask a follow-up",
    "Message subagent",
    "Needs attention",
    "Action required",
    "Review required",
    "Permission required",
    "No tasks yet",
    "No active tasks",
    "No plugins installed",
    "No skills installed",
    "No rules yet",
    "No hooks configured",
    "No MCP servers configured",
    "No workflows yet",
    "No changes",
    "All changes",
    "Staged changes",
    "Unstaged changes",
    "Untracked files",
    "Changes",
    "Files",
    "Diff",
    "Terminal",
    "Browser",
    "Voice mode",
    "Listening...",
    "Connecting...",
    "Disconnected",
    "Reconnecting...",
    "Starting...",
    "Stopping...",
    "Paused",
    "Blocked",
    "Queued",
    "Running",
    "Done",
    "Copied to clipboard",
    "Comment on plan",
    "A holiday reset, on us",
    "Holiday reset gift",
    "Holiday gift",
    "Enjoy the reset!",
    "Enjoy the reset! Happy holidays.",
    "Happy holidays.",
    "Your Gemini usage limits have been reset!",
    "Hide holiday hat",
    "Hide Seasonal Touches",
    "Holiday reset",
    "Banked Resets",
    "Covered by Banked Resets",
    "Banked resets vault",
    "No banked resets",
    "Use banked reset",
  ]);

  // 2.43.0 official zh-CN / zh-TW catalogs still leave these newest holiday strings in English.
  const OFFICIAL_ZH_GAP_FILL = new Set([
    "A holiday reset, on us",
    "Holiday reset gift",
    "Holiday gift",
    "Enjoy the reset!",
    "Enjoy the reset! Happy holidays.",
    "Happy holidays.",
    "Your Gemini usage limits have been reset!",
    "Hide holiday hat",
  ]);

  const STEP_ACTION_VERBS = {
    Searched: ["已搜索", "已搜尋"],
    Searching: ["正在搜索", "正在搜尋"],
    Edited: ["已编辑", "已編輯"],
    Editing: ["正在编辑", "正在編輯"],
    Read: ["已读取", "已讀取"],
    Reading: ["正在读取", "正在讀取"],
    Viewed: ["已查看", "已檢視"],
    Viewing: ["正在查看", "正在檢視"],
    Created: ["已创建", "已建立"],
    Creating: ["正在创建", "正在建立"],
    Wrote: ["已写入", "已寫入"],
    Writing: ["正在写入", "正在寫入"],
    Updated: ["已更新", "已更新"],
    Updating: ["正在更新", "正在更新"],
    Modified: ["已修改", "已修改"],
    Modifying: ["正在修改", "正在修改"],
    Deleted: ["已删除", "已刪除"],
    Deleting: ["正在删除", "正在刪除"],
    Removed: ["已移除", "已移除"],
    Removing: ["正在移除", "正在移除"],
    Analyzed: ["已分析", "已分析"],
    Analyzing: ["正在分析", "正在分析"],
    Inspected: ["已检查", "已檢查"],
    Inspecting: ["正在检查", "正在檢查"],
    Checked: ["已检查", "已檢查"],
    Checking: ["正在检查", "正在檢查"],
    Verified: ["已验证", "已驗證"],
    Verifying: ["正在验证", "正在驗證"],
    Tested: ["已测试", "已測試"],
    Testing: ["正在测试", "正在測試"],
    Ran: ["已运行", "已執行"],
    Running: ["正在运行", "正在執行"],
    Executed: ["已执行", "已執行"],
    Executing: ["正在执行", "正在執行"],
    Listed: ["已列出", "已列出"],
    Listing: ["正在列出", "正在列出"],
    Explored: ["已浏览", "已瀏覽"],
    Exploring: ["正在浏览", "正在瀏覽"],
    Found: ["已找到", "已找到"],
    Finding: ["正在查找", "正在尋找"],
    Fetched: ["已获取", "已取得"],
    Fetching: ["正在获取", "正在取得"],
    Downloaded: ["已下载", "已下載"],
    Downloading: ["正在下载", "正在下載"],
    Uploaded: ["已上传", "已上傳"],
    Uploading: ["正在上传", "正在上傳"],
    Called: ["已调用", "已呼叫"],
    Calling: ["正在调用", "正在呼叫"],
    Invoked: ["已调用", "已呼叫"],
    Invoking: ["正在调用", "正在呼叫"],
    Browsed: ["已浏览", "已瀏覽"],
    Browsing: ["正在浏览", "正在瀏覽"],
    Navigated: ["已访问", "已前往"],
    Navigating: ["正在访问", "正在前往"],
    Opened: ["已打开", "已開啟"],
    Opening: ["正在打开", "正在開啟"],
    Closed: ["已关闭", "已關閉"],
    Saved: ["已保存", "已儲存"],
    Saving: ["正在保存", "正在儲存"],
    Built: ["已构建", "已建置"],
    Building: ["正在构建", "正在建置"],
    Compiled: ["已编译", "已編譯"],
    Compiling: ["正在编译", "正在編譯"],
    Installed: ["已安装", "已安裝"],
    Installing: ["正在安装", "正在安裝"],
    Loading: ["正在加载", "正在載入"],
    Loaded: ["已加载", "已載入"],
    Planned: ["已规划", "已規劃"],
    Planning: ["正在规划", "正在規劃"],
    Reviewed: ["已审查", "已審查"],
    Reviewing: ["正在审查", "正在審查"],
    Summarized: ["已总结", "已摘要"],
    Summarizing: ["正在总结", "正在摘要"],
    Generated: ["已生成", "已產生"],
    Generating: ["正在生成", "正在產生"],
    Delegated: ["已委派", "已委派"],
    Delegating: ["正在委派", "正在委派"],
    Launched: ["已启动", "已啟動"],
    Launching: ["正在启动", "正在啟動"],
    Started: ["已启动", "已啟動"],
    Starting: ["正在启动", "正在啟動"],
    Stopped: ["已停止", "已停止"],
    Killed: ["已终止", "已終止"],
    Scheduled: ["已计划", "已排程"],
    Sent: ["已发送", "已傳送"],
    Sending: ["正在发送", "正在傳送"],
    Messaged: ["已发消息给", "已傳訊息給"],
    Asked: ["已询问", "已詢問"],
    Renamed: ["已重命名", "已重新命名"],
    Moved: ["已移动", "已移動"],
    Copied: ["已复制", "已複製"],
  };
  const STEP_ACTION_PREFIX_RE = new RegExp(
    "^(" + Object.keys(STEP_ACTION_VERBS).join("|") + ")\\s+(.+)$",
  );

  const MAIN_BUTTON_ALLOWED = new Set([
    "Stop & send",
    "Open automation",
    "Open Plugins",
    "Review",
    "Review changes",
    "View diff",
    "Request Review",
    "Local Checkout",
    "New Worktree",
    "Ask every time",
    "Run command",
    "Open in IDE",
    "Default",
    "Auto",
    "Turbo",
    "Accept all",
    "Reject all",
    "Allow",
    "Allow once",
    "Always allow",
    "Deny",
    "Approve",
    "Reject",
    "Proceed",
    "Retry",
    "Continue",
    "Stop",
    "Skip",
    "Submit",
    "Confirm",
    "Cancel",
    "Copy",
    "Copied",
    "Copied!",
    "Refresh",
    "Reload",
    "Working",
    "Thinking",
    "Hide snow",
    "Show snow",
    "Worked",
    "Expand",
    "Collapse",
    "Show more",
    "Show less",
    "See all",
    "New Automation",
    "Create Automation",
    "Installed",
    "Marketplace",
    "Discover",
    "Skills",
    "Rules",
    "Workflows",
    "Hooks",
    "MCP Servers",
    "Plugins",
    "Extensions",
    "Quote",
    "Side Question",
    "Advanced Settings",
    "Send now",
    "Send Now",
    "Accept",
    "Discard",
    "Revert",
    "Apply",
    "Commit",
    "Push",
    "Pull",
    "Merge",
    "Amend",
    "Rewind",
    "Pause",
    "Resume",
    "Restart",
    "Reconnect",
    "Disconnect",
    "Connect",
    "Install",
    "Uninstall",
    "Update",
    "Enable",
    "Disable",
    "Configure",
    "Manage",
    "Edit",
    "Delete",
    "Remove",
    "Duplicate",
    "Rename",
    "Share",
    "Export",
    "Import",
    "Download",
    "Upload",
    "Preview",
    "Inspect",
    "Hide plan",
    "Show plan",
    "View plan",
    "Approve plan",
    "Open folder",
    "Open terminal",
    "Copy link",
    "Copy ID",
    "Copy as Markdown",
    "Run now",
    "Got it",
    "Dismiss",
    "Learn more",
    "View all",
    "Show all",
    "Hide",
    "Show",
    "Undo",
    "Redo",
    "Reset",
    "Clear",
    "Close",
    "Done",
    "Save",
    "Back",
    "Next",
    "Finish",
    "Upgrade",
    "Sign in",
    "Sign out",
    "Log in",
    "Allow for this project",
    "Allow for this session",
    "Always allow in this project",
    "Ask again",
    "Add",
    "Create",
    "Search",
    "Filter",
    "Sort",
    "All",
    "Active",
    "Archived",
    "Pinned",
    "Unread",
    "Draft",
    "Tasks",
    "Runs",
    "Logs",
    "Output",
    "Details",
    "Settings",
    "Automations",
    "Overview",
    "Timeline",
    "Board",
  ]);

  const ACTIVITY_CLAUSES = {
    "explored": ["浏览", "瀏覽"],
    "explored file": ["浏览文件", "瀏覽檔案"],
    "explored files": ["浏览文件", "瀏覽檔案"],
    "explored artifact": ["浏览产物", "瀏覽成品"],
    "explored artifacts": ["浏览产物", "瀏覽成品"],
    "read file": ["读取文件", "讀取檔案"],
    "read files": ["读取文件", "讀取檔案"],
    "edited file": ["编辑文件", "編輯檔案"],
    "edited files": ["编辑文件", "編輯檔案"],
    "edited artifact": ["编辑产物", "編輯成品"],
    "edited artifacts": ["编辑产物", "編輯成品"],
    "created file": ["创建文件", "建立檔案"],
    "created files": ["创建文件", "建立檔案"],
    "deleted file": ["删除文件", "刪除檔案"],
    "deleted files": ["删除文件", "刪除檔案"],
    "updated file": ["更新文件", "更新檔案"],
    "updated files": ["更新文件", "更新檔案"],
    "wrote file": ["写入文件", "寫入檔案"],
    "wrote files": ["写入文件", "寫入檔案"],
    "inspected file": ["查看文件", "檢視檔案"],
    "inspected files": ["查看文件", "檢視檔案"],
    "viewed file": ["查看文件", "檢視檔案"],
    "viewed files": ["查看文件", "檢視檔案"],
    "listed files": ["列出文件", "列出檔案"],
    "checked file": ["检查文件", "檢查檔案"],
    "checked files": ["检查文件", "檢查檔案"],
    "checked status": ["检查状态", "檢查狀態"],
    "ran command": ["运行命令", "執行指令"],
    "ran commands": ["运行命令", "執行指令"],
    "ran a command": ["运行命令", "執行指令"],
    "ran tests": ["运行测试", "執行測試"],
    "searched the web": ["搜索网页", "搜尋網頁"],
    "searched web": ["搜索网页", "搜尋網頁"],
    "browsed the web": ["浏览网页", "瀏覽網頁"],
    "browsed web": ["浏览网页", "瀏覽網頁"],
    "searched files": ["搜索文件", "搜尋檔案"],
    "searched code": ["搜索代码", "搜尋程式碼"],
    "used tools": ["调用工具", "呼叫工具"],
    "called tools": ["调用工具", "呼叫工具"],
    "verified changes": ["验证更改", "驗證變更"],
    "used browser": ["操作浏览器", "操作瀏覽器"],
  };

  function formatDuration(raw, isTw) {
    const tokens = [];
    const re = /(\d+)\s*([hms])/gi;
    let match;
    let consumed = "";
    while ((match = re.exec(raw))) {
      consumed += match[0];
      const n = match[1];
      const u = match[2].toLowerCase();
      if (u === "h") tokens.push({ n, u: isTw ? "小時" : "小时" });
      else if (u === "m") tokens.push({ n, u: isTw ? "分" : "分", full: isTw ? "分鐘" : "分钟" });
      else if (u === "s") tokens.push({ n, u: "秒" });
    }
    if (!tokens.length || consumed.replace(/\s+/g, "") !== raw.replace(/\s+/g, "")) return null;
    if (tokens.length === 1 && tokens[0].full) return tokens[0].n + tokens[0].full;
    return tokens.map((t) => t.n + t.u).join("");
  }

  function translateActivitySummary(trimmed, isTw) {
    if (!/^[A-Za-z][A-Za-z0-9\s,]+$/.test(trimmed)) return null;
    const rawParts = trimmed.split(/,\s*|\s+and\s+/i).filter(Boolean);
    if (!rawParts.length) return null;
    const out = [];
    const idx = isTw ? 1 : 0;
    for (const part of rawParts) {
      const lower = part.trim().toLowerCase();
      if (Object.hasOwn(ACTIVITY_CLAUSES, lower)) {
        out.push(ACTIVITY_CLAUSES[lower][idx]);
        continue;
      }
      const counted =
        /^(explored|read|edited|created|deleted|updated|wrote|inspected|viewed)\s+(\d+)\s+files?$/.exec(
          lower,
        );
      if (counted) {
        const verbs = {
          explored: ["浏览", "瀏覽"],
          read: ["读取", "讀取"],
          edited: ["编辑", "編輯"],
          created: ["创建", "建立"],
          deleted: ["删除", "刪除"],
          updated: ["更新", "更新"],
          wrote: ["写入", "寫入"],
          inspected: ["查看", "檢視"],
          viewed: ["查看", "檢視"],
        };
        out.push(
          `${verbs[counted[1]][idx]}${counted[2]}${isTw ? "個檔案" : "个文件"}`,
        );
        continue;
      }
      const cmds = /^ran\s+(\d+)\s+commands?$/.exec(lower);
      if (cmds) {
        out.push(`${isTw ? "執行" : "运行"}${cmds[1]}${isTw ? "條指令" : "条命令"}`);
        continue;
      }
      return null;
    }
    return out.join("、");
  }

  function formatTimestampFragment(raw, isTw) {
    const trimmed = raw.trim();
    if (/^Today$/i.test(trimmed)) return "今天";
    if (/^Yesterday$/i.test(trimmed)) return "昨天";
    if (/^Just now$/i.test(trimmed)) return isTw ? "剛剛" : "刚刚";
    const ago = /^(\d+)(s|m|h|d|w)\s+ago$/i.exec(trimmed);
    if (ago) {
      const unitMap = isTw
        ? { s: "秒前", m: "分鐘前", h: "小時前", d: "天前", w: "週前" }
        : { s: "秒前", m: "分钟前", h: "小时前", d: "天前", w: "周前" };
      return ago[1] + unitMap[ago[2].toLowerCase()];
    }
    if (
      /^(?:\d{1,2}:\d{2}(?:\s*[AP]M)?|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}(?:,?\s*\d{4})?|\d{4}-\d{2}-\d{2})$/i.test(
        trimmed,
      )
    ) {
      return trimmed;
    }
    return null;
  }

  function translateDynamic(trimmed, lang, allowStepActions = false) {
    const isTw = lang === "zh-TW";
    const idx = isTw ? 1 : 0;
    const plan = /^Your plan:\s*(.+)$/.exec(trimmed);
    if (plan) return `${isTw ? "目前方案：" : "当前方案："}${plan[1]}`;

    const filesChanged = /^(\d+)\s+files?\s+changed$/.exec(trimmed);
    if (filesChanged) {
      return isTw
        ? `已變更${filesChanged[1]}個檔案`
        : `已修改${filesChanged[1]}个文件`;
    }

    const worked = /^Worked for\s+(.+)$/.exec(trimmed);
    if (worked) {
      const dur = formatDuration(worked[1], isTw);
      if (dur) return `${isTw ? "耗時" : "耗时"}${dur}`;
    }

    const workingFor = /^Working for\s+(.+)$/.exec(trimmed);
    if (workingFor) {
      const dur = formatDuration(workingFor[1], isTw);
      if (dur) return `${isTw ? "處理中" : "处理中"}${dur}`;
    }

    const thought = /^Thought for\s+(.+)$/.exec(trimmed);
    if (thought) {
      const dur = formatDuration(thought[1], isTw);
      if (dur) return `思考${dur}`;
    }

    const thinkingFor = /^Thinking for\s+(.+)$/.exec(trimmed);
    if (thinkingFor) {
      const dur = formatDuration(thinkingFor[1], isTw);
      if (dur) return `思考中${dur}`;
    }

    const runningFor = /^Running for\s+(.+)$/.exec(trimmed);
    if (runningFor) {
      const dur = formatDuration(runningFor[1], isTw);
      if (dur) return `${isTw ? "執行中" : "运行中"}${dur}`;
    }

    const waitingFor = /^Waiting for\s+(.+)$/.exec(trimmed);
    if (waitingFor) {
      const timers = /^(\d+)\s+timers?$/i.exec(waitingFor[1]);
      if (timers) {
        return isTw
          ? `等待${timers[1]}個計時器`
          : `等待${timers[1]}个计时器`;
      }
      const dur = formatDuration(waitingFor[1], isTw);
      if (dur) return `已等待${dur}`;
    }

    const tasksRunning = /^(\d+)\s+tasks?\s+running$/i.exec(trimmed);
    if (tasksRunning) {
      return isTw
        ? `${tasksRunning[1]}個背景任務執行中`
        : `${tasksRunning[1]}个后台任务运行中`;
    }

    const subagentsRunning = /^(\d+)\s+subagents?\s+running$/i.exec(trimmed);
    if (subagentsRunning) {
      return isTw
        ? `${subagentsRunning[1]}個Subagent執行中`
        : `${subagentsRunning[1]}个Subagent运行中`;
    }

    const mixedRunning = /^(\d+)\s+subagents\/tasks\s+running$/i.exec(trimmed);
    if (mixedRunning) {
      return isTw
        ? `${mixedRunning[1]}個Subagent/背景任務執行中`
        : `${mixedRunning[1]}个Subagent/后台任务运行中`;
    }

    const subagentsBlocked = /^(\d+)\s+subagents?\s+blocked$/i.exec(trimmed);
    if (subagentsBlocked) {
      return isTw
        ? `${subagentsBlocked[1]}個Subagent待處理`
        : `${subagentsBlocked[1]}个Subagent待处理`;
    }

    if (trimmed === "Thinking for") return "思考中";
    if (trimmed === "Thought for") return "思考";
    if (trimmed === "Worked for") return isTw ? "耗時" : "耗时";
    if (trimmed === "Working for") return isTw ? "處理中" : "处理中";
    if (trimmed === "Running for") return isTw ? "執行中" : "运行中";

    const steps =
      /^(\d+)\/(\d+)\s+steps?(?:\s*·\s*(\d+)\s+failed)?(?:\s*·\s*(\d+)\s+skipped)?$/.exec(
        trimmed,
      );
    if (steps) {
      const parts = [`${steps[1]}/${steps[2]}${isTw ? "步驟" : "步"}`];
      if (steps[3]) parts.push(`${steps[3]}${isTw ? "項失敗" : "项失败"}`);
      if (steps[4]) parts.push(`${steps[4]}${isTw ? "項略過" : "项跳过"}`);
      return parts.join(" · ");
    }

    const ago = /^(\d+)(s|m|h|d|w)\s+ago$/.exec(trimmed);
    if (ago) {
      const unitMap = isTw
        ? { s: "秒前", m: "分鐘前", h: "小時前", d: "天前", w: "週前" }
        : { s: "秒前", m: "分钟前", h: "小时前", d: "天前", w: "周前" };
      return ago[1] + unitMap[ago[2]];
    }

    const resets = /^(?:Quota\s+)?resets in\s+(.+)$/i.exec(trimmed);
    if (resets) {
      const dur = formatDuration(resets[1], isTw);
      if (dur) return isTw ? `將於${dur}後重設` : `将于${dur}后重置`;
    }

    const updatedAt = /^(Last\s+updated|Updated|Created)\s+(.+)$/i.exec(trimmed);
    if (updatedAt) {
      const ts = formatTimestampFragment(updatedAt[2], isTw);
      if (ts) {
        const prefix =
          updatedAt[1].toLowerCase() === "created"
            ? isTw
              ? "建立於"
              : "创建于"
            : updatedAt[1].toLowerCase().startsWith("last")
              ? isTw
                ? "最後更新於"
                : "最后更新于"
              : isTw
                ? "更新於"
                : "更新于";
        return prefix + ts;
      }
    }

    const exited = /^((?:·\s*)?)Exited with code\s+(-?\d+)$/i.exec(trimmed);
    if (exited) {
      return `${exited[1]}${isTw ? "結束代碼" : "退出码"}${exited[2]}`;
    }

    const welcomePickUp =
      /^Welcome back,\s*(.+?)\.\s*Where should we pick up\?$/i.exec(trimmed);
    if (welcomePickUp) {
      return isTw
        ? `歡迎回來，${welcomePickUp[1]}。從哪裡繼續？`
        : `欢迎回来，${welcomePickUp[1]}。从哪里继续？`;
    }
    const whatsNext = /^What's next,\s*(.+?)\?$/i.exec(trimmed);
    if (whatsNext) {
      return isTw
        ? `接下來做什麼，${whatsNext[1]}？`
        : `接下来做什么，${whatsNext[1]}？`;
    }

    const quotaUsed =
      /^You have used some of your (weekly|5-hour) limit,\s*it will fully refresh in\s+(.+?)\.?$/i.exec(
        trimmed,
      );
    if (quotaUsed) {
      const scope =
        quotaUsed[1].toLowerCase() === "weekly"
          ? isTw
            ? "每週限額"
            : "周限额"
          : isTw
            ? "5小時限額"
            : "5小时限额";
      const dur = quotaUsed[2]
        .replace(/,\s*/g, " ")
        .replace(/\b(\d+)\s+days?\b/gi, "$1天")
        .replace(/\b(\d+)\s+hours?\b/gi, isTw ? "$1小時" : "$1小时")
        .replace(/\b(\d+)\s+minutes?\b/gi, isTw ? "$1分鐘" : "$1分钟")
        .replace(/\b(\d+)\s+seconds?\b/gi, "$1秒")
        .replace(/\s+/g, "");
      return isTw
        ? `你已使用部分${scope}，將在${dur}後完全重設。`
        : `你已使用部分${scope}，将在${dur}后完全重置。`;
    }
    const quotaUnused =
      /^You haven't used any of your (weekly|5-hour) limit\.?$/i.exec(trimmed);
    if (quotaUnused) {
      const scope =
        quotaUnused[1].toLowerCase() === "weekly"
          ? isTw
            ? "每週限額"
            : "周限额"
          : isTw
            ? "5小時限額"
            : "5小时限额";
      return isTw ? `你尚未消耗${scope}。` : `你尚未消耗${scope}。`;
    }

    const pctUsed = /^(\d+(?:\.\d+)?)%\s+used$/i.exec(trimmed);
    if (pctUsed) {
      return isTw ? `已用${pctUsed[1]}%` : `已用${pctUsed[1]}%`;
    }
    const pctLeft = /^(\d+(?:\.\d+)?)%\s+left$/i.exec(trimmed);
    if (pctLeft) {
      return isTw ? `剩餘${pctLeft[1]}%` : `剩余${pctLeft[1]}%`;
    }
    const tokensOf = /^([\d.,]+[kKmM]?)\s+of\s+([\d.,]+[kKmM]?)\s+tokens$/i.exec(
      trimmed,
    );
    if (tokensOf) {
      return isTw
        ? `已使用${tokensOf[1]}/${tokensOf[2]}個Token`
        : `已使用${tokensOf[1]}/${tokensOf[2]}个Token`;
    }
    const resetsInShort = /^Resets in\s+(.+)$/i.exec(trimmed);
    if (resetsInShort) {
      const dur = resetsInShort[1]
        .replace(/,\s*/g, " ")
        .replace(/\b(\d+)\s*(?:days?|d)\b/gi, "$1天")
        .replace(/\b(\d+)\s*(?:hours?|hr|h)\b/gi, isTw ? "$1小時" : "$1小时")
        .replace(/\b(\d+)\s*(?:minutes?|mins?|m)\b/gi, isTw ? "$1分鐘" : "$1分钟")
        .replace(/\b(\d+)\s*(?:seconds?|secs?|s)\b/gi, "$1秒")
        .replace(/\s+/g, "");
      return isTw ? `將於${dur}後重設` : `将于${dur}后重置`;
    }

    const outOfQuotaResets = /^Out of quota\s*·\s*resets in\s+(.+)$/i.exec(
      trimmed,
    );
    if (outOfQuotaResets) {
      const dur = outOfQuotaResets[1]
        .replace(/,\s*/g, " ")
        .replace(/\b(\d+)\s*(?:days?|d)\b/gi, "$1天")
        .replace(/\b(\d+)\s*(?:hours?|hr|h)\b/gi, isTw ? "$1小時" : "$1小时")
        .replace(/\b(\d+)\s*(?:minutes?|mins?|m)\b/gi, isTw ? "$1分鐘" : "$1分钟")
        .replace(/\b(\d+)\s*(?:seconds?|secs?|s)\b/gi, "$1秒")
        .replace(/\s+/g, "");
      return isTw ? `配額已用完 · ${dur}後重設` : `配额已用完 · ${dur}后重置`;
    }

    const useBankedReset = /^Use banked reset\s*\((\d+)\s+left\)$/i.exec(
      trimmed,
    );
    if (useBankedReset) {
      return isTw
        ? `使用儲備重設（剩餘 ${useBankedReset[1]} 次）`
        : `使用储备重置（剩余 ${useBankedReset[1]} 次）`;
    }
    const bankedAvailable = /^(\d+)\s+banked resets?\s+available$/i.exec(
      trimmed,
    );
    if (bankedAvailable) {
      return isTw
        ? `可用 ${bankedAvailable[1]} 次儲備重設`
        : `可用 ${bankedAvailable[1]} 次储备重置`;
    }
    const bankedCount = /^(\d+)\s+banked resets?$/i.exec(trimmed);
    if (bankedCount) {
      return isTw
        ? `${bankedCount[1]} 次儲備重設`
        : `${bankedCount[1]} 次储备重置`;
    }
    const redeemedReset =
      /^Redeemed\s+(.+?)!\s*(.+?)\s+back to 100%\.?$/i.exec(trimmed);
    if (redeemedReset) {
      return isTw
        ? `已兌換 ${redeemedReset[1]}！${redeemedReset[2]} 已恢復至 100%。`
        : `已兑换 ${redeemedReset[1]}！${redeemedReset[2]} 已恢复至 100%。`;
    }
    const haveResetOffer =
      /^You have\s+(.+?)\s+[—-]\s+use it now to restore 100%\.?$/i.exec(
        trimmed,
      );
    if (haveResetOffer) {
      return isTw
        ? `您有 ${haveResetOffer[1]}，立即使用即可恢復至 100%。`
        : `您有 ${haveResetOffer[1]}，立即使用即可恢复至 100%。`;
    }
    const restoreConfirm =
      /^This will restore your\s+(.+?)\s+back to 100% using your\s+(?:(soonest-expiring)\s+)?banked reset\s+\((.+?)\)\.\s*You will have\s+(no banked resets|(\d+)\s+banked resets?)\s+remaining afterwards\.?$/i.exec(
        trimmed,
      );
    if (restoreConfirm) {
      const cov = restoreConfirm[1];
      const soonest = Boolean(restoreConfirm[2]);
      const resetMeta = restoreConfirm[3].replace(
        /,\s*expires\s+(.+)$/i,
        (_, exp) => (isTw ? `，${exp} 到期` : `，${exp} 到期`),
      );
      const remNum = restoreConfirm[5];
      const which = soonest
        ? isTw
          ? "最快過期的儲備重設"
          : "最快过期的储备重置"
        : isTw
          ? "儲備重設"
          : "储备重置";
      const remPart = remNum
        ? isTw
          ? `使用後，您還將剩餘 ${remNum} 次儲備重設。`
          : `使用后，您还将剩余 ${remNum} 次储备重置。`
        : isTw
          ? "使用後，您將沒有剩餘的儲備重設。"
          : "使用后，您将没有剩余的储备重置。";
      return isTw
        ? `這將使用您${which}（${resetMeta}）將您的 ${cov} 恢復至 100%。${remPart}`
        : `这将使用您${which}（${resetMeta}）将您的 ${cov} 恢复至 100%。${remPart}`;
    }
    const autoLocaleBanner =
      /^Display language was automatically set to\s+(.+?)\s+based on your system settings\.?$/i.exec(
        trimmed,
      );
    if (autoLocaleBanner) {
      return isTw
        ? `已根據您的系統設定將顯示語言自動設為「${autoLocaleBanner[1]}」。`
        : `已根据您的系统设置将显示语言自动设为“${autoLocaleBanner[1]}”。`;
    }
    const limitReached5h =
      /^Your 5-hour usage limit has been reached\.\s*It will refresh on\s+(.+?)\.?$/i.exec(
        trimmed,
      );
    if (limitReached5h) {
      return isTw
        ? `您已達到 5 小時用量限額。限額將於 ${limitReached5h[1]} 重新整理。`
        : `您已达到 5 小时用量限额。限额将于 ${limitReached5h[1]} 刷新。`;
    }
    const modelQuotaResetsOn =
      /^Your quota for this model resets on\s+(.+?)\.?$/i.exec(trimmed);
    if (modelQuotaResetsOn) {
      return isTw
        ? `您使用此模型的配額將於 ${modelQuotaResetsOn[1]} 重設。`
        : `您使用此模型的配额将于 ${modelQuotaResetsOn[1]} 重置。`;
    }

    const seasonalThrough =
      /^Small holiday details through ([A-Za-z]{3,9})\s+(\d{1,2})\.?$/i.exec(
        trimmed,
      );
    if (seasonalThrough) {
      const monthMap = {
        jan: 1,
        january: 1,
        feb: 2,
        february: 2,
        mar: 3,
        march: 3,
        apr: 4,
        april: 4,
        may: 5,
        jun: 6,
        june: 6,
        jul: 7,
        july: 7,
        aug: 8,
        august: 8,
        sep: 9,
        sept: 9,
        september: 9,
        oct: 10,
        october: 10,
        nov: 11,
        november: 11,
        dec: 12,
        december: 12,
      };
      const month = monthMap[seasonalThrough[1].toLowerCase()];
      const day = seasonalThrough[2];
      if (month) {
        return isTw
          ? `節慶小裝飾 (至${month}月${day}日止)`
          : `截至${month}月${day}日的节日小细节`;
      }
    }

    if (trimmed.startsWith("(Preview & Quota Heavy) Run a swarm:")) {
      return isTw
        ? "（預覽且高配額消耗）啟動Swarm：多個Agent在各自對話中並行協作完成同一任務。"
        : "（预览且高配额消耗）启动Swarm：多个Agent在各自对话中并行协作完成同一任务。";
    }

    const restartEffect =
      /^Changes take effect after restarting\s+(.+)\.$/i.exec(trimmed);
    if (restartEffect) {
      return isTw
        ? `變更將在重新啟動${restartEffect[1]}後生效。`
        : `更改将在重启${restartEffect[1]}后生效。`;
    }
    const savedApiKeyEnding = /^Saved Gemini API key ending in\s+(.+)$/i.exec(
      trimmed,
    );
    if (savedApiKeyEnding) {
      return isTw
        ? `已儲存尾碼為${savedApiKeyEnding[1]}的Gemini API金鑰`
        : `已保存尾号为${savedApiKeyEnding[1]}的Gemini API密钥`;
    }
    const credTitle =
      /^(Replace|Add)\s+(environment variable|network secret|secret):\s*(.+)$/i.exec(
        trimmed,
      );
    if (credTitle) {
      const verb =
        credTitle[1].toLowerCase() === "replace"
          ? isTw
            ? "取代"
            : "替换"
          : isTw
            ? "新增"
            : "添加";
      const kindKey = credTitle[2].toLowerCase();
      const noun =
        kindKey === "environment variable"
          ? isTw
            ? "環境變數"
            : "环境变量"
          : kindKey === "network secret"
            ? isTw
              ? "網路金鑰"
              : "网络密钥"
            : isTw
              ? "金鑰"
              : "密钥";
      return `${verb}${noun}：${credTitle[3]}`;
    }
    const projectScope = /^Project:\s*(.+)$/.exec(trimmed);
    if (projectScope) {
      return `${isTw ? "專案" : "项目"}：${projectScope[1]}`;
    }
    const pluginPill = /^Plugin:\s*(.+)$/.exec(trimmed);
    if (pluginPill) {
      return `${isTw ? "外掛程式" : "插件"}：${pluginPill[1]}`;
    }

    const plusMore = /^\+(\d+)\s+more$/i.exec(trimmed);
    if (plusMore) {
      return isTw ? `還有${plusMore[1]}個` : `还有${plusMore[1]}项`;
    }
    const showNMore = /^Show\s+(\d+)\s+More$/i.exec(trimmed);
    if (showNMore) {
      return isTw ? `再顯示${showNMore[1]}個` : `再显示${showNMore[1]}项`;
    }
    const showMoreCount = /^Show more\s*\((\d+)\)$/i.exec(trimmed);
    if (showMoreCount) {
      return isTw
        ? `顯示更多(${showMoreCount[1]})`
        : `显示更多（${showMoreCount[1]}项）`;
    }
    const nItems = /^(\d+)\s+items?$/i.exec(trimmed);
    if (nItems) {
      return isTw ? `${nItems[1]}個項目` : `${nItems[1]}项`;
    }
    const addCount = /^Add\s*\((\d+)\)$/i.exec(trimmed);
    if (addCount) {
      return isTw ? `新增（${addCount[1]}）` : `添加（${addCount[1]}）`;
    }
    const genSteps = /^Generation Steps\s*\((\d+)\)$/i.exec(trimmed);
    if (genSteps) {
      return isTw
        ? `生成步驟(${genSteps[1]})`
        : `生成步骤（${genSteps[1]}步）`;
    }
    const upDur = /^Up\s+(.+)$/.exec(trimmed);
    if (upDur) {
      const dur = formatDuration(upDur[1], isTw);
      if (dur) return `${isTw ? "已執行" : "已运行"}${dur}`;
    }
    const usingBrowserSec = /^Using browser\s*\((\d+)s\)$/i.exec(trimmed);
    if (usingBrowserSec) {
      return isTw
        ? `正在使用瀏覽器(${usingBrowserSec[1]}秒)`
        : `正在使用浏览器（${usingBrowserSec[1]}秒）`;
    }
    const usingBrowserIntent = /^Using browser\s*·\s*(.+)$/i.exec(trimmed);
    if (usingBrowserIntent) {
      return `${isTw ? "正在使用瀏覽器" : "正在使用浏览器"} · ${usingBrowserIntent[1]}`;
    }
    const usingComputerSec = /^Using computer\s*\((\d+)s\)$/i.exec(trimmed);
    if (usingComputerSec) {
      return isTw
        ? `正在使用電腦(${usingComputerSec[1]}秒)`
        : `正在使用电脑（${usingComputerSec[1]}秒）`;
    }
    const usingComputerThinkSec = /^Using computer\s*·\s*(?:(.+?)\s*·\s*)?Thinking\s*\((\d+)s\)(?:…|\.\.\.)?$/i.exec(trimmed);
    if (usingComputerThinkSec) {
      const appPart = usingComputerThinkSec[1] ? ` · ${usingComputerThinkSec[1]}` : "";
      return isTw
        ? `正在使用電腦${appPart} · 思考中(${usingComputerThinkSec[2]}秒)…`
        : `正在使用电脑${appPart} · 思考中（${usingComputerThinkSec[2]}秒）…`;
    }
    const usingComputerIntent = /^Using computer\s*·\s*(.+)$/i.exec(trimmed);
    if (usingComputerIntent) {
      return `${isTw ? "正在使用電腦" : "正在使用电脑"} · ${usingComputerIntent[1]}`;
    }
    const updatedPlugins = /^Updated\s+(\d+)\s+plugins?$/i.exec(trimmed);
    if (updatedPlugins) {
      return isTw
        ? `已更新${updatedPlugins[1]}個外掛程式`
        : `已更新${updatedPlugins[1]}个插件`;
    }
    const autoUpdated = /^(\d+)\s+auto-updated$/i.exec(trimmed);
    if (autoUpdated) {
      return isTw
        ? `${autoUpdated[1]}個已自動更新`
        : `${autoUpdated[1]}个已自动更新`;
    }
    const zoomReset = /^Zoom\s+(\d+%),\s*reset to fit$/i.exec(trimmed);
    if (zoomReset) {
      return isTw
        ? `縮放${zoomReset[1]}，重設為符合視窗`
        : `缩放${zoomReset[1]}，重置为适合窗口`;
    }
    const expiresIn = /^Expires in\s+(.+)$/i.exec(trimmed);
    if (expiresIn) {
      return isTw ? `${expiresIn[1]}後過期` : `${expiresIn[1]}后过期`;
    }
    const zippingFolder = /^Zipping\s+(.+?)(?:…|\.\.\.)$/i.exec(trimmed);
    if (zippingFolder) {
      return isTw ? `正在壓縮${zippingFolder[1]}…` : `正在压缩${zippingFolder[1]}…`;
    }
    const voiceSpeed = /^Voice [Ss]peed,\s*(.+)$/.exec(trimmed);
    if (voiceSpeed) {
      return `${isTw ? "語音速度" : "语速"}：${voiceSpeed[1]}`;
    }
    const voiceModeElapsed = /^Voice mode,\s*(.+)$/i.exec(trimmed);
    if (voiceModeElapsed) {
      return isTw
        ? `語音模式：${voiceModeElapsed[1]}`
        : `语音模式，${voiceModeElapsed[1]}`;
    }
    const startedVoice = /^Started voice chat\s*·\s*(.+)$/i.exec(trimmed);
    if (startedVoice) {
      return `${isTw ? "已開始語音對話" : "已开始语音对话"} · ${startedVoice[1]}`;
    }
    const numberedLabel = /^(Browser|Automation|UI Plugin|Rule)\s+(\d+)$/.exec(
      trimmed,
    );
    if (numberedLabel) {
      const kindMap = {
        Browser: ["浏览器", "瀏覽器"],
        Automation: ["自动化流程", "自動化"],
        "UI Plugin": ["UI插件", "UI外掛程式"],
        Rule: ["规则", "規則"],
      };
      return `${kindMap[numberedLabel[1]][idx]}${numberedLabel[2]}`;
    }
    const colonPrefix =
      /^(Agent|Agent note|Open Subagent|Fix with Agent|Running|Blocked|Error|Failed|Run failed|Sign-in failed|Automation error|MCP error|Upload error|Side question failed|Unable to load PDF|Could not open folder|Error ID|Project ID|SSH|SSH config|Used for|Send now|Edit|Delete|Keep|Skill installed):\s*(.+)$/.exec(
        trimmed,
      );
    if (colonPrefix) {
      const labelMap = {
        Agent: ["智能体", "代理"],
        "Agent note": ["智能体备注", "代理備忘"],
        "Open Subagent": ["打开子智能体", "開啟子代理"],
        "Fix with Agent": ["使用智能体修复", "使用代理修正"],
        Running: ["运行中", "執行中"],
        Blocked: ["已阻止", "已封鎖"],
        Error: ["错误", "錯誤"],
        Failed: ["运行失败", "失敗"],
        "Run failed": ["运行失败", "執行失敗"],
        "Sign-in failed": ["登录失败", "登入失敗"],
        "Automation error": ["自动化错误", "自動化錯誤"],
        "MCP error": ["MCP错误", "MCP錯誤"],
        "Upload error": ["上传错误", "上傳錯誤"],
        "Side question failed": ["支线提问失败", "支線提問失敗"],
        "Unable to load PDF": ["无法加载PDF", "無法載入PDF"],
        "Could not open folder": ["无法打开文件夹", "無法開啟資料夾"],
        "Error ID": ["错误ID", "錯誤ID"],
        "Project ID": ["项目ID", "專案ID"],
        SSH: ["SSH", "SSH"],
        "SSH config": ["SSH配置", "SSH設定"],
        "Used for": ["用于", "用於"],
        "Send now": ["立即发送", "立即傳送"],
        Edit: ["编辑", "編輯"],
        Delete: ["删除", "刪除"],
        Keep: ["保留", "保留"],
        "Skill installed": ["已安装Skill", "技能已安裝"],
      };
      return `${labelMap[colonPrefix[1]][idx]}：${colonPrefix[2]}`;
    }
    const msgFrom = /^Message from\s+(.+)$/.exec(trimmed);
    if (msgFrom) {
      return isTw ? `來自${msgFrom[1]}的訊息` : `来自${msgFrom[1]}的消息`;
    }
    const waitingOn = /^Waiting on\s+(.+)$/.exec(trimmed);
    if (waitingOn) {
      return `正在等待${waitingOn[1]}`;
    }
    const sshCfgParen = /^SSH Config\s*\((.+)\)$/.exec(trimmed);
    if (sshCfgParen) {
      return isTw
        ? `SSH設定(${sshCfgParen[1]})`
        : `SSH配置（${sshCfgParen[1]}）`;
    }
    const detachedAt = /^Detached at\s+(.+)$/.exec(trimmed);
    if (detachedAt) {
      return `${isTw ? "分離於" : "分离于"}${detachedAt[1]}`;
    }
    const checkedOutIn = /^Checked out in\s+(.+)$/.exec(trimmed);
    if (checkedOutIn) {
      return isTw
        ? `已在${checkedOutIn[1]}中簽出`
        : `已在${checkedOutIn[1]}中检出`;
    }
    const commitSha = /^Commit\s+([0-9a-f]{6,40})$/i.exec(trimmed);
    if (commitSha) {
      return `提交${commitSha[1]}`;
    }
    const allowedIn = /^Allowed in\s+(.+)$/.exec(trimmed);
    if (allowedIn) {
      return isTw
        ? `在「${allowedIn[1]}」中允許`
        : `在${allowedIn[1]}中允许`;
    }
    const seeMoreShelf = /^See more in\s+(.+)$/.exec(trimmed);
    if (seeMoreShelf) {
      return isTw
        ? `在「${seeMoreShelf[1]}」中顯示更多`
        : `在“${seeMoreShelf[1]}”中查看更多`;
    }
    const viewDiffFor = /^View Diff for\s+(.+)$/.exec(trimmed);
    if (viewDiffFor) {
      return isTw
        ? `檢視「${viewDiffFor[1]}」的差異`
        : `查看“${viewDiffFor[1]}”的差异`;
    }
    const showInFolder = /^Show\s+(.+)\s+in folder$/.exec(trimmed);
    if (showInFolder) {
      return isTw
        ? `在資料夾中顯示「${showInFolder[1]}」`
        : `在文件夹中显示“${showInFolder[1]}”`;
    }
    const openSkill = /^Open\s+(.+)\s+skill$/.exec(trimmed);
    if (openSkill) {
      return isTw
        ? `開啟「${openSkill[1]}」技能`
        : `打开${openSkill[1]} Skill`;
    }
    const createdAuto = /^Created automation "(.+)"\.?$/.exec(trimmed);
    if (createdAuto) {
      return isTw
        ? `已建立自動化作業「${createdAuto[1]}」`
        : `已创建自动化任务“${createdAuto[1]}”。`;
    }
    const failedMod = /^Failed to (update|delete) "(.+)"$/.exec(trimmed);
    if (failedMod) {
      const act =
        failedMod[1] === "update"
          ? isTw
            ? "更新"
            : "更新"
          : isTw
            ? "刪除"
            : "删除";
      return isTw
        ? `無法${act}「${failedMod[2]}」`
        : `未能${act}“${failedMod[2]}”`;
    }

    const summary = translateActivitySummary(trimmed, isTw);
    if (summary) return summary;

    if (allowStepActions) {
      if (Object.hasOwn(STEP_ACTION_VERBS, trimmed)) {
        return STEP_ACTION_VERBS[trimmed][idx];
      }
      const stepPrefix = STEP_ACTION_PREFIX_RE.exec(trimmed);
      if (stepPrefix) {
        return STEP_ACTION_VERBS[stepPrefix[1]][idx] + stepPrefix[2];
      }
      const taskSuffix = /^(.+?)\s+(finished|failed|timed out|canceled|cancelled)$/i.exec(
        trimmed,
      );
      if (taskSuffix) {
        const statusKey = taskSuffix[2].toLowerCase();
        const suffixMap = {
          finished: ["已完成", "已完成"],
          failed: ["已失败", "已失敗"],
          "timed out": ["已超时", "已逾時"],
          canceled: ["已取消", "已取消"],
          cancelled: ["已取消", "已取消"],
        };
        const label = suffixMap[statusKey]?.[idx];
        if (label) {
          const head = taskSuffix[1].trim();
          const headPrefix = STEP_ACTION_PREFIX_RE.exec(head);
          const localizedHead = headPrefix
            ? STEP_ACTION_VERBS[headPrefix[1]][idx] + headPrefix[2]
            : head;
          return `${localizedHead}${label}`;
        }
      }
    }
    return null;
  }

  function translateString(
    raw,
    lang,
    mode = "chrome",
    isButton = false,
    allowStepActions = false,
  ) {
    const table = catalogs?.[lang];
    if (!table || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    let out;
    if (mode === "chrome") {
      if (Object.hasOwn(table, trimmed)) out = table[trimmed];
      else out = translateDynamic(trimmed, lang, allowStepActions);
    } else {
      if (MAIN_EXACT_ALLOWED.has(trimmed) && Object.hasOwn(table, trimmed)) {
        out = table[trimmed];
      } else if (
        isButton &&
        MAIN_BUTTON_ALLOWED.has(trimmed) &&
        Object.hasOwn(table, trimmed)
      ) {
        out = table[trimmed];
      } else {
        out = translateDynamic(trimmed, lang, allowStepActions);
      }
    }
    if (!out) return null;
    const start = raw.indexOf(trimmed);
    return raw.slice(0, start) + out + raw.slice(start + trimmed.length);
  }

  const tracked = new WeakMap();
  const refs = new Set();
  const trackedAttrs = new WeakMap();
  const attrRefs = new Set();
  let stopped = false,
    timer = null;
  let autoTranslateThinking = initialAutoTranslateThinking;
  let thinkingScanTimer = null;
  let thinkingStyleEl = null;
  const thinkingTranslationCache = new Map();
  const inflightTranslations = new Map();
  const pendingDaemonTranslations = new Map();
  const thinkingTailTimers = new WeakMap();
  const thinkingStates = new WeakMap();
  const thinkingClickTimers = new Set();
  const translationQueue = [];
  let activeTranslationCount = 0;
  let rateLimitUntil = 0;
  let rateLimitStrikeCount = 0;
  let rateLimitResumeTimer = null;
  const PARAGRAPH_CACHE_LIMIT = 600;
  const MAX_CONCURRENT_TRANSLATIONS = 2;
  const TAIL_SETTLE_PUNCT_MS = 3000;
  const TAIL_SETTLE_MIN_LEN = 32;
  const RATE_LIMIT_BASE_MS = 30000;
  const RATE_LIMIT_MIN_RETRY_AFTER_MS = 5000;
  const RATE_LIMIT_MAX_MS = 300000;

  const THINKING_STYLE_TEXT = `
    [data-agpa-thinking-wrap="true"] {
      position: relative !important;
    }
    [data-agpa-thinking-wrap="true"] > [data-testid="thinking-collapsible-trigger"] {
      padding-right: 44px !important;
    }
    .agpa-thinking-translate-btn {
      position: absolute;
      top: 4px;
      right: 6px;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 22px;
      min-width: 24px;
      padding: 0 6px;
      border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
      border-radius: 6px;
      background: color-mix(in srgb, Canvas 90%, transparent);
      color: inherit;
      opacity: 0.68;
      font-size: 11px;
      line-height: 1;
      font-weight: 500;
      cursor: pointer;
      user-select: none;
      transition: opacity 120ms ease, background-color 120ms ease, border-color 120ms ease;
    }
    .agpa-thinking-translate-btn:hover {
      opacity: 1;
      background: color-mix(in srgb, currentColor 8%, Canvas);
    }
    .agpa-thinking-translate-btn[data-state="translated"] {
      opacity: 0.94;
      border-color: color-mix(in srgb, var(--primary, #2f75c3) 45%, transparent);
      color: var(--primary, #2f75c3);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-thinking-translate-btn[data-state="translated"] {
      border-color: color-mix(in srgb, var(--primary, #2f71e3) 50%, transparent);
      color: var(--primary, #2f71e3);
    }
    .agpa-thinking-translate-btn[data-state="loading"] {
      opacity: 0.72;
      cursor: progress;
    }
    .agpa-thinking-translate-btn[data-state="error"] {
      opacity: 0.92;
      border-color: color-mix(in srgb, #ef4444 45%, transparent);
      color: #dc2626;
    }
    .agpa-thinking-translate-btn[data-state="rateLimited"] {
      opacity: 0.92;
      border-color: color-mix(in srgb, #d97706 45%, transparent);
      color: #b45309;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-thinking-translate-btn[data-state="rateLimited"] {
      border-color: color-mix(in srgb, #f59e0b 50%, transparent);
      color: #fbbf24;
    }
    [data-testid="thinking-collapsible-content"][data-agpa-translated="true"]
      > :not([data-agpa-thinking-translation="true"]) {
      display: none !important;
    }
    [data-agpa-thinking-translation="true"] {
      display: none;
    }
    [data-testid="thinking-collapsible-content"][data-agpa-translated="true"]
      > [data-agpa-thinking-translation="true"] {
      display: block;
    }
    .agpa-thinking-translation p {
      margin: 0 0 0.65em 0;
      white-space: pre-wrap;
    }
    .agpa-thinking-translation pre {
      margin: 0 0 0.65em 0;
      padding: 8px 10px;
      border-radius: 6px;
      background: color-mix(in srgb, currentColor 6%, transparent);
      font-family: var(--font-mono, inherit);
      font-size: 0.92em;
      white-space: pre-wrap;
      overflow-x: auto;
    }
    .agpa-thinking-translation p[data-agpa-para-pending="true"] {
      opacity: 0.72;
    }
    .agpa-thinking-translation :is(p, pre):last-child {
      margin-bottom: 0;
    }
  `;

  const THINKING_TARGET_LANGS = Object.freeze({
    zh: "zh-CN",
    "zh-TW": "zh-TW",
    ja: "ja",
    fr: "fr",
    de: "de",
    es: "es",
    it: "it",
  });

  function getThinkingTargetLang(lang) {
    return THINKING_TARGET_LANGS[lang] || null;
  }

  function ensureThinkingStyle() {
    if (thinkingStyleEl?.isConnected || !document.head) return;
    thinkingStyleEl = document.createElement("style");
    thinkingStyleEl.id = "agpa-thinking-translate-styles";
    thinkingStyleEl.textContent = THINKING_STYLE_TEXT;
    document.head.append(thinkingStyleEl);
  }

  function removeThinkingStyle() {
    thinkingStyleEl?.remove?.();
    thinkingStyleEl = null;
  }

  function splitThinkingChunks(text, maxLen = 1400) {
    const normalized = String(text || "").replace(/\r\n/g, "\n").trim();
    if (!normalized) return [];
    if (normalized.length <= maxLen) return [normalized];
    const paragraphs = normalized.split(/\n{2,}/);
    const chunks = [];
    let current = "";
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      if (trimmed.length > maxLen) {
        if (current) {
          chunks.push(current);
          current = "";
        }
        const sentences = trimmed.split(/(?<=[.!?。！？\n])\s+/);
        let buf = "";
        for (const s of sentences) {
          if (!s) continue;
          if (s.length > maxLen) {
            if (buf) {
              chunks.push(buf);
              buf = "";
            }
            for (let i = 0; i < s.length; i += maxLen) {
              chunks.push(s.slice(i, i + maxLen));
            }
            continue;
          }
          const next = buf ? `${buf} ${s}` : s;
          if (next.length > maxLen) {
            if (buf) chunks.push(buf);
            buf = s;
          } else {
            buf = next;
          }
        }
        if (buf) chunks.push(buf);
        continue;
      }
      const candidate = current ? `${current}\n\n${trimmed}` : trimmed;
      if (candidate.length > maxLen) {
        if (current) chunks.push(current);
        current = trimmed;
      } else {
        current = candidate;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  function parseGoogleTranslateJson(data) {
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw Error("Invalid translation response.");
    }
    let out = "";
    for (const seg of data[0]) {
      if (Array.isArray(seg) && typeof seg[0] === "string") {
        out += seg[0];
      }
    }
    const result = out.trim();
    if (!result) throw Error("Empty translation response.");
    return result;
  }

  function isRateLimitStatus(status) {
    return status === 429 || status === 403;
  }

  function parseRetryAfterMs(raw) {
    if (raw == null) return undefined;
    const text = String(raw).trim();
    if (!text) return undefined;
    const sec = Number(text);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(
        RATE_LIMIT_MAX_MS,
        Math.max(RATE_LIMIT_MIN_RETRY_AFTER_MS, Math.round(sec * 1000)),
      );
    }
    const ts = Date.parse(text);
    if (Number.isFinite(ts)) {
      const diff = ts - Date.now();
      if (diff > 0) {
        return Math.min(
          RATE_LIMIT_MAX_MS,
          Math.max(RATE_LIMIT_MIN_RETRY_AFTER_MS, Math.round(diff)),
        );
      }
    }
    return undefined;
  }

  function createTranslateHttpError(status, retryAfterMs, message) {
    const err = Error(message || `HTTP ${status || "error"}`);
    if (Number.isFinite(status) && status > 0) err.status = status;
    err.rateLimited = isRateLimitStatus(status);
    if (Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
      err.retryAfterMs = retryAfterMs;
    }
    return err;
  }

  function isRateLimitActive() {
    return rateLimitUntil > Date.now();
  }

  function createActiveRateLimitError() {
    const remainingMs = Math.max(1000, rateLimitUntil - Date.now());
    const err = createTranslateHttpError(
      429,
      remainingMs,
      "Translation rate limited.",
    );
    err.rateLimited = true;
    return err;
  }

  function rejectQueuedTranslations(err) {
    while (translationQueue.length > 0) {
      const item = translationQueue.shift();
      item?.reject?.(err);
    }
  }

  function clearRateLimitCooldown() {
    if (rateLimitResumeTimer) {
      clearTimeout(rateLimitResumeTimer);
      rateLimitResumeTimer = null;
    }
    rateLimitUntil = 0;
    rateLimitStrikeCount = 0;
  }

  function triggerRateLimitCooldown(err) {
    const now = Date.now();
    rateLimitStrikeCount = Math.min(rateLimitStrikeCount + 1, 6);
    const backoff = Math.min(
      RATE_LIMIT_MAX_MS,
      RATE_LIMIT_BASE_MS * Math.pow(2, rateLimitStrikeCount - 1),
    );
    const waitMs =
      Number.isFinite(err?.retryAfterMs) && err.retryAfterMs > 0
        ? Math.min(
            RATE_LIMIT_MAX_MS,
            Math.max(RATE_LIMIT_MIN_RETRY_AFTER_MS, err.retryAfterMs),
          )
        : backoff;
    rateLimitUntil = Math.max(rateLimitUntil, now + waitMs);
    const remainingMs = Math.max(1000, rateLimitUntil - now);
    if (err && typeof err === "object") {
      err.rateLimited = true;
      err.retryAfterMs = remainingMs;
    }
    rejectQueuedTranslations(createActiveRateLimitError());
    if (rateLimitResumeTimer) {
      clearTimeout(rateLimitResumeTimer);
      rateLimitResumeTimer = null;
    }
    if (!stopped) {
      rateLimitResumeTimer = setTimeout(() => {
        rateLimitResumeTimer = null;
        if (stopped) return;
        scheduleThinkingScan();
      }, remainingMs + 50);
    }
  }

  function drainTranslationQueue() {
    if (stopped) {
      rejectQueuedTranslations(Error("Translation cancelled."));
      return;
    }
    if (isRateLimitActive()) {
      rejectQueuedTranslations(createActiveRateLimitError());
      return;
    }
    while (
      activeTranslationCount < MAX_CONCURRENT_TRANSLATIONS &&
      translationQueue.length > 0
    ) {
      const next = translationQueue.shift();
      if (!next) continue;
      if (isRateLimitActive()) {
        next.reject(createActiveRateLimitError());
        continue;
      }
      activeTranslationCount++;
      const finish = () => {
        activeTranslationCount = Math.max(0, activeTranslationCount - 1);
        drainTranslationQueue();
      };
      Promise.resolve()
        .then(() => next.runner())
        .then(
          (val) => {
            finish();
            next.resolve(val);
          },
          (err) => {
            finish();
            next.reject(err);
          },
        );
    }
  }

  function enqueueTranslationTask(runner) {
    if (isRateLimitActive()) {
      return Promise.reject(createActiveRateLimitError());
    }
    return new Promise((resolve, reject) => {
      translationQueue.push({ runner, resolve, reject });
      drainTranslationQueue();
    });
  }

  async function translateDirectGoogle(text, targetLang) {
    if (typeof globalThis.fetch !== "function") {
      throw Error("fetch unavailable");
    }
    const chunks = splitThinkingChunks(text, 1400);
    const parts = [];
    for (const chunk of chunks) {
      const params = new URLSearchParams({
        client: "gtx",
        sl: "auto",
        tl: targetLang,
        dt: "t",
        q: chunk,
      });
      const url = `https://translate.googleapis.com/translate_a/single?${params.toString()}`;
      const controller =
        typeof globalThis.AbortController === "function"
          ? new globalThis.AbortController()
          : null;
      const timeoutId = controller
        ? setTimeout(() => controller.abort(), 10000)
        : null;
      try {
        const resp = await globalThis.fetch(
          url,
          controller ? { signal: controller.signal } : undefined,
        );
        if (!resp || !resp.ok) {
          const retryAfterMs = parseRetryAfterMs(
            resp?.headers?.get?.("retry-after"),
          );
          throw createTranslateHttpError(resp?.status || 0, retryAfterMs);
        }
        const json = await resp.json();
        parts.push(parseGoogleTranslateJson(json));
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }
    return parts.join("\n\n");
  }

  function translateViaDaemon(text, targetLang) {
    if (typeof globalThis.__agpaTranslate !== "function") {
      return Promise.reject(Error("Daemon translate bridge unavailable."));
    }
    const requestId =
      typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : `${Date.now().toString(16).padStart(8, "0")}-0000-4000-8000-${Math.random()
            .toString(16)
            .slice(2, 14)
            .padEnd(12, "0")}`;
    return new Promise((resolve, reject) => {
      const timerId = setTimeout(() => {
        pendingDaemonTranslations.delete(requestId);
        reject(Error("Translation timed out."));
      }, 15000);
      pendingDaemonTranslations.set(requestId, { resolve, reject, timerId });
      try {
        globalThis.__agpaTranslate(
          JSON.stringify({ requestId, text, targetLang }),
        );
      } catch (err) {
        clearTimeout(timerId);
        pendingDaemonTranslations.delete(requestId);
        reject(err);
      }
    });
  }

  function onTranslateResult(result) {
    if (!result || typeof result.requestId !== "string") return;
    const pending = pendingDaemonTranslations.get(result.requestId);
    if (!pending) return;
    pendingDaemonTranslations.delete(result.requestId);
    clearTimeout(pending.timerId);
    if (result.ok && typeof result.text === "string" && result.text.trim()) {
      pending.resolve(result.text.trim());
    } else {
      const err = Error(result.error || "Translation failed.");
      if (result.rateLimited || isRateLimitStatus(result.status)) {
        err.rateLimited = true;
      }
      if (Number.isFinite(result.status)) err.status = result.status;
      if (Number.isFinite(result.retryAfterMs) && result.retryAfterMs > 0) {
        err.retryAfterMs = result.retryAfterMs;
      }
      pending.reject(err);
    }
  }

  function rememberThinkingTranslation(key, value) {
    if (thinkingTranslationCache.has(key)) thinkingTranslationCache.delete(key);
    thinkingTranslationCache.set(key, value);
    while (thinkingTranslationCache.size > PARAGRAPH_CACHE_LIMIT) {
      const oldest = thinkingTranslationCache.keys().next().value;
      thinkingTranslationCache.delete(oldest);
    }
  }

  function requestParagraphTranslation(paraText, targetLang) {
    const cacheKey = `${targetLang}:${paraText}`;
    if (thinkingTranslationCache.has(cacheKey)) {
      return Promise.resolve(thinkingTranslationCache.get(cacheKey));
    }
    if (inflightTranslations.has(cacheKey)) {
      return inflightTranslations.get(cacheKey);
    }
    if (isRateLimitActive()) {
      return Promise.reject(createActiveRateLimitError());
    }
    const task = enqueueTranslationTask(async () => {
      if (thinkingTranslationCache.has(cacheKey)) {
        return thinkingTranslationCache.get(cacheKey);
      }
      if (isRateLimitActive()) {
        throw createActiveRateLimitError();
      }
      try {
        const direct = await translateDirectGoogle(paraText, targetLang);
        clearRateLimitCooldown();
        rememberThinkingTranslation(cacheKey, direct);
        return direct;
      } catch (directErr) {
        if (directErr?.rateLimited) {
          triggerRateLimitCooldown(directErr);
          throw directErr;
        }
        if (typeof globalThis.__agpaTranslate !== "function") {
          throw directErr;
        }
        try {
          const viaDaemon = await translateViaDaemon(paraText, targetLang);
          clearRateLimitCooldown();
          rememberThinkingTranslation(cacheKey, viaDaemon);
          return viaDaemon;
        } catch (daemonErr) {
          if (daemonErr?.rateLimited) {
            triggerRateLimitCooldown(daemonErr);
          }
          throw daemonErr;
        }
      }
    });
    inflightTranslations.set(cacheKey, task);
    const cleanup = () => {
      inflightTranslations.delete(cacheKey);
    };
    task.then(cleanup, cleanup);
    return task;
  }

  function getParagraphText(item) {
    return typeof item === "string" ? item : String(item?.text || "");
  }

  function isCodeParagraph(item) {
    return Boolean(item && typeof item === "object" && item.isCode === true);
  }

  function extractThinkingParagraphs(contentEl) {
    if (!contentEl) return [];
    const blocks = [];
    const blockSelector = "p,li,h1,h2,h3,h4,blockquote,pre";
    const candidates =
      typeof contentEl.querySelectorAll === "function"
        ? [...contentEl.querySelectorAll(blockSelector)].filter(
            (el) =>
              !el.closest?.('[data-agpa-thinking-translation="true"]') &&
              !el.parentElement?.closest?.(blockSelector),
          )
        : [];
    if (candidates.length > 0) {
      for (const el of candidates) {
        const isPre = String(el.tagName || "").toUpperCase() === "PRE";
        const raw = String(el.textContent || "").replace(/\r\n/g, "\n");
        const t = isPre ? raw.trim() : raw.replace(/\s+/g, " ").trim();
        if (t) blocks.push({ text: t, isCode: isPre });
      }
      if (blocks.length > 0) return blocks;
    }
    const rawParts = [];
    for (const child of contentEl.childNodes || []) {
      if (
        child.nodeType === 1 &&
        child.getAttribute?.("data-agpa-thinking-translation") === "true"
      ) {
        continue;
      }
      const t = String(child.textContent || "").replace(/\r\n/g, "\n").trim();
      if (t) rawParts.push(t);
    }
    return rawParts
      .join("\n\n")
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text) => ({ text, isCode: false }));
  }

  function shouldOfferThinkingTranslation(paragraphs, lang) {
    if (!getThinkingTargetLang(lang)) return false;
    const text = Array.isArray(paragraphs)
      ? paragraphs
          .filter((item) => !isCodeParagraph(item))
          .map(getParagraphText)
          .join("\n\n")
      : String(paragraphs || "");
    if (!text || text.length < 12) return false;
    const latin = (text.match(/[A-Za-z]/g) || []).length;
    if (latin < 12) return false;
    if (lang === "zh" || lang === "zh-TW") {
      const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
      return cjk / (latin + cjk) < 0.25;
    }
    if (lang === "ja") {
      const jp = (text.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length;
      return jp / (latin + jp) < 0.25;
    }
    return true;
  }

  function shouldTranslateParagraph(paraItem, lang) {
    if (!getThinkingTargetLang(lang)) return false;
    if (isCodeParagraph(paraItem)) return false;
    const para = getParagraphText(paraItem);
    if (!para || para.length < 6) return false;
    const latin = (para.match(/[A-Za-z]/g) || []).length;
    if (latin < 6) return false;
    if (lang === "zh" || lang === "zh-TW") {
      const cjk = (para.match(/[\u4e00-\u9fff]/g) || []).length;
      return cjk / (latin + cjk) < 0.35;
    }
    if (lang === "ja") {
      const jp = (para.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length;
      return jp / (latin + jp) < 0.35;
    }
    return true;
  }

  function isThinkingTriggerActive(trigger) {
    if (!trigger) return false;
    const text = (trigger.textContent || "").trim();
    if (!text) return false;
    if (/^(?:Thought for|思考了|思考\s*\d+\s*秒)/i.test(text)) return false;
    return /^(?:Thinking|正在思考|思考中)/i.test(text);
  }

  function isThinkingContentExpanded(contentEl, trigger) {
    if (!contentEl || !contentEl.isConnected) return false;
    const ariaExpanded = trigger?.getAttribute?.("aria-expanded");
    if (ariaExpanded === "false") return false;
    if (contentEl.hidden === true || contentEl.getAttribute?.("hidden") !== null)
      return false;
    const dataState = contentEl.getAttribute?.("data-state");
    if (dataState === "closed") return false;
    if (contentEl.getAttribute?.("data-closed") !== null) return false;
    if (contentEl.style?.display === "none" || contentEl.style?.visibility === "hidden")
      return false;
    // Fast path: explicit open attribute avoids triggering synchronous layout reflow via getComputedStyle
    if (ariaExpanded === "true" || dataState === "open") return true;
    if (typeof globalThis.getComputedStyle === "function") {
      try {
        const cs = globalThis.getComputedStyle(contentEl);
        if (cs && (cs.display === "none" || cs.visibility === "hidden")) {
          return false;
        }
      } catch {}
    }
    return true;
  }

  function renderTranslatedOverlayParagraphs(
    contentEl,
    paragraphs,
    targetLang,
    lang,
  ) {
    let overlay = contentEl.querySelector?.(
      '[data-agpa-thinking-translation="true"]',
    );
    const items = [];
    let translatedCount = 0;
    for (const paraItem of paragraphs) {
      const para = getParagraphText(paraItem);
      const isCode = isCodeParagraph(paraItem);
      const key = `${targetLang}:${para}`;
      if (isCode) {
        items.push({ text: para, pending: false, isCode: true });
      } else if (!shouldTranslateParagraph(paraItem, lang)) {
        items.push({ text: para, pending: false, isCode: false });
      } else if (thinkingTranslationCache.has(key)) {
        items.push({
          text: thinkingTranslationCache.get(key),
          pending: false,
          isCode: false,
        });
        translatedCount++;
      } else {
        items.push({ text: para, pending: true, isCode: false });
      }
    }
    const sig = items
      .map((it) => `${it.isCode ? "c" : "p"}:${it.pending ? "1" : "0"}:${it.text}`)
      .join("\u0000");
    if (overlay && overlay.__agpaRenderSig === sig) {
      return { overlay, translatedCount };
    }
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.setAttribute("data-agpa-thinking-translation", "true");
      overlay.className = "agpa-thinking-translation";
      contentEl.append(overlay);
    }
    while (overlay.firstChild) overlay.firstChild.remove();
    for (const it of items) {
      const el = document.createElement(it.isCode ? "pre" : "p");
      el.textContent = it.text;
      if (it.pending) el.setAttribute("data-agpa-para-pending", "true");
      overlay.append(el);
    }
    overlay.__agpaRenderSig = sig;
    return { overlay, translatedCount };
  }

  const THINKING_BTN_COPY = Object.freeze({
    zh: {
      loading: ["译…", "正在翻译思考过程…"],
      translated: ["原", "切换回英文原文"],
      error: ["重试", "翻译失败，点击重试"],
      rateLimited: ["限流", "Google翻译触发限流，已暂停并将在稍后自动重试"],
      idle: ["译", "翻译思考过程（Google 翻译）"],
    },
    "zh-TW": {
      loading: ["譯…", "正在翻譯思考過程…"],
      translated: ["原", "切換回英文原文"],
      error: ["重試", "翻譯失敗，點擊重試"],
      rateLimited: ["限流", "Google翻譯觸發限流，已暫停並將在稍後自動重試"],
      idle: ["譯", "翻譯思考過程（Google 翻譯）"],
    },
    ja: {
      loading: ["訳…", "思考プロセスを翻訳中…"],
      translated: ["原", "英語の原文に戻す"],
      error: ["再試行", "翻訳に失敗しました。クリックして再試行"],
      rateLimited: ["制限中", "翻訳のレート制限により一時停止中。まもなく自動再試行します"],
      idle: ["訳", "思考プロセスを翻訳（Google 翻訳）"],
    },
    fr: {
      loading: ["Trad…", "Traduction du raisonnement…"],
      translated: ["Orig", "Revenir au texte original"],
      error: ["Réessayer", "Échec de la traduction, cliquez pour réessayer"],
      rateLimited: ["Pause", "Limite de requêtes atteinte, reprise automatique sous peu"],
      idle: ["Trad", "Traduire le raisonnement (Google Traduction)"],
    },
    de: {
      loading: ["Üb…", "Denkprozess wird übersetzt…"],
      translated: ["Orig", "Zurück zum englischen Original"],
      error: ["Erneut", "Übersetzung fehlgeschlagen, zum Wiederholen klicken"],
      rateLimited: ["Limit", "Übersetzungslimit erreicht, automatischer Neuversuch folgt"],
      idle: ["Üb", "Denkprozess übersetzen (Google Übersetzer)"],
    },
    es: {
      loading: ["Trad…", "Traduciendo el razonamiento…"],
      translated: ["Orig", "Volver al texto original"],
      error: ["Reintentar", "Error de traducción, haz clic para reintentar"],
      rateLimited: ["Límite", "Límite de traducción alcanzado, se reintentará automáticamente"],
      idle: ["Trad", "Traducir razonamiento (Traductor de Google)"],
    },
    it: {
      loading: ["Trad…", "Traduzione del ragionamento…"],
      translated: ["Orig", "Torna al testo originale"],
      error: ["Riprova", "Traduzione non riuscita, fai clic per riprovare"],
      rateLimited: ["Limite", "Limite di traduzione raggiunto, nuovo tentativo automatico a breve"],
      idle: ["Trad", "Traduci ragionamento (Google Traduttore)"],
    },
  });

  function updateTranslateButtonVisual(btn, state, lang, errMsg) {
    const copy = THINKING_BTN_COPY[lang] || THINKING_BTN_COPY.zh;
    const pair = copy[state] || copy.idle;
    const nextText = pair[0];
    const nextTitle =
      (state === "error" || state === "rateLimited") && errMsg
        ? `${pair[1]} (${errMsg})`
        : pair[1];
    const nextDisabled = state === "loading";
    if (btn.getAttribute?.("data-state") !== state) {
      btn.setAttribute("data-state", state);
    }
    if (btn.textContent !== nextText) {
      btn.textContent = nextText;
    }
    if (btn.getAttribute?.("title") !== nextTitle) {
      btn.setAttribute("title", nextTitle);
    }
    if (btn.disabled !== nextDisabled) {
      btn.disabled = nextDisabled;
    }
  }

  function findThinkingWrapper(contentEl) {
    let cur = contentEl?.parentElement;
    for (let depth = 0; depth < 6 && cur && cur !== document.body; depth++) {
      let trigger = null;
      if (typeof cur.querySelector === "function") {
        try {
          trigger = cur.querySelector(
            ':scope > [data-testid="thinking-collapsible-trigger"]',
          );
        } catch {}
        if (!trigger) {
          trigger = cur.querySelector(
            '[data-testid="thinking-collapsible-trigger"]',
          );
        }
      }
      if (trigger && (cur.contains?.(contentEl) ?? true)) {
        return { wrap: cur, trigger };
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function cancelTailSettleTimer(contentEl) {
    const entry = thinkingTailTimers.get(contentEl);
    if (entry?.id) {
      clearTimeout(entry.id);
    }
    thinkingTailTimers.delete(contentEl);
  }

  function ensureThinkingState(contentEl) {
    let st = thinkingStates.get(contentEl);
    if (!st) {
      st = {
        wantTranslated: false,
        userOptOut: false,
        inflightKeys: new Set(),
        failedKeys: new Set(),
        rateLimited: false,
        lastError: "",
        lastTailText: "",
        lastTailChangedAt: 0,
        lastParagraphCount: 0,
        tailTranslatedIndex: -1,
        tailSettled: false,
      };
      thinkingStates.set(contentEl, st);
    }
    return st;
  }

  function isTailReadyForStreamingSettle(tailText) {
    if (!tailText || tailText.length < TAIL_SETTLE_MIN_LEN) return false;
    if (/(?:[,;:([{/\-—]|```|\.\.\.|…)\s*$/.test(tailText)) return false;
    return /[.!?。！？]["')\]»”’]?\s*$/.test(tailText);
  }

  function getReadyParagraphsForTranslation(paragraphs, isActive, st, { forceAll = false } = {}) {
    if (paragraphs.length === 0) return { ready: [], waitingTailMs: 0 };
    if (forceAll || !isActive) {
      st.tailSettled = true;
      st.tailTranslatedIndex = -1;
      st.lastParagraphCount = paragraphs.length;
      return { ready: paragraphs.slice(), waitingTailMs: 0 };
    }
    if (st.lastParagraphCount !== paragraphs.length) {
      st.lastParagraphCount = paragraphs.length;
      st.tailTranslatedIndex = -1;
    }
    // All preceding paragraphs (0 .. N-2) are already complete because a newer paragraph has begun
    const ready = paragraphs.slice(0, -1);
    const tailIndex = paragraphs.length - 1;
    const tailItem = paragraphs[tailIndex];
    if (isCodeParagraph(tailItem)) {
      return { ready, waitingTailMs: 0 };
    }
    const tail = getParagraphText(tailItem);
    const now = Date.now();
    if (st.lastTailText !== tail) {
      st.lastTailText = tail;
      st.lastTailChangedAt = now;
      st.tailSettled = false;
    }
    // Avoid re-translating the same streaming tail paragraph repeatedly if text keeps appending
    if (st.tailTranslatedIndex === tailIndex) {
      return { ready, waitingTailMs: 0 };
    }
    // Never prematurely translate an unfinished streaming tail paragraph without terminal punctuation
    if (!isTailReadyForStreamingSettle(tail)) {
      return { ready, waitingTailMs: 0 };
    }
    const elapsed = now - st.lastTailChangedAt;
    if (elapsed >= TAIL_SETTLE_PUNCT_MS) {
      st.tailSettled = true;
      st.tailTranslatedIndex = tailIndex;
      ready.push(tailItem);
      return { ready, waitingTailMs: 0 };
    }
    return { ready, waitingTailMs: Math.max(120, TAIL_SETTLE_PUNCT_MS - elapsed) };
  }

  function refreshThinkingBlockVisual(contentEl, btn, paragraphs, targetLang, lang, st) {
    const wantShow =
      !st.userOptOut && (st.wantTranslated || autoTranslateThinking);
    const hasInflight = st.inflightKeys.size > 0;
    let translatedCount = 0;
    let translatableCount = 0;
    for (const paraItem of paragraphs) {
      if (!shouldTranslateParagraph(paraItem, lang)) continue;
      translatableCount++;
      if (thinkingTranslationCache.has(`${targetLang}:${getParagraphText(paraItem)}`)) {
        translatedCount++;
      }
    }
    if (wantShow && translatedCount > 0) {
      renderTranslatedOverlayParagraphs(contentEl, paragraphs, targetLang, lang);
      if (contentEl.getAttribute?.("data-agpa-translated") !== "true") {
        contentEl.setAttribute("data-agpa-translated", "true");
      }
    } else if (!wantShow) {
      if (contentEl.getAttribute?.("data-agpa-translated") === "true") {
        contentEl.setAttribute("data-agpa-translated", "false");
      }
    }
    const coolingDown = isRateLimitActive();
    if (hasInflight && translatedCount === 0) {
      updateTranslateButtonVisual(btn, "loading", lang);
    } else if (wantShow && translatedCount > 0) {
      updateTranslateButtonVisual(btn, "translated", lang);
    } else if (
      wantShow &&
      translatableCount > 0 &&
      coolingDown &&
      st.rateLimited &&
      !hasInflight
    ) {
      const secs = Math.max(1, Math.ceil((rateLimitUntil - Date.now()) / 1000));
      updateTranslateButtonVisual(btn, "rateLimited", lang, `${secs}s`);
    } else if (
      wantShow &&
      translatableCount > 0 &&
      st.failedKeys.size > 0 &&
      !hasInflight
    ) {
      updateTranslateButtonVisual(btn, "error", lang, st.lastError);
    } else if (hasInflight) {
      updateTranslateButtonVisual(btn, "loading", lang);
    } else {
      updateTranslateButtonVisual(btn, "idle", lang);
    }
  }

  function syncThinkingBlockTranslation(
    contentEl,
    btn,
    trigger,
    lang,
    { userTriggered = false, forceAll = false } = {},
  ) {
    const targetLang = getThinkingTargetLang(lang);
    if (!targetLang || stopped || !contentEl?.isConnected) return;
    const paragraphs = extractThinkingParagraphs(contentEl);
    if (!shouldOfferThinkingTranslation(paragraphs, lang)) return;
    const st = ensureThinkingState(contentEl);
    if (userTriggered) {
      st.userOptOut = false;
      st.wantTranslated = true;
      st.failedKeys.clear();
      st.rateLimited = false;
      st.lastError = "";
    }
    const activeAuto = autoTranslateThinking && !st.userOptOut;
    const shouldTranslate = st.wantTranslated || activeAuto;
    if (!shouldTranslate) {
      cancelTailSettleTimer(contentEl);
      refreshThinkingBlockVisual(contentEl, btn, paragraphs, targetLang, lang, st);
      return;
    }

    const isActive = isThinkingTriggerActive(trigger);
    const { ready, waitingTailMs } = getReadyParagraphsForTranslation(
      paragraphs,
      isActive,
      st,
      { forceAll: forceAll || userTriggered },
    );

    // Schedule tail-paragraph settle timer ONLY when the tail paragraph changes (never starves completed paragraphs)
    if (waitingTailMs > 0) {
      const tailText = getParagraphText(paragraphs[paragraphs.length - 1]);
      const existing = thinkingTailTimers.get(contentEl);
      if (!existing || existing.tailText !== tailText) {
        cancelTailSettleTimer(contentEl);
        const tid = setTimeout(() => {
          thinkingTailTimers.delete(contentEl);
          if (stopped || !contentEl.isConnected) return;
          scheduleThinkingScan();
        }, waitingTailMs);
        thinkingTailTimers.set(contentEl, { id: tid, tailText });
      }
    } else {
      cancelTailSettleTimer(contentEl);
    }

    // Dispatch paragraph-level translations only for completed, uncached, non-code paragraphs
    for (const paraItem of ready) {
      if (!shouldTranslateParagraph(paraItem, lang)) continue;
      const para = getParagraphText(paraItem);
      const key = `${targetLang}:${para}`;
      if (thinkingTranslationCache.has(key)) continue;
      if (st.inflightKeys.has(key)) continue;
      if (!userTriggered && st.failedKeys.has(key)) continue;
      if (isRateLimitActive()) {
        st.rateLimited = true;
        st.lastError = "Translation rate limited.";
        continue;
      }
      st.inflightKeys.add(key);
      requestParagraphTranslation(para, targetLang)
        .then(() => {
          st.inflightKeys.delete(key);
          st.failedKeys.delete(key);
          st.rateLimited = false;
          if (stopped || !contentEl.isConnected) return;
          const curLang = i18n.language;
          const curTarget = getThinkingTargetLang(curLang);
          if (!curTarget) return;
          const latestParagraphs = extractThinkingParagraphs(contentEl);
          refreshThinkingBlockVisual(
            contentEl,
            btn,
            latestParagraphs,
            curTarget,
            curLang,
            st,
          );
        })
        .catch((err) => {
          st.inflightKeys.delete(key);
          if (err?.rateLimited) {
            st.rateLimited = true;
          } else {
            st.failedKeys.add(key);
          }
          st.lastError = err?.message || "";
          if (stopped || !contentEl.isConnected) return;
          const curLang = i18n.language;
          const curTarget = getThinkingTargetLang(curLang);
          if (!curTarget) return;
          const latestParagraphs = extractThinkingParagraphs(contentEl);
          refreshThinkingBlockVisual(
            contentEl,
            btn,
            latestParagraphs,
            curTarget,
            curLang,
            st,
          );
        });
    }

    refreshThinkingBlockVisual(contentEl, btn, paragraphs, targetLang, lang, st);
  }

  function clearThinkingTranslations() {
    if (thinkingScanTimer) {
      clearTimeout(thinkingScanTimer);
      thinkingScanTimer = null;
    }
    clearRateLimitCooldown();
    rejectQueuedTranslations(Error("Translation cancelled."));
    for (const tid of thinkingClickTimers) clearTimeout(tid);
    thinkingClickTimers.clear();
    for (const [, pending] of pendingDaemonTranslations.entries()) {
      clearTimeout(pending.timerId);
      pending.reject(Error("Translation cancelled."));
    }
    pendingDaemonTranslations.clear();
    inflightTranslations.clear();
    if (document.body && typeof document.body.querySelectorAll === "function") {
      for (const btn of document.body.querySelectorAll(
        "[data-agpa-thinking-translate-btn]",
      )) {
        btn.remove?.();
      }
      for (const wrap of document.body.querySelectorAll(
        "[data-agpa-thinking-wrap]",
      )) {
        wrap.removeAttribute?.("data-agpa-thinking-wrap");
      }
      for (const el of document.body.querySelectorAll(
        "[data-agpa-thinking-translation]",
      )) {
        el.remove?.();
      }
      for (const el of document.body.querySelectorAll(
        '[data-testid="thinking-collapsible-content"],[data-agpa-translated]',
      )) {
        cancelTailSettleTimer(el);
        el.removeAttribute?.("data-agpa-translated");
      }
    }
    removeThinkingStyle();
  }

  function scanThinkingTranslations() {
    if (stopped || !document.body) return;
    const lang = i18n.language;
    const targetLang = getThinkingTargetLang(lang);
    if (!targetLang) {
      clearThinkingTranslations();
      return;
    }
    const activeWraps = new Set();
    const contents =
      typeof document.body.querySelectorAll === "function"
        ? [
            ...document.body.querySelectorAll(
              '[data-testid="thinking-collapsible-content"]',
            ),
          ]
        : [];
    if (contents.length > 0) ensureThinkingStyle();

    for (const contentEl of contents) {
      const found = findThinkingWrapper(contentEl);
      if (!found) continue;
      const { wrap, trigger } = found;
      const expanded = isThinkingContentExpanded(contentEl, trigger);
      const paragraphs = extractThinkingParagraphs(contentEl);
      if (!expanded || !shouldOfferThinkingTranslation(paragraphs, lang)) {
        if (!expanded) {
          cancelTailSettleTimer(contentEl);
        } else {
          if (contentEl.hasAttribute?.("data-agpa-translated")) {
            contentEl.removeAttribute?.("data-agpa-translated");
          }
          cancelTailSettleTimer(contentEl);
        }
        continue;
      }

      activeWraps.add(wrap);
      if (wrap.getAttribute?.("data-agpa-thinking-wrap") !== "true") {
        wrap.setAttribute?.("data-agpa-thinking-wrap", "true");
      }

      let btn = [...(wrap.children || [])].find(
        (ch) => ch.getAttribute?.("data-agpa-thinking-translate-btn") === "true",
      );
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "agpa-thinking-translate-btn";
        btn.setAttribute("data-agpa-thinking-translate-btn", "true");
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const currentLang = i18n.language;
          const curTarget = getThinkingTargetLang(currentLang);
          if (!curTarget) return;
          const curState = ensureThinkingState(contentEl);
          const curParagraphs = extractThinkingParagraphs(contentEl);
          if (contentEl.getAttribute?.("data-agpa-translated") === "true") {
            curState.wantTranslated = false;
            curState.userOptOut = true;
            cancelTailSettleTimer(contentEl);
            contentEl.setAttribute("data-agpa-translated", "false");
            refreshThinkingBlockVisual(
              contentEl,
              btn,
              curParagraphs,
              curTarget,
              currentLang,
              curState,
            );
            return;
          }
          syncThinkingBlockTranslation(contentEl, btn, trigger, currentLang, {
            userTriggered: true,
            forceAll: true,
          });
        });
        wrap.append(btn);
      }

      syncThinkingBlockTranslation(contentEl, btn, trigger, lang, {
        userTriggered: false,
        forceAll: false,
      });
    }

    if (typeof document.body.querySelectorAll === "function") {
      for (const wrap of document.body.querySelectorAll(
        "[data-agpa-thinking-wrap]",
      )) {
        if (activeWraps.has(wrap)) continue;
        wrap.removeAttribute?.("data-agpa-thinking-wrap");
        for (const ch of [...(wrap.children || [])]) {
          if (ch.getAttribute?.("data-agpa-thinking-translate-btn") === "true") {
            ch.remove?.();
          }
        }
      }
    }
  }

  function scheduleThinkingScan() {
    if (stopped || thinkingScanTimer) return;
    thinkingScanTimer = setTimeout(() => {
      thinkingScanTimer = null;
      scanThinkingTranslations();
    }, 140);
  }

  function setAutoTranslateThinking(next) {
    const flag = next === true;
    const changed = flag !== autoTranslateThinking;
    autoTranslateThinking = flag;
    if (autoTranslateThinking) {
      if (
        changed &&
        document.body &&
        typeof document.body.querySelectorAll === "function"
      ) {
        for (const contentEl of document.body.querySelectorAll(
          '[data-testid="thinking-collapsible-content"]',
        )) {
          const st = thinkingStates.get(contentEl);
          if (st) {
            st.userOptOut = false;
            st.failedKeys.clear();
          }
        }
      }
      scanThinkingTranslations();
    }
  }

  function onThinkingTriggerClick(e) {
    if (stopped || !getThinkingTargetLang(i18n.language)) return;
    const target = e?.target;
    if (
      target?.nodeType === 1 &&
      target.closest?.('[data-testid="thinking-collapsible-trigger"]')
    ) {
      for (const delay of [40, 220]) {
        const tid = setTimeout(() => {
          thinkingClickTimers.delete(tid);
          if (!stopped) scanThinkingTranslations();
        }, delay);
        thinkingClickTimers.add(tid);
      }
    }
  }
  if (typeof document.addEventListener === "function") {
    document.addEventListener("click", onThinkingTriggerClick, true);
  }

  function restoreAll() {
    for (const ref of [...refs]) {
      const node = ref.deref();
      if (!node) {
        refs.delete(ref);
        continue;
      }
      const entry = tracked.get(node);
      if (entry && node.nodeValue === entry.translated) {
        node.nodeValue = entry.original;
      }
      tracked.delete(node);
      refs.delete(ref);
    }
    for (const ref of [...attrRefs]) {
      const el = ref.deref();
      if (!el) {
        attrRefs.delete(ref);
        continue;
      }
      const map = trackedAttrs.get(el);
      if (map) {
        for (const [attr, entry] of map.entries()) {
          if (el.getAttribute(attr) === entry.translated) {
            el.setAttribute(attr, entry.original);
          }
        }
      }
      trackedAttrs.delete(el);
      attrRefs.delete(ref);
    }
  }

  function processTextNode(node, lang, mode) {
    const parent = node.parentElement;
    if (!parent || typeof parent.closest !== "function") return;
    const inTooltip = !!parent.closest(TOOLTIP_SELECTOR);
    const inModelPanel =
      !inTooltip && !!parent.closest("[data-testid=model-selector-panel]");
    if (inModelPanel) {
      if (
        parent.closest(
          "[role=menuitem],[role=menuitemradio],[data-agpa-model-ui],[data-agpa-effort-ui]",
        )
      )
        return;
    } else if (!inTooltip && parent.closest(SKIP_SELECTOR)) {
      return;
    }
    if (mode === "main" && parent.closest(PROSE_SKIP_SELECTOR)) return;
    let entry = tracked.get(node);
    const current = node.nodeValue;
    if (entry && current !== entry.translated) {
      entry.original = current;
    }
    const source = entry ? entry.original : current;
    if (source.trim() === "Medium") {
      const btn = parent.closest(
        "button,[role=button],[role=menuitem],[role=menuitemradio]",
      );
      if (btn) {
        const btnText = (btn.textContent || "").trim();
        if (btnText && btnText !== "Medium" && btnText !== "中") {
          if (entry && current !== entry.original)
            node.nodeValue = entry.original;
          return;
        }
      }
      const menu = parent.closest("[role=menu]");
      if (menu && /\b(Low|High|Extra High|Minimal)\b/.test(menu.textContent || "")) {
        if (entry && current !== entry.original)
          node.nodeValue = entry.original;
        return;
      }
    }
    if (inModelPanel && !MODEL_PANEL_CHROME_ALLOWED.has(source.trim())) return;
    const isButton =
      mode === "main" && !!parent.closest("button,[role=button],[role=tab],a");
    const allowStepActions =
      !inModelPanel &&
      !parent.closest(PROSE_SKIP_SELECTOR) &&
      !parent.closest(POPUP_SELECTOR) &&
      !parent.closest(
        "[data-testid=pane-titlebar-toolbar],[data-testid=title-menu-bar],nav,aside",
      );
    const next = translateString(
      source,
      lang,
      inModelPanel ? "chrome" : mode,
      isButton,
      allowStepActions,
    );
    if (!next) {
      if (entry && current !== entry.original) node.nodeValue = entry.original;
      return;
    }
    if (!entry) {
      entry = { original: source, translated: next };
      tracked.set(node, entry);
      refs.add(new WeakRef(node));
    } else {
      entry.translated = next;
    }
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function processPlaceholderAttrs(lang) {
    if (typeof document.querySelectorAll !== "function") return;
    const els = document.querySelectorAll(
      "textarea[placeholder],input[placeholder],[data-placeholder]",
    );
    for (const el of els) {
      if (typeof el.closest === "function" && el.closest("[data-agpa-gemini],[data-agpa-library-view]")) {
        continue;
      }
      for (const attr of ["placeholder", "data-placeholder"]) {
        if (typeof el.getAttribute !== "function") continue;
        const current = el.getAttribute(attr);
        if (!current) continue;
        let map = trackedAttrs.get(el);
        let entry = map?.get(attr);
        if (entry && current !== entry.translated) {
          entry.original = current;
        }
        const source = entry ? entry.original : current;
        const next = translateString(source, lang, "chrome");
        if (!next) continue;
        if (!map) {
          map = new Map();
          trackedAttrs.set(el, map);
          attrRefs.add(new WeakRef(el));
        }
        map.set(attr, { original: source, translated: next });
        if (current !== next) el.setAttribute(attr, next);
      }
    }
  }

  function walkRoot(root, lang, mode) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) processTextNode(node, lang, mode);
  }

  function normalizeHostLang(raw) {
    const low = String(raw || "").trim().toLowerCase().replace(/_/g, "-");
    if (!low || low === "en" || low.startsWith("en-")) return "en";
    if (
      low === "zh-tw" ||
      low === "zh-hk" ||
      low === "zh-mo" ||
      low.includes("hant")
    ) {
      return "zh-TW";
    }
    if (low === "zh" || low.startsWith("zh-")) return "zh";
    return low;
  }

  function getHostOfficialLang() {
    const docLang = normalizeHostLang(document.documentElement?.lang);
    if (docLang && docLang !== "en") return docLang;
    try {
      const uiLang = normalizeHostLang(
        globalThis.chrome?.i18n?.getUILanguage?.(),
      );
      if (uiLang && uiLang !== "en" && docLang !== "en") return uiLang;
    } catch {}
    return null;
  }

  function getLocalizationMode(lang) {
    if (lang !== "zh" && lang !== "zh-TW") return "off";
    const hostLang = getHostOfficialLang();
    if (!hostLang) return "full";
    if (hostLang === lang) return "gap-fill";
    return "off";
  }

  function processGapFillNode(node, lang) {
    if (!node || typeof node.nodeValue !== "string") return;
    const parent = node.parentElement;
    if (!parent || typeof parent.closest !== "function") return;
    if (parent.closest(SKIP_SELECTOR) || parent.closest(PROSE_SKIP_SELECTOR)) return;
    let entry = tracked.get(node);
    const current = node.nodeValue;
    if (entry && current !== entry.translated) {
      entry.original = current;
    }
    const source = entry ? entry.original : current;
    const trimmed = source.trim();
    if (!OFFICIAL_ZH_GAP_FILL.has(trimmed)) {
      if (entry && current !== entry.original) node.nodeValue = entry.original;
      return;
    }
    const next = translateString(source, lang, "chrome");
    if (!next) return;
    if (!entry) {
      entry = { original: source, translated: next };
      tracked.set(node, entry);
      refs.add(new WeakRef(node));
    } else {
      entry.translated = next;
    }
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function walkGapFill(root, lang) {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) processGapFillNode(node, lang);
  }

  function apply() {
    if (stopped) return;
    const lang = i18n.language;
    scanThinkingTranslations();
    const locMode = getLocalizationMode(lang);
    if (locMode === "off") {
      restoreAll();
      return;
    }
    if (locMode === "gap-fill") {
      restoreAll();
      if (document.body && typeof document.body.nodeType === "number") {
        walkGapFill(document.body, lang);
      } else {
        for (const root of document.querySelectorAll(CHROME_SELECTOR)) {
          walkGapFill(root, lang);
        }
      }
      return;
    }
    const chromeRoots = [...document.querySelectorAll(CHROME_SELECTOR)];
    for (const root of chromeRoots) {
      if (typeof root.closest === "function" && root.closest(SKIP_SELECTOR)) continue;
      walkRoot(root, lang, "chrome");
    }
    if (document.body && typeof document.body.nodeType === "number") {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (!parent || typeof parent.closest !== "function") continue;
        if (parent.closest(CHROME_SELECTOR)) continue;
        processTextNode(node, lang, "main");
      }
    }
    processPlaceholderAttrs(lang);
  }

  const dirtyRoots = new Set();
  let pendingFullApply = false;
  function applyIncremental() {
    if (stopped) return;
    if (pendingFullApply || dirtyRoots.size === 0 || dirtyRoots.size > 40) {
      dirtyRoots.clear();
      pendingFullApply = false;
      apply();
      return;
    }
    const lang = i18n.language;
    scanThinkingTranslations();
    const locMode = getLocalizationMode(lang);
    if (locMode === "off") {
      dirtyRoots.clear();
      restoreAll();
      return;
    }
    const roots = [...dirtyRoots];
    dirtyRoots.clear();
    if (locMode === "gap-fill") {
      for (const root of roots) {
        if (!root?.isConnected) continue;
        if (root.nodeType === 3) processGapFillNode(root, lang);
        else if (root.nodeType === 1) walkGapFill(root, lang);
      }
      return;
    }
    for (const root of roots) {
      if (!root?.isConnected) continue;
      if (root.nodeType === 3) {
        const parent = root.parentElement;
        if (!parent || typeof parent.closest !== "function") continue;
        const scope = parent.closest(CHROME_SELECTOR) ? "chrome" : "main";
        processTextNode(root, lang, scope);
        continue;
      }
      if (root.nodeType !== 1) continue;
      if (typeof root.closest === "function" && root.closest(SKIP_SELECTOR)) continue;
      const inChrome =
        (typeof root.matches === "function" && root.matches(CHROME_SELECTOR)) ||
        (typeof root.closest === "function" && !!root.closest(CHROME_SELECTOR));
      if (inChrome) {
        walkRoot(root, lang, "chrome");
      } else {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const parent = node.parentElement;
          if (!parent || typeof parent.closest !== "function") continue;
          const scope = parent.closest(CHROME_SELECTOR) ? "chrome" : "main";
          processTextNode(node, lang, scope);
        }
      }
    }
    processPlaceholderAttrs(lang);
  }

  function schedule(full = false) {
    if (full) pendingFullApply = true;
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      applyIncremental();
    }, 30);
  }

  function translatePopupImmediate(node, lang) {
    if (!node || node.nodeType !== 1) return false;
    const isTooltip =
      (typeof node.matches === "function" && node.matches(TOOLTIP_SELECTOR)) ||
      (typeof node.closest === "function" && !!node.closest(TOOLTIP_SELECTOR));
    const inModelPanel =
      !isTooltip &&
      typeof node.closest === "function" &&
      !!node.closest("[data-testid=model-selector-panel]");
    if (
      !isTooltip &&
      !inModelPanel &&
      typeof node.closest === "function" &&
      node.closest(SKIP_SELECTOR)
    ) {
      return false;
    }
    if (
      (typeof node.matches === "function" && node.matches(POPUP_SELECTOR)) ||
      (typeof node.closest === "function" && node.closest(POPUP_SELECTOR))
    ) {
      walkRoot(node, lang, "chrome");
      return true;
    }
    if (typeof node.querySelectorAll === "function") {
      const popups = node.querySelectorAll(POPUP_SELECTOR);
      if (popups.length) {
        for (const popup of popups) {
          if (typeof popup.closest === "function" && popup.closest(SKIP_SELECTOR)) {
            continue;
          }
          walkRoot(popup, lang, "chrome");
        }
        return true;
      }
    }
    return false;
  }

  const isOwnThinkingUiNode = (n) =>
    n?.nodeType === 1 &&
    (n.hasAttribute?.("data-agpa-thinking-translation") ||
      n.hasAttribute?.("data-agpa-thinking-translate-btn") ||
      Boolean(
        n.closest?.(
          "[data-agpa-thinking-translation],[data-agpa-thinking-translate-btn]",
        ),
      ));

  const observer = new MutationObserver((records) => {
    if (stopped) return;
    const lang = i18n.language;
    const canTranslateThinking = Boolean(getThinkingTargetLang(lang));
    let needThinkingScan = false;
    if (canTranslateThinking) {
      for (const r of records) {
        const el =
          r.target?.nodeType === 1 ? r.target : r.target?.parentElement;
        if (
          el?.closest?.(
            "[data-agpa-thinking-translation],[data-agpa-thinking-translate-btn]",
          )
        ) {
          continue;
        }
        if (r.type === "childList") {
          const added = r.addedNodes ? [...r.addedNodes] : [];
          const removed = r.removedNodes ? [...r.removedNodes] : [];
          if (
            (added.length > 0 || removed.length > 0) &&
            added.every(isOwnThinkingUiNode) &&
            removed.every(isOwnThinkingUiNode)
          ) {
            continue;
          }
        }
        if (
          el?.closest?.(
            '[data-testid="thinking-collapsible-content"],[data-testid="thinking-collapsible-trigger"],[data-agpa-thinking-wrap]',
          )
        ) {
          needThinkingScan = true;
          break;
        }
        if (r.type === "childList" && r.addedNodes?.length) {
          for (const added of r.addedNodes) {
            if (
              added.nodeType === 1 &&
              (added.matches?.(
                '[data-testid="thinking-collapsible-content"],[data-testid="thinking-collapsible-trigger"]',
              ) ||
                added.querySelector?.(
                  '[data-testid="thinking-collapsible-content"],[data-testid="thinking-collapsible-trigger"]',
                ))
            ) {
              needThinkingScan = true;
              break;
            }
          }
          if (needThinkingScan) break;
        }
      }
      if (needThinkingScan) scheduleThinkingScan();
    }
    const locMode = getLocalizationMode(lang);
    if (locMode === "off") return;
    if (locMode === "gap-fill") {
      let needScheduleGap = false;
      for (const r of records) {
        if (r.type === "childList" && r.addedNodes?.length) {
          for (const added of r.addedNodes) {
            if (added && added.nodeType === 1) {
              if (
                (typeof added.matches === "function" &&
                  added.matches(POPUP_SELECTOR)) ||
                (typeof added.closest === "function" &&
                  added.closest(POPUP_SELECTOR))
              ) {
                walkGapFill(added, lang);
              } else {
                dirtyRoots.add(added);
                needScheduleGap = true;
              }
            } else if (added && added.nodeType === 3) {
              processGapFillNode(added, lang);
            }
          }
        } else if (r.type === "characterData" && r.target?.nodeType === 3) {
          processGapFillNode(r.target, lang);
        }
      }
      if (needScheduleGap) schedule(false);
      return;
    }
    let needSchedule = false;
    for (const r of records) {
      if (
        r.type === "attributes" &&
        (r.attributeName === "aria-expanded" ||
          r.attributeName === "data-state" ||
          r.attributeName === "hidden" ||
          r.attributeName === "data-open")
      ) {
        continue;
      }
      if (r.type === "childList") {
        const added = r.addedNodes ? [...r.addedNodes] : [];
        const removed = r.removedNodes ? [...r.removedNodes] : [];
        if (
          (added.length > 0 || removed.length > 0) &&
          added.every(isOwnThinkingUiNode) &&
          removed.every(isOwnThinkingUiNode)
        ) {
          continue;
        }
      }
      if (r.type === "childList" && r.addedNodes && r.addedNodes.length) {
        let handledAllPopup = true;
        for (const added of r.addedNodes) {
          if (added.nodeType === 1) {
            if (!translatePopupImmediate(added, lang)) handledAllPopup = false;
          } else if (
            added.nodeType === 3 &&
            r.target?.nodeType === 1 &&
            typeof r.target.closest === "function" &&
            r.target.closest(POPUP_SELECTOR) &&
            !r.target.closest(SKIP_SELECTOR)
          ) {
            processTextNode(added, lang, "chrome");
          } else {
            handledAllPopup = false;
          }
        }
        if (handledAllPopup) continue;
      }
      const target =
        r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!target || typeof target.closest !== "function") continue;
      if (r.type !== "attributes" && target.closest(SKIP_SELECTOR)) continue;
      if (r.type === "characterData") {
        if (target.closest(POPUP_SELECTOR) || target.closest(CHROME_SELECTOR)) {
          processTextNode(r.target, lang, "chrome");
          continue;
        }
        if (!target.closest(PROSE_SKIP_SELECTOR)) {
          processTextNode(r.target, lang, "main");
          continue;
        }
        continue;
      }
      if (
        r.type !== "attributes" &&
        !target.closest(CHROME_SELECTOR) &&
        target.closest(PROSE_SKIP_SELECTOR)
      ) {
        continue;
      }
      if (r.type === "childList" && r.addedNodes?.length) {
        for (const added of r.addedNodes) {
          if (added && (added.nodeType === 1 || added.nodeType === 3)) {
            dirtyRoots.add(added);
          }
        }
      } else {
        dirtyRoots.add(target);
      }
      needSchedule = true;
    }
    if (needSchedule) schedule(false);
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "placeholder",
      "data-placeholder",
      "aria-expanded",
      "data-state",
      "hidden",
      "data-open",
    ],
  });

  const langObserver =
    document.documentElement && typeof MutationObserver === "function"
      ? new MutationObserver(() => {
          if (!stopped) apply();
        })
      : null;
  langObserver?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });

  const unsubscribe = i18n.subscribe(() => {
    const lang = i18n.language;
    scanThinkingTranslations();
    if (getLocalizationMode(lang) === "off") restoreAll();
    else apply();
  });

  globalThis.__AGPANativeI18n = {
    version: VERSION,
    setCatalogs(next) {
      catalogs = next;
      apply();
    },
    setAutoTranslateThinking,
    onTranslateResult,
    scanThinkingTranslations,
    getRateLimitState() {
      const remainingMs = Math.max(0, rateLimitUntil - Date.now());
      return {
        active: remainingMs > 0,
        until: rateLimitUntil,
        remainingMs,
        strikeCount: rateLimitStrikeCount,
        queuedCount: translationQueue.length,
        activeCount: activeTranslationCount,
      };
    },
    apply,
    destroy() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (typeof document.removeEventListener === "function") {
        document.removeEventListener("click", onThinkingTriggerClick, true);
      }
      observer.disconnect();
      langObserver?.disconnect();
      unsubscribe();
      clearThinkingTranslations();
      restoreAll();
      delete globalThis.__AGPANativeI18n;
    },
  };
  apply();
})();
