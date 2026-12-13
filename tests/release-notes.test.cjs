"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { suite } = require("../common/versions.cjs");
const {
  extractChangelogSection,
  buildReleaseNotes,
} = require("../scripts/build-release-notes.cjs");

test("extractChangelogSection isolates exact version section across line endings and boundaries", () => {
  const sample = [
    "# Changelog",
    "",
    "## 2.0.0",
    "- First item",
    "  - Nested detail",
    "",
    "## 1.9.0",
    "- Previous item",
    "",
    "---",
    "",
    "> Footer note",
  ].join("\r\n");

  assert.equal(
    extractChangelogSection(sample, "v2.0.0"),
    "- First item\n  - Nested detail",
  );
  assert.equal(extractChangelogSection(sample, "1.9.0"), "- Previous item");
  assert.equal(extractChangelogSection(sample, "1.0.0"), "");
});

test("current suite version has complete trilingual CHANGELOG entries and renders release notes", () => {
  const rootDir = path.resolve(__dirname, "..");
  for (const file of ["CHANGELOG.md", "CHANGELOG.zh-CN.md", "CHANGELOG.zh-TW.md"]) {
    const content = fs.readFileSync(path.join(rootDir, file), "utf8");
    const section = extractChangelogSection(content, suite);
    assert.ok(
      section.length > 20,
      `Expected non-empty "## ${suite}" section in ${file}`,
    );
  }

  const notes = buildReleaseNotes({ version: `v${suite}`, rootDir });
  assert.ok(notes.includes("## 更新内容（简体中文）"));
  assert.ok(notes.includes("## What's Changed (English)"));
  assert.ok(notes.includes("繁體中文更新說明"));
  assert.ok(!notes.includes("## 1.28.11"), "must not leak previous version");

  assert.throws(
    () => buildReleaseNotes({ version: "99.99.99", rootDir }),
    /Missing section/,
  );
});
