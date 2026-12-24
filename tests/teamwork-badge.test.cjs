'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const rules = require('../common/teamwork-badge.cjs');
const script = fs.readFileSync(path.join(__dirname, '../common/teamwork-badge.js'), 'utf8');

test('scanSubagents finds buttons and cards with subagent messages and indicators', () => {
  const root = {
    querySelectorAll: sel => {
      if (sel.includes('button')) {
        const b1 = {
          textContent: 'Message from Teamwork Coordinator (teamwork)',
          closest: () => ({
            querySelector: s => (s.includes('spinner') ? null : null)
          })
        };
        const b2 = {
          textContent: 'Message from Task Interviewer (teamwork_interviewer)',
          closest: () => ({
            querySelector: s => (s.includes('spinner') ? {} : null)
          })
        };
        return [b1, b2];
      }
      if (sel === 'span, div') {
        return [];
      }
      return [];
    }
  };

  const list = rules.scanSubagents(root);
  assert.equal(list.length, 2);
  assert.equal(list[0].role, 'Teamwork Coordinator');
  assert.equal(list[0].typeName, 'teamwork');
  assert.equal(list[0].isRunning, false);
  assert.equal(list[1].role, 'Task Interviewer');
  assert.equal(list[1].typeName, 'teamwork_interviewer');
  assert.equal(list[1].isRunning, true);
});

test('summaryFor shows badge only when active subagents exist and reports active count', () => {
  const subagents = [
    { role: 'A', typeName: 'a', isRunning: false },
    { role: 'B', typeName: 'b', isRunning: true }
  ];
  const s1 = rules.summaryFor(subagents, false);
  assert.equal(s1.total, 2);
  assert.equal(s1.active, 1);
  assert.equal(s1.visible, true);
  assert.equal(s1.activeSubagents.length, 1);
  assert.equal(s1.activeSubagents[0].role, 'B');

  // All inactive/completed -> hidden
  const sInactive = rules.summaryFor([{ role: 'A', typeName: 'a', isRunning: false }], true);
  assert.equal(sInactive.total, 1);
  assert.equal(sInactive.active, 0);
  assert.equal(sInactive.visible, false);

  const s2 = rules.summaryFor([], false);
  assert.equal(s2.visible, false);

  const s3 = rules.summaryFor([], true);
  assert.equal(s3.visible, false);
  assert.equal(s3.total, 0);
});

