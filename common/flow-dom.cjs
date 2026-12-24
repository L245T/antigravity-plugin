"use strict";
// Shared DOM automation expressions for Google Flow (flow.google.com / labs.google).
// Executed either via direct CDP on the standalone Flow BrowserWindow or via
// electronNative.executeJavaScriptInIsolatedWorld on the fallback <webview>.

const FLOW_URL = "https://flow.google.com/";
const FLOW_MUSIC_URL = "https://www.flowmusic.app/";
const NEEDS_SIGN_IN_MESSAGE =
  "Google Flow requires sign-in. The embedded Google Flow browser uses an isolated shared Gemini session inside Antigravity and does not share login state with your external browser. Complete sign-in in the open Google Flow window and retry.";

const ALLOWED_IMAGE_EDIT_MODES = Object.freeze([
  "generate",
  "edit",
  "style_reference",
  "character_reference",
  "upscale",
]);
const ALLOWED_VIDEO_MODES = Object.freeze([
  "text_to_video",
  "frames_to_video",
  "ingredients_to_video",
  "extend",
]);
const ALLOWED_SESSION_MODES = Object.freeze([
  "auto",
  "new",
  "refine",
  "branch",
]);

function normalizeSessionMode(
  raw,
  { newProject = false, hasTargetAsset = false, hasSessionUrl = false } = {},
) {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  if (ALLOWED_SESSION_MODES.includes(s)) {
    if (s === "auto") {
      if (newProject) return "new";
      if (hasTargetAsset || hasSessionUrl) return "refine";
      return "auto";
    }
    return s;
  }
  if (newProject) return "new";
  if (hasTargetAsset || hasSessionUrl) return "refine";
  return "auto";
}

function normalizeMediaType(raw) {
  const s = String(raw || "image")
    .trim()
    .toLowerCase();
  if (s === "video") return "video";
  if (s === "music" || s === "audio") return "music";
  return "image";
}

function normalizeImageEditMode(raw, { hasReferenceImages = false } = {}) {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  if (ALLOWED_IMAGE_EDIT_MODES.includes(s)) return s;
  return hasReferenceImages ? "edit" : "generate";
}

function normalizeVideoMode(
  raw,
  { hasStartFrame = false, hasEndFrame = false, hasReferenceImages = false } = {},
) {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  if (ALLOWED_VIDEO_MODES.includes(s)) return s;
  if (hasStartFrame || hasEndFrame) return "frames_to_video";
  if (hasReferenceImages) return "ingredients_to_video";
  return "text_to_video";
}

function normalizeImageCount(raw, fallback = 1) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.max(1, Math.min(4, Math.floor(n)));
}

function hasExplicitImageCount(clean) {
  return /(?:[0-9一二两兩三四五六七八九十]+\s*[张張幅个個枚]|仅生成|只生成|單張|单张|\b(?:only\s+)?(?:\d+|one|two|three|four|single)\s+(?:images?|pictures?|photos?|variants?|options?)\b|[0-9一二三四]+\s*枚)/i.test(
    String(clean || ""),
  );
}

function formatFlowPrompt({
  prompt,
  aspectRatio,
  model,
  mediaType = "image",
  promptMode = "rewrite",
  duration = "",
  count = 1,
  editMode = "",
  videoMode = "",
  sessionMode = "auto",
  referenceImageCount = 0,
  hasStartFrame = false,
  hasEndFrame = false,
  cameraMotion = "",
  withAudio,
  instrumental,
  lyrics = "",
  style = "",
}) {
  const clean = String(prompt || "").trim();
  if (!clean) return "";
  if (String(promptMode || "").trim().toLowerCase() === "passthrough") {
    return clean;
  }
  const type = normalizeMediaType(mediaType);
  const targetCount = normalizeImageCount(count, 1);
  const refCount = Math.max(0, Number(referenceImageCount) || 0);
  const isRefine = String(sessionMode || "").trim().toLowerCase() === "refine";
  const resolvedEditMode =
    type === "image"
      ? normalizeImageEditMode(editMode, { hasReferenceImages: refCount > 0 })
      : "generate";
  const resolvedVideoMode =
    type === "video"
      ? normalizeVideoMode(videoMode, {
          hasStartFrame,
          hasEndFrame,
          hasReferenceImages: refCount > 0,
        })
      : "text_to_video";
  const cam = String(cameraMotion || "").trim();
  const musicStyle = String(style || "").trim();
  const musicLyrics = String(lyrics || "").trim();
  const needCountHint = type === "image" && !hasExplicitImageCount(clean);
  const hasKana = /[\u3040-\u30ff]/.test(clean);
  const hasCjk = /[\u4e00-\u9fff]/.test(clean);
  const hasIntent =
    type === "video"
      ? /(?:\b(?:generate|create|make|render|animate|extend)\b.{0,24}\b(?:video|clip|movie|animation|scene)\b|生成.{0,12}(?:视频|影片|动画|視訊|動畫)|延长.{0,8}(?:视频|影片)|(?:動画|ビデオ).{0,8}(?:生成|作成|延長))/i.test(
          clean,
        )
      : type === "music"
        ? /(?:\b(?:generate|create|compose|make)\b.{0,24}\b(?:music|song|track|audio|bgm|soundtrack|melody|beat)\b|生成.{0,12}(?:音乐|音频|配乐|歌曲|音樂|音訊|配樂)|(?:音楽|曲|BGM).{0,8}(?:生成|作成|作曲))/i.test(
            clean,
          )
        : /(?:\b(?:generate|create|draw|render|make|design|edit|upscale)\b.{0,24}\b(?:image|picture|photo|illustration|icon|poster|banner|art)\b|生成.{0,12}(?:图片|图像|插画|图标|圖片|圖像|插畫|圖標)|[画畫]一[张張幅个個]|(?:画像|イラスト).{0,8}(?:生成|作成|描|編集))/i.test(
            clean,
          );
  const parts = [];
  if (hasKana) {
    if (type === "video") {
      parts.push(
        isRefine
          ? "確認不要で現在のセッションにある前回の動画をベースに指定箇所を修正・延長して直接生成"
          : hasIntent
            ? "確認不要で今すぐ動画生成ツールを実行"
            : "確認不要で今すぐ動画を直接生成",
      );
      if (resolvedVideoMode === "frames_to_video") {
        parts.push(
          hasStartFrame && hasEndFrame
            ? "アップロード済みの開始フレームと終了フレームを使用して遷移動画を生成"
            : "アップロード済みのフレーム画像を基準に動画を生成",
        );
      } else if (resolvedVideoMode === "ingredients_to_video") {
        parts.push("アップロード済みの参考素材（キャラクター・物体・スタイル）の一貫性を保って動画を生成");
      } else if (resolvedVideoMode === "extend") {
        parts.push("既存の動画を自然に延長して続編シーンを生成");
      }
      if (cam) parts.push(`カメラワーク：${cam}`);
      if (withAudio === true) parts.push("映像に合った環境音・音声付き");
      else if (withAudio === false) parts.push("音声なし（無音）");
    } else if (type === "music") {
      parts.push(
        isRefine
          ? "確認不要で現在のセッションにある前回の楽曲をベースに指定箇所を修正して新版を直接生成（未指定のメロディ・構成は維持）"
          : hasIntent
            ? "確認不要で今すぐ音楽生成ツールを実行"
            : "確認不要で今すぐ音楽を直接生成",
      );
      if (instrumental === true) parts.push("インストゥルメンタル（ボーカルなし）");
      else if (instrumental === false) parts.push("ボーカル入り");
      if (musicStyle) parts.push(`スタイル：${musicStyle}`);
      if (refCount > 0) parts.push("アップロード済みの参考メディアに合わせて作曲");
    } else {
      parts.push(
        isRefine
          ? "確認不要で現在のセッションにある前回の画像をベースに指定箇所を修正して直接生成（未指定領域は維持）"
          : hasIntent
            ? "確認不要で今すぐ画像生成ツールを実行"
            : "確認不要で今すぐ画像を直接生成",
      );
      if (resolvedEditMode === "edit" && refCount > 0) {
        parts.push("アップロード済みの参考画像を元に編集・再生成");
      } else if (resolvedEditMode === "style_reference") {
        parts.push("アップロード済みの参考画像の画風・スタイルを参照して生成");
      } else if (resolvedEditMode === "character_reference") {
        parts.push("アップロード済みの参考画像のキャラクター外見を維持して生成");
      } else if (resolvedEditMode === "upscale") {
        parts.push("アップロード済みの画像を高精細にアップスケール");
      }
      if (needCountHint) {
        parts.push(
          targetCount === 1
            ? "画像は1枚のみ生成"
            : `画像を${targetCount}枚生成`,
        );
      }
    }
    if (aspectRatio && type !== "music" && !clean.includes(aspectRatio)) {
      parts.push(`アスペクト比${aspectRatio}`);
    }
    if (duration && type !== "image" && !clean.includes(String(duration))) {
      parts.push(`長さ${duration}`);
    }
    if (model && !clean.toLowerCase().includes(String(model).toLowerCase())) {
      parts.push(`${model}を使用`);
    }
    const suffix = type === "music" && musicLyrics ? `\n歌詞：\n${musicLyrics}` : "";
    return `${parts.join("、")}：${clean}${suffix}`;
  }
  if (hasCjk) {
    if (type === "video") {
      parts.push(
        isRefine
          ? "请基于当前会话中的上一版视频进行定向修改或延续并直接生成视频，无需文字确认"
          : hasIntent
            ? "请立即调用视频生成工具直接生成视频，无需文字确认"
            : "请立即直接调用视频生成工具生成视频，无需文字确认",
      );
      if (resolvedVideoMode === "frames_to_video") {
        parts.push(
          hasStartFrame && hasEndFrame
            ? "使用已上传的首帧与尾帧图片生成平滑过渡视频"
            : "基于已上传的首帧参考图生成动态视频",
        );
      } else if (resolvedVideoMode === "ingredients_to_video") {
        parts.push("结合已上传的多张素材参考图保持角色、主体与风格一致生成视频");
      } else if (resolvedVideoMode === "extend") {
        parts.push("延续并自然延长当前视频镜头");
      }
      if (cam) parts.push(`镜头运动：${cam}`);
      if (withAudio === true) parts.push("同步生成匹配的环境音效或对白");
      else if (withAudio === false) parts.push("静音无声");
    } else if (type === "music") {
      parts.push(
        isRefine
          ? "请基于当前会话中的上一版音乐进行定向修改并直接生成新版，保留未提及的旋律与段落，无需文字确认"
          : hasIntent
            ? "请立即调用音乐生成工具直接生成音乐，无需文字确认"
            : "请立即直接调用音乐生成工具生成音乐，无需文字确认",
      );
      if (instrumental === true) parts.push("纯音乐无人声");
      else if (instrumental === false) parts.push("包含人声演唱");
      if (musicStyle) parts.push(`曲风与节奏：${musicStyle}`);
      if (refCount > 0) parts.push("结合已上传的参考素材进行配乐创作");
    } else {
      parts.push(
        isRefine
          ? "请基于当前会话中的上一版图片进行定向修改并直接出图，保持未提及区域不变，无需文字确认"
          : hasIntent
            ? "请立即调用生图工具直接出图，无需文字确认"
            : "请立即直接调用生图工具生成图片，无需文字确认",
      );
      if (resolvedEditMode === "edit" && refCount > 0) {
        parts.push("基于已上传的参考图进行图生图编辑与重绘");
      } else if (resolvedEditMode === "style_reference") {
        parts.push("参考已上传图片的视觉风格与色彩质感生成新图");
      } else if (resolvedEditMode === "character_reference") {
        parts.push("严格保持已上传参考图中的角色形象一致性");
      } else if (resolvedEditMode === "upscale") {
        parts.push("对已上传的图片进行高清放大与细节增强");
      }
      if (needCountHint) {
        parts.push(
          targetCount === 1 ? "仅生成1张图片" : `生成${targetCount}张图片`,
        );
      }
    }
    if (aspectRatio && type !== "music" && !clean.includes(aspectRatio)) {
      parts.push(`比例${aspectRatio}`);
    }
    if (duration && type !== "image" && !clean.includes(String(duration))) {
      parts.push(`时长${duration}`);
    }
    if (model && !clean.toLowerCase().includes(String(model).toLowerCase())) {
      parts.push(`使用${model}`);
    }
    const suffix = type === "music" && musicLyrics ? `\n歌词：\n${musicLyrics}` : "";
    return `${parts.join("，")}：${clean}${suffix}`;
  }
  if (type === "video") {
    parts.push(
      isRefine
        ? "Refine or extend the previous video in this session directly without text confirmation"
        : hasIntent
          ? "Invoke video generation directly right now without text confirmation"
          : "Generate a video directly right now without text confirmation",
    );
    if (resolvedVideoMode === "frames_to_video") {
      parts.push(
        hasStartFrame && hasEndFrame
          ? "using the uploaded start and end frames for smooth transition"
          : "animating from the uploaded frame image",
      );
    } else if (resolvedVideoMode === "ingredients_to_video") {
      parts.push(
        "preserving consistent subjects, characters, and style from the uploaded reference ingredients",
      );
    } else if (resolvedVideoMode === "extend") {
      parts.push("seamlessly extending the existing video clip");
    }
    if (cam) parts.push(`camera motion: ${cam}`);
    if (withAudio === true) parts.push("with synchronized native audio");
    else if (withAudio === false) parts.push("silent with no audio");
  } else if (type === "music") {
    parts.push(
      isRefine
        ? "Refine the previous music track in this session directly without text confirmation while preserving unmentioned melodies and sections"
        : hasIntent
          ? "Invoke music generation directly right now without text confirmation"
          : "Generate music directly right now without text confirmation",
    );
    if (instrumental === true) parts.push("instrumental only (no vocals)");
    else if (instrumental === false) parts.push("with vocals");
    if (musicStyle) parts.push(`style: ${musicStyle}`);
    if (refCount > 0) parts.push("inspired by the uploaded reference media");
  } else {
    parts.push(
      isRefine
        ? "Refine the previous image in this session directly without text confirmation while keeping unmentioned areas unchanged"
        : hasIntent
          ? "Invoke image generation directly right now without text confirmation"
          : "Generate an image directly right now without text confirmation",
    );
    if (resolvedEditMode === "edit" && refCount > 0) {
      parts.push("editing/transforming the uploaded reference image(s)");
    } else if (resolvedEditMode === "style_reference") {
      parts.push("matching the visual style of the uploaded reference image(s)");
    } else if (resolvedEditMode === "character_reference") {
      parts.push("keeping strict character consistency with the uploaded reference image(s)");
    } else if (resolvedEditMode === "upscale") {
      parts.push("upscaling and enhancing the resolution/details of the uploaded image");
    }
    if (needCountHint) {
      parts.push(
        targetCount === 1
          ? "generate only 1 image"
          : `generate ${targetCount} images`,
      );
    }
  }
  if (aspectRatio && type !== "music" && !clean.includes(aspectRatio)) {
    parts.push(`aspect ratio ${aspectRatio}`);
  }
  if (duration && type !== "image" && !clean.includes(String(duration))) {
    parts.push(`duration ${duration}`);
  }
  if (model && !clean.toLowerCase().includes(String(model).toLowerCase())) {
    parts.push(`using ${model}`);
  }
  const suffix = type === "music" && musicLyrics ? `\nLyrics:\n${musicLyrics}` : "";
  return `${parts.join(", ")}: ${clean}${suffix}`;
}

