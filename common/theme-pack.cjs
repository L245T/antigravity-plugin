"use strict";

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const PLUGIN_DIR_NAME = "antigravity-plugin-themes";
const MANAGED_MANIFEST = ".agpa-managed.json";
const MAX_THEMES_PER_PLUGIN = 32;
const MAX_THEME_BYTES = 64 * 1024;
const MAX_SVG_BYTES = 512 * 1024;

const RESERVED_LABELS = new Set([
  "Default",
  "Catppuccin",
  "Everforest",
  "Gruvbox Material",
  "Default Light",
  "Legacy Light",
  "One Light",
  "Solarized Light",
  "Default Dark",
  "Legacy Dark",
  "Dracula",
  "Monokai",
  "Nord",
  "One Dark Pro",
  "Solarized Dark",
  "Tokyo Night",
  "Vesper",
]);

const THEME_CATALOG = Object.freeze([
  // Brand Aurora & Liquid Glass (5 pairs)
  { slug: "antigravity-prism", label: "Antigravity Prism", collection: "glass", hasWallpaper: true },
  { slug: "frost-glass", label: "Frost Glass", collection: "glass", hasWallpaper: true },
  { slug: "aurora-silk", label: "Aurora Silk", collection: "glass", hasWallpaper: true },
  { slug: "obsidian-velvet", label: "Obsidian Velvet", collection: "glass", hasWallpaper: true },
  { slug: "solar-flare", label: "Solar Flare", collection: "glass", hasWallpaper: true },
  // Craft Developer & Eye-Care (5 pairs)
  { slug: "rose-pine", label: "Rosé Pine", collection: "dev", hasWallpaper: false },
  { slug: "kanagawa", label: "Kanagawa", collection: "dev", hasWallpaper: false },
  { slug: "paper-ink", label: "Paper Ink", collection: "dev", hasWallpaper: false },
  { slug: "ayu-mirage", label: "Ayu Mirage", collection: "dev", hasWallpaper: false },
  { slug: "nordic-sage", label: "Nordic Sage", collection: "dev", hasWallpaper: false },
  // Anime & Pet Starlight (5 pairs)
  { slug: "gemini-starlight", label: "Gemini Starlight", collection: "anime", hasWallpaper: true, pet: "gemini_chan" },
  { slug: "sakura-mochi", label: "Sakura Mochi", collection: "anime", hasWallpaper: true, pet: "neko_chan" },
  { slug: "shiba-sunny", label: "Shiba Sunny", collection: "anime", hasWallpaper: true, pet: "shiba_chan" },
  { slug: "midnight-boo", label: "Midnight Boo", collection: "anime", hasWallpaper: true, pet: "ghost_chan" },
  { slug: "kyoto-matcha", label: "Kyoto Matcha", collection: "anime", hasWallpaper: true },
]);

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function defaultPluginsDir(home = os.homedir()) {
  return path.join(home, ".gemini", "config", "plugins");
}

function defaultSourceDir(baseDir = path.resolve(__dirname, "..")) {
  return path.join(baseDir, "assets", "themes");
}

function parseHexRgb(hex) {
  const clean = String(hex || "").replace(/^#/, "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
      1,
    ];
  }
  if (clean.length === 6 || clean.length === 8) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
      clean.length === 8 ? parseInt(clean.slice(6, 8), 16) / 255 : 1,
    ];
  }
  return null;
}

function contrastRatio(fgHex, bgHex) {
  const fg = parseHexRgb(fgHex);
  const bg = parseHexRgb(bgHex);
  if (!fg || !bg) return 0;
  const comp = [
    fg[0] * fg[3] + bg[0] * (1 - fg[3]),
    fg[1] * fg[3] + bg[1] * (1 - fg[3]),
    fg[2] * fg[3] + bg[2] * (1 - fg[3]),
  ];
  const lum = (rgb) => {
    const f = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };
  const l1 = lum(comp);
  const l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function collectSourceFiles(sourceDir) {
  const entries = [];
  const walk = async (rel) => {
    const abs = rel ? path.join(sourceDir, rel) : sourceDir;
    const list = await fsp.readdir(abs, { withFileTypes: true });
    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of list) {
      if (item.name.startsWith(".")) continue;
      const nextRel = rel ? `${rel}/${item.name}` : item.name;
      if (item.isDirectory()) {
        await walk(nextRel);
      } else if (item.isFile()) {
        const bytes = await fsp.readFile(path.join(sourceDir, nextRel));
        entries.push({ rel: nextRel, bytes, sha256: sha256(bytes) });
      }
    }
  };
  await walk("");
  return entries;
}

