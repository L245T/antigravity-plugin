"use strict";
// Controls an independent native Electron BrowserWindow (sharing persist:agpa-gemini)
// via native-controller's file channel and direct CDP page inspection.
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { connect } = require("./cdp-connection.cjs");
const flowDom = require("./flow-dom.cjs");
const {
  appendFlowEvent,
  getRecentLedgerRemoteUrls,
} = require("./flow-image.cjs");

const COOKIE_TRUSTED_HOSTS = new Set([
  "flow.google.com",
  "labs.google",
  "www.flowmusic.app",
  "flowmusic.app",
  "flowmusic.google",
]);
const MAX_HOST_DOWNLOAD_BYTES = 200 * 1024 * 1024;

const FLOW_ORIGINS = new Set([
  "https://flow.google.com",
  "https://labs.google",
  "https://www.flowmusic.app",
  "https://flowmusic.app",
  "https://flowmusic.google",
]);
const FLOW_MUSIC_ORIGINS = new Set([
  "https://www.flowmusic.app",
  "https://flowmusic.app",
  "https://flowmusic.google",
]);

function isMusicOrigin(raw) {
  try {
    return FLOW_MUSIC_ORIGINS.has(new URL(String(raw || "")).origin);
  } catch {
    return false;
  }
}

function normalizeSessionComparable(raw) {
  try {
    const u = new URL(String(raw || ""));
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

function isExistingSessionPath(raw) {
  try {
    const u = new URL(String(raw || ""));
    return /\/(?:project|session|chat|track|song)\/[^/]+/i.test(u.pathname);
  } catch {
    return false;
  }
}

function mergeUniqueUrls(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const s = typeof item === "string" ? item.trim() : "";
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

const MUSIC_TEMP_ONLY_RE =
  /(?:临时配乐|臨時配樂|临时预览音频|臨時預覽音訊|不会单独保存|不會單獨保存|不会直接.*保存|不會直接.*保存|独立音频|獨立音訊|搭配.*画面|合成.*视频|temporary.*(?:music|audio|track)|not\s+saved\s+(?:directly|separately)|pair.*with.*video)/i;
const DIRECT_REFUSAL_RE =
  /(?:标准模式|標準模式|无法生成|無法生成|deep\s*thinking|standard\s+mode|cannot\s+generate|unable\s+to\s+generate|not\s+supported|不支持|受限|违反|違反|policy)/i;

// Lightweight zero-dependency ISO-BMFF / MP4 metadata reader (mvhd duration + tkhd width/height)
function parseMp4Metadata(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 32) return {};
  let duration = 0;
  let width = 0;
  let height = 0;
  const walk = (start, end, depth) => {
    if (depth > 5) return;
    let offset = start;
    while (offset + 8 <= end) {
      let size = buf.readUInt32BE(offset);
      const type = buf.toString("ascii", offset + 4, offset + 8);
      let headerSize = 8;
      if (size === 1) {
        if (offset + 16 > end) break;
        const hi = buf.readUInt32BE(offset + 8);
        const lo = buf.readUInt32BE(offset + 12);
        size = hi * 0x100000000 + lo;
        headerSize = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < headerSize || offset + size > end) break;
      const bodyStart = offset + headerSize;
      const bodyEnd = offset + size;
      if (type === "moov" || type === "trak") {
        walk(bodyStart, bodyEnd, depth + 1);
      } else if (type === "mvhd" && bodyEnd - bodyStart >= 24) {
        const version = buf[bodyStart];
        if (version === 0 && bodyEnd - bodyStart >= 20) {
          const timescale = buf.readUInt32BE(bodyStart + 12);
          const durUnits = buf.readUInt32BE(bodyStart + 16);
          if (timescale > 0 && durUnits > 0) {
            duration = Math.round((durUnits / timescale) * 10) / 10;
          }
        } else if (version === 1 && bodyEnd - bodyStart >= 32) {
          const timescale = buf.readUInt32BE(bodyStart + 20);
          const hi = buf.readUInt32BE(bodyStart + 24);
          const lo = buf.readUInt32BE(bodyStart + 28);
          const durUnits = hi * 0x100000000 + lo;
          if (timescale > 0 && durUnits > 0) {
            duration = Math.round((durUnits / timescale) * 10) / 10;
          }
        }
      } else if (type === "tkhd" && bodyEnd - bodyStart >= 84) {
        const version = buf[bodyStart];
        const whOffset = version === 1 ? bodyStart + 88 : bodyStart + 76;
        if (whOffset + 8 <= bodyEnd) {
          const w = buf.readUInt32BE(whOffset) >>> 16;
          const h = buf.readUInt32BE(whOffset + 4) >>> 16;
          if (w > 0 && h > 0 && w * h > width * height) {
            width = w;
            height = h;
          }
        }
      }
      offset = bodyEnd;
    }
  };
  try {
    walk(0, buf.length, 0);
  } catch {}
  return {
    ...(width > 0 ? { width } : {}),
    ...(height > 0 ? { height } : {}),
    ...(duration > 0 ? { duration } : {}),
  };
}
const AUTH_ORIGINS = new Set([
  "https://accounts.google.com",
  "https://consent.google.com",
  "https://myaccount.google.com",
]);

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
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
  let cmdWriteChain = Promise.resolve();
  const recentCommands = [];
  const slotRuntime = {
    flow: { busy: false, activeJobController: null },
    flowmusic: { busy: false, activeJobController: null },
  };
  function resolveSlot(rawSlot, fallbackUrl = "", mediaType = "") {
    if (rawSlot === "flowmusic") return "flowmusic";
    if (rawSlot === "flow") return "flow";
    if (mediaType === "music") return "flowmusic";
    if (fallbackUrl && isMusicOrigin(fallbackUrl)) return "flowmusic";
    return "flow";
  }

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
    const run = async () => {
      await fsp.mkdir(path.dirname(requestFile), { recursive: true, mode: 0o700 });
      const nextSeq = ++seq;
      const slot =
        extra.slot === "flow" || extra.slot === "flowmusic"
          ? extra.slot
          : extra.url && isMusicOrigin(extra.url)
            ? "flowmusic"
            : extra.slot || undefined;
      const cmd = {
        action,
        seq: nextSeq,
        at: Date.now(),
        ...extra,
        ...(slot ? { slot } : {}),
      };
      recentCommands.push(cmd);
      const cutoff = Date.now() - 10000;
      while (
        recentCommands.length > 16 ||
        (recentCommands.length > 1 && recentCommands[0].at < cutoff)
      ) {
        recentCommands.shift();
      }
      const payload = {
        version: 1,
        ...cmd,
        commands: recentCommands.slice(),
      };
      const tmp = `${requestFile}.${process.pid}.${nextSeq}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(payload) + "\n", { mode: 0o600 });
      await fsp.rename(tmp, requestFile);
      return nextSeq;
    };
    const next = cmdWriteChain.then(run, run);
    cmdWriteChain = next.catch(() => {});
    return next;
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

  async function findFlowTarget(slot = "") {
    const port = await readDebugPort();
    const res = await fetcher(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const targets = await res.json();
    if (!Array.isArray(targets)) return null;
    const candidates = targets.filter((t) => isFlowPageTarget(t, port));
    if (slot === "flowmusic") {
      return (
        candidates.find((t) => classifyUrl(t.url) === "flow" && isMusicOrigin(t.url)) ||
        candidates.find((t) => classifyUrl(t.url) === "auth") ||
        (candidates.length === 1 ? candidates[0] : null)
      );
    }
    if (slot === "flow") {
      return (
        candidates.find((t) => classifyUrl(t.url) === "flow" && !isMusicOrigin(t.url)) ||
        candidates.find((t) => classifyUrl(t.url) === "auth") ||
        (candidates.length === 1 ? candidates[0] : null)
      );
    }
    return (
      candidates.find((t) => classifyUrl(t.url) === "flow") ||
      candidates[0] ||
      null
    );
  }

  async function waitForFlowTarget(timeoutMs = 20000, signal, slot = "") {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (signal?.aborted) return null;
      const target = await findFlowTarget(slot).catch(() => null);
      if (target) return target;
      await sleep(300, signal);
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

  async function buildDataTransferPayloads(files) {
    const out = [];
    for (const item of files) {
      const filePath = typeof item === "string" ? item : item?.path;
      if (!filePath) continue;
      const st = await fsp.stat(filePath).catch(() => null);
      if (!st || !st.isFile() || st.size <= 0 || st.size > 15 * 1024 * 1024) {
        continue;
      }
      const buf = await fsp.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const mimeType =
        (typeof item === "object" && item?.mimeType) ||
        (ext === ".jpg" || ext === ".jpeg"
          ? "image/jpeg"
          : ext === ".webp"
            ? "image/webp"
            : ext === ".mp4"
              ? "video/mp4"
              : ext === ".webm"
                ? "video/webm"
                : ext === ".mp3"
                  ? "audio/mpeg"
                  : ext === ".wav"
                    ? "audio/wav"
                    : "image/png");
      out.push({
        name: (typeof item === "object" && item?.name) || path.basename(filePath),
        mimeType,
        base64: buf.toString("base64"),
      });
    }
    return out;
  }

  async function dismissAssetPickerOverlayOnClient(client, evalIn, signal) {
    if (!flowDom.buildDismissAssetPickerOverlayExpression) return { hadOverlay: false };
    let res = await evalIn(
      flowDom.buildDismissAssetPickerOverlayExpression(),
    ).catch(() => null);
    if (res?.hadOverlay && res.stillOpen) {
      await dispatchKeyChord(client, "Escape").catch(() => {});
      await sleep(260, signal);
      const recheck = await evalIn(
        flowDom.buildDismissAssetPickerOverlayExpression(),
      ).catch(() => null);
      if (recheck) {
        res = {
          hadOverlay: true,
          dismissed: !recheck.stillOpen,
          stillOpen: Boolean(recheck.stillOpen),
          method: `${res.method || "dom"}+cdp-escape`,
        };
      }
    }
    if (res?.hadOverlay) {
      await appendFlowEvent(configDir, "flow.asset_overlay_dismissed", {
        dismissed: Boolean(res.dismissed),
        stillOpen: Boolean(res.stillOpen),
        method: res.method || "",
      });
    }
    return res || { hadOverlay: false };
  }

  async function uploadFilesViaCdp(
    target,
    rawFiles,
    { slot = "reference", ref = "", text = "", signal } = {},
  ) {
    const startedAt = Date.now();
    const list = (Array.isArray(rawFiles) ? rawFiles : [rawFiles]).filter(Boolean);
    const filePaths = list
      .map((item) => (typeof item === "string" ? item : item?.path))
      .filter((p) => typeof p === "string" && p.length > 0);
    if (!filePaths.length) {
      return { ok: false, code: "noFiles", message: "No valid local file paths to upload." };
    }

    let chooserEvent = null;
    let chooserWaiter = null;
    const client = await connectCdp(target.webSocketDebuggerUrl, {
      connectTimeout: 3000,
      requestTimeout: 20000,
      onEvent(ev) {
        if (ev?.method === "Page.fileChooserOpened") {
          chooserEvent = ev.params || {};
          if (chooserWaiter) {
            const resolve = chooserWaiter;
            chooserWaiter = null;
            resolve(chooserEvent);
          }
        }
      },
    });
    const evalIn = async (expression, opts = {}) => {
      const res = await client.call("Runtime.evaluate", {
        expression,
        returnByValue: opts.returnByValue !== false,
        awaitPromise: true,
      });
      if (res?.exceptionDetails) {
        throw Error(res.result?.description || res.exceptionDetails.text);
      }
      return opts.returnByValue === false ? res?.result : res?.result?.value;
    };
    const setFilesOnMarkedInput = async () => {
      const obj = await evalIn(
        `(() => {
          const all = [];
          const visit = (root) => {
            if (!root) return;
            try { for (const el of root.querySelectorAll('input[type="file"][data-agpa-flow-file-input="1"]')) all.push(el); } catch {}
            try { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) visit(el.shadowRoot); } } catch {}
          };
          visit(document);
          return all[0] || document.querySelector('input[type="file"]');
        })()`,
        { returnByValue: false },
      ).catch(() => null);
      if (!obj?.objectId) return false;
      const nodeRes = await client
        .call("DOM.requestNode", { objectId: obj.objectId })
        .catch(() => null);
      if (!nodeRes?.nodeId) return false;
      await client.call("DOM.setFileInputFiles", {
        nodeId: nodeRes.nodeId,
        files: filePaths,
      });
      return true;
    };

    try {
      await client.call("Page.enable").catch(() => {});
      await client.call("DOM.enable").catch(() => {});
      await client
        .call("Page.setInterceptFileChooserDialog", { enabled: true })
        .catch(() => {});

      const beforeAttach = await evalIn(flowDom.buildCountAttachmentsExpression()).catch(
        () => ({ count: 0 }),
      );
      const loc = await evalIn(
        flowDom.buildLocateUploadTriggerExpression({ slot, ref, text }),
      ).catch(() => null);

      let method = "";
      let uploaded = false;

      // Strategy 1: Direct DOM.setFileInputFiles on existing <input type="file"> (no UI click needed)
      if (!ref && !text && loc?.hasFileInput) {
        uploaded = await setFilesOnMarkedInput().catch(() => false);
        if (uploaded) method = "cdp_file_input";
      }

      // Strategy 2: Click upload trigger while intercepting Page.fileChooserOpened silently
      if (!uploaded && loc?.trigger && Number.isFinite(loc.trigger.x) && Number.isFinite(loc.trigger.y)) {
        chooserEvent = null;
        const chooserPromise = new Promise((resolve) => {
          chooserWaiter = resolve;
          setTimeout(() => {
            if (chooserWaiter === resolve) {
              chooserWaiter = null;
              resolve(null);
            }
          }, 1800);
        });
        await dispatchClick(client, loc.trigger.x, loc.trigger.y);
        const ev = await chooserPromise;
        if (ev?.backendNodeId) {
          await client.call("DOM.setFileInputFiles", {
            backendNodeId: ev.backendNodeId,
            files: filePaths,
          });
          uploaded = true;
          method = "cdp_file_chooser";
        } else {
          // Clicking may have revealed a submenu or dynamically mounted an <input type="file">
          await sleep(250, signal);
          await evalIn(flowDom.buildLocateUploadTriggerExpression({ slot })).catch(() => null);
          uploaded = await setFilesOnMarkedInput().catch(() => false);
          if (uploaded) method = "cdp_file_input_after_click";
        }
      }

      // Strategy 3: DataTransfer paste/drop fallback (handles custom dropzones / shadow editors)
      if (!uploaded) {
        const payloads = await buildDataTransferPayloads(list);
        if (payloads.length) {
          const dtRes = await evalIn(
            flowDom.buildInjectDataTransferFilesExpression(payloads, { slot }),
          ).catch(() => null);
          if (dtRes?.ok) {
            uploaded = true;
            method = dtRes.method || "dom_drop_paste";
          }
        }
      }

      if (!uploaded) {
        await dismissAssetPickerOverlayOnClient(client, evalIn, signal);
        await appendFlowEvent(configDir, "flow.files_upload_failed", {
          slot,
          fileCount: filePaths.length,
          elapsedMs: Date.now() - startedAt,
        });
        return {
          ok: false,
          code: "uploadFailed",
          message: `Could not attach ${filePaths.length} file(s) to Google Flow (${slot}). Inspect pageSnapshot and use flow_act with action 'upload_files' + explicit ref/text.`,
        };
      }

      // Close any lingering "Add asset / 添加素材" modal overlay opened during Strategy 2 before counting attachments or submitting
      await dismissAssetPickerOverlayOnClient(client, evalIn, signal);

      // Wait briefly for thumbnail/chip attachment or upload spinner to settle
      let finalAttachCount = Number(beforeAttach?.count || 0);
      const settleDeadline = Date.now() + 3500;
      while (Date.now() < settleDeadline) {
        if (signal?.aborted) break;
        await sleep(350, signal);
        const cur = await evalIn(flowDom.buildCountAttachmentsExpression()).catch(
          () => null,
        );
        if (cur) {
          finalAttachCount = Number(cur.count || 0);
          if (finalAttachCount > Number(beforeAttach?.count || 0) && !cur.hasBusy) {
            break;
          }
        }
      }

      // Wait for submit button to become enabled (handles transient disabled state while large images decode)
      const submitReadyDeadline = Date.now() + 3500;
      while (Date.now() < submitReadyDeadline) {
        if (signal?.aborted) break;
        const submitState = await evalIn(
          flowDom.buildLocateSubmitButtonExpression(),
        ).catch(() => null);
        if (!submitState || (submitState.found && !submitState.disabled)) {
          break;
        }
        await sleep(200, signal);
      }

      await appendFlowEvent(configDir, "flow.files_uploaded", {
        slot,
        method,
        fileCount: filePaths.length,
        exts: filePaths.map((p) => path.extname(p).toLowerCase()),
        attachmentCountBefore: Number(beforeAttach?.count || 0),
        attachmentCountAfter: finalAttachCount,
        elapsedMs: Date.now() - startedAt,
      });
      return {
        ok: true,
        method,
        slot,
        fileCount: filePaths.length,
        attachmentCount: finalAttachCount,
      };
    } finally {
      await client
        .call("Page.setInterceptFileChooserDialog", { enabled: false })
        .catch(() => {});
      client.close();
    }
  }

  async function submitViaNativeCdp(
    target,
    {
      prompt,
      aspectRatio,
      model,
      rawPrompt,
      mediaType = "image",
      promptMode = "rewrite",
      sessionMode = "auto",
      duration = "",
      count = 1,
      editMode = "",
      videoMode = "",
      referenceImageCount = 0,
      hasStartFrame = false,
      hasEndFrame = false,
      cameraMotion = "",
      withAudio,
      instrumental,
      lyrics = "",
      style = "",
    },
  ) {
    const finalPrompt =
      typeof rawPrompt === "string" && rawPrompt.trim()
        ? rawPrompt.trim()
        : flowDom.formatFlowPrompt({
            prompt,
            aspectRatio,
            model,
            mediaType,
            promptMode,
            sessionMode,
            duration,
            count,
            editMode,
            videoMode,
            referenceImageCount,
            hasStartFrame,
            hasEndFrame,
            cameraMotion,
            withAudio,
            instrumental,
            lyrics,
            style,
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
      // Ensure no lingering asset-picker overlay blocks composer clicks or submit button
      await dismissAssetPickerOverlayOnClient(client, evalIn);
      const prep = await evalIn(
        flowDom.buildPrepareComposerExpression({
          aspectRatio,
          model,
          mediaType,
          videoMode,
          editMode,
        }),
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
            mediaType,
            promptMode,
            sessionMode,
            duration,
            count,
            editMode,
            videoMode,
            referenceImageCount,
            hasStartFrame,
            hasEndFrame,
            cameraMotion,
            withAudio,
            instrumental,
            lyrics,
            style,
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
      const hasAttachments =
        Number(referenceImageCount || 0) > 0 ||
        Boolean(hasStartFrame) ||
        Boolean(hasEndFrame);
      if (
        beforeSubmit.found &&
        Number.isFinite(beforeSubmit.x) &&
        Number.isFinite(beforeSubmit.y)
      ) {
        await dispatchClick(client, beforeSubmit.x, beforeSubmit.y);
        await sleep(800);
        let afterClick = await evalIn(flowDom.buildLocateSubmitButtonExpression());
        if (isSubmitted(beforeSubmit, afterClick)) {
          return {
            ok: true,
            method: `cdp-${beforeSubmit.method}`,
            label: beforeSubmit.label || "",
          };
        }
        // Retry click once after 800ms when attachments were just uploaded and submit was momentarily decoding/disabled
        if (
          hasAttachments &&
          Number(afterClick?.composerTextLen || 0) > 0 &&
          !afterClick?.hasBusy
        ) {
          await sleep(800);
          const retryLoc = await evalIn(flowDom.buildLocateSubmitButtonExpression());
          if (
            retryLoc?.found &&
            !retryLoc.disabled &&
            Number.isFinite(retryLoc.x) &&
            Number.isFinite(retryLoc.y)
          ) {
            await dispatchClick(client, retryLoc.x, retryLoc.y);
            await sleep(800);
            afterClick = await evalIn(flowDom.buildLocateSubmitButtonExpression());
            if (isSubmitted(beforeSubmit, afterClick)) {
              return {
                ok: true,
                method: `cdp-retry-${retryLoc.method || beforeSubmit.method}`,
                label: retryLoc.label || beforeSubmit.label || "",
              };
            }
          }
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

  async function inspectTarget(slot = "") {
    const target = await findFlowTarget(slot).catch(() => null);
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

  async function open({ url = flowDom.FLOW_URL, slot, busy: busyFlag } = {}) {
    const slotKey = resolveSlot(slot, url);
    await sendCommand("open", {
      slot: slotKey,
      show: true,
      url,
      ...(typeof busyFlag === "boolean" ? { busy: busyFlag } : {}),
    });
    const target = await waitForFlowTarget(10000, null, slotKey);
    return { ok: true, standalone: true, slot: slotKey, url: target?.url || url };
  }

  async function close({ slot } = {}) {
    await sendCommand("close", slot ? { slot } : {}).catch(() => {});
    return { ok: true, standalone: true, closed: true };
  }

  async function cancel(reason = "cancelled", slot = "") {
    const targets =
      slot && slotRuntime[slot]
        ? [[slot, slotRuntime[slot]]]
        : Object.entries(slotRuntime);
    for (const [slotKey, rt] of targets) {
      try {
        rt.activeJobController?.abort(reason);
      } catch {}
      // Keep shared background window alive and muted; never destroy another window's slot on cancel
      await sendCommand("setBusy", { slot: slotKey, busy: false }).catch(() => {});
    }
    return { ok: true, standalone: true, cancelled: true };
  }

  async function status() {
    const [winSt, flowInspected, musicInspected] = await Promise.all([
      readWindowStatus(),
      inspectTarget("flow"),
      inspectTarget("flowmusic"),
    ]);
    const primary = flowInspected.target
      ? flowInspected
      : musicInspected.target
        ? musicInspected
        : flowInspected;
    const anyBusy = Boolean(slotRuntime.flow.busy || slotRuntime.flowmusic.busy);
    return {
      standalone: true,
      mounted: Boolean(winSt?.open || flowInspected.target || musicInspected.target),
      visible: Boolean(winSt?.visible),
      busy: anyBusy,
      partition: "persist:agpa-gemini",
      url: primary.url || winSt?.url || "",
      state: primary.state,
      slots: {
        flow: {
          open: Boolean(winSt?.slots?.flow?.open || flowInspected.target),
          visible: Boolean(winSt?.slots?.flow?.visible),
          muted: winSt?.slots?.flow ? Boolean(winSt.slots.flow.muted) : true,
          busy: Boolean(slotRuntime.flow.busy),
          url: flowInspected.url || winSt?.slots?.flow?.url || "",
          state: flowInspected.state,
        },
        flowmusic: {
          open: Boolean(winSt?.slots?.flowmusic?.open || musicInspected.target),
          visible: Boolean(winSt?.slots?.flowmusic?.visible),
          muted: winSt?.slots?.flowmusic ? Boolean(winSt.slots.flowmusic.muted) : true,
          busy: Boolean(slotRuntime.flowmusic.busy),
          url: musicInspected.url || winSt?.slots?.flowmusic?.url || "",
          state: musicInspected.state,
        },
      },
      ...(primary.debugHint ? { debugHint: primary.debugHint } : {}),
      ...(primary.error ? { error: primary.error } : {}),
    };
  }

  async function downloadMediaViaHost(
    target,
    extracted,
    { mediaType = "video", signal } = {},
  ) {
    const rawUrl = String(extracted?.downloadUrl || "").trim();
    if (!rawUrl) {
      return { ok: false, fetchError: extracted?.fetchError || "missingUrl" };
    }
    let currentUrl;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      return { ok: false, fetchError: "invalidDownloadUrl" };
    }
    if (
      currentUrl.protocol !== "https:" &&
      !(currentUrl.protocol === "http:" && currentUrl.hostname === "127.0.0.1")
    ) {
      return { ok: false, fetchError: "unsupportedProtocol" };
    }

    // Retrieve session cookies from the isolated Flow BrowserWindow via CDP
    let cookieHeader = "";
    const client = await connectCdp(target.webSocketDebuggerUrl, {
      connectTimeout: 3000,
      requestTimeout: 10000,
    }).catch(() => null);
    if (client) {
      try {
        const res = await client
          .call("Network.getCookies", {
            urls: [
              rawUrl,
              "https://flow.google.com/",
              "https://labs.google/",
              "https://www.flowmusic.app/",
              "https://flowmusic.app/",
            ],
          })
          .catch(() => null);
        const list = Array.isArray(res?.cookies) ? res.cookies : [];
        const pairs = [];
        const seen = new Set();
        for (const c of list) {
          if (!c?.name || typeof c.value !== "string" || seen.has(c.name)) continue;
          seen.add(c.name);
          pairs.push(`${c.name}=${c.value}`);
        }
        cookieHeader = pairs.join("; ");
      } finally {
        client.close();
      }
    }

    let targetReferer = "https://flow.google.com/";
    try {
      const tu = new URL(String(target?.url || ""));
      if (FLOW_ORIGINS.has(tu.origin)) targetReferer = `${tu.origin}/`;
    } catch {}
    const initialHost = currentUrl.hostname;
    let resp = null;
    for (let hop = 0; hop < 6; hop++) {
      const headers = {
        Accept: "*/*",
      };
      const attachCookie =
        cookieHeader &&
        (COOKIE_TRUSTED_HOSTS.has(currentUrl.hostname) ||
          currentUrl.hostname === initialHost);
      if (attachCookie) {
        headers.Cookie = cookieHeader;
        headers.Referer = targetReferer;
      }
      try {
        resp = await fetcher(currentUrl.href, {
          method: "GET",
          headers,
          redirect: "manual",
          ...(signal ? { signal } : {}),
        });
      } catch (err) {
        return {
          ok: false,
          fetchError: err?.message || "hostFetchFailed",
        };
      }
      if ([301, 302, 303, 307, 308].includes(resp.status)) {
        const loc = resp.headers?.get?.("location") || "";
        if (!loc) return { ok: false, fetchError: `redirect_${resp.status}_noLocation` };
        let nextUrl;
        try {
          nextUrl = new URL(loc, currentUrl.href);
        } catch {
          return { ok: false, fetchError: "invalidRedirectUrl" };
        }
        if (
          nextUrl.protocol !== "https:" &&
          !(nextUrl.protocol === "http:" && nextUrl.hostname === "127.0.0.1")
        ) {
          return { ok: false, fetchError: "unsafeRedirectProtocol" };
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!resp || !resp.ok) {
      return {
        ok: false,
        fetchError: `hostHttp_${resp?.status || 0}`,
      };
    }
    const ctHeader = String(resp.headers?.get?.("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (ctHeader.startsWith("text/html")) {
      return { ok: false, fetchError: "unexpectedHtmlResponse" };
    }
    const clen = Number(resp.headers?.get?.("content-length") || 0);
    if (clen > MAX_HOST_DOWNLOAD_BYTES) {
      return { ok: false, fetchError: "mediaTooLarge" };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (!buf.length) {
      return { ok: false, fetchError: "emptyHostDownload" };
    }
    if (buf.length > MAX_HOST_DOWNLOAD_BYTES) {
      return { ok: false, fetchError: "mediaTooLarge" };
    }
    const defaultMime = mediaType === "video" ? "video/mp4" : "audio/mpeg";
    const mimeType =
      ctHeader && ctHeader !== "application/octet-stream"
        ? ctHeader
        : extracted?.mimeType || defaultMime;
    const ext =
      mediaType === "video"
        ? mimeType.includes("webm")
          ? ".webm"
          : mimeType.includes("quicktime") || mimeType.includes("mov")
            ? ".mov"
            : ".mp4"
        : mimeType.includes("wav")
          ? ".wav"
          : mimeType.includes("ogg")
            ? ".ogg"
            : mimeType.includes("m4a") || mimeType.includes("audio/mp4")
              ? ".m4a"
              : mimeType.includes("aac")
                ? ".aac"
                : ".mp3";
    const tmpDir = path.join(configDir, "flow-image", "tmp");
    await fsp.mkdir(tmpDir, { recursive: true, mode: 0o700 });
    const tempFilePath = path.join(tmpDir, `flow-dl-${crypto.randomUUID()}${ext}`);
    await fsp.writeFile(tempFilePath, buf, { mode: 0o600 });
    let finalWidth = Number(extracted?.width || 0) || 0;
    let finalHeight = Number(extracted?.height || 0) || 0;
    let finalDuration =
      Number.isFinite(Number(extracted?.duration)) && Number(extracted?.duration) > 0
        ? Math.round(Number(extracted.duration) * 10) / 10
        : 0;
    if (
      (!finalWidth || !finalHeight || !finalDuration) &&
      (ext === ".mp4" || ext === ".mov" || ext === ".m4a" || mimeType.includes("mp4"))
    ) {
      const probed = parseMp4Metadata(buf);
      if (!finalWidth && probed.width) finalWidth = probed.width;
      if (!finalHeight && probed.height) finalHeight = probed.height;
      if (!finalDuration && probed.duration) finalDuration = probed.duration;
    }
    await appendFlowEvent(configDir, "flow.media_host_downloaded", {
      mediaType,
      mimeType,
      bytes: buf.length,
      width: finalWidth,
      height: finalHeight,
      duration: finalDuration,
    });
    return {
      ok: true,
      item: {
        tempFilePath,
        mimeType,
        bytes: buf.length,
        ...(finalWidth ? { width: finalWidth } : {}),
        ...(finalHeight ? { height: finalHeight } : {}),
        ...(finalDuration ? { duration: finalDuration } : {}),
      },
    };
  }

  async function resolveExtractedMedia(target, extracted, mediaType, signal) {
    if (Array.isArray(extracted?.media) && extracted.media.length > 0) {
      return { ok: true, media: extracted.media };
    }
    if (extracted?.needsHostDownload && extracted.downloadUrl) {
      const dl = await downloadMediaViaHost(target, extracted, {
        mediaType,
        signal,
      });
      if (dl.ok && dl.item) {
        return { ok: true, media: [dl.item] };
      }
      return {
        ok: false,
        code: dl.fetchError === "mediaTooLarge" ? "mediaTooLarge" : "mediaFetchFailed",
        fetchError: dl.fetchError || extracted.fetchError || "downloadFailed",
        downloadUrl: extracted.downloadUrl,
      };
    }
    return {
      ok: false,
      code: extracted?.tooLarge ? "mediaTooLarge" : "noMediaFound",
      fetchError: extracted?.fetchError || "",
      downloadUrl: extracted?.downloadUrl || "",
    };
  }

  async function generateMedia(mediaType = "image", options = {}) {
    const type = flowDom.normalizeMediaType(mediaType);
    const slotKey = resolveSlot(options.slot, options.targetSessionUrl || "", type);
    const rt = slotRuntime[slotKey];
    if (rt.busy) {
      return {
        ok: false,
        code: "busy",
        slot: slotKey,
        message: `Another Google Flow ${type} generation is already running in slot '${slotKey}'.`,
      };
    }
    const prompt = String(options.prompt || "").trim();
    if (!prompt) {
      return { ok: false, code: "invalidPrompt", message: "Prompt is required." };
    }
    const defaultTimeout = type === "image" ? 120000 : 180000;
    const maxTimeout = type === "image" ? 140000 : 240000;
    const timeoutMs = Math.max(
      15000,
      Math.min(maxTimeout, Number(options.timeoutMs) || defaultTimeout),
    );
    const startedAt = Date.now();
    const requestedCount =
      type === "image" ? flowDom.normalizeImageCount(options.count, 1) : 1;
    const deadline = startedAt + timeoutMs;
    const jobController = new AbortController();
    const jobSignal = jobController.signal;
    const extSignal = options.signal || null;
    const onExtAbort = () => {
      try {
        jobController.abort(extSignal?.reason || "cancelled");
      } catch {}
    };
    if (extSignal) {
      if (extSignal.aborted) {
        onExtAbort();
      } else {
        extSignal.addEventListener("abort", onExtAbort, { once: true });
      }
    }
    rt.activeJobController = jobController;
    rt.busy = true;
    let busyCleared = false;
    const abortResult = async () => {
      const reason = String(jobSignal.reason || "cancelled");
      busyCleared = true;
      // Never close the shared slot window on cancel/timeout; clear busy and keep hidden & muted
      await sendCommand("setBusy", { slot: slotKey, busy: false }).catch(() => {});
      return {
        ok: false,
        code: "cancelled",
        slot: slotKey,
        reason,
        message: "Google Flow generation was cancelled.",
      };
    };

    const targetHomeUrl =
      type === "music" ? flowDom.FLOW_MUSIC_URL : flowDom.FLOW_URL;
    const rawSessionMode = flowDom.normalizeSessionMode
      ? flowDom.normalizeSessionMode(
          options.sessionMode || (options.newProject ? "new" : "auto"),
        )
      : options.newProject
        ? "new"
        : "auto";
    let effectiveSessionMode = rawSessionMode;
    const wantNewSession =
      rawSessionMode === "new" ||
      Boolean(options.newProject) ||
      (rawSessionMode === "branch" && type === "music");
    const explicitSessionUrl =
      typeof options.targetSessionUrl === "string" &&
      classifyUrl(options.targetSessionUrl) === "flow"
        ? options.targetSessionUrl
        : "";
    const fallbackLastSessionUrl =
      !wantNewSession &&
      !explicitSessionUrl &&
      typeof options.lastSessionUrl === "string" &&
      classifyUrl(options.lastSessionUrl) === "flow"
        ? options.lastSessionUrl
        : "";
    const desiredSessionUrl = wantNewSession ? "" : explicitSessionUrl;
    const openUrl = desiredSessionUrl || fallbackLastSessionUrl || targetHomeUrl;

    async function waitForComposerReady(startTarget, softMs = 25000) {
      let clickedProject = false;
      let curTarget = startTarget;
      let completeLoadingSince = 0;
      let consentSeenSince = 0;
      const phase1SoftLimit = Math.min(deadline, Date.now() + softMs);
      while (Date.now() < deadline) {
        if (jobSignal.aborted) return { aborted: true };
        const st = await inspectTarget(slotKey);
        if (jobSignal.aborted) return { aborted: true };
        if (st.target) curTarget = st.target;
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
          consentSeenSince = 0;
          await sleep(1200, jobSignal);
          continue;
        }
        if (
          st.state === "needs_sign_in" ||
          st.state === "needs_consent" ||
          st.state === "needs_human_check"
        ) {
          completeLoadingSince = 0;
          if (st.state === "needs_sign_in" || st.state === "needs_human_check") {
            if (options.showWindow) {
              busyCleared = true;
              await sendCommand("show", { slot: slotKey, busy: false });
            }
            break;
          }
          // Brief grace window for needs_consent in case landing page auto-redirects into project
          consentSeenSince ||= Date.now();
          if (Date.now() - consentSeenSince >= 5000) {
            if (options.showWindow) {
              busyCleared = true;
              await sendCommand("show", { slot: slotKey, busy: false });
            }
            break;
          }
        } else if (st.state === "loading") {
          consentSeenSince = 0;
          if (st.readyState === "complete") {
            completeLoadingSince ||= Date.now();
            if (Date.now() - completeLoadingSince >= 10000) break;
          } else if (Date.now() >= phase1SoftLimit) {
            break;
          }
        } else {
          consentSeenSince = 0;
          if (st.readyState === "complete") {
            completeLoadingSince ||= Date.now();
            if (Date.now() - completeLoadingSince >= 3500) break;
          } else if (Date.now() >= phase1SoftLimit) {
            break;
          }
        }
        await sleep(1200, jobSignal);
      }
      if (jobSignal.aborted) return { aborted: true };
      const preCheck = await inspectTarget(slotKey);
      if (jobSignal.aborted) return { aborted: true };
      return { aborted: false, preCheck, readyTarget: preCheck.target || curTarget };
    }

    try {
      if (jobSignal.aborted) return await abortResult();
      await sendCommand("open", {
        slot: slotKey,
        show: Boolean(options.showWindow),
        url: openUrl,
        busy: true,
      });

      let initialTarget = await waitForFlowTarget(20000, jobSignal, slotKey);
      if (jobSignal.aborted) return await abortResult();
      if (!initialTarget) {
        return {
          ok: false,
          code: "loadTimeout",
          message: "Standalone Google Flow window did not appear in time.",
        };
      }

      // Route to target session URL or ensure slot matches its platform origin
      if (classifyUrl(initialTarget.url) === "flow") {
        const onMusicSite = isMusicOrigin(initialTarget.url);
        const needExplicitNavigate =
          Boolean(desiredSessionUrl) &&
          normalizeSessionComparable(initialTarget.url) !==
            normalizeSessionComparable(desiredSessionUrl);
        const wrongPlatformSite =
          (type === "music" && !onMusicSite) || (type !== "music" && onMusicSite);
        if (needExplicitNavigate || wrongPlatformSite) {
          const navUrl = needExplicitNavigate
            ? desiredSessionUrl
            : fallbackLastSessionUrl || targetHomeUrl;
          await sendCommand("navigate", {
            slot: slotKey,
            url: navUrl,
            show: Boolean(options.showWindow),
            busy: true,
          });
          await sleep(1200, jobSignal);
          if (jobSignal.aborted) return await abortResult();
          const switched = await waitForFlowTarget(15000, jobSignal, slotKey);
          if (switched) initialTarget = switched;
        }
      }

      // Phase 1: wait for composer ready while staying hidden in background unless showWindow is explicitly true
      let phase1 = await waitForComposerReady(initialTarget, 25000);
      if (phase1.aborted) return await abortResult();
      let { preCheck, readyTarget } = phase1;
      let fallbackRebuilt = false;

      // Prepare mutable prompt/reference parameters (may be adjusted if cloud session 404 triggers fallback rebuild)
      let effectivePrompt = prompt;
      let effectiveEditMode = options.editMode || "";
      let effectiveStyle = options.style || "";
      let effectiveLyrics = options.lyrics || "";
      const refImages = Array.isArray(options.referenceImages)
        ? [...options.referenceImages]
        : [];
      const refMedia = Array.isArray(options.referenceMedia)
        ? [...options.referenceMedia]
        : [];

      // Fallback rebuild when refining an expired/deleted cloud session URL
      if (
        (preCheck.state !== "ready" || !preCheck.target) &&
        desiredSessionUrl &&
        options.parentAsset &&
        preCheck.state !== "needs_sign_in" &&
        preCheck.state !== "needs_human_check" &&
        preCheck.state !== "needs_consent"
      ) {
        fallbackRebuilt = true;
        effectiveSessionMode = "new";
        await sendCommand("navigate", {
          slot: slotKey,
          url: targetHomeUrl,
          show: Boolean(options.showWindow),
          busy: true,
        });
        await sleep(1200, jobSignal);
        if (jobSignal.aborted) return await abortResult();
        const rebuiltTarget =
          (await waitForFlowTarget(15000, jobSignal, slotKey)) || readyTarget;
        phase1 = await waitForComposerReady(rebuiltTarget, 20000);
        if (phase1.aborted) return await abortResult();
        preCheck = phase1.preCheck;
        readyTarget = phase1.readyTarget;
        if (preCheck.state === "ready" && preCheck.target) {
          const parent = options.parentAsset;
          if (
            type === "image" &&
            refImages.length === 0 &&
            Array.isArray(parent.localPaths) &&
            parent.localPaths[0] &&
            fs.existsSync(parent.localPaths[0])
          ) {
            refImages.push(parent.localPaths[0]);
            if (!effectiveEditMode) effectiveEditMode = "edit";
          } else if (type === "music") {
            if (!effectiveStyle && parent.style) effectiveStyle = parent.style;
            if (!effectiveLyrics && parent.lyrics) effectiveLyrics = parent.lyrics;
            if ((options.promptMode || "rewrite") !== "passthrough" && parent.prompt) {
              effectivePrompt = `${parent.prompt}\n${prompt}`;
            }
          }
        }
      }

      if (preCheck.state !== "ready" || !preCheck.target) {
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
          ...(preCheck.state === "needs_sign_in"
            ? { reason: "isolated_embedded_session" }
            : {}),
          canSelfDrive:
            preCheck.state !== "needs_sign_in" &&
            preCheck.state !== "needs_human_check",
          message:
            preCheck.state === "needs_sign_in"
              ? flowDom.NEEDS_SIGN_IN_MESSAGE
              : preCheck.state === "needs_human_check"
                ? "Google Flow requires human verification. Complete the check in the standalone Google Flow window and retry."
                : `Google Flow composer is not ready (state=${preCheck.state}${preCheck.debugHint ? `, hint=${preCheck.debugHint}` : ""}). You can inspect the page snapshot and use flow_inspect / flow_act to navigate or select the right control.`,
          ...diag,
        };
      }
      readyTarget = preCheck.target;

      // Dismiss harmless changelog / onboarding tour overlays so they never block buttons
      await evalOnTarget(
        readyTarget,
        flowDom.buildDismissBenignOverlaysExpression(),
        5000,
      ).catch(() => null);

      // Guaranteed fresh project/session when session_mode === "new" (or music branch)
      if (wantNewSession && !fallbackRebuilt) {
        const beforeNewUrl = readyTarget.url || "";
        const np = await evalOnTarget(
          readyTarget,
          flowDom.buildNewProjectActionExpression(),
          8000,
        ).catch(() => null);
        const afterClickUrl = np?.afterUrl || "";
        const stayedOnOldSession =
          isExistingSessionPath(beforeNewUrl) &&
          !np?.chatCleared &&
          (!afterClickUrl ||
            normalizeSessionComparable(afterClickUrl) ===
              normalizeSessionComparable(beforeNewUrl));
        if (!np?.clicked || stayedOnOldSession) {
          await sendCommand("navigate", {
            slot: slotKey,
            url: targetHomeUrl,
            show: Boolean(options.showWindow),
            busy: true,
          });
        }
        await sleep(1500, jobSignal);
        if (jobSignal.aborted) return await abortResult();
        const refreshed = await waitForFlowTarget(10000, jobSignal, slotKey);
        if (refreshed) readyTarget = refreshed;
        const postNewPhase1 = await waitForComposerReady(readyTarget, 15000);
        if (postNewPhase1.aborted) return await abortResult();
        if (postNewPhase1.preCheck?.target) {
          readyTarget = postNewPhase1.preCheck.target;
        }
      }

      // Prepare target mode/sub-mode before uploading local reference/frame files
      const hasStartFrame = Boolean(options.startFrameFile);
      const hasEndFrame = Boolean(options.endFrameFile);
      const hasAnyUploads =
        refImages.length > 0 ||
        hasStartFrame ||
        hasEndFrame ||
        refMedia.length > 0;

      if (hasAnyUploads) {
        await evalOnTarget(
          readyTarget,
          flowDom.buildPrepareComposerExpression({
            aspectRatio: options.aspectRatio,
            model: options.model,
            mediaType: type,
            videoMode: options.videoMode || "",
            editMode: effectiveEditMode,
          }),
          10000,
        ).catch(() => null);
        await sleep(200, jobSignal);

        const uploadBatches = [];
        if (type === "image" && refImages.length) {
          uploadBatches.push({ slot: "reference", files: refImages });
        } else if (type === "video") {
          if (options.startFrameFile) {
            uploadBatches.push({
              slot: "start_frame",
              files: [options.startFrameFile],
            });
          }
          if (options.endFrameFile) {
            uploadBatches.push({
              slot: "end_frame",
              files: [options.endFrameFile],
            });
          }
          if (refImages.length) {
            uploadBatches.push({ slot: "ingredients", files: refImages });
          }
        } else if (type === "music" && refMedia.length) {
          uploadBatches.push({ slot: "media", files: refMedia });
        }

        for (const batch of uploadBatches) {
          if (jobSignal.aborted) return await abortResult();
          const upRes = await uploadFilesViaCdp(readyTarget, batch.files, {
            slot: batch.slot,
            signal: jobSignal,
          });
          if (!upRes?.ok) {
            const diag = await captureDiagnostic(readyTarget, {
              includeScreenshot: true,
            });
            return {
              ok: false,
              code: upRes?.code || "uploadFailed",
              canSelfDrive: true,
              message:
                upRes?.message ||
                `Failed to upload reference files (${batch.slot}) to Google Flow. Inspect pageSnapshot and use flow_act upload_files.`,
              ...diag,
            };
          }
        }
      }

      // Music hydration settle window + ledger historical clip URL deduplication (prevents 11s stale-track race)
      let knownTrackCardCount = 0;
      let knownCardSigs = [];
      let knownLibraryTopSig = "";
      let knownPlayerTitle = "";
      let musicCtxAudioUrls = [];
      if (type === "music" && isMusicOrigin(readyTarget.url)) {
        const hydrationMs =
          options.hydrationWaitMs !== undefined
            ? Math.max(0, Math.min(3000, Number(options.hydrationWaitMs) || 0))
            : 1200;
        if (hydrationMs > 0) {
          await sleep(hydrationMs, jobSignal);
          if (jobSignal.aborted) return await abortResult();
        }
        const musicCtx = await evalOnTarget(
          readyTarget,
          flowDom.buildSnapshotMusicContextExpression(),
          8000,
        ).catch(() => null);
        if (musicCtx && typeof musicCtx === "object") {
          knownTrackCardCount = Number(musicCtx.trackCardCount || 0) || 0;
          knownCardSigs = Array.isArray(musicCtx.trackCardSigs)
            ? musicCtx.trackCardSigs.filter((s) => typeof s === "string" && s)
            : [];
          knownLibraryTopSig = String(musicCtx.libraryTopSig || "");
          knownPlayerTitle = String(musicCtx.playerTitle || "");
          const ctxAudios = musicCtx.audioUrls || musicCtx.audioSrcs;
          if (Array.isArray(ctxAudios)) {
            musicCtxAudioUrls = ctxAudios;
          }
        }
      }

      const rawBaseline =
        (await evalOnTarget(
          readyTarget,
          flowDom.buildSnapshotMediaExpression(type),
          8000,
        ).catch(() => [])) || [];
      const ledgerHistoryUrls =
        type === "music"
          ? await getRecentLedgerRemoteUrls(configDir, "music", 60).catch(() => [])
          : [];
      const baseline = mergeUniqueUrls(
        rawBaseline,
        musicCtxAudioUrls,
        ledgerHistoryUrls,
      );
      const turnBaseline =
        (await evalOnTarget(
          readyTarget,
          flowDom.buildSnapshotTurnStateExpression(),
          8000,
        ).catch(() => null)) || { feedbackCount: 0 };

      if (jobSignal.aborted) return await abortResult();
      const promptMode = options.promptMode || "rewrite";
      const injectedCountHint =
        type === "image" &&
        promptMode !== "passthrough" &&
        !flowDom.hasExplicitImageCount(effectivePrompt);
      const submitted = await submitViaNativeCdp(readyTarget, {
        prompt: effectivePrompt,
        aspectRatio: options.aspectRatio,
        model: options.model,
        mediaType: type,
        promptMode,
        sessionMode: effectiveSessionMode,
        duration: options.duration || "",
        count: requestedCount,
        editMode: effectiveEditMode,
        videoMode: options.videoMode || "",
        referenceImageCount: refImages.length + refMedia.length,
        hasStartFrame,
        hasEndFrame,
        cameraMotion: options.cameraMotion || "",
        withAudio: options.withAudio,
        instrumental: options.instrumental,
        lyrics: effectiveLyrics,
        style: effectiveStyle,
      });
      await appendFlowEvent(configDir, "flow.prompt_submitted", {
        mediaType: type,
        ok: Boolean(submitted?.ok),
        method: submitted?.method || "",
        label: submitted?.label || "",
        promptLen: prompt.length,
        requestedCount,
        injectedCountHint,
      });
      if (jobSignal.aborted) return await abortResult();
      if (!submitted?.ok) {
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

      // Phase 2: poll for newly generated media (wait briefly for multi-image batches to settle)
      let lastPollInfo = null;
      let feedbackBaseline = Number(turnBaseline.feedbackCount || 0);
      let assistantTurnBaseline = Number(turnBaseline.assistantTurnCount || 0);
      let chatTextBaseline = Number(turnBaseline.chatTextLen || 0);
      let sawBusy = false;
      let idleAfterReplyPolls = 0;
      let nudgeCount = 0;
      let firstFreshSeenAt = 0;
      let lastLoggedPollSig = "";
      const extractLimit = Math.max(requestedCount, 4);
      const pollIntervalMs = type === "image" ? 1500 : 2500;
      while (Date.now() < deadline) {
        await sleep(pollIntervalMs, jobSignal);
        if (jobSignal.aborted) return await abortResult();
        const st = await inspectTarget(slotKey);
        if (jobSignal.aborted) return await abortResult();
        if (st.target) readyTarget = st.target;
        if (st.state === "needs_sign_in") {
          if (options.showWindow) {
            busyCleared = true;
            await sendCommand("show", { slot: slotKey, busy: false });
          }
          const diag = await captureDiagnostic(readyTarget, {
            includeScreenshot: true,
          });
          return {
            ok: false,
            code: "needs_sign_in",
            needsUserAction: true,
            reason: "isolated_embedded_session",
            canSelfDrive: false,
            message: flowDom.NEEDS_SIGN_IN_MESSAGE,
            ...diag,
          };
        }
        if (st.state === "needs_human_check") {
          if (!options.showWindow) {
            const diag = await captureDiagnostic(readyTarget, {
              includeScreenshot: true,
            });
            return {
              ok: false,
              code: "needs_human_check",
              needsUserAction: true,
              canSelfDrive: false,
              message:
                "Google Flow requires human verification. Open the Google Flow window via Settings or flow_open_window to complete verification, then retry.",
              ...diag,
            };
          }
          await sendCommand("show", { slot: slotKey });
          idleAfterReplyPolls = 0;
          continue;
        }
        if (!readyTarget) continue;
        const canDefer =
          type === "image" &&
          deadline - Date.now() > 8000 &&
          (!firstFreshSeenAt || Date.now() - firstFreshSeenAt < 6000);
        const extracted = await evalOnTarget(
          readyTarget,
          type === "image"
            ? flowDom.buildExtractImagesExpression(baseline, extractLimit, {
                targetMime: options.targetMime || "",
                deferIfBusy: canDefer,
                minExpectedCount: requestedCount,
              })
            : flowDom.buildExtractMediaExpression(type, baseline, {
                targetMime: options.targetMime || "",
                knownCardCount: knownTrackCardCount,
                knownCardSigs,
                knownLibraryTopSig,
                knownPlayerTitle,
                trySwitchIfBusyEnded: type === "music" && sawBusy,
                requireIdle: type === "music",
              }),
          45000,
        ).catch(() => null);
        if (jobSignal.aborted) return await abortResult();
        if (extracted) {
          lastPollInfo = extracted;
          if (extracted.deferred && !firstFreshSeenAt) {
            firstFreshSeenAt = Date.now();
          }
          const pollSig = `${extracted.rawFreshCount ?? -1}|${extracted.uniqueFreshCount ?? -1}|${extracted.hasBusy ? 1 : 0}|${extracted.hasProgress ? 1 : 0}|${extracted.deferred ? 1 : 0}|${extracted.hasNewMusicCard ? 1 : 0}`;
          if (pollSig !== lastLoggedPollSig) {
            lastLoggedPollSig = pollSig;
            await appendFlowEvent(configDir, "flow.poll_state", {
              mediaType: type,
              slot: slotKey,
              rawFreshCount: extracted.rawFreshCount ?? 0,
              uniqueFreshCount: extracted.uniqueFreshCount ?? 0,
              hasBusy: Boolean(extracted.hasBusy),
              hasProgress: Boolean(extracted.hasProgress),
              deferred: Boolean(extracted.deferred),
              ...(extracted.hasNewMusicCard ? { hasNewMusicCard: true } : {}),
              elapsedMs: Date.now() - startedAt,
            });
          }
        }
        if (extracted?.creditApproval?.needed) {
          busyCleared = true;
          await sendCommand("setBusy", { slot: slotKey, busy: false }).catch(() => {});
          const diag = await captureDiagnostic(readyTarget, {
            includeScreenshot: true,
          });
          const snapApproval = diag?.pageSnapshot?.creditApproval || {};
          const approvalPrompt =
            snapApproval.approvalPrompt ||
            extracted.creditApproval.prompt ||
            "Google Flow requests credit approval before generating.";
          const approveRef = snapApproval.approveRef || "";
          const approveAlwaysRef = snapApproval.approveAlwaysRef || "";
          const rejectRef = snapApproval.rejectRef || "";
          await appendFlowEvent(configDir, "flow.credit_approval_required", {
            mediaType: type,
            slot: slotKey,
            approvalPrompt,
            approveRef,
            rejectRef,
            elapsedMs: Date.now() - startedAt,
          });
          return {
            ok: false,
            code: "needs_credit_approval",
            needsUserAction: true,
            canSelfDrive: true,
            slot: slotKey,
            sessionUrl: st.url || readyTarget.url || "",
            approvalPrompt,
            ...(approveRef ? { approveRef } : {}),
            ...(approveAlwaysRef ? { approveAlwaysRef } : {}),
            ...(rejectRef ? { rejectRef } : {}),
            message: `Google Flow requests credit approval before generating: "${approvalPrompt}". Do NOT auto-approve; ask the user for confirmation first, then click approve (ref=${approveRef || "inspect"}) or reject (ref=${rejectRef || "inspect"}) via flow_act.`,
            ...diag,
          };
        }
        if (type === "image" && extracted?.found && extracted.images?.length) {
          if (!options.showWindow) {
            busyCleared = true;
            await sendCommand("hide", { slot: slotKey, busy: false });
          }
          const remoteUrls = mergeUniqueUrls(
            extracted.images.map((img) => img?.src || img?.remoteUrl || ""),
          );
          return {
            ok: true,
            standalone: true,
            slot: slotKey,
            mediaType: "image",
            images: extracted.images,
            remoteUrls,
            ...(fallbackRebuilt ? { fallbackRebuilt: true } : {}),
            url: extracted.pageUrl || st.url || readyTarget.url,
          };
        }
        if (type !== "image" && extracted?.found) {
          const resolved = await resolveExtractedMedia(
            readyTarget,
            extracted,
            type,
            jobSignal,
          );
          if (jobSignal.aborted) return await abortResult();
          if (resolved.ok && resolved.media?.length) {
            if (!options.showWindow) {
              busyCleared = true;
              await sendCommand("hide", { slot: slotKey, busy: false });
            }
            const remoteUrls = mergeUniqueUrls(
              [extracted.downloadUrl || ""],
              resolved.media.map((m) => m?.remoteUrl || m?.src || ""),
            );
            const trackTitle = String(
              extracted.trackTitle || resolved.media[0]?.title || "",
            ).trim();
            return {
              ok: true,
              standalone: true,
              slot: slotKey,
              mediaType: type,
              media: resolved.media,
              remoteUrls,
              ...(trackTitle ? { title: trackTitle } : {}),
              ...(fallbackRebuilt ? { fallbackRebuilt: true } : {}),
              url: extracted.pageUrl || st.url || readyTarget.url,
            };
          }
          const diag = await captureDiagnostic(readyTarget, {
            includeScreenshot: true,
          });
          return {
            ok: false,
            code: resolved.code || "mediaFetchFailed",
            canSelfDrive: true,
            mediaType: type,
            ...(resolved.fetchError ? { fetchError: resolved.fetchError } : {}),
            ...(resolved.downloadUrl ? { downloadUrl: resolved.downloadUrl } : {}),
            message:
              resolved.code === "mediaTooLarge"
                ? `Google Flow generated the ${type} asset, but it exceeds transfer size limit. Open Google Flow to download it directly.`
                : `Google Flow generated the ${type} asset (${resolved.downloadUrl || "media element found"}), but downloading it failed (${resolved.fetchError || "fetchFailed"}).`,
            ...diag,
          };
        }
        if (type !== "image" && extracted?.tooLarge) {
          return {
            ok: false,
            code: "mediaTooLarge",
            canSelfDrive: true,
            mediaType: type,
            downloadUrl: extracted.downloadUrl || "",
            message: `Google Flow generated the ${type} asset, but it exceeds inline transfer size limit. Click "Open in standalone window" or use flow_open_window to download it directly.`,
          };
        }
        if (extracted?.alertText) {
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
        if (extracted?.hasBusy || extracted?.hasProgress) {
          sawBusy = true;
        }
        const hasNewAssistantTurn = Boolean(
          extracted &&
            (Number(extracted.feedbackCount || 0) > feedbackBaseline ||
              Number(extracted.assistantTurnCount || 0) > assistantTurnBaseline ||
              (sawBusy && Number(extracted.chatTextLen || 0) > chatTextBaseline + 15)),
        );
        // NEVER trigger repliedWithoutGenerating auto-nudge once a new track card or Library item has appeared
        // (or on the poll immediately after attempting to click a track card to switch the global player)
        if (type === "music" && (extracted?.hasNewMusicCard || (sawBusy && extracted?.openedThumbCard))) {
          idleAfterReplyPolls = 0;
          continue;
        }
        const repliedWithoutGenerating = Boolean(
          extracted &&
            !extracted.deferred &&
            !extracted.hasNewMusicCard &&
            !extracted.hasBusy &&
            !extracted.hasProgress &&
            extracted.composerTextLen === 0 &&
            hasNewAssistantTurn,
        );
        if (repliedWithoutGenerating) {
          idleAfterReplyPolls++;
          if (idleAfterReplyPolls >= 2) {
            const latestText = String(extracted.latestAssistantText || "").trim();
            if (type === "music" && MUSIC_TEMP_ONLY_RE.test(latestText)) {
              const diag = await captureDiagnostic(readyTarget, {
                includeScreenshot: true,
              });
              return {
                ok: false,
                code: "musicRequiresVideoExport",
                canSelfDrive: true,
                nudged: false,
                ...(latestText ? { latestAssistantText: latestText } : {}),
                message: `Google Flow generated the music as a temporary soundtrack that is not saved directly as an <audio> asset: "${latestText}". Pair it with a minimal video in this session and extract audio, or use https://www.flowmusic.app/ for direct Lyria 4 audio generation and export.`,
                ...diag,
              };
            }
            const shouldSkipNudge = DIRECT_REFUSAL_RE.test(latestText);
            if (!shouldSkipNudge && nudgeCount < 1 && deadline - Date.now() > 10000) {
              nudgeCount++;
              feedbackBaseline = Number(extracted.feedbackCount || 0);
              assistantTurnBaseline = Number(extracted.assistantTurnCount || 0);
              chatTextBaseline = Number(extracted.chatTextLen || 0);
              sawBusy = false;
              idleAfterReplyPolls = 0;
              await submitViaNativeCdp(readyTarget, {
                rawPrompt: flowDom.buildAutoNudgePrompt(
                  prompt,
                  type,
                  requestedCount,
                ),
                mediaType: type,
                count: requestedCount,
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
              ...(latestText ? { latestAssistantText: latestText } : {}),
              message: latestText
                ? `Google Flow assistant replied without generating ${type}: "${latestText}"`
                : `Google Flow assistant finished a text reply without starting ${type} generation (nudged=${nudgeCount}). Inspect pageSnapshot/screenshot and use flow_act to follow up.`,
              ...diag,
            };
          }
        } else {
          idleAfterReplyPolls = 0;
        }
      }

      if (jobSignal.aborted) return await abortResult();
      const diag = await captureDiagnostic(readyTarget, {
        includeScreenshot: true,
      });
      return {
        ok: false,
        code: "timeout",
        canSelfDrive: true,
        sessionUrl: readyTarget?.url || "",
        baselineRemoteUrls: baseline.slice(0, 30),
        canRecoverLatest: true,
        message: `Timed out waiting for Google Flow ${type} (submit=${submitted.method}${submitted.label ? `:${submitted.label}` : ""}, composerTextLen=${lastPollInfo?.composerTextLen ?? "?"}). Inspect pageSnapshot/screenshot and use flow_act to continue or extract.`,
        ...diag,
      };
    } catch (e) {
      if (jobSignal.aborted) return await abortResult();
      return {
        ok: false,
        code: "operationFailed",
        message: e?.message || `Standalone Google Flow ${type} generation failed.`,
      };
    } finally {
      extSignal?.removeEventListener?.("abort", onExtAbort);
      if (rt.activeJobController === jobController) {
        rt.activeJobController = null;
      }
      rt.busy = false;
      if (!busyCleared) {
        await sendCommand("setBusy", { slot: slotKey, busy: false }).catch(() => {});
      }
    }
  }

  async function generateImage(options = {}) {
    return generateMedia("image", options);
  }
  async function generateVideo(options = {}) {
    return generateMedia("video", options);
  }
  async function generateMusic(options = {}) {
    return generateMedia("music", options);
  }

  async function inspect({
    includeScreenshot = true,
    showWindow = false,
    maxElements = 60,
    slot = "",
  } = {}) {
    const slotKey = resolveSlot(slot);
    const defaultUrl =
      slotKey === "flowmusic" ? flowDom.FLOW_MUSIC_URL : flowDom.FLOW_URL;
    let target = await findFlowTarget(slot ? slotKey : "").catch(() => null);
    let openedFresh = false;
    if (!target) {
      openedFresh = true;
      await sendCommand("open", {
        slot: slotKey,
        show: Boolean(showWindow),
        url: defaultUrl,
      });
      target = await waitForFlowTarget(15000, null, slot ? slotKey : "");
    } else if (showWindow) {
      await sendCommand("show", { slot: slotKey });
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
      let pageSnapshot = null;
      const waitLimit = openedFresh ? Date.now() + 7000 : Date.now() + 1800;
      while (true) {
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
        pageSnapshot = snapRes?.result?.value || null;
        const hasContent = Boolean(
          pageSnapshot &&
            ((Array.isArray(pageSnapshot.elements) &&
              pageSnapshot.elements.length > 0) ||
              (typeof pageSnapshot.textSnippet === "string" &&
                pageSnapshot.textSnippet.trim().length > 20) ||
              pageSnapshot.composer?.found),
        );
        if (hasContent || Date.now() >= waitLimit) break;
        await sleep(600);
      }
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
    const expectedSessionUrl =
      typeof options.expectedSessionUrl === "string" &&
      classifyUrl(options.expectedSessionUrl) === "flow"
        ? options.expectedSessionUrl
        : "";
    const inferredSlot = resolveSlot(
      options.slot,
      expectedSessionUrl || options.url || "",
      options.mediaType || "",
    );
    const hasExplicitSlotHint = Boolean(
      options.slot ||
        expectedSessionUrl ||
        options.mediaType === "music" ||
        (options.url && isMusicOrigin(options.url)),
    );
    const slotKey = inferredSlot;
    const defaultHomeUrl =
      slotKey === "flowmusic" ? flowDom.FLOW_MUSIC_URL : flowDom.FLOW_URL;
    let target = await findFlowTarget(hasExplicitSlotHint ? slotKey : "").catch(
      () => null,
    );
    if (!target) {
      await sendCommand("open", {
        slot: slotKey,
        show: Boolean(options.showWindow),
        url: expectedSessionUrl || defaultHomeUrl,
      });
      target = await waitForFlowTarget(
        15000,
        null,
        hasExplicitSlotHint ? slotKey : "",
      );
    } else if (options.showWindow) {
      await sendCommand("show", { slot: slotKey });
    }
    if (!target) {
      return {
        ok: false,
        code: "loadTimeout",
        message: "Standalone Google Flow window is not available.",
      };
    }

    // Guardrail: expected_session_url check prevents clicking stale refs on a different session
    if (
      expectedSessionUrl &&
      normalizeSessionComparable(target.url) !==
        normalizeSessionComparable(expectedSessionUrl)
    ) {
      if (action === "extract_image" || action === "extract_media") {
        await sendCommand("navigate", {
          slot: slotKey,
          url: expectedSessionUrl,
          show: Boolean(options.showWindow),
        });
        await sleep(1500);
        const recovered = await waitForFlowTarget(10000, null, slotKey);
        if (recovered) target = recovered;
      } else if (action === "click" || action === "fill" || action === "press") {
        return {
          ok: false,
          code: "sessionChanged",
          slot: slotKey,
          currentUrl: target.url || "",
          expectedSessionUrl,
          message: `Target Flow page changed (current=${target.url || "unknown"}, expected=${expectedSessionUrl}). Re-run flow_inspect before clicking or typing to avoid acting on stale refs.`,
        };
      }
    }

    if (action === "wait") {
      const waitMs = Math.max(100, Math.min(15000, Number(options.ms) || 2000));
      await sleep(waitMs);
      const diag = await captureDiagnostic(target, {
        includeScreenshot: Boolean(options.includeScreenshot),
      });
      return { ok: true, action: "wait", waitedMs: waitMs, ...diag };
    }

    if (action === "new_project") {
      const beforeUrl = target.url || "";
      const fallbackHome = isMusicOrigin(beforeUrl)
        ? flowDom.FLOW_MUSIC_URL
        : flowDom.FLOW_URL;
      const np = await evalOnTarget(
        target,
        flowDom.buildNewProjectActionExpression(),
        8000,
      ).catch(() => null);
      const stayedOnOld =
        isExistingSessionPath(beforeUrl) &&
        !np?.chatCleared &&
        (!np?.afterUrl ||
          normalizeSessionComparable(np.afterUrl) ===
            normalizeSessionComparable(beforeUrl));
      if (!np?.clicked || stayedOnOld) {
        await sendCommand("navigate", {
          slot: isMusicOrigin(beforeUrl) ? "flowmusic" : "flow",
          url: fallbackHome,
          show: Boolean(options.showWindow),
        });
      }
      await sleep(1500);
      const refreshed =
        (await waitForFlowTarget(8000, null, isMusicOrigin(beforeUrl) ? "flowmusic" : "flow")) ||
        target;
      const diag = await captureDiagnostic(refreshed, {
        includeScreenshot: Boolean(options.includeScreenshot),
      });
      return {
        ok: true,
        action: "new_project",
        method: np?.clicked && !stayedOnOld ? "click" : "navigate",
        ...diag,
      };
    }

    if (action === "upload_files") {
      const files =
        Array.isArray(options.uploadFiles) && options.uploadFiles.length
          ? options.uploadFiles
          : Array.isArray(options.filePaths)
            ? options.filePaths
            : [];
      const upRes = await uploadFilesViaCdp(target, files, {
        slot: options.uploadSlot || "reference",
        ref: options.ref || "",
        text: options.text || "",
      });
      const diag = await captureDiagnostic(target, {
        includeScreenshot: Boolean(options.includeScreenshot),
      });
      return {
        action: "upload_files",
        ...upRes,
        ...diag,
      };
    }

    if (action === "navigate") {
      const rawUrl = String(options.url || "").trim();
      if (classifyUrl(rawUrl) !== "flow") {
        return {
          ok: false,
          code: "invalidUrl",
          message:
            "Navigation is restricted to https://flow.google.com, https://labs.google, or https://www.flowmusic.app.",
        };
      }
      const navSlot = resolveSlot(options.slot, rawUrl);
      await sendCommand("navigate", {
        slot: navSlot,
        url: rawUrl,
        show: Boolean(options.showWindow),
      });
      await sleep(1500);
      const refreshed = (await waitForFlowTarget(8000, null, navSlot)) || target;
      const diag = await captureDiagnostic(refreshed, {
        includeScreenshot: Boolean(options.includeScreenshot),
      });
      return { ok: true, action: "navigate", slot: navSlot, url: rawUrl, ...diag };
    }

    if (action === "extract_image" || action === "extract_media") {
      const mType =
        action === "extract_image"
          ? "image"
          : flowDom.normalizeMediaType(options.mediaType || "image");
      const mIdx = Number.isInteger(options.mediaIndex)
        ? options.mediaIndex
        : Number.isInteger(options.imageIndex)
          ? options.imageIndex
          : null;
      const extracted = await evalOnTarget(
        target,
        mType === "image"
          ? flowDom.buildExtractImagesExpression([], 1, {
              targetMime: options.targetMime || "",
              imageIndex: mIdx,
            })
          : flowDom.buildExtractMediaExpression(mType, [], {
              targetMime: options.targetMime || "",
              mediaIndex: mIdx,
            }),
        45000,
      );
      if (mType === "image") {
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
          action,
          mediaType: "image",
          images: extracted.images,
          remoteUrls: mergeUniqueUrls(
            extracted.images.map((img) => img?.src || img?.remoteUrl || ""),
          ),
          url: target.url,
        };
      }
      if (extracted?.found) {
        const resolved = await resolveExtractedMedia(target, extracted, mType);
        if (resolved.ok && resolved.media?.length) {
          const trackTitle = String(
            extracted.trackTitle || resolved.media[0]?.title || "",
          ).trim();
          return {
            ok: true,
            standalone: true,
            action,
            mediaType: mType,
            media: resolved.media,
            remoteUrls: mergeUniqueUrls(
              [extracted.downloadUrl || ""],
              resolved.media.map((m) => m?.remoteUrl || m?.src || ""),
            ),
            ...(trackTitle ? { title: trackTitle } : {}),
            url: target.url,
          };
        }
        const diag = await captureDiagnostic(target, {
          includeScreenshot: true,
        });
        return {
          ok: false,
          code: resolved.code || "mediaFetchFailed",
          mediaType: mType,
          ...(resolved.fetchError ? { fetchError: resolved.fetchError } : {}),
          ...(resolved.downloadUrl ? { downloadUrl: resolved.downloadUrl } : {}),
          message:
            extracted?.alertText ||
            (resolved.code === "mediaTooLarge"
              ? `Generated ${mType} exceeds transfer size limit.`
              : `Found ${mType} element on Google Flow, but download failed (${resolved.fetchError || "fetchFailed"}).`),
          ...diag,
        };
      }
      const diag = await captureDiagnostic(target, {
        includeScreenshot: true,
      });
      return {
        ok: false,
        code: extracted?.tooLarge ? "mediaTooLarge" : "noMediaFound",
        mediaType: mType,
        ...(extracted?.fetchError ? { fetchError: extracted.fetchError } : {}),
        ...(extracted?.downloadUrl ? { downloadUrl: extracted.downloadUrl } : {}),
        message:
          extracted?.alertText ||
          (extracted?.tooLarge
            ? `Generated ${mType} exceeds inline transfer size limit.`
            : `No generated ${mType} was found on the Google Flow page yet.`),
        ...diag,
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

      if (action === "scroll") {
        const scrollRes = await evalIn(
          flowDom.buildDomActExpression({
            action: "scroll",
            ref: options.ref || "",
            text: options.text || "",
            scrollDirection: options.scrollDirection || "down",
            scrollAmount: options.scrollAmount || 500,
          }),
        );
        await sleep(300);
        const diag = await captureDiagnostic(target, {
          includeScreenshot: Boolean(options.includeScreenshot),
          client,
        });
        return { ...(scrollRes || { ok: true, action: "scroll" }), ...diag };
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
    close,
    cancel,
    status,
    generateImage,
    generateVideo,
    generateMusic,
    inspect,
    act,
    sendCommand,
  };
}

module.exports = {
  createStandaloneFlowDriver,
  isFlowPageTarget,
  classifyUrl,
  parseMp4Metadata,
};
