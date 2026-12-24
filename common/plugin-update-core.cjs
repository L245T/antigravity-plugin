"use strict";
const fs = require("node:fs/promises"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  zlib = require("node:zlib");
function json(bytes) {
  try {
    return JSON.parse(bytes);
  } catch {
    throw Error("invalidUpdate");
  }
}
const REPO = "L245T/antigravity-plugin",
  LIMIT = 40 * 1024 * 1024;
function packageArch(platform) {
  return platform === "darwin" ? "universal" : "x64";
}
function isSupportedTarget(platform, arch) {
  if (platform === "darwin") return arch === "arm64" || arch === "x64";
  return ["linux", "win32"].includes(platform) && arch === "x64";
}
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
function version(value) {
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-z.-]+))?$/i.exec(
    value || "",
  );
  if (
    !m ||
    value.length > 80 ||
    m.slice(1, 4).some((n) => !Number.isSafeInteger(Number(n)))
  )
    throw Error("invalidUpdate");
  const prerelease = m[4]
    ? m[4].split(".").map((id) => (/^\d+$/.test(id) ? Number(id) : id))
    : [];
  if (m[4] && prerelease.some((id) => id === "")) throw Error("invalidUpdate");
  return { numbers: m.slice(1, 4).map(Number), preview: !!m[4], prerelease };
}
function newer(candidate, current) {
  const a = version(candidate),
    b = version(current);
  for (let i = 0; i < 3; i++)
    if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] > b.numbers[i];
  // Stable release is always newer than a prerelease of the same X.Y.Z, and a prerelease never overwrites stable.
  if (!a.preview && !b.preview) return false;
  if (!a.preview && b.preview) return true;
  if (a.preview && !b.preview) return false;
  const len = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < len; i++) {
    if (i >= a.prerelease.length) return false;
    if (i >= b.prerelease.length) return true;
    const ai = a.prerelease[i];
    const bi = b.prerelease[i];
    if (ai === bi) continue;
    const aNum = typeof ai === "number";
    const bNum = typeof bi === "number";
    if (aNum && bNum) return ai > bi;
    if (aNum !== bNum) return !aNum; // SemVer 2.0: string identifiers have higher precedence than numeric
    return String(ai) > String(bi);
  }
  return false;
}
function safePath(value) {
  return (
    typeof value === "string" &&
    value.length < 240 &&
    !value.includes("\\") &&
    !/[\x00-\x1f:]/.test(value) &&
    !path.posix.isAbsolute(value) &&
    value
      .split("/")
      .every(
        (p) =>
          /^[A-Za-z0-9_.@-]+$/.test(p) &&
          !p.endsWith(".") &&
          !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(p) &&
          p !== "." &&
          p !== "..",
      ) &&
    (/^(common|linux|windows|macos|docs|assets|icons)\//.test(value) ||
      ["README.md", "LICENSE", "NOTICE.md"].includes(value)) &&
    !/^(icons\/(?:current|original)|.*\.agpa-lock)/.test(value)
  );
}
function platformKey(platform) {
  return platform === "win32"
    ? "windows"
    : platform === "darwin"
      ? "macos"
      : "linux";
}
function targets(manifest, platform) {
  if (
    manifest?.version !== 1 ||
    !["linux", "win32", "darwin"].includes(platform) ||
    !Array.isArray(manifest.common) ||
    !Array.isArray(manifest[platformKey(platform)])
  )
    throw Error("invalidUpdate");
  const files = [...manifest.common, ...manifest[platformKey(platform)]];
  if (files.length > 400) throw Error("invalidUpdate");
  const output = files.map((file) => {
    if (!safePath(file)) throw Error("invalidUpdate");
    const mapping = Object.entries(manifest.mappings || {}).find(([prefix]) =>
      file.startsWith(prefix),
    );
    const name = mapping ? mapping[1] + file.slice(mapping[0].length) : file;
    if (!safePath(name)) throw Error("invalidUpdate");
    return { source: file, name };
  });
  if (new Set(output.map((f) => f.name.toLowerCase())).size !== output.length)
    throw Error("invalidUpdate");
  return output;
}
function validatePackage(data, expected) {
  const expectedArch = packageArch(data?.platform);
  if (
    !data ||
    data.schema !== 1 ||
    data.version !== expected.version ||
    data.platform !== expected.platform ||
    data.arch !== expectedArch ||
    version(data.version).preview ||
    !Array.isArray(data.files) ||
    data.files.length > 400
  )
    throw Error("invalidUpdate");
  const files = new Map();
  let total = 0;
  for (const item of data.files) {
    if (
      !safePath(item?.name) ||
      typeof item.data !== "string" ||
      item.data.length > Math.ceil(25 * 1024 * 1024 / 3) * 4 ||
      item.data.length % 4 !== 0 ||
      /[^A-Za-z0-9+/=]/.test(item.data) ||
      files.has(item.name.toLowerCase())
    )
      throw Error("invalidUpdate");
    // Avoid repeated-group regex backtracking/stack growth on viewer bundles.
    const bytes = Buffer.from(item.data, "base64");
    if (bytes.toString("base64") !== item.data) throw Error("invalidUpdate");
    total += bytes.length;
    if (
      total > 25 * 1024 * 1024 ||
      item.size !== bytes.length ||
      hash(bytes) !== item.sha256
    )
      throw Error("invalidUpdate");
    files.set(item.name.toLowerCase(), {
      name: item.name,
      bytes,
      sha256: item.sha256,
    });
  }
  let manifest, versions;
  try {
    manifest = JSON.parse(files.get("common/distribution.json").bytes);
    versions = files.get("common/versions.cjs").bytes.toString();
  } catch {
    throw Error("invalidUpdate");
  }
  const wanted = targets(manifest, data.platform);
  if (
    wanted.length !== files.size ||
    wanted.some((f) => !files.has(f.name.toLowerCase())) ||
    !files.has("common/daemon.cjs") ||
    !files.has("common/plugin-update-worker.cjs") ||
    versions.match(/\bsuite\s*:\s*['"]([^'"]+)['"]/)?.[1] !== data.version
  )
    throw Error("invalidUpdate");
  return [...files.values()];
}
async function plain(file, limit = LIMIT) {
  try {
    const s = await fs.lstat(file);
    if (!s.isFile() || s.isSymbolicLink() || s.size > limit)
      throw Error("unsafeUpdatePath");
    return await fs.readFile(file);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function atomic(file, bytes, mode = 0o600) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + "." + crypto.randomUUID() + ".tmp";
  try {
    await fs.writeFile(tmp, bytes, { flag: "wx", mode });
    await fs.rename(tmp, file);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}
async function parents(root, name) {
  const base = await fs.lstat(root);
  if (!base.isDirectory() || base.isSymbolicLink())
    throw Error("unsafeUpdatePath");
  let directory = root;
  for (const part of name.split("/").slice(0, -1)) {
    directory = path.join(directory, part);
    const s = await fs
      .lstat(directory)
      .catch((e) => (e.code === "ENOENT" ? null : Promise.reject(e)));
    if (s && (!s.isDirectory() || s.isSymbolicLink()))
      throw Error("unsafeUpdatePath");
  }
  const s = await fs
    .lstat(path.join(root, name))
    .catch((e) => (e.code === "ENOENT" ? null : Promise.reject(e)));
  if (s && (!s.isFile() || s.isSymbolicLink())) throw Error("unsafeUpdatePath");
}
const PRISTINE_CACHE_TTL_MS = 10000;
const pristineCache = new Map();
function invalidatePristineCache(root) {
  if (root) pristineCache.delete(path.resolve(root));
  else pristineCache.clear();
}
async function receipt(root, platform, current) {
  const manifest = JSON.parse(
    await plain(path.join(root, "common/distribution.json")),
  );
  const files = {};
  for (const f of targets(manifest, platform)) {
    await parents(root, f.name);
    files[f.name] = hash(await plain(path.join(root, f.name)));
  }
  const value = { schema: 1, version: current, platform, files };
  await atomic(
    path.join(root, ".plugin-update-receipt.json"),
    JSON.stringify(value),
  );
  invalidatePristineCache(root);
  return value;
}
async function pristine(root, { force = false } = {}) {
  const key = path.resolve(root);
  const cached = !force ? pristineCache.get(key) : null;
  if (cached && Date.now() - cached.at < PRISTINE_CACHE_TTL_MS) {
    return cached.value;
  }
  let ok;
  try {
    const record = JSON.parse(
      await plain(path.join(root, ".plugin-update-receipt.json"), 200000),
    );
    if (
      record.schema !== 1 ||
      !record.files ||
      typeof record.files !== "object" ||
      Object.keys(record.files).length > 400
    ) {
      ok = false;
    } else {
      ok = true;
      for (const [name, digest] of Object.entries(record.files)) {
        if (!safePath(name)) { ok = false; break; }
        if (name.startsWith("icons/")) continue;
        await parents(root, name);
        const bytes = await plain(path.join(root, name));
        if (!bytes || hash(bytes) !== digest) { ok = false; break; }
      }
    }
  } catch {
    ok = false;
  }
  pristineCache.set(key, { value: ok, at: Date.now() });
  return ok;
}
async function applyPackage(root, data, expected, afterApply = async () => {}) {
  const files = validatePackage(data, expected);
  if (!(await pristine(root, { force: true }))) throw Error("localChanges");
  for (const f of files) await parents(root, f.name);
  // Stage all files and verify hashes in a temporary staging directory before mutating live files.
  const stageDir = path.join(root, ".plugin-update-staging-" + crypto.randomUUID());
  const journalFile = path.join(root, ".plugin-update-journal.json");
  const originals = new Map(),
    oldReceipt = await plain(path.join(root, ".plugin-update-receipt.json"));
  try {
    await fs.mkdir(stageDir, { recursive: true, mode: 0o700 });
    for (const f of files) {
      const stagedPath = path.join(stageDir, f.name);
      await fs.mkdir(path.dirname(stagedPath), { recursive: true, mode: 0o700 });
      const mode = f.name.endsWith(".sh") ? 0o700 : 0o600;
      await fs.writeFile(stagedPath, f.bytes, { mode, flag: "wx" });
    }
    await atomic(
      journalFile,
      JSON.stringify({
        schema: 1,
        version: data.version,
        at: Date.now(),
        files: files.map((f) => f.name),
      }),
    );
    for (const f of files) {
      const targetPath = path.join(root, f.name);
      originals.set(f.name, {
        bytes: await plain(targetPath),
        mode: await fs
          .stat(targetPath)
          .then((s) => s.mode & 0o777)
          .catch(() => 0o600),
      });
      await fs.mkdir(path.dirname(targetPath), { recursive: true, mode: 0o700 });
      await fs.rename(path.join(stageDir, f.name), targetPath);
    }
    await receipt(root, data.platform, data.version);
    await afterApply();
    await fs.rm(journalFile, { force: true }).catch(() => {});
  } catch (e) {
    for (const [name, previous] of [...originals].reverse()) {
      const bytes = previous.bytes;
      if (bytes === null) await fs.rm(path.join(root, name), { force: true }).catch(() => {});
      else await atomic(path.join(root, name), bytes, previous.mode).catch(() => {});
    }
    if (oldReceipt)
      await atomic(path.join(root, ".plugin-update-receipt.json"), oldReceipt).catch(() => {});
    await fs.rm(journalFile, { force: true }).catch(() => {});
    invalidatePristineCache(root);
    throw e;
  } finally {
    await fs.rm(stageDir, { recursive: true, force: true }).catch(() => {});
  }
}
async function body(url, limit = 2 * 1024 * 1024, fetcher = fetch) {
  const response = await fetcher(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Antigravity-Plugin-Updater",
      "Cache-Control": "no-cache",
    },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok)
    throw Error(
      response.status === 404
        ? "noRelease"
        : response.status === 403 || response.status === 429
          ? "rateLimited"
          : "network",
    );
  if (response.url) {
    const final = new URL(response.url);
    if (
      final.protocol !== "https:" ||
      ![
        "github.com",
        "api.github.com",
        "release-assets.githubusercontent.com",
        "objects.githubusercontent.com",
      ].includes(final.hostname)
    )
      throw Error("invalidUpdate");
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > limit) throw Error("invalidUpdate");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
function asset(release, name) {
  if (
    typeof release?.tag_name !== "string" ||
    !/^v\d+\.\d+\.\d+$/.test(release.tag_name) ||
    release.draft ||
    release.prerelease
  )
    throw Error("invalidUpdate");
  const a = release.assets?.find((a) => a.name === name);
  const prefix =
    "https://github.com/" +
    REPO +
    "/releases/download/" +
    release.tag_name +
    "/";
  if (!a || a.browser_download_url !== prefix + name)
    throw Error("invalidUpdate");
  return a.browser_download_url;
}
function cleanReleaseSection(raw) {
  if (typeof raw !== "string") return "";
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      /^(?:\*\*|__)?(?:完整更新日志|安装与更新指南|完整更新日誌|安裝與更新指南|Full Changelog|Install & Update)(?:[\s:：/]|$)/i.test(
        trimmed,
      )
    ) {
      break;
    }
    kept.push(line);
  }
  while (kept.length && (!kept[0].trim() || /^---+$/.test(kept[0].trim()))) {
    kept.shift();
  }
  while (
    kept.length &&
    (!kept[kept.length - 1].trim() ||
      /^---+$/.test(kept[kept.length - 1].trim()))
  ) {
    kept.pop();
  }
  return kept.join("\n").trim().slice(0, 24000);
}
const REQUIRES_RESTART_MARKER_RE =
  /<!--\s*agpa:requires-(?:full-)?restart\s*-->/i;
