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
  let flowWin = null,
    lastFlowSeq = 0;
  function writeFlowStatus() {
    if (!options.flowStatusFile) return;
    const alive = !!flowWin && !flowWin.isDestroyed();
    const payload = {
      version: 1,
      pid: process.pid,
      open: alive,
      visible: alive ? !!flowWin.isVisible() : false,
      url: alive ? flowWin.webContents?.getURL?.() || "" : "",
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
  function allowedFlowUrl(raw) {
    try {
      const u = new URL(String(raw || ""));
      return ["https://flow.google.com", "https://labs.google"].includes(
        u.origin,
      )
        ? u.href
        : "https://flow.google.com/";
    } catch {
      return "https://flow.google.com/";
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
  function ensureFlowWindow(url, show) {
    if (flowWin && !flowWin.isDestroyed()) {
      if (show) {
        if (flowWin.isMinimized?.()) flowWin.restore();
        flowWin.show();
        flowWin.focus();
      }
      writeFlowStatus();
      return flowWin;
    }
    flowWin = new BrowserWindow({
      width: 1200,
      height: 820,
      show: !!show,
      title: "Google Flow",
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
    flowWin.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
      try {
        const u = new URL(nextUrl);
        if (
          [
            "https://flow.google.com",
            "https://labs.google",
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
    flowWin.on("show", writeFlowStatus);
    flowWin.on("hide", writeFlowStatus);
    flowWin.on("closed", () => {
      flowWin = null;
      writeFlowStatus();
    });
    flowWin.webContents.on("did-navigate", writeFlowStatus);
    flowWin.webContents.on("did-navigate-in-page", writeFlowStatus);
    flowWin.loadURL(allowedFlowUrl(url));
    if (show) flowWin.focus();
    writeFlowStatus();
    return flowWin;
  }
  function applyFlowRequest() {
    if (stopped || !options.flowRequestFile) return;
    try {
      if (fs.statSync(options.flowRequestFile).size > 4096) return;
      const data = JSON.parse(fs.readFileSync(options.flowRequestFile, "utf8"));
      if (
        data?.version !== 1 ||
        !Number.isSafeInteger(data.seq) ||
        data.seq <= lastFlowSeq
      )
        return;
      lastFlowSeq = data.seq;
      if (data.action === "open") {
        ensureFlowWindow(data.url, data.show !== false);
      } else if (data.action === "show") {
        ensureFlowWindow(data.url, true);
      } else if (data.action === "hide") {
        if (flowWin && !flowWin.isDestroyed()) flowWin.hide();
        writeFlowStatus();
      } else if (data.action === "close") {
        if (flowWin && !flowWin.isDestroyed()) flowWin.close();
      } else if (data.action === "navigate") {
        const win = ensureFlowWindow(data.url, data.show !== false);
        win.loadURL(allowedFlowUrl(data.url));
      }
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
      if (flowWin && !flowWin.isDestroyed()) flowWin.close();
      flowWin = null;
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
