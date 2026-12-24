/* Top titlebar badge displaying active and completed subagents in Teamwork mode. */
(() => {
  'use strict';
  const VERSION = '1.0.16';
  if (globalThis.__AGTeamworkBadge?.version === VERSION) return;
  globalThis.__AGTeamworkBadge?.destroy();

  const rules = globalThis.__AGPA_TEAMWORK_BADGE__ || require('./teamwork-badge.cjs');
  const i18n = globalThis.__AGPAI18n;
  const t = (key, values) => (i18n ? i18n.t(key, values) : key);

  let stopped = false, timer = null, pollTimer = null, lastBadgeSignature = '', lastBgSignature = '';
  let badge = null, bgBadge = null, popover = null, bgPopover = null, currentSummary = null, currentBgSummary = null, currentPath = '';
  let subscribedProvider = null, providerSub = null;

  function syncAgentStateSubscription() {
    if (typeof rules.findAgentStateProvider !== 'function') return;
    const nextProvider = rules.findAgentStateProvider(document);
    if (nextProvider === subscribedProvider) return;
    try {
      providerSub?.dispose?.();
    } catch {}
    providerSub = null;
    subscribedProvider = nextProvider || null;
    if (subscribedProvider && typeof subscribedProvider.onDidChange === 'function') {
      try {
        providerSub = subscribedProvider.onDidChange(() => schedule());
      } catch {
        providerSub = null;
      }
    }
  }

  function createTaskIcon() {
    if (typeof document.createElementNS !== 'function') {
      return element('span', { class: 'agpa-team-icon', text: '⌘' });
    }
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('data-agpa-team-ui', '');
    svg.setAttribute('class', 'agpa-team-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', '1.75');
    rect.setAttribute('y', '2.5');
    rect.setAttribute('width', '12.5');
    rect.setAttribute('height', '11');
    rect.setAttribute('rx', '2.25');
    svg.append(rect);
    for (const d of ['M4.75 6.25 7 8.25 4.75 10.25', 'M8.5 10.25h2.75']) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  function createAgentsIcon() {
    if (typeof document.createElementNS !== 'function') {
      return element('span', { class: 'agpa-team-icon', text: '👥' });
    }
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('data-agpa-team-ui', '');
    svg.setAttribute('class', 'agpa-team-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const paths = [
      'M6 7.5a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z',
      'M1.75 13a4.25 4.25 0 0 1 8.5 0',
      'M11 7.25a1.85 1.85 0 1 0 0-3.7',
      'M11.5 9.4a3.4 3.4 0 0 1 2.75 3.6'
    ];
    for (const d of paths) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  function element(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    node.setAttribute('data-agpa-team-ui', '');
    for (const [key, value] of Object.entries(attributes)) {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value);
    }
    for (const child of children) if (child) node.append(child);
    return node;
  }

  function closePopover() {
    if (popover) {
      popover.remove();
      popover = null;
    }
  }

  function closeBgPopover() {
    if (bgPopover) {
      bgPopover.remove();
      bgPopover = null;
    }
  }

  function closeAllPopovers() {
    closePopover();
    closeBgPopover();
  }

  function isComposerTeamworkActive() {
    const trigger = document.querySelector('[data-testid=model-selector-trigger]');
    if (trigger?.hasAttribute('data-teamwork')) return true;
    const chip = document.querySelector('[data-uri="slashCommand:teamwork"],[data-uri="slashCommand:/teamwork"]');
    return !!chip;
  }

  function openPopover(anchor, summary) {
    closeAllPopovers();
    if (stopped) return;

    popover = element('div', {
      class: 'agpa-team-popover',
      role: 'dialog',
      'aria-label': t('Subagents in this conversation')
    });

    const header = element('div', { class: 'agpa-team-popover-header' });
    const title = element('strong', { text: t('Subagents in this conversation') });
    const closeBtn = element('button', {
      type: 'button',
      class: 'agpa-team-close',
      'aria-label': t('Close'),
      text: '×'
    });
    closeBtn.addEventListener('click', closePopover);
    header.append(title, closeBtn);
    popover.append(header);

    const visibleSubagents = Array.isArray(summary.activeSubagents)
      ? summary.activeSubagents
      : (summary.subagents || []).filter(s => Boolean(s?.isRunning));
    if (!visibleSubagents.length) {
      const emptyNote = element('p', {
        class: 'agpa-team-empty',
        text: t('No subagents launched yet')
      });
      popover.append(emptyNote);
    } else {
      const list = element('div', { class: 'agpa-team-list' });
      for (const sa of visibleSubagents) {
        const item = element('button', {
          type: 'button',
          class: 'agpa-team-item',
          title: t('Jump to message')
        });

        const statusDot = element('span', {
          class: sa.isRunning ? 'agpa-subagent-dot active' : 'agpa-subagent-dot done'
        });

        const info = element('div', { class: 'agpa-subagent-info' });
        const name = element('span', { class: 'agpa-subagent-name', text: sa.role });
        const metaText = sa.messagesCount > 0
          ? (sa.typeName ? `${sa.typeName} · ${sa.messagesCount} msg` : `${sa.messagesCount} msg`)
          : (sa.typeName || '');
        info.append(name);
        if (metaText) info.append(element('span', { class: 'agpa-subagent-meta', text: metaText }));

        item.append(statusDot, info);
        item.addEventListener('click', () => {
          if (typeof rules.openSubagentDetail === 'function') {
            rules.openSubagentDetail(document, sa);
          } else if (sa.element && sa.element.isConnected) {
            if (sa.element.getAttribute?.('data-testid') === 'subagent-node' && typeof sa.element.click === 'function') {
              sa.element.click();
            } else {
              sa.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
              sa.element.classList.add('agpa-subagent-highlight');
              setTimeout(() => sa.element.classList.remove('agpa-subagent-highlight'), 1800);
            }
          }
          closePopover();
        });

        list.append(item);
      }
      popover.append(list);
    }

    document.body.append(popover);
    const rect = anchor.getBoundingClientRect();
    popover.style.left = Math.max(8, Math.min(rect.right - 260, window.innerWidth - 270)) + 'px';
    popover.style.top = Math.max(8, rect.bottom + 8) + 'px';
  }

  function openBgPopover(anchor, summary) {
    closeAllPopovers();
    if (stopped) return;

    bgPopover = element('div', {
      class: 'agpa-team-popover',
      'data-agpa-bg-task-popover': '',
      role: 'dialog',
      'aria-label': t('Background tasks in this conversation')
    });

    const header = element('div', { class: 'agpa-team-popover-header' });
    const title = element('strong', { text: t('Background tasks in this conversation') });
    const closeBtn = element('button', {
      type: 'button',
      class: 'agpa-team-close',
      'aria-label': t('Close'),
      text: '×'
    });
    closeBtn.addEventListener('click', closeBgPopover);
    header.append(title, closeBtn);
    bgPopover.append(header);

    const visibleTasks = Array.isArray(summary?.activeTasks)
      ? summary.activeTasks
      : (summary?.tasks || []).filter(item => Boolean(item?.isRunning));
    if (!visibleTasks.length) {
      bgPopover.append(
        element('p', {
          class: 'agpa-team-empty',
          text: t('No background tasks running')
        })
      );
    } else {
      const list = element('div', { class: 'agpa-team-list' });
      for (const task of visibleTasks) {
        const item = element('button', {
          type: 'button',
          class: 'agpa-team-item',
          title: t('Jump to message')
        });

        const statusDot = element('span', {
          class: task.isRunning ? 'agpa-subagent-dot active' : 'agpa-subagent-dot done'
        });

        const info = element('div', { class: 'agpa-subagent-info' });
        info.append(element('span', { class: 'agpa-subagent-name', text: task.title }));
        const metaText = task.kind ? `${task.kind} · ${t('Running')}` : t('Running');
        info.append(element('span', { class: 'agpa-subagent-meta', text: metaText }));

        item.append(statusDot, info);
        item.addEventListener('click', () => {
          if (typeof rules.openBackgroundTaskDetail === 'function') {
            rules.openBackgroundTaskDetail(document, task);
          } else if (task.element && task.element.isConnected) {
            if (typeof task.element.click === 'function' && task.element.tagName === 'BUTTON') {
              task.element.click();
            } else if (typeof task.element.scrollIntoView === 'function') {
              task.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
              task.element.classList?.add('agpa-subagent-highlight');
              setTimeout(() => task.element.classList?.remove('agpa-subagent-highlight'), 1800);
            }
          }
          closeBgPopover();
        });
        list.append(item);
      }
      bgPopover.append(list);
    }

    document.body.append(bgPopover);
    const rect = anchor.getBoundingClientRect();
    bgPopover.style.left = Math.max(8, Math.min(rect.right - 260, window.innerWidth - 270)) + 'px';
    bgPopover.style.top = Math.max(8, rect.bottom + 8) + 'px';
  }

  function apply() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (stopped) return;

    const toolbar = document.querySelector('[data-testid="pane-titlebar-toolbar"]');
    if (!toolbar) return;

    syncAgentStateSubscription();

    const host = toolbar.querySelector(':scope > .flex.items-center.gap-1') || toolbar;
    const isTeamworkActive = isComposerTeamworkActive();
    const subagents = rules.scanSubagents(document);
    const summary = rules.summaryFor(subagents, isTeamworkActive);
    currentSummary = summary;

    const bgTasks = typeof rules.scanBackgroundTasks === 'function' ? rules.scanBackgroundTasks(document) : [];
    const bgSummary = typeof rules.backgroundTaskSummaryFor === 'function'
      ? rules.backgroundTaskSummaryFor(bgTasks)
      : { visible: false, active: 0, blockingActive: 0, daemonActive: 0, daemonOnly: false, total: 0, tasks: [], activeTasks: [], blockingTasks: [], daemonTasks: [] };
    currentBgSummary = bgSummary;
    currentPath = String(typeof location !== 'undefined' ? location.pathname || '' : '');

    // Expose daemon-only background state on :root so native-workarounds & context-budget
    // finish the current turn normally when only long-lived daemon services remain running.
    const daemonOnlyBg = summary.active === 0 && Boolean(bgSummary.daemonOnly);
    const rootEl = document.documentElement;
    if (rootEl) {
      const prevDaemonOnly = rootEl.getAttribute?.('data-agpa-bg-daemon-only') === 'true';
      if (daemonOnlyBg && !prevDaemonOnly) {
        rootEl.setAttribute?.('data-agpa-bg-daemon-only', 'true');
        try { globalThis.__AGContextBudget?.refresh?.(); } catch {}
      } else if (!daemonOnlyBg && prevDaemonOnly) {
        rootEl.removeAttribute?.('data-agpa-bg-daemon-only');
        try { globalThis.__AGContextBudget?.refresh?.(); } catch {}
      }
    }

    // Sync live polling while active subagents or background tasks are running (2x slower on battery save)
    if ((summary.active > 0 || bgSummary.active > 0) && !pollTimer && typeof setInterval === 'function') {
      let pollTick = 0;
      pollTimer = setInterval(() => {
        if (stopped) return;
        pollTick++;
        if (document.documentElement?.getAttribute?.('data-agpa-battery-power-save') === 'true' && pollTick % 2 === 1) return;
        apply();
      }, 2500);
    } else if (summary.active === 0 && bgSummary.active === 0 && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    // 1. Background tasks badge (theme-colored + persistent active glow)
    if (!bgSummary.visible) {
      lastBgSignature = '';
      if (bgBadge) {
        globalThis.__AGGoogleGlow?.setPersistentGlow?.(bgBadge, false);
        bgBadge.remove();
        bgBadge = null;
      }
      closeBgPopover();
    } else {
      const bgSig = `${bgSummary.visible}:${bgSummary.active}:${bgSummary.daemonOnly ? 'daemon' : 'blocking'}`;
      if (!bgBadge || !bgBadge.isConnected || bgBadge.parentElement !== host || lastBgSignature !== bgSig) {
        lastBgSignature = bgSig;
        if (!bgBadge || !bgBadge.isConnected) {
          bgBadge = element('button', {
            type: 'button',
            class: 'agpa-bg-task-badge',
            'data-agpa-bg-task-badge': '',
            'aria-haspopup': 'dialog'
          });
          bgBadge.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            if (bgPopover) closeBgPopover();
            else openBgPopover(bgBadge, currentBgSummary || rules.backgroundTaskSummaryFor(rules.scanBackgroundTasks(document)));
          });
          host.append(bgBadge);
        } else if (bgBadge.parentElement !== host) {
          host.append(bgBadge);
        }
        bgBadge.replaceChildren();
        bgBadge.append(createTaskIcon());
        bgBadge.setAttribute('data-active', bgSummary.daemonOnly ? 'daemon' : 'true');
        if (bgSummary.daemonOnly) bgBadge.setAttribute('data-daemon-only', 'true');
        else bgBadge.removeAttribute('data-daemon-only');
        const bgPulse = element('span', { class: 'agpa-team-pulse' });
        const bgLabelText =
          bgSummary.active === 1
            ? t('{count} background task', { count: String(bgSummary.active) })
            : t('{count} background tasks', { count: String(bgSummary.active) });
        bgBadge.append(bgPulse, element('span', { text: bgLabelText }));
        bgBadge.setAttribute('title', bgLabelText);
        globalThis.__AGGoogleGlow?.setPersistentGlow?.(bgBadge, !bgSummary.daemonOnly, 'accent');
        globalThis.__AGGoogleGlow?.syncNow?.();
      }
    }

    // 2. Subagents badge (theme-colored + hover glow)
    if (!summary.visible) {
      lastBadgeSignature = '';
      if (badge) {
        badge.remove();
        badge = null;
        globalThis.__AGGoogleGlow?.syncNow?.();
      }
      closePopover();
      return;
    }

    const signature = `${summary.visible}:${summary.active}`;
    if (badge && badge.isConnected && badge.parentElement === host && lastBadgeSignature === signature) {
      return;
    }
    lastBadgeSignature = signature;

    if (!badge || !badge.isConnected) {
      badge = element('button', {
        type: 'button',
        class: 'agpa-teamwork-badge',
        'data-agpa-teamwork-badge': '',
        'aria-haspopup': 'dialog'
      });
      badge.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (popover) closePopover();
        else openPopover(badge, currentSummary || rules.summaryFor(rules.scanSubagents(document), isComposerTeamworkActive()));
      });
      host.append(badge);
    }

    badge.replaceChildren();

    // Crisp monochrome icon inheriting light/dark badge contrast
    badge.append(createAgentsIcon());

    badge.setAttribute('data-active', 'true');
    const pulse = element('span', { class: 'agpa-team-pulse' });
    const countLabel =
      summary.active === 1
        ? t('{count} subagent', { count: String(summary.active) })
        : t('{count} subagents', { count: String(summary.active) });
    const label = element('span', { text: countLabel });
    badge.append(pulse, label);
    badge.setAttribute('title', countLabel);
    globalThis.__AGGoogleGlow?.syncNow?.();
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
  style.id = 'agpa-teamwork-badge-styles';
  style.textContent = `
    .agpa-teamwork-badge,
    .agpa-bg-task-badge {
      --agpa-badge-accent: var(--primary, #2f75c3);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 10px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.085));
      border-radius: 9999px;
      background: transparent;
      color: var(--muted-foreground, #334155);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 200ms ease, border-color 200ms ease, color 200ms ease, transform 150ms ease;
      flex-shrink: 0;
    }
    :is(.agpa-teamwork-badge, .agpa-bg-task-badge):active {
      transform: scale(0.97);
    }
    :is(.agpa-teamwork-badge, .agpa-bg-task-badge):hover {
      background: color-mix(in srgb, var(--agpa-badge-accent) 9%, transparent);
      border-color: color-mix(in srgb, var(--agpa-badge-accent) 32%, transparent);
      color: var(--agpa-badge-accent);
    }
    :is(.agpa-teamwork-badge, .agpa-bg-task-badge)[data-active="true"] {
      border-color: color-mix(in srgb, var(--agpa-badge-accent) 26%, transparent);
      background: color-mix(in srgb, var(--agpa-badge-accent) 6%, transparent);
      color: var(--agpa-badge-accent);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) :is(.agpa-teamwork-badge, .agpa-bg-task-badge) {
      --agpa-badge-accent: var(--primary, #2f71e3);
      border-color: var(--border, rgba(255, 255, 255, 0.095));
      background: transparent;
      color: var(--muted-foreground, #cbd5e1);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) :is(.agpa-teamwork-badge, .agpa-bg-task-badge):hover {
      background: color-mix(in srgb, var(--agpa-badge-accent) 16%, transparent);
      border-color: color-mix(in srgb, var(--agpa-badge-accent) 38%, transparent);
      color: color-mix(in srgb, var(--agpa-badge-accent) 90%, #ffffff);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) :is(.agpa-teamwork-badge, .agpa-bg-task-badge)[data-active="true"] {
      border-color: color-mix(in srgb, var(--agpa-badge-accent) 32%, transparent);
      background: color-mix(in srgb, var(--agpa-badge-accent) 12%, transparent);
      color: color-mix(in srgb, var(--agpa-badge-accent) 88%, #ffffff);
    }
    .agpa-team-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-size: 13px;
      line-height: 1;
    }
    .agpa-team-pulse {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--primary, #2f75c3);
      box-shadow: 0 0 6px color-mix(in srgb, var(--primary, #2f75c3) 50%, transparent);
      flex-shrink: 0;
      animation: agpa-team-glow 1.8s infinite ease-in-out;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-pulse {
      background: var(--primary, #2f71e3);
      box-shadow: 0 0 7px color-mix(in srgb, var(--primary, #2f71e3) 60%, transparent);
    }
    :root[data-agpa-glow-static="true"] .agpa-team-pulse {
      animation: none !important;
    }
    @media (prefers-reduced-motion: reduce) {
      .agpa-team-pulse {
        animation: none !important;
      }
    }
    @keyframes agpa-team-glow {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.42; transform: scale(0.82); }
    }
    .agpa-team-popover {
      position: fixed;
      z-index: 2147483640;
      width: 268px;
      box-sizing: border-box;
      padding: 12px;
      border: 1px solid var(--border, rgba(10, 10, 12, 0.12));
      border-radius: 12px;
      background: var(--card, var(--background, #fff));
      color: var(--foreground, #0a0a0c);
      font-family: inherit;
      font-size: 12px;
      line-height: 1.4;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-popover {
      border-color: color-mix(in srgb, var(--primary, #60a5fa) 28%, var(--border, rgba(255, 255, 255, 0.12)));
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
    }
    .agpa-team-popover-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .agpa-team-popover-header strong {
      font-size: 12px;
      font-weight: 600;
      color: var(--primary, #2563eb);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-popover-header strong {
      color: color-mix(in srgb, var(--primary, #60a5fa) 90%, #ffffff);
    }
    .agpa-team-close {
      border: 0;
      background: transparent;
      color: var(--muted-foreground, #71717a);
      font-family: inherit;
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 5px;
      border-radius: 6px;
    }
    .agpa-team-close:hover {
      background: var(--secondary, rgba(10, 10, 12, 0.06));
      color: var(--foreground, #0a0a0c);
    }
    .agpa-team-empty {
      margin: 8px 0;
      font-size: 11px;
      color: var(--muted-foreground, #71717a);
    }
    .agpa-team-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 240px;
      overflow-y: auto;
    }
    .agpa-team-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 6px 8px;
      border: 1px solid transparent;
      border-radius: 8px;
      background: var(--secondary, rgba(10, 10, 12, 0.04));
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease;
    }
    .agpa-team-item:hover {
      background: color-mix(in srgb, var(--primary, #2563eb) 10%, transparent);
      border-color: color-mix(in srgb, var(--primary, #2563eb) 26%, transparent);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-item:hover {
      background: color-mix(in srgb, var(--primary, #60a5fa) 18%, transparent);
      border-color: color-mix(in srgb, var(--primary, #60a5fa) 36%, transparent);
    }
    .agpa-subagent-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .agpa-subagent-dot.active {
      background: var(--primary, #2563eb);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-subagent-dot.active {
      background: var(--primary, #60a5fa);
      box-shadow: 0 0 6px color-mix(in srgb, var(--primary, #60a5fa) 60%, transparent);
    }
    .agpa-subagent-dot.done {
      background: #16a34a;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-subagent-dot.done {
      background: #4ade80;
    }
    .agpa-subagent-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .agpa-subagent-name {
      font-weight: 500;
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .agpa-subagent-meta {
      font-size: 10.5px;
      color: var(--muted-foreground, #71717a);
    }
    .agpa-subagent-highlight {
      outline: 2px solid var(--primary, #2563eb) !important;
      outline-offset: 2px !important;
      transition: outline 400ms ease;
    }
  `;
  document.head.append(style);

  const watched = 'button,[role=button],[data-testid*=subagent],[data-testid*=task],[data-testid*=step],' +
    '[data-testid=pane-titlebar-toolbar],[data-testid=model-selector-trigger],[data-testid=idle-status-text],' +
    '[data-testid=autoscroll-viewport],[data-testid=conversation-view],[data-testid=cascade-system-message-toolbar],' +
    '[data-uri="slashCommand:teamwork"],[data-uri="slashCommand:/teamwork"],' +
    '[data-testid=status-loading-spinner],[data-testid=status-task-running],[class*=animate-spin],[data-status=running]';
  const observer = new MutationObserver(records => {
    let relevant = false;
    for (const r of records) {
      const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!target) continue;
      if (target.closest('[data-agpa-team-ui], [data-agpa-teamwork-badge], [data-agpa-bg-task-badge], .agpa-team-popover')) continue;
      relevant = true;
      break;
    }
    if (relevant && globalThis.__AGPAAffectsRegion?.(records, watched) !== false) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  const onPointerDown = e => {
    if (popover && !popover.contains(e.target) && !e.target.closest('[data-agpa-teamwork-badge]')) {
      closePopover();
    }
    if (bgPopover && !bgPopover.contains(e.target) && !e.target.closest('[data-agpa-bg-task-badge]')) {
      closeBgPopover();
    }
  };
  document.addEventListener('pointerdown', onPointerDown, true);

  const unsubscribe = i18n?.subscribe ? i18n.subscribe(() => schedule(true)) : () => {};

  globalThis.__AGTeamworkBadge = {
    version: VERSION,
    status: () => ({ summary: currentSummary, bgSummary: currentBgSummary, open: Boolean(popover || bgPopover), path: currentPath }),
    refresh: () => apply(),
    destroy() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      lastBadgeSignature = '';
      lastBgSignature = '';
      try {
        providerSub?.dispose?.();
      } catch {}
      providerSub = null;
      subscribedProvider = null;
      closeAllPopovers();
      observer.disconnect();
      unsubscribe();
      document.removeEventListener('pointerdown', onPointerDown, true);
      style.remove();
      if (bgBadge) {
        globalThis.__AGGoogleGlow?.setPersistentGlow?.(bgBadge, false);
        bgBadge.remove();
      }
      bgBadge = null;
      if (badge) badge.remove();
      badge = null;
      document.documentElement?.removeAttribute?.('data-agpa-bg-daemon-only');
      document.querySelectorAll('[data-agpa-teamwork-badge], [data-agpa-bg-task-badge], [data-agpa-team-ui]').forEach(n => n.remove());
      delete globalThis.__AGTeamworkBadge;
    }
  };

  schedule(true);
})();
