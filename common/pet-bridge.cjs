"use strict";

// NDJSON over stdin/stdout bridge and state-machine mapper for the native 3D/2D desktop pet.
const { spawn } = require("node:child_process");

const STABLE_PET_STYLES = Object.freeze([
  "prism",
  "gemini",
  "ferro",
  "mobius",
]);
const DEV_PET_STYLES = Object.freeze([
  "gemini_chan",
  "neko_chan",
  "shiba_chan",
  "ghost_chan",
]);
const PET_STYLES = Object.freeze([...STABLE_PET_STYLES, ...DEV_PET_STYLES]);
const isDevPetStyle = (value) => DEV_PET_STYLES.includes(value);
const POWER_MODES = Object.freeze(["auto", "ac", "battery"]);
const PET_STATES = Object.freeze([
  "idle",
  "thinking",
  "streaming",
  "attention",
  "celebrate",
  "error",
  "sleep",
]);
const PERSISTENT_STATES = new Set(["attention", "celebrate", "error"]);
const FORBIDDEN_COMMANDS = new Set(["set_context", "context_warn"]);
const MAX_SUBAGENTS = 10;
const HIGH_SPEED_TOK_THRESHOLD = 60;
const HIGH_SPEED_EXIT_THRESHOLD = 45;
const MULTI_WINDOW_ANNOUNCE_MS = 10 * 1000;
const FOCUSED_COMPLETE_MS = 4 * 1000;
const SLEEP_IDLE_MS = 5 * 60 * 1000;
const TOK_THROTTLE_MS = 500;
const CRASH_WINDOW_MS = 60 * 1000;
const MAX_CRASHES_IN_WINDOW = 3;

function clampSubagents(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_SUBAGENTS, Math.floor(n));
}

function normalizeStyle(value) {
  return PET_STYLES.includes(value) ? value : "prism";
}

function normalizePowerMode(value) {
  return POWER_MODES.includes(value) ? value : "auto";
}

/**
 * Pure state mapper from Antigravity host activity snapshot to pet protocol state.
 * Strictly omits context warnings (set_context / context_warn are removed by design).
 */
function derivePetState(snapshot = {}, prevContext = {}) {
  const now = Number.isFinite(snapshot.now) ? snapshot.now : Date.now();
  const subagents = clampSubagents(snapshot.subagents);
  const tokPerSec = Number.isFinite(snapshot.tokPerSec)
    ? Math.max(0, Math.round(snapshot.tokPerSec))
    : 0;
  const dark = Boolean(snapshot.isDark);
  const geminiView = Boolean(snapshot.isGeminiView);
  const conversationKey =
    typeof snapshot.conversationKey === "string"
      ? snapshot.conversationKey
      : "";
  const prevKey =
    typeof prevContext.conversationKey === "string"
      ? prevContext.conversationKey
      : "";
  const switchedConversation = Boolean(
    conversationKey && prevKey && conversationKey !== prevKey,
  );

  const hasTurnSignal =
    snapshot.completedTurnCount !== undefined ||
    snapshot.lastTurnFinished !== undefined;
  const completedTurnCount = Number.isFinite(snapshot.completedTurnCount)
    ? snapshot.completedTurnCount
    : 0;
  const lastTurnStamp =
    typeof snapshot.lastTurnStamp === "string" ? snapshot.lastTurnStamp : "";

  let wasWorking = switchedConversation
    ? false
    : Boolean(prevContext.wasWorking);
  let lastWorkingAt = switchedConversation
    ? 0
    : Number(prevContext.lastWorkingAt) || 0;
  let workingBaselineTurns = switchedConversation
    ? completedTurnCount
    : Number.isFinite(prevContext.workingBaselineTurns)
      ? prevContext.workingBaselineTurns
      : completedTurnCount;
  let workingBaselineStamp = switchedConversation
    ? lastTurnStamp
    : typeof prevContext.workingBaselineStamp === "string"
      ? prevContext.workingBaselineStamp
      : lastTurnStamp;
  let celebrateActive = switchedConversation
    ? false
    : Boolean(prevContext.celebrateActive);
  let celebrateSince = switchedConversation
    ? 0
    : Number(prevContext.celebrateSince) || 0;
  let idleSince = switchedConversation
    ? now
    : Number(prevContext.idleSince) || now;

  const isActiveWork = Boolean(
    snapshot.isWorking ||
    snapshot.isStreaming ||
    snapshot.isThinking ||
    snapshot.hasActiveTasks ||
    subagents > 0,
  );
  const isHighSpeedStreaming = Boolean(
    (snapshot.isStreaming || snapshot.isWorking) &&
    tokPerSec > HIGH_SPEED_TOK_THRESHOLD,
  );

  let state;
  let bubble = undefined;

  if (snapshot.hasAttention) {
    if (!wasWorking) {
      workingBaselineTurns = completedTurnCount;
      workingBaselineStamp = lastTurnStamp;
    }
    state = "attention";
    bubble = snapshot.attentionBubble || undefined;
    celebrateActive = false;
    wasWorking = true;
    lastWorkingAt = now;
    idleSince = now;
  } else if (snapshot.hasError) {
    state = "error";
    bubble = snapshot.errorBubble || undefined;
    celebrateActive = false;
    wasWorking = false;
    lastWorkingAt = 0;
    workingBaselineTurns = completedTurnCount;
    workingBaselineStamp = lastTurnStamp;
    idleSince = now;
  } else if (isHighSpeedStreaming) {
    if (!wasWorking) {
      workingBaselineTurns = completedTurnCount;
      workingBaselineStamp = lastTurnStamp;
    }
    state = "streaming";
    celebrateActive = false;
    wasWorking = true;
    lastWorkingAt = now;
    idleSince = now;
  } else if (isActiveWork) {
    if (!wasWorking) {
      workingBaselineTurns = completedTurnCount;
      workingBaselineStamp = lastTurnStamp;
    }
    // Normal working / output mode (including <=60 tok/s, tool calls, subtasks, background tasks)
    state = "thinking";
    celebrateActive = false;
    wasWorking = true;
    lastWorkingAt = now;
    idleSince = now;
  } else {
    if (wasWorking) {
      const turnTrulyCompleted = !hasTurnSignal
        ? true
        : Boolean(
            snapshot.lastTurnFinished &&
            (completedTurnCount > workingBaselineTurns ||
              (lastTurnStamp && lastTurnStamp !== workingBaselineStamp)),
          );
      if (turnTrulyCompleted) {
        // Whole conversation turn finished (final turn-end bar visible, no active tasks/subagents)
        celebrateActive = true;
        celebrateSince = now;
        wasWorking = false;
        lastWorkingAt = 0;
        workingBaselineTurns = completedTurnCount;
        workingBaselineStamp = lastTurnStamp;
        idleSince = now;
      } else if (now - lastWorkingAt > 10000) {
        // Cancelled / abandoned turn with no final turn-end bar after 10s
        wasWorking = false;
        lastWorkingAt = 0;
        idleSince = now;
      }
    } else if (
      celebrateActive &&
      snapshot.userReturnedToHost &&
      now - celebrateSince >= 1500
    ) {
      // Clear persistent celebrate bubble once user returns to Antigravity
      celebrateActive = false;
      idleSince = now;
    }

    if (celebrateActive) {
      state = "celebrate";
      bubble = snapshot.celebrateBubble || undefined;
    } else {
      const idleDuration = Number.isFinite(snapshot.idleMs)
        ? snapshot.idleMs
        : now - idleSince;
      state = idleDuration >= SLEEP_IDLE_MS ? "sleep" : "idle";
    }
  }

  return {
    state,
    bubble,
    subagents,
    tokPerSec,
    dark,
    geminiView,
    nextContext: {
      conversationKey,
      wasWorking,
      lastWorkingAt,
      workingBaselineTurns,
      workingBaselineStamp,
      celebrateActive,
      celebrateSince,
      idleSince,
    },
  };
}

