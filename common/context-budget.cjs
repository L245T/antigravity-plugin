'use strict';

const conversationCache = new Map();
const conversationLastSavedAt = new Map();
const learnedLimitsMemory = new Map();
const LEARNED_LIMITS_STORAGE_KEY = 'agpa_context_model_limits_v1';
const MAX_LEARNED_LIMIT_ENTRIES = 64;
const MAX_STORED_CONVERSATIONS = 120;
const SAVE_THROTTLE_MS = 1500;

function getStorage(doc) {
  try {
    if (doc?.defaultView?.localStorage) return doc.defaultView.localStorage;
  } catch {}
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch {}
  return null;
}

function pruneStoredConversations(store) {
  if (!store || typeof store.length !== 'number' || typeof store.key !== 'function') return;
  const entries = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k || !k.startsWith('agpa_context_budget_')) continue;
    let updatedAt = 0;
    try {
      const raw = store.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Number.isFinite(parsed?.updatedAt)) updatedAt = parsed.updatedAt;
      }
    } catch {}
    entries.push({ key: k, updatedAt });
  }
  if (entries.length <= MAX_STORED_CONVERSATIONS) return;
  entries.sort((a, b) => a.updatedAt - b.updatedAt);
  const toEvict = entries.slice(0, entries.length - MAX_STORED_CONVERSATIONS);
  for (const item of toEvict) {
    try {
      store.removeItem(item.key);
    } catch {}
  }
}

function saveConversationState(convKey, data, storage, { throttle = false } = {}) {
  if (!convKey || !data) return false;
  const now = Date.now();
  if (throttle) {
    const last = conversationLastSavedAt.get(convKey) || 0;
    if (now - last < SAVE_THROTTLE_MS) return false;
  }
  try {
    const store = storage !== undefined ? storage : getStorage();
    if (store && typeof store.setItem === 'function') {
      const key = 'agpa_context_budget_' + convKey;
      store.setItem(key, JSON.stringify(data));
      conversationLastSavedAt.set(convKey, now);
      if (typeof store.length === 'number' && store.length > MAX_STORED_CONVERSATIONS + 10) {
        pruneStoredConversations(store);
      }
      return true;
    }
  } catch {}
  return false;
}

function loadConversationState(convKey, storage) {
  if (!convKey) return null;
  if (convKey === 'default') {
    try {
      const store = storage !== undefined ? storage : getStorage();
      store?.removeItem?.('agpa_context_budget_default');
    } catch {}
    return null;
  }
  try {
    const store = storage !== undefined ? storage : getStorage();
    if (store && typeof store.getItem === 'function') {
      const key = 'agpa_context_budget_' + convKey;
      const raw = store.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.apiTokens && parsed.transcriptTurns && parsed.maxTurns > parsed.transcriptTurns) {
            parsed.maxTurns = parsed.transcriptTurns + (parsed.pendingTurns || 0);
          }
          if (parsed.apiTokens && parsed.transcriptChars && parsed.maxChars > parsed.transcriptChars * 1.1) {
            parsed.maxChars = parsed.transcriptChars + (parsed.pendingChars || 0);
          }
          if (parsed.apiTokens && Array.isArray(parsed.images)) {
            const hasFileImages = parsed.images.some(([k]) => typeof k === 'string' && !k.startsWith('data:') && !k.startsWith('blob:'));
            if (hasFileImages) {
              parsed.images = parsed.images.filter(([k]) => typeof k === 'string' && !k.startsWith('data:') && !k.startsWith('blob:'));
              let sum = 0;
              for (const [, tok] of parsed.images) sum += (typeof tok === 'number' ? tok : 0);
              parsed.maxImageTokens = sum;
            }
          }
        }
        return parsed;
      }
    }
  } catch {}
  return null;
}

function clearConversationState(convKey, storage) {
  try {
    const store = storage !== undefined ? storage : getStorage();
    if (store && typeof store.removeItem === 'function') {
      if (convKey) {
        store.removeItem('agpa_context_budget_' + convKey);
      } else if (typeof store.length === 'number') {
        const toRemove = [];
        for (let i = 0; i < store.length; i++) {
          const k = store.key?.(i);
          if (k && k.startsWith('agpa_context_budget_')) toRemove.push(k);
        }
        for (const k of toRemove) store.removeItem(k);
      }
      return true;
    }
  } catch {}
  return false;
}

function hydrateFromTranscript(convKey, data, storage) {
  if (!convKey || !data) return false;
  const store = storage !== undefined ? storage : getStorage();
  let entry = conversationCache.get(convKey);
  if (!entry) {
    entry = {
      blocks: new Map(),
      images: new Map(),
      documents: new Map(),
      maxChars: 0,
      maxCodeChars: 0,
      maxTurns: 0,
      maxImageTokens: 0,
      maxDocTokens: 0,
      systemTokens: 1500,
      systemBaseline: null,
      apiTokens: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
      mtime: 0,
      pendingChars: 0,
      pendingCodeChars: 0,
      pendingTurns: 0,
      transcriptChars: 0,
      compactions: [],
      compactionHydrated: false,
    };
    conversationCache.set(convKey, entry);
  }

  if (Array.isArray(data.blocks)) {
    entry.blocks.clear();
    for (const [k, v] of data.blocks) {
      entry.blocks.set(k, typeof v === 'number' ? { length: v, codeChars: 0 } : v);
    }
  }

  if (Array.isArray(data.images)) {
    entry.images.clear();
    for (const [k, tokens] of data.images) {
      entry.images.set(k, tokens);
    }
  }

  entry.maxChars = data.maxChars || entry.maxChars || 0;
  entry.maxCodeChars = data.maxCodeChars || entry.maxCodeChars || 0;
  entry.maxTurns = data.maxTurns || entry.maxTurns || 0;
  entry.maxImageTokens = data.maxImageTokens || 0;
  if (data.apiTokens && typeof data.apiTokens === 'number') {
    entry.apiTokens = data.apiTokens;
  }
  entry.inputTokens = typeof data.inputTokens === 'number' ? data.inputTokens : (entry.inputTokens || 0);
  entry.cacheReadTokens = typeof data.cacheReadTokens === 'number' ? data.cacheReadTokens : (entry.cacheReadTokens || 0);
  entry.outputTokens = typeof data.outputTokens === 'number' ? data.outputTokens : (entry.outputTokens || 0);
  entry.steps = typeof data.steps === 'number' ? data.steps : (entry.steps || 0);
  entry.totalInputTokens = typeof data.totalInputTokens === 'number' ? data.totalInputTokens : (entry.totalInputTokens || 0);
  entry.totalCacheReadTokens = typeof data.totalCacheReadTokens === 'number' ? data.totalCacheReadTokens : (entry.totalCacheReadTokens || 0);
  entry.totalOutputTokens = typeof data.totalOutputTokens === 'number' ? data.totalOutputTokens : (entry.totalOutputTokens || 0);
  entry.totalTokens = typeof data.totalTokens === 'number' ? data.totalTokens : (entry.totalTokens || 0);
  entry.cacheHitRate = typeof data.cacheHitRate === 'number' ? data.cacheHitRate : (entry.cacheHitRate || 0);
  entry.estimatedCostUsd = typeof data.estimatedCostUsd === 'number' ? data.estimatedCostUsd : (entry.estimatedCostUsd || 0);
  entry.errorCount = typeof data.errorCount === 'number' ? data.errorCount : (entry.errorCount || 0);
  entry.latestModel = typeof data.latestModel === 'string' && data.latestModel ? data.latestModel : (entry.latestModel || '');
  entry.avgTokPerSec = typeof data.avgTokPerSec === 'number' ? data.avgTokPerSec : (entry.avgTokPerSec || 0);
  entry.peakTokPerSec = typeof data.peakTokPerSec === 'number' ? data.peakTokPerSec : (entry.peakTokPerSec || 0);
  entry.latestTokPerSec = typeof data.latestTokPerSec === 'number' ? data.latestTokPerSec : (entry.latestTokPerSec || 0);
  entry.modelDurationMs = typeof data.modelDurationMs === 'number' ? data.modelDurationMs : (entry.modelDurationMs || 0);
  entry.toolDurationMs = typeof data.toolDurationMs === 'number' ? data.toolDurationMs : (entry.toolDurationMs || 0);
  entry.throughputSeries = Array.isArray(data.throughputSeries) ? data.throughputSeries : (entry.throughputSeries || []);
  entry.turnThroughputSeries = Array.isArray(data.turnThroughputSeries) ? data.turnThroughputSeries : (entry.turnThroughputSeries || []);
  entry.turnDurations = Array.isArray(data.turnDurations) ? data.turnDurations : (entry.turnDurations || []);
  entry.mtime = typeof data.mtime === 'number' ? data.mtime : (entry.mtime || 0);
  entry.pendingChars = data.pendingChars || 0;
  entry.pendingCodeChars = data.pendingCodeChars || 0;
  entry.pendingTurns = data.pendingTurns || 0;
  entry.transcriptChars = data.maxChars || entry.maxChars || 0;
  entry.transcriptCodeChars = data.maxCodeChars || entry.maxCodeChars || 0;
  entry.transcriptTurns = data.maxTurns || entry.maxTurns || 0;
  if (Array.isArray(data.compactions)) {
    entry.compactions = data.compactions;
    entry.compactionHydrated = true;
  } else if (!Array.isArray(entry.compactions)) {
    entry.compactions = [];
  }
  entry.updatedAt = Date.now();

  saveConversationState(convKey, {
    blocks: Array.from(entry.blocks.entries()),
    images: Array.from(entry.images.entries()),
    documents: Array.from(entry.documents.entries()),
    maxChars: entry.maxChars,
    maxCodeChars: entry.maxCodeChars,
    maxTurns: entry.maxTurns,
    maxImageTokens: entry.maxImageTokens,
    maxDocTokens: entry.maxDocTokens,
    systemTokens: entry.systemTokens,
    systemBaseline: entry.systemBaseline,
    apiTokens: entry.apiTokens || null,
    inputTokens: entry.inputTokens || 0,
    cacheReadTokens: entry.cacheReadTokens || 0,
    outputTokens: entry.outputTokens || 0,
    steps: entry.steps || 0,
    totalInputTokens: entry.totalInputTokens || 0,
    totalCacheReadTokens: entry.totalCacheReadTokens || 0,
    totalOutputTokens: entry.totalOutputTokens || 0,
    totalTokens: entry.totalTokens || 0,
    cacheHitRate: entry.cacheHitRate || 0,
    estimatedCostUsd: entry.estimatedCostUsd || 0,
    errorCount: entry.errorCount || 0,
    latestModel: entry.latestModel || '',
    avgTokPerSec: entry.avgTokPerSec || 0,
    peakTokPerSec: entry.peakTokPerSec || 0,
    latestTokPerSec: entry.latestTokPerSec || 0,
    modelDurationMs: entry.modelDurationMs || 0,
    toolDurationMs: entry.toolDurationMs || 0,
    throughputSeries: entry.throughputSeries || [],
    turnThroughputSeries: entry.turnThroughputSeries || [],
    turnDurations: entry.turnDurations || [],
    mtime: entry.mtime || 0,
    pendingChars: entry.pendingChars || 0,
    pendingCodeChars: entry.pendingCodeChars || 0,
    pendingTurns: entry.pendingTurns || 0,
    transcriptChars: entry.transcriptChars || 0,
    transcriptTurns: entry.transcriptTurns || 0,
    compactions: entry.compactions,
    compactionHydrated: Boolean(entry.compactionHydrated),
    ceiling: entry.ceiling,
    modelName: entry.modelName,
    updatedAt: entry.updatedAt
  }, store);

  return true;
}