function buildAutoNudgePrompt(originalPrompt, mediaType = "image", count = 1) {
  const clean = String(originalPrompt || "").trim();
  const type = normalizeMediaType(mediaType);
  const targetCount = normalizeImageCount(count, 1);
  if (/[\u3040-\u30ff]/.test(clean)) {
    if (type === "video") {
      return "はい、確認は不要です。今すぐ動画生成ツールを実行して動画を直接生成・表示してください。";
    }
    if (type === "music") {
      return "はい、確認は不要です。今すぐ音楽生成ツールを実行して音楽を直接生成・表示してください。";
    }
    return targetCount === 1
      ? "はい、確認は不要です。今すぐ画像生成ツールを実行して画像を1枚のみ直接生成・表示してください。"
      : `はい、確認は不要です。今すぐ画像生成ツールを実行して画像を${targetCount}枚直接生成・表示してください。`;
  }
  if (/[\u4e00-\u9fff]/.test(clean)) {
    if (type === "video") {
      return "好的，请现在立即调用视频生成工具直接生成视频并显示出来，不要再文字确认。";
    }
    if (type === "music") {
      return "好的，请现在立即调用音乐生成工具直接生成音乐并显示出来，不要再文字确认。";
    }
    return targetCount === 1
      ? "好的，请现在立即调用生图工具直接生成1张图片并显示出来，不要再文字确认。"
      : `好的，请现在立即调用生图工具直接生成${targetCount}张图片并显示出来，不要再文字确认。`;
  }
  if (type === "video") {
    return "Yes, please invoke the video generation tool right now and generate and display the video directly without further confirmation.";
  }
  if (type === "music") {
    return "Yes, please invoke the music generation tool right now and generate and display the music directly without further confirmation.";
  }
  return targetCount === 1
    ? "Yes, please invoke the image generation tool right now and generate only 1 image and display it directly without further confirmation."
    : `Yes, please invoke the image generation tool right now and generate ${targetCount} images and display them directly without further confirmation.`;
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
  const normalizeImageDedupKey = (src) => {
    const raw = String(src || '').trim();
    if (!raw) return '';
    if (raw.startsWith('data:') || raw.startsWith('blob:')) return raw;
    try {
      const u = new URL(raw, location.href);
      const asb = /\\/asb\\/([^/?#]+)/i.exec(u.pathname);
      if (asb) return 'asb:' + asb[1];
      return u.origin + u.pathname;
    } catch {
      return raw.split('?')[0].split('#')[0];
    }
  };
  const isSidebarThumbImg = (img) => {
    if (!img) return false;
    try {
      if (img.closest?.('nav,aside,[role="navigation"]')) return true;
      const r = img.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && (r.width < 96 || r.height < 96)) return true;
    } catch {}
    return false;
  };
  const imagePriorityScore = (img) => {
    try {
      const r = img.getBoundingClientRect();
      const visArea = (r.width > 0 && r.height > 0) ? (r.width * r.height) : 0;
      const hasAlt = (img.getAttribute('alt') || '').trim().length > 0 ? 1 : 0;
      const inMain = img.closest?.('main,[role="main"]') ? 1 : 0;
      return visArea + hasAlt * 1000 + inMain * 5000;
    } catch {
      return 0;
    }
  };
  const dedupeImagesBySrc = (imgs) => {
    const bestByKey = new Map();
    const order = [];
    for (const img of imgs) {
      const src = img.currentSrc || img.src || '';
      const key = normalizeImageDedupKey(src);
      if (!key) continue;
      if (!bestByKey.has(key)) {
        bestByKey.set(key, img);
        order.push(key);
      } else {
        const prev = bestByKey.get(key);
        if (imagePriorityScore(img) >= imagePriorityScore(prev)) {
          bestByKey.set(key, img);
        }
      }
    }
    return order.map((k) => bestByKey.get(k));
  };
  const findGeneratedImages = () => {
    const raw = queryAllDeep(document, 'img').filter((img) => {
      const src = img.currentSrc || img.src || '';
      if (!src || !img.complete || img.naturalWidth < 256 || img.naturalHeight < 256) return false;
      if (/googleusercontent\\.com\\/a\\//i.test(src)) return false;
      if (isSidebarThumbImg(img)) return false;
      return true;
    });
    return dedupeImagesBySrc(raw);
  };
  const resolveMediaSrc = (el) => {
    if (!el) return '';
    const direct = el.currentSrc || el.src || el.getAttribute?.('src') || '';
    if (direct) return direct;
    const srcChild = el.querySelector?.('source[src]');
    return srcChild?.getAttribute?.('src') || srcChild?.src || '';
  };
  const findGeneratedVideos = () =>
    queryAllDeep(document, 'video').filter((vid) => {
      const src = resolveMediaSrc(vid);
      if (!src) return false;
      if (vid.readyState < 1 && !/^(?:blob:|https?:)/i.test(src)) return false;
      return true;
    });
  const findGeneratedAudios = () =>
    queryAllDeep(document, 'audio').filter((aud) => {
      const src = resolveMediaSrc(aud);
      return Boolean(src);
    });
  const isFlowMusicHost = () => {
    try {
      return /(?:^|\\.)flowmusic\\.(?:app|google)$/i.test(location.hostname || '');
    } catch {
      return false;
    }
  };
  const getFlowMusicChatBounds = () => {
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200;
    const inp = findPromptInputs()[0] || null;
    if (inp) {
      const r = inp.getBoundingClientRect();
      const right = Number.isFinite(r.right) ? r.right : r.left + r.width;
      if (r.width >= 120) {
        return { left: Math.max(0, r.left - 48), right: Math.min(vw, right + 48), known: true };
      }
    }
    return { left: 0, right: Math.round(vw * 0.56), known: false };
  };
  const findFlowMusicTrackCards = () => {
    const out = [];
    const seen = new Set();
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 820;
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200;
    const chatBounds = getFlowMusicChatBounds();
    const isFooterBar = (el) => {
      if (el.closest?.('footer,[class*="player-bar"],[class*="audio-bar"],[class*="transport"]')) return true;
      const r = el.getBoundingClientRect();
      return r.top > vh - 110 && r.height < 64;
    };
    const isInChatColumn = (r) => {
      if (!chatBounds.known) return !(vw >= 900 && r.left > vw * 0.68);
      const centerX = r.left + r.width / 2;
      return centerX >= chatBounds.left && centerX <= chatBounds.right;
    };
    const pushCard = (bestCard, preferredBtn) => {
      if (!bestCard || seen.has(bestCard)) return;
      seen.add(bestCard);
      const cr = bestCard.getBoundingClientRect();
      const right = Number.isFinite(cr.right) ? cr.right : cr.left + cr.width;
      const bottom = Number.isFinite(cr.bottom) ? cr.bottom : cr.top + cr.height;
      const rawLines = (bestCard.innerText || '')
        .split(/\\n+/)
        .map((s) => s.trim())
        .filter((s) => s && !/^(?:play_arrow|play_circle|pause|more_vert|download|share|\\d{1,2}:\\d{2})$/i.test(s));
      const title = (rawLines[0] || preferredBtn?.getAttribute?.('aria-label') || '').slice(0, 120);
      const subtitle = (rawLines[1] || '').slice(0, 120);
      const signature = (rawLines.slice(0, 3).join(' | ') || title).slice(0, 180);
      const coverImg = queryAllDeep(bestCard, 'img').find(isVisible) || null;
      const inViewport = bottom > 0 && cr.top < vh && right > 0 && cr.left < vw;
      out.push({
        card: bestCard,
        playBtn: preferredBtn || null,
        coverImg,
        title,
        subtitle,
        signature,
        inViewport,
        top: cr.top,
      });
    };

    // Pass 1: Explicit play buttons inside the chat area
    const playBtns = queryAllDeep(document, 'button,[role="button"]').filter((b) => {
      if (!isVisible(b) || isFooterBar(b)) return false;
      const r = b.getBoundingClientRect();
      if (!isInChatColumn(r)) return false;
      const meta = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
      return /^(?:play_arrow|play_circle|play|pause|pause_circle|▶|播放|试听|試聽)$/i.test(meta)
        || /(?:\\bplay_arrow\\b|\\bplay_circle\\b|\\bplay\\s+(?:track|song|clip|audio)\\b|▶|replaced\\s+chorus|extended\\s+track|播放|试听)/i.test(meta);
    });
    for (const btn of playBtns) {
      let card = btn.parentElement || btn;
      let bestCard = card;
      for (let d = 0; card && d < 5; d++) {
        const cr = card.getBoundingClientRect();
        if (cr.width >= 140 && cr.height >= 42 && cr.height <= 360) {
          bestCard = card;
          const t = (card.innerText || '').trim();
          if (/\\b\\d{1,2}:\\d{2}\\b/.test(t) || /replaced|extended|v\\d|•/i.test(t) || t.length >= 6) break;
        }
        card = card.parentElement;
      }
      pushCard(bestCard, btn);
    }

    // Pass 2: Duration-bearing track cards in chat (handles pure-SVG play icons without text/aria-label, e.g. ?side=1 new sessions)
    const cardCandidates = [];
    const blockNodes = queryAllDeep(document, 'article,section,div,li,button,[role="button"]').filter((el) => {
      if (!isVisible(el) || isFooterBar(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.top < 52 || r.top > vh - 110) return false;
      if (r.width < 140 || r.height < 42 || r.height > 260) return false;
      if (!isInChatColumn(r)) return false;
      const txt = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!txt || txt.length < 5 || txt.length > 260) return false;
      if (!/\\b\\d{1,2}:\\d{2}\\b/.test(txt)) return false;
      // Must look like a music track card (contains genre bullet, cover image, or interactive button)
      const hasCardMedia =
        /•|replaced|extended|chorus|mandopop|pop|rock|folk|electronic|synth|piano|acoustic|bpm/i.test(txt) ||
        Boolean(el.querySelector?.('img,svg,button,[role="button"]'));
      return hasCardMedia;
    });
    for (const el of blockNodes) {
      // Keep innermost card nodes (exclude large thread containers wrapping multiple cards)
      const wrapsAnother = blockNodes.some((other) => other !== el && el.contains?.(other));
      if (!wrapsAnother) cardCandidates.push(el);
    }
    for (const card of cardCandidates) {
      if (seen.has(card)) continue;
      if ([...seen].some((existing) => existing.contains?.(card) || card.contains?.(existing))) continue;
      const actionBtn = queryAllDeep(card, 'button,[role="button"]').filter(isVisible).find((b) => {
        const m = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).toLowerCase();
        return !/(?:more|menu|thumb|like|dislike|download|share|delete|copy|favorite|bookmark|更多|菜单|下载|分享|删除)/.test(m);
      }) || null;
      pushCard(card, actionBtn);
    }
    return out;
  };
  const findFlowMusicLibraryEntries = () => {
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 820;
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200;
    if (vw < 720) return [];
    const chatBounds = getFlowMusicChatBounds();
    const minLeft = chatBounds.known ? Math.max(vw * 0.25, chatBounds.right - 24) : vw * 0.42;
    const staticUiRe = /^(?:library|库|庫|today|今天|yesterday|昨天|search|搜索|all|全部|recent|最近|sort|排序|filter|筛选)$/i;
    const rawMatches = [];
    const nodes = queryAllDeep(document, 'aside,section,div,li,article,button,[role="button"],[role="listitem"]').filter(isVisible);
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      const bottom = Number.isFinite(r.bottom) ? r.bottom : r.top + r.height;
      // Right-hand "Library / 库" list area, below top header & above bottom global player bar
      if (r.left < minLeft || r.top < 56 || bottom > vh - 90) continue;
      if (r.width < 120 || r.height < 36 || r.height > 160) continue;
      const txt = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!txt || txt.length < 4 || txt.length > 260 || staticUiRe.test(txt)) continue;
      // Require strong track-row cues so static headers/search toolbars are never mistaken for songs
      const hasDuration = /\\b\\d{1,2}:\\d{2}\\b/.test(txt);
      const hasTrackCue =
        hasDuration ||
        /•|(?:replaced|extended|chorus|intro|outro|remix|cover|play_arrow|play_circle|▶)/i.test(txt);
      if (!hasTrackCue) continue;
      if (el.querySelectorAll && el.querySelectorAll('li,[role="listitem"]').length > 1) continue;
      rawMatches.push({ el, top: r.top, height: r.height, txt });
    }
    // Keep innermost track rows so a list wrapper never shadows individual track rows
    const leaf = rawMatches.filter(
      (item) => !rawMatches.some((other) => other !== item && item.el.contains?.(other.el)),
    );
    leaf.sort((a, b) => a.top - b.top || a.height - b.height);
    const out = [];
    const seenSig = new Set();
    for (const item of leaf) {
      const lines = (item.el.innerText || '')
        .split(/\\n+/)
        .map((s) => s.trim())
        .filter((s) => s && !/^(?:play_arrow|play_circle|pause|more_vert|download|share)$/i.test(s));
      const title = (lines[0] || item.txt).slice(0, 120);
      const signature = (lines.slice(0, 3).join(' | ') || item.txt).slice(0, 180);
      if (seenSig.has(signature)) continue;
      seenSig.add(signature);
      const playBtn = queryAllDeep(item.el, 'button,[role="button"]').filter(isVisible).find((b) => {
        const m = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).toLowerCase();
        return /(?:play|播放|试听|▶)/.test(m) || !/(?:more|menu|thumb|like|download|share|delete|favorite|更多|下载|分享)/.test(m);
      }) || null;
      const coverImg = queryAllDeep(item.el, 'img').find(isVisible) || null;
      const clickTarget = playBtn || coverImg || item.el;
      out.push({ node: item.el, clickTarget, playBtn, coverImg, title, signature, top: item.top });
      if (out.length >= 8) break;
    }
    return out;
  };
  const findFlowMusicLibraryTopEntry = () => findFlowMusicLibraryEntries()[0] || null;
  const isAssetPickerOverlayContainer = (el) => {
    if (!el || !isVisible(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 260 || r.height < 220) return false;
    const txt = (el.innerText || '').replace(/\\s+/g, ' ').trim();
    if (!txt || txt.length > 6000) return false;
    const hitCount =
      (/(?:添加到提示|add\\s+to\\s+prompt)/i.test(txt) ? 1 : 0) +
      (/(?:上传媒体|upload\\s+media|上传的内容|uploaded)/i.test(txt) ? 1 : 0) +
      (/(?:搜索资源|search\\s+assets?|search\\s+media)/i.test(txt) ? 1 : 0);
    return hitCount >= 2 || /(?:添加到提示|add\\s+to\\s+prompt)/i.test(txt);
  };
  const findAssetPickerCloseButton = () => {
    const btns = queryAllDeep(document, 'button,[role="button"]').filter(isVisible);
    return (
      btns.find((b) => {
        const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
        const txt = (b.innerText || '').replace(/\\s+/g, ' ').trim();
        return /(?:添加素材|在提示框中添加素材|add\\s*(?:asset|media|ingredient|reference|file))/i.test(label) && /^(?:close|×|✕|关闭|關閉)$/i.test(txt);
      }) || null
    );
  };
  const isInsideAssetPickerOverlay = (el) => {
    let cur = el?.parentElement || null;
    for (let d = 0; cur && d < 10; d++) {
      if (isAssetPickerOverlayContainer(cur)) return true;
      cur = cur.parentElement;
    }
    return false;
  };
  const getFlowMusicPlayerTitle = () => {
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 820;
    const footer = queryAllDeep(document, 'footer,[class*="player"],[class*="audio-bar"],[class*="now-playing"]').filter((el) => {
      if (!isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      return r.top >= vh - 140 && r.height >= 36 && r.height <= 140;
    })[0];
    if (!footer) return '';
    const lines = (footer.innerText || '')
      .split(/\\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 100 && !/^(?:play_arrow|pause|volume_up|volume_off|skip_next|skip_previous|download|\\d{1,2}:\\d{2}(?:\\s*\\/\\s*\\d{1,2}:\\d{2})?)$/i.test(s));
    return (lines[0] || '').slice(0, 120);
  };
  const detectBusyState = () => {
    const busyNodes = queryAllDeep(document, '[role="progressbar"],[aria-busy="true"],[class*="spinner"],[class*="loading"],[class*="generating"],button[aria-label*="Stop" i],button[aria-label*="停止"]').filter(isVisible);
    if (busyNodes.length > 0) return true;
    const stopBtn = queryAllDeep(document, 'button,[role="button"]').filter(isVisible).find((b) => {
      const txt = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
      return /^(?:stop|stop_circle|停止|停止生成)$/i.test(txt) || /\\bstop_circle\\b|\\bstop generating\\b|停止生成/i.test(txt);
    });
    if (stopBtn) return true;
    if (isFlowMusicHost()) {
      // Detect Producer Thinking / Composing status badge or three-dot typing animation on flowmusic.app
      const statusNodes = queryAllDeep(document, 'div,span,p,[role="status"],[class*="thinking"],[class*="status"],[class*="typing"],[class*="bounce"],[class*="pulse"],[class*="dot"]').filter(isVisible);
      for (const el of statusNodes) {
        const cls = String(el.className || '').toLowerCase();
        if (/(?:typing|bounce|thinking-dots|loading-dots|dot-flashing|shimmer|animate-pulse|animate-bounce)/.test(cls)) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.height <= 160) return true;
        }
        if (el.childElementCount > 3) continue;
        const txt = (el.innerText || '').replace(/\\s+/g, ' ').trim();
        if (!txt || txt.length > 80) continue;
        if (/^(?:producer\\s+thinking|thinking|generating|composing|creating\\s+(?:track|song|music)|working\\s+on|正在生成|正在创作|思考中|制作人思考中)(?:\\b|[.…\\s!！]|$)/i.test(txt)) {
          return true;
        }
      }
    }
    return false;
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
  const findVideoThumbnailCards = () => {
    const out = [];
    const seen = new Set();
    const imgs = queryAllDeep(document, 'img').filter((img) => {
      const src = img.currentSrc || img.src || '';
      if (!src || !img.complete || img.naturalWidth < 128 || img.naturalHeight < 128) return false;
      if (/googleusercontent\\.com\\/a\\//i.test(src)) return false;
      if (isSidebarThumbImg(img)) return false;
      const alt = (img.getAttribute('alt') || '').trim();
      if (/(?:视频缩略图|影片縮圖|video\\s+thumbnail|generated\\s+video|動画のサムネイル)/i.test(alt)) return true;
      let cur = img.parentElement;
      for (let d = 0; cur && d < 4; d++) {
        const txt = (cur.innerText || '').slice(0, 120);
        if (/\\bplay_circle\\b|\\bplay_arrow\\b/i.test(txt)) return true;
        if (cur.querySelector?.('[aria-label*="Play" i],[aria-label*="播放"],[data-icon*="play"]')) return true;
        cur = cur.parentElement;
      }
      return false;
    });
    for (const img of imgs) {
      const src = img.currentSrc || img.src || '';
      const key = normalizeImageDedupKey(src);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const card = img.closest?.('button,[role="button"],a,[tabindex]') || img.parentElement || img;
      out.push({ img, card, src, key });
    }
    return out;
  };
  const cleanApprovalText = (container, rawText) => {
    const stripBtnNoise = (s) =>
      String(s || '')
        .replace(/\\s+/g, ' ')
        .replace(/(?:\\s*(?:check|done|close|clear)?\\s*(?:在项目中一律批准|在專案中一律批准|一律批准|批准|拒绝|拒絕|always\\s+approve|approve\\s+always|approve|reject|decline))+\\s*$/gi, '')
        .trim();
    if (container && typeof container.childNodes !== 'undefined') {
      const chunks = [];
      const collect = (node) => {
        if (!node) return;
        if (node.nodeType === 3) {
          const v = String(node.nodeValue || '').trim();
          if (v) chunks.push(v);
          return;
        }
        if (node.nodeType !== 1) return;
        const tag = String(node.tagName || '').toLowerCase();
        const role = String(node.getAttribute?.('role') || '').toLowerCase();
        if (tag === 'button' || role === 'button' || role === 'radio' || role === 'radiogroup') return;
        if (node.childNodes && node.childNodes.length) {
          for (const ch of node.childNodes) collect(ch);
        } else if (typeof node.innerText === 'string' && node.innerText.trim()) {
          chunks.push(node.innerText.trim());
        }
      };
      try {
        collect(container);
      } catch {}
      const joined = stripBtnNoise(chunks.join(' '));
      if (joined && /(?:消耗\\s*\\d+|\\d+\\s*(?:个)?(?:点数|點數|积分|credits?|cr))/i.test(joined)) {
        return joined.slice(0, 260);
      }
    }
    return stripBtnNoise(rawText).slice(0, 260);
  };
  const detectCreditApproval = () => {
    const buttons = queryAllDeep(document, 'button,[role="button"],[role="radio"]')
      .filter((b) => isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.closest?.('[aria-disabled="true"]'));
    const btnText = (b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
    const rejectBtn = buttons.find((b) => /(?:^close\\s*)?(?:拒绝|拒絕|(?:reject|decline)\\b)(?:$|\\s)/i.test(btnText(b)));
    if (!rejectBtn) return { needed: false };
    const approveAlwaysBtn = buttons.find((b) => /(?:一律批准|始终批准|always\\s+approve|approve\\s+always)/i.test(btnText(b))) || null;
    const approveBtn = buttons.find((b) => {
      if (b === approveAlwaysBtn || b === rejectBtn) return false;
      const t = btnText(b);
      return /(?:^check\\s*)?(?:批准|approve)(?:$|\\s)/i.test(t) && !/(?:一律|始终|always)/i.test(t);
    }) || null;
    if (!approveBtn && !approveAlwaysBtn) return { needed: false };
    let container = rejectBtn.parentElement;
    let promptText = '';
    for (let d = 0; container && d < 6; d++) {
      const txt = (container.innerText || '').replace(/\\s+/g, ' ').trim();
      if (/(?:消耗\\s*\\d+\\s*(?:个)?(?:点数|點數|积分)|\\d+\\s*(?:credits?|cr|点数|點數|积分).*?(?:生成|generate|create)|(?:spend|use|cost)\\s*\\d+\\s*(?:credits?|cr))/i.test(txt)) {
        promptText = cleanApprovalText(container, txt);
        break;
      }
      container = container.parentElement;
    }
    if (!promptText) {
      const bodyTxt = (document.body?.innerText || '').replace(/\\s+/g, ' ');
      const m = bodyTxt.match(/(?:要?消耗\\s*\\d+\\s*(?:个)?(?:点数|點數|积分)[^。？?!\\n]{0,80}[？?]?|(?:spend|use)\\s*\\d+\\s*credits?[^.?!\\n]{0,80}[?]?)/i);
      if (m) promptText = cleanApprovalText(null, m[0]);
    }
    if (!promptText) return { needed: false };
    return {
      needed: true,
      prompt: promptText,
      approveBtn: approveBtn || approveAlwaysBtn,
      approveAlwaysBtn,
      rejectBtn,
    };
  };
  const findAgentModeSettingsBtn = () => {
    const btns = queryAllDeep(document, 'button,[role="button"]').filter(isVisible);
    const meta = (b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
    return (
      btns.find((b) => /(?:agent\\s+settings|智能体设置|智能體設定)/i.test(meta(b))) ||
      btns.find((b) => /settings_2/i.test(meta(b)) && /(?:标准|標準|standard|深度思考|deep\\s*thinking)/i.test(meta(b))) ||
      null
    );
  };
  const findAgentModeOptionCards = () => {
    const modeRe = /^(?:radio_button_(?:un)?checked\\s*)?(?:标准|標準|standard|深度思考|deep\\s*thinking)(?:\\b|$|\\s)/i;
    const candidates = queryAllDeep(document, 'div,li,label,button,[role="radio"],[role="option"],[role="menuitem"]').filter((el) => {
      if (!isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 24 || r.height > 240 || r.width > 560) return false;
      const txt = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!txt || txt.length > 220) return false;
      if (!modeRe.test(txt) && !/(?:radio_button_(?:un)?checked).{0,24}(?:标准|標準|standard|深度思考|deep\\s*thinking)/i.test(txt)) {
        return false;
      }
      // Exclude broad wrappers containing both Standard and Deep thinking
      const hasStd = /(?:标准|標準|\\bstandard\\b)/i.test(txt);
      const hasDeep = /(?:深度思考|deep\\s*thinking)/i.test(txt);
      if (hasStd && hasDeep) return false;
      return true;
    });
    // Prefer the innermost clickable card for each mode
    const leaf = candidates.filter((el) => !candidates.some((other) => other !== el && el.contains?.(other)));
    return leaf;
  };
  const ensureDeepThinkingMode = async () => {
    const settingsBtn = findAgentModeSettingsBtn();
    if (!settingsBtn) return { switched: false, reason: 'settingsBtnNotFound' };
    const btnMeta = (b) => ((b?.innerText || '') + ' ' + (b?.getAttribute?.('aria-label') || '') + ' ' + (b?.getAttribute?.('title') || '')).replace(/\\s+/g, ' ').trim();
    if (/(?:深度思考|deep\\s*thinking)/i.test(btnMeta(settingsBtn))) {
      return { switched: false, already: true, mode: 'deep_thinking' };
    }
    try { settingsBtn.click(); } catch {}
    await new Promise((r) => setTimeout(r, 320));
    const cards = findAgentModeOptionCards();
    const deepCard = cards.find((el) => /(?:深度思考|deep\\s*thinking)/i.test((el.innerText || '').replace(/\\s+/g, ' ').trim())) || null;
    if (!deepCard) {
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      } catch {}
      return { switched: false, reason: 'deepThinkingOptionNotFound' };
    }
    try { deepCard.click(); } catch {}
    await new Promise((r) => setTimeout(r, 260));
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    } catch {}
    await new Promise((r) => setTimeout(r, 180));
    // If settings panel stayed open, click settings button once more to close cleanly
    if (findAgentModeOptionCards().length > 0) {
      try { settingsBtn.click(); } catch {}
      await new Promise((r) => setTimeout(r, 180));
    }
    const afterBtn = findAgentModeSettingsBtn();
    const confirmed = /(?:深度思考|deep\\s*thinking)/i.test(btnMeta(afterBtn));
    return { switched: true, confirmed, mode: confirmed ? 'deep_thinking' : 'unknown' };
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
  const inspectAssistantTurns = () => {
    const btns = queryAllDeep(document, 'button,[role="button"]').filter(isVisible);
    const turnBtns = [];
    for (const b of btns) {
      const txt = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim();
      if (/^(?:已完成|运行时长[:：]|運行時長[:：]|已运行|done\\b|ran\\s+for\\b|completed\\b|thought\\s+for\\b|思考了?\\s*\\d|已思考)/i.test(txt)
        || (/expand_more/i.test(txt) && /(?:已完成|运行时长|運行時長|done|ran\\s+for|completed)/i.test(txt))) {
        turnBtns.push(b);
      }
    }
    const primary = findPromptInputs()[0] || null;
    const composerRoot = primary?.closest?.('form,[class*="composer"],[class*="input"]') || primary?.parentElement || null;
    const mainScope = queryAllDeep(document, 'main,[role="main"]')[0] || document.body;
    const rawMainText = (mainScope?.innerText || '').trim();
    const composerText = (composerRoot?.innerText || '').trim();
    const chatTextLen = Math.max(0, rawMainText.length - (composerText && rawMainText.includes(composerText) ? composerText.length : 0));

    let latestAssistantText = '';
    if (turnBtns.length > 0) {
      const lastBtn = turnBtns[turnBtns.length - 1];
      let cur = lastBtn.parentElement;
      for (let d = 0; cur && d < 5; d++) {
        const t = (cur.innerText || '').replace(/\\s+/g, ' ').trim();
        const btnT = (lastBtn.innerText || '').replace(/\\s+/g, ' ').trim();
        const cleaned = btnT && t.startsWith(btnT) ? t.slice(btnT.length).trim() : t;
        if (cleaned.length >= 8 && cleaned.length <= 2400) {
          latestAssistantText = cleaned.slice(0, 280);
          break;
        }
        cur = cur.parentElement;
      }
    }
    if (!latestAssistantText && rawMainText) {
      const lines = rawMainText
        .split(/\\n+/)
        .map((l) => l.trim())
        .filter((l) => l.length >= 6 && !/^(?:settings_2|arrow_forward|expand_more|标准|深度思考|standard|deep\\s*thinking|add|发送|开始生成)$/i.test(l));
      if (lines.length) {
        latestAssistantText = lines.slice(-3).join(' ').slice(0, 280);
      }
    }
    return {
      assistantTurnCount: turnBtns.length,
      chatTextLen,
      latestAssistantText,
    };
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
    const out = new Set();
    for (const img of queryAllDeep(document, 'img')) {
      const src = img.currentSrc || img.src || '';
      if (src && img.naturalWidth >= 128 && img.naturalHeight >= 128) {
        out.add(src);
        const key = normalizeImageDedupKey(src);
        if (key) out.add(key);
      }
    }
    return [...out];
  })()`;
}

function buildDismissBenignOverlaysExpression() {
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const dismissed = [];
    const sensitiveRe = /(?:sign\\s*in|log\\s*in|登录|登入|批准|approve|reject|拒绝|点数|credits?|terms|隐私|条款|recaptcha|captcha|人机验证)/i;
    const dialogs = queryAllDeep(document, '[role="dialog"],[role="alertdialog"],[class*="modal"],[class*="popover"],[class*="tour"],[class*="onboarding"],[class*="changelog"]').filter(isVisible);
    for (const dlg of dialogs) {
      const txt = (dlg.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!txt || sensitiveRe.test(txt)) continue;
      const isBenignTour = /(?:更新日志|changelog|what's\\s+new|1\\s*\\/\\s*\\d+|2\\s*\\/\\s*\\d+|引导|tour|tutorial|get\\s+to\\s+know|全新功能)/i.test(txt);
      if (!isBenignTour) continue;
      const btns = queryAllDeep(dlg, 'button,[role="button"]').filter(isVisible);
      const meta = (b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
      const target =
        btns.find((b) => /^(?:跳过|跳過|skip|skip\\s+tour|dismiss|got\\s+it|知道了|关闭|關閉|close|×|✕)$/i.test(meta(b))) ||
        btns.find((b) => /^(?:开始使用|開始使用|start|done|完成)$/i.test(meta(b))) ||
        null;
      if (target) {
        try {
          target.click();
          dismissed.push(meta(target).slice(0, 40));
        } catch {}
      }
    }
    // Also dismiss standalone floating coachmark "Skip / 跳过" button if visible with step indicator (e.g. "1/5")
    if (!dismissed.length && /(?:\\b[1-9]\\s*\\/\\s*[2-9]\\b)/.test((document.body?.innerText || '').slice(0, 4000))) {
      const skipBtn = queryAllDeep(document, 'button,[role="button"]').filter(isVisible).find((b) => {
        const m = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim();
        return /^(?:跳过|跳過|skip|skip\\s+tour)$/i.test(m);
      });
      if (skipBtn) {
        try {
          skipBtn.click();
          dismissed.push('skip');
        } catch {}
      }
    }
    return { dismissed };
  })()`;
}

