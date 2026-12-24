"use strict";
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const i18nScript = fs.readFileSync(
  path.join(__dirname, "../../common/i18n.js"),
  "utf8",
);
const locales = fs.readFileSync(
  path.join(__dirname, "../../common/locales.json"),
  "utf8",
);
const flowImageScript = fs.readFileSync(
  path.join(__dirname, "../../common/flow-image.js"),
  "utf8",
);
const flowDom = require("../../common/flow-dom.cjs");
const flowDomScript = fs.readFileSync(
  path.join(__dirname, "../../common/flow-dom.cjs"),
  "utf8",
);

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN2gAAAAASUVORK5CYII=";

test("flow-image controller shares persist:agpa-gemini partition, surfaces dialog on human verification, and extracts generated image", async ({
  page,
}) => {
  await page.route("https://flow-ui.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body>
        <div data-agpa-gemini><webview partition="persist:agpa-gemini" src="https://gemini.google.com/app"></webview></div>
      </body></html>`,
    }),
  );
  await page.goto("https://flow-ui.test/");
  await page.evaluate(`globalThis.__AGPA_TRANSLATIONS__=${locales};`);
  await page.evaluate(i18nScript);
  await page.evaluate(
    `(()=>{const module={exports:{}};${flowDomScript};globalThis.__AGPA_FLOW_DOM__=module.exports;})();`,
  );
  await page.evaluate(flowImageScript);

  const result = await page.evaluate(
    async ({ tinyPng }) => {
      const origCreate = document.createElement.bind(document);
      let inspectStep = 0;
      let submittedPrompt = "";
      let usedIsolatedWorld = false;
      let sawDialogOpenDuringHumanCheck = false;
      let bannerTextDuringHumanCheck = "";

      const handleGuestEval = async (code) => {
        if (code.includes("needs_human_check")) {
          inspectStep++;
          if (inspectStep === 1) {
            return {
              state: "needs_human_check",
              url: "https://flow.google.com/project/1",
            };
          }
          if (inspectStep === 2) {
            const dlg = document.querySelector("[data-agpa-flow-dialog]");
            sawDialogOpenDuringHumanCheck =
              Boolean(dlg?.open) &&
              dlg?.getAttribute("data-browser-occluder") === "true";
            bannerTextDuringHumanCheck =
              dlg?.querySelector(".agpa-flow-banner")?.textContent || "";
          }
          return { state: "ready", url: "https://flow.google.com/project/1" };
        }
        if (code.includes("naturalWidth >= 128")) {
          return [];
        }
        if (code.includes("composerNotFound")) {
          const m = /const cfg = (\{[\s\S]*?\});/.exec(code);
          if (m) submittedPrompt = JSON.parse(m[1]).prompt;
          return { ok: true, method: "button" };
        }
        if (code.includes("freshImgs")) {
          return {
            found: true,
            images: [
              {
                mimeType: "image/png",
                base64: tinyPng,
                width: 1024,
                height: 1024,
              },
            ],
            alertText: "",
          };
        }
        return null;
      };

      globalThis.electronNative = {
        executeJavaScriptInIsolatedWorld: async (wcId, world, code) => {
          if (wcId === 77 && world === 6733) usedIsolatedWorld = true;
          return handleGuestEval(code);
        },
      };

      document.createElement = (tag, opts) => {
        const el = origCreate(tag, opts);
        if (String(tag).toLowerCase() === "webview") {
          let currentUrl = "https://flow.google.com/project/1";
          el.getURL = () => currentUrl;
          el.getWebContentsId = () => 77;
          el.loadURL = (u) => {
            currentUrl = u;
          };
          el.canGoBack = () => false;
          el.canGoForward = () => false;
          el.reload = () => {};
          el.executeJavaScript = async () => {
            throw new Error("should prefer executeJavaScriptInIsolatedWorld");
          };
          setTimeout(() => el.dispatchEvent(new Event("dom-ready")), 20);
        }
        return el;
      };

      const genRes = await globalThis.__AGFlowImage.generateImage({
        prompt: "Minimalist glass banana icon",
        aspectRatio: "1:1",
        showWindow: true,
        timeoutMs: 20000,
      });

      const flowWebview = document.querySelector(
        "[data-agpa-flow-dialog] webview",
      );
      const geminiWebview = document.querySelector(
        "[data-agpa-gemini] webview",
      );
      const status = await globalThis.__AGFlowImage.status();
      return {
        genRes,
        submittedPrompt,
        usedIsolatedWorld,
        sawDialogOpenDuringHumanCheck,
        bannerTextDuringHumanCheck,
        flowPartition: flowWebview?.getAttribute("partition"),
        geminiStillUntouched:
          geminiWebview?.getAttribute("src") ===
          "https://gemini.google.com/app",
        status,
      };
    },
    { tinyPng: TINY_PNG_BASE64 },
  );

  expect(result.genRes.ok).toBe(true);
  expect(result.usedIsolatedWorld).toBe(true);
  expect(result.genRes.images).toHaveLength(1);
  expect(result.genRes.images[0].base64).toBe(TINY_PNG_BASE64);
  expect(result.submittedPrompt).toContain("Minimalist glass banana icon");
  expect(result.sawDialogOpenDuringHumanCheck).toBe(true);
  expect(result.bannerTextDuringHumanCheck).toContain("verification");
  expect(result.flowPartition).toBe("persist:agpa-gemini");
  expect(result.geminiStillUntouched).toBe(true);
  expect(result.status.visible).toBe(true);
});

test("flow-dom expressions find 20px contenteditable composer inside Shadow DOM, submit prompt, and extract generated image", async ({
  page,
}) => {
  await page.route("https://flow.google.com/project/test-1", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body>
        <div id="host"></div>
        <div id="gallery"></div>
        <script>
          const shadow = document.getElementById('host').attachShadow({ mode: 'open' });
          shadow.innerHTML = '<div class="composer"><div role="textbox" contenteditable="true" style="width:320px;height:20px"></div><button type="button" aria-label="Generate">arrow_forward</button></div>';
          shadow.querySelector('button').addEventListener('click', () => {
            window.__submitted = shadow.querySelector('[role="textbox"]').textContent;
            const c = document.createElement('canvas');
            c.width = 300; c.height = 300;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#3b82f6';
            ctx.fillRect(0, 0, 300, 300);
            const img = document.createElement('img');
            img.src = c.toDataURL('image/png');
            document.getElementById('gallery').append(img);
          });
        </script>
      </body></html>`,
    }),
  );
  await page.goto("https://flow.google.com/project/test-1");

  const inspected = await page.evaluate(flowDom.buildInspectExpression());
  expect(inspected.state).toBe("ready");
  expect(inspected.inputCount).toBe(1);

  const baseline = await page.evaluate(flowDom.buildSnapshotImagesExpression());
  expect(baseline).toEqual([]);

  const submitRes = await page.evaluate(
    flowDom.buildSubmitPromptExpression({
      prompt: "Shadow DOM banana",
      aspectRatio: "1:1",
    }),
  );
  expect(submitRes.ok).toBe(true);
  expect(await page.evaluate(() => window.__submitted)).toContain(
    "Shadow DOM banana",
  );

  await page.waitForFunction(() => {
    const img = document.querySelector("#gallery img");
    return Boolean(img?.complete && img.naturalWidth >= 256);
  });
  const extracted = await page.evaluate(
    flowDom.buildExtractImagesExpression(baseline, 1),
  );
  expect(extracted.found).toBe(true);
  expect(extracted.images).toHaveLength(1);
  expect(extracted.images[0].width).toBe(300);
  expect(extracted.images[0].mimeType).toBe("image/png");
});

