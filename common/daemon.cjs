#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const BASE = __dirname;
const {
  createWindowPolling,
  HIDDEN_PROBE_MS,
} = require("./window-polling.cjs");
const { connect, nativePageTarget } = require("./cdp-connection.cjs");
const { createGeminiLinks, externalURL } = require("./gemini-links.cjs");
const diagnostic = require("./diagnostics.cjs").createDiagnostics();
const legacyBootstrap =
  path.resolve(BASE, "..") ===
  require("./platform-paths.cjs").getLegacyPaths().installDir;
if (legacyBootstrap) process.env.AGPA_LEGACY_RUNTIME = "1";
const { iconPath } = require("./icon-path.cjs");
const platformPaths = require("./platform-paths.cjs").getPaths();
const CONFIG_DIR = platformPaths.configDir;
const CONFIG_PATH = path.join(CONFIG_DIR, "projects.json");
const PORT_PATH = path.join(platformPaths.profileDir, "DevToolsActivePort");
const RENDERER = fs.readFileSync(path.join(BASE, "renderer.js"), "utf8");
const HEADER_PLACEMENT = fs.readFileSync(
  path.join(BASE, "header-placement.js"),
  "utf8",
);
const SWITCH = fs.readFileSync(path.join(BASE, "gemini-switch.js"), "utf8");
const shortcutRules = require("./shortcut-config.cjs");
const SHORTCUTS = fs.readFileSync(path.join(BASE, "shortcuts.js"), "utf8");
const SWITCH_CSS = fs.readFileSync(
  path.join(BASE, "gemini-switch.css"),
  "utf8",
);
const compatibility = require("./compatibility.cjs");
const INLINE = ["gemini-tools.js", "gemini-inline.js"]
  .map((file) => fs.readFileSync(path.join(BASE, file), "utf8"))
  .join("\n");
const GEMINI_ORIGIN = fs.readFileSync(
  path.join(BASE, "gemini-origin.js"),
  "utf8",
);
const GEMINI_SIDEBAR = fs.readFileSync(
  path.join(BASE, "gemini-sidebar.js"),
  "utf8",
);
const FLOW_IMAGE = fs.readFileSync(path.join(BASE, "flow-image.js"), "utf8");
const FLOW_DOM_CJS = fs.readFileSync(path.join(BASE, "flow-dom.cjs"), "utf8");
const standaloneFlow =
  require("./flow-window-cdp.cjs").createStandaloneFlowDriver({
    configDir: CONFIG_DIR,
    profileDir: platformPaths.profileDir,
    platform: platformPaths.platform,
  });
let flowImage = null;
const pendingFlowJobs = new Map();
let activeFlowJobs = 0;
let activeFlowMediaType = "image";
const activeFlowControllers = new Set();
function broadcastFlowProgress(state) {
  const serialized = JSON.stringify(state);
  const expr = `globalThis.__AGFlowImage?.setJobProgress?.(${serialized});`;
  for (const c of clients.values()) {
    if (c.origin) c.evaluate(expr).catch(() => {});
  }
}
async function probeFlowConversationRunningState() {
  const activeClients = [...clients.values()].filter((c) => c.origin);
  if (!activeClients.length)
    return { hasClients: false, runningIds: [], hasStopBtn: false };
  const expr = `(() => {
    try {
      const hasStopBtn = Boolean(
        document.querySelector(
          '[data-testid="input-cancel-button"],.agy-stop-button,button[aria-label*="Stop" i],button[aria-label*="Cancel" i],button[aria-label*="停止"],button[aria-label*="取消"],[data-testid*="stop-button"],[data-testid*="cancel-button"]'
        )
      );
      const findStore = () => {
        for (const el of [document.getElementById('root'), document.body, document.body?.firstElementChild]) {
          if (!el) continue;
          const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$') || x.startsWith('__reactContainer$'));
          if (!k) continue;
          let queue = [el[k]];
          const seen = new Set();
          for (let steps = 0; queue.length && steps < 350; steps++) {
            const f = queue.shift();
            if (!f || seen.has(f)) continue;
            seen.add(f);
            if (f.memoizedProps?.store && typeof f.memoizedProps.store.getState === 'function') return f.memoizedProps.store;
            if (f.child) queue.push(f.child);
            if (f.sibling) queue.push(f.sibling);
            if (f.return) queue.push(f.return);
          }
        }
        return null;
      };
      const isSummaryRunning = (s) => {
        if (!s || typeof s !== 'object' || s.killed) return false;
        if (s.notFullyIdle === true) return true;
        const st = s.status;
        if (st === 2 || st === 4) return true;
        const str = typeof st === 'string' ? st.toUpperCase() : '';
        return str === 'RUNNING' || str === 'BUSY' || str === 'IN_PROGRESS' || str.includes('RUNNING') || str.includes('BUSY') || str.includes('GENERATING');
      };
      const store = findStore();
      const summaries = store?.getState?.()?.trajectories?.summaries;
      const runningIds = [];
      if (summaries && typeof summaries === 'object') {
        for (const [cid, s] of Object.entries(summaries)) {
          if (isSummaryRunning(s)) runningIds.push(cid);
        }
      }
      return JSON.stringify({ hasStore: Boolean(summaries), runningIds, hasStopBtn });
    } catch {
      return '';
    }
  })()`;
  const runningSet = new Set();
  let hasStopBtn = false;
  let hasStore = false;
  await Promise.all(
    activeClients.map(async (c) => {
      try {
        const raw = await c.evaluate(expr);
        if (!raw || typeof raw !== "string") return;
        const parsed = JSON.parse(raw);
        if (parsed.hasStore) hasStore = true;
        if (parsed.hasStopBtn) hasStopBtn = true;
        if (Array.isArray(parsed.runningIds)) {
          for (const id of parsed.runningIds) {
            if (typeof id === "string" && id) runningSet.add(id);
          }
        }
      } catch {}
    }),
  );
  return {
    hasClients: true,
    hasStore,
    runningIds: [...runningSet],
    hasStopBtn,
  };
}
async function cancelActiveFlowJob(reason = "cancelled") {
  for (const ctrl of [...activeFlowControllers]) {
    try {
      ctrl.abort(reason);
    } catch {}
  }
  activeFlowControllers.clear();
  activeFlowJobs = 0;
  broadcastFlowProgress({ active: false });
  for (const [jobId, entry] of [...pendingFlowJobs.entries()]) {
    pendingFlowJobs.delete(jobId);
    clearTimeout(entry.timer);
    entry.resolve({
      ok: false,
      code: "cancelled",
      reason: String(reason || "cancelled"),
      message: "Google Flow generation was cancelled.",
    });
  }
  if (await standaloneFlow.isSupported().catch(() => false)) {
    await standaloneFlow.cancel(reason).catch(() => {});
  }
  for (const c of clients.values()) {
    if (c.origin) {
      c.evaluate("globalThis.__AGFlowImage?.cancel?.();").catch(() => {});
    }
  }
}
const { classifyGuestURL } = require("./gemini-origin.cjs");
const UPDATE_SETTINGS = fs.readFileSync(
  path.join(BASE, "plugin-update-settings.js"),
  "utf8",
);
let pluginUpdate;
const APP_SETTINGS = fs.readFileSync(
  path.join(BASE, "app-settings.js"),
  "utf8",
);
const MODEL_UI = fs.readFileSync(path.join(BASE, "model-ui.js"), "utf8");
const MODEL_CONTROLS = fs.readFileSync(
  path.join(BASE, "model-controls.js"),
  "utf8",
);
const modelControlRules = require("./model-controls.cjs");
const { createSwarmBridge } = require("./swarm.cjs");
const petRelease = require("./pet-release.cjs");
const appRestart = require("./app-restart.cjs");
const hostRestartBaseline = appRestart.loadOrInitHostBaseline({
  configDir: CONFIG_DIR,
  rootDir: path.resolve(BASE, ".."),
  platform: platformPaths.platform,
});
const {
  LANGUAGES: APP_LANGUAGES,
  PET_STYLES: APP_PET_STYLES,
  isDevPetStyle,
} = require("./app-preferences.cjs");
const themePack = require("./theme-pack.cjs");
const petBridgeModule = require("./pet-bridge.cjs");
const CONTEXT_BUDGET = fs.readFileSync(
  path.join(BASE, "context-budget.js"),
  "utf8",
);
const transcriptReader = require("./transcript-reader.cjs");
const cacheMaintenance = require("./cache-maintenance.cjs");
const browserEngineInstall = require("./browser-engine-install.cjs");
const CONTEXT_BUDGET_CJS = fs.readFileSync(
  path.join(BASE, "context-budget.cjs"),
  "utf8",
);
const TEAMWORK_BADGE = fs.readFileSync(
  path.join(BASE, "teamwork-badge.js"),
  "utf8",
);
const TEAMWORK_BADGE_CJS = fs.readFileSync(
  path.join(BASE, "teamwork-badge.cjs"),
  "utf8",
);
const LIBRARY_UI = fs.readFileSync(path.join(BASE, "library-ui.js"), "utf8");
const WORKSPACE_UI = fs.readFileSync(
  path.join(BASE, "workspace-ui.js"),
  "utf8",
);
const RIGHT_PANEL_UI = fs.readFileSync(
  path.join(BASE, "right-panel-ui.js"),
  "utf8",
);
const GOOGLE_GLOW = fs.readFileSync(path.join(BASE, "google-glow.js"), "utf8");
const loadViewerBundle =
  require("./viewer-bundle.cjs").createViewerBundleLoader(
    path.join(BASE, "..", "assets", "viewers", "viewers.js"),
  );
const libraryRules = require("./library.cjs");
const library = libraryRules.createLibrary();
const workspacePreferences = require("./workspace-preferences.cjs").createStore(
  path.join(CONFIG_DIR, "workspace.json"),
);
const geminiSidebarCache = require("./gemini-sidebar-cache.cjs").createStore(
  path.join(CONFIG_DIR, "gemini-sidebar-cache.json"),
);
const modelRules = require("./model-preferences.cjs");
const modelPreferences = modelRules.createStore(
  path.join(CONFIG_DIR, "models.json"),
);
const LAB_ICONS = Object.fromEntries(
  [
    "anthropic.png",
    "google.png",
    "openai.png",
    "orchestrator.svg",
    "teamwork.svg",
  ].map((file) => {
    const key = path.basename(file, path.extname(file));
    const type = file.endsWith(".svg") ? "svg+xml" : "png";
    const data = fs.readFileSync(path.join(BASE, "..", "assets", "labs", file));
    return [key, `data:image/${type};base64,${data.toString("base64")}`];
  }),
);
const COMPANION_UI = fs.readFileSync(
  path.join(BASE, "companion-ui.js"),
  "utf8",
);
const { createBrowserPicker } = require("./browser-picker.cjs");
const {
  primaryLayout,
  createHoverIntent,
  startSidebarMotion,
} = require("./sidebar-layout.cjs");
const BROWSER_ICONS = Object.fromEntries(
  require("./browser-setup.cjs").BROWSERS.map(({ id }) => [
    id,
    "data:image/png;base64," +
      fs
        .readFileSync(path.join(BASE, "..", "assets", "browsers", id + ".png"))
        .toString("base64"),
  ]),
);
let companion;
let companionBroadcast;
const COMPUTER_USE_SETTINGS = fs.readFileSync(
  path.join(BASE, "computer-use-settings.js"),
  "utf8",
);
const ENV_SETUP_UI = fs.readFileSync(
  path.join(BASE, "env-setup-ui.js"),
  "utf8",
);
const { createEnvSetupManager } = require("./env-setup.cjs");
const NATIVE_MCP = fs.readFileSync(path.join(BASE, "native-mcp.js"), "utf8");
const SETTINGS_NAVIGATION = fs.readFileSync(
  path.join(BASE, "settings-navigation.js"),
  "utf8",
);
const PROJECT_PRESENTATION = fs.readFileSync(
  path.join(BASE, "project-presentation.js"),
  "utf8",
);
const USAGE_DASHBOARD = fs.readFileSync(
  path.join(BASE, "usage-dashboard.js"),
  "utf8",
);
const computerUse = require("./computer-use.cjs").createManager();
const planningLanguageRule = require("./planning-language-rule.cjs");
const providerStatus = require("./provider-status.cjs").createMonitor();
function broadcastPowerState(nextPower) {
  const serialized = JSON.stringify(nextPower);
  const expr = `globalThis.__AGPA_POWER_STATE__=${serialized};globalThis.__AGNativeWorkarounds?.setPowerState?.(${serialized});globalThis.__AGModelControls?.setPowerState?.(${serialized});globalThis.__AGGoogleGlow?.setPowerState?.(${serialized});`;
  for (const c of clients.values()) {
    c.evaluate(expr).catch(() => {});
  }
  if (typeof desktopPet !== "undefined") {
    desktopPet?.nudgePoll?.();
  }
}
const powerMonitor = require("./power-state.cjs").createMonitor({
  onChange: broadcastPowerState,
});
function normalizeLocale(value) {
  const raw = String(value || "")
    .trim()
    .replace(/_/g, "-")
    .toLowerCase();
  if (/^zh-(?:hant|tw|hk|mo)(?:-|$)/.test(raw)) return "zh-TW";
  if (raw === "zh" || raw.startsWith("zh-")) return "zh";
  const base = raw.split("-")[0];
  if (["ja", "fr", "de", "es", "it"].includes(base)) return base;
  return "en";
}
function detectEnvSystemLocale() {
  const raw = (
    process.env.LC_ALL ||
    process.env.LC_MESSAGES ||
    process.env.LANG ||
    ""
  ).trim();
  if (!raw || /^(?:c|posix)(?:\.|$)/i.test(raw)) return null;
  return normalizeLocale(raw);
}
let lastResolvedLanguage = detectEnvSystemLocale();
function resolveEffectivePetLocale() {
  const pref = desktopIcon.getState().language;
  if (pref && pref !== "system") return normalizeLocale(pref);
  return lastResolvedLanguage || "en";
}
async function syncPlanningRule() {
  const s = desktopIcon.getState();
  const enabled = pluginControl.enabled && s.syncPlanningLanguage !== false;
  const syncTitle = pluginControl.enabled && s.syncTitleLanguage === true;
  const explicit = Boolean(s.language && s.language !== "system");
  if (!explicit && !lastResolvedLanguage && (enabled || syncTitle)) {
    // Wait for the renderer's resolved system language instead of clobbering GEMINI.md with en-US on launchd startup.
    return;
  }
  const lang = explicit
    ? normalizeLocale(s.language)
    : lastResolvedLanguage || "en";
  // Native titles are already English; title sync API rule applies to all non-English locales.
  const effectiveSyncTitle = Boolean(syncTitle && lang && lang !== "en");
  await planningLanguageRule
    .sync({
      enabled,
      syncTitle: effectiveSyncTitle,
      language: lang,
    })
    .catch(() => {});
}
async function syncThemePackState() {
  try {
    const s = desktopIcon.getState();
    const enabled = Boolean(
      pluginControl.enabled &&
      s.devMode === true &&
      s.themePackEnabled !== false,
    );
    return await themePack.syncThemePack({
      sourceDir: path.join(BASE, "..", "assets", "themes"),
      enabled,
    });
  } catch (error) {
    log("theme_pack.sync_failed", error);
    return null;
  }
}
async function themePackStatePatch() {
  try {
    const s = desktopIcon.getState();
    return {
      themePackStatus: await themePack.getThemePackStatus({
        enabled: Boolean(s.devMode === true && s.themePackEnabled !== false),
      }),
    };
  } catch {
    return {};
  }
}
const pluginControl = require("./plugin-control.cjs").createControl({
  file: path.join(CONFIG_DIR, "plugin.json"),
  disableAccess: async () => {
    const state = await computerUse.perform("disconnect", true);
    if (state.enabled) throw Error("Desktop access could not be disconnected.");
    await companion?.perform("disableBrowser", true);
  },
  pausePresentation: () => desktopIcon.pause(),
  resumePresentation: () => desktopIcon.resume(),
  onChange: async (enabled) => {
    library.setEnabled(
      enabled && workspacePreferences.current().libraryEnabled,
    );
    if (enabled) pluginUpdate?.start();
    else pluginUpdate?.close();
    await syncPlanningRule();
    await syncThemePackState();
    for (const c of clients.values()) {
      c.featureState = undefined;
      if (enabled) {
        c.initialized = false;
        c.lastHydratedKey = null;
        c.healthSignature = null;
      }
      await c.ensure({ waitIfBusy: true }).catch(() => {});
      if (enabled && c.origin) {
        await c.updateConfig().catch(() => {});
        await c.updateAppState().catch(() => {});
        await c
          .evaluate(
            `globalThis.__AGGeminiSwitch?.reapplyButton?.();globalThis.__AGAppSettings?.reapply?.();`,
          )
          .catch(() => {});
      }
    }
    if (enabled) {
      await desktopIcon.ensureTray().catch(() => {});
      if (clients.size > 0) {
        const firstClient = [...clients.values()].find((c) => c.origin);
        if (firstClient) {
          const view = await firstClient
            .evaluate(
              '(()=>{const s=globalThis.__AGGeminiSwitch?.status();return s?.visible&&!s?.docked?"gemini":"antigravity";})()',
            )
            .catch(() => null);
          if (view === "antigravity" || view === "gemini") {
            await desktopIcon.setView(view).catch(() => {});
          }
        }
        desktopPet?.setHostOnline?.(true);
      }
      await desktopPet?.syncFromPrefs?.().catch(() => {});
      desktopPet?.poke?.();
      if (companion) {
        try {
          const nextComp = await companionState();
          for (const c of clients.values()) {
            if (c.origin) {
              await c
                .evaluate(
                  `globalThis.__AGCompanion?.receive?.(${JSON.stringify(nextComp)})`,
                )
                .catch(() => {});
            }
          }
        } catch {}
      }
    } else {
      await desktopPet?.syncFromPrefs?.().catch(() => {});
    }
  },
});

const {
  connectionChecks,
  accessChanged,
  controlState,
} = require("./computer-use-checks.cjs");
const I18N = fs.readFileSync(path.join(BASE, "i18n.js"), "utf8");
const TRANSLATIONS = JSON.parse(
  fs.readFileSync(path.join(BASE, "locales.json"), "utf8"),
);
const NATIVE_I18N = fs.readFileSync(path.join(BASE, "native-i18n.js"), "utf8");
const NATIVE_TRANSLATIONS = JSON.parse(
  fs.readFileSync(path.join(BASE, "native-locales.json"), "utf8"),
);
const NATIVE_WORKAROUNDS = fs.readFileSync(
  path.join(BASE, "native-workarounds.js"),
  "utf8",
);
const WINDOW_CHROME = fs.readFileSync(
  path.join(BASE, "window-chrome.css"),
  "utf8",
);
const desktopIcon = require("./desktop-icon.cjs");
const translateService = require("./translate-service.cjs");
const SWITCH_ASSETS = JSON.parse(
  fs.readFileSync(path.join(BASE, "switch-assets.json"), "utf8"),
);
const BRAND_ICON =
  "data:image/svg+xml;base64," +
  Buffer.from(
    fs
      .readFileSync(
        path.join(BASE, "..", "assets", "logos", "antigravity.svg"),
        "utf8",
      )
      .replace('viewBox="0 0 136 136"', 'viewBox="20 24 96 88"')
      .replace('width="120" height="120"', 'width="24" height="24"'),
    "utf8",
  ).toString("base64");
function readIconDataUrl(name) {
  try {
    return (
      "data:image/png;base64," +
      fs.readFileSync(iconPath(name)).toString("base64")
    );
  } catch {
    return "";
  }
}
const APP_ICON_ASSETS = {
  antigravity:
    "data:image/png;base64," +
    fs.readFileSync(iconPath("antigravity.png")).toString("base64"),
  gemini: SWITCH_ASSETS.gemini,
  prism: readIconDataUrl("pet-prism.png"),
  ferro: readIconDataUrl("pet-ferro.png"),
  mobius: readIconDataUrl("pet-mobius.png"),
  petGemini: readIconDataUrl("pet-gemini.png"),
  gemini_chan: readIconDataUrl("pet-gemini_chan.png"),
  neko_chan: readIconDataUrl("pet-neko_chan.png"),
  shiba_chan: readIconDataUrl("pet-shiba_chan.png"),
  ghost_chan: readIconDataUrl("pet-ghost_chan.png"),
};
const versions = require("./versions.cjs");
const VERSION = versions.suite;
const SIDEBAR_LAYOUT_VERSION =
  versions.sidebarLayout +
  ":" +
  require("node:crypto")
    .createHash("sha256")
    .update(fs.readFileSync(path.join(BASE, "sidebar-layout.cjs")))
    .digest("hex")
    .slice(0, 16);