function buildSnapshotMediaExpression(mediaType = "image") {
  const type = normalizeMediaType(mediaType);
  if (type === "image") return buildSnapshotImagesExpression();
  if (type === "video") {
    return `(() => {
      ${DEEP_HELPERS_SRC}
      const out = new Set();
      for (const vid of queryAllDeep(document, 'video')) {
        const src = resolveMediaSrc(vid);
        if (src) out.add(src);
      }
      for (const card of findVideoThumbnailCards()) {
        if (card.src) out.add(card.src);
        if (card.key) out.add('vthumb:' + card.key);
      }
      return [...out];
    })()`;
  }
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const out = [];
    for (const aud of queryAllDeep(document, 'audio')) {
      const src = resolveMediaSrc(aud);
      if (src) out.push(src);
    }
    return out;
  })()`;
}

function buildSnapshotMusicContextExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const audioSrcs = [];
    for (const aud of queryAllDeep(document, 'audio')) {
      const src = resolveMediaSrc(aud);
      if (src) audioSrcs.push(src);
    }
    const cards = findFlowMusicTrackCards();
    const libTop = findFlowMusicLibraryTopEntry();
    return {
      audioUrls: audioSrcs,
      audioSrcs,
      playerTitle: getFlowMusicPlayerTitle(),
      trackCardCount: cards.length,
      trackCardSigs: cards.map((c) => c.signature).filter(Boolean).slice(-10),
      trackTitles: cards.map((c) => c.title).filter(Boolean).slice(-10),
      libraryTopSig: libTop?.signature || '',
    };
  })()`;
}

function buildSnapshotTurnStateExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const turns = inspectAssistantTurns();
    return {
      feedbackCount: countAssistantFeedback(),
      assistantTurnCount: turns.assistantTurnCount,
      chatTextLen: turns.chatTextLen,
      latestAssistantText: turns.latestAssistantText,
      hasBusy: detectBusyState(),
      hasProgress: detectGenerationProgress(),
      imgCount: findGeneratedImages().length,
      videoCount: findGeneratedVideos().length,
      audioCount: findGeneratedAudios().length,
    };
  })()`;
}

function modeSwitchRegexSource(mediaType = "image") {
  const type = normalizeMediaType(mediaType);
  if (type === "video") {
    return "/^(?:videos?|create\\\\s+video|text\\\\s+to\\\\s+video|frames\\\\s+to\\\\s+video|视频|影片|生视频|視訊)$/i";
  }
  if (type === "music") {
    return "/^(?:music|audio|create\\\\s+music|sound|soundtrack|音乐|音频|音樂|音訊|配乐|配樂)$/i";
  }
  return "/^(?:images?|create\\\\s+image|text\\\\s+to\\\\s+image|图片|图像|生图|圖片|圖像)$/i";
}

function subModeRegexSource(mediaType = "image", { videoMode = "", editMode = "" } = {}) {
  const type = normalizeMediaType(mediaType);
  if (type === "video") {
    if (videoMode === "frames_to_video") {
      return "/^(?:frames?\\\\s+to\\\\s+video|image\\\\s+to\\\\s+video|start\\\\s+frame|首尾帧|首帧|图生视频|圖片轉影片)$/i";
    }
    if (videoMode === "ingredients_to_video") {
      return "/^(?:ingredients?\\\\s+to\\\\s+video|reference\\\\s+to\\\\s+video|ingredients|素材生视频|多素材|成分生视频)$/i";
    }
    if (videoMode === "extend") {
      return "/^(?:extend|extend\\\\s+video|延长|视频延长|續寫)$/i";
    }
    if (videoMode === "text_to_video") {
      return "/^(?:text\\\\s+to\\\\s+video|文生视频|文字轉影片)$/i";
    }
  }
  if (type === "image" && editMode === "upscale") {
    return "/^(?:upscale|enhance|高清放大|放大)$/i";
  }
  return "";
}

function buildPrepareComposerExpression({
  aspectRatio,
  model,
  mediaType = "image",
  videoMode = "",
  editMode = "",
}) {
  const type = normalizeMediaType(mediaType);
  const subRegex = subModeRegexSource(type, { videoMode, editMode });
  const payload = JSON.stringify({
    aspectRatio: String(aspectRatio || ""),
    model: String(model || ""),
    mediaType: type,
    videoMode: String(videoMode || ""),
    editMode: String(editMode || ""),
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
    clickMatching(${modeSwitchRegexSource(type)});
    ${subRegex ? `await new Promise((r) => setTimeout(r, 120)); clickMatching(${subRegex});` : ""}
    let agentModeSwitch = null;
    if (cfg.mediaType === 'music') {
      agentModeSwitch = await ensureDeepThinkingMode();
    }
    if (cfg.aspectRatio && cfg.mediaType !== 'music') {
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
    if (!input) return { found: false, ...(agentModeSwitch ? { agentModeSwitch } : {}) };
    input.scrollIntoView({ block: 'center', inline: 'center' });
    input.focus();
    const r = input.getBoundingClientRect();
    return {
      found: true,
      tag: input.tagName,
      ...(agentModeSwitch ? { agentModeSwitch } : {}),
      x: Math.round(r.left + Math.min(r.width * 0.5, 120)),
      y: Math.round(r.top + Math.min(r.height * 0.5, 24)),
    };
  })()`;
}

