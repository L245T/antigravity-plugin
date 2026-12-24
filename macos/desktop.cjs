"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);
const { validate, LANGUAGES } = require("../common/app-preferences.cjs");

const AUTOSTART_LABEL = "com.antigravity-plugin.autostart";

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderAutostartPlist({ runtime, launcher }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xmlEscape(AUTOSTART_LABEL)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(runtime)}</string>
    <string>${xmlEscape(launcher)}</string>
    <string>--launch</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>ELECTRON_RUN_AS_NODE</key>
    <string>1</string>
  </dict>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <false/>
</dict>
</plist>
`;
}

function createController({
  paths = require("../common/platform-paths.cjs").getPaths(),
  home = os.homedir(),
  base = __dirname,
  runtime = process.execPath,
  autostartHandler,
  runProgram = run,
  pidAlive = (pid) => process.kill(pid, 0),
} = {}) {
  const session = require("../common/session-state.cjs").createSessionStore(
    path.join(paths.configDir, "session.json"),
  );
  const preferences = path.join(paths.configDir, "app.json");
  const requestFile = path.join(paths.configDir, "macos-icon-request.json");
  const statusFile = path.join(paths.configDir, "macos-native-status.json");
  const plistFile = path.join(
    home,
    "Library",
    "LaunchAgents",
    `${AUTOSTART_LABEL}.plist`,
  );
  let state = {
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
    autostart: false,
    language: "system",
    syncPlanningLanguage: true,
    syncTitleLanguage: false,
    geminiPrewarm: true,
    geminiSidebarLimit: -1,
    geminiRestyle: true,
    nativeWorkarounds: true,
    nativeFunctionalWorkarounds: true,
    batteryPowerSave: true,
    contextIndicatorOverride: true,
    toggleShortcut: "Ctrl+Alt+G",
  };
  let currentView = "antigravity",
    lastView = "antigravity",
    effectiveIcon = null,
    nativeAvailable = false,
    trayAvailable = false,
    paused = false;

  async function atomic(file, value, mode = 0o600) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = file + "." + process.pid + ".tmp";
    try {
      await fs.writeFile(
        temp,
        typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
        { mode },
      );
      await fs.rename(temp, file);
    } catch (error) {
      await fs.rm(temp, { force: true }).catch(() => {});
      throw error;
    }
  }
  async function json(file, max = 8192) {
    const stat = await fs.stat(file);
    if (stat.size > max) throw Error("Invalid local state.");
    return JSON.parse(await fs.readFile(file, "utf8"));
  }
  function desired() {
    return state.taskbarIcon === "dynamic" ? currentView : state.taskbarIcon;
  }
  function getState() {
    return {
      ...state,
      platform: "darwin",
      lastView,
      currentView,
      startupTarget:
        state.startupView === "last" ? lastView : state.startupView,
      effectiveIcon: effectiveIcon || desired(),
      desktopIconAvailable: nativeAvailable,
      trayAvailable,
    };
  }
  async function readNative() {
    try {
      const status = await json(statusFile);
      if (
        status.version !== 1 ||
        !Number.isSafeInteger(status.pid) ||
        status.pid < 1 ||
        !Number.isFinite(status.updatedAt) ||
        Math.abs(Date.now() - status.updatedAt) > 15000
      )
        throw Error("Invalid native state.");
      pidAlive(status.pid);
      nativeAvailable =
        status.active === true && status.inspectorClosed === true;
      trayAvailable = nativeAvailable && status.tray === true;
      return status;
    } catch {
      nativeAvailable = false;
      trayAvailable = false;
      return null;
    }
  }
  async function renderIcon() {
    const choice = paused ? "antigravity" : desired();
    if (effectiveIcon !== choice) {
      await atomic(requestFile, { version: 1, choice });
      effectiveIcon = choice;
    }
    await readNative();
    return getState();
  }
  async function autostart(action) {
    if (autostartHandler) return autostartHandler(action);
    if (action === "Read") {
      try {
        const stat = await fs.lstat(plistFile);
        return { enabled: stat.isFile() && !stat.isSymbolicLink() };
      } catch (error) {
        if (error.code === "ENOENT") return { enabled: false };
        throw error;
      }
    }
    if (action === "Enable") {
      const launcher = path.join(base, "launcher.cjs");
      let appRuntime = runtime;
      try {
        const inst = await json(path.join(paths.configDir, "installation.json"));
        if (inst.version === 1 && typeof inst.appExe === "string")
          appRuntime = inst.appExe;
      } catch {}
      await atomic(
        plistFile,
        renderAutostartPlist({ runtime: appRuntime, launcher }),
        0o644,
      );
      return { enabled: true };
    }
    if (action === "Disable") {
      await fs.rm(plistFile, { force: true });
      return { enabled: false };
    }
    throw Error("Invalid autostart action.");
  }
  async function save(patch) {
    const before = state,
      next = validate({ ...state, ...patch });
    if (patch.autostart !== undefined)
      await autostart(next.autostart ? "Enable" : "Disable");
    try {
      await atomic(preferences, next);
    } catch (error) {
      if (patch.autostart !== undefined)
        await autostart(before.autostart ? "Enable" : "Disable").catch(() => {});
      throw error;
    }
    state = next;
    return renderIcon();
  }
  async function initialize({ suspended = false } = {}) {
    paused = suspended;
    try {
      state = validate(await json(preferences, 4096));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    lastView = await session.read();
    currentView =
      state.startupView === "last" ? lastView : state.startupView;
    state.autostart = !!(await autostart("Read")).enabled;
    return renderIcon();
  }
  async function apply(choice) {
    if (!["antigravity", "gemini", "dynamic"].includes(choice))
      throw Error("Invalid icon choice.");
    return save({ taskbarIcon: choice });
  }
  async function setStartupView(view) {
    if (!["antigravity", "gemini", "last"].includes(view))
      throw Error("Invalid startup view.");
    return save({ startupView: view });
  }
  async function setToggleShortcut(value) {
    return save({
      toggleShortcut: require("../common/shortcut-config.cjs").normalize(value),
    });
  }
  async function setAutostart(value) {
    if (typeof value !== "boolean") throw Error("Invalid autostart value.");
    return save({ autostart: value });
  }
  async function setLanguage(value) {
    if (!LANGUAGES.includes(value))
      throw Error("Unsupported language preference.");
    return save({ language: value });
  }
  async function setSyncPlanningLanguage(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid planning language sync preference.");
    return save({ syncPlanningLanguage: value });
  }
  async function setSyncTitleLanguage(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid title language sync preference.");
    return save({ syncTitleLanguage: value });
  }
  async function setAutoTranslateThinking(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid auto-translate thinking preference.");
    return save({ autoTranslateThinking: value });
  }
  async function setGeminiPrewarm(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid Gemini prewarm preference.");
    return save({ geminiPrewarm: value });
  }
  async function setGeminiSidebarLimit(value) {
    if (!Number.isInteger(value) || value < -1 || value > 100)
      throw Error("Invalid Gemini sidebar limit preference.");
    return save({ geminiSidebarLimit: value });
  }
  async function setGeminiRestyle(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid Gemini restyle preference.");
    return save({ geminiRestyle: value });
  }
  async function setNativeWorkarounds(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid native workarounds preference.");
    return save({ nativeWorkarounds: value });
  }
  async function setNativeFunctionalWorkarounds(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid native functional workarounds preference.");
    return save({ nativeFunctionalWorkarounds: value });
  }
  async function setBatteryPowerSave(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid battery power save preference.");
    return save({ batteryPowerSave: value });
  }
  async function setThemePackEnabled(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid theme pack preference.");
    return save({ themePackEnabled: value });
  }
  async function setDevMode(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid dev mode preference.");
    const patch = { devMode: value };
    if (value) patch.devModeUnlocked = true;
    else if (
      ["gemini_chan", "neko_chan", "shiba_chan", "ghost_chan"].includes(
        state.desktopPet?.pet,
      )
    ) {
      patch.desktopPet = { ...(state.desktopPet || {}), pet: "prism" };
    }
    return save(patch);
  }
  async function setDevModeUnlocked(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid dev mode unlock preference.");
    return save({ devModeUnlocked: value });
  }
  async function setContextIndicatorOverride(value) {
    if (typeof value !== "boolean")
      throw Error("Invalid context indicator override preference.");
    return save({ contextIndicatorOverride: value });
  }
  async function setDesktopPet(patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch))
      throw Error("Invalid desktop pet preference.");
    return save({
      desktopPet: { ...(state.desktopPet || {}), ...patch },
    });
  }
  async function setView(view) {
    if (!["antigravity", "gemini"].includes(view))
      throw Error("Unknown view.");
    lastView = await session.record(view);
    currentView = view;
    return renderIcon();
  }
  async function ensureTray() {
    await readNative();
    return getState();
  }
  async function pause() {
    paused = true;
    return renderIcon();
  }
  async function resume() {
    paused = false;
    return renderIcon();
  }
  let waitingProcess = null;
  let notifiedProcess = null;
  let lastDebugCheckAt = 0;
  async function findAppWithoutDebugging() {
    try {
      const { stdout } = await runProgram("/bin/ps", ["-axo", "pid=,args="], {
        timeout: 2000,
        maxBuffer: 1024 * 1024,
      });
      for (const rawLine of String(stdout || "").split(/\r?\n/)) {
        const match = /^\s*(\d+)\s+(.+)$/.exec(rawLine);
        if (!match) continue;
        const [, pid, cmdline] = match;
        if (!/Antigravity\.app\/Contents\/MacOS\/Antigravity(?:\s|$)/.test(cmdline))
          continue;
        if (/(?:^|\s)--(?:type|remote-debugging-port)(?:=|\s|$)/.test(cmdline))
          continue;
        if (/(?:daemon|launcher|plugin-update|bootstrap)\.cjs(?:\s|$)/.test(cmdline))
          continue;
        return pid;
      }
    } catch {}
    return null;
  }
  async function checkMissingDebugPort() {
    if (paused) return false;
    const now = Date.now();
    if (now - lastDebugCheckAt < 5000 && !waitingProcess) return false;
    lastDebugCheckAt = now;
    const pid = await findAppWithoutDebugging();
    if (!pid) {
      waitingProcess = null;
      return false;
    }
    if (notifiedProcess === pid) return false;
    if (waitingProcess?.pid !== pid) {
      waitingProcess = { pid, since: now };
      return false;
    }
    if (now - waitingProcess.since < 6000) return false;
    notifiedProcess = pid;
    const sysLocale =
      process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || "";
    const prefLang =
      state.language && state.language !== "system"
        ? state.language
        : sysLocale;
    const isZhTw = /^zh[-_](?:hant|tw|hk|mo)\b/i.test(prefLang);
    const isZh = !isZhTw && /^zh\b/i.test(prefLang);
    const title = isZhTw
      ? "Antigravity外掛程式等待重新開啟"
      : isZh
        ? "Antigravity插件等待重新打开"
        : "Antigravity plugin needs reopen";
    const body = isZhTw
      ? "偵測到Antigravity目前以原版模式執行（如剛完成官方跨版本更新）。請按Cmd+Q完全結束後，重新開啟Antigravity (Customized)。"
      : isZh
        ? "检测到Antigravity当前以原版模式运行（如刚完成官方跨版本更新）。请按Cmd+Q完全退出后，重新打开Antigravity (Customized)。"
        : "Antigravity is running without local debugging (for example, after an app update). Press Cmd+Q to quit completely, then reopen Antigravity (Customized).";
    const script = `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`;
    await runProgram("/usr/bin/osascript", ["-e", script], {
      timeout: 3000,
    }).catch(() => {});
    return true;
  }
  async function restoreIntegration() {
    await initialize();
    await apply("antigravity");
    await setAutostart(false);
    await atomic(requestFile, {
      version: 1,
      choice: "antigravity",
      restore: true,
    });
    return getState();
  }
  return {
    pause,
    resume,
    initialize,
    apply,
    setStartupView,
    setAutostart,
    setLanguage,
    setSyncPlanningLanguage,
    setSyncTitleLanguage,
    setAutoTranslateThinking,
    setGeminiPrewarm,
    setGeminiSidebarLimit,
    setGeminiRestyle,
    setNativeWorkarounds,
    setNativeFunctionalWorkarounds,
    setBatteryPowerSave,
    setThemePackEnabled,
    setDevMode,
    setDevModeUnlocked,
    setContextIndicatorOverride,
    setDesktopPet,
    setToggleShortcut,
    setView,
    ensureTray,
    checkMissingDebugPort,
    getState,
    validate,
    restoreIntegration,
  };
}
module.exports = {
  ...createController(),
  createController,
  AUTOSTART_LABEL,
  renderAutostartPlist,
};
