/* Top titlebar badge displaying active and completed subagents in Teamwork mode. */
(() => {
  'use strict';
  const VERSION = '1.0.3';
  if (globalThis.__AGTeamworkBadge?.version === VERSION) return;
  globalThis.__AGTeamworkBadge?.destroy();

  const rules = globalThis.__AGPA_TEAMWORK_BADGE__ || require('./teamwork-badge.cjs');
  const i18n = globalThis.__AGPAI18n;
  const t = (key, values) => (i18n ? i18n.t(key, values) : key);

  let stopped = false, timer = null, pollTimer = null, lastBadgeSignature = '';
  let badge = null, popover = null, currentSummary = null;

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

  function isComposerTeamworkActive() {
    const trigger = document.querySelector('[data-testid=model-selector-trigger]');
    if (trigger?.hasAttribute('data-teamwork')) return true;
    const chip = document.querySelector('[data-uri="slashCommand:teamwork"],[data-uri="slashCommand:/teamwork"]');
    return !!chip;
  }

  function openPopover(anchor, summary) {
    closePopover();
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

    if (!summary.subagents.length) {
      const emptyNote = element('p', {
        class: 'agpa-team-empty',
        text: t('No subagents launched yet')
      });
      popover.append(emptyNote);
    } else {
      const list = element('div', { class: 'agpa-team-list' });
      for (const sa of summary.subagents) {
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
          if (sa.element && sa.element.isConnected) {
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

  function apply() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (stopped) return;

    const toolbar = document.querySelector('[data-testid="pane-titlebar-toolbar"]');
    if (!toolbar) return;

    const host = toolbar.querySelector(':scope > .flex.items-center.gap-1') || toolbar;
    const isTeamworkActive = isComposerTeamworkActive();
    const subagents = rules.scanSubagents(document);
    const summary = rules.summaryFor(subagents, isTeamworkActive);
    currentSummary = summary;

    // Sync live polling only while active subagents are running so Redux status changes update even if Overview is closed
    if (summary.active > 0 && !pollTimer && typeof setInterval === 'function') {
      pollTimer = setInterval(() => {
        if (!stopped) apply();
      }, 2500);
    } else if (summary.active === 0 && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    if (!summary.visible) {
      lastBadgeSignature = '';
      if (badge) {
        badge.remove();
        badge = null;
      }
      closePopover();
      return;
    }

    const signature = `${summary.visible}:${summary.active}:${summary.total}:${isTeamworkActive}`;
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

    if (summary.active > 0) {
      badge.setAttribute('data-active', 'true');
      const pulse = element('span', { class: 'agpa-team-pulse' });
      const label = element('span', {
        text: t('{active} active · {count} subagents', {
          active: String(summary.active),
          count: String(summary.total)
        })
      });
      badge.append(pulse, label);
      badge.setAttribute(
        'title',
        t('{active} active · {count} subagents', {
          active: String(summary.active),
          count: String(summary.total)
        })
      );
    } else if (summary.total > 0) {
      badge.removeAttribute('data-active');
      const countLabel =
        summary.total === 1
          ? t('{count} subagent', { count: String(summary.total) })
          : t('{count} subagents', { count: String(summary.total) });
      const label = element('span', { text: countLabel });
      badge.append(label);
      badge.setAttribute('title', t('All subagents completed'));
    } else {
      badge.removeAttribute('data-active');
      const label = element('span', { text: t('Teamwork active') });
      badge.append(label);
      badge.setAttribute('title', t('Teamwork active'));
    }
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
    .agpa-teamwork-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      padding: 0 10px;
      border: 1px solid rgba(124, 58, 237, 0.28);
      border-radius: 999px;
      background: rgba(124, 58, 237, 0.09);
      color: #6d28d9;
      font: 500 12px/1 system-ui, -apple-system, sans-serif;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      white-space: nowrap;
      transition: background 150ms ease, border-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
      flex-shrink: 0;
    }
    .agpa-teamwork-badge:hover {
      background: rgba(124, 58, 237, 0.16);
      border-color: rgba(124, 58, 237, 0.45);
      color: #5b21b6;
    }
    .agpa-teamwork-badge[data-active="true"] {
      border-color: rgba(124, 58, 237, 0.48);
      background: rgba(124, 58, 237, 0.13);
      color: #5b21b6;
      box-shadow: 0 0 0 1px rgba(124, 58, 237, 0.08);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-teamwork-badge {
      border-color: rgba(192, 132, 252, 0.34);
      background: rgba(168, 85, 247, 0.16);
      color: #d8b4fe;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-teamwork-badge:hover {
      background: rgba(168, 85, 247, 0.25);
      border-color: rgba(192, 132, 252, 0.58);
      color: #f3e8ff;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-teamwork-badge[data-active="true"] {
      border-color: rgba(192, 132, 252, 0.62);
      background: rgba(168, 85, 247, 0.22);
      color: #e9d5ff;
      box-shadow: 0 0 10px rgba(168, 85, 247, 0.28);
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
      background: #7c3aed;
      flex-shrink: 0;
      animation: agpa-team-glow 1.6s infinite ease-in-out;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-pulse {
      background: #c084fc;
      box-shadow: 0 0 6px rgba(192, 132, 252, 0.7);
    }
    @keyframes agpa-team-glow {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.38; transform: scale(0.82); }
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
      font: 12px/1.4 system-ui, -apple-system, sans-serif;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-popover {
      border-color: rgba(192, 132, 252, 0.3);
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
      color: #6d28d9;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-popover-header strong {
      color: #d8b4fe;
    }
    .agpa-team-close {
      border: 0;
      background: transparent;
      color: var(--muted-foreground, #71717a);
      font: 16px/1 system-ui;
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
      background: rgba(124, 58, 237, 0.1);
      border-color: rgba(124, 58, 237, 0.25);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-team-item:hover {
      background: rgba(168, 85, 247, 0.18);
      border-color: rgba(192, 132, 252, 0.35);
    }
    .agpa-subagent-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .agpa-subagent-dot.active {
      background: #7c3aed;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-subagent-dot.active {
      background: #c084fc;
      box-shadow: 0 0 6px rgba(192, 132, 252, 0.6);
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
      outline: 2px solid #7c3aed !important;
      outline-offset: 2px !important;
      transition: outline 400ms ease;
    }
  `;
  document.head.append(style);

  const observer = new MutationObserver(records => {
    let relevant = false;
    for (const r of records) {
      const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!target) continue;
      if (target.closest('[data-agpa-team-ui], [data-agpa-teamwork-badge], .agpa-team-popover')) continue;
      relevant = true;
      break;
    }
    if (relevant) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  const onPointerDown = e => {
    if (popover && !popover.contains(e.target) && !e.target.closest('[data-agpa-teamwork-badge]')) {
      closePopover();
    }
  };
  document.addEventListener('pointerdown', onPointerDown, true);

  const unsubscribe = i18n?.subscribe ? i18n.subscribe(() => schedule(true)) : () => {};

  globalThis.__AGTeamworkBadge = {
    version: VERSION,
    status: () => ({ summary: currentSummary, open: !!popover }),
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
      closePopover();
      observer.disconnect();
      unsubscribe();
      document.removeEventListener('pointerdown', onPointerDown, true);
      style.remove();
      if (badge) badge.remove();
      badge = null;
      document.querySelectorAll('[data-agpa-teamwork-badge], [data-agpa-team-ui]').forEach(n => n.remove());
      delete globalThis.__AGTeamworkBadge;
    }
  };

  schedule(true);
})();
