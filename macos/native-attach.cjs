"use strict";
const path = require("node:path");
const crypto = require("node:crypto");
const { iconPath } = require("../common/icon-path.cjs");
const { connect } = require("../common/cdp-connection.cjs");
const { installNativeController } = require("./native-controller.cjs");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function appReady(client) {
  const res = await client.call("Runtime.evaluate", {
    expression: `(()=>{const load=process.mainModule.require.bind(process.mainModule);return !!load('electron').app.isReady();})()`,
    returnByValue: true,
  });
  return res.result?.value === true;
}
async function trayObject(client) {
  const fn = await client.call("Runtime.evaluate", {
    expression: `(()=>{const load=process.mainModule.require.bind(process.mainModule);if(!load('electron').app.isReady())return null;return load(load('node:path').join(process.resourcesPath,'app.asar','dist','tray.js')).updateTrayAgentCount;})()`,
    returnByValue: false,
  });
  if (fn.exceptionDetails || fn.result?.type !== "function") return null;
  const properties = await client.call("Runtime.getProperties", {
    objectId: fn.result.objectId,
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
  }
  return null;
}
async function attachNative(endpoint, paths) {
  const client = await connect(endpoint);
  try {
    // Safety timeout also runs if the companion exits before its normal cleanup.
    await client.call("Runtime.evaluate", {
      expression: `process.stderr?.on?.('error',e=>{if(e.code==='EPIPE')return;});process.stdout?.on?.('error',e=>{if(e.code==='EPIPE')return;});globalThis.__AGPAInspectorTimer__=setTimeout(()=>process.mainModule.require('node:inspector').close(),90000);globalThis.__AGPAInspectorTimer__.unref();true`,
      returnByValue: true,
    });
    let ready = false;
    for (let attempt = 0; attempt < 80 && !ready; attempt++) {
      ready = await appReady(client).catch(() => false);
      if (!ready) await pause(250);
    }
    if (!ready) throw Error("Antigravity did not finish starting.");
    let tray = null;
    for (let attempt = 0; attempt < 24 && !tray; attempt++) {
      tray = await trayObject(client).catch(() => null);
      if (!tray) await pause(250);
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
    let result;
    if (tray) {
      result = await client.call("Runtime.callFunctionOn", {
        objectId: tray,
        functionDeclaration: installNativeController.toString(),
        arguments: [{ value: options }],
        returnByValue: true,
      });
    } else {
      const globalRef = await client.call("Runtime.evaluate", {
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
    return result.result.value;
  } finally {
    await client
      .call("Runtime.evaluate", {
        expression: `clearTimeout(globalThis.__AGPAInspectorTimer__);setTimeout(()=>{process.mainModule.require('node:inspector').close();globalThis.__AGPAMacOSNativeIcons__?.markInspectorClosed();},100).unref();true`,
        returnByValue: true,
      })
      .catch(() => {});
    client.close();
  }
}
module.exports = { attachNative };
