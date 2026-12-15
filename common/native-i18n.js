/* Safe, reversible zh/zh-TW localization for native Antigravity UI chrome. */
(() => {
  "use strict";
  const VERSION = "1.2.17";
  let catalogs = globalThis.__AGPA_NATIVE_TRANSLATIONS__;
  delete globalThis.__AGPA_NATIVE_TRANSLATIONS__;
  if (globalThis.__AGPANativeI18n?.version === VERSION) {
    globalThis.__AGPANativeI18n.setCatalogs(catalogs);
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
    "[data-agpa-library-view]",
    "[data-agpa-effort-ui]",
    "[data-agpa-context-ui]",
    "[data-agpa-usage-ui]",
    "[data-agpa-model-ui]",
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
    ".prose,[class*=markdown],[class*=Markdown],[data-testid*=user-input],[data-testid*=message-content]";

  const MAIN_EXACT_ALLOWED = new Set([
    "Ask anything, @ to mention, / for actions",
    "Ask anything, @ to mention",
    "Message subagent, @ to mention, / for actions",
    "Message subagent, @ to mention",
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
          ? `至${month}月${day}日的節日細節裝飾`
          : `至${month}月${day}日的节日细节装饰`;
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
      return `${isTw ? "外掛" : "插件"}：${pluginPill[1]}`;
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

  function apply() {
    if (stopped) return;
    const lang = i18n.language;
    if (lang !== "zh" && lang !== "zh-TW") {
      restoreAll();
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

  function schedule() {
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      apply();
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

  const observer = new MutationObserver((records) => {
    if (stopped) return;
    const lang = i18n.language;
    if (lang !== "zh" && lang !== "zh-TW") return;
    let needSchedule = false;
    for (const r of records) {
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
      needSchedule = true;
    }
    if (needSchedule) schedule();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["placeholder", "data-placeholder"],
  });

  const unsubscribe = i18n.subscribe(() => {
    const lang = i18n.language;
    if (lang !== "zh" && lang !== "zh-TW") restoreAll();
    else apply();
  });

  globalThis.__AGPANativeI18n = {
    version: VERSION,
    setCatalogs(next) {
      catalogs = next;
      apply();
    },
    apply,
    destroy() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      observer.disconnect();
      unsubscribe();
      restoreAll();
      delete globalThis.__AGPANativeI18n;
    },
  };
  apply();
})();
