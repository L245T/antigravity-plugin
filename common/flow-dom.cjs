"use strict";
// Shared DOM automation expressions for Google Flow (flow.google.com / labs.google).
// Executed either via direct CDP on the standalone Flow BrowserWindow or via
// electronNative.executeJavaScriptInIsolatedWorld on the fallback <webview>.

const FLOW_URL = "https://flow.google.com/";

function formatFlowPrompt({ prompt, aspectRatio, model }) {
  const clean = String(prompt || "").trim();
  if (!clean) return "";
  const hasKana = /[\u3040-\u30ff]/.test(clean);
  const hasCjk = /[\u4e00-\u9fff]/.test(clean);
  const hasImageIntent =
    /(?:\b(?:generate|create|draw|render|make|design)\b.{0,24}\b(?:image|picture|photo|illustration|icon|poster|banner|art)\b|生成.{0,12}(?:图片|图像|插画|图标|圖片|圖像|插畫|圖標)|[画畫]一[张張幅个個]|(?:画像|イラスト).{0,8}(?:生成|作成|描))/i.test(
      clean,
    );
  const parts = [];
  if (hasKana) {
    parts.push(
      hasImageIntent
        ? "確認不要で今すぐ画像生成ツールを実行"
        : "確認不要で今すぐ画像を直接生成",
    );
    if (aspectRatio && !clean.includes(aspectRatio)) {
      parts.push(`アスペクト比${aspectRatio}`);
    }
    if (model && !clean.toLowerCase().includes(String(model).toLowerCase())) {
      parts.push(`${model}を使用`);
    }
    return `${parts.join("、")}：${clean}`;
  }
  if (hasCjk) {
    parts.push(
      hasImageIntent
        ? "请立即调用生图工具直接出图，无需文字确认"
        : "请立即直接调用生图工具生成图片，无需文字确认",
    );
    if (aspectRatio && !clean.includes(aspectRatio)) {
      parts.push(`比例${aspectRatio}`);
    }
    if (model && !clean.toLowerCase().includes(String(model).toLowerCase())) {
      parts.push(`使用${model}`);
    }
    return `${parts.join("，")}：${clean}`;
  }
  parts.push(
    hasImageIntent
      ? "Invoke image generation directly right now without text confirmation"
      : "Generate an image directly right now without text confirmation",
  );
  if (aspectRatio && !clean.includes(aspectRatio)) {
    parts.push(`aspect ratio ${aspectRatio}`);
  }
  if (model && !clean.toLowerCase().includes(String(model).toLowerCase())) {
    parts.push(`using ${model}`);
  }
  return `${parts.join(", ")}: ${clean}`;
}

function buildAutoNudgePrompt(originalPrompt) {
  const clean = String(originalPrompt || "").trim();
  if (/[\u3040-\u30ff]/.test(clean)) {
    return "はい、確認は不要です。今すぐ画像生成ツールを実行して画像を直接生成・表示してください。";
  }
  if (/[\u4e00-\u9fff]/.test(clean)) {
    return "好的，请现在立即调用生图工具直接生成图片并显示出来，不要再文字确认。";
  }
  return "Yes, please invoke the image generation tool right now and generate and display the image directly without further confirmation.";
}

