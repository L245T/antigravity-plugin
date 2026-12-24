'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let DatabaseSync = null;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {}
const transcriptCache = new Map();
const analyticsFileCache = new Map();
const routedModelDbCache = new Map();
const MAX_TRANSCRIPT_CACHE = 32;
const MAX_ANALYTICS_CACHE = 2000;
const MAX_ROUTED_DB_CACHE = 64;
const MAX_FULL_TRANSCRIPT_BYTES = 32 * 1024 * 1024;
const MAX_TRANSCRIPT_BYTES = 160 * 1024 * 1024;
const MAX_CONV_DB_BYTES = 2 * 1024 * 1024 * 1024;
const UUID_DIR_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lruGet(map, key) {
  if (!map.has(key)) return undefined;
  const val = map.get(key);
  map.delete(key);
  map.set(key, val);
  return val;
}

function lruSet(map, key, val, limit) {
  map.delete(key);
  map.set(key, val);
  while (map.size > limit) {
    map.delete(map.keys().next().value);
  }
}

function pruneCaches({ idle = false, aggressive = false } = {}) {
  if (aggressive) {
    transcriptCache.clear();
    routedModelDbCache.clear();
    analyticsFileCache.clear();
    browserTailCache.clear();
    consumedBrowserCalls.clear();
    browserDirCache = { brainDir: '', scannedAt: 0, files: [] };
    return cacheStats();
  }
  if (idle) {
    routedModelDbCache.clear();
    browserTailCache.clear();
    browserDirCache = { brainDir: '', scannedAt: 0, files: [] };
    pruneConsumedBrowserCalls(Date.now());
    while (transcriptCache.size > 4) {
      transcriptCache.delete(transcriptCache.keys().next().value);
    }
    while (analyticsFileCache.size > 64) {
      analyticsFileCache.delete(analyticsFileCache.keys().next().value);
    }
    return cacheStats();
  }
  while (transcriptCache.size > MAX_TRANSCRIPT_CACHE) {
    transcriptCache.delete(transcriptCache.keys().next().value);
  }
  while (routedModelDbCache.size > MAX_ROUTED_DB_CACHE) {
    routedModelDbCache.delete(routedModelDbCache.keys().next().value);
  }
  while (analyticsFileCache.size > MAX_ANALYTICS_CACHE) {
    analyticsFileCache.delete(analyticsFileCache.keys().next().value);
  }
  while (browserTailCache.size > MAX_BROWSER_TAIL_CACHE) {
    browserTailCache.delete(browserTailCache.keys().next().value);
  }
  pruneConsumedBrowserCalls(Date.now());
  return cacheStats();
}

function cacheStats() {
  return {
    transcripts: transcriptCache.size,
    analytics: analyticsFileCache.size,
    routedDb: routedModelDbCache.size,
  };
}

