"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const extRule = require("../common/external-browser-rule.cjs");
const planningRule = require("../common/planning-language-rule.cjs");
const { createCompanion } = require("../common/companion.cjs");

test("external-browser-rule coexists cleanly with planning-language-rule and user GEMINI.md content", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-ext-browser-rule-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));

  const geminiFile = path.join(home, ".gemini", "GEMINI.md");
  await fs.mkdir(path.dirname(geminiFile), { recursive: true });
  await fs.writeFile(geminiFile, "# Custom user rules\nKeep answers concise.\n", "utf8");

  await planningRule.sync({ enabled: true, language: "zh", home });
  const r1 = await extRule.sync({
    enabled: true,
    connectionMode: "playwright",
    home,
  });
  assert.equal(r1.changed, true);

  const afterEnable = await fs.readFile(geminiFile, "utf8");
  assert.match(afterEnable, /# Custom user rules/);
  assert.match(afterEnable, /agpa-planning-language:start/);
  assert.match(afterEnable, /agpa-external-browser:start/);
  assert.match(afterEnable, /Playwright MCP Bridge/);
  assert.match(afterEnable, /antigravity-plugin-browser/);

  // Idempotent second sync makes no write
  const r2 = await extRule.sync({
    enabled: true,
    connectionMode: "playwright",
    home,
  });
  assert.equal(r2.changed, false);

  // Switching mode updates only the external-browser block
  const r3 = await extRule.sync({
    enabled: true,
    connectionMode: "debugger",
    home,
  });
  assert.equal(r3.changed, true);
  const afterSwitch = await fs.readFile(geminiFile, "utf8");
  assert.match(afterSwitch, /Remote debugging \(Chrome DevTools MCP\)/);
  assert.match(afterSwitch, /agpa-planning-language:start/);
  assert.match(afterSwitch, /# Custom user rules/);

  // Disabling removes only the external-browser block
  const r4 = await extRule.sync({ enabled: false, home });
  assert.equal(r4.changed, true);
  const afterDisable = await fs.readFile(geminiFile, "utf8");
  assert.doesNotMatch(afterDisable, /agpa-external-browser:start/);
  assert.match(afterDisable, /agpa-planning-language:start/);
  assert.match(afterDisable, /# Custom user rules/);
});

test("external-browser-rule syncSkill writes managed SKILL.md and preserves unmanaged user files", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-ext-browser-skill-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));

  const skillFile = path.join(
    home,
    ".gemini",
    "config",
    "skills",
    extRule.SKILL_NAME,
    "SKILL.md",
  );

  const s1 = await extRule.syncSkill({
    enabled: true,
    connectionMode: "playwright",
    home,
  });
  assert.equal(s1.changed, true);
  const body = await fs.readFile(skillFile, "utf8");
  assert.match(body, /Managed by Antigravity Plugin\. External browser skill\./);
  assert.match(body, /Playwright MCP Bridge/);

  const s2 = await extRule.syncSkill({ enabled: false, home });
  assert.equal(s2.changed, true);
  await assert.rejects(fs.stat(skillFile), { code: "ENOENT" });

  // Unmanaged user file is never overwritten or removed
  await fs.mkdir(path.dirname(skillFile), { recursive: true });
  await fs.writeFile(skillFile, "# My custom browser skill\n", "utf8");
  const s3 = await extRule.syncSkill({ enabled: true, home });
  assert.equal(s3.skipped, "conflict");
  assert.equal(await fs.readFile(skillFile, "utf8"), "# My custom browser skill\n");
  const s4 = await extRule.syncSkill({ enabled: false, home });
  assert.equal(s4.changed, false);
  assert.equal(await fs.readFile(skillFile, "utf8"), "# My custom browser skill\n");
});

test("companion synchronizes GEMINI.md external browser routing rule and skill across lifecycle actions", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-comp-rule-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const home = path.join(root, "home");
  const configDir = path.join(root, "config");
  const mcpFile = path.join(root, "mcp_config.json");
  await fs.mkdir(home, { recursive: true });
  await fs.mkdir(configDir, { recursive: true });

  const comp = await createCompanion({
    configDir,
    mcpFile,
    home,
    platform: process.platform,
    adapter: {
      detect: async () => ({
        available: [{ id: "chrome", label: "Google Chrome" }],
        defaultBrowser: "chrome",
      }),
      openUrl: async () => {},
    },
    resolve: async () => ({ entry: "/mock/entry.js", version: "1.0.0" }),
    resolveNpx: async () => ({ command: process.execPath, prefixArgs: [], dir: "" }),
    probe: async () => false,
    onChange: () => {},
  });
  t.after(() => comp.close());

  const geminiFile = path.join(home, ".gemini", "GEMINI.md");
  const skillFile = path.join(
    home,
    ".gemini",
    "config",
    "skills",
    extRule.SKILL_NAME,
    "SKILL.md",
  );

  // Disabled initially -> neither rule nor skill exists
  const initialSnap = await comp.snapshot();
  assert.equal(initialSnap.browser.enabled, false);
  assert.equal(initialSnap.browser.preferExternalBrowser, true);
  await assert.rejects(fs.stat(geminiFile), { code: "ENOENT" });
  await assert.rejects(fs.stat(skillFile), { code: "ENOENT" });

  // Enable external browser -> both rule and skill are written
  await comp.perform("setupBrowser", true);
  assert.equal((await comp.snapshot()).browser.enabled, true);
  assert.match(
    await fs.readFile(geminiFile, "utf8"),
    /agpa-external-browser:start/,
  );
  assert.match(await fs.readFile(skillFile, "utf8"), /antigravity-plugin-browser/);

  // Switch to Playwright mode -> rule & skill reflect Playwright mode
  await comp.perform("setConnectionMode", "playwright");
  assert.match(await fs.readFile(geminiFile, "utf8"), /Playwright MCP Bridge/);
  assert.match(await fs.readFile(skillFile, "utf8"), /Playwright MCP Bridge/);

  // Turning off preferExternalBrowser removes GEMINI.md rule but keeps MCP & skill
  await comp.perform("setPreferExternalBrowser", false);
  assert.equal((await comp.snapshot()).browser.preferExternalBrowser, false);
  assert.doesNotMatch(
    await fs.readFile(geminiFile, "utf8"),
    /agpa-external-browser:start/,
  );
  assert.match(await fs.readFile(skillFile, "utf8"), /antigravity-plugin-browser/);

  // Re-enabling preferExternalBrowser restores GEMINI.md rule
  await comp.perform("setPreferExternalBrowser", true);
  assert.match(
    await fs.readFile(geminiFile, "utf8"),
    /agpa-external-browser:start/,
  );

  // Disabling external browser cleans up both GEMINI.md rule and skill
  await comp.perform("disableBrowser", true);
  assert.doesNotMatch(
    await fs.readFile(geminiFile, "utf8"),
    /agpa-external-browser:start/,
  );
  await assert.rejects(fs.stat(skillFile), { code: "ENOENT" });
});
