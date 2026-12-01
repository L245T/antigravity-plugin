/* Separate model/effort controls, delegating selection to native menu items. */
(() => {
  "use strict";
  const VERSION = "1.4.2";
  if (globalThis.__AGModelControls?.version === VERSION) return;
  globalThis.__AGModelControls?.destroy();
  const rules = globalThis.__AGPA_MODEL_CONTROLS__;
  const teamworkIcon = globalThis.__AGPA_TEAMWORK_ICON__;
  delete globalThis.__AGPA_TEAMWORK_ICON__;
  const swarm = globalThis.__AGPA_SWARM_FACTORY__();
  delete globalThis.__AGPA_MODEL_CONTROLS__;
  delete globalThis.__AGPA_SWARM_FACTORY__;
  const i18n = globalThis.__AGPAI18n;
  const controls = new Map(),
    unsupported = new Set(),
    swarmControls = new Map(),
    masterLevels = new Set();
  const selectedModel = (trigger) => rules.selectionFor(trigger, masterLevels);
  let session = null,
    stopped = false,
    scheduled = false,
    bypass = false,
    modeBusy = null;
  const attributes = [
    "data-agpa-composer-footer",
    "data-agpa-footer-flat",
    "data-agpa-footer-model",
    "data-agpa-footer-permission",
    "data-agpa-footer-tail",
    "data-agpa-effort-suffix",
    "data-agpa-native-effort-menu",
    "data-agpa-native-model-row",
    "data-agpa-keep-effort-chevron",
  ];
  const mark = (node, attribute) => {
    if (!node.hasAttribute(attribute)) node.setAttribute(attribute, "");
  };
  const t = (key, values) => i18n.t(key, values);
  function element(tag, attributes = {}, text) {
    const node = document.createElement(tag);
    node.setAttribute("data-agpa-effort-ui", "");
    for (const [key, value] of Object.entries(attributes))
      node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const saved = (base) =>
    globalThis.__AGModelUI?.status().preferences.models[base]?.effort;
  async function remember(base, value) {
    if (saved(base) !== value)
      await globalThis.__AGModelUI?.setEffort(base, value);
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
  async function until(read, current) {
    const deadline = Date.now() + (current.origin.masterSummary ? 5000 : 3000);
    while (!stopped && session === current && Date.now() < deadline) {
      const result = read();
      if (result) return result;
      await tick();
    }
    throw Error("Native model menu unavailable");
  }
  function close({ native = true, focus = false } = {}) {
    const current = session;
    session = null;
    document.documentElement.removeAttribute("data-agpa-effort-bridge");
    if (!current) return;
    clearTimeout(current.commitTimer);
    current.commitTimer = null;
    current.cleanupSpring?.();
    current.cleanupSpring = null;
    try {
      current.popup?.hidePopover();
    } catch {
      /* Native menu was already removed. */
    }
    current.popup?.remove();
    current.button?.setAttribute("aria-expanded", "false");
    current.button?.removeAttribute("aria-busy");
    if (
      native &&
      current.trigger.isConnected &&
      current.trigger.getAttribute("aria-expanded") === "true"
    )
      current.trigger.click();
    if (focus)
      queueMicrotask(
        () => current.button?.isConnected && current.button.focus(),
      );
  }
  function fallback(current, unsupportedMenu = true) {
    if (session !== current) return;
    close({ native: false });
    // A new/unsupported native menu keeps working instead of accepting a fake level.
    if (unsupportedMenu && !current.origin.masterSummary)
      unsupported.add(current.base);
    schedule();
    if (current.preferred && current.group?.isConnected) {
      bypass = true;
      try {
        current.group.click();
      } finally {
        bypass = false;
      }
    } else current.group?.focus();
  }
  function releaseNativeBridge(current) {
    if (!current) return;
    current.menu = null;
    if (Array.isArray(current.options)) {
      for (const item of current.options) item.row = null;
    }
    if (
      current.trigger.isConnected &&
      current.trigger.getAttribute("aria-expanded") === "true"
    ) {
      current.closingNative = true;
      current.trigger.click();
    }
    if (
      current.trigger.getAttribute("aria-expanded") !== "true" &&
      !document.querySelector("[data-testid=model-selector-panel]")
    ) {
      current.closingNative = false;
      document.documentElement.removeAttribute("data-agpa-effort-bridge");
    } else {
      current.closingNative = true;
    }
  }
  function sameSelection(selection, origin) {
    return (
      selection?.base === origin.base &&
      (origin.masterSummary
        ? selection.masterSummary === origin.masterSummary
        : selection.effortLabel === origin.effortLabel)
    );
  }
  async function commit(current, index, { keepOpen = false } = {}) {
    if (session !== current) return;
    if (current.committing) {
      if (keepOpen) current.pendingIndex = index;
      return;
    }
    const targetOption = current.options[index];
    if (!targetOption || !current.trigger.isConnected) {
      close();
      return;
    }
    const before = selectedModel(current.trigger);
    if (!sameSelection(before, current.origin)) {
      close();
      return;
    }
    if (
      current.base === before.base &&
      targetOption.label === current.activeLevel
    ) {
      if (!keepOpen) close({ focus: true });
      return;
    }
    current.committing = true;
    current.pendingIndex = null;
    if (!keepOpen && current.range) current.range.disabled = true;
    let succeeded = false;
    try {
      let option = current.options[index];
      if (!option?.row?.isConnected) {
        const acquired = await acquireMenu(current);
        if (!acquired || session !== current) {
          if (session === current) close();
          return;
        }
        option =
          current.options.find(
            (item) =>
              item.value === targetOption.value ||
              item.label === targetOption.label,
          ) || current.options[index];
      }
      if (!option?.row?.isConnected) {
        close();
        return;
      }
      option.row.click();
      await until(() => {
        const selected = selectedModel(current.trigger);
        if (selected?.base !== current.base) return false;
        return current.master
          ? selected.masterSummary === current.master + " " + option.label
          : selected.effortLabel === option.label;
      }, current);
      succeeded = true;
      if (keepOpen) {
        const updated = selectedModel(current.trigger);
        if (updated) current.origin = updated;
        current.activeLevel = option.label;
        for (const item of current.options) {
          item.selected = item.label === option.label;
        }
        releaseNativeBridge(current);
        if (!current.master) await remember(current.base, option.value);
      } else {
        close({ focus: !current.preferred });
        if (!current.master) await remember(current.base, option.value);
      }
    } finally {
      if (session === current) {
        if (!keepOpen) {
          close({ focus: !current.preferred });
        } else {
          current.committing = false;
          if (!current.menu?.isConnected) {
            releaseNativeBridge(current);
          }
          const nextIndex = current.pendingIndex;
          current.pendingIndex = null;
          if (succeeded && nextIndex !== null) {
            commit(current, nextIndex, { keepOpen: true }).catch(() => close());
          }
        }
      }
      schedule();
    }
  }
  function position(current) {
    if (!current.popup || !current.button.isConnected) return;
    const anchor = current.button.getBoundingClientRect(),
      popup = current.popup.getBoundingClientRect();
    current.popup.style.left =
      Math.max(
        8,
        Math.min(
          anchor.right - popup.width,
          window.innerWidth - popup.width - 8,
        ),
      ) + "px";
    current.popup.style.top = Math.max(8, anchor.top - popup.height - 8) + "px";
    if (anchor.top < popup.height + 16)
      current.popup.style.top =
        Math.min(anchor.bottom + 8, window.innerHeight - popup.height - 8) +
        "px";
  }
  const isHighEffort = (option) =>
    option?.value === "high" || /^high$/i.test(option?.label || "");
  const isExtraEffort = (option) =>
    option?.value === "xhigh" ||
    option?.value === "extra" ||
    /^extra(?: high)?$/i.test(option?.label || "");
  const stopDisplayLabel = (label, total) =>
    total >= 5 && /^extra high$/i.test(label) ? "Extra" : label;
  function rubberBand(over, dimension = 56, coeff = 0.55) {
    const abs = Math.abs(over);
    return (
      Math.sign(over) * ((dimension * abs * coeff) / (dimension + coeff * abs))
    );
  }
  function stepSpring(val, vel, target, response, dampingRatio, dt) {
    const omega = (2 * Math.PI) / response;
    const stiffness = omega * omega;
    const damping = 2 * dampingRatio * omega;
    const h = dt / 4;
    for (let step = 0; step < 4; step++) {
      const acc = -stiffness * (val - target) - damping * vel;
      vel += acc * h;
      val += vel * h;
    }
    return [val, vel];
  }
  function paintValue(
    current,
    index,
    { syncSpring = true, instant = false } = {},
  ) {
    const safeIndex = Math.max(0, Math.min(current.options.length - 1, index));
    const option = current.options[safeIndex];
    current.activeIndex = safeIndex;
    current.popup.toggleAttribute(
      "data-agpa-high-effort",
      isHighEffort(option),
    );
    current.popup.toggleAttribute(
      "data-agpa-extra-effort",
      isExtraEffort(option),
    );
    current.range.setAttribute("aria-valuetext", option.label);
    for (const [n, dot] of [...current.dots.children].entries())
      dot.toggleAttribute("data-active", n <= safeIndex);
    if (current.stops) {
      for (const [n, stop] of current.stops.entries())
        stop.toggleAttribute("data-active", n === safeIndex);
    }
    if (syncSpring && current.snapTo) current.snapTo(safeIndex, instant);
  }
  function showSlider(current) {
    const count = current.options.length;
    const popup = element("div", {
      popover: "manual",
      role: "dialog",
      "aria-label": t("Reasoning effort"),
      class: "agpa-effort-popup",
      "data-agpa-stops": String(count),
    });
    const track = element("div", { class: "agpa-effort-track" });
    track.style.setProperty("--agpa-stop-count", String(count));
    track.style.setProperty("--agpa-stop-min", count >= 5 ? "54px" : "62px");
    const thumb = element("div", {
      class: "agpa-effort-thumb",
      "aria-hidden": "true",
    });
    current.range = element("input", {
      type: "range",
      min: "0",
      max: String(count - 1),
      step: "1",
      "aria-label": t("Reasoning effort"),
    });
    current.dots = element("div", {
      class: "agpa-effort-dots",
      "aria-hidden": "true",
    });
    current.stops = [];
    track.append(thumb, current.range, current.dots);
    for (const [n, option] of current.options.entries()) {
      current.dots.append(element("span", { title: option.label }));
      const tone = isExtraEffort(option)
        ? "extra"
        : isHighEffort(option)
          ? "high"
          : "neutral";
      const displayLabel = stopDisplayLabel(option.label, count);
      const stop = element(
        "span",
        {
          class: "agpa-effort-stop",
          "data-index": String(n),
          "data-tone": tone,
          "data-label": displayLabel,
          title: option.label,
          "aria-hidden": "true",
        },
        displayLabel,
      );
      current.stops.push(stop);
      track.append(stop);
    }
    popup.append(track);
    current.popup = popup;
    // Mount in the top layer on document.body so committing a stop (which
    // unmounts the cloaked native menu) keeps the effort dock open and steady.
    popup.addEventListener("pointerdown", (event) => event.stopPropagation());
    document.body.append(popup);

    const spring = {
      x: 0,
      vx: 0,
      targetX: 0,
      lift: 0,
      vLift: 0,
      targetLift: 0,
      dragging: false,
      raf: 0,
      lastTime: 0,
    };
    const geometry = () => {
      const pad = 3;
      const innerW = Math.max(1, track.clientWidth - pad * 2);
      const segW = innerW / count;
      return { pad, innerW, segW, maxX: Math.max(0, innerW - segW) };
    };
    const paintThumb = () => {
      const { segW, maxX } = geometry();
      thumb.style.width = segW + "px";
      const speedNorm = Math.min(Math.abs(spring.vx) / 1600, 1);
      const stretchX = speedNorm * 0.13;
      const squashY = speedNorm * 0.075;
      const overEdge =
        spring.x < 0 ? -spring.x : spring.x > maxX ? spring.x - maxX : 0;
      const edgeStretch = Math.min(overEdge / 90, 0.12);
      const liftScale = 1 + spring.lift * 0.045;
      const scaleX = (liftScale + stretchX + edgeStretch).toFixed(4);
      const scaleY = (liftScale - squashY - edgeStretch * 0.45).toFixed(4);
      thumb.style.transform = `translate3d(${spring.x.toFixed(2)}px,0,0) scale(${scaleX},${scaleY})`;
    };
    const loop = (now) => {
      const dt = Math.min(
        Math.max((now - spring.lastTime) / 1000, 0.001),
        0.04,
      );
      spring.lastTime = now;
      const posResp = spring.dragging ? 0.075 : 0.34;
      const posZeta = spring.dragging ? 0.94 : 0.78;
      [spring.x, spring.vx] = stepSpring(
        spring.x,
        spring.vx,
        spring.targetX,
        posResp,
        posZeta,
        dt,
      );
      [spring.lift, spring.vLift] = stepSpring(
        spring.lift,
        spring.vLift,
        spring.targetLift,
        0.24,
        0.76,
        dt,
      );
      if (spring.dragging) {
        const { segW } = geometry();
        const nearest = Math.max(
          0,
          Math.min(count - 1, Math.round(spring.x / segW)),
        );
        if (nearest !== current.activeIndex) {
          current.range.value = String(nearest);
          paintValue(current, nearest, { syncSpring: false });
        }
      }
      paintThumb();
      const settled =
        !spring.dragging &&
        Math.abs(spring.x - spring.targetX) < 0.08 &&
        Math.abs(spring.vx) < 0.5 &&
        Math.abs(spring.lift - spring.targetLift) < 0.002 &&
        Math.abs(spring.vLift) < 0.02;
      if (settled) {
        spring.x = spring.targetX;
        spring.vx = 0;
        spring.lift = spring.targetLift;
        spring.vLift = 0;
        paintThumb();
        spring.raf = 0;
      } else {
        spring.raf = requestAnimationFrame(loop);
      }
    };
    const startLoop = () => {
      if (spring.raf || session !== current) return;
      spring.lastTime = performance.now();
      spring.raf = requestAnimationFrame(loop);
    };
    current.snapTo = (idx, instant = false) => {
      const { segW } = geometry();
      const safe = Math.max(0, Math.min(count - 1, idx));
      spring.targetX = safe * segW;
      spring.targetLift = 0;
      if (instant) {
        if (spring.raf) {
          cancelAnimationFrame(spring.raf);
          spring.raf = 0;
        }
        spring.x = spring.targetX;
        spring.vx = 0;
        spring.lift = 0;
        spring.vLift = 0;
        paintThumb();
      } else {
        startLoop();
      }
    };
    current.cleanupSpring = () => {
      if (spring.raf) {
        cancelAnimationFrame(spring.raf);
        spring.raf = 0;
      }
    };

    // Apple pointer drag + velocity projection + UIKit rubber-banding
    let pointerId = null,
      downX = 0,
      downTime = 0,
      moved = false,
      grabOffset = 0,
      samples = [];
    const rawXFromClient = (clientX) => {
      const rect = track.getBoundingClientRect();
      const { pad, segW, maxX } = geometry();
      const raw = clientX - rect.left - pad - grabOffset;
      if (raw < 0) return rubberBand(raw, segW * 0.9, 0.55);
      if (raw > maxX) return maxX + rubberBand(raw - maxX, segW * 0.9, 0.55);
      return raw;
    };
    const recordSample = (x, t) => {
      samples.push({ x, t });
      const cutoff = t - 90;
      while (samples.length > 2 && samples[0].t < cutoff) samples.shift();
    };
    const pointerVelocity = () => {
      if (samples.length < 2) return spring.vx;
      const first = samples[0],
        last = samples[samples.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt < 0.004) return spring.vx;
      return Math.max(-2800, Math.min(2800, (last.x - first.x) / dt));
    };
    track.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      clearTimeout(current.commitTimer);
      current.commitTimer = null;
      const rect = track.getBoundingClientRect();
      const { pad, segW } = geometry();
      const localX = event.clientX - rect.left - pad;
      pointerId = event.pointerId;
      downX = event.clientX;
      downTime = performance.now();
      moved = false;
      samples = [];
      const onThumb = localX >= spring.x && localX <= spring.x + segW;
      grabOffset = onThumb ? localX - spring.x : segW / 2;
      try {
        track.setPointerCapture(pointerId);
      } catch {
        /* Synthetic pointer events may not carry an active capture id. */
      }
      track.classList.add("dragging");
      spring.dragging = true;
      spring.targetLift = 1;
      spring.targetX = rawXFromClient(event.clientX);
      recordSample(spring.targetX, downTime);
      startLoop();
    });
    track.addEventListener("pointermove", (event) => {
      if (!spring.dragging || event.pointerId !== pointerId) return;
      if (Math.abs(event.clientX - downX) > 4) moved = true;
      spring.targetX = rawXFromClient(event.clientX);
      recordSample(spring.targetX, performance.now());
      startLoop();
    });
    const finishPointer = (event, cancelled = false) => {
      if (!spring.dragging || event.pointerId !== pointerId) return;
      spring.dragging = false;
      spring.targetLift = 0;
      track.classList.remove("dragging");
      try {
        track.releasePointerCapture(pointerId);
      } catch {
        /* Already released. */
      }
      const { segW, pad } = geometry();
      const rect = track.getBoundingClientRect();
      let targetIdx;
      if (cancelled) {
        targetIdx = current.activeIndex;
      } else if (!moved && performance.now() - downTime < 260) {
        targetIdx = Math.floor((event.clientX - rect.left - pad) / segW);
      } else {
        const v = pointerVelocity();
        spring.vx = v;
        targetIdx = Math.round((spring.x + v * 0.095) / segW);
      }
      targetIdx = Math.max(0, Math.min(count - 1, targetIdx));
      current.range.value = String(targetIdx);
      paintValue(current, targetIdx, { syncSpring: true, instant: false });
      if (!cancelled) {
        clearTimeout(current.commitTimer);
        current.commitTimer = null;
        commit(current, targetIdx, { keepOpen: true }).catch(() => close());
      }
    };
    track.addEventListener("pointerup", (event) => finishPointer(event, false));
    track.addEventListener("pointercancel", (event) =>
      finishPointer(event, true),
    );

    const chosen = current.options.findIndex((option) => option.selected);
    const index = Math.max(
      0,
      chosen < 0
        ? current.options.findIndex(
            (option) => option.label === current.activeLevel,
          )
        : chosen,
    );
    current.range.value = String(index);
    current.range.addEventListener("input", () =>
      paintValue(current, Number(current.range.value), {
        syncSpring: true,
        instant: false,
      }),
    );
    current.range.addEventListener("change", () => {
      if (!current.keyboardEditing)
        commit(current, Number(current.range.value)).catch(() => close());
    });
    popup.showPopover();
    position(current);
    paintValue(current, index, { syncSpring: true, instant: true });
    current.range.focus({ preventScroll: true });
    current.button.removeAttribute("aria-busy");
    current.button.setAttribute("aria-expanded", "true");
  }
  async function openSubmenu(row, current) {
    if (!row || row.matches("[aria-disabled=true],[data-disabled]"))
      throw Error("Native menu row unavailable");
    row.focus({ preventScroll: true });
    for (const type of ["keydown", "keyup"])
      row.dispatchEvent(
        new KeyboardEvent(type, {
          key: "ArrowRight",
          code: "ArrowRight",
          keyCode: 39,
          bubbles: true,
        }),
      );
    return until(
      () =>
        [...document.querySelectorAll("[role=menu]")].find(
          (menu) =>
            menu.getAttribute("aria-labelledby") === row.id &&
            !menu.hasAttribute("data-closed"),
        ),
      current,
    );
  }
  async function openMasterEffort(current) {
    const masterMenu = await openSubmenu(current.group, current);
    const candidates = await until(() => {
      const rows = [
        ...masterMenu.querySelectorAll(
          "[data-testid=orchestrator-picker-row][data-model-base]",
        ),
      ];
      if (!rows.length) return;
      return rows.filter((row) =>
        current.origin.masterSummary.startsWith(row.dataset.modelBase + " "),
      );
    }, current);
    // Validate the exact master and current level using the host's own menu.
    const exact = candidates.find(
      (row) => row.dataset.modelBase === current.origin.master,
    );
    const row = exact || (candidates.length === 1 ? candidates[0] : null);
    if (!row) return;
    const menu = await openSubmenu(row, current);
    const master = row.dataset.modelBase;
    const activeLevel = current.origin.masterSummary.slice(master.length + 1);
    const options = await until(() => {
      const ready = rules.optionsFor(menu, "orchestrator-picker-effort");
      return ready.some((option) => option.label === activeLevel) && ready;
    }, current);
    options.forEach(({ label }) => masterLevels.add(label));
    return { menu, master, activeLevel, options };
  }
  async function acquireMenu(current) {
    document.documentElement.setAttribute("data-agpa-effort-bridge", "");
    if (current.trigger.getAttribute("aria-expanded") !== "true")
      current.trigger.click();
    current.group = await until(() => {
      const panel = document.querySelector(
        "[data-testid=model-selector-panel]",
      );
      if (!current.preferred && current.origin.masterSummary)
        return panel?.querySelector(
          "[data-testid=model-selector-orchestrator]",
        );
      return [
        ...(panel?.querySelectorAll(
          "[data-testid=model-selector-effort-group]",
        ) || []),
      ]
        .find((node) => node.dataset.modelBase === current.base)
        ?.closest("[role=menuitem]");
    }, current);
    if (!current.preferred && current.origin.masterSummary) {
      const native = await openMasterEffort(current);
      if (!native) return false;
      Object.assign(current, native);
    } else {
      current.menu = await openSubmenu(current.group, current);
      current.options = rules.optionsFor(current.menu);
    }
    return current.options.length > 0;
  }
  async function open(trigger, button, preferred, group) {
    close();
    const origin = selectedModel(trigger);
    if (!origin || !trigger.isConnected) return;
    const current = {
      trigger,
      button,
      origin,
      base:
        group?.querySelector("[data-testid=model-selector-effort-group]")
          ?.dataset.modelBase || origin.base,
      preferred,
      group,
      activeLevel: origin.effortLabel,
    };
    session = current;
    button?.setAttribute("aria-busy", "true");
    document.documentElement.setAttribute("data-agpa-effort-bridge", "");
    try {
      const acquired = await acquireMenu(current);
      if (!acquired) {
        fallback(current);
        return;
      }
      if (preferred) {
        const index = current.options.findIndex(
          (option) => option.value === preferred,
        );
        if (index < 0) {
          fallback(current, false);
          return;
        }
        await commit(current, index);
      } else {
        showSlider(current);
      }
    } catch {
      // Slow or interrupted native rendering is transient, not proof that the
      // model lacks effort support. Keep the control available for another try.
      fallback(current, false);
    }
  }
  function hideNativeEfforts() {
    for (const menu of document.querySelectorAll("[role=menu]")) {
      const group = document.getElementById(
        menu.getAttribute("aria-labelledby"),
      );
      const base = group?.querySelector(
        "[data-testid=model-selector-effort-group]",
      )?.dataset.modelBase;
      if (
        !base ||
        !menu.querySelector("[data-testid=model-selector-effort-option]")
      )
        continue;
      if (unsupported.has(base) || !rules.optionsFor(menu).length) {
        mark(group, "data-agpa-keep-effort-chevron");
        continue;
      }
      mark(menu, "data-agpa-native-effort-menu");
      mark(group, "data-agpa-native-model-row");
      if (!session && menu.contains(document.activeElement))
        group.focus({ preventScroll: true });
    }
  }
  function apply() {
    scheduled = false;
    if (stopped) return;
    if (session && !session.committing) {
      const selected = selectedModel(session.trigger);
      if (
        !session.trigger.isConnected ||
        (session.popup && !sameSelection(selected, session.origin))
      ) {
        close({ native: false });
      } else if (session.popup) {
        if (
          session.menu &&
          (!session.menu.isConnected ||
            session.trigger.getAttribute("aria-expanded") !== "true")
        ) {
          releaseNativeBridge(session);
        } else if (session.closingNative) {
          if (
            session.trigger.getAttribute("aria-expanded") !== "true" &&
            !document.querySelector("[data-testid=model-selector-panel]")
          ) {
            session.closingNative = false;
            document.documentElement.removeAttribute("data-agpa-effort-bridge");
          }
        } else if (
          !session.menu &&
          session.trigger.getAttribute("aria-expanded") === "true"
        ) {
          close({ native: false });
        }
      }
    }
    for (const [trigger, button] of controls) {
      const selection = trigger.isConnected && selectedModel(trigger);
      if (
        !selection ||
        !(selection.effortLabel || selection.masterSummary) ||
        unsupported.has(selection.base)
      ) {
        button.remove();
        controls.delete(trigger);
        trigger.querySelector("[data-agpa-master-label]")?.remove();
        trigger
          .querySelector("[data-agpa-effort-suffix]")
          ?.removeAttribute("data-agpa-effort-suffix");
      }
    }
    for (const trigger of document.querySelectorAll(
      "[data-testid=model-selector-trigger]",
    )) {
      const selection = selectedModel(trigger);
      const permission = (() => {
        let root = trigger.parentElement;
        while (root && !root.classList.contains("@container/input-footer"))
          root = root.parentElement;
        return root?.querySelector(
          "[data-testid=permissions-selector-trigger]",
        );
      })();
      const layout = rules.layoutFor(trigger, permission);
      if (layout) {
        mark(layout.footer, "data-agpa-composer-footer");
        for (const node of layout.flatten) mark(node, "data-agpa-footer-flat");
        for (const node of layout.tail) mark(node, "data-agpa-footer-tail");
        mark(trigger, "data-agpa-footer-model");
        mark(permission, "data-agpa-footer-permission");
      }
      syncSwarm(trigger);
      if (
        !selection ||
        !(selection.effortLabel || selection.masterSummary) ||
        unsupported.has(selection.base)
      )
        continue;
      let button = controls.get(trigger);
      if (!button) {
        button = element("button", {
          type: "button",
          class: "agpa-effort-trigger",
          "aria-haspopup": "dialog",
          "aria-expanded": "false",
        });
        const label = element("span", { class: "agpa-effort-label" }),
          arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        for (const [key, value] of Object.entries({
          width: 10,
          height: 10,
          viewBox: "0 0 14 14",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.4",
          "aria-hidden": "true",
        }))
          arrow.setAttribute(key, value);
        const path = document.createElementNS(arrow.namespaceURI, "path");
        path.setAttribute("d", "M3 8.5 7 4.5 11 8.5");
        arrow.append(path);
        button.append(label, arrow);
        button.addEventListener("pointerdown", (event) =>
          event.preventDefault(),
        );
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          session?.trigger === trigger
            ? close({ focus: true })
            : open(trigger, button);
        });
        trigger.after(button);
        controls.set(trigger, button);
      }
      const label = selection.effortLabel || t("Reasoning effort");
      if (button.firstElementChild.textContent !== label)
        button.firstElementChild.textContent = label;
      button.setAttribute(
        "aria-label",
        selection.effortLabel
          ? t("Reasoning effort: {effort}", { effort: label })
          : t("Reasoning effort"),
      );
      button.toggleAttribute("data-agpa-high-effort", /^high$/i.test(label));
      button.toggleAttribute(
        "data-agpa-extra-effort",
        /^extra(?: high)?$/i.test(label),
      );
      button.title = t("Reasoning effort");
      button.disabled = trigger.disabled;
      let masterLabel = trigger.querySelector("[data-agpa-master-label]");
      if (selection.master && selection.suffix) {
        if (!masterLabel)
          masterLabel = element("span", {
            "data-agpa-master-label": "",
            "aria-hidden": "true",
          });
        if (masterLabel.textContent !== " " + selection.master)
          masterLabel.textContent = " " + selection.master;
        if (masterLabel.previousElementSibling !== selection.suffix)
          selection.suffix.after(masterLabel);
      } else {
        masterLabel?.remove();
      }
      selection.suffix?.toggleAttribute(
        "data-agpa-effort-suffix",
        !!selection.effortLabel,
      );
    }
    for (const [trigger, control] of swarmControls) {
      if (trigger.isConnected && swarm.editorFor(trigger)) continue;
      control.group.remove();
      control.menu.remove();
      control.error?.remove();
      swarmControls.delete(trigger);
    }
    hideNativeEfforts();
  }
  function schedule() {
    if (!scheduled && !stopped) {
      scheduled = true;
      queueMicrotask(apply);
    }
  }
  const modes = [
    { id: "swarm", icon: "🐝", label: "Swarm" },
    { id: "boost", icon: "🚀", label: "Boost" },
    { id: "teamwork", image: teamworkIcon, label: "Teamwork" },
  ];
  function modeIcon(mode) {
    return mode.image
      ? element("img", { src: mode.image, alt: "", width: "16", height: "16" })
      : document.createTextNode(mode.icon || "");
  }
  function syncSwarm(trigger) {
    if (!swarm.editorFor(trigger)) return;
    let control = swarmControls.get(trigger);
    if (!control) {
      const group = element("div", { class: "agpa-multi-agent" });
      const button = element("button", {
        type: "button",
        class: "agpa-swarm-trigger",
        "data-agpa-swarm-trigger": "",
      });
      const glyph = element("span", {
        class: "agpa-mode-icon",
        "aria-hidden": "true",
      });
      button.append(glyph);
      const arrow = element("button", {
        type: "button",
        class: "agpa-multi-agent-arrow",
        "aria-label": t("Multi-agent modes"),
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        title: t("Multi-agent modes"),
      });
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 12 12");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("d", "M3 4.5 6 7.5 9 4.5");
      svg.append(path);
      arrow.append(svg);
      const menu = element("div", {
        class: "agpa-multi-agent-menu",
        popover: "auto",
        role: "menu",
        "aria-label": t("Multi-agent modes"),
      });
      const heading = element(
        "div",
        {
          class: "agpa-multi-agent-heading",
          "aria-hidden": "true",
        },
        t("Multi-agent modes"),
      );
      menu.append(heading);
      const rows = [];
      menu.id = "agpa-modes-" + crypto.randomUUID();
      arrow.setAttribute("popoverTarget", menu.id);
      arrow.setAttribute("aria-controls", menu.id);
      function positionMenu() {
        const rect = arrow.getBoundingClientRect();
        menu.style.left =
          Math.max(
            8,
            Math.min(
              rect.right - menu.offsetWidth,
              innerWidth - menu.offsetWidth - 8,
            ),
          ) + "px";
        menu.style.top =
          (rect.top >= menu.offsetHeight + 8
            ? rect.top - menu.offsetHeight - 6
            : Math.min(rect.bottom + 6, innerHeight - menu.offsetHeight - 8)) +
          "px";
      }
      menu.addEventListener("beforetoggle", (event) => {
        if (event.newState === "open") close();
      });
      menu.addEventListener("toggle", () => {
        const open = menu.matches(":popover-open");
        arrow.setAttribute("aria-expanded", String(open));
        if (open) {
          positionMenu();
          (menu.querySelector('[aria-checked="true"]') || rows[0]).focus();
        }
      });
      menu.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          menu.hidePopover();
          arrow.focus();
          return;
        }
        const index = rows.indexOf(document.activeElement);
        if (event.key === "ArrowDown") rows[(index + 1) % rows.length].focus();
        else if (event.key === "ArrowUp")
          rows[(index + rows.length - 1) % rows.length].focus();
        else if (event.key === "Home") rows[0].focus();
        else if (event.key === "End") rows.at(-1).focus();
        else return;
        event.preventDefault();
        event.stopPropagation();
      });
      async function toggle(mode) {
        if (modeBusy) return;
        if (menu.matches(":popover-open")) menu.hidePopover();
        close();
        modeBusy = trigger;
        control.error?.remove();
        control.error = null;
        schedule();
        try {
          const changed = await swarm
            .set(trigger, !swarm.active(trigger, mode), mode)
            .catch(() => false);
          if (changed || !button.isConnected) return;
          control.error = element(
            "span",
            { role: "status", class: "agpa-swarm-error" },
            t("Could not change the mode. Use /{mode} in the message input.", {
              mode,
            }),
          );
          group.after(control.error);
        } finally {
          modeBusy = null;
          schedule();
        }
      }
      for (const mode of modes) {
        const item = element("button", {
          type: "button",
          role: "menuitemcheckbox",
          "aria-checked": "false",
          "data-mode": mode.id,
        });
        const icon = element("span", {
          class: "agpa-mode-icon",
          "aria-hidden": "true",
        });
        icon.append(modeIcon(mode));
        item.append(icon, mode.label);
        item.addEventListener("click", () => toggle(mode.id));
        rows.push(item);
        menu.append(item);
      }
      control = {
        group,
        button,
        glyph,
        arrow,
        menu,
        positionMenu,
        rows,
        displayedMode: null,
        error: null,
      };
      swarmControls.set(trigger, control);
      group.append(button, arrow);
      trigger.after(group);
      document.body.append(menu);
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      button.addEventListener("click", () => toggle(control.displayedMode.id));
    }
    const active = modes.find(({ id }) => swarm.active(trigger, id));
    const displayed = active || modes[0];
    if (control.displayedMode !== displayed) {
      control.displayedMode = displayed;
      control.glyph.replaceChildren(modeIcon(displayed));
      control.button.setAttribute("aria-label", displayed.label);
      control.button.title = displayed.label + " (/" + displayed.id + ")";
    }
    const menuLabel = t("Multi-agent modes");
    const heading = control.menu.firstElementChild;
    if (heading.textContent !== menuLabel) {
      heading.textContent = menuLabel;
      control.menu.setAttribute("aria-label", menuLabel);
      control.arrow.setAttribute("aria-label", menuLabel);
      control.arrow.title = menuLabel;
    }
    const pressed = String(Boolean(active));
    if (control.button.getAttribute("aria-pressed") !== pressed)
      control.button.setAttribute("aria-pressed", pressed);
    for (const item of control.rows)
      item.setAttribute(
        "aria-checked",
        String(swarm.active(trigger, item.dataset.mode)),
      );
    control.arrow.toggleAttribute(
      "data-active",
      Boolean(active && active.id !== "swarm"),
    );
    control.arrow.disabled = control.button.disabled =
      trigger.disabled || Boolean(modeBusy);
    control.button.toggleAttribute("aria-busy", modeBusy === trigger);
  }
  function click(event) {
    if (
      bypass ||
      session ||
      event.target.closest?.("[data-agpa-model-ui],[data-agpa-effort-ui]")
    )
      return;
    const option =
      event.target.closest?.("[data-testid=model-selector-effort-option]") ||
      event.target
        .closest?.("[role=menuitemradio]")
        ?.querySelector("[data-testid=model-selector-effort-option]");
    if (option) {
      const menu = option.closest("[role=menu]"),
        group = document.getElementById(menu?.getAttribute("aria-labelledby"));
      const base = group?.querySelector(
        "[data-testid=model-selector-effort-group]",
      )?.dataset.modelBase;
      if (base && !option.closest("[aria-disabled=true],[data-disabled]"))
        setTimeout(() => {
          const trigger = [
            ...document.querySelectorAll(
              "[data-testid=model-selector-trigger]",
            ),
          ].find((node) => selectedModel(node)?.base === base);
          if (selectedModel(trigger)?.effortLabel === option.textContent.trim())
            remember(base, option.dataset.effort).catch(() => {});
        }, 80);
      return;
    }
    const group = event.target.closest?.("[role=menuitem][aria-haspopup=menu]");
    const base = group?.querySelector(
        "[data-testid=model-selector-effort-group]",
      )?.dataset.modelBase,
      preferred = base && saved(base);
    if (
      !preferred ||
      unsupported.has(base) ||
      group.getAttribute("aria-disabled") === "true" ||
      group.hasAttribute("data-disabled")
    )
      return;
    const trigger = document.querySelector(
      "[data-testid=model-selector-trigger][aria-expanded=true]",
    );
    if (!trigger) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    open(trigger, controls.get(trigger), preferred, group);
  }
  // The host's click selects the master with its native effort. Only the
  // dedicated slider should open the third level of the picker.
  const masterRowSelector = "[data-testid=orchestrator-picker-row]";
  function composerOrchestratorRow(target) {
    const row = target?.closest?.(masterRowSelector);
    if (!row) return null;
    const menu = row.closest("[role=menu]");
    const ownerId = menu?.getAttribute("aria-labelledby");
    const owner = ownerId ? document.getElementById(ownerId) : null;
    if (
      owner?.matches("[data-testid=model-selector-orchestrator]") ||
      (!owner && document.querySelector("[data-testid=model-selector-panel]"))
    )
      return row;
    return null;
  }
  const masterHoverEvents = [
    "pointerover",
    "pointerenter",
    "pointermove",
    "mouseover",
    "mouseenter",
    "mousemove",
  ];
  function suppressMasterHover(event) {
    if (!session && composerOrchestratorRow(event.target))
      event.stopImmediatePropagation();
  }
  function outsidePointerDown(event) {
    const current = session;
    if (!current?.popup) return;
    const target = event.target;
    if (
      target instanceof Node &&
      (current.popup.contains(target) || current.button?.contains(target))
    )
      return;
    close();
  }
  function keyboard(event) {
    const current = session;
    const master = !current && composerOrchestratorRow(event.target);
    if (master && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const submenuKey =
        getComputedStyle(master).direction === "rtl"
          ? "ArrowLeft"
          : "ArrowRight";
      if ([submenuKey, "Enter", " "].includes(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (
          event.key !== submenuKey &&
          !event.repeat &&
          !master.matches("[aria-disabled=true],[data-disabled]")
        )
          master.click();
        return;
      }
    }
    if (current?.popup && event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      close({ focus: true });
      return;
    }
    if (current?.popup && event.target.closest?.("[data-agpa-effort-ui]")) {
      if (
        event.target === current.range &&
        [
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "Home",
          "End",
        ].includes(event.key)
      ) {
        current.keyboardEditing = true;
        event.stopImmediatePropagation();
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        event.stopImmediatePropagation();
        const extraButton = current.popup.querySelector("button");
        (event.target === current.range && extraButton
          ? extraButton
          : current.range
        ).focus();
        return;
      }
    }
    // CSS ordering does not change DOM Tab order. Match the visible toolbar order.
    if (event.key !== "Tab" || event.ctrlKey || event.altKey || event.metaKey)
      return;
    const nativeGroup = event.target.closest?.("[data-agpa-native-model-row]");
    if (nativeGroup && event.key === "ArrowRight" && !session) {
      event.preventDefault();
      event.stopImmediatePropagation();
      nativeGroup.click();
      return;
    }
    const footer = event.target.closest?.("[data-agpa-composer-footer]");
    if (!footer || document.querySelector("[role=menu][data-open]")) return;
    const buttons = [...footer.querySelectorAll("button:not(:disabled)")]
      .filter((node) => node.tabIndex >= 0 && node.getClientRects().length)
      .sort(
        (a, b) =>
          a.getBoundingClientRect().top - b.getBoundingClientRect().top ||
          a.getBoundingClientRect().left - b.getBoundingClientRect().left,
      );
    const index = buttons.indexOf(event.target),
      next = index + (event.shiftKey ? -1 : 1);
    if (index >= 0 && next >= 0 && next < buttons.length) {
      event.preventDefault();
      event.stopImmediatePropagation();
      buttons[next].focus();
    }
  }
  function keyup(event) {
    if (session?.keyboardEditing && event.target === session.range) {
      session.keyboardEditing = false;
      event.stopImmediatePropagation();
      commit(session, Number(session.range.value)).catch(() => close());
    }
  }
  const style = element("style");
  style.textContent = `
  [data-agpa-composer-footer]{align-items:center!important;gap:4px!important;flex-wrap:wrap}
  [data-agpa-footer-flat]{display:contents!important}
  [data-agpa-footer-model]{order:20;margin-inline-start:auto;height:28px!important;display:inline-flex!important;align-items:center!important;gap:5px!important;color:var(--foreground,#0a0a0c)!important;font-size:12px!important;line-height:16px!important;font-weight:500;max-width:min(52%,320px)!important}
  [data-agpa-footer-permission]{order:1}
  [data-agpa-footer-tail]{order:40}
  [data-agpa-effort-suffix]{display:none!important}
  [data-agpa-master-label]{color:var(--muted-foreground,#aaa)}
  [data-agpa-native-effort-menu]{visibility:hidden!important;pointer-events:none!important}
  /* The picker mounts before lazy effort submenus. Hide the native level on first paint. */
  [data-testid=model-selector-panel] [data-testid=model-selector-effort-group]+span.shrink-0:not(.rounded-full,[data-tooltip-id]):not(:has(*)),
  [data-agpa-native-model-row] [data-testid=model-selector-effort-group]+span{display:none!important}
  [data-testid=model-selector-panel] [role=menuitem]:has([data-testid=model-selector-effort-group]):not([data-agpa-keep-effort-chevron])
  > span:has(> svg path[d^="M517.85-480l-184-184"]){display:none!important}
  body:has([data-testid=model-selector-panel]) [data-testid=orchestrator-picker-row] > span:has(> svg path[d^="M517.85-480l-184-184"]){
    visibility:hidden!important;pointer-events:none!important
  }
  body:has([data-testid=model-selector-panel]) [data-testid=orchestrator-picker-row] > span > span.shrink-0:not(:has(*)),
  :root:not([data-agpa-effort-bridge]) body:has([data-testid=model-selector-panel]) [role=menu]:has([data-testid=orchestrator-picker-effort]){
    display:none!important
  }
  body:has([data-testid=model-selector-panel]) [data-testid=orchestrator-picker-row]:hover:not([data-disabled],[aria-disabled=true]){
    background:var(--secondary,#303030)
  }
  .agpa-effort-trigger{display:inline-flex;align-items:center;justify-content:center;gap:3px;order:21;height:28px;flex-shrink:0;border:0;border-radius:999px;background:transparent;color:var(--muted-foreground,#71717a);font:500 12px/16px system-ui,-apple-system,sans-serif;padding:0 8px;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}
  .agpa-effort-trigger[aria-busy=true]{cursor:progress;opacity:.7}
  .agpa-effort-trigger:hover,.agpa-effort-trigger[aria-expanded=true]{background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c)}
  .agpa-effort-trigger:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:2px}.agpa-effort-trigger:disabled{opacity:.5;cursor:default}
  .agpa-multi-agent{order:22;display:inline-flex;align-items:center;height:28px;flex:none;border-radius:999px}
  .agpa-swarm-trigger{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;flex:none;border:0;border-radius:999px;background:transparent;color:inherit;font:14px/1 system-ui;cursor:pointer;transition:background .15s}
  .agpa-mode-icon{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;line-height:1;flex:none}.agpa-mode-icon img{display:block;width:15px;height:15px;object-fit:contain}
  .agpa-swarm-trigger[aria-pressed=false]>span{opacity:.65}.agpa-swarm-trigger:hover,.agpa-swarm-trigger[aria-pressed=true]{background:#e3ad2426}.agpa-swarm-trigger[aria-pressed=true]{box-shadow:inset 0 0 0 1px #e3ad2466}.agpa-swarm-trigger:focus-visible{outline:2px solid var(--primary,#2f75c3)}.agpa-swarm-trigger[aria-busy]{cursor:progress}.agpa-swarm-error{order:50;color:#dc2626;font-size:11px;flex-basis:100%;padding:4px 8px}
  .agpa-multi-agent-arrow{display:inline-flex;align-items:center;justify-content:center;width:20px;height:28px;border:0;border-radius:999px;background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer;padding:0;transition:background .15s,color .15s}
  .agpa-multi-agent-arrow svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
  .agpa-multi-agent-arrow:is(:hover,[aria-expanded=true]){background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c)}
  .agpa-multi-agent-arrow[data-active]{color:#c78b10}
  .agpa-multi-agent-arrow:focus-visible,.agpa-multi-agent-menu button:focus-visible{outline:2px solid var(--primary,#2f75c3);outline-offset:-2px}
  .agpa-multi-agent-menu{position:fixed;inset:auto;margin:0;padding:4px;min-width:144px;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:12px;background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);box-shadow:0 8px 24px rgba(0,0,0,.14)}
  .agpa-multi-agent-heading{padding:5px 8px 4px;color:var(--muted-foreground,#71717a);font:500 11px/1.35 system-ui,-apple-system,sans-serif}
  .agpa-multi-agent-menu button{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:none;color:var(--foreground,#0a0a0c);font:13px/1.35 system-ui,-apple-system,sans-serif;text-align:start;cursor:pointer}
  .agpa-multi-agent-menu button:is(:hover,:focus-visible){background:var(--secondary,rgba(10,10,12,.06))}
  .agpa-multi-agent-menu button[aria-checked=true]::after{content:"✓";margin-inline-start:auto;color:var(--primary,#2f75c3);font-weight:600}
  :root[data-agpa-effort-bridge] [role=menu],
  :root[data-agpa-effort-bridge] [data-testid=model-selector-panel]{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
  .agpa-effort-popup{--effort-track:color-mix(in srgb,var(--foreground,#0a0a0c) 6.5%,var(--card,var(--background,#fff)));--effort-thumb:var(--card,var(--background,#fff));--effort-thumb-border:color-mix(in srgb,var(--foreground,#0a0a0c) 10%,transparent);--effort-thumb-shadow:0 2px 7px rgba(15,23,42,.12),0 1px 2px rgba(15,23,42,.06);--effort-thumb-drag-shadow:0 7px 18px rgba(15,23,42,.18),0 2px 5px rgba(15,23,42,.1);--effort-high-fg:var(--primary,#2563eb);--effort-high-border:color-mix(in srgb,var(--primary,#2563eb) 30%,transparent);--effort-high-thumb:color-mix(in srgb,var(--primary,#2563eb) 9%,var(--effort-thumb));--effort-extra-fg:#7c3aed;--effort-extra-border:rgba(124,58,237,.3);--effort-extra-thumb:color-mix(in srgb,#a464f6 10%,var(--effort-thumb));position:fixed;inset:auto;margin:0;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box;padding:4px;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:16px;background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);font:12px/1.4 system-ui,-apple-system,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.14),0 2px 6px rgba(0,0,0,.05);pointer-events:auto!important;opacity:1!important;visibility:visible!important;overflow:visible;transition:border-color .22s ease}
  :is(:root.dark,:root[data-theme="dark"]) .agpa-effort-popup{--effort-track:color-mix(in srgb,#000 32%,var(--card,#1d1f24));--effort-thumb:color-mix(in srgb,#fff 10%,var(--card,#1d1f24));--effort-thumb-border:rgba(255,255,255,.12);--effort-thumb-shadow:0 2px 8px rgba(0,0,0,.44),0 1px 2px rgba(0,0,0,.3);--effort-thumb-drag-shadow:0 9px 22px rgba(0,0,0,.58),0 2px 6px rgba(0,0,0,.4);--effort-high-fg:var(--primary,#60a5fa);--effort-extra-fg:#d4b1ff;--effort-extra-border:rgba(164,100,246,.38);--effort-extra-thumb:color-mix(in srgb,#a464f6 18%,var(--effort-thumb));box-shadow:0 16px 38px rgba(0,0,0,.54),0 2px 8px rgba(0,0,0,.32)}
  .agpa-effort-trigger[data-agpa-high-effort]{color:var(--primary,#2563eb);background:color-mix(in srgb,var(--primary,#2563eb) 11%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--primary,#2563eb) 26%,transparent)}
  .agpa-effort-trigger[data-agpa-high-effort]:is(:hover,[aria-expanded=true]){background:color-mix(in srgb,var(--primary,#2563eb) 18%,transparent)}
  .agpa-effort-trigger[data-agpa-extra-effort]{color:#d4b1ff;background:#8f46df1f;box-shadow:inset 0 0 0 1px #8f46df3d}
  :is(:root.light,:root[data-theme="light"]) .agpa-effort-trigger[data-agpa-extra-effort]{color:#7c3aed}
  .agpa-effort-trigger[data-agpa-extra-effort]:is(:hover,[aria-expanded=true]){background:#8f46df33}
  .agpa-effort-popup[data-agpa-high-effort]{border-color:var(--effort-high-border);--effort-color:var(--effort-high-fg)}
  .agpa-effort-popup[data-agpa-extra-effort]{border-color:var(--effort-extra-border);--effort-color:#a464f6}
  .agpa-effort-popup::backdrop{background:transparent}
  .agpa-effort-track{position:relative;display:grid;grid-template-columns:repeat(var(--agpa-stop-count,4),minmax(var(--agpa-stop-min,62px),1fr));align-items:center;padding:3px;border-radius:12px;background:var(--effort-track);touch-action:none;cursor:grab;user-select:none;overflow:visible}
  .agpa-effort-track.dragging{cursor:grabbing}
  .agpa-effort-track:has(input:focus-visible){outline:2px solid var(--primary,#2f75c3);outline-offset:2px}
  .agpa-effort-track input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none;z-index:0}
  .agpa-effort-thumb{position:absolute;top:3px;bottom:3px;left:3px;border-radius:9px;background:var(--effort-thumb);border:1px solid var(--effort-thumb-border);box-shadow:var(--effort-thumb-shadow);pointer-events:none;z-index:1;will-change:transform;transform-origin:center center;transition:background .2s ease,border-color .2s ease,box-shadow .18s ease}
  .agpa-effort-track.dragging .agpa-effort-thumb{box-shadow:var(--effort-thumb-drag-shadow)}
  .agpa-effort-popup[data-agpa-high-effort] .agpa-effort-thumb{background:var(--effort-high-thumb);border-color:var(--effort-high-border)}
  .agpa-effort-popup[data-agpa-extra-effort] .agpa-effort-thumb{background:var(--effort-extra-thumb);border-color:var(--effort-extra-border)}
  .agpa-effort-stop{position:relative;z-index:2;height:32px;padding:0 11px;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;font:500 12px/1 system-ui,-apple-system,sans-serif;color:var(--muted-foreground,#71717a);white-space:nowrap;pointer-events:none;transition:color .16s ease}
  .agpa-effort-stop::after{content:attr(data-label);font-weight:600;height:0;overflow:hidden;visibility:hidden;user-select:none;pointer-events:none}
  .agpa-effort-stop[data-active]{color:var(--foreground,#0a0a0c);font-weight:600}
  .agpa-effort-stop[data-tone=high][data-active]{color:var(--effort-high-fg)}
  .agpa-effort-stop[data-tone=extra][data-active]{color:var(--effort-extra-fg)}
  .agpa-effort-dots{position:absolute;width:0;height:0;overflow:hidden;pointer-events:none}
  `;
  document.head.append(style);
  const observer = new MutationObserver((records) => {
    if (
      records.some((record) => {
        const target =
          record.target.nodeType === 1
            ? record.target
            : record.target.parentElement;
        if (target?.closest("[data-agpa-effort-ui]")) return false;
        const nodes = [...record.addedNodes, ...record.removedNodes];
        if (
          nodes.length &&
          nodes.every(
            (node) =>
              node.nodeType === 1 && node.hasAttribute("data-agpa-effort-ui"),
          )
        )
          return false;
        return (
          session?.closingNative ||
          target?.closest(
            "[data-testid=model-selector-trigger],[data-testid=model-selector-panel],[role=menu],[contenteditable=true]",
          ) ||
          nodes.some(
            (node) =>
              node.nodeType === 1 &&
              (node.matches(
                "[data-testid=model-selector-trigger],[data-testid=model-selector-panel],[data-testid=permissions-selector-trigger],[role=menu],[contenteditable=true]",
              ) ||
                node.querySelector(
                  "[data-testid=model-selector-trigger],[data-testid=model-selector-panel],[data-testid=permissions-selector-trigger],[role=menu],[contenteditable=true]",
                )),
          )
        );
      })
    )
      schedule();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "aria-label", "disabled"],
  });
  document.addEventListener("pointerdown", outsidePointerDown, true);
  document.addEventListener("click", click, true);
  for (const event of masterHoverEvents)
    window.addEventListener(event, suppressMasterHover, true);
  window.addEventListener("keydown", keyboard, true);
  window.addEventListener("keyup", keyup, true);
  const reposition = () => {
    if (session) {
      position(session);
      session.snapTo?.(session.activeIndex ?? 0, true);
    }
    for (const control of swarmControls.values())
      if (control.menu.matches(":popover-open")) control.positionMenu();
  };
  window.addEventListener("resize", reposition);
  window.addEventListener("scroll", reposition, true);
  const unsubscribe = i18n.subscribe(schedule);
  globalThis.__AGModelControls = {
    version: VERSION,
    status: () => ({
      controls: controls.size,
      open: !!session?.popup,
      unsupported: [...unsupported],
      modeBusy,
    }),
    destroy() {
      stopped = true;
      close();
      swarm.destroy();
      observer.disconnect();
      unsubscribe();
      document.removeEventListener("pointerdown", outsidePointerDown, true);
      document.removeEventListener("click", click, true);
      for (const event of masterHoverEvents)
        window.removeEventListener(event, suppressMasterHover, true);
      window.removeEventListener("keydown", keyboard, true);
      window.removeEventListener("keyup", keyup, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      for (const [trigger, button] of controls) {
        button.remove();
        trigger.querySelector("[data-agpa-master-label]")?.remove();
      }
      controls.clear();
      style.remove();
      for (const { group, menu, error } of swarmControls.values()) {
        group.remove();
        menu.remove();
        error?.remove();
      }
      swarmControls.clear();
      for (const attribute of attributes)
        for (const node of document.querySelectorAll("[" + attribute + "]"))
          node.removeAttribute(attribute);
      delete globalThis.__AGModelControls;
    },
  };
  schedule();
})();
