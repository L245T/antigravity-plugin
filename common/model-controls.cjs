'use strict';

// Only a distinct native effort span proves that a model has adjustable effort.
// Parenthetical model names such as "Thinking" or "Medium" are not capabilities.
function selectionFor(trigger, observedLevels = []) {
  const label = trigger?.querySelector(':scope > span:not([data-agpa-model-ui]):not([data-icon])');
  const suffix = label?.querySelector(':scope > span:not([data-agpa-effort-ui])');
  const base = label && [...label.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  if (!base) return null;
  if (base === 'Orchestrator') {
    const masterSummary = suffix?.textContent.trim() || '';
    // The native composer combines these values in one span. Learn new labels
    // from its menus, with the shipped labels covering the first paint.
    const levels = [
      ...observedLevels,
      'Extra High',
      'Medium',
      'Minimal',
      'Extra',
      'High',
      'Low',
      '超高',
      '极高',
      '極高',
      '最高',
      '高',
      '中',
      '低',
      '极简',
      '極簡',
    ];
    const effortLabel = levels.filter(level => masterSummary.endsWith(' ' + level))
      .sort((a, b) => b.length - a.length)[0] || '';
    const master = effortLabel ? masterSummary.slice(0, -effortLabel.length).trimEnd() : '';
    return {base, effortLabel, suffix, master, masterSummary};
  }
  return {base, effortLabel: suffix?.textContent.trim().split(/\s+·\s+/)[0] || '', suffix};
}

function optionsFor(menu, testId = 'model-selector-effort-option') {
  const options = [], seen = new Set();
  for (const label of menu.querySelectorAll('[data-testid=' + testId + ']')) {
    const row = label.closest('[role=menuitemradio],[role=menuitem]');
    const value = label.dataset.effort;
    // Context-window submenus retain the native UI; selecting them here could
    // silently reset a context-window choice. Never invent a mapping by name.
    if (!row || row.closest('[role=menu]') !== menu || row.hasAttribute('aria-haspopup') ||
        !/^[a-z][a-z0-9_-]{0,31}$/.test(value || '') || seen.has(value)) return [];
    seen.add(value);
    if (row.getAttribute('aria-disabled') === 'true' || row.hasAttribute('data-disabled')) continue;
    options.push({value, label: label.textContent.trim(), row, selected: row.getAttribute('aria-checked') === 'true'});
  }
  return options.length > 1 ? options : [];
}

function layoutFor(model, permission) {
  let footer = model?.parentElement;
  while (footer && !footer.classList?.contains('@container/input-footer')) footer = footer.parentElement;
  if (!footer && typeof getComputedStyle === 'function' && typeof model?.querySelector === 'function') {
    let candidate = null;
    for (let node = model.parentElement, depth = 0; node && depth < 5; node = node.parentElement, depth++) {
      if (node === document.body || node === document.documentElement) break;
      if (node.querySelector('[contenteditable=true],textarea')) break;
      const cs = getComputedStyle(node);
      if ((cs.display === 'flex' || cs.display === 'inline-flex') && !cs.flexDirection.startsWith('column') && (node.children?.length || 0) >= 2) {
        candidate = node;
      }
    }
    footer = candidate;
  }
  if (!footer) return null;
  const context = footer.querySelector?.('[data-testid=context-usage-indicator]') || null;
  const isTailExcluded = (n) =>
    (context && typeof n.contains === 'function' && n.contains(context)) ||
    n.hasAttribute?.('data-agpa-effort-ui') ||
    n.hasAttribute?.('data-agpa-context-ui') ||
    n.hasAttribute?.('data-agpa-context-budget') ||
    n.hasAttribute?.('data-agpa-speed-pill') ||
    n.hasAttribute?.('data-agpa-footer-break') ||
    n.hasAttribute?.('data-agpa-swarm-trigger') ||
    n.classList?.contains('agpa-context-pill') ||
    n.classList?.contains('agpa-speed-pill') ||
    n.classList?.contains('agpa-multi-agent') ||
    n.classList?.contains('agpa-swarm-error');
  const collectFollowing = (anchor, stopAt, flatten) => {
    const out = [];
    const seen = new Set();
    const collectTailNode = (n) => {
      if (!n || seen.has(n) || n === context) return;
      if (flatten.has(n) || (context && typeof n.contains === 'function' && n.contains(context))) {
        flatten.add(n);
        for (const ch of [...(n.children || [])]) {
          collectTailNode(ch);
        }
        return;
      }
      if (isTailExcluded(n)) return;
      seen.add(n);
      out.push(n);
    };
    for (let cur = anchor; cur && cur !== stopAt; cur = cur.parentElement) {
      const parent = cur.parentElement;
      if (!parent) break;
      if (parent !== stopAt) flatten.add(parent);
      const siblings = [...(parent.children || [])];
      const idx = siblings.indexOf(cur);
      if (idx < 0) continue;
      for (const n of siblings.slice(idx + 1)) {
        collectTailNode(n);
      }
    }
    return out;
  };
  if (permission) {
    if (!footer.contains(permission)) return null;
    const flatten = new Set();
    for (const button of [model, permission, context].filter(Boolean))
      for (let parent = button.parentElement; parent && parent !== footer; parent = parent.parentElement) flatten.add(parent);
    const tail = collectFollowing(permission, footer, flatten).filter(n => n !== model && n !== permission);
    return {footer, flatten: [...flatten], tail, context};
  }
  const flatten = new Set();
  if (context) {
    for (let parent = context.parentElement; parent && parent !== footer; parent = parent.parentElement) flatten.add(parent);
  }
  const tail = collectFollowing(model, footer, flatten);
  return {footer, flatten: [...flatten], tail, context};
}

module.exports = {selectionFor, optionsFor, layoutFor};
