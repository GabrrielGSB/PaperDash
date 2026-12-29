/* Um dedo parado e dois toques com a caneta, ou a caneta parada e dois toques com um dedo: o gesto que abre o menu circular na Lousa
   e no PDF. O de dois dedos é de cada módulo.
   Muitos tablets cancelam os toques dos dedos quando a caneta encosta. Por isso, um dedo cancelado pelo sistema ainda vale como parado. */

// area(): o elemento em que o gesto vale; ready(alvo): se ele vale agora; start(): vai começar uma sequência de toques;
// tap(): o primeiro toque terminou; open(x, y): o gesto se completou
function bindPenFingerDoubleTap({ area, ready, start, tap, open }) {
  const TAP_MS = 320, PAUSE_MS = 420; // duração de um toque e espera pelo segundo
  const NEAR = { pen: 14, touch: 36 }, STILL = { pen: 10, touch: 22 }; // px: distância entre os dois toques e o quanto dá para tremer
  const PALM = 60; // um contato mais largo que isto é a mão apoiada para escrever, não um dedo
  const down = new Map(); // os que estão na tela
  let lost = null, first = null; // o dedo que o sistema cancelou e o primeiro dos dois toques
  const now = () => performance.now();
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Quem está parado, do outro tipo
  const anchorFor = (type) => {
    const held = [...down.values()].find((p) => p.type !== type && !p.tapping && !p.moved && !p.palm);
    if (held || type !== "pen" || !lost) return held;
    return now() - lost.at < (first ? 1200 : 300) ? lost : null;
  };

  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "pen" && e.pointerType !== "touch") return;
    const p = { type: e.pointerType, x: e.clientX, y: e.clientY, at: now(), moved: false, palm: e.pointerType === "touch" && Math.max(e.width || 0, e.height || 0) > PALM };
    down.set(e.pointerId, p);
    if (!area()?.contains(e.target) || !ready(e.target)) { p.moved = true; first = null; return; }
    if (!anchorFor(p.type)) { first = null; return; }
    p.tapping = true;
    p.second = !!first && first.type === p.type && p.at - first.at < PAUSE_MS && far(first, p) <= NEAR[p.type];
    if (!p.second) { first = null; start?.(); }
  }, true);

  addEventListener("pointermove", (e) => {
    const p = down.get(e.pointerId);
    if (p && far(p, { x: e.clientX, y: e.clientY }) > STILL[p.type]) p.moved = true;
  }, true);

  addEventListener("pointerup", (e) => {
    const p = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (!p?.tapping) return;
    if (p.moved || now() - p.at > TAP_MS || !anchorFor(p.type)) { first = null; return; }
    if (!p.second) {
      first = { type: p.type, x: p.x, y: p.y, at: now() };
      tap?.();
      return;
    }
    first = lost = null;
    open(p.x, p.y);
  }, true);

  addEventListener("pointercancel", (e) => {
    const p = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (p?.type === "touch" && !p.tapping && !p.moved && !p.palm) lost = { ...p, at: now() };
  }, true);
}
