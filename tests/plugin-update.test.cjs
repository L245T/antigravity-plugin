"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path"),
  zlib = require("node:zlib");
const core = require("../common/plugin-update-core.cjs"),
  { createUpdater } = require("../common/plugin-update.cjs"),
  { build } = require("../scripts/build-update.cjs");
const root = path.resolve(__dirname, "..");
let packages;
async function folder(t) {
  const p = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-updater-"));
  t.after(() => fs.rm(p, { recursive: true, force: true }));
  return p;
}
async function fixture(t) {
  if (!packages) {
    const output = await fs.mkdtemp(
      path.join(os.tmpdir(), "agpa-update-build-"),
    );
    let sourceRoot=root;
    const current=require('../common/versions.cjs').suite;
    if(core.version(current).preview){
      sourceRoot=await fs.mkdtemp(path.join(os.tmpdir(),'agpa-update-source-'));
      test.after(()=>fs.rm(sourceRoot,{recursive:true,force:true}));
      const manifest=require('../common/distribution.json');
      for(const name of new Set([...manifest.common,...manifest.linux,...manifest.windows,...manifest.macos])){const target=path.join(sourceRoot,name);await fs.mkdir(path.dirname(target),{recursive:true});await fs.copyFile(path.join(root,name),target);}
      const versions=await fs.readFile(path.join(sourceRoot,'common/versions.cjs'),'utf8');
      await fs.writeFile(path.join(sourceRoot,'common/versions.cjs'),versions.replace(/suite\s*:\s*['"][^'"]+['"]/,'suite:'+JSON.stringify(current.split('-')[0])));
    }
    await build(sourceRoot, output);
    const metadata = JSON.parse(
      await fs.readFile(path.join(output, "plugin-update.json")),
    );
    packages = {
      metadata,sourceRoot,
      compressed: await fs.readFile(
        path.join(output, metadata.packages.linux.name),
      ),
    };
    await fs.rm(output, { recursive: true, force: true });
  }
  return {
    data: JSON.parse(zlib.gunzipSync(packages.compressed)),
    ...packages,
  };
}
async function installed(t) {
  const directory = await folder(t),
    f = await fixture(t);
  await fs.mkdir(directory, { recursive: true });
  for (const item of f.data.files) {
    const dest = path.join(directory, item.name);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, Buffer.from(item.data, "base64"));
  }
  await core.receipt(directory, "linux", f.data.version);
  return { ...f, directory };
}
function feed(f) {
  const release = {
    tag_name: "v" + f.data.version,
    draft: false,
    prerelease: false,
    assets: [
      {
        name: "plugin-update.json",
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/plugin-update.json`,
      },
      {
        name: f.metadata.packages.linux.name,
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/${f.metadata.packages.linux.name}`,
      },
    ],
  };
  let checks = 0;
  return {
    get checks() {
      return checks;
    },
    fetch: async (url) => {
      if (url.includes("/releases/latest")) {
        checks++;
        return new Response(JSON.stringify(release));
      }
      if (url.endsWith("plugin-update.json"))
        return new Response(JSON.stringify(f.metadata));
      if (url.endsWith(".json.gz")) return new Response(f.compressed);
      throw Error("Unexpected URL");
    },
  };
}
test("semantic versions never downgrade or accept arbitrary tag syntax", () => {
  assert.ok(core.newer("1.2.10", "1.2.9"));
  assert.ok(!core.newer("1.2.3", "1.3.0-dev.1"));
  assert.ok(core.newer("1.3.0", "1.3.0-dev.1"));
  for (const v of ["latest", "v1.2.3", "1.2.3/evil", "01.2.3"])
    assert.throws(() => core.version(v));
});
test("packaging is deterministic, platform-specific and contains no local state", async (t) => {
  const f = await fixture(t),
    dir = await folder(t);
  await build(f.sourceRoot, dir);
  assert.deepEqual(
    await fs.readFile(path.join(dir, f.metadata.packages.linux.name)),
    f.compressed,
  );
  const names = core.validatePackage(f.data, f.data).map((f) => f.name);
  assert.ok(names.includes("common/plugin-update-worker.cjs"));
  assert.ok(
    !names.some(
      (n) =>
        n === "projects.json" ||
        (n.startsWith("windows/") && !n.endsWith("README.md")),
    ),
  );
});
test("malformed packages, hash changes and traversal are rejected before installation", async (t) => {
  const f = await fixture(t);
  for (const name of [
    "../outside",
    "/tmp/outside",
    "common/../../outside",
    "common\\evil",
    "common/evil:stream",
  ]) {
    const data = structuredClone(f.data);
    data.files[0].name = name;
    assert.throws(() => core.validatePackage(data, f.data));
  }
  const corrupt = structuredClone(f.data);
  corrupt.files[0].data = Buffer.from("corrupted").toString("base64");
  assert.throws(() => core.validatePackage(corrupt, f.data));
  const extra = structuredClone(f.data);
  extra.files.push({ ...extra.files[0] });
  assert.throws(() => core.validatePackage(extra, f.data));
});
test("verified download rejects content corruption, wrong platform and untrusted asset URL", async (t) => {
  const f = await fixture(t),
    api = feed(f);
  const spec = await core.latest("1.2.2", "linux", api.fetch);
  assert.equal(spec.available, true);
  await core.download(spec, api.fetch);
  await assert.rejects(
    core.download({ ...spec, sha256: "0".repeat(64) }, api.fetch),
    /invalidUpdate/,
  );
  assert.throws(() =>
    core.validatePackage(f.data, { ...f.data, platform: "win32" }),
  );
  assert.throws(() =>
    core.asset(
      {
        tag_name: "v1.2.3",
        assets: [
          {
            name: "plugin-update.json",
            browser_download_url: "https://attacker.invalid/payload",
          },
        ],
      },
      "plugin-update.json",
    ),
  );
});
test("local modifications and symlink targets block an update without touching user data", async (t) => {
  const f = await installed(t),
    file = path.join(f.directory, "common/daemon.cjs");
  await fs.appendFile(file, "\n// local modification\n");
  assert.equal(await core.pristine(f.directory), false);
  await assert.rejects(
    core.applyPackage(f.directory, f.data, f.data),
    /localChanges/,
  );
  assert.ok((await fs.readFile(file, "utf8")).includes("local modification"));
  await fs.unlink(file);
  await fs.symlink("/tmp", file);
  assert.equal(await core.pristine(f.directory), false);
});
test("failed startup restores the previous payload and receipt, preserving private settings", async (t) => {
  const f = await installed(t),
    file = path.join(f.directory, "common/daemon.cjs"),
    before = await fs.readFile(file),
    receipt = await fs.readFile(
      path.join(f.directory, ".plugin-update-receipt.json"),
    );
  await fs.writeFile(
    path.join(f.directory, "projects.json"),
    "private settings",
  );
  const data = structuredClone(f.data),
    entry = data.files.find((v) => v.name === "common/daemon.cjs"),
    bytes = Buffer.concat([before, Buffer.from("\n// new version\n")]);
  entry.data = bytes.toString("base64");
  entry.size = bytes.length;
  entry.sha256 = core.hash(bytes);
  await assert.rejects(
    core.applyPackage(f.directory, data, data, async () => {
      throw Error("healthFailed");
    }),
    /healthFailed/,
  );
  assert.deepEqual(await fs.readFile(file), before);
  assert.deepEqual(
    await fs.readFile(path.join(f.directory, ".plugin-update-receipt.json")),
    receipt,
  );
  assert.equal(
    await fs.readFile(path.join(f.directory, "projects.json"), "utf8"),
    "private settings",
  );
});
test("successful install preserves unrelated files and executable shell scripts", async (t) => {
  const f = await installed(t);
  await fs.writeFile(path.join(f.directory, "private-note.txt"), "keep");
  let verified = false;
  await core.applyPackage(f.directory, f.data, f.data, async () => {
    verified = true;
  });
  assert.ok(verified);
  assert.equal(await core.pristine(f.directory), true);
  assert.equal(
    await fs.readFile(path.join(f.directory, "private-note.txt"), "utf8"),
    "keep",
  );
  assert.equal(
    (await fs.stat(path.join(f.directory, "linux/disable.sh"))).mode & 0o700,
    0o700,
  );
});
test("forced checks always contact GitHub, even with automatic updates disabled", async (t) => {
  const f = await installed(t),
    api = feed(f),
    configDir = await folder(t);
  const updater = createUpdater({
    current: "1.2.2",
    paths: { configDir, installDir: f.directory },
    platform: "linux",
    arch: "x64",
    managed: true,
    fetcher: api.fetch,
  });
  await updater.initialize();
  await updater.perform("automatic", false);
  await updater.tick();
  assert.equal(api.checks, 0);
  await updater.perform("check");
  await updater.perform("check");
  assert.equal(api.checks, 2);
  assert.equal((await updater.status()).available, true);
  updater.close();
});
test("periodic checks install verified releases and avoid duplicate attempts", async (t) => {
  const f = await installed(t),
    api = feed(f),
    configDir = await folder(t);
  let dispatched = 0;
  const updater = createUpdater({
    current: "1.2.2",
    paths: { configDir, installDir: f.directory },
    platform: "linux",
    arch: "x64",
    managed: true,
    fetcher: api.fetch,
    dispatch: async (id) => {
      const job = JSON.parse(
        await fs.readFile(path.join(configDir, "updates", id + ".json")),
      );
      assert.equal(job.version, f.data.version);
      dispatched++;
    },
  });
  await updater.initialize();
  await updater.tick();
  assert.equal(api.checks, 1);
  assert.equal(dispatched, 1);
  await updater.tick();
  assert.equal(api.checks, 1);
  assert.equal(dispatched, 1);
  updater.close();
});
test("scheduled checks wait 24 hours across restarts, including a pending release; manual checks bypass the schedule", async (t) => {
  const f = await installed(t), api = feed(f), configDir = await folder(t);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const options = {current: "1.2.2", paths: {configDir, installDir: f.directory},
    platform: "linux", arch: "x64", managed: true, fetcher: api.fetch, canApply: async () => false};
  const first = createUpdater(options);
  await first.initialize(); await first.tick();
  assert.equal(api.checks, 1); first.close();
  now += 24 * 3600000 - 1;
  const restarted = createUpdater(options);
  t.after(() => restarted.close());
  await restarted.initialize(); await restarted.tick();
  assert.equal(api.checks, 1);
  now++; await restarted.tick();
  assert.equal(api.checks, 2);
  now++; await restarted.perform("check");
  assert.equal(api.checks, 3);
  await restarted.tick(); assert.equal(api.checks, 3);
});
test("local previews check availability but never dispatch an automatic or manual overwrite", async (t) => {
  const f = await installed(t),
    api = feed(f),
    configDir = await folder(t);
  let dispatched = 0;
  const updater = createUpdater({
    current: "1.1.0-dev.1",
    paths: { configDir, installDir: f.directory },
    platform: "linux",
    arch: "x64",
    managed: true,
    fetcher: api.fetch,
    dispatch: async () => {
      dispatched++;
    },
  });
  await updater.initialize();
  await updater.tick();
  await updater.install(true);
  assert.equal((await updater.status()).paused, "preview");
  assert.equal(api.checks, 1);
  assert.equal(dispatched, 0);
  updater.close();
});
test("automatic installation waits while settings or setup are busy; a later idle tick retries", async (t) => {
  const f = await installed(t),
    api = feed(f),
    configDir = await folder(t);
  let idle = false,
    dispatched = 0;
  const updater = createUpdater({
    current: "1.2.2",
    paths: { configDir, installDir: f.directory },
    platform: "linux",
    arch: "x64",
    managed: true,
    fetcher: api.fetch,
    canApply: async () => idle,
    dispatch: async () => {
      dispatched++;
    },
  });
  await updater.initialize();
  await updater.tick();
  assert.equal(dispatched, 0);
  idle = true;
  await updater.tick();
  assert.equal(dispatched, 1);
  updater.close();
});
test('update payload validation handles viewer-sized Base64 and rejects malformed padding',async t=>{
 const f=await fixture(t);
 const target=f.data.files.find(file=>file.name==='assets/viewers/viewers.js');
 const bytes=Buffer.concat([Buffer.from(target.data,'base64'),Buffer.alloc(4*1024*1024,32)]);
 const enlarged={...target,data:bytes.toString('base64'),size:bytes.length,sha256:core.hash(bytes)};
 const large={...f.data,files:f.data.files.map(file=>file===target?enlarged:file)};
 assert.doesNotThrow(()=>core.validatePackage(large,f.data));
 for(const invalid of ['YQ=','YQ===','YQ==\n','YQ==YQ==','YR==']){
  const data={...f.data,files:[{...f.data.files[0],data:invalid},...f.data.files.slice(1)]};
  assert.throws(()=>core.validatePackage(data,f.data),/invalidUpdate/);
 }
});
test("macOS universal update packages build, verify, and check against L245T/antigravity-plugin", async (t) => {
  assert.equal(core.REPO, "L245T/antigravity-plugin");
  assert.equal(core.isSupportedTarget("darwin", "arm64"), true);
  assert.equal(core.isSupportedTarget("darwin", "x64"), true);
  assert.equal(core.isSupportedTarget("linux", "arm64"), true);
  assert.equal(core.isSupportedTarget("win32", "arm64"), true);
  assert.equal(core.isSupportedTarget("linux", "ia32"), false);
  const f = await fixture(t),
    dir = await folder(t);
  const built = await build(f.sourceRoot, dir);
  assert.equal(built.darwin.arch, "universal");
  assert.equal(
    built.darwin.name,
    `antigravity-plugin-${f.data.version}-darwin-universal.json.gz`,
  );
  const compressed = await fs.readFile(path.join(dir, built.darwin.name));
  const payload = JSON.parse(zlib.gunzipSync(compressed));
  const names = core.validatePackage(payload, payload).map((x) => x.name);
  assert.ok(names.includes("macos/launcher.cjs"));
  assert.ok(names.includes("macos/desktop.cjs"));
  assert.ok(!names.some((n) => n.startsWith("windows/") && !n.endsWith("README.md")));
  const manifest = JSON.parse(
    await fs.readFile(path.join(dir, "plugin-update.json"), "utf8"),
  );
  const release = {
    tag_name: "v" + f.data.version,
    draft: false,
    prerelease: false,
    assets: [
      {
        name: "plugin-update.json",
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/plugin-update.json`,
      },
      {
        name: built.darwin.name,
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/${built.darwin.name}`,
      },
    ],
  };
  const fetcher = async (url) => {
    if (url.includes("/releases/latest"))
      return new Response(JSON.stringify(release));
    if (url.endsWith("plugin-update.json"))
      return new Response(JSON.stringify(manifest));
    if (url.endsWith(".json.gz")) return new Response(compressed);
    throw Error("Unexpected URL");
  };
  const spec = await core.latest("1.0.0", "darwin", fetcher);
  assert.equal(spec.available, true);
  assert.equal(spec.platform, "darwin");
  const downloaded = await core.download(spec, fetcher);
  assert.equal(downloaded.platform, "darwin");
  assert.equal(downloaded.arch, "universal");

  const emptyConfig = await folder(t);
  const updater = createUpdater({
    paths: { configDir: emptyConfig, installDir: dir },
    current: "1.0.0",
    platform: "darwin",
    arch: "arm64",
    managed: true,
    fetcher: async () => new Response("Not Found", { status: 404 }),
  });
  await updater.initialize();
  const checked = await updater.check();
  assert.equal(checked.supported, true);
  assert.equal(checked.error, "noRelease");
  updater.close();
});