const {
  rendererProbe,
  regionFilterVersion,
  installRegionFilter,
} = require("./renderer-state.cjs");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ICONS = new Set(
  "folder terminal code monitor server chip cloud robot settings wrench briefcase book notebook graduation pencil pen music film atom palette stethoscope puzzle leaf shopping chart money dumbbell scales globe plane heart paw flask brain flower home camera phone shield rocket gamepad coffee bicycle lightbulb flag tree mail star".split(
    " ",
  ),
);
let config = { version: 1, projects: {} };
let stopping = false,
  writeChain = Promise.resolve(),
  lastState = "",
  configMtime = 0;
const clients = new Map();
let viewRevision = 0;
function log(event, error) {
  diagnostic(error ? "warn" : "info", event, error);
}
function validStyle(value) {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid appearance.");
  if (!["icon", "emoji"].includes(value.kind))
    throw Error("Invalid icon type.");
  if (!ICONS.has(value.icon)) throw Error("Unknown icon.");
  if (
    typeof value.emoji !== "string" ||
    !value.emoji.trim() ||
    Array.from(value.emoji).length > 16 ||
    /[\u0000-\u001f\u007f]/.test(value.emoji)
  )
    throw Error("Invalid emoji.");
  if (
    value.color !== null &&
    (typeof value.color !== "string" || !/^#[\da-f]{6}$/i.test(value.color))
  )
    throw Error("Invalid color.");
  return {
    kind: value.kind,
    icon: value.icon,
    emoji: value.emoji,
    color: value.color?.toLowerCase() || null,
  };
}
function validateConfig(data) {
  if (
    data?.version !== 1 ||
    !data.projects ||
    typeof data.projects !== "object" ||
    Array.isArray(data.projects)
  )
    throw Error("Unsupported appearance configuration.");
  const next = { version: 1, projects: {} };
  if (Object.keys(data.projects).length > 10000)
    throw Error("Too many project styles.");
  for (const [id, value] of Object.entries(data.projects)) {
    if (!UUID.test(id))
      throw Error("Invalid project identifier in configuration.");
    const style = validStyle(value);
    if (style) next.projects[id] = style;
  }
  return next;
}
async function readConfig() {
  try {
    const stat = await fsp.stat(CONFIG_PATH);
    if (stat.size > 2_000_000) throw Error("Configuration is too large.");
    const next = validateConfig(
      JSON.parse(await fsp.readFile(CONFIG_PATH, "utf8")),
    );
    configMtime = stat.mtimeMs;
    return next;
  } catch (error) {
    if (error.code === "ENOENT") return { version: 1, projects: {} };
    throw error;
  }
}
async function commit(projectId, style) {
  if (!UUID.test(projectId)) throw Error("Invalid project identifier.");
  const next = { version: 1, projects: { ...config.projects } };
  if (style === null) delete next.projects[projectId];
  else next.projects[projectId] = validStyle(style);
  await fsp.mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  const tmp = path.join(CONFIG_DIR, `.projects-${process.pid}.tmp`);
  try {
    const file = await fsp.open(tmp, "w", 0o600);
    try {
      await file.writeFile(JSON.stringify(next, null, 2) + "\n");
      await file.sync();
    } finally {
      await file.close();
    }
    await fsp.rename(tmp, CONFIG_PATH);
  } catch (error) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw error;
  }
  config = next;
  configMtime = (await fsp.stat(CONFIG_PATH)).mtimeMs;
  for (const client of clients.values()) client.updateConfig().catch(() => {});
  log("appearance.saved");
  return next;
}
// A single allowlist controls registration and dispatch. Only the update
// binding stays available to turn a disabled plugin back on.
const bindings = new Map([
  ["__agpaPersist", ["onBinding", "appearance"]],
  ["__agpaModelPreferences", ["onModels", "models"]],
  ["__agpaLibrary", ["onLibrary", "library"]],
  ["__agpaAppSettings", ["onAppSettings", "preferences"]],
  ["__agpaPluginUpdate", ["onPluginUpdate", "updates"]],
  ["__agpaComputerUse", ["onComputerUse", "computer_use"]],
  ["__agpaEnvSetup", ["onEnvSetup", "env_setup"]],
  ["__agpaCompanion", ["onCompanion", "companion"]],
  ["__agpaTranscriptRequest", ["onTranscriptRequest", "transcript"]],
  [
    "__agpaGeminiSidebarCache",
    ["onGeminiSidebarCache", "gemini_sidebar_cache"],
  ],
  ["__agpaFlowImageResult", ["onFlowImageResult", "flow_image"]],
  ["__agpaFlowAction", ["onFlowAction", "flow_action"]],
  ["__agpaTranslate", ["onTranslate", "translate"]],
]);

