// Vault order may be interleaved when a habit was added after its category.
export function grouped(items) {
  const groups = new Map();
  for (const h of items) {
    if (!groups.has(h.cat)) groups.set(h.cat, []);
    groups.get(h.cat).push(h);
  }
  return [...groups.values()].flat();
}
export function place(items, sourceId, anchorId, after) {
  const ordered = grouped(items);
  const source = ordered.find((h) => h.id === sourceId);
  const anchor = ordered.find((h) => h.id === anchorId);
  if (!source || !anchor || source === anchor) return items;
  ordered.splice(ordered.indexOf(source), 1);
  source.cat = anchor.cat;
  ordered.splice(ordered.indexOf(anchor) + Number(after), 0, source);
  return ordered;
}

// Pointer capture keeps mouse, touch and pen working across category boundaries.
// Only the grip blocks native scrolling. An ordinary tap opens the move picker.
export function enableSorting(root, canStart, commit, pick) {
  let drag,
    frame,
    blockClickUntil = 0;
  const gripOf = (e) => e.target.closest(".grip");
  function clearMark() {
    drag.anchor?.classList.remove("insert-before", "insert-after");
    drag.anchor = null;
  }
  function locate() {
    const { x, y, list, source, ghost } = drag;
    ghost.style.left =
      Math.max(6, Math.min(innerWidth - ghost.offsetWidth - 6, x - 24)) + "px";
    ghost.style.top = Math.max(0, y - 58) + "px";
    clearMark();
    const under = document.elementFromPoint(x, y);
    let anchor = under?.closest("[data-order-id]");
    let after = false;
    if (anchor) {
      const box = anchor.getBoundingClientRect();
      after = y >= box.top + box.height / 2;
    } else {
      const summary = under?.closest("summary");
      if (summary && list.contains(summary)) {
        summary.parentElement.open = true;
        anchor = summary.parentElement.querySelector("[data-order-id]");
      }
    }
    if (!anchor || !list.contains(anchor) || anchor === source) {
      ghost.textContent = source.dataset.label;
      return;
    }
    drag.anchor = anchor;
    drag.after = after;
    anchor.classList.add(after ? "insert-after" : "insert-before");
    ghost.textContent = source.dataset.label + " → " + anchor.dataset.category;
  }
  function scroll() {
    if (!drag?.ghost) return;
    const bottom = Math.min(
      innerHeight,
      document.querySelector("nav").getBoundingClientRect().top || innerHeight,
    );
    const speed = drag.y < 62 ? -10 : drag.y > bottom - 62 ? 10 : 0;
    if (speed) {
      window.scrollBy(0, speed);
      locate();
    }
    frame = requestAnimationFrame(scroll);
  }
  function lift() {
    if (!drag || drag.ghost) return;
    const ghost = document.createElement("div");
    ghost.className = "drag-label";
    document.body.append(ghost);
    drag.ghost = ghost;
    drag.source.classList.add("lifting");
    document.body.classList.add("sorting");
    locate();
    scroll();
  }
  function finish(e, save = false) {
    if (!drag || (e && e.pointerId !== drag.pointer)) return;
    const d = drag;
    clearTimeout(d.timer);
    cancelAnimationFrame(frame);
    if (save && d.ghost) {
      d.x = e.clientX;
      d.y = e.clientY;
      locate();
    }
    const target = d.anchor?.dataset.orderId;
    clearMark();
    d.source.classList.remove("lifting");
    d.ghost?.remove();
    document.body.classList.remove("sorting");
    drag = null;
    if (d.handle.hasPointerCapture(d.pointer))
      d.handle.releasePointerCapture(d.pointer);
    blockClickUntil = performance.now() + 400;
    if (!save) return;
    if (!d.ghost) pick(d.source.dataset.orderId);
    else if (target) commit(d.source.dataset.orderId, target, d.after);
  }
  root.addEventListener("pointerdown", (e) => {
    const handle = gripOf(e);
    if (!handle || !e.isPrimary || e.button !== 0 || drag || !canStart())
      return;
    const source = handle.closest("[data-order-id]");
    handle.setPointerCapture(e.pointerId);
    drag = {
      source,
      handle,
      list: source.closest("[data-sort-list]"),
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      timer: setTimeout(lift, 280),
    };
  });
  root.addEventListener("pointermove", (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (
      !drag.ghost &&
      Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 5
    )
      lift();
    if (drag.ghost) locate();
  });
  root.addEventListener("pointerup", (e) => finish(e, true));
  for (const event of ["pointercancel", "lostpointercapture"])
    root.addEventListener(event, (e) => finish(e));
  window.addEventListener("blur", () => finish());
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") finish();
  });
  root.addEventListener("contextmenu", (e) => {
    if (gripOf(e)) e.preventDefault();
  });
  document.addEventListener(
    "click",
    (e) => {
      const handle = gripOf(e);
      if (
        handle ||
        drag ||
        (e.detail &&
          performance.now() < blockClickUntil &&
          e.target.closest("[data-order-id]") &&
          e.pointerType === "touch")
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (handle && !e.detail && !drag && canStart())
          pick(handle.closest("[data-order-id]").dataset.orderId);
      }
    },
    true,
  );
}