async function validateThemePackDir(dir) {
  const errors = [];
  const pluginJsonPath = path.join(dir, "plugin.json");
  let pluginMeta = null;
  try {
    pluginMeta = JSON.parse(await fsp.readFile(pluginJsonPath, "utf8"));
  } catch (e) {
    errors.push(`Invalid plugin.json: ${e.message}`);
  }
  if (pluginMeta && (!pluginMeta.name || typeof pluginMeta.name !== "string")) {
    errors.push("plugin.json missing string name");
  }

  const themesDir = path.join(dir, "themes");
  let themeFiles = [];
  try {
    themeFiles = (await fsp.readdir(themesDir)).filter((f) => f.endsWith(".json")).sort();
  } catch (e) {
    errors.push(`Missing themes/ directory: ${e.message}`);
  }
  if (themeFiles.length === 0) errors.push("No theme files found");
  if (themeFiles.length > MAX_THEMES_PER_PLUGIN) {
    errors.push(`Theme count ${themeFiles.length} exceeds official limit ${MAX_THEMES_PER_PLUGIN}`);
  }

  const seenIds = new Set();
  for (const file of themeFiles) {
    const full = path.join(themesDir, file);
    const bytes = await fsp.readFile(full);
    if (bytes.length > MAX_THEME_BYTES) {
      errors.push(`${file} exceeds 64 KiB`);
      continue;
    }
    let theme;
    try {
      theme = JSON.parse(bytes.toString("utf8"));
    } catch (e) {
      errors.push(`${file} invalid JSON: ${e.message}`);
      continue;
    }
    if (!theme.id || seenIds.has(theme.id)) errors.push(`${file} missing or duplicate id`);
    seenIds.add(theme.id);
    if (!theme.label || RESERVED_LABELS.has(theme.label)) {
      errors.push(`${file} uses missing or reserved label: ${theme.label}`);
    }
    if (theme.mode !== "dark" && theme.mode !== "light") {
      errors.push(`${file} invalid mode: ${theme.mode}`);
    }
    const s = theme.seeds || {};
    for (const k of ["background", "foreground", "primary", "primaryForeground", "codeForeground"]) {
      if (!/^#[0-9a-f]{6}$/i.test(s[k] || "")) {
        errors.push(`${file} core seed ${k} must be opaque #rrggbb`);
      }
    }
    if (contrastRatio(s.foreground, s.background) < 4.5) {
      errors.push(`${file} foreground/background contrast < 4.5`);
    }
    if (s.card && contrastRatio(s.foreground, s.card) < 4.5) {
      errors.push(`${file} foreground/card contrast < 4.5`);
    }
    if (contrastRatio(s.primaryForeground, s.primary) < 4.5) {
      errors.push(`${file} primaryForeground/primary contrast < 4.5`);
    }
    for (const surface of ["home", "chat", "chatColumn"]) {
      const wp = theme.wallpapers?.[surface];
      if (!wp) continue;
      if (typeof wp.src !== "string" || wp.src.startsWith("/") || wp.src.includes("..")) {
        errors.push(`${file} wallpaper ${surface} invalid relative path: ${wp.src}`);
        continue;
      }
      const wpFull = path.resolve(dir, wp.src);
      if (!wpFull.startsWith(path.resolve(dir) + path.sep)) {
        errors.push(`${file} wallpaper ${surface} escapes plugin root`);
        continue;
      }
      if (!fs.existsSync(wpFull)) {
        errors.push(`${file} wallpaper ${surface} missing file: ${wp.src}`);
        continue;
      }
      if (wp.src.endsWith(".svg")) {
        const svgBytes = await fsp.readFile(wpFull);
        if (svgBytes.length > MAX_SVG_BYTES) errors.push(`${wp.src} exceeds 512 KiB`);
        const text = svgBytes.toString("utf8");
        if (!text.includes('xmlns="http://www.w3.org/2000/svg"')) {
          errors.push(`${wp.src} missing SVG xmlns`);
        }
        if (/<script|<!DOCTYPE|<!ENTITY/i.test(text)) {
          errors.push(`${wp.src} contains forbidden script/DTD`);
        }
      }
    }
  }
  return { ok: errors.length === 0, themeCount: themeFiles.length, errors };
}

async function readManagedManifest(targetDir) {
  try {
    const raw = await fsp.readFile(path.join(targetDir, MANAGED_MANIFEST), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.files && typeof parsed.files === "object") {
      return parsed;
    }
  } catch {}
  return null;
}

async function removeEmptyDirs(dir, stopAt) {
  let cur = dir;
  const limit = path.resolve(stopAt);
  while (path.resolve(cur).startsWith(limit) && path.resolve(cur) !== limit) {
    try {
      const entries = await fsp.readdir(cur);
      if (entries.length > 0) break;
      await fsp.rmdir(cur);
      cur = path.dirname(cur);
    } catch {
      break;
    }
  }
}