function buildDismissAssetPickerOverlayExpression() {
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const hasPickerDialog = () => {
      const overlays = queryAllDeep(
        document,
        '[role="dialog"],[role="alertdialog"],[role="menu"],[class*="popover"],[class*="modal"],[class*="dialog"],[class*="overlay"],div',
      );
      return overlays.some((el) => isAssetPickerOverlayContainer(el));
    };
    const closeBtn = findAssetPickerCloseButton();
    const openBefore = Boolean(closeBtn) || hasPickerDialog();
    if (!openBefore) {
      return { hadOverlay: false, dismissed: false, stillOpen: false, method: 'none' };
    }
    let method = '';
    if (closeBtn) {
      method = 'close-button';
      try { closeBtn.click(); } catch {}
      await new Promise((r) => setTimeout(r, 260));
    }
    let stillOpen = Boolean(findAssetPickerCloseButton()) || hasPickerDialog();
    if (stillOpen) {
      method = method ? method + '+escape' : 'escape';
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
        document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
      } catch {}
      await new Promise((r) => setTimeout(r, 260));
      stillOpen = Boolean(findAssetPickerCloseButton()) || hasPickerDialog();
    }
    return {
      hadOverlay: true,
      dismissed: !stillOpen,
      stillOpen,
      method,
    };
  })()`;
}

function buildCountAttachmentsExpression() {
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const inputs = findPromptInputs();
    const primary = inputs[0] || null;
    let root = primary?.parentElement || null;
    let best = root;
    for (let d = 0; root && d < 5; d++) {
      const h = root.getBoundingClientRect().height;
      if (h > 360 || isAssetPickerOverlayContainer(root)) break;
      best = root;
      root = root.parentElement;
    }
    const scope = best || primary?.parentElement || document;
    const thumbs = queryAllDeep(scope, 'img,video,audio,[data-attachment],[class*="attachment"],[class*="ingredient"],[class*="chip"],[class*="preview"]').filter((el) => {
      if (!isVisible(el) || isInsideAssetPickerOverlay(el)) return false;
      if (el.tagName === 'IMG') {
        const src = el.currentSrc || el.src || '';
        if (!src || /googleusercontent\\.com\\/a\\//i.test(src)) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 20 && r.height >= 20 && r.width <= 320;
      }
      return /attachment|ingredient|frame|preview/i.test((el.className || '') + ' ' + (el.getAttribute('aria-label') || ''));
    });
    const removeBtns = queryAllDeep(scope, 'button,[role="button"]').filter((b) => {
      if (!isVisible(b) || isInsideAssetPickerOverlay(b)) return false;
      const meta = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).toLowerCase();
      return /remove|delete|cancel|移除|删除|取消附件|素材/.test(meta) && !/添加素材/.test(meta);
    });
    return {
      count: Math.max(thumbs.length, removeBtns.length),
      thumbs: thumbs.length,
      removeBtns: removeBtns.length,
      hasBusy: detectBusyState(),
    };
  })()`;
}

function buildLocateUploadTriggerExpression({ slot = "reference", ref = "", text = "" } = {}) {
  const payload = JSON.stringify({
    slot: String(slot || "reference").toLowerCase(),
    ref: String(ref || "").trim(),
    text: String(text || "").trim(),
  });
  return `(() => {
    ${DEEP_HELPERS_SRC}
    const cfg = ${payload};
    // Clear previous marker
    for (const old of queryAllDeep(document, '[data-agpa-flow-file-input]')) {
      try { old.removeAttribute('data-agpa-flow-file-input'); } catch {}
    }
    const fileInputs = queryAllDeep(document, 'input[type="file"]').filter((el) => !el.disabled);
    const primary = findPromptInputs()[0] || null;
    const primaryRect = primary ? primary.getBoundingClientRect() : null;
    const scoreFileInput = (el, idx) => {
      let score = 0;
      const accept = (el.getAttribute('accept') || '').toLowerCase();
      const meta = ((el.getAttribute('aria-label') || '') + ' ' + (el.name || '') + ' ' + (el.id || '')).toLowerCase();
      if (cfg.slot === 'start_frame' && /start|first|首/.test(meta)) score += 30;
      if (cfg.slot === 'end_frame' && /end|last|尾/.test(meta)) score += 30;
      if (cfg.slot === 'ingredients' && /ingredient|ref|asset|素材/.test(meta)) score += 20;
      if (cfg.slot !== 'media' && (!accept || accept.includes('image'))) score += 10;
      if (cfg.slot === 'media' && (!accept || accept.includes('audio') || accept.includes('video') || accept.includes('image'))) score += 10;
      if (cfg.slot === 'end_frame' && idx === 1) score += 12;
      if (primaryRect) {
        const pr = (el.parentElement || el).getBoundingClientRect?.();
        if (pr && pr.height > 0) {
          const dist = Math.hypot((pr.left + pr.width / 2) - (primaryRect.left + primaryRect.width / 2), (pr.top + pr.height / 2) - (primaryRect.top + primaryRect.height / 2));
          score += Math.max(0, 15 - dist / 60);
        }
      }
      return score;
    };
    let bestInput = null;
    if (fileInputs.length) {
      const ranked = fileInputs.map((el, idx) => ({ el, score: scoreFileInput(el, idx) })).sort((a, b) => b.score - a.score);
      bestInput = ranked[0].el;
      try { bestInput.setAttribute('data-agpa-flow-file-input', '1'); } catch {}
    }

    // Also locate clickable trigger button in case clicking opens a file chooser or reveals a file input
    let trigger = null;
    if (cfg.ref) {
      trigger = queryAllDeep(document, '[data-agpa-flow-ref]').find((el) => el.getAttribute('data-agpa-flow-ref') === cfg.ref) || null;
    }
    if (!trigger && cfg.text) {
      const needle = cfg.text.toLowerCase();
      trigger = queryAllDeep(document, 'button,[role="button"],[role="menuitem"]').filter(isVisible).find((b) => {
        const m = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).toLowerCase();
        return m.includes(needle);
      }) || null;
    }
    if (!trigger) {
      const slotRegex =
        cfg.slot === 'start_frame'
          ? /(?:start\\s*frame|first\\s*frame|add\\s*frame|首帧|开始帧|起始帧|添加首帧)/i
          : cfg.slot === 'end_frame'
            ? /(?:end\\s*frame|last\\s*frame|ending\\s*frame|尾帧|结束帧|添加尾帧)/i
            : cfg.slot === 'ingredients'
              ? /(?:add\\s*ingredient|ingredient|reference|add\\s*asset|添加素材|参考图|上传素材)/i
              : /(?:upload|attach|add\\s*image|add\\s*media|add\\s*file|add\\s*photo|add\\s*reference|上传|添加图片|添加附件|添加参考|^\\+$|^add$)/i;
      let localBtns = [];
      let cur = primary?.parentElement || null;
      for (let d = 0; cur && d < 6; d++) {
        if (cur.getBoundingClientRect().height > 480) break;
        const found = queryAllDeep(cur, 'button,[role="button"]').filter(isVisible);
        if (found.length) localBtns = found;
        cur = cur.parentElement;
      }
      const metaOf = (b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
      trigger = localBtns.find((b) => slotRegex.test(metaOf(b)))
        || queryAllDeep(document, 'button,[role="button"]').filter(isVisible).find((b) => slotRegex.test(metaOf(b)))
        || null;
      // Fallback: bottom-left "+" attach button inside composer
      if (!trigger && primaryRect && localBtns.length) {
        trigger = localBtns.find((b) => {
          const r = b.getBoundingClientRect();
          const m = metaOf(b);
          return r.left <= primaryRect.left + primaryRect.width * 0.45 && (m === '+' || m === 'add' || /add_photo|attach|upload|add/i.test(m) || (r.width <= 48 && r.height <= 48 && !m));
        }) || null;
      }
    }
    let triggerInfo = null;
    if (trigger) {
      try { trigger.scrollIntoView({ block: 'center', inline: 'center' }); } catch {}
      const r = trigger.getBoundingClientRect();
      triggerInfo = {
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2),
        label: ((trigger.innerText || '') + ' ' + (trigger.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim().slice(0, 60),
      };
    }
    return {
      hasFileInput: Boolean(bestInput),
      fileInputCount: fileInputs.length,
      fileInputAccept: bestInput?.getAttribute('accept') || '',
      trigger: triggerInfo,
    };
  })()`;
}

