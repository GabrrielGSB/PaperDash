// Um canvas de mentira que pinta de verdade, ponto a ponto e sem suavizar: dá para comparar dois desenhos. Não é um teste.
// px: ponto → opacidade. Cada stroke() pinta uma vez só por onde passa, como no navegador, mesmo que se cruze.
export function paper(width = 300, height = 240) {
  const canvas = { width, height, style: {}, parentElement: null, isConnected: true, remove() {} }, px = new Map(), saved = [];
  let clip = [0, 0, width, height], next = null, path = [], at = null, spots = new Set();
  const stamp = ([x, y], r) => {
    for (let j = Math.max(clip[1], Math.floor(y - r)); j < Math.min(clip[3], y + r + 1); j++) for (let i = Math.max(clip[0], Math.floor(x - r)); i < Math.min(clip[2], x + r + 1); i++) if (Math.hypot(i + 0.5 - x, j + 0.5 - y) <= r) spots.add(j * width + i);
  };
  const ctx = {
    lineWidth: 1, globalAlpha: 1, strokes: 0,
    save() { saved.push([clip, ctx.globalAlpha]); }, restore() { [clip, ctx.globalAlpha] = saved.pop(); },
    beginPath() { path = []; next = null; }, rect(x, y, w, h) { next = [x, y, x + w, y + h]; },
    clip() { clip = [Math.max(clip[0], next[0]), Math.max(clip[1], next[1]), Math.min(clip[2], next[2]), Math.min(clip[3], next[3])]; },
    clearRect(x, y, w, h) { for (const p of [...px.keys()]) { const i = p % width, j = Math.floor(p / width); if (i >= Math.max(x, clip[0]) && i < Math.min(x + w, clip[2]) && j >= Math.max(y, clip[1]) && j < Math.min(y + h, clip[3])) px.delete(p); } },
    moveTo(x, y) { at = [x, y]; }, lineTo(x, y) { path.push([at, null, [x, y]]); at = [x, y]; }, quadraticCurveTo(a, b, x, y) { path.push([at, [a, b], [x, y]]); at = [x, y]; },
    stroke() {
      ctx.strokes += path.length;
      spots = new Set();
      for (const [a, c, b] of path) for (let i = 0; i <= 60; i++) { const t = i / 60, u = 1 - t; stamp(c ? [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]] : [u * a[0] + t * b[0], u * a[1] + t * b[1]], ctx.lineWidth / 2); }
      for (const p of spots) px.set(p, 1 - (1 - (px.get(p) || 0)) * (1 - ctx.globalAlpha));
    }
  };
  canvas.getContext = (_kind, options) => { canvas.options = options; return ctx; };
  return { canvas, ctx, px };
}

// Quantos pontos os dois desenhos têm de diferente
export function unlike(a, b) {
  return [...new Set([...a.keys(), ...b.keys()])].filter((p) => Math.abs((a.get(p) || 0) - (b.get(p) || 0)) > 1e-9).length;
}
