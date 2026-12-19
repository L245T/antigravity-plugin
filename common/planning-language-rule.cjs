"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const START_MARKER = "<!-- agpa-planning-language:start -->";
const END_MARKER = "<!-- agpa-planning-language:end -->";
const MAX_SIZE = 512 * 1024;

const INSTRUCTIONS = Object.freeze({
  zh: "Always use Simplified Chinese (简体中文) for both your internal thinking/reasoning and all user-visible output—including thinking summaries, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, interim step-transition/background-task waiting messages, and final replies—even in long conversations after `<CONTEXT_SUMMARY>` compaction or English `<SYSTEM_MESSAGE>` / background-task notifications (unless the user explicitly requests another language). 无论对话多长、是否经历上下文压缩或收到英文系统/后台任务通知，思考与推理过程以及所有面向用户展示的内容（含详细思考内容、步骤清单、实时状态、命令摘要`toolSummary`、产物文件名与标题、阶段过渡与后台等待说明、最终回复）一律使用简体中文。",
  "zh-TW":
    "Always use Traditional Chinese (繁體中文, Taiwan usage) for both your internal thinking/reasoning and all user-visible output—including thinking summaries, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, interim step-transition/background-task waiting messages, and final replies—even in long conversations after `<CONTEXT_SUMMARY>` compaction or English `<SYSTEM_MESSAGE>` / background-task notifications (unless the user explicitly requests another language). 無論對話多長、是否經歷上下文壓縮或收到英文系統/背景任務通知，思考與推理過程以及所有面向使用者顯示的內容（含詳細思考內容、步驟清單、即時狀態、指令摘要`toolSummary`、成品檔名與標題、階段過渡與背景等待說明、最終回覆）一律使用繁體中文（台灣用語）。",
  en: "Always use English for internal thinking/reasoning, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, and interim step-transition/background-task waiting messages (unless the user explicitly requests another language).",
  ja: "Always use Japanese (日本語) for both your internal thinking/reasoning and all user-visible output—including thinking summaries, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, interim step-transition/background-task waiting messages, and final replies—even after `<CONTEXT_SUMMARY>` compaction or English `<SYSTEM_MESSAGE>` notifications (unless the user explicitly requests another language). 会話の長さやコンテキスト圧縮、英語のシステム通知に関わらず、思考過程・ステップ一覧・ライブステータス・コマンド要約・成果物タイトル・最終回答はすべて日本語で記述してください。",
  fr: "Always use French (Français) for both your internal thinking/reasoning and all user-visible output—including thinking summaries, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, interim step-transition/background-task waiting messages, and final replies—even after `<CONTEXT_SUMMARY>` compaction or English `<SYSTEM_MESSAGE>` notifications (unless the user explicitly requests another language). Utilisez toujours le français pour votre raisonnement, vos listes d'étapes, vos résumés d'état, les résumés de commandes et vos réponses finales.",
  de: "Always use German (Deutsch) for both your internal thinking/reasoning and all user-visible output—including thinking summaries, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, interim step-transition/background-task waiting messages, and final replies—even after `<CONTEXT_SUMMARY>` compaction or English `<SYSTEM_MESSAGE>` notifications (unless the user explicitly requests another language). Verwenden Sie für Denkprozesse, Schrittlisten, Statusmeldungen, Befehlszusammenfassungen und endgültige Antworten immer Deutsch.",
  es: "Always use Spanish (Español) for both your internal thinking/reasoning and all user-visible output—including thinking summaries, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, interim step-transition/background-task waiting messages, and final replies—even after `<CONTEXT_SUMMARY>` compaction or English `<SYSTEM_MESSAGE>` notifications (unless the user explicitly requests another language). Usa siempre español para tu razonamiento, listas de pasos, resúmenes de estado, resúmenes de comandos y respuestas finales.",
  it: "Always use Italian (Italiano) for both your internal thinking/reasoning and all user-visible output—including thinking summaries, `update_steps` checklist titles, `update_focus` live status summaries, `run_command` `toolSummary`, `invoke_subagent` `Role`, `run_workflow` `Description`, `swarm` `title`, artifact filenames/titles, task planning summaries, interim step-transition/background-task waiting messages, and final replies—even after `<CONTEXT_SUMMARY>` compaction or English `<SYSTEM_MESSAGE>` notifications (unless the user explicitly requests another language). Usa sempre l'italiano per il ragionamento, le liste di passaggi, gli stati in tempo reale, i riepiloghi dei comandi e le risposte finali.",
});

const TITLE_API_SNIPPET =
  '`curl -sS -X POST "http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/UpdateConversation" -H "Content-Type: application/json" -H "Connect-Protocol-Version: 1" -H "x-antigravity-csrf-token: $ANTIGRAVITY_CSRF_TOKEN" -d \'{"conversationId":"\'"$ANTIGRAVITY_CONVERSATION_ID"\'","annotations":{"title":"<TITLE>"}}\'`';

const TITLE_INSTRUCTIONS = Object.freeze({
  zh: `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise Simplified Chinese (keeping standard English proper nouns and acronyms as-is) in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
  "zh-TW": `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise Traditional Chinese using Taiwan phrasing (keeping standard English proper nouns and acronyms as-is) in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
  en: `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise English in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
  ja: `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise Japanese (keeping standard English proper nouns and acronyms as-is) in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
  fr: `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise French (keeping standard English proper nouns and acronyms as-is) in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
  de: `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise German (keeping standard English proper nouns and acronyms as-is) in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
  es: `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise Spanish (keeping standard English proper nouns and acronyms as-is) in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
  it: `On the first turn of a new multi-step top-level user conversation (not a subagent; skip trivial greetings, ping checks, or short one-turn Q&A that need no tool calls), set the title to concise Italian (keeping standard English proper nouns and acronyms as-is) in parallel with your first tool call by running ${TITLE_API_SNIPPET} directly (do not read any skill doc or call \`GetConversation\` first).`,
});

function buildBlock(language, { planning = true, syncTitle = false } = {}) {
  const lines = [];
  if (planning) lines.push(INSTRUCTIONS[language] || INSTRUCTIONS.en);
  if (syncTitle)
    lines.push(TITLE_INSTRUCTIONS[language] || TITLE_INSTRUCTIONS.en);
  if (!lines.length) return "";
  return `${START_MARKER}\n${lines.join("\n")}\n${END_MARKER}`;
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
  syncTitle = false,
  language = "en",
  home = os.homedir(),
} = {}) {
  const file = path.join(home, ".gemini", "GEMINI.md");
  const current = await readSafe(file);
  const block = buildBlock(language, {
    planning: Boolean(enabled),
    syncTitle: Boolean(syncTitle),
  });
  const next = block ? applyBlock(current, block) : stripBlock(current);
  if (next === current)
    return { file, changed: false, enabled, syncTitle, language };
  await writeAtomic(file, next);
  return { file, changed: true, enabled, syncTitle, language };
}

module.exports = {
  START_MARKER,
  END_MARKER,
  INSTRUCTIONS,
  TITLE_INSTRUCTIONS,
  buildBlock,
  stripBlock,
  applyBlock,
  sync,
};