test("flow-dom locates unlabeled bottom-right SVG arrow button while ignoring clear × and attach + buttons", async ({
  page,
}) => {
  await page.route("https://flow.google.com/project/test-svg", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body style="margin:0;padding:40px;background:#111">
        <div class="composer-card" style="position:relative;width:320px;height:240px;border:1px solid #333;padding:12px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between">
          <div style="display:flex;align-items:flex-start;gap:8px">
            <textarea style="width:260px;height:150px"></textarea>
            <button id="clear-btn" type="button" style="width:24px;height:24px">×</button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center">
            <button id="attach-btn" type="button" style="width:28px;height:28px">+</button>
            <button id="send-btn" type="button" style="width:32px;height:32px;border-radius:999px;background:#fff"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12h14"/></svg></button>
          </div>
        </div>
        <script>
          window.__clicked = '';
          document.getElementById('clear-btn').addEventListener('click', () => { window.__clicked = 'clear'; });
          document.getElementById('attach-btn').addEventListener('click', () => { window.__clicked = 'attach'; });
          document.getElementById('send-btn').addEventListener('click', () => { window.__clicked = 'send'; });
        </script>
      </body></html>`,
    }),
  );
  await page.goto("https://flow.google.com/project/test-svg");
  const located = await page.evaluate(
    flowDom.buildLocateSubmitButtonExpression(),
  );
  expect(located.found).toBe(true);
  expect(located.method).toBe("composer-bottom-right");

  const submitRes = await page.evaluate(
    flowDom.buildSubmitPromptExpression({
      prompt: "Glass banana icon",
      aspectRatio: "1:1",
    }),
  );
  expect(submitRes.ok).toBe(true);
  expect(submitRes.method).toBe("composer-bottom-right");
  expect(await page.evaluate(() => window.__clicked)).toBe("send");
});

test("flow-dom upgrades 512px WebP thumbnail to 2048px full-res and transcodes to PNG when requested", async ({
  page,
}) => {
  const makeImageBuffer = async (size, mime) => {
    await page.setContent("<canvas id='c'></canvas>");
    const b64 = await page.evaluate(
      ({ s, m }) => {
        const c = document.getElementById("c");
        c.width = s;
        c.height = s;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(0, 0, s, s);
        return c.toDataURL(m).split(",")[1];
      },
      { s: size, m: mime },
    );
    return Buffer.from(b64, "base64");
  };

  const thumbWebp = await makeImageBuffer(512, "image/webp");
  const full2kWebp = await makeImageBuffer(2048, "image/webp");

  await page.route("https://lh3.googleusercontent.com/**", (route) => {
    const url = route.request().url();
    if (url.endsWith("=s0")) {
      return route.fulfill({
        status: 200,
        contentType: "image/webp",
        body: full2kWebp,
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "image/webp",
      body: thumbWebp,
    });
  });

  await page.route("https://flow.google.com/project/test-2k", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body>
        <img id="thumb" src="https://lh3.googleusercontent.com/generated-banana=w512-h512-rw" crossorigin="anonymous" />
      </body></html>`,
    }),
  );

  await page.goto("https://flow.google.com/project/test-2k");
  await page.waitForFunction(() => {
    const img = document.getElementById("thumb");
    return Boolean(img?.complete && img.naturalWidth === 512);
  });

  const extracted = await page.evaluate(
    flowDom.buildExtractImagesExpression([], 1, { targetMime: "image/png" }),
  );
  expect(extracted.found).toBe(true);
  expect(extracted.images).toHaveLength(1);
  expect(extracted.images[0].width).toBe(2048);
  expect(extracted.images[0].height).toBe(2048);
  expect(extracted.images[0].mimeType).toBe("image/png");
  // Verify genuine PNG magic signature (\x89PNG)
  const pngBytes = Buffer.from(extracted.images[0].base64, "base64");
  expect(pngBytes.subarray(0, 4).toString("hex")).toBe("89504e47");
});

