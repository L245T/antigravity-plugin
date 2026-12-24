"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const themePack = require("../common/theme-pack.cjs");
const appPrefs = require("../common/app-preferences.cjs");

test("bundled theme pack passes full official schema, WCAG AA contrast, SVG safety, and 32-theme cap checks", async () => {
  const sourceDir = themePack.defaultSourceDir();
  const report = await themePack.validateThemePackDir(sourceDir);
  assert.equal(report.ok, true, `Validation errors:\n${report.errors.join("\n")}`);
  assert.equal(report.themeCount, 30);
  assert.equal(themePack.THEME_CATALOG.length, 15);
  assert.ok(report.themeCount <= 32);

  // Verify every catalog pair exists in both dark and light modes with paired labels
  const themesDir = path.join(sourceDir, "themes");
  const files = await fs.readdir(themesDir);
  const seenLabelMode = new Set();
  for (const item of themePack.THEME_CATALOG) {
    const pairLabels = new Set();
    for (const mode of ["dark", "light"]) {
      const file = `${item.slug}-${mode}.json`;
      assert.ok(files.includes(file), `Missing ${file}`);
      const data = JSON.parse(await fs.readFile(path.join(themesDir, file), "utf8"));
      assert.equal(data.mode, mode);
      assert.ok(!themePack.RESERVED_LABELS.has(data.label), `Reserved label: ${data.label}`);
      const lmKey = `${data.label}::${mode}`;
      assert.ok(!seenLabelMode.has(lmKey), `Duplicate label+mode: ${lmKey}`);
      seenLabelMode.add(lmKey);
      pairLabels.add(data.label);
    }
    assert.equal(pairLabels.size, 1, `Dark/Light pair for ${item.slug} must share exact label for official pairing`);
  }
});

test("syncThemePack installs idempotently, preserves user customizations/symlinks, and cleanly removes only managed files", async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-theme-pack-"));
  const pluginsDir = path.join(tmpRoot, "plugins");
  try {
    // 1. Fresh sync
    const res1 = await themePack.syncThemePack({ pluginsDir, enabled: true });
    assert.equal(res1.installed, true);
    assert.equal(res1.themeCount, 30);
    assert.equal(res1.pairCount, 15);
    assert.ok(res1.written >= 61);

    const status1 = await themePack.getThemePackStatus({ pluginsDir, enabled: true });
    assert.equal(status1.installed, true);
    assert.equal(status1.themeCount, 30);
    assert.equal(status1.pairCount, 15);

    const installedCheck = await themePack.validateThemePackDir(res1.targetDir);
    assert.equal(installedCheck.ok, true, installedCheck.errors.join("\n"));

    // 2. Second sync is idempotent (0 writes)
    const res2 = await themePack.syncThemePack({ pluginsDir, enabled: true });
    assert.equal(res2.written, 0);

    // 3. Add a user-created custom theme and modify one managed theme
    const userCustomTheme = path.join(res1.targetDir, "themes", "my-custom.json");
    await fs.writeFile(userCustomTheme, '{"id":"my-custom"}\n', "utf8");
    const editedManaged = path.join(res1.targetDir, "themes", "kanagawa-dark.json");
    await fs.writeFile(editedManaged, '{"edited":true}\n', "utf8");

    // 4. Disable -> removes untouched managed files, preserves user custom & user-edited files
    const rmRes = await themePack.syncThemePack({ pluginsDir, enabled: false });
    assert.equal(rmRes.installed, false);
    assert.ok(rmRes.removed >= 59);
    assert.equal(rmRes.preservedUserFiles, 1);

    // User custom theme and user-edited file must survive
    const customStill = await fs.readFile(userCustomTheme, "utf8");
    assert.match(customStill, /my-custom/);
    const editedStill = await fs.readFile(editedManaged, "utf8");
    assert.match(editedStill, /edited/);

    // Untouched managed file must be gone
    await assert.rejects(
      fs.access(path.join(res1.targetDir, "themes", "antigravity-prism-dark.json")),
    );
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test("app-preferences validates themePackEnabled and all 8 desktop pet styles", () => {
  const base = {
    version: 2,
    taskbarIcon: "antigravity",
    startupView: "antigravity",
  };
  const defaults = appPrefs.validate(base);
  assert.equal(defaults.themePackEnabled, true);
  assert.deepEqual([...appPrefs.PET_STYLES], [
    "prism",
    "gemini",
    "ferro",
    "mobius",
    "gemini_chan",
    "neko_chan",
    "shiba_chan",
    "ghost_chan",
  ]);

  const parsed = appPrefs.validate({
    ...base,
    devMode: true,
    themePackEnabled: false,
    desktopPet: { enabled: true, pet: "gemini_chan", powerMode: "auto" },
  });
  assert.equal(parsed.devMode, true);
  assert.equal(parsed.themePackEnabled, false);
  assert.equal(parsed.desktopPet.pet, "gemini_chan");

  const clamped = appPrefs.validate({
    ...base,
    devMode: false,
    desktopPet: { enabled: true, pet: "gemini_chan", powerMode: "auto" },
  });
  assert.equal(clamped.desktopPet.pet, "prism");

  assert.throws(() => appPrefs.validate({ ...base, themePackEnabled: "yes" }));
});
