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
      parentCascadeId: parentId,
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
  const subagentNodes = [...(root?.querySelectorAll?.('[data-testid="subagent-node"]') || [])];
  const computerNodes = [...(root?.querySelectorAll?.('[data-testid="computer-subagent-row"]') || [])];
  const nodes = [...subagentNodes, ...computerNodes];
  if (!nodes.length) return null;

  const list = [];
  const seen = new Set();
  for (const node of nodes) {
    const isComputerRow = node.getAttribute?.('data-testid') === 'computer-subagent-row';
    const cid = node.getAttribute?.('data-cascade-id') || '';
    const role = cleanOverviewLabel(node) || (isComputerRow ? 'Computer' : '');
    if (!role) continue;
    const key = cid || role;
    if (seen.has(key)) continue;
    seen.add(key);

    const hasDoneIcon = Boolean(
      node.querySelector?.('[data-testid="agent-status-done"], [data-testid="agent-status-killed"], [data-testid="agent-status-canceled"]') ||
      /\b(?:check_circle|block|cancel)\b/.test(node.textContent || '')
    );
    const hasRunningIndicator = Boolean(
      node.querySelector?.('[data-testid="status-loading-spinner"], [data-testid="agent-status-running"], [class*="animate-spin"], [class*="animate-pulse"], [data-testid="subagent-stop"], [data-status="running"]') ||
      (isComputerRow && Boolean(node.closest?.('[data-testid="running-items-computer-subagents"]')))
    );
    const isRunning = hasRunningIndicator && !hasDoneIcon;
    list.push({
      id: cid,
      role,
      typeName: isComputerRow ? 'computer' : '',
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

const BG_TASK_SECTION_RE = /^(?:background\s+tasks?|后台任务|背景任務|背景工作)(?:\s+\d+|\s*$)/i;
const BG_TASK_IGNORE_BTN_RE = /^(?:see\s+all|show\s+more|show\s+less|查看全部|显示更多|展開全部|收起|collapse|expand)$/i;

function isTaskRunningValue(task) {
  if (!task || typeof task !== 'object') return false;
  if (task.killed || task.done || task.completed || task.finished || task.cancelled || task.canceled) {
    return false;
  }
  const st = task.status ?? task.state ?? task.runState;
  if (typeof st === 'string') {
    const up = st.trim().toUpperCase();
    if (/^(?:DONE|COMPLETED|EXITED|FAILED|ERROR|KILLED|CANCELLED|CANCELED|STOPPED|IDLE|FINISHED|SUCCESS)$/.test(up)) {
      return false;
    }
    if (/^(?:RUNNING|IN_PROGRESS|ACTIVE|PENDING|STARTING|BUSY|QUEUED|SCHEDULED)$/.test(up)) {
      return true;
    }
  }
  if (st === 1 || st === 2) return true;
  if (typeof task.isRunning === 'boolean') return task.isRunning;
  if (typeof task.running === 'boolean') return task.running;
  if (typeof task.active === 'boolean') return task.active;
  if (typeof task.exitCode === 'number') return false;
  return false;
}

function toFiniteNumber(v) {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function parseStepIndexFromTaskId(id) {
  if (typeof id !== 'string' || !id) return undefined;
  const m = id.match(/(?:\/task-|step__)(\d+)$/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : undefined;
}

function parseCascadeIdFromTaskId(id) {
  if (typeof id !== 'string' || !id) return '';
  const slashIdx = id.indexOf('/');
  if (slashIdx > 0) {
    const prefix = id.slice(0, slashIdx);
    if (UUID_RE.test(prefix)) return prefix;
  }
  return '';
}

function normalizeReduxTask(item, fallbackId = '') {
  if (!item || typeof item !== 'object') return null;
  const snap = item.taskSnapshot && typeof item.taskSnapshot === 'object' ? item.taskSnapshot : null;
  const src = snap || item;
  const rawStepIdx = src.stepIndex ?? item.stepIndex;
  const id = String(
    src.taskId ||
    src.id ||
    item.taskId ||
    item.id ||
    src.commandId ||
    (rawStepIdx !== undefined ? `step__${rawStepIdx}` : '') ||
    fallbackId ||
    ''
  ).trim();
  const parsedStepIdx = toFiniteNumber(rawStepIdx) ?? parseStepIndexFromTaskId(id);
  const title = String(
    src.toolSummary ||
    src.summary ||
    src.title ||
    src.description ||
    src.name ||
    src.label ||
    src.commandLine ||
    src.command ||
    src.toolName ||
    src.prompt ||
    item.title ||
    ''
  ).replace(/\s+/g, ' ').trim();
  if (!title && !id) return null;
  const commandText = String(
    src.description ||
    src.commandLine ||
    src.command ||
    item.description ||
    item.commandLine ||
    item.command ||
    title ||
    ''
  ).trim();
  const isDaemon = Boolean(src.isDaemon || item.isDaemon || src.is_daemon || item.is_daemon);
  const kind = String(isDaemon ? 'daemon' : (src.kind || src.type || src.toolName || item.kind || item.type || '')).trim();
  const cascadeId = String(
    item.cascadeId ||
    item.conversationId ||
    item.parentConversationId ||
    src.cascadeId ||
    src.conversationId ||
    parseCascadeIdFromTaskId(id) ||
    ''
  ).trim();
  const trajectoryId = String(src.trajectoryId || item.trajectoryId || '').trim();
  const logUri = String(src.logUri || item.logUri || '').trim();
  return {
    id: id || title,
    title: title || id,
    commandText,
    kind,
    isDaemon,
    isRunning: snap ? true : isTaskRunningValue(item),
    cascadeId,
    trajectoryId,
    stepIndex: parsedStepIdx,
    logUri,
    element: null
  };
}

function collectTaskCollection(collection, out, seen) {
  if (!collection || typeof collection !== 'object') return false;
  let recognized = false;
  const entries = Array.isArray(collection)
    ? collection.map((item, idx) => [String(idx), item])
    : Object.entries(collection);
  for (const [key, value] of entries) {
    if (!value || typeof value !== 'object') continue;
    if (
      !('taskSnapshot' in value) &&
      !('status' in value) &&
      !('state' in value) &&
      !('isRunning' in value) &&
      !('running' in value) &&
      !('command' in value) &&
      !('commandLine' in value) &&
      !('toolSummary' in value) &&
      !('taskId' in value)
    ) {
      continue;
    }
    recognized = true;
    const norm = normalizeReduxTask(value, key);
    if (!norm) continue;
    const dedupKey = norm.id || norm.title;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push(norm);
  }
  return recognized;
}

function collectRunningItemsApiTasks(state, parentId, out, seen) {
  const queries = state?.runningItemsApi?.queries;
  if (!queries || typeof queries !== 'object') return false;
  let found = false;
  for (const query of Object.values(queries)) {
    const data = query?.data;
    if (!Array.isArray(data)) continue;
    found = true;
    for (const item of data) {
      if (!item || typeof item !== 'object' || item.kind !== 'task') continue;
      const cid = String(item.conversationId || item.cascadeId || '').trim();
      if (parentId && cid && cid !== parentId) continue;
      const id = String(item.id || item.taskId || item.key || '').trim();
      const title = String(item.title || id).replace(/\s+/g, ' ').trim();
      if (!title) continue;
      const dedupKey = id || title;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      out.push({
        id: dedupKey,
        title,
        commandText: String(item.description || item.commandLine || item.command || title).trim(),
        kind: item.isDaemon ? 'daemon' : 'task',
        isDaemon: Boolean(item.isDaemon),
        isRunning: true,
        cascadeId: cid || parseCascadeIdFromTaskId(dedupKey),
        trajectoryId: String(item.trajectoryId || '').trim(),
        stepIndex: toFiniteNumber(item.stepIndex) ?? parseStepIndexFromTaskId(dedupKey),
        logUri: String(item.logUri || '').trim(),
        element: null
      });
    }
  }
  return found;
}

function findAgentStateProvider(root) {
  if (!root || typeof Object.keys !== 'function') return null;

  const extractProvider = (val, activeId) => {
    if (!val || typeof val !== 'object') return null;
    const direct = val.cascadeContext?.state?.agentStateProvider;
    if (direct && typeof direct.getState === 'function') return direct;
    if (typeof val.peek === 'function' && activeId) {
      try {
        const peeked = val.peek(activeId);
        if (peeked && typeof peeked.getState === 'function') return peeked;
      } catch {}
    }
    return null;
  };

  const activeId = resolveActiveCascadeId(root, null);

  // 1. Walk upward from conversation-scoped DOM anchors (fastest path to CascadeContext / TrajectoriesContext)
  const anchors = [
    root.querySelector?.('[data-testid="autoscroll-viewport"]'),
    root.querySelector?.('[data-testid="conversation-view"]'),
    root.querySelector?.('[data-testid="model-selector-trigger"]'),
    root.querySelector?.('[data-testid="idle-status-text"]'),
    root.querySelector?.('[data-testid="pane-titlebar-toolbar"]')
  ].filter(Boolean);

  for (const el of anchors) {
    let fKey = null;
    try {
      fKey = Object.keys(el).find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactContainer$'));
    } catch {}
    if (!fKey) continue;
    let cur = el[fKey];
    let steps = 0;
    while (cur && steps < 140) {
      const hit = extractProvider(cur.memoizedProps?.value, activeId);
      if (hit) return hit;
      cur = cur.return;
      steps++;
    }
  }

  // 2. Fallback BFS from #root for peek-based TrajectoriesContextProvider
  const rootEl = root.getElementById?.('root') || root.querySelector?.('#root') || root.body;
  if (!rootEl) return null;
  let fKey = null;
  try {
    fKey = Object.keys(rootEl).find(k => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'));
  } catch {}
  if (!fKey) return null;
  const queue = [rootEl[fKey]];
  const seen = new Set();
  let visited = 0;
  while (queue.length && visited < 400) {
    const f = queue.shift();
    if (!f || typeof f !== 'object' || seen.has(f)) continue;
    seen.add(f);
    visited++;
    const hit = extractProvider(f.memoizedProps?.value, activeId);
    if (hit) return hit;
    if (f.child) queue.push(f.child);
    if (f.sibling) queue.push(f.sibling);
  }
  return null;
}

function scanBackgroundTasksFromAgentState(root) {
  const provider = findAgentStateProvider(root);
  if (!provider) return null;
  let agentState;
  try {
    agentState = provider.getState();
  } catch {
    return null;
  }
  if (!agentState || typeof agentState !== 'object') return null;
  if (!Array.isArray(agentState.backgroundTasks)) return null;

  const list = [];
  const seen = new Set();
  collectTaskCollection(agentState.backgroundTasks, list, seen);
  const store = findReduxStore(root);
  let summaries = null;
  try {
    summaries = store?.getState?.()?.trajectorySummaries?.summaries || null;
  } catch {}
  const activeCascadeId = resolveActiveCascadeId(root, summaries);
  for (const task of list) {
    if (!task.cascadeId && activeCascadeId) task.cascadeId = activeCascadeId;
    if (!task.trajectoryId && task.cascadeId && summaries?.[task.cascadeId]?.trajectoryId) {
      task.trajectoryId = String(summaries[task.cascadeId].trajectoryId);
    }
    if (task.id) {
      task.element =
        root?.querySelector?.(`[data-task-id="${task.id}"], [data-testid="background-task-node"][data-task-id="${task.id}"]`) ||
        null;
    }
  }
  return list;
}

function scanBackgroundTasksFromRedux(root) {
  const store = findReduxStore(root);
  if (!store) return null;
  let state;
  try {
    state = store.getState();
  } catch {
    return null;
  }
  if (!state || typeof state !== 'object') return null;

  const summaries = state.trajectorySummaries?.summaries || {};
  const parentId = resolveActiveCascadeId(root, summaries);
  const raw = [];
  const seen = new Set();
  let foundSlice = collectRunningItemsApiTasks(state, parentId, raw, seen);

  const candidates = [
    state.backgroundTasks,
    state.backgroundTasks?.tasks,
    state.backgroundTasks?.byId,
    state.backgroundTasks?.items,
    parentId ? state.backgroundTasks?.byConversation?.[parentId] : null,
    parentId ? state.backgroundTasks?.byCascade?.[parentId] : null,
    parentId ? state.backgroundTasks?.[parentId] : null,
    state.tasks?.background,
    state.tasks?.byId,
    state.tasks?.items,
    state.asyncTasks,
    state.asyncTasks?.byId,
    state.terminalTasks,
    state.terminalTasks?.byId,
    parentId ? state.trajectories?.[parentId]?.backgroundTasks : null,
    parentId ? state.trajectories?.[parentId]?.tasks : null,
    parentId ? state.cascades?.[parentId]?.backgroundTasks : null,
    parentId ? state.cascades?.[parentId]?.tasks : null,
    parentId ? summaries[parentId]?.backgroundTasks : null,
    parentId ? summaries[parentId]?.runningTasks : null
  ];

  for (const col of candidates) {
    if (!col) continue;
    if (Array.isArray(col) && col.length === 0) {
      foundSlice = true;
      continue;
    }
    if (collectTaskCollection(col, raw, seen)) {
      foundSlice = true;
    }
  }

  if (!foundSlice) return null;

  const filtered = parentId
    ? raw.filter(t => !t.cascadeId || t.cascadeId === parentId)
    : raw;

  for (const task of filtered) {
    if (!task.cascadeId && parentId) task.cascadeId = parentId;
    if (!task.trajectoryId && task.cascadeId && summaries?.[task.cascadeId]?.trajectoryId) {
      task.trajectoryId = String(summaries[task.cascadeId].trajectoryId);
    }
    if (task.id) {
      task.element =
        root?.querySelector?.(`[data-task-id="${task.id}"], [data-testid="background-task-node"][data-task-id="${task.id}"]`) ||
        null;
    }
  }
  return filtered;
}

function cleanTaskLabel(node) {
  const raw = (node?.textContent || '').replace(/\s+/g, ' ').trim();
  return raw
    .replace(/\b(?:stop_circle|check_circle|block|cancel|error|terminal|schedule|timer|chevron_right|keyboard_arrow_down|play_arrow|pending|running|done|completed)\b/gi, ' ')
    .replace(/(?:运行中|執行中|已完成|已失败|已失敗)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasTaskRunningSignal(node) {
  if (!node) return false;
  const selfStatus = String(node.getAttribute?.('data-status') || '').trim().toLowerCase();
  if (/^(?:done|completed|failed|exited|killed|canceled|cancelled|stopped|idle)$/.test(selfStatus)) {
    return false;
  }
  const hasDone = Boolean(
    node.querySelector?.(
      '[data-testid="task-status-done"], [data-testid="task-status-completed"], [data-testid="task-status-failed"], [data-testid="task-status-killed"], [data-testid="task-status-canceled"], [data-testid="agent-status-done"], [data-status="done"], [data-status="completed"], [data-status="failed"], [data-status="exited"]'
    ) ||
    /\b(?:check_circle|block|cancel|exited)\b/i.test(node.textContent || '')
  );
  if (hasDone) return false;
  return Boolean(
    selfStatus === 'running' ||
    node.getAttribute?.('aria-busy') === 'true' ||
    /\b(?:stop_circle|progress_activity)\b/i.test(node.textContent || '') ||
    node.querySelector?.(
      '[data-testid="status-task-running"], [data-testid="status-loading-spinner"], [data-testid="task-status-running"], [data-testid*="running"], [class*="animate-spin"], [class*="animate-pulse"], [data-status="running"], [aria-busy="true"], [data-testid*="task-stop"], [data-testid*="kill-task"]'
    )
  );
}

function scanBackgroundTasksFromPanelDom(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return null;

  const explicitNodes = root.querySelectorAll(
    '[data-testid^="background-task"], [data-task-id]'
  );
  const list = [];
  const seen = new Set();

  const pushNode = (node) => {
    if (!node || node.closest?.('[data-agpa-team-ui], [data-testid="subagent-node"]')) return;
    const id = node.getAttribute?.('data-task-id') || '';
    const title = cleanTaskLabel(node);
    if (!title || title.length > 160 || BG_TASK_IGNORE_BTN_RE.test(title) || BG_TASK_SECTION_RE.test(title)) {
      return;
    }
    const key = id || title;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({
      id: key,
      title,
      kind: '',
      isRunning: hasTaskRunningSignal(node),
      element: node
    });
  };

  if (explicitNodes.length) {
    for (const node of explicitNodes) pushNode(node);
    if (list.length) return list;
  }

  const headings = root.querySelectorAll('h2, h3, h4, span, div');
  for (const el of headings) {
    if (el.closest?.('[data-agpa-team-ui]')) continue;
    if (el.childElementCount > 2) continue;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 40 || !BG_TASK_SECTION_RE.test(text)) continue;

    let container = el.parentElement;
    for (let depth = 0; container && depth < 3; depth++) {
      const rows = container.querySelectorAll?.('button, [role="button"], a') || [];
      const candidateRows = [...rows].filter(
        r => !r.closest?.('[data-agpa-team-ui], [data-testid="subagent-node"]') && !r.contains?.(el)
      );
      if (candidateRows.length > 0 && candidateRows.length <= 60) {
        const containerText = (container.textContent || '');
        const hasOtherSections =
          /(?:^|\s)(?:Subagents?|子代理|子智能体|子智能體|Artifacts?|产物|產物|制品|製品)\s+\d+/i.test(containerText);
        if (!hasOtherSections || depth === 0) {
          for (const row of candidateRows) pushNode(row);
          if (list.length) return list;
        }
      }
      container = container.parentElement;
    }
  }
  return list.length ? list : null;
}

function scanBackgroundTasksFromViewport(root) {
  const scope =
    root?.querySelector?.('[data-testid=autoscroll-viewport]') ||
    root?.querySelector?.('[data-testid=conversation-view]') ||
    root;
  if (!scope || typeof scope.querySelectorAll !== 'function') return [];

  const list = [];
  const seen = new Set();
  const nodes = scope.querySelectorAll(
    '[data-testid*="background-task"], [data-testid*="task-card"], [data-testid*="command-status"], [data-testid*="run-command"]'
  );
  for (const node of nodes) {
    if (node.closest?.('[data-agpa-team-ui], [data-testid*="subagent"]')) continue;
    if (!hasTaskRunningSignal(node)) continue;
    const title = cleanTaskLabel(node).slice(0, 120);
    if (!title || seen.has(title)) continue;
    seen.add(title);
    list.push({
      id: node.getAttribute?.('data-task-id') || title,
      title,
      kind: 'command',
      isRunning: true,
      element: node
    });
  }
  if (list.length) return list;

  // Tier 3b: Antigravity 2.40.1 chat-bottom idle-status-text ("3 tasks running", "Waiting for 20s timer", "2 subagents/tasks running", etc.)
  // Query from full root because idle-status-text can live outside autoscroll-viewport (e.g. above composer toolbar).
  const statusEls = (root || scope).querySelectorAll?.('[data-testid="idle-status-text"]') || [];
  for (const el of statusEls) {
    if (el.closest?.('[data-agpa-team-ui]')) continue;
    const raw = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!raw) continue;
    let count = 0;
    const label = raw;
    const timerMatch =
      /(?:^|[,，]\s*)(?:Waiting for\s+(\d+)\s+timers?|等待\s*(\d+)\s*(?:个计时器|個計時器))/i.exec(raw) ||
      /(?:^|[,，]\s*)(?:Waiting for\s+[\w\s.-]*timer|等待[^,，]*?(?:计时器|計時器))/i.exec(raw);
    if (timerMatch) {
      count += parseInt(timerMatch[1] || timerMatch[2] || '1', 10) || 1;
    }
    const taskMatch =
      /(?:^|[,，]\s*)(\d+)\s+(?:tasks?|后台任务|背景任務|背景工作|個背景任務|個背景工作|个后台任务)\s*(?:running|运行中|執行中)?/i.exec(raw) ||
      /(?:^|[,，]\s*)(\d+)\s*(?:个后台任务|個背景任務|個背景工作)(?:运行中|執行中)?/i.exec(raw);
    if (taskMatch) {
      count += parseInt(taskMatch[1], 10) || 0;
    } else {
      const mixedMatch =
        /(?:^|[,，]\s*)(\d+)\s+(?:subagents?\/tasks?|子代理\/(?:后台)?任务|子智能体\/(?:后台)?任务|子代理\/(?:背景)?(?:任務|工作)|子智能體\/(?:背景)?(?:任務|工作))\s*(?:running|运行中|執行中)?/i.exec(raw);
      if (mixedMatch) {
        // Mixed count includes at least 1 running task alongside subagents
        count += Math.max(1, parseInt(mixedMatch[1], 10) || 1);
      }
    }
    if (count > 0) {
      const clamped = Math.min(count, 50);
      for (let i = 0; i < clamped; i++) {
        list.push({
          id: `idle-status-task-${i + 1}`,
          title: clamped === 1 ? label : `${label} (#${i + 1})`,
          kind: 'task',
          isRunning: true,
          element: el
        });
      }
      break;
    }
  }
  return list;
}

function scanBackgroundTasks(root = document) {
  if (!root) return [];
  // Tier 1a: Antigravity 2.40.1 live agentStateProvider.getState().backgroundTasks (real-time even when popover/panel is closed)
  const fromAgentState = scanBackgroundTasksFromAgentState(root);
  if (Array.isArray(fromAgentState) && fromAgentState.length > 0) return fromAgentState;

  // Tier 1b: Redux slices / runningItemsApi
  const fromRedux = scanBackgroundTasksFromRedux(root);
  if (Array.isArray(fromRedux) && fromRedux.length > 0) return fromRedux;

  // Tier 2: Panel / popover DOM rows
  const fromPanel = scanBackgroundTasksFromPanelDom(root);
  if (Array.isArray(fromPanel) && fromPanel.length > 0) return fromPanel;

  // Tier 3: Viewport task cards + root-level idle-status-text fallback
  const fromViewport = scanBackgroundTasksFromViewport(root);
  if (fromViewport.length > 0) return fromViewport;

  if (Array.isArray(fromAgentState)) return fromAgentState;
  return Array.isArray(fromRedux) ? fromRedux : [];
}

function backgroundTaskSummaryFor(tasks = []) {
  const list = Array.isArray(tasks) ? tasks : [];
  const activeTasks = list.filter(t => Boolean(t?.isRunning));
  const blockingTasks = activeTasks.filter(t => !(t?.isDaemon === true || t?.kind === 'daemon'));
  const daemonTasks = activeTasks.filter(t => t?.isDaemon === true || t?.kind === 'daemon');
  const active = activeTasks.length;
  const blockingActive = blockingTasks.length;
  const daemonActive = daemonTasks.length;
  return {
    total: list.length,
    active,
    blockingActive,
    daemonActive,
    daemonOnly: active > 0 && blockingActive === 0,
    visible: active > 0,
    tasks: list,
    activeTasks,
    blockingTasks,
    daemonTasks
  };
}

function highlightAndScroll(el) {
  if (!el || typeof el.scrollIntoView !== 'function') return false;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList?.add?.('agpa-subagent-highlight');
  setTimeout(() => el.classList?.remove?.('agpa-subagent-highlight'), 1800);
  return true;
}

function isInteractiveElement(el) {
  if (!el || typeof el.click !== 'function') return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'BUTTON' || tag === 'A') return true;
  if (el.getAttribute?.('role') === 'button') return true;
  const testId = String(el.getAttribute?.('data-testid') || '');
  return (
    testId === 'subagent-node' ||
    testId === 'computer-subagent-row' ||
    testId === 'background-task-row' ||
    testId.startsWith('background-task') ||
    testId === 'idle-status-text'
  );
}

function findMatchingBackgroundTaskElement(root, task) {
  if (!root || !task) return null;
  if (task.id && !String(task.id).startsWith('idle-status-task-')) {
    const byAttr = root.querySelector?.(
      `[data-task-id="${task.id}"], [data-testid="background-task-node"][data-task-id="${task.id}"]`
    );
    if (byAttr) return byAttr;
  }
  const rows = root.querySelectorAll?.('[data-testid="background-task-row"]') || [];
  const targetTitle = String(task.title || '').trim().toLowerCase();
  if (targetTitle && rows.length) {
    for (const row of rows) {
      const label = cleanTaskLabel(row).toLowerCase();
      if (label === targetTitle || (label && label.includes(targetTitle))) return row;
    }
  }
  return null;
}

function lookupExistingBgTaskView(state, cascadeId, taskId) {
  if (!state || !cascadeId || !taskId) return null;
  const pane = state?.sidePanelV2?.conversationPanes?.[cascadeId];
  if (!pane || typeof pane !== 'object') return null;
  const tabId = `bgtask__${taskId}`;
  const candidates = [];
  if (Array.isArray(pane.tabs)) candidates.push(...pane.tabs);
  if (Array.isArray(pane.closedTabs)) {
    for (const entry of pane.closedTabs) {
      if (entry?.tab) candidates.push(entry.tab);
    }
  }
  for (const tab of candidates) {
    const view = tab?.content?.type === 'backgroundTaskView' ? tab.content.backgroundTaskView : null;
    if (!view) continue;
    if (tab.id === tabId || view.taskId === taskId) return view;
  }
  return null;
}

function openSubagentDetail(root, sa) {
  if (!root || !sa) return false;

  // Tier 1a: If native Overview row is already mounted in DOM, click it directly so host handles all subagent subtypes.
  const directOverviewNode =
    sa.element &&
    sa.element.isConnected &&
    (sa.element.getAttribute?.('data-testid') === 'subagent-node' ||
      sa.element.getAttribute?.('data-testid') === 'computer-subagent-row')
      ? sa.element
      : sa.id
        ? root.querySelector?.(`[data-testid="subagent-node"][data-cascade-id="${sa.id}"]`)
        : null;
  if (directOverviewNode && typeof directOverviewNode.click === 'function') {
    directOverviewNode.click();
    return true;
  }

  // Tier 1b: Dispatch Antigravity's native sidePanelV2/setContent + sidePanel/setSidePanelOpen actions.
  if (sa.id) {
    const store = findReduxStore(root);
    if (store && typeof store.dispatch === 'function') {
      let state = null;
      try {
        state = store.getState?.();
      } catch {}
      const summaries = state?.trajectorySummaries?.summaries || null;
      const parentId =
        sa.parentCascadeId ||
        summaries?.[sa.id]?.trajectoryMetadata?.parentConversationId ||
        resolveActiveCascadeId(root, summaries);
      if (parentId) {
        const panelScope = { kind: 'cascadeId', cascadeId: parentId };
        const subagentView = { childCascadeId: sa.id };
        if (sa.role) subagentView.title = sa.role;
        try {
          store.dispatch({
            type: 'sidePanelV2/setContent',
            payload: {
              panelScope,
              content: { type: 'subagentView', subagentView }
            }
          });
          store.dispatch({
            type: 'sidePanel/setSidePanelOpen',
            payload: { panelScope, isOpen: true }
          });
          return true;
        } catch {}
      }
    }
  }

  // Tier 2: Connected fallback element in conversation viewport (scroll + highlight to preserve legacy behavior).
  if (sa.element && sa.element.isConnected) {
    if (highlightAndScroll(sa.element)) return true;
    if (isInteractiveElement(sa.element)) {
      sa.element.click();
      return true;
    }
  }

  // Tier 3: Last-resort fallback — open native Overview panel toggle if present.
  const overviewToggle = root.querySelector?.('[data-testid="toggle-overview-panel"]');
  if (overviewToggle && typeof overviewToggle.click === 'function') {
    overviewToggle.click();
    return true;
  }
  return false;
}

function openBackgroundTaskDetail(root, task) {
  if (!root || !task) return false;
  const taskId = String(task.id || '').trim();
  const isSyntheticIdleTask = taskId.startsWith('idle-status-task-');

  // Synthetic entries parsed from idle-status-text have no real taskId — click the native status button directly.
  if (isSyntheticIdleTask) {
    const target =
      (task.element && task.element.isConnected ? task.element : null) ||
      root.querySelector?.('[data-testid="idle-status-text"]');
    if (target) {
      const clickable = target.closest?.('button, [role="button"]') || target;
      if (typeof clickable.click === 'function') {
        clickable.click();
        return true;
      }
      if (highlightAndScroll(target)) return true;
    }
    return false;
  }

  // Tier 1: Dispatch Antigravity's native sidePanelV2/setContent + sidePanel/setSidePanelOpen actions.
  if (taskId) {
    const store = findReduxStore(root);
    if (store && typeof store.dispatch === 'function') {
      let state = null;
      try {
        state = store.getState?.();
      } catch {}
      const summaries = state?.trajectorySummaries?.summaries || null;
      const cascadeId =
        task.cascadeId ||
        parseCascadeIdFromTaskId(taskId) ||
        resolveActiveCascadeId(root, summaries);
      if (cascadeId) {
        const existingView = lookupExistingBgTaskView(state, cascadeId, taskId);
        let liveMatch = null;
        if (task.stepIndex === undefined || !task.commandText || !task.logUri) {
          try {
            const bgList = findAgentStateProvider(root)?.getState?.()?.backgroundTasks;
            if (Array.isArray(bgList)) {
              for (const rawItem of bgList) {
                const norm = normalizeReduxTask(rawItem);
                if (norm && (norm.id === taskId || (task.title && norm.title === task.title))) {
                  liveMatch = norm;
                  break;
                }
              }
            }
          } catch {}
        }

        const trajectoryId = String(
          task.trajectoryId ||
          existingView?.trajectoryId ||
          liveMatch?.trajectoryId ||
          summaries?.[cascadeId]?.trajectoryId ||
          ''
        ).trim();
        const stepIndex =
          toFiniteNumber(task.stepIndex) ??
          toFiniteNumber(existingView?.stepIndex) ??
          toFiniteNumber(liveMatch?.stepIndex) ??
          parseStepIndexFromTaskId(taskId);
        const commandText = String(
          task.commandText ||
          existingView?.commandText ||
          liveMatch?.commandText ||
          task.title ||
          ''
        ).trim();
        const logUri = String(task.logUri || existingView?.logUri || liveMatch?.logUri || '').trim();

        const bgView = {
          cascadeId,
          taskId,
          trajectoryId,
          commandText
        };
        if (typeof stepIndex === 'number') bgView.stepIndex = stepIndex;
        if (task.title) bgView.title = task.title;
        if (logUri) bgView.logUri = logUri;

        const panelScope = { kind: 'cascadeId', cascadeId };
        try {
          store.dispatch({
            type: 'sidePanelV2/setContent',
            payload: {
              panelScope,
              content: { type: 'backgroundTaskView', backgroundTaskView: bgView }
            }
          });
          store.dispatch({
            type: 'sidePanel/setSidePanelOpen',
            payload: { panelScope, isOpen: true }
          });
          return true;
        } catch {}
      }
    }
  }

  // Tier 2: Connected DOM element or live matching row in panel DOM.
  const domTarget =
    (task.element && task.element.isConnected ? task.element : null) ||
    findMatchingBackgroundTaskElement(root, task);
  if (domTarget) {
    if (isInteractiveElement(domTarget)) {
      domTarget.click();
      return true;
    }
    if (highlightAndScroll(domTarget)) return true;
  }

  // Tier 3: Fallback to native idle-status-text or Overview panel toggle.
  const idleBtn = root.querySelector?.('[data-testid="idle-status-text"]');
  if (idleBtn) {
    const clickable = idleBtn.closest?.('button, [role="button"]') || idleBtn;
    if (typeof clickable.click === 'function') {
      clickable.click();
      return true;
    }
  }
  const overviewToggle = root.querySelector?.('[data-testid="toggle-overview-panel"]');
  if (overviewToggle && typeof overviewToggle.click === 'function') {
    overviewToggle.click();
    return true;
  }
  return false;
}

module.exports = {
  findAgentStateProvider,
  scanSubagents,
  summaryFor,
  scanBackgroundTasks,
  backgroundTaskSummaryFor,
  openSubagentDetail,
  openBackgroundTaskDetail
};
