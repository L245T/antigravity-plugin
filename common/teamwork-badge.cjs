'use strict';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function findReduxStore(root) {
  if (!root || typeof Object.keys !== 'function') return null;
  const seeds = [];
  const rootEl = root.getElementById?.('root') || root.querySelector?.('#root');
  if (rootEl) seeds.push(rootEl);
  if (root.body) seeds.push(root.body);
  const toolbar = root.querySelector?.('[data-testid="pane-titlebar-toolbar"]');
  if (toolbar) seeds.push(toolbar);

  for (const el of seeds) {
    let fKey = null;
    try {
      fKey = Object.keys(el).find(k => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'));
    } catch {}
    if (!fKey) continue;
    const queue = [el[fKey]];
    const seen = new Set();
    let visited = 0;
    while (queue.length && visited < 260) {
      const f = queue.shift();
      if (!f || typeof f !== 'object' || seen.has(f)) continue;
      seen.add(f);
      visited++;
      const val = f.memoizedProps?.value;
      if (val && typeof val.store?.getState === 'function') return val.store;
      if (f.memoizedProps?.store && typeof f.memoizedProps.store.getState === 'function') {
        return f.memoizedProps.store;
      }
      if (f.child) queue.push(f.child);
      if (f.sibling) queue.push(f.sibling);
      if (f.return) queue.push(f.return);
    }
  }
  return null;
}

function resolveActiveCascadeId(root, summaries) {
  // 1. Check URL path/hash/search for conversation UUID
  try {
    const loc = root?.defaultView?.location || (typeof location !== 'undefined' ? location : null);
    const urlStr = `${loc?.pathname || ''} ${loc?.hash || ''} ${loc?.search || ''}`;
    const m = urlStr.match(UUID_RE);
    if (m) return m[0];
  } catch {}

  // 2. If Overview panel renders a subagent-node, its parentConversationId in Redux is exact
  if (summaries && typeof summaries === 'object') {
    const node = root?.querySelector?.('[data-testid="subagent-node"][data-cascade-id]');
    const childId = node?.getAttribute?.('data-cascade-id');
    if (childId && summaries[childId]?.trajectoryMetadata?.parentConversationId) {
      return summaries[childId].trajectoryMetadata.parentConversationId;
    }
  }

  // 3. Walk React fiber on main conversation anchors for cascadeId / conversationId prop
  const anchors = [
    root?.querySelector?.('[data-testid="autoscroll-viewport"]'),
    root?.querySelector?.('[data-testid="pane-titlebar-toolbar"]'),
    root?.querySelector?.('[data-testid="conversation-view"]')
  ].filter(Boolean);
  for (const el of anchors) {
    let fKey = null;
    try {
      fKey = Object.keys(el).find(k => k.startsWith('__reactFiber$'));
    } catch {}
    if (!fKey) continue;
    let cur = el[fKey];
    let steps = 0;
    while (cur && steps < 60) {
      const props = cur.memoizedProps;
      const cid = props?.cascadeId || props?.conversationId || props?.parentCascadeId;
      if (typeof cid === 'string' && UUID_RE.test(cid)) return cid;
      cur = cur.return;
      steps++;
    }
  }
  return '';
}

function scanFromRedux(root) {
  const store = findReduxStore(root);
  if (!store) return null;
  let state;
  try {
    state = store.getState();
  } catch {
    return null;
  }
  const ts = state?.trajectorySummaries;
  if (!ts || typeof ts !== 'object') return null;
  const summaries = ts.summaries || {};
  const byParent = ts.indexes?.byParent;
  const parentId = resolveActiveCascadeId(root, summaries);
  if (!parentId) return null;

  const childIds = [];
  if (byParent && byParent[parentId] && typeof byParent[parentId] === 'object') {
    for (const cid of Object.keys(byParent[parentId])) {
      if (cid && cid !== parentId) childIds.push(cid);
    }
  } else {
    for (const [cid, s] of Object.entries(summaries)) {
      if (cid !== parentId && s?.trajectoryMetadata?.parentConversationId === parentId) {
        childIds.push(cid);
      }
    }
  }

  const list = [];
  for (const cid of childIds) {
    const s = summaries[cid];
    if (!s) continue;
    const spec = s.trajectoryMetadata?.subagentSpec;
    const payload = s.trajectoryMetadata?.sourceMetadata?.payload;
    const fallbackTitle =
      !spec && payload?.case === 'tool'
        ? payload.value?.title || s.summary || ''
        : s.summary || '';
    const role = String(spec?.role || spec?.typeName || fallbackTitle || 'Subagent').trim();
    const typeName = String(spec?.typeName || '').trim();
    const isRunning =
      !s.killed &&
      (Boolean(s.notFullyIdle) ||
        s.status === 2 ||
        s.status === 'RUNNING' ||
        s.status === 'BUSY');
    const domNode = root?.querySelector?.(`[data-testid="subagent-node"][data-cascade-id="${cid}"]`) || null;
    list.push({
      id: cid,
      role,
      typeName,
      isRunning,
      messagesCount: 0,
      element: domNode
    });
  }
  return list;
}

function cleanOverviewLabel(node) {
  const raw = (node?.textContent || '').replace(/\s+/g, ' ').trim();
  return raw
    .replace(/\b(?:stop_circle|check_circle|block|cancel|chevron_right|keyboard_arrow_down|smart_toy|robot_2|language|computer)\b/g, ' ')
    .replace(/\(\d+\s+subagents?\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scanFromOverviewDom(root) {
  const nodes = root?.querySelectorAll?.('[data-testid="subagent-node"]') || [];
  if (!nodes.length) return null;

  const list = [];
  const seen = new Set();
  for (const node of nodes) {
    const cid = node.getAttribute?.('data-cascade-id') || '';
    const role = cleanOverviewLabel(node);
    if (!role) continue;
    const key = cid || role;
    if (seen.has(key)) continue;
    seen.add(key);

    const hasDoneIcon = Boolean(
      node.querySelector?.('[data-testid="agent-status-done"], [data-testid="agent-status-killed"], [data-testid="agent-status-canceled"]') ||
      /\b(?:check_circle|block|cancel)\b/.test(node.textContent || '')
    );
    const hasRunningIndicator = Boolean(
      node.querySelector?.('[data-testid="status-loading-spinner"], [data-testid="agent-status-running"], [class*="animate-spin"], [class*="animate-pulse"], [data-testid="subagent-stop"], [data-status="running"]')
    );
    const isRunning = hasRunningIndicator && !hasDoneIcon;
    list.push({
      id: cid,
      role,
      typeName: '',
      isRunning,
      messagesCount: 0,
      element: node
    });
  }

  // Account for collapsed overflow ("Show N more subagent(s)") when Redux is unavailable
  let hiddenCount = 0;
  const toggles = root?.querySelectorAll?.('[data-testid="subagents-see-more-toggle"], [data-testid="subagent-node-children-toggle"]') || [];
  for (const btn of toggles) {
    const txt = btn.textContent || '';
    const m = txt.match(/(?:Show|显示|顯示)\s*(?:另外\s*)?(\d+)\s*(?:more\s+subagent|个|個)/i);
    if (m) hiddenCount += parseInt(m[1], 10) || 0;
  }
  if (hiddenCount > 0) list.hiddenCount = hiddenCount;
  return list;
}

function scanSubagents(root = document) {
  if (!root) return [];

  // Tier 1: Antigravity's native Redux trajectorySummaries (exact ground truth, even when Overview panel is closed or >8 rows collapsed)
  const fromRedux = scanFromRedux(root);
  if (Array.isArray(fromRedux)) return fromRedux;

  // Tier 2: Native Overview panel subagent rows
  const fromOverview = scanFromOverviewDom(root);
  if (Array.isArray(fromOverview) && fromOverview.length > 0) return fromOverview;

  // Tier 3: Chat viewport DOM fallback (grouped subagent collapsibles + legacy Message from / Started rows)
  const subagents = new Map();
  const scope = root.querySelector?.('[data-testid=autoscroll-viewport]') ||
    root.querySelector?.('[data-testid=conversation-view]') ||
    root;

  // 3a. Grouped parallel subagents ("Started N subagents" / "已启动N subagents")
  const groups = scope.querySelectorAll?.('[data-testid="subagent-group-collapsible"]') || [];
  for (const group of groups) {
    const chips = group.querySelectorAll?.('[role="button"]') || [];
    for (const chip of chips) {
      const role = cleanOverviewLabel(chip);
      if (!role || /^(?:Started|Starting|已启动|已啟動)\s+\d+\s+subagent/i.test(role)) continue;
      const done = Boolean(
        chip.querySelector?.('[data-testid="agent-status-done"], [data-testid="agent-status-killed"], [data-testid="agent-status-canceled"]')
      );
      const running = Boolean(
        chip.querySelector?.('[data-testid="status-loading-spinner"], [data-testid="agent-status-running"], [class*="animate-spin"], [class*="animate-pulse"], [data-status="running"]')
      );
      const isRunning = running && !done;
      const key = `${role}:`;
      if (!subagents.has(key)) {
        subagents.set(key, {
          role,
          typeName: '',
          isRunning,
          messagesCount: 1,
          element: chip
        });
      }
    }
  }

  // 3b. Individual subagent buttons and step cards
  const candidates = scope.querySelectorAll?.('button, [role="button"], [data-testid*="subagent"], [data-testid*="step"]') || [];
  for (const el of candidates) {
    if (el.querySelector?.('button, [role="button"], [data-testid*="subagent"]')) continue;

    const text = el.textContent?.trim() || '';
    if (!text || text.length > 200) continue;

    // Check "Message from <Role> (<TypeName>)" (ignore "@coordinator" parent messages inside worker views)
    if (text.includes('Message from ')) {
      const match = text.match(/Message from ([^(>]+)(?:\(([^)]+)\))?/);
      if (match) {
        const role = match[1].trim();
        if (!role || /^@?coordinator$/i.test(role)) continue;
        const typeName = match[2]?.trim() || '';
        const card = el.closest?.('[class*="group"], [class*="step"]') || el;
        const isRunning = !!card.querySelector?.('[data-testid="status-loading-spinner"], [class*="animate-spin"], [data-status="running"]');

        const key = `${role}:${typeName}`;
        const existing = subagents.get(key) || subagents.get(`${role}:`);
        if (existing) {
          existing.messagesCount++;
          if (typeName && !existing.typeName) existing.typeName = typeName;
          if (isRunning) existing.isRunning = true;
        } else {
          subagents.set(key, {
            role,
            typeName,
            isRunning,
            messagesCount: 1,
            element: el
          });
        }
        continue;
      }
    }

    // Check "Started <Role>" (skip group headers like "Started 9 subagents")
    if (text.startsWith('Started ') && text.length < 80 && !/^Started\s+\d+\s+subagents?$/i.test(text)) {
      const role = text.replace(/^Started\s+/, '').trim();
      if (role) {
        const card = el.closest?.('[class*="group"], [class*="step"]') || el;
        const isRunning = !!card.querySelector?.('[data-testid="status-loading-spinner"], [class*="animate-spin"], [data-status="running"]');
        const key = `${role}:`;
        if (!subagents.has(key)) {
          subagents.set(key, {
            role,
            typeName: '',
            isRunning,
            messagesCount: 1,
            element: el
          });
        }
      }
    }
  }

  return [...subagents.values()];
}

function summaryFor(subagents = []) {
  const list = Array.isArray(subagents) ? subagents : [];
  const hiddenCount = Number.isInteger(list.hiddenCount) && list.hiddenCount > 0 ? list.hiddenCount : 0;
  const total = list.length + hiddenCount;
  const activeSubagents = list.filter(s => Boolean(s?.isRunning));
  const active = activeSubagents.length;
  const visible = active > 0;
  return {
    total,
    active,
    visible,
    subagents: list,
    activeSubagents
  };
}

module.exports = {
  scanSubagents,
  summaryFor
};
