"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

const MAX_ITEMS = 50;
const MAX_FILE_BYTES = 65536;
const GEMINI_APP_URL =
  /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app\/[a-zA-Z0-9_-]{4,}$/;
const GEMINI_AGENT_URL =
  /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?agent(?:\/|$)/i;

function sanitizeAgentHref(raw) {
  return typeof raw === "string" && GEMINI_AGENT_URL.test(raw) ? raw : null;
}

function sanitizeItem(raw, fallbackIndex) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.title !== "string") return null;
  const title = raw.title.replace(/\s+/g, " ").trim().slice(0, 160);
  if (!title) return null;
  const id = typeof raw.id === "string" ? raw.id.slice(0, 128) : "";
  const href =
    typeof raw.href === "string" && GEMINI_APP_URL.test(raw.href)
      ? raw.href
      : null;
  const index =
    Number.isInteger(raw.index) && raw.index >= 0 && raw.index <= 10000
      ? raw.index
      : fallbackIndex;
  return { id, href, title, pinned: !!raw.pinned, index };
}

function sanitizeItems(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (let i = 0; i < raw.length && out.length < MAX_ITEMS; i++) {
    const item = sanitizeItem(raw[i], out.length);
    if (item) out.push(item);
  }
  return out;
}

function sanitizeHeight(value) {
  if (value === null) return null;
  if (Number.isInteger(value) && value >= 54 && value <= 800) return value;
  return undefined;
}

function signature(state) {
  return JSON.stringify({
    collapsed: state.collapsed,
    height: state.height,
    items: state.items,
    agentAvailable: !!state.agentAvailable,
    agentHref: state.agentHref || null,
  });
}

function createStore(file) {
  let state = {
    version: 1,
    updatedAt: 0,
    collapsed: false,
    height: null,
    items: [],
    agentAvailable: false,
    agentHref: null,
  };

  async function save(next) {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    try {
      await fs.writeFile(tmp, JSON.stringify(next) + "\n", { mode: 0o600 });
      await fs.rename(tmp, file);
      state = next;
    } finally {
      await fs.rm(tmp, { force: true }).catch(() => {});
    }
    return clone(state);
  }

  function clone(src) {
    return {
      version: 1,
      updatedAt: src.updatedAt,
      collapsed: src.collapsed,
      height: src.height,
      items: src.items.map((it) => ({ ...it })),
      agentAvailable: src.agentAvailable === true,
      agentHref: sanitizeAgentHref(src.agentHref),
    };
  }

  return {
    current: () => clone(state),
    async load() {
      try {
        const stat = await fs.stat(file);
        if (stat.size > MAX_FILE_BYTES) return clone(state);
        const raw = JSON.parse(await fs.readFile(file, "utf8"));
        if (!raw || typeof raw !== "object" || raw.version !== 1) {
          return clone(state);
        }
        const items = sanitizeItems(raw.items) || [];
        const height = sanitizeHeight(raw.height);
        state = {
          version: 1,
          updatedAt:
            typeof raw.updatedAt === "number" &&
            Number.isFinite(raw.updatedAt) &&
            raw.updatedAt >= 0
              ? raw.updatedAt
              : 0,
          collapsed: raw.collapsed === true,
          height: height === undefined ? null : height,
          items,
          agentAvailable: raw.agentAvailable === true,
          agentHref: sanitizeAgentHref(raw.agentHref),
        };
      } catch (error) {
        if (error?.code !== "ENOENT") return clone(state);
      }
      return clone(state);
    },
    async update(patch) {
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
        throw Error("Invalid Gemini sidebar cache update.");
      }
      const next = clone(state);
      let itemsUpdated = false;
      if (Object.hasOwn(patch, "items")) {
        const items = sanitizeItems(patch.items);
        if (!items) throw Error("Invalid Gemini sidebar cache items.");
        next.items = items;
        itemsUpdated = true;
      }
      if (Object.hasOwn(patch, "collapsed")) {
        if (typeof patch.collapsed !== "boolean") {
          throw Error("Invalid Gemini sidebar collapsed state.");
        }
        next.collapsed = patch.collapsed;
      }
      if (Object.hasOwn(patch, "height")) {
        const height = sanitizeHeight(patch.height);
        if (height === undefined) {
          throw Error("Invalid Gemini sidebar height.");
        }
        next.height = height;
      }
      if (Object.hasOwn(patch, "agentAvailable")) {
        if (typeof patch.agentAvailable !== "boolean") {
          throw Error("Invalid Gemini sidebar agent state.");
        }
        next.agentAvailable = patch.agentAvailable;
        if (!patch.agentAvailable) next.agentHref = null;
      }
      if (Object.hasOwn(patch, "agentHref")) {
        if (patch.agentHref !== null && typeof patch.agentHref !== "string") {
          throw Error("Invalid Gemini sidebar agent URL.");
        }
        next.agentHref =
          patch.agentHref === null ? null : sanitizeAgentHref(patch.agentHref);
      }
      if (signature(next) === signature(state)) {
        return clone(state);
      }
      if (itemsUpdated) next.updatedAt = Date.now();
      return save(next);
    },
  };
}

module.exports = { createStore, sanitizeItems, sanitizeHeight };
