"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const versions = require("../common/versions.cjs");
test("development package metadata matches the runtime suite and lockfile", () => {
  const pkg = require("../package.json"),
    lock = require("../package-lock.json");
  assert.equal(pkg.version, versions.suite);
  assert.equal(lock.version, versions.suite);
  assert.equal(lock.packages[""].version, versions.suite);
  assert.equal(pkg.license, "0BSD");
});
test("renderer versions match the daemon's injection guards", () => {
  const scripts = {
    library: "library-ui.js",
    workspace: "workspace-ui.js",
    rightPanel: "right-panel-ui.js",
    models: "model-ui.js",
    modelControls: "model-controls.js",
    contextBudget: "context-budget.js",
    usageDashboard: "usage-dashboard.js",
    teamworkBadge: "teamwork-badge.js",
    googleGlow: "google-glow.js",
    appearance: "renderer.js",
    projectPresentation: "project-presentation.js",
    geminiOrigin: "gemini-origin.js",
    geminiSwitch: "gemini-switch.js",
    geminiSidebar: "gemini-sidebar.js",
    inline: "gemini-inline.js",
    flowImage: "flow-image.js",
    settings: "app-settings.js",
    i18n: "i18n.js",
    nativeI18n: "native-i18n.js",
    nativeWorkarounds: "native-workarounds.js",
    shortcuts: "shortcuts.js",
    computerUse: "computer-use-settings.js",
    envSetup: "env-setup-ui.js",
    settingsNavigation: "settings-navigation.js",
    headerPlacement: "header-placement.js",
    companion: "companion-ui.js",
    updates: "plugin-update-settings.js",
  };
  for (const [key, file] of Object.entries(scripts)) {
    const code = fs.readFileSync(
      path.join(__dirname, "../common", file),
      "utf8",
    );
    assert.equal(
      code.match(/const VERSION\s*=\s*(['"])([^'"]+)\1/)?.[2],
      versions[key],
      file,
    );
  }
});
