"use strict";
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const runFile = promisify(execFile);

const MAX_TEXT_LENGTH = 12000;
const MAX_CHUNK_LENGTH = 1400;
const REQUEST_TIMEOUT_MS = 12000;
const CACHE_LIMIT = 800;
const PROXY_CACHE_TTL_MS = 30000;
const RATE_LIMIT_BASE_MS = 30000;
const RATE_LIMIT_MIN_RETRY_AFTER_MS = 5000;
const RATE_LIMIT_MAX_MS = 300000;
const CURL_STATUS_MARKER = "\n__AGPA_HTTP_STATUS__:";

const ALLOWED_TARGET_LANGS = new Map([
  ["zh", "zh-CN"],
  ["zh-cn", "zh-CN"],
  ["zh-hans", "zh-CN"],
  ["zh-tw", "zh-TW"],
  ["zh-hant", "zh-TW"],
  ["en", "en"],
  ["ja", "ja"],
  ["ko", "ko"],
  ["de", "de"],
  ["fr", "fr"],
  ["es", "es"],
  ["it", "it"],
]);

const translationCache = new Map();
let cachedProxy = { value: null, expiresAt: 0 };
let rateLimitUntil = 0;
let rateLimitStrikeCount = 0;

function isRateLimitStatus(status) {
  return status === 429 || status === 403;
}

function parseRetryAfterMs(raw) {
  if (raw == null) return undefined;
  const text = String(raw).trim();
  if (!text) return undefined;
  const sec = Number(text);
  if (Number.isFinite(sec) && sec > 0) {
    return Math.min(
      RATE_LIMIT_MAX_MS,
      Math.max(RATE_LIMIT_MIN_RETRY_AFTER_MS, Math.round(sec * 1000)),
    );
  }
  const ts = Date.parse(text);
  if (Number.isFinite(ts)) {
    const diff = ts - Date.now();
    if (diff > 0) {
      return Math.min(
        RATE_LIMIT_MAX_MS,
        Math.max(RATE_LIMIT_MIN_RETRY_AFTER_MS, Math.round(diff)),
      );
    }
  }
  return undefined;
}

function createTranslationHttpError(status, retryAfterMs, message) {
  const err = Error(message || `Translation HTTP ${status}`);
  err.status = status;
  err.rateLimited = isRateLimitStatus(status);
  if (Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    err.retryAfterMs = retryAfterMs;
  }
  return err;
}

function triggerRateLimitCooldown(err) {
  const now = Date.now();
  rateLimitStrikeCount = Math.min(rateLimitStrikeCount + 1, 6);
  const backoff = Math.min(
    RATE_LIMIT_MAX_MS,
    RATE_LIMIT_BASE_MS * Math.pow(2, rateLimitStrikeCount - 1),
  );
  const waitMs =
    Number.isFinite(err?.retryAfterMs) && err.retryAfterMs > 0
      ? Math.min(
          RATE_LIMIT_MAX_MS,
          Math.max(RATE_LIMIT_MIN_RETRY_AFTER_MS, err.retryAfterMs),
        )
      : backoff;
  rateLimitUntil = Math.max(rateLimitUntil, now + waitMs);
  if (err && typeof err === "object") {
    err.rateLimited = true;
    err.retryAfterMs = Math.max(1000, rateLimitUntil - now);
  }
  return rateLimitUntil;
}

function resetRateLimitCooldown() {
  rateLimitUntil = 0;
  rateLimitStrikeCount = 0;
}

function getRateLimitState() {
  const remainingMs = Math.max(0, rateLimitUntil - Date.now());
  return {
    active: remainingMs > 0,
    until: rateLimitUntil,
    remainingMs,
    strikeCount: rateLimitStrikeCount,
  };
}

function normalizeTargetLang(raw) {
  const key = String(raw || "zh-CN")
    .trim()
    .toLowerCase();
  return ALLOWED_TARGET_LANGS.get(key) || null;
}

