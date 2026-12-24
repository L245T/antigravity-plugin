"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { iconPath } = require("../common/icon-path.cjs");
const { connect } = require("../common/cdp-connection.cjs");
const appRestart = require("../common/app-restart.cjs");
function loadNativeControllerBundle() {
  const controllerPath = require.resolve("./native-controller.cjs");
  delete require.cache[controllerPath];
  const controllerSha256 = crypto
    .createHash("sha256")
    .update(fs.readFileSync(controllerPath))
    .digest("hex");
  return {
    installNativeController: require(controllerPath).installNativeController,
    controllerSha256,
  };
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TRANSIENT_INSPECTOR_ERROR =
  /cannot find context|context with specified id|execution context/i;

async function evalWithRetry(client, params, { attempts = 24, delayMs = 150 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await client.call("Runtime.evaluate", params);
    } catch (error) {
      lastError = error;
      if (
        !TRANSIENT_INSPECTOR_ERROR.test(String(error?.message || "")) ||
        attempt === attempts - 1
      ) {
        throw error;
      }
      await pause(delayMs);
    }
  }
  throw lastError;
}

async function appReady(client) {
  const res = await evalWithRetry(
    client,
    {
      expression: `(()=>{try{const load=process.mainModule?.require?.bind(process.mainModule);return !!load?.('electron')?.app?.isReady?.();}catch{return false;}})()`,
      returnByValue: true,
    },
    { attempts: 4, delayMs: 100 },
  );
  return res.result?.value === true;
}

async function inspectFnClosureForTray(client, objectId) {
  const properties = await client.call("Runtime.getProperties", {
    objectId,
    ownProperties: false,
  });
  const scopes = properties.internalProperties?.find(
    (p) => p.name === "[[Scopes]]",
  )?.value?.objectId;
  if (!scopes) return null;
  const list = await client.call("Runtime.getProperties", {
    objectId: scopes,
    ownProperties: true,
  });
  for (const scope of list.result.filter((p) =>
    p.value?.description?.startsWith("Closure"),
  )) {
    const variables = await client.call("Runtime.getProperties", {
      objectId: scope.value.objectId,
      ownProperties: true,
    });
    const tray = variables.result.find((p) => p.name === "tray")?.value;
    if (tray?.objectId && tray.subtype !== "null") return tray.objectId;
    const typed = variables.result.find(
      (p) =>
        p.value?.objectId &&
        p.value.subtype !== "null" &&
        p.value.className === "Tray",
    )?.value;
    if (typed?.objectId) return typed.objectId;
  }
  return null;
}

async function trayObject(client) {
  const direct = await client.call("Runtime.evaluate", {
    expression: `(()=>{try{const load=process.mainModule?.require?.bind(process.mainModule);if(!load||!load('electron')?.app?.isReady?.())return null;const p=load('node:path');let mod=null;try{mod=load(p.join(process.resourcesPath,'app.asar','dist','tray.js'));}catch{}if(!mod&&load.cache){for(const key of Object.keys(load.cache)){if(/(?:^|[\\\\/])tray\\.(?:[cm]?js)$/i.test(key)){mod=load.cache[key]?.exports;if(mod)break;}}}if(!mod||typeof mod!=='object')return null;if(mod.tray&&typeof mod.tray.setImage==='function')return mod.tray;if(typeof mod.getTray==='function'){const got=mod.getTray();if(got&&typeof got.setImage==='function')return got;}return null;}catch{return null;}})()`,
    returnByValue: false,
  });
  if (
    !direct.exceptionDetails &&
    direct.result?.objectId &&
    direct.result.subtype !== "null"
  ) {
    return direct.result.objectId;
  }
  const candidates = await client.call("Runtime.evaluate", {
    expression: `(()=>{try{const load=process.mainModule?.require?.bind(process.mainModule);if(!load||!load('electron')?.app?.isReady?.())return [];const p=load('node:path');let mod=null;try{mod=load(p.join(process.resourcesPath,'app.asar','dist','tray.js'));}catch{}if(!mod&&load.cache){for(const key of Object.keys(load.cache)){if(/(?:^|[\\\\/])tray\\.(?:[cm]?js)$/i.test(key)){mod=load.cache[key]?.exports;if(mod)break;}}}if(!mod||typeof mod!=='object')return [];const out=[];for(const name of ['updateTrayAgentCount','getTray','setTrayIcon']){if(typeof mod[name]==='function')out.push(mod[name]);}for(const val of Object.values(mod)){if(typeof val==='function'&&!out.includes(val))out.push(val);}return out;}catch{return [];}})()`,
    returnByValue: false,
  });
  if (candidates.exceptionDetails || !candidates.result?.objectId) return null;
  const props = await client.call("Runtime.getProperties", {
    objectId: candidates.result.objectId,
    ownProperties: true,
  });
  for (const entry of props.result || []) {
    if (
      !/^\d+$/.test(entry.name) ||
      entry.value?.type !== "function" ||
      !entry.value?.objectId
    ) {
      continue;
    }
    const found = await inspectFnClosureForTray(
      client,
      entry.value.objectId,
    ).catch(() => null);
    if (found) return found;
  }
  return null;
}