test("flow-dom opens detail view when grid thumbnail URL cannot be upgraded directly and navigates back", async ({
  page,
}) => {
  await page.route("https://flow.google.com/project/test-detail", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body>
        <div id="grid">
          <button id="card" type="button"></button>
        </div>
        <div id="detail" style="display:none">
          <button id="back" type="button" aria-label="Back" style="position:fixed;left:16px;top:16px;width:32px;height:32px">←</button>
          <img id="full" />
        </div>
        <script>
          const mk = (s) => {
            const c = document.createElement('canvas');
            c.width = s; c.height = s;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#22c55e';
            ctx.fillRect(0, 0, s, s);
            return c.toDataURL('image/png');
          };
          const thumb = document.createElement('img');
          thumb.src = mk(512);
          document.getElementById('card').append(thumb);
          window.__returnedBack = false;
          document.getElementById('card').addEventListener('click', () => {
            document.getElementById('grid').style.display = 'none';
            document.getElementById('detail').style.display = 'block';
            document.getElementById('full').src = mk(2048);
          });
          document.getElementById('back').addEventListener('click', () => {
            window.__returnedBack = true;
            document.getElementById('detail').style.display = 'none';
            document.getElementById('grid').style.display = 'block';
          });
        </script>
      </body></html>`,
    }),
  );

  await page.goto("https://flow.google.com/project/test-detail");
  await page.waitForFunction(() => {
    const img = document.querySelector("#card img");
    return Boolean(img?.complete && img.naturalWidth === 512);
  });

  const extracted = await page.evaluate(
    flowDom.buildExtractImagesExpression([], 1, { targetMime: "image/png" }),
  );
  expect(extracted.found).toBe(true);
  expect(extracted.images[0].width).toBe(2048);
  expect(extracted.images[0].height).toBe(2048);
  expect(extracted.images[0].mimeType).toBe("image/png");
  expect(await page.evaluate(() => window.__returnedBack)).toBe(true);
});

test("flow-dom prefers composer bottom-right arrow over sidebar '了解生成费用'/'创建集合', clears stale prompt cleanly, and supports interactive snapshot + act", async ({
  page,
}) => {
  await page.route("https://flow.google.com/project/test-redesign", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><html><body style="margin:0;padding:0;background:#0a0a0c;color:#fff;display:flex;width:1200px;height:800px">
        <aside style="width:220px;padding:16px">
          <button id="create-collection" type="button" aria-label="创建集合">+</button>
        </aside>
        <main style="flex:1;padding:24px">
          <div>未命名的集合</div>
        </main>
        <section style="width:360px;padding:16px;display:flex;flex-direction:column;justify-content:flex-end;gap:12px">
          <button id="cost-chip" type="button" style="padding:10px;text-align:left">了解生成费用</button>
          <button id="organize-chip" type="button" style="padding:10px;text-align:left">将网格内容整理成集合</button>
          <div class="composer-card" style="width:320px;height:240px;border:1px solid #333;padding:12px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between">
            <div style="display:flex;align-items:flex-start;gap:8px">
              <textarea id="prompt-box" style="width:260px;height:150px">stale previous prompt text that must never be concatenated</textarea>
              <button id="clear-btn" type="button" aria-label="清除" style="width:24px;height:24px">×</button>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <button id="attach-btn" type="button" aria-label="添加" style="width:28px;height:28px">+</button>
              <button id="send-btn" type="button" style="width:32px;height:32px;border-radius:999px;background:#fff"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12h14"/></svg></button>
            </div>
          </div>
        </section>
        <script>
          window.__clicks = [];
          document.getElementById('create-collection').addEventListener('click', () => window.__clicks.push('create-collection'));
          document.getElementById('cost-chip').addEventListener('click', () => window.__clicks.push('cost-chip'));
          document.getElementById('clear-btn').addEventListener('click', () => {
            window.__clicks.push('clear');
            document.getElementById('prompt-box').value = '';
          });
          document.getElementById('send-btn').addEventListener('click', () => {
            window.__clicks.push('send');
            window.__sentValue = document.getElementById('prompt-box').value;
          });
        </script>
      </body></html>`,
    }),
  );

  await page.goto("https://flow.google.com/project/test-redesign");

  // 1. Locate submit button must pick composer bottom-right arrow, NEVER "了解生成费用" or "创建集合"
  const located = await page.evaluate(
    flowDom.buildLocateSubmitButtonExpression(),
  );
  expect(located.found).toBe(true);
  expect(located.method).toBe("composer-bottom-right");

  // 2. Clear composer clicks the × clear button and leaves 0 remaining characters
  const cleared = await page.evaluate(flowDom.buildClearComposerExpression());
  expect(cleared.ok).toBe(true);
  expect(cleared.remaining).toBe(0);
  expect(cleared.method).toBe("clear-button");

  // 3. Re-populate stale text, then submit via buildSubmitPromptExpression -> zero splicing, clicks send-btn
  await page.evaluate(() => {
    window.__clicks = [];
    document.getElementById("prompt-box").value = "old leftover prompt";
  });
  const submitRes = await page.evaluate(
    flowDom.buildSubmitPromptExpression({
      prompt: "Crystal Nailong laughing",
      aspectRatio: "1:1",
    }),
  );
  expect(submitRes.ok).toBe(true);
  expect(submitRes.method).toBe("composer-bottom-right");
  const outcome = await page.evaluate(() => ({
    clicks: window.__clicks,
    sentValue: window.__sentValue,
  }));
  expect(outcome.clicks).toContain("send");
  expect(outcome.clicks).not.toContain("cost-chip");
  expect(outcome.clicks).not.toContain("create-collection");
  expect(outcome.sentValue).toContain("Crystal Nailong laughing");
  expect(outcome.sentValue).not.toContain("old leftover prompt");

  // 4. Interactive snapshot assigns refs for model self-selection and flow_act can fill + click by ref
  const snap = await page.evaluate(
    flowDom.buildInteractiveSnapshotExpression(),
  );
  expect(snap.state).toBe("ready");
  expect(snap.composer.found).toBe(true);
  expect(snap.composer.ref).toMatch(/^e\d+$/);
  expect(snap.composer.submitRef).toMatch(/^e\d+$/);

  await page.evaluate(() => {
    window.__clicks = [];
    window.__sentValue = "";
  });
  const fillRes = await page.evaluate(
    flowDom.buildDomActExpression({
      action: "fill",
      ref: snap.composer.ref,
      value: "Model chosen custom prompt",
    }),
  );
  expect(fillRes.ok).toBe(true);
  const clickRes = await page.evaluate(
    flowDom.buildDomActExpression({
      action: "click",
      ref: snap.composer.submitRef,
    }),
  );
  expect(clickRes.ok).toBe(true);
  expect(await page.evaluate(() => window.__sentValue)).toBe(
    "Model chosen custom prompt",
  );
});

