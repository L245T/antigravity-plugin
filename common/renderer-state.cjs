"use strict";

// Serialized into the main renderer. Keep this probe read-only and self-contained.
function readRendererState() {
  if (
    globalThis.top !== globalThis ||
    // WebContentsView tabs also appear as page targets, including localhost sites.
    typeof globalThis.electronNative?.executeJavaScriptInIsolatedWorld !==
      "function" ||
    !/^https?:\/\/127\.0\.0\.1:\d+$/.test(location.origin)
  )
    return null;
  // Reject arbitrary localhost web pages that define a plain JS stub on window.electronNative:
  // Electron's contextBridge.exposeInMainWorld freezes the exposed bridge object and wraps functions natively.
  const bridgeObj = globalThis.electronNative;
  const bridgeFnSrc = (() => {
    try {
      return Function.prototype.toString.call(
        bridgeObj.executeJavaScriptInIsolatedWorld,
      );
    } catch {
      return "";
    }
  })();
  const hasNativeBridgeShape =
    Object.isFrozen(bridgeObj) || /\[native code\]/.test(bridgeFnSrc);
  const hostAnchorCount = [
    "[data-testid=settings-button]",
    "[data-testid=sidebar-toggle]",
    "[data-testid=titlebar-more-actions]",
    "[data-testid=pane-titlebar-toolbar]",
  ].reduce((acc, sel) => acc + (document.querySelector(sel) ? 1 : 0), 0);
  if (!hasNativeBridgeShape && hostAnchorCount < 2) return null;

  let guestId = null;
  try {
    guestId =
      document
        .querySelector(
          "[data-agpa-gemini] :is(webview,[data-agpa-gemini-view])",
        )
        ?.getWebContentsId?.() || null;
  } catch {
    // Electron does not expose a guest ID until the webview/view is attached.
  }
  const signature = [
    "[data-testid=settings-button]",
    "[data-testid=sidebar-toggle]",
    "[data-testid=titlebar-more-actions]",
    "[data-testid=pane-titlebar-toolbar]",
    "[data-testid=settings-nav-item-App],[data-testid=settings-nav-item-General]",
    "#agpa-styles",
    "#agpa-app-settings-styles",
  ]
    .map((selector) => Number(!!document.querySelector(selector)))
    .join("");
  return {
    origin: location.origin,
    hidden: document.hidden,
    guestId,
    signature,
    language: globalThis.__AGPAI18n?.language || null,
    activeContextKey: globalThis.__AGContextBudget?.getActiveKey?.() || null,
    shortcutRules: globalThis.__AGPAShortcutRules?.version,
    regionFilter: globalThis.__AGPAAffectsRegion?.version,
    sidebarLayout: globalThis.__AGPASidebarLayoutVersion,
    nativeMcp: !!globalThis.__AGNativeMcp,
    switchStylesVersion: document
      .getElementById("agpa-gemini-styles")
      ?.getAttribute("data-version"),
    chromeVersion: document
      .getElementById("agpa-window-chrome-styles")
      ?.getAttribute("data-version"),
    versions: {
      appearance: globalThis.__AGProjectAppearance?.version,
      projectPresentation: globalThis.__AGProjectPresentation?.version,
      i18n: globalThis.__AGPAI18n?.version,
      nativeI18n: globalThis.__AGPANativeI18n?.version,
      updates: globalThis.__AGPluginUpdates?.version,
      geminiSwitch: globalThis.__AGGeminiSwitch?.version,
      headerPlacement: globalThis.__AGHeaderPlacement?.version,
      inline: globalThis.__AGGeminiInline?.version,
      geminiOrigin: globalThis.__AGGeminiOrigin?.version,
      geminiSidebar: globalThis.__AGGeminiSidebar?.version,
      flowImage: globalThis.__AGFlowImage?.version,
      settings: globalThis.__AGAppSettings?.version,
      shortcuts: globalThis.__AGShortcuts?.version,
      nativeWorkarounds: globalThis.__AGNativeWorkarounds?.version,
      settingsNavigation: globalThis.__AGSettingsNavigation?.version,
      computerUse: globalThis.__AGComputerUse?.version,
      envSetup: globalThis.__AGEnvSetup?.version,
      models: globalThis.__AGModelUI?.version,
      modelControls: globalThis.__AGModelControls?.version,
      contextBudget: globalThis.__AGContextBudget?.version,
      teamworkBadge: globalThis.__AGTeamworkBadge?.version,
      companion: globalThis.__AGCompanion?.version,
      workspace: globalThis.__AGWorkspace?.version,
      rightPanel: globalThis.__AGRightPanel?.version,
      library: globalThis.__AGLibrary?.version,
      usageDashboard: globalThis.__AGUsageDashboard?.version,
      googleGlow: globalThis.__AGGoogleGlow?.version,
    },
  };
}

// A toolbar or dialog can be replaced as a whole, including its parent.
// Inspect only the changed subtrees, never the entire chat transcript.
function affectsRegion(records, selector) {
  function containsRegion(nodes) {
    for (const node of nodes) {
      if (
        node.nodeType === 1 &&
        (node.matches(selector) ||
          (node.firstElementChild && node.querySelector(selector)))
      )
        return true;
    }
    return false;
  }
  return records.some(
    ({ target, addedNodes, removedNodes }) =>
      (target.nodeType === 1 ? target : target.parentElement)?.closest(
        selector,
      ) ||
      containsRegion(addedNodes) ||
      containsRegion(removedNodes),
  );
}

const regionFilterVersion = 1;
module.exports = {
  rendererProbe: `(${readRendererState.toString()})()`,
  regionFilterVersion,
  installRegionFilter: `globalThis.__AGPAAffectsRegion=Object.assign(${affectsRegion.toString()},{version:${regionFilterVersion}});true`,
};