function pricingForModel(model) {
  const m = String(model || '').toLowerCase();
  if (m.includes('opus')) return { input: 15, cache: 1.5, output: 75 };
  if (m.includes('sonnet')) return { input: 3, cache: 0.3, output: 15 };
  if (m.includes('haiku')) return { input: 0.8, cache: 0.08, output: 4 };
  if (m.includes('hydrogen') || m.includes('helium') || m.includes('flash') || m.includes('lite')) return { input: 0.15, cache: 0.015, output: 0.6 };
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

function getConversationsDir(options = {}) {
  if (options.conversationsDir) return options.conversationsDir;
  const env = options.env || process.env;
  if (env.ANTIGRAVITY_CONVERSATIONS_DIR) return env.ANTIGRAVITY_CONVERSATIONS_DIR;
  return path.join(path.dirname(getBrainDir(options)), 'conversations');
}

function readProtoVarint(buf, pos) {
  let result = 0n;
  let shift = 0n;
  while (pos < buf.length && shift <= 63n) {
    const byte = buf[pos++];
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return [Number(result), pos];
    shift += 7n;
  }
  return [null, buf.length];
}

function decodeProtoDurationMs(buf, start, end) {
  let seconds = 0;
  let nanos = 0;
  let hasField = false;
  let p = start;
  while (p < end) {
    const [tag, p1] = readProtoVarint(buf, p);
    if (tag === null) break;
    const field = tag >>> 3;
    const wire = tag & 7;
    p = p1;
    if (wire === 0) {
      const [val, p2] = readProtoVarint(buf, p);
      if (val === null) break;
      p = p2;
      if (field === 1) {
        if (!Number.isFinite(val) || val < 0 || val >= 86400) return 0;
        seconds = val;
        hasField = true;
      } else if (field === 2) {
        if (!Number.isFinite(val) || val < 0 || val >= 1e9) return 0;
        nanos = val;
        hasField = true;
      }
    } else if (wire === 1) {
      p += 8;
    } else if (wire === 5) {
      p += 4;
    } else if (wire === 2) {
      const [len, p2] = readProtoVarint(buf, p);
      if (len === null || len < 0 || p2 + len > end) break;
      p = p2 + len;
    } else {
      break;
    }
  }
  if (!hasField) return 0;
  return Math.round(seconds * 1000 + nanos / 1e6);
}

function decodeGenMetadataStepInfo(rawData) {
  if (!rawData || !rawData.length) return null;
  const buf = Buffer.isBuffer(rawData) ? rawData : Buffer.from(rawData);
  const steps = [];
  let routedModel = '';
  let ttftMs = 0;
  let streamingDurationMs = 0;
  let pos = 0;
  while (pos < buf.length) {
    const [tag, p1] = readProtoVarint(buf, pos);
    if (tag === null) break;
    const field = tag >>> 3;
    const wire = tag & 7;
    pos = p1;
    if (wire === 0) {
      const [val, p2] = readProtoVarint(buf, pos);
      if (val === null) break;
      pos = p2;
      if (field === 2 && Number.isInteger(val) && val >= 0) steps.push(val);
    } else if (wire === 1) {
      pos += 8;
    } else if (wire === 5) {
      pos += 4;
    } else if (wire === 2) {
      const [len, p2] = readProtoVarint(buf, pos);
      if (len === null || len < 0 || p2 + len > buf.length) break;
      pos = p2;
      const end = pos + len;
      if (field === 2) {
        let sp = pos;
        while (sp < end) {
          const [sv, sp2] = readProtoVarint(buf, sp);
          if (sv === null) break;
          if (Number.isInteger(sv) && sv >= 0) steps.push(sv);
          sp = sp2;
        }
      } else if (field === 1) {
        // chatModel submessage:
        //   field 11: time_to_first_token (google.protobuf.Duration)
        //   field 12: streaming_duration (google.protobuf.Duration)
        //   field 19: response_model (actual backend routed model ID, e.g. gemini-4-neon-r)
        let mp = pos;
        while (mp < end) {
          const [mtag, mp1] = readProtoVarint(buf, mp);
          if (mtag === null) break;
          const mfield = mtag >>> 3;
          const mwire = mtag & 7;
          mp = mp1;
          if (mwire === 0) {
            const [, mp2] = readProtoVarint(buf, mp);
            mp = mp2;
          } else if (mwire === 1) {
            mp += 8;
          } else if (mwire === 5) {
            mp += 4;
          } else if (mwire === 2) {
            const [mlen, mp2] = readProtoVarint(buf, mp);
            if (mlen === null || mlen < 0 || mp2 + mlen > end) break;
            mp = mp2;
            if (mfield === 11 && !ttftMs && mlen > 0 && mlen <= 32) {
              ttftMs = decodeProtoDurationMs(buf, mp, mp + mlen);
            } else if (mfield === 12 && !streamingDurationMs && mlen > 0 && mlen <= 32) {
              streamingDurationMs = decodeProtoDurationMs(buf, mp, mp + mlen);
            } else if (mfield === 19 && !routedModel && mlen > 0 && mlen <= 120) {
              const str = buf.subarray(mp, mp + mlen).toString('utf8').trim();
              if (/^[\x21-\x7e]+$/.test(str)) routedModel = str;
            }
            mp += mlen;
          } else {
            break;
          }
        }
      }
      pos = end;
    } else {
      break;
    }
  }
  if (!steps.length || (!routedModel && ttftMs <= 0 && streamingDurationMs <= 0)) return null;
  return { steps, routedModel, ttftMs, streamingDurationMs };
}

function decodeGenMetadataRoutedModel(rawData) {
  const info = decodeGenMetadataStepInfo(rawData);
  if (!info || !info.routedModel) return null;
  return { steps: info.steps, routedModel: info.routedModel };
}

function getConversationDbStamp(dbPath) {
  try {
    const stat = fs.statSync(dbPath);
    if (!stat.isFile() || stat.size > MAX_CONV_DB_BYTES) return null;
    let walPart = '';
    try {
      const wal = fs.statSync(dbPath + '-wal');
      if (wal.isFile()) walPart = `:${wal.mtimeMs}:${wal.size}`;
    } catch {}
    return {
      stamp: `${stat.mtimeMs}:${stat.size}:${stat.ino}${walPart}`,
      ino: Number(stat.ino),
    };
  } catch {
    return null;
  }
}

function readRoutedModelsForConversation(id, options = {}) {
  if (!DatabaseSync || !id || !UUID_DIR_RE.test(id)) return { stamp: '', map: null, stepMeta: null };
  const dbPath = path.join(getConversationsDir(options), `${id}.db`);
  const stampInfo = getConversationDbStamp(dbPath);
  if (!stampInfo) return { stamp: '', map: null, stepMeta: null };
  const { stamp, ino } = stampInfo;
  const limit = Number.isInteger(options.genMetaLimit) && options.genMetaLimit > 0 ? options.genMetaLimit : 0;
  const cacheKey = `${dbPath}#${limit}`;
  const cached = lruGet(routedModelDbCache, cacheKey);
  if (cached?.stamp === stamp) return { stamp, map: cached.map, stepMeta: cached.stepMeta };

  let map = null;
  let stepMeta = null;
  let maxIdx = -1;
  let db = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    let didIncremental = false;
    if (limit === 0 && cached && cached.ino === ino && Number.isInteger(cached.maxIdx) && cached.maxIdx >= 0) {
      const newRows = db.prepare('SELECT idx, data FROM gen_metadata WHERE idx > ? ORDER BY idx DESC').all(cached.maxIdx);
      if (newRows.length > 0) {
        map = new Map(cached.map || []);
        stepMeta = new Map(cached.stepMeta || []);
        const seenSteps = new Set();
        for (const row of newRows) {
          if (!row?.data) continue;
          const decoded = decodeGenMetadataStepInfo(row.data);
          if (!decoded) continue;
          for (const stepIdx of decoded.steps) {
            if (seenSteps.has(stepIdx)) continue;
            seenSteps.add(stepIdx);
            if (decoded.routedModel) map.set(stepIdx, decoded.routedModel);
            stepMeta.set(stepIdx, {
              routedModel: decoded.routedModel,
              ttftMs: decoded.ttftMs,
              streamingDurationMs: decoded.streamingDurationMs,
            });
          }
        }
        maxIdx = Number.isInteger(newRows[0]?.idx) ? newRows[0].idx : cached.maxIdx;
        didIncremental = true;
      } else {
        const latest = db.prepare('SELECT MAX(idx) AS maxIdx FROM gen_metadata').get();
        const latestIdx = Number.isInteger(latest?.maxIdx) ? latest.maxIdx : -1;
        if (latestIdx === cached.maxIdx) {
          map = cached.map;
          stepMeta = cached.stepMeta;
          maxIdx = cached.maxIdx;
          didIncremental = true;
        }
      }
    }
    if (!didIncremental) {
      map = new Map();
      stepMeta = new Map();
      const sql = limit > 0
        ? 'SELECT idx, data FROM gen_metadata ORDER BY idx DESC LIMIT ?'
        : 'SELECT idx, data FROM gen_metadata ORDER BY idx DESC';
      const rows = limit > 0 ? db.prepare(sql).all(limit) : db.prepare(sql).all();
      if (rows.length > 0 && Number.isInteger(rows[0]?.idx)) {
        maxIdx = rows[0].idx;
      }
      for (const row of rows) {
        if (!row?.data) continue;
        const decoded = decodeGenMetadataStepInfo(row.data);
        if (!decoded) continue;
        for (const stepIdx of decoded.steps) {
          if (decoded.routedModel && !map.has(stepIdx)) map.set(stepIdx, decoded.routedModel);
          if (!stepMeta.has(stepIdx)) {
            stepMeta.set(stepIdx, {
              routedModel: decoded.routedModel,
              ttftMs: decoded.ttftMs,
              streamingDurationMs: decoded.streamingDurationMs,
            });
          }
        }
      }
    }
  } catch {
    return { stamp, map: null, stepMeta: null };
  } finally {
    if (db) {
      try {
        db.close();
      } catch {}
    }
  }
  const mapOut = map && map.size > 0 ? map : null;
  const stepMetaOut = stepMeta && stepMeta.size > 0 ? stepMeta : null;
  lruSet(routedModelDbCache, cacheKey, { stamp, ino, maxIdx, map: mapOut, stepMeta: stepMetaOut }, MAX_ROUTED_DB_CACHE);
  return { stamp, map: mapOut, stepMeta: stepMetaOut };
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

function parseTranscriptContent(content, options = {}) {
  if (!content || typeof content !== 'string') return null;
  const routedByStep = options?.routedByStep instanceof Map ? options.routedByStep : null;
  const genMetaByStep = options?.genMetaByStep instanceof Map ? options.genMetaByStep : null;
  const resolveStepModel = (stepIndex, fallbackModel) => {
    if (Number.isInteger(stepIndex)) {
      const routed = (routedByStep && routedByStep.get(stepIndex)) || (genMetaByStep && genMetaByStep.get(stepIndex)?.routedModel) || '';
      if (routed) return { modelId: routed, routedModel: routed };
    }
    return { modelId: fallbackModel, routedModel: '' };
  };
  const resolvePlannerDurations = (stepIndex, outputTokens, nextEntry, tsDiffMs) => {
    const meta = genMetaByStep && Number.isInteger(stepIndex) ? genMetaByStep.get(stepIndex) : null;
    if (meta) {
      const streamMs = meta.streamingDurationMs > 0 ? meta.streamingDurationMs : 0;
      const totalMs = (meta.ttftMs > 0 ? meta.ttftMs : 0) + streamMs;
      if (streamMs >= 250 && streamMs <= 600000) {
        const streamSpeed = outputTokens > 0 ? (outputTokens / streamMs) * 1000 : 0;
        if (streamSpeed > 2000 && totalMs > streamMs && totalMs <= 600000 && (outputTokens / totalMs) * 1000 <= 2000) {
          return { speedDt: totalMs, modelDt: totalMs };
        }
        return { speedDt: streamMs, modelDt: totalMs >= streamMs && totalMs <= 600000 ? totalMs : streamMs };
      }
      if (totalMs >= 250 && totalMs <= 600000) {
        return { speedDt: totalMs, modelDt: totalMs };
      }
    }
    if (nextEntry && nextEntry.type !== 'USER_INPUT' && tsDiffMs !== null && tsDiffMs >= 300 && tsDiffMs <= 600000) {
      return { speedDt: tsDiffMs, modelDt: tsDiffMs };
    }
    return { speedDt: null, modelDt: null };
  };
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
  let latestResolvedModel = '';
  const requestedToRouted = new Map();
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
        turn: obj.type === 'USER_INPUT' ? turns + 1 : turns,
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
        const rawErrModel = typeof obj.model === 'string' && obj.model ? obj.model : '';
        const stepResolved = resolveStepModel(obj.step_index, '');
        const modelId =
          stepResolved.routedModel ||
          (rawErrModel ? (requestedToRouted.get(rawErrModel) || rawErrModel) : '') ||
          latestResolvedModel ||
          latestModel ||
          'unknown';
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
            const requestedModel = (typeof obj.model === 'string' && obj.model) || latestModel || 'unknown';
            const { modelId, routedModel } = resolveStepModel(obj.step_index, requestedModel);
            latestResolvedModel = modelId;
            if (requestedModel && routedModel) requestedToRouted.set(requestedModel, routedModel);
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

  // Compute per-step and per-turn throughput & model vs tool durations from entry timestamps.
  const throughputSeries = [];
  const turnBuckets = new Map();
  const turnTimings = new Map();
  const ensureTurnTiming = (turnNum) => {
    let tt = turnTimings.get(turnNum);
    if (!tt) {
      tt = {
        turn: turnNum,
        startTs: null,
        lastEntryTs: null,
        lastPlannerTs: null,
        lastPlannerStep: null,
        lastPlannerOut: 0,
        steps: 0,
        modelMs: 0,
        toolMs: 0,
      };
      turnTimings.set(turnNum, tt);
    }
    return tt;
  };
  let speedSum = 0;
  let speedCount = 0;
  let peakTokPerSec = 0;
  let latestTokPerSec = 0;
  for (let idx = 0; idx < parsedEntries.length; idx++) {
    const cur = parsedEntries[idx];
    const next = parsedEntries[idx + 1];
    const dt = cur.ts !== null && next && next.ts !== null ? next.ts - cur.ts : null;
    const sameTurnNext = Boolean(next && next.turn === cur.turn && cur.turn > 0);
    if (cur.turn > 0) {
      const tt = ensureTurnTiming(cur.turn);
      if (cur.type === 'USER_INPUT' && cur.ts !== null && tt.startTs === null) {
        tt.startTs = cur.ts;
      }
      if (cur.ts !== null) {
        if (tt.startTs === null) tt.startTs = cur.ts;
        tt.lastEntryTs = cur.ts;
      }
    }
    if (cur.type === 'PLANNER_RESPONSE') {
      const { speedDt: validDt, modelDt } = resolvePlannerDurations(cur.step, cur.outputTokens, next, dt);
      if (modelDt) modelDurationMs += modelDt;
      if (cur.turn > 0) {
        const tt = ensureTurnTiming(cur.turn);
        tt.steps += 1;
        if (modelDt) tt.modelMs += modelDt;
        if (cur.ts !== null) tt.lastPlannerTs = cur.ts;
        tt.lastPlannerStep = cur.step;
        tt.lastPlannerOut = cur.outputTokens || 0;
      }
      let tokPerSec = 0;
      if (validDt && cur.outputTokens > 0) {
        const rawSpeed = (cur.outputTokens / validDt) * 1000;
        if (rawSpeed >= 0.5 && rawSpeed <= 2000) {
          tokPerSec = Math.round(rawSpeed * 10) / 10;
          speedSum += tokPerSec;
          speedCount++;
          if (tokPerSec > peakTokPerSec) peakTokPerSec = tokPerSec;
          latestTokPerSec = tokPerSec;
          const requestedModel = cur.model || latestModel || 'unknown';
          const { modelId, routedModel } = resolveStepModel(cur.step, requestedModel);
          if (modelsMap[modelId]) {
            modelsMap[modelId].speedSum += tokPerSec;
            modelsMap[modelId].speedCount += 1;
          }
          const turnNum = cur.turn > 0 ? cur.turn : 1;
          throughputSeries.push({
            turn: turnNum,
            step: cur.step,
            tokPerSec,
            outputTokens: cur.outputTokens,
            durationMs: validDt,
            model: modelId,
            requestedModel,
            routedModel,
            at: cur.at,
          });
          let tb = turnBuckets.get(turnNum);
          if (!tb) {
            tb = {
              turn: turnNum,
              step: cur.step,
              steps: 0,
              outputTokens: 0,
              durationMs: 0,
              model: modelId,
              requestedModel,
              routedModel,
              at: cur.at,
            };
            turnBuckets.set(turnNum, tb);
          }
          tb.step = cur.step;
          tb.steps += 1;
          tb.outputTokens += cur.outputTokens;
          tb.durationMs += validDt;
          tb.model = modelId;
          tb.requestedModel = requestedModel;
          if (routedModel) tb.routedModel = routedModel;
          if (cur.at) tb.at = cur.at;
        }
      }
      if (cur.inputTokens + cur.cacheReadTokens + cur.outputTokens > 0) {
        const requestedModel = cur.model || latestModel || 'unknown';
        const { modelId, routedModel } = resolveStepModel(cur.step, requestedModel);
        events.push({
          at: cur.at,
          model: modelId,
          requestedModel,
          routedModel,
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
      if (dt !== null && dt >= 0 && dt <= 600000) {
        toolDurationMs += dt;
        if (sameTurnNext) {
          ensureTurnTiming(cur.turn).toolMs += dt;
        }
      }
    }
  }

  const turnThroughputSeries = Array.from(turnBuckets.values())
    .sort((a, b) => a.turn - b.turn)
    .map((tb) => ({
      turn: tb.turn,
      step: tb.step,
      steps: tb.steps,
      tokPerSec: tb.durationMs > 0 ? Math.round((tb.outputTokens / tb.durationMs) * 10000) / 10 : 0,
      outputTokens: tb.outputTokens,
      durationMs: tb.durationMs,
      model: tb.model,
      requestedModel: tb.requestedModel,
      routedModel: tb.routedModel,
      at: tb.at,
    }));

  const totalTokens = totalInputTokens + totalCacheReadTokens + totalOutputTokens;
  const cacheDenominator = totalInputTokens + totalCacheReadTokens;
  const cacheHitRate = cacheDenominator > 0
    ? Math.round((totalCacheReadTokens / cacheDenominator) * 1000) / 10
    : 0;
  const avgTokPerSec = speedCount > 0 ? Math.round((speedSum / speedCount) * 10) / 10 : 0;

  const turnDurations = [];
  for (const tt of Array.from(turnTimings.values()).sort((a, b) => a.turn - b.turn)) {
    if (tt.steps <= 0) continue;
    let finalStepMs = 0;
    const gm = tt.lastPlannerStep != null && genMetaByStep ? genMetaByStep.get(tt.lastPlannerStep) : null;
    const gmTotal = gm ? (gm.ttftMs || 0) + (gm.streamingDurationMs || 0) : 0;
    if (gmTotal > 0 && gmTotal <= 600000) {
      finalStepMs = gmTotal;
    } else if (tt.lastPlannerOut > 0 && (tt.lastEntryTs === null || tt.lastPlannerTs === null || tt.lastEntryTs <= tt.lastPlannerTs)) {
      const estRate = avgTokPerSec >= 5 ? avgTokPerSec : 80;
      finalStepMs = Math.max(200, Math.min(30000, Math.round((tt.lastPlannerOut / estRate) * 1000)));
    }
    let wallMs = 0;
    if (tt.startTs !== null && (tt.lastEntryTs !== null || tt.lastPlannerTs !== null)) {
      const anchorEnd = Math.max(tt.lastEntryTs ?? 0, tt.lastPlannerTs ?? 0);
      const endWithFinal =
        tt.lastPlannerTs !== null && anchorEnd <= tt.lastPlannerTs
          ? tt.lastPlannerTs + finalStepMs
          : anchorEnd;
      wallMs = Math.max(0, endWithFinal - tt.startTs);
    }
    const modelMs = Math.round(tt.modelMs);
    const toolMs = Math.round(tt.toolMs);
    const activeMs = modelMs + toolMs;
    const totalMs = Math.round(Math.max(wallMs, activeMs));
    if (totalMs <= 0) continue;
    const waitMs = totalMs > activeMs + 10000 ? Math.round(totalMs - activeMs) : 0;
    turnDurations.push({
      turn: tt.turn,
      totalMs,
      modelMs,
      toolMs,
      waitMs,
      steps: tt.steps,
    });
  }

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
    turnThroughputSeries,
    turnDurations,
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

function selectTranscriptFile(logsDir) {
  const fullFile = path.join(logsDir, 'transcript_full.jsonl');
  const normalFile = path.join(logsDir, 'transcript.jsonl');
  let fullStat = null;
  let normalStat = null;
  try {
    if (fs.existsSync(fullFile)) {
      const st = fs.lstatSync(fullFile);
      if (st.isFile() && !st.isSymbolicLink()) fullStat = st;
    }
  } catch {}
  if (fullStat && fullStat.size <= MAX_FULL_TRANSCRIPT_BYTES) {
    return { fileToRead: fullFile, fileStat: fullStat };
  }
  try {
    if (fs.existsSync(normalFile)) {
      const st = fs.lstatSync(normalFile);
      if (st.isFile() && !st.isSymbolicLink()) normalStat = st;
    }
  } catch {}
  // Long conversations can push transcript_full.jsonl past 32 MB while compact transcript.jsonl
  // stays much smaller and preserves all API usage, step timings, speeds, and compactions.
  if (normalStat && normalStat.size <= MAX_TRANSCRIPT_BYTES) {
    return { fileToRead: normalFile, fileStat: normalStat };
  }
  if (fullStat && fullStat.size <= MAX_TRANSCRIPT_BYTES) {
    return { fileToRead: fullFile, fileStat: fullStat };
  }
  return { fileToRead: null, fileStat: null };
}

function readTranscriptStats(conversationKey, options = {}) {
  const id = extractConversationId(conversationKey, options);
  if (!id) return null;
  const brainDir = getBrainDir(options);
  const logsDir = path.join(brainDir, id, '.system_generated', 'logs');

  try {
    const { fileToRead, fileStat } = selectTranscriptFile(logsDir);
    if (!fileToRead || !fileStat) return null;
    const routedInfo = readRoutedModelsForConversation(id, options);
    const stamp = `${fileStat.mtimeMs}:${fileStat.ctimeMs}:${fileStat.size}:${fileStat.ino}|${routedInfo.stamp}`;
    const cached = lruGet(transcriptCache, fileToRead);
    if (cached?.stamp === stamp) return {...cached.stats, updatedAt: Date.now()};

    const content = fs.readFileSync(fileToRead, 'utf8');
    const parsed = parseTranscriptContent(content, {
      routedByStep: routedInfo.map,
      genMetaByStep: routedInfo.stepMeta,
    });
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
      turnThroughputSeries: parsed.turnThroughputSeries,
      turnDurations: parsed.turnDurations,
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
    lruSet(transcriptCache, fileToRead, {stamp, stats}, MAX_TRANSCRIPT_CACHE);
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
      const routedInfo = readRoutedModelsForConversation(ent.name, options);
      const stamp = `${stat.mtimeMs}:${stat.size}:${stat.ino}|${routedInfo.stamp}`;
      let summary = lruGet(analyticsFileCache, fileToRead);
      if (!summary || summary.stamp !== stamp) {
        let parsed = null;
        try {
          parsed = parseTranscriptContent(fs.readFileSync(fileToRead, 'utf8'), {
            routedByStep: routedInfo.map,
            genMetaByStep: routedInfo.stepMeta,
          });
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
        lruSet(analyticsFileCache, fileToRead, summary, MAX_ANALYTICS_CACHE);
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
  return finalizeUsageAnalytics(sessions, allEvents, allErrors, projectsSet);
}

function finalizeUsageAnalytics(sessions, allEvents, allErrors, projectsSet) {
  allEvents.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  allErrors.sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  // Build accurate per-model health from full request/error totals + chronological last 40 outcomes.
  // Fold effort-suffixed error-only buckets (e.g. gemini-4-neon-high with 0 successes) into their routed base model (gemini-4-neon)
  // so errors from failed steps before gen_metadata routing are never isolated into a false 0% row.
  const effortSuffixRe = /-(?:extra-high|extra|high|medium|low|minimal)$/i;
  const knownSuccessModels = new Set();
  for (const s of sessions) {
    for (const [mName, mStat] of Object.entries(s.models || {})) {
      if (mName && mName !== 'unknown' && (mStat.requests || 0) > 0) knownSuccessModels.add(mName);
    }
  }
  const canonicalizeErrorOnlyModel = (mName) => {
    if (!mName || knownSuccessModels.has(mName)) return mName;
    const stripped = mName.replace(effortSuffixRe, '');
    if (stripped !== mName && knownSuccessModels.has(stripped)) return stripped;
    return mName;
  };
  for (const s of sessions) {
    for (const mName of Object.keys(s.models || {})) {
      const target = canonicalizeErrorOnlyModel(mName);
      if (target === mName) continue;
      const src = s.models[mName];
      const dst = s.models[target] || (s.models[target] = { requests: 0, errors: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0, speedSum: 0, speedCount: 0 });
      dst.requests += src.requests || 0;
      dst.errors += src.errors || 0;
      dst.inputTokens += src.inputTokens || 0;
      dst.cacheReadTokens += src.cacheReadTokens || 0;
      dst.outputTokens += src.outputTokens || 0;
      dst.totalTokens += src.totalTokens || 0;
      dst.costUsd += src.costUsd || 0;
      dst.speedSum += src.speedSum || 0;
      dst.speedCount += src.speedCount || 0;
      delete s.models[mName];
    }
    for (const mName of Object.keys(s.modelOutcomes || {})) {
      const target = canonicalizeErrorOnlyModel(mName);
      if (target === mName) continue;
      const dst = s.modelOutcomes[target] || (s.modelOutcomes[target] = []);
      for (const item of s.modelOutcomes[mName] || []) dst.push(item);
      delete s.modelOutcomes[mName];
    }
  }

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

async function readUsageAnalyticsAsync(options = {}) {
  const brainDir = getBrainDir(options);
  const projectMap = options.projectMap && typeof options.projectMap === 'object' ? options.projectMap : {};
  const sessions = [];
  const allEvents = [];
  const allErrors = [];
  const projectsSet = new Set();
  const seenFiles = new Set();
  const yieldLoop = () => new Promise((resolve) => setImmediate(resolve));

  try {
    let entries;
    try {
      entries = await fs.promises.readdir(brainDir, { withFileTypes: true });
    } catch {
      return { generatedAt: Date.now(), projects: [], sessions: [], recentEvents: [], recentErrors: [], modelHealth: {} };
    }
    let parsedUncached = 0;
    for (const ent of entries) {
      if (!ent.isDirectory() || !UUID_DIR_RE.test(ent.name)) continue;
      const logsDir = path.join(brainDir, ent.name, '.system_generated', 'logs');
      const compactFile = path.join(logsDir, 'transcript.jsonl');
      const fullFile = path.join(logsDir, 'transcript_full.jsonl');
      let fileToRead = null;
      let stat = null;
      for (const cand of [compactFile, fullFile]) {
        try {
          const s = await fs.promises.lstat(cand);
          if (s.isFile() && !s.isSymbolicLink() && s.size <= MAX_TRANSCRIPT_BYTES) {
            fileToRead = cand;
            stat = s;
            break;
          }
        } catch {}
      }
      if (!fileToRead || !stat) continue;
      seenFiles.add(fileToRead);
      const routedInfo = readRoutedModelsForConversation(ent.name, options);
      const stamp = `${stat.mtimeMs}:${stat.size}:${stat.ino}|${routedInfo.stamp}`;
      let summary = lruGet(analyticsFileCache, fileToRead);
      if (!summary || summary.stamp !== stamp) {
        let parsed = null;
        try {
          const content = await fs.promises.readFile(fileToRead, 'utf8');
          parsed = parseTranscriptContent(content, {
            routedByStep: routedInfo.map,
            genMetaByStep: routedInfo.stepMeta,
          });
        } catch {
          continue;
        }
        parsedUncached++;
        if (parsedUncached % 2 === 0) await yieldLoop();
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
        lruSet(analyticsFileCache, fileToRead, summary, MAX_ANALYTICS_CACHE);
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
    /* Non-fatal */
  }
  return finalizeUsageAnalytics(sessions, allEvents, allErrors, projectsSet);
}

const BROWSER_CALL_TAIL_BYTES = 262144;
const BROWSER_CALL_SCAN_LIMIT = 24;
const BROWSER_CALL_DEDUPE_TTL_MS = 60000;
const BROWSER_DIR_CACHE_TTL_MS = 400;
const MAX_BROWSER_TAIL_CACHE = 32;

const consumedBrowserCalls = new Map();
const browserTailCache = new Map();
let browserDirCache = { brainDir: '', scannedAt: 0, files: [] };

function clearConsumedBrowserCalls() {
  consumedBrowserCalls.clear();
}

function pruneConsumedBrowserCalls(now) {
  for (const [key, exp] of consumedBrowserCalls) {
    if (exp <= now) consumedBrowserCalls.delete(key);
  }
}

function unquoteJsonValue(raw) {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    trimmed === 'true' ||
    trimmed === 'false' ||
    trimmed === 'null' ||
    /^-?\d+(?:\.\d+)?$/.test(trimmed)
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {}
  }
  return trimmed;
}

function normalizeComparableValue(val, depth = 0) {
  if (depth > 3) return val;
  let cur = val;
  if (typeof cur === 'string') {
    const unq = unquoteJsonValue(cur);
    if (unq !== cur) {
      return normalizeComparableValue(unq, depth + 1);
    }
    return cur;
  }
  if (Array.isArray(cur)) {
    return cur.map((item) => normalizeComparableValue(item, depth + 1));
  }
  if (cur && typeof cur === 'object') {
    const out = {};
    for (const k of Object.keys(cur).sort()) {
      out[k] = normalizeComparableValue(cur[k], depth + 1);
    }
    return out;
  }
  return cur;
}

function stableComparableString(val) {
  const norm = normalizeComparableValue(val);
  if (typeof norm === 'string') return norm.slice(0, 120);
  if (norm === null || norm === undefined) return '';
  return JSON.stringify(norm);
}

function readTailUtf8(filePath, maxBytes = BROWSER_CALL_TAIL_BYTES) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const stat = fs.fstatSync(fd);
    if (!stat.size) return '';
    const size = Math.min(stat.size, maxBytes);
    const start = Math.max(0, stat.size - size);
    const buf = Buffer.allocUnsafe(size);
    const bytesRead = fs.readSync(fd, buf, 0, size, start);
    return buf.subarray(0, bytesRead).toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

async function readTailUtf8Async(filePath, maxBytes = BROWSER_CALL_TAIL_BYTES) {
  let handle;
  try {
    handle = await fs.promises.open(filePath, 'r');
    const stat = await handle.stat();
    if (!stat.size) return '';
    const size = Math.min(stat.size, maxBytes);
    const start = Math.max(0, stat.size - size);
    const buf = Buffer.allocUnsafe(size);
    const { bytesRead } = await handle.read(buf, 0, size, start);
    return buf.subarray(0, bytesRead).toString('utf8');
  } catch {
    return '';
  } finally {
    if (handle) {
      try {
        await handle.close();
      } catch {}
    }
  }
}

function parseTailRecords(tail) {
  if (!tail) return [];
  const rawLines = tail.split(/\r?\n/);
  const records = [];
  for (let li = 0; li < rawLines.length; li++) {
    const line = rawLines[li].trim();
    if (!line || line[0] !== '{') continue;
    try {
      records.push(JSON.parse(line));
    } catch {}
  }
  return records;
}

function getEffectiveArgKeys(incomingArgs) {
  if (!incomingArgs || typeof incomingArgs !== 'object') return [];
  return Object.keys(incomingArgs).filter(
    (k) => incomingArgs[k] !== undefined && incomingArgs[k] !== null && incomingArgs[k] !== '',
  );
}

function argsMatchScore(loggedArgsRaw, incomingArgs) {
  const keys = getEffectiveArgKeys(incomingArgs);
  if (!incomingArgs || typeof incomingArgs !== 'object') {
    return 0;
  }
  const parsed = unquoteJsonValue(loggedArgsRaw);
  const loggedObj =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'string'
        ? unquoteJsonValue(parsed)
        : null;
  if (!loggedObj || typeof loggedObj !== 'object' || Array.isArray(loggedObj)) {
    return keys.length === 0 ? 100 : 0;
  }
  if (!keys.length) return 100;
  let compared = 0;
  let matched = 0;
  for (const key of keys) {
    if (!(key in loggedObj)) continue;
    compared++;
    const a = stableComparableString(incomingArgs[key]);
    const b = stableComparableString(loggedObj[key]);
    if (a === b) matched++;
    else return -400;
  }
  if (compared > 0 && matched === compared) return 500;
  return 0;
}

function matchCandidateRecords(candidate, records, { toolName, serverName, incomingArgs, maxAgeMs, now, dedupe }) {
  if (!records.length) return null;
  const hasIncomingArgs = getEffectiveArgKeys(incomingArgs).length > 0;
  let genericAfter = 0;
  for (let ri = records.length - 1; ri >= 0; ri--) {
    const rec = records[ri];
    if (!rec || typeof rec !== 'object') continue;
    if (rec.type !== 'PLANNER_RESPONSE') {
      if (rec.type === 'USER' || rec.type === 'USER_INPUT') break;
      if (rec.type === 'GENERIC' || rec.type === 'TOOL_RESULT') genericAfter++;
      continue;
    }
    const createdMs = Date.parse(rec.created_at || '');
    const ageMs = Number.isFinite(createdMs)
      ? Math.max(0, now - createdMs)
      : Math.max(0, now - candidate.mtimeMs);
    if (ageMs > maxAgeMs) break;

    const toolCalls = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
    if (!toolCalls.length) break;
    const pending = genericAfter < toolCalls.length;
    const stepStamp = rec.step ?? rec.created_at ?? `${candidate.mtimeMs}:${ri}`;
    let matchedCall = null;
    let bestCallArgScore = -Infinity;
    for (let tci = 0; tci < toolCalls.length; tci++) {
      const tc = toolCalls[tci];
      if (!tc || typeof tc !== 'object') continue;
      const tcName = String(tc.name || '').trim();
      let isBrowserCall = false;
      let loggedToolName = '';
      let loggedArgs = null;
      if (tcName === 'call_mcp_tool') {
        const srv = String(unquoteJsonValue(tc.args?.ServerName) || '').trim();
        loggedToolName = String(unquoteJsonValue(tc.args?.ToolName) || '').trim();
        if (srv === serverName) {
          isBrowserCall = true;
          loggedArgs = tc.args?.Arguments;
        }
      } else if (toolName && tcName === toolName) {
        isBrowserCall = true;
        loggedToolName = tcName;
        loggedArgs = tc.args;
      }
      if (!isBrowserCall) continue;
      if (toolName && loggedToolName && loggedToolName !== toolName) continue;
      const callUid = `${candidate.id}|${stepStamp}|${tci}|${loggedToolName}`;
      if (dedupe && consumedBrowserCalls.has(callUid)) continue;
      const aScore = argsMatchScore(loggedArgs, incomingArgs);
      if (aScore > bestCallArgScore) {
        bestCallArgScore = aScore;
        matchedCall = { loggedToolName, argScore: aScore, callUid };
      }
    }
    if (matchedCall && matchedCall.argScore >= 0) {
      const exactArgsMatch = matchedCall.argScore >= 500;
      // Completed calls (!pending) are ONLY accepted when arguments match strictly & explicitly;
      // never match stale/no-arg completed calls just because they happened recently.
      const acceptable = pending
        ? !hasIncomingArgs || exactArgsMatch || matchedCall.argScore >= 0
        : exactArgsMatch && hasIncomingArgs;
      if (acceptable) {
        const recencyScore = Math.max(0, 120 - ageMs / 1000);
        const score = (pending ? 1000 : 0) + matchedCall.argScore + recencyScore;
        return {
          conversationId: candidate.id,
          pending,
          exactArgsMatch,
          score,
          ageMs,
          callUid: matchedCall.callUid,
        };
      }
    }
    break;
  }
  return null;
}

function finalizeBrowserCallMatches(matches, { hasIncomingArgs, now, dedupe }) {
  if (!matches.length) return null;
  matches.sort((a, b) => b.score - a.score);
  const top = matches[0];
  const second = matches.length > 1 ? matches[1] : null;
  const clearlyUnique =
    !second ||
    (top.pending &&
      top.exactArgsMatch &&
      !(second.pending && second.exactArgsMatch)) ||
    top.score - second.score >= 350;
  const strongMatch = top.exactArgsMatch || (top.pending && !hasIncomingArgs);
  const authoritative = Boolean(clearlyUnique && strongMatch);
  if (authoritative && dedupe && top.callUid) {
    consumedBrowserCalls.set(top.callUid, now + BROWSER_CALL_DEDUPE_TTL_MS);
  }
  return {
    conversationId: top.conversationId,
    pending: top.pending,
    exactArgsMatch: top.exactArgsMatch,
    authoritative,
    ambiguous: !clearlyUnique,
    candidateCount: matches.length,
    score: top.score,
    ageMs: top.ageMs,
  };
}

function findActiveBrowserCallConversation(toolParams = {}, options = {}) {
  const toolName = String(toolParams?.name || '').trim();
  const serverName = String(options.serverName || 'antigravity-plugin-browser').trim();
  const maxAgeMs = Number.isFinite(options.maxAgeMs) ? options.maxAgeMs : 180000;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const dedupe = options.dedupe !== false;
  pruneConsumedBrowserCalls(now);
  const brainDir = getBrainDir(options);
  if (!brainDir || !fs.existsSync(brainDir)) return null;

  let entries;
  try {
    entries = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    return null;
  }

  const recentFiles = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || !UUID_DIR_RE.test(ent.name)) continue;
    const logFile = path.join(brainDir, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
    let stat;
    try {
      stat = fs.statSync(logFile);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    if (now - stat.mtimeMs > maxAgeMs) continue;
    recentFiles.push({ id: ent.name, logFile, mtimeMs: stat.mtimeMs, size: stat.size });
  }
  if (!recentFiles.length) return null;
  recentFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const matches = [];
  const scanLimit = Math.min(recentFiles.length, BROWSER_CALL_SCAN_LIMIT);
  for (let i = 0; i < scanLimit; i++) {
    const candidate = recentFiles[i];
    const stamp = `${candidate.mtimeMs}:${candidate.size}`;
    let cached = browserTailCache.get(candidate.logFile);
    let records;
    if (cached && cached.stamp === stamp) {
      records = cached.records;
    } else {
      const tail = readTailUtf8(candidate.logFile, BROWSER_CALL_TAIL_BYTES);
      records = parseTailRecords(tail);
      lruSet(browserTailCache, candidate.logFile, { stamp, records }, MAX_BROWSER_TAIL_CACHE);
    }
    const hit = matchCandidateRecords(candidate, records, {
      toolName,
      serverName,
      incomingArgs: toolParams?.arguments,
      maxAgeMs,
      now,
      dedupe,
    });
    if (hit) matches.push(hit);
  }
  return finalizeBrowserCallMatches(matches, {
    hasIncomingArgs: getEffectiveArgKeys(toolParams?.arguments).length > 0,
    now,
    dedupe,
  });
}

async function findActiveBrowserCallConversationAsync(toolParams = {}, options = {}) {
  const toolName = String(toolParams?.name || '').trim();
  const serverName = String(options.serverName || 'antigravity-plugin-browser').trim();
  const maxAgeMs = Number.isFinite(options.maxAgeMs) ? options.maxAgeMs : 180000;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const dedupe = options.dedupe !== false;
  pruneConsumedBrowserCalls(now);
  const brainDir = getBrainDir(options);
  if (!brainDir) return null;

  let recentFiles;
  const useDirCache =
    options.useCache !== false &&
    browserDirCache.brainDir === brainDir &&
    now - browserDirCache.scannedAt >= 0 &&
    now - browserDirCache.scannedAt < BROWSER_DIR_CACHE_TTL_MS;
  if (useDirCache) {
    recentFiles = browserDirCache.files;
  } else {
    let entries;
    try {
      entries = await fs.promises.readdir(brainDir, { withFileTypes: true });
    } catch {
      return null;
    }
    const found = [];
    await Promise.all(
      entries
        .filter((ent) => ent.isDirectory() && UUID_DIR_RE.test(ent.name))
        .map(async (ent) => {
          const logFile = path.join(brainDir, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
          try {
            const stat = await fs.promises.stat(logFile);
            if (!stat.isFile()) return;
            if (now - stat.mtimeMs > maxAgeMs) return;
            found.push({ id: ent.name, logFile, mtimeMs: stat.mtimeMs, size: stat.size });
          } catch {}
        }),
    );
    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    recentFiles = found;
    browserDirCache = { brainDir, scannedAt: now, files: recentFiles };
  }
  if (!recentFiles.length) return null;

  const scanTargets = recentFiles.slice(0, BROWSER_CALL_SCAN_LIMIT);
  const matches = [];
  await Promise.all(
    scanTargets.map(async (candidate) => {
      let stat;
      try {
        stat = await fs.promises.stat(candidate.logFile);
        if (!stat.isFile()) return;
      } catch {
        return;
      }
      const freshCandidate = { ...candidate, mtimeMs: stat.mtimeMs, size: stat.size };
      const stamp = `${freshCandidate.mtimeMs}:${freshCandidate.size}`;
      const cached = browserTailCache.get(freshCandidate.logFile);
      let records;
      if (cached && cached.stamp === stamp) {
        records = cached.records;
      } else {
        const tail = await readTailUtf8Async(freshCandidate.logFile, BROWSER_CALL_TAIL_BYTES);
        records = parseTailRecords(tail);
        lruSet(browserTailCache, freshCandidate.logFile, { stamp, records }, MAX_BROWSER_TAIL_CACHE);
      }
      const hit = matchCandidateRecords(freshCandidate, records, {
        toolName,
        serverName,
        incomingArgs: toolParams?.arguments,
        maxAgeMs,
        now,
        dedupe,
      });
      if (hit) matches.push(hit);
    }),
  );
  return finalizeBrowserCallMatches(matches, {
    hasIncomingArgs: getEffectiveArgKeys(toolParams?.arguments).length > 0,
    now,
    dedupe,
  });
}

module.exports = {
  getBrainDir,
  getConversationsDir,
  extractConversationId,
  decodeGenMetadataStepInfo,
  decodeGenMetadataRoutedModel,
  readRoutedModelsForConversation,
  parseTranscriptContent,
  readTranscriptStats,
  readUsageAnalytics,
  readUsageAnalyticsAsync,
  estimateCostUsd,
  findActiveBrowserCallConversation,
  findActiveBrowserCallConversationAsync,
  clearConsumedBrowserCalls,
  pruneCaches,
  cacheStats,
};
