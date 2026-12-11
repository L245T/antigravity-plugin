"use strict";
// Controls an independent native Electron BrowserWindow (sharing persist:agpa-gemini)
// via native-controller's file channel and direct CDP page inspection.
const fsp = require("node:fs/promises");
const path = require("node:path");
const { connect } = require("./cdp-connection.cjs");
const flowDom = require("./flow-dom.cjs");

const FLOW_ORIGINS = new Set([
  "https://flow.google.com",
  "https://labs.google",
]);
const AUTH_ORIGINS = new Set([
  "https://accounts.google.com",
  "https://consent.google.com",
  "https://myaccount.google.com",
]);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function classifyUrl(raw) {
  try {
    const u = new URL(String(raw || ""));
    if (FLOW_ORIGINS.has(u.origin)) return "flow";
    if (AUTH_ORIGINS.has(u.origin)) return "auth";
    return "other";
  } catch {
    return "other";
  }
}

function isFlowPageTarget(target, port) {
  if (!target || target.type !== "page") return false;
  try {
    const ws = new URL(target.webSocketDebuggerUrl);
    if (ws.hostname !== "127.0.0.1" || ws.port !== String(port)) return false;
    const kind = classifyUrl(target.url);
    return kind === "flow" || kind === "auth";
  } catch {
    return false;
  }
}