test("manual plugin install persists crossVersionNoticeAck across restarts so the notice is not repeated", async (t) => {
  const f = await installed(t),
    api = feed(f),
    configDir = await folder(t);
  const options = {
    current: "1.2.2",
    paths: { configDir, installDir: f.directory },
    platform: "darwin",
    arch: "arm64",
    managed: true,
    fetcher: api.fetch,
    dispatch: async () => {},
  };
  const first = createUpdater(options);
  await first.initialize();
  assert.equal((await first.status()).crossVersionNoticeAck, false);
  await first.perform("install", true);
  assert.equal((await first.status()).crossVersionNoticeAck, true);
  first.close();

  const restarted = createUpdater(options);
  t.after(() => restarted.close());
  await restarted.initialize();
  assert.equal((await restarted.status()).crossVersionNoticeAck, true);
});

test("semver comparison preserves prerelease ordering and never lets a prerelease overwrite a stable release", () => {
  assert.equal(core.newer("2.0.0", "2.0.0-rc.1"), true);
  assert.equal(core.newer("2.0.0-rc.1", "2.0.0"), false);
  assert.equal(core.newer("2.0.0-beta.2", "2.0.0-beta.1"), true);
  assert.equal(core.newer("2.0.0-beta.10", "2.0.0-beta.2"), true);
  assert.equal(core.newer("2.0.0-rc.1", "2.0.0-beta.9"), true);
  assert.equal(core.newer("2.0.0-beta.1", "2.0.0-beta.1"), false);
});

