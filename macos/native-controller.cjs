"use strict";
// Executed once in the app's native Electron process, with the existing Tray (if any) as `this`.
// The inspector is closed after setup. Remote webpages receive no API or credentials.
function installNativeController(options) {
  const load = process.mainModule.require.bind(process.mainModule);
  const fs = load("node:fs"),
    path = load("node:path");
  const { app, nativeImage } = load("electron");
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
  const heartbeat = setInterval(receipt, 5000);
  heartbeat.unref();
  const controller = (globalThis.__AGPAMacOSNativeIcons__ = {
    destroy() {
      stopped = true;
      clearInterval(heartbeat);
      fs.unwatchFile(options.requestFile, apply);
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
  apply();
  return receipt();
}
module.exports = { installNativeController };