function buildInjectDataTransferFilesExpression(filePayloads, { slot = "reference" } = {}) {
  const payloadJson = JSON.stringify(
    Array.isArray(filePayloads) ? filePayloads : [],
  );
  const slotJson = JSON.stringify(String(slot || "reference"));
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const items = ${payloadJson};
    const slot = ${slotJson};
    if (!items.length) return { ok: false, error: 'noFiles' };
    const dt = new DataTransfer();
    for (const item of items) {
      const bin = atob(item.base64);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const file = new File([buf], item.name || 'asset.png', { type: item.mimeType || 'image/png', lastModified: Date.now() });
      dt.items.add(file);
    }
    const markedInput = queryAllDeep(document, 'input[type="file"][data-agpa-flow-file-input="1"]')[0]
      || queryAllDeep(document, 'input[type="file"]').filter((el) => !el.disabled)[0]
      || null;
    if (markedInput) {
      try {
        markedInput.files = dt.files;
        markedInput.dispatchEvent(new Event('input', { bubbles: true }));
        markedInput.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, method: 'dom_file_input', count: dt.files.length, slot };
      } catch {}
    }
    const input = findPromptInputs()[0] || document.body;
    try { input.focus?.(); } catch {}
    try {
      const pasteEv = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
      input.dispatchEvent(pasteEv);
    } catch {}
    try {
      const dropTarget = input?.parentElement || input || document.body;
      for (const evName of ['dragenter', 'dragover', 'drop']) {
        const ev = new DragEvent(evName, { bubbles: true, cancelable: true, dataTransfer: dt });
        dropTarget.dispatchEvent(ev);
      }
    } catch {}
    return { ok: true, method: 'dom_drop_paste', count: dt.files.length, slot };
  })()`;
}

function buildNewProjectActionExpression() {
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const beforeUrl = location.href || '';
    const onMusic = isFlowMusicHost();
    const btnText = (b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).replace(/\\s+/g, ' ').trim();
    const matchesAnyField = (b, re) => {
      const fields = [b.innerText || '', b.getAttribute('aria-label') || '', b.getAttribute('title') || '']
        .map((s) => s.replace(/\\s+/g, ' ').trim())
        .filter(Boolean);
      return fields.some((f) => f.length <= 60 && re.test(f));
    };
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200;
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 820;
    const isOnScreen = (el) => {
      if (!isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      const right = Number.isFinite(r.right) ? r.right : r.left + r.width;
      const bottom = Number.isFinite(r.bottom) ? r.bottom : r.top + r.height;
      return right > 4 && r.left < vw - 4 && bottom > 4 && r.top < vh - 4 && r.left >= -2;
    };
    if (onMusic) {
      const newMusicRe = /(?:新建侧边对话|新建側邊對話|新建对话|新建對話|发起新对话|發起新對話|新建会话|新建會話|新对话|新會話|^(?:\\+|add|edit_square|chat_add_on|compose)?\\s*new\\s+(?:side\\s+)?(?:chat|session|song|track|project)$|start\\s+new)/i;
      const findNewChatBtn = () =>
        queryAllDeep(document, 'button,[role="button"],a').filter(isOnScreen).find((b) =>
          matchesAnyField(b, newMusicRe),
        ) || null;
      let newBtn = findNewChatBtn();
      if (!newBtn) {
        // Open top-left "≡ 对话" / "Chat" / "Sessions" drawer when collapsed (new-chat button is offscreen at rect.x < 0)
        const drawerBtn = queryAllDeep(document, 'button,[role="button"]').filter(isOnScreen).find((b) => {
          const t = btnText(b);
          const r = b.getBoundingClientRect();
          return r.left >= 0 && r.left < 280 && r.top >= 0 && r.top < 110 && /(?:≡|sessions?|chats?|history|对话|對話|会话|會話|历史|侧边栏|menu|dock_to_right|left_panel)/i.test(t);
        });
        if (drawerBtn) {
          try { drawerBtn.click(); } catch {}
          await new Promise((r) => setTimeout(r, 420));
          newBtn = findNewChatBtn();
        }
      }
      if (!newBtn) return { clicked: false, site: 'flowmusic', beforeUrl, afterUrl: location.href || '' };
      try {
        try { newBtn.scrollIntoView?.({ block: 'center', inline: 'center' }); } catch {}
        newBtn.click();
        await new Promise((r) => setTimeout(r, 500));
        const afterUrl = location.href || '';
        const remainingCards = findFlowMusicTrackCards().length;
        const chatCleared = remainingCards === 0 || afterUrl !== beforeUrl;
        return { clicked: true, site: 'flowmusic', label: btnText(newBtn).slice(0, 60), beforeUrl, afterUrl, chatCleared };
      } catch (e) {
        return { clicked: false, site: 'flowmusic', beforeUrl, afterUrl: location.href || '', error: e?.message || 'clickFailed' };
      }
    }
    const newFlowRe = /(?:^(?:\\+|add)?\\s*new\\s+(?:project|chat|session)$|create\\s+new\\s+project|新建项目|新项目|新对话|新專案)/i;
    const buttons = queryAllDeep(document, 'button,[role="button"],a').filter(isVisible);
    const match = buttons.find((b) => matchesAnyField(b, newFlowRe));
    if (!match) return { clicked: false, site: 'flow', beforeUrl, afterUrl: location.href || '' };
    try {
      try { match.scrollIntoView?.({ block: 'center', inline: 'center' }); } catch {}
      match.click();
      await new Promise((r) => setTimeout(r, 450));
      return { clicked: true, site: 'flow', label: btnText(match).slice(0, 60), beforeUrl, afterUrl: location.href || '' };
    } catch (e) {
      return { clicked: false, site: 'flow', beforeUrl, afterUrl: location.href || '', error: e?.message || 'clickFailed' };
    }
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
    const disabled = Boolean(btn.disabled || btn.getAttribute('aria-disabled') === 'true');
    return {
      found: true,
      method,
      label,
      disabled,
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

function buildSubmitPromptExpression({
  prompt,
  aspectRatio,
  model,
  rawPrompt,
  mediaType = "image",
  promptMode = "rewrite",
  duration = "",
  count = 1,
  editMode = "",
  videoMode = "",
  sessionMode = "auto",
  referenceImageCount = 0,
  hasStartFrame = false,
  hasEndFrame = false,
  cameraMotion = "",
  withAudio,
  instrumental,
  lyrics = "",
  style = "",
}) {
  const type = normalizeMediaType(mediaType);
  const subRegex = subModeRegexSource(type, { videoMode, editMode });
  const finalPrompt =
    typeof rawPrompt === "string" && rawPrompt.trim()
      ? rawPrompt.trim()
      : formatFlowPrompt({
          prompt,
          aspectRatio,
          model,
          mediaType: type,
          promptMode,
          duration,
          count,
          editMode,
          videoMode,
          sessionMode,
          referenceImageCount,
          hasStartFrame,
          hasEndFrame,
          cameraMotion,
          withAudio,
          instrumental,
          lyrics,
          style,
        });
  const payload = JSON.stringify({
    prompt: finalPrompt,
    aspectRatio: String(aspectRatio || ""),
    model: String(model || ""),
    mediaType: type,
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

    clickMatching(${modeSwitchRegexSource(type)});
    ${subRegex ? `await new Promise((r) => setTimeout(r, 120)); clickMatching(${subRegex});` : ""}
    if (cfg.mediaType === 'music') {
      await ensureDeepThinkingMode();
    }
    await new Promise((r) => setTimeout(r, 200));

    if (cfg.aspectRatio && cfg.mediaType !== 'music') {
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
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".aac")) return "audio/aac";
  return "";
}

function buildExtractImagesExpression(
  baselineList,
  maxCount = 4,
  {
    targetMime = "",
    imageIndex = null,
    deferIfBusy = false,
    minExpectedCount = 1,
  } = {},
) {
  const baselineJson = JSON.stringify(baselineList || []);
  const targetMimeJson = JSON.stringify(String(targetMime || ""));
  const pickedIndex =
    Number.isInteger(imageIndex) && imageIndex >= 0 ? imageIndex : -1;
  const limit = Math.max(1, Math.min(4, Number(maxCount) || 4));
  const minExpected = Math.max(1, Math.min(4, Number(minExpectedCount) || 1));
  const deferFlag = Boolean(deferIfBusy);
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const baseline = new Set(${baselineJson});
    const targetMime = ${targetMimeJson};
    const alertNode = queryAllDeep(document, '[role="alert"],[aria-live="assertive"],[class*="toast"],[class*="snackbar"]')
      .find((n) => isVisible(n) && /(?:error|failed|limit|quota|credits|recaptcha|policy|unable|violat|失败|额度|限制|验证)/i.test(n.innerText || ''));
    const alertText = alertNode ? (alertNode.innerText || '').trim().slice(0, 240) : '';

    const isFreshImg = (img) => {
      const src = img.currentSrc || img.src || '';
      if (!src) return false;
      const key = normalizeImageDedupKey(src);
      return !baseline.has(src) && (!key || !baseline.has(key));
    };
    const rawFreshNodes = queryAllDeep(document, 'img').filter((img) => {
      const src = img.currentSrc || img.src || '';
      if (!src || !img.complete || img.naturalWidth < 256 || img.naturalHeight < 256) return false;
      if (/googleusercontent\\.com\\/a\\//i.test(src)) return false;
      return isFreshImg(img);
    });
    const generatedImgs = findGeneratedImages();
    const freshImgs = generatedImgs.filter(isFreshImg);
    const hasBusy = detectBusyState();
    const hasProgress = detectGenerationProgress();
    const inp = findPromptInputs()[0] || null;
    const textVal = inp
      ? ((inp.tagName === 'TEXTAREA' || inp.tagName === 'INPUT') ? (inp.value || '') : (inp.innerText || inp.textContent || ''))
      : '';
    const approval = detectCreditApproval();
    if (approval.needed) {
      return {
        found: false,
        creditApproval: {
          needed: true,
          prompt: approval.prompt,
        },
        alertText,
        imgCount: generatedImgs.length,
        rawFreshCount: rawFreshNodes.length,
        uniqueFreshCount: freshImgs.length,
        composerTextLen: textVal.trim().length,
        hasBusy,
        hasProgress,
        feedbackCount: countAssistantFeedback(),
      };
    }
    if (!freshImgs.length) {
      const turns = inspectAssistantTurns();
      return {
        found: false,
        alertText,
        imgCount: generatedImgs.length,
        rawFreshCount: rawFreshNodes.length,
        uniqueFreshCount: 0,
        composerTextLen: textVal.trim().length,
        hasBusy,
        hasProgress,
        feedbackCount: countAssistantFeedback(),
        assistantTurnCount: turns.assistantTurnCount,
        chatTextLen: turns.chatTextLen,
        latestAssistantText: turns.latestAssistantText,
      };
    }
    if (${pickedIndex} < 0 && ${deferFlag} && (hasBusy || hasProgress || freshImgs.length < ${minExpected})) {
      return {
        found: false,
        deferred: true,
        alertText,
        imgCount: generatedImgs.length,
        rawFreshCount: rawFreshNodes.length,
        uniqueFreshCount: freshImgs.length,
        composerTextLen: textVal.trim().length,
        hasBusy,
        hasProgress,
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
      await new Promise((r) => setTimeout(r, 320));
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
    return {
      found: images.length > 0,
      images,
      pageUrl: String(location.href || ''),
      alertText,
      imgCount: generatedImgs.length,
      rawFreshCount: rawFreshNodes.length,
      uniqueFreshCount: freshImgs.length,
      hasBusy,
      hasProgress,
    };
  })()`;
}