function shortWindowLabel(raw) {
  const clean = String(raw || "")
    .replace(/\s+/g, " ")
    .replace(/\s*[-–—·|]\s*Antigravity$/i, "")
    .replace(/^(?:Antigravity|Gemini|Outside of Project|Not in Project)$/i, "")
    .trim();
  if (!clean) return "";
  return clean.length > 12 ? clean.slice(0, 12) + "…" : clean;
}

function normalizePetLocale(raw) {
  const low = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
  if (!low) return "";
  if (
    low === "zh-tw" ||
    low === "zh-hk" ||
    low === "zh-mo" ||
    low === "zh-hant" ||
    low.includes("hant")
  ) {
    return "zh-TW";
  }
  if (low === "zh" || low.startsWith("zh-")) return "zh";
  const base = low.split("-")[0];
  if (["ja", "fr", "de", "es", "it"].includes(base)) return base;
  return "en";
}

const PET_BUBBLE_TEMPLATES = Object.freeze({
  zh: { attention: "等你确认", celebrate: "任务已完成", error: "执行报错" },
  "zh-TW": { attention: "等你確認", celebrate: "任務已完成", error: "執行錯誤" },
  en: { attention: "Needs input", celebrate: "Task complete", error: "Tool error" },
  ja: { attention: "確認待ち", celebrate: "タスク完了", error: "実行エラー" },
  fr: { attention: "Validation requise", celebrate: "Tâche terminée", error: "Erreur d’outil" },
  de: { attention: "Eingabe nötig", celebrate: "Aufgabe erledigt", error: "Tool-Fehler" },
  es: { attention: "Requiere confirmación", celebrate: "Tarea completada", error: "Error de herramienta" },
  it: { attention: "In attesa di conferma", celebrate: "Attività completata", error: "Errore strumento" },
});

function formatMultiWindowBubble(state, label, customBubble, locale = "zh") {
  if (customBubble) return customBubble;
  if (!label) return undefined;
  const loc = normalizePetLocale(locale) || "zh";
  const dict = PET_BUBBLE_TEMPLATES[loc] || PET_BUBBLE_TEMPLATES.en;
  const prefix = dict[state];
  return prefix ? `${prefix} · ${label}` : undefined;
}

/**
 * Multi-window desktop pet orchestrator:
 * - Each Antigravity window maintains its own independent state machine & read/acknowledged flags.
 * - Single-window (or all other windows idle): celebrate / error stay persistent until the user re-activates (focuses) that window.
 * - Multi-window (other windows active/focused): a finished/errored window announces for 10s, then yields to other windows' live states.
 * - Focused-window completion: brief 4s celebration before returning to idle.
 * - Priority order: P0 attention > P1 10s celebrate queue > P2 10s error queue > P3 streaming (>60 tok/s) > P4 thinking > P5 persistent unread error / celebrate > P6 idle / sleep.
 */
