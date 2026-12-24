"use strict";
// Executed once in the app's native Electron process, with the existing Tray (if any) as `this`.
// The inspector is closed after setup. Remote webpages receive no API or credentials.
function installNativeController(options) {
  const load = process.mainModule.require.bind(process.mainModule);
  const fs = load("node:fs"),
    path = load("node:path");
  const { app, BrowserWindow, nativeImage, shell } = load("electron");
  const tray = this && typeof this.setImage === "function" ? this : null;
  globalThis.__AGPAMacOSNativeIcons__?.destroy();
  const originalCandidates = [
    path.join(process.resourcesPath, "app.asar", "icon.png"),
    options.antigravityPng,
  ].filter(Boolean);
  let original = null;
  for (const candidate of originalCandidates) {
    const img = nativeImage.createFromPath(candidate);
    if (!img.isEmpty()) {
      original = img;
      break;
    }
  }
  const gemini = nativeImage.createFromPath(options.geminiPng);
  if (!original || original.isEmpty() || gemini.isEmpty())
    throw Error("Application icons are unavailable.");
  function toMacTemplate(img, size = 18) {
    const px = size * 2;
    const resized = img.resize({ width: px, height: px, quality: "best" });
    if (
      typeof resized.toBitmap === "function" &&
      typeof nativeImage.createFromBitmap === "function"
    ) {
      const bitmap = Buffer.from(resized.toBitmap());
      for (let i = 0; i < bitmap.length; i += 4) {
        bitmap[i] = 0;
        bitmap[i + 1] = 0;
        bitmap[i + 2] = 0;
      }
      const out = nativeImage.createFromBitmap(bitmap, {
        width: px,
        height: px,
        scaleFactor: 2,
      });
      if (typeof out.setTemplateImage === "function")
        out.setTemplateImage(true);
      return out;
    }
    const fallback = img.resize({ width: size, height: size });
    if (typeof fallback.setTemplateImage === "function")
      fallback.setTemplateImage(true);
    return fallback;
  }
  const nativeTrayPath = path.join(
    process.resourcesPath,
    "app.asar",
    "trayTemplate.png",
  );
  let trayOriginal = nativeImage.createFromPath(nativeTrayPath);
  if (!trayOriginal || trayOriginal.isEmpty()) {
    trayOriginal = toMacTemplate(original, 18);
  } else if (typeof trayOriginal.setTemplateImage === "function") {
    trayOriginal.setTemplateImage(true);
  }
  const trayGemini = toMacTemplate(gemini, 18);
  let stopped = false,
    choice = "antigravity",
    restore = false,
    inspectorClosed = false,
    lastError = null;
  function receipt() {
    const value = {
      version: 1,
      pid: process.pid,
      active: !stopped && !lastError,
      choice,
      dock: !!app.dock && typeof app.dock.setIcon === "function",
      tray: !!tray && !tray.isDestroyed(),
      nonce: options.nonce,
      inspectorPort: options.inspectorPort,
      updatedAt: Date.now(),
      inspectorClosed,
      controllerSha256: options.controllerSha256 || null,
      flowWindowSupported: typeof BrowserWindow === "function",
    };
    const temp = options.statusFile + ".tmp";
    try {
      fs.writeFileSync(temp, JSON.stringify(value));
      fs.renameSync(temp, options.statusFile);
    } catch {
      try {
        fs.unlinkSync(temp);
      } catch {}
    }
    return value;
  }
  function applyIcons() {
    const target = choice === "gemini" ? gemini : original;
    if (app.dock && typeof app.dock.setIcon === "function")
      app.dock.setIcon(target);
    if (tray && !tray.isDestroyed())
      tray.setImage(choice === "gemini" ? trayGemini : trayOriginal);
  }
  function apply() {
    if (stopped) return;
    try {
      if (fs.statSync(options.requestFile).size > 2048) return;
      const data = JSON.parse(fs.readFileSync(options.requestFile, "utf8"));
      if (data.version !== 1 || !["antigravity", "gemini"].includes(data.choice))
        return;
      choice = data.choice;
      restore = data.restore === true;
      applyIcons();
      lastError = null;
      receipt();
      if (restore) controller.destroy();
    } catch (error) {
      if (error.code !== "ENOENT") {
        lastError = "native-icon-update-failed";
        receipt();
      }
    }
  }
  let lastFlowSeq = 0,
    flowJobActive = false,
    appQuitting = false;
  const FLOW_HIDDEN_IDLE_CLOSE_MS = 5 * 60 * 1000;
  const flowSlots = {
    flow: {
      key: "flow",
      defaultUrl: "https://flow.google.com/",
      title: "Google Flow",
      win: null,
      jobActive: false,
      forceClosing: false,
      idleTimer: null,
    },
    flowmusic: {
      key: "flowmusic",
      defaultUrl: "https://www.flowmusic.app/",
      title: "Google Flow Music",
      win: null,
      jobActive: false,
      forceClosing: false,
      idleTimer: null,
    },
  };
  function resolveFlowSlot(rawSlot, rawUrl) {
    if (rawSlot === "flowmusic") return flowSlots.flowmusic;
    if (rawSlot === "flow") return flowSlots.flow;
    try {
      const u = new URL(String(rawUrl || ""));
      if (
        [
          "https://www.flowmusic.app",
          "https://flowmusic.app",
          "https://flowmusic.google",
        ].includes(u.origin)
      ) {
        return flowSlots.flowmusic;
      }
    } catch {}
    return flowSlots.flow;
  }
  function recomputeFlowJobActive() {
    flowJobActive = Boolean(
      flowSlots.flow.jobActive || flowSlots.flowmusic.jobActive,
    );
  }
  function clearFlowIdleTimer(slot = flowSlots.flow) {
    if (slot.idleTimer) {
      clearTimeout(slot.idleTimer);
      slot.idleTimer = null;
    }
  }
  function scheduleFlowIdleCloseIfNeeded(slot = flowSlots.flow) {
    clearFlowIdleTimer(slot);
    if (
      !stopped &&
      !slot.jobActive &&
      slot.win &&
      !slot.win.isDestroyed() &&
      !slot.win.isVisible()
    ) {
      slot.idleTimer = setTimeout(() => {
        slot.idleTimer = null;
        if (
          !stopped &&
          !slot.jobActive &&
          slot.win &&
          !slot.win.isDestroyed() &&
          !slot.win.isVisible()
        ) {
          forceCloseFlowWindow(slot.key);
        }
      }, FLOW_HIDDEN_IDLE_CLOSE_MS);
      slot.idleTimer.unref?.();
    }
  }
  const onBeforeQuit = () => {
    appQuitting = true;
    for (const s of Object.values(flowSlots)) {
      s.jobActive = false;
      clearFlowIdleTimer(s);
    }
    recomputeFlowJobActive();
  };
  function forceCloseFlowWindow(slotKey) {
    const targets =
      slotKey && flowSlots[slotKey]
        ? [flowSlots[slotKey]]
        : Object.values(flowSlots);
    for (const slot of targets) {
      clearFlowIdleTimer(slot);
      slot.jobActive = false;
      slot.forceClosing = true;
      try {
        if (slot.win && !slot.win.isDestroyed()) {
          slot.win.destroy();
        }
      } catch {
        try {
          if (slot.win && !slot.win.isDestroyed()) slot.win.close();
        } catch {}
      } finally {
        slot.win = null;
        slot.forceClosing = false;
      }
    }
    recomputeFlowJobActive();
    writeFlowStatus();
  }
  function syncFlowAudioMute(slot) {
    const targets = slot ? [slot] : Object.values(flowSlots);
    for (const s of targets) {
      try {
        if (s.win && !s.win.isDestroyed() && s.win.webContents) {
          const shouldMute = !s.win.isVisible() || Boolean(s.win.isMinimized?.());
          s.win.webContents.setAudioMuted(shouldMute);
        }
      } catch {}
    }
  }
  function snapshotSlotStatus(slot) {
    const alive = !!slot.win && !slot.win.isDestroyed();
    return {
      open: alive,
      visible: alive ? !!slot.win.isVisible() : false,
      muted: alive ? Boolean(slot.win.webContents?.isAudioMuted?.()) : true,
      busy: Boolean(slot.jobActive),
      url: alive ? slot.win.webContents?.getURL?.() || "" : "",
    };
  }
  function writeFlowStatus() {
    if (!options.flowStatusFile) return;
    const flowSt = snapshotSlotStatus(flowSlots.flow);
    const musicSt = snapshotSlotStatus(flowSlots.flowmusic);
    const primary = flowSt.open ? flowSt : musicSt.open ? musicSt : flowSt;
    const payload = {
      version: 1,
      pid: process.pid,
      open: flowSt.open || musicSt.open,
      visible: flowSt.visible || musicSt.visible,
      muted: primary.muted,
      busy: flowJobActive,
      url: primary.url,
      slots: {
        flow: flowSt,
        flowmusic: musicSt,
      },
      seq: lastFlowSeq,
      updatedAt: Date.now(),
    };
    const temp = options.flowStatusFile + ".tmp";
    try {
      fs.mkdirSync(path.dirname(options.flowStatusFile), {
        recursive: true,
        mode: 0o700,
      });
      fs.writeFileSync(temp, JSON.stringify(payload));
      fs.renameSync(temp, options.flowStatusFile);
    } catch {
      try {
        fs.unlinkSync(temp);
      } catch {}
    }
  }
  function allowedFlowUrl(raw, fallback = "https://flow.google.com/") {
    try {
      const u = new URL(String(raw || ""));
      return [
        "https://flow.google.com",
        "https://labs.google",
        "https://www.flowmusic.app",
        "https://flowmusic.app",
        "https://flowmusic.google",
      ].includes(u.origin)
        ? u.href
        : fallback;
    } catch {
      return fallback;
    }
  }
  function flowPartition() {
    try {
      const m = String(app.getVersion?.() || "").match(/^(\d+)\.(\d+)/);
      if (m) {
        const major = Number(m[1]),
          minor = Number(m[2]);
        if (major > 2 || (major === 2 && minor >= 40)) {
          return "persist:hub-browser-agpa-gemini";
        }
      }
    } catch {}
    return "persist:agpa-gemini";
  }
  function ensureFlowWindow(url, show, slotKey) {
    const slot = resolveFlowSlot(slotKey, url);
    if (slot.win && !slot.win.isDestroyed()) {
      if (show) {
        if (slot.win.isMinimized?.()) slot.win.restore();
        slot.win.show();
        slot.win.focus();
      }
      syncFlowAudioMute(slot);
      writeFlowStatus();
      return slot.win;
    }
    const flowWin = new BrowserWindow({
      width: 1200,
      height: 820,
      show: !!show,
      title: slot.title,
      autoHideMenuBar: true,
      webPreferences: {
        partition: flowPartition(),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    });
    slot.win = flowWin;
    try {
      flowWin.webContents?.setAudioMuted?.(!show);
    } catch {}
    flowWin.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
      try {
        const u = new URL(nextUrl);
        if (
          [
            "https://flow.google.com",
            "https://labs.google",
            "https://www.flowmusic.app",
            "https://flowmusic.app",
            "https://flowmusic.google",
            "https://accounts.google.com",
            "https://consent.google.com",
          ].includes(u.origin)
        ) {
          flowWin?.loadURL(u.href);
        } else if (["https:", "http:"].includes(u.protocol)) {
          shell?.openExternal?.(u.href);
        }
      } catch {}
      return { action: "deny" };
    });
    flowWin.on("show", () => {
      clearFlowIdleTimer(slot);
      syncFlowAudioMute(slot);
      writeFlowStatus();
    });
    flowWin.on("hide", () => {
      syncFlowAudioMute(slot);
      writeFlowStatus();
      scheduleFlowIdleCloseIfNeeded(slot);
    });
    flowWin.on("minimize", () => {
      syncFlowAudioMute(slot);
      writeFlowStatus();
    });
    flowWin.on("restore", () => {
      syncFlowAudioMute(slot);
      writeFlowStatus();
    });
    flowWin.on("close", (e) => {
      if (!stopped && !slot.forceClosing && !appQuitting) {
        e.preventDefault();
        flowWin?.hide();
        syncFlowAudioMute(slot);
        writeFlowStatus();
        scheduleFlowIdleCloseIfNeeded(slot);
      }
    });
    flowWin.on("closed", () => {
      clearFlowIdleTimer(slot);
      if (slot.win === flowWin) slot.win = null;
      slot.forceClosing = false;
      writeFlowStatus();
    });
    flowWin.webContents.on("did-navigate", writeFlowStatus);
    flowWin.webContents.on("did-navigate-in-page", writeFlowStatus);
    flowWin.loadURL(allowedFlowUrl(url, slot.defaultUrl));
    if (show) flowWin.focus();
    writeFlowStatus();
    return flowWin;
  }
  function executeOneFlowCmd(data) {
    if (
      !data ||
      !Number.isSafeInteger(data.seq) ||
      data.seq <= lastFlowSeq
    ) {
      return;
    }
    lastFlowSeq = data.seq;
    const explicitSlot =
      data.slot === "flow" || data.slot === "flowmusic" ? data.slot : "";
    const slot = resolveFlowSlot(explicitSlot, data.url);
    if (typeof data.busy === "boolean") {
      slot.jobActive = data.busy;
      recomputeFlowJobActive();
      if (slot.jobActive) clearFlowIdleTimer(slot);
      else scheduleFlowIdleCloseIfNeeded(slot);
    }
    if (data.action === "open") {
      if (explicitSlot) ensureFlowWindow(data.url, data.show === true, explicitSlot);
      else ensureFlowWindow(data.url, data.show === true);
    } else if (data.action === "show") {
      if (explicitSlot) {
        ensureFlowWindow(data.url, true, explicitSlot);
      } else {
        const targetSlot =
          flowSlots.flow.win && !flowSlots.flow.win.isDestroyed()
            ? flowSlots.flow
            : flowSlots.flowmusic.win && !flowSlots.flowmusic.win.isDestroyed()
              ? flowSlots.flowmusic
              : slot;
        ensureFlowWindow(data.url || targetSlot.defaultUrl, true, targetSlot.key);
      }
    } else if (data.action === "hide") {
      const hideTargets = explicitSlot ? [slot] : Object.values(flowSlots);
      for (const s of hideTargets) {
        if (s.win && !s.win.isDestroyed()) s.win.hide();
        syncFlowAudioMute(s);
        scheduleFlowIdleCloseIfNeeded(s);
      }
      writeFlowStatus();
    } else if (data.action === "setBusy") {
      slot.jobActive = Boolean(data.busy);
      recomputeFlowJobActive();
      writeFlowStatus();
      if (slot.jobActive) clearFlowIdleTimer(slot);
      else scheduleFlowIdleCloseIfNeeded(slot);
    } else if (data.action === "close") {
      forceCloseFlowWindow(explicitSlot || undefined);
    } else if (data.action === "navigate") {
      const win = ensureFlowWindow(data.url, data.show === true, slot.key);
      win.loadURL(allowedFlowUrl(data.url, slot.defaultUrl));
    }
  }
  function applyFlowRequest() {
    if (stopped || !options.flowRequestFile) return;
    try {
      if (fs.statSync(options.flowRequestFile).size > 16384) return;
      const data = JSON.parse(fs.readFileSync(options.flowRequestFile, "utf8"));
      if (data?.version !== 1) return;
      if (Array.isArray(data.commands) && data.commands.length) {
        const ordered = [...data.commands]
          .filter((c) => Number.isSafeInteger(c?.seq) && c.seq > lastFlowSeq)
          .sort((a, b) => a.seq - b.seq);
        for (const cmd of ordered) executeOneFlowCmd(cmd);
        return;
      }
      executeOneFlowCmd(data);
    } catch {}
  }
  const heartbeat = setInterval(receipt, 5000);
  heartbeat.unref();
  const controller = (globalThis.__AGPAMacOSNativeIcons__ = {
    destroy() {
      stopped = true;
      clearInterval(heartbeat);
      fs.unwatchFile(options.requestFile, apply);
      if (options.flowRequestFile)
        fs.unwatchFile(options.flowRequestFile, applyFlowRequest);
      app.removeListener?.("before-quit", onBeforeQuit);
      forceCloseFlowWindow();
      if (app.dock && typeof app.dock.setIcon === "function")
        app.dock.setIcon(original);
      if (tray && !tray.isDestroyed()) tray.setImage(trayOriginal);
      receipt();
      delete globalThis.__AGPAMacOSNativeIcons__;
    },
    markInspectorClosed() {
      inspectorClosed = true;
      receipt();
    },
  });
  app.on?.("before-quit", onBeforeQuit);
  fs.watchFile(options.requestFile, { interval: 400, persistent: false }, apply);
  if (options.flowRequestFile) {
    fs.watchFile(
      options.flowRequestFile,
      { interval: 250, persistent: false },
      applyFlowRequest,
    );
    writeFlowStatus();
  }
  apply();
  return receipt();
}
module.exports = { installNativeController };