function buildExtractMediaExpression(
  mediaType = "image",
  baselineList = [],
  {
    targetMime = "",
    mediaIndex = null,
    maxBytes = 48 * 1024 * 1024,
    knownCardCount = 0,
    knownCardSigs = [],
    knownLibraryTopSig = "",
    knownPlayerTitle = "",
    trySwitchIfBusyEnded = false,
    requireIdle = false,
  } = {},
) {
  const type = normalizeMediaType(mediaType);
  if (type === "image") {
    return buildExtractImagesExpression(baselineList, 1, {
      targetMime,
      imageIndex: mediaIndex,
    });
  }
  const baselineJson = JSON.stringify(baselineList || []);
  const typeJson = JSON.stringify(type);
  const pickedIndex =
    Number.isInteger(mediaIndex) && mediaIndex >= 0 ? mediaIndex : -1;
  const knownCards = Math.max(0, Number(knownCardCount) || 0);
  const knownCardSigsJson = JSON.stringify(
    Array.isArray(knownCardSigs) ? knownCardSigs.filter((s) => typeof s === "string" && s) : [],
  );
  const knownLibTopJson = JSON.stringify(String(knownLibraryTopSig || ""));
  const knownPlayerTitleJson = JSON.stringify(String(knownPlayerTitle || "").trim().toLowerCase());
  const trySwitchOnIdle = Boolean(trySwitchIfBusyEnded);
  const mustBeIdle = Boolean(requireIdle);
  const byteCap = Math.max(
    1024 * 1024,
    Math.min(64 * 1024 * 1024, Number(maxBytes) || 48 * 1024 * 1024),
  );
  return `(async () => {
    ${DEEP_HELPERS_SRC}
    const baseline = new Set(${baselineJson});
    const mediaType = ${typeJson};
    const alertNode = queryAllDeep(document, '[role="alert"],[aria-live="assertive"],[class*="toast"],[class*="snackbar"]')
      .find((n) => isVisible(n) && /(?:error|failed|limit|quota|credits|recaptcha|policy|unable|violat|失败|额度|限制|验证)/i.test(n.innerText || ''));
    const alertText = alertNode ? (alertNode.innerText || '').trim().slice(0, 240) : '';

    const approval = detectCreditApproval();
    if (approval.needed) {
      return {
        found: false,
        creditApproval: {
          needed: true,
          prompt: approval.prompt,
        },
        alertText,
        mediaCount: 0,
        hasBusy: detectBusyState(),
        hasProgress: detectGenerationProgress(),
        feedbackCount: countAssistantFeedback(),
      };
    }

    const busyNow = detectBusyState();
    const progressNow = detectGenerationProgress();
    if (${mustBeIdle} && (busyNow || progressNow)) {
      const inp = findPromptInputs()[0] || null;
      const textVal = inp
        ? ((inp.tagName === 'TEXTAREA' || inp.tagName === 'INPUT') ? (inp.value || '') : (inp.innerText || inp.textContent || ''))
        : '';
      const turns = inspectAssistantTurns();
      return {
        found: false,
        deferred: true,
        alertText,
        mediaCount: 0,
        composerTextLen: textVal.trim().length,
        hasBusy: busyNow,
        hasProgress: progressNow,
        feedbackCount: countAssistantFeedback(),
        assistantTurnCount: turns.assistantTurnCount,
        chatTextLen: turns.chatTextLen,
        latestAssistantText: turns.latestAssistantText,
      };
    }

    let allMedia = mediaType === 'video' ? findGeneratedVideos() : findGeneratedAudios();
    let freshMedia = allMedia.filter((el) => {
      const src = resolveMediaSrc(el);
      return src && !baseline.has(src);
    });
    let openedThumbCard = false;
    let selectedTrackTitle = '';
    let hasNewMusicCard = false;
    let currentTrackCardCount = 0;
    let currentLibraryTopSig = '';
    if (mediaType === 'music') {
      const cards = findFlowMusicTrackCards();
      const libEntries = findFlowMusicLibraryEntries();
      const libTop = libEntries[0] || null;
      const knownSigSet = new Set(${knownCardSigsJson});
      const knownLibTop = ${knownLibTopJson};
      const knownPlayerLower = ${knownPlayerTitleJson};
      currentTrackCardCount = cards.length;
      currentLibraryTopSig = libTop?.signature || '';
      const freshCards = cards.filter((c) => !c.signature || !knownSigSet.has(c.signature));
      const freshLibEntry =
        libEntries.find((e) => {
          if (knownLibTop && e.signature === knownLibTop) return false;
          if (knownPlayerLower && (e.title || '').trim().toLowerCase() === knownPlayerLower) return false;
          return true;
        }) || (libTop && libTop.signature !== knownLibTop ? libTop : null);
      hasNewMusicCard =
        cards.length > ${knownCards} ||
        freshCards.length > 0 ||
        (Boolean(currentLibraryTopSig) && currentLibraryTopSig !== knownLibTop);
      const shouldTrySwitch =
        hasNewMusicCard ||
        (${trySwitchOnIdle} && (cards.length > 0 || Boolean(freshLibEntry))) ||
        (${pickedIndex} >= 0 && ${pickedIndex} < cards.length);
      if (!freshMedia.length && shouldTrySwitch) {
        // On flowmusic.app, both new side-chat sessions (?side=1) and same-session refines may leave
        // the global bottom <audio> on the previous track until a chat track card or Library top row is clicked.
        const cardPool = freshCards.length ? freshCards : cards;
        const inViewCards = cardPool.filter((c) => c.inViewport);
        const preferredPool = inViewCards.length ? inViewCards : cardPool;
        const pickedCard =
          ${pickedIndex} >= 0 && ${pickedIndex} < cards.length
            ? cards[${pickedIndex}]
            : preferredPool.length
              ? preferredPool[preferredPool.length - 1]
              : null;
        const clickTargets = [];
        const addedEls = new Set();
        const addClickTarget = (el, title) => {
          if (!el || addedEls.has(el)) return;
          addedEls.add(el);
          clickTargets.push({ el, title: title || '' });
        };
        if (pickedCard) {
          addClickTarget(pickedCard.playBtn, pickedCard.title);
          addClickTarget(pickedCard.coverImg, pickedCard.title);
          addClickTarget(pickedCard.card, pickedCard.title);
        }
        const libCandidate = freshLibEntry || libTop;
        if (libCandidate) {
          addClickTarget(libCandidate.playBtn, libCandidate.title);
          addClickTarget(libCandidate.coverImg, libCandidate.title);
          addClickTarget(libCandidate.clickTarget, libCandidate.title);
          addClickTarget(libCandidate.node, libCandidate.title);
        }
        for (let attempt = 0; attempt < Math.min(clickTargets.length, 4) && !freshMedia.length; attempt++) {
          const tgt = clickTargets[attempt];
          openedThumbCard = true;
          if (!selectedTrackTitle && tgt.title) selectedTrackTitle = tgt.title;
          try {
            tgt.el.scrollIntoView?.({ block: 'center', inline: 'center' });
          } catch {}
          try {
            tgt.el.click?.();
          } catch {}
          const waitEnd = Date.now() + 1500;
          while (Date.now() < waitEnd) {
            await new Promise((r) => setTimeout(r, 250));
            allMedia = findGeneratedAudios();
            freshMedia = allMedia.filter((el) => {
              const src = resolveMediaSrc(el);
              return src && !baseline.has(src);
            });
            if (freshMedia.length) break;
          }
        }
      }
    }
    if (!freshMedia.length && mediaType === 'video') {
      const thumbCards = findVideoThumbnailCards();
      const freshThumbs = thumbCards.filter(
        (c) => !baseline.has(c.src) && !baseline.has('vthumb:' + c.key),
      );
      const candidateThumb =
        freshThumbs.length > 0
          ? (${pickedIndex} >= 0 && ${pickedIndex} < freshThumbs.length
              ? freshThumbs[${pickedIndex}]
              : freshThumbs[freshThumbs.length - 1])
          : null;
      if (candidateThumb) {
        openedThumbCard = true;
        try {
          candidateThumb.card.scrollIntoView({ block: 'center', inline: 'center' });
          candidateThumb.card.click();
          if (candidateThumb.img && candidateThumb.img !== candidateThumb.card) {
            candidateThumb.img.click();
          }
        } catch {}
        const waitEnd = Date.now() + 5000;
        while (Date.now() < waitEnd) {
          await new Promise((r) => setTimeout(r, 250));
          allMedia = findGeneratedVideos();
          freshMedia = allMedia.filter((el) => {
            const src = resolveMediaSrc(el);
            return src && !baseline.has(src);
          });
          if (freshMedia.length) break;
        }
      }
    }
    if (!freshMedia.length) {
      const inp = findPromptInputs()[0] || null;
      const textVal = inp
        ? ((inp.tagName === 'TEXTAREA' || inp.tagName === 'INPUT') ? (inp.value || '') : (inp.innerText || inp.textContent || ''))
        : '';
      const turns = inspectAssistantTurns();
      return {
        found: false,
        alertText,
        mediaCount: allMedia.length,
        openedThumbCard,
        hasNewMusicCard,
        trackCardCount: currentTrackCardCount,
        ...(currentLibraryTopSig ? { libraryTopSig: currentLibraryTopSig } : {}),
        composerTextLen: textVal.trim().length,
        hasBusy: detectBusyState(),
        hasProgress: detectGenerationProgress(),
        feedbackCount: countAssistantFeedback(),
        assistantTurnCount: turns.assistantTurnCount,
        chatTextLen: turns.chatTextLen,
        latestAssistantText: turns.latestAssistantText,
      };
    }

    const blobToBase64 = (blob) => new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result || '');
        const idx = s.indexOf('base64,');
        resolve(idx >= 0 ? s.slice(idx + 7) : '');
      };
      fr.onerror = () => reject(Error('readFailed'));
      fr.readAsDataURL(blob);
    });

    const target = (${pickedIndex} >= 0 && ${pickedIndex} < freshMedia.length)
      ? freshMedia[${pickedIndex}]
      : freshMedia[freshMedia.length - 1];
    const src = resolveMediaSrc(target);
    const defaultMime = mediaType === 'video' ? 'video/mp4' : 'audio/mpeg';
    // Wait briefly for newly-mounted <video>/<audio> metadata (videoWidth/videoHeight/duration)
    const needMetaWait = () =>
      (mediaType === 'video' && (!Number(target.videoWidth || 0) || !Number.isFinite(target.duration))) ||
      (mediaType === 'music' && !Number.isFinite(target.duration));
    if (needMetaWait()) {
      const metaDeadline = Date.now() + 1800;
      while (Date.now() < metaDeadline && needMetaWait()) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    const metaDuration =
      Number.isFinite(target.duration) && target.duration > 0
        ? Math.round(target.duration * 10) / 10
        : undefined;
    const metaWidth = Number(target.videoWidth || 0) || undefined;
    const metaHeight = Number(target.videoHeight || 0) || undefined;
    for (const el of queryAllDeep(document, 'audio,video')) {
      try { el.pause?.(); } catch {}
    }
    const items = [];
    let tooLarge = false;
    let fetchError = '';
    try {
      const resp = await fetch(src, { credentials: 'include' });
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob && blob.size > 0) {
          if (blob.size > ${byteCap}) {
            tooLarge = true;
          } else {
            const base64 = await blobToBase64(blob);
            if (base64) {
              const ct = (blob.type || resp.headers.get('content-type') || defaultMime).split(';')[0].trim();
              items.push({
                mimeType: ct || defaultMime,
                base64,
                bytes: blob.size,
                duration: metaDuration,
                width: metaWidth,
                height: metaHeight,
              });
            }
          }
        } else {
          fetchError = 'emptyBlob';
        }
      } else {
        fetchError = 'http_' + resp.status;
      }
    } catch (err) {
      fetchError = (err && err.message) ? String(err.message).slice(0, 160) : 'fetchFailed';
    }

    const isHttpUrl = /^https?:\\/\\//i.test(src);
    const needsHostDownload = items.length === 0 && isHttpUrl;
    const trackTitle =
      mediaType === 'music'
        ? (selectedTrackTitle || getFlowMusicPlayerTitle() || '')
        : '';

    return {
      found: items.length > 0 || needsHostDownload,
      needsHostDownload,
      media: items,
      mediaType,
      mimeType: defaultMime,
      pageUrl: String(location.href || ''),
      ...(trackTitle ? { trackTitle } : {}),
      ...(metaWidth ? { width: metaWidth } : {}),
      ...(metaHeight ? { height: metaHeight } : {}),
      ...(metaDuration ? { duration: metaDuration } : {}),
      tooLarge,
      ...(fetchError ? { fetchError } : {}),
      downloadUrl: src,
      alertText,
      mediaCount: allMedia.length,
    };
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
    const rawEls = [...queryAllDeep(document, interactiveSel).filter(isVisible), ...findAgentModeOptionCards()];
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

    const approvalInfo = detectCreditApproval();
    const approvalElSet = new Set(
      [approvalInfo.approveBtn, approvalInfo.approveAlwaysBtn, approvalInfo.rejectBtn].filter(Boolean),
    );
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200;
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 820;

    // Collect qualified candidates first, then prioritize with zone-aware budgets:
    //   Tier 0: composer controls + active credit approval buttons
    //   Tier 1 (chat): viewport-visible elements in the chat pane (prefer latest/bottom items)
    //   Tier 2 (chrome): bottom global player bar & top header controls
    //   Tier 3 (library top): on flowmusic.app, top-most Library items sorted by ascending y (Today's newest tracks first!)
    //   Tier 4: remaining viewport-visible elements -> off-viewport elements if quota remains
    const onMusicSite = isFlowMusicHost();
    const chatBounds = onMusicSite ? getFlowMusicChatBounds() : null;
    const tier0 = [];
    const tierChat = [];
    const tierChrome = [];
    const tierLib = [];
    const tierViewportOther = [];
    const tierOffscreen = [];
    let domOrder = 0;
    for (const el of dedup) {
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
      const right = Number.isFinite(r.right) ? r.right : r.left + r.width;
      const bottom = Number.isFinite(r.bottom) ? r.bottom : r.top + r.height;
      const inViewport = bottom > 0 && r.top < vh && right > 0 && r.left < vw;
      const entry = {
        el,
        r,
        text,
        ariaLabel,
        placeholder,
        titleAttr,
        role,
        tag,
        inComposer,
        inViewport,
        order: domOrder++,
      };
      if (inComposer || approvalElSet.has(el)) {
        tier0.push(entry);
      } else if (!inViewport) {
        tierOffscreen.push(entry);
      } else if (onMusicSite) {
        const isBottomPlayer = r.top >= vh - 110;
        const isTopHeader = r.top < 64;
        const centerX = r.left + r.width / 2;
        const inChatCol = chatBounds?.known
          ? centerX >= chatBounds.left && centerX <= chatBounds.right
          : centerX < vw * 0.52;
        if (isBottomPlayer || isTopHeader) {
          tierChrome.push(entry);
        } else if (inChatCol) {
          tierChat.push(entry);
        } else {
          tierLib.push(entry);
        }
      } else {
        tierViewportOther.push(entry);
      }
    }

    const picked = [];
    const pickedSet = new Set();
    const takeFrom = (arr, limit, preferTail) => {
      if (limit <= 0 || !arr.length) return;
      const avail = arr.filter((it) => !pickedSet.has(it));
      if (!avail.length) return;
      const slice = avail.length <= limit ? avail : (preferTail ? avail.slice(avail.length - limit) : avail.slice(0, limit));
      for (const it of slice) {
        pickedSet.add(it);
        picked.push(it);
      }
    };
    takeFrom(tier0, ${cap}, false);
    if (onMusicSite) {
      const chatBudget = Math.max(12, Math.floor(${cap} * 0.42));
      const chromeBudget = Math.min(14, Math.max(6, Math.floor(${cap} * 0.22)));
      const libTopBudget = Math.max(12, Math.floor(${cap} * 0.30));
      takeFrom(tierChat, Math.min(chatBudget, ${cap} - picked.length), true);
      takeFrom(tierChrome, Math.min(chromeBudget, ${cap} - picked.length), false);
      // Sort Library viewport items top-down so Today's newest 2-3 tracks always come before older bottom rows
      tierLib.sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
      takeFrom(tierLib, Math.min(libTopBudget, ${cap} - picked.length), false);
      takeFrom(tierChat, ${cap} - picked.length, true);
      takeFrom(tierChrome, ${cap} - picked.length, false);
      takeFrom(tierLib, ${cap} - picked.length, false);
    } else {
      takeFrom(tierViewportOther, ${cap} - picked.length, true);
    }
    takeFrom(tierOffscreen, ${cap} - picked.length, true);
    picked.sort((a, b) => a.order - b.order);

    const elements = [];
    let refCounter = 0;
    for (const entry of picked) {
      const { el, r, text, ariaLabel, placeholder, titleAttr, role, tag, inComposer } = entry;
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

    const media = [];
    findGeneratedVideos().slice(0, 8).forEach((vid, index) => {
      const src = resolveMediaSrc(vid);
      media.push({
        type: 'video',
        index,
        width: vid.videoWidth || 0,
        height: vid.videoHeight || 0,
        duration: Number.isFinite(vid.duration) ? Math.round(vid.duration * 10) / 10 : null,
        srcPreview: src.slice(0, 120),
      });
    });
    findGeneratedAudios().slice(0, 8).forEach((aud, index) => {
      const src = resolveMediaSrc(aud);
      media.push({
        type: 'audio',
        index,
        duration: Number.isFinite(aud.duration) ? Math.round(aud.duration * 10) / 10 : null,
        srcPreview: src.slice(0, 120),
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

    const activeModes = elements
      .filter((el) => el.selected && (el.text || el.ariaLabel))
      .map((el) => el.text || el.ariaLabel)
      .slice(0, 8);

    const fileInputs = queryAllDeep(document, 'input[type="file"]')
      .slice(0, 8)
      .map((el, index) => ({
        index,
        accept: (el.getAttribute('accept') || '').slice(0, 80),
        multiple: Boolean(el.multiple),
        disabled: Boolean(el.disabled),
      }));

    const creditRe = /(?:\\b\\d[\\d,.]*\\s*(?:credits?|cr)\\b|(?:剩余|可用)?(?:积分|点数|點數|クレジット)\\s*[:：]?\\s*\\d[\\d,.]*)/i;
    const summaryNoiseRe = /(?:摘要|summary|张图片|个视频|images?|videos?|·\\s*0\\s*cr)/i;
    let credits = '';
    const headerCandidates = queryAllDeep(document, 'header,nav,[role="banner"],[class*="header"],[class*="credit"],[class*="balance"],button,[role="button"]').filter(isVisible);
    for (const el of headerCandidates) {
      const r = el.getBoundingClientRect();
      if (r.top > 160 && !/credit|balance|点数|积分/i.test((el.className || '') + ' ' + (el.getAttribute('aria-label') || ''))) continue;
      const txt = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim();
      if (!txt || txt.length > 80 || summaryNoiseRe.test(txt)) continue;
      const m = txt.match(creditRe);
      if (m) {
        credits = m[0].trim();
        break;
      }
    }

    const creditApproval = approvalInfo.needed
      ? {
          needed: true,
          approvalPrompt: approvalInfo.prompt,
          approveRef: approvalInfo.approveBtn?.getAttribute?.('data-agpa-flow-ref') || '',
          ...(approvalInfo.approveAlwaysBtn?.getAttribute?.('data-agpa-flow-ref')
            ? { approveAlwaysRef: approvalInfo.approveAlwaysBtn.getAttribute('data-agpa-flow-ref') }
            : {}),
          rejectRef: approvalInfo.rejectBtn?.getAttribute?.('data-agpa-flow-ref') || '',
        }
      : null;

    const attachmentCount = composerRoot
      ? queryAllDeep(composerRoot, 'img,video,audio').filter((el) => {
          if (!isVisible(el)) return false;
          if (el.tagName === 'IMG') {
            const src = el.currentSrc || el.src || '';
            if (!src || /googleusercontent\\.com\\/a\\//i.test(src)) return false;
            const r = el.getBoundingClientRect();
            return r.width >= 20 && r.height >= 20 && r.width <= 320;
          }
          return true;
        }).length
      : 0;

    const textSnippet =
      bodyText.length <= 1400
        ? bodyText
        : bodyText.slice(0, 300) + '\\n...\\n' + bodyText.slice(bodyText.length - 1100);

    return {
      url,
      title,
      state,
      hasBusy: detectBusyState(),
      ...(credits ? { credits } : {}),
      ...(creditApproval ? { creditApproval } : {}),
      activeModes,
      fileInputs,
      attachmentCount,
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
      media,
      alerts,
      textSnippet,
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

function buildDomActExpression({
  action = "",
  ref = "",
  text = "",
  value = "",
  key = "",
  scrollDirection = "down",
  scrollAmount = 500,
} = {}) {
  const payload = JSON.stringify({
    action: String(action || ""),
    ref: String(ref || "").trim(),
    text: String(text || "").trim(),
    value: String(value || ""),
    key: String(key || "").trim(),
    scrollDirection: String(scrollDirection || "down").toLowerCase(),
    scrollAmount: Math.max(50, Math.min(4000, Number(scrollAmount) || 500)),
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
    if (cfg.action === 'scroll') {
      const container = target || document.scrollingElement || document.documentElement || document.body;
      if (cfg.scrollDirection === 'top') {
        if (container === document.scrollingElement || container === document.documentElement || container === document.body) {
          window.scrollTo({ top: 0, behavior: 'instant' });
        } else {
          container.scrollTop = 0;
        }
      } else if (cfg.scrollDirection === 'bottom') {
        const maxY = container.scrollHeight || 99999;
        if (container === document.scrollingElement || container === document.documentElement || container === document.body) {
          window.scrollTo({ top: maxY, behavior: 'instant' });
        } else {
          container.scrollTop = maxY;
        }
      } else {
        const delta = cfg.scrollDirection === 'up' ? -cfg.scrollAmount : cfg.scrollAmount;
        if (container === document.scrollingElement || container === document.documentElement || container === document.body) {
          window.scrollBy({ top: delta, behavior: 'instant' });
        } else {
          container.scrollTop += delta;
        }
      }
      return {
        ok: true,
        action: 'scroll',
        direction: cfg.scrollDirection,
        scrollTop: Math.round(container.scrollTop || window.scrollY || 0),
      };
    }
    return { ok: false, error: 'unsupportedAction' };
  })()`;
}