test('teamwork-badge component attaches badge to toolbar and handles popover interaction', async () => {
  class FakeClassList {
    constructor() { this.classes = new Set(); }
    add(c) { this.classes.add(c); }
    remove(c) { this.classes.delete(c); }
    contains(c) { return this.classes.has(c); }
  }

  function makeNode(tag) {
    const attrs = new Map();
    const children = [];
    const listeners = new Map();
    const classList = new FakeClassList();
    let textContent = '';
    const style = {
      properties: new Map(),
      setProperty(k, v) { this.properties.set(k, v); },
      getPropertyValue(k) { return this.properties.get(k) || ''; }
    };

    return {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      classList,
      style,
      isConnected: true,
      children,
      get className() { return [...classList.classes].join(' '); },
      set className(v) { classList.classes = new Set(v.split(/\s+/).filter(Boolean)); },
      get textContent() { return textContent || children.map(c => c.textContent).join(''); },
      set textContent(v) { textContent = v; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) {
        for (const n of nodes) {
          if (!n) continue;
          n.parentElement = this;
          children.push(n);
        }
      },
      replaceChildren(...nodes) {
        for (const c of children) c.parentElement = null;
        children.length = 0;
        this.append(...nodes);
      },
      remove() {
        if (this.parentElement) {
          const idx = this.parentElement.children.indexOf(this);
          if (idx >= 0) this.parentElement.children.splice(idx, 1);
          this.parentElement = null;
        }
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const list = listeners.get(type) || [];
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      dispatchEvent(event) {
        const list = listeners.get(event.type) || [];
        for (const fn of list) fn(event);
        return true;
      },
      querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null;
      },
      querySelectorAll(selector) {
        const results = [];
        const parts = selector.split(',').map(s => s.trim());
        function walk(node) {
          for (const child of node.children || []) {
            if (parts.some(s => matches(child, s))) results.push(child);
            walk(child);
          }
        }
        walk(this);
        return results;
      },
      closest(selector) {
        const parts = selector.split(',').map(s => s.trim());
        let cur = this;
        while (cur) {
          if (parts.some(s => matches(cur, s))) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      getBoundingClientRect() {
        return { left: 400, right: 480, top: 10, bottom: 38, width: 80, height: 28 };
      },
      scrollIntoView() {
        this.scrolled = true;
      }
    };
  }

  function matches(node, selector) {
    if (!node || !node.tagName) return false;
    const tag = node.tagName.toLowerCase();
    if (tag === selector.toLowerCase()) return true;
    if (selector === '[data-testid="pane-titlebar-toolbar"]') return node.getAttribute('data-testid') === 'pane-titlebar-toolbar';
    if (selector === '[data-testid=model-selector-trigger]') return node.getAttribute('data-testid') === 'model-selector-trigger';
    if (selector === '[class*="group"]') return node.className.includes('group');
    if (selector === '[data-testid="status-loading-spinner"]') return node.getAttribute('data-testid') === 'status-loading-spinner';
    if (selector === '[data-agpa-teamwork-badge]') return node.hasAttribute('data-agpa-teamwork-badge');
    if (selector === '[data-agpa-team-ui]') return node.hasAttribute('data-agpa-team-ui');
    if (selector === '.agpa-teamwork-badge') return node.classList.contains('agpa-teamwork-badge');
    if (selector === '.agpa-team-popover') return node.classList.contains('agpa-team-popover');
    if (selector === '.agpa-team-close') return node.classList.contains('agpa-team-close');
    if (selector === '.agpa-team-item') return node.classList.contains('agpa-team-item');
    if (selector.includes('flex items-center gap-1')) return node.className.includes('flex items-center gap-1');
    return false;
  }

  const html = makeNode('html');
  const head = makeNode('head');
  const body = makeNode('body');
  html.append(head, body);

  const toolbar = makeNode('div');
  toolbar.setAttribute('data-testid', 'pane-titlebar-toolbar');
  const cluster = makeNode('div');
  cluster.className = 'flex items-center gap-1';
  toolbar.append(cluster);
  body.append(toolbar);

  // Completed subagent + active subagent in conversation
  const doneCard = makeNode('div');
  doneCard.className = 'group';
  const doneBtn = makeNode('button');
  doneBtn.textContent = 'Message from Finished Reviewer (research)';
  doneCard.append(doneBtn);
  body.append(doneCard);

  const activeCard = makeNode('div');
  activeCard.className = 'group';
  const spinner = makeNode('span');
  spinner.setAttribute('data-testid', 'status-loading-spinner');
  const subagentBtn = makeNode('button');
  subagentBtn.textContent = 'Message from Teamwork Coordinator (teamwork)';
  activeCard.append(spinner, subagentBtn);
  body.append(activeCard);

  const document = {
    head,
    body,
    documentElement: html,
    createElement: tag => makeNode(tag),
    querySelector: sel => body.querySelector(sel) || head.querySelector(sel),
    querySelectorAll: sel => [...body.querySelectorAll(sel), ...head.querySelectorAll(sel)],
    addEventListener: () => {},
    removeEventListener: () => {}
  };

  const context = {
    document,
    window: {
      innerWidth: 1024,
      innerHeight: 768,
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    MutationObserver: class {
      constructor(fn) { this.fn = fn; }
      observe() {}
      disconnect() {}
    },
    queueMicrotask: fn => fn(),
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 10)),
    clearTimeout: t => clearTimeout(t),
    __AGPA_TEAMWORK_BADGE__: rules,
    __AGPAI18n: { t: (k, v = {}) => k.replace(/\{(\w+)\}/g, (_, n) => v[n] || '') }
  };

  vm.createContext(context);
  vm.runInContext(script, context);

  const badge = toolbar.querySelector('[data-agpa-teamwork-badge]');
  assert.ok(badge, 'teamwork badge attached to toolbar cluster');
  assert.ok(badge.textContent.includes('1 subagent'), 'badge displays only active count (1), not total (2)');
  assert.ok(!badge.textContent.includes('2'), 'badge omits inactive subagent count');

  // Click badge to open popover
  badge.dispatchEvent({ type: 'click', preventDefault: () => {}, stopPropagation: () => {} });
  const popover = body.querySelector('.agpa-team-popover');
  assert.ok(popover, 'popover opens on badge click');

  const items = popover.querySelectorAll('.agpa-team-item');
  assert.equal(items.length, 1, 'popover lists only the active subagent');

  // Click subagent item to scroll
  items[0].dispatchEvent({ type: 'click' });
  assert.equal(subagentBtn.scrolled, true, 'clicking item scrolls to subagent element');
  assert.equal(body.querySelector('.agpa-team-popover'), null, 'clicking item dismisses popover');

  // When active subagent finishes (spinner removed), badge hides completely
  spinner.remove();
  context.__AGTeamworkBadge.refresh();
  assert.equal(toolbar.querySelector('[data-agpa-teamwork-badge]'), null, 'badge hides when all subagents are inactive');

  // Clean destruction
  context.__AGTeamworkBadge.destroy();
  assert.equal(toolbar.querySelector('[data-agpa-teamwork-badge]'), null, 'destroy removes badge');
  assert.equal(context.__AGTeamworkBadge, undefined, 'destroy deletes global instance');
});

test('scanSubagents reads exact subagent count and running status from native Redux trajectorySummaries', () => {
  const parentId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const summaries = {};
  const byParentBucket = {};
  for (let i = 1; i <= 9; i++) {
    const cid = `10000000-0000-4000-8000-00000000000${i}`;
    byParentBucket[cid] = true;
    summaries[cid] = {
      status: i === 1 ? 1 : 2, // 1=IDLE (done), 2=RUNNING
      notFullyIdle: i !== 1,
      killed: false,
      trajectoryMetadata: {
        parentConversationId: parentId,
        subagentSpec: {
          role: `Chunk 0${i} 精校专员`,
          typeName: 'self'
        }
      }
    };
  }
  const fakeStore = {
    getState: () => ({
      trajectorySummaries: {
        summaries,
        indexes: {
          byParent: {
            [parentId]: byParentBucket
          }
        }
      }
    })
  };
  const rootEl = {
    __reactContainer$test: {
      memoizedProps: { value: { store: fakeStore } },
      child: null,
      sibling: null,
      return: null
    }
  };
  const root = {
    defaultView: { location: { pathname: `/c/${parentId}`, hash: '', search: '' } },
    getElementById: id => (id === 'root' ? rootEl : null),
    querySelector: () => null,
    querySelectorAll: () => []
  };

  const list = rules.scanSubagents(root);
  const summary = rules.summaryFor(list, false);
  assert.equal(summary.total, 9);
  assert.equal(summary.active, 8);
  assert.equal(summary.visible, true);
  assert.equal(list[0].role, 'Chunk 01 精校专员');
  assert.equal(list[0].isRunning, false);
  assert.equal(list[8].role, 'Chunk 09 精校专员');
  assert.equal(list[8].isRunning, true);
});

test('scanSubagents falls back to Overview DOM with overflow toggle, distinguishes active vs idle, and ignores @coordinator messages', () => {
  const overviewNodes = Array.from({ length: 8 }, (_, i) => ({
    getAttribute: attr => (attr === 'data-cascade-id' ? `child-${i + 1}` : null),
    textContent: `Chunk 0${i + 2} 精校专员`,
    querySelector: sel => (i < 3 && sel.includes('spinner') ? {} : null)
  }));
  const seeMoreBtn = { textContent: 'Show 1 more subagent' };
  const overviewRoot = {
    querySelector: () => null,
    querySelectorAll: sel => {
      if (sel === '[data-testid="subagent-node"]') return overviewNodes;
      if (sel.includes('subagents-see-more-toggle')) return [seeMoreBtn];
      return [];
    }
  };
  const overviewList = rules.scanSubagents(overviewRoot);
  const overviewSummary = rules.summaryFor(overviewList, false);
  assert.equal(overviewSummary.total, 9);
  assert.equal(overviewSummary.active, 3);
  assert.equal(overviewSummary.visible, true);

  // Worker chat with only "Message from @coordinator" must NOT count coordinator as a subagent
  const workerRoot = {
    querySelector: () => null,
    querySelectorAll: sel => {
      if (sel.includes('button')) {
        return [{ textContent: 'Message from @coordinator >', closest: () => ({ querySelector: () => null }) }];
      }
      return [];
    }
  };
  const workerList = rules.scanSubagents(workerRoot);
  assert.equal(workerList.length, 0);
});

test('scanBackgroundTasks detects active background tasks from Redux store and DOM panels', () => {
  const parentId = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
  const fakeStore = {
    getState: () => ({
      backgroundTasks: {
        tasks: {
          t1: {
            id: 't1',
            conversationId: parentId,
            title: '运行全量单测与构建',
            status: 'running',
            kind: 'shell'
          },
          t2: {
            id: 't2',
            conversationId: parentId,
            title: '已完成的历史命令',
            status: 'completed',
            kind: 'shell'
          },
          t3: {
            id: 't3',
            conversationId: 'other-conv',
            title: '其他会话的任务',
            status: 'running'
          }
        }
      }
    })
  };
  const rootEl = {
    __reactContainer$test: {
      memoizedProps: { value: { store: fakeStore } },
      child: null,
      sibling: null,
      return: null
    }
  };
  const reduxRoot = {
    defaultView: { location: { pathname: `/c/${parentId}`, hash: '', search: '' } },
    getElementById: id => (id === 'root' ? rootEl : null),
    querySelector: () => null,
    querySelectorAll: () => []
  };

  const reduxTasks = rules.scanBackgroundTasks(reduxRoot);
  const reduxSummary = rules.backgroundTaskSummaryFor(reduxTasks);
  assert.equal(reduxSummary.active, 1);
  assert.equal(reduxSummary.visible, true);
  assert.equal(reduxSummary.activeTasks[0].title, '运行全量单测与构建');

  // Fallback to DOM [data-testid="background-task-item"]
  const activeTaskNode = {
    getAttribute: attr => (attr === 'data-task-id' ? 'bg-1' : attr === 'data-status' ? 'running' : null),
    textContent: 'npm run build',
    querySelector: sel => (sel.includes('spinner') ? {} : null)
  };
  const doneTaskNode = {
    getAttribute: attr => (attr === 'data-task-id' ? 'bg-2' : attr === 'data-status' ? 'completed' : null),
    textContent: 'git status',
    querySelector: () => null
  };
  const domRoot = {
    querySelector: () => null,
    querySelectorAll: sel => {
      if (sel.includes('background-task')) return [activeTaskNode, doneTaskNode];
      return [];
    }
  };
  const domTasks = rules.scanBackgroundTasks(domRoot);
  const domSummary = rules.backgroundTaskSummaryFor(domTasks);
  assert.equal(domSummary.active, 1);
  assert.equal(domSummary.visible, true);
  assert.equal(domSummary.activeTasks[0].title, 'npm run build');

  // Fallback to Chinese Right Panel section ("后台任务 50") with mixed active/finished rows
  const activeRow = {
    textContent: '执行全量规范校验',
    closest: () => null,
    contains: () => false,
    querySelector: sel => (sel.includes('animate-spin') ? {} : null)
  };
  const finishedRow = {
    textContent: '历史已结束命令',
    closest: () => null,
    contains: () => false,
    querySelector: () => null
  };
  const seeAllRow = {
    textContent: '查看全部',
    closest: () => null,
    contains: () => false,
    querySelector: () => null
  };
  const sectionContainer = {
    textContent: '后台任务 50 执行全量规范校验 历史已结束命令 查看全部',
    parentElement: null,
    querySelectorAll: () => [activeRow, finishedRow, seeAllRow]
  };
  const headingEl = {
    textContent: '后台任务 50',
    childElementCount: 1,
    parentElement: sectionContainer,
    closest: () => null
  };
  const zhPanelRoot = {
    querySelector: () => null,
    querySelectorAll: sel => (sel.includes('h2') ? [headingEl] : [])
  };
  const zhTasks = rules.scanBackgroundTasks(zhPanelRoot);
  const zhSummary = rules.backgroundTaskSummaryFor(zhTasks);
  assert.equal(zhSummary.total, 2);
  assert.equal(zhSummary.active, 1);
  assert.equal(zhSummary.visible, true);
  assert.equal(zhSummary.activeTasks[0].title, '执行全量规范校验');

  // Antigravity 2.40.1 runningItemsApi + taskSnapshot + status-task-running + idle-status-text
  const convId = 'cccccccc-dddd-4eee-8fff-111111111111';
  const rtkStore = {
    getState: () => ({
      runningItemsApi: {
        queries: {
          'listRunningItems("all")': {
            data: [
              { key: `task/${convId}/t-100`, kind: 'task', id: 't-100', conversationId: convId, title: 'Linux 双架构容器编译', isDaemon: false },
              { key: `terminal/term-1`, kind: 'terminal', id: 'term-1', conversationId: convId, title: 'zsh' },
              { key: 'task/other/t-200', kind: 'task', id: 't-200', conversationId: 'other-conv', title: '其他会话任务' }
            ]
          }
        }
      },
      trajectorySummaries: {
        summaries: {
          [convId]: {
            backgroundTasks: [
              { taskSnapshot: { taskId: 't-101', stepIndex: 12, toolSummary: '发布归档校验', toolName: 'run_command' } }
            ]
          }
        }
      }
    })
  };
  const rtkRootEl = {
    __reactContainer$test: {
      memoizedProps: { value: { store: rtkStore } },
      child: null,
      sibling: null,
      return: null
    }
  };
  const rtkRoot = {
    defaultView: { location: { pathname: `/c/${convId}`, hash: '', search: '' } },
    getElementById: id => (id === 'root' ? rtkRootEl : null),
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const rtkTasks = rules.scanBackgroundTasks(rtkRoot);
  const rtkSummary = rules.backgroundTaskSummaryFor(rtkTasks);
  assert.equal(rtkSummary.active, 2);
  assert.deepEqual(rtkSummary.activeTasks.map(t => t.title), ['Linux 双架构容器编译', '发布归档校验']);

  // Fallback to 2.40.1 chat-bottom idle-status-text ("3 tasks running") when Right Panel & Redux have no tasks
  const idleStatusBtn = {
    tagName: 'BUTTON',
    textContent: '3 tasks running',
    closest: () => null
  };
  const idleRoot = {
    querySelector: () => null,
    querySelectorAll: sel => (sel === '[data-testid="idle-status-text"]' ? [idleStatusBtn] : [])
  };
  const idleTasks = rules.scanBackgroundTasks(idleRoot);
  const idleSummary = rules.backgroundTaskSummaryFor(idleTasks);
  assert.equal(idleSummary.active, 3);
  assert.equal(idleSummary.visible, true);
  assert.equal(idleSummary.activeTasks[0].element, idleStatusBtn);
});

test('teamwork-badge mounts theme-colored background task badge with popover and persistent accent glow', () => {
  class FakeClassList {
    constructor() { this.classes = new Set(); }
    add(c) { this.classes.add(c); }
    remove(c) { this.classes.delete(c); }
    contains(c) { return this.classes.has(c); }
  }

  function makeNode(tag) {
    const attrs = new Map();
    const children = [];
    const listeners = new Map();
    const classList = new FakeClassList();
    let textContent = '';
    const style = {};
    return {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      classList,
      style,
      isConnected: true,
      children,
      clicked: false,
      get className() { return [...classList.classes].join(' '); },
      set className(v) { classList.classes = new Set(v.split(/\s+/).filter(Boolean)); },
      get textContent() { return textContent || children.map(c => c.textContent).join(''); },
      set textContent(v) { textContent = v; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) {
        for (const n of nodes) {
          if (!n) continue;
          n.parentElement = this;
          children.push(n);
        }
      },
      replaceChildren(...nodes) {
        for (const c of children) c.parentElement = null;
        children.length = 0;
        this.append(...nodes);
      },
      remove() {
        if (this.parentElement) {
          const idx = this.parentElement.children.indexOf(this);
          if (idx >= 0) this.parentElement.children.splice(idx, 1);
          this.parentElement = null;
        }
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener() {},
      dispatchEvent(event) {
        for (const fn of listeners.get(event.type) || []) fn(event);
        return true;
      },
      click() { this.clicked = true; },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map(s => s.trim());
        const walk = node => {
          for (const child of node.children || []) {
            if (parts.some(p => matches(child, p))) out.push(child);
            walk(child);
          }
        };
        walk(this);
        return out;
      },
      closest(sel) {
        const parts = sel.split(',').map(s => s.trim());
        let cur = this;
        while (cur) {
          if (parts.some(p => matches(cur, p))) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      getBoundingClientRect() {
        return { left: 320, right: 420, top: 10, bottom: 38, width: 100, height: 28 };
      },
      scrollIntoView() { this.scrolled = true; }
    };
  }

  function matches(node, sel) {
    if (!node || !node.tagName) return false;
    if (node.tagName.toLowerCase() === sel.toLowerCase()) return true;
    if (sel === '[data-testid="pane-titlebar-toolbar"]') return node.getAttribute('data-testid') === 'pane-titlebar-toolbar';
    if (sel.includes('flex items-center gap-1')) return node.className.includes('flex items-center gap-1');
    if (sel === '[data-agpa-bg-task-badge]') return node.hasAttribute('data-agpa-bg-task-badge');
    if (sel === '[data-agpa-bg-task-popover]') return node.hasAttribute('data-agpa-bg-task-popover');
    if (sel === '.agpa-team-item') return node.classList.contains('agpa-team-item');
    if (sel === '[data-testid="status-loading-spinner"]') return node.getAttribute('data-testid') === 'status-loading-spinner';
    if (sel === '[data-testid^="background-task"]' || sel === '[data-testid*="background-task"]') {
      return (node.getAttribute('data-testid') || '').includes('background-task');
    }
    return false;
  }

  const html = makeNode('html');
  const head = makeNode('head');
  const body = makeNode('body');
  html.append(head, body);

  const toolbar = makeNode('div');
  toolbar.setAttribute('data-testid', 'pane-titlebar-toolbar');
  const cluster = makeNode('div');
  cluster.className = 'flex items-center gap-1';
  toolbar.append(cluster);
  body.append(toolbar);

  const bgTaskBtn = makeNode('button');
  bgTaskBtn.setAttribute('data-testid', 'background-task-1');
  bgTaskBtn.setAttribute('data-status', 'running');
  bgTaskBtn.textContent = '执行 Playwright 验证';
  const spinner = makeNode('span');
  spinner.setAttribute('data-testid', 'status-loading-spinner');
  bgTaskBtn.append(spinner);
  body.append(bgTaskBtn);

  const glowCalls = [];
  const document = {
    head,
    body,
    documentElement: html,
    createElement: tag => makeNode(tag),
    querySelector: sel => body.querySelector(sel) || head.querySelector(sel),
    querySelectorAll: sel => [...body.querySelectorAll(sel), ...head.querySelectorAll(sel)],
    addEventListener: () => {},
    removeEventListener: () => {}
  };

  const context = {
    document,
    window: { innerWidth: 1024, innerHeight: 768, addEventListener: () => {}, removeEventListener: () => {} },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 10)),
    clearTimeout: t => clearTimeout(t),
    __AGPA_TEAMWORK_BADGE__: rules,
    __AGPAI18n: { t: (k, v = {}) => k.replace(/\{(\w+)\}/g, (_, n) => v[n] || '') },
    __AGGoogleGlow: {
      setPersistentGlow: (el, enabled, palette) => glowCalls.push({ el, enabled, palette })
    }
  };

  vm.createContext(context);
  vm.runInContext(script, context);

  const bgBadge = toolbar.querySelector('[data-agpa-bg-task-badge]');
  assert.ok(bgBadge, 'background task badge attached to toolbar');
  assert.ok(bgBadge.textContent.includes('1 background task'));
  assert.equal(glowCalls.length, 1);
  assert.equal(glowCalls[0].el, bgBadge);
  assert.equal(glowCalls[0].enabled, true);
  assert.equal(glowCalls[0].palette, 'accent');

  // Click badge to open popover and click item to jump/click task button
  bgBadge.dispatchEvent({ type: 'click', preventDefault: () => {}, stopPropagation: () => {} });
  const bgPopover = body.querySelector('[data-agpa-bg-task-popover]');
  assert.ok(bgPopover, 'background task popover opens on badge click');
  const items = bgPopover.querySelectorAll('.agpa-team-item');
  assert.equal(items.length, 1);
  items[0].dispatchEvent({ type: 'click' });
  assert.equal(bgTaskBtn.clicked, true);
  assert.equal(body.querySelector('[data-agpa-bg-task-popover]'), null);

  // Finishing task removes badge and disables persistent glow
  bgTaskBtn.setAttribute('data-status', 'completed');
  spinner.remove();
  context.__AGTeamworkBadge.refresh();
  assert.equal(toolbar.querySelector('[data-agpa-bg-task-badge]'), null);
  assert.equal(glowCalls.at(-1).enabled, false);

  context.__AGTeamworkBadge.destroy();
});

test('teamwork-badge uses theme primary accent colors for both subagent and background task badges in light and dark modes', () => {
  assert.match(script, /--agpa-badge-accent:\s*var\(--primary,\s*#[0-9a-f]{6}\);/i, 'light mode uses theme primary accent');
  assert.ok(
    script.includes(':is(:root.dark, :root[data-theme="dark"], body.theme-dark) :is(.agpa-teamwork-badge, .agpa-bg-task-badge)'),
    'dark mode overrides both badges cleanly'
  );
  assert.ok(script.includes('--agpa-badge-accent: var(--primary, #2f71e3);'), 'dark mode uses dark theme primary accent');
  assert.ok(!script.includes('#6d28d9'), 'no hardcoded purple remains');
  assert.ok(!script.includes('#8b5cf6'), 'no hardcoded violet remains');
});

test('scanBackgroundTasks reads live backgroundTasks from Antigravity 2.40.1 agentStateProvider without opening popover', () => {
  const provider = {
    getState: () => ({
      backgroundTasks: [
        {
          taskSnapshot: {
            taskId: 'conv/task-9',
            stepIndex: 14,
            toolName: 'schedule',
            toolSummary: '20s timer',
            description: '20s timer'
          }
        },
        {
          taskSnapshot: {
            stepIndex: 15,
            toolName: 'run_command',
            toolSummary: 'Python delay test',
            description: 'python3 -c "import time; time.sleep(50)"'
          }
        }
      ]
    }),
    onDidChange: () => ({ dispose() {} })
  };

  const contextFiber = {
    memoizedProps: {
      value: {
        cascadeContext: {
          state: {
            agentStateProvider: provider
          }
        }
      }
    },
    return: null
  };
  const viewportEl = {
    __reactFiber$test: {
      memoizedProps: {},
      return: contextFiber
    }
  };
  const root = {
    querySelector: sel => (sel === '[data-testid="autoscroll-viewport"]' ? viewportEl : null),
    querySelectorAll: () => [],
    getElementById: () => null,
    body: null
  };

  const tasks = rules.scanBackgroundTasks(root);
  const summary = rules.backgroundTaskSummaryFor(tasks);
  assert.equal(summary.visible, true);
  assert.equal(summary.active, 2);
  assert.equal(summary.activeTasks[0].title, '20s timer');
  assert.equal(summary.activeTasks[0].kind, 'schedule');
  assert.equal(summary.activeTasks[1].title, 'Python delay test');
  assert.equal(summary.activeTasks[1].id, 'step__15');
});

test('scanBackgroundTasks detects idle-status-text outside autoscroll-viewport including timer and mixed subagents/tasks', () => {
  const mkStatus = text => ({
    textContent: text,
    closest: () => null
  });
  const emptyViewport = {
    querySelectorAll: () => []
  };

  // Case 1: "Waiting for 20s timer, 1 subagent running" located outside autoscroll-viewport
  const root1 = {
    querySelector: sel => (sel === '[data-testid=autoscroll-viewport]' ? emptyViewport : null),
    querySelectorAll: sel => (sel === '[data-testid="idle-status-text"]' ? [mkStatus('Waiting for 20s timer, 1 subagent running')] : []),
    getElementById: () => null,
    body: null
  };
  const s1 = rules.backgroundTaskSummaryFor(rules.scanBackgroundTasks(root1));
  assert.equal(s1.visible, true);
  assert.equal(s1.active, 1);

  // Case 2: "2 subagents/tasks running"
  const root2 = {
    querySelector: sel => (sel === '[data-testid=autoscroll-viewport]' ? emptyViewport : null),
    querySelectorAll: sel => (sel === '[data-testid="idle-status-text"]' ? [mkStatus('2 subagents/tasks running')] : []),
    getElementById: () => null,
    body: null
  };
  const s2 = rules.backgroundTaskSummaryFor(rules.scanBackgroundTasks(root2));
  assert.equal(s2.visible, true);
  assert.ok(s2.active >= 1);

  // Case 3: Localized Chinese timer text
  const root3 = {
    querySelector: sel => (sel === '[data-testid=autoscroll-viewport]' ? emptyViewport : null),
    querySelectorAll: sel => (sel === '[data-testid="idle-status-text"]' ? [mkStatus('等待 20s 计时器，1 个子代理运行中')] : []),
    getElementById: () => null,
    body: null
  };
  const s3 = rules.backgroundTaskSummaryFor(rules.scanBackgroundTasks(root3));
  assert.equal(s3.visible, true);
  assert.equal(s3.active, 1);

  // Case 4: Antigravity 2.41.1 official zh-TW ("背景工作") & zh-CN ("子智能体/任务") labels
  const root4 = {
    querySelector: sel => (sel === '[data-testid=autoscroll-viewport]' ? emptyViewport : null),
    querySelectorAll: sel => (sel === '[data-testid="idle-status-text"]' ? [mkStatus('2 個背景工作執行中')] : []),
    getElementById: () => null,
    body: null
  };
  const s4 = rules.backgroundTaskSummaryFor(rules.scanBackgroundTasks(root4));
  assert.equal(s4.visible, true);
  assert.equal(s4.active, 2);

  const root5 = {
    querySelector: sel => (sel === '[data-testid=autoscroll-viewport]' ? emptyViewport : null),
    querySelectorAll: sel => (sel === '[data-testid="idle-status-text"]' ? [mkStatus('2 子智能体/后台任务 运行中')] : []),
    getElementById: () => null,
    body: null
  };
  const s5 = rules.backgroundTaskSummaryFor(rules.scanBackgroundTasks(root5));
  assert.equal(s5.visible, true);
  assert.ok(s5.active >= 1);
});

test('backgroundTaskSummaryFor distinguishes daemon-only long-lived tasks from blocking verification tasks', () => {
  const makeRootWithBg = bgTasks => {
    const provider = { getState: () => ({ backgroundTasks: bgTasks }) };
    const anchor = {
      __reactFiber$test: {
        memoizedProps: { value: { cascadeContext: { state: { agentStateProvider: provider } } } },
        return: null
      }
    };
    return {
      querySelector: sel => (sel === '[data-testid="autoscroll-viewport"]' ? anchor : null),
      querySelectorAll: () => [],
      getElementById: () => null,
      body: null
    };
  };

  // Daemon-only (e.g. local docs preview server): badge stays visible, but turn is NOT blocked
  const daemonOnlyTasks = rules.scanBackgroundTasks(
    makeRootWithBg([
      {
        taskSnapshot: {
          taskId: 'task-daemon-1',
          toolSummary: '启动本地文档预览服务',
          toolName: 'run_command',
          isDaemon: true
        }
      }
    ])
  );
  const daemonSummary = rules.backgroundTaskSummaryFor(daemonOnlyTasks);
  assert.equal(daemonSummary.visible, true);
  assert.equal(daemonSummary.active, 1);
  assert.equal(daemonSummary.daemonActive, 1);
  assert.equal(daemonSummary.blockingActive, 0);
  assert.equal(daemonSummary.daemonOnly, true);
  assert.equal(daemonOnlyTasks[0].isDaemon, true);
  assert.equal(daemonOnlyTasks[0].kind, 'daemon');

  // Mixed (1 daemon + 1 blocking test run): turn MUST stay blocked until verification completes
  const mixedTasks = rules.scanBackgroundTasks(
    makeRootWithBg([
      {
        taskSnapshot: {
          taskId: 'task-daemon-1',
          toolSummary: '启动本地文档预览服务',
          toolName: 'run_command',
          isDaemon: true
        }
      },
      {
        taskSnapshot: {
          taskId: 'task-verify-2',
          toolSummary: '运行全量回归测试',
          toolName: 'run_command',
          isDaemon: false
        }
      }
    ])
  );
  const mixedSummary = rules.backgroundTaskSummaryFor(mixedTasks);
  assert.equal(mixedSummary.visible, true);
  assert.equal(mixedSummary.active, 2);
  assert.equal(mixedSummary.daemonActive, 1);
  assert.equal(mixedSummary.blockingActive, 1);
  assert.equal(mixedSummary.daemonOnly, false);
});

test('openSubagentDetail dispatches native sidePanelV2/setContent and sidePanel/setSidePanelOpen when Overview DOM is closed', () => {
  const parentId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const childId = '11111111-2222-4333-8444-555555555555';
  const dispatched = [];
  const fakeStore = {
    getState: () => ({
      trajectorySummaries: {
        summaries: {
          [childId]: {
            status: 2,
            notFullyIdle: true,
            killed: false,
            trajectoryMetadata: {
              parentConversationId: parentId,
              subagentSpec: { role: '代码架构分析员', typeName: 'research' }
            }
          }
        },
        indexes: { byParent: { [parentId]: { [childId]: true } } }
      }
    }),
    dispatch: action => dispatched.push(action)
  };
  const rootEl = {
    __reactContainer$test: {
      memoizedProps: { value: { store: fakeStore } },
      child: null,
      sibling: null,
      return: null
    }
  };
  const root = {
    defaultView: { location: { pathname: `/c/${parentId}`, hash: '', search: '' } },
    getElementById: id => (id === 'root' ? rootEl : null),
    querySelector: () => null,
    querySelectorAll: () => []
  };

  const list = rules.scanSubagents(root);
  assert.equal(list.length, 1);
  assert.equal(list[0].element, null);
  assert.equal(list[0].parentCascadeId, parentId);

  const opened = rules.openSubagentDetail(root, list[0]);
  assert.equal(opened, true);
  assert.equal(dispatched.length, 2);
  assert.deepEqual(dispatched[0], {
    type: 'sidePanelV2/setContent',
    payload: {
      panelScope: { kind: 'cascadeId', cascadeId: parentId },
      content: {
        type: 'subagentView',
        subagentView: {
          childCascadeId: childId,
          title: '代码架构分析员'
        }
      }
    }
  });
  assert.deepEqual(dispatched[1], {
    type: 'sidePanel/setSidePanelOpen',
    payload: {
      panelScope: { kind: 'cascadeId', cascadeId: parentId },
      isOpen: true
    }
  });
});

test('openBackgroundTaskDetail opens native backgroundTaskView tab from agentStateProvider or closedTabs without mounted DOM', () => {
  const cascadeId = '7d2ff801-7948-4eb6-b5cf-6959aa5717f0';
  const trajectoryId = '2110fa1d-331d-4040-90fe-9bfdad68026a';
  const taskId = `${cascadeId}/task-17089`;
  const dispatched = [];

  const provider = {
    getState: () => ({
      backgroundTasks: [
        {
          taskSnapshot: {
            taskId,
            stepIndex: 17089,
            toolName: 'run_command',
            toolSummary: '重编并校验 Linux 双架构桌宠包',
            description: 'docker build --platform linux/amd64 ...',
            logUri: 'file:///tmp/task-17089.log'
          }
        }
      ]
    }),
    onDidChange: () => ({ dispose() {} })
  };

  const fakeStore = {
    getState: () => ({
      trajectorySummaries: {
        summaries: {
          [cascadeId]: { trajectoryId }
        }
      },
      sidePanelV2: {
        conversationPanes: {
          [cascadeId]: {
            tabs: [],
            closedTabs: [
              {
                tab: {
                  id: `bgtask__${cascadeId}/task-20001`,
                  content: {
                    type: 'backgroundTaskView',
                    backgroundTaskView: {
                      cascadeId,
                      taskId: `${cascadeId}/task-20001`,
                      trajectoryId,
                      stepIndex: 20001,
                      commandText: 'npm test',
                      title: '历史缓存任务'
                    }
                  }
                }
              }
            ]
          }
        }
      }
    }),
    dispatch: action => dispatched.push(action)
  };

  const viewportEl = {
    __reactFiber$test: {
      memoizedProps: { value: { cascadeContext: { state: { agentStateProvider: provider } } } },
      return: null
    }
  };
  const rootEl = {
    __reactContainer$test: {
      memoizedProps: { value: { store: fakeStore } },
      child: null,
      sibling: null,
      return: null
    }
  };
  const root = {
    defaultView: { location: { pathname: `/c/${cascadeId}`, hash: '', search: '' } },
    getElementById: id => (id === 'root' ? rootEl : null),
    querySelector: sel => (sel === '[data-testid="autoscroll-viewport"]' ? viewportEl : null),
    querySelectorAll: () => []
  };

  const tasks = rules.scanBackgroundTasks(root);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].element, null);
  assert.equal(tasks[0].cascadeId, cascadeId);
  assert.equal(tasks[0].trajectoryId, trajectoryId);
  assert.equal(tasks[0].stepIndex, 17089);

  const ok = rules.openBackgroundTaskDetail(root, tasks[0]);
  assert.equal(ok, true);
  assert.equal(dispatched.length, 2);
  assert.deepEqual(dispatched[0], {
    type: 'sidePanelV2/setContent',
    payload: {
      panelScope: { kind: 'cascadeId', cascadeId },
      content: {
        type: 'backgroundTaskView',
        backgroundTaskView: {
          cascadeId,
          taskId,
          trajectoryId,
          stepIndex: 17089,
          commandText: 'docker build --platform linux/amd64 ...',
          title: '重编并校验 Linux 双架构桌宠包',
          logUri: 'file:///tmp/task-17089.log'
        }
      }
    }
  });
  assert.deepEqual(dispatched[1], {
    type: 'sidePanel/setSidePanelOpen',
    payload: {
      panelScope: { kind: 'cascadeId', cascadeId },
      isOpen: true
    }
  });

  // Also test enriching sparse runningItemsApi task from sidePanelV2 closedTabs cache
  dispatched.length = 0;
  const okSparse = rules.openBackgroundTaskDetail(root, {
    id: `${cascadeId}/task-20001`,
    title: '历史缓存任务',
    cascadeId,
    element: null
  });
  assert.equal(okSparse, true);
  assert.equal(dispatched[0].payload.content.backgroundTaskView.stepIndex, 20001);
  assert.equal(dispatched[0].payload.content.backgroundTaskView.commandText, 'npm test');
});

test('openBackgroundTaskDetail falls back to clicking role=button background-task-row or idle-status-text when Redux is absent', () => {
  let rowClicked = false;
  const rowEl = {
    tagName: 'DIV',
    isConnected: true,
    textContent: '运行回归校验',
    getAttribute: attr => (attr === 'data-testid' ? 'background-task-row' : attr === 'role' ? 'button' : null),
    click: () => { rowClicked = true; }
  };
  const domRoot = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: sel => (sel === '[data-testid="background-task-row"]' ? [rowEl] : [])
  };
  assert.equal(
    rules.openBackgroundTaskDetail(domRoot, { id: 'raw-1', title: '运行回归校验', element: null }),
    true
  );
  assert.equal(rowClicked, true);

  let idleClicked = false;
  const idleBtn = {
    tagName: 'BUTTON',
    isConnected: true,
    closest: () => null,
    click: () => { idleClicked = true; }
  };
  const idleRoot = {
    getElementById: () => null,
    querySelector: sel => (sel === '[data-testid="idle-status-text"]' ? idleBtn : null),
    querySelectorAll: () => []
  };
  assert.equal(
    rules.openBackgroundTaskDetail(idleRoot, { id: 'idle-status-task-1', title: '1 task running', element: idleBtn }),
    true
  );
  assert.equal(idleClicked, true);
});