function parseRequiresFullRestart(manifest, releaseBody, platform) {
  if (manifest?.requiresFullRestart === true) return true;
  if (platform && manifest?.packages?.[platform]?.requiresFullRestart === true)
    return true;
  if (typeof releaseBody === "string" && REQUIRES_RESTART_MARKER_RE.test(releaseBody))
    return true;
  return false;
}
function parseReleaseNotes(rawBody) {
  if (typeof rawBody !== "string") return null;
  let text = rawBody
    .replace(/\r\n?/g, "\n")
    .replace(/<!--\s*agpa:requires-(?:full-)?restart\s*-->/gi, "")
    .slice(0, 64000)
    .trim();
  if (!text) return null;
  let zh = "";
  let zhTW = "";
  let en = "";
  text = text.replace(
    /<details\b[^>]*>[\s\S]*?<summary\b[^>]*>[\s\S]*?(?:繁體中文|繁体中文|Traditional\s+Chinese)[\s\S]*?<\/summary>([\s\S]*?)<\/details>/gi,
    (_match, inner) => {
      const cleaned = cleanReleaseSection(inner);
      if (cleaned && !zhTW) zhTW = cleaned;
      return "\n";
    },
  );
  const headingRe = /^##\s+(.+)$/gm;
  const headings = [];
  let m;
  while ((m = headingRe.exec(text)) !== null) {
    headings.push({
      title: m[1].trim(),
      index: m.index,
      bodyStart: m.index + m[0].length,
    });
  }
  for (let idx = 0; idx < headings.length; idx++) {
    const current = headings[idx];
    const nextStart =
      idx + 1 < headings.length ? headings[idx + 1].index : text.length;
    const sectionBody = cleanReleaseSection(
      text.slice(current.bodyStart, nextStart),
    );
    if (!sectionBody) continue;
    const title = current.title;
    if (
      /(?:繁體中文|更新內容|更新說明)/i.test(title) &&
      !/(?:简体中文|Simplified)/i.test(title)
    ) {
      if (!zhTW) zhTW = sectionBody;
    } else if (
      /(?:简体中文|更新内容|更新日志|Simplified\s+Chinese)/i.test(title)
    ) {
      if (!zh) zh = sectionBody;
    } else if (
      /(?:what's\s+changed|english|release\s+notes|changelog)/i.test(title)
    ) {
      if (!en) en = sectionBody;
    }
  }
  if (!zh && !zhTW && !en) {
    const fallback = cleanReleaseSection(text);
    if (!fallback) return null;
    const cjkCount = (fallback.match(/[\u4e00-\u9fff]/g) || []).length;
    const latinCount = (fallback.match(/[A-Za-z]/g) || []).length;
    if (cjkCount > 20 && cjkCount >= latinCount) {
      zh = fallback;
    } else {
      en = fallback;
    }
  }
  if (!zh && !zhTW && !en) return null;
  return { zh, "zh-TW": zhTW, en };
}
async function latest(current, platform, fetcher) {
  const release = json(
    await body(
      "https://api.github.com/repos/" + REPO + "/releases/latest",
      2 * 1024 * 1024,
      fetcher,
    ),
  );
  const next = release.tag_name?.slice(1);
  version(next);
  const manifest = json(
    await body(asset(release, "plugin-update.json"), 200000, fetcher),
  );
  const spec = manifest?.packages?.[platform],
    expectedArch = packageArch(platform);
  if (
    manifest?.schema !== 1 ||
    manifest.repository !== REPO ||
    manifest.version !== next ||
    !spec ||
    spec.arch !== expectedArch ||
    !Number.isInteger(spec.size) ||
    spec.size <= 0 ||
    spec.size > 15 * 1024 * 1024 ||
    !/^[a-f0-9]{64}$/.test(spec.sha256) ||
    spec.name !== `antigravity-plugin-${next}-${platform}-${expectedArch}.json.gz`
  )
    throw Error("invalidUpdate");
  return {
    version: next,
    available: newer(next, current),
    url: asset(release, spec.name),
    size: spec.size,
    sha256: spec.sha256,
    platform,
    releaseUrl:
      "https://github.com/" + REPO + "/releases/tag/" + release.tag_name,
    releaseNotes: parseReleaseNotes(release.body),
    requiresFullRestart: parseRequiresFullRestart(
      manifest,
      release.body,
      platform,
    ),
    publishedAt:
      typeof release.published_at === "string" ? release.published_at : null,
  };
}
async function download(spec, fetcher) {
  const compressed = await body(spec.url, 15 * 1024 * 1024, fetcher);
  if (compressed.length !== spec.size || hash(compressed) !== spec.sha256)
    throw Error("invalidUpdate");
  let data;
  try {
    data = JSON.parse(zlib.gunzipSync(compressed, { maxOutputLength: LIMIT }));
  } catch {
    throw Error("invalidUpdate");
  }
  validatePackage(data, spec);
  return data;
}
module.exports = {
  REPO,
  LIMIT,
  packageArch,
  isSupportedTarget,
  hash,
  version,
  newer,
  safePath,
  targets,
  validatePackage,
  plain,
  atomic,
  parents,
  receipt,
  pristine,
  applyPackage,
  body,
  asset,
  parseRequiresFullRestart,
  parseReleaseNotes,
  latest,
  download,
};