function estimateImageTokens(width, height, modelFamilyOrName = '') {
  let w = Math.max(0, Number(width) || 0);
  let h = Math.max(0, Number(height) || 0);
  if (w === 0 || h === 0) return 0;
  if (w <= 40 && h <= 40) return 0;

  const model = String(modelFamilyOrName || '').toLowerCase();
  // 1. Google Gemini (Flash, Carbon, Argon, Neon, Hydrogen, Helium, Pro): 258 tokens per image/tile
  if (model.includes('gemini') || model.includes('carbon') || model.includes('argon') || model.includes('neon') || model.includes('hydrogen') || model.includes('helium')) {
    return 258;
  }

  // 2. Anthropic Claude: (width * height) / 750 (with max 1568px bounding constraint)
  if (model.includes('claude') || model.includes('sonnet') || model.includes('opus')) {
    let cw = w;
    let ch = h;
    const maxSide = Math.max(cw, ch);
    if (maxSide > 1568) {
      const scale = 1568 / maxSide;
      cw = Math.round(cw * scale);
      ch = Math.round(ch * scale);
    }
    const claudeTokens = Math.round((cw * ch) / 750);
    return Math.max(258, claudeTokens);
  }

  // 3. OpenAI / Default (Tile based 512x512)
  if (w <= 512 && h <= 512) return 255;

  if (w > 2048 || h > 2048) {
    const scale = 2048 / Math.max(w, h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const minSide = Math.min(w, h);
  if (minSide > 768) {
    const scale = 768 / minSide;
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const tilesX = Math.ceil(w / 512);
  const tilesY = Math.ceil(h / 512);
  return 85 + (tilesX * tilesY * 170);
}

function estimateAttachmentTokens(meta = {}) {
  const name = String(meta.name || '').toLowerCase();
  const pages = Math.max(0, Number(meta.pages) || 0);
  const sizeKb = Math.max(0, Number(meta.sizeKb) || 0);

  // Ignore image extensions, handled by estimateImageTokens
  if (/\.(png|jpe?g|webp|gif|svg|bmp|ico)\b/i.test(name)) return 0;

  // PDF handling (multimodal vision rate per page: 258 tokens/page)
  if (/\.pdf\b/i.test(name)) {
    if (pages > 0) return pages * 258;
    if (sizeKb > 0) {
      const estimatedPages = Math.min(100, Math.max(1, Math.round(sizeKb / 60)));
      return estimatedPages * 258;
    }
    return 774; // default ~3 pages
  }

  // Text-based documents (CSV, JSON, TXT, LOG, MD, PY, JS, HTML, etc.)
  if (sizeKb > 0) {
    if (/\.(csv|tsv|json|txt|log|md|py|js|ts|html|xml|yaml|yml|sh)\b/i.test(name)) {
      return Math.round((sizeKb * 1024) / 4);
    }
    // Generic documents (DOCX, XLSX, etc.): compressed format
    return Math.min(15000, Math.max(258, Math.round((sizeKb * 1024) / 8)));
  }

  if (pages > 0) return pages * 258;
  return 500;
}

function parseAttachmentInfo(el) {
  if (!el) return null;
  const text = el.textContent || '';
  const attrName = el.getAttribute?.('data-filename') || el.getAttribute?.('title') || el.getAttribute?.('aria-label') || '';
  const nameEl = el.querySelector?.('[data-testid*="name"], [class*="name"], [class*="filename"], [class*="title"]');
  const rawName = (nameEl ? nameEl.textContent : attrName).trim();
  const fileMatch = (rawName || text).match(/\b([\w\-.]+\.[a-zA-Z0-9]{1,8})\b/);
  const name = fileMatch ? fileMatch[1] : (rawName || text.slice(0, 40).trim());

  if (/\.(png|jpe?g|webp|gif|svg|bmp|ico)$/i.test(name)) return null;

  const pageMatch = text.match(/\b(\d+)\s*(?:pages?|pagine?|pag\.|p\.)\b/i);
  const pages = pageMatch ? parseInt(pageMatch[1], 10) : 0;

  const sizeMatch = text.match(/\b([\d.]+)\s*(KB|MB)\b/i);
  let sizeKb = 0;
  if (sizeMatch) {
    const val = parseFloat(sizeMatch[1]);
    sizeKb = sizeMatch[2].toUpperCase() === 'MB' ? val * 1024 : val;
  }

  const tokens = estimateAttachmentTokens({ name, pages, sizeKb });
  const key = `doc:${name}:${pages}p:${sizeKb}kb`;
  return { key, name, pages, sizeKb, tokens };
}

function collectAttachments(doc) {
  const attachments = [];
  if (!doc) return attachments;
  const root = doc.querySelector?.('[data-testid=autoscroll-viewport]') || doc.querySelector?.('[data-testid=conversation-view]') || doc.body || doc;
  if (!root) return attachments;

  const selector = '[data-testid*="attachment"], [data-testid*="file-pill"], [data-testid*="document"], [class*="attachment"], [class*="file-chip"], [class*="file-card"], [class*="document-chip"], a[download]';
  const nodes = (root.querySelectorAll ? root.querySelectorAll(selector) : (doc.querySelectorAll ? doc.querySelectorAll(selector) : [])) || [];

  const seen = new Set();
  for (const node of nodes) {
    if (node.closest?.('[data-agpa-context-ui], [data-agpa-team-ui]')) continue;
    if (node.parentElement?.closest?.('[data-testid*="attachment"], [class*="attachment"], [class*="file-chip"], [class*="document-chip"]')) continue;
    const info = parseAttachmentInfo(node);
    if (info && info.tokens > 0 && !seen.has(info.key)) {
      seen.add(info.key);
      attachments.push(info);
    }
  }
  return attachments;
}

function parseToolCountFromText(text) {
  if (!text) return 0;
  const match = text.match(/\b(\d+)\s*(?:active\s+)?tools?\b/i) || text.match(/\btools?:\s*(\d+)\b/i);
  return match ? parseInt(match[1], 10) : 0;
}

function parseMcpCountFromText(text) {
  if (!text) return 0;
  const match = text.match(/\b(\d+)\s*mcp(?:\s+servers?)?\b/i) || text.match(/\bmcp(?:\s+servers?)?:\s*(\d+)\b/i);
  return match ? parseInt(match[1], 10) : 0;
}

function parseRuleCountFromText(text) {
  if (!text) return 0;
  const match = text.match(/\b(\d+)\s*(?:workspace\s+)?rules?\b/i) ||
                text.match(/\brules?:\s*(\d+)\b/i) ||
                text.match(/\b(\d+)\s*(?:custom\s+)?instructions?\b/i);
  return match ? parseInt(match[1], 10) : 0;
}

function estimateSystemBaseline(doc = document) {
  if (!doc) return { toolsCount: 0, mcpCount: 0, rulesCount: 0, baseTokens: 0, toolTokens: 0, ruleTokens: 0, tokens: 0 };

  const root = doc.body || doc;

  let toolsCount = 0;
  let mcpCount = 0;
  let rulesCount = 0;

  // 1. Scan control containers (composer, footer, toolbars)
  const controlContainers = root.querySelectorAll?.('.surface-composer, [data-testid*="composer"], [data-testid*="footer"], [data-testid*="toolbar"], [class*="toolbar"]') || [];
  for (const c of controlContainers) {
    if (c.closest?.('[data-agpa-context-ui], [data-agpa-team-ui]')) continue;
    const txt = c.textContent || '';
    const tc = parseToolCountFromText(txt);
    if (tc > toolsCount) toolsCount = tc;
    const mc = parseMcpCountFromText(txt);
    if (mc > mcpCount) mcpCount = mc;
    const rc = parseRuleCountFromText(txt);
    if (rc > rulesCount) rulesCount = rc;
  }

  // 2. Scan individual tool nodes
  const toolNodes = root.querySelectorAll?.(
    '[data-testid*="tool-item"], [data-testid*="mcp-tool"], [data-testid*="agent-tool"], [class*="tool-item"], [class*="tool-chip"], [class*="mcp-tool"]'
  ) || [];
  let domToolCount = 0;
  for (const node of toolNodes) {
    if (node.closest?.('[data-agpa-context-ui], [data-agpa-team-ui]')) continue;
    domToolCount++;
  }
  if (domToolCount > toolsCount) toolsCount = domToolCount;

  // 3. Scan MCP servers
  const mcpNodes = root.querySelectorAll?.(
    '[data-testid*="mcp-server"], [data-testid*="mcp-entry"], [class*="mcp-server"], [class*="mcp-entry"]'
  ) || [];
  let domMcpCount = 0;
  for (const node of mcpNodes) {
    if (node.closest?.('[data-agpa-context-ui], [data-agpa-team-ui]')) continue;
    domMcpCount++;
  }
  if (domMcpCount > mcpCount) mcpCount = domMcpCount;

  // 4. Scan rules
  const ruleNodes = root.querySelectorAll?.(
    '[data-testid*="rule-item"], [data-testid*="rule-chip"], [data-testid*="workspace-rule"], [class*="rule-item"], [class*="rule-chip"], [class*="instruction-pill"]'
  ) || [];
  let domRuleCount = 0;
  for (const node of ruleNodes) {
    if (node.closest?.('[data-agpa-context-ui], [data-agpa-team-ui]')) continue;
    domRuleCount++;
  }
  if (domRuleCount > rulesCount) rulesCount = domRuleCount;

  const hasSystemSignal = toolsCount > 0 || mcpCount > 0 || rulesCount > 0 || Boolean(
    root.querySelector?.('[data-testid*="system"], [data-testid*="agent-mode"], [data-testid*="agent-status"]')
  );

  if (!hasSystemSignal) {
    return { toolsCount: 0, mcpCount: 0, rulesCount: 0, baseTokens: 0, toolTokens: 0, ruleTokens: 0, tokens: 0 };
  }

  const baseTokens = 1500;
  const toolTokens = toolsCount > 0 ? (toolsCount * 180) : (mcpCount * 600);
  const ruleTokens = rulesCount * 350;
  const totalTokens = Math.min(25000, baseTokens + toolTokens + ruleTokens);

  return {
    toolsCount,
    mcpCount,
    rulesCount,
    baseTokens,
    toolTokens,
    ruleTokens,
    tokens: totalTokens
  };
}

function normalizeEffortLevel(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[()[\]]/g, '')
    .replace(/\s+/g, ' ');
  if (!clean) return '';
  if (clean === 'extra high' || clean === 'exhigh' || clean === 'xhigh') return 'xhigh';
  if (clean === 'extra') return 'extra';
  if (clean === 'minimal' || clean === 'min') return 'minimal';
  if (clean === 'low' || clean === 'medium' || clean === 'high' || clean === 'max' || clean === 'thinking' || clean === 'off' || clean === 'none') {
    return clean;
  }
  return '';
}

function parseContextWindowOptionTokens(text) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  const match = clean.match(/\b(\d+(?:\.\d+)?)\s*([kKmM])\b/);
  if (!match) return null;
  const parsed = parseCompactTokenNumber(match[1], match[2]);
  return parsed !== null && parsed >= 10000 ? parsed : null;
}

function normalizeContextWindowOption(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return clean;
}

function parseModelEffortIdentity(rawName, contextWindowAttr = '') {
  const cleanName = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!cleanName) {
    return { name: '', baseModel: '', effort: '', modelEffortKey: '' };
  }
  let working = cleanName;
  let optionText = normalizeContextWindowOption(contextWindowAttr);

  // Strip Antigravity's " · <contextWindowOption>" suffix (e.g. "Gemini 4 Neon High · 512K")
  const dotMatch = working.match(/\s*[·•]\s*([^·•]+)$/);
  if (dotMatch) {
    const trailing = dotMatch[1].trim();
    const normTrailing = normalizeContextWindowOption(trailing);
    if (
      (optionText && normTrailing === optionText) ||
      parseContextWindowOptionTokens(trailing) !== null ||
      /^(?:standard|default|extended|long|short|max)$/i.test(trailing)
    ) {
      if (!optionText) optionText = normTrailing;
      working = working.slice(0, dotMatch.index).trim();
    }
  }

  const withoutCap = working
    .replace(/\s*[([]?\d+(?:\.\d+)?\s*[km][)\]]?\s*$/i, '')
    .trim();
  const effortSuffixRe = /\s+(?:\((extra\s+high|exhigh|xhigh|extra|thinking|minimal|low|medium|high|max|off|none)\)|(extra\s+high|exhigh|xhigh|extra|thinking|minimal|low|medium|high|max|off|none))$/i;
  const match = withoutCap.match(effortSuffixRe);
  const effort = match ? normalizeEffortLevel(match[1] || match[2]) : '';
  const baseModel = match ? withoutCap.slice(0, match.index).trim() : withoutCap;
  const baseKey = baseModel.toLowerCase();
  const coreKey = baseKey ? (effort ? `${baseKey}|${effort}` : baseKey) : '';
  const modelEffortKey = coreKey
    ? (optionText ? `${coreKey}|cw:${optionText}` : coreKey)
    : '';
  return {
    name: cleanName,
    baseModel,
    effort,
    modelEffortKey,
    ...(optionText ? { contextWindowOption: optionText } : {}),
  };
}

function loadLearnedModelLimits(storage) {
  const merged = new Map(learnedLimitsMemory);
  try {
    const store = storage !== undefined ? storage : getStorage();
    const raw = store?.getItem?.(LEARNED_LIMITS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === 'object') merged.set(k, v);
        }
      }
    }
  } catch {}
  return merged;
}