test("flow-image shows a floating Google 4-color ribbon banner during active generation and removes it when done", async ({
  page,
}) => {
  await page.route("https://flow-live.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<!doctype html><html><body><main>chat</main></body></html>",
    }),
  );
  await page.goto("https://flow-live.test/");
  const flowSource = fs.readFileSync(
    path.join(__dirname, "../../common/flow-image.js"),
    "utf8",
  );
  await page.evaluate(flowSource);

  await page.evaluate(() => {
    globalThis.__AGFlowImage.setJobProgress({ active: true });
  });
  const live = page.locator("[data-agpa-flow-live]");
  await expect(live).toBeVisible();
  await expect(live).toHaveAttribute("data-visible", "true");
  await expect(live.locator(".agpa-flow-live-ring")).toBeVisible();
  await expect(live).toContainText("Generating image via Google Flow");
  await expect(live.locator("button")).toHaveCount(1);

  await page.evaluate(() => {
    globalThis.__AGFlowImage.setJobProgress({ active: false });
  });
  await expect(live).toHaveCount(0);
});

test("flow-dom aligns imgCount with pageSnapshot.images and detects assistant feedback, progress %, and stop button", async ({
  page,
}) => {
  await page.route("https://flow.google.com/project/test-turn-state", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><html><body>
        <img id="logo" width="32" height="32" />
        <img id="avatar" width="40" height="40" />
        <div role="textbox" contenteditable="true" aria-label="您希望创作什么？" style="width:280px;height:60px"></div>
        <div id="reply-actions">
          <button type="button" aria-label="Good response">thumb_up</button>
          <button type="button" aria-label="Bad response">thumb_down</button>
        </div>
        <div id="progress-card" style="display:none"><span>80%</span></div>
        <button id="stop-btn" type="button" style="display:none">stop</button>
        <script>
          const mk = (s) => {
            const c = document.createElement('canvas');
            c.width = s; c.height = s;
            c.getContext('2d').fillRect(0, 0, s, s);
            return c.toDataURL('image/png');
          };
          document.getElementById('logo').src = mk(32);
          document.getElementById('avatar').src = mk(40);
        </script>
      </body></html>`,
    }),
  );
  await page.goto("https://flow.google.com/project/test-turn-state");
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll("img")];
    return (
      imgs.length === 2 && imgs.every((i) => i.complete && i.naturalWidth > 0)
    );
  });

  const snap = await page.evaluate(
    flowDom.buildInteractiveSnapshotExpression(),
  );
  const poll1 = await page.evaluate(
    flowDom.buildExtractImagesExpression([], 1),
  );
  expect(snap.images).toHaveLength(0);
  expect(poll1.found).toBe(false);
  expect(poll1.imgCount).toBe(0);
  expect(poll1.hasBusy).toBe(false);
  expect(poll1.hasProgress).toBe(false);
  expect(poll1.feedbackCount).toBe(2);

  // When 80% progress card and stop button appear, hasProgress and hasBusy both become true
  await page.evaluate(() => {
    document.getElementById("progress-card").style.display = "block";
    document.getElementById("stop-btn").style.display = "inline-block";
  });
  const poll2 = await page.evaluate(
    flowDom.buildExtractImagesExpression([], 1),
  );
  expect(poll2.hasProgress).toBe(true);
  expect(poll2.hasBusy).toBe(true);
});
