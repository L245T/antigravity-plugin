#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function normalizeVersion(raw) {
  return String(raw || "")
    .trim()
    .replace(/^v/i, "");
}

function extractChangelogSection(markdown, rawVersion) {
  const version = normalizeVersion(rawVersion);
  if (!version) return "";
  const lines = String(markdown || "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headingRe = new RegExp(`^##\\s+v?${escaped}(?:\\s|$)`);
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (headingRe.test(lines[i].trim())) {
      start = i + 1;
      break;
    }
  }
  if (start === -1) return "";
  let end = lines.length;
  for (let i = start; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^##\s+/.test(trimmed) || /^---+$/.test(trimmed)) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n").trim();
}

function readOptional(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

function buildReleaseNotes({
  version: rawVersion,
  rootDir = path.resolve(__dirname, ".."),
} = {}) {
  const version = normalizeVersion(rawVersion);
  if (!version) {
    throw Error("A release version or tag (e.g. v1.28.12) is required.");
  }

  const enBody = extractChangelogSection(
    readOptional(path.join(rootDir, "CHANGELOG.md")),
    version,
  );
  const zhCnBody = extractChangelogSection(
    readOptional(path.join(rootDir, "CHANGELOG.zh-CN.md")),
    version,
  );
  const zhTwBody = extractChangelogSection(
    readOptional(path.join(rootDir, "CHANGELOG.zh-TW.md")),
    version,
  );

  if (!enBody) {
    throw Error(`Missing section "## ${version}" in CHANGELOG.md.`);
  }
  if (!zhCnBody) {
    throw Error(`Missing section "## ${version}" in CHANGELOG.zh-CN.md.`);
  }

  const parts = [];
  parts.push("## 更新内容（简体中文）", "", zhCnBody, "");
  parts.push("---", "");
  parts.push("## What's Changed (English)", "", enBody, "");
  if (zhTwBody) {
    parts.push(
      "<details>",
      "<summary><strong>繁體中文更新說明</strong></summary>",
      "",
      zhTwBody,
      "",
      "</details>",
      "",
    );
  }
  const repo = process.env.GITHUB_REPOSITORY || "L245T/antigravity-plugin";
  const blobBase = `https://github.com/${repo}/blob/v${version}`;
  parts.push(
    "---",
    "",
    `完整更新日志 / Full Changelog：[简体中文](${blobBase}/CHANGELOG.zh-CN.md) · [English](${blobBase}/CHANGELOG.md) · [繁體中文](${blobBase}/CHANGELOG.zh-TW.md)  `,
    `安装与更新指南 / Install & Update：[简体中文](${blobBase}/docs/UPDATES.md) · [English](${blobBase}/docs/en/UPDATES.md) · [繁體中文](${blobBase}/docs/zh-TW/UPDATES.md)`,
    "",
  );
  return parts.join("\n");
}

if (require.main === module) {
  const [, , rawTag, outputPath] = process.argv;
  try {
    const notes = buildReleaseNotes({ version: rawTag });
    if (outputPath) {
      fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
      fs.writeFileSync(outputPath, notes, "utf8");
    } else {
      process.stdout.write(notes);
    }
  } catch (err) {
    process.stderr.write((err?.message || String(err)) + "\n");
    process.exitCode = 1;
  }
}

module.exports = {
  normalizeVersion,
  extractChangelogSection,
  buildReleaseNotes,
};