function recordModelLimits(modelEffortKey, limits = {}, storage) {
  if (!modelEffortKey || !limits || typeof limits !== 'object') return false;
  const ceiling = Number.isFinite(limits.ceiling) && limits.ceiling >= 10000 ? Math.round(limits.ceiling) : null;
  const compactionThreshold =
    Number.isFinite(limits.compactionThreshold) && limits.compactionThreshold >= 10000
      ? Math.round(limits.compactionThreshold)
      : null;
  if (!ceiling && !compactionThreshold) return false;
  const map = loadLearnedModelLimits(storage);
  const prev = map.get(modelEffortKey) || {};
  const next = {
    ceiling: ceiling ?? prev.ceiling ?? null,
    compactionThreshold: compactionThreshold ?? prev.compactionThreshold ?? null,
    updatedAt: Date.now(),
  };
  if (
    prev.ceiling === next.ceiling &&
    prev.compactionThreshold === next.compactionThreshold
  ) {
    learnedLimitsMemory.set(modelEffortKey, next);
    return false;
  }
  map.set(modelEffortKey, next);
  learnedLimitsMemory.set(modelEffortKey, next);
  if (map.size > MAX_LEARNED_LIMIT_ENTRIES) {
    const sorted = [...map.entries()].sort((a, b) => (a[1]?.updatedAt || 0) - (b[1]?.updatedAt || 0));
    while (sorted.length > MAX_LEARNED_LIMIT_ENTRIES) {
      const [oldestKey] = sorted.shift();
      map.delete(oldestKey);
      learnedLimitsMemory.delete(oldestKey);
    }
  }
  try {
    const store = storage !== undefined ? storage : getStorage();
    store?.setItem?.(LEARNED_LIMITS_STORAGE_KEY, JSON.stringify(Object.fromEntries(map.entries())));
  } catch {}
  return true;
}

function lookupLearnedModelLimits(modelEffortKey, storage) {
  if (!modelEffortKey) return null;
  const map = loadLearnedModelLimits(storage);
  return map.get(modelEffortKey) || null;
}

function parseCompactTokenNumber(numStr, unitStr = '') {
  const cleanNum = String(numStr || '').replace(/,/g, '');
  const val = parseFloat(cleanNum);
  if (!Number.isFinite(val) || val < 0) return null;
  const unit = String(unitStr || '').trim().toLowerCase();
  if (unit === 'm') return Math.round(val * 1000000);
  if (unit === 'k') return Math.round(val * 1000);
  return Math.round(val);
}

function parseNativeIndicatorText(text) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return null;
  const out = {};
  const pairMatch = clean.match(
    /(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?\s*(?:\/|\bof\b)\s*(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/,
  );
  if (pairMatch) {
    const used = parseCompactTokenNumber(pairMatch[1], pairMatch[2]);
    const limit = parseCompactTokenNumber(pairMatch[3], pairMatch[4]);
    if (used !== null && limit !== null && limit >= 10000) {
      out.usedTokens = used;
      if (/compact|压缩|壓縮/i.test(clean)) {
        out.compactionThreshold = limit;
      } else {
        out.ceiling = limit;
      }
    }
  }
  const pctMatch = clean.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const pct = parseFloat(pctMatch[1]);
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
      out.percentage = pct;
    }
  }
  return Object.keys(out).length ? out : null;
}

function sumToolTokensValue(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  if (Array.isArray(raw)) {
    let total = 0;
    for (const item of raw) {
      if (typeof item === 'number' && Number.isFinite(item) && item > 0) total += item;
      else if (item && typeof item === 'object') {
        const n = Number(item.tokens ?? item.tokenCount ?? item.token_count ?? item.count ?? 0);
        if (Number.isFinite(n) && n > 0) total += n;
      }
    }
    return total > 0 ? Math.round(total) : 0;
  }
  return 0;
}

function computeInstructionTokensFromGroups(tokenGroups, usedTokens) {
  if (!Array.isArray(tokenGroups) || !tokenGroups.length || !(usedTokens > 0)) return null;
  let chatTokens = 0;
  let hasGroup = false;
  for (const g of tokenGroups) {
    if (!g || typeof g !== 'object') continue;
    const n = Number(g.numTokens ?? g.num_tokens ?? g.tokens ?? 0);
    if (!Number.isFinite(n) || n <= 0) continue;
    hasGroup = true;
    const type = g.type;
    if (
      type === 7 ||
      type === 'CHAT_MESSAGES' ||
      type === 'TOKEN_TYPE_CHAT_MESSAGES' ||
      (typeof g.name === 'string' && /^(?:chat|conversation|messages)$/i.test(g.name.trim()))
    ) {
      chatTokens += n;
    }
  }
  if (!hasGroup) return null;
  const clampedChat = Math.min(chatTokens, usedTokens);
  const instructions = Math.max(0, Math.round(usedTokens - clampedChat));
  return instructions > 0 ? instructions : null;
}

function computeInstructionBreakdownFromGroups(tokenGroups) {
  if (!Array.isArray(tokenGroups) || !tokenGroups.length) return null;
  let baseTokens = 0;
  let toolTokens = 0;
  let ruleTokens = 0;
  let hasBreakdown = false;
  for (const g of tokenGroups) {
    if (!g || typeof g !== 'object') continue;
    const n = Number(g.numTokens ?? g.num_tokens ?? g.tokens ?? 0);
    if (!Number.isFinite(n) || n <= 0) continue;
    const type = g.type;
    const typeStr = typeof type === 'string' ? type.trim() : '';
    const nameStr = typeof g.name === 'string' ? g.name.trim() : '';
    const label = `${typeStr} ${nameStr}`.trim();
    if (
      type === 7 ||
      typeStr === 'CHAT_MESSAGES' ||
      typeStr === 'TOKEN_TYPE_CHAT_MESSAGES' ||
      /^(?:chat|conversation|messages)$/i.test(nameStr)
    ) {
      continue;
    }
    hasBreakdown = true;
    if (
      type === 2 ||
      type === 3 ||
      /(?:tool|mcp|function|declaration)/i.test(label)
    ) {
      toolTokens += n;
    } else if (
      type === 4 ||
      type === 5 ||
      type === 6 ||
      /(?:rule|skill|workflow|memory|user_rule|workspace|guideline)/i.test(label)
    ) {
      ruleTokens += n;
    } else {
      baseTokens += n;
    }
  }
  if (!hasBreakdown) return null;
  const base = Math.round(baseTokens);
  const tools = Math.round(toolTokens);
  const rules = Math.round(ruleTokens);
  const total = base + tools + rules;
  if (!(total > 0)) return null;
  return {
    toolsCount: 0,
    mcpCount: 0,
    rulesCount: 0,
    baseTokens: base,
    toolTokens: tools,
    ruleTokens: rules,
    tokens: total,
    source: 'native',
  };
}

function extractUsageFromObject(obj, depth = 0, seen = new Set()) {
  if (!obj || typeof obj !== 'object' || depth > 6 || seen.has(obj)) return null;
  seen.add(obj);

  // Unwrap Antigravity AgentStateProvider (has getState + event/provider markers)
  if (
    depth <= 3 &&
    typeof obj.getState === 'function' &&
    ('onDidChange' in obj || 'requestPageUpdate' in obj || 'setState' in obj)
  ) {
    try {
      const state = obj.getState();
      if (state && typeof state === 'object') {
        const extracted = extractUsageFromObject(state, depth + 1, seen);
        if (extracted) return extracted;
      }
    } catch {}
  }

  // Unwrap nested contextWindowUsage / context_window_usage / Lyd summary wrapper first
  const nestedUsage =
    obj.contextWindowUsage ||
    obj.context_window_usage ||
    obj.contextUsage ||
    obj.context_usage ||
    obj.summary;
  if (nestedUsage && typeof nestedUsage === 'object') {
    const extracted = extractUsageFromObject(nestedUsage, depth + 1, seen);
    if (extracted) return extracted;
  }

  // Unwrap React element props (e.g. Popover -> Nyd({ summary })) even while popover is closed
  if (obj.$$typeof && obj.props && typeof obj.props === 'object' && depth <= 4) {
    if (obj.props.summary && typeof obj.props.summary === 'object') {
      const extracted = extractUsageFromObject(obj.props.summary, depth + 1, seen);
      if (extracted) return extracted;
    }
    const children = obj.props.children;
    if (Array.isArray(children)) {
      const limit = Math.min(children.length, 6);
      for (let i = 0; i < limit; i++) {
        const child = children[i];
        if (child && typeof child === 'object') {
          const extracted = extractUsageFromObject(child, depth + 1, seen);
          if (extracted) return extracted;
        }
      }
    } else if (children && typeof children === 'object') {
      const extracted = extractUsageFromObject(children, depth + 1, seen);
      if (extracted) return extracted;
    }
  }

  const pickPos = (...keys) => {
    for (const k of keys) {
      const v = Number(obj[k]);
      if (Number.isFinite(v) && v > 0) return Math.round(v);
    }
    return null;
  };

  const usedTokens = pickPos(
    'estimatedTokensUsed',
    'estimated_tokens_used',
    'usedTokens',
    'used_tokens',
    'totalTokens',
    'total_tokens',
    'tokensUsed',
    'tokens_used',
    'currentTokens',
    'current_tokens',
    'tokenCount',
    'token_count',
    'contextTokens',
    'context_tokens',
    'used',
  );
  const maxContextTokens = pickPos(
    'maxContextTokens',
    'max_context_tokens',
    'maxTotalTokens',
    'max_total_tokens',
    'contextWindowSize',
    'context_window_size',
    'contextWindowTokens',
    'context_window_tokens',
    'contextLimit',
    'context_limit',
    'tokenLimit',
    'token_limit',
    'contextWindow',
    'context_window',
    'effectiveLimit',
    'effective_limit',
    'maxTokens',
    'max_tokens',
    'windowSize',
    'window_size',
    'capacity',
    'limit',
    'budget',
  );
  const compactionThreshold = pickPos(
    'compactionThreshold',
    'compaction_threshold',
    'autoCompactThreshold',
    'auto_compact_threshold',
  );
  const rawSystemTokens = pickPos(
    'instructionTokens',
    'instruction_tokens',
    'systemTokens',
    'system_tokens',
    'instructionsTokens',
    'instructions_tokens',
    'systemPromptTokens',
    'system_prompt_tokens',
    'overheadTokens',
    'overhead_tokens',
    'instructions',
  );
  const freeTokens = pickPos('freeTokens', 'free_tokens', 'remainingTokens', 'remaining_tokens', 'free');
  const toolTokensSum = sumToolTokensValue(obj.toolTokens ?? obj.tool_tokens);
  const rawTokenGroups = obj.tokenGroups ?? obj.token_groups;
  const groupBreakdown = computeInstructionBreakdownFromGroups(rawTokenGroups);
  const groupInstructionTokens =
    rawSystemTokens === null && toolTokensSum === 0
      ? (computeInstructionTokensFromGroups(rawTokenGroups, usedTokens) ?? (groupBreakdown ? groupBreakdown.tokens : null))
      : null;
  const systemTokens =
    rawSystemTokens !== null || toolTokensSum > 0
      ? (rawSystemTokens || 0) + toolTokensSum
      : groupInstructionTokens;
  const systemBreakdown =
    groupBreakdown ||
    (rawSystemTokens !== null && toolTokensSum > 0
      ? {
          toolsCount: 0,
          mcpCount: 0,
          rulesCount: 0,
          baseTokens: rawSystemTokens,
          toolTokens: toolTokensSum,
          ruleTokens: 0,
          tokens: rawSystemTokens + toolTokensSum,
          source: 'native',
        }
      : null);
  const derivedLimit =
    maxContextTokens === null && usedTokens !== null && freeTokens !== null && usedTokens + freeTokens >= 10000
      ? usedTokens + freeTokens
      : null;
  const resolvedLimit = maxContextTokens ?? derivedLimit;
  const rawStepIdx = obj.lastStepIndex ?? obj.last_step_index;
  const lastStepIndex =
    rawStepIdx !== undefined && rawStepIdx !== null && Number.isFinite(Number(rawStepIdx))
      ? Number(rawStepIdx)
      : null;

  const hasSignal =
    usedTokens !== null ||
    (resolvedLimit !== null && resolvedLimit >= 10000) ||
    (compactionThreshold !== null && compactionThreshold >= 10000);

  if (hasSignal) {
    return {
      ...(usedTokens !== null ? { usedTokens } : {}),
      ...(resolvedLimit !== null && resolvedLimit >= 10000 ? { ceiling: resolvedLimit } : {}),
      ...(compactionThreshold !== null && compactionThreshold >= 10000 ? { compactionThreshold } : {}),
      ...(systemTokens !== null && systemTokens > 0 ? { systemTokens } : {}),
      ...(systemBreakdown ? { systemBreakdown } : {}),
      ...(lastStepIndex !== null ? { lastStepIndex } : {}),
    };
  }
  return null;
}

function getModelItemLabel(candidate) {
  if (!candidate || typeof candidate !== 'object') return '';
  return String(
    candidate.displayName ||
      candidate.display_name ||
      candidate.label ||
      candidate.name ||
      candidate.modelId ||
      candidate.model_id ||
      candidate.id ||
      '',
  ).trim();
}