function createPetOrchestrator() {
  const windows = new Map();
  let activeAnnounce = null; // { windowId, kind: 'celebrate'|'error', until }
  let globalLastActiveAt = 0;

  function removeWindow(windowId) {
    windows.delete(windowId);
    if (activeAnnounce?.windowId === windowId) {
      activeAnnounce = null;
    }
  }

  function reset() {
    windows.clear();
    activeAnnounce = null;
    globalLastActiveAt = 0;
  }

  function updateSingleWindow(id, snap, now) {
    let win = windows.get(id);
    const convKey =
      typeof snap.conversationKey === "string" ? snap.conversationKey : "";
    const completedTurnCount = Number.isFinite(snap.completedTurnCount)
      ? snap.completedTurnCount
      : 0;
    const lastTurnStamp =
      typeof snap.lastTurnStamp === "string" ? snap.lastTurnStamp : "";
    const hasTurnSignal =
      snap.completedTurnCount !== undefined ||
      snap.lastTurnFinished !== undefined;

    if (!win) {
      win = {
        windowId: id,
        windowLabel: shortWindowLabel(snap.windowLabel),
        conversationKey: convKey,
        focused: Boolean(snap.hostFocused),
        wasWorking: false,
        lastWorkingAt: 0,
        workingBaselineTurns: completedTurnCount,
        workingBaselineStamp: lastTurnStamp,
        convSettlingUntil: 0,
        hasAttention: false,
        attentionAt: 0,
        attentionBubble: undefined,
        unreadError: false,
        errorAt: 0,
        errorAnnounced: false,
        errorBubble: undefined,
        lastErrorStamp: "",
        unreadCelebrate: false,
        celebrateAt: 0,
        celebrateAnnounced: false,
        celebrateFocusedUntil: 0,
        celebrateBubble: undefined,
        isWorking: false,
        isStreaming: false,
        isThinking: false,
        hasActiveTasks: false,
        tokPerSec: 0,
        subagents: 0,
        isDark: Boolean(snap.isDark),
        isGeminiView: Boolean(snap.isGeminiView),
        lastActiveAt: now,
      };
      windows.set(id, win);
    }

    const prevFocused = win.focused;
    const focused = Boolean(snap.hostFocused);
    const newlyFocused = focused && !prevFocused;
    win.focused = focused;

    const label = shortWindowLabel(snap.windowLabel);
    if (label) win.windowLabel = label;

    win.isDark = Boolean(snap.isDark);
    win.isGeminiView = Boolean(snap.isGeminiView);
    win.subagents = clampSubagents(snap.subagents);
    win.tokPerSec = Number.isFinite(snap.tokPerSec)
      ? Math.max(0, Math.round(snap.tokPerSec))
      : 0;
    win.hasActiveTasks = Boolean(snap.hasActiveTasks);

    // Active work & speed classification with hysteresis:
    // enter high-speed streaming at >60 tok/s, keep streaming until <45 tok/s to prevent flicker
    const activeWork = Boolean(
      snap.isWorking ||
      snap.isStreaming ||
      snap.isThinking ||
      win.hasActiveTasks ||
      win.subagents > 0,
    );

    const prevConvKey = win.conversationKey;
    const promotedFromNew = Boolean(
      prevConvKey === "__new__" &&
      convKey &&
      convKey !== "__new__" &&
      (win.wasWorking || activeWork),
    );
    const switchedConv = Boolean(
      convKey && prevConvKey && convKey !== prevConvKey && !promotedFromNew,
    );
    if (convKey) win.conversationKey = convKey;

    const errorStamp =
      typeof snap.errorStamp === "string" && snap.errorStamp
        ? snap.errorStamp
        : `${win.conversationKey}:${completedTurnCount}:${snap.errorBubble || "err"}`;

    if (switchedConv) {
      win.wasWorking = false;
      win.lastWorkingAt = 0;
      win.workingBaselineTurns = completedTurnCount;
      win.workingBaselineStamp = lastTurnStamp;
      win.convSettlingUntil = now + 2200;
      win.unreadCelebrate = false;
      win.celebrateAnnounced = false;
      win.celebrateFocusedUntil = 0;
      win.unreadError = false;
      win.errorAnnounced = false;
      // Absorb any pre-existing historical error card in the conversation we just navigated to
      win.lastErrorStamp = snap.hasError ? errorStamp : "";
      if (activeAnnounce?.windowId === id) activeAnnounce = null;
    } else if (promotedFromNew) {
      // A brand-new conversation just received its UUID after the user sent the first message:
      // keep baseline at 0 so the first completed turn triggers celebrate cleanly.
      win.workingBaselineTurns = 0;
      win.workingBaselineStamp = "";
      win.convSettlingUntil = 0;
    }

    // While newly navigated conversation's historical DOM settles, absorb growing historical turn counts & old errors
    if (win.convSettlingUntil > 0) {
      if (activeWork || now >= win.convSettlingUntil) {
        win.convSettlingUntil = 0;
      } else {
        if (completedTurnCount > win.workingBaselineTurns) {
          win.workingBaselineTurns = completedTurnCount;
        }
        if (lastTurnStamp) win.workingBaselineStamp = lastTurnStamp;
        if (snap.hasError) win.lastErrorStamp = errorStamp;
      }
    }

    // Re-activating (focusing) a window acknowledges its unread completion / error immediately
    if (newlyFocused) {
      win.unreadCelebrate = false;
      win.celebrateAnnounced = false;
      win.celebrateFocusedUntil = 0;
      win.unreadError = false;
      win.errorAnnounced = false;
      if (activeAnnounce?.windowId === id) activeAnnounce = null;
      win.lastActiveAt = now;
    }

    // Focused-window short celebration (4s) expiry
    if (
      win.unreadCelebrate &&
      win.celebrateFocusedUntil > 0 &&
      now >= win.celebrateFocusedUntil
    ) {
      win.unreadCelebrate = false;
      win.celebrateAnnounced = false;
      win.celebrateFocusedUntil = 0;
      if (
        activeAnnounce?.windowId === id &&
        activeAnnounce.kind === "celebrate"
      ) {
        activeAnnounce = null;
      }
    }

    // Attention (approval / permission / blocked subagent)
    if (snap.hasAttention) {
      if (!win.hasAttention) win.attentionAt = now;
      win.hasAttention = true;
      win.attentionBubble = snap.attentionBubble || undefined;
      if (!win.wasWorking) {
        win.workingBaselineTurns = completedTurnCount;
        win.workingBaselineStamp = lastTurnStamp;
      }
      win.wasWorking = true;
      win.lastWorkingAt = now;
      win.unreadCelebrate = false;
      win.celebrateFocusedUntil = 0;
      win.lastActiveAt = now;
    } else {
      win.hasAttention = false;
      win.attentionBubble = undefined;
    }

    const highSpeed = Boolean(
      (snap.isStreaming || snap.isWorking) &&
      (win.isStreaming
        ? win.tokPerSec >= HIGH_SPEED_EXIT_THRESHOLD
        : win.tokPerSec > HIGH_SPEED_TOK_THRESHOLD),
    );

    win.isWorking = activeWork;
    win.isStreaming = highSpeed;
    win.isThinking = activeWork && !highSpeed;

    // Error detection (only new/unacknowledged errors on idle turn; never historical errors from switching conversations)
    if (snap.hasError && !activeWork) {
      if (errorStamp !== win.lastErrorStamp) {
        win.lastErrorStamp = errorStamp;
        win.unreadError = true;
        win.errorAt = now;
        win.errorAnnounced = false;
        win.errorBubble = snap.errorBubble || undefined;
        win.unreadCelebrate = false;
        win.wasWorking = false;
        win.lastWorkingAt = 0;
        win.lastActiveAt = now;
      }
    } else if (activeWork) {
      win.unreadError = false;
      win.errorAnnounced = false;
      if (activeAnnounce?.windowId === id && activeAnnounce.kind === "error") {
        activeAnnounce = null;
      }
    }

    if (activeWork) {
      if (!win.wasWorking) {
        win.workingBaselineTurns = completedTurnCount;
        win.workingBaselineStamp = lastTurnStamp;
      }
      win.wasWorking = true;
      win.lastWorkingAt = now;
      win.unreadCelebrate = false;
      win.celebrateAnnounced = false;
      win.celebrateFocusedUntil = 0;
      if (
        activeAnnounce?.windowId === id &&
        activeAnnounce.kind === "celebrate"
      ) {
        activeAnnounce = null;
      }
      win.lastActiveAt = now;
    } else if (!win.hasAttention && !win.unreadError) {
      if (win.wasWorking) {
        const turnTrulyCompleted = !hasTurnSignal
          ? true
          : Boolean(
              snap.lastTurnFinished &&
              (completedTurnCount > win.workingBaselineTurns ||
                (lastTurnStamp && lastTurnStamp !== win.workingBaselineStamp)),
            );
        if (turnTrulyCompleted) {
          win.wasWorking = false;
          win.lastWorkingAt = 0;
          win.workingBaselineTurns = completedTurnCount;
          win.workingBaselineStamp = lastTurnStamp;
          win.unreadCelebrate = true;
          win.celebrateAt = now;
          win.celebrateAnnounced = false;
          win.celebrateBubble = snap.celebrateBubble || undefined;
          // If user is already focused on this window, show a brief 4s celebration;
          // if unfocused, stay persistent until user activates the window (or 10s in multi-window).
          win.celebrateFocusedUntil = focused ? now + FOCUSED_COMPLETE_MS : 0;
          win.lastActiveAt = now;
        } else if (now - win.lastWorkingAt > 10000) {
          win.wasWorking = false;
          win.lastWorkingAt = 0;
        }
      }
    }

    if (win.lastActiveAt > globalLastActiveAt) {
      globalLastActiveAt = win.lastActiveAt;
    }
  }

  function reconcile(entries = [], now = Date.now(), options = {}) {
    const locale = normalizePetLocale(options?.locale) || "zh";
    const seenIds = new Set();
    for (const entry of entries) {
      if (!entry || !entry.windowId || !entry.snapshot) continue;
      seenIds.add(entry.windowId);
      updateSingleWindow(entry.windowId, entry.snapshot, now);
    }
    for (const id of [...windows.keys()]) {
      if (!seenIds.has(id)) removeWindow(id);
    }

    const all = [...windows.values()];
    if (!all.length) {
      return {
        state: "idle",
        bubble: undefined,
        subagents: 0,
        tokPerSec: 0,
        dark: false,
        geminiView: false,
        ownerWindowId: null,
      };
    }

    const isMultiWindow = all.length >= 2;
    const totalSubagents = clampSubagents(
      all.reduce((acc, w) => acc + w.subagents, 0),
    );
    const focusedWin = all.find((w) => w.focused) || null;
    const hasOtherActiveOrFocused = (excludeId) =>
      all.some(
        (w) =>
          w.windowId !== excludeId &&
          (w.hasAttention || w.isWorking || w.focused),
      );

    // Clear expired or invalidated active 10s announcement
    if (activeAnnounce) {
      const aWin = windows.get(activeAnnounce.windowId);
      const stillValid =
        aWin &&
        ((activeAnnounce.kind === "celebrate" && aWin.unreadCelebrate) ||
          (activeAnnounce.kind === "error" && aWin.unreadError));
      if (!stillValid || now >= activeAnnounce.until) {
        if (aWin && now >= activeAnnounce.until) {
          if (activeAnnounce.kind === "celebrate")
            aWin.celebrateAnnounced = true;
          if (activeAnnounce.kind === "error") aWin.errorAnnounced = true;
        }
        activeAnnounce = null;
      }
    }

    let owner = null;
    let state = "idle";
    let bubble = undefined;
    let tokPerSec = 0;

    // P0: Attention (approval / permission / blocked subagent) — highest priority
    const attentionWins = all.filter((w) => w.hasAttention);
    if (attentionWins.length) {
      attentionWins.sort(
        (a, b) =>
          Number(a.focused) - Number(b.focused) ||
          a.attentionAt - b.attentionAt,
      );
      owner = attentionWins[0];
      state = "attention";
      bubble = isMultiWindow
        ? formatMultiWindowBubble(
            "attention",
            owner.windowLabel,
            owner.attentionBubble,
            locale,
          )
        : owner.attentionBubble;
    }

    // P1: Multi-window 10s temporary celebration announcement queue
    if (!owner && isMultiWindow) {
      if (activeAnnounce?.kind === "celebrate") {
        owner = windows.get(activeAnnounce.windowId) || null;
      } else {
        const pendingCeleb = all
          .filter(
            (w) =>
              w.unreadCelebrate &&
              !w.celebrateAnnounced &&
              hasOtherActiveOrFocused(w.windowId),
          )
          .sort((a, b) => a.celebrateAt - b.celebrateAt);
        if (pendingCeleb.length) {
          owner = pendingCeleb[0];
          const dur =
            owner.celebrateFocusedUntil > 0
              ? Math.max(0, owner.celebrateFocusedUntil - now)
              : MULTI_WINDOW_ANNOUNCE_MS;
          activeAnnounce = {
            windowId: owner.windowId,
            kind: "celebrate",
            until: now + dur,
          };
        }
      }
      if (owner) {
        state = "celebrate";
        bubble = formatMultiWindowBubble(
          "celebrate",
          owner.windowLabel,
          owner.celebrateBubble,
          locale,
        );
      }
    }

    // P2: Multi-window 10s temporary error announcement queue (when other windows are active/focused)
    if (!owner && isMultiWindow) {
      if (activeAnnounce?.kind === "error") {
        owner = windows.get(activeAnnounce.windowId) || null;
      } else {
        const pendingErr = all
          .filter(
            (w) =>
              w.unreadError &&
              !w.errorAnnounced &&
              hasOtherActiveOrFocused(w.windowId),
          )
          .sort((a, b) => a.errorAt - b.errorAt);
        if (pendingErr.length) {
          owner = pendingErr[0];
          activeAnnounce = {
            windowId: owner.windowId,
            kind: "error",
            until: now + MULTI_WINDOW_ANNOUNCE_MS,
          };
        }
      }
      if (owner) {
        state = "error";
        bubble = formatMultiWindowBubble(
          "error",
          owner.windowLabel,
          owner.errorBubble,
          locale,
        );
      }
    }

    // P3: High-speed streaming (tok/s > 60)
    if (!owner) {
      const streamingWins = all.filter((w) => w.isStreaming);
      if (streamingWins.length) {
        streamingWins.sort(
          (a, b) =>
            Number(b.focused) - Number(a.focused) || b.tokPerSec - a.tokPerSec,
        );
        owner = streamingWins[0];
        state = "streaming";
        tokPerSec = owner.tokPerSec;
      }
    }

    // P4: Normal working mode (thinking / tools / <=60 tok/s / background tasks / subagents)
    if (!owner) {
      const workingWins = all.filter((w) => w.isWorking);
      if (workingWins.length) {
        workingWins.sort(
          (a, b) =>
            Number(b.focused) - Number(a.focused) ||
            b.lastActiveAt - a.lastActiveAt,
        );
        owner = workingWins[0];
        state = "thinking";
        tokPerSec = owner.tokPerSec;
      }
    }

    // P5: Persistent unread error, then persistent unread celebrate:
    // - Single-window: stays persistent until that window is re-activated.
    // - Multi-window: stays persistent when user is outside Antigravity (!focusedWin),
    //   or if an item hasn't had its 10s announcement yet. If user is focused on another
    //   idle window and the 10s announcement already completed, yield to that window's idle state.
    const allowPersistent = (w, announced) =>
      !isMultiWindow ||
      !focusedWin ||
      focusedWin.windowId === w.windowId ||
      !announced;

    if (!owner) {
      const unreadErrors = all
        .filter((w) => w.unreadError && allowPersistent(w, w.errorAnnounced))
        .sort((a, b) => b.errorAt - a.errorAt);
      if (unreadErrors.length) {
        owner = unreadErrors[0];
        state = "error";
        bubble = isMultiWindow
          ? formatMultiWindowBubble(
              "error",
              owner.windowLabel,
              owner.errorBubble,
              locale,
            )
          : owner.errorBubble;
      }
    }
    if (!owner) {
      const unreadCelebs = all
        .filter(
          (w) => w.unreadCelebrate && allowPersistent(w, w.celebrateAnnounced),
        )
        .sort((a, b) => b.celebrateAt - a.celebrateAt);
      if (unreadCelebs.length) {
        owner = unreadCelebs[0];
        state = "celebrate";
        bubble = isMultiWindow
          ? formatMultiWindowBubble(
              "celebrate",
              owner.windowLabel,
              owner.celebrateBubble,
              locale,
            )
          : owner.celebrateBubble;
      }
    }

    // P6: All windows idle -> sleep after 5m idle
    if (!owner) {
      owner = focusedWin || all[0];
      const idleDuration =
        globalLastActiveAt > 0 ? now - globalLastActiveAt : 0;
      state = idleDuration >= SLEEP_IDLE_MS ? "sleep" : "idle";
    }

    const themeWin = focusedWin || owner;
    return {
      state,
      bubble,
      subagents: totalSubagents,
      tokPerSec,
      dark: Boolean(themeWin?.isDark),
      geminiView: Boolean(themeWin?.isGeminiView),
      ownerWindowId: owner?.windowId || null,
    };
  }

  return {
    reconcile,
    removeWindow,
    reset,
    windowCount: () => windows.size,
  };
}

