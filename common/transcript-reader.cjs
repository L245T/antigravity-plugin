'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const transcriptCache = new Map();
const analyticsFileCache = new Map();
const MAX_TRANSCRIPT_BYTES = 32 * 1024 * 1024;
const UUID_DIR_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pricingForModel(model) {
  const m = String(model || '').toLowerCase();
  if (m.includes('opus')) return { input: 15, cache: 1.5, output: 75 };
  if (m.includes('sonnet')) return { input: 3, cache: 0.3, output: 15 };
  if (m.includes('haiku')) return { input: 0.8, cache: 0.08, output: 4 };
  if (m.includes('hydrogen') || m.includes('flash') || m.includes('lite')) return { input: 0.15, cache: 0.015, output: 0.6 };
  if (m.includes('carbon') || m.includes('argon')) return { input: 0.5, cache: 0.05, output: 3 };
  return { input: 1.25, cache: 0.125, output: 10 };
}

function estimateCostUsd(model, inputTokens, cacheReadTokens, outputTokens) {
  const rates = pricingForModel(model);
  return (
    ((inputTokens || 0) * rates.input +
      (cacheReadTokens || 0) * rates.cache +
      (outputTokens || 0) * rates.output) /
    1_000_000
  );
}

function toDayKey(iso) {
  if (!iso || typeof iso !== 'string') return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function inferProjectFromText(text) {
  if (!text || typeof text !== 'string') return '';
  const wsMatch = /(?:Active Workspaces|Command Working Directory):\s*(?:\n\s*-\s*)?([^\n]+)/i.exec(text);
  const raw = wsMatch ? wsMatch[1].trim() : '';
  if (raw && (raw.includes('/') || raw.includes('\\'))) {
    const clean = raw.replace(/[\\/]+$/, '');
    const base = clean.split(/[\\/]/).pop() || '';
    if (base && base !== '.gemini' && base !== 'tmp') return base;
  }
  const pathMatch = /(?:\/Users\/[^/\s"'`]+|[A-Za-z]:\\Users\\[^\\\s"'`]+|\/home\/[^/\s"'`]+)[\\/](?:[^/\\\s"'`]+[\\/])*([^/\\\s"'`]+)[\\/](?:common|src|app|packages|tests|package\.json|README\.md|AGENTS\.md)/i.exec(text);
  if (pathMatch && pathMatch[1] && !['brain', '.gemini', 'antigravity'].includes(pathMatch[1])) {
    return pathMatch[1];
  }
  return '';
}

function getBrainDir(options = {}) {
  const env = options.env || process.env;
  if (options.brainDir) return options.brainDir;
  if (env.ANTIGRAVITY_BRAIN_DIR) return env.ANTIGRAVITY_BRAIN_DIR;
  if (env.GEMINI_HOME) return path.join(env.GEMINI_HOME, 'antigravity', 'brain');
  const home = options.home || os.homedir();
  return path.join(home, '.gemini', 'antigravity', 'brain');
}

function extractConversationId(key, options = {}) {
  if (!key || typeof key !== 'string') return '';
  if (key === 'default' || key === '/' || key === 'new') return '';
  const clean = key.split('?')[0].split('#')[0];
  const match = clean.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (match) return match[0];

  if (key.startsWith('conv:')) {
    const query = key.replace(/^conv:/, '').trim().toLowerCase();
    if (query.length >= 3) {
      try {
        const brainDir = getBrainDir(options);
        if (fs.existsSync(brainDir)) {
          const entries = fs.readdirSync(brainDir, { withFileTypes: true });
          for (const ent of entries) {
            if (!ent.isDirectory() || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(ent.name)) continue;
            const logFile = path.join(brainDir, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
            if (!fs.existsSync(logFile)) continue;
            let fd = null;
            try {
              fd = fs.openSync(logFile, 'r');
              const buf = Buffer.alloc(2048);
              const bytesRead = fs.readSync(fd, buf, 0, 2048, 0);
              const chunk = buf.toString('utf8', 0, bytesRead).toLowerCase();
              if (chunk.includes(query.slice(0, 40))) {
                return ent.name;
              }
            } finally {
              if (fd !== null) fs.closeSync(fd);
            }
          }
        }
      } catch {}
    }
  }
  return '';
}

function parseTranscriptContent(content) {
  if (!content || typeof content !== 'string') return null;
  const lines = content.trim().split('\n');
  let turns = 0;
  let steps = 0;
  let messages = 0;
  let totalChars = 0;
  let codeChars = 0;
  let imageTokens = 0;
  let imageCount = 0;
  let latestApiTokens = 0;
  let latestInputTokens = 0;
  let latestCacheReadTokens = 0;
  let latestOutputTokens = 0;
  let totalInputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalOutputTokens = 0;
  let estimatedCostUsd = 0;
  let errorCount = 0;
  let latestModel = '';
  let firstAt = '';
  let lastAt = '';
  let isSubagent = false;
  let projectHint = '';
  let modelDurationMs = 0;
  let toolDurationMs = 0;
  let pendingCharsAfterApi = 0;
  let pendingCodeCharsAfterApi = 0;
  let pendingTurnsAfterApi = 0;
  const blocks = [];
  const images = [];
  const compactions = [];
  const compactionByTurn = new Map();
  const promptKeyCounts = new Map();
  const parsedEntries = [];
  const modelsMap = Object.create(null);
  const dailyMap = Object.create(null);
  const modelOutcomes = Object.create(null);
  const events = [];
  const errors = [];
  let lastTurnPromptKey = '';
  let lastValidTs = 0;
  const pushOutcome = (modelId, ok, atStr) => {
    if (!modelId || modelId === 'unknown') return;
    const parsedTs = atStr ? Date.parse(atStr) : NaN;
    const t = Number.isFinite(parsedTs) ? parsedTs : lastValidTs || 0;
    const list = modelOutcomes[modelId] || (modelOutcomes[modelId] = []);
    list.push({ t, o: ok ? 1 : 0 });
    if (list.length > 40) list.shift();
  };

  function normalizeKey(str) {
    return String(str || '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[*`#_]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function recordCompaction(turnNum, promptKey) {
    if (turnNum < 1) return;
    const existing = compactionByTurn.get(turnNum);
    if (existing) {
      existing.count++;
      return;
    }
    const entry = {
      turn: turnNum,
      count: 1,
      promptKey: promptKey || '',
      nextPromptKey: '',
      responseTail: ''
    };
    compactionByTurn.set(turnNum, entry);
    compactions.push(entry);
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    try {
      const obj = JSON.parse(line);
      const ts = obj.created_at ? Date.parse(obj.created_at) : NaN;
      if (obj.created_at && Number.isFinite(ts)) {
        if (!firstAt) firstAt = obj.created_at;
        lastAt = obj.created_at;
        lastValidTs = ts;
      }
      parsedEntries.push({
        type: obj.type,
        ts: Number.isFinite(ts) ? ts : null,
        at: obj.created_at || '',
        step: obj.step_index != null ? obj.step_index : i,
        model: typeof obj.model === 'string' ? obj.model : '',
        inputTokens: typeof obj.input_tokens === 'number' ? obj.input_tokens : 0,
        cacheReadTokens: typeof obj.cache_read_tokens === 'number' ? obj.cache_read_tokens : 0,
        outputTokens: typeof obj.output_tokens === 'number' ? obj.output_tokens : 0,
        hasTools: Array.isArray(obj.tool_calls) && obj.tool_calls.length > 0,
      });
      if (!projectHint && typeof obj.content === 'string') {
        projectHint = inferProjectFromText(obj.content);
      }
      if (!projectHint && Array.isArray(obj.tool_calls)) {
        projectHint = inferProjectFromText(JSON.stringify(obj.tool_calls).slice(0, 1200));
      }
      if (obj.type === 'USER_INPUT') {
        turns++;
        messages++;
        if (turns === 1 && typeof obj.content === 'string') {
          if (!/<USER_REQUEST>/i.test(obj.content) && /subagent|delegat|role:/i.test(obj.content.slice(0, 300))) {
            isSubagent = true;
          }
        }
        pendingTurnsAfterApi++;
        const reqMatch = obj.content?.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
        const rawPrompt = (obj.content || '').replace(/<[^>]+>/g, ' ').trim();
        lastTurnPromptKey = normalizeKey(reqMatch ? reqMatch[1] : rawPrompt).slice(0, 40);
        if (lastTurnPromptKey) {
          promptKeyCounts.set(lastTurnPromptKey, (promptKeyCounts.get(lastTurnPromptKey) || 0) + 1);
        }
        const prevCompaction = compactionByTurn.get(turns - 1);
        if (prevCompaction && !prevCompaction.nextPromptKey && lastTurnPromptKey) {
          prevCompaction.nextPromptKey = lastTurnPromptKey;
        }
        const promptSnippet = rawPrompt.slice(0, 80);
        const promptCode = (obj.content?.match(/```[\s\S]*?```/g) || []).reduce((acc, c) => acc + c.length, 0);
        const len = obj.content?.length || 0;
        const key = 'p:turn-' + turns + ':' + (promptSnippet || ('Turn ' + turns));
        blocks.push([key, { length: len, codeChars: promptCode }]);
        totalChars += len;
        codeChars += promptCode;
        pendingCharsAfterApi += len;
        pendingCodeCharsAfterApi += promptCode;

        if (Array.isArray(obj.media)) {
          for (const m of obj.media) {
            imageCount++;
            const imgKey = m.uri || ('img-' + imageCount);
            images.push([imgKey, 258]);
            imageTokens += 258;
          }
        }

      } else if (obj.type === 'CHECKPOINT') {
        recordCompaction(turns, lastTurnPromptKey);
        if (typeof obj.input_tokens === 'number' || typeof obj.output_tokens === 'number' || typeof obj.cache_read_tokens === 'number') {
          const inTok = typeof obj.input_tokens === 'number' ? obj.input_tokens : 0;
          const cacheTok = typeof obj.cache_read_tokens === 'number' ? obj.cache_read_tokens : 0;
          const outTok = typeof obj.output_tokens === 'number' ? obj.output_tokens : 0;
          const modelId = (typeof obj.model === 'string' && obj.model) || latestModel || 'unknown';
          const stepCost = estimateCostUsd(modelId, inTok, cacheTok, outTok);
          totalInputTokens += inTok;
          totalCacheReadTokens += cacheTok;
          totalOutputTokens += outTok;
          estimatedCostUsd += stepCost;
          const day = toDayKey(obj.created_at);
          if (day) {
            const d = dailyMap[day] || (dailyMap[day] = { tokens: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, requests: 0, errors: 0, costUsd: 0 });
            d.tokens += inTok + cacheTok + outTok;
            d.inputTokens += inTok;
            d.cacheReadTokens += cacheTok;
            d.outputTokens += outTok;
            d.requests += 1;
            d.costUsd += stepCost;
          }
        }

      } else if (obj.type === 'ERROR_MESSAGE') {
        errorCount++;
        const modelId = (typeof obj.model === 'string' && obj.model) || latestModel || 'unknown';
        const m = modelsMap[modelId] || (modelsMap[modelId] = { requests: 0, errors: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0, speedSum: 0, speedCount: 0 });
        m.errors += 1;
        pushOutcome(modelId, false, obj.created_at);
        const day = toDayKey(obj.created_at);
        if (day) {
          const d = dailyMap[day] || (dailyMap[day] = { tokens: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, requests: 0, errors: 0, costUsd: 0 });
          d.errors += 1;
        }
        errors.push({
          at: obj.created_at || '',
          model: modelId,
          message: String(obj.error || obj.content || 'Unknown error').replace(/\s+/g, ' ').trim().slice(0, 220),
        });

      } else if (obj.type === 'PLANNER_RESPONSE') {
        steps++;
        messages++;
        if (typeof obj.model === 'string' && obj.model) latestModel = obj.model;
        if (typeof obj.input_tokens === 'number' || typeof obj.output_tokens === 'number' || typeof obj.cache_read_tokens === 'number') {
          const inTok = typeof obj.input_tokens === 'number' ? obj.input_tokens : 0;
          const cacheTok = typeof obj.cache_read_tokens === 'number' ? obj.cache_read_tokens : 0;
          const outTok = typeof obj.output_tokens === 'number' ? obj.output_tokens : 0;
          const t = inTok + cacheTok + outTok;
          if (t > 0) {
            latestApiTokens = t;
            latestInputTokens = inTok;
            latestCacheReadTokens = cacheTok;
            latestOutputTokens = outTok;
            totalInputTokens += inTok;
            totalCacheReadTokens += cacheTok;
            totalOutputTokens += outTok;
            const modelId = (typeof obj.model === 'string' && obj.model) || latestModel || 'unknown';
            const stepCost = estimateCostUsd(modelId, inTok, cacheTok, outTok);
            estimatedCostUsd += stepCost;
            const m = modelsMap[modelId] || (modelsMap[modelId] = { requests: 0, errors: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0, speedSum: 0, speedCount: 0 });
            m.requests += 1;
            m.inputTokens += inTok;
            m.cacheReadTokens += cacheTok;
            m.outputTokens += outTok;
            m.totalTokens += t;
            m.costUsd += stepCost;
            pushOutcome(modelId, true, obj.created_at);
            const day = toDayKey(obj.created_at);
            if (day) {
              const d = dailyMap[day] || (dailyMap[day] = { tokens: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, requests: 0, errors: 0, costUsd: 0 });
              d.tokens += t;
              d.inputTokens += inTok;
              d.cacheReadTokens += cacheTok;
              d.outputTokens += outTok;
              d.requests += 1;
              d.costUsd += stepCost;
            }
            pendingCharsAfterApi = 0;
            pendingCodeCharsAfterApi = 0;
            pendingTurnsAfterApi = 0;
          }
        }

        let stepChars = 0;
        let stepCode = 0;
        if (obj.content) {
          const activeCompaction = compactionByTurn.get(turns);
          if (activeCompaction) {
            const normTail = normalizeKey(obj.content.slice(-320)).slice(-40);
            if (normTail) activeCompaction.responseTail = normTail;
          }
          const respCode = (obj.content.match(/```[\s\S]*?```/g) || []).reduce((acc, c) => acc + c.length, 0);
          stepChars += obj.content.length;
          stepCode += respCode;
        }
        if (obj.thinking && typeof obj.thinking === 'string') {
          stepChars += obj.thinking.length;
          stepCode += obj.thinking.length;
        }
        if (Array.isArray(obj.tool_calls) && obj.tool_calls.length > 0) {
          const tcStr = JSON.stringify(obj.tool_calls);
          stepChars += tcStr.length;
          stepCode += tcStr.length;
        }
        if (stepChars > 0) {
          const key = 'r:step-' + (obj.step_index != null ? obj.step_index : blocks.length);
          blocks.push([key, { length: stepChars, codeChars: stepCode }]);
          totalChars += stepChars;
          codeChars += stepCode;
        }
      } else if (obj.type === 'GENERIC') {
        const len = obj.content?.length || 0;
        if (len > 0) {
          const code = (obj.content.match(/```[\s\S]*?```/g) || []).reduce((acc, c) => acc + c.length, 0) || len;
          const key = 'g:step-' + (obj.step_index != null ? obj.step_index : blocks.length);
          blocks.push([key, { length: len, codeChars: code }]);
          totalChars += len;
          codeChars += code;
          pendingCharsAfterApi += len;
          pendingCodeCharsAfterApi += code;
        }
      } else if (obj.type === 'SYSTEM_MESSAGE') {
        const len = obj.content?.length || 0;
        if (len > 0) {
          const code = (obj.content.match(/```[\s\S]*?```/g) || []).reduce((acc, c) => acc + c.length, 0);
          const key = 's:step-' + (obj.step_index != null ? obj.step_index : blocks.length);
          blocks.push([key, { length: len, codeChars: code }]);
          totalChars += len;
          codeChars += code;
          pendingCharsAfterApi += len;
          pendingCodeCharsAfterApi += code;
        }
      }
    } catch {}
  }

  for (const event of compactions) {
    if (promptKeyCounts.get(event.promptKey) > 1) event.promptKey = '';
    if (promptKeyCounts.get(event.nextPromptKey) > 1) event.nextPromptKey = '';
  }

  // Compute per-step throughput & model vs tool durations from entry timestamps.
  const throughputSeries = [];
  let speedSum = 0;
  let speedCount = 0;
  let peakTokPerSec = 0;
  let latestTokPerSec = 0;
  for (let idx = 0; idx < parsedEntries.length; idx++) {
    const cur = parsedEntries[idx];
    const next = parsedEntries[idx + 1];
    const dt = cur.ts !== null && next && next.ts !== null ? next.ts - cur.ts : null;
    if (cur.type === 'PLANNER_RESPONSE') {
      const validDt = dt !== null && dt >= 300 && dt <= 600000 ? dt : null;
      if (validDt) modelDurationMs += validDt;
      let tokPerSec = 0;
      if (validDt && cur.outputTokens > 0) {
        const rawSpeed = (cur.outputTokens / validDt) * 1000;
        if (rawSpeed >= 0.5 && rawSpeed <= 2000) {
          tokPerSec = Math.round(rawSpeed * 10) / 10;
          speedSum += tokPerSec;
          speedCount++;
          if (tokPerSec > peakTokPerSec) peakTokPerSec = tokPerSec;
          latestTokPerSec = tokPerSec;
          const modelId = cur.model || latestModel || 'unknown';
          if (modelsMap[modelId]) {
            modelsMap[modelId].speedSum += tokPerSec;
            modelsMap[modelId].speedCount += 1;
          }
          throughputSeries.push({
            step: cur.step,
            tokPerSec,
            outputTokens: cur.outputTokens,
            durationMs: validDt,
            model: modelId,
            at: cur.at,
          });
        }
      }
      if (cur.inputTokens + cur.cacheReadTokens + cur.outputTokens > 0) {
        const modelId = cur.model || latestModel || 'unknown';
        events.push({
          at: cur.at,
          model: modelId,
          inputTokens: cur.inputTokens,
          cacheReadTokens: cur.cacheReadTokens,
          outputTokens: cur.outputTokens,
          durationMs: validDt || 0,
          tokPerSec,
          costUsd: Math.round(estimateCostUsd(modelId, cur.inputTokens, cur.cacheReadTokens, cur.outputTokens) * 10000) / 10000,
          ok: true,
        });
      }
    } else if (cur.type === 'GENERIC') {
      if (dt !== null && dt >= 0 && dt <= 600000) toolDurationMs += dt;
    }
  }

  const totalTokens = totalInputTokens + totalCacheReadTokens + totalOutputTokens;
  const cacheDenominator = totalInputTokens + totalCacheReadTokens;
  const cacheHitRate = cacheDenominator > 0
    ? Math.round((totalCacheReadTokens / cacheDenominator) * 1000) / 10
    : 0;
  const avgTokPerSec = speedCount > 0 ? Math.round((speedSum / speedCount) * 10) / 10 : 0;

  return {
    turns,
    steps,
    messages,
    chars: totalChars,
    codeChars,
    imageTokens,
    imageCount,
    apiTokens: latestApiTokens,
    inputTokens: latestInputTokens,
    cacheReadTokens: latestCacheReadTokens,
    outputTokens: latestOutputTokens,
    totalInputTokens,
    totalCacheReadTokens,
    totalOutputTokens,
    totalTokens,
    cacheHitRate,
    estimatedCostUsd: Math.round(estimatedCostUsd * 10000) / 10000,
    errorCount,
    latestModel,
    firstAt,
    lastAt,
    isSubagent,
    projectHint,
    avgTokPerSec,
    peakTokPerSec,
    latestTokPerSec,
    modelDurationMs,
    toolDurationMs,
    throughputSeries: throughputSeries.slice(-40),
    models: modelsMap,
    modelOutcomes,
    daily: dailyMap,
    events: events.slice(-30),
    errors: errors.slice(-20),
    pendingChars: pendingCharsAfterApi,
    pendingCodeChars: pendingCodeCharsAfterApi,
    pendingTurns: pendingTurnsAfterApi,
    blocks,
    images,
    compactions,
  };
}

function readTranscriptStats(conversationKey, options = {}) {
  const id = extractConversationId(conversationKey, options);
  if (!id) return null;
  const brainDir = getBrainDir(options);
  const logsDir = path.join(brainDir, id, '.system_generated', 'logs');
  const fullFile = path.join(logsDir, 'transcript_full.jsonl');
  const normalFile = path.join(logsDir, 'transcript.jsonl');

  try {
    let fileToRead = null;
    let fileStat = null;
    if (fs.existsSync(fullFile)) {
      fileToRead = fullFile;
      fileStat = fs.statSync(fullFile);
    } else if (fs.existsSync(normalFile)) {
      fileToRead = normalFile;
      fileStat = fs.statSync(normalFile);
    }
    if (!fileToRead || !fileStat.isFile() || fileStat.size > MAX_TRANSCRIPT_BYTES) return null;
    const stamp = `${fileStat.mtimeMs}:${fileStat.ctimeMs}:${fileStat.size}:${fileStat.ino}`;
    const cached = transcriptCache.get(fileToRead);
    if (cached?.stamp === stamp) return {...cached.stats, updatedAt: Date.now()};

    const content = fs.readFileSync(fileToRead, 'utf8');
    const parsed = parseTranscriptContent(content);
    if (!parsed) return null;

    const stats = {
      conversationId: id,
      maxChars: parsed.chars,
      maxCodeChars: parsed.codeChars,
      maxTurns: parsed.turns,
      maxImageTokens: parsed.imageTokens,
      maxDocTokens: 0,
      systemTokens: 1500,
      apiTokens: parsed.apiTokens,
      inputTokens: parsed.inputTokens,
      cacheReadTokens: parsed.cacheReadTokens,
      outputTokens: parsed.outputTokens,
      steps: parsed.steps,
      totalInputTokens: parsed.totalInputTokens,
      totalCacheReadTokens: parsed.totalCacheReadTokens,
      totalOutputTokens: parsed.totalOutputTokens,
      totalTokens: parsed.totalTokens,
      cacheHitRate: parsed.cacheHitRate,
      estimatedCostUsd: parsed.estimatedCostUsd,
      errorCount: parsed.errorCount,
      latestModel: parsed.latestModel,
      avgTokPerSec: parsed.avgTokPerSec,
      peakTokPerSec: parsed.peakTokPerSec,
      latestTokPerSec: parsed.latestTokPerSec,
      modelDurationMs: parsed.modelDurationMs,
      toolDurationMs: parsed.toolDurationMs,
      throughputSeries: parsed.throughputSeries,
      pendingChars: parsed.pendingChars,
      pendingCodeChars: parsed.pendingCodeChars,
      pendingTurns: parsed.pendingTurns,
      mtime: fileStat ? fileStat.mtimeMs : Date.now(),
      blocks: parsed.blocks,
      images: parsed.images,
      documents: [],
      compactions: parsed.compactions,
      updatedAt: Date.now()
    };
    transcriptCache.delete(fileToRead);
    transcriptCache.set(fileToRead, {stamp, stats});
    while (transcriptCache.size > 16) transcriptCache.delete(transcriptCache.keys().next().value);
    return {...stats};
  } catch {
    return null;
  }
}

function readUsageAnalytics(options = {}) {
  const brainDir = getBrainDir(options);
  const projectMap = options.projectMap && typeof options.projectMap === 'object' ? options.projectMap : {};
  const sessions = [];
  const allEvents = [];
  const allErrors = [];
  const projectsSet = new Set();
  const seenFiles = new Set();

  try {
    if (!fs.existsSync(brainDir)) {
      return { generatedAt: Date.now(), projects: [], sessions: [], recentEvents: [], recentErrors: [], modelHealth: {} };
    }
    const entries = fs.readdirSync(brainDir, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory() || !UUID_DIR_RE.test(ent.name)) continue;
      const logsDir = path.join(brainDir, ent.name, '.system_generated', 'logs');
      const compactFile = path.join(logsDir, 'transcript.jsonl');
      const fullFile = path.join(logsDir, 'transcript_full.jsonl');
      const fileToRead = fs.existsSync(compactFile) ? compactFile : fs.existsSync(fullFile) ? fullFile : null;
      if (!fileToRead) continue;
      let stat;
      try {
        stat = fs.lstatSync(fileToRead);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_TRANSCRIPT_BYTES) continue;
      seenFiles.add(fileToRead);
      const stamp = `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
      let summary = analyticsFileCache.get(fileToRead);
      if (!summary || summary.stamp !== stamp) {
        let parsed = null;
        try {
          parsed = parseTranscriptContent(fs.readFileSync(fileToRead, 'utf8'));
        } catch {
          continue;
        }
        if (!parsed) continue;
        let topModel = '';
        let topModelTokens = -1;
        for (const [mName, mStat] of Object.entries(parsed.models)) {
          if (mStat.totalTokens > topModelTokens) {
            topModelTokens = mStat.totalTokens;
            topModel = mName;
          }
        }
        summary = {
          stamp,
          id: ent.name,
          projectHint: parsed.projectHint || '',
          isSubagent: parsed.isSubagent,
          firstAt: parsed.firstAt || new Date(stat.birthtimeMs || stat.mtimeMs).toISOString(),
          lastAt: parsed.lastAt || new Date(stat.mtimeMs).toISOString(),
          turns: parsed.turns,
          steps: parsed.steps,
          messages: parsed.messages,
          inputTokens: parsed.totalInputTokens,
          cacheReadTokens: parsed.totalCacheReadTokens,
          outputTokens: parsed.totalOutputTokens,
          totalTokens: parsed.totalTokens,
          costUsd: parsed.estimatedCostUsd,
          errorCount: parsed.errorCount,
          topModel: topModel || parsed.latestModel || '',
          models: parsed.models,
          modelOutcomes: parsed.modelOutcomes || {},
          daily: parsed.daily,
          events: parsed.events.map((e) => ({ ...e, sessionId: ent.name })),
          errors: parsed.errors.map((e) => ({ ...e, sessionId: ent.name })),
        };
        analyticsFileCache.set(fileToRead, summary);
      }

      const project = projectMap[ent.name] || summary.projectHint || '';
      if (project) projectsSet.add(project);
      sessions.push({
        id: summary.id,
        project,
        isSubagent: summary.isSubagent,
        firstAt: summary.firstAt,
        lastAt: summary.lastAt,
        turns: summary.turns,
        steps: summary.steps,
        messages: summary.messages,
        inputTokens: summary.inputTokens,
        cacheReadTokens: summary.cacheReadTokens,
        outputTokens: summary.outputTokens,
        totalTokens: summary.totalTokens,
        costUsd: summary.costUsd,
        errorCount: summary.errorCount,
        topModel: summary.topModel,
        models: summary.models,
        modelOutcomes: summary.modelOutcomes || {},
        daily: summary.daily,
      });
      for (const ev of summary.events) allEvents.push({ ...ev, project });
      for (const er of summary.errors) allErrors.push({ ...er, project });
    }
    for (const key of analyticsFileCache.keys()) {
      if (!seenFiles.has(key)) analyticsFileCache.delete(key);
    }
  } catch {
    /* Non-fatal: return whatever could be safely read. */
  }

  allEvents.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  allErrors.sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  // Build accurate per-model health from full request/error totals + chronological last 40 outcomes.
  const modelTotals = Object.create(null);
  const outcomesByModel = Object.create(null);
  for (const s of sessions) {
    for (const [mName, mStat] of Object.entries(s.models || {})) {
      if (!mName || mName === 'unknown') continue;
      const t = modelTotals[mName] || (modelTotals[mName] = { ok: 0, err: 0 });
      t.ok += mStat.requests || 0;
      t.err += mStat.errors || 0;
    }
    for (const [mName, list] of Object.entries(s.modelOutcomes || {})) {
      if (!mName || mName === 'unknown' || !Array.isArray(list)) continue;
      const bucket = outcomesByModel[mName] || (outcomesByModel[mName] = []);
      for (const item of list) bucket.push(item);
    }
  }
  const modelHealth = Object.create(null);
  for (const [m, totals] of Object.entries(modelTotals)) {
    const total = totals.ok + totals.err;
    if (total <= 0) continue;
    const raw = (outcomesByModel[m] || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0));
    const recent = raw.slice(-40).map((item) => item.o);
    modelHealth[m] = {
      total,
      ok: totals.ok,
      errors: totals.err,
      rate: Math.round((totals.ok / total) * 100),
      recent,
    };
  }

  return {
    generatedAt: Date.now(),
    projects: [...projectsSet].sort((a, b) => a.localeCompare(b)),
    sessions,
    recentEvents: allEvents.slice(0, 120),
    recentErrors: allErrors.slice(0, 80),
    modelHealth,
  };
}

module.exports = {
  getBrainDir,
  extractConversationId,
  parseTranscriptContent,
  readTranscriptStats,
  readUsageAnalytics,
  estimateCostUsd,
};