class Client {
  constructor(target, key, wake = () => {}) {
    this.wake = wake;
    this.hidden = false;
    this.nextProbe = 0;
    this.target = target;
    this.key = key;
    this.contexts = new Map();
    this.busy = false;
    this.initialized = false;
    this.connection = null;
    this.geminiLinks = null;
    this.catalogUpdated = false;
    this.nativeCatalogUpdated = false;
    this.healthSignature = null;
    this.patchStatus = { version: VERSION, state: "unchecked", checks: [] };
    this.lastHydratedKey = null;
    this.ensurePromise = null;
  }
  async open() {
    this.connection = await connect(this.target.webSocketDebuggerUrl, {
      connectTimeout: 2500,
      requestTimeout: 4000,
      onEvent: (m) => {
        if (m.method === "Runtime.executionContextCreated")
          this.contexts.set(m.params.context.id, m.params.context);
        if (m.method === "Runtime.executionContextDestroyed")
          this.contexts.delete(m.params.executionContextId);
        if (m.method === "Runtime.executionContextsCleared") {
          this.contexts.clear();
          this.origin = null;
          this.hidden = false;
          this.wake();
        }
        if (m.method === "Page.windowOpen" && this.hidden) this.wake();
        if (m.method === "Runtime.bindingCalled")
          this.dispatchBinding(m.params);
      },
      onClose: () => {
        this.contexts.clear();
        this.geminiLinks?.destroy();
        this.geminiLinks = null;
        if (clients.get(this.key) === this) clients.delete(this.key);
        desktopPet?.removeWindow?.(this.key);
        if (!clients.size) {
          this.wake();
          desktopPet?.setHostOnline?.(false);
        }
      },
      onListenerError: (error) =>
        diagnostic("warn", "cdp.listener_failed", error),
    });
    await this.call("Page.enable");
    this.frameId = (await this.call("Page.getFrameTree")).frameTree.frame.id;
    await this.call("Runtime.enable");
    await this.ensure();
    if (this.origin && pluginControl.enabled) {
      await desktopIcon.ensureTray();
      await desktopIcon.setView(
        await this.evaluate(
          '(()=>{const s=globalThis.__AGGeminiSwitch?.status();return s?.visible&&!s?.docked?"gemini":"antigravity";})()',
        ),
      );
      // A tray-created window has no launcher startup notification. Refresh its
      // desktop identity even when the selected icon did not change.
      if (desktopIcon.windowOpened)
        await desktopIcon
          .windowOpened()
          .catch((e) => log("window.icon_failed", e));
      await this.updateAppState();
      desktopPet?.setHostOnline?.(true);
      desktopPet?.poke?.();
    }
  }
  call(method, params = {}) {
    if (!this.connection) return Promise.reject(Error("Disconnected."));
    return this.connection.call(method, params);
  }
  async evaluate(expression, contextId) {
    const r = await this.call("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      ...(contextId ? { contextId } : {}),
    });
    if (r.exceptionDetails)
      throw Error(r.result?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
  // Only routine checks may be deferred. Repairs and preference changes
  // must still reach a hidden window.
  async checkIfDue() {
    if (this.hidden && performance.now() < this.nextProbe) return;
    await this.ensure();
  }
  async ensure({ waitIfBusy = false } = {}) {
    if (this.busy) {
      if (!waitIfBusy) return;
      while (this.busy && this.ensurePromise) {
        await this.ensurePromise.catch(() => {});
      }
      if (this.busy) return;
    }
    this.busy = true;
    let resolveDone;
    this.ensurePromise = new Promise((r) => {
      resolveDone = r;
    });
    try {
      const data = await this.evaluate(rendererProbe);
      if (!data || !/^https?:\/\/127\.0\.0\.1:\d+$/.test(data.origin)) return;
      if (this.connection && !this.bindingsInstalled) {
        for (const name of bindings.keys())
          await this.call("Runtime.addBinding", { name });
        this.bindingsInstalled = true;
      }
      this.origin = data.origin;
      this.hidden = data.hidden === true;
      this.nextProbe = performance.now() + HIDDEN_PROBE_MS;
      const installed = data.versions || {};
      if (!this.handoffCleaned) {
        this.handoffCleaned = true;
        await this.evaluate(
          `(()=>{const h=globalThis.__AGPA_RELOAD_HANDOFF__;const entries=Array.isArray(h)?h:(h?.entries||[]);if(h?.timer)clearTimeout(h.timer);for(const entry of entries){if(entry?.api&&entry.api.destroy===entry.wrapper)entry.api.destroy=entry.original;}delete globalThis.__AGPA_RELOAD_HANDOFF__;})()`,
        ).catch(() => {});
      }
      if (data.regionFilter !== regionFilterVersion)
        await this.evaluate(installRegionFilter);
      if (installed.i18n !== versions.i18n) {
        await this.evaluate(
          `globalThis.__AGPA_LANGUAGE__=${JSON.stringify(desktopIcon.getState().language || "system")};globalThis.__AGPA_TRANSLATIONS__=${JSON.stringify(TRANSLATIONS)};\n${I18N}`,
        );
        this.catalogUpdated = true;
      } else if (!this.catalogUpdated) {
        await this.evaluate(
          `globalThis.__AGPAI18n.setCatalogs(${JSON.stringify(TRANSLATIONS)});globalThis.__AGPAI18n.setPreference?.(${JSON.stringify(desktopIcon.getState().language || "system")});`,
        );
        this.catalogUpdated = true;
      }
      if (!this.languageSynced) {
        const resolvedLang =
          data.language ||
          (await this.evaluate("globalThis.__AGPAI18n?.language"));
        if (typeof resolvedLang === "string" && resolvedLang) {
          this.languageSynced = true;
          lastResolvedLanguage = normalizeLocale(resolvedLang);
          desktopPet?.setLocale?.(resolveEffectivePetLocale());
          await syncPlanningRule();
        }
      }
      if (installed.nativeI18n !== versions.nativeI18n) {
        const autoTranslateThinking =
          desktopIcon.getState()?.autoTranslateThinking === true;
        await this.evaluate(
          `globalThis.__AGPA_NATIVE_TRANSLATIONS__=${JSON.stringify(NATIVE_TRANSLATIONS)};globalThis.__AGPA_AUTO_TRANSLATE_THINKING__=${JSON.stringify(autoTranslateThinking)};\n${NATIVE_I18N}`,
        );
        this.nativeCatalogUpdated = true;
      } else if (!this.nativeCatalogUpdated) {
        const autoTranslateThinking =
          desktopIcon.getState()?.autoTranslateThinking === true;
        await this.evaluate(
          `globalThis.__AGPANativeI18n.setCatalogs(${JSON.stringify(NATIVE_TRANSLATIONS)});globalThis.__AGPANativeI18n.setAutoTranslateThinking?.(${JSON.stringify(autoTranslateThinking)});`,
        );
        this.nativeCatalogUpdated = true;
      }
      if (installed.updates !== versions.updates)
        await this.evaluate(UPDATE_SETTINGS);
      if (pluginControl.busy) return;
      if (!pluginControl.enabled) {
        if (this.featureState !== false) {
          await this.pauseFeatures();
          this.featureState = false;
        }
        return;
      }
      if (this.featureState === false || this.featureState === undefined)
        await this.evaluate(
          `document.body.removeAttribute('data-agpa-plugin-disabled')`,
        );
      this.featureState = true;
      if (data.shortcutRules !== 1)
        await this.evaluate(
          `globalThis.__AGPACreateShortcutRules=${shortcutRules.createShortcutRules.toString()};globalThis.__AGPAShortcutRules=globalThis.__AGPACreateShortcutRules();`,
        );
      if (
        installed.shortcuts !== versions.shortcuts ||
        installed.inline !== versions.inline
      )
        await this.evaluate(
          `globalThis.__AGPA_TOGGLE_SHORTCUT__=${JSON.stringify(desktopIcon.getState().toggleShortcut)};`,
        );
      if (data.sidebarLayout !== SIDEBAR_LAYOUT_VERSION)
        await this.evaluate(
          `globalThis.__AGPASidebarLayoutVersion=${JSON.stringify(SIDEBAR_LAYOUT_VERSION)};globalThis.__AGPAPrimaryLayout=${primaryLayout.toString()};globalThis.__AGPAStartSidebarMotion=${startSidebarMotion.toString()};globalThis.__AGPACreateHoverIntent=${createHoverIntent.toString()};`,
        );
      let presentationReinjected = false;
      if (installed.projectPresentation !== versions.projectPresentation) {
        await this.evaluate(PROJECT_PRESENTATION);
        presentationReinjected = true;
      }
      if (installed.appearance !== versions.appearance) {
        await this.evaluate(
          `globalThis.__AGPA_CONFIG__=${JSON.stringify(config)};\n${RENDERER}`,
        );
        this.initialized = true;
        log("appearance.applied");
      } else if (!this.initialized) {
        this.initialized = true;
        await this.updateConfig();
        if (presentationReinjected) {
          await this.evaluate("globalThis.__AGProjectAppearance?.reapply?.()");
        }
      } else if (presentationReinjected) {
        await this.evaluate("globalThis.__AGProjectAppearance?.reapply?.()");
      }
      // Keep a live pre-2.40 webview and its draft until the next app launch.
      if (
        installed.geminiSwitch !== versions.geminiSwitch &&
        !(
          typeof installed.geminiSwitch === "string" &&
          installed.geminiSwitch.startsWith("1.2.") &&
          data.guestId
        )
      ) {
        const appState = desktopIcon.getState();
        await this.evaluate(
          `globalThis.__AGPA_SWITCH_ASSETS__=${JSON.stringify(SWITCH_ASSETS)};globalThis.__AGPA_GEMINI_CSS__=${JSON.stringify(SWITCH_CSS)};globalThis.__AGPA_GEMINI_PREWARM__=${JSON.stringify(appState.geminiPrewarm !== false)};globalThis.__AGPA_GEMINI_DOCKED__=${JSON.stringify((appState.geminiSidebarLimit ?? -1) !== 0)};\n${SWITCH}`,
        );
        log("gemini.applied");
      }
      if (installed.headerPlacement !== versions.headerPlacement)
        await this.evaluate(HEADER_PLACEMENT);
      if (
        data.switchStylesVersion !== VERSION &&
        installed.geminiSwitch === versions.geminiSwitch
      )
        await this.evaluate(
          `(()=>{let style=document.getElementById('agpa-gemini-styles');if(style?.getAttribute('data-version')===${JSON.stringify(VERSION)})return;if(!style){style=document.createElement('style');style.id='agpa-gemini-styles';document.head.append(style);}style.textContent=${JSON.stringify(SWITCH_CSS)};style.setAttribute('data-version',${JSON.stringify(VERSION)});})()`,
        );
      if (installed.inline !== versions.inline) {
        const appState = desktopIcon.getState();
        await this.evaluate("globalThis.__AGGeminiInline?.destroy()");
        await this.evaluate(
          `globalThis.__AGPA_EXTERNAL_URL__=${externalURL.toString()};globalThis.__AGPA_INLINE_ICON__=${JSON.stringify(SWITCH_ASSETS.antigravity)};globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__=${JSON.stringify(appState.geminiSidebarLimit ?? -1)};globalThis.__AGPA_GEMINI_RESTYLE__=${JSON.stringify(appState.geminiRestyle !== false)};\n${INLINE}`,
        );
        log("gemini.inline_applied");
      }
      if (installed.geminiOrigin !== versions.geminiOrigin)
        await this.evaluate(
          `globalThis.__AGPAClassifyGuestURL=${classifyGuestURL.toString()};\n${GEMINI_ORIGIN}`,
        );
      if (installed.geminiSidebar !== versions.geminiSidebar) {
        const appState = desktopIcon.getState();
        await this.evaluate(
          `globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__=${JSON.stringify(appState.geminiSidebarLimit ?? -1)};globalThis.__AGPA_GEMINI_SIDEBAR_CACHE__=${JSON.stringify(geminiSidebarCache.current())};\n${GEMINI_SIDEBAR}`,
        );
      }
      if (!this.geminiLinks)
        this.geminiLinks = createGeminiLinks({
          nativeCall: (method, params) => this.call(method, params),
          endpoint: this.target.webSocketDebuggerUrl,
          openExternal: (url) =>
            this.evaluate(
              `globalThis.electronNative?.openExternal(${JSON.stringify(url)})`,
            ),
          report: (error) =>
            diagnostic("warn", "gemini.external_link_failed", error),
        });
      await this.geminiLinks.sync(data.guestId);
      if (installed.settings !== versions.settings) {
        const appStateInit = await enrichedAppState();
        await this.evaluate(
          `globalThis.__AGPA_APP_SETTINGS__=${JSON.stringify(appStateInit)};globalThis.__AGPA_PATCH_STATUS__=${JSON.stringify(this.patchStatus)};globalThis.__AGPA_APP_ICON_ASSETS__=${JSON.stringify(APP_ICON_ASSETS)};\n${APP_SETTINGS}`,
        );
        log("window.icon_applied");
      }
      if (installed.flowImage !== versions.flowImage) {
        await this.evaluate(
          `(()=>{const module={exports:{}};${FLOW_DOM_CJS};globalThis.__AGPA_FLOW_DOM__=module.exports;})();\n${FLOW_IMAGE}`,
        );
        if (activeFlowJobs > 0) {
          await this.evaluate(
            `globalThis.__AGFlowImage?.setJobProgress?.(${JSON.stringify({
              active: true,
              mediaType: activeFlowMediaType,
            })});`,
          ).catch(() => {});
        }
      }
      if (installed.shortcuts !== versions.shortcuts)
        await this.evaluate(SHORTCUTS);
      if (!data.nativeMcp) await this.evaluate(NATIVE_MCP);
      if (installed.nativeWorkarounds !== versions.nativeWorkarounds) {
        const appState = desktopIcon.getState();
        await this.evaluate(
          `globalThis.__AGPA_NATIVE_WORKAROUNDS__=${JSON.stringify(appState.nativeWorkarounds !== false)};globalThis.__AGPA_NATIVE_FUNCTIONAL_WORKAROUNDS__=${JSON.stringify(appState.nativeFunctionalWorkarounds !== false)};globalThis.__AGPA_BATTERY_POWER_SAVE__=${JSON.stringify(appState.batteryPowerSave !== false)};globalThis.__AGPA_POWER_STATE__=${JSON.stringify(powerMonitor.getState())};\n${NATIVE_WORKAROUNDS}`,
        );
      }
      if (installed.settingsNavigation !== versions.settingsNavigation)
        await this.evaluate(
          `globalThis.__AGPA_SETTINGS_PROJECT_STYLES__=${JSON.stringify(config)};globalThis.__AGPA_DEV_MODE__=${JSON.stringify(desktopIcon.getState().devMode === true)};\n${SETTINGS_NAVIGATION}`,
        );
      if (installed.computerUse !== versions.computerUse)
        await this.evaluate(
          `globalThis.__AGPAComputerUseChecks=${connectionChecks.toString()};globalThis.__AGPAComputerUseAccessChanged=${accessChanged.toString()};globalThis.__AGPAComputerUseControlState=${controlState.toString()};\n${COMPUTER_USE_SETTINGS}`,
        );
      if (installed.envSetup !== versions.envSetup)
        await this.evaluate(ENV_SETUP_UI);
      if (installed.models !== versions.models)
        await this.evaluate(
          `globalThis.__AGPAProviderFor=${modelRules.providerFor.toString()};globalThis.__AGPAPermissionFor=${modelRules.permissionFor.toString()};globalThis.__AGPAMigrateOrchestrator=${modelRules.migrateOrchestrator.toString()};globalThis.__AGPA_LAB_ICONS__=${JSON.stringify(LAB_ICONS)};globalThis.__AGPA_MODEL_PREFERENCES__=${JSON.stringify(modelPreferences.current())};\n${MODEL_UI}`,
        );
      if (installed.modelControls !== versions.modelControls)
        await this.evaluate(
          `globalThis.__AGPA_BATTERY_POWER_SAVE__=${JSON.stringify(desktopIcon.getState().batteryPowerSave !== false)};globalThis.__AGPA_POWER_STATE__=${JSON.stringify(powerMonitor.getState())};globalThis.__AGPA_TEAMWORK_ICON__=${JSON.stringify(LAB_ICONS.teamwork)};globalThis.__AGPA_SWARM_FACTORY__=${createSwarmBridge.toString()};globalThis.__AGPA_MODEL_CONTROLS__={selectionFor:${modelControlRules.selectionFor.toString()},optionsFor:${modelControlRules.optionsFor.toString()},layoutFor:${modelControlRules.layoutFor.toString()}};\n${MODEL_CONTROLS}`,
        );
      if (installed.contextBudget !== versions.contextBudget)
        await this.evaluate(
          `(()=>{const module={exports:{}};${CONTEXT_BUDGET_CJS};globalThis.__AGPA_CONTEXT_BUDGET__=module.exports;})();globalThis.__AGPA_CONTEXT_OVERRIDE__=${JSON.stringify(desktopIcon.getState().contextIndicatorOverride !== false)};\n${CONTEXT_BUDGET}`,
        );
      const activeKey = data.activeContextKey;
      if (!activeKey) this.lastHydratedKey = null;
      else if (activeKey !== this.lastHydratedKey) {
        const needsHydration = await this.evaluate(
          `globalThis.__AGContextBudget?.needsTranscript?.(${JSON.stringify(activeKey)})`,
        );
        if (needsHydration) {
          const stats = transcriptReader.readTranscriptStats(activeKey);
          if (stats) {
            await this.evaluate(
              `globalThis.__AGContextBudget?.hydrateFromTranscript(${JSON.stringify(activeKey)}, ${JSON.stringify(stats)})`,
            );
            this.lastHydratedKey = activeKey;
          }
        } else {
          this.lastHydratedKey = activeKey;
        }
      }
      if (installed.teamworkBadge !== versions.teamworkBadge)
        await this.evaluate(
          `(()=>{const module={exports:{}};${TEAMWORK_BADGE_CJS};globalThis.__AGPA_TEAMWORK_BADGE__=module.exports;})();\n${TEAMWORK_BADGE}`,
        );
      if (installed.companion !== versions.companion)
        await this.evaluate(
          `globalThis.__AGPABrowserPicker=${createBrowserPicker.toString()};globalThis.__AGPA_BROWSER_ICONS__=${JSON.stringify(BROWSER_ICONS)};\n${COMPANION_UI}`,
        );
      if (companion?.consumeMcpRefreshNeeded?.())
        await this.evaluate(
          `globalThis.__AGNativeMcp?.refresh("antigravity-plugin-browser").catch(()=>{})`,
        ).catch(() => {});
      if (installed.workspace !== versions.workspace)
        await this.evaluate(
          `globalThis.__AGPA_BRAND_ICON__=${JSON.stringify(BRAND_ICON)};globalThis.__AGPA_WORKSPACE__=${JSON.stringify(workspacePreferences.current())};\n${WORKSPACE_UI}`,
        );
      if (installed.rightPanel !== versions.rightPanel)
        await this.evaluate(
          `globalThis.__AGPA_RIGHT_PANEL_ENABLED__=${JSON.stringify(workspacePreferences.current().rightPanelGlass !== false)};\n${RIGHT_PANEL_UI}`,
        );
      if (installed.library !== versions.library)
        await this.evaluate(
          `globalThis.__AGPA_LIBRARY_ENABLED__=${JSON.stringify(workspacePreferences.current().libraryEnabled)};globalThis.__AGPA_FILTER_LIBRARY__=${libraryRules.filterItems.toString()};globalThis.__AGPA_LIBRARY_PICKER__=${createBrowserPicker.toString()};\n${LIBRARY_UI}`,
        );
      if (installed.usageDashboard !== versions.usageDashboard)
        await this.evaluate(USAGE_DASHBOARD);
      if (installed.googleGlow !== versions.googleGlow)
        await this.evaluate(
          `globalThis.__AGPA_BATTERY_POWER_SAVE__=${JSON.stringify(desktopIcon.getState().batteryPowerSave !== false)};globalThis.__AGPA_POWER_STATE__=${JSON.stringify(powerMonitor.getState())};\n${GOOGLE_GLOW}`,
        );
      if (data.chromeVersion !== VERSION)
        await this.evaluate(
          `(()=>{let style=document.getElementById('agpa-window-chrome-styles');if(style?.getAttribute('data-version')===${JSON.stringify(VERSION)})return;if(!style){style=document.createElement('style');style.id='agpa-window-chrome-styles';document.head.append(style);}style.textContent=${JSON.stringify(WINDOW_CHROME)};style.setAttribute('data-version',${JSON.stringify(VERSION)});})()`,
        );
      if (data.signature !== this.healthSignature) {
        this.healthSignature = data.signature;
        await this.checkCompatibility();
      }
    } finally {
      this.busy = false;
      this.ensurePromise = null;
      resolveDone?.();
    }
  }
  async pauseFeatures() {
    this.geminiLinks?.destroy();
    this.geminiLinks = null;
    this.lastHydratedKey = null;
    await this.evaluate(`(async()=>{
   globalThis.__AGPA_STARTUP_APPLIED__=true;
   document.body.setAttribute('data-agpa-plugin-disabled','');
   document.querySelector('[data-agpa-gemini][open]')?.close();
   globalThis.__AGPANativeI18n?.setAutoTranslateThinking?.(false);
   globalThis.__AGHeaderPlacement?.destroy();
   globalThis.__AGLibrary?.destroy();globalThis.__AGUsageDashboard?.destroy();globalThis.__AGRightPanel?.destroy();globalThis.__AGWorkspace?.destroy();globalThis.__AGGoogleGlow?.destroy();
   globalThis.__AGContextBudget?.destroy();globalThis.__AGTeamworkBadge?.destroy();globalThis.__AGFlowImage?.destroy();globalThis.__AGCompanion?.destroy();globalThis.__AGModelControls?.destroy();globalThis.__AGModelUI?.destroy();globalThis.__AGComputerUse?.destroy();globalThis.__AGEnvSetup?.destroy();
   globalThis.__AGSettingsNavigation?.destroy();globalThis.__AGNativeMcp?.destroy();globalThis.__AGNativeWorkarounds?.destroy();globalThis.__AGAppSettings?.destroy();globalThis.__AGShortcuts?.destroy();
   await globalThis.__AGGeminiInline?.destroy();
   globalThis.__AGGeminiSidebar?.destroy();
   globalThis.__AGProjectAppearance?.destroy();globalThis.__AGProjectPresentation?.destroy();
   document.getElementById('agpa-window-chrome-styles')?.remove();
   for(const attr of ['data-agpa-effort-bridge','data-agpa-effort-probe','data-agpa-settings-bridge'])document.documentElement?.removeAttribute?.(attr);
   for(const n of document.querySelectorAll('[data-agpa-native-settings-hidden]'))n.removeAttribute('data-agpa-native-settings-hidden');
   for(const n of document.querySelectorAll('[data-agpa-cu-active]'))n.removeAttribute('data-agpa-cu-active');
  })()`);
  }
  async updateConfig() {
    if (this.initialized)
      await this.evaluate(
        `globalThis.__AGProjectAppearance?.setConfig(${JSON.stringify(config)});globalThis.__AGSettingsNavigation?.setProjectStyles(${JSON.stringify(config)})`,
      );
  }
  async updateAppState() {
    const state = await enrichedAppState();
    const power = powerMonitor.getState();
    await this.evaluate(
      `globalThis.__AGAppSettings?.setState(${JSON.stringify(state)});` +
        `globalThis.__AGSettingsNavigation?.setDevMode?.(${JSON.stringify(state.devMode === true)});` +
        `globalThis.__AGShortcuts?.configure(${JSON.stringify(state.toggleShortcut)});` +
        `globalThis.__AGGeminiInline?.setShortcut(${JSON.stringify(state.toggleShortcut)});` +
        `globalThis.__AGGeminiInline?.setSidebarLimit?.(${JSON.stringify(state.geminiSidebarLimit ?? -1)});` +
        `globalThis.__AGGeminiInline?.setRestyle?.(${JSON.stringify(state.geminiRestyle !== false)});` +
        `globalThis.__AGGeminiSwitch?.setPrewarm?.(${JSON.stringify(state.geminiPrewarm !== false)});` +
        `globalThis.__AGGeminiSwitch?.setDocked?.(${JSON.stringify((state.geminiSidebarLimit ?? -1) !== 0)});` +
        `globalThis.__AGContextBudget?.setOverrideNative?.(${JSON.stringify(state.contextIndicatorOverride !== false)});` +
        `globalThis.__AGPA_POWER_STATE__=${JSON.stringify(power)};` +
        `globalThis.__AGNativeWorkarounds?.setEnabled?.(${JSON.stringify(state.nativeWorkarounds !== false)});` +
        `globalThis.__AGNativeWorkarounds?.setFunctionalEnabled?.(${JSON.stringify(state.nativeFunctionalWorkarounds !== false)});` +
        `globalThis.__AGNativeWorkarounds?.setPowerSaveEnabled?.(${JSON.stringify(state.batteryPowerSave !== false)});` +
        `globalThis.__AGNativeWorkarounds?.setPowerState?.(${JSON.stringify(power)});` +
        `globalThis.__AGModelControls?.setPowerSaveEnabled?.(${JSON.stringify(state.batteryPowerSave !== false)});` +
        `globalThis.__AGModelControls?.setPowerState?.(${JSON.stringify(power)});` +
        `globalThis.__AGGoogleGlow?.setPowerSaveEnabled?.(${JSON.stringify(state.batteryPowerSave !== false)});` +
        `globalThis.__AGGoogleGlow?.setPowerState?.(${JSON.stringify(power)});` +
        `globalThis.__AGPANativeI18n?.setAutoTranslateThinking?.(${JSON.stringify(state.autoTranslateThinking === true)});`,
    );
  }
  async checkCompatibility(extra = {}) {
    const data = await this.evaluate(
      `(${compatibility.probe.toString()})(${JSON.stringify(VERSION)},${JSON.stringify(versions)})`,
    );
    this.patchStatus = { ...compatibility.assess(data, VERSION), ...extra };
    await this.evaluate(
      `globalThis.__AGAppSettings?.setPatchStatus(${JSON.stringify(this.patchStatus)})`,
    );
    return data;
  }
  async repairIntegration() {
    const data = await this.checkCompatibility();
    const sessionUnsafe = await this.evaluate(
      '!!document.querySelector("[data-agpa-gemini] :is(webview,[data-agpa-gemini-view])")&&!globalThis.__AGGeminiSwitch',
    );
    const decision = compatibility.recoveryDecision(data, sessionUnsafe);
    if (!decision.allowed) {
      await this.checkCompatibility({
        repaired: false,
        reason: decision.reason,
      });
      return desktopIcon.getState();
    }
    await this.ensure();
    await this.evaluate(`(async()=>{
   globalThis.__AGProjectAppearance?.reapply();globalThis.__AGAppSettings?.reapply();globalThis.__AGShortcuts?.reapply();
   if(!document.getElementById('agpa-gemini-styles')){const style=document.createElement('style');style.id='agpa-gemini-styles';style.textContent=${JSON.stringify(SWITCH_CSS)};document.head.append(style);}
   await globalThis.__AGGeminiInline?.reapply();await new Promise(resolve=>setTimeout(resolve,40));
  })()`);
    await this.checkCompatibility();
    this.patchStatus.repaired = this.patchStatus.state === "compatible";
    await this.evaluate(
      `globalThis.__AGAppSettings?.setPatchStatus(${JSON.stringify(this.patchStatus)})`,
    );
    return desktopIcon.getState();
  }
  dispatchBinding(params) {
    const binding = bindings.get(params.name);
    const context = this.contexts.get(params.executionContextId);
    if (
      !binding ||
      !this.origin ||
      !this.frameId ||
      context?.auxData?.isDefault !== true ||
      context.auxData.frameId !== this.frameId ||
      context.origin !== this.origin
    )
      return;
    if (
      params.name !== "__agpaPluginUpdate" &&
      (!pluginControl.enabled || pluginControl.busy)
    )
      return;
    const [method, tag] = binding;
    return this[method](params).catch((error) => log(tag + ".rejected", error));
  }
  async onAppSettings(params) {
    let payload;
    try {
      if (params.payload.length > 1024) throw Error("Request too large.");
      payload = JSON.parse(params.payload);
      if (!UUID.test(payload.requestId))
        throw Error("Invalid preference request.");
      const actions = {
        setTaskbarIcon: ["antigravity", "gemini", "dynamic"],
        setStartupView: ["antigravity", "gemini", "last"],
        checkCompatibility: [true],
        repairIntegration: [true],
        setAutostart: [true, false],
        setLanguage: [...APP_LANGUAGES],
        setSyncPlanningLanguage: [true, false],
        setSyncTitleLanguage: [true, false],
        setAutoTranslateThinking: [true, false],
        setGeminiPrewarm: [true, false],
        setGeminiRestyle: [true, false],
        setNativeWorkarounds: [true, false],
        setNativeFunctionalWorkarounds: [true, false],
        setBatteryPowerSave: [true, false],
        setThemePackEnabled: [true, false],
        setDevMode: [true, false],
        setDevModeUnlocked: [true, false],
        setContextIndicatorOverride: [true, false],
        setFlowImageEnabled: [true, false],
        setFlowImageFeatureEnabled: [true, false],
        setFlowVideoFeatureEnabled: [true, false],
        setFlowAudioFeatureEnabled: [true, false],
        openFlowWindow: [true],
        setDesktopPetEnabled: [true, false],
        setDesktopPetStyle: [...APP_PET_STYLES],
        setDesktopPetPowerMode: ["auto", "ac", "battery"],
        installDesktopPet: [true],
        patDesktopPet: [true],
        refreshPower: [true],
        languageResolved: ["zh", "zh-TW", "en", "de", "es", "fr", "it", "ja"],
        viewChanged: ["antigravity", "gemini"],
        visibilityChanged: [true, false],
      };
      if (payload.action === "setToggleShortcut")
        payload.value = shortcutRules.normalize(payload.value);
      else if (payload.action === "setGeminiSidebarLimit") {
        if (
          !Number.isInteger(payload.value) ||
          payload.value < -1 ||
          payload.value > 100
        )
          throw Error("Invalid application preference.");
      } else if (!actions[payload.action]?.includes(payload.value))
        throw Error("Invalid application preference.");
      if (payload.action === "visibilityChanged") {
        if (this.hidden !== payload.value) {
          this.hidden = payload.value;
          this.nextProbe = performance.now() + HIDDEN_PROBE_MS;
          if (!this.hidden) this.wake();
        }
        return;
      }
      const revision = payload.action === "viewChanged" ? ++viewRevision : null;
      const job = writeChain.then(async () => {
        if (revision !== null && revision !== viewRevision)
          return desktopIcon.getState();
        if (payload.action === "checkCompatibility") {
          await this.checkCompatibility();
          return desktopIcon.getState();
        }
        if (payload.action === "repairIntegration")
          return this.repairIntegration();
        if (payload.action === "setToggleShortcut") {
          if (
            payload.value &&
            Object.values(modelPreferences.current().models).some(
              (model) => model.shortcut === payload.value,
            )
          )
            throw Error("That shortcut is already assigned to a model.");
          return desktopIcon.setToggleShortcut(payload.value);
        }
        if (payload.action === "setTaskbarIcon")
          return desktopIcon.apply(payload.value);
        if (payload.action === "setStartupView")
          return desktopIcon.setStartupView(payload.value);
        if (payload.action === "setAutostart")
          return desktopIcon.setAutostart(payload.value);
        if (payload.action === "setLanguage") {
          const next = await desktopIcon.setLanguage(payload.value);
          desktopPet?.setLocale?.(resolveEffectivePetLocale());
          await syncPlanningRule();
          return next;
        }
        if (payload.action === "setSyncPlanningLanguage") {
          const next = await desktopIcon.setSyncPlanningLanguage(payload.value);
          await syncPlanningRule();
          return next;
        }
        if (payload.action === "setSyncTitleLanguage") {
          const next = await desktopIcon.setSyncTitleLanguage(payload.value);
          await syncPlanningRule();
          return next;
        }
        if (payload.action === "setAutoTranslateThinking") {
          const next = await desktopIcon.setAutoTranslateThinking(
            payload.value,
          );
          for (const c of clients.values())
            await c
              .evaluate(
                `globalThis.__AGPANativeI18n?.setAutoTranslateThinking?.(${JSON.stringify(payload.value)})`,
              )
              .catch(() => {});
          return next;
        }
        if (payload.action === "setGeminiPrewarm") {
          const next = await desktopIcon.setGeminiPrewarm(payload.value);
          for (const c of clients.values())
            await c
              .evaluate(
                `globalThis.__AGGeminiSwitch?.setPrewarm?.(${JSON.stringify(payload.value)})`,
              )
              .catch(() => {});
          return next;
        }
        if (payload.action === "setGeminiSidebarLimit") {
          const next = await desktopIcon.setGeminiSidebarLimit(payload.value);
          const docked = payload.value !== 0;
          const expr = `globalThis.__AGGeminiSidebar?.setLimit?.(${JSON.stringify(payload.value)});globalThis.__AGGeminiInline?.setSidebarLimit?.(${JSON.stringify(payload.value)});globalThis.__AGGeminiSwitch?.setDocked?.(${JSON.stringify(docked)});`;
          for (const c of clients.values())
            await c.evaluate(expr).catch(() => {});
          return next;
        }
        if (payload.action === "setGeminiRestyle") {
          const next = await desktopIcon.setGeminiRestyle(payload.value);
          for (const c of clients.values())
            await c
              .evaluate(
                `globalThis.__AGGeminiInline?.setRestyle?.(${JSON.stringify(payload.value)})`,
              )
              .catch(() => {});
          return next;
        }
        if (payload.action === "setNativeWorkarounds") {
          const next = await desktopIcon.setNativeWorkarounds(payload.value);
          for (const c of clients.values())
            await c
              .evaluate(
                `globalThis.__AGNativeWorkarounds?.setEnabled?.(${JSON.stringify(payload.value)})`,
              )
              .catch(() => {});
          return next;
        }
        if (payload.action === "setNativeFunctionalWorkarounds") {
          const next = await desktopIcon.setNativeFunctionalWorkarounds(
            payload.value,
          );
          for (const c of clients.values())
            await c
              .evaluate(
                `globalThis.__AGNativeWorkarounds?.setFunctionalEnabled?.(${JSON.stringify(payload.value)})`,
              )
              .catch(() => {});
          return next;
        }
        if (payload.action === "setBatteryPowerSave") {
          const next = await desktopIcon.setBatteryPowerSave(payload.value);
          const serialized = JSON.stringify(payload.value);
          const expr = `globalThis.__AGPA_BATTERY_POWER_SAVE__=${serialized};globalThis.__AGNativeWorkarounds?.setPowerSaveEnabled?.(${serialized});globalThis.__AGModelControls?.setPowerSaveEnabled?.(${serialized});globalThis.__AGGoogleGlow?.setPowerSaveEnabled?.(${serialized});`;
          for (const c of clients.values())
            await c.evaluate(expr).catch(() => {});
          desktopPet?.nudgePoll?.();
          return next;
        }
        if (payload.action === "setThemePackEnabled") {
          await desktopIcon.setThemePackEnabled(payload.value);
          await syncThemePackState();
          return enrichedAppState();
        }
        if (payload.action === "setDevMode") {
          await desktopIcon.setDevMode(payload.value);
          await syncThemePackState();
          desktopPet.setDevMode(payload.value);
          return enrichedAppState();
        }
        if (payload.action === "setDevModeUnlocked") {
          await desktopIcon.setDevModeUnlocked(payload.value);
          return enrichedAppState();
        }
        if (payload.action === "setContextIndicatorOverride") {
          const next = await desktopIcon.setContextIndicatorOverride(
            payload.value,
          );
          const serialized = JSON.stringify(payload.value);
          const expr = `globalThis.__AGPA_CONTEXT_OVERRIDE__=${serialized};globalThis.__AGContextBudget?.setOverrideNative?.(${serialized});`;
          for (const c of clients.values())
            await c.evaluate(expr).catch(() => {});
          return next;
        }
        if (payload.action === "setFlowImageEnabled") {
          await flowImage?.setEnabled(payload.value);
          for (const c of clients.values())
            await c
              .evaluate(
                `globalThis.__AGNativeMcp?.refresh?.(${JSON.stringify(flowImage?.SERVER || "antigravity-plugin-google-flow")})`,
              )
              .catch(() => {});
          return enrichedAppState();
        }
        if (
          payload.action === "setFlowImageFeatureEnabled" ||
          payload.action === "setFlowVideoFeatureEnabled" ||
          payload.action === "setFlowAudioFeatureEnabled"
        ) {
          const feature =
            payload.action === "setFlowVideoFeatureEnabled"
              ? "video"
              : payload.action === "setFlowAudioFeatureEnabled"
                ? "audio"
                : "image";
          await flowImage?.setFeatureEnabled(feature, payload.value);
          for (const c of clients.values())
            await c
              .evaluate(
                `globalThis.__AGNativeMcp?.refresh?.(${JSON.stringify(flowImage?.SERVER || "antigravity-plugin-google-flow")})`,
              )
              .catch(() => {});
          return enrichedAppState();
        }
        if (payload.action === "openFlowWindow") {
          await flowImage?.openWindow();
          return enrichedAppState();
        }
        if (payload.action === "setDesktopPetEnabled") {
          await desktopIcon.setDesktopPet({ enabled: payload.value });
          await desktopPet.setEnabled(payload.value);
          return enrichedAppState();
        }
        if (payload.action === "setDesktopPetStyle") {
          if (
            desktopIcon.getState().devMode !== true &&
            isDevPetStyle(payload.value)
          ) {
            throw Error("Enable Dev Mode to use experimental pet styles.");
          }
          await desktopIcon.setDesktopPet({ pet: payload.value });
          desktopPet.setStyle(payload.value);
          return enrichedAppState();
        }
        if (payload.action === "setDesktopPetPowerMode") {
          await desktopIcon.setDesktopPet({ powerMode: payload.value });
          await desktopPet.setPowerMode(payload.value);
          return enrichedAppState();
        }
        if (payload.action === "installDesktopPet") {
          await desktopPet.reinstall();
          return enrichedAppState();
        }
        if (payload.action === "patDesktopPet") {
          desktopPet.pat();
          return enrichedAppState();
        }
        if (payload.action === "refreshPower") {
          await powerMonitor.refresh();
          return enrichedAppState();
        }
        if (payload.action === "languageResolved") {
          lastResolvedLanguage = normalizeLocale(payload.value);
          desktopPet?.setLocale?.(resolveEffectivePetLocale());
          await syncPlanningRule();
          return enrichedAppState();
        }
        desktopPet.syncView(payload.value === "gemini");
        return desktopIcon.setView(payload.value);
      });
      writeChain = job.catch(() => {});
      const resolved = await job;
      const next = {
        ...resolved,
        ...(resolved.flowImage ? {} : await flowStatePatch()),
        ...(resolved.desktopPetStatus ? {} : await desktopPetStatePatch()),
        ...(resolved.themePackStatus ? {} : await themePackStatePatch()),
      };
      for (const c of clients.values())
        await c.updateAppState().catch(() => {});
      await this.evaluate(
        `globalThis.__AGAppSettings?.onSaved(${JSON.stringify(payload.requestId)},true,null,${JSON.stringify(next)},${JSON.stringify(this.patchStatus)})`,
        params.executionContextId,
      );
      if (
        ![
          "viewChanged",
          "refreshPower",
          "languageResolved",
          "openFlowWindow",
        ].includes(payload.action)
      )
        log("preferences.saved");
    } catch (error) {
      if (UUID.test(payload?.requestId || ""))
        await this.evaluate(
          `globalThis.__AGAppSettings?.onSaved(${JSON.stringify(payload.requestId)},false,${JSON.stringify(error.message)})`,
          params.executionContextId,
        ).catch(() => {});
      else throw error;
    }
  }
  async onModels(params) {
    let payload;
    try {
      if (params.payload.length > 200000)
        throw Error("Invalid model preference.");
      payload = JSON.parse(params.payload);
      if (!UUID.test(payload.requestId)) throw Error("Invalid request.");
      const job = writeChain.then(() => {
        if (
          payload.field === "shortcut" &&
          payload.value &&
          payload.value === desktopIcon.getState().toggleShortcut
        )
          throw Error("That shortcut is already assigned to Gemini.");
        return modelPreferences.update(payload);
      });
      writeChain = job.catch(() => {});
      const next = await job;
      for (const c of clients.values())
        c.evaluate(
          `globalThis.__AGModelUI?.setPreferences(${JSON.stringify(next)})`,
        ).catch(() => {});
      await this.evaluate(
        `globalThis.__AGModelUI?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(next)})`,
        params.executionContextId,
      );
    } catch {
      if (UUID.test(payload?.requestId || ""))
        await this.evaluate(
          `globalThis.__AGModelUI?.onResult(${JSON.stringify(payload.requestId)},false)`,
          params.executionContextId,
        ).catch(() => {});
    }
  }
  async onLibrary(params) {
    touchMemoryActivity();
    let payload;
    try {
      if (params.payload.length > 32768) throw Error("unavailable");
      payload = JSON.parse(params.payload);
      if (
        !UUID.test(payload.requestId) ||
        ![
          "list",
          "refresh",
          "preview",
          "thumbnail",
          "favorite",
          "add",
          "remove",
          "sidebar",
          "libraryEnabled",
          "rightPanelGlass",
          "viewerBundle",
        ].includes(payload.action)
      )
        throw Error("unavailable");
      let result;
      if (
        ["sidebar", "libraryEnabled", "rightPanelGlass"].includes(
          payload.action,
        )
      ) {
        const job = writeChain.then(() =>
          payload.action === "sidebar"
            ? workspacePreferences.update(payload.value)
            : payload.action === "rightPanelGlass"
              ? workspacePreferences.updateRightPanel(payload.value)
              : workspacePreferences.updateLibrary(payload.value),
        );
        writeChain = job.catch(() => {});
        result = await job;
        library.setEnabled(result.libraryEnabled);
        for (const c of clients.values())
          await c
            .evaluate(
              `globalThis.__AGWorkspace?.setPreferences(${JSON.stringify(result)});globalThis.__AGLibrary?.setEnabled(${JSON.stringify(result.libraryEnabled)});globalThis.__AGRightPanel?.setEnabled(${JSON.stringify(result.rightPanelGlass !== false)})`,
            )
            .catch(() => {});
      } else if (!workspacePreferences.current().libraryEnabled)
        throw Error("unavailable");
      else if (payload.action === "list" || payload.action === "refresh") {
        if (payload.value !== true) throw Error("unavailable");
        result = await library.list(payload.action === "refresh");
      } else if (payload.action === "viewerBundle") {
        if (payload.value !== true) throw Error("unavailable");
        result = await loadViewerBundle();
      } else if (payload.action === "preview" || payload.action === "thumbnail")
        result = await library.preview(payload.value, {
          thumbnail: payload.action === "thumbnail",
        });
      else if (["favorite", "add", "remove"].includes(payload.action)) {
        const job = writeChain.then(() =>
          payload.action === "favorite"
            ? library.favorite(payload.value?.id, payload.value?.value)
            : payload.action === "remove"
              ? library.remove(payload.value)
              : library.add(payload.value),
        );
        writeChain = job.catch(() => {});
        result = await job;
      }
      await this.evaluate(
        `globalThis.${["sidebar", "libraryEnabled", "rightPanelGlass"].includes(payload.action) ? "__AGWorkspace" : "__AGLibrary"}?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(result)})`,
        params.executionContextId,
      );
    } catch (error) {
      if (UUID.test(payload?.requestId || ""))
        await this.evaluate(
          `globalThis.${["sidebar", "libraryEnabled", "rightPanelGlass"].includes(payload.action) ? "__AGWorkspace" : "__AGLibrary"}?.onResult(${JSON.stringify(payload.requestId)},false,{error:${JSON.stringify(["tooLarge", "unsupported"].includes(error.message) ? error.message : "unavailable")}})`,
          params.executionContextId,
        ).catch(() => {});
    }
  }
  async onFlowImageResult(params) {
    try {
      if (!params.payload || params.payload.length > 32 * 1024 * 1024) return;
      const data = JSON.parse(params.payload);
      if (!UUID.test(data?.jobId || "")) return;
      const entry = pendingFlowJobs.get(data.jobId);
      if (!entry) return;
      pendingFlowJobs.delete(data.jobId);
      clearTimeout(entry.timer);
      entry.resolve(data.result);
    } catch {}
  }
  async onFlowAction(params) {
    touchMemoryActivity();
    try {
      if (!params.payload || params.payload.length > 2048) return;
      const data = JSON.parse(params.payload);
      if (data?.action === "openWindow") {
        await invokeFlowRenderer("open", {
          focus: true,
          ...(activeFlowJobs > 0 ? { busy: true } : {}),
        });
      }
    } catch {}
  }
  async onTranslate(params) {
    touchMemoryActivity();
    let payload;
    const callbackTarget = (channel) =>
      channel === "updates"
        ? "globalThis.__AGPluginUpdates?.onTranslateResult"
        : "globalThis.__AGPANativeI18n?.onTranslateResult";
    try {
      if (!params.payload || params.payload.length > 32768)
        throw Error("Translation request too large.");
      payload = JSON.parse(params.payload);
      if (!UUID.test(payload.requestId || ""))
        throw Error("Invalid translation request.");
      const res = await translateService.translateText(
        payload.text,
        payload.targetLang,
      );
      await this.evaluate(
        `${callbackTarget(payload.channel)}?.(${JSON.stringify({
          requestId: payload.requestId,
          ok: true,
          text: res.text,
          targetLang: res.targetLang,
          cached: res.cached,
        })})`,
      ).catch(() => {});
    } catch (error) {
      if (payload?.requestId && UUID.test(payload.requestId)) {
        const failure = {
          requestId: payload.requestId,
          ok: false,
          error: error?.message || "Translation failed.",
        };
        if (error?.rateLimited) failure.rateLimited = true;
        if (Number.isFinite(error?.status)) failure.status = error.status;
        if (Number.isFinite(error?.retryAfterMs) && error.retryAfterMs > 0) {
          failure.retryAfterMs = error.retryAfterMs;
        }
        await this.evaluate(
          `${callbackTarget(payload.channel)}?.(${JSON.stringify(failure)})`,
        ).catch(() => {});
      }
    }
  }
  async onTranscriptRequest(params) {
    touchMemoryActivity();
    let payload;
    try {
      if (params.payload.length > 32768) return;
      payload = JSON.parse(params.payload);
    } catch {
      payload = params.payload;
    }
    if (
      payload &&
      typeof payload === "object" &&
      payload.action === "providerStatus"
    ) {
      const requestId =
        typeof payload.requestId === "string" ? payload.requestId : "";
      const data = await providerStatus
        .getStatus({ force: payload.force === true })
        .catch(() => ({ checkedAt: Date.now(), providers: [] }));
      await this.evaluate(
        `globalThis.__AGUsageDashboard?.onProviderStatusResult?.(${JSON.stringify(requestId)}, true, ${JSON.stringify(data)})`,
        params.executionContextId,
      ).catch(() => {});
      return;
    }
    if (
      payload &&
      typeof payload === "object" &&
      payload.action === "analytics"
    ) {
      const requestId =
        typeof payload.requestId === "string" ? payload.requestId : "";
      const rawMap =
        payload.projectMap && typeof payload.projectMap === "object"
          ? payload.projectMap
          : {};
      const projectMap = {};
      for (const [k, v] of Object.entries(rawMap)) {
        if (
          typeof k === "string" &&
          UUID.test(k) &&
          typeof v === "string" &&
          v.trim() &&
          v.length <= 120
        ) {
          projectMap[k] = v.trim();
        }
      }
      if (!inFlightUsageAnalytics) {
        inFlightUsageAnalytics = transcriptReader
          .readUsageAnalyticsAsync({ projectMap })
          .finally(() => {
            inFlightUsageAnalytics = null;
          });
      }
      const data = await inFlightUsageAnalytics;
      await this.evaluate(
        `globalThis.__AGUsageDashboard?.onAnalyticsResult?.(${JSON.stringify(requestId)}, true, ${JSON.stringify(data)})`,
        params.executionContextId,
      ).catch(() => {});
      return;
    }
    const convKey =
      typeof payload === "string"
        ? payload
        : payload?.convKey || payload?.conversationId || "";
    if (!convKey) return;
    const stats = transcriptReader.readTranscriptStats(convKey);
    if (!stats) return;
    await this.evaluate(
      `globalThis.__AGContextBudget?.hydrateFromTranscript(${JSON.stringify(convKey)}, ${JSON.stringify(stats)})`,
      params.executionContextId,
    ).catch(() => {});
  }
  async onGeminiSidebarCache(params) {
    if (typeof params.payload !== "string" || params.payload.length > 49152)
      throw Error("Cache update too large.");
    const patch = JSON.parse(params.payload);
    const job = writeChain.then(() => geminiSidebarCache.update(patch));
    writeChain = job.then(
      () => {},
      () => {},
    );
    await job;
  }
  async onCompanion(params) {
    if (!companion) return;
    let payload;
    try {
      if (params.payload.length > 2048) throw Error("Request too large.");
      payload = JSON.parse(params.payload);
      if (
        !UUID.test(payload.requestId) ||
        ![
          "status",
          "setupBrowser",
          "disableBrowser",
          "selectBrowser",
          "connectBrowser",
          "releaseBrowser",
          "setConnectionMode",
          "setPlaywrightToken",
          "openPlaywrightPage",
          "openPlaywrightStore",
          "testBrowser",
        ].includes(payload.action)
      )
        throw Error("Invalid companion request.");
      if (payload.action === "selectBrowser") {
        if (
          !require("./browser-setup.cjs").BROWSERS.some(
            (b) => b.id === payload.value,
          )
        )
          throw Error("Invalid browser.");
      } else if (payload.action === "setConnectionMode") {
        if (
          !require("./companion-core.cjs").CONNECTION_MODES.includes(
            payload.value,
          )
        )
          throw Error("Invalid browser connection mode.");
      } else if (payload.action === "setPlaywrightToken") {
        if (typeof payload.value !== "string" || payload.value.length > 512)
          throw Error("Invalid extension token.");
      } else if (payload.value !== true) throw Error("Invalid value.");
      const result = await companion.perform(payload.action, payload.value);
      await this.evaluate(
        `globalThis.__AGCompanion?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(result)})`,
        params.executionContextId,
      );
    } catch (error) {
      if (UUID.test(payload?.requestId || ""))
        await this.evaluate(
          `globalThis.__AGCompanion?.onResult(${JSON.stringify(payload.requestId)},false,{error:${JSON.stringify(require("./companion.cjs").publicError(error))}})`,
          params.executionContextId,
        ).catch(() => {});
    }
  }
  async onPluginUpdate(params) {
    if (!pluginUpdate) return;
    let payload;
    try {
      if (params.payload.length > 1024) throw Error("Invalid update request.");
      payload = JSON.parse(params.payload);
      if (
        !UUID.test(payload.requestId) ||
        ![
          "status",
          "check",
          "automatic",
          "install",
          "enabled",
          "reload",
          "restartApp",
          "devMode",
          "unlockDevMode",
        ].includes(payload.action) ||
        (["automatic", "enabled", "devMode"].includes(payload.action)
          ? typeof payload.value !== "boolean"
          : payload.value !== true)
      )
        throw Error("Invalid update request.");
      const devModeFields = () => {
        const s = desktopIcon.getState();
        const devMode = s.devMode === true;
        return {
          devMode,
          devModeUnlocked: devMode || s.devModeUnlocked === true,
        };
      };
      const restartFields = (base) => {
        const runtimeRoot = path.resolve(BASE, "..");
        let sourceDir = null;
        try {
          const bootstrapCore = require("./bootstrap-core.cjs");
          const platformKey =
            platformPaths.platform === "darwin"
              ? "macos"
              : platformPaths.platform === "win32"
                ? "windows"
                : "linux";
          sourceDir = bootstrapCore.resolveLocalSourceDir({
            configDir: CONFIG_DIR,
            runtimeDir: platformPaths.installDir,
            platformKey,
          });
        } catch {}
        const live = appRestart.evaluateHostRestartState({
          configDir: CONFIG_DIR,
          runtimeDir: runtimeRoot,
          sourceDir,
          platform: platformPaths.platform,
          fallbackBaseline: hostRestartBaseline,
        });
        const fromUpdate = Boolean(
          base?.result?.phase === "done" && base?.result?.requiresAppRestart,
        );
        const files = [
          ...new Set([
            ...live.changedFiles,
            ...(Array.isArray(base?.result?.restartFiles)
              ? base.result.restartFiles
              : []),
          ]),
        ];
        return {
          requiresAppRestart: live.required || fromUpdate,
          requiresFullRestart: Boolean(
            base?.requiresFullRestart ||
            (fromUpdate && base?.result?.requiresFullRestart),
          ),
          restartFiles: files,
        };
      };
      if (payload.action === "restartApp") {
        await syncLocalSourceIfPresent().catch(() => {});
        const base = await pluginUpdate.perform("status", true);
        const currentStatus = {
          ...base,
          pluginEnabled: pluginControl.enabled,
          ...devModeFields(),
          ...restartFields(base),
          restartingApp: true,
        };
        await this.evaluate(
          `globalThis.__AGPluginUpdates?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(currentStatus)})`,
          params.executionContextId,
        );
        try {
          appRestart.spawnAppRestart({
            platform: platformPaths.platform,
            configDir: CONFIG_DIR,
            runtimeDir: path.resolve(BASE, ".."),
            profileDir: platformPaths.profileDir,
            execPath: process.execPath,
            delayMs: 450,
          });
          log("service.app_restart_dispatched");
        } catch (e) {
          log("service.app_restart_failed", e);
        }
        return;
      }
      if (payload.action === "reload") {
        const base = await pluginUpdate.perform("status", true);
        const currentStatus = {
          ...base,
          pluginEnabled: pluginControl.enabled,
          ...devModeFields(),
          ...restartFields(base),
          reloaded: true,
        };
        await this.evaluate(
          `globalThis.__AGPluginUpdates?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(currentStatus)})`,
          params.executionContextId,
        );
        hotReloadPlugin().catch((e) => log("service.hot_reload_failed", e));
        return;
      }
      if (payload.action === "enabled") {
        const job = writeChain.then(() =>
          pluginControl.setEnabled(payload.value),
        );
        writeChain = job.catch(() => {});
        await job;
      } else if (payload.action === "unlockDevMode") {
        const job = writeChain.then(() => desktopIcon.setDevModeUnlocked(true));
        writeChain = job.catch(() => {});
        await job;
        for (const c of clients.values())
          await c.updateAppState().catch(() => {});
      } else if (payload.action === "devMode") {
        const job = writeChain.then(async () => {
          await desktopIcon.setDevMode(payload.value);
          await syncThemePackState();
          desktopPet.setDevMode(payload.value);
        });
        writeChain = job.catch(() => {});
        await job;
        for (const c of clients.values())
          await c.updateAppState().catch(() => {});
      }
      const statusOnly = ["enabled", "devMode", "unlockDevMode"].includes(
        payload.action,
      );
      const baseResult = await pluginUpdate.perform(
        statusOnly ? "status" : payload.action,
        statusOnly ? true : payload.value,
      );
      const result = {
        ...baseResult,
        pluginEnabled: pluginControl.enabled,
        ...devModeFields(),
        ...restartFields(baseResult),
      };
      await this.evaluate(
        `globalThis.__AGPluginUpdates?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(result)})`,
        params.executionContextId,
      );
    } catch {
      if (UUID.test(payload?.requestId || ""))
        await this.evaluate(
          `globalThis.__AGPluginUpdates?.onResult(${JSON.stringify(payload.requestId)},false)`,
          params.executionContextId,
        ).catch(() => {});
    }
  }
  async onEnvSetup(params) {
    let payload;
    try {
      if (params.payload.length > 4096) throw Error("Request too large.");
      payload = JSON.parse(params.payload);
      if (
        !UUID.test(payload.requestId) ||
        ![
          "status",
          "refresh",
          "install",
          "enable",
          "disable",
          "uninstall",
          "openPermission",
          "repairHelper",
        ].includes(payload.action)
      ) {
        throw Error("Invalid environment setup request.");
      }
      const result = await envSetup.perform(payload.action, payload.value);
      if (
        ["install", "enable", "disable", "uninstall"].includes(payload.action)
      ) {
        for (const c of clients.values()) {
          c.updateAppState().catch(() => {});
        }
        if (companion) {
          companion
            .perform("status", true)
            .then((st) => {
              for (const c of clients.values()) {
                c.evaluate(
                  `globalThis.__AGCompanion?.setState?.(${JSON.stringify(st)})`,
                ).catch(() => {});
              }
            })
            .catch(() => {});
        }
      }
      await this.evaluate(
        `globalThis.__AGEnvSetup?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(result)})`,
        params.executionContextId,
      );
    } catch (error) {
      if (UUID.test(payload?.requestId || "")) {
        await this.evaluate(
          `globalThis.__AGEnvSetup?.onResult(${JSON.stringify(payload.requestId)},false,{error:${JSON.stringify(error?.message || "Environment setup failed.")}})`,
          params.executionContextId,
        ).catch(() => {});
      }
    }
  }
  async onComputerUse(params) {
    let payload;
    try {
      if (params.payload.length > 90000) throw Error("Request too large.");
      payload = JSON.parse(params.payload);
      if (
        !UUID.test(payload.requestId) ||
        ![
          "status",
          "refresh",
          "setup",
          "install",
          "connect",
          "disconnect",
          "check",
          "capture",
          "verify",
          "updates",
          "uninstall",
          "setupHelper",
        ].includes(payload.action)
      )
        throw Error("Invalid request.");
      if (["connect", "setup"].includes(payload.action)) {
        const apps = Array.isArray(payload.value)
          ? payload.value
          : payload.value?.apps;
        if (
          !Array.isArray(payload.value) &&
          !["desktop", "apps"].includes(payload.value?.scope)
        )
          throw Error("Invalid scope.");
        if (
          !Array.isArray(apps) ||
          apps.length > 20 ||
          apps.some((v) => typeof v !== "string" || v.length > 4096)
        )
          throw Error("Invalid applications.");
      } else if (payload.value !== true) throw Error("Invalid request value.");
      const result =
        payload.action === "status"
          ? await computerUse.status()
          : await computerUse.perform(payload.action, payload.value);
      await this.evaluate(
        `globalThis.__AGComputerUse?.onResult(${JSON.stringify(payload.requestId)},true,${JSON.stringify(result)})`,
        params.executionContextId,
      );
    } catch {
      if (UUID.test(payload?.requestId || ""))
        await this.evaluate(
          `globalThis.__AGComputerUse?.onResult(${JSON.stringify(payload.requestId)},false)`,
          params.executionContextId,
        ).catch(() => {});
    }
  }
  async onBinding(params) {
    let payload;
    try {
      if (params.payload.length > 4096) throw Error("Request too large.");
      payload = JSON.parse(params.payload);
      if (!UUID.test(payload.requestId) || !UUID.test(payload.projectId))
        throw Error("Invalid save request.");
      const style = validStyle(payload.style);
      const job = writeChain.then(() => commit(payload.projectId, style));
      writeChain = job.catch(() => {});
      const next = await job;
      await this.evaluate(
        `globalThis.__AGProjectAppearance?.onPersisted(${JSON.stringify(payload.requestId)},true,null,${JSON.stringify(next)})`,
        params.executionContextId,
      );
    } catch (error) {
      if (UUID.test(payload?.requestId || ""))
        await this.evaluate(
          `globalThis.__AGProjectAppearance?.onPersisted(${JSON.stringify(payload.requestId)},false,${JSON.stringify(error.message)})`,
          params.executionContextId,
        ).catch(() => {});
      else throw error;
    }
  }
  async destroy() {
    this.geminiLinks?.destroy();
    this.geminiLinks = null;
    try {
      await Promise.race([
        this.evaluate(
          '(async()=>{const s=fn=>{try{fn();}catch{}};s(()=>document.getElementById("agpa-window-chrome-styles")?.remove());s(()=>globalThis.__AGLibrary?.destroy());s(()=>globalThis.__AGUsageDashboard?.destroy());s(()=>globalThis.__AGWorkspace?.destroy());s(()=>globalThis.__AGContextBudget?.destroy());s(()=>globalThis.__AGTeamworkBadge?.destroy());s(()=>globalThis.__AGFlowImage?.destroy());s(()=>globalThis.__AGModelControls?.destroy());s(()=>globalThis.__AGModelUI?.destroy());s(()=>globalThis.__AGCompanion?.destroy());s(()=>globalThis.__AGPluginUpdates?.destroy());s(()=>globalThis.__AGComputerUse?.destroy());s(()=>globalThis.__AGSettingsNavigation?.destroy());s(()=>globalThis.__AGNativeMcp?.destroy());s(()=>globalThis.__AGNativeWorkarounds?.destroy());s(()=>globalThis.__AGAppSettings?.destroy());s(()=>globalThis.__AGShortcuts?.destroy());try{await globalThis.__AGGeminiInline?.destroy();}catch{}s(()=>globalThis.__AGGeminiSidebar?.destroy());s(()=>globalThis.__AGHeaderPlacement?.destroy());s(()=>globalThis.__AGGeminiSwitch?.destroy());s(()=>{if(!globalThis.__AGGeminiSwitch)globalThis.__AGGeminiOrigin?.destroy();});s(()=>{if(!globalThis.__AGGeminiSwitch)document.getElementById("agpa-gemini-styles")?.remove();});s(()=>globalThis.__AGProjectAppearance?.destroy());s(()=>globalThis.__AGProjectPresentation?.destroy());s(()=>globalThis.__AGPANativeI18n?.destroy());s(()=>globalThis.__AGPAI18n?.destroy());s(()=>{for(const d of document.querySelectorAll("dialog[open][data-agpa-editor],dialog[open].agpa-pu-confirm,dialog[open].agpa-model-dialog,dialog[open][data-agpa-flow-dialog]"))d.close();for(const attr of ["data-agpa-effort-bridge","data-agpa-effort-probe","data-agpa-settings-bridge"])document.documentElement?.removeAttribute?.(attr);for(const n of document.querySelectorAll("[data-agpa-native-settings-hidden]"))n.removeAttribute("data-agpa-native-settings-hidden");for(const n of document.querySelectorAll("[data-agpa-cu-active]"))n.removeAttribute("data-agpa-cu-active");});})()',
        ),
        new Promise((resolve) => setTimeout(resolve, 2500).unref?.()),
      ]);
    } catch {}
    this.connection?.close();
  }
}
async function companionState() {
  return companion.snapshot();
}
async function discover() {
  const contents = await fsp.readFile(PORT_PATH, "utf8");
  const port = contents.split("\n")[0];
  if (!/^\d{2,5}$/.test(port) || Number(port) > 65535)
    throw Error("Invalid debugging port.");
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(2000),
  });
  if (!res.ok) throw Error("Antigravity debugging endpoint unavailable.");
  const data = await res.json();
  return data
    .filter((t) => nativePageTarget(t, port))
    .map((t) => ({ ...t, key: `${port}:${t.id}` }));
}
async function poll() {
  if (stopping) return;
  try {
    const stat = await fsp
      .stat(CONFIG_PATH)
      .catch((e) => (e.code === "ENOENT" ? null : Promise.reject(e)));
    if (stat && stat.mtimeMs !== configMtime) {
      config = await readConfig();
      for (const c of clients.values()) await c.updateConfig().catch(() => {});
    }
    if (
      pluginControl.enabled &&
      (platformPaths.platform === "win32" ||
        platformPaths.platform === "darwin")
    ) {
      const before = desktopIcon.getState();
      const after = await desktopIcon.ensureTray();
      if (
        before.desktopIconAvailable !== after.desktopIconAvailable ||
        before.trayAvailable !== after.trayAvailable
      )
        for (const c of clients.values())
          await c.updateAppState().catch(() => {});
    }
    const targets = await discover();
    const nowMs = Date.now();
    for (const target of targets) {
      let c = clients.get(target.key);
      if (!c) {
        const failInfo = targetFailBackoff.get(target.key);
        if (failInfo && nowMs < failInfo.nextRetryAt) continue;
        c = new Client(target, target.key, windowPolling.wake);
        clients.set(target.key, c);
        try {
          await c.open();
          targetFailBackoff.delete(target.key);
        } catch (e) {
          c.connection?.close();
          clients.delete(target.key);
          const fails = (failInfo?.count || 0) + 1;
          const delayMs = fails <= 1 ? 3000 : fails === 2 ? 10000 : 30000;
          targetFailBackoff.set(target.key, {
            count: fails,
            nextRetryAt: nowMs + delayMs,
          });
          diagnostic("warn", "client.open_failed", e);
        }
      } else {
        try {
          await c.checkIfDue();
        } catch (e) {
          diagnostic("warn", "client.check_failed", e);
        }
      }
    }
    const keys = new Set(targets.map((t) => t.key));
    for (const key of targetFailBackoff.keys()) {
      if (!keys.has(key)) targetFailBackoff.delete(key);
    }
    for (const [key, c] of clients)
      if (!keys.has(key)) {
        c.connection?.close();
        clients.delete(key);
        desktopPet?.removeWindow?.(key);
      }
    const state = targets.length ? "active" : "waiting";
    if (targets.length && clients.size) {
      desktopPet?.setHostOnline?.(true);
    } else if (!clients.size) {
      desktopPet?.setHostOnline?.(false);
    }
    if (state !== lastState) {
      lastState = state;
      log(state === "active" ? "service.active" : "service.waiting");
      if (state === "waiting") releaseIdleMemory(true);
    }
    if (
      state === "active" &&
      Date.now() - lastMemoryActivityAt >= IDLE_MEMORY_PRUNE_MS &&
      lastIdlePruneAt < lastMemoryActivityAt
    ) {
      releaseIdleMemory(false);
    }
    // A live endpoint without any windows can be between launches.
    if (targets.length && targets.every((t) => clients.get(t.key)?.hidden))
      return "background";
    return "active";
  } catch (error) {
    if (
      pluginControl.enabled &&
      error.code === "ENOENT" &&
      error.path === PORT_PATH
    ) {
      if (await desktopIcon.checkMissingDebugPort?.().catch(() => false))
        log("service.reopen_required");
    }
    const state =
      ["ENOENT", "ECONNREFUSED"].includes(error.code) ||
      /fetch failed|aborted|timed out/i.test(error.message)
        ? "waiting"
        : error.message;
    if (state !== lastState) {
      lastState = state;
      diagnostic(
        state === "waiting" ? "info" : "warn",
        state === "waiting" ? "service.waiting" : "service.poll_failed",
        error,
      );
      if (state === "waiting") releaseIdleMemory(true);
    }
    // A stale port file after a clean exit is normal on Linux. Avoid
    // slowing down retries for unrelated errors or a live connection.
    const portClosed =
      (error.code === "ENOENT" && error.path === PORT_PATH) ||
      error.cause?.code === "ECONNREFUSED" ||
      error.code === "ECONNREFUSED";
    if (portClosed) {
      for (const [key, c] of clients) {
        c.connection?.close();
        clients.delete(key);
        desktopPet?.removeWindow?.(key);
      }
      desktopPet?.setHostOnline?.(false, { immediate: true });
      return "closed";
    }
    if (!clients.size && state === "waiting") {
      desktopPet?.setHostOnline?.(false);
    }
    return "active";
  }
}
const IDLE_MEMORY_PRUNE_MS = 10 * 60 * 1000;
const DISK_MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;
let lastMemoryActivityAt = Date.now();
let lastIdlePruneAt = 0;
let maintenanceTimer = null;
function touchMemoryActivity() {
  lastMemoryActivityAt = Date.now();
}
function releaseIdleMemory(aggressive = false) {
  lastIdlePruneAt = Date.now();
  transcriptReader.pruneCaches({ idle: true, aggressive });
  loadViewerBundle.clear?.();
  providerStatus.clearCache();
  library.pruneIdleCache?.();
}
async function runDiskMaintenance() {
  if (stopping) return;
  try {
    const gemini = await cacheMaintenance.pruneGeminiPartitionCache({
      profileDir: platformPaths.profileDir,
    });
    if (gemini.removedFiles > 0) log("cache.gemini_pruned");
  } catch (e) {
    log("cache.gemini_prune_failed", e);
  }
  await computerUse.pruneStaleDrivers?.().catch(() => {});
  await browserEngineInstall.pruneStaleEngines(CONFIG_DIR).catch(() => {});
  await petRelease.cleanupStaleTempDirs?.(CONFIG_DIR).catch(() => {});
}
async function flowStatePatch() {
  if (!flowImage) return {};
  try {
    return { flowImage: await flowImage.status() };
  } catch {
    return {};
  }
}
function resolvePetSourceDir() {
  try {
    const bootstrapCore = require("./bootstrap-core.cjs");
    const platformKey =
      platformPaths.platform === "darwin"
        ? "macos"
        : platformPaths.platform === "win32"
          ? "windows"
          : "linux";
    return (
      bootstrapCore.resolveLocalSourceDir({
        configDir: CONFIG_DIR,
        runtimeDir: platformPaths.installDir,
        platformKey,
      }) || ""
    );
  } catch {
    return "";
  }
}
const PET_HOST_PROBE_EXPR = `(() => {
  const root = document.documentElement;
  const isDark = Boolean(root?.classList?.contains('dark') || root?.getAttribute('data-theme') === 'dark' || document.body?.classList?.contains('theme-dark'));
  const switchStatus = globalThis.__AGGeminiSwitch?.status?.() || {};
  const isGeminiView = Boolean(switchStatus.visible && !switchStatus.docked);
  const hostFocused = Boolean(document.hasFocus?.() && !document.hidden);
  const rawKey = String(globalThis.__AGContextBudget?.getActiveKey?.() || '').trim();
  const pathKey = String(location.pathname || '').trim();
  const hasConvUuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(rawKey) ||
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(pathKey);
  const conversationKey = hasConvUuid ? (rawKey && rawKey !== 'default' ? rawKey : pathKey) : '__new__';
  const projectHeader = (document.querySelector('[data-testid="project-header"]')?.textContent || '').replace(/\\s+/g, ' ').trim();
  const windowLabel = projectHeader || String(document.title || '').trim();
  let badgeStatus = globalThis.__AGTeamworkBadge?.status?.() || {};
  if (!badgeStatus.summary || (badgeStatus.path && pathKey && badgeStatus.path !== pathKey)) {
    try { globalThis.__AGTeamworkBadge?.refresh?.(); } catch {}
    badgeStatus = globalThis.__AGTeamworkBadge?.status?.() || {};
  }
  const badgeStale = Boolean(badgeStatus.path && pathKey && badgeStatus.path !== pathKey);
  const subagents = badgeStale ? 0 : (Number(badgeStatus?.summary?.active) || 0);
  const bgTasks = badgeStale ? 0 : (Number(badgeStatus?.bgSummary?.active) || 0);
  const bgBlockingTasks = badgeStale
    ? 0
    : (typeof badgeStatus?.bgSummary?.blockingActive === 'number'
        ? badgeStatus.bgSummary.blockingActive
        : bgTasks);
  const daemonOnlyBg = !badgeStale && subagents === 0 && Boolean(badgeStatus?.bgSummary?.daemonOnly);
  const idleText = (document.querySelector('[data-testid="idle-status-text"]')?.textContent || '').trim();
  const vp = document.querySelector('[data-testid="autoscroll-viewport"], [data-testid="conversation-view"]');
  const approvalCard = document.querySelector('[data-testid="computer-confirmation-card"], [data-testid="plugin-grant-card"]');
  let hasQuestionOrPermissionBtn = false;
  if (!approvalCard && vp && hasConvUuid) {
    const btns = vp.querySelectorAll('button');
    for (let i = Math.max(0, btns.length - 12); i < btns.length; i++) {
      const b = btns[i];
      if (!b || b.disabled || b.closest?.('[data-agpa-context-ui], [data-agpa-team-ui]')) continue;
      const lbl = (b.textContent || '').trim();
      const inPromptCard = Boolean(b.closest?.('[data-testid*="permission"], [data-testid*="approval"], [data-testid*="interaction"], [data-testid*="question"]'));
      if (/^(?:Allow|Allow Once|Always Allow|Approve|允许|仅本次允许|始终允许|同意|批准|允許|僅本次允許|始終允許|核准)$/i.test(lbl) || (inPromptCard && /^(?:Proceed|Submit|继续|提交|繼續)$/i.test(lbl))) {
        const r = b.getBoundingClientRect?.();
        if (r && r.width > 0 && r.height > 0) { hasQuestionOrPermissionBtn = true; break; }
      }
    }
  }
  const hasApprovalText = /(?:approval|blocked|等待你的批准|等待你的核准|待处理|待處理)/i.test(idleText);
  const hasAttention = Boolean(approvalCard || hasApprovalText || hasQuestionOrPermissionBtn);
  let agentStatus = null;
  let agentNotFullyIdle = false;
  try {
    const provider = globalThis.__AGPA_TEAMWORK_BADGE__?.findAgentStateProvider?.(document);
    const agentState = provider?.getState?.();
    if (agentState && typeof agentState === 'object') {
      if (agentState.status !== undefined && agentState.status !== null) agentStatus = agentState.status;
      if (agentState.notFullyIdle === true) agentNotFullyIdle = true;
    }
  } catch {}
  const hasStopBtn = Boolean(
    document.querySelector('.agy-stop-button, .agy-stop-and-send-button, [data-testid="chat-composer-stop"], [data-testid="chat-composer-stop-and-send"], [data-testid="input-cancel-button"], [data-testid="stop-button"], button[aria-label="Stop"], button[aria-label="Stopping\\u2026"], button[aria-label="Stop generating"], button[aria-label="Stop generation"], button[aria-label="Cancel (\\u2303C)"], button[aria-label="Cancel (Ctrl+D)"], button[aria-label="停止"], button[aria-label="停止生成"], button[aria-label="停止中\\u2026"], button[aria-label="正在停止\\u2026"], button[aria-label="取消 (\\u2303C)"], button[aria-label="取消 (Ctrl+D)"]')
  );
  const live = globalThis.__AGContextBudget?.getLiveState?.() || {};
  const liveSameConv = !live.convKey || !rawKey || live.convKey === rawKey;
  const liveFresh = Boolean(liveSameConv && live.updatedAt && (Date.now() - live.updatedAt) < 6500);
  const liveSpeed = liveFresh && Number(live.tokPerSec) > 0 ? Number(live.tokPerSec) : 0;
  const agentStatusStr = typeof agentStatus === 'string' ? agentStatus.toUpperCase() : '';
  const agentRunning = agentNotFullyIdle || agentStatus === 2 || agentStatus === 4 || agentStatusStr === 'RUNNING' || agentStatusStr === 'BUSY' || agentStatusStr.includes('RUNNING') || agentStatusStr.includes('BUSY');
  const agentIdle = !agentRunning && (agentStatus === 1 || agentStatusStr === 'IDLE' || agentStatusStr.endsWith('_IDLE'));
  const isWorking = agentRunning ? true : agentIdle ? hasStopBtn : Boolean(hasStopBtn || (hasConvUuid && liveSameConv && live.generating));
  const hasActiveTasks = bgBlockingTasks > 0 || (!daemonOnlyBg && /(?:tasks?\\s+running|subagents?\\/tasks?\\s+running|Waiting for[^,]*timer|Using computer|后台任务运行中|背景任務執行中|背景工作|子智能体|计时器|計時器)/i.test(idleText));
  let hasError = false;
  let errorStamp = '';
  let completedTurnCount = 0;
  let lastTurnFinished = false;
  let lastTurnStamp = '';
  if (vp) {
    const toolbars = [...vp.querySelectorAll('[data-testid="cascade-system-message-toolbar"]')];
    let lastCompletedBar = null;
    for (const tb of toolbars) {
      if (!daemonOnlyBg && tb.querySelector('[data-testid="idle-status-text"]')) continue;
      const hasActionRow = Boolean(
        tb.querySelector('button[aria-pressed], button[aria-label="Good response"], button[aria-label="答得好"], button[aria-label="Copy"], button[aria-label="复制"], button[aria-label="複製"], [data-screenshot-volatile], [data-agpa-turn-badge]')
      );
      if (!hasActionRow) continue;
      completedTurnCount++;
      lastCompletedBar = tb;
    }
    const lastToolbar = toolbars[toolbars.length - 1] || null;
    if (!isWorking && !hasActiveTasks && subagents === 0 && lastToolbar && lastToolbar === lastCompletedBar) {
      lastTurnFinished = true;
      const badgeTxt = (lastCompletedBar.querySelector('[data-agpa-turn-badge]')?.textContent || '').trim();
      const durTxt = (lastCompletedBar.querySelector('[data-agpa-turn-duration]')?.textContent || '').trim();
      lastTurnStamp = badgeTxt || durTxt || ('count:' + completedTurnCount);
    }
    if (!isWorking && lastToolbar) {
      const lastTurn = lastToolbar.parentElement || vp;
      const errNode = lastTurn?.querySelector?.('[data-testid*="error-card"], [data-testid="settings-error-messages-card"], [data-status="error"], [data-status="failed"]');
      if (errNode) {
        hasError = true;
        errorStamp = conversationKey + ':' + completedTurnCount + ':' + (errNode.textContent || '').trim().slice(0, 48);
      }
    }
  }
  const isStreaming = Boolean(isWorking && liveSpeed > 60);
  const isThinking = Boolean((isWorking && !isStreaming) || hasActiveTasks || subagents > 0);
  return {
    conversationKey,
    windowLabel,
    isDark,
    isGeminiView,
    hostFocused,
    subagents,
    hasActiveTasks,
    hasAttention,
    hasError,
    errorStamp,
    isWorking,
    isStreaming,
    isThinking,
    tokPerSec: isWorking ? liveSpeed : 0,
    completedTurnCount,
    lastTurnFinished,
    lastTurnStamp,
  };
})()`;
const PET_JUMP_STATEFUL_SESSION_EXPR = `((petState) => {
  try {
    if (globalThis.__AGGeminiSwitch?.status?.()?.visible) {
      globalThis.__AGGeminiSwitch.hide?.();
    }
    const vp = document.querySelector('[data-testid="autoscroll-viewport"]') || document.querySelector('main');
    const hasCurrentAttention = Boolean(
      vp?.querySelector?.('[data-testid*="permission"], [data-testid*="approval"], [data-testid*="ask-question"], [role="radiogroup"]')
    );
    const hasCurrentError = Boolean(
      vp?.querySelector?.('[data-testid*="error-card"], [data-status="error"], [data-status="failed"]')
    );
    const hasCurrentStop = Boolean(
      document.querySelector('button[aria-label*="Stop" i], button[aria-label*="停止"], [data-testid*="stop-button"]')
    );
    const currentIsStateful = hasCurrentAttention || hasCurrentError || hasCurrentStop || petState === 'celebrate' || petState === 'attention' || petState === 'error';
    if (currentIsStateful && petState && petState !== 'idle' && petState !== 'sleep') {
      return { jumped: false, reason: 'current-stateful' };
    }
    const rows = [...document.querySelectorAll('[data-testid="conversation-row-sidebar"]')];
    let bestRow = null;
    let bestScore = 0;
    for (const row of rows) {
      const isSelected =
        row.getAttribute('aria-current') === 'page' ||
        row.getAttribute('data-active') === 'true' ||
        row.getAttribute('data-selected') === 'true' ||
        /\\bbg-muted\\b|\\bbg-accent\\b|\\bbg-secondary\\b/.test(row.className || '');
      const html = row.innerHTML || '';
      let score = 0;
      if (/text-destructive|bg-destructive|text-red-|bg-red-|data-status="error"|data-status="failed"|error_outline|report_problem/i.test(html)) {
        score = Math.max(score, 100);
      }
      if (/text-amber-|bg-amber-|text-orange-|bg-orange-|text-yellow-|bg-yellow-|data-status="waiting"|help_outline|pending_actions|notifications_active/i.test(html)) {
        score = Math.max(score, 90);
      }
      if (/bg-emerald-|text-emerald-|bg-green-|text-green-|bg-blue-500|bg-sky-500|bg-primary|check_circle|data-testid="[^"]*unread|data-testid="[^"]*complete/i.test(html)) {
        score = Math.max(score, 70);
      }
      if (/animate-spin|animate-pulse|animate-bounce|progress_activity|data-testid="[^"]*running|data-testid="[^"]*spinner/i.test(html)) {
        score = Math.max(score, 50);
      }
      if (score <= 0) continue;
      if (isSelected) score -= 5;
      if (score > bestScore) {
        bestScore = score;
        bestRow = row;
      }
    }
    if (bestRow) {
      bestRow.scrollIntoView?.({ block: 'nearest' });
      const clickTarget = bestRow.querySelector('a,button') || bestRow;
      clickTarget.click?.();
      return { jumped: true, score: bestScore };
    }
    return { jumped: false, reason: 'no-stateful-row' };
  } catch {
    return { jumped: false, reason: 'error' };
  }
})`;
const desktopPet = (() => {
  const HOST_OFFLINE_GRACE_MS = 4500;
  const AUTO_UPGRADE_BACKOFF_MS = [30000, 120000, 600000];
  let pollTimer = null;
  let offlineTimer = null;
  let restartTimer = null;
  let upgradeRetryTimer = null;
  let hostOnline = false;
  let syncChain = Promise.resolve();
  let lastDerivedState = "idle";
  let polling = false;
  let installing = false;
  let autoUpgrading = false;
  let upgradeFailed = false;
  let autoUpgradeCircuitKey = "";
  let autoUpgradeFailCount = 0;
  let activeInstallPromise = null;
  let upgradeAbortController = null;
  let installPhase = "";
  let lastActionError = "";
  const orchestrator = petBridgeModule.createPetOrchestrator();
  let ownerClientId = null;
  const clearOfflineTimer = () => {
    if (offlineTimer) {
      clearTimeout(offlineTimer);
      offlineTimer = null;
    }
  };
  const clearRestartTimer = () => {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  };
  const clearUpgradeRetryTimer = () => {
    if (upgradeRetryTimer) {
      clearTimeout(upgradeRetryTimer);
      upgradeRetryTimer = null;
    }
  };
  const cancelAutoUpgrade = () => {
    clearUpgradeRetryTimer();
    if (upgradeAbortController) {
      try {
        upgradeAbortController.abort();
      } catch {}
      upgradeAbortController = null;
    }
  };
  const isFatalInstallError = (error) => {
    const msg = String(error?.message || error || "");
    return /checksum verification failed|Unsupported desktop pet platform|too large|not found in release archive/i.test(
      msg,
    );
  };
  const scheduleUnexpectedRestart = (crashCount, maxCrashes) => {
    clearRestartTimer();
    const pref = desktopIcon.getState().desktopPet || { enabled: true };
    if (stopping || !pluginControl.enabled || !hostOnline || !pref.enabled) {
      return;
    }
    if (Number.isFinite(maxCrashes) && crashCount >= maxCrashes) {
      diagnostic(
        "error",
        "pet.restart_circuit_open",
        Error(
          `Desktop pet crashed ${crashCount} times within window; paused auto-restart.`,
        ),
      );
      return;
    }
    const delayMs = crashCount <= 1 ? 1500 : crashCount === 2 ? 4000 : 10000;
    diagnostic("info", "pet.restart_scheduled");
    restartTimer = setTimeout(() => {
      restartTimer = null;
      void syncFromPrefs().catch((e) => log("pet.restart_failed", e));
    }, delayMs);
    restartTimer.unref?.();
  };
  const notifyClients = () => {
    for (const c of clients.values()) {
      if (c.origin) c.updateAppState().catch(() => {});
    }
  };
  const bridge = petBridgeModule.createPetBridge({
    platform: platformPaths.platform,
    onEvent: (msg) => {
      if (msg.event === "ready") {
        clearRestartTimer();
        diagnostic("info", "pet.ready");
        notifyClients();
        void pollOnce();
      }
    },
    onPetChanged: async ({ pet }) => {
      if (desktopIcon.getState().devMode !== true && isDevPetStyle(pet)) {
        bridge.setDevMode(false);
        bridge.setPet("prism");
        await desktopIcon.setDesktopPet({ pet: "prism" }).catch(() => {});
        notifyClients();
        return;
      }
      await desktopIcon.setDesktopPet({ pet }).catch(() => {});
      notifyClients();
    },
    onPowerChanged: async ({ tier, mode, manual }) => {
      if (mode === "auto") {
        await desktopIcon.setDesktopPet({ powerMode: "auto" }).catch(() => {});
      } else if (manual) {
        await desktopIcon.setDesktopPet({ powerMode: tier }).catch(() => {});
      }
      notifyClients();
    },
    onUserQuit: async () => {
      clearRestartTimer();
      stopPoll();
      orchestrator.reset();
      ownerClientId = null;
      diagnostic("info", "pet.user_quit");
      await desktopIcon.setDesktopPet({ enabled: false }).catch(() => {});
      notifyClients();
    },
    onActivateHost: async ({ state: reportedState } = {}) => {
      const target =
        (ownerClientId && clients.get(ownerClientId)) ||
        [...clients.values()].find((c) => c.origin && !c.hidden) ||
        [...clients.values()].find((c) => c.origin) ||
        null;
      if (target) {
        await target.call("Page.bringToFront").catch(() => {});
        const stateHint = reportedState || lastDerivedState || "idle";
        await target
          .evaluate(
            `(${PET_JUMP_STATEFUL_SESSION_EXPR})(${JSON.stringify(stateHint)})`,
          )
          .catch(() => {});
        setTimeout(() => {
          void pollOnce();
        }, 140).unref?.();
      }
    },
    onFallback: () => {
      clearRestartTimer();
      stopPoll();
      notifyClients();
    },
    onExit: ({
      code,
      signal,
      expected,
      stderr,
      crashCount = 0,
      maxCrashes = 3,
    }) => {
      if (!expected) {
        stopPoll();
        diagnostic(
          "warn",
          "pet.exited_unexpectedly",
          Error(
            `code=${code ?? "null"} signal=${signal ?? "none"} crashes=${crashCount}${stderr ? ` stderr=${stderr.slice(-240)}` : ""}`,
          ),
        );
        notifyClients();
        scheduleUnexpectedRestart(crashCount, maxCrashes);
      }
    },
    log,
  });
  const PET_POLL_ACTIVE_MS = 900;
  const PET_POLL_BATTERY_IDLE_MS = 2800;
  function computePetPollDelayMs() {
    const batterySave =
      desktopIcon.getState().batteryPowerSave !== false &&
      powerMonitor.getState().onBattery === true;
    if (
      batterySave &&
      (lastDerivedState === "idle" || lastDerivedState === "sleep")
    ) {
      return PET_POLL_BATTERY_IDLE_MS;
    }
    return PET_POLL_ACTIVE_MS;
  }
  function stopPoll() {
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }
  function scheduleNextPoll() {
    if (stopping || !bridge.status().running) return;
    stopPoll();
    pollTimer = setTimeout(() => {
      pollTimer = null;
      void pollOnce();
    }, computePetPollDelayMs());
    pollTimer.unref?.();
  }
  async function pollOnce() {
    if (polling || stopping || !bridge.status().running) return;
    polling = true;
    try {
      const entries = [];
      for (const [clientId, client] of clients.entries()) {
        if (!client.origin) continue;
        const snap = await client
          .evaluate(PET_HOST_PROBE_EXPR)
          .catch(() => null);
        if (!snap || typeof snap !== "object") continue;
        entries.push({ windowId: clientId, snapshot: snap });
      }
      if (!entries.length) {
        if (!clients.size) setHostOnline(false);
        return;
      }
      const derived = orchestrator.reconcile(entries, Date.now(), {
        locale: resolveEffectivePetLocale(),
      });
      ownerClientId = derived.ownerWindowId;
      lastDerivedState = derived.state || "idle";
      bridge.sync(derived);
    } finally {
      polling = false;
      scheduleNextPoll();
    }
  }
  function startPoll() {
    if (pollTimer || polling) return;
    void pollOnce();
  }
  function nudgePoll() {
    if (stopping || !bridge.status().running) return;
    if (!polling) scheduleNextPoll();
  }
  async function ensureBinary({ forceInstall = false, signal } = {}) {
    const sourceDir = resolvePetSourceDir();
    if (!forceInstall) {
      const found = await petRelease.findLocalBinary({
        configDir: CONFIG_DIR,
        platform: platformPaths.platform,
        arch: process.arch,
        runtimeDir: platformPaths.installDir,
        sourceDir,
      });
      if (found) return found;
    }
    if (activeInstallPromise) {
      return activeInstallPromise;
    }
    const run = (async () => {
      installing = true;
      installPhase = "download";
      lastActionError = "";
      notifyClients();
      try {
        const installed = await petRelease.install(CONFIG_DIR, {
          platform: platformPaths.platform,
          arch: process.arch,
          runtimeDir: platformPaths.installDir,
          sourceDir,
          signal,
          onProgress: ({ phase }) => {
            if (phase && phase !== installPhase) {
              installPhase = phase;
              notifyClients();
            }
          },
        });
        upgradeFailed = false;
        autoUpgradeFailCount = 0;
        autoUpgradeCircuitKey = "";
        return installed;
      } catch (error) {
        if (error?.name !== "AbortError") {
          lastActionError = error?.message || String(error);
          log("pet.install_failed", error);
        }
        throw error;
      } finally {
        installing = false;
        installPhase = "";
        activeInstallPromise = null;
        notifyClients();
      }
    })();
    activeInstallPromise = run;
    return run;
  }
  function startBackgroundAutoUpgrade(asset) {
    const upgradeKey = `${asset.version}:${asset.sha256}`;
    if (
      autoUpgrading ||
      activeInstallPromise ||
      upgradeRetryTimer ||
      autoUpgradeCircuitKey === upgradeKey
    ) {
      return;
    }
    autoUpgrading = true;
    upgradeFailed = false;
    const ac = new AbortController();
    upgradeAbortController = ac;
    diagnostic("info", "pet.auto_upgrade_started");
    notifyClients();
    void (async () => {
      try {
        await ensureBinary({ forceInstall: true, signal: ac.signal });
        diagnostic("info", "pet.auto_upgrade_succeeded");
      } catch (upgradeErr) {
        if (
          ac.signal.aborted ||
          upgradeErr?.name === "AbortError" ||
          stopping
        ) {
          diagnostic("info", "pet.auto_upgrade_cancelled");
          return;
        }
        diagnostic("warn", "pet.auto_upgrade_failed", upgradeErr);
        if (isFatalInstallError(upgradeErr)) {
          autoUpgradeCircuitKey = upgradeKey;
          upgradeFailed = true;
        } else if (autoUpgradeFailCount < AUTO_UPGRADE_BACKOFF_MS.length) {
          const delayMs = AUTO_UPGRADE_BACKOFF_MS[autoUpgradeFailCount++];
          diagnostic("info", "pet.auto_upgrade_retry_scheduled", { delayMs });
          upgradeRetryTimer = setTimeout(() => {
            upgradeRetryTimer = null;
            void syncFromPrefs().catch((e) =>
              log("pet.upgrade_retry_failed", e),
            );
          }, delayMs);
          upgradeRetryTimer.unref?.();
        } else {
          autoUpgradeCircuitKey = upgradeKey;
          upgradeFailed = true;
        }
      } finally {
        if (upgradeAbortController === ac) upgradeAbortController = null;
        autoUpgrading = false;
        notifyClients();
      }
      // Re-evaluate against the latest user preferences (handles user disabling pet mid-download)
      if (!stopping) {
        await syncFromPrefs().catch((e) =>
          log("pet.post_upgrade_sync_failed", e),
        );
      }
    })();
  }
  async function syncFromPrefsImpl() {
    const pref = desktopIcon.getState().desktopPet || {
      enabled: true,
      pet: "prism",
      powerMode: "auto",
    };
    const shouldRun = Boolean(
      pluginControl.enabled && pref.enabled && hostOnline && !stopping,
    );
    if (!shouldRun) {
      cancelAutoUpgrade();
      clearRestartTimer();
      stopPoll();
      orchestrator.reset();
      ownerClientId = null;
      await bridge.stop();
      return;
    }
    const asset = petRelease.assetFor(platformPaths.platform, process.arch);
    if (!asset) {
      lastActionError = "Unsupported desktop pet platform.";
      return;
    }
    try {
      lastActionError = "";
      const bin = await petRelease.findLocalBinary({
        configDir: CONFIG_DIR,
        platform: platformPaths.platform,
        arch: process.arch,
        runtimeDir: platformPaths.installDir,
        sourceDir: resolvePetSourceDir(),
      });
      if (!bin) {
        stopPoll();
        orchestrator.reset();
        ownerClientId = null;
        await bridge.stop();
        const hasPrev = await petRelease
          .hasPreviousInstallation(CONFIG_DIR, {
            platform: platformPaths.platform,
            arch: process.arch,
          })
          .catch(() => false);
        if (hasPrev) {
          startBackgroundAutoUpgrade(asset);
        }
        notifyClients();
        return;
      }
      // Re-read latest preferences right before spawning to ensure mid-flight toggles are respected
      const latestPref = desktopIcon.getState().desktopPet || pref;
      if (
        stopping ||
        !pluginControl.enabled ||
        !hostOnline ||
        !latestPref.enabled
      ) {
        stopPoll();
        await bridge.stop();
        return;
      }
      if (!bridge.status().running) {
        orchestrator.reset();
        ownerClientId = null;
        const devMode = desktopIcon.getState().devMode === true;
        const effectivePet =
          !devMode && isDevPetStyle(latestPref.pet) ? "prism" : latestPref.pet;
        await bridge.start({
          binaryPath: bin.file,
          pet: effectivePet,
          powerMode: latestPref.powerMode,
          locale: resolveEffectivePetLocale(),
          customSpritesDir: path.join(CONFIG_DIR, "pet-custom"),
          devMode,
        });
        const postPref = desktopIcon.getState().desktopPet || latestPref;
        if (
          stopping ||
          !pluginControl.enabled ||
          !hostOnline ||
          !postPref.enabled
        ) {
          stopPoll();
          await bridge.stop();
          return;
        }
      } else {
        const devMode = desktopIcon.getState().devMode === true;
        const effectivePet =
          !devMode && isDevPetStyle(latestPref.pet) ? "prism" : latestPref.pet;
        bridge.setDevMode(devMode);
        bridge.setPet(effectivePet);
        bridge.setLocale(resolveEffectivePetLocale());
        await bridge.setPowerMode(latestPref.powerMode);
      }
      startPoll();
    } catch (error) {
      lastActionError = error?.message || String(error);
      log("pet.start_failed", error);
      notifyClients();
    }
  }
  function syncFromPrefs() {
    syncChain = syncChain.then(syncFromPrefsImpl, syncFromPrefsImpl);
    return syncChain;
  }
  function setHostOnline(online, { immediate = false } = {}) {
    if (online) {
      clearOfflineTimer();
      if (!hostOnline) {
        hostOnline = true;
        void syncFromPrefs().catch((e) => log("pet.host_online_failed", e));
      }
      return;
    }
    if (immediate) {
      clearOfflineTimer();
      clearRestartTimer();
      const wasOnline = hostOnline;
      hostOnline = false;
      orchestrator.reset();
      ownerClientId = null;
      if (wasOnline || bridge.status().running) {
        void syncFromPrefs().catch((e) => log("pet.host_offline_failed", e));
      }
      return;
    }
    if (!hostOnline && !bridge.status().running) return;
    if (offlineTimer) return;
    offlineTimer = setTimeout(() => {
      offlineTimer = null;
      if (!clients.size) {
        setHostOnline(false, { immediate: true });
      }
    }, HOST_OFFLINE_GRACE_MS);
    offlineTimer.unref?.();
  }
  function removeWindow(windowId) {
    orchestrator.removeWindow(windowId);
    if (ownerClientId === windowId) ownerClientId = null;
  }
  async function setEnabled(enabled) {
    lastActionError = "";
    upgradeFailed = false;
    autoUpgradeFailCount = 0;
    autoUpgradeCircuitKey = "";
    clearRestartTimer();
    if (enabled) {
      bridge.clearErrors();
      if (clients.size > 0) {
        clearOfflineTimer();
        hostOnline = true;
      }
    } else {
      cancelAutoUpgrade();
    }
    await syncFromPrefs();
    notifyClients();
  }
  function setStyle(pet) {
    bridge.setPet(pet);
    notifyClients();
  }
  function setDevMode(enabled) {
    const next = Boolean(enabled);
    bridge.setDevMode(next);
    if (!next && isDevPetStyle(bridge.status().pet)) {
      bridge.setPet("prism");
    }
    notifyClients();
  }
  function setLocale(locale) {
    bridge.setLocale(locale);
  }
  async function setPowerMode(mode) {
    await bridge.setPowerMode(mode);
    notifyClients();
  }
  async function reinstall() {
    lastActionError = "";
    upgradeFailed = false;
    autoUpgradeFailCount = 0;
    autoUpgradeCircuitKey = "";
    clearUpgradeRetryTimer();
    bridge.clearErrors();
    const run = async () => {
      // Wait for any in-flight background install or cleanly take over after stopping the pet
      if (activeInstallPromise) {
        try {
          await activeInstallPromise;
        } catch {}
      }
      stopPoll();
      await bridge.stop();
      await ensureBinary({ forceInstall: true });
      await syncFromPrefsImpl();
      notifyClients();
    };
    const job = syncChain.then(run, run);
    syncChain = job.catch(() => {});
    return job;
  }
  async function uninstall() {
    cancelAutoUpgrade();
    clearRestartTimer();
    lastActionError = "";
    const run = async () => {
      if (activeInstallPromise) {
        try {
          await activeInstallPromise;
        } catch {}
      }
      stopPoll();
      await bridge.stop();
      await petRelease.uninstallAll(CONFIG_DIR);
      notifyClients();
    };
    const job = syncChain.then(run, run);
    syncChain = job.catch(() => {});
    return job;
  }
  function pat() {
    return bridge.pat();
  }
  function syncView(isGemini) {
    if (bridge.status().running) {
      bridge.sync({ geminiView: Boolean(isGemini) });
    }
  }
  async function status() {
    const asset = petRelease.assetFor(platformPaths.platform, process.arch);
    const found = asset
      ? await petRelease
          .findLocalBinary({
            configDir: CONFIG_DIR,
            platform: platformPaths.platform,
            arch: process.arch,
            runtimeDir: platformPaths.installDir,
            sourceDir: resolvePetSourceDir(),
          })
          .catch(() => null)
      : null;
    const hasPreviousInstallation =
      Boolean(asset && !found) &&
      (await petRelease
        .hasPreviousInstallation(CONFIG_DIR, {
          platform: platformPaths.platform,
          arch: process.arch,
        })
        .catch(() => false));
    const b = bridge.status();
    return {
      supported: Boolean(asset),
      installed: Boolean(found),
      needsInstall: Boolean(asset && !found),
      hasPreviousInstallation,
      binarySource: found?.source || "",
      version: found?.version || asset?.version || petRelease.VERSION,
      installing,
      autoUpgrading,
      upgradeRetrying: Boolean(upgradeRetryTimer),
      upgradeFailed,
      installPhase,
      running: b.running,
      ready: b.ready,
      pet: b.pet,
      powerMode: b.powerMode,
      powerTier: b.powerTier,
      state: b.state,
      subagents: b.subagents,
      fallbackReason: b.fallbackReason,
      customSpritesDir: path.join(CONFIG_DIR, "pet-custom"),
      error: lastActionError || b.lastError || "",
    };
  }
  function poke() {
    if (bridge.status().running) {
      void pollOnce();
    }
  }
  async function close() {
    cancelAutoUpgrade();
    clearOfflineTimer();
    clearRestartTimer();
    hostOnline = false;
    stopPoll();
    await bridge.stop();
  }
  return {
    syncFromPrefs,
    setHostOnline,
    removeWindow,
    setEnabled,
    setStyle,
    setDevMode,
    setLocale,
    setPowerMode,
    reinstall,
    uninstall,
    pat,
    syncView,
    poke,
    nudgePoll,
    status,
    close,
  };
})();
let envSetupBroadcastTimer = null;
const envSetup = createEnvSetupManager({
  platform: platformPaths.platform,
  arch: process.arch,
  configDir: CONFIG_DIR,
  desktopPet,
  computerUse,
  desktopIcon,
  companion: {
    perform(action, value) {
      if (!companion) return Promise.resolve(null);
      return companion.perform(action, value);
    },
  },
  onBroadcast() {
    if (envSetupBroadcastTimer) return;
    envSetupBroadcastTimer = setTimeout(() => {
      envSetupBroadcastTimer = null;
      envSetup
        .status()
        .then((st) => {
          const expr = `globalThis.__AGEnvSetup?.setState?.(${JSON.stringify(st)})`;
          for (const c of clients.values()) {
            c.evaluate(expr).catch(() => {});
          }
        })
        .catch(() => {});
    }, 180);
    envSetupBroadcastTimer.unref?.();
  },
});
async function desktopPetStatePatch() {
  try {
    return { desktopPetStatus: await desktopPet.status() };
  } catch {
    return {};
  }
}
async function enrichedAppState() {
  return {
    ...desktopIcon.getState(),
    ...(await flowStatePatch()),
    ...(await desktopPetStatePatch()),
    ...(await themePackStatePatch()),
  };
}
async function invokeFlowRenderer(action, args = {}) {
  const isGeneration =
    action === "generateImage" ||
    action === "generateVideo" ||
    action === "generateMusic";
  const mediaType =
    action === "generateVideo"
      ? "video"
      : action === "generateMusic"
        ? "music"
        : "image";
  const { signal: extSignal, ...serializableArgs } = args || {};
  let jobController = null;
  let onExtAbort = null;
  let watchdogTimer = null;
  if (isGeneration) {
    jobController = new AbortController();
    activeFlowControllers.add(jobController);
    onExtAbort = () => {
      try {
        jobController.abort(extSignal?.reason || "mcp_cancelled");
      } catch {}
    };
    if (extSignal) {
      if (extSignal.aborted) {
        onExtAbort();
        return {
          ok: false,
          code: "cancelled",
          reason: String(extSignal?.reason || "mcp_cancelled"),
          message: "Google Flow generation was cancelled.",
        };
      }
      extSignal.addEventListener("abort", onExtAbort, { once: true });
    }
    activeFlowJobs++;
    activeFlowMediaType = mediaType;
    broadcastFlowProgress({ active: true, mediaType });

    // Conversation liveness watchdog (conservative fallback only):
    // Primary cancellation comes from MCP notifications/cancelled & peer_disconnected.
    // Only cancel this job via UI probing when Redux store is confirmed available AND every
    // tracked conversation has clearly left runningIds for >= 15s (12 consecutive polls),
    // preventing false cancellations when switching tabs/windows during long video jobs.
    let sawRunning = false;
    let trackedIds = null;
    let idleStrikes = 0;
    let probing = false;
    const pollLiveness = async () => {
      if (probing || jobController.signal.aborted) return;
      probing = true;
      try {
        const snap = await probeFlowConversationRunningState();
        if (!snap.hasClients || !snap.hasStore) return;
        if (!sawRunning) {
          if (snap.runningIds.length > 0) {
            sawRunning = true;
            trackedIds = new Set(snap.runningIds);
            idleStrikes = 0;
          }
          return;
        }
        const trackedStillRunning =
          trackedIds && snap.runningIds.some((id) => trackedIds.has(id));
        if (trackedStillRunning || snap.hasStopBtn) {
          idleStrikes = 0;
        } else {
          idleStrikes++;
          if (idleStrikes >= 12) {
            try {
              jobController.abort("conversation_ended");
            } catch {}
          }
        }
      } catch {
      } finally {
        probing = false;
      }
    };
    void pollLiveness();
    watchdogTimer = setInterval(pollLiveness, 1250);
    watchdogTimer.unref?.();
  }
  try {
    // Prefer independent native Electron BrowserWindow (sharing persist:agpa-gemini)
    // whenever native-controller is active, so Google Flow never overlays Antigravity.
    if (
      [
        "open",
        "status",
        "generateImage",
        "generateVideo",
        "generateMusic",
        "inspect",
        "act",
      ].includes(action) &&
      (await standaloneFlow.isSupported())
    ) {
      return await standaloneFlow[action](
        jobController
          ? { ...serializableArgs, signal: jobController.signal }
          : serializableArgs,
      );
    }
    const activeClient = [...clients.values()].find((c) => c.origin);
    if (!activeClient) {
      return {
        ok: false,
        code: "noWindow",
        message: "No active Antigravity window is attached.",
      };
    }
    if (
      (await activeClient.evaluate("globalThis.__AGFlowImage?.version")) !==
      versions.flowImage
    ) {
      await activeClient.evaluate(
        `(()=>{const module={exports:{}};${FLOW_DOM_CJS};globalThis.__AGPA_FLOW_DOM__=module.exports;})();\n${FLOW_IMAGE}`,
      );
    }
    let fallbackArgs = serializableArgs;
    if (
      isGeneration ||
      (action === "act" && serializableArgs?.action === "upload_files")
    ) {
      const readPayloadList = async (items) => {
        const out = [];
        for (const item of items || []) {
          const fp = typeof item === "string" ? item : item?.path;
          if (!fp) continue;
          try {
            const st = await fs.stat(fp);
            if (!st.isFile() || st.size <= 0 || st.size > 15 * 1024 * 1024)
              continue;
            const buf = await fs.readFile(fp);
            out.push({
              name:
                (typeof item === "object" && item?.name) || path.basename(fp),
              mimeType:
                (typeof item === "object" && item?.mimeType) || "image/png",
              base64: buf.toString("base64"),
            });
          } catch {}
        }
        return out;
      };
      const fallbackFiles = [];
      if (action === "act" && serializableArgs?.action === "upload_files") {
        fallbackFiles.push(
          ...(Array.isArray(serializableArgs.uploadFiles) &&
          serializableArgs.uploadFiles.length
            ? serializableArgs.uploadFiles
            : serializableArgs.filePaths || []),
        );
      } else {
        if (serializableArgs.startFrameFile)
          fallbackFiles.push(serializableArgs.startFrameFile);
        if (serializableArgs.endFrameFile)
          fallbackFiles.push(serializableArgs.endFrameFile);
        if (Array.isArray(serializableArgs.referenceImages))
          fallbackFiles.push(...serializableArgs.referenceImages);
        if (Array.isArray(serializableArgs.referenceMedia))
          fallbackFiles.push(...serializableArgs.referenceMedia);
      }
      if (fallbackFiles.length) {
        const uploadPayloads = await readPayloadList(fallbackFiles);
        if (uploadPayloads.length) {
          fallbackArgs = { ...serializableArgs, uploadPayloads };
        }
      }
    }
    if (isGeneration || action === "inspect" || action === "act") {
      const jobId = require("node:crypto").randomUUID();
      const defaultMs =
        action === "generateVideo" || action === "generateMusic"
          ? 210000
          : action === "generateImage"
            ? 150000
            : 45000;
      const timeoutMs = Math.max(
        20000,
        Math.min(
          260000,
          (Number(fallbackArgs?.timeoutMs) || defaultMs) + 15000,
        ),
      );
      return await new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingFlowJobs.delete(jobId);
          resolve({
            ok: false,
            code: "timeout",
            message: "Timed out waiting for Google Flow response.",
          });
        }, timeoutMs);
        pendingFlowJobs.set(jobId, { resolve, timer });
        activeClient
          .evaluate(
            `(()=>{const fn=globalThis.__AGFlowImage?.[${JSON.stringify(action)}];if(typeof fn!=='function'){globalThis.__agpaFlowImageResult(JSON.stringify({jobId:${JSON.stringify(jobId)},result:{ok:false,code:'unavailable',message:'Flow UI unavailable.'}}));return false;}Promise.resolve(fn(${JSON.stringify(fallbackArgs)})).then(result=>globalThis.__agpaFlowImageResult(JSON.stringify({jobId:${JSON.stringify(jobId)},result})),err=>globalThis.__agpaFlowImageResult(JSON.stringify({jobId:${JSON.stringify(jobId)},result:{ok:false,code:'operationFailed',message:err?.message||'Flow operation failed.'}})));return true;})()`,
          )
          .catch((err) => {
            const pending = pendingFlowJobs.get(jobId);
            if (pending) {
              pendingFlowJobs.delete(jobId);
              clearTimeout(pending.timer);
              pending.resolve({
                ok: false,
                code: "disconnected",
                message: err?.message || "Antigravity window disconnected.",
              });
            }
          });
      });
    }
    return await activeClient.evaluate(
      `globalThis.__AGFlowImage?.[${JSON.stringify(action)}]?.(${JSON.stringify(serializableArgs)})`,
    );
  } finally {
    if (watchdogTimer) {
      clearInterval(watchdogTimer);
    }
    if (extSignal && onExtAbort) {
      extSignal.removeEventListener("abort", onExtAbort);
    }
    if (jobController) {
      activeFlowControllers.delete(jobController);
    }
    if (isGeneration) {
      activeFlowJobs = Math.max(0, activeFlowJobs - 1);
      if (activeFlowJobs === 0) broadcastFlowProgress({ active: false });
    }
  }
}
const HOT_RELOAD_EXIT_CODE = 75;
async function syncLocalSourceIfPresent() {
  try {
    const bootstrapCore = require("./bootstrap-core.cjs");
    const platformKey =
      platformPaths.platform === "darwin"
        ? "macos"
        : platformPaths.platform === "win32"
          ? "windows"
          : "linux";
    const stateFile = path.join(CONFIG_DIR, "bootstrap-state.json");
    const saved = bootstrapCore.readJsonSafe(stateFile);
    const sourceDir = bootstrapCore.resolveLocalSourceDir({
      configDir: CONFIG_DIR,
      runtimeDir: platformPaths.installDir,
      platformKey,
    });
    if (!sourceDir) {
      return false;
    }
    const decision = bootstrapCore.shouldSyncRuntime({
      sourceDir,
      runtimeDir: platformPaths.installDir,
      stateFile,
      platformKey,
      markerRelPath:
        platformKey === "macos"
          ? "macos/launcher.cjs"
          : platformKey === "windows"
            ? "windows/launcher.cjs"
            : "common/daemon.cjs",
      sourceKind: "source",
    });
    if (!decision.sync) {
      if (saved && saved.sourceDir !== sourceDir) {
        bootstrapCore.writeBootstrapState({
          stateFile,
          sourceDir,
          fingerprint: decision.fingerprint,
          sourceKind: "source",
          platformKey,
        });
      }
      return false;
    }
    bootstrapCore.copyManifestFiles({
      sourceDir,
      runtimeDir: platformPaths.installDir,
      platformKey,
    });
    const fingerprint =
      decision.fingerprint ||
      bootstrapCore.computeSourceFingerprint(sourceDir, platformKey);
    bootstrapCore.writeBootstrapState({
      stateFile,
      sourceDir,
      fingerprint,
      sourceKind: "source",
      platformKey,
    });
    const receiptPath = path.join(
      platformPaths.installDir,
      ".plugin-update-receipt.json",
    );
    if (fs.existsSync(receiptPath)) {
      const nextVer =
        bootstrapCore.readSuiteVersion(platformPaths.installDir) || VERSION;
      await require("./plugin-update-core.cjs")
        .receipt(platformPaths.installDir, platformPaths.platform, nextVer)
        .catch(() => {});
    }
    log("service.hot_reload_synced");
    return true;
  } catch (e) {
    log("service.hot_reload_sync_failed", e);
    return false;
  }
}
async function hotReloadPlugin() {
  if (stopping) return;
  log("service.hot_reloading");
  await syncLocalSourceIfPresent();
  // Preserve open Gemini session, webview, i18n, and active plugin settings page while letting other renderer modules re-inject cleanly.
  const preserveGeminiExpr = `(()=>{if(globalThis.__AGPA_RELOAD_HANDOFF__)return true;globalThis.__AGPA_STARTUP_APPLIED__=true;if(globalThis.__AGSettingsNavigation?.isOpen?.('plugin'))globalThis.__AGPA_RELOAD_SETTINGS_PAGE__='plugin';else if(globalThis.__AGSettingsNavigation?.isOpen?.('computer'))globalThis.__AGPA_RELOAD_SETTINGS_PAGE__='computer';else if(globalThis.__AGSettingsNavigation?.isOpen?.('pet'))globalThis.__AGPA_RELOAD_SETTINGS_PAGE__='pet';else if(globalThis.__AGSettingsNavigation?.isOpen?.('env'))globalThis.__AGPA_RELOAD_SETTINGS_PAGE__='env';const entries=[];for(const key of ['__AGHeaderPlacement','__AGGeminiInline','__AGGeminiSwitch','__AGGeminiOrigin','__AGGeminiSidebar','__AGPAI18n']){const api=globalThis[key];if(!api)continue;const original=api.destroy;const wrapper=function(){};entries.push({api,original,wrapper});api.destroy=wrapper;}const timer=setTimeout(()=>{const h=globalThis.__AGPA_RELOAD_HANDOFF__;if(h?.entries!==entries)return;for(const entry of entries){if(entry?.api&&entry.api.destroy===entry.wrapper)entry.api.destroy=entry.original;}delete globalThis.__AGPA_RELOAD_HANDOFF__;},15000);globalThis.__AGPA_RELOAD_HANDOFF__={entries,timer};return true})()`;
  await Promise.allSettled(
    [...clients.values()].map((c) =>
      c.evaluate(preserveGeminiExpr).catch(() => {}),
    ),
  );
  setTimeout(() => {
    shutdown(HOT_RELOAD_EXIT_CODE).catch(() =>
      process.exit(HOT_RELOAD_EXIT_CODE),
    );
  }, 120);
}
const targetFailBackoff = new Map();
let inFlightUsageAnalytics = null;
let daemonLockPath = "";
let daemonLockHandle = null;
async function acquireDaemonLock() {
  const lockPath = path.join(CONFIG_DIR, "daemon.lock");
  await fsp.mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const handle = await fsp.open(lockPath, "wx", 0o600);
      await handle.writeFile(
        JSON.stringify({ pid: process.pid, at: Date.now() }) + "\n",
      );
      daemonLockPath = lockPath;
      daemonLockHandle = handle;
      return true;
    } catch (err) {
      if (err?.code !== "EEXIST" || attempt === 2) throw err;
      let stale;
      try {
        const stat = await fsp.lstat(lockPath);
        const raw = await fsp.readFile(lockPath, "utf8").catch(() => "");
        if (!raw.trim()) {
          stale = Date.now() - stat.mtimeMs > 5000;
        } else {
          const parsed = JSON.parse(raw);
          const pid = parsed?.pid;
          if (!Number.isInteger(pid) || pid <= 0) {
            stale = true;
          } else if (pid === process.pid) {
            stale = true;
          } else {
            try {
              process.kill(pid, 0);
              return false; // Another live daemon instance owns the lock
            } catch (killErr) {
              if (killErr?.code === "ESRCH") stale = true;
              else return false;
            }
          }
        }
      } catch (readErr) {
        if (readErr?.code === "ENOENT") continue;
        stale = true;
      }
      if (!stale) return false;
      await fsp.rm(lockPath, { force: true }).catch(() => {});
    }
  }
  return false;
}
async function releaseDaemonLock() {
  const h = daemonLockHandle;
  const p = daemonLockPath;
  daemonLockHandle = null;
  daemonLockPath = "";
  if (h) await h.close().catch(() => {});
  if (p) await fsp.rm(p, { force: true }).catch(() => {});
}
async function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  const code =
    typeof exitCode === "number" && Number.isInteger(exitCode) ? exitCode : 0;
  windowPolling.stop();
  clearInterval(maintenanceTimer);
  for (const [id, entry] of pendingFlowJobs) {
    clearTimeout(entry.timer);
    pendingFlowJobs.delete(id);
    entry.resolve({ ok: false, code: "shutdown", message: "Daemon stopping." });
  }
  powerMonitor.stop();
  pluginUpdate?.close();
  clearTimeout(companionBroadcast);
  const bounded = (promise, ms = 2500) =>
    Promise.race([
      Promise.resolve(promise).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, ms).unref?.()),
    ]);
  // Close subsystems in parallel so total shutdown stays well under systemd's 8s TimeoutStopSec.
  await Promise.allSettled([
    bounded(companion?.close(), 2000),
    bounded(flowImage?.close(), 2000),
    bounded(desktopPet?.close(), 1800),
    bounded(writeChain, 2000),
    bounded(
      Promise.allSettled([...clients.values()].map((c) => c.destroy())),
      2500,
    ),
  ]);
  await releaseDaemonLock();
  process.exit(code);
}
const windowPolling = createWindowPolling({
  profileDir: platformPaths.profileDir,
  poll,
});
async function main() {
  if (typeof WebSocket !== "function")
    throw Error("Node.js 22 or newer is required.");
  config = await readConfig();
  await modelPreferences.load().catch((e) => log("models.load_failed", e));
  await workspacePreferences.load();
  await geminiSidebarCache
    .load()
    .catch((e) => log("gemini_sidebar_cache.load_failed", e));
  await pluginControl.load();
  library.setEnabled(
    pluginControl.enabled && workspacePreferences.current().libraryEnabled,
  );
  await desktopIcon.initialize({ suspended: !pluginControl.enabled });
  await syncPlanningRule();
  if (process.argv.includes("--check-config")) {
    console.log(
      JSON.stringify({
        version: VERSION,
        configPath: CONFIG_PATH,
        configuredProjects: Object.keys(config.projects).length,
      }),
    );
    return;
  }
  if (!(await acquireDaemonLock())) {
    log("service.duplicate_instance_exiting");
    return;
  }
  let lastFocusedBrowserWindowId = "";
  const BROWSER_PROBE_CACHE_TTL_MS = 150;
  let browserProbeCache = { at: 0, promise: null, data: null };
  async function getBrowserSessionContext(toolParams) {
    const activeClients = [...clients.values()].filter((c) => c.origin);
    const probeScript = `(() => {
        const generic = /^(Antigravity|Gemini|New Conversation|新建对话|新增對話|发起新对话|發起新對話|新对话|新對話)$/i;
        const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
        const cleanTitle = (value) => String(value || '')
          .replace(/\\s+/g, ' ')
          .replace(/\\s+(?:\\d+\\s*[smhdw]|\\d+\\s*(?:秒|分钟|小时|天)前|刚刚|just now)$/i, '')
          .trim();
        const findReduxStore = () => {
          const seeds = [document.getElementById('root'), document.body, document.querySelector('[data-testid="pane-titlebar-toolbar"]')].filter(Boolean);
          for (const el of seeds) {
            let fKey = null;
            try {
              fKey = Object.keys(el).find((k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'));
            } catch {}
            if (!fKey) continue;
            const queue = [el[fKey]];
            const seen = new Set();
            let visited = 0;
            while (queue.length && visited < 260) {
              const f = queue.shift();
              if (!f || typeof f !== 'object' || seen.has(f)) continue;
              seen.add(f);
              visited++;
              const val = f.memoizedProps?.value;
              if (val && typeof val.store?.getState === 'function') return val.store;
              if (f.memoizedProps?.store && typeof f.memoizedProps.store.getState === 'function') return f.memoizedProps.store;
              if (f.child) queue.push(f.child);
              if (f.sibling) queue.push(f.sibling);
              if (f.return) queue.push(f.return);
            }
          }
          return null;
        };
        const isSummaryRunning = (s) => {
          if (!s || typeof s !== 'object' || s.killed) return false;
          if (s.notFullyIdle === true) return true;
          const st = s.status;
          if (st === 2 || st === 4) return true;
          const str = typeof st === 'string' ? st.toUpperCase() : '';
          return str === 'RUNNING' || str === 'BUSY' || str === 'IN_PROGRESS' || str.includes('RUNNING') || str.includes('BUSY') || str.includes('GENERATING');
        };
        const extractRowInfo = (row) => {
          if (!row) return { id: '', title: '' };
          let rid = row.getAttribute('data-conversation-id') || row.getAttribute('data-id') || row.getAttribute('data-sidebar-row-id') || row.getAttribute('data-cascade-id') || '';
          const link = row.querySelector('a[href*="/c/"]')?.getAttribute('href') || '';
          const match = link.match(/\\/c\\/([a-zA-Z0-9_-]+)/);
          if (!rid && match) rid = match[1];
          const primaryText = row.querySelector('span,p,div')?.textContent || row.textContent || '';
          const candidate = cleanTitle(primaryText);
          const rtitle = candidate && !generic.test(candidate) ? candidate : '';
          return { id: rid, title: rtitle };
        };

        let id = '';
        let title = '';
        const selected = document.querySelector('[data-testid="conversation-row-sidebar"][data-selected="true"], [data-testid*="conversation-item"][data-selected="true"], [data-testid*="conversation-row"][aria-selected="true"]');
        if (selected) {
          const info = extractRowInfo(selected);
          id = info.id;
          title = info.title;
        }
        if (!id) {
          const pathMatch = (location.pathname || '').match(/\\/c\\/([a-zA-Z0-9_-]+)/);
          if (pathMatch) id = pathMatch[1];
        }
        if (!id) {
          const urlMatch = ((location.pathname || '') + ' ' + (location.hash || '') + ' ' + (location.search || '')).match(UUID_RE);
          if (urlMatch) id = urlMatch[0];
        }
        if (!title) {
          const toolbar = document.querySelector('[data-testid="pane-titlebar-toolbar"]');
          const bar = toolbar?.closest('header, [class*="titlebar"], div');
          const heading = bar?.querySelector('h1,h2,h3,[data-testid*="title"],span.truncate');
          const fromBar = cleanTitle(heading?.textContent || '');
          if (fromBar && !generic.test(fromBar)) title = fromBar;
        }
        if (!title) {
          const docTitle = cleanTitle((document.title || '').replace(/\\s*[-—–|·]\\s*Antigravity$/i, ''));
          if (docTitle && !generic.test(docTitle)) title = docTitle;
        }

        const hasStopBtn = Boolean(
          document.querySelector('.agy-stop-button, .agy-stop-and-send-button, [data-testid="chat-composer-stop"], [data-testid="chat-composer-stop-and-send"], [data-testid="input-cancel-button"], [data-testid="stop-button"], button[aria-label="Stop"], button[aria-label="Stopping\\u2026"], button[aria-label="Stop generating"], button[aria-label="Stop generation"], button[aria-label="停止"], button[aria-label="停止生成"], button[aria-label="停止中\\u2026"]')
        );
        const titlesById = {};
        const titleToUniqueId = {};
        const duplicateTitles = new Set();
        const recordTitleId = (t, cid) => {
          if (!t || !cid || !UUID_RE.test(cid)) return;
          if (duplicateTitles.has(t)) return;
          if (titleToUniqueId[t] && titleToUniqueId[t] !== cid) {
            delete titleToUniqueId[t];
            duplicateTitles.add(t);
          } else {
            titleToUniqueId[t] = cid;
          }
        };
        const parentById = {};
        const runningMap = new Map();
        let selectedRunning = null;
        let resolveRootId = (cid) => cid;

        try {
          const store = findReduxStore();
          const summaries = store?.getState?.()?.trajectorySummaries?.summaries;
          if (summaries && typeof summaries === 'object') {
            resolveRootId = (cid) => {
              let cur = cid;
              const seen = new Set();
              while (cur && !seen.has(cur)) {
                seen.add(cur);
                const p = summaries[cur]?.trajectoryMetadata?.parentConversationId;
                if (p && typeof p === 'string' && summaries[p]) {
                  cur = p;
                } else {
                  break;
                }
              }
              return cur;
            };
            for (const [cid, s] of Object.entries(summaries)) {
              if (!s || typeof s !== 'object') continue;
              const rootId = resolveRootId(cid);
              if (rootId && rootId !== cid) parentById[cid] = rootId;
              const rawSummary = cleanTitle(s.summary || '');
              if (rawSummary && !generic.test(rawSummary)) {
                titlesById[cid] = rawSummary;
                if (rootId === cid) recordTitleId(rawSummary, rootId);
              }
              if (isSummaryRunning(s)) {
                const targetId = rootId || cid;
                const rootSummary = summaries[targetId];
                const targetTitle = cleanTitle(rootSummary?.summary || s.summary || '');
                const ts = Date.parse(s.lastModifiedTime || s.updatedAt || rootSummary?.lastModifiedTime || '') || 0;
                const prev = runningMap.get(targetId);
                if (!prev || ts >= prev.updatedAt) {
                  runningMap.set(targetId, {
                    id: targetId,
                    title: targetTitle && !generic.test(targetTitle) ? targetTitle : (prev?.title || ''),
                    updatedAt: ts,
                  });
                }
              }
            }
            if (!id && title && titleToUniqueId[title]) {
              id = titleToUniqueId[title];
            }
            if (id && summaries[id]) {
              const rootSelectedId = resolveRootId(id);
              id = rootSelectedId;
              selectedRunning = runningMap.has(rootSelectedId) || isSummaryRunning(summaries[id]) || hasStopBtn;
              if (!title && titlesById[rootSelectedId]) title = titlesById[rootSelectedId];
            } else if (id) {
              id = resolveRootId(id);
              selectedRunning = hasStopBtn;
            }
          }
        } catch {}

        // DOM sidebar fallback: capture running spinners even if Redux store shape changed,
        // normalizing IDs through resolveRootId / unique title map to avoid duplicate keys.
        const rows = [...document.querySelectorAll('[data-testid="conversation-row-sidebar"], [data-testid*="conversation-item"], [data-testid*="conversation-row"]')];
        for (const row of rows) {
          const info = extractRowInfo(row);
          const resolvedId = info.id ? resolveRootId(info.id) : (info.title && titleToUniqueId[info.title] ? titleToUniqueId[info.title] : '');
          if (resolvedId && info.title && !titlesById[resolvedId]) titlesById[resolvedId] = info.title;
          if (row === selected && !id && resolvedId) id = resolvedId;
          const html = row.innerHTML || '';
          const rowRunning = /animate-spin|progress_activity|data-testid="[^"]*running|data-testid="[^"]*spinner|data-status="running"/i.test(html);
          if (rowRunning) {
            const key = resolvedId || info.title;
            if (key && !runningMap.has(key)) {
              runningMap.set(key, {
                id: resolvedId,
                title: info.title || (resolvedId ? (titlesById[resolvedId] || '') : ''),
                updatedAt: 0,
              });
            }
            if (row === selected) selectedRunning = true;
          } else if (row === selected && selectedRunning === null) {
            selectedRunning = hasStopBtn;
          }
        }
        if (selectedRunning === null && (id || title)) {
          selectedRunning = hasStopBtn;
        }

        return JSON.stringify({
          id,
          title,
          selectedRunning,
          running: [...runningMap.values()],
          titlesById,
          parentById,
          focused: typeof document.hasFocus === 'function' ? document.hasFocus() : false,
          visible: document.visibilityState !== 'hidden',
        });
      })()`;

    const fetchProbeState = async () => {
      const snapshots = activeClients.length
        ? await Promise.all(
            activeClients.map(async (c) => {
              try {
                const raw = await c.evaluate(probeScript);
                if (typeof raw !== "string") return null;
                const parsed = JSON.parse(raw);
                return {
                  windowId: String(c.id || ""),
                  id: typeof parsed?.id === "string" ? parsed.id : "",
                  title: typeof parsed?.title === "string" ? parsed.title : "",
                  selectedRunning:
                    typeof parsed?.selectedRunning === "boolean"
                      ? parsed.selectedRunning
                      : null,
                  running: Array.isArray(parsed?.running) ? parsed.running : [],
                  titlesById:
                    parsed?.titlesById && typeof parsed.titlesById === "object"
                      ? parsed.titlesById
                      : {},
                  parentById:
                    parsed?.parentById && typeof parsed.parentById === "object"
                      ? parsed.parentById
                      : {},
                  focused: parsed?.focused === true,
                  visible: parsed?.visible !== false && !c.hidden,
                };
              } catch {
                return null;
              }
            }),
          )
        : [];
      const valid = snapshots.filter(Boolean);
      const titlesById = Object.create(null);
      const parentById = Object.create(null);
      for (const snap of valid) {
        Object.assign(titlesById, snap.titlesById);
        Object.assign(parentById, snap.parentById);
      }
      const canonicalId = (rawId) => {
        let cur = String(rawId || "").trim();
        const seen = new Set();
        while (cur && parentById[cur] && !seen.has(cur)) {
          seen.add(cur);
          cur = parentById[cur];
        }
        return cur;
      };
      const mergedRunningMap = new Map();
      for (const snap of valid) {
        for (const r of snap.running) {
          const cid = canonicalId(r?.id);
          const title = String(
            r?.title || (cid ? titlesById[cid] : "") || "",
          ).trim();
          const key = cid || title;
          if (!key) continue;
          const prev = mergedRunningMap.get(key);
          const updatedAt = Number(r?.updatedAt) || 0;
          if (!prev || updatedAt > prev.updatedAt || (!prev.title && title)) {
            mergedRunningMap.set(key, {
              id: cid || prev?.id || "",
              title: title || prev?.title || "",
              updatedAt: Math.max(updatedAt, prev?.updatedAt || 0),
            });
          }
        }
      }
      const mergedRunning = [...mergedRunningMap.values()].sort(
        (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
      );
      const pickedRaw = valid.length
        ? valid.find((s) => s.focused) ||
          valid.find(
            (s) =>
              lastFocusedBrowserWindowId &&
              s.windowId === lastFocusedBrowserWindowId &&
              s.visible,
          ) ||
          valid.find((s) => s.visible && (s.id || s.title)) ||
          valid.find((s) => s.visible) ||
          valid[0]
        : {
            id: "",
            title: "",
            windowId: "",
            focused: false,
            selectedRunning: null,
          };
      const picked = {
        ...pickedRaw,
        id: canonicalId(pickedRaw.id),
      };
      if (picked.focused && picked.windowId) {
        lastFocusedBrowserWindowId = picked.windowId;
      }
      return {
        titlesById,
        parentById,
        canonicalId,
        mergedRunningMap,
        mergedRunning,
        picked,
      };
    };

    const nowMs = Date.now();
    let probeData;
    if (
      browserProbeCache.data &&
      nowMs - browserProbeCache.at < BROWSER_PROBE_CACHE_TTL_MS
    ) {
      probeData = browserProbeCache.data;
    } else if (browserProbeCache.promise) {
      probeData = await browserProbeCache.promise;
    } else {
      const p = fetchProbeState().then(
        (data) => {
          browserProbeCache = { at: Date.now(), promise: null, data };
          return data;
        },
        (err) => {
          browserProbeCache.promise = null;
          throw err;
        },
      );
      browserProbeCache.promise = p;
      probeData = await p;
    }
    const { titlesById, canonicalId, mergedRunningMap, mergedRunning, picked } =
      probeData;

    // Tier 1: Asynchronous transcript fingerprint of an active/pending antigravity-plugin-browser MCP call.
    // Only authoritative (unique + strong) hits override UI selection; ambiguous hits defer to companion heuristics.
    let transcriptHit = null;
    try {
      transcriptHit =
        await transcriptReader.findActiveBrowserCallConversationAsync(
          toolParams,
        );
    } catch {}
    if (transcriptHit?.conversationId && transcriptHit.authoritative) {
      const rawHitId = transcriptHit.conversationId;
      const rootHitId = canonicalId(rawHitId);
      const hitTitle =
        titlesById[rootHitId] ||
        titlesById[rawHitId] ||
        mergedRunningMap.get(rootHitId)?.title ||
        (rootHitId === picked.id ? picked.title : "");
      return {
        id: rootHitId,
        title: hitTitle,
        windowId: picked.windowId,
        matchedByTranscript: true,
        transcriptAuthoritative: true,
        selectedRunning: picked.selectedRunning,
        running: mergedRunning,
      };
    }

    return {
      id: picked.id,
      title: picked.title,
      windowId: picked.windowId,
      matchedByTranscript: false,
      transcriptAuthoritative: false,
      selectedRunning: picked.selectedRunning,
      running: mergedRunning,
    };
  }
  companion = await require("./companion.cjs").createCompanion({
    getSessionContext: getBrowserSessionContext,
    onChange: () => {
      if (companionBroadcast) return;
      companionBroadcast = setTimeout(async () => {
        companionBroadcast = null;
        if (stopping) return;
        try {
          const next = await companionState();
          for (const c of clients.values())
            if (c.origin)
              c.evaluate(
                `globalThis.__AGCompanion?.receive(${JSON.stringify(next)})`,
              ).catch(() => {});
        } catch {}
      }, 40);
    },
  });
  flowImage = await require("./flow-image.cjs")
    .createFlowImageManager({
      invokeRenderer: invokeFlowRenderer,
      cancelRenderer: (reason) =>
        cancelActiveFlowJob(reason || "mcp_cancelled"),
      onChange: () => {
        for (const c of clients.values())
          if (c.origin) c.updateAppState().catch(() => {});
      },
    })
    .catch((e) => {
      log("flow_image.init_failed", e);
      return null;
    });
  pluginUpdate = require("./plugin-update.cjs").createUpdater({
    canApply: async (manual) => {
      if (
        !pluginControl.enabled ||
        pluginControl.busy ||
        (await computerUse.status()).operation
      )
        return false;
      for (const c of clients.values()) {
        const selector =
          "[data-agpa-editor],.agpa-overlay,dialog[open],[data-agpa-library]:not([hidden])" +
          (manual
            ? ""
            : ",[data-testid=settings-nav-item-App],[data-testid=settings-nav-item-General]");
        if (
          await c
            .evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)
            .catch(() => true)
        )
          return false;
      }
      return true;
    },
  });
  await pluginUpdate.initialize();
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  process.on("message", (msg) => {
    if (msg === "shutdown" || msg?.type === "shutdown") shutdown(0);
  });
  if (process.stdin && !process.stdin.isTTY) {
    let stdinIsPipe = false;
    try {
      const st = fs.fstatSync(0);
      stdinIsPipe = st.isFIFO() || st.isSocket();
    } catch {}
    let stdinBuf = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      stdinBuf = (stdinBuf + chunk).slice(-128);
      if (/\bshutdown\b/i.test(stdinBuf)) shutdown(0);
    });
    if (stdinIsPipe) {
      // Launcher owns the stdin pipe; EOF means launcher died -> exit cleanly to prevent orphan daemons.
      process.stdin.on("end", () => shutdown(0));
    }
    process.stdin.on("error", () => {});
    process.stdin.unref?.();
  }
  log("service.started");
  await windowPolling.start();
  await pluginUpdate.ready();
  powerMonitor.start();
  if (pluginControl.enabled) {
    void syncThemePackState();
    void desktopPet.syncFromPrefs().catch((e) => log("pet.init_failed", e));
    pluginUpdate.start();
    pluginUpdate
      .status()
      .then(({ automatic }) => {
        if (automatic && !stopping && pluginControl.enabled)
          return computerUse.alignInstalledDriver();
      })
      .catch((error) => log("computer_use.driver_alignment_failed", error));
  }
  runDiskMaintenance().catch(() => {});
  maintenanceTimer = setInterval(() => {
    runDiskMaintenance().catch(() => {});
  }, DISK_MAINTENANCE_INTERVAL_MS);
  maintenanceTimer.unref?.();
  if (legacyBootstrap)
    require("./migration.cjs")
      .defer()
      .catch((e) => log("migration.pending", e));
}
module.exports = { Client };
if (require.main === module)
  main().catch((error) => {
    diagnostic("error", "service.start_failed", error);
    process.exitCode = 1;
  });