test("parseReleaseNotes splits trilingual GitHub release body and strips footer links", () => {
  const sample = [
    "## 更新内容（简体中文）",
    "",
    "### 新增功能",
    "- 支持多语言更新说明展示",
    "",
    "---",
    "",
    "## What's Changed (English)",
    "",
    "### Features",
    "- Multilingual release notes with Google Translate fallback",
    "",
    "<details>",
    "<summary><strong>繁體中文更新說明</strong></summary>",
    "",
    "### 新增功能",
    "- 支援多語系更新說明顯示",
    "",
    "</details>",
    "",
    "---",
    "",
    "完整更新日志 / Full Changelog：https://github.com/L245T/antigravity-plugin/compare/v1.9.9...v2.0.0",
    "安装与更新指南 / Install & Update：https://github.com/L245T/antigravity-plugin#installation",
  ].join("\n");
  const parsed = core.parseReleaseNotes(sample);
  assert.ok(parsed);
  assert.match(parsed.zh, /支持多语言更新说明展示/);
  assert.match(parsed.en, /Multilingual release notes/);
  assert.match(parsed["zh-TW"], /支援多語系更新說明顯示/);
  assert.doesNotMatch(parsed.en, /Full Changelog/);
  assert.doesNotMatch(parsed["zh-TW"], /Full Changelog/);

  const legacy = core.parseReleaseNotes(
    "### Highlights\n- Fixed hot reload race\n\nFull Changelog: https://example.com",
  );
  assert.ok(legacy);
  assert.match(legacy.en, /Fixed hot reload race/);
  assert.doesNotMatch(legacy.en, /Full Changelog/);
  assert.equal(core.parseReleaseNotes(""), null);
});

