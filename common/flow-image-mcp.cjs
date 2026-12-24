#!/usr/bin/env node
"use strict";
// Local stdio MCP bridge for Google Flow (image, video, music) generation.
const readline = require("node:readline");
const crypto = require("node:crypto");
const { connectFlowIpc } = require("./flow-image.cjs");

async function main() {
  let connection = null;
  let connecting = null;
  let initialized = false;
  const pending = new Set();
  const activeCalls = new Map();

  async function transport() {
    if (connection) return connection;
    connecting ||= connectFlowIpc({
      onClose: () => {
        connection = null;
        connecting = null;
      },
    })
      .then((p) => (connection = p))
      .catch((e) => {
        connecting = null;
        throw e;
      });
    return connecting;
  }

  function reply(id, value) {
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id, ...value }) + "\n",
    );
  }

  async function notifyCancel(callId, reason = "cancelled") {
    if (!connection) return;
    try {
      await connection.request("cancel", { callId: callId || "", reason }, 3000);
    } catch {}
  }

  const input = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  for await (const line of input) {
    if (Buffer.byteLength(line) > 8 * 1024 * 1024) {
      input.close();
      break;
    }
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      continue;
    }
    if (!m || m.jsonrpc !== "2.0") continue;
    // Handle MCP cancellation notification
    if (m.id === undefined) {
      if (m.method === "notifications/cancelled") {
        const reqKey =
          m.params?.requestId !== undefined ? String(m.params.requestId) : "";
        const callId = reqKey ? activeCalls.get(reqKey) || "" : "";
        if (reqKey) activeCalls.delete(reqKey);
        void notifyCancel(callId, m.params?.reason || "cancelled");
      }
      continue;
    }
    if (pending.size >= 8) {
      reply(m.id, {
        error: { code: -32000, message: "Too many Google Flow requests." },
      });
      continue;
    }
    const reqKey = String(m.id);
    const callId =
      m.method === "tools/call" ? crypto.randomUUID() : "";
    if (callId) activeCalls.set(reqKey, callId);
    const job = (async () => {
      try {
        if (m.method !== "initialize" && !initialized) {
          throw Error("Initialize first.");
        }
        if (m.method === "initialize" && initialized) {
          throw Error("Already initialized.");
        }
        const p = await transport();
        const timeout = m.method === "tools/call" ? 260000 : 15000;
        const result = await p.request(
          "rpc",
          {
            method: m.method,
            params: m.params,
            ...(callId ? { callId } : {}),
          },
          timeout,
        );
        if (m.method === "initialize") initialized = true;
        reply(m.id, { result });
      } catch (e) {
        reply(m.id, {
          error: { code: -32000, message: e?.message || "Flow MCP error." },
        });
      } finally {
        if (callId) activeCalls.delete(reqKey);
      }
    })();
    pending.add(job);
    job.finally(() => pending.delete(job));
  }

  if (activeCalls.size > 0) {
    await notifyCancel("", "stdin_closed");
  }
  connection?.close();
}

if (require.main === module) {
  main().catch(() => {
    process.exitCode = 1;
  });
}

module.exports = { main };
