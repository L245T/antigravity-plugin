/* Precision hover & active-state outward-radiance SVG comet glow engine (zero MutationObserver). */
(() => {
  "use strict";
  const VERSION = "1.0.4";
  let powerSaveEnabled = globalThis.__AGPA_BATTERY_POWER_SAVE__ !== false;
  let powerOnBattery = globalThis.__AGPA_POWER_STATE__?.onBattery === true;
  delete globalThis.__AGPA_BATTERY_POWER_SAVE__;
  if (globalThis.__AGGoogleGlow?.version === VERSION) {
    globalThis.__AGGoogleGlow.setPowerSaveEnabled?.(powerSaveEnabled);
    if (globalThis.__AGPA_POWER_STATE__) {
      globalThis.__AGGoogleGlow.setPowerState?.(
        globalThis.__AGPA_POWER_STATE__,
      );
    }
    return;
  }
  globalThis.__AGGoogleGlow?.destroy();

  const SVG_NS = "http://www.w3.org/2000/svg";
  const HOVER_DELAY_MS = 300;
  const BURST_MS = 1050;
  const FADE_MS = 260;
  const TARGETS = [
    {
      selector: ".agpa-app-switch",
      palette: "google",
      pulse: true,
      reloadOnClick: true,
    },
    { selector: ".agpa-teamwork-badge", palette: "accent", pulse: false },
    { selector: ".agpa-bg-task-badge", palette: "accent", pulse: false },
    { selector: ".agpa-swarm-trigger", palette: "google", pulse: false },
  ];
  const ALL_SELECTOR = TARGETS.map((t) => t.selector).join(",");

  let stopped = false;
  let maskSeq = 0;
  let syncRaf = 0;
  const active = new Map();
  const persistentHosts = new Map();
  const pendingHoverTimers = new Map();
  const pulseTimers = new Set();
  const clickRafs = new Set();
  const resizeObserver =
    typeof globalThis.ResizeObserver === "function"
      ? new globalThis.ResizeObserver((entries) => {
          if (stopped || isStatic()) return;
          for (const item of entries) {
            const host = item.target;
            const entry = active.get(host);
            if (!entry) continue;
            const prevW = entry.lastW;
            const prevH = entry.lastH;
            if (!syncGeometry(host, entry)) continue;
            if (
              prevW > 0 &&
              prevH > 0 &&
              (Math.abs(entry.lastW - prevW) > 0.5 ||
                Math.abs(entry.lastH - prevH) > 0.5)
            ) {
              restartSweep(host, entry);
            }
          }
        })
      : null;

  const style = document.createElement("style");
  style.id = "agpa-google-glow-styles";
  style.textContent = `
    :root {
      --agpa-comet-accent: var(--primary, #2563eb);
      --agpa-comet-line-op: 0.94;
      --agpa-comet-halo-op: 0.62;
      --agpa-comet-plume-op: 0.44;
      --agpa-comet-line-w: 1.5px;
      --agpa-comet-halo-w: 7px;
      --agpa-comet-plume-w: 18px;
      --agpa-comet-halo-blur: 6px;
      --agpa-comet-plume-blur: 15px;
      --agpa-comet-burst-dur: 1050ms;
      --agpa-comet-cruise-dur: 3800ms;
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) {
      --agpa-comet-accent: var(--primary, #60a5fa);
      --agpa-comet-line-op: 1;
      --agpa-comet-halo-op: 0.78;
      --agpa-comet-plume-op: 0.56;
      --agpa-comet-line-w: 1.55px;
      --agpa-comet-halo-w: 8px;
      --agpa-comet-plume-w: 22px;
      --agpa-comet-halo-blur: 7px;
      --agpa-comet-plume-blur: 17px;
    }
    .agpa-comet-stop-accent-start {
      stop-color: color-mix(in srgb, var(--agpa-comet-accent) 78%, #ffffff);
    }
    .agpa-comet-stop-accent-mid {
      stop-color: var(--agpa-comet-accent);
    }
    .agpa-comet-stop-accent-end {
      stop-color: color-mix(in srgb, var(--agpa-comet-accent) 60%, #ffffff);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-comet-stop-accent-start {
      stop-color: color-mix(in srgb, var(--agpa-comet-accent) 86%, #ffffff);
    }
    :is(:root.dark, :root[data-theme="dark"], body.theme-dark) .agpa-comet-stop-accent-end {
      stop-color: color-mix(in srgb, var(--agpa-comet-accent) 70%, #ffffff);
    }
    #agpa-google-glow-layer {
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: visible;
      z-index: 2147483644;
    }
    :root[data-agpa-glow-static="true"] #agpa-google-glow-layer {
      display: none !important;
    }
    .agpa-comet-svg {
      position: fixed;
      top: 0;
      left: 0;
      margin: 0 !important;
      padding: 0 !important;
      pointer-events: none;
      overflow: visible;
      opacity: 0;
      transition: opacity 240ms ease;
    }
    .agpa-comet-svg.is-active {
      opacity: 1;
      transition: opacity 160ms ease;
    }
    .agpa-comet-line,
    .agpa-comet-halo,
    .agpa-comet-plume {
      fill: none;
      stroke-linecap: round;
      stroke-dasharray: 28 72;
      stroke-dashoffset: 28;
      will-change: stroke-dashoffset;
    }
    .agpa-comet-line {
      stroke-width: var(--agpa-comet-line-w);
      opacity: var(--agpa-comet-line-op);
    }
    .agpa-comet-halo {
      stroke-width: var(--agpa-comet-halo-w);
      filter: blur(var(--agpa-comet-halo-blur));
      opacity: var(--agpa-comet-halo-op);
    }
    .agpa-comet-plume {
      stroke-width: var(--agpa-comet-plume-w);
      filter: blur(var(--agpa-comet-plume-blur));
      opacity: var(--agpa-comet-plume-op);
    }
    @keyframes agpa-svg-comet-burst {
      from { stroke-dashoffset: 28; }
      to { stroke-dashoffset: -72; }
    }
    @keyframes agpa-svg-comet-cruise {
      from { stroke-dashoffset: -72; }
      to { stroke-dashoffset: -172; }
    }
    .agpa-comet-svg.is-running .agpa-comet-line,
    .agpa-comet-svg.is-running .agpa-comet-halo,
    .agpa-comet-svg.is-running .agpa-comet-plume {
      animation:
        agpa-svg-comet-burst var(--agpa-comet-burst-dur) cubic-bezier(0.22, 0.82, 0.44, 0.845) 1 forwards,
        agpa-svg-comet-cruise var(--agpa-comet-cruise-dur) linear var(--agpa-comet-burst-dur) infinite;
    }
    :root[data-agpa-glow-power-save="true"] .agpa-comet-svg.is-running .agpa-comet-line,
    :root[data-agpa-glow-power-save="true"] .agpa-comet-svg.is-running .agpa-comet-halo,
    :root[data-agpa-glow-power-save="true"] .agpa-comet-svg.is-running .agpa-comet-plume {
      animation: agpa-svg-comet-burst var(--agpa-comet-burst-dur) cubic-bezier(0.22, 0.82, 0.44, 0.845) 1 forwards;
    }
    @keyframes agpa-click-ring-pulse {
      0% { box-shadow: 0 0 0 0 rgba(66, 133, 244, 0.45); }
      45% { box-shadow: 0 0 0 4px rgba(66, 133, 244, 0.22), 0 0 14px 1px rgba(56, 189, 248, 0.18); }
      100% { box-shadow: 0 0 0 9px transparent, 0 0 18px 4px transparent; }
    }
    .agpa-glow-pulsing {
      animation: agpa-click-ring-pulse 680ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    :root[data-agpa-glow-static="true"] .agpa-glow-pulsing {
      animation: none !important;
    }
    @media (prefers-reduced-motion: reduce) {
      #agpa-google-glow-layer {
        display: none !important;
      }
      .agpa-glow-pulsing {
        animation: none !important;
      }
    }
  `;
  document.head.append(style);

  const canSvg = typeof document.createElementNS === "function";
  const layer = document.createElement("div");
  layer.id = "agpa-google-glow-layer";
  layer.setAttribute("aria-hidden", "true");

  function appendGradient(defs, id, stops) {
    const grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", id);
    grad.setAttribute("x1", "0%");
    grad.setAttribute("y1", "0%");
    grad.setAttribute("x2", "100%");
    grad.setAttribute("y2", "100%");
    for (const [offset, color, cls] of stops) {
      const stop = document.createElementNS(SVG_NS, "stop");
      stop.setAttribute("offset", offset);
      stop.setAttribute("stop-color", color);
      if (cls) stop.setAttribute("class", cls);
      grad.append(stop);
    }
    defs.append(grad);
  }

  if (canSvg) {
    const defsSvg = document.createElementNS(SVG_NS, "svg");
    defsSvg.setAttribute("width", "0");
    defsSvg.setAttribute("height", "0");
    defsSvg.setAttribute("aria-hidden", "true");
    defsSvg.style.position = "absolute";
    defsSvg.style.pointerEvents = "none";
    const defs = document.createElementNS(SVG_NS, "defs");
    appendGradient(defs, "agpa-comet-grad-google", [
      ["0%", "#4285F4"],
      ["34%", "#34A853"],
      ["68%", "#FBBC05"],
      ["100%", "#EA4335"],
    ]);
    appendGradient(defs, "agpa-comet-grad-accent", [
      ["0%", "#60A5FA", "agpa-comet-stop-accent-start"],
      ["50%", "#2563EB", "agpa-comet-stop-accent-mid"],
      ["100%", "#93C5FD", "agpa-comet-stop-accent-end"],
    ]);
    defsSvg.append(defs);
    layer.append(defsSvg);
  }
  document.body?.append(layer);

  const reducedMotionQuery =
    typeof globalThis.matchMedia === "function"
      ? globalThis.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  function isBatteryPowerSave() {
    return powerSaveEnabled && powerOnBattery;
  }

  function isStatic() {
    return (
      stopped ||
      Boolean(reducedMotionQuery?.matches) ||
      Boolean(document.hidden)
    );
  }

  function safeClearTimeout(id) {
    if (id && typeof clearTimeout === "function") clearTimeout(id);
  }

  function removeEntry(host, entry) {
    safeClearTimeout(entry.fadeTimer);
    safeClearTimeout(entry.stopTimer);
    entry.fadeTimer = null;
    entry.stopTimer = null;
    try {
      resizeObserver?.unobserve(host);
    } catch {}
    entry.svg?.remove();
    active.delete(host);
  }

  function cancelPendingHover(host) {
    const timer = pendingHoverTimers.get(host);
    if (timer) {
      safeClearTimeout(timer);
      pendingHoverTimers.delete(host);
    }
  }

  function clearAllPendingHovers() {
    for (const timer of pendingHoverTimers.values()) safeClearTimeout(timer);
    pendingHoverTimers.clear();
  }

  function clearAllActive() {
    clearAllPendingHovers();
    for (const [host, entry] of [...active.entries()]) {
      removeEntry(host, entry);
    }
  }

  function syncPersistentGlows() {
    if (stopped || !canSvg || isStatic()) return;
    const now =
      typeof performance?.now === "function" ? performance.now() : Date.now();
    for (const [host, meta] of [...persistentHosts.entries()]) {
      if (!host?.isConnected) {
        persistentHosts.delete(host);
        const stale = active.get(host);
        if (stale) removeEntry(host, stale);
        continue;
      }
      if (isBatteryPowerSave()) {
        const entry = active.get(host);
        if (entry && entry.persistent) {
          meta.playedOnceOnBattery = true;
          const waitMs = Math.max(0, BURST_MS - (now - entry.startedAt));
          scheduleFadeOut(host, entry, waitMs, false);
        }
      } else {
        meta.playedOnceOnBattery = false;
        activatePersistent(host, meta);
      }
    }
  }

  function syncStaticState() {
    const root = document.documentElement;
    if (!root) return;
    if (isBatteryPowerSave()) {
      root.setAttribute("data-agpa-glow-power-save", "true");
    } else {
      root.removeAttribute("data-agpa-glow-power-save");
    }
    if (isStatic()) {
      root.setAttribute("data-agpa-glow-static", "true");
      clearAllActive();
    } else {
      root.removeAttribute("data-agpa-glow-static");
      syncPersistentGlows();
    }
  }

  function matchSpec(node) {
    if (!node || typeof node.closest !== "function") return null;
    const host = node.closest(ALL_SELECTOR);
    if (!host) return null;
    for (const spec of TARGETS) {
      if (host.matches?.(spec.selector)) return { host, spec };
    }
    return null;
  }

  function syncGeometry(host, entry) {
    if (!host?.isConnected) {
      removeEntry(host, entry);
      return false;
    }
    const rect = host.getBoundingClientRect?.();
    if (!rect || rect.width < 8 || rect.height < 8) return false;
    const w = rect.width;
    const h = rect.height;
    const cs =
      typeof globalThis.getComputedStyle === "function"
        ? globalThis.getComputedStyle(host)
        : null;
    const bl = parseFloat(cs?.borderLeftWidth) || 0;
    const bt = parseFloat(cs?.borderTopWidth) || 0;
    const br = parseFloat(cs?.borderRightWidth) || 0;
    const bb = parseFloat(cs?.borderBottomWidth) || 0;
    const rawRadius = parseFloat(cs?.borderTopLeftRadius) || 0;

    entry.svg.style.left = `${rect.left}px`;
    entry.svg.style.top = `${rect.top}px`;
    entry.svg.style.width = `${w}px`;
    entry.svg.style.height = `${h}px`;
    entry.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    entry.svg.setAttribute("preserveAspectRatio", "none");

    const halfL = bl > 0 ? bl / 2 : 0.6;
    const halfT = bt > 0 ? bt / 2 : 0.6;
    const halfR = br > 0 ? br / 2 : 0.6;
    const halfB = bb > 0 ? bb / 2 : 0.6;
    const rw = Math.max(2, w - halfL - halfR);
    const rh = Math.max(2, h - halfT - halfB);
    const outerR = Math.min(rawRadius, w / 2, h / 2);
    const rx = Math.max(
      0,
      Math.min(outerR - (halfL + halfT) / 2, rw / 2, rh / 2),
    );

    const pad = 72;
    entry.mask.setAttribute("x", String(-pad));
    entry.mask.setAttribute("y", String(-pad));
    entry.mask.setAttribute("width", String(w + pad * 2));
    entry.mask.setAttribute("height", String(h + pad * 2));
    entry.maskBg.setAttribute("x", String(-pad));
    entry.maskBg.setAttribute("y", String(-pad));
    entry.maskBg.setAttribute("width", String(w + pad * 2));
    entry.maskBg.setAttribute("height", String(h + pad * 2));
    entry.maskHole.setAttribute("x", String(halfL));
    entry.maskHole.setAttribute("y", String(halfT));
    entry.maskHole.setAttribute("width", String(rw));
    entry.maskHole.setAttribute("height", String(rh));
    entry.maskHole.setAttribute("rx", String(rx));
    entry.maskHole.setAttribute("ry", String(rx));

    for (const r of [entry.plume, entry.halo, entry.line]) {
      r.setAttribute("x", String(halfL));
      r.setAttribute("y", String(halfT));
      r.setAttribute("width", String(rw));
      r.setAttribute("height", String(rh));
      r.setAttribute("rx", String(rx));
      r.setAttribute("ry", String(rx));
    }
    entry.lastW = w;
    entry.lastH = h;
    entry.lastLeft = rect.left;
    entry.lastTop = rect.top;
    return true;
  }

  function createEntry(host, palette) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "agpa-comet-svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("data-agpa-comet-palette", palette);

    const maskId = `agpa-outmask-${++maskSeq}`;
    const defs = document.createElementNS(SVG_NS, "defs");
    const mask = document.createElementNS(SVG_NS, "mask");
    mask.setAttribute("id", maskId);
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    const maskBg = document.createElementNS(SVG_NS, "rect");
    maskBg.setAttribute("fill", "#ffffff");
    const maskHole = document.createElementNS(SVG_NS, "rect");
    maskHole.setAttribute("fill", "#000000");
    mask.append(maskBg, maskHole);
    defs.append(mask);

    const outerGroup = document.createElementNS(SVG_NS, "g");
    outerGroup.setAttribute("mask", `url(#${maskId})`);

    const grad = `url(#agpa-comet-grad-${palette})`;
    const plume = document.createElementNS(SVG_NS, "rect");
    plume.setAttribute("class", "agpa-comet-plume");
    plume.setAttribute("pathLength", "100");
    plume.setAttribute("stroke", grad);

    const halo = document.createElementNS(SVG_NS, "rect");
    halo.setAttribute("class", "agpa-comet-halo");
    halo.setAttribute("pathLength", "100");
    halo.setAttribute("stroke", grad);

    outerGroup.append(plume, halo);

    const line = document.createElementNS(SVG_NS, "rect");
    line.setAttribute("class", "agpa-comet-line");
    line.setAttribute("pathLength", "100");
    line.setAttribute("stroke", grad);

    svg.append(defs, outerGroup, line);
    if (!layer.isConnected && document.body) document.body.append(layer);
    layer.append(svg);

    const entry = {
      svg,
      mask,
      maskBg,
      maskHole,
      plume,
      halo,
      line,
      palette,
      hovered: false,
      persistent: persistentHosts.has(host),
      startedAt: 0,
      lastW: 0,
      lastH: 0,
      lastLeft: 0,
      lastTop: 0,
      fadeTimer: null,
      stopTimer: null,
    };
    active.set(host, entry);
    try {
      resizeObserver?.observe(host);
    } catch {}
    return entry;
  }

  function shouldKeepAlive(entry, onlyWhenUnhovered) {
    if (!onlyWhenUnhovered) return false;
    return entry.hovered || (entry.persistent && !isBatteryPowerSave());
  }

  function scheduleFadeOut(host, entry, waitMs, onlyWhenUnhovered) {
    safeClearTimeout(entry.fadeTimer);
    safeClearTimeout(entry.stopTimer);
    entry.fadeTimer = null;
    entry.stopTimer = null;
    entry.fadeTimer = setTimeout(() => {
      entry.fadeTimer = null;
      if (stopped || shouldKeepAlive(entry, onlyWhenUnhovered)) return;
      entry.svg.classList.remove("is-active");
      entry.stopTimer = setTimeout(() => {
        entry.stopTimer = null;
        if (shouldKeepAlive(entry, onlyWhenUnhovered)) return;
        removeEntry(host, entry);
      }, FADE_MS);
    }, waitMs);
  }

  function restartSweep(host, entry) {
    safeClearTimeout(entry.fadeTimer);
    safeClearTimeout(entry.stopTimer);
    entry.fadeTimer = null;
    entry.stopTimer = null;
    entry.svg.classList.remove("is-running");
    void entry.svg.getBoundingClientRect?.();
    entry.startedAt =
      typeof performance?.now === "function" ? performance.now() : Date.now();
    entry.svg.classList.add("is-running", "is-active");
    if (isBatteryPowerSave()) {
      scheduleFadeOut(host, entry, BURST_MS, false);
    } else if (!entry.hovered && !entry.persistent) {
      scheduleFadeOut(host, entry, BURST_MS, true);
    }
  }

  function activatePersistent(host, meta) {
    if (!canSvg || stopped || isStatic() || !host?.isConnected) return;
    const onBatterySave = isBatteryPowerSave();
    if (onBatterySave && meta.playedOnceOnBattery) return;

    let entry = active.get(host);
    if (entry && entry.palette !== meta.palette) {
      removeEntry(host, entry);
      entry = null;
    }
    const alreadyPersistentActive =
      Boolean(entry) &&
      entry.persistent &&
      entry.svg.classList.contains("is-active") &&
      !entry.fadeTimer &&
      !entry.stopTimer;

    if (!entry) entry = createEntry(host, meta.palette);
    entry.persistent = true;

    const prevW = entry.lastW;
    const prevH = entry.lastH;
    if (!syncGeometry(host, entry)) {
      const raf = globalThis.requestAnimationFrame;
      if (typeof raf === "function") {
        const id = raf(() => {
          clickRafs.delete(id);
          const currentMeta = persistentHosts.get(host);
          if (!currentMeta) return;
          activatePersistent(host, currentMeta);
        });
        clickRafs.add(id);
      }
      return;
    }

    if (onBatterySave) {
      meta.playedOnceOnBattery = true;
      restartSweep(host, entry);
      return;
    }

    const resized =
      prevW > 0 &&
      prevH > 0 &&
      (Math.abs(entry.lastW - prevW) > 0.5 ||
        Math.abs(entry.lastH - prevH) > 0.5);
    if (!alreadyPersistentActive || resized) {
      restartSweep(host, entry);
    }
  }

  function setPersistentGlow(host, enabled, palette = "accent") {
    if (!host || !canSvg) return;
    if (!enabled) {
      persistentHosts.delete(host);
      const entry = active.get(host);
      if (!entry) return;
      entry.persistent = false;
      if (!entry.hovered) {
        scheduleFadeOut(host, entry, 0, true);
      }
      return;
    }
    let meta = persistentHosts.get(host);
    if (!meta) {
      meta = { palette, playedOnceOnBattery: false };
      persistentHosts.set(host, meta);
    } else {
      meta.palette = palette;
    }
    activatePersistent(host, meta);
  }

  function startHover(host, spec) {
    if (!canSvg || isStatic()) return;
    let entry = active.get(host);
    if (!entry) entry = createEntry(host, spec.palette);
    entry.hovered = true;
    entry.persistent = persistentHosts.has(host);
    if (!syncGeometry(host, entry)) return;
    restartSweep(host, entry);
  }

  function endHover(host) {
    const entry = active.get(host);
    if (!entry) return;
    entry.hovered = false;
    if (entry.persistent && !isBatteryPowerSave()) return;
    const now =
      typeof performance?.now === "function" ? performance.now() : Date.now();
    const waitMs = Math.max(0, BURST_MS - (now - entry.startedAt));
    scheduleFadeOut(host, entry, waitMs, true);
  }

  function triggerPulse(host) {
    if (isStatic() || !host?.classList) return;
    host.classList.remove("agpa-glow-pulsing");
    void host.offsetWidth;
    host.classList.add("agpa-glow-pulsing");
    const timer = setTimeout(() => {
      pulseTimers.delete(timer);
      host.classList?.remove("agpa-glow-pulsing");
    }, 720);
    pulseTimers.add(timer);
  }

  function onPointerOver(event) {
    if (!canSvg || isStatic()) return;
    const hit = matchSpec(event.target);
    if (!hit) return;
    if (event.relatedTarget && hit.host.contains(event.relatedTarget)) return;
    cancelPendingHover(hit.host);
    const timer = setTimeout(() => {
      pendingHoverTimers.delete(hit.host);
      if (stopped || isStatic() || !hit.host?.isConnected) return;
      startHover(hit.host, hit.spec);
    }, HOVER_DELAY_MS);
    pendingHoverTimers.set(hit.host, timer);
  }

  function onPointerOut(event) {
    const hit = matchSpec(event.target);
    if (!hit) return;
    if (event.relatedTarget && hit.host.contains(event.relatedTarget)) return;
    cancelPendingHover(hit.host);
    endHover(hit.host);
  }

  function onPointerDown(event) {
    if (isStatic()) return;
    const hit = matchSpec(event.target);
    if (!hit?.spec.pulse) return;
    triggerPulse(hit.host);
  }

  function onClick(event) {
    if (!canSvg || isStatic()) return;
    const hit = matchSpec(event.target);
    if (!hit?.spec.reloadOnClick) return;
    const { host, spec } = hit;
    cancelPendingHover(host);
    const syncAfterClick = () => {
      if (stopped || isStatic() || !host?.isConnected) return;
      const isHovered =
        Boolean(active.get(host)?.hovered) || Boolean(host.matches?.(":hover"));
      startHover(host, spec);
      const entry = active.get(host);
      if (entry && !isHovered) {
        entry.hovered = false;
        scheduleFadeOut(host, entry, BURST_MS, true);
      }
    };
    syncAfterClick();
    const raf = globalThis.requestAnimationFrame;
    if (typeof raf === "function") {
      const id = raf(() => {
        clickRafs.delete(id);
        if (stopped || isStatic() || !host?.isConnected) return;
        const entry = active.get(host);
        if (!entry) return;
        const prevW = entry.lastW;
        const prevH = entry.lastH;
        if (!syncGeometry(host, entry)) return;
        if (
          Math.abs(entry.lastW - prevW) > 0.5 ||
          Math.abs(entry.lastH - prevH) > 0.5
        ) {
          restartSweep(host, entry);
        }
      });
      clickRafs.add(id);
    }
  }

  function scheduleSyncAll() {
    if (stopped || !active.size || syncRaf) return;
    const raf = globalThis.requestAnimationFrame;
    if (typeof raf !== "function") {
      for (const [host, entry] of [...active.entries()]) {
        syncGeometry(host, entry);
      }
      return;
    }
    syncRaf = raf(() => {
      syncRaf = 0;
      if (stopped) return;
      for (const [host, entry] of [...active.entries()]) {
        syncGeometry(host, entry);
      }
    });
  }

  document.addEventListener("pointerover", onPointerOver, { passive: true });
  document.addEventListener("pointerout", onPointerOut, { passive: true });
  document.addEventListener("pointerdown", onPointerDown, { passive: true });
  document.addEventListener("click", onClick, { passive: true });
  document.addEventListener("visibilitychange", syncStaticState);
  window.addEventListener("scroll", scheduleSyncAll, {
    capture: true,
    passive: true,
  });
  window.addEventListener("resize", scheduleSyncAll, { passive: true });
  if (typeof reducedMotionQuery?.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", syncStaticState);
  }

  syncStaticState();

  globalThis.__AGGoogleGlow = {
    version: VERSION,
    setPersistentGlow,
    setPowerSaveEnabled(enabled) {
      powerSaveEnabled = enabled !== false;
      syncStaticState();
    },
    setPowerState(nextPower) {
      powerOnBattery = nextPower?.onBattery === true;
      syncStaticState();
    },
    status() {
      return {
        version: VERSION,
        static: isStatic(),
        powerSave: isBatteryPowerSave(),
        powerSaveEnabled,
        powerOnBattery,
        activeCount: active.size,
        persistentCount: persistentHosts.size,
      };
    },
    destroy() {
      stopped = true;
      if (syncRaf && typeof globalThis.cancelAnimationFrame === "function") {
        globalThis.cancelAnimationFrame(syncRaf);
        syncRaf = 0;
      }
      if (typeof globalThis.cancelAnimationFrame === "function") {
        for (const id of clickRafs) globalThis.cancelAnimationFrame(id);
      }
      clickRafs.clear();
      try {
        resizeObserver?.disconnect();
      } catch {}
      persistentHosts.clear();
      clearAllActive();
      for (const timer of pulseTimers) safeClearTimeout(timer);
      pulseTimers.clear();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("click", onClick);
      document.removeEventListener("visibilitychange", syncStaticState);
      window.removeEventListener("scroll", scheduleSyncAll, true);
      window.removeEventListener("resize", scheduleSyncAll);
      if (typeof reducedMotionQuery?.removeEventListener === "function") {
        reducedMotionQuery.removeEventListener("change", syncStaticState);
      }
      document.documentElement?.removeAttribute("data-agpa-glow-static");
      document.documentElement?.removeAttribute("data-agpa-glow-power-save");
      layer.remove();
      style.remove();
      delete globalThis.__AGGoogleGlow;
    },
  };

  if (typeof document.querySelectorAll === "function") {
    for (const el of document.querySelectorAll(
      '.agpa-bg-task-badge[data-active="true"]',
    )) {
      setPersistentGlow(el, true, "accent");
    }
  }
})();