async function attachNative(endpoint, paths, attachOptions = {}) {
  const pollIntervalMs = Number.isFinite(attachOptions.pollIntervalMs)
    ? attachOptions.pollIntervalMs
    : 250;
  const readyAttempts = Number.isFinite(attachOptions.readyAttempts)
    ? attachOptions.readyAttempts
    : 80;
  const trayAttempts = Number.isFinite(attachOptions.trayAttempts)
    ? attachOptions.trayAttempts
    : 24;
  const client = await connect(endpoint);
  try {
    // Safety timeout also runs if the companion exits before its normal cleanup.
    await evalWithRetry(client, {
      expression: `process.stderr?.on?.('error',e=>{if(e.code==='EPIPE')return;});process.stdout?.on?.('error',e=>{if(e.code==='EPIPE')return;});globalThis.__AGPAInspectorTimer__=setTimeout(()=>process.mainModule?.require?.('node:inspector')?.close?.(),90000);globalThis.__AGPAInspectorTimer__.unref();true`,
      returnByValue: true,
    });
    let ready = false;
    for (let attempt = 0; attempt < readyAttempts && !ready; attempt++) {
      ready = await appReady(client).catch(() => false);
      if (!ready) await pause(pollIntervalMs);
    }
    if (!ready) throw Error("Antigravity did not finish starting.");
    let tray = null;
    for (let attempt = 0; attempt < trayAttempts && !tray; attempt++) {
      tray = await trayObject(client).catch(() => null);
      if (!tray && attempt < trayAttempts - 1) await pause(pollIntervalMs);
    }
    const options = {
      requestFile: path.join(paths.configDir, "macos-icon-request.json"),
      statusFile: path.join(paths.configDir, "macos-native-status.json"),
      flowRequestFile: path.join(
        paths.configDir,
        "flow-image",
        "window-request.json",
      ),
      flowStatusFile: path.join(
        paths.configDir,
        "flow-image",
        "window-status.json",
      ),
      antigravityPng: iconPath("antigravity.png"),
      geminiPng: iconPath("gemini-512.png"),
      nonce: crypto.randomUUID(),
      inspectorPort: Number(new URL(endpoint).port),
    };
    const { installNativeController, controllerSha256 } =
      loadNativeControllerBundle();
    options.controllerSha256 = controllerSha256;
    let result;
    if (tray) {
      result = await client.call("Runtime.callFunctionOn", {
        objectId: tray,
        functionDeclaration: installNativeController.toString(),
        arguments: [{ value: options }],
        returnByValue: true,
      });
    } else {
      const globalRef = await evalWithRetry(client, {
        expression: "globalThis",
        returnByValue: false,
      });
      result = await client.call("Runtime.callFunctionOn", {
        objectId: globalRef.result.objectId,
        functionDeclaration: installNativeController.toString(),
        arguments: [{ value: options }],
        returnByValue: true,
      });
    }
    if (result.exceptionDetails)
      throw Error("Could not attach the native icon controller.");
    const attachedValue = result.result.value;
    if (paths?.configDir) {
      appRestart.recordLoadedHostSnapshot({
        configDir: paths.configDir,
        rootDir: path.resolve(__dirname, ".."),
        platform: "darwin",
        pid: attachedValue?.pid || null,
        controllerSha256,
      });
    }
    return attachedValue;
  } finally {
    await client
      .call("Runtime.evaluate", {
        expression: `clearTimeout(globalThis.__AGPAInspectorTimer__);setTimeout(()=>{process.mainModule?.require?.('node:inspector')?.close?.();globalThis.__AGPAMacOSNativeIcons__?.markInspectorClosed();},100).unref();true`,
        returnByValue: true,
      })
      .catch(() => {});
    client.close();
  }
}
async function closeInspector(endpoint) {
  let client;
  try {
    client = await connect(endpoint, { connectTimeout: 2500, requestTimeout: 2500 });
    await client
      .call("Runtime.evaluate", {
        expression: `clearTimeout(globalThis.__AGPAInspectorTimer__);setTimeout(()=>process.mainModule?.require?.('node:inspector')?.close?.(),50).unref();true`,
        returnByValue: true,
      })
      .catch(() => {});
  } catch {
  } finally {
    client?.close();
  }
}
module.exports = { attachNative, evalWithRetry, closeInspector };
