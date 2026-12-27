/* Host-owned identity outside the guest. Remote pages cannot hide this strip.
 * Navigation remains available for Google and enterprise/federated sign-in.
 * This controller adopts existing guests, preserving their sessions and drafts.
 */
(() => {
  "use strict";
  const VERSION = "1.1.8";
  if (globalThis.__AGGeminiOrigin?.version === VERSION) return;
  globalThis.__AGGeminiOrigin?.destroy();
  const classify = globalThis.__AGPAClassifyGuestURL;
  delete globalThis.__AGPAClassifyGuestURL;
  const i18n = globalThis.__AGPAI18n;
  let guest = null,
    dialog = null,
    removers = [],
    stopped = false;
  let identity = classify(null);
  let pageTitle = "";
  let conversationTitle = "";
  function cleanGeminiTitle(raw) {
    if (typeof raw !== "string") return "";
    let s = raw.replace(/\s+/g, " ").trim();
    if (!s || /^https?:\/\//i.test(s)) return "";
    s = s
      .replace(/^(?:Google\s+)?Gemini\s*[-–—|·:]\s*/i, "")
      .replace(/\s*[-–—|·:]\s*(?:Google\s+)?Gemini$/i, "")
      .trim();
    if (!s || /^(?:Google\s+)?Gemini$/i.test(s)) return "";
    return s.length > 160 ? `${s.slice(0, 159)}…` : s;
  }
  function activeConversationTitle() {
    if (!identity.trusted) return "";
    return conversationTitle || pageTitle || "";
  }
  const strip = document.createElement("div");
  strip.className = "agpa-guest-identity";
  strip.setAttribute("role", "status");
  strip.setAttribute("data-agpa-guest-identity", "");
  const label = document.createElement("strong"),
    origin = document.createElement("span"),
    back = document.createElement("button"),
    native = document.createElement("button");
  origin.className = "agpa-guest-origin";
  back.type = "button";
  native.type = "button";
  native.textContent = "Antigravity";
  strip.append(label, origin, back, native);
  const editMenu = document.createElement("div");
  editMenu.className = "agpa-guest-edit-menu";
  editMenu.setAttribute("popover", "manual");
  editMenu.setAttribute("role", "menu");
  const style = document.createElement("style");
  style.textContent = `
    .agpa-guest-identity{display:flex;align-items:center;flex-wrap:wrap;gap:12px;flex:none;min-height:44px;padding:7px 14px;box-sizing:border-box;border-bottom:1px solid var(--border,#444);background:var(--background,#171717);color:var(--foreground,#eee);font-family:inherit;font-size:12px;-webkit-app-region:no-drag}
    .agpa-gemini:has(>.agpa-guest-identity:not([hidden]))>.agpa-gemini-fallback{display:none!important}
    .agpa-guest-identity[hidden]{display:none!important}.agpa-guest-identity strong{flex:none;font-weight:500}.agpa-guest-origin{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:ltr;unicode-bidi:isolate}
    .agpa-guest-identity button{flex:none;border:1px solid var(--border,#444);border-radius:8px;background:transparent;color:inherit;padding:6px 10px;font:inherit;cursor:pointer}.agpa-guest-identity button:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}`;
  style.textContent += `
    .agpa-guest-edit-menu{position:fixed;inset:auto;margin:0;min-width:145px;padding:4px;box-sizing:border-box;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:10px;background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);font:inherit;box-shadow:0 8px 24px rgba(0,0,0,.14)}
    .agpa-guest-edit-menu button{display:flex;align-items:center;gap:9px;width:100%;padding:6px 12px;border:0;border-radius:5px;text-align:start;background:none;color:inherit;font:inherit}
    .agpa-guest-edit-menu svg{width:15px;height:15px;flex:none;opacity:.8}
    .agpa-guest-edit-menu button:is(:hover,:focus-visible){background:var(--accent,#383838);outline:none}`;
  document.head.append(style);
  function closeEditMenu(restoreFocus = false) {
    if (!editMenu.matches(":popover-open")) return;
    editMenu.hidePopover();
    editMenu.replaceChildren();
    guest?.setMenuOpen?.(false);
    if (restoreFocus && dialog?.open) guest?.focus();
  }
  const editIcons = {
    saveImage: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
    cut: "M6 6m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M6 18m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M8 8l12 12M8 16 20 4",
    copy: "M8 8h12v12H8zM16 5V4H4v12h1",
    paste: "M8 5H5v15h14V5h-3M8 3h8v4H8zM8 11h8m-8 4h6",
    selectAll: "M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4m4-7h8m-8 3h8m-8 3h8",
  };
  function openEditMenu(event) {
    if (!dialog?.open || !event.params) return;
    const { editFlags = {}, isEditable, x, y } = event.params;
    const image = event.params.mediaType === "image" && event.params.srcURL;
    const canSave =
      image &&
      identity.trusted &&
      typeof globalThis.electronNative?.downloadWebviewImage === "function" &&
      /^(https?:\/\/|blob:https:\/\/gemini\.google\.com\/|data:image\/)/i.test(
        image,
      );
    const commands = [
      ["Save image", "saveImage", canSave],
      ["Cut", "cut", isEditable && editFlags.canCut],
      ["Copy", "copy", editFlags.canCopy],
      ["Paste", "paste", isEditable],
      ["Select all", "selectAll", editFlags.canSelectAll],
    ];
    closeEditMenu();
    editMenu.replaceChildren();
    for (const [label, command, enabled] of commands) {
      if (
        !enabled ||
        (command !== "saveImage" && typeof guest[command] !== "function")
      )
        continue;
      const item = document.createElement("button");
      item.type = "button";
      item.setAttribute("role", "menuitem");
      const icon = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
      );
      for (const [key, value] of Object.entries({
        viewBox: "0 0 24 24",
        "aria-hidden": "true",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.65",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }))
        icon.setAttribute(key, value);
      const path = document.createElementNS(icon.namespaceURI, "path");
      path.setAttribute("d", editIcons[command]);
      icon.append(path);
      item.append(icon, i18n.t(label));
      item.onclick = () => {
        if (!dialog?.open || !guest?.isConnected) return;
        const target = guest;
        closeEditMenu(true);
        if (command === "saveImage") {
          const wc = target.getWebContentsId?.();
          if (wc) {
            Promise.resolve(
              globalThis.electronNative?.downloadWebviewImage?.(wc, image),
            )
              .then((ok) => {
                if (ok === false)
                  target.dispatchEvent(new Event("agpa-image-download-failed"));
              })
              .catch(() =>
                target.dispatchEvent(new Event("agpa-image-download-failed")),
              );
          }
          return;
        }
        target[command]();
      };
      editMenu.append(item);
    }
    if (!editMenu.childElementCount) return;
    guest?.setMenuOpen?.(true);
    editMenu.showPopover();
    const bounds = guest.getBoundingClientRect();
    editMenu.style.left = `${Math.max(0, Math.min(bounds.left + (x || 0), innerWidth - editMenu.offsetWidth))}px`;
    editMenu.style.top = `${Math.max(0, Math.min(bounds.top + (y || 0), innerHeight - editMenu.offsetHeight))}px`;
    editMenu.firstElementChild.focus({ preventScroll: true });
  }
  editMenu.addEventListener("keydown", (event) => {
    const items = [...editMenu.children];
    const index = items.indexOf(document.activeElement);
    if (event.key === "Escape" || event.key === "Tab") closeEditMenu(true);
    else if (event.key === "ArrowDown")
      items[(index + 1) % items.length].focus();
    else if (event.key === "ArrowUp")
      items[(index - 1 + items.length) % items.length].focus();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  const dismissOutside = (event) => {
    if (!editMenu.contains(event.target)) closeEditMenu();
  };
  document.addEventListener("pointerdown", dismissOutside, true);
  const forwardEditShortcut = (event) => {
    if (
      !dialog?.open ||
      document.activeElement !== guest ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey === event.metaKey
    )
      return;
    const method = { x: "cut", c: "copy", v: "paste", a: "selectAll" }[
      event.key.toLowerCase()
    ];
    if (!method || typeof guest[method] !== "function") return;
    event.preventDefault();
    event.stopPropagation();
    guest[method]();
  };
  document.addEventListener("keydown", forwardEditShortcut, true);
  function paint() {
    strip.hidden = identity.trusted;
    label.textContent = i18n.t(identity.label);
    origin.textContent = identity.origin || i18n.t("Origin unavailable");
    origin.title = identity.origin;
    back.textContent = i18n.t("Return to Gemini");
    native.setAttribute("aria-label", i18n.t("Return to Antigravity"));
    const name = `${i18n.t(identity.label)}${identity.origin ? ` — ${identity.origin}` : ""}`;
    guest?.setAttribute("aria-label", name);
    dialog?.setAttribute("aria-label", name);
    // Consumers use this same identity for the native window and menu title.
    document.dispatchEvent(new Event("agpa:guest-identity"));
  }
  function read() {
    if (!guest) return;
    let url;
    try {
      url = guest.getURL();
    } catch {
      /* Guest may not be attached yet. */
    }
    const nextIdentity = classify(url);
    if (!nextIdentity.trusted) {
      pageTitle = "";
      conversationTitle = "";
    } else {
      try {
        pageTitle = cleanGeminiTitle(guest.getTitle?.());
      } catch {}
    }
    identity = nextIdentity;
    paint();
  }
  function detach() {
    closeEditMenu();
    editMenu.remove();
    for (const remove of removers) remove();
    removers = [];
    guest = null;
    dialog = null;
    strip.remove();
    identity = classify(null);
    pageTitle = "";
    conversationTitle = "";
  }
  function adopt() {
    if (stopped) return;
    const next = document.querySelector(
      "[data-agpa-gemini] :is(webview,[data-agpa-gemini-view])",
    );
    if (next === guest) return;
    detach();
    if (!next) {
      paint();
      return;
    }
    guest = next;
    dialog = next.closest("[data-agpa-gemini]");
    // Flex sibling, never an overlay: the page has no pixels behind the strip.
    dialog.insertBefore(strip, guest);
    dialog.append(editMenu);
    const close = () => closeEditMenu();
    dialog.addEventListener("close", close);
    const owner = dialog;
    removers.push(() => owner.removeEventListener("close", close));
    const on = (name, fn) => {
      next.addEventListener(name, fn);
      removers.push(() => next.removeEventListener(name, fn));
    };
    on("context-menu", openEditMenu);
    on("focus", close);
    on("did-start-navigation", (event) => {
      if (event.isMainFrame !== true) return;
      // Show prospective foreign destinations immediately, and never hide an
      // already-visible foreign strip before Gemini actually commits.
      // For same-origin Gemini SPA/in-app navigations while already on trusted
      // Gemini, keep the strip hidden to avoid flashing "Origin unavailable"
      // and jolting the docked WebContentsView layout by 44px.
      closeEditMenu();
      const next = classify(event.url);
      if (identity.trusted && (event.isInPlace === true || next.trusted)) {
        return;
      }
      identity = next.trusted ? classify(null) : next;
      pageTitle = "";
      conversationTitle = "";
      paint();
    });
    on("page-title-updated", (event) => {
      if (!identity.trusted) return;
      const next = cleanGeminiTitle(event?.title);
      if (next !== pageTitle) {
        pageTitle = next;
        paint();
      }
    });
    for (const name of [
      "did-navigate",
      "did-navigate-in-page",
      "did-redirect-navigation",
    ])
      on(name, (event) => {
        if (event.isMainFrame !== false) read();
      });
    for (const name of ["dom-ready", "did-stop-loading", "did-fail-load"])
      on(name, read);
    on("render-process-gone", () => {
      identity = classify(null);
      paint();
    });
    read();
  }
  back.addEventListener("click", () => {
    if (guest?.returnToGemini) guest.returnToGemini();
    else if (guest?.isConnected) guest.src = "https://gemini.google.com/";
  });
  native.addEventListener("click", () => {
    document.querySelector("[data-agpa-return-antigravity]")?.click();
  });
  const observer = new MutationObserver((records) => {
    if (
      globalThis.__AGPAAffectsRegion?.(
        records,
        "[data-agpa-gemini],webview,[data-agpa-gemini-view]",
      ) !== false
    )
      adopt();
  });
  observer.observe(document.body, { subtree: true, childList: true });
  const unsubscribe = i18n.subscribe(paint);
  globalThis.__AGGeminiOrigin = {
    version: VERSION,
    setConversationTitle(raw) {
      if (!identity.trusted) {
        conversationTitle = "";
        return;
      }
      const next = cleanGeminiTitle(raw);
      if (next !== conversationTitle) {
        conversationTitle = next;
        paint();
      }
    },
    status: () => {
      const chatTitle = activeConversationTitle();
      return {
        ...identity,
        conversationTitle: chatTitle,
        title: identity.trusted
          ? chatTitle
            ? `Gemini / ${chatTitle}`
            : "Google Gemini"
          : `${i18n.t(identity.label)}${identity.origin ? ` — ${identity.origin}` : ""}`,
      };
    },
    destroy() {
      stopped = true;
      observer.disconnect();
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("keydown", forwardEditShortcut, true);
      unsubscribe();
      detach();
      style.remove();
      delete globalThis.__AGGeminiOrigin;
    },
  };
  adopt();
})();