async function removeThemePack({ pluginsDir = defaultPluginsDir() } = {}) {
  const targetDir = path.join(pluginsDir, PLUGIN_DIR_NAME);
  const stat = await fsp.lstat(targetDir).catch(() => null);
  if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) {
    return { installed: false, removed: 0, preservedUserFiles: 0, targetDir };
  }
  const managed = await readManagedManifest(targetDir);
  if (!managed) {
    // Unowned folder — never delete user-created themes
    return { installed: true, removed: 0, preservedUserFiles: 1, targetDir, unowned: true };
  }
  let removed = 0;
  let preservedUserFiles = 0;
  for (const [rel, expectedHash] of Object.entries(managed.files)) {
    if (!rel || rel.includes("..") || path.isAbsolute(rel)) continue;
    const full = path.join(targetDir, ...rel.split("/"));
    try {
      const st = await fsp.lstat(full);
      if (!st.isFile() || st.isSymbolicLink()) continue;
      const actualHash = sha256(await fsp.readFile(full));
      if (actualHash === expectedHash) {
        await fsp.unlink(full);
        removed++;
        await removeEmptyDirs(path.dirname(full), targetDir);
      } else {
        preservedUserFiles++;
      }
    } catch {}
  }
  await fsp.unlink(path.join(targetDir, MANAGED_MANIFEST)).catch(() => {});
  try {
    const rest = await fsp.readdir(targetDir);
    if (rest.length === 0) await fsp.rmdir(targetDir);
  } catch {}
  return { installed: false, removed, preservedUserFiles, targetDir };
}

async function syncThemePack({
  sourceDir = defaultSourceDir(),
  pluginsDir = defaultPluginsDir(),
  enabled = true,
} = {}) {
  if (!enabled) {
    return removeThemePack({ pluginsDir });
  }
  const targetDir = path.join(pluginsDir, PLUGIN_DIR_NAME);
  const srcStat = await fsp.stat(sourceDir).catch(() => null);
  if (!srcStat || !srcStat.isDirectory()) {
    return { installed: false, error: "Theme pack source directory not found.", targetDir };
  }
  const entries = await collectSourceFiles(sourceDir);
  const prevManaged = await readManagedManifest(targetDir);
  await fsp.mkdir(targetDir, { recursive: true, mode: 0o755 });

  const nextFiles = {};
  let written = 0;
  for (const { rel, bytes, sha256: digest } of entries) {
    const dest = path.join(targetDir, ...rel.split("/"));
    await fsp.mkdir(path.dirname(dest), { recursive: true, mode: 0o755 });
    let needWrite = true;
    try {
      const st = await fsp.lstat(dest);
      if (st.isSymbolicLink()) {
        // Never overwrite user symlinks
        continue;
      }
      if (st.isFile()) {
        const curHash = sha256(await fsp.readFile(dest));
        if (curHash === digest) needWrite = false;
      }
    } catch {}
    if (needWrite) {
      const tmp = `${dest}.${crypto.randomUUID()}.tmp`;
      await fsp.writeFile(tmp, bytes, { mode: 0o644 });
      await fsp.rename(tmp, dest);
      written++;
    }
    nextFiles[rel] = digest;
  }

  // Prune previously managed files removed from newer catalog (only if untouched by user)
  let pruned = 0;
  if (prevManaged) {
    for (const [oldRel, oldHash] of Object.entries(prevManaged.files)) {
      if (oldRel in nextFiles) continue;
      const oldFull = path.join(targetDir, ...oldRel.split("/"));
      try {
        const st = await fsp.lstat(oldFull);
        if (st.isFile() && !st.isSymbolicLink()) {
          if (sha256(await fsp.readFile(oldFull)) === oldHash) {
            await fsp.unlink(oldFull);
            pruned++;
            await removeEmptyDirs(path.dirname(oldFull), targetDir);
          }
        }
      } catch {}
    }
  }

  const manifestTmp = path.join(targetDir, `${MANAGED_MANIFEST}.${crypto.randomUUID()}.tmp`);
  await fsp.writeFile(
    manifestTmp,
    JSON.stringify({ version: 1, files: nextFiles }, null, 2) + "\n",
    { mode: 0o644 },
  );
  await fsp.rename(manifestTmp, path.join(targetDir, MANAGED_MANIFEST));

  return {
    installed: true,
    pluginDirName: PLUGIN_DIR_NAME,
    targetDir,
    themeCount: entries.filter((e) => e.rel.startsWith("themes/") && e.rel.endsWith(".json")).length,
    pairCount: THEME_CATALOG.length,
    written,
    pruned,
  };
}

async function getThemePackStatus({
  pluginsDir = defaultPluginsDir(),
  enabled = true,
} = {}) {
  const targetDir = path.join(pluginsDir, PLUGIN_DIR_NAME);
  const managed = await readManagedManifest(targetDir);
  const installed = Boolean(managed && Object.keys(managed.files).some((k) => k.startsWith("themes/")));
  return {
    enabled: Boolean(enabled),
    installed,
    pluginDirName: PLUGIN_DIR_NAME,
    targetDir,
    pairCount: THEME_CATALOG.length,
    themeCount: installed
      ? Object.keys(managed.files).filter((k) => k.startsWith("themes/") && k.endsWith(".json")).length
      : 0,
    catalog: THEME_CATALOG,
  };
}

module.exports = {
  PLUGIN_DIR_NAME,
  THEME_CATALOG,
  RESERVED_LABELS,
  defaultPluginsDir,
  defaultSourceDir,
  contrastRatio,
  validateThemePackDir,
  syncThemePack,
  removeThemePack,
  getThemePackStatus,
};