function buildCliArgs({
  platform = process.platform,
  pet,
  powerMode,
  locale,
  devMode = false,
} = {}) {
  const args = [];
  const effectivePet =
    !devMode && isDevPetStyle(pet) ? "prism" : normalizeStyle(pet);
  if (platform === "darwin") {
    args.push("--pet", effectivePet);
    if (powerMode === "ac" || powerMode === "battery") {
      args.push("--power", powerMode);
    }
    const normLoc = normalizePetLocale(locale);
    if (normLoc) {
      args.push("--locale", normLoc);
    }
  }
  if (devMode === true) {
    args.push("--dev-mode");
  }
  return args;
}

function createPetBridge({
  spawnImpl = spawn,
  platform = process.platform,
  onEvent = () => {},
  onActivateHost = () => {},
  onPetChanged = () => {},
  onPowerChanged = () => {},
  onUserQuit = () => {},
  onFallback = () => {},
  onExit = () => {},
  log = () => {},
} = {}) {
  let child = null;
  let stopping = false;
  let ready = false;
  let binaryPath = "";
  let pet = "prism";
  let devMode = false;
  let powerMode = "auto";
  let powerTier = "ac";
  let locale = "";
  let fallbackReason = "";
  let lastError = "";
  let stdoutBuf = "";
  let stderrTail = "";
  let crashTimes = [];
  let pendingSync = null;
  let lifecycleChain = Promise.resolve();
  let lastSent = {
    state: null,
    bubble: undefined,
    subagents: null,
    tokPerSec: null,
    tokSentAt: 0,
    dark: null,
    geminiView: null,
  };

  function resetSentCache() {
    pendingSync = null;
    lastSent = {
      state: null,
      bubble: undefined,
      subagents: null,
      tokPerSec: null,
      tokSentAt: 0,
      dark: null,
      geminiView: null,
    };
  }

  function send(payload) {
    if (!child || !child.stdin || child.killed || child.exitCode !== null) {
      return false;
    }
    if (!payload || typeof payload !== "object") return false;
    if (FORBIDDEN_COMMANDS.has(payload.cmd)) return false;
    if (payload.state === "context_warn") return false;
    try {
      child.stdin.write(JSON.stringify(payload) + "\n");
      return true;
    } catch (error) {
      log("pet.stdin_error", error);
      return false;
    }
  }

  function canFlipAngle() {
    return (
      pet === "prism" && powerTier !== "battery" && powerMode !== "battery"
    );
  }

  function sendInitialConfig({ dark, geminiView } = {}) {
    send({ cmd: "set_dev_mode", enabled: devMode });
    if (locale) {
      send({ cmd: "set_locale", locale });
    }
    const effectivePet = !devMode && isDevPetStyle(pet) ? "prism" : pet;
    pet = effectivePet;
    send({ cmd: "set_pet", pet: effectivePet });
    if (powerMode === "ac" || powerMode === "battery") {
      send({ cmd: "set_power", tier: powerMode });
    }
    if (typeof dark === "boolean") {
      send({ cmd: "set_dark", dark });
      lastSent.dark = dark;
    }
    if (typeof geminiView === "boolean" && canFlipAngle()) {
      send({ cmd: "set_view", gemini: geminiView });
      lastSent.geminiView = geminiView;
    }
  }

  function handleLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || typeof msg.event !== "string")
      return;

    if (msg.event === "ready") {
      ready = true;
      if (msg.power_tier === "ac" || msg.power_tier === "battery") {
        powerTier = msg.power_tier;
      }
      const queued = pendingSync;
      pendingSync = null;
      sendInitialConfig({
        dark:
          typeof queued?.dark === "boolean"
            ? queued.dark
            : (lastSent.dark ?? undefined),
        geminiView:
          typeof queued?.geminiView === "boolean"
            ? queued.geminiView
            : (lastSent.geminiView ?? undefined),
      });
      if (queued) {
        sync(queued);
      }
    } else if (msg.event === "pet_changed") {
      if (PET_STYLES.includes(msg.pet)) {
        if (!devMode && isDevPetStyle(msg.pet)) {
          pet = "prism";
          send({ cmd: "set_dev_mode", enabled: false });
          send({ cmd: "set_pet", pet: "prism" });
          return;
        }
        pet = msg.pet;
        Promise.resolve(onPetChanged({ pet })).catch((error) =>
          log("pet.pet_changed_failed", error),
        );
      }
    } else if (msg.event === "power_changed") {
      if (msg.tier === "ac" || msg.tier === "battery") {
        powerTier = msg.tier;
        const isAuto = msg.mode === "auto";
        if (isAuto) {
          powerMode = "auto";
        } else if (msg.manual === true) {
          powerMode = msg.tier;
        }
        const ev = isAuto
          ? { tier: msg.tier, mode: "auto", manual: true }
          : { tier: msg.tier, manual: msg.manual === true };
        Promise.resolve(onPowerChanged(ev)).catch((error) =>
          log("pet.power_changed_failed", error),
        );
      }
    } else if (msg.event === "user_quit") {
      stopping = true;
      Promise.resolve(onUserQuit()).catch((error) =>
        log("pet.user_quit_failed", error),
      );
    } else if (msg.event === "activate_host") {
      const payload = { reason: String(msg.reason || "") };
      if (typeof msg.state === "string" && msg.state) {
        payload.state = msg.state;
      }
      Promise.resolve(onActivateHost(payload)).catch((error) =>
        log("pet.activate_host_failed", error),
      );
    } else if (msg.event === "fallback_recommended") {
      fallbackReason = String(msg.reason || "unsupported");
      log("pet.fallback_recommended", { reason: fallbackReason });
      Promise.resolve(onFallback({ reason: fallbackReason })).catch(() => {});
      void stop();
    }
    try {
      onEvent(msg);
    } catch {}
  }

  async function startImpl({
    binaryPath: nextBinary,
    pet: nextPet = pet,
    powerMode: nextPowerMode = powerMode,
    locale: nextLocale = locale,
    customSpritesDir,
    devMode: nextDevMode = devMode,
    dark,
    geminiView,
  } = {}) {
    if (!nextBinary) throw Error("Desktop pet binary path is required.");
    if (fallbackReason) {
      throw Error(`Desktop pet disabled after fallback: ${fallbackReason}`);
    }
    const now = Date.now();
    crashTimes = crashTimes.filter((t) => now - t < CRASH_WINDOW_MS);
    if (crashTimes.length >= MAX_CRASHES_IN_WINDOW) {
      lastError = "Desktop pet crashed repeatedly; stopped restarting.";
      throw Error(lastError);
    }

    if (child) await stopImpl();

    binaryPath = nextBinary;
    devMode = Boolean(nextDevMode);
    const normalizedPet = normalizeStyle(nextPet);
    pet = !devMode && isDevPetStyle(normalizedPet) ? "prism" : normalizedPet;
    powerMode = normalizePowerMode(nextPowerMode);
    locale = normalizePetLocale(nextLocale);
    stopping = false;
    ready = false;
    lastError = "";
    stdoutBuf = "";
    stderrTail = "";
    resetSentCache();
    if (typeof dark === "boolean") lastSent.dark = dark;
    if (typeof geminiView === "boolean") lastSent.geminiView = geminiView;

    const args = buildCliArgs({ platform, pet, powerMode, locale, devMode });
    if (typeof customSpritesDir === "string" && customSpritesDir.trim()) {
      args.push("--custom-sprites-dir", customSpritesDir.trim());
    }
    const spawnOpts = {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    };
    // Prevent inherited EGL_PLATFORM=wayland from crashing the X11+EGL pet binary
    const extraEnv = platform === "linux" ? { EGL_PLATFORM: "x11" } : {};
    if (typeof customSpritesDir === "string" && customSpritesDir.trim()) {
      extraEnv.AGPET_CUSTOM_SPRITES_DIR = customSpritesDir.trim();
    }
    if (Object.keys(extraEnv).length > 0) {
      spawnOpts.env = { ...process.env, ...extraEnv };
    }
    const proc = spawnImpl(binaryPath, args, spawnOpts);
    child = proc;

    proc.stdin?.on?.("error", () => {});
    proc.stdout?.setEncoding?.("utf8");
    proc.stdout?.on?.("data", (chunk) => {
      if (child !== proc) return;
      stdoutBuf += String(chunk);
      let nl = stdoutBuf.indexOf("\n");
      while (nl !== -1) {
        const line = stdoutBuf.slice(0, nl);
        stdoutBuf = stdoutBuf.slice(nl + 1);
        handleLine(line);
        nl = stdoutBuf.indexOf("\n");
      }
      if (stdoutBuf.length > 65536) stdoutBuf = "";
    });
    proc.stderr?.setEncoding?.("utf8");
    proc.stderr?.on?.("data", (chunk) => {
      if (child !== proc) return;
      stderrTail = (stderrTail + String(chunk)).slice(-1024);
    });
    proc.on?.("error", (error) => {
      if (child !== proc) return;
      lastError = error?.message || String(error);
      child = null;
      ready = false;
      log("pet.spawn_error", error);
    });
    proc.on?.("exit", (code, signal) => {
      // Ignore late exit events from superseded child processes so they never pollute active crash tracking
      if (child !== proc) return;
      const wasStopping = stopping;
      const tail = stderrTail.trim();
      const missingSystemLibs =
        !wasStopping &&
        !fallbackReason &&
        /GLIBC_[\d.]+.*not found|GLIBCXX_[\d.]+.*not found|cannot open shared object file/i.test(
          tail,
        );
      if (missingSystemLibs) {
        fallbackReason = "incompatible_system_libs";
        lastError = tail.slice(-240);
        log("pet.incompatible_system_libs", { stderr: lastError });
        Promise.resolve(onFallback({ reason: fallbackReason })).catch(() => {});
      }
      const expected = wasStopping || !!fallbackReason;
      child = null;
      ready = false;
      const now = Date.now();
      crashTimes = crashTimes.filter((t) => now - t < CRASH_WINDOW_MS);
      if (!expected) {
        crashTimes.push(now);
        lastError =
          tail ||
          `Desktop pet exited unexpectedly (code=${code ?? "null"}, signal=${signal ?? "none"}).`;
      }
      try {
        onExit({
          code,
          signal,
          expected,
          stderr: tail,
          crashCount: crashTimes.length,
          maxCrashes: MAX_CRASHES_IN_WINDOW,
        });
      } catch {}
    });

    // Send initial NDJSON config immediately for Win/Linux (and re-sent cleanly on ready)
    sendInitialConfig({ dark, geminiView });
    return status();
  }

  async function stopImpl() {
    const proc = child;
    if (!proc) {
      ready = false;
      return;
    }
    stopping = true;
    ready = false;
    send({ cmd: "quit" });
    try {
      proc.stdin?.end?.();
    } catch {}

    await new Promise((resolve) => {
      if (proc.exitCode !== null || proc.killed) {
        resolve();
        return;
      }
      let settled = false;
      let postKillTimer = null;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(termTimer);
        clearTimeout(killTimer);
        if (postKillTimer) clearTimeout(postKillTimer);
        resolve();
      };
      proc.once?.("exit", done);
      const termTimer = setTimeout(() => {
        try {
          proc.kill?.("SIGTERM");
        } catch {}
      }, 800);
      termTimer.unref?.();
      const killTimer = setTimeout(() => {
        try {
          proc.kill?.("SIGKILL");
        } catch {}
        // Give the OS briefly to emit 'exit' and release executable file handles (important on Windows)
        postKillTimer = setTimeout(done, 300);
        postKillTimer.unref?.();
      }, 1300);
      killTimer.unref?.();
    });

    if (child === proc) child = null;
    resetSentCache();
  }

  let lifecycleBusy = false;
  function runLifecycle(fn) {
    if (!lifecycleBusy) {
      lifecycleBusy = true;
      let p;
      try {
        p = Promise.resolve(fn());
      } catch (err) {
        lifecycleBusy = false;
        return Promise.reject(err);
      }
      let settled;
      const wrapped = p.finally(() => {
        if (lifecycleChain === settled) lifecycleBusy = false;
      });
      settled = wrapped.catch(() => {});
      lifecycleChain = settled;
      return wrapped;
    }
    let settled;
    const wrapped = lifecycleChain
      .then(() => {
        lifecycleBusy = true;
        return fn();
      })
      .finally(() => {
        if (lifecycleChain === settled) lifecycleBusy = false;
      });
    settled = wrapped.catch(() => {});
    lifecycleChain = settled;
    return wrapped;
  }

  function start(opts) {
    return runLifecycle(() => startImpl(opts));
  }

  function stop() {
    return runLifecycle(() => stopImpl());
  }

  function sync(desired = {}) {
    if (!child || child.exitCode !== null) return false;
    if (!ready) {
      pendingSync = { ...(pendingSync || {}), ...desired };
      return false;
    }
    let changed = false;

    if (typeof desired.dark === "boolean" && desired.dark !== lastSent.dark) {
      send({ cmd: "set_dark", dark: desired.dark });
      lastSent.dark = desired.dark;
      changed = true;
    }

    if (
      canFlipAngle() &&
      typeof desired.geminiView === "boolean" &&
      desired.geminiView !== lastSent.geminiView
    ) {
      send({ cmd: "set_view", gemini: desired.geminiView });
      lastSent.geminiView = desired.geminiView;
      changed = true;
    }

    if (desired.subagents !== undefined) {
      const count = clampSubagents(desired.subagents);
      if (count !== lastSent.subagents) {
        send({ cmd: "set_subagents", count });
        lastSent.subagents = count;
        changed = true;
      }
    }

    if (
      typeof desired.state === "string" &&
      PET_STATES.includes(desired.state)
    ) {
      const nextBubble =
        typeof desired.bubble === "string" && desired.bubble.trim()
          ? desired.bubble.trim()
          : undefined;
      if (desired.state !== lastSent.state || nextBubble !== lastSent.bubble) {
        const cmd = { cmd: "set_state", state: desired.state };
        if (nextBubble) cmd.bubble = nextBubble;
        send(cmd);
        lastSent.state = desired.state;
        lastSent.bubble = nextBubble;
        changed = true;
      }
    }

    if (
      desired.state === "streaming" &&
      Number.isFinite(desired.tokPerSec) &&
      desired.tokPerSec > 0
    ) {
      const now = Date.now();
      const prevTok = lastSent.tokPerSec || 0;
      const deltaRatio =
        prevTok > 0 ? Math.abs(desired.tokPerSec - prevTok) / prevTok : 1;
      if (
        prevTok === 0 ||
        (deltaRatio > 0.1 && now - lastSent.tokSentAt >= TOK_THROTTLE_MS) ||
        now - lastSent.tokSentAt >= 2000
      ) {
        send({ cmd: "set_tok_per_sec", tok_per_sec: desired.tokPerSec });
        lastSent.tokPerSec = desired.tokPerSec;
        lastSent.tokSentAt = now;
        changed = true;
      }
    }

    return changed;
  }

  function setPet(nextPet) {
    const normalized = normalizeStyle(nextPet);
    const prev = pet;
    pet = !devMode && isDevPetStyle(normalized) ? "prism" : normalized;
    if (pet !== prev) lastSent.geminiView = null;
    if (child && child.exitCode === null) {
      send({ cmd: "set_pet", pet });
    }
  }

  function setDevMode(nextDevMode) {
    const next = Boolean(nextDevMode);
    const changed = next !== devMode;
    devMode = next;
    const reverted = !devMode && isDevPetStyle(pet);
    if (reverted) pet = "prism";
    if (child && child.exitCode === null) {
      if (changed || !devMode) {
        send({ cmd: "set_dev_mode", enabled: devMode });
      }
      if (reverted) {
        send({ cmd: "set_pet", pet: "prism" });
      }
    }
  }

  function setLocale(nextLocale) {
    const normalized = normalizePetLocale(nextLocale);
    if (!normalized || normalized === locale) return;
    locale = normalized;
    if (child && child.exitCode === null) {
      send({ cmd: "set_locale", locale });
    }
  }

  async function setPowerMode(nextMode) {
    const normalized = normalizePowerMode(nextMode);
    const prev = powerMode;
    powerMode = normalized;
    if (!child || child.exitCode !== null) return;
    if (normalized === "ac" || normalized === "battery") {
      powerTier = normalized;
      send({ cmd: "set_power", tier: normalized });
    } else if (prev !== "auto" && binaryPath) {
      // Restart cleanly so the native OS power monitor (IOKit / WM_POWERBROADCAST) takes back control
      const dark = lastSent.dark ?? undefined;
      const geminiView = lastSent.geminiView ?? undefined;
      await start({
        binaryPath,
        pet,
        powerMode: "auto",
        locale,
        devMode,
        dark,
        geminiView,
      });
    }
  }

  function pat() {
    return send({ cmd: "pat" });
  }

  function clearErrors() {
    fallbackReason = "";
    lastError = "";
    crashTimes = [];
  }

  function status() {
    return {
      running: Boolean(child && child.exitCode === null && !stopping),
      pid: child?.pid || null,
      binaryPath,
      ready,
      pet,
      devMode,
      powerMode,
      powerTier,
      state: lastSent.state || "idle",
      subagents: lastSent.subagents || 0,
      dark: lastSent.dark === true,
      fallbackReason,
      lastError,
      crashCount: crashTimes.length,
    };
  }

  return {
    start,
    stop,
    send,
    sync,
    setPet,
    setDevMode,
    setLocale,
    setPowerMode,
    pat,
    clearErrors,
    status,
  };
}

module.exports = {
  STABLE_PET_STYLES,
  DEV_PET_STYLES,
  PET_STYLES,
  isDevPetStyle,
  POWER_MODES,
  PET_STATES,
  PERSISTENT_STATES,
  MAX_SUBAGENTS,
  HIGH_SPEED_TOK_THRESHOLD,
  HIGH_SPEED_EXIT_THRESHOLD,
  MULTI_WINDOW_ANNOUNCE_MS,
  FOCUSED_COMPLETE_MS,
  SLEEP_IDLE_MS,
  clampSubagents,
  normalizeStyle,
  normalizePowerMode,
  normalizePetLocale,
  formatMultiWindowBubble,
  shortWindowLabel,
  derivePetState,
  createPetOrchestrator,
  buildCliArgs,
  createPetBridge,
};