function modelMatchesIdentity(candidate, identity) {
  if (!candidate || typeof candidate !== 'object' || !identity?.baseModel) return false;
  const rawLabel = getModelItemLabel(candidate).toLowerCase();
  if (!rawLabel) return false;
  const slugLabel = rawLabel.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const base = identity.baseModel.toLowerCase();
  if (!slugLabel.includes(base) && !base.includes(slugLabel)) {
    return false;
  }
  if (!identity.effort) return true;
  const candEffort = normalizeEffortLevel(
    candidate.effort ||
      candidate.thinkingEffort ||
      candidate.thinking_effort ||
      candidate.reasoningEffort ||
      candidate.reasoning_effort ||
      parseModelEffortIdentity(slugLabel).effort,
  );
  if (candEffort) return candEffort === identity.effort;
  return slugLabel.includes(identity.effort);
}

function extractOptionLimitsFromModelItem(item, identity = null) {
  const options = item?.contextWindowOptions || item?.context_window_options;
  if (!Array.isArray(options) || !options.length) return null;
  if (identity?.contextWindowOption) {
    const matched = options.find(
      (opt) => normalizeContextWindowOption(opt?.name) === identity.contextWindowOption,
    );
    if (matched) {
      const tokens =
        parseContextWindowOptionTokens(matched.name) ||
        parseContextWindowOptionTokens(matched.description);
      if (tokens) return { ceiling: tokens };
    }
  }
  if (options.length === 1) {
    const tokens =
      parseContextWindowOptionTokens(options[0]?.name) ||
      parseContextWindowOptionTokens(options[0]?.description);
    if (tokens) return { ceiling: tokens };
  }
  return null;
}

function harvestCatalogModelLimits(container, storage, depth = 0, seen = new Set()) {
  if (!container || typeof container !== 'object' || depth > 8 || seen.has(container)) {
    return 0;
  }
  seen.add(container);
  let count = 0;
  if (Array.isArray(container)) {
    for (const item of container) {
      if (!item || typeof item !== 'object') continue;
      const rawLabel = getModelItemLabel(item);
      if (!rawLabel) continue;
      const cleanLabel = rawLabel.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
      const baseIdentity = parseModelEffortIdentity(cleanLabel);
      const explicitEffort = normalizeEffortLevel(
        item.effort ||
          item.thinkingEffort ||
          item.thinking_effort ||
          item.reasoningEffort ||
          item.reasoning_effort,
      );
      const effectiveEffort = explicitEffort || baseIdentity.effort;
      const keyBase = baseIdentity.baseModel.toLowerCase();
      const modelKey = keyBase ? (effectiveEffort ? `${keyBase}|${effectiveEffort}` : keyBase) : '';
      if (modelKey) {
        const usage = extractUsageFromObject(item, 0);
        if (usage && (usage.ceiling || usage.compactionThreshold)) {
          recordModelLimits(
            modelKey,
            {
              ceiling: usage.ceiling,
              compactionThreshold: usage.compactionThreshold,
            },
            storage,
          );
          count++;
        }
        const options = item.contextWindowOptions || item.context_window_options;
        if (Array.isArray(options) && options.length) {
          for (const opt of options) {
            if (!opt || typeof opt !== 'object') continue;
            const optKey = normalizeContextWindowOption(opt.name);
            const tokens =
              parseContextWindowOptionTokens(opt.name) ||
              parseContextWindowOptionTokens(opt.description);
            if (tokens && optKey) {
              recordModelLimits(`${modelKey}|cw:${optKey}`, { ceiling: tokens }, storage);
              count++;
              if (options.length === 1) {
                recordModelLimits(modelKey, { ceiling: tokens }, storage);
              }
            }
          }
        }
      }
    }
    return count;
  }

  for (const key of [
    'userStatus',
    'cascadeModelConfigData',
    'clientModelConfigs',
    'visibleModelConfigs',
    'availableModels',
    'available_models',
    'models',
    'modelConfigs',
    'model_configs',
    'queries',
    'data',
  ]) {
    const child = container[key];
    if (!child || typeof child !== 'object') continue;
    if (key === 'queries') {
      for (const q of Object.values(child)) {
        count += harvestCatalogModelLimits(q, storage, depth + 1, seen);
      }
    } else {
      count += harvestCatalogModelLimits(child, storage, depth + 1, seen);
    }
  }
  return count;
}

function extractModelCatalogLimits(container, identity, depth = 0, seen = new Set()) {
  if (!container || typeof container !== 'object' || depth > 8 || seen.has(container)) {
    return null;
  }
  seen.add(container);
  if (Array.isArray(container)) {
    let baseFallback = null;
    for (const item of container) {
      if (!item || typeof item !== 'object') continue;
      if (modelMatchesIdentity(item, identity)) {
        const optHit = extractOptionLimitsFromModelItem(item, identity);
        if (optHit) return optHit;
        const usage = extractUsageFromObject(item, 0);
        if (usage && (usage.ceiling || usage.compactionThreshold)) {
          return {
            ...(usage.ceiling ? { ceiling: usage.ceiling } : {}),
            ...(usage.compactionThreshold ? { compactionThreshold: usage.compactionThreshold } : {}),
          };
        }
      } else if (
        !baseFallback &&
        identity?.effort &&
        modelMatchesIdentity(item, { ...identity, effort: '' })
      ) {
        const optHit = extractOptionLimitsFromModelItem(item, identity);
        if (optHit) {
          baseFallback = optHit;
        } else {
          const usage = extractUsageFromObject(item, 0);
          if (usage && (usage.ceiling || usage.compactionThreshold)) {
            baseFallback = {
              ...(usage.ceiling ? { ceiling: usage.ceiling } : {}),
              ...(usage.compactionThreshold ? { compactionThreshold: usage.compactionThreshold } : {}),
            };
          }
        }
      }
    }
    return baseFallback;
  }
  for (const key of [
    'userStatus',
    'cascadeModelConfigData',
    'clientModelConfigs',
    'visibleModelConfigs',
    'availableModels',
    'available_models',
    'models',
    'modelConfigs',
    'model_configs',
    'queries',
    'data',
  ]) {
    const child = container[key];
    if (!child || typeof child !== 'object') continue;
    if (key === 'queries') {
      for (const q of Object.values(child)) {
        const hit = extractModelCatalogLimits(q, identity, depth + 1, seen);
        if (hit) return hit;
      }
    } else {
      const hit = extractModelCatalogLimits(child, identity, depth + 1, seen);
      if (hit) return hit;
    }
  }
  return null;
}

function extractReduxUsage(state, convId = '', depth = 0, seen = new Set()) {
  if (!state || typeof state !== 'object' || depth > 8 || seen.has(state)) return null;
  seen.add(state);

  const direct = extractUsageFromObject(state, 0);
  if (direct) return direct;

  if (state.queries && typeof state.queries === 'object') {
    const entries = Object.entries(state.queries);
    // Prefer queries matching the active conversation ID first
    if (convId) {
      for (const [qKey, qVal] of entries) {
        if (!qVal || typeof qVal !== 'object') continue;
        if (!qKey.includes(convId)) continue;
        const hit = extractReduxUsage(qVal.data || qVal, convId, depth + 1, seen);
        if (hit) return hit;
      }
    }
    for (const [, qVal] of entries) {
      if (!qVal || typeof qVal !== 'object') continue;
      const hit = extractReduxUsage(qVal.data || qVal, convId, depth + 1, seen);
      if (hit) return hit;
    }
  }

  for (const [k, v] of Object.entries(state)) {
    if (!v || typeof v !== 'object') continue;
    if (
      depth === 0 &&
      !/context|conversation|cascade|trajectory|session|agent|api|query|rtk/i.test(k) &&
      !v.queries
    ) {
      continue;
    }
    if (
      depth > 0 &&
      !/context|conversation|cascade|trajectory|session|agent|data|state|result/i.test(k) &&
      !(convId && k === convId)
    ) {
      continue;
    }
    const hit = extractReduxUsage(v, convId, depth + 1, seen);
    if (hit) return hit;
  }
  return null;
}

function readTrajectoriesProviderUsage(providerCtx, convId = '', storage = undefined, harvestAll = false) {
  if (!providerCtx || typeof providerCtx !== 'object') return null;
  let activeUsage = null;
  if (convId && typeof providerCtx.peek === 'function') {
    try {
      const stateProvider = providerCtx.peek(convId);
      const state = stateProvider?.getState?.();
      if (state && typeof state === 'object') {
        activeUsage = extractUsageFromObject(state, 0);
      }
    } catch {}
  }

  if (harvestAll) {
    try {
      for (const val of Object.values(providerCtx)) {
        if (!(val instanceof Map)) continue;
        for (const [id, entry] of val.entries()) {
          const state = entry?.provider?.getState?.() || entry?.getState?.();
          if (!state || typeof state !== 'object') continue;
          const usage = extractUsageFromObject(state, 0);
          if (!usage) continue;
          if (!activeUsage && convId && id === convId) {
            activeUsage = usage;
          }
          if (usage.ceiling || usage.compactionThreshold) {
            const rawModel =
              state.executorMetadata?.modelLabel ||
              state.executorMetadata?.modelName ||
              state.executorMetadata?.modelId ||
              state.requestedModel?.label ||
              state.modelLabel ||
              state.modelName ||
              '';
            if (rawModel) {
              const ident = parseModelEffortIdentity(
                String(rawModel).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim(),
              );
              if (ident.modelEffortKey) {
                recordModelLimits(
                  ident.modelEffortKey,
                  {
                    ceiling: usage.ceiling,
                    compactionThreshold: usage.compactionThreshold,
                  },
                  storage,
                );
              }
            }
          }
        }
      }
    } catch {}
  }

  return activeUsage;
}