test("updater extracts GitHub releaseNotes and persists them across restarts", async (t) => {
  const f = await installed(t),
    configDir = await folder(t);
  const bodyMd = [
    "## 更新内容（简体中文）",
    "- 修复更新展示",
    "## What's Changed (English)",
    "- Show localized release notes",
    "<details><summary><strong>繁體中文更新說明</strong></summary>",
    "- 修復更新顯示",
    "</details>",
  ].join("\n");
  const release = {
    tag_name: "v" + f.data.version,
    draft: false,
    prerelease: false,
    published_at: "2026-12-22T00:00:00Z",
    body: bodyMd,
    assets: [
      {
        name: "plugin-update.json",
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/plugin-update.json`,
      },
      {
        name: f.metadata.packages.linux.name,
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/${f.metadata.packages.linux.name}`,
      },
    ],
  };
  const fetcher = async (url) => {
    if (url.includes("/releases/latest")) {
      return new Response(JSON.stringify(release));
    }
    if (url.endsWith("plugin-update.json")) {
      return new Response(JSON.stringify(f.metadata));
    }
    if (url.endsWith(".json.gz")) return new Response(f.compressed);
    throw Error("Unexpected URL");
  };
  const options = {
    current: "1.0.0",
    paths: { configDir, installDir: f.directory },
    platform: "linux",
    arch: "x64",
    managed: true,
    fetcher,
  };
  const updater = createUpdater(options);
  await updater.initialize();
  const checked = await updater.check();
  assert.equal(checked.available, true);
  assert.equal(checked.releaseNotes.zh, "- 修复更新展示");
  assert.equal(checked.releaseNotes.en, "- Show localized release notes");
  assert.equal(checked.releaseNotes["zh-TW"], "- 修復更新顯示");
  assert.equal(
    checked.releaseUrl,
    `https://github.com/${core.REPO}/releases/tag/v${f.data.version}`,
  );
  updater.close();

  const restarted = createUpdater(options);
  t.after(() => restarted.close());
  await restarted.initialize();
  const restored = await restarted.status();
  assert.equal(restored.releaseNotes.en, "- Show localized release notes");
  assert.equal(restored.releaseNotes["zh-TW"], "- 修復更新顯示");
  assert.equal(
    restored.releaseUrl,
    `https://github.com/${core.REPO}/releases/tag/v${f.data.version}`,
  );
});

