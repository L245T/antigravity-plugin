/* Visual Context Budget indicator and /compact recommendation. */
(() => {
  'use strict';
  const VERSION = '1.5.27';
  const initialOverride = globalThis.__AGPA_CONTEXT_OVERRIDE__ !== false;
  if (globalThis.__AGContextBudget?.version === VERSION) {
    globalThis.__AGContextBudget.setOverrideNative?.(initialOverride);
    return;
  }
  globalThis.__AGContextBudget?.destroy();

  const rules = globalThis.__AGPA_CONTEXT_BUDGET__ || (typeof require !== 'undefined' ? require('./context-budget.cjs') : null);
  const getI18n = () => globalThis.__AGPAI18n;
  const t = (key, values) => {
    const i18n = getI18n();
    if (i18n && typeof i18n.t === 'function') return i18n.t(key, values);
    if (!values) return key;
    let res = key;
    for (const [k, v] of Object.entries(values)) {
      res = res.split('{' + k + '}').join(v);
    }
    return res;
  };

  let stopped = false, timer = null, jumpTimer = null, jumpAbortCleanup = null, compactRetryTimer = null, hasCompactionMarkers = false, hasTurnBadges = false;
  let overrideNative = initialOverride;
  let lastObservedConvKey = '', lastObservedModelEffortKey = '', lastRequestedResponseCount = 0, lastReqConvKey = '', lastReqAt = 0, lastCompactRetryKey = '';
  let pendingCalibrationChecks = 2;

  function runCalibration() {
    if (stopped || typeof rules?.calibrateContextLimits !== 'function') return null;
    try {
      return rules.calibrateContextLimits(document);
    } catch {
      return null;
    }
  }
  let activeStats = null, popup = null, popupButton = null, popupMode = null;
  let hoverTimer = null, hoverCloseTimer = null;
  const SPEED_MAX = 110;
  const SPEED_TICK_IDLE_MS = 3000;
  const SPEED_TICK_ACTIVE_MS = 1000;
  const SPEED_SLIDING_WINDOW_MS = 3200;
  const SCROLL_SETTLE_MS = 1500;
  const SCROLL_BOTTOM_THRESHOLD_PX = 160;
  const MIN_LIVE_DELTA_TOKENS = 8;
  const MIN_LIVE_TOK_PER_SEC = 2.0;
  let speedWindowChars = 0, speedWindowAt = 0, speedSamples = [], speedTailNode = null, speedTailPrefix = '', speedConvKey = '', liveTokPerSec = 0, liveUpdatedAt = 0, wasGenerating = false, lastVpMutationAt = 0;
  let lastUserScrollAt = 0, lastVpScrollTop = null;
  let speedPollTimer = null, speedPollDelay = SPEED_TICK_IDLE_MS;

  function resetSpeedWindow() {
    speedWindowChars = 0;
    speedWindowAt = 0;
    speedSamples = [];
    speedTailNode = null;
    speedTailPrefix = '';
  }

  function setSpeedPollCadence(fast = false) {
    if (stopped || typeof setInterval !== 'function') return;
    const batterySave = document.documentElement?.getAttribute?.('data-agpa-battery-power-save') === 'true';
    const delay = fast
      ? (batterySave ? 1500 : SPEED_TICK_ACTIVE_MS)
      : (batterySave ? SPEED_TICK_IDLE_MS * 2 : SPEED_TICK_IDLE_MS);
    if (speedPollTimer && speedPollDelay === delay) return;
    if (speedPollTimer && typeof clearInterval === 'function') {
      clearInterval(speedPollTimer);
      speedPollTimer = null;
    }
    speedPollDelay = delay;
    speedPollTimer = setInterval(tickInstantSpeed, delay);
  }

  function findScrollContainer(vp) {
    if (!vp) return null;
    if ((vp.scrollHeight || 0) > (vp.clientHeight || 0) + 20) return vp;
    const parent = vp.parentElement;
    if (parent && (parent.scrollHeight || 0) > (parent.clientHeight || 0) + 20) return parent;
    return vp;
  }

  function getSpeedTarget(vp) {
    if (!vp) return null;
    const list =
      vp.querySelector?.('.relative.flex.flex-col.gap-y-3') ||
      (vp.children?.length === 1 && vp.firstElementChild?.children?.length > 1
        ? vp.firstElementChild
        : vp);
    if (list && list.children && list.children.length > 0) {
      for (let i = list.children.length - 1; i >= 0; i--) {
        const child = list.children[i];
        if (!child || child.hasAttribute?.('data-agpa-context-ui')) continue;
        if ((child.textContent || '').trim().length > 0) return child;
      }
      return list.lastElementChild || vp;
    }
    return vp;
  }

  function normalizeSpeedText(raw) {
    if (!raw) return '';
    return raw.replace(/(?:\b\d+\s*h\s*)?(?:\b\d+\s*m\s*)?\b\d+\s*s\b|\d+\s*(?:小时|小時|分钟|分鐘|秒)/gi, '');
  }

  function detectGenerating() {
    // Tier 1: Antigravity 2.40.1 live agentStateProvider status (2=RUNNING, 4=BUSY, 1=IDLE)
    try {
      const provider = globalThis.__AGPA_TEAMWORK_BADGE__?.findAgentStateProvider?.(document);
      const agentState = provider?.getState?.();
      if (agentState && typeof agentState === 'object') {
        if (agentState.notFullyIdle === true) return true;
        const st = agentState.status;
        const stStr = typeof st === 'string' ? st.toUpperCase() : '';
        if (st === 2 || st === 4 || stStr === 'RUNNING' || stStr === 'BUSY' || stStr.includes('RUNNING') || stStr.includes('BUSY')) return true;
        if (st === 1 || stStr === 'IDLE' || stStr.endsWith('_IDLE')) return false;
      }
    } catch {}
    // Tier 2: Explicit stop/cancel button (language-agnostic data-testid/class first, plus localized aria-labels)
    if (document.querySelector(
      '.agy-stop-button, .agy-stop-and-send-button, [data-testid="chat-composer-stop"], [data-testid="chat-composer-stop-and-send"], [data-testid="input-cancel-button"], [data-testid="stop-button"], button[aria-label="Stop"], button[aria-label="Stopping\u2026"], button[aria-label="Stop generating"], button[aria-label="Stop generation"], button[aria-label="Cancel (\u2303C)"], button[aria-label="Cancel (Ctrl+D)"], button[aria-label="停止"], button[aria-label="停止生成"], button[aria-label="正在停止\u2026"], button[aria-label="取消 (\u2303C)"], button[aria-label="取消 (Ctrl+D)"]'
    )) return true;
    const footer = document.querySelector('[data-agpa-composer-footer], [class*="input-footer"]');
    if (footer) {
      for (const btn of footer.querySelectorAll('button')) {
        if (btn.closest?.('[data-agpa-context-ui],[data-agpa-effort-ui],[data-agpa-model-ui]')) continue;
        if (btn.getAttribute?.('data-tooltip-id') === 'input-send-button-record-tooltip') continue;
        if (btn.querySelector('[class*="bg-red"], [class*="text-red"], [class*="fill-red"], [class*="destructive"]')) {
          const rects = btn.querySelectorAll('rect[width][height]');
          if (rects.length === 1 && !btn.querySelector('path')) return true;
        }
        const title = (btn.getAttribute('title') || '').trim();
        if (/^(?:stop|stop generating|停止|停止生成)$/i.test(title)) return true;
      }
    }
    return false;
  }

  function estimateDeltaTokens(deltaText) {
    if (!deltaText) return 0;
    let cjk = 0;
    for (let i = 0; i < deltaText.length; i++) {
      const code = deltaText.charCodeAt(i);
      if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3040 && code <= 0x30ff) || (code >= 0xac00 && code <= 0xd7af)) {
        cjk++;
      }
    }
    const nonCjk = deltaText.length - cjk;
    return cjk * 0.95 + nonCjk / 3.8;
  }

  function tickInstantSpeed() {
    if (stopped) return;
    if (typeof document !== 'undefined' && document.hidden) {
      setSpeedPollCadence(false);
      return;
    }
    const vp = getViewportRoot(document);
    const now = Date.now();
    const convKey = conversationKey();
    const sameConv = Boolean(convKey && speedConvKey && convKey === speedConvKey);
    if (!sameConv) {
      resetSpeedWindow();
      speedConvKey = convKey;
    }
    const generating = detectGenerating();
    const recentlyMutated = lastVpMutationAt > 0 && now - lastVpMutationAt < 6500;
    const freshMutation = lastVpMutationAt > 0 && now - lastVpMutationAt < 1800;
    const scrollEl = findScrollContainer(vp);
    const scrollTop = typeof scrollEl?.scrollTop === 'number' ? scrollEl.scrollTop : 0;
    const scrollHeight = typeof scrollEl?.scrollHeight === 'number' ? scrollEl.scrollHeight : 0;
    const clientHeight = typeof scrollEl?.clientHeight === 'number' ? scrollEl.clientHeight : 0;
    const hasOverflow = scrollHeight > clientHeight + 20;
    const distFromBottom = hasOverflow ? Math.max(0, scrollHeight - scrollTop - clientHeight) : 0;
    const scrolledUp = hasOverflow && lastVpScrollTop !== null && scrollTop < lastVpScrollTop - 8;
    if (hasOverflow) lastVpScrollTop = scrollTop;
    if (scrolledUp) lastUserScrollAt = now;
    const scrollingOrAwayFromBottom =
      (lastUserScrollAt > 0 && now - lastUserScrollAt < SCROLL_SETTLE_MS) ||
      distFromBottom > SCROLL_BOTTOM_THRESHOLD_PX;

    const target = getSpeedTarget(vp);
    const tailText = normalizeSpeedText(target?.textContent || '');
    const chars = tailText.length;
    const prefix = tailText.slice(0, 64);
    const sameTail =
      target !== null &&
      target === speedTailNode &&
      (speedTailPrefix.length < 16 || tailText.startsWith(speedTailPrefix));
    if (sameTail && speedSamples.length > 0) {
      while (speedSamples.length > 1 && now - speedSamples[0].at > SPEED_SLIDING_WINDOW_MS) {
        speedSamples.shift();
      }
    }
    const anchor = sameTail && speedSamples.length > 0
      ? speedSamples[0]
      : (speedWindowAt > 0 ? { at: speedWindowAt, chars: speedWindowChars } : null);
    const dtSec = anchor ? (now - anchor.at) / 1000 : 0;
    const newStreamingBubble =
      generating &&
      !scrollingOrAwayFromBottom &&
      sameConv &&
      !sameTail &&
      target !== null &&
      speedTailNode !== null &&
      freshMutation &&
      dtSec >= 0.5 &&
      dtSec <= 4.0 &&
      chars > 0 &&
      chars <= 8000;

    if (
      generating &&
      !scrollingOrAwayFromBottom &&
      anchor &&
      ((sameTail && dtSec >= 0.55 && dtSec <= 12 && chars > anchor.chars) || newStreamingBubble)
    ) {
      const deltaChars = newStreamingBubble ? chars : (chars - anchor.chars);
      const deltaSlice = tailText.slice(Math.max(0, chars - Math.min(deltaChars, 24000)));
      const estTok = estimateDeltaTokens(deltaSlice);
      const rawRate = estTok / dtSec;
      if (estTok >= MIN_LIVE_DELTA_TOKENS && rawRate >= MIN_LIVE_TOK_PER_SEC) {
        liveTokPerSec = Math.round(Math.min(600, rawRate) * 10) / 10;
        liveUpdatedAt = now;
      } else if (now - liveUpdatedAt > 6500) {
        liveTokPerSec = 0;
      }
    } else if (!generating || now - liveUpdatedAt > 6500) {
      liveTokPerSec = 0;
    }

    if (scrollingOrAwayFromBottom) {
      resetSpeedWindow();
    } else {
      if (!sameTail) {
        speedSamples = [{ at: now, chars }];
      } else {
        speedSamples.push({ at: now, chars });
        if (speedSamples.length > 8) speedSamples.shift();
      }
      speedTailNode = target;
      speedTailPrefix = prefix;
      speedWindowChars = chars;
      speedWindowAt = now;
    }

    const shouldRefreshTranscript =
      convKey &&
      convKey !== 'default' &&
      typeof globalThis.__agpaTranscriptRequest === 'function' &&
      (generating || wasGenerating || liveTokPerSec > 0 || recentlyMutated);
    if (shouldRefreshTranscript && now - lastReqAt >= 2600) {
      lastReqConvKey = convKey;
      lastReqAt = now;
      try {
        globalThis.__agpaTranscriptRequest(JSON.stringify({ convKey }));
      } catch {}
    }
    wasGenerating = generating;

    if (pendingCalibrationChecks > 0) {
      pendingCalibrationChecks--;
      const prevCeiling = activeStats?.ceiling ?? null;
      const prevCompaction = activeStats?.compactionThreshold ?? null;
      const cal = runCalibration();
      if (
        cal &&
        (cal.calibratedCount > 0 ||
          (cal.ceiling && cal.ceiling !== prevCeiling) ||
          (cal.compactionThreshold && cal.compactionThreshold !== prevCompaction))
      ) {
        apply();
      }
    }

    if (activeStats) {
      const pills = document.querySelectorAll('[data-agpa-speed-pill]');
      if (!pills.length && liveTokPerSec > 0) {
        apply();
      } else {
        for (const pill of pills) {
          updateSpeedPill(pill, activeStats);
        }
      }
    }

    setSpeedPollCadence(generating || (freshMutation && liveTokPerSec > 0));
  }

  function createSpeedIcon() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.45');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('class', 'agpa-speed-gauge');
    svg.setAttribute('aria-hidden', 'true');
    const arcPath = 'M 2.98 11.4 A 5.8 5.8 0 1 1 13.02 11.4';
    const bgArc = document.createElementNS(NS, 'path');
    bgArc.setAttribute('d', arcPath);
    bgArc.setAttribute('class', 'agpa-speed-arc-bg');
    const valArc = document.createElementNS(NS, 'path');
    valArc.setAttribute('d', arcPath);
    valArc.setAttribute('class', 'agpa-speed-arc-val');
    const needle = document.createElementNS(NS, 'line');
    needle.setAttribute('x1', '8');
    needle.setAttribute('y1', '8.5');
    needle.setAttribute('x2', '8');
    needle.setAttribute('y2', '3.9');
    needle.setAttribute('class', 'agpa-speed-needle');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', '8');
    dot.setAttribute('cy', '8.5');
    dot.setAttribute('r', '1.15');
    dot.setAttribute('fill', 'currentColor');
    dot.setAttribute('stroke', 'none');
    svg.append(bgArc, valArc, needle, dot);
    return svg;
  }

  function formatDuration(ms) {
    if (!ms || ms < 1000) return ms ? (Math.round(ms / 100) / 10) + 's' : '—';
    const totalSec = Math.round(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const lang = getI18n()?.language || 'en';
    if (lang === 'zh' || lang === 'zh-TW') {
      const s = lang === 'zh-TW' ? '秒' : '秒';
      return mins > 0 ? `${mins}分${String(secs).padStart(2, '0')}${s}` : `${secs}${s}`;
    }
    return mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
  }

  function formatCost(usd) {
    if (!usd || !Number.isFinite(usd)) return '$0.00';
    if (usd < 0.01) return '$' + usd.toFixed(3);
    return '$' + usd.toFixed(2);
  }

  function cancelJump() {
    if (jumpTimer) {
      clearTimeout(jumpTimer);
      jumpTimer = null;
    }
    if (jumpAbortCleanup) {
      jumpAbortCleanup();
      jumpAbortCleanup = null;
    }
  }

  function cancelCompactRetry() {
    if (compactRetryTimer) {
      clearTimeout(compactRetryTimer);
      compactRetryTimer = null;
    }
  }

  function formatTokenCount(value) {
    if (value === null) return t('Unavailable');
    if (value < 1000) return String(Math.round(value));
    const unit = value >= 1000000 ? 1000000 : 1000;
    return '~' + Number((value / unit).toFixed(1)) + (unit === 1000 ? 'k' : 'M');
  }

  function createCompactionIcon() {
    if (typeof document.createElementNS === 'function') {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('width', '13');
      svg.setAttribute('height', '13');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.6');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', 'M2 5h12M2 11h12M8 1.5v3M6 3l2 2 2-2M8 14.5v-3M6 13l2-2 2 2');
      svg.append(path);
      return svg;
    }
    const span = document.createElement('span');
    span.setAttribute('aria-hidden', 'true');
    span.textContent = '⊟';
    return span;
  }

  function createChevronIcon() {
    if (typeof document.createElementNS === 'function') {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('class', 'agpa-context-compaction-chevron');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', 'M4 6l4 4 4-4');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.8');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.append(path);
      return svg;
    }
    return element('span', { class: 'agpa-context-compaction-chevron', 'aria-hidden': 'true', text: '⌄' });
  }

  function getViewportRoot(doc = document) {
    return doc.querySelector?.('[data-testid=autoscroll-viewport]') ||
      doc.querySelector?.('[data-testid=conversation-view]') || null;
  }

  function collectResponseBars(vp) {
    if (!vp) return [];
    const bars = [];
    const seen = new Set();

    // Primary (language-agnostic, Antigravity 2.40+/2.41+ with official i18n):
    const daemonOnlyBg = document.documentElement?.getAttribute?.('data-agpa-bg-daemon-only') === 'true';
    const nativeToolbars = vp.querySelectorAll?.('[data-testid="cascade-system-message-toolbar"]') || [];
    for (const tb of nativeToolbars) {
      if (tb.closest?.('[data-agpa-context-ui]')) continue;
      if (!daemonOnlyBg && tb.querySelector?.('[data-testid="idle-status-text"]')) continue;
      const actionBtn = tb.querySelector?.(
        'button[aria-pressed], button[aria-label="Good response"], button[aria-label="答得好"], button[aria-label="Copy"], button[aria-label="复制"], button[aria-label="複製"]'
      ) || tb.querySelector?.('button');
      const bar = actionBtn?.parentElement;
      if (bar && !seen.has(bar)) {
        seen.add(bar);
        bars.push(bar);
      }
    }
    if (bars.length) return bars;

    let buttons = vp.querySelectorAll?.('button[aria-label="Good response"]') || [];
    let fallbackMode = false;
    if (!buttons.length) {
      buttons = vp.querySelectorAll?.('button[aria-label="答得好"], button[aria-label*="good" i], button[title*="Good response" i], button[data-testid*="good-response"], button[data-testid*="thumbs-up"], button[aria-pressed]') || [];
    }
    if (!buttons.length) {
      buttons = vp.querySelectorAll?.('button[aria-label="Copy"], button[aria-label="复制"], button[aria-label="複製"], button[title="Copy"], button[aria-label*="copy" i]') || [];
      fallbackMode = true;
    }
    for (const btn of buttons) {
      if (fallbackMode) {
        if (btn.closest?.('pre, code, [data-agpa-context-ui]')) continue;
        const p = btn.parentElement;
        if (!p || (p.querySelectorAll?.('button')?.length || 0) < 2) continue;
      }
      const bar = btn.parentElement;
      if (bar && !seen.has(bar)) {
        seen.add(bar);
        bars.push(bar);
      }
    }
    if (bars.length) return bars;

    // Last-resort structural fallback: small footer bars with 2-4 icon buttons near a relative timestamp (e.g. "1mo ago")
    const allButtons = vp.querySelectorAll?.('button') || [];
    for (const btn of allButtons) {
      if (btn.closest?.('pre, code, [data-agpa-context-ui], [data-testid=user-input-step]')) continue;
      const bar = btn.parentElement;
      if (!bar || seen.has(bar)) continue;
      const rowBtns = bar.querySelectorAll?.(':scope > button') || [];
      if (rowBtns.length >= 2 && rowBtns.length <= 5) {
        const txt = bar.parentElement?.textContent || bar.textContent || '';
        if (/\b(?:\d+\s*(?:s|m|h|d|w|mo|y)\s+ago|just now)\b/i.test(txt)) {
          seen.add(bar);
          bars.push(bar);
        }
      }
    }
    return bars;
  }

  function normalizeMatchText(str) {
    return String(str || '').replace(/<[^>]+>/g, ' ').replace(/[*`#_]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  const TURN_ITEM_SELECTOR = '[data-testid=user-input-step], [data-testid=user-message-bubble], [data-testid="cascade-system-message-toolbar"], [class*="group/user-input"], button[aria-label="Good response"], button[aria-label="答得好"], button[aria-label="Copy"], button[aria-label="复制"], button[aria-label="複製"]';

  function collectTurnItems(list) {
    if (!list || !list.children?.length) return [];
    return Array.from(list.children).filter(el =>
      !el.classList?.contains('sr-only') &&
      Boolean(
        el.querySelector?.(TURN_ITEM_SELECTOR) ||
        el.querySelector?.('button[aria-label="Good response"]') ||
        el.querySelector?.('button[aria-label="Copy"]') ||
        el.querySelector?.('button[aria-label="答得好"], button[aria-label="复制"], button[aria-label="複製"], button[aria-pressed]')
      )
    );
  }

  function matchPromptText(domKey, transcriptKey) {
    const d = normalizeMatchText(domKey).replace(/^\/+/, '');
    const t = normalizeMatchText(transcriptKey).replace(/^\/+/, '');
    if (!d || !t) return false;
    if (d === t) return true;
    const dClean = d.replace(/\s*(?:\d+\s*(?:s|m|h|d|w|mo|y)\s+ago|just now)$/i, '').trim();
    return dClean === t;
  }

  function findCompactionTargets(stats, doc = document, precollectedBars = null) {
    const compactions = Array.isArray(stats?.compactions) ? stats.compactions : [];
    const targets = new Map();
    if (!compactions.length) return targets;
    const vp = getViewportRoot(doc);
    if (!vp) return targets;
    const bars = Array.isArray(precollectedBars) ? precollectedBars : collectResponseBars(vp);
    if (!bars.length) return targets;

    const totalTurns = Number(stats?.turns) || 0;
    if (totalTurns > 0 && bars.length === totalTurns) {
      for (const c of compactions) {
        if (c.turn >= 1 && c.turn <= bars.length) {
          targets.set(c.turn, bars[c.turn - 1]);
        }
      }
      return targets;
    }

    // Virtualized list path: match via direct turn containers and propagate turn numbers
    const list = vp.querySelector?.('.relative.flex.flex-col.gap-y-3');
    if (list && list.children?.length) {
      const turnItems = collectTurnItems(list);
      if (turnItems.length > 0) {
        let anchorIdx = -1;
        let anchorTurn = -1;
        for (let i = 0; i < turnItems.length && anchorIdx === -1; i++) {
          const step = turnItems[i].querySelector?.('[data-testid=user-input-step], [data-testid=user-message-bubble], [class*="group/user-input"]');
          if (!step) continue;
          const domKey = normalizeMatchText(step.textContent).slice(0, 40);
          if (!domKey) continue;
          for (const c of compactions) {
            if (matchPromptText(domKey, c.promptKey)) {
              anchorIdx = i;
              anchorTurn = c.turn;
              break;
            }
            if (c.nextPromptKey && matchPromptText(domKey, c.nextPromptKey)) {
              anchorIdx = i;
              anchorTurn = c.turn + 1;
              break;
            }
          }
        }
        if (anchorIdx === -1) {
          for (let i = 0; i < turnItems.length && anchorIdx === -1; i++) {
            const itemBars = collectResponseBars(turnItems[i]);
            if (!itemBars.length) continue;
            const rawTail = normalizeMatchText((turnItems[i].textContent || '').slice(-400));
            if (!rawTail) continue;
            for (const c of compactions) {
              const tailProbe = c.responseTail?.slice(-28);
              if (tailProbe && tailProbe.length >= 10 && rawTail.includes(tailProbe)) {
                anchorIdx = i;
                anchorTurn = c.turn;
                break;
              }
            }
          }
        }
        if (anchorIdx !== -1) {
          const startTurn = anchorTurn - anchorIdx;
          for (const c of compactions) {
            const idx = c.turn - startTurn;
            if (idx >= 0 && idx < turnItems.length) {
              const itemBars = collectResponseBars(turnItems[idx]);
              if (itemBars.length) targets.set(c.turn, itemBars[itemBars.length - 1]);
            }
          }
          if (targets.size > 0) return targets;
        }
      }
    }

    const userSteps = Array.from(vp.querySelectorAll?.('[data-testid=user-input-step], [data-testid=user-message-bubble], [class*="group/user-input"]') || []);
    if (userSteps.length > 0 && typeof userSteps[0]?.compareDocumentPosition === 'function') {
      const matchedSteps = new Map();
      if (totalTurns > 0 && userSteps.length === totalTurns) {
        for (const c of compactions) {
          if (c.turn >= 1 && c.turn <= userSteps.length) {
            matchedSteps.set(c.turn, c.turn - 1);
          }
        }
      } else {
        for (let i = 0; i < userSteps.length; i++) {
          const key = normalizeMatchText(userSteps[i].textContent).slice(0, 40);
          if (!key) continue;
          for (const c of compactions) {
            if (!matchedSteps.has(c.turn) && !targets.has(c.turn) && matchPromptText(key, c.promptKey)) {
              matchedSteps.set(c.turn, i);
            }
            if (!matchedSteps.has(c.turn) && !targets.has(c.turn) && c.nextPromptKey && matchPromptText(key, c.nextPromptKey)) {
              const nextStep = userSteps[i];
              for (let b = bars.length - 1; b >= 0; b--) {
                if ((bars[b].compareDocumentPosition(nextStep) & 4) !== 0) {
                  targets.set(c.turn, bars[b]);
                  break;
                }
              }
            }
          }
        }
      }
      for (const [turn, stepIdx] of matchedSteps.entries()) {
        const step = userSteps[stepIdx];
        const nextStep = stepIdx + 1 < userSteps.length ? userSteps[stepIdx + 1] : null;
        let matchedBar = null;
        for (const bar of bars) {
          if ((step.compareDocumentPosition(bar) & 4) === 0) continue;
          if (nextStep && (bar.compareDocumentPosition(nextStep) & 4) === 0) break;
          matchedBar = bar;
        }
        if (matchedBar) targets.set(turn, matchedBar);
      }
    }

    // Last-resort tail matching on mounted bars if no userSteps anchored the compacted turn
    for (const c of compactions) {
      if (targets.has(c.turn)) continue;
      const tailProbe = c.responseTail?.slice(-28);
      if (tailProbe && tailProbe.length >= 10) {
        for (const bar of bars) {
          const card = bar.closest?.('.flex.items-start') || bar.parentElement?.parentElement;
          const tail = normalizeMatchText((card?.textContent || '').slice(-400));
          if (tail.includes(tailProbe)) {
            targets.set(c.turn, bar);
            break;
          }
        }
      }
    }

    if (!userSteps.length && (totalTurns === 0 || bars.length >= totalTurns)) {
      for (const c of compactions) {
        if (targets.has(c.turn)) continue;
        if (c.turn >= 1 && c.turn <= bars.length) {
          targets.set(c.turn, bars[c.turn - 1]);
        } else if (c.turn === 0 && totalTurns === 0 && bars.length >= 1) {
          targets.set(c.turn, bars[0]);
        }
      }
    }
    return targets;
  }

  function getTurnAnchorInViewport(stats, doc = document) {
    const vp = getViewportRoot(doc);
    const list = vp?.querySelector?.('.relative.flex.flex-col.gap-y-3');
    if (!list || !list.children?.length) return null;
    const compactions = Array.isArray(stats?.compactions) ? stats.compactions : [];
    const turnItems = collectTurnItems(list);
    for (let i = 0; i < turnItems.length; i++) {
      const step = turnItems[i].querySelector?.('[data-testid=user-input-step], [data-testid=user-message-bubble], [class*="group/user-input"]');
      if (!step) continue;
      const domKey = normalizeMatchText(step.textContent).slice(0, 40);
      if (!domKey) continue;
      for (const c of compactions) {
        if (matchPromptText(domKey, c.promptKey)) return { startTurn: c.turn - i, currentTurn: c.turn, itemCount: turnItems.length };
        if (c.nextPromptKey && matchPromptText(domKey, c.nextPromptKey)) return { startTurn: (c.turn + 1) - i, currentTurn: c.turn + 1, itemCount: turnItems.length };
      }
      if (typeof rules.resolveTurnNumberForPrompt === 'function') {
        const resolved = rules.resolveTurnNumberForPrompt(domKey, doc);
        if (typeof resolved === 'number' && resolved > 0) {
          return { startTurn: resolved - i, currentTurn: resolved, itemCount: turnItems.length };
        }
      }
    }
    return null;
  }

  function flashCompactionTarget(target) {
    if (!target || target.isConnected === false) return;
    target.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const marker = target.querySelector?.('[data-agpa-compaction-marker]') || target;
    if (marker?.classList) {
      marker.classList.add('agpa-compaction-flash');
      setTimeout(() => marker.classList?.remove('agpa-compaction-flash'), 1600);
    }
  }

  function jumpToCompactionTurn(stats, turnNum) {
    cancelJump();
    const startConvKey = conversationKey();
    const targets = findCompactionTargets(stats, document);
    const direct = targets.get(turnNum);
    if (direct && direct.isConnected !== false) {
      flashCompactionTarget(direct);
      return;
    }

    const vp = getViewportRoot(document);
    const navDot = turnNum >= 1
      ? (document.querySelector?.(`[data-testid=conversation-navigator-turn][data-turn-index="${turnNum - 1}"]`) ||
        document.querySelector?.(`[data-testid=conversation-navigator-turn][aria-label^="Turn ${turnNum} "]`))
      : null;

    if (navDot && typeof navDot.click === 'function') {
      navDot.click();
    } else if (vp && typeof vp.scrollTo === 'function' && vp.scrollHeight > vp.clientHeight) {
      const total = Math.max(turnNum, Number(stats?.turns) || turnNum);
      const targetTop = Math.max(0, Math.round(((turnNum - 0.5) / total) * vp.scrollHeight) - Math.round(vp.clientHeight / 2));
      vp.scrollTo({ top: targetTop, behavior: 'auto' });
    }

    const attachAbort = () => {
      if (stopped || !jumpTimer) return;
      const onUserCancel = e => {
        if (e.type === 'keydown' && !['Escape', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) {
          return;
        }
        if (vp && vp.isConnected !== false && typeof vp.scrollTo === 'function') {
          vp.scrollTo({ top: vp.scrollTop, behavior: 'auto' });
        }
        cancelJump();
      };
      document.addEventListener?.('pointerdown', onUserCancel, true);
      document.addEventListener?.('wheel', onUserCancel, { capture: true, passive: true });
      document.addEventListener?.('touchstart', onUserCancel, { capture: true, passive: true });
      document.addEventListener?.('keydown', onUserCancel, true);
      jumpAbortCleanup = () => {
        document.removeEventListener?.('pointerdown', onUserCancel, true);
        document.removeEventListener?.('wheel', onUserCancel, true);
        document.removeEventListener?.('touchstart', onUserCancel, true);
        document.removeEventListener?.('keydown', onUserCancel, true);
      };
    };

    let attempts = 0;
    let lastAnchor = null;
    const stepRefine = () => {
      jumpTimer = null;
      if (stopped || conversationKey() !== startConvKey || isNativeContextYielding()) {
        cancelJump();
        return;
      }
      const freshStats = activeStats || stats;
      syncCompactionMarkers(freshStats);
      const found = findCompactionTargets(freshStats, document).get(turnNum);
      if (found && found.isConnected !== false) {
        cancelJump();
        flashCompactionTarget(found);
        return;
      }
      attempts++;
      if (attempts >= 24 || !vp || vp.isConnected === false) {
        cancelJump();
        return;
      }
      if (vp.scrollHeight > vp.clientHeight) {
        const anchor = getTurnAnchorInViewport(freshStats, document);
        if (anchor) {
          const midTurn = anchor.startTurn + Math.floor(anchor.itemCount / 2);
          const deltaTurns = turnNum - midTurn;
          const absDelta = Math.abs(deltaTurns);
          // Re-click navDot once if the virtualizer shifted after initial jump and we are still far away
          if (attempts === 1 && absDelta > 4 && navDot && typeof navDot.click === 'function' && lastAnchor === null) {
            lastAnchor = midTurn;
            navDot.click();
            jumpTimer = setTimeout(stepRefine, 220);
            return;
          }
          lastAnchor = midTurn;
          if (deltaTurns === 0) {
            cancelJump();
            return;
          }
          const stepPx = absDelta > 8
            ? Math.min(Math.max(vp.clientHeight * 1.4, 900), absDelta * 260)
            : Math.max(260, Math.round(vp.clientHeight * 0.75));
          const maxTop = Math.max(0, vp.scrollHeight - vp.clientHeight);
          const nextTop = deltaTurns > 0
            ? Math.min(maxTop, vp.scrollTop + stepPx)
            : Math.max(0, vp.scrollTop - stepPx);
          if (nextTop === vp.scrollTop) {
            cancelJump();
            return;
          }
          vp.scrollTop = nextTop;
        } else {
          if (vp.scrollTop <= 0) {
            cancelJump();
            return;
          }
          const stepPx = Math.max(300, Math.round(vp.clientHeight * 0.9));
          vp.scrollTop = Math.max(0, vp.scrollTop - stepPx);
        }
      } else {
        cancelJump();
        return;
      }
      jumpTimer = setTimeout(stepRefine, 140);
    };
    jumpTimer = setTimeout(stepRefine, 180);
    if (typeof queueMicrotask === 'function') queueMicrotask(attachAbort);
    else attachAbort();
  }

  function syncCompactionMarkers(stats, precollectedBars = null) {
    const compactions = Array.isArray(stats?.compactions) ? stats.compactions : [];
    if (!compactions.length) {
      if (hasCompactionMarkers) {
        document.querySelectorAll('[data-agpa-compaction-marker]').forEach(n => n.remove());
        hasCompactionMarkers = false;
      }
      return;
    }

    const targets = findCompactionTargets(stats, document, precollectedBars);
    const desiredByBar = new Map();
    for (const c of compactions) {
      const bar = targets.get(c.turn);
      if (bar) desiredByBar.set(bar, c);
    }

    if (hasCompactionMarkers) {
      document.querySelectorAll('[data-agpa-compaction-marker]').forEach(node => {
        const bar = node.parentElement;
        const c = desiredByBar.get(bar);
        const sig = c ? `${c.turn}:${c.count || 1}` : '';
        if (!c || node.getAttribute('data-agpa-compaction-sig') !== sig) {
          node.remove();
        } else {
          const label = t('Compacted during this response');
          if (node.getAttribute('title') !== label) node.setAttribute('title', label);
          if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label);
        }
      });
    }

    let placed = 0;
    for (const [bar, c] of desiredByBar.entries()) {
      const sig = `${c.turn}:${c.count || 1}`;
      const label = t('Compacted during this response');
      const existing = bar.querySelector?.(`[data-agpa-compaction-marker][data-agpa-compaction-sig="${sig}"]`);
      if (existing) {
        if (existing.getAttribute('title') !== label) existing.setAttribute('title', label);
        if (existing.getAttribute('aria-label') !== label) existing.setAttribute('aria-label', label);
        placed++;
        continue;
      }
      const marker = element('span', {
        class: 'agpa-compaction-marker',
        'data-agpa-compaction-marker': '',
        'data-agpa-compaction-turn': String(c.turn),
        'data-agpa-compaction-sig': sig,
        role: 'img',
        'aria-label': label,
        title: label
      });
      marker.append(createCompactionIcon());
      const copyBtn = bar.querySelector?.('button[aria-label="Copy"], button[aria-label="复制"], button[aria-label="複製"], button[title="Copy"], button[aria-label*="copy" i]') || bar.querySelector?.(':scope > button');
      if (copyBtn?.parentElement === bar) bar.insertBefore(marker, copyBtn);
      else bar.append(marker);
      placed++;
    }
    hasCompactionMarkers = placed > 0 || document.querySelectorAll('[data-agpa-compaction-marker]').length > 0;
  }

  function readNativeTurnsList(seedEl, convKey) {
    const convId = String(convKey || '').replace(/^\/c\//, '').trim();
    const roots = [seedEl, getViewportRoot(document), document.getElementById?.('root')].filter(Boolean);
    for (const rootEl of roots) {
      const fKey = Object.keys(rootEl).find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactContainer$'));
      if (!fKey) continue;
      let node = rootEl[fKey]?.current || rootEl[fKey];
      const inspectVal = val => {
        if (!val || typeof val !== 'object') return null;
        if (Array.isArray(val.turns) && val.turns.length > 0 && typeof val.turns[0]?.startStepIndex === 'number') {
          return val.turns;
        }
        if (convId && typeof val.peek === 'function') {
          try {
            const st = val.peek(convId)?.getState?.();
            if (Array.isArray(st?.turns) && st.turns.length > 0 && typeof st.turns[0]?.startStepIndex === 'number') {
              return st.turns;
            }
          } catch {}
        }
        return null;
      };
      if (fKey.startsWith('__reactFiber$')) {
        for (let d = 0; node && d < 64; node = node.return, d++) {
          const hit = inspectVal(node.memoizedProps?.value) || inspectVal(node.memoizedProps);
          if (hit) return hit;
          let dep = node.dependencies?.firstContext;
          for (let c = 0; dep && c < 20; dep = dep.next, c++) {
            const ctxHit = inspectVal(dep.memoizedValue);
            if (ctxHit) return ctxHit;
          }
        }
      } else {
        const stack = [node];
        for (let v = 0; stack.length && v < 1500; v++) {
          const cur = stack.pop();
          if (!cur) continue;
          const hit = inspectVal(cur.memoizedProps?.value);
          if (hit) return hit;
          if (cur.child) stack.push(cur.child);
          if (cur.sibling) stack.push(cur.sibling);
        }
      }
    }
    return null;
  }

  function inspectToolbarTurnMeta(toolbar) {
    const meta = { turnIndex: null, stepIndex: null, isLatest: false };
    if (!toolbar) return meta;
    // 1. Check sibling user-message [data-step-index] inside the enclosing turn block
    let cur = toolbar.parentElement;
    for (let depth = 0; depth < 8 && cur && cur !== document.body; depth++) {
      const userMsg = cur.querySelector?.('[data-testid="user-message"][data-step-index]');
      if (userMsg) {
        const raw = Number(userMsg.getAttribute('data-step-index'));
        if (Number.isFinite(raw) && raw >= 0) {
          meta.stepIndex = raw;
          break;
        }
      }
      if (cur.hasAttribute?.('data-step-list')) break;
      cur = cur.parentElement;
    }
    // 2. Inspect React fiber props on toolbar ancestors (mjd receives { steps, isLatest })
    const fKey = Object.keys(toolbar).find(k => k.startsWith('__reactFiber$'));
    if (fKey) {
      let node = toolbar[fKey];
      for (let d = 0; node && d < 24; node = node.return, d++) {
        const p = node.memoizedProps;
        if (p && typeof p === 'object') {
          if (meta.turnIndex === null && typeof p.turnIndex === 'number' && p.turnIndex >= 0) {
            meta.turnIndex = p.turnIndex;
          }
          if (!meta.isLatest && p.isLatest === true) {
            meta.isLatest = true;
          }
          if (meta.stepIndex === null && typeof p.userStepIndex === 'number' && p.userStepIndex >= 0) {
            meta.stepIndex = p.userStepIndex;
          }
          if (meta.stepIndex === null && Array.isArray(p.steps) && p.steps.length > 0) {
            const firstIdx = p.steps[0]?.metadata?.sourceTrajectoryStepInfo?.stepIndex;
            if (typeof firstIdx === 'number' && firstIdx >= 0) {
              meta.stepIndex = firstIdx;
            }
          }
        }
        if (meta.turnIndex !== null && meta.stepIndex !== null) break;
      }
    }
    return meta;
  }

  function findTurnIndexByStep(turnsList, stepIndex) {
    if (!Array.isArray(turnsList) || !turnsList.length || typeof stepIndex !== 'number' || stepIndex < 0) {
      return null;
    }
    let matched = -1;
    for (let i = 0; i < turnsList.length; i++) {
      const s = turnsList[i]?.startStepIndex;
      if (typeof s === 'number' && s <= stepIndex) {
        matched = i;
      } else if (typeof s === 'number' && s > stepIndex) {
        break;
      }
    }
    return matched >= 0 ? matched : null;
  }

  function formatTurnDuration(ms) {
    const val = Number(ms);
    if (!Number.isFinite(val) || val <= 0) return '';
    const lang = String(getI18n()?.language || '').toLowerCase();
    const isZhHant = lang.startsWith('zh-tw') || lang.startsWith('zh-hk') || lang.startsWith('zh-mo') || lang === 'zh-hant';
    const isZhHans = !isZhHant && (lang === 'zh' || lang.startsWith('zh-'));
    const isJa = lang.startsWith('ja');
    const isCjk = isZhHans || isZhHant || isJa;
    const secs = Math.max(0.1, val / 1000);
    if (secs < 10) {
      const s = (Math.round(secs * 10) / 10).toFixed(1);
      return isCjk ? `${s}秒` : `${s}s`;
    }
    const totalSec = Math.round(secs);
    if (totalSec < 60) {
      return isCjk ? `${totalSec}秒` : `${totalSec}s`;
    }
    const totalMin = Math.floor(totalSec / 60);
    const remSec = totalSec % 60;
    if (totalMin < 60) {
      if (isCjk) return remSec > 0 ? `${totalMin}分${remSec}秒` : `${totalMin}分`;
      return remSec > 0 ? `${totalMin}m ${remSec}s` : `${totalMin}m`;
    }
    const hrs = Math.floor(totalMin / 60);
    const remMin = totalMin % 60;
    const padMin = remMin < 10 ? `0${remMin}` : String(remMin);
    if (isZhHans) return remMin > 0 ? `${hrs}小时${padMin}分` : `${hrs}小时`;
    if (isZhHant) return remMin > 0 ? `${hrs}小時${padMin}分` : `${hrs}小時`;
    if (isJa) return remMin > 0 ? `${hrs}時間${padMin}分` : `${hrs}時間`;
    return remMin > 0 ? `${hrs}h ${padMin}m` : `${hrs}h`;
  }

  function buildTurnDurationTooltip(turn, entry, formattedTotal) {
    const base = `${t('Turn #{turn}', { turn: String(turn) })} · ${t('Took {duration}', { duration: formattedTotal })}`;
    const parts = [];
    if (entry.modelMs > 0) parts.push(t('Model {duration}', { duration: formatTurnDuration(entry.modelMs) }));
    if (entry.toolMs > 0) parts.push(t('Tools {duration}', { duration: formatTurnDuration(entry.toolMs) }));
    if (entry.waitMs >= 10000) parts.push(t('Wait {duration}', { duration: formatTurnDuration(entry.waitMs) }));
    if (entry.steps > 0) parts.push(t('{steps} steps', { steps: String(entry.steps) }));
    if (!parts.length) return base;
    const lang = String(getI18n()?.language || '').toLowerCase();
    const isCjk = lang === 'zh' || lang.startsWith('zh-') || lang.startsWith('ja');
    return isCjk ? `${base}（${parts.join(' · ')}）` : `${base} (${parts.join(' · ')})`;
  }

  function syncTurnBadges(stats, precollectedBars = null) {
    const vp = getViewportRoot(document);
    if (!vp) {
      if (hasTurnBadges) {
        document.querySelectorAll('[data-agpa-turn-badge],[data-agpa-turn-duration]').forEach(n => n.remove());
        hasTurnBadges = false;
      }
      return;
    }

    const nativeToolbars = Array.from(vp.querySelectorAll?.('[data-testid="cascade-system-message-toolbar"]') || []);
    const entries = [];
    if (nativeToolbars.length > 0) {
      for (const toolbar of nativeToolbars) {
        if (toolbar.closest?.('[data-agpa-context-ui]')) continue;
        const tsEl = toolbar.querySelector?.('[data-screenshot-volatile="true"]') || null;
        let row = tsEl?.parentElement || null;
        if (!row) {
          const actionBtn = toolbar.querySelector?.('button[aria-pressed], button[aria-label="Copy"], button[aria-label="复制"], button[aria-label="複製"], button[aria-label="Good response"], button[aria-label="答得好"], button[aria-label="Copied"], button[aria-label="已复制"], button[aria-label="已複製"]') || toolbar.querySelector?.('button');
          const group = actionBtn?.parentElement;
          row = group && group.parentElement && group.parentElement !== toolbar.parentElement ? group.parentElement : (toolbar.firstElementChild || toolbar);
        }
        entries.push({ toolbar, row, tsEl: tsEl?.parentElement === row ? tsEl : null });
      }
    } else {
      const bars = Array.isArray(precollectedBars) ? precollectedBars : collectResponseBars(vp);
      for (const bar of bars) {
        if (!bar || bar.closest?.('[data-agpa-context-ui]')) continue;
        const parentRow = bar.parentElement;
        const tsEl = parentRow?.querySelector?.('[data-screenshot-volatile="true"]') || bar.querySelector?.('[data-screenshot-volatile="true"]') || null;
        const row = tsEl?.parentElement || bar;
        entries.push({ toolbar: bar, row, tsEl: tsEl?.parentElement === row ? tsEl : null });
      }
    }

    if (!entries.length) {
      if (hasTurnBadges) {
        document.querySelectorAll('[data-agpa-turn-badge],[data-agpa-turn-duration]').forEach(n => n.remove());
        hasTurnBadges = false;
      }
      return;
    }

    const turnsList = readNativeTurnsList(entries[0].toolbar, conversationKey());
    const navDotsCount = document.querySelectorAll?.('[data-testid="conversation-navigator-turn"]')?.length || 0;
    const totalTurns = turnsList?.length || navDotsCount || Number(stats?.turns) || 0;
    const resolved = new Array(entries.length).fill(null);

    for (let i = 0; i < entries.length; i++) {
      const meta = inspectToolbarTurnMeta(entries[i].toolbar);
      if (meta.turnIndex !== null) {
        resolved[i] = meta.turnIndex + 1;
      } else if (turnsList && meta.stepIndex !== null) {
        const idx = findTurnIndexByStep(turnsList, meta.stepIndex);
        if (idx !== null) resolved[i] = idx + 1;
      }
      if (resolved[i] === null && meta.isLatest && totalTurns > 0) {
        resolved[i] = totalTurns;
      }
    }

    // Propagate sequentially from any anchored turn
    const anchorIdx = resolved.findIndex(v => v !== null);
    if (anchorIdx !== -1) {
      const base = resolved[anchorIdx] - anchorIdx;
      for (let i = 0; i < entries.length; i++) {
        if (resolved[i] === null && base + i >= 1) {
          resolved[i] = base + i;
        }
      }
    } else {
      const vpAnchor = getTurnAnchorInViewport(stats, document);
      if (vpAnchor && vpAnchor.startTurn >= 1) {
        for (let i = 0; i < entries.length; i++) {
          resolved[i] = vpAnchor.startTurn + i;
        }
      } else if (totalTurns === 0 || entries.length === totalTurns) {
        for (let i = 0; i < entries.length; i++) {
          resolved[i] = i + 1;
        }
      } else if (totalTurns > 0 && entries.length < totalTurns) {
        const nearBottom = typeof vp.scrollHeight === 'number' && typeof vp.clientHeight === 'number'
          ? (vp.scrollHeight - (vp.scrollTop || 0) - vp.clientHeight) <= 120
          : true;
        if (nearBottom) {
          const start = Math.max(1, totalTurns - entries.length + 1);
          for (let i = 0; i < entries.length; i++) {
            resolved[i] = start + i;
          }
        }
      }
    }

    const desiredByRow = new Map();
    for (let i = 0; i < entries.length; i++) {
      if (resolved[i] !== null && resolved[i] >= 1) {
        desiredByRow.set(entries[i].row, { turn: resolved[i], tsEl: entries[i].tsEl });
      }
    }

    const durationByTurn = new Map();
    if (Array.isArray(stats?.turnDurations)) {
      for (const item of stats.turnDurations) {
        if (item && Number.isInteger(item.turn) && item.turn >= 1 && Number(item.totalMs) > 0) {
          durationByTurn.set(item.turn, item);
        }
      }
    }

    if (hasTurnBadges) {
      document.querySelectorAll('[data-agpa-turn-badge],[data-agpa-turn-duration]').forEach(node => {
        const row = node.parentElement;
        const desired = desiredByRow.get(row);
        if (!desired) {
          node.remove();
        }
      });
    }

    let placed = 0;
    for (const [row, info] of desiredByRow.entries()) {
      const text = `#${info.turn}`;
      const label = t('Turn #{turn}', { turn: String(info.turn) });
      let badge = row.querySelector?.(':scope > [data-agpa-turn-badge]') || row.querySelector?.('[data-agpa-turn-badge]');
      if (!badge) {
        badge = element('span', {
          class: 'agpa-turn-badge',
          'data-agpa-turn-badge': '',
          'data-agpa-turn-number': String(info.turn),
          'aria-label': label,
          title: label,
          text,
        });
        if (info.tsEl && typeof info.tsEl.after === 'function') {
          info.tsEl.after(badge);
        } else {
          row.append(badge);
        }
      } else {
        if (badge.textContent !== text) badge.textContent = text;
        if (badge.getAttribute('data-agpa-turn-number') !== String(info.turn)) {
          badge.setAttribute('data-agpa-turn-number', String(info.turn));
        }
        if (badge.getAttribute('title') !== label) badge.setAttribute('title', label);
        if (badge.getAttribute('aria-label') !== label) badge.setAttribute('aria-label', label);
        if (info.tsEl && badge.previousElementSibling !== info.tsEl && typeof info.tsEl.after === 'function') {
          info.tsEl.after(badge);
        }
      }

      const durInfo = durationByTurn.get(info.turn);
      const formattedTotal = durInfo ? formatTurnDuration(durInfo.totalMs) : '';
      let durEl = row.querySelector?.(':scope > [data-agpa-turn-duration]') || row.querySelector?.('[data-agpa-turn-duration]');
      if (durInfo && formattedTotal) {
        const durText = t('Took {duration}', { duration: formattedTotal });
        const durTitle = buildTurnDurationTooltip(info.turn, durInfo, formattedTotal);
        if (!durEl) {
          durEl = element('span', {
            class: 'agpa-turn-duration',
            'data-agpa-turn-duration': '',
            'data-agpa-turn-number': String(info.turn),
            'aria-label': durTitle,
            title: durTitle,
            text: durText,
          });
          if (typeof badge.after === 'function') badge.after(durEl);
          else row.append(durEl);
        } else {
          if (durEl.textContent !== durText) durEl.textContent = durText;
          if (durEl.getAttribute('data-agpa-turn-number') !== String(info.turn)) {
            durEl.setAttribute('data-agpa-turn-number', String(info.turn));
          }
          if (durEl.getAttribute('title') !== durTitle) durEl.setAttribute('title', durTitle);
          if (durEl.getAttribute('aria-label') !== durTitle) durEl.setAttribute('aria-label', durTitle);
          if (durEl.previousElementSibling !== badge && typeof badge.after === 'function') {
            badge.after(durEl);
          }
        }
      } else if (durEl) {
        durEl.remove();
      }
      placed++;
    }
    hasTurnBadges = placed > 0 || document.querySelectorAll('[data-agpa-turn-badge],[data-agpa-turn-duration]').length > 0;
  }

  function element(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    node.setAttribute('data-agpa-context-ui', '');
    for (const [key, value] of Object.entries(attributes)) {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value);
    }
    for (const child of children) if (child) node.append(child);
    return node;
  }

  function closePopup() {
    clearTimeout(hoverTimer);clearTimeout(hoverCloseTimer);
    hoverTimer = hoverCloseTimer = null;
    popupButton?.removeAttribute('aria-describedby');
    popupMode = null;
    popupButton?.setAttribute('aria-expanded', 'false');
    popupButton = null;
    if (popup) {
      popup.remove();
      popup = null;
    }
  }

  function insertCompact(button) {
    const editor = button?.closest('.surface-composer')?.querySelector('[contenteditable=true][role=combobox]') ||
      document.querySelector('.surface-composer [contenteditable=true][role=combobox]');
    if (!editor || editor.getAttribute('aria-disabled') === 'true') return false;
    editor.focus({ preventScroll: true });

    if (editor.textContent.includes('/compact')) {
      closePopup();
      return true;
    }

    const data = new DataTransfer();
    data.setData('text/plain', '/compact ');
    editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    closePopup();
    return true;
  }

  function isPending(stats) {
    return (
      stats.turns === 0 &&
      stats.chars < 100 &&
      !(stats.apiTokens > 0) &&
      !(stats.telemetrySource === 'native' && stats.tokens > 0)
    );
  }

  function placePopup(button) {
    if (popup.parentElement !== document.body) document.body.append(popup);
    const rect = button.getBoundingClientRect();
    const width = popup.getBoundingClientRect().width;
    const height = Math.min(popup.offsetHeight, window.innerHeight - 16);
    popup.style.left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) + 'px';
    const above = rect.top - height - 8;
    popup.style.top = Math.max(8, above >= 8 ? above : Math.min(rect.bottom + 8, window.innerHeight - height - 8)) + 'px';
  }

  function openDetails(button, stats, preview = false) {
    closePopup();
    if (stopped) return;
    popupButton = button;
    popupMode = preview ? 'preview' : 'details';
    if (preview) button.setAttribute('aria-describedby','agpa-context-hover');
    else button.setAttribute('aria-expanded', 'true');
    popup = element('div', {
      class: 'agpa-context-popup' + (preview ? ' agpa-context-hover' : ''), role: preview ? 'tooltip' : 'dialog',
      'aria-label': t('Context window'), 'data-level': stats.budget.level
    });
    if (preview) popup.id = 'agpa-context-hover';
    popup.style.setProperty('--context-color', stats.budget.level === 'saturated' ? '#dc2626' : stats.budget.level === 'elevated' ? '#c27803' : 'var(--primary, #2f75c3)');
    const header = element('div', { class: 'agpa-context-header' });
    header.append(element('strong', { class: 'agpa-context-title', text: t('Context window') }));
    const compactions = Array.isArray(stats.compactions) ? stats.compactions : [];
    const totalCompactionCount = compactions.reduce((sum, c) => sum + (c.count || 1), 0);
    if (preview && totalCompactionCount > 0) {
      header.append(element('span', {
        class: 'agpa-context-compacted-badge',
        text: t('Compacted {count}×', { count: String(totalCompactionCount) })
      }));
    }
    const closeBtn = element('button', {
      type: 'button', class: 'agpa-context-close', 'aria-label': t('Close'), text: '×'
    });
    closeBtn.addEventListener('click', closePopup);
    popup.append(header);
    if (isPending(stats)) {
      header.append(closeBtn);
      popup.append(element('p', {
        class: 'agpa-context-desc', text: t('Context estimates appear after the conversation starts.')
      }));
      placePopup(button);
      return;
    }

    const totals = rules.contextWindowBreakdown(stats);
    const format = formatTokenCount;
    const compaction = totals.compaction;
    const meterLimit = compaction?.threshold ?? totals.capacity;
    const meterPercentage = compaction?.percentage ?? totals.percentage;
    const exactPct = meterPercentage === null ? null : Math.round(meterPercentage * 10) / 10;
    const percent = meterPercentage === null ? '—' : Math.round(meterPercentage) + '%';
    const pctLabel = exactPct === null ? '—' : (exactPct < 10 && exactPct > 0 ? exactPct.toFixed(1) : Math.round(exactPct)) + '%';
    const headlineText = compaction ? t('{percent} of compaction threshold', {percent}) : t('{percent} full', {percent});
    const usageText = compaction
      ? t('{used} of {threshold} tokens before compaction', {used:format(totals.used),threshold:format(compaction.threshold)})
      : t('{used} of {capacity} tokens used', {used:format(totals.used),capacity:format(totals.capacity)});
    if (!preview) header.append(closeBtn);

    const hero = element('div', {class:'agpa-context-hero agpa-context-hero-flat'});
    const headline = element('div', {class:'agpa-context-headline'});
    headline.append(
      element('div', {class:'agpa-context-full', text:headlineText}),
      element('div', {class:'agpa-context-used', text:usageText})
    );
    const heroPct = element('span', {class:'agpa-context-hero-pct', text:pctLabel});
    hero.append(headline, heroPct);
    popup.append(hero);

    const meter = element('div', {
      class: 'agpa-context-meter', role: 'progressbar',
      'aria-label': t(compaction ? 'Compaction threshold' : 'Context window'), 'aria-valuemin': '0', 'aria-valuemax': '100'
    });
    if (meterPercentage !== null) meter.setAttribute('aria-valuenow', String(Math.round(meterPercentage)));
    meter.setAttribute('aria-valuetext', percent);
    const instructionsSegment = element('span', {class:'agpa-context-meter-instructions'});
    const conversationSegment = element('span', {class:'agpa-context-meter-used'});
    const instructionsPercent = meterLimit ? Math.min(meterPercentage || 0, (totals.instructions || 0) / meterLimit * 100) : 0;
    instructionsSegment.style.width = instructionsPercent + '%';
    conversationSegment.style.width = Math.max(0, (meterPercentage || 0) - instructionsPercent) + '%';
    meter.append(instructionsSegment, conversationSegment);
    popup.append(meter);

    if (preview) {
      popup.addEventListener('pointerenter',()=>{clearTimeout(hoverCloseTimer);hoverCloseTimer=null;});
      popup.addEventListener('pointerleave',schedulePreviewClose);
      placePopup(button);
      return;
    }

    const shareOf = (val) => {
      if (!meterLimit || val === null || val === undefined) return '';
      const pct = Math.max(0, Math.min(100, (val / meterLimit) * 100));
      return pct.toFixed(1) + '%';
    };
    function row(label, value, share = '', className = '') {
      const item = element('div', { class: 'agpa-context-row ' + className });
      item.append(
        element('span', { class: 'agpa-context-row-icon', 'aria-hidden': 'true' }),
        element('span', { class: 'agpa-context-row-label', text: label }),
        element('span', { class: 'agpa-context-row-value', text: value })
      );
      if (share) item.append(element('span', { class: 'agpa-context-row-share', text: share }));
      return item;
    }
    popup.append(
      row(t('Conversation'), format(totals.conversation), shareOf(totals.conversation), 'agpa-context-conversation'),
      row(t('Instructions and tools'), format(totals.instructions), shareOf(totals.instructions), 'agpa-context-instructions')
    );
    if (compaction) {
      popup.append(
        row(t('Remaining before compaction'), format(compaction.remaining), shareOf(compaction.remaining), 'agpa-context-free'),
        row(t('Model capacity'), format(totals.capacity), '', 'agpa-context-cap')
      );
    } else {
      popup.append(row(t('Free'), format(totals.free), shareOf(totals.free), 'agpa-context-free'));
    }

    const cacheTotal = (stats.cacheReadTokens || 0) + (stats.inputTokens || 0);
    if (cacheTotal > 0) {
      const cachePct = Math.round(((stats.cacheReadTokens || 0) / cacheTotal) * 1000) / 10;
      const freshPct = Math.round((100 - cachePct) * 10) / 10;
      const cacheBox = element('div', { class: 'agpa-context-cache-section' });
      const cacheBar = element('div', { class: 'agpa-context-cache-bar', 'aria-hidden': 'true' });
      const cacheSeg = element('span', { class: 'agpa-context-cache-hit' });
      cacheSeg.style.width = cachePct + '%';
      cacheBar.append(cacheSeg);
      cacheBox.append(
        cacheBar,
        row(t('Cached context'), format(stats.cacheReadTokens || 0), cachePct.toFixed(1) + '%', 'agpa-context-cache-row'),
        row(t('Fresh input'), format(stats.inputTokens || 0), freshPct.toFixed(1) + '%', 'agpa-context-fresh-row')
      );
      popup.append(cacheBox);
    }

    if (compactions.length > 0) {
      const orderedCompactions = [...compactions].sort((a, b) => (a.turn || 0) - (b.turn || 0));
      let compactionsExpanded = false;
      const compSection = element('div', { class: 'agpa-context-compactions' });
      const compHeader = element('div', { class: 'agpa-context-row agpa-context-compactions-header' });
      const iconSpan = element('span', { class: 'agpa-context-row-icon', 'aria-hidden': 'true' });
      iconSpan.append(createCompactionIcon());
      const labelSpan = element('span', { class: 'agpa-context-row-label', text: t('Compacted turns') });
      const badgeLabel = t('Compacted {count}×', { count: String(totalCompactionCount) });
      const toggle = element('button', {
        type: 'button',
        class: 'agpa-context-compaction-toggle',
        'aria-expanded': 'false',
        'aria-label': `${badgeLabel} · ${t('Expand')}`,
        'data-agpa-compactions-toggle': ''
      });
      const toggleText = element('span', { text: badgeLabel });
      toggle.append(toggleText, createChevronIcon());
      compHeader.append(iconSpan, labelSpan, toggle);
      const chipList = element('div', {
        class: 'agpa-context-compactions-array',
        role: 'group',
        'aria-label': t('Compacted turns'),
        hidden: ''
      });
      const renderCompactionChips = () => {
        toggle.setAttribute('aria-expanded', String(compactionsExpanded));
        toggle.setAttribute('aria-label', `${badgeLabel} · ${compactionsExpanded ? t('Collapse') : t('Expand')}`);
        if (!compactionsExpanded) {
          chipList.hidden = true;
          chipList.replaceChildren();
          return;
        }
        chipList.hidden = false;
        chipList.replaceChildren();
        for (const c of orderedCompactions) {
          const chipText = c.count > 1 ? `#${c.turn} ×${c.count}` : `#${c.turn}`;
          const chip = element('button', {
            type: 'button',
            class: 'agpa-context-compaction-chip',
            text: chipText,
            title: t('Compacted during this response'),
            'aria-label': t('Jump to turn #{turn}', { turn: String(c.turn) })
          });
          chip.addEventListener('click', () => {
            jumpToCompactionTurn(stats, c.turn);
            closePopup();
          });
          chipList.append(chip);
        }
      };
      toggle.addEventListener('click', () => {
        compactionsExpanded = !compactionsExpanded;
        renderCompactionChips();
        if (popup && compSection.isConnected) placePopup(button);
      });
      compSection.append(compHeader, chipList);
      popup.append(compSection);
    }

    const details = element('div', { class: 'agpa-context-details' });
    let detailsExpanded = false;
    const detailsHeader = element('div', { class: 'agpa-context-row agpa-context-details-header' });
    const detailsLabel = element('span', {
      class: 'agpa-context-row-label agpa-context-details-label',
      text: t('Usage details')
    });
    const detailsToggle = element('button', {
      type: 'button',
      class: 'agpa-context-compaction-toggle agpa-context-details-toggle',
      'aria-expanded': 'false',
      'aria-label': `${t('Usage details')} · ${t('Expand')}`,
      'data-agpa-details-toggle': ''
    });
    const detailsToggleText = element('span', { text: t('Expand') });
    detailsToggle.append(detailsToggleText, createChevronIcon());
    detailsHeader.append(detailsLabel, detailsToggle);
    const detailsBody = element('div', { class: 'agpa-context-details-body', hidden: '' });
    if (stats.modelName) detailsBody.append(element('div', { class: 'agpa-context-model-note', text: stats.modelName }));
    const breakdown = element('div', { class: 'agpa-context-breakdown' });
    const tokenRow = (label, value) => row(t(label) + ':', format(value) + ' tok', '', 'agpa-context-detail-row');
    if (stats.cacheReadTokens > 0 || stats.inputTokens > 0 || stats.outputTokens > 0) {
      breakdown.append(tokenRow('Cached', stats.cacheReadTokens || 0),
        tokenRow('Active prompt', stats.inputTokens || 0),
        tokenRow('Output', stats.outputTokens || 0));
    }
    if (stats.imageCount > 0) breakdown.append(tokenRow('Vision', stats.imageTokens || 0));
    if (stats.docCount > 0) breakdown.append(tokenRow('Documents', stats.docTokens || 0));
    const hasMatchingBaseline =
      totals.instructions !== null &&
      stats.systemBaseline?.tokens > 0 &&
      Math.abs(stats.systemBaseline.tokens - totals.instructions) <= Math.max(1, totals.instructions * 0.05);
    if (hasMatchingBaseline) {
      const baseVal = Math.min(totals.instructions, stats.systemBaseline.baseTokens || 0);
      const toolVal = Math.min(totals.instructions, stats.systemBaseline.toolTokens || 0);
      const ruleVal = Math.min(totals.instructions, stats.systemBaseline.ruleTokens || 0);
      breakdown.append(tokenRow('System prompt', baseVal), tokenRow('Tools', toolVal));
      if (ruleVal > 0 || stats.systemBaseline.source !== 'native') {
        breakdown.append(tokenRow('Rules', ruleVal));
      }
    } else if (totals.instructions !== null && totals.instructions > 0) {
      breakdown.append(tokenRow('Instructions and tools', totals.instructions));
    }
    if (!breakdown.children.length && totals.used > 0) {
      breakdown.append(tokenRow('Conversation', totals.used));
    }
    detailsBody.append(breakdown);
    detailsToggle.addEventListener('click', () => {
      detailsExpanded = !detailsExpanded;
      detailsBody.hidden = !detailsExpanded;
      const actionLabel = detailsExpanded ? t('Collapse') : t('Expand');
      detailsToggleText.textContent = actionLabel;
      detailsToggle.setAttribute('aria-expanded', String(detailsExpanded));
      detailsToggle.setAttribute('aria-label', `${t('Usage details')} · ${actionLabel}`);
      if (popup && details.isConnected) placePopup(button);
    });
    details.append(detailsHeader, detailsBody);
    popup.append(details);
    if (stats.budget.level === 'elevated' || stats.budget.level === 'saturated') {
      const action = element('button', {
        type: 'button', class: 'agpa-context-compact-btn', text: t('Insert /compact')
      });
      action.addEventListener('click', () => insertCompact(button));
      popup.append(action);
    }
    placePopup(button);
  }

  function buildThroughputSparkline(series) {
    const wrap = element('div', { class: 'agpa-speed-chart-box' });
    const meta = element('div', { class: 'agpa-speed-chart-meta' });
    const metaLeft = element('div', { class: 'agpa-speed-chart-left' });
    const metaTurn = element('span', { class: 'agpa-speed-chart-turn' });
    const metaVal = element('span', { class: 'agpa-speed-chart-val' });
    metaLeft.append(metaTurn, metaVal);
    const metaRight = element('div', { class: 'agpa-speed-chart-right' });
    const metaModel = element('span', { class: 'agpa-speed-chart-model' });
    const metaTime = element('span', { class: 'agpa-speed-chart-time' });
    metaRight.append(metaModel, metaTime);
    meta.append(metaLeft, metaRight);
    wrap.append(meta);

    const scrollWrap = element('div', { class: 'agpa-speed-scroll' });
    const NS = 'http://www.w3.org/2000/svg';
    const padX = 6, padY = 6, h = 56, stepPx = 12, minW = 248;
    const w = series.length > 1
      ? Math.max(minW, padX * 2 + (series.length - 1) * stepPx)
      : minW;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('class', 'agpa-speed-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.width = `${w}px`;

    const values = series.map(p => p.tokPerSec);
    const maxV = Math.max(...values, 10);
    const minV = Math.min(...values, 0);
    const span = Math.max(1, maxV - minV);
    const pts = series.map((p, idx) => {
      const x = series.length === 1
        ? w / 2
        : padX + (idx / (series.length - 1)) * (w - padX * 2);
      const y = h - padY - ((p.tokPerSec - minV) / span) * (h - padY * 2);
      return { x, y, item: p };
    });

    const gradId = 'agpa-spd-grad-' + Math.random().toString(36).slice(2, 7);
    const defs = document.createElementNS(NS, 'defs');
    const grad = document.createElementNS(NS, 'linearGradient');
    grad.setAttribute('id', gradId);
    grad.setAttribute('x1', '0');
    grad.setAttribute('y1', '0');
    grad.setAttribute('x2', '0');
    grad.setAttribute('y2', '1');
    const s1 = document.createElementNS(NS, 'stop');
    s1.setAttribute('offset', '0%');
    s1.setAttribute('stop-color', 'var(--primary, #2563eb)');
    s1.setAttribute('stop-opacity', '0.24');
    const s2 = document.createElementNS(NS, 'stop');
    s2.setAttribute('offset', '100%');
    s2.setAttribute('stop-color', 'var(--primary, #2563eb)');
    s2.setAttribute('stop-opacity', '0');
    grad.append(s1, s2);
    defs.append(grad);
    svg.append(defs);

    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    if (pts.length > 1) {
      const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${h} L${pts[0].x.toFixed(1)},${h} Z`;
      const area = document.createElementNS(NS, 'path');
      area.setAttribute('d', areaD);
      area.setAttribute('fill', `url(#${gradId})`);
      svg.append(area);
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', lineD);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'var(--primary, #2563eb)');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.append(path);
    }

    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '3');
    dot.setAttribute('fill', 'var(--primary, #2563eb)');
    dot.setAttribute('stroke', 'var(--card, #fff)');
    dot.setAttribute('stroke-width', '1.5');
    svg.append(dot);

    const showPoint = (idx) => {
      const pt = pts[Math.max(0, Math.min(pts.length - 1, idx))];
      if (!pt) return;
      dot.setAttribute('cx', pt.x.toFixed(1));
      dot.setAttribute('cy', pt.y.toFixed(1));
      const turnNum = Number.isInteger(pt.item.turn) && pt.item.turn > 0 ? pt.item.turn : (idx + 1);
      metaTurn.textContent = `#${turnNum}`;
      metaVal.textContent = `${pt.item.tokPerSec.toFixed(1)} tok/s`;
      const time = pt.item.at ? new Date(pt.item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
      metaTime.textContent = time;
      const routed = typeof pt.item.routedModel === 'string' && pt.item.routedModel.trim() ? pt.item.routedModel.trim() : '';
      const rawModel = routed || (typeof pt.item.model === 'string' ? pt.item.model.trim() : '');
      const cleanModel = rawModel.replace(/^models\//i, '');
      metaModel.textContent = cleanModel;
      metaModel.title = pt.item.requestedModel && pt.item.requestedModel !== cleanModel
        ? `${cleanModel} (${pt.item.requestedModel})`
        : cleanModel;
    };
    showPoint(pts.length - 1);

    svg.addEventListener('pointermove', (e) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || pts.length <= 1) return;
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - padX) / Math.max(1, rect.width - padX * 2)));
      showPoint(Math.round(ratio * (pts.length - 1)));
    });
    scrollWrap.addEventListener('pointerleave', () => showPoint(pts.length - 1));
    scrollWrap.addEventListener('wheel', (e) => {
      if (scrollWrap.scrollWidth <= scrollWrap.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        scrollWrap.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });

    scrollWrap.append(svg);
    wrap.append(scrollWrap);
    if (w > minW && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        scrollWrap.scrollLeft = scrollWrap.scrollWidth;
      });
    }
    return wrap;
  }

  function openSpeedDetails(button, stats) {
    closePopup();
    if (stopped) return;
    popupButton = button;
    popupMode = 'speed';
    button.setAttribute('aria-expanded', 'true');
    popup = element('div', {
      class: 'agpa-context-popup agpa-speed-popup',
      role: 'dialog',
      'aria-label': t('Session stats')
    });
    const header = element('div', { class: 'agpa-context-header' });
    header.append(element('strong', { class: 'agpa-context-title', text: t('Session stats') }));
    const closeBtn = element('button', {
      type: 'button', class: 'agpa-context-close', 'aria-label': t('Close'), text: '×'
    });
    closeBtn.addEventListener('click', closePopup);
    header.append(closeBtn);
    popup.append(header);

    const kv = (label, value) => {
      const row = element('div', { class: 'agpa-speed-kv' });
      row.append(
        element('span', { class: 'agpa-speed-k', text: label }),
        element('span', { class: 'agpa-speed-v', text: value })
      );
      return row;
    };

    const currentSpeed = liveTokPerSec > 0 ? liveTokPerSec : (stats.latestTokPerSec || 0);
    const totalTok = stats.totalTokens || ((stats.inputTokens || 0) + (stats.cacheReadTokens || 0) + (stats.outputTokens || 0)) || stats.tokens || 0;
    popup.append(
      kv(t('Turns / Steps'), `${stats.turns || 0} / ${stats.steps || 0}`),
      kv(t('Total tokens'), formatTokenCount(totalTok)),
      kv(t('Est. API cost'), formatCost(stats.estimatedCostUsd || 0)),
      kv(t('Average speed'), stats.avgTokPerSec ? `${stats.avgTokPerSec.toFixed(1)} tok/s` : '—'),
      kv(t('Peak speed'), stats.peakTokPerSec ? `${stats.peakTokPerSec.toFixed(1)} tok/s` : '—'),
      kv(t('Latest speed'), currentSpeed ? `${currentSpeed.toFixed(1)} tok/s` : '—')
    );

    const turnSeries = Array.isArray(stats.turnThroughputSeries) && stats.turnThroughputSeries.length > 0
      ? stats.turnThroughputSeries
      : (Array.isArray(stats.throughputSeries) ? stats.throughputSeries : []);
    if (turnSeries.length > 0) {
      popup.append(buildThroughputSparkline(turnSeries));
    }

    const cacheRow = kv(t('Cache hit rate'), stats.cacheHitRate ? `${stats.cacheHitRate.toFixed(1)}%` : '—');
    cacheRow.classList.add('agpa-speed-kv-top');
    popup.append(cacheRow);

    const more = element('div', { class: 'agpa-context-details' });
    let moreExpanded = false;
    const moreHeader = element('div', { class: 'agpa-context-row agpa-context-details-header' });
    const moreLabel = element('span', {
      class: 'agpa-context-row-label agpa-context-details-label',
      text: t('More stats')
    });
    const moreToggle = element('button', {
      type: 'button',
      class: 'agpa-context-compaction-toggle agpa-context-details-toggle',
      'aria-expanded': 'false',
      'aria-label': `${t('More stats')} · ${t('Expand')}`,
      'data-agpa-more-stats-toggle': ''
    });
    const moreToggleText = element('span', { text: t('Expand') });
    moreToggle.append(moreToggleText, createChevronIcon());
    moreHeader.append(moreLabel, moreToggle);
    const moreBody = element('div', { class: 'agpa-context-details-body', hidden: '' });
    const extra = element('div', { class: 'agpa-context-breakdown' });
    extra.append(
      kv(t('Model time'), formatDuration(stats.modelDurationMs || 0)),
      kv(t('Tool time'), formatDuration(stats.toolDurationMs || 0)),
      kv(t('Errors'), String(stats.errorCount || 0))
    );
    moreBody.append(extra);
    moreToggle.addEventListener('click', () => {
      moreExpanded = !moreExpanded;
      moreBody.hidden = !moreExpanded;
      const actionLabel = moreExpanded ? t('Collapse') : t('Expand');
      moreToggleText.textContent = actionLabel;
      moreToggle.setAttribute('aria-expanded', String(moreExpanded));
      moreToggle.setAttribute('aria-label', `${t('More stats')} · ${actionLabel}`);
      if (popup && more.isConnected) placePopup(button);
    });
    more.append(moreHeader, moreBody);
    popup.append(more);

    placePopup(button);
  }

  function schedulePreviewClose() {
    clearTimeout(hoverTimer);hoverTimer=null;
    if (popupMode !== 'preview') return;
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer=setTimeout(()=>{hoverCloseTimer=null;if(popupMode==='preview')closePopup();},180);
  }
  function findNativeContext() {
    return rules?.findNativeContextElement
      ? rules.findNativeContextElement(document)
      : document.querySelector('[data-testid=context-usage-indicator]');
  }

  function isNativeContextYielding() {
    return Boolean(findNativeContext() && !overrideNative);
  }

  function unhideNativeContext() {
    document.querySelectorAll('[data-agpa-native-context-hidden]').forEach(n => {
      n.removeAttribute('data-agpa-native-context-hidden');
    });
  }

  function conversationKey() {
    return rules.getConversationKey ? rules.getConversationKey(document) : 'default';
  }

  function schedulePreview(button) {
    clearTimeout(hoverCloseTimer);hoverCloseTimer=null;
    if (popupMode === 'details' || (popupMode === 'preview' && popupButton === button)) return;
    clearTimeout(hoverTimer);
    hoverTimer=setTimeout(()=>{
      hoverTimer=null;
      if(stopped || !button.isConnected || isNativeContextYielding()) return;
      const stats=activeStats || rules.extractConversationStats(document);
      if(!isPending(stats))openDetails(button,stats,true);
    },180);
  }
  function createPill() {
    const pill = element('button', {
      type: 'button',
      class: 'agpa-context-pill',
      'data-agpa-context-budget': '',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false'
    });
    pill.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (isNativeContextYielding()) return;
      if (popup && popupMode === 'details') closePopup();
      else openDetails(pill, activeStats || rules.extractConversationStats(document));
    });
    pill.addEventListener('pointerenter',()=>schedulePreview(pill));
    pill.addEventListener('pointerleave',schedulePreviewClose);
    pill.append(element('span', {class:'agpa-context-ring', 'aria-hidden':'true'}));
    return pill;
  }

  function createSpeedPill() {
    const pill = element('button', {
      type: 'button',
      class: 'agpa-speed-pill',
      'data-agpa-speed-pill': '',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      'aria-label': t('Session stats')
    });
    pill.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (popup && popupMode === 'speed') closePopup();
      else openSpeedDetails(pill, activeStats || rules.extractConversationStats(document));
    });
    pill.append(
      createSpeedIcon(),
      element('span', { class: 'agpa-speed-pill-val' })
    );
    return pill;
  }

  function updateSpeedPill(pill, stats) {
    const speed = liveTokPerSec > 0 ? liveTokPerSec : (stats.latestTokPerSec || stats.avgTokPerSec || 0);
    const ratio = Math.max(0, Math.min(1, speed / SPEED_MAX));
    const deg = -120 + ratio * 240;
    pill.style.setProperty('--agpa-speed-ratio', ratio.toFixed(3));
    pill.style.setProperty('--agpa-speed-deg', deg.toFixed(1) + 'deg');
    const valNode = pill.querySelector('.agpa-speed-pill-val');
    const text = speed > 0 ? `${speed.toFixed(1)} tok/s` : `${stats.steps || stats.turns || 0} ${t('steps')}`;
    if (valNode && valNode.textContent !== text) valNode.textContent = text;
    pill.toggleAttribute('data-live', liveTokPerSec > 0);
    const aria = speed > 0 ? `${t('Session stats')}: ${speed.toFixed(1)} tok/s` : t('Session stats');
    if (pill.getAttribute('aria-label') !== aria) pill.setAttribute('aria-label', aria);
  }

  function updatePill(pill, stats) {
    const pctNode = pill.querySelector('.agpa-context-pill-pct');
    if (isPending(stats)) {
      const label = t('Context window');
      pill.setAttribute('data-level', 'pending');
      pill.style.setProperty('--agpa-context-fill','0%');
      if (pctNode) pctNode.textContent = '';
      pill.removeAttribute('title');
      pill.setAttribute('aria-label', label);
      return;
    }
    if (pill.getAttribute('data-level') !== stats.budget.level) {
      pill.setAttribute('data-level', stats.budget.level);
    }
    pill.style.setProperty('--budget-color', stats.budget.color);

    pill.removeAttribute('title');
    const fill = Math.max(0, Math.min(100, stats.budget.percentage || 0));
    pill.style.setProperty('--agpa-context-fill', fill + '%');
    if (pctNode) {
      const txt = fill > 0 && fill < 10 ? fill.toFixed(1) + '%' : Math.round(fill) + '%';
      if (pctNode.textContent !== txt) pctNode.textContent = txt;
    }
    const ariaText = stats.compactionThreshold
      ? t('{used} of {threshold} tokens before compaction', {
        used: stats.formatted, threshold: rules.formatTokens(stats.compactionThreshold)
      })
      : t('Context budget: {tokens} tokens ({turns} turns)', {
        tokens: stats.formatted, turns: String(stats.turns)
      });
    if (pill.getAttribute('aria-label') !== ariaText) pill.setAttribute('aria-label', ariaText);
  }

  function apply() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (stopped) return;

    // Native controls own their values/popup when override is disabled.
    // When override is enabled (default), visually hide the duplicate native icon while
    // keeping React mounted so our enhanced indicator ingests its live telemetry.
    const nativeContext = findNativeContext();
    const yieldingToNative = Boolean(nativeContext && !overrideNative);
    if (nativeContext && overrideNative) {
      if (!nativeContext.hasAttribute('data-agpa-native-context-hidden')) {
        nativeContext.setAttribute('data-agpa-native-context-hidden', '');
      }
      document.querySelectorAll('[data-agpa-context-adjacent]').forEach(node => node.removeAttribute('data-agpa-context-adjacent'));
    } else {
      unhideNativeContext();
    }

    if (yieldingToNative) {
      cancelJump();
      cancelCompactRetry();
      if (popupMode !== 'speed') closePopup();
      syncCompactionMarkers({ compactions: [] });
      document.querySelectorAll('[data-agpa-context-budget]').forEach(node => node.remove());
      const footer = nativeContext.closest('[data-agpa-composer-footer], .agy-composer-footer');
      footer?.querySelector('[data-testid=model-selector-trigger]')?.setAttribute('data-agpa-context-adjacent','');
    }

    const convKey = conversationKey();
    const detectedModel = typeof rules.detectActiveModel === 'function' ? rules.detectActiveModel(document) : null;
    const modelEffortKey = detectedModel?.modelEffortKey || detectedModel?.name || '';
    const convChanged = convKey !== lastObservedConvKey;
    const modelChanged = Boolean(modelEffortKey && modelEffortKey !== lastObservedModelEffortKey);

    if (convChanged) {
      lastObservedConvKey = convKey;
      lastRequestedResponseCount = 0;
      lastCompactRetryKey = '';
      resetSpeedWindow();
      lastUserScrollAt = 0;
      lastVpScrollTop = null;
      liveTokPerSec = 0;
      liveUpdatedAt = 0;
      wasGenerating = false;
      lastVpMutationAt = 0;
      cancelJump();
      cancelCompactRetry();
      closePopup();
    }
    if (modelChanged) {
      lastObservedModelEffortKey = modelEffortKey;
    }
    if (convChanged || modelChanged) {
      runCalibration();
      pendingCalibrationChecks = 2;
    }

    const stats = rules.extractConversationStats(document);
    if (popup && popupMode !== 'speed' && activeStats?.modelName !== stats.modelName) closePopup();
    activeStats = stats;
    const vp = getViewportRoot(document);
    if (vp && speedWindowAt === 0 && !(lastUserScrollAt > 0 && Date.now() - lastUserScrollAt < SCROLL_SETTLE_MS)) {
      const target = getSpeedTarget(vp);
      const tailText = normalizeSpeedText(target?.textContent || '');
      const now = Date.now();
      speedTailNode = target;
      speedTailPrefix = tailText.slice(0, 64);
      speedWindowChars = tailText.length;
      speedWindowAt = now;
      speedConvKey = convKey;
      speedSamples = [{ at: now, chars: tailText.length }];
    }
    let precollectedBars = null;
    if (convKey && convKey !== 'default') {
      const stored = rules.loadConversationState ? rules.loadConversationState(convKey) : null;
      const navTurns = rules.countTurns ? rules.countTurns(document) : 0;
      precollectedBars = vp ? collectResponseBars(vp) : [];
      const responseBarCount = precollectedBars.length;
      const responseCompleted = responseBarCount > lastRequestedResponseCount;
      const mtimePending = Boolean(stored?.mtime && stored?.updatedAt && stored.mtime > stored.updatedAt);
      const missingCompactionHydration = Boolean(
        stored && (!stored.compactionHydrated || (Array.isArray(stored.compactions) && stored.compactions.some(c => c.responseTail === undefined)))
      );
      const missingRoutedModels = Boolean(
        stored && Array.isArray(stored.throughputSeries) && stored.throughputSeries.length > 0 && (
          stored.throughputSeries.some(p => p && p.routedModel === undefined) ||
          !Array.isArray(stored.turnThroughputSeries) ||
          !stored.turnThroughputSeries.length ||
          !Array.isArray(stored.turnDurations)
        )
      );
      const missingSpeedMetrics = Boolean(
        stored &&
        stored.steps === 0 &&
        !(stored.latestTokPerSec > 0) &&
        !(stored.avgTokPerSec > 0) &&
        (stored.maxTurns > 0 || stored.apiTokens > 0)
      );
      const needsReq = !stored || !stored.apiTokens || missingSpeedMetrics || missingCompactionHydration || missingRoutedModels || (navTurns > 0 && navTurns > (stored.maxTurns || 0)) || mtimePending || responseCompleted;
      if (needsReq && typeof globalThis.__agpaTranscriptRequest === 'function') {
        const now = Date.now();
        const throttleMs = responseCompleted ? 500 : 1500;
        const allowReq = lastReqConvKey !== convKey || (now - lastReqAt > throttleMs);
        if (allowReq) {
          if (responseCompleted) lastRequestedResponseCount = responseBarCount;
          lastReqConvKey = convKey;
          lastReqAt = now;
          globalThis.__agpaTranscriptRequest(JSON.stringify({ convKey }));
        }
      }
      const hasDomCompact = Boolean(vp && vp.querySelector?.('[data-testid*="compact"], [data-testid*="compaction"]'));
      if (hasDomCompact && !stats.compactions?.length && lastCompactRetryKey !== convKey && typeof globalThis.__agpaTranscriptRequest === 'function') {
        lastCompactRetryKey = convKey;
        cancelCompactRetry();
        compactRetryTimer = setTimeout(() => {
          compactRetryTimer = null;
          if (!stopped && conversationKey() === convKey) {
            globalThis.__agpaTranscriptRequest?.(JSON.stringify({ convKey }));
          }
        }, 1200);
      }
    }

    if (isPending(stats)) {
      cancelJump();
      cancelCompactRetry();
      closePopup();
      syncCompactionMarkers({ compactions: [] });
      if (hasTurnBadges) {
        document.querySelectorAll('[data-agpa-turn-badge],[data-agpa-turn-duration]').forEach(node => node.remove());
        hasTurnBadges = false;
      }
      document.querySelectorAll('[data-agpa-context-budget],[data-agpa-speed-pill]').forEach(node => node.remove());
      if (!yieldingToNative) {
        document.querySelectorAll('[data-agpa-context-adjacent]').forEach(node => node.removeAttribute('data-agpa-context-adjacent'));
      }
      return;
    }

    syncTurnBadges(stats, precollectedBars);
    if (!yieldingToNative) syncCompactionMarkers(stats, precollectedBars);
    const showSpeed = liveTokPerSec > 0 || (stats.latestTokPerSec || 0) > 0 || (stats.avgTokPerSec || 0) > 0 || (stats.steps || 0) > 0;

    if (yieldingToNative) {
      const parent = nativeContext.parentElement;
      if (parent) {
        let speedPill = parent.querySelector('[data-agpa-speed-pill]') || document.querySelector('[data-agpa-speed-pill]');
        if (showSpeed) {
          if (!speedPill) speedPill = createSpeedPill();
          if (speedPill.previousElementSibling !== nativeContext) nativeContext.after(speedPill);
          updateSpeedPill(speedPill, stats);
        } else {
          speedPill?.remove();
        }
      }
      return;
    }

    const triggers = document.querySelectorAll('[data-testid=model-selector-trigger]');
    const isAncestor = (parent, child) => {
      if (!parent || !child || parent === child) return false;
      if (typeof parent.contains === 'function') return parent.contains(child);
      let cur = child.parentElement;
      while (cur) {
        if (cur === parent) return true;
        cur = cur.parentElement;
      }
      return false;
    };
    const dedupInnermost = (nodes) =>
      nodes.filter((el, i) => nodes.every((other, j) => i === j || !isAncestor(el, other)));
    const pruneExtra = (selector, kept) => {
      for (const el of document.querySelectorAll(selector)) {
        if (!kept.has(el)) el.remove();
      }
    };

    if (!triggers.length) {
      const footerCandidates = Array.from(
        document.querySelectorAll(
          '[data-agpa-composer-footer], .agy-composer-footer, [class*="input-footer"], [class*="composer-actions"]'
        )
      ).filter((el) => {
        if (!el) return false;
        const tag = String(el.tagName || '').toUpperCase();
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SPAN' || tag === 'SVG' || tag === 'PATH') return false;
        const cls = typeof el.className === 'string' ? el.className : '';
        if (
          cls.includes('input-footer') &&
          !cls.includes('@container/input-footer') &&
          !/(?:^|\s)input-footer(?:\s|$)/.test(cls) &&
          !cls.includes('agy-composer-footer') &&
          !cls.includes('composer-actions') &&
          !el.hasAttribute?.('data-agpa-composer-footer')
        ) {
          return false;
        }
        return true;
      });
      const footers = dedupInnermost(footerCandidates);
      const hosts = footers.length
        ? footers.map((footer) => {
            const directDivs = Array.from(footer.children || footer.childNodes || []).filter((ch) => {
              if (!ch || String(ch.tagName || '').toUpperCase() !== 'DIV') return false;
              return (
                !ch.hasAttribute?.('data-agpa-context-budget') &&
                !ch.hasAttribute?.('data-agpa-speed-pill') &&
                !ch.hasAttribute?.('data-agpa-footer-break')
              );
            });
            return directDivs.length >= 2 ? directDivs[0] : footer;
          })
        : dedupInnermost(
            Array.from(
              document.querySelectorAll('[data-testid*="remote-control"], .surface-composer-card, .surface-composer')
            )
          );

      const keptPills = new Set();
      const keptSpeeds = new Set();
      for (const container of hosts) {
        let pill = container.querySelector('[data-agpa-context-budget]');
        if (!pill && hosts.length === 1) {
          const existing = document.querySelector('[data-agpa-context-budget]');
          if (existing && !keptPills.has(existing)) pill = existing;
        }
        if (!pill) pill = createPill();
        if (pill.parentElement !== container) container.append(pill);
        keptPills.add(pill);
        updatePill(pill, stats);

        let speedPill = container.querySelector('[data-agpa-speed-pill]');
        if (!speedPill && hosts.length === 1) {
          const existingSpeed = document.querySelector('[data-agpa-speed-pill]');
          if (existingSpeed && !keptSpeeds.has(existingSpeed)) speedPill = existingSpeed;
        }
        if (showSpeed) {
          if (!speedPill) speedPill = createSpeedPill();
          if (speedPill.previousElementSibling !== pill || speedPill.parentElement !== container) {
            pill.after(speedPill);
          }
          keptSpeeds.add(speedPill);
          updateSpeedPill(speedPill, stats);
        } else {
          speedPill?.remove();
        }
      }
      pruneExtra('[data-agpa-context-budget]', keptPills);
      pruneExtra('[data-agpa-speed-pill]', keptSpeeds);
      return;
    }

    const keptPills = new Set();
    const keptSpeeds = new Set();
    for (const trigger of triggers) {
      const parent = trigger.parentElement;
      let pill = parent?.querySelector('[data-agpa-context-budget]');
      if (!pill && triggers.length === 1) {
        const existing = document.querySelector('[data-agpa-context-budget]');
        if (existing && !keptPills.has(existing)) pill = existing;
      }

      if (!pill) pill = createPill();
      if (pill.nextElementSibling !== trigger && pill.parentElement !== parent) parent.insertBefore(pill,trigger);
      else if (pill.parentElement === parent && typeof pill.compareDocumentPosition === 'function' && (pill.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_PRECEDING)) parent.insertBefore(pill, trigger);

      keptPills.add(pill);
      updatePill(pill, stats);
      let speedPill = parent?.querySelector('[data-agpa-speed-pill]');
      if (!speedPill && triggers.length === 1) {
        const existingSpeed = document.querySelector('[data-agpa-speed-pill]');
        if (existingSpeed && !keptSpeeds.has(existingSpeed)) speedPill = existingSpeed;
      }
      if (showSpeed) {
        if (!speedPill) speedPill = createSpeedPill();
        if (speedPill.previousElementSibling !== pill || speedPill.parentElement !== parent) pill.after(speedPill);
        keptSpeeds.add(speedPill);
        updateSpeedPill(speedPill, stats);
      } else {
        speedPill?.remove();
      }
    }
    pruneExtra('[data-agpa-context-budget]', keptPills);
    pruneExtra('[data-agpa-speed-pill]', keptSpeeds);
  }

  function schedule(immediate = false) {
    if (stopped) return;
    if (immediate) {
      if (timer) clearTimeout(timer);
      timer = null;
      apply();
      return;
    }
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!stopped) apply();
    }, 200);
  }

  const style = element('style');
  style.id = 'agpa-context-budget-styles';
  style.textContent = `
    .agpa-context-pill, .agpa-speed-pill {
      height:28px;display:inline-flex;align-items:center;justify-content:center;
      flex-shrink:0;margin:0;border:0;border-radius:999px;
      background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer;
      font-family:inherit;font-size:11.5px;font-weight:500;line-height:1;font-variant-numeric:tabular-nums;
      transition:background .15s,color .15s;
    }
    .agpa-context-pill { order:12; width:28px; padding:0; }
    .agpa-speed-pill { order:14; padding:0 7px; gap:4px; }
    .agy-composer-footer:not([data-agpa-composer-footer]) .agpa-context-pill,
    [class*="@container/input-footer"]:not([data-agpa-composer-footer]) .agpa-context-pill { margin-inline-start:4px; }
    .agy-composer-footer:not([data-agpa-composer-footer]) .agpa-speed-pill,
    [class*="@container/input-footer"]:not([data-agpa-composer-footer]) .agpa-speed-pill { margin-inline-start:2px; }
    @container input-footer (max-width: 300px) {
      .agy-composer-footer:not([data-agpa-composer-footer]) .agpa-speed-pill,
      [class*="@container/input-footer"]:not([data-agpa-composer-footer]) .agpa-speed-pill { width:26px; padding:0; gap:0; }
      .agy-composer-footer:not([data-agpa-composer-footer]) .agpa-speed-pill-val,
      [class*="@container/input-footer"]:not([data-agpa-composer-footer]) .agpa-speed-pill-val { display:none; }
    }
    .agpa-speed-gauge { flex-shrink:0; overflow:visible; }
    .agpa-speed-arc-bg { opacity:.26; }
    .agpa-speed-arc-val { stroke-dasharray:24.3; stroke-dashoffset:calc(24.3 * (1 - var(--agpa-speed-ratio, 0))); transition:stroke-dashoffset .55s cubic-bezier(.22,1,.36,1); }
    .agpa-speed-needle { transform-box:view-box; transform-origin:8px 8.5px; transform:rotate(var(--agpa-speed-deg, -120deg)); transition:transform .55s cubic-bezier(.22,1,.36,1); }
    .agpa-context-ring {display:block;width:15px;height:15px;border-radius:50%;flex-shrink:0;
      background:conic-gradient(currentColor var(--agpa-context-fill,0%),color-mix(in srgb,currentColor 22%,transparent) 0);
      mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 0)}
    .agpa-context-pill:hover,.agpa-speed-pill:hover {background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c)}
    .agpa-context-pill:focus-visible,.agpa-speed-pill:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
    .agpa-context-pill[data-level="elevated"] {color:#c27803}
    .agpa-context-pill[data-level="saturated"] {color:#dc2626}
    :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-context-pill[data-level="elevated"] {color:#f59e0b}
    :is(:root.dark,:root[data-theme="dark"],body.theme-dark) .agpa-context-pill[data-level="saturated"] {color:#f87171}
    [data-testid=context-usage-indicator] {order:12;margin-inline-start:0}
    [data-agpa-native-context-hidden] {
      position:absolute !important;width:0 !important;height:0 !important;
      opacity:0 !important;overflow:hidden !important;pointer-events:none !important;
      margin:0 !important;padding:0 !important;border:0 !important;
    }
    .agpa-context-popup {
      position: fixed;
      z-index: 2147483640;
      width: min(296px, calc(100vw - 16px));
      max-height: calc(100vh - 16px);
      overflow: auto;
      box-sizing: border-box;
      padding: 12px 14px;
      border: 1px solid var(--border, rgba(10,10,12,.1));
      border-radius: 12px;
      background: var(--card, var(--background, #fff));
      color: var(--foreground, #0a0a0c);
      font-family: inherit;
      font-size: 12px;
      line-height: 1.45;
      box-shadow: 0 10px 28px rgba(0,0,0,.11);
      font-variant-numeric: tabular-nums;
    }
    .agpa-context-hover .agpa-context-meter {margin-bottom:0}
    .agpa-context-header {display:flex;align-items:center;gap:6px;margin-bottom:8px}
    .agpa-context-title {font-size:12px;font-weight:500;color:var(--muted-foreground,#71717a);margin-right:auto}
    .agpa-context-compacted-badge {font-size:10.5px;font-weight:500;padding:1px 7px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06));color:var(--muted-foreground,#71717a)}
    .agpa-context-hero {display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 0 8px}
    .agpa-context-headline {min-width:0;display:flex;flex-direction:column;gap:1px}
    .agpa-context-full {font-size:13.5px;font-weight:600;color:var(--foreground,#0a0a0c);margin:0}
    .agpa-context-hero-pct {font-size:13px;font-weight:600;color:var(--context-color,var(--primary,#2f75c3));flex-shrink:0}
    .agpa-context-close {border:0;background:transparent;color:var(--muted-foreground,#71717a);font-family:inherit;font-size:16px;line-height:1;cursor:pointer;padding:2px 4px;border-radius:6px}
    .agpa-context-close:hover {background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c)}
    .agpa-context-close:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
    .agpa-context-used {font-size:11.5px;font-weight:400;color:var(--muted-foreground,#71717a)}
    .agpa-context-meter {display:flex;height:4px;border-radius:999px;overflow:hidden;background:var(--secondary,rgba(10,10,12,.08));margin-bottom:10px}
    .agpa-context-meter-used {display:block;height:100%;background:var(--context-color,var(--primary,#2f75c3))}
    .agpa-context-meter-instructions {display:block;height:100%;background:#d97706}
    .agpa-context-popup[data-level="elevated"] .agpa-context-meter-used {background:#c27803}
    .agpa-context-popup[data-level="saturated"] .agpa-context-meter-used {background:#dc2626}
    .agpa-context-row {display:flex;align-items:center;gap:7px;min-height:22px;font-size:12px}
    .agpa-context-row-icon {width:6px;height:6px;border-radius:50%;flex-shrink:0;background:var(--muted-foreground,#a1a1aa);display:inline-flex;align-items:center;justify-content:center;font-size:0}
    .agpa-context-row-label {flex:1;min-width:0;color:var(--secondary-foreground,#3f3f46)}
    .agpa-context-row-value {text-align:right;white-space:nowrap;font-weight:500;color:var(--foreground,#0a0a0c)}
    .agpa-context-row-share {width:38px;text-align:right;white-space:nowrap;font-size:11px;color:var(--muted-foreground,#71717a)}
    .agpa-context-instructions .agpa-context-row-icon {background:#d97706}
    .agpa-context-conversation .agpa-context-row-icon {background:var(--context-color,var(--primary,#2f75c3))}
    .agpa-context-free .agpa-context-row-icon {background:transparent;box-shadow:inset 0 0 0 1.5px var(--muted-foreground,#a1a1aa)}
    .agpa-context-free .agpa-context-row-label,.agpa-context-free .agpa-context-row-value,.agpa-context-cap .agpa-context-row-label {color:var(--muted-foreground,#71717a);font-weight:400}
    .agpa-context-cap .agpa-context-row-icon {display:none}
    .agpa-context-cache-section {margin-top:8px;padding-top:8px;border-top:1px solid var(--border,rgba(10,10,12,.08))}
    .agpa-context-cache-bar {display:flex;height:4px;border-radius:999px;overflow:hidden;background:var(--secondary,rgba(10,10,12,.1));margin-bottom:6px}
    .agpa-context-cache-hit {display:block;height:100%;background:var(--primary,#2563eb)}
    .agpa-context-cache-row .agpa-context-row-icon {background:var(--primary,#2563eb)}
    .agpa-context-fresh-row .agpa-context-row-icon {background:var(--muted-foreground,#94a3b8)}
    .agpa-context-detail-row .agpa-context-row-icon {display:none}
    .agpa-context-detail-row .agpa-context-row-label {color:var(--muted-foreground,#71717a)}
    .agpa-speed-kv {display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:22px;font-size:12px}
    .agpa-speed-kv-top {margin-top:6px;padding-top:6px;border-top:1px solid var(--border,rgba(10,10,12,.08))}
    .agpa-speed-k {color:var(--muted-foreground,#71717a)}
    .agpa-speed-v {font-weight:500;color:var(--foreground,#0a0a0c)}
    .agpa-speed-chart-box {margin-top:8px;padding:8px 10px 6px;border-radius:10px;background:var(--muted,rgba(10,10,12,.03));border:1px solid var(--border,rgba(10,10,12,.06))}
    .agpa-speed-chart-meta {display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:5px;font-size:11px;line-height:1.35}
    .agpa-speed-chart-left {display:flex;flex-direction:column;gap:1px;flex-shrink:0}
    .agpa-speed-chart-right {display:flex;flex-direction:column;align-items:flex-end;gap:1px;min-width:0;flex:1}
    .agpa-speed-chart-turn {font-weight:600;color:var(--foreground,#0a0a0c);white-space:nowrap;font-variant-numeric:tabular-nums}
    .agpa-speed-chart-val {font-weight:600;color:var(--primary,#2563eb);white-space:nowrap;font-variant-numeric:tabular-nums}
    .agpa-speed-chart-model {max-width:100%;color:var(--muted-foreground,#71717a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}
    .agpa-speed-chart-time {color:var(--muted-foreground,#71717a);white-space:nowrap;font-variant-numeric:tabular-nums}
    .agpa-speed-scroll {overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;padding-bottom:2px;scrollbar-width:thin}
    .agpa-speed-scroll::-webkit-scrollbar {height:4px}
    .agpa-speed-scroll::-webkit-scrollbar-track {background:transparent}
    .agpa-speed-scroll::-webkit-scrollbar-thumb {background:color-mix(in srgb,var(--foreground,#0a0a0c) 18%,transparent);border-radius:999px}
    .agpa-speed-svg {display:block;min-width:100%;height:56px;cursor:crosshair}
    .agpa-context-desc {margin:8px 0 0;font-size:11px;line-height:1.45;color:var(--muted-foreground,#71717a)}
    .agpa-context-estimate {margin-top:10px;padding-top:10px;border-top:1px solid var(--border,rgba(10,10,12,.08))}
    .agpa-context-details {border-top:1px solid var(--border,rgba(10,10,12,.08));margin-top:8px;padding-top:8px}
    .agpa-context-details-header {align-items:center}
    .agpa-context-details-label {color:var(--muted-foreground,#71717a);font-size:12px;font-weight:500;cursor:default;user-select:none}
    .agpa-context-details-body[hidden] {display:none}
    .agpa-context-model-note {font-size:11px;color:var(--muted-foreground,#71717a);margin:6px 0 4px}
    .agpa-context-breakdown {margin-top:4px;padding:6px 10px;border-radius:10px;background:var(--muted,rgba(10,10,12,.03));border:1px solid var(--border,rgba(10,10,12,.06))}
    .agpa-context-breakdown .agpa-context-row {font-size:11.5px;min-height:22px}
    .agpa-context-compact-btn {
      width: 100%;
      height: 32px;
      margin-top: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 999px;
      background: var(--secondary, rgba(10,10,12,.06));
      color: var(--foreground, #0a0a0c);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background 150ms ease;
    }
    .agpa-context-compact-btn:hover {
      background: color-mix(in srgb, var(--foreground, #0a0a0c) 11%, transparent);
    }
    .agpa-context-compactions {display:flex;flex-direction:column;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid var(--border,rgba(10,10,12,.08))}
    .agpa-context-compactions-header {align-items:center}
    .agpa-context-compactions .agpa-context-row-icon {width:14px;height:14px;border-radius:0;background:transparent;color:var(--primary,#2f75c3);font-size:12px}
    .agpa-context-compactions-array {display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-start;width:100%;max-height:112px;overflow-y:auto;scrollbar-width:thin}
    .agpa-context-compactions-array[hidden] {display:none}
    .agpa-context-compaction-chip {
      border:0;
      background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);
      color:var(--primary,#2f75c3);border-radius:999px;padding:1px 8px;
      font-family:inherit;font-size:11px;font-weight:500;line-height:1.45;cursor:pointer;
      transition:background 120ms ease;
    }
    .agpa-context-compaction-chip:hover {
      background:color-mix(in srgb,var(--primary,#2f75c3) 20%,transparent);
    }
    .agpa-context-compaction-chip:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
    .agpa-context-compaction-toggle {
      margin-left:auto;border:0;background:transparent;padding:2px 0;
      display:inline-flex;align-items:center;gap:4px;
      color:var(--muted-foreground,#71717a);border-radius:6px;
      font-family:inherit;font-size:12px;font-weight:500;line-height:1.35;cursor:pointer;
      transition:color 120ms ease;
    }
    .agpa-context-compaction-toggle:hover {
      color:var(--foreground,#0a0a0c);
    }
    .agpa-context-compaction-chevron {
      width:14px;height:14px;flex-shrink:0;
      transition:transform 160ms ease;
    }
    .agpa-context-compaction-toggle[aria-expanded=true] .agpa-context-compaction-chevron {
      transform:rotate(180deg);
    }
    .agpa-context-compaction-toggle:focus-visible {outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
    .agpa-compaction-marker {
      display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;
      width:22px;height:22px;border-radius:6px;margin-inline:2px;
      color:var(--primary,#2f75c3);background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);
      border:1px solid color-mix(in srgb,var(--primary,#2f75c3) 24%,transparent);
      vertical-align:middle;cursor:default;
      transition:background 140ms ease,color 140ms ease,box-shadow 180ms ease;
    }
    .agpa-compaction-marker:hover {
      background:color-mix(in srgb,var(--primary,#2f75c3) 20%,transparent);
    }
    .agpa-compaction-flash {
      box-shadow:0 0 0 2px var(--primary,#2f75c3),0 0 10px color-mix(in srgb,var(--primary,#2f75c3) 40%,transparent);
    }
    .agpa-turn-badge, .agpa-turn-duration {
      display:inline-flex;align-items:center;padding:0 4px;
      font-family:inherit;font-size:13px;line-height:1.4;font-weight:400;
      font-variant-numeric:tabular-nums;
      color:var(--muted-foreground,#71717a);opacity:.8;
      user-select:none;white-space:nowrap;
    }
  `;
  document.head.append(style);

  const isOwnUiNode = n => n?.nodeType === 1 && (
    n.hasAttribute?.('data-agpa-context-ui') ||
    n.hasAttribute?.('data-agpa-context-budget') ||
    n.hasAttribute?.('data-agpa-thinking-translation') ||
    n.hasAttribute?.('data-agpa-thinking-translate-btn') ||
    Boolean(n.closest?.('[data-agpa-context-ui], [data-agpa-context-budget], .agpa-context-popup, [data-agpa-thinking-translation], [data-agpa-thinking-translate-btn]'))
  );

  let cachedVp = null;
  const observer = new MutationObserver(records => {
    const vpAlive = !!(cachedVp && cachedVp.isConnected);
    if (
      !vpAlive &&
      globalThis.__AGPAAffectsRegion?.(
        records,
        '[data-testid=autoscroll-viewport],[data-testid=conversation-view],[data-testid=composer],[contenteditable=true],[data-agpa-context-ui],[data-agpa-context-budget]',
      ) === false
    ) {
      return;
    }
    let relevant = false;
    const vp = vpAlive ? cachedVp : (cachedVp = getViewportRoot(document));
    for (const r of records) {
      const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!target) continue;
      if (target.closest?.('[data-agpa-context-ui], [data-agpa-context-budget], .agpa-context-popup, [data-agpa-thinking-translation], [data-agpa-thinking-translate-btn]')) continue;
      // Typing or live voice dictation inside the composer editor never changes sent conversation budget.
      if (target.closest?.('[contenteditable="true"], textarea, input')) continue;
      if (r.type === 'childList') {
        const added = Array.from(r.addedNodes || []);
        const removed = Array.from(r.removedNodes || []);
        if ((added.length > 0 || removed.length > 0) && added.every(isOwnUiNode) && removed.every(isOwnUiNode)) {
          continue;
        }
      }
      if (vp && typeof vp.contains === 'function' && vp.contains(target)) {
        lastVpMutationAt = Date.now();
        if (speedPollDelay > SPEED_TICK_ACTIVE_MS) {
          setSpeedPollCadence(true);
        }
      }
      relevant = true;
      break;
    }
    if (relevant) schedule();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-model-label', 'data-context-window', 'aria-label'],
  });

  const onViewportWheel = e => {
    const vp = getViewportRoot(document);
    if (!vp) return;
    const tNode = e?.target;
    if (tNode === vp || (tNode && typeof vp.contains === 'function' && vp.contains(tNode))) {
      lastUserScrollAt = Date.now();
      resetSpeedWindow();
    }
  };
  document.addEventListener('wheel', onViewportWheel, { capture: true, passive: true });

  const onViewportScroll = e => {
    const vp = getViewportRoot(document);
    if (!vp) return;
    const el = e?.target;
    if (el !== vp && el !== vp.parentElement && !(el && typeof vp.contains === 'function' && vp.contains(el))) {
      return;
    }
    const st = typeof el.scrollTop === 'number' ? el.scrollTop : 0;
    const sh = typeof el.scrollHeight === 'number' ? el.scrollHeight : 0;
    const ch = typeof el.clientHeight === 'number' ? el.clientHeight : 0;
    const distFromBottom = sh > ch + 20 ? Math.max(0, sh - st - ch) : 0;
    const scrolledUp = lastVpScrollTop !== null && st < lastVpScrollTop - 4;
    lastVpScrollTop = st;
    if (scrolledUp || distFromBottom > 120) {
      lastUserScrollAt = Date.now();
      resetSpeedWindow();
    }
  };
  document.addEventListener('scroll', onViewportScroll, { capture: true, passive: true });

  const onPointerDown = e => {
    if (popup && !popup.contains(e.target) && !e.target.closest('[data-agpa-context-budget],[data-agpa-speed-pill]')) {
      closePopup();
    }
  };
  document.addEventListener('pointerdown', onPointerDown, true);
  const onKeyDown = e => {
    if (e.key === 'Escape' && popup) {
      const button = popupButton;
      closePopup();
      button?.focus({ preventScroll: true });
      e.stopPropagation();
    }
  };
  document.addEventListener('keydown', onKeyDown);

  const onStorage = e => {
    if (e && e.key && (e.key.startsWith('agpa_context_budget_') || e.key === 'agpa_context_model_limits_v1')) schedule();
  };
  window.addEventListener?.('storage', onStorage);

  const unsubscribe = getI18n()?.subscribe ? getI18n().subscribe(() => schedule(true)) : () => {};

  globalThis.__AGContextBudget = {
    version: VERSION,
    status: () => ({ stats: activeStats, open: !!popup, mode: popupMode, overrideNative }),
    getLiveState: () => ({ generating: Boolean(wasGenerating || detectGenerating()), tokPerSec: liveTokPerSec, updatedAt: liveUpdatedAt, convKey: conversationKey() }),
    setOverrideNative(next) {
      overrideNative = next !== false;
      apply();
    },
    getActiveKey: () => conversationKey(),
    needsTranscript: (key, optionsOrMtime) => {
      const k = (typeof key === 'string' ? key : key?.convKey) || conversationKey();
      if (!k || k === 'default') return false;
      const store = typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined;
      const stored = rules.loadConversationState ? rules.loadConversationState(k, store) : null;
      if (!stored || !stored.maxChars || !stored.apiTokens) return true;
      const navTurns = rules.countTurns ? rules.countTurns(document) : 0;
      if (navTurns > 0 && navTurns > (stored.maxTurns || stored.blocks?.length || 0)) return true;
      const fileMtime = typeof optionsOrMtime === 'number' ? optionsOrMtime : (optionsOrMtime?.mtime || stored.mtime);
      if (fileMtime && stored.updatedAt && fileMtime > stored.updatedAt) return true;
      if (
        Array.isArray(stored.throughputSeries) &&
        stored.throughputSeries.length > 0 &&
        (stored.throughputSeries.some(p => p && p.routedModel === undefined) ||
          !Array.isArray(stored.turnThroughputSeries) ||
          !stored.turnThroughputSeries.length ||
          !Array.isArray(stored.turnDurations))
      ) return true;
      if (stored.mtime && stored.updatedAt && stored.mtime > stored.updatedAt) return true;
      return false;
    },
    hydrateFromTranscript: (convKey, data) => {
      if (rules.hydrateFromTranscript) {
        rules.hydrateFromTranscript(convKey, data);
        apply();
      }
    },
    calibrate: () => {
      const res = runCalibration();
      apply();
      return res;
    },
    refresh: () => apply(),
    destroy() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      pendingCalibrationChecks = 0;
      if (speedPollTimer && typeof clearInterval === 'function') {
        clearInterval(speedPollTimer);
        speedPollTimer = null;
      }
      cancelJump();
      cancelCompactRetry();
      closePopup();
      observer.disconnect();
      unsubscribe();
      document.removeEventListener('wheel', onViewportWheel, true);
      document.removeEventListener('scroll', onViewportScroll, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener?.('storage', onStorage);
      style.remove();
      unhideNativeContext();
      document.querySelectorAll('[data-agpa-context-adjacent]').forEach(node=>node.removeAttribute('data-agpa-context-adjacent'));
      document.querySelectorAll('[data-agpa-context-budget], [data-agpa-speed-pill], [data-agpa-turn-badge], [data-agpa-turn-duration], [data-agpa-context-ui], .agpa-turn-token-badge, .agpa-turn-tooltip').forEach(n => n.remove());
      delete globalThis.__AGContextBudget;
    }
  };

  tickInstantSpeed();
  runCalibration();
  schedule(true);
})();