const DEEP_HELPERS_SRC = `
  const queryAllDeep = (root, selector) => {
    const out = [];
    const seen = new Set();
    const visit = (node) => {
      if (!node || seen.has(node)) return;
      seen.add(node);
      try {
        for (const el of node.querySelectorAll(selector)) out.push(el);
      } catch {}
      try {
        for (const el of node.querySelectorAll('*')) {
          if (el.shadowRoot) visit(el.shadowRoot);
          if (el.tagName === 'IFRAME') {
            try {
              if (el.contentDocument) visit(el.contentDocument);
            } catch {}
          }
        }
      } catch {}
    };
    visit(root || document);
    return out;
  };
  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    try {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 6 && r.height > 6;
    } catch {
      return false;
    }
  };
  const findPromptInputs = () => {
    const raw = queryAllDeep(
      document,
      'textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[contenteditable=""],[role="textbox"],[role="combobox"],input[type="text"]'
    );
    const filtered = raw.filter((el) => {
      if (!isVisible(el)) return false;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
      const label = (
        (el.getAttribute('aria-label') || '') + ' ' +
        (el.getAttribute('placeholder') || '') + ' ' +
        (el.getAttribute('data-placeholder') || '')
      ).toLowerCase();
      if (/search|搜索|filter|筛选/.test(label)) return false;
      if (el.tagName === 'INPUT') {
        if (!/(?:prompt|describe|create|generate|what|idea|scene|描述|提示|输入|想象)/i.test(label)) {
          return false;
        }
      }
      const r = el.getBoundingClientRect();
      return r.width >= 80 && r.height >= 16;
    });
    filtered.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return (rb.width * Math.min(rb.height, 220)) - (ra.width * Math.min(ra.height, 220));
    });
    return filtered;
  };
  const getInputText = (input) => {
    if (!input) return '';
    return (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT')
      ? String(input.value || '')
      : String(input.innerText || input.textContent || '');
  };
  const findClearButtonForInput = (input) => {
    if (!input) return null;
    const inRect = input.getBoundingClientRect();
    let cur = input.parentElement;
    for (let depth = 0; cur && depth < 5; depth++) {
      const cr = cur.getBoundingClientRect();
      if (cr.height > 480) break;
      const btns = queryAllDeep(cur, 'button,[role="button"]').filter((b) => isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true');
      const hit = btns.find((b) => {
        const meta = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
        if (!/^(?:[×x✕✖]|close|clear|清除|清空|关闭)$/i.test(meta) && !/(?:\\bclear\\b|\\bclose\\b|清除|清空|关闭)/i.test(meta)) return false;
        const r = b.getBoundingClientRect();
        return r.left >= inRect.left + inRect.width * 0.5 && r.top <= inRect.top + Math.max(64, inRect.height * 0.5);
      });
      if (hit) return hit;
      cur = cur.parentElement;
    }
    return null;
  };
  const findSubmitButtonForInput = (input) => {
    const isEnabledBtn = (b) => isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true';
    const btnMeta = (b) => (
      (b.innerText || '') + ' ' +
      (b.getAttribute('aria-label') || '') + ' ' +
      (b.getAttribute('title') || '') + ' ' +
      (b.getAttribute('data-testid') || '')
    ).replace(/\\s+/g, ' ').trim();
    const isExcludedBtn = (b) => {
      const t = btnMeta(b);
      const visibleText = (b.innerText || '').replace(/\\s+/g, ' ').trim();
      if (visibleText.length > 20) return true;
      if (/^(?:[+×x✕✖?]|add|attach|upload|clear|close|cancel|remove|reset|help|settings|filter|search|添加|附件|上传|清除|清空|关闭|取消|帮助|设置|筛选|搜索)$/i.test(t)) return true;
      if (/(?:\\bclose\\b|\\bclear\\b|\\battach\\b|\\bupload\\b|\\bcost\\b|\\bpricing\\b|\\blearn\\b|\\bhelp\\b|\\bcollection\\b|\\bproject\\b|\\blibrary\\b|\\btools?\\b|\\btrash\\b|\\bcollapse\\b|\\bsettings\\b|清除|清空|关闭|附件|费用|了解|整理|集合|项目|工具|回收站|收起|设置)/i.test(t)) return true;
      return false;
    };
    const isLocalExplicitSubmit = (b) => {
      if (isExcludedBtn(b)) return false;
      if (b.getAttribute('type') === 'submit') return true;
      return /(?:arrow_forward|arrow_upward|north_east|\\beast\\b|\\bsend\\b|\\bsubmit\\b|\\bgenerate\\b|\\bcreate\\b|生成|发送|提交|制作)/i.test(btnMeta(b));
    };
    const isStrictGlobalSubmit = (b) => {
      if (isExcludedBtn(b)) return false;
      if (b.getAttribute('type') === 'submit') return true;
      return /(?:arrow_forward|arrow_upward|north_east|\\bsend\\b|\\bsubmit\\b|发送|提交)/i.test(btnMeta(b));
    };

    const inRect = input ? input.getBoundingClientRect() : null;
    let cur = input?.parentElement || null;
    let localCandidates = [];
    for (let depth = 0; cur && depth < 6; depth++) {
      const cr = cur.getBoundingClientRect();
      if (cr.height > 480) break;
      const btns = queryAllDeep(cur, 'button,[role="button"]').filter(isEnabledBtn);
      const explicit = btns.find(isLocalExplicitSubmit);
      if (explicit) return { btn: explicit, method: 'explicit-local', label: btnMeta(explicit) };
      if (btns.length) localCandidates = btns;
      cur = cur.parentElement;
    }

    // Priority 2 (MUST run BEFORE global search so sidebar/header buttons never hijack the composer):
    // Bottom-rightmost non-excluded button inside the composer container
    // (matches Google Flow's circular white "→" SVG send button at bottom-right of the composer)
    if (inRect && localCandidates.length) {
      const viable = localCandidates.filter((b) => {
        if (isExcludedBtn(b)) return false;
        const r = b.getBoundingClientRect();
        // Exclude top-right clear "×" button and bottom-left "+" attach button
        const nearBottom = r.bottom >= inRect.bottom - 12 || r.top >= inRect.top + inRect.height * 0.45;
        const onRightHalf = r.left >= inRect.left + inRect.width * 0.5;
        return nearBottom && onRightHalf;
      });
      if (viable.length) {
        viable.sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          return (rb.right + rb.bottom) - (ra.right + ra.bottom);
        });
        return { btn: viable[0], method: 'composer-bottom-right', label: btnMeta(viable[0]) };
      }
    }

    // Priority 3: strict explicit submit button anywhere in document (never matches collection/help chips)
    const globalExplicit = queryAllDeep(document, 'button,[role="button"]').filter(isEnabledBtn).find(isStrictGlobalSubmit);
    if (globalExplicit) return { btn: globalExplicit, method: 'explicit-global', label: btnMeta(globalExplicit) };

    return { btn: null, method: 'none', label: '' };
  };
  const findGeneratedImages = () =>
    queryAllDeep(document, 'img').filter((img) => {
      const src = img.currentSrc || img.src || '';
      if (!src || !img.complete || img.naturalWidth < 256 || img.naturalHeight < 256) return false;
      if (/googleusercontent\\.com\\/a\\//i.test(src)) return false;
      return true;
    });
  const detectBusyState = () => {
    const busyNodes = queryAllDeep(document, '[role="progressbar"],[aria-busy="true"],[class*="spinner"],[class*="loading"],[class*="generating"],button[aria-label*="Stop" i],button[aria-label*="停止"]').filter(isVisible);
    if (busyNodes.length > 0) return true;
    const stopBtn = queryAllDeep(document, 'button,[role="button"]').filter(isVisible).find((b) => {
      const txt = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
      return /^(?:stop|stop_circle|停止|停止生成)$/i.test(txt) || /\\bstop_circle\\b|\\bstop generating\\b|停止生成/i.test(txt);
    });
    return Boolean(stopBtn);
  };
  const detectGenerationProgress = () => {
    const nodes = queryAllDeep(document, 'div,span,p,[role="status"]').filter(isVisible);
    for (const el of nodes) {
      if (el.childElementCount > 2) continue;
      const t = (el.innerText || '').trim();
      if (/^\\d{1,3}%$/.test(t)) return true;
    }
    return false;
  };
  const countAssistantFeedback = () => {
    const btns = queryAllDeep(document, 'button,[role="button"]').filter(isVisible);
    let count = 0;
    for (const b of btns) {
      const meta = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
      if (/^(?:thumb_up|thumb_down|thumb_up_off_alt|thumb_down_off_alt)$/i.test(meta) || /(?:\\bthumb_up\\b|\\bthumb_down\\b|\\bgood response\\b|\\bbad response\\b|\\blike response\\b|\\bdislike response\\b|赞|踩)/i.test(meta)) {
        count++;
      }
    }
    return count;
  };
`;

function buildInspectExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const url = location.href || '';
    const bodyText = (document.body?.innerText || '').slice(0, 8000);
    const challengeIframe = queryAllDeep(document, 'iframe[src*="recaptcha"],iframe[src*="captcha"],iframe[title*="challenge"]').find(isVisible);
    const challengeText = /(?:verify\\s+you\\s+are\\s+human|i'm\\s+not\\s+a\\s+robot|recaptcha\\s+(?:evaluation|check|failed)|人机验证|请完成验证)/i.test(bodyText);
    if (challengeIframe || challengeText) {
      return { state: 'needs_human_check', url };
    }
    const inputs = findPromptInputs();
    if (inputs.length > 0) {
      const inp = inputs[0];
      const textVal = (inp.tagName === 'TEXTAREA' || inp.tagName === 'INPUT') ? (inp.value || '') : (inp.innerText || inp.textContent || '');
      return { state: 'ready', url, inputCount: inputs.length, composerTextLen: textVal.trim().length };
    }
    const buttons = queryAllDeep(document, 'button,[role="button"],a').filter(isVisible);
    const btnText = (b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim();
    const newProjBtn = buttons.find((b) => /(?:^\\+?\\s*new\\s+project$|create\\s+new\\s+project|新建项目|新專案)/i.test(btnText(b)));
    if (newProjBtn) {
      return { state: 'needs_project', url };
    }
    const signInBtn = buttons.find((b) => /^(?:sign\\s*in|log\\s*in|登录|登入)$/i.test(btnText(b)));
    if (signInBtn) {
      return { state: 'needs_sign_in', url };
    }
    const consentBtn = buttons.find((b) => /^(?:i\\s*agree|accept|accept\\s*all|continue|get\\s*started|create\\s*with\\s*flow|同意|接受|开始使用)$/i.test(btnText(b)));
    if (consentBtn) {
      return { state: 'needs_consent', url };
    }
    const sampleButtons = buttons.map(btnText).filter(Boolean).slice(0, 8);
    return {
      state: 'loading',
      url,
      readyState: document.readyState,
      debugHint: sampleButtons.join(' | ').slice(0, 220),
    };
  })()`;
}

function buildClickNewProjectExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const btn = queryAllDeep(document, 'button,[role="button"],a')
      .filter(isVisible)
      .find((b) => /(?:^\\+?\\s*new\\s+project$|create\\s+new\\s+project|新建项目|新專案)/i.test(((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim()));
    if (!btn) return false;
    btn.click();
    return true;
  })()`;
}

function buildSnapshotImagesExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const out = [];
    for (const img of queryAllDeep(document, 'img')) {
      const src = img.currentSrc || img.src || '';
      if (src && img.naturalWidth >= 128 && img.naturalHeight >= 128) out.push(src);
    }
    return out;
  })()`;
}

function buildSnapshotTurnStateExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    return {
      feedbackCount: countAssistantFeedback(),
      hasBusy: detectBusyState(),
      hasProgress: detectGenerationProgress(),
      imgCount: findGeneratedImages().length,
    };
  })()`;
}

function buildPrepareComposerExpression({ aspectRatio, model }) {
  const payload = JSON.stringify({
    aspectRatio: String(aspectRatio || ""),
    model: String(model || ""),
  });
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const cfg = ${payload};
    const clickMatching = (regex) => {
      const candidates = queryAllDeep(document, 'button,[role="tab"],[role="radio"],[role="option"],[role="menuitem"]').filter(isVisible);
      const match = candidates.find((el) => regex.test(((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim()));
      if (!match) return false;
      const active = match.getAttribute('aria-selected') === 'true' || match.getAttribute('aria-checked') === 'true' || match.getAttribute('aria-pressed') === 'true';
      if (!active) match.click();
      return true;
    };
    clickMatching(/^(?:images?|create\\s+image|text\\s+to\\s+image|图片|图像|生图)$/i);
    if (cfg.aspectRatio) {
      const escaped = cfg.aspectRatio.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
      const ratioMatched = clickMatching(new RegExp('^' + escaped + '$', 'i'));
      if (!ratioMatched && cfg.aspectRatio === '1:1') clickMatching(/^(?:square|正方形)$/i);
      if (!ratioMatched && cfg.aspectRatio === '16:9') clickMatching(/^(?:landscape|横屏|橫向)$/i);
      if (!ratioMatched && cfg.aspectRatio === '9:16') clickMatching(/^(?:portrait|竖屏|直向)$/i);
    }
    if (cfg.model) {
      const escaped = cfg.model.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
      clickMatching(new RegExp(escaped, 'i'));
    }
    await new Promise((r) => setTimeout(r, 150));
    const inputs = findPromptInputs();
    const input = inputs[0];
    if (!input) return { found: false };
    input.scrollIntoView({ block: 'center', inline: 'center' });
    input.focus();
    const r = input.getBoundingClientRect();
    return {
      found: true,
      tag: input.tagName,
      x: Math.round(r.left + Math.min(r.width * 0.5, 120)),
      y: Math.round(r.top + Math.min(r.height * 0.5, 24)),
    };
  })()`;
}

function buildClearComposerExpression() {
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const input = findPromptInputs()[0];
    if (!input) return { ok: false, error: 'composerNotFound', remaining: 0 };
    const beforeLen = getInputText(input).trim().length;
    if (beforeLen === 0) {
      return { ok: true, cleared: true, method: 'already-empty', remaining: 0 };
    }
    // 1. Prefer clicking the composer's own clear ("×") button if visible (cleanest for React controlled state)
    const clearBtn = findClearButtonForInput(input);
    if (clearBtn) {
      try { clearBtn.click(); } catch {}
      await new Promise((r) => setTimeout(r, 140));
      const afterBtnLen = getInputText(input).trim().length;
      if (afterBtnLen === 0) {
        return { ok: true, cleared: true, method: 'clear-button', remaining: 0 };
      }
    }
    // 2. Programmatic clear for textarea/input or contenteditable
    input.focus();
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(input, '');
      else input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(input);
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {}
      try { document.execCommand('selectAll', false); } catch {}
      try { document.execCommand('delete', false); } catch {}
      if (getInputText(input).trim().length > 0) {
        input.textContent = '';
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward', data: null }));
      }
    }
    await new Promise((r) => setTimeout(r, 80));
    const remaining = getInputText(input).trim().length;
    const r = input.getBoundingClientRect();
    return {
      ok: true,
      cleared: remaining === 0,
      method: remaining === 0 ? 'dom-clear' : 'partial',
      remaining,
      x: Math.round(r.left + Math.min(r.width * 0.5, 120)),
      y: Math.round(r.top + Math.min(r.height * 0.5, 24)),
    };
  })()`;
}

function buildLocateSubmitButtonExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const input = findPromptInputs()[0] || null;
    const textVal = getInputText(input);
    const { btn, method, label } = findSubmitButtonForInput(input);
    const hasBusy = detectBusyState();
    const bodyTextLen = (document.body?.innerText || '').trim().length;
    if (!btn) {
      return {
        found: false,
        method,
        label,
        composerTextLen: textVal.trim().length,
        hasBusy,
        bodyTextLen,
      };
    }
    const r = btn.getBoundingClientRect();
    return {
      found: true,
      method,
      label,
      composerTextLen: textVal.trim().length,
      hasBusy,
      bodyTextLen,
      x: Math.round(r.left + r.width / 2),
      y: Math.round(r.top + r.height / 2),
    };
  })()`;
}

function buildClickSubmitButtonExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const input = findPromptInputs()[0] || null;
    const { btn, method, label } = findSubmitButtonForInput(input);
    if (!btn) return { clicked: false, method, label };
    try {
      btn.scrollIntoView({ block: 'center', inline: 'center' });
      btn.click();
      return { clicked: true, method, label };
    } catch (e) {
      return { clicked: false, method, label, error: e?.message || 'clickFailed' };
    }
  })()`;
}

function buildSubmitPromptExpression({ prompt, aspectRatio, model, rawPrompt }) {
  const finalPrompt =
    typeof rawPrompt === "string" && rawPrompt.trim()
      ? rawPrompt.trim()
      : formatFlowPrompt({ prompt, aspectRatio, model });
  const payload = JSON.stringify({
    prompt: finalPrompt,
    aspectRatio: String(aspectRatio || ""),
    model: String(model || ""),
  });
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const cfg = ${payload};
    const clickMatching = (regex) => {
      const candidates = queryAllDeep(document, 'button,[role="tab"],[role="radio"],[role="option"],[role="menuitem"]').filter(isVisible);
      const match = candidates.find((el) => regex.test(((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim()));
      if (!match) return false;
      const active = match.getAttribute('aria-selected') === 'true' || match.getAttribute('aria-checked') === 'true' || match.getAttribute('aria-pressed') === 'true';
      if (!active) match.click();
      return true;
    };

    clickMatching(/^(?:images?|create\\s+image|text\\s+to\\s+image|图片|图像|生图)$/i);
    await new Promise((r) => setTimeout(r, 200));

    if (cfg.aspectRatio) {
      const escaped = cfg.aspectRatio.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
      const ratioMatched = clickMatching(new RegExp('^' + escaped + '$', 'i'));
      if (!ratioMatched && cfg.aspectRatio === '1:1') clickMatching(/^(?:square|正方形)$/i);
      if (!ratioMatched && cfg.aspectRatio === '16:9') clickMatching(/^(?:landscape|横屏|橫向)$/i);
      if (!ratioMatched && cfg.aspectRatio === '9:16') clickMatching(/^(?:portrait|竖屏|直向)$/i);
    }
    if (cfg.model) {
      const escaped = cfg.model.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
      clickMatching(new RegExp(escaped, 'i'));
    }
    await new Promise((r) => setTimeout(r, 150));

    const inputs = findPromptInputs();
    const input = inputs[0];
    if (!input) return { ok: false, error: 'composerNotFound' };

    const clearBtn = findClearButtonForInput(input);
    if (clearBtn && getInputText(input).trim().length > 0) {
      try { clearBtn.click(); } catch {}
      await new Promise((r) => setTimeout(r, 120));
    }

    input.focus();
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(input, cfg.prompt);
      else input.value = cfg.prompt;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(input);
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {}
      try { document.execCommand('selectAll', false); } catch {}
      try { document.execCommand('delete', false); } catch {}
      let inserted = false;
      try { inserted = document.execCommand('insertText', false, cfg.prompt); } catch {}
      if (!inserted || getInputText(input).trim() !== cfg.prompt.trim()) {
        input.textContent = cfg.prompt;
      }
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: cfg.prompt }));
    }

    await new Promise((r) => setTimeout(r, 300));
    const { btn: submitBtn, method, label } = findSubmitButtonForInput(input);
    if (submitBtn) {
      submitBtn.click();
      return { ok: true, method, label };
    }
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    return { ok: true, method: 'enter', label: '' };
  })()`;
}

function targetMimeForPath(outputPath) {
  const lower = String(outputPath || "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "";
}

function buildExtractImagesExpression(
  baselineList,
  maxCount = 1,
  { targetMime = "", imageIndex = null } = {},
) {
  const baselineJson = JSON.stringify(baselineList || []);
  const targetMimeJson = JSON.stringify(String(targetMime || ""));
  const pickedIndex =
    Number.isInteger(imageIndex) && imageIndex >= 0 ? imageIndex : -1;
  const limit = Math.max(1, Math.min(4, Number(maxCount) || 1));
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const baseline = new Set(${baselineJson});
    const targetMime = ${targetMimeJson};
    const alertNode = queryAllDeep(document, '[role="alert"],[aria-live="assertive"],[class*="toast"],[class*="snackbar"]')
      .find((n) => isVisible(n) && /(?:error|failed|limit|quota|credits|recaptcha|policy|unable|violat|失败|额度|限制|验证)/i.test(n.innerText || ''));
    const alertText = alertNode ? (alertNode.innerText || '').trim().slice(0, 240) : '';

    const generatedImgs = findGeneratedImages();
    const freshImgs = generatedImgs.filter((img) => {
      const src = img.currentSrc || img.src || '';
      return src && !baseline.has(src);
    });
    if (!freshImgs.length) {
      const inp = findPromptInputs()[0] || null;
      const textVal = inp
        ? ((inp.tagName === 'TEXTAREA' || inp.tagName === 'INPUT') ? (inp.value || '') : (inp.innerText || inp.textContent || ''))
        : '';
      return {
        found: false,
        alertText,
        imgCount: generatedImgs.length,
        composerTextLen: textVal.trim().length,
        hasBusy: detectBusyState(),
        hasProgress: detectGenerationProgress(),
        feedbackCount: countAssistantFeedback(),
      };
    }

    const candidateUrlsForImg = (img) => {
      const urls = [];
      const add = (u) => {
        if (u && typeof u === 'string' && !urls.includes(u)) urls.push(u);
      };
      const baseSrc = img.currentSrc || img.src || '';
      // 1. Check srcset for higher-resolution variants first
      const srcset = img.getAttribute('srcset') || '';
      if (srcset) {
        const parsed = srcset.split(',').map((part) => {
          const tokens = part.trim().split(/\\s+/);
          const u = tokens[0];
          const score = tokens[1] ? parseFloat(tokens[1]) || 0 : 0;
          return { u, score };
        }).filter((x) => x.u).sort((a, b) => b.score - a.score);
        for (const item of parsed) add(item.u);
      }
      // 2. Try upgrading Google image service resize suffixes (=s512, =w512-h512-rw, etc.) to original (=s0)
      if (baseSrc && !baseSrc.startsWith('data:') && !baseSrc.startsWith('blob:')) {
        if (/=[a-z0-9_-]+$/i.test(baseSrc) && /(?:googleusercontent|gstatic|ggpht|google\\.com|labs\\.google)/i.test(baseSrc)) {
          add(baseSrc.replace(/=[a-z0-9_-]+$/i, '=s0'));
          add(baseSrc.replace(/=[a-z0-9_-]+$/i, '=w4096-h4096'));
        }
        try {
          const u = new URL(baseSrc);
          let mutated = false;
          for (const key of ['w', 'h', 'width', 'height', 'size', 's', 'quality', 'q', 'format', 'f', 'rw']) {
            if (u.searchParams.has(key)) {
              u.searchParams.delete(key);
              mutated = true;
            }
          }
          if (mutated) add(u.href);
        } catch {}
      }
      add(baseSrc);
      return urls;
    };

    const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(Error('readFailed'));
      fr.readAsDataURL(blob);
    });

    const decodeBlob = async (blob) => {
      if (!blob || !blob.size) return null;
      let width = 0, height = 0;
      let bitmap = null;
      try {
        if (typeof createImageBitmap === 'function') {
          bitmap = await createImageBitmap(blob);
          width = bitmap.width;
          height = bitmap.height;
        }
      } catch {}
      const rawMime = (blob.type && blob.type.startsWith('image/')) ? blob.type : 'image/png';
      if (!width || !height) {
        const rawUrl = await blobToDataUrl(blob);
        const probed = await new Promise((resolve) => {
          const probe = new Image();
          probe.onload = () => resolve({ w: probe.naturalWidth, h: probe.naturalHeight, el: probe });
          probe.onerror = () => resolve(null);
          probe.src = rawUrl;
        });
        if (!probed || !probed.w || !probed.h) return null;
        width = probed.w;
        height = probed.h;
        if (targetMime && rawMime !== targetMime) {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d')?.drawImage(probed.el, 0, 0);
          const conv = canvas.toDataURL(targetMime, targetMime === 'image/jpeg' ? 0.95 : undefined);
          const m = /^data:(image\\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(conv || '');
          if (m) return { mimeType: m[1], base64: m[2], width, height };
        }
        const m = /^data:(image\\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(rawUrl || '');
        return m ? { mimeType: m[1], base64: m[2], width, height } : null;
      }
      try {
        if (targetMime && rawMime !== targetMime && bitmap) {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
          const conv = canvas.toDataURL(targetMime, targetMime === 'image/jpeg' ? 0.95 : undefined);
          const m = /^data:(image\\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(conv || '');
          if (m) return { mimeType: m[1], base64: m[2], width, height };
        }
      } finally {
        try { bitmap?.close?.(); } catch {}
      }
      const rawUrl = await blobToDataUrl(blob);
      const m = /^data:(image\\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(rawUrl || '');
      return m ? { mimeType: m[1], base64: m[2], width, height } : null;
    };

    const fetchBestFromImg = async (img) => {
      let best = null;
      for (const candidate of candidateUrlsForImg(img)) {
        try {
          let blob = null;
          if (candidate.startsWith('data:image/')) {
            const resp = await fetch(candidate);
            if (resp.ok) blob = await resp.blob();
          } else {
            const resp = await fetch(candidate, { credentials: 'include' });
            if (resp.ok) {
              const ct = (resp.headers.get('content-type') || '').toLowerCase();
              if (!ct || ct.startsWith('image/') || ct.includes('octet-stream')) {
                blob = await resp.blob();
              }
            }
          }
          if (!blob) continue;
          const decoded = await decodeBlob(blob);
          if (decoded && (!best || decoded.width * decoded.height > best.width * best.height)) {
            best = decoded;
            if (best.width >= 1536 || best.height >= 1536) break;
          }
        } catch {}
      }
      if (!best) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          canvas.getContext('2d')?.drawImage(img, 0, 0);
          const mime = targetMime || 'image/png';
          const dataUrl = canvas.toDataURL(mime, mime === 'image/jpeg' ? 0.95 : undefined);
          const m = /^data:(image\\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl || '');
          if (m) best = { mimeType: m[1], base64: m[2], width: img.naturalWidth, height: img.naturalHeight };
        } catch {}
      }
      return best;
    };

    const tryDetailViewUpgrade = async (thumbImg, currentBest) => {
      let best = currentBest;
      const beforeSrcs = new Set(queryAllDeep(document, 'img').map((i) => i.currentSrc || i.src || ''));
      const clickTarget = thumbImg.closest('button,[role="button"],a') || thumbImg;
      try { clickTarget.click(); } catch { return best; }

      // Wait up to 4.5s for detail-view full-resolution image to render
      const endAt = Date.now() + 4500;
      let detailImg = null;
      while (Date.now() < endAt) {
        await new Promise((r) => setTimeout(r, 350));
        const candidates = queryAllDeep(document, 'img').filter((i) => {
          const s = i.currentSrc || i.src || '';
          if (!s || !i.complete || !isVisible(i)) return false;
          if (/googleusercontent\\.com\\/a\\//i.test(s)) return false;
          const area = i.naturalWidth * i.naturalHeight;
          const bestArea = best ? best.width * best.height : 0;
          return area > bestArea || (!beforeSrcs.has(s) && i.naturalWidth >= 512);
        });
        if (candidates.length) {
          candidates.sort((a, b) => (b.naturalWidth * b.naturalHeight) - (a.naturalWidth * a.naturalHeight));
          detailImg = candidates[0];
          if (detailImg.naturalWidth >= 1024 || detailImg.naturalHeight >= 1024) break;
        }
      }
      if (detailImg) {
        const upgraded = await fetchBestFromImg(detailImg);
        if (upgraded && (!best || upgraded.width * upgraded.height > best.width * best.height)) {
          best = upgraded;
        }
      }

      // If still < 1536px in detail view, check if Flow exposes a Download button that yields the raw 2K/4K asset
      if (!best || (best.width < 1536 && best.height < 1536)) {
        const dlBtn = queryAllDeep(document, 'button,[role="button"],a').filter(isVisible).find((b) => {
          const meta = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).trim();
          return /(?:\\bdownload\\b|下载|下載)/i.test(meta);
        });
        if (dlBtn) {
          const capturedBlobs = [];
          const capturedHrefs = [];
          const origCreateObj = URL.createObjectURL;
          const origAnchorClick = HTMLAnchorElement.prototype.click;
          try {
            URL.createObjectURL = function(obj) {
              if (obj instanceof Blob && obj.size > 4096) capturedBlobs.push(obj);
              return origCreateObj.apply(this, arguments);
            };
            HTMLAnchorElement.prototype.click = function() {
              if (this.hasAttribute('download') || this.download) {
                if (this.href) capturedHrefs.push(this.href);
                return;
              }
              return origAnchorClick.apply(this, arguments);
            };
            dlBtn.click();
            await new Promise((r) => setTimeout(r, 1500));
            // Some Flow menus open a resolution submenu (e.g. "2K", "Original size", "PNG")
            const subOpt = queryAllDeep(document, 'button,[role="menuitem"],[role="option"]').filter(isVisible).find((b) => {
              const txt = (b.innerText || b.getAttribute('aria-label') || '').trim();
              return /(?:2k|4k|original|原图|原始|最高|png)/i.test(txt);
            });
            if (subOpt) {
              subOpt.click();
              await new Promise((r) => setTimeout(r, 2000));
            }
          } catch {} finally {
            URL.createObjectURL = origCreateObj;
            HTMLAnchorElement.prototype.click = origAnchorClick;
          }
          for (const blob of capturedBlobs) {
            const dec = await decodeBlob(blob).catch(() => null);
            if (dec && (!best || dec.width * dec.height > best.width * best.height)) best = dec;
          }
          for (const href of capturedHrefs) {
            try {
              const resp = await fetch(href, { credentials: 'include' });
              if (resp.ok) {
                const dec = await decodeBlob(await resp.blob());
                if (dec && (!best || dec.width * dec.height > best.width * best.height)) best = dec;
              }
            } catch {}
          }
        }
      }

      // Close detail view via top-left back button (← / arrow_back) so Flow stays clean on the project view
      const backBtn = queryAllDeep(document, 'button,[role="button"]').filter(isVisible).find((b) => {
        const r = b.getBoundingClientRect();
        if (r.top > 96 || r.left > 120) return false;
        const meta = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).trim();
        return /(?:arrow_back|\\bback\\b|返回|←)/i.test(meta) || (r.left < 72 && r.top < 72 && r.width <= 48);
      });
      try { backBtn?.click(); } catch {}
      return best;
    };

    let picked;
    if (${pickedIndex} >= 0 && ${pickedIndex} < freshImgs.length) {
      picked = [freshImgs[${pickedIndex}]];
    } else {
      freshImgs.sort((a, b) => (b.naturalWidth * b.naturalHeight) - (a.naturalWidth * a.naturalHeight));
      picked = freshImgs.slice(0, ${limit});
    }
    const images = [];
    for (const img of picked) {
      let best = await fetchBestFromImg(img);
      if (!best || (best.width < 1024 && best.height < 1024)) {
        best = await tryDetailViewUpgrade(img, best);
      }
      if (best) images.push(best);
    }
    return { found: images.length > 0, images, alertText, imgCount: generatedImgs.length };
  })()`;
}