module.exports = {
  FLOW_URL,
  FLOW_MUSIC_URL,
  NEEDS_SIGN_IN_MESSAGE,
  ALLOWED_IMAGE_EDIT_MODES,
  ALLOWED_VIDEO_MODES,
  ALLOWED_SESSION_MODES,
  normalizeMediaType,
  normalizeImageEditMode,
  normalizeVideoMode,
  normalizeSessionMode,
  normalizeImageCount,
  hasExplicitImageCount,
  formatFlowPrompt,
  buildAutoNudgePrompt,
  targetMimeForPath,
  buildInspectExpression,
  buildClickNewProjectExpression,
  buildDismissBenignOverlaysExpression,
  buildDismissAssetPickerOverlayExpression,
  buildNewProjectActionExpression,
  buildSnapshotImagesExpression,
  buildSnapshotMediaExpression,
  buildSnapshotMusicContextExpression,
  buildSnapshotTurnStateExpression,
  buildClearComposerExpression,
  buildPrepareComposerExpression,
  buildCountAttachmentsExpression,
  buildLocateUploadTriggerExpression,
  buildInjectDataTransferFilesExpression,
  buildLocateSubmitButtonExpression,
  buildClickSubmitButtonExpression,
  buildSubmitPromptExpression,
  buildExtractImagesExpression,
  buildExtractMediaExpression,
  buildInteractiveSnapshotExpression,
  buildResolveTargetExpression,
  buildDomActExpression,
};