test("REQ-037: requiresFullRestart parses both manifest flag and Release HTML marker, strips marker from notes, and propagates into job and status", async (t) => {
  // 1. Dual-source parser & markdown stripping
  assert.equal(
    core.parseRequiresFullRestart({ requiresFullRestart: true }, "", "darwin"),
    true,
  );
  assert.equal(
    core.parseRequiresFullRestart(
      { packages: { win32: { requiresFullRestart: true } } },
      "",
      "win32",
    ),
    true,
  );
  assert.equal(
    core.parseRequiresFullRestart({}, "<!-- agpa:requires-restart -->\n## 更新内容", "linux"),
    true,
  );
  assert.equal(
    core.parseRequiresFullRestart({}, "## 更新内容\n- 普通更新", "darwin"),
    false,
  );
  const parsed = core.parseReleaseNotes(
    "<!-- agpa:requires-restart -->\n## 更新内容\n- 需完全重启生效",
  );
  assert.equal(parsed.zh, "- 需完全重启生效");

  // 2. End-to-end updater persistence & worker job propagation
  const f = await installed(t),
    configDir = await folder(t);
  const release = {
    tag_name: "v" + f.data.version,
    draft: false,
    prerelease: false,
    published_at: "2026-12-24T00:00:00Z",
    body: "<!-- agpa:requires-full-restart -->\n## 更新内容\n- 需完全重启",
    assets: [
      {
        name: "plugin-update.json",
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/plugin-update.json`,
      },
      {
        name: f.metadata.packages.linux.name,
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/${f.metadata.packages.linux.name}`,
      },
    ],
  };
  let dispatchedId = null;
  const fetcher = async (url) => {
    if (url.includes("/releases/latest"))
      return new Response(JSON.stringify(release));
    if (url.endsWith("plugin-update.json"))
      return new Response(
        JSON.stringify({ ...f.metadata, requiresFullRestart: true }),
      );
    if (url.endsWith(".json.gz")) return new Response(f.compressed);
    throw Error("Unexpected URL");
  };
  const updater = createUpdater({
    current: "1.0.0",
    paths: { configDir, installDir: f.directory },
    platform: "linux",
    arch: "x64",
    managed: true,
    fetcher,
    dispatch: async (id) => {
      dispatchedId = id;
    },
  });
  t.after(() => updater.close());
  await updater.initialize();
  const checked = await updater.check();
  assert.equal(checked.requiresFullRestart, true);
  assert.equal(checked.releaseNotes.zh, "- 需完全重启");

  await updater.install(true);
  assert.ok(dispatchedId);
  const job = JSON.parse(
    await fs.readFile(
      path.join(configDir, "updates", dispatchedId + ".json"),
      "utf8",
    ),
  );
  assert.equal(job.requiresFullRestart, true);

  // 3. Static assertions on platform-specific UI prompts & build script
  const uiSrc = await fs.readFile(
    path.join(__dirname, "../common/plugin-update-settings.js"),
    "utf8",
  );
  assert.match(uiSrc, /Antigravity \(Customized\)/);
  assert.match(uiSrc, /Antigravity \(customized\)/);
  assert.match(uiSrc, /data-pu-pre-restart-note/);
  assert.match(uiSrc, /postRestart/);

  const buildSrc = await fs.readFile(
    path.join(__dirname, "../scripts/build-update.cjs"),
    "utf8",
  );
  assert.match(buildSrc, /--requires-restart/);
  assert.match(buildSrc, /requiresFullRestart/);
});