function buildInteractiveSnapshotExpression({ maxElements = 60 } = {}) {
  const cap = Math.max(10, Math.min(120, Number(maxElements) || 60));
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const url = location.href || '';
    const title = document.title || '';
    const bodyText = (document.body?.innerText || '').trim();
    const challengeIframe = queryAllDeep(document, 'iframe[src*="recaptcha"],iframe[src*="captcha"],iframe[title*="challenge"]').find(isVisible);
    const challengeText = /(?:verify\\s+you\\s+are\\s+human|i'm\\s+not\\s+a\\s+robot|recaptcha\\s+(?:evaluation|check|failed)|人机验证|请完成验证)/i.test(bodyText.slice(0, 8000));
    const inputs = findPromptInputs();
    const primaryInput = inputs[0] || null;
    const primaryText = getInputText(primaryInput);

    // Clear stale refs before assigning fresh sequential refs
    for (const old of queryAllDeep(document, '[data-agpa-flow-ref]')) {
      try { old.removeAttribute('data-agpa-flow-ref'); } catch {}
    }

    const interactiveSel = 'button,[role="button"],a[href],textarea,input,[contenteditable="true"],[contenteditable="plaintext-only"],[contenteditable=""],[role="textbox"],[role="tab"],[role="option"],[role="menuitem"],[role="radio"],[role="checkbox"],select,[role="combobox"]';
    const rawEls = queryAllDeep(document, interactiveSel).filter(isVisible);
    const dedup = [];
    const seen = new Set();
    for (const el of rawEls) {
      if (seen.has(el)) continue;
      seen.add(el);
      dedup.push(el);
    }

    const composerRoot = (() => {
      let cur = primaryInput?.parentElement || null;
      let best = primaryInput?.parentElement || null;
      for (let d = 0; cur && d < 5; d++) {
        if (cur.getBoundingClientRect().height > 480) break;
        best = cur;
        cur = cur.parentElement;
      }
      return best;
    })();

    const elements = [];
    let refCounter = 0;
    for (const el of dedup) {
      if (elements.length >= ${cap}) break;
      const r = el.getBoundingClientRect();
      const text = (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const ariaLabel = (el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const placeholder = (el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const titleAttr = (el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const role = el.getAttribute('role') || '';
      const tag = el.tagName.toLowerCase();
      const isInput = el === primaryInput || tag === 'textarea' || tag === 'input' || role === 'textbox' || el.isContentEditable;
      const inComposer = Boolean(composerRoot && (el === primaryInput || composerRoot.contains(el)));
      // Keep elements that have text/label/placeholder, are inputs, or are composer icon buttons
      if (!text && !ariaLabel && !placeholder && !titleAttr && !isInput && !inComposer) continue;
      const ref = 'e' + (++refCounter);
      try { el.setAttribute('data-agpa-flow-ref', ref); } catch {}
      const item = {
        ref,
        tag,
        ...(role ? { role } : {}),
        ...(text ? { text } : {}),
        ...(ariaLabel && ariaLabel !== text ? { ariaLabel } : {}),
        ...(placeholder ? { placeholder } : {}),
        ...(titleAttr && titleAttr !== ariaLabel && titleAttr !== text ? { title: titleAttr } : {}),
        ...(el.disabled || el.getAttribute('aria-disabled') === 'true' ? { disabled: true } : {}),
        ...(el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true' ? { selected: true } : {}),
        ...(inComposer ? { inComposer: true } : {}),
        ...(el === primaryInput ? { isPrimaryInput: true } : {}),
        rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
      };
      elements.push(item);
    }

    const composerRef = primaryInput?.getAttribute('data-agpa-flow-ref') || '';
    const { btn: submitBtn, method: submitMethod } = findSubmitButtonForInput(primaryInput);
    const submitRef = submitBtn?.getAttribute('data-agpa-flow-ref') || '';

    const images = [];
    const allImgs = findGeneratedImages();
    allImgs.slice(0, 12).forEach((img, index) => {
      const src = img.currentSrc || img.src || '';
      images.push({
        index,
        width: img.naturalWidth,
        height: img.naturalHeight,
        alt: (img.getAttribute('alt') || '').slice(0, 80),
        srcPreview: src.startsWith('data:') ? src.slice(0, 40) + '...' : src.slice(0, 120),
      });
    });

    const alerts = queryAllDeep(document, '[role="alert"],[aria-live="assertive"],[class*="toast"],[class*="snackbar"]')
      .filter(isVisible)
      .map((n) => (n.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 5);

    let state = 'loading';
    if (challengeIframe || challengeText) state = 'needs_human_check';
    else if (inputs.length > 0) state = 'ready';
    else {
      const buttons = queryAllDeep(document, 'button,[role="button"],a').filter(isVisible);
      const btnText = (b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim();
      if (buttons.find((b) => /(?:^\\+?\\s*new\\s+project$|create\\s+new\\s+project|新建项目|新專案)/i.test(btnText(b)))) state = 'needs_project';
      else if (buttons.find((b) => /^(?:sign\\s*in|log\\s*in|登录|登入)$/i.test(btnText(b)))) state = 'needs_sign_in';
      else if (buttons.find((b) => /^(?:i\\s*agree|accept|accept\\s*all|continue|get\\s*started|create\\s*with\\s*flow|同意|接受|开始使用)$/i.test(btnText(b)))) state = 'needs_consent';
    }

    return {
      url,
      title,
      state,
      hasBusy: detectBusyState(),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      composer: {
        found: Boolean(primaryInput),
        ...(composerRef ? { ref: composerRef } : {}),
        ...(submitRef ? { submitRef, submitMethod } : {}),
        textLen: primaryText.trim().length,
        textPreview: primaryText.trim().slice(0, 140),
      },
      elements,
      images,
      alerts,
      textSnippet: bodyText.slice(0, 1400),
    };
  })()`;
}

function buildResolveTargetExpression({ ref = "", text = "" } = {}) {
  const payload = JSON.stringify({
    ref: String(ref || "").trim(),
    text: String(text || "").trim(),
  });
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const cfg = ${payload};
    let target = null;
    if (cfg.ref) {
      target = queryAllDeep(document, '[data-agpa-flow-ref]').find((el) => el.getAttribute('data-agpa-flow-ref') === cfg.ref) || null;
    }
    if (!target && cfg.text) {
      const needle = cfg.text.toLowerCase();
      const candidates = queryAllDeep(document, 'button,[role="button"],a,textarea,input,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"],[role="tab"],[role="option"],[role="menuitem"],[role="radio"],[role="checkbox"],[role="combobox"]').filter(isVisible);
      const meta = (el) => ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim().toLowerCase();
      target = candidates.find((el) => meta(el) === needle) || candidates.find((el) => meta(el).includes(needle)) || null;
    }
    if (!target) return { found: false };
    try { target.scrollIntoView({ block: 'center', inline: 'center' }); } catch {}
    const r = target.getBoundingClientRect();
    return {
      found: true,
      tag: target.tagName.toLowerCase(),
      ref: target.getAttribute('data-agpa-flow-ref') || '',
      text: ((target.innerText || target.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim().slice(0, 80),
      isInput: target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.getAttribute('role') === 'textbox' || target.isContentEditable,
      x: Math.round(r.left + r.width / 2),
      y: Math.round(r.top + r.height / 2),
    };
  })()`;
}

function buildDomActExpression({ action = "", ref = "", text = "", value = "", key = "" } = {}) {
  const payload = JSON.stringify({
    action: String(action || ""),
    ref: String(ref || "").trim(),
    text: String(text || "").trim(),
    value: String(value || ""),
    key: String(key || "").trim(),
  });
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const cfg = ${payload};
    const findTarget = () => {
      if (cfg.ref) {
        const hit = queryAllDeep(document, '[data-agpa-flow-ref]').find((el) => el.getAttribute('data-agpa-flow-ref') === cfg.ref);
        if (hit) return hit;
      }
      if (cfg.text) {
        const needle = cfg.text.toLowerCase();
        const candidates = queryAllDeep(document, 'button,[role="button"],a,textarea,input,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"],[role="tab"],[role="option"],[role="menuitem"],[role="radio"],[role="checkbox"],[role="combobox"]').filter(isVisible);
        const meta = (el) => ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim().toLowerCase();
        return candidates.find((el) => meta(el) === needle) || candidates.find((el) => meta(el).includes(needle)) || null;
      }
      if (cfg.action === 'fill' || cfg.action === 'press') {
        return findPromptInputs()[0] || document.activeElement || null;
      }
      return null;
    };

    const target = findTarget();
    if (cfg.action === 'click') {
      if (!target) return { ok: false, error: 'targetNotFound' };
      try { target.scrollIntoView({ block: 'center', inline: 'center' }); } catch {}
      target.click();
      return { ok: true, action: 'click', ref: target.getAttribute('data-agpa-flow-ref') || '' };
    }
    if (cfg.action === 'fill') {
      if (!target) return { ok: false, error: 'targetNotFound' };
      const clearBtn = findClearButtonForInput(target);
      if (clearBtn && getInputText(target).trim().length > 0) {
        try { clearBtn.click(); } catch {}
        await new Promise((r) => setTimeout(r, 120));
      }
      target.focus();
      if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') {
        const proto = target.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(target, cfg.value);
        else target.value = cfg.value;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        try {
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(target);
          sel?.removeAllRanges();
          sel?.addRange(range);
        } catch {}
        try { document.execCommand('selectAll', false); } catch {}
        try { document.execCommand('delete', false); } catch {}
        let inserted = false;
        try { inserted = document.execCommand('insertText', false, cfg.value); } catch {}
        if (!inserted || getInputText(target).trim() !== cfg.value.trim()) {
          target.textContent = cfg.value;
        }
        target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: cfg.value }));
      }
      return { ok: true, action: 'fill', textLen: getInputText(target).trim().length };
    }
    if (cfg.action === 'press') {
      const el = target || document.activeElement || document.body;
      el?.focus?.();
      const parts = cfg.key.split('+').map((p) => p.trim()).filter(Boolean);
      const mainKey = parts.pop() || 'Enter';
      const opts = {
        key: mainKey,
        code: mainKey.length === 1 ? 'Key' + mainKey.toUpperCase() : mainKey,
        metaKey: parts.some((p) => /^meta|cmd|command$/i.test(p)),
        ctrlKey: parts.some((p) => /^ctrl|control$/i.test(p)),
        shiftKey: parts.some((p) => /^shift$/i.test(p)),
        altKey: parts.some((p) => /^alt|option$/i.test(p)),
        bubbles: true,
        cancelable: true,
      };
      el.dispatchEvent(new KeyboardEvent('keydown', opts));
      el.dispatchEvent(new KeyboardEvent('keyup', opts));
      return { ok: true, action: 'press', key: cfg.key };
    }
    return { ok: false, error: 'unsupportedAction' };
  })()`;
}

module.exports = {
  FLOW_URL,
  formatFlowPrompt,
  buildAutoNudgePrompt,
  targetMimeForPath,
  buildInspectExpression,
  buildClickNewProjectExpression,
  buildSnapshotImagesExpression,
  buildSnapshotTurnStateExpression,
  buildClearComposerExpression,
  buildPrepareComposerExpression,
  buildLocateSubmitButtonExpression,
  buildClickSubmitButtonExpression,
  buildSubmitPromptExpression,
  buildExtractImagesExpression,
  buildInteractiveSnapshotExpression,
  buildResolveTargetExpression,
  buildDomActExpression,
};
