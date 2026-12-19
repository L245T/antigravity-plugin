"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("../common/gemini-sidebar-cache.cjs");

test("gemini sidebar cache persists items, height, and collapsed state across restarts", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-gs-cache-"));
  const file = path.join(dir, "gemini-sidebar-cache.json");
  try {
    const store = createStore(file);
    assert.deepEqual(await store.load(), {
      version: 1,
      updatedAt: 0,
      collapsed: false,
      height: null,
      items: [],
      agentAvailable: false,
      agentHref: null,
    });

    const saved = await store.update({
      collapsed: true,
      height: 168,
      items: [
        {
          id: "abc123456",
          href: "https://gemini.google.com/app/abc123456",
          title: "  Cached Chat 1  ",
          pinned: true,
          index: 0,
        },
        {
          id: "bad-url",
          href: "https://evil.example/app/abc123456",
          title: "Untrusted Link Stripped",
          pinned: false,
          index: 1,
        },
        { id: "empty", title: "   " },
      ],
    });
    assert.equal(saved.collapsed, true);
    assert.equal(saved.height, 168);
    assert.equal(saved.items.length, 2);
    assert.equal(saved.items[0].title, "Cached Chat 1");
    assert.equal(saved.items[0].href, "https://gemini.google.com/app/abc123456");
    assert.equal(saved.items[1].href, null);
    assert.ok(saved.updatedAt > 0);

    // Reload with a fresh store instance (simulating app restart on a new port)
    const reloaded = createStore(file);
    const next = await reloaded.load();
    assert.equal(next.collapsed, true);
    assert.equal(next.height, 168);
    assert.deepEqual(next.items, saved.items);

    // Identical update skips rewriting mtime/updatedAt
    const prevUpdated = next.updatedAt;
    const same = await reloaded.update({ collapsed: true, height: 168 });
    assert.equal(same.updatedAt, prevUpdated);

    // Resetting height to null persists cleanly
    await reloaded.update({ height: null, collapsed: false });
    const afterReset = createStore(file);
    const resetLoaded = await afterReset.load();
    assert.equal(resetLoaded.height, null);
    assert.equal(resetLoaded.collapsed, false);

    // Reject invalid payloads
    await assert.rejects(() => reloaded.update({ height: 9999 }));
    await assert.rejects(() => reloaded.update({ collapsed: "yes" }));
    await assert.rejects(() => reloaded.update({ items: "not-array" }));
    await assert.rejects(() => reloaded.update({ agentAvailable: "yes" }));

    // Persist and sanitize Gemini Agent availability
    const withAgent = await reloaded.update({
      agentAvailable: true,
      agentHref: "https://gemini.google.com/agent",
    });
    assert.equal(withAgent.agentAvailable, true);
    assert.equal(withAgent.agentHref, "https://gemini.google.com/agent");

    const badAgentHref = await reloaded.update({
      agentHref: "https://evil.example/agent",
    });
    assert.equal(badAgentHref.agentHref, null);

    const clearedAgent = await reloaded.update({ agentAvailable: false });
    assert.equal(clearedAgent.agentAvailable, false);
    assert.equal(clearedAgent.agentHref, null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("gemini sidebar cache recovers gracefully from corrupt or oversized files", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-gs-cache-bad-"));
  const file = path.join(dir, "gemini-sidebar-cache.json");
  try {
    await fs.writeFile(file, "{corrupt json", "utf8");
    const store = createStore(file);
    const loaded = await store.load();
    assert.deepEqual(loaded.items, []);
    assert.equal(loaded.height, null);

    await fs.writeFile(file, "x".repeat(70000), "utf8");
    const bigStore = createStore(file);
    const bigLoaded = await bigStore.load();
    assert.deepEqual(bigLoaded.items, []);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