test("Linux ARM64 and Windows ARM64 are supported for in-app updates while reusing arch-neutral bundles", async (t) => {
  assert.equal(core.isSupportedTarget("linux", "arm64"), true);
  assert.equal(core.isSupportedTarget("win32", "arm64"), true);
  assert.equal(core.isSupportedTarget("darwin", "arm64"), true);
  assert.equal(core.isSupportedTarget("linux", "x64"), true);
  assert.equal(core.isSupportedTarget("win32", "x64"), true);
  assert.equal(core.isSupportedTarget("darwin", "x64"), true);
  assert.equal(core.isSupportedTarget("linux", "ia32"), false);
  assert.equal(core.isSupportedTarget("freebsd", "x64"), false);

  const f = await installed(t),
    configDir = await folder(t);
  const linuxRelease = {
    tag_name: "v" + f.data.version,
    draft: false,
    prerelease: false,
    body: "## 更新内容（简体中文）\n\n- ARM64支持",
    assets: [
      {
        name: "plugin-update.json",
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/plugin-update.json`,
      },
      {
        name: f.metadata.packages.linux.name,
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/${f.metadata.packages.linux.name}`,
      },
    ],
  };
  const linuxFetcher = async (url) => {
    if (url.includes("/releases/latest"))
      return new Response(JSON.stringify(linuxRelease));
    if (url.endsWith("plugin-update.json"))
      return new Response(JSON.stringify(f.metadata));
    if (url.endsWith(".json.gz")) return new Response(f.compressed);
    throw Error("Unexpected URL");
  };
  let dispatchedId = null;
  const linuxUpdater = createUpdater({
    current: "1.0.0",
    paths: { configDir, installDir: f.directory },
    platform: "linux",
    arch: "arm64",
    managed: true,
    fetcher: linuxFetcher,
    dispatch: async (id) => {
      dispatchedId = id;
    },
  });
  t.after(() => linuxUpdater.close());
  await linuxUpdater.initialize();
  const checkedLinux = await linuxUpdater.check();
  assert.equal(checkedLinux.supported, true);
  assert.equal(checkedLinux.available, true);
  assert.equal(checkedLinux.error, null);
  await linuxUpdater.install(true);
  assert.ok(dispatchedId);
  const job = JSON.parse(
    await fs.readFile(
      path.join(configDir, "updates", dispatchedId + ".json"),
      "utf8",
    ),
  );
  assert.doesNotThrow(() => core.validatePackage(job.data, job));

  // Verify win32-arm64 also passes check() while reusing win32-x64 bundle metadata
  const winDir = await folder(t);
  const built = await build(f.sourceRoot, winDir);
  const winManifest = JSON.parse(
    await fs.readFile(path.join(winDir, "plugin-update.json"), "utf8"),
  );
  const winCompressed = await fs.readFile(path.join(winDir, built.win32.name));
  const winRelease = {
    tag_name: "v" + f.data.version,
    draft: false,
    prerelease: false,
    assets: [
      {
        name: "plugin-update.json",
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/plugin-update.json`,
      },
      {
        name: built.win32.name,
        browser_download_url: `https://github.com/${core.REPO}/releases/download/v${f.data.version}/${built.win32.name}`,
      },
    ],
  };
  const winUpdater = createUpdater({
    current: "1.0.0",
    paths: { configDir: await folder(t), installDir: f.directory },
    platform: "win32",
    arch: "arm64",
    managed: true,
    fetcher: async (url) => {
      if (url.includes("/releases/latest"))
        return new Response(JSON.stringify(winRelease));
      if (url.endsWith("plugin-update.json"))
        return new Response(JSON.stringify(winManifest));
      if (url.endsWith(".json.gz")) return new Response(winCompressed);
      throw Error("Unexpected URL");
    },
    dispatch: async () => {},
  });
  t.after(() => winUpdater.close());
  await winUpdater.initialize();
  const checkedWin = await winUpdater.check();
  assert.equal(checkedWin.supported, true);
  assert.equal(checkedWin.available, true);
  assert.equal(checkedWin.error, null);
});
