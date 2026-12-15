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

  async function dispatchClick(client, x, y) {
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
  }

  async function dispatchSelectAllAndDelete(client) {
    const mod = platform === "darwin" ? 4 : 2; // Meta on macOS, Control on Win/Linux
    // Include Chromium editing commands so macOS honors selectAll/deleteBackward via CDP.
    await client
      .call("Input.dispatchKeyEvent", {
        type: "keyDown",
        modifiers: mod,
        key: "a",
        code: "KeyA",
        windowsVirtualKeyCode: 65,
        commands: ["selectAll"],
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
        commands: ["deleteBackward"],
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
  }

  async function dispatchKeyChord(client, rawKey) {
    const parts = String(rawKey || "Enter")
      .split("+")
      .map((p) => p.trim())
      .filter(Boolean);
    const main = parts.pop() || "Enter";
    let modifiers = 0;
    for (const p of parts) {
      if (/^alt|option$/i.test(p)) modifiers |= 1;
      else if (/^ctrl|control$/i.test(p)) modifiers |= 2;
      else if (/^meta|cmd|command$/i.test(p)) modifiers |= 4;
      else if (/^shift$/i.test(p)) modifiers |= 8;
    }
    const keyMap = {
      Enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" },
      Escape: { key: "Escape", code: "Escape", vk: 27, text: "" },
      Tab: { key: "Tab", code: "Tab", vk: 9, text: "" },
      Backspace: { key: "Backspace", code: "Backspace", vk: 8, text: "" },
      ArrowDown: { key: "ArrowDown", code: "ArrowDown", vk: 40, text: "" },
      ArrowUp: { key: "ArrowUp", code: "ArrowUp", vk: 38, text: "" },
      Space: { key: " ", code: "Space", vk: 32, text: " " },
    };
    const spec =
      keyMap[main] ||
      (main.length === 1
        ? {
            key: main,
            code: "Key" + main.toUpperCase(),
            vk: main.toUpperCase().charCodeAt(0),
            text: modifiers ? "" : main,
          }
        : { key: main, code: main, vk: 0, text: "" });
    const down = {
      type: "keyDown",
      modifiers,
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.vk,
    };
    if (spec.text && !(modifiers & (2 | 4))) down.text = spec.text;
    await client.call("Input.dispatchKeyEvent", down);
    await client.call("Input.dispatchKeyEvent", {
      type: "keyUp",
      modifiers,
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.vk,
    });
  }

  async function captureDiagnostic(
    target,
    { includeScreenshot = true, client: sharedClient = null } = {},
  ) {
    if (!target && !sharedClient) return {};
    const client =
      sharedClient ||
      (await connectCdp(target.webSocketDebuggerUrl, {
        connectTimeout: 3000,
        requestTimeout: 12000,
      }).catch(() => null));
    if (!client) return {};
    try {
      const snapRes = await client
        .call("Runtime.evaluate", {
          expression: flowDom.buildInteractiveSnapshotExpression(),
          returnByValue: true,
          awaitPromise: true,
        })
        .catch(() => null);
      const pageSnapshot = snapRes?.result?.value || null;
      let screenshotBase64 = "";
      if (includeScreenshot) {
        const shot = await client
          .call("Page.captureScreenshot", { format: "png" })
          .catch(() => null);
        if (shot?.data && typeof shot.data === "string") {
          screenshotBase64 = shot.data;
        }
      }
      return {
        ...(pageSnapshot ? { pageSnapshot } : {}),
        ...(screenshotBase64 ? { screenshotBase64 } : {}),
      };
    } finally {
      if (!sharedClient) client.close();
    }
  }

  async function submitViaNativeCdp(
    target,
    { prompt, aspectRatio, model, rawPrompt },
  ) {
    const finalPrompt =
      typeof rawPrompt === "string" && rawPrompt.trim()
        ? rawPrompt.trim()
        : flowDom.formatFlowPrompt({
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
    const isSubmitted = (before, after) => {
      if (!after) return false;
      const beforeLen = Number(before?.composerTextLen || 0);
      const afterLen = Number(after.composerTextLen || 0);
      if (afterLen === 0) return true;
      if (beforeLen > 12 && afterLen <= Math.floor(beforeLen * 0.25)) return true;
      if (after.hasBusy && !before?.hasBusy) return true;
      return false;
    };
    try {
      const prep = await evalIn(
        flowDom.buildPrepareComposerExpression({ aspectRatio, model }),
      );
      if (!prep?.found) {
        return { ok: false, error: "composerNotFound" };
      }

      // 1. Reliably clear any stale prompt text (DOM clear button / setter + macOS-safe CDP selectAll+delete)
      const cleared = await evalIn(flowDom.buildClearComposerExpression());
      await dispatchClick(client, prep.x, prep.y);
      await sleep(100);
      if (!cleared || cleared.remaining > 0) {
        await dispatchSelectAllAndDelete(client);
        await sleep(80);
      }
      await client.call("Input.insertText", { text: finalPrompt });
      await sleep(320);

      let beforeSubmit = await evalIn(flowDom.buildLocateSubmitButtonExpression());
      // Fallback to DOM setter if CDP insertText didn't populate the input
      if (!beforeSubmit?.composerTextLen) {
        const fallback = await evalIn(
          flowDom.buildSubmitPromptExpression({
            prompt,
            aspectRatio,
            model,
            rawPrompt,
          }),
        );
        if (!fallback?.ok) return fallback;
        await sleep(700);
        const verifyFallback = await evalIn(
          flowDom.buildLocateSubmitButtonExpression(),
        );
        if (verifyFallback?.composerTextLen > 0 && !verifyFallback.hasBusy) {
          return {
            ok: false,
            error: "submitNotConfirmed",
            method: fallback.method || "dom-fallback",
            label: fallback.label || "",
            composerTextLen: verifyFallback.composerTextLen,
          };
        }
        return fallback;
      }

      // Attempt 1: Trusted CDP mouse click on composer submit button
      if (
        beforeSubmit.found &&
        Number.isFinite(beforeSubmit.x) &&
        Number.isFinite(beforeSubmit.y)
      ) {
        await dispatchClick(client, beforeSubmit.x, beforeSubmit.y);
        await sleep(800);
        const afterClick = await evalIn(flowDom.buildLocateSubmitButtonExpression());
        if (isSubmitted(beforeSubmit, afterClick)) {
          return {
            ok: true,
            method: `cdp-${beforeSubmit.method}`,
            label: beforeSubmit.label || "",
          };
        }

        // Attempt 2: Direct DOM .click() on submit button (handles overlapping scroll/transform quirks)
        await evalIn(flowDom.buildClickSubmitButtonExpression()).catch(() => {});
        await sleep(800);
        const afterDomClick = await evalIn(
          flowDom.buildLocateSubmitButtonExpression(),
        );
        if (isSubmitted(beforeSubmit, afterDomClick)) {
          return {
            ok: true,
            method: `dom-${beforeSubmit.method}`,
            label: beforeSubmit.label || "",
          };
        }
      }

      // Attempt 3: Re-focus composer explicitly, then send trusted Enter
      await dispatchClick(client, prep.x, prep.y);
      await sleep(100);
      await dispatchKeyChord(client, "Enter");
      await sleep(800);
      const afterEnter = await evalIn(flowDom.buildLocateSubmitButtonExpression());
      if (isSubmitted(beforeSubmit, afterEnter)) {
        return { ok: true, method: "cdp-enter", label: "" };
      }

      // Attempt 4: Re-focus composer, then send Meta+Enter (macOS) / Control+Enter (Win/Linux)
      await dispatchClick(client, prep.x, prep.y);
      await sleep(100);
      await dispatchKeyChord(
        client,
        platform === "darwin" ? "Meta+Enter" : "Control+Enter",
      );
      await sleep(800);
      const afterModEnter = await evalIn(
        flowDom.buildLocateSubmitButtonExpression(),
      );
      if (isSubmitted(beforeSubmit, afterModEnter)) {
        return { ok: true, method: "cdp-mod-enter", label: "" };
      }

      return {
        ok: false,
        error: "submitNotConfirmed",
        method: beforeSubmit.method || "none",
        label: beforeSubmit.label || "",
        composerTextLen: afterModEnter?.composerTextLen ?? beforeSubmit.composerTextLen,
      };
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
      let completeLoadingSince = 0;
      const phase1SoftLimit = Math.min(deadline, Date.now() + 25000);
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
          completeLoadingSince = 0;
          await sleep(1200);
          continue;
        }
        if (
          st.state === "needs_sign_in" ||
          st.state === "needs_consent" ||
          st.state === "needs_human_check"
        ) {
          completeLoadingSince = 0;
          if (!shownForUser) {
            shownForUser = true;
            await sendCommand("show");
          }
        } else if (st.state === "loading") {
          if (st.readyState === "complete") {
            completeLoadingSince ||= Date.now();
            if (Date.now() - completeLoadingSince >= 10000) break;
          } else if (Date.now() >= phase1SoftLimit) {
            break;
          }
        }
        await sleep(1200);
      }

      const preCheck = await inspectTarget();
      if (preCheck.state !== "ready" || !preCheck.target) {
        if (!shownForUser) await sendCommand("show");
        const diag = await captureDiagnostic(preCheck.target || readyTarget, {
          includeScreenshot: true,
        });
        return {
          ok: false,
          code: preCheck.state,
          needsUserAction:
            preCheck.state === "needs_sign_in" ||
            preCheck.state === "needs_human_check" ||
            preCheck.state === "needs_consent",
          canSelfDrive:
            preCheck.state !== "needs_sign_in" &&
            preCheck.state !== "needs_human_check",
          message:
            preCheck.state === "needs_sign_in"
              ? "Google Flow requires sign-in. Complete sign-in in the standalone Google Flow window and retry."
              : preCheck.state === "needs_human_check"
                ? "Google Flow requires human verification. Complete the check in the standalone Google Flow window and retry."
                : `Google Flow composer is not ready (state=${preCheck.state}${preCheck.debugHint ? `, hint=${preCheck.debugHint}` : ""}). You can inspect the page snapshot and use flow_inspect / flow_act to navigate or select the right control.`,
          ...diag,
        };
      }
      readyTarget = preCheck.target;

      const baseline =
        (await evalOnTarget(
          readyTarget,
          flowDom.buildSnapshotImagesExpression(),
          8000,
        ).catch(() => [])) || [];
      const turnBaseline =
        (await evalOnTarget(
          readyTarget,
          flowDom.buildSnapshotTurnStateExpression(),
          8000,
        ).catch(() => null)) || { feedbackCount: 0 };

      const submitted = await submitViaNativeCdp(readyTarget, {
        prompt,
        aspectRatio: options.aspectRatio,
        model: options.model,
      });
      if (!submitted?.ok) {
        await sendCommand("show");
        const diag = await captureDiagnostic(readyTarget, {
          includeScreenshot: true,
        });
        return {
          ok: false,
          code: submitted?.error || "submitFailed",
          canSelfDrive: true,
          message:
            submitted?.error === "submitNotConfirmed"
              ? `Prompt was typed into Google Flow but submission was not confirmed (method=${submitted.method}, composerTextLen=${submitted.composerTextLen}). Inspect the attached pageSnapshot/screenshot and use flow_act to click the actual send control or switch mode.`
              : "Could not submit prompt to Google Flow via preset automation. Inspect pageSnapshot and use flow_inspect / flow_act to choose the right control.",
          ...diag,
        };
      }

      // Phase 2: poll for newly generated images (with automatic 1-shot nudge & fast-fail on text-only reply)
      let lastPollInfo = null;
      let feedbackBaseline = Number(turnBaseline.feedbackCount || 0);
      let idleAfterReplyPolls = 0;
      let nudgeCount = 0;
      while (Date.now() < deadline) {
        await sleep(1500);
        const st = await inspectTarget();
        if (st.target) readyTarget = st.target;
        if (st.state === "needs_human_check" || st.state === "needs_sign_in") {
          await sendCommand("show");
          idleAfterReplyPolls = 0;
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
          const diag = await captureDiagnostic(readyTarget, {
            includeScreenshot: true,
          });
          return {
            ok: false,
            code: "flowError",
            canSelfDrive: true,
            message: extracted.alertText,
            ...diag,
          };
        }
        const repliedWithoutGenerating = Boolean(
          extracted &&
            !extracted.hasBusy &&
            !extracted.hasProgress &&
            extracted.composerTextLen === 0 &&
            Number(extracted.feedbackCount || 0) > feedbackBaseline,
        );
        if (repliedWithoutGenerating) {
          idleAfterReplyPolls++;
          if (idleAfterReplyPolls >= 2) {
            if (nudgeCount < 1 && deadline - Date.now() > 10000) {
              nudgeCount++;
              feedbackBaseline = Number(extracted.feedbackCount || 0);
              idleAfterReplyPolls = 0;
              await submitViaNativeCdp(readyTarget, {
                rawPrompt: flowDom.buildAutoNudgePrompt(prompt),
              }).catch(() => null);
              continue;
            }
            const diag = await captureDiagnostic(readyTarget, {
              includeScreenshot: true,
            });
            return {
              ok: false,
              code: "assistantRepliedWithoutGenerating",
              canSelfDrive: true,
              nudged: nudgeCount > 0,
              message: `Google Flow assistant finished a text reply without starting image generation (nudged=${nudgeCount}, imgCount=${extracted.imgCount ?? 0}). Inspect pageSnapshot/screenshot and use flow_act to follow up.`,
              ...diag,
            };
          }
        } else {
          idleAfterReplyPolls = 0;
        }
      }

      const diag = await captureDiagnostic(readyTarget, {
        includeScreenshot: true,
      });
      return {
        ok: false,
        code: "timeout",
        canSelfDrive: true,
        message: `Timed out waiting for Google Flow image (submit=${submitted.method}${submitted.label ? `:${submitted.label}` : ""}, composerTextLen=${lastPollInfo?.composerTextLen ?? "?"}, imgCount=${lastPollInfo?.imgCount ?? "?"}). Inspect pageSnapshot/screenshot and use flow_act to continue or extract an image.`,
        ...diag,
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

  async function inspect({
    includeScreenshot = true,
    showWindow = false,
    maxElements = 60,
  } = {}) {
    let target = await findFlowTarget().catch(() => null);
    if (!target) {
      await sendCommand("open", {
        show: Boolean(showWindow),
        url: flowDom.FLOW_URL,
      });
      target = await waitForFlowTarget(15000);
    } else if (showWindow) {
      await sendCommand("show");
    }
    if (!target) {
      return {
        ok: false,
        code: "loadTimeout",
        message: "Standalone Google Flow window is not available.",
      };
    }
    const client = await connectCdp(target.webSocketDebuggerUrl, {
      connectTimeout: 3000,
      requestTimeout: 15000,
    });
    try {
      const snapRes = await client.call("Runtime.evaluate", {
        expression: flowDom.buildInteractiveSnapshotExpression({ maxElements }),
        returnByValue: true,
        awaitPromise: true,
      });
      if (snapRes?.exceptionDetails) {
        throw Error(
          snapRes.result?.description || snapRes.exceptionDetails.text,
        );
      }
      const pageSnapshot = snapRes?.result?.value || null;
      let screenshotBase64 = "";
      if (includeScreenshot) {
        const shot = await client
          .call("Page.captureScreenshot", { format: "png" })
          .catch(() => null);
        if (shot?.data && typeof shot.data === "string") {
          screenshotBase64 = shot.data;
        }
      }
      return {
        ok: true,
        standalone: true,
        pageSnapshot,
        ...(screenshotBase64 ? { screenshotBase64 } : {}),
      };
    } finally {
      client.close();
    }
  }

  async function act(options = {}) {
    const action = String(options.action || "").trim();
    if (!action) {
      return { ok: false, code: "invalidAction", message: "action is required." };
    }
    let target = await findFlowTarget().catch(() => null);
    if (!target) {
      await sendCommand("open", {
        show: Boolean(options.showWindow),
        url: flowDom.FLOW_URL,
      });
      target = await waitForFlowTarget(15000);
    } else if (options.showWindow) {
      await sendCommand("show");
    }
    if (!target) {
      return {
        ok: false,
        code: "loadTimeout",
        message: "Standalone Google Flow window is not available.",
      };
    }

    if (action === "wait") {
      const waitMs = Math.max(100, Math.min(15000, Number(options.ms) || 2000));
      await sleep(waitMs);
      const diag = await captureDiagnostic(target, {
        includeScreenshot: Boolean(options.includeScreenshot),
      });
      return { ok: true, action: "wait", waitedMs: waitMs, ...diag };
    }

    if (action === "navigate") {
      const rawUrl = String(options.url || "").trim();
      if (classifyUrl(rawUrl) !== "flow") {
        return {
          ok: false,
          code: "invalidUrl",
          message:
            "Navigation is restricted to https://flow.google.com or https://labs.google.",
        };
      }
      await sendCommand("navigate", {
        url: rawUrl,
        show: Boolean(options.showWindow),
      });
      await sleep(1500);
      const refreshed = (await waitForFlowTarget(8000)) || target;
      const diag = await captureDiagnostic(refreshed, {
        includeScreenshot: Boolean(options.includeScreenshot),
      });
      return { ok: true, action: "navigate", url: rawUrl, ...diag };
    }

    if (action === "extract_image") {
      const extracted = await evalOnTarget(
        target,
        flowDom.buildExtractImagesExpression([], 1, {
          targetMime: options.targetMime || "",
          imageIndex: Number.isInteger(options.imageIndex)
            ? options.imageIndex
            : null,
        }),
        35000,
      );
      if (!extracted?.found || !extracted.images?.length) {
        const diag = await captureDiagnostic(target, {
          includeScreenshot: true,
        });
        return {
          ok: false,
          code: "noImageFound",
          message:
            extracted?.alertText ||
            "No generated image (>=256x256) was found on the Google Flow page yet.",
          ...diag,
        };
      }
      return {
        ok: true,
        standalone: true,
        action: "extract_image",
        images: extracted.images,
        url: target.url,
      };
    }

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

    try {
      if (action === "click") {
        let x = Number(options.x);
        let y = Number(options.y);
        let matched = null;
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          matched = await evalIn(
            flowDom.buildResolveTargetExpression({
              ref: options.ref,
              text: options.text,
            }),
          );
          if (!matched?.found) {
            return {
              ok: false,
              code: "targetNotFound",
              message: `Could not locate click target (ref=${options.ref || ""}, text=${options.text || ""}). Call flow_inspect to refresh refs.`,
            };
          }
          x = matched.x;
          y = matched.y;
        }
        await dispatchClick(client, x, y);
        await sleep(500);
        const diag = await captureDiagnostic(target, {
          includeScreenshot: Boolean(options.includeScreenshot),
          client,
        });
        return {
          ok: true,
          action: "click",
          ...(matched ? { target: matched } : { x, y }),
          ...diag,
        };
      }

      if (action === "fill") {
        const value = String(options.value ?? options.text ?? "");
        let matched = null;
        if (options.ref || options.targetText) {
          matched = await evalIn(
            flowDom.buildResolveTargetExpression({
              ref: options.ref,
              text: options.targetText,
            }),
          );
        } else {
          const prep = await evalIn(flowDom.buildPrepareComposerExpression({}));
          if (prep?.found) matched = prep;
        }
        if (!matched?.found) {
          return {
            ok: false,
            code: "targetNotFound",
            message: "Could not locate input field to fill.",
          };
        }
        if (options.clear !== false) {
          await evalIn(flowDom.buildClearComposerExpression()).catch(() => {});
        }
        await dispatchClick(client, matched.x, matched.y);
        await sleep(100);
        if (options.clear !== false) {
          await dispatchSelectAllAndDelete(client);
          await sleep(80);
        }
        if (value) {
          await client.call("Input.insertText", { text: value });
        }
        await sleep(250);
        const diag = await captureDiagnostic(target, {
          includeScreenshot: Boolean(options.includeScreenshot),
          client,
        });
        return { ok: true, action: "fill", textLen: value.length, ...diag };
      }

      if (action === "press") {
        if (options.ref || options.text) {
          const matched = await evalIn(
            flowDom.buildResolveTargetExpression({
              ref: options.ref,
              text: options.text,
            }),
          );
          if (matched?.found) {
            await dispatchClick(client, matched.x, matched.y);
            await sleep(80);
          }
        }
        const key = String(options.key || "Enter");
        await dispatchKeyChord(client, key);
        await sleep(500);
        const diag = await captureDiagnostic(target, {
          includeScreenshot: Boolean(options.includeScreenshot),
          client,
        });
        return { ok: true, action: "press", key, ...diag };
      }

      return {
        ok: false,
        code: "unsupportedAction",
        message: `Unsupported flow_act action: ${action}`,
      };
    } finally {
      client.close();
    }
  }

  return {
    isSupported,
    open,
    status,
    generateImage,
    inspect,
    act,
    sendCommand,
  };
}

module.exports = {
  createStandaloneFlowDriver,
  isFlowPageTarget,
  classifyUrl,
};
