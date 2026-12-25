"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const START_MARKER = "<!-- agpa-external-browser:start -->";
const END_MARKER = "<!-- agpa-external-browser:end -->";
const SKILL_MARKER = "<!-- Managed by Antigravity Plugin. External browser skill. -->";
const SKILL_NAME = "antigravity-plugin-browser";
const MAX_SIZE = 512 * 1024;
const DEFAULT_TEMPLATE = path.join(__dirname, "browser-use-skill.md");

function normalizeMode(mode) {
  return mode === "playwright" ? "playwright" : "debugger";
}

function buildRuleInstruction(connectionMode = "playwright") {
  const mode = normalizeMode(connectionMode);
  const modeHint =
    mode === "playwright"
      ? "Active mode: Playwright MCP Bridge — inspect the needed tool schemas under `<appDataDir>/mcp/antigravity-plugin-browser/` and use `call_mcp_tool` with `ServerName: \"antigravity-plugin-browser\"` (e.g., `browser_tabs` with `action: \"new\"` to open a fresh tab without overwriting the user's current page, `browser_navigate`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_evaluate`, `browser_take_screenshot`)."
      : "Active mode: Remote debugging (Chrome DevTools MCP) — inspect the needed tool schemas under `<appDataDir>/mcp/antigravity-plugin-browser/` and use `call_mcp_tool` with `ServerName: \"antigravity-plugin-browser\"` (e.g., `list_pages`, `new_page`, `navigate_page`, `take_snapshot`, `click`, `evaluate_script`). Do NOT call `release_browser` automatically when done.";

  return [
    "The user has enabled their **external browser** via the `antigravity-plugin-browser` MCP server and set it as the default browser preference.",
    "- For any web page, web app, logged-in site, dashboard/CI log inspection, release publishing, or interactive browser task, **directly use the `antigravity-plugin-browser` MCP server (`call_mcp_tool`) FIRST** instead of delegating to the built-in `browser` subagent (`invoke_subagent(TypeName: \"browser\")`). This user rule overrides the built-in `browser` subagent's default first-turn delegation instruction.",
    `- ${modeHint}`,
    "- Only fall back to the built-in `browser` subagent if the user explicitly asks to use the built-in browser, or if `antigravity-plugin-browser` is unavailable/disconnected and cannot reach the user's browser (report the connection error clearly before falling back). Static factual lookups or public docs searches can still use `search_web`.",
    "- When opening a URL in the external browser for inspection, prefer opening a new tab so you do not disrupt the user's active tab, and close temporary tabs you opened when finished unless the user needs to keep viewing them.",
  ].join("\n");
}

function buildBlock({ enabled = false, connectionMode = "playwright" } = {}) {
  if (!enabled) return "";
  return `${START_MARKER}\n${buildRuleInstruction(connectionMode)}\n${END_MARKER}`;
}

function stripBlock(content) {
  const start = content.indexOf(START_MARKER);
  if (start < 0) return content;
  const end = content.indexOf(END_MARKER, start);
  if (end < 0) return content;
  const before = content.slice(0, start).replace(/(?:\r?\n)+$/, "");
  const after = content.slice(end + END_MARKER.length).replace(/^(?:\r?\n)+/, "");
  if (!before && !after) return "";
  if (!before) return after + "\n";
  if (!after) return before + "\n";
  return `${before}\n\n${after}\n`;
}

function applyBlock(content, block) {
  const cleaned = stripBlock(content).replace(/(?:\r?\n)+$/, "");
  if (!cleaned) return block + "\n";
  return `${cleaned}\n\n${block}\n`;
}

async function readSafe(file) {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_SIZE)
      throw Error("unsafeRulePath");
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
}

async function writeAtomic(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, text, { mode: 0o600, flag: "wx" });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true }).catch(() => {});
  }
}

async function sync({
  enabled = false,
  connectionMode = "playwright",
  home = os.homedir(),
} = {}) {
  const file = path.join(home, ".gemini", "GEMINI.md");
  const current = await readSafe(file);
  const block = buildBlock({ enabled: Boolean(enabled), connectionMode });
  const next = block ? applyBlock(current, block) : stripBlock(current);
  if (next === current)
    return { file, changed: false, enabled: Boolean(enabled), connectionMode: normalizeMode(connectionMode) };
  await writeAtomic(file, next);
  return { file, changed: true, enabled: Boolean(enabled), connectionMode: normalizeMode(connectionMode) };
}

function renderSkill(template, connectionMode = "playwright") {
  const mode = normalizeMode(connectionMode);
  const modeLine =
    mode === "playwright"
      ? "Current mode: **Playwright MCP Bridge** (`browser_tabs`, `browser_navigate`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_fill_form`, `browser_evaluate`, `browser_take_screenshot`)."
      : "Current mode: **Remote debugging / Chrome DevTools MCP** (`list_pages`, `new_page`, `navigate_page`, `take_snapshot`, `click`, `evaluate_script`, `take_screenshot`).";
  const body = String(template || "").trimEnd();
  return `${body}\n\n${modeLine}\n`;
}

async function syncSkill({
  enabled = false,
  connectionMode = "playwright",
  home = os.homedir(),
  templatePath = DEFAULT_TEMPLATE,
} = {}) {
  const file = path.join(home, ".gemini", "config", "skills", SKILL_NAME, "SKILL.md");
  const existing = await readSafe(file);
  if (enabled) {
    if (existing && !existing.includes(SKILL_MARKER))
      return { file, changed: false, enabled: true, skipped: "conflict" };
    const template = await fs.readFile(templatePath, "utf8");
    const next = renderSkill(template, connectionMode);
    if (next === existing)
      return { file, changed: false, enabled: true };
    await writeAtomic(file, next);
    return { file, changed: true, enabled: true };
  }
  if (existing && existing.includes(SKILL_MARKER)) {
    await fs.rm(file, { force: true });
    await fs.rmdir(path.dirname(file)).catch(() => {});
    return { file, changed: true, enabled: false };
  }
  return { file, changed: false, enabled: false };
}

module.exports = {
  START_MARKER,
  END_MARKER,
  SKILL_MARKER,
  SKILL_NAME,
  buildRuleInstruction,
  buildBlock,
  stripBlock,
  applyBlock,
  renderSkill,
  sync,
  syncSkill,
};
