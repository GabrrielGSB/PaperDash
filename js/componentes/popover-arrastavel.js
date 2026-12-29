/* A barrinha que aparece ao selecionar um texto, na Trilha de Seções e no leitor de PDF: arrasta-se, e a posição fica guardada. */

function getSecPopoverOffset(key = "paperdash-secoes-balao") {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.dx === "number" && typeof parsed?.dy === "number" &&
      Number.isFinite(parsed.dx) && Number.isFinite(parsed.dy)) {
      return parsed;
    }
  } catch (_) { }
  return null;
}

function saveSecPopoverOffset(dx, dy, key = "paperdash-secoes-balao") {
  try {
    localStorage.setItem(key, JSON.stringify({
      dx: Math.round(dx),
      dy: Math.round(dy)
    }));
  } catch (_) { }
}

// Barra de cores arrastável (Trilha de Seções e Leitor de PDF): solta e ela passa a abrir ali.
// onMove(left, top), se houver, é chamada a cada passo do arrasto
function bindDraggableSelectionPopover(popEl, onDrop, onMove) {
  if (!popEl) return;
  let popDrag = null;
  let suppressClickUntil = 0;

  popEl.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  popEl.addEventListener("dragstart", (e) => e.preventDefault());

  popEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const r = popEl.getBoundingClientRect();
    popDrag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: r.left,
      origTop: r.top,
      dragging: false
    };
  });

  window.addEventListener("pointermove", (e) => {
    if (!popDrag || e.pointerId !== popDrag.pointerId) return;
    const dx = e.clientX - popDrag.startX;
    const dy = e.clientY - popDrag.startY;
    if (!popDrag.dragging) {
      if (Math.hypot(dx, dy) < 5) return;
      popDrag.dragging = true;
      popEl.style.cursor = "grabbing";
      try { popEl.setPointerCapture(e.pointerId); } catch (_) { }
    }
    const popW = popEl.offsetWidth || 220;
    const popH = popEl.offsetHeight || 38;
    const nextLeft = Math.max(12, Math.min(window.innerWidth - popW - 12, popDrag.origLeft + dx));
    const nextTop = Math.max(12, Math.min(window.innerHeight - popH - 12, popDrag.origTop + dy));
    popEl.style.left = `${Math.round(nextLeft)}px`;
    popEl.style.top = `${Math.round(nextTop)}px`;
    onMove?.(nextLeft, nextTop);
  }, true);

  const endPopDrag = (e) => {
    if (!popDrag || e.pointerId !== popDrag.pointerId) return;
    const st = popDrag;
    popDrag = null;
    popEl.style.cursor = "";
    try { popEl.releasePointerCapture(e.pointerId); } catch (_) { }
    if (!st.dragging) return;
    suppressClickUntil = Date.now() + 250;
    onDrop(parseFloat(popEl.style.left) || st.origLeft, parseFloat(popEl.style.top) || st.origTop);
  };
  window.addEventListener("pointerup", endPopDrag, true);
  window.addEventListener("pointercancel", endPopDrag, true);
}
