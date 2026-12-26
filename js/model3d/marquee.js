// Retângulo de seleção, como na Lousa: botão direito na cena 3D, esquerdo no esboço.
// esquerda → direita (amarelo) pega o que tocar; direita → esquerda (azul) só o que ficar inteiro dentro.

// Algum pedaço do segmento a–b está dentro do retângulo? (recorte de Liang-Barsky)
export const segmentHits = (a, b, box) => {
  let from = 0, to = 1;
  for (const [axis, min, max] of [[0, box.left, box.right], [1, box.top, box.bottom]]) {
    const start = a[axis], delta = b[axis] - a[axis];
    if (!delta) { if (start < min || start > max) return false; continue; }
    const t1 = (min - start) / delta, t2 = (max - start) / delta;
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
    if (from > to) return false;
  }
  return true;
};
export const contains = (box, [x, y]) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

// box vem em pixels a partir do canto do canvas; `drag` é o mesmo objeto durante um arraste inteiro
export function createMarquee({ el, canvas, enabled, onDrag, signal, button = 2 }) {
  const held = button === 2 ? 2 : 1; // bit do botão em e.buttons
  const node = document.createElement("div");
  node.className = "m3d-marquee";
  node.hidden = true;
  el.appendChild(node);
  signal?.addEventListener("abort", () => node.remove());
  let drag = null;

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const stop = () => {
    drag = null;
    node.hidden = true;
  };
  // Na captura, para valer mesmo quando quem usa a cena interrompe o evento
  const options = { capture: true, signal };

  el.addEventListener("pointerdown", (e) => {
    if (e.target !== canvas || e.button !== button || e.pointerType === "touch" || !enabled(e)) return;
    drag = { id: e.pointerId, from: local(e), moved: false };
  }, options);
  window.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!(e.buttons & held)) return stop();
    const [x, y] = local(e), [x0, y0] = drag.from;
    if (!drag.moved) {
      if (Math.hypot(x - x0, y - y0) <= 5) return;
      drag.moved = true;
      canvas.setPointerCapture?.(e.pointerId);
    }
    const box = { left: Math.min(x, x0), right: Math.max(x, x0), top: Math.min(y, y0), bottom: Math.max(y, y0) };
    const full = x < x0;
    Object.assign(node.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
    node.classList.toggle("is-full", full);
    node.hidden = false;
    onDrag(box, full, e.shiftKey || e.ctrlKey || e.metaKey, drag);
  }, options);
  window.addEventListener("pointerup", (e) => { if (drag && e.pointerId === drag.id) stop(); }, options);
  window.addEventListener("pointercancel", stop, options);

  return { active: () => !!drag?.moved };
}