function splitTextIntoChunks(text, maxLen = MAX_CHUNK_LENGTH) {
  const normalized = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const paragraphs = normalized.split(/\n{2,}/);
  const chunks = [];
  let current = "";

  const pushOversized = (part) => {
    const sentences = part.split(/(?<=[.!?。！？\n])\s+/);
    let buf = "";
    for (const s of sentences) {
      if (!s) continue;
      if (s.length > maxLen) {
        if (buf) {
          chunks.push(buf);
          buf = "";
        }
        for (let i = 0; i < s.length; i += maxLen) {
          chunks.push(s.slice(i, i + maxLen));
        }
        continue;
      }
      const next = buf ? `${buf} ${s}` : s;
      if (next.length > maxLen) {
        if (buf) chunks.push(buf);
        buf = s;
      } else {
        buf = next;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    if (trimmed.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      pushOversized(trimmed);
      continue;
    }
    const candidate = current ? `${current}\n\n${trimmed}` : trimmed;
    if (candidate.length > maxLen) {
      if (current) chunks.push(current);
      current = trimmed;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function parseGoogleTranslateResponse(data) {
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw Error("Invalid translation response.");
  }
  let out = "";
  for (const seg of data[0]) {
    if (Array.isArray(seg) && typeof seg[0] === "string") {
      out += seg[0];
    }
  }
  const result = out.trim();
  if (!result) throw Error("Empty translation response.");
  return result;
}

function buildGoogleTranslateUrl(chunk, targetLang) {
  const params = new URLSearchParams({
    client: "gtx",
    sl: "auto",
    tl: targetLang,
    dt: "t",
    q: chunk,
  });
  return `https://translate.googleapis.com/translate_a/single?${params.toString()}`;
}

function parseMacScutilProxy(output) {
  const text = String(output || "");
  const readVal = (key) => {
    const m = new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, "m").exec(text);
    return m ? m[1].trim() : "";
  };
  if (readVal("HTTPSEnable") === "1") {
    const host = readVal("HTTPSProxy");
    const port = readVal("HTTPSPort");
    if (host && /^\d+$/.test(port)) return `http://${host}:${port}`;
  }
  if (readVal("HTTPEnable") === "1") {
    const host = readVal("HTTPProxy");
    const port = readVal("HTTPPort");
    if (host && /^\d+$/.test(port)) return `http://${host}:${port}`;
  }
  if (readVal("SOCKSEnable") === "1") {
    const host = readVal("SOCKSProxy");
    const port = readVal("SOCKSPort");
    if (host && /^\d+$/.test(port)) return `socks5h://${host}:${port}`;
  }
  return null;
}

function parseWindowsProxy(output) {
  const text = String(output || "");
  if (!/ProxyEnable\s+REG_DWORD\s+0x1/i.test(text)) return null;
  const m = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(text);
  if (!m) return null;
  const raw = m[1].trim();
  if (!raw) return null;
  if (raw.includes("=")) {
    const pairs = Object.fromEntries(
      raw
        .split(";")
        .map((s) => s.split("=").map((x) => x.trim()))
        .filter(([k, v]) => k && v),
    );
    const pick = pairs.https || pairs.http || pairs.socks;
    if (!pick) return null;
    if (/^[a-z0-9+.-]+:\/\//i.test(pick)) return pick;
    return pairs.socks && pick === pairs.socks
      ? `socks5h://${pick}`
      : `http://${pick}`;
  }
  return /^[a-z0-9+.-]+:\/\//i.test(raw) ? raw : `http://${raw}`;
}

async function detectProxyUrl({ env = process.env, platform = process.platform } = {}) {
  const envProxy =
    env.HTTPS_PROXY ||
    env.https_proxy ||
    env.ALL_PROXY ||
    env.all_proxy ||
    env.HTTP_PROXY ||
    env.http_proxy ||
    "";
  if (envProxy.trim()) return envProxy.trim();

  const now = Date.now();
  if (cachedProxy.expiresAt > now) return cachedProxy.value;

  let detected = null;
  try {
    if (platform === "darwin") {
      const { stdout } = await runFile("/usr/sbin/scutil", ["--proxy"], {
        timeout: 2000,
      });
      detected = parseMacScutilProxy(stdout);
    } else if (platform === "win32") {
      const { stdout } = await runFile(
        "reg",
        [
          "query",
          "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",
        ],
        { timeout: 2000, windowsHide: true },
      );
      detected = parseWindowsProxy(stdout);
    }
  } catch {}
  cachedProxy = { value: detected, expiresAt: now + PROXY_CACHE_TTL_MS };
  return detected;
}

async function fetchJsonViaCurl(url, proxyUrl, { exec = runFile } = {}) {
  const args = [
    "-sS",
    "--max-time",
    String(Math.ceil(REQUEST_TIMEOUT_MS / 1000)),
    "-H",
    "User-Agent: Mozilla/5.0",
    "-w",
    `${CURL_STATUS_MARKER}%{http_code}`,
  ];
  if (proxyUrl) args.push("--proxy", proxyUrl);
  args.push(url);
  const bin = process.platform === "win32" ? "curl.exe" : "curl";
  const { stdout } = await exec(bin, args, {
    timeout: REQUEST_TIMEOUT_MS + 2000,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  });
  const text = String(stdout || "");
  const markerIdx = text.lastIndexOf(CURL_STATUS_MARKER);
  if (markerIdx === -1) {
    return JSON.parse(text);
  }
  const body = text.slice(0, markerIdx);
  const status = Number.parseInt(
    text.slice(markerIdx + CURL_STATUS_MARKER.length).trim(),
    10,
  );
  if (!Number.isFinite(status) || status < 200 || status >= 300) {
    throw createTranslationHttpError(Number.isFinite(status) ? status : 0);
  }
  return JSON.parse(body);
}

async function fetchJsonDefault(
  url,
  { detectProxy = detectProxyUrl, curlFetch = fetchJsonViaCurl, httpFetch = fetch } = {},
) {
  const proxyUrl = await detectProxy();
  if (proxyUrl) {
    try {
      return await curlFetch(url, proxyUrl);
    } catch (err) {
      // Never amplify upstream 429/403 rate limits by falling back to direct fetch
      if (err?.rateLimited) throw err;
    }
  }
  const response = await httpFetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Accept: "application/json,text/plain,*/*",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    const retryAfterMs = parseRetryAfterMs(
      response.headers?.get?.("retry-after"),
    );
    throw createTranslationHttpError(response.status, retryAfterMs);
  }
  return response.json();
}

function getCacheKey(targetLang, text) {
  const digest = crypto.createHash("sha256").update(text).digest("hex");
  return `${targetLang}:${digest}`;
}

function rememberCache(key, value) {
  if (translationCache.has(key)) translationCache.delete(key);
  translationCache.set(key, value);
  while (translationCache.size > CACHE_LIMIT) {
    const oldest = translationCache.keys().next().value;
    translationCache.delete(oldest);
  }
}

function splitIntoParagraphs(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

async function translateText(text, targetLang = "zh-CN", { fetcher } = {}) {
  const tl = normalizeTargetLang(targetLang);
  if (!tl) throw Error("Unsupported target language.");
  if (typeof text !== "string") throw Error("Invalid text to translate.");
  const trimmed = text.replace(/\r\n/g, "\n").trim();
  if (!trimmed) throw Error("Empty text to translate.");
  if (trimmed.length > MAX_TEXT_LENGTH) {
    throw Error("Text exceeds translation length limit.");
  }

  const paragraphs = splitIntoParagraphs(trimmed);
  const fetchJson =
    typeof fetcher === "function"
      ? async (url) => {
          const res = await fetcher(url);
          if (res && typeof res.json === "function") {
            if (res.ok === false) {
              const retryAfterMs = parseRetryAfterMs(
                res.headers?.get?.("retry-after"),
              );
              throw createTranslationHttpError(res.status, retryAfterMs);
            }
            return res.json();
          }
          return res;
        }
      : fetchJsonDefault;

  let allCached = true;
  const translatedParagraphs = [];
  for (const para of paragraphs) {
    const paraKey = getCacheKey(tl, para);
    if (translationCache.has(paraKey)) {
      translatedParagraphs.push(translationCache.get(paraKey));
      continue;
    }
    const now = Date.now();
    if (rateLimitUntil > now) {
      throw createTranslationHttpError(
        429,
        Math.max(1000, rateLimitUntil - now),
        "Translation rate limited.",
      );
    }
    allCached = false;
    const chunks = splitTextIntoChunks(para, MAX_CHUNK_LENGTH);
    const chunkParts = [];
    for (const chunk of chunks) {
      const url = buildGoogleTranslateUrl(chunk, tl);
      let data;
      try {
        data = await fetchJson(url);
      } catch (err) {
        if (err?.rateLimited) {
          triggerRateLimitCooldown(err);
        }
        throw err;
      }
      resetRateLimitCooldown();
      chunkParts.push(parseGoogleTranslateResponse(data));
    }
    const translatedPara = chunkParts.join("\n");
    rememberCache(paraKey, translatedPara);
    translatedParagraphs.push(translatedPara);
  }

  const translated = translatedParagraphs.join("\n\n");
  return {
    text: translated,
    targetLang: tl,
    cached: allCached,
    engine: "google-translate",
  };
}

function clearCache() {
  translationCache.clear();
  cachedProxy = { value: null, expiresAt: 0 };
  resetRateLimitCooldown();
}

module.exports = {
  MAX_TEXT_LENGTH,
  MAX_CHUNK_LENGTH,
  normalizeTargetLang,
  splitIntoParagraphs,
  splitTextIntoChunks,
  parseGoogleTranslateResponse,
  buildGoogleTranslateUrl,
  parseMacScutilProxy,
  parseWindowsProxy,
  parseRetryAfterMs,
  fetchJsonViaCurl,
  fetchJsonDefault,
  getRateLimitState,
  translateText,
  clearCache,
};
