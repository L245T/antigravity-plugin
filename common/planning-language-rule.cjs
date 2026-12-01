"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const START_MARKER = "<!-- agpa-planning-language:start -->";
const END_MARKER = "<!-- agpa-planning-language:end -->";
const MAX_SIZE = 512 * 1024;

const INSTRUCTIONS = Object.freeze({
  zh: [
    "Always write `update_steps` checklist titles, `update_focus` live status summaries, and task planning summaries in Simplified Chinese (简体中文).",
    "On the first turn of a new conversation, if the conversation has no user-set title (`annotations.title` is empty) and its auto-generated title (`state.summary`) is not in Simplified Chinese, use the built-in `conversations` skill (`ConversationService/UpdateConversation`) to set a concise Simplified Chinese title (keeping standard English proper nouns and acronyms as-is).",
  ].join("\n"),
  "zh-TW": [
    "Always write `update_steps` checklist titles, `update_focus` live status summaries, and task planning summaries in Traditional Chinese (繁體中文, Taiwan usage).",
    "On the first turn of a new conversation, if the conversation has no user-set title (`annotations.title` is empty) and its auto-generated title (`state.summary`) is not in Traditional Chinese, use the built-in `conversations` skill (`ConversationService/UpdateConversation`) to set a concise Traditional Chinese title using Taiwan phrasing (keeping standard English proper nouns and acronyms as-is).",
  ].join("\n"),
  en: [
    "Always write `update_steps` checklist titles, `update_focus` live status summaries, and task planning summaries in English.",
    "On the first turn of a new conversation, if the conversation has no user-set title (`annotations.title` is empty) and its auto-generated title (`state.summary`) is not in English, use the built-in `conversations` skill (`ConversationService/UpdateConversation`) to set a concise English title.",
  ].join("\n"),
});

function buildBlock(language) {
  const instruction = INSTRUCTIONS[language] || INSTRUCTIONS.en;
  return `${START_MARKER}\n${instruction}\n${END_MARKER}`;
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
  language = "en",
  home = os.homedir(),
} = {}) {
  const file = path.join(home, ".gemini", "GEMINI.md");
  const current = await readSafe(file);
  const next = enabled
    ? applyBlock(current, buildBlock(language))
    : stripBlock(current);
  if (next === current) return { file, changed: false, enabled, language };
  await writeAtomic(file, next);
  return { file, changed: true, enabled, language };
}

module.exports = {
  START_MARKER,
  END_MARKER,
  INSTRUCTIONS,
  buildBlock,
  stripBlock,
  applyBlock,
  sync,
};