function createStandaloneFlowDriver({
  configDir,
  profileDir,
  platform = process.platform,
  fetcher = fetch,
  connectCdp = connect,
} = {}) {
  const nativeStatusFile =
    platform === "darwin"
      ? path.join(configDir, "macos-native-status.json")
      : platform === "win32"
        ? path.join(configDir, "windows-native-status.json")
        : "";
  const requestFile = path.join(configDir, "flow-image", "window-request.json");
  const statusFile = path.join(configDir, "flow-image", "window-status.json");
  let seq = Date.now();
  let busy = false;

  async function isSupported() {
    if (!nativeStatusFile) return false;
    try {
      const raw = JSON.parse(await fsp.readFile(nativeStatusFile, "utf8"));
      return Boolean(
        raw?.active &&
          raw?.flowWindowSupported &&
          Date.now() - Number(raw.updatedAt || 0) < 20000,
      );
    } catch {
      return false;
    }
  }

  async function readWindowStatus() {
    try {
      return JSON.parse(await fsp.readFile(statusFile, "utf8"));
    } catch {
      return null;
    }
  }

  async function sendCommand(action, extra = {}) {
    await fsp.mkdir(path.dirname(requestFile), { recursive: true, mode: 0o700 });
    const nextSeq = ++seq;
    const payload = {
      version: 1,
      action,
      seq: nextSeq,
      at: Date.now(),
      ...extra,
    };
    const tmp = `${requestFile}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(payload) + "\n", { mode: 0o600 });
    await fsp.rename(tmp, requestFile);
    return nextSeq;
  }

  async function readDebugPort() {
    const raw = await fsp.readFile(
      path.join(profileDir, "DevToolsActivePort"),
      "utf8",
    );
    const port = raw.trim().split(/\r?\n/)[0];
    if (!/^\d{2,5}$/.test(port) || Number(port) > 65535) {
      throw Error("Invalid debugging port.");
    }
    return port;
  }

  async function findFlowTarget() {
    const port = await readDebugPort();
    const res = await fetcher(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const targets = await res.json();
    if (!Array.isArray(targets)) return null;
    // Prefer flow.google.com / labs.google page target first, then Google auth target.
    const candidates = targets.filter((t) => isFlowPageTarget(t, port));
    return (
      candidates.find((t) => classifyUrl(t.url) === "flow") ||
      candidates[0] ||
      null
    );
  }

  async function waitForFlowTarget(timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const target = await findFlowTarget().catch(() => null);
      if (target) return target;
      await sleep(300);
    }
    return null;
  }

  async function evalOnTarget(target, expression, requestTimeout = 20000) {
    const client = await connectCdp(target.webSocketDebuggerUrl, {
      connectTimeout: 3000,
      requestTimeout,
    });
    try {
      const res = await client.call("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (res?.exceptionDetails) {
        throw Error(res.result?.description || res.exceptionDetails.text);
      }
      return res?.result?.value;
    } finally {
      client.close();
    }
  }

  async function submitViaNativeCdp(target, { prompt, aspectRatio, model }) {
    const finalPrompt = flowDom.formatFlowPrompt({
      prompt,
      aspectRatio,
      model,
    });
    const client = await connectCdp(target.webSocketDebuggerUrl, {
      connectTimeout: 3000,
      requestTimeout: 15000,
    });
    const evalIn = async (expression) => {
      const res = await client.call("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (res?.exceptionDetails) {
        throw Error(res.result?.description || res.exceptionDetails.text);
      }
      return res?.result?.value;
    };
    const clickAt = async (x, y) => {
      await client.call("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x,
        y,
      });
      await client.call("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x,
        y,
        button: "left",
        clickCount: 1,
      });
      await client.call("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x,
        y,
        button: "left",
        clickCount: 1,
      });
    };
    try {
      const prep = await evalIn(
        flowDom.buildPrepareComposerExpression({ aspectRatio, model }),
      );
      if (!prep?.found) {
        return { ok: false, error: "composerNotFound" };
      }

      // Click real composer via trusted CDP mouse event, select-all + delete, then trusted Input.insertText
      await clickAt(prep.x, prep.y);
      await sleep(120);
      const mod = platform === "darwin" ? 4 : 2; // Meta on macOS, Control on Win/Linux
      await client
        .call("Input.dispatchKeyEvent", {
          type: "keyDown",
          modifiers: mod,
          key: "a",
          code: "KeyA",
          windowsVirtualKeyCode: 65,
        })
        .catch(() => {});
      await client
        .call("Input.dispatchKeyEvent", {
          type: "keyUp",
          modifiers: mod,
          key: "a",
          code: "KeyA",
          windowsVirtualKeyCode: 65,
        })
        .catch(() => {});
      await client
        .call("Input.dispatchKeyEvent", {
          type: "keyDown",
          key: "Backspace",
          code: "Backspace",
          windowsVirtualKeyCode: 8,
        })
        .catch(() => {});
      await client
        .call("Input.dispatchKeyEvent", {
          type: "keyUp",
          key: "Backspace",
          code: "Backspace",
          windowsVirtualKeyCode: 8,
        })
        .catch(() => {});
      await sleep(80);
      await client.call("Input.insertText", { text: finalPrompt });
      await sleep(300);

      let submit = await evalIn(flowDom.buildLocateSubmitButtonExpression());
      // Fallback to DOM setter if CDP insertText didn't populate the input
      if (!submit?.composerTextLen) {
        const fallback = await evalIn(
          flowDom.buildSubmitPromptExpression({ prompt, aspectRatio, model }),
        );
        return fallback;
      }

      if (submit.found && Number.isFinite(submit.x) && Number.isFinite(submit.y)) {
        await clickAt(submit.x, submit.y);
        await sleep(600);
        const after = await evalIn(flowDom.buildLocateSubmitButtonExpression());
        if (after?.composerTextLen > 0) {
          // If click didn't trigger send, also try trusted Enter key
          await client.call("Input.dispatchKeyEvent", {
            type: "keyDown",
            key: "Enter",
            code: "Enter",
            windowsVirtualKeyCode: 13,
            text: "\r",
          });
          await client.call("Input.dispatchKeyEvent", {
            type: "keyUp",
            key: "Enter",
            code: "Enter",
            windowsVirtualKeyCode: 13,
          });
        }
        return {
          ok: true,
          method: `cdp-${submit.method}`,
          label: submit.label || "",
        };
      }

      // No button located -> send trusted Enter key
      await client.call("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        text: "\r",
      });
      await client.call("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
      });
      return { ok: true, method: "cdp-enter", label: "" };
    } finally {
      client.close();
    }
  }

  async function inspectTarget() {
    const target = await findFlowTarget().catch(() => null);
    if (!target) {
      return { state: "idle", url: "", target: null };
    }
    const kind = classifyUrl(target.url);
    if (kind === "auth") {
      return { state: "needs_sign_in", url: target.url, target };
    }
    try {
      const res = await evalOnTarget(
        target,
        flowDom.buildInspectExpression(),
        10000,
      );
      return { ...(res || { state: "loading", url: target.url }), target };
    } catch (e) {
      return {
        state: "loading",
        url: target.url,
        error: e?.message || "inspectFailed",
        target,
      };
    }
  }

  async function open({ url = flowDom.FLOW_URL } = {}) {
    await sendCommand("open", { show: true, url });
    const target = await waitForFlowTarget(10000);
    return { ok: true, standalone: true, url: target?.url || url };
  }

  async function status() {
    const [winSt, inspected] = await Promise.all([
      readWindowStatus(),
      inspectTarget(),
    ]);
    return {
      standalone: true,
      mounted: Boolean(winSt?.open || inspected.target),
      visible: Boolean(winSt?.visible),
      busy,
      partition: "persist:agpa-gemini",
      url: inspected.url || winSt?.url || "",
      state: inspected.state,
      ...(inspected.debugHint ? { debugHint: inspected.debugHint } : {}),
      ...(inspected.error ? { error: inspected.error } : {}),
    };
  }

  async function generateImage(options = {}) {
    if (busy) {
      return {
        ok: false,
        code: "busy",
        message: "Another Google Flow image generation is already running.",
      };
    }
    const prompt = String(options.prompt || "").trim();
    if (!prompt) {
      return { ok: false, code: "invalidPrompt", message: "Prompt is required." };
    }
    const timeoutMs = Math.max(
      15000,
      Math.min(140000, Number(options.timeoutMs) || 120000),
    );
    const deadline = Date.now() + timeoutMs;
    busy = true;

    try {
      await sendCommand("open", {
        show: Boolean(options.showWindow),
        url: flowDom.FLOW_URL,
      });

      const initialTarget = await waitForFlowTarget(20000);
      if (!initialTarget) {
        return {
          ok: false,
          code: "loadTimeout",
          message: "Standalone Google Flow window did not appear in time.",
        };
      }

      // Phase 1: wait for composer ready, surfacing the standalone window if user action is needed
      let clickedProject = false;
      let shownForUser = Boolean(options.showWindow);
      let readyTarget = initialTarget;
      while (Date.now() < deadline) {
        const st = await inspectTarget();
        if (st.target) readyTarget = st.target;
        if (st.state === "ready") break;
        if (st.state === "needs_project" && !clickedProject && st.target) {
          clickedProject = Boolean(
            await evalOnTarget(
              st.target,
              flowDom.buildClickNewProjectExpression(),
              8000,
            ).catch(() => false),
          );
          await sleep(1200);
          continue;
        }
        if (
          (st.state === "needs_sign_in" ||
            st.state === "needs_consent" ||
            st.state === "needs_human_check") &&
          !shownForUser
        ) {
          shownForUser = true;
          await sendCommand("show");
        }
        await sleep(1200);
      }

      const preCheck = await inspectTarget();
      if (preCheck.state !== "ready" || !preCheck.target) {
        if (!shownForUser) await sendCommand("show");
        return {
          ok: false,
          code: preCheck.state,
          needsUserAction: true,
          message:
            preCheck.state === "needs_sign_in"
              ? "Google Flow requires sign-in. Complete sign-in in the standalone Google Flow window and retry."
              : preCheck.state === "needs_human_check"
                ? "Google Flow requires human verification. Complete the check in the standalone Google Flow window and retry."
                : `Google Flow composer is not ready (state=${preCheck.state}${preCheck.debugHint ? `, hint=${preCheck.debugHint}` : ""}). Review the standalone Google Flow window and retry.`,
        };
      }
      readyTarget = preCheck.target;

      const baseline =
        (await evalOnTarget(
          readyTarget,
          flowDom.buildSnapshotImagesExpression(),
          8000,
        ).catch(() => [])) || [];

      const submitted = await submitViaNativeCdp(readyTarget, {
        prompt,
        aspectRatio: options.aspectRatio,
        model: options.model,
      });
      if (!submitted?.ok) {
        await sendCommand("show");
        return {
          ok: false,
          code: submitted?.error || "submitFailed",
          message: "Could not submit prompt to Google Flow.",
        };
      }

      // Phase 2: poll for newly generated images
      let lastPollInfo = null;
      while (Date.now() < deadline) {
        await sleep(1500);
        const st = await inspectTarget();
        if (st.target) readyTarget = st.target;
        if (st.state === "needs_human_check" || st.state === "needs_sign_in") {
          await sendCommand("show");
          continue;
        }
        if (!readyTarget) continue;
        const extracted = await evalOnTarget(
          readyTarget,
          flowDom.buildExtractImagesExpression(baseline, options.count || 1, {
            targetMime: options.targetMime || "",
          }),
          35000,
        ).catch(() => null);
        if (extracted) lastPollInfo = extracted;
        if (extracted?.found && extracted.images?.length) {
          if (!options.showWindow) await sendCommand("hide");
          return {
            ok: true,
            standalone: true,
            images: extracted.images,
            url: st.url || readyTarget.url,
          };
        }
        if (extracted?.alertText) {
          await sendCommand("show");
          return {
            ok: false,
            code: "flowError",
            message: extracted.alertText,
          };
        }
      }

      return {
        ok: false,
        code: "timeout",
        message: `Timed out waiting for Google Flow image (submit=${submitted.method}${submitted.label ? `:${submitted.label}` : ""}, composerTextLen=${lastPollInfo?.composerTextLen ?? "?"}, imgCount=${lastPollInfo?.imgCount ?? "?"}).`,
      };
    } catch (e) {
      return {
        ok: false,
        code: "operationFailed",
        message: e?.message || "Standalone Google Flow generation failed.",
      };
    } finally {
      busy = false;
    }
  }

  return {
    isSupported,
    open,
    status,
    generateImage,
    sendCommand,
  };
}

module.exports = {
  createStandaloneFlowDriver,
  isFlowPageTarget,
  classifyUrl,
};