function parseNativeContextPanel(doc = document) {
  if (!doc || typeof doc.querySelector !== 'function') return null;
  const panel = doc.querySelector('[data-testid="context-usage-panel"]');
  if (!panel) return null;
  const text = String(panel.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const parsed = parseNativeIndicatorText(text) || {};
  const instMatch = text.match(
    /(?:Instructions\s+and\s+tools|指令[和与與]工具)\s*(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/i,
  );
  if (instMatch) {
    const inst = parseCompactTokenNumber(instMatch[1], instMatch[2]);
    if (inst !== null && inst > 0) parsed.systemTokens = inst;
  }
  return Object.keys(parsed).length ? parsed : null;
}

function findNativeContextElement(doc = document) {
  if (!doc || typeof doc.querySelector !== 'function') return null;
  const direct = doc.querySelector('[data-testid=context-usage-indicator]');
  if (direct) return direct;
  const footers = doc.querySelectorAll?.(
    '[data-agpa-composer-footer], .agy-composer-footer, .surface-composer, [class*="input-footer"]',
  );
  if (!footers?.length) return null;
  for (const footer of footers) {
    const buttons = footer.querySelectorAll?.('button,[role=button]') || [];
    for (const btn of buttons) {
      if (
        btn.hasAttribute?.('data-agpa-context-budget') ||
        btn.hasAttribute?.('data-agpa-speed-pill') ||
        btn.closest?.('[data-agpa-context-ui],[data-agpa-model-ui],[data-agpa-effort-ui]')
      ) {
        continue;
      }
      const sig = [
        btn.getAttribute?.('data-testid') || '',
        btn.getAttribute?.('aria-label') || '',
        btn.getAttribute?.('title') || '',
      ].join(' ');
      if (/context.*(?:usage|window|quota|indicator)|上下文.*(?:配额|窗口|占用)/i.test(sig)) {
        return btn;
      }
    }
  }
  return null;
}

function inspectFiberTreeForNativeData(startEl, inspectProps, visitedFibers, includeChildren = false) {
  if (!startEl || typeof startEl !== 'object') return;
  const fiberKey = Object.keys(startEl).find(
    (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactProps$'),
  );
  if (!fiberKey) return;
  let node = startEl[fiberKey];
  if (fiberKey.startsWith('__reactProps$')) {
    inspectProps(node);
    return;
  }
  for (let depth = 0; node && depth < 64; node = node.return, depth++) {
    if (visitedFibers.has(node)) break;
    visitedFibers.add(node);
    inspectProps(node.memoizedProps);
    inspectProps(node.memoizedProps?.value);
    let hook = node.memoizedState;
    for (let h = 0; hook && h < 20; hook = hook.next, h++) {
      const ms = hook.memoizedState;
      inspectProps(ms);
      if (ms && typeof ms === 'object') {
        inspectProps(ms.current);
        if (ms.current && typeof ms.current === 'object') {
          inspectProps(ms.current.value);
        }
        inspectProps(ms.data);
        inspectProps(ms.value);
      }
    }
    let dep = node.dependencies?.firstContext;
    for (let d = 0; dep && d < 20; dep = dep.next, d++) {
      inspectProps(dep.memoizedValue);
    }
  }
  if (includeChildren && startEl[fiberKey]?.child) {
    const stack = [startEl[fiberKey].child];
    for (let v = 0; stack.length && v < 80; v++) {
      const cf = stack.pop();
      if (!cf || visitedFibers.has(cf)) continue;
      visitedFibers.add(cf);
      inspectProps(cf.memoizedProps);
      let ch = cf.memoizedState;
      for (let k = 0; ch && k < 10; ch = ch.next, k++) {
        const cms = ch.memoizedState;
        inspectProps(cms);
        if (cms && typeof cms === 'object') {
          inspectProps(cms.current);
          if (cms.current && typeof cms.current === 'object') {
            inspectProps(cms.current.value);
          }
          inspectProps(cms.value);
        }
      }
      if (cf.child) stack.push(cf.child);
      if (cf.sibling) stack.push(cf.sibling);
    }
  }
}

function readNativeContextData(doc = document, activeModel = null, convKey = '', options = {}) {
  if (!doc) return null;
  const el = findNativeContextElement(doc);
  const modelTrigger = doc.querySelector?.('[data-testid=model-selector-trigger], [data-agpa-footer-model]');
  const convRoot = doc.querySelector?.('[data-testid=conversation-view], [data-testid=autoscroll-viewport]');
  const convId = String(convKey || '').replace(/^\/c\//, '').trim();
  const harvestAll = Boolean(options?.harvestAll);
  const storage = options?.storage;

  let fiberUsage = null;
  let catalogLimits = null;
  let storeRef = null;
  let trajectoriesCtx = null;
  let harvestedCount = 0;
  let usageFromTrajectory = false;

  const inspectProps = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (!fiberUsage) {
      const found = extractUsageFromObject(obj, 0);
      if (found) {
        fiberUsage = found;
        usageFromTrajectory = true;
      }
    }
    if (!storeRef && typeof obj.store?.getState === 'function') {
      storeRef = obj.store;
    }
    if (!trajectoriesCtx && typeof obj.peek === 'function') {
      trajectoriesCtx = obj;
    }
    if (!fiberUsage && obj.cascadeContext?.state?.agentStateProvider) {
      const found = extractUsageFromObject(obj.cascadeContext.state.agentStateProvider, 0);
      if (found) {
        fiberUsage = found;
        usageFromTrajectory = true;
      }
    }
    if (harvestAll) {
      harvestedCount += harvestCatalogModelLimits(obj, storage, 0);
    }
    if (!catalogLimits && activeModel?.baseModel) {
      const hit = extractModelCatalogLimits(obj, activeModel, 0);
      if (hit) catalogLimits = hit;
    }
  };

  const visitedFibers = new Set();
  if (el) inspectFiberTreeForNativeData(el, inspectProps, visitedFibers, true);
  if (modelTrigger) inspectFiberTreeForNativeData(modelTrigger, inspectProps, visitedFibers, false);
  if (convRoot && (!fiberUsage || !trajectoriesCtx || harvestAll)) {
    inspectFiberTreeForNativeData(convRoot, inspectProps, visitedFibers, false);
  }

  // Fallback: locate Redux store and TrajectoriesContextProvider on #root
  const needRootScan =
    harvestAll ||
    (!storeRef && (!fiberUsage || (!catalogLimits && activeModel?.baseModel))) ||
    (!trajectoriesCtx && !fiberUsage && Boolean(convId));
  if (needRootScan) {
    const root = doc.getElementById?.('root') || doc.body?.firstElementChild;
    if (root) {
      const key = Object.keys(root).find((k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'));
      if (key) {
        const start = root[key]?.current || root[key];
        const stack = [start];
        for (let visited = 0; stack.length && visited < 4000; visited++) {
          const fiber = stack.pop();
          if (!fiber) continue;
          const val = fiber.memoizedProps?.value;
          if (val && typeof val === 'object') {
            if (!storeRef && typeof val.store?.getState === 'function') {
              storeRef = val.store;
            }
            if (!trajectoriesCtx && typeof val.peek === 'function') {
              trajectoriesCtx = val;
            }
          }
          if (storeRef && trajectoriesCtx) break;
          if (fiber.child) stack.push(fiber.child);
          if (fiber.sibling) stack.push(fiber.sibling);
        }
      }
    }
  }

  if (trajectoriesCtx) {
    const trajUsage = readTrajectoriesProviderUsage(trajectoriesCtx, convId, storage, harvestAll);
    if (!fiberUsage && trajUsage) {
      fiberUsage = trajUsage;
      usageFromTrajectory = true;
    }
  }

  if (storeRef) {
    try {
      const state = storeRef.getState();
      if (state && typeof state === 'object') {
        if (harvestAll) {
          harvestedCount += harvestCatalogModelLimits(state, storage, 0);
        }
        if (!catalogLimits && activeModel?.baseModel) {
          catalogLimits = extractModelCatalogLimits(state, activeModel, 0);
        }
        if (!fiberUsage) {
          const reduxUsage = extractReduxUsage(state, convId, 0);
          if (reduxUsage) {
            fiberUsage = reduxUsage;
            usageFromTrajectory = true;
          }
        }
      }
    } catch {}
  }

  const panelUsage = parseNativeContextPanel(doc);
  let domUsage = null;
  if (el) {
    const combinedText = [
      el.getAttribute?.('aria-label') || '',
      el.getAttribute?.('title') || '',
      el.textContent || '',
    ].join(' ');
    domUsage = parseNativeIndicatorText(combinedText);
  }

  if (!el && !fiberUsage && !catalogLimits && !panelUsage && !domUsage) return null;

  const ceiling =
    fiberUsage?.ceiling ??
    panelUsage?.ceiling ??
    catalogLimits?.ceiling ??
    domUsage?.ceiling ??
    null;
  const compactionThreshold =
    fiberUsage?.compactionThreshold ??
    panelUsage?.compactionThreshold ??
    catalogLimits?.compactionThreshold ??
    domUsage?.compactionThreshold ??
    null;
  const usedTokens =
    fiberUsage?.usedTokens ??
    panelUsage?.usedTokens ??
    domUsage?.usedTokens ??
    null;
  const systemTokens =
    fiberUsage?.systemTokens ??
    panelUsage?.systemTokens ??
    null;
  const systemBreakdown =
    fiberUsage?.systemBreakdown ??
    panelUsage?.systemBreakdown ??
    null;
  const percentage = domUsage?.percentage ?? panelUsage?.percentage ?? null;

  return {
    element: el,
    ...(usedTokens !== null ? { usedTokens } : {}),
    ...(ceiling !== null ? { ceiling } : {}),
    ...(compactionThreshold !== null ? { compactionThreshold } : {}),
    ...(systemTokens !== null ? { systemTokens } : {}),
    ...(systemBreakdown ? { systemBreakdown } : {}),
    ...(percentage !== null ? { percentage } : {}),
    ...(fiberUsage?.lastStepIndex !== undefined ? { lastStepIndex: fiberUsage.lastStepIndex } : {}),
    ...(catalogLimits ? { catalogLimits } : {}),
    ...(usageFromTrajectory || panelUsage ? { usageFromTrajectory: true } : {}),
    ...(harvestedCount > 0 ? { harvestedCount } : {}),
  };
}

function calibrateContextLimits(doc = document, storage = undefined) {
  if (!doc) return { calibratedCount: 0, activeModelKey: '', ceiling: null, compactionThreshold: null };
  const store = storage !== undefined ? storage : getStorage(doc);
  const convKey = getConversationKey(doc);
  const activeModel = detectActiveModel(doc);
  const nativeData = readNativeContextData(doc, activeModel, convKey, {
    harvestAll: true,
    storage: store,
  });

  let calibratedCount = nativeData?.harvestedCount || 0;
  const entry = conversationCache.get(convKey);
  const nativeSig =
    nativeData && (nativeData.usedTokens || nativeData.ceiling)
      ? `${nativeData.usedTokens ?? ''}:${nativeData.ceiling ?? ''}:${nativeData.lastStepIndex ?? ''}`
      : '';
  const staleAfterModelSwitch = Boolean(
    entry?.lastNativeModelKey &&
      activeModel.modelEffortKey &&
      entry.lastNativeModelKey !== activeModel.modelEffortKey &&
      nativeData?.usageFromTrajectory &&
      !nativeData?.catalogLimits &&
      nativeSig &&
      nativeSig === entry.lastNativeUsageSig,
  );

  let recordedCeiling = null;
  let recordedCompaction = null;
  if (activeModel.modelEffortKey) {
    if (activeModel.hasExplicitLabelCeiling) {
      recordedCeiling = activeModel.ceiling;
      if (recordModelLimits(activeModel.modelEffortKey, { ceiling: activeModel.ceiling }, store)) {
        calibratedCount++;
      }
    } else if (nativeData?.catalogLimits?.ceiling || nativeData?.catalogLimits?.compactionThreshold) {
      recordedCeiling = nativeData.catalogLimits.ceiling ?? null;
      recordedCompaction = nativeData.catalogLimits.compactionThreshold ?? null;
      if (recordModelLimits(activeModel.modelEffortKey, nativeData.catalogLimits, store)) {
        calibratedCount++;
      }
    } else if (!staleAfterModelSwitch && (nativeData?.ceiling || nativeData?.compactionThreshold)) {
      recordedCeiling = nativeData.ceiling ?? null;
      recordedCompaction = nativeData.compactionThreshold ?? null;
      if (
        recordModelLimits(
          activeModel.modelEffortKey,
          {
            ceiling: nativeData.ceiling,
            compactionThreshold: nativeData.compactionThreshold,
          },
          store,
        )
      ) {
        calibratedCount++;
      }
    }
  }

  return {
    calibratedCount,
    activeModelKey: activeModel.modelEffortKey || '',
    ceiling: recordedCeiling ?? nativeData?.ceiling ?? (activeModel.hasExplicitLabelCeiling ? activeModel.ceiling : null),
    compactionThreshold: recordedCompaction ?? nativeData?.compactionThreshold ?? null,
  };
}

function detectActiveModel(doc = document) {
  if (!doc) return { name: '', baseModel: '', effort: '', modelEffortKey: '', ceiling: 1000000, hasExplicitLabelCeiling: false };
  const trigger = doc.querySelector?.('[data-testid=model-selector-trigger], [data-agpa-footer-model]');
  const attrLabel = trigger?.getAttribute?.('data-model-label') || '';
  const contextWindowAttr = trigger?.getAttribute?.('data-context-window') || '';
  const rawName =
    attrLabel ||
    trigger?.querySelector?.(':scope > span:not([data-agpa-model-ui])')?.textContent ||
    trigger?.textContent ||
    '';
  const identity = parseModelEffortIdentity(rawName, contextWindowAttr);
  const cleanName = identity.name;
  const lower = cleanName.toLowerCase();

  // 0. Native model selector explicit context window attribute (data-context-window="512K" / "1M" / "200K")
  const attrCeiling = parseContextWindowOptionTokens(contextWindowAttr);
  if (attrCeiling !== null) {
    return { ...identity, ceiling: attrCeiling, hasExplicitLabelCeiling: true };
  }

  // Dynamic context ceiling check from label (e.g. "Claude 3.5 (200k)", "Gemini 1.5 Pro (2M)", "Gemini 4 Neon High · 512K")
  const labelMatch = cleanName.match(/(?:^|\s|\(|\[|[·•]\s*)(\d+(?:\.\d+)?)\s*(k|m)\b/i);
  if (labelMatch) {
    const num = parseFloat(labelMatch[1]);
    const unit = labelMatch[2].toLowerCase();
    const dynamicCeiling = unit === 'm' ? Math.round(num * 1000000) : Math.round(num * 1000);
    if (dynamicCeiling >= 10000) {
      return { ...identity, ceiling: dynamicCeiling, hasExplicitLabelCeiling: true };
    }
  }

  // 1. OpenAI: GPT-OSS 120B (128k), GPT-4o (128k)
  if (lower.includes('gpt-oss') || lower.includes('120b') || (lower.includes('gpt') && lower.includes('oss')) || lower.includes('gpt-4')) {
    return { ...identity, name: cleanName || 'GPT-OSS 120B', ceiling: 128000, hasExplicitLabelCeiling: false };
  }

  // 2. Claude: Sonnet 5.5 & Opus 5.5 (1M context window)
  if (lower.includes('sonnet') || lower.includes('opus') || lower.includes('claude')) {
    return { ...identity, name: cleanName || 'Claude 5.5', ceiling: 1000000, hasExplicitLabelCeiling: false };
  }

  // 3. Google Gemini: Gemini 4 Neon / Argon / Carbon / Hydrogen / Helium, Gemini 3.8 Flash, Gemini 3.1 Pro (1M)
  if (lower.includes('gemini') || lower.includes('neon') || lower.includes('carbon') || lower.includes('argon') || lower.includes('hydrogen') || lower.includes('helium')) {
    return { ...identity, name: cleanName || 'Gemini', ceiling: 1000000, hasExplicitLabelCeiling: false };
  }

  // Default to 1M (standard context window for current Antigravity models)
  return { ...identity, ceiling: 1000000, hasExplicitLabelCeiling: false };
}

// Antigravity's observed automatic compaction budget fallback when live native
// telemetry or learned per-(model, effort) limits are not yet available.
// Evidence and version scope are recorded in docs/CONTEXT_BUDGET.md.
function compactionThresholdFor(modelName, capacity) {
  if (typeof modelName !== 'string') return null;
  const name = modelName
    .replace(/\s*[·•]\s*[^·•]+$/, '')
    .replace(
      /\s+(?:\((?:thinking|minimal|low|medium|high|extra\s+high|exhigh|extra|xhigh|max)\)|thinking|minimal|low|medium|high|extra\s+high|exhigh|extra|xhigh|max|[([]?\d+(?:\.\d+)?\s*[km][)\]]?)$/gi,
      '',
    )
    .trim();
  const gemini4 = /^gemini (?:4 )?(?:neon|argon|carbon|hydrogen|helium)$/i;
  const earlierLimit = /^(?:gemini 3\.8(?:\s+flash)?|claude (?:opus|sonnet) 5\.5|orchestrator \((?:neon|argon|carbon|hydrogen|helium)\))$/i;
  const threshold = gemini4.test(name) ? 512000 : earlierLimit.test(name) ? 256000 : null;
  return threshold !== null && capacity > threshold ? threshold : null;
}

function estimateTokens(chars, turns, imageTokens = 0, codeChars = 0, docTokens = 0, systemTokens = 0) {
  const totalChars = Math.max(0, Number(chars) || 0);
  const code = Math.min(totalChars, Math.max(0, Number(codeChars) || 0));
  const prose = Math.max(0, totalChars - code);
  const proseTokens = Math.round(prose / 4);
  const codeTokens = Math.round(code / 2.8);
  const turnOverhead = (Number(turns) || 0) * 120;
  const imgTokens = Math.max(0, Number(imageTokens) || 0);
  const dTokens = Math.max(0, Number(docTokens) || 0);
  const sysTokens = Math.max(0, Number(systemTokens) || 0);
  return Math.max(0, proseTokens + codeTokens + turnOverhead + imgTokens + dTokens + sysTokens);
}

function estimateTokensPrecise(text, modelFamilyOrName = 'gemini') {
  if (!text || typeof text !== 'string') return 0;
  const len = text.length;
  if (len === 0) return 0;

  const model = String(modelFamilyOrName || '').toLowerCase();
  const isClaude = /claude|sonnet|opus/i.test(model);
  const isGemini = /gemini|carbon|argon|neon|hydrogen|helium/i.test(model);

  // Model-specific calibrated token ratios
  const proseR = isClaude ? 3.6 : (isGemini ? 4.2 : 4.1);
  const codeR  = isClaude ? 2.6 : (isGemini ? 2.9 : 3.0);
  const jsonR  = isClaude ? 2.0 : (isGemini ? 2.2 : 2.3);
  const cjkR   = isClaude ? 0.8 : (isGemini ? 1.3 : 1.4);

  let tokenCount = 0;

  // 1. Fenced Code Blocks (```...```) with delimiter envelope (+3 tokens)
  let prose = text.replace(/```[\s\S]*?```/g, match => {
    const inner = match.slice(3, -3);
    tokenCount += Math.ceil(inner.length / codeR) + 3;
    return ' ';
  });

  // 2. Inline Code Spans (`...`) with envelope (+1 token)
  prose = prose.replace(/`[^`\n]+`/g, match => {
    tokenCount += Math.ceil((match.length - 2) / codeR) + 1;
    return ' ';
  });

  // 3. Structured JSON Payloads
  const trimmed = prose.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      JSON.parse(trimmed);
      return tokenCount + Math.ceil(trimmed.length / jsonR);
    } catch {}
  }

  // 4. Multilingual & CJK Ideographs (Hanzi, Kana, Hangul, CJK punctuation & fullwidth forms)
  const cjkMatches = prose.match(/[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af\u1100-\u11ff\u3000-\u303f\uff00-\uffef]/g);
  if (cjkMatches) {
    tokenCount += Math.ceil(cjkMatches.length / cjkR);
    prose = prose.replace(/[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af\u1100-\u11ff\u3000-\u303f\uff00-\uffef]/g, ' ');
  }

  // 5. Non-Latin Alphabets (Cyrillic, Greek, Arabic, Hebrew, Devanagari)
  // eslint-disable-next-line no-misleading-character-class
  const nonLatin = prose.match(/[\u0400-\u04ff\u0370-\u03ff\u0600-\u06ff\u0590-\u05ff\u0900-\u097f]/g);
  if (nonLatin) {
    tokenCount += Math.ceil(nonLatin.length / 2.2);
    // eslint-disable-next-line no-misleading-character-class
    prose = prose.replace(/[\u0400-\u04ff\u0370-\u03ff\u0600-\u06ff\u0590-\u05ff\u0900-\u097f]/g, ' ');
  }

  // 6. Number Sequences (3-digit grouping)
  const numbers = prose.match(/\b\d+\b/g);
  if (numbers) {
    for (const num of numbers) {
      tokenCount += Math.ceil(num.length / 3);
    }
    prose = prose.replace(/\b\d+\b/g, ' ');
  }

  // 7. Punctuation & Syntax Operators
  const punctRuns = prose.match(/[.,!?;:()[\]{}<>"'`~@#$%^&*+=|\\/-]+/g);
  if (punctRuns) {
    for (const pr of punctRuns) {
      tokenCount += pr.length === 1 ? 1 : Math.ceil(pr.length / 2);
    }
    prose = prose.replace(/[.,!?;:()[\]{}<>"'`~@#$%^&*+=|\\/-]+/g, ' ');
  }

  // 8. Indentation & Structural Whitespace
  const newlines = (text.match(/\n/g) || []).length;
  const indentMatches = text.match(/\n[ ]{2,}/g);
  let indentTokens = 0;
  if (indentMatches) {
    for (const ind of indentMatches) {
      indentTokens += Math.floor((ind.length - 1) / 4);
    }
  }
  tokenCount += Math.ceil(newlines * 0.75) + indentTokens;

  // 9. Standard Prose Words
  const words = prose.trim().split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (w.length <= 4) {
      tokenCount += 1;
    } else if (w.length <= 8 && /^[a-z]+$/i.test(w)) {
      tokenCount += 1;
    } else {
      tokenCount += Math.ceil(w.length / proseR);
    }
  }

  return Math.max(1, tokenCount);
}

function calculateEffectiveTokens(entry, composerText = '', modelName = '') {
  if (!entry) return 0;
  const chars = entry.maxChars || 0;
  const turns = entry.maxTurns || 0;
  const codeChars = entry.maxCodeChars || 0;
  const imageTokens = entry.maxImageTokens || 0;
  const docTokens = entry.maxDocTokens || 0;
  const systemTokens = entry.systemTokens || 0;

  if (entry.apiTokens && entry.apiTokens > 0) {
    const baseline = entry.systemBaseline?.tokens || 0;
    const histChars = entry.transcriptChars || chars;
    const histCode = entry.maxCodeChars || 0;
    const histProse = Math.max(0, histChars - histCode);
    const histEstimate = Math.round(histProse / 4) + Math.round(histCode / 2.8) + (entry.maxImageTokens || 0) + (entry.maxDocTokens || 0);

    let kappa = 1.0;
    if (histEstimate > 0 && entry.apiTokens > baseline) {
      const netActual = baseline > 0 ? (entry.apiTokens - baseline) : entry.apiTokens;
      const rawKappa = netActual / histEstimate;
      if (rawKappa >= 0.5 && rawKappa <= 2.0) {
        kappa = Math.max(0.7, Math.min(1.5, rawKappa));
      }
    }

    const pendingChars = entry.pendingChars || 0;
    const pendingCode = entry.pendingCodeChars || 0;
    const pendingTurns = entry.pendingTurns || 0;
    let delta = 0;
    if (pendingChars > 0 || pendingTurns > 0) {
      const rawDelta = estimateTokens(pendingChars, pendingTurns, 0, pendingCode, 0, 0);
      delta += Math.round(rawDelta * kappa);
    }
    if (composerText) {
      const composerTokens = estimateTokensPrecise(composerText, modelName);
      delta += Math.round(composerTokens * kappa);
    }
    return entry.apiTokens + delta;
  }

  let total = estimateTokens(chars, turns, imageTokens, codeChars, docTokens, systemTokens);
  if (composerText) {
    total += estimateTokensPrecise(composerText, modelName);
  }
  return total;
}

function budgetLevelFor(tokens, ceiling = 1000000) {
  const count = Number(tokens) || 0;
  const max = Math.max(1000, Number(ceiling) || 1000000);
  const healthyThreshold = Math.round(max * 0.175);
  const moderateThreshold = Math.round(max * 0.70);
  const elevatedThreshold = Math.round(max * 0.90);

  const percentage = Math.min(100, Math.round((count / max) * 100));

  if (count < healthyThreshold) {
    return { level: 'healthy', color: '#6ba9ff', label: 'Healthy', percentage, ceiling: max };
  }
  if (count < moderateThreshold) {
    return { level: 'moderate', color: '#41c878', label: 'Moderate', percentage, ceiling: max };
  }
  if (count < elevatedThreshold) {
    return { level: 'elevated', color: '#ffd647', label: 'Elevated', percentage, ceiling: max };
  }
  return { level: 'saturated', color: '#ff666a', label: 'Saturated', percentage, ceiling: max };
}

// Presentation totals are a partition, not a sum of API cache/input/output counters.
// Missing instruction telemetry stays unknown rather than being presented as zero.
function contextWindowBreakdown(stats = {}) {
  const count = value => Number.isFinite(value) && value >= 0 ? value : 0;
  const used = count(stats.tokens);
  const capacity = count(stats.ceiling) || null;
  const compactionThreshold = count(stats.compactionThreshold);
  const instructions = count(stats.systemTokens) > 0
    ? Math.min(used, count(stats.systemTokens)) : null;
  return {
    used,
    capacity,
    ...(compactionThreshold > 0 && capacity > compactionThreshold ? {
      compaction: {
        threshold: compactionThreshold,
        remaining: Math.max(0, compactionThreshold - used),
        percentage: Math.min(100, used / compactionThreshold * 100),
      },
    } : {}),
    instructions,
    conversation: instructions === null ? null : used - instructions,
    free: capacity === null ? null : Math.max(0, capacity - used),
    percentage: capacity === null ? null : Math.min(100, used / capacity * 100),
  };
}

function formatTokens(tokens) {
  const count = Number(tokens) || 0;
  if (count < 1000) return String(count);
  const k = Math.round(count / 1000);
  if (k >= 1000) {
    const m = (count / 1000000).toFixed(k % 1000 === 0 ? 0 : 1);
    return `~${m}M`;
  }
  return `~${k}k`;
}

function countTurns(doc) {
  if (!doc) return 0;
  const navTurns = doc.querySelectorAll?.('[data-testid=conversation-navigator-turn]')?.length || 0;
  if (navTurns > 0) return navTurns;
  const steps = doc.querySelectorAll?.('[data-testid=user-input-step]')?.length || 0;
  if (steps > 0) return steps;
  const bubbles = doc.querySelectorAll?.('[data-testid=user-message-bubble]')?.length || 0;
  if (bubbles > 0) return bubbles;
  const userGroups = doc.querySelectorAll?.('[class*="group/user-input"]')?.length || 0;
  if (userGroups > 0) return userGroups;
  return 0;
}

function getConversationKey(doc) {
  if (!doc) return 'default';

  // 1. Check URL pathname (e.g. /c/01ed90cd-c026-4190-bfd8-5bb6444c0719)
  const loc = doc?.defaultView?.location || globalThis?.location || doc?.location;
  const path = loc?.pathname || '';
  if (path.startsWith('/c/')) return path;
  const matchPath = path.match(/\/c\/[a-zA-Z0-9_-]+/);
  if (matchPath) return matchPath[0];
  const href = loc?.href || '';
  const matchHref = href.match(/\/c\/([a-zA-Z0-9_-]+)/);
  if (matchHref) return '/c/' + matchHref[1];

  // 2. Check URL hash (e.g. #/c/01ed90cd-c026-4190-bfd8-5bb6444c0719)
  const hash = loc?.hash || '';
  if (hash.includes('/c/')) {
    const matchHash = hash.match(/\/c\/[a-zA-Z0-9_-]+/);
    if (matchHash) return matchHash[0];
  }

  // 3. Check URL query parameters (e.g. ?conversation=... or ?c=... or ?id=...)
  const search = loc?.search || '';
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const cId = params.get('c') || params.get('conversation') || params.get('conversationId') || params.get('id');
      if (cId) return '/c/' + cId;
    } catch {}
  }

  // 4. Check selected conversation row in Antigravity's sidebar
  const selectedRow = doc.querySelector?.(
    '[data-testid="conversation-row-sidebar"][data-selected="true"], [data-testid*="conversation-item"][data-selected="true"], [data-testid*="conversation-row"][aria-selected="true"], [class*="conversation-row"][data-selected="true"]'
  );
  if (selectedRow) {
    const rowId = selectedRow.getAttribute('data-conversation-id') || selectedRow.getAttribute('data-id') || selectedRow.getAttribute('data-sidebar-row-id') || selectedRow.getAttribute('data-cascade-id');
    if (rowId) return '/c/' + rowId;
    const rowLink = selectedRow.querySelector?.('a[href*="/c/"]')?.getAttribute('href');
    if (rowLink) {
      const match = rowLink.match(/\/c\/[a-zA-Z0-9_-]+/);
      if (match) return match[0];
    }
    const rowTitle = selectedRow.textContent?.trim()?.slice(0, 60);
    if (rowTitle) return 'conv:' + rowTitle;
  }

  // 5. Check conversation container
  const convView = doc.querySelector?.('[data-testid="conversation-view"], [data-testid="autoscroll-viewport"]');
  const viewId = convView?.getAttribute('data-conversation-id') || convView?.getAttribute('data-id');
  if (viewId) return '/c/' + viewId;

  // 6. Check first user turn prompt
  const firstPrompt = doc.querySelector?.('[data-testid=autoscroll-viewport] [data-testid=user-input-step]')?.textContent?.trim()?.slice(0, 50);
  if (firstPrompt) return 'conv:' + firstPrompt;

  if (path && path !== '/' && !path.endsWith('.html')) return path;
  return 'default';
}

function collectTurnBlocks(doc) {
  const blocks = [];
  if (!doc) return blocks;
  const vp = doc.querySelector?.('[data-testid=autoscroll-viewport]') || doc.querySelector?.('[data-testid=conversation-view]');
  if (!vp) return blocks;

  const list = vp.querySelector?.('.relative.flex.flex-col.gap-y-3') || vp.firstElementChild;
  const items = list?.children?.length ? [...list.children] : (vp.querySelectorAll?.('.flex.items-start') || []);
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    if (!list?.children?.length && item.parentElement?.closest?.('.flex.items-start')) continue;
    const userStep = item.querySelector?.('[data-testid=user-input-step]');
    const prompt = userStep ? userStep.textContent?.slice(0, 80)?.trim() : '';
    const text = item.textContent || '';
    if (prompt || text.length > 50) {
      const stepIdx = item.getAttribute?.('data-step-index') || item.getAttribute?.('data-index') || idx;
      const key = prompt ? `p:${stepIdx}:${prompt}` : `t:${stepIdx}:${text.slice(0, 60)}`;

      let codeChars = 0;
      const codeNodes = item.querySelectorAll?.('pre, [data-testid*="code-block"], [class*="code-block"], [data-testid*="terminal"], [class*="command-output"], [class*="terminal-output"]') || [];
      for (const node of codeNodes) {
        if (node.parentElement?.closest?.('pre, [data-testid*="code-block"], [class*="code-block"], [data-testid*="terminal"], [class*="command-output"], [class*="terminal-output"]')) {
          continue;
        }
        codeChars += node.textContent?.length || 0;
      }
      codeChars = Math.min(text.length, codeChars);

      blocks.push({ key, length: text.length, codeChars });
    }
  }
  return blocks;
}

function collectImages(doc, modelName = '') {
  const images = [];
  if (!doc) return images;
  const vp = doc.querySelector?.('[data-testid=autoscroll-viewport]') || doc.querySelector?.('[data-testid=conversation-view]');
  if (!vp) return images;

  const imgElements = vp.querySelectorAll?.('img') || [];
  for (const img of imgElements) {
    if (img.closest?.('[data-agpa-context-ui], [data-agpa-team-ui], [data-testid*="avatar"], .avatar')) {
      continue;
    }
    const src = img.currentSrc || img.src || img.getAttribute?.('src') || '';
    const alt = img.getAttribute?.('alt') || '';
    if (!src && !alt) continue;

    const w = img.naturalWidth || img.width || parseInt(img.getAttribute?.('width'), 10) || 0;
    const h = img.naturalHeight || img.height || parseInt(img.getAttribute?.('height'), 10) || 0;

    if (w > 0 && h > 0 && w <= 40 && h <= 40) continue;

    const key = src ? (src.length > 120 ? src.slice(0, 80) + ':' + src.length : src) : 'alt:' + alt;
    const tokens = (w > 0 && h > 0) ? estimateImageTokens(w, h, modelName) : 258;
    images.push({ key, tokens, width: w, height: h });
  }
  return images;
}

function extractConversationStats(doc = document, storage = undefined) {
  if (!doc) return { chars: 0, codeChars: 0, turns: 0, imageTokens: 0, imageCount: 0, docTokens: 0, docCount: 0, systemTokens: 0, systemBaseline: null, tokens: 0, ceiling: 1000000, modelName: '', budget: budgetLevelFor(0, 1000000), formatted: '0' };
  const convKey = getConversationKey(doc);
  const store = storage !== undefined ? storage : getStorage(doc);

  let entry = conversationCache.get(convKey);
  if (!entry) {
    const stored = loadConversationState(convKey, store);
    if (stored) {
      entry = {
        blocks: new Map(stored.blocks || []),
        images: new Map(stored.images || []),
        documents: new Map(stored.documents || []),
        maxChars: stored.maxChars || 0,
        maxCodeChars: stored.maxCodeChars || 0,
        maxTurns: stored.transcriptTurns ? (stored.transcriptTurns + (stored.pendingTurns || 0)) : (stored.maxTurns || 0),
        maxImageTokens: stored.maxImageTokens || 0,
        maxDocTokens: stored.maxDocTokens || 0,
        systemTokens: stored.systemTokens || 0,
        systemBaseline: stored.systemBaseline || null,
        apiTokens: stored.apiTokens || 0,
        inputTokens: stored.inputTokens || 0,
        cacheReadTokens: stored.cacheReadTokens || 0,
        outputTokens: stored.outputTokens || 0,
        mtime: stored.mtime || 0,
        pendingChars: stored.pendingChars || 0,
        pendingCodeChars: stored.pendingCodeChars || 0,
        pendingTurns: stored.pendingTurns || 0,
        transcriptChars: stored.transcriptChars || 0,
        transcriptTurns: stored.transcriptTurns || 0,
        turnThroughputSeries: Array.isArray(stored.turnThroughputSeries) ? stored.turnThroughputSeries : [],
        turnDurations: Array.isArray(stored.turnDurations) ? stored.turnDurations : [],
        compactions: Array.isArray(stored.compactions) ? stored.compactions : [],
        compactionHydrated: Boolean(stored.compactionHydrated),
        ceiling: stored.ceiling || 1000000,
        modelName: stored.modelName || '',
        updatedAt: stored.updatedAt || Date.now()
      };
      conversationCache.set(convKey, entry);
    }
  }

  if (!entry) {
    if (conversationCache.size > 100) {
      const oldest = conversationCache.keys().next().value;
      conversationCache.delete(oldest);
    }
    entry = { blocks: new Map(), images: new Map(), documents: new Map(), maxChars: 0, maxCodeChars: 0, maxTurns: 0, maxImageTokens: 0, maxDocTokens: 0, systemTokens: 0, systemBaseline: null, apiTokens: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, mtime: 0, pendingChars: 0, pendingCodeChars: 0, pendingTurns: 0, transcriptChars: 0, transcriptTurns: 0, compactions: [] };
    conversationCache.set(convKey, entry);
  }
  if (!entry.images) entry.images = new Map();
  if (!entry.documents) entry.documents = new Map();
  if (!Array.isArray(entry.compactions)) entry.compactions = [];
  if (typeof entry.maxImageTokens !== 'number') entry.maxImageTokens = 0;
  if (typeof entry.maxDocTokens !== 'number') entry.maxDocTokens = 0;
  if (typeof entry.maxCodeChars !== 'number') entry.maxCodeChars = 0;

  const viewport = doc.querySelector?.('[data-testid=autoscroll-viewport]') || doc.querySelector?.('[data-testid=conversation-view]');

  // Check if conversation was compacted (without traversing doc.body.textContent)
  const isCompacted = Boolean(
    doc.querySelector?.('[data-testid*="compact"], [data-testid*="compaction"]') ||
    viewport?.querySelector?.('[class*="compact"], [data-testid*="step"]')?.textContent?.includes('Conversation compacted')
  );
  if (isCompacted && entry.compacted !== true) {
    entry.blocks.clear();
    entry.images.clear();
    entry.documents.clear();
    entry.maxChars = 0;
    entry.maxCodeChars = 0;
    entry.maxTurns = 0;
    entry.maxImageTokens = 0;
    entry.maxDocTokens = 0;
    entry.apiTokens = 0;
    entry.inputTokens = 0;
    entry.cacheReadTokens = 0;
    entry.outputTokens = 0;
    entry.mtime = 0;
    entry.pendingChars = 0;
    entry.pendingCodeChars = 0;
    entry.pendingTurns = 0;
    entry.transcriptChars = 0;
    entry.compacted = true;
    clearConversationState(convKey, store);
  }

  const activeModel = detectActiveModel(doc);
  const modelName = activeModel.name || entry.modelName || '';
  const effectiveIdentity = activeModel.name ? activeModel : parseModelEffortIdentity(modelName);
  const nativeData = readNativeContextData(doc, effectiveIdentity, convKey, { storage: store });
  const nativeSig =
    nativeData && (nativeData.usedTokens || nativeData.ceiling)
      ? `${nativeData.usedTokens ?? ''}:${nativeData.ceiling ?? ''}:${nativeData.lastStepIndex ?? ''}`
      : '';
  const staleTrajectoryAfterSwitch = Boolean(
    entry.lastNativeModelKey &&
      effectiveIdentity.modelEffortKey &&
      entry.lastNativeModelKey !== effectiveIdentity.modelEffortKey &&
      nativeData?.usageFromTrajectory &&
      !nativeData?.catalogLimits &&
      nativeSig &&
      nativeSig === entry.lastNativeUsageSig,
  );
  if (effectiveIdentity.modelEffortKey && nativeData) {
    if (nativeData.catalogLimits && (nativeData.catalogLimits.ceiling || nativeData.catalogLimits.compactionThreshold)) {
      recordModelLimits(effectiveIdentity.modelEffortKey, nativeData.catalogLimits, store);
    } else if (!staleTrajectoryAfterSwitch && (nativeData.ceiling || nativeData.compactionThreshold)) {
      recordModelLimits(
        effectiveIdentity.modelEffortKey,
        {
          ceiling: nativeData.ceiling,
          compactionThreshold: nativeData.compactionThreshold,
        },
        store,
      );
      entry.lastNativeModelKey = effectiveIdentity.modelEffortKey;
      entry.lastNativeUsageSig = nativeSig;
    }
  }
  const learnedLimits =
    !activeModel.hasExplicitLabelCeiling && effectiveIdentity.modelEffortKey
      ? lookupLearnedModelLimits(effectiveIdentity.modelEffortKey, store)
      : null;
  const usableNativeCeiling = staleTrajectoryAfterSwitch
    ? (nativeData?.catalogLimits?.ceiling ?? null)
    : (nativeData?.ceiling ?? null);
  const usableNativeThreshold = staleTrajectoryAfterSwitch
    ? (nativeData?.catalogLimits?.compactionThreshold ?? null)
    : (nativeData?.compactionThreshold ?? null);
  const ceiling =
    (activeModel.hasExplicitLabelCeiling ? activeModel.ceiling : null) ||
    usableNativeCeiling ||
    learnedLimits?.ceiling ||
    (activeModel.name ? activeModel.ceiling : (entry.ceiling || activeModel.ceiling));
  const rawNativeThreshold =
    usableNativeThreshold ??
    (!activeModel.hasExplicitLabelCeiling ? learnedLimits?.compactionThreshold : null);
  const compactionThreshold =
    rawNativeThreshold && ceiling > rawNativeThreshold
      ? rawNativeThreshold
      : compactionThresholdFor(modelName, ceiling);
  entry.ceiling = ceiling;
  entry.modelName = modelName;

  // Discover newly mounted turn blocks in viewport (only when unhydrated)
  if (!entry.apiTokens) {
    const currentBlocks = collectTurnBlocks(doc);
    for (const b of currentBlocks) {
      entry.blocks.set(b.key, { length: b.length, codeChars: b.codeChars || 0 });
    }
  }

  // Discover newly mounted images in viewport (only when unhydrated)
  if (!entry.apiTokens) {
    const currentImages = collectImages(doc, modelName);
    for (const img of currentImages) {
      entry.images.set(img.key, img.tokens);
    }
  }

  // Discover newly mounted documents in viewport/chat (only when unhydrated)
  if (!entry.apiTokens) {
    const currentDocs = collectAttachments(doc);
    for (const d of currentDocs) {
      entry.documents.set(d.key, d.tokens);
    }
  }

  let blockSum = 0;
  let codeSum = 0;
  for (const blockVal of entry.blocks.values()) {
    const len = typeof blockVal === 'number' ? blockVal : (blockVal?.length || 0);
    const code = typeof blockVal === 'object' ? (blockVal?.codeChars || 0) : 0;
    blockSum += len;
    codeSum += code;
  }

  let imageSum = 0;
  for (const t of entry.images.values()) imageSum += t;
  const imageTokens = Math.max(imageSum, entry.maxImageTokens);
  entry.maxImageTokens = imageTokens;
  const imageCount = entry.images.size;

  if (convKey === 'default' && entry.apiTokens > 0) {
    entry.apiTokens = 0;
    entry.inputTokens = 0;
    entry.cacheReadTokens = 0;
    entry.outputTokens = 0;
    entry.maxChars = 0;
    entry.maxTurns = 0;
    entry.blocks.clear();
    entry.images.clear();
    entry.documents.clear();
    entry.compactions = [];
    entry.compactionHydrated = false;
  }

  let docSum = 0;
  for (const t of entry.documents.values()) docSum += t;
  const docTokens = Math.max(docSum, entry.maxDocTokens);
  entry.maxDocTokens = docTokens;
  const docCount = entry.documents.size;

  let currentChars = 0;
  if (viewport) {
    currentChars = viewport.textContent?.length || 0;
    if (!doc.querySelector?.('[data-testid=autoscroll-viewport]')) {
      const composer = viewport.querySelector?.('.surface-composer, [data-testid=agent-input-box]');
      if (composer) currentChars = Math.max(0, currentChars - (composer.textContent?.length || 0));
    }
  }

  const composer = doc.querySelector?.('.surface-composer [contenteditable=true], [data-testid=agent-input-box]');
  const composerText = (composer?.textContent || '').trim();

  const navTurns = countTurns(doc);
  const turns = entry.apiTokens
    ? Math.max(navTurns, (entry.transcriptTurns || 0) + (entry.pendingTurns || 0))
    : Math.max(navTurns, entry.maxTurns || 0);
  entry.maxTurns = turns;

  let chars, codeChars;
  if (entry.apiTokens && entry.apiTokens > 0) {
    const transcriptChars = entry.transcriptChars || entry.maxChars || 0;
    const transcriptCodeChars =
      typeof entry.transcriptCodeChars === 'number'
        ? entry.transcriptCodeChars
        : entry.maxCodeChars || 0;
    const unrecordedTurns = Math.max(0, navTurns - (entry.transcriptTurns || 0));
    const unrecordedChars = unrecordedTurns > 0 ? Math.max(0, currentChars - transcriptChars) : 0;
    const pendingChars = Math.max(entry.pendingChars || 0, unrecordedChars) + composerText.length;
    chars = transcriptChars + pendingChars;
    codeChars = transcriptCodeChars + (entry.pendingCodeChars || 0);
  } else {
    chars = Math.max(blockSum, currentChars, entry.maxChars);
    codeChars = Math.max(codeSum, entry.maxCodeChars || 0);

    // Proportional projection for unhydrated conversations (navTurns > mountedBlocks)
    const mountedBlocksCount = entry.blocks.size;
    if (navTurns > mountedBlocksCount && mountedBlocksCount > 0 && entry.maxChars <= blockSum) {
      const avgCharsPerBlock = blockSum / mountedBlocksCount;
      const projectedChars = Math.round(avgCharsPerBlock * navTurns);
      if (projectedChars > chars) {
        chars = projectedChars;
        if (codeSum > 0) {
          const avgCodePerBlock = codeSum / mountedBlocksCount;
          codeChars = Math.min(chars, Math.round(avgCodePerBlock * navTurns));
        }
      }
    }
  }

  entry.maxChars = chars;
  entry.maxCodeChars = codeChars;

  const systemBaselineRaw = estimateSystemBaseline(doc);
  const nativeBreakdown = nativeData?.systemBreakdown?.tokens > 0 ? nativeData.systemBreakdown : null;
  const systemBaseline =
    nativeBreakdown ||
    (systemBaselineRaw && systemBaselineRaw.tokens > 0
      ? systemBaselineRaw
      : entry.systemBaseline || systemBaselineRaw);
  const systemTokens = nativeData?.systemTokens > 0
    ? nativeData.systemTokens
    : Math.max(systemBaselineRaw?.tokens || 0, entry.systemTokens || 0);
  entry.systemTokens = systemTokens;
  entry.systemBaseline = systemBaseline;

  if (chars > 0 || turns > 0 || imageTokens > 0 || docTokens > 0 || systemTokens > 0) {
    saveConversationState(convKey, {
      blocks: [...entry.blocks.entries()],
      images: [...entry.images.entries()],
      documents: [...entry.documents.entries()],
      maxChars: entry.maxChars,
      maxCodeChars: entry.maxCodeChars,
      maxTurns: entry.maxTurns,
      maxImageTokens: entry.maxImageTokens,
      maxDocTokens: entry.maxDocTokens,
      systemTokens,
      systemBaseline,
      apiTokens: entry.apiTokens || null,
      inputTokens: entry.inputTokens || 0,
      cacheReadTokens: entry.cacheReadTokens || 0,
      outputTokens: entry.outputTokens || 0,
      mtime: entry.mtime || 0,
      pendingChars: entry.pendingChars || 0,
      pendingCodeChars: entry.pendingCodeChars || 0,
      pendingTurns: entry.pendingTurns || 0,
      transcriptChars: entry.transcriptChars || 0,
      transcriptCodeChars:
        typeof entry.transcriptCodeChars === 'number'
          ? entry.transcriptCodeChars
          : entry.maxCodeChars || 0,
      transcriptTurns: entry.transcriptTurns || 0,
      compactions: entry.compactions || [],
      compactionHydrated: Boolean(entry.compactionHydrated),
      ceiling,
      modelName,
      updatedAt: Date.now()
    }, store, { throttle: true });
  }

  const estimateFn = typeof estimateTokens === 'function' ? estimateTokens : (this?.estimateTokens || estimateTokens);
  const budgetFn = typeof budgetLevelFor === 'function' ? budgetLevelFor : (this?.budgetLevelFor || budgetLevelFor);
  const formatFn = typeof formatTokens === 'function' ? formatTokens : (this?.formatTokens || formatTokens);

  let tokens;
  let telemetrySource = 'estimate';
  if (nativeData?.usedTokens > 0) {
    telemetrySource = 'native';
    tokens = nativeData.usedTokens + (composerText ? estimateTokensPrecise(composerText, modelName) : 0);
  } else if (entry.apiTokens && entry.apiTokens > 0) {
    telemetrySource = 'transcript';
    const unrecordedTurns = Math.max(0, navTurns - (entry.transcriptTurns || 0));
    const unrecordedChars = unrecordedTurns > 0 ? Math.max(0, currentChars - (entry.transcriptChars || entry.maxChars || 0)) : 0;
    const pendingChars = Math.max(entry.pendingChars || 0, unrecordedChars);
    const pendingCode = (entry.pendingCodeChars || 0);
    const pendingTurns = Math.max(entry.pendingTurns || 0, unrecordedTurns);

    const baseline = entry.systemBaseline?.tokens || 0;
    const histChars = entry.transcriptChars || entry.maxChars || 0;
    const histCode = entry.maxCodeChars || 0;
    const histProse = Math.max(0, histChars - histCode);
    const histEstimate = Math.round(histProse / 4) + Math.round(histCode / 2.8) + (entry.maxImageTokens || 0) + (entry.maxDocTokens || 0);

    let kappa = 1.0;
    if (histEstimate > 0 && entry.apiTokens > baseline) {
      const netActual = baseline > 0 ? (entry.apiTokens - baseline) : entry.apiTokens;
      const rawKappa = netActual / histEstimate;
      if (rawKappa >= 0.5 && rawKappa <= 2.0) {
        kappa = Math.max(0.7, Math.min(1.5, rawKappa));
      }
    }

    let deltaTokens = 0;
    if (pendingChars > 0 || pendingTurns > 0) {
      const rawDelta = estimateFn(pendingChars, pendingTurns, 0, pendingCode, 0, 0);
      deltaTokens += Math.round(rawDelta * kappa);
    }
    if (composerText) {
      const compTokens = estimateTokensPrecise(composerText, modelName);
      deltaTokens += Math.round(compTokens * kappa);
    }
    tokens = entry.apiTokens + deltaTokens;
  } else {
    tokens = estimateFn(chars, turns, imageTokens, codeChars, docTokens, systemTokens);
    if (composerText) {
      tokens += estimateTokensPrecise(composerText, modelName);
    }
  }
  const budget = budgetFn(tokens, compactionThreshold || ceiling);
  return {
    chars,
    codeChars,
    turns,
    imageTokens,
    imageCount,
    docTokens,
    docCount,
    systemTokens,
    systemBaseline,
    apiTokens: entry.apiTokens || 0,
    inputTokens: entry.inputTokens || 0,
    cacheReadTokens: entry.cacheReadTokens || 0,
    outputTokens: entry.outputTokens || 0,
    steps: entry.steps || 0,
    totalInputTokens: entry.totalInputTokens || 0,
    totalCacheReadTokens: entry.totalCacheReadTokens || 0,
    totalOutputTokens: entry.totalOutputTokens || 0,
    totalTokens: entry.totalTokens || 0,
    cacheHitRate: entry.cacheHitRate || 0,
    estimatedCostUsd: entry.estimatedCostUsd || 0,
    errorCount: entry.errorCount || 0,
    latestModel: entry.latestModel || '',
    avgTokPerSec: entry.avgTokPerSec || 0,
    peakTokPerSec: entry.peakTokPerSec || 0,
    latestTokPerSec: entry.latestTokPerSec || 0,
    modelDurationMs: entry.modelDurationMs || 0,
    toolDurationMs: entry.toolDurationMs || 0,
    throughputSeries: Array.isArray(entry.throughputSeries) ? entry.throughputSeries : [],
    turnThroughputSeries: Array.isArray(entry.turnThroughputSeries) ? entry.turnThroughputSeries : [],
    turnDurations: Array.isArray(entry.turnDurations) ? entry.turnDurations : [],
    mtime: entry.mtime || 0,
    compactions: entry.compactions || [],
    tokens,
    ceiling,
    compactionThreshold,
    modelName,
    effort: effectiveIdentity.effort,
    telemetrySource,
    nativeContextPresent: Boolean(nativeData?.element),
    budget,
    formatted: formatFn(tokens)
  };
}

function clearCache(key, storage) {
  if (key) {
    conversationCache.delete(key);
    clearConversationState(key, storage);
  } else {
    conversationCache.clear();
    clearConversationState(null, storage);
  }
}

function resolveTurnNumberForPrompt(promptText, doc = document, storage = undefined) {
  const normalizePrompt = str => String(str || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*`#_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .trim();
  const clean = normalizePrompt(promptText);
  if (!clean) return null;
  const convKey = getConversationKey(doc);
  let entry = conversationCache.get(convKey);
  if (!entry) {
    const stored = loadConversationState(convKey, storage !== undefined ? storage : getStorage(doc));
    if (stored?.blocks) entry = { blocks: new Map(stored.blocks) };
  }
  if (!entry?.blocks) return null;
  const exactMatches = [];
  const prefixMatches = [];
  for (const key of entry.blocks.keys()) {
    if (typeof key !== 'string' || !key.startsWith('p:turn-')) continue;
    const match = key.match(/^p:turn-(\d+):([\s\S]*)$/);
    if (!match) continue;
    const turnNum = parseInt(match[1], 10);
    const snippet = normalizePrompt(match[2]);
    if (!snippet) continue;
    if (snippet === clean) {
      exactMatches.push(turnNum);
    } else if (
      (snippet.length >= 16 && clean.startsWith(snippet)) ||
      (clean.length >= 16 && snippet.startsWith(clean))
    ) {
      prefixMatches.push(turnNum);
    }
  }
  if (exactMatches.length === 1) return exactMatches[0];
  if (exactMatches.length > 1) return null;
  if (prefixMatches.length === 1) return prefixMatches[0];
  return null;
}

module.exports = {
  contextWindowBreakdown,
  estimateTokens,
  estimateTokensPrecise,
  calculateEffectiveTokens,
  estimateImageTokens,
  estimateAttachmentTokens,
  estimateSystemBaseline,
  parseToolCountFromText,
  parseMcpCountFromText,
  parseRuleCountFromText,
  parseAttachmentInfo,
  collectAttachments,
  detectActiveModel,
  budgetLevelFor,
  formatTokens,
  countTurns,
  getConversationKey,
  collectTurnBlocks,
  collectImages,
  extractConversationStats,
  saveConversationState,
  hydrateFromTranscript,
  loadConversationState,
  clearConversationState,
  clearCache,
  parseModelEffortIdentity,
  parseNativeIndicatorText,
  parseContextWindowOptionTokens,
  findNativeContextElement,
  readNativeContextData,
  harvestCatalogModelLimits,
  calibrateContextLimits,
  recordModelLimits,
  lookupLearnedModelLimits,
  resolveTurnNumberForPrompt
};
