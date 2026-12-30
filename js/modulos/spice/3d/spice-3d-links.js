/* =========================================================================
   SPICE Studio 3D — spice-3d-links.js
   As linhas do guia de montagem: tracejadas para o que falta ligar, vermelhas
   para o que está ligado errado. São um desenho por cima da cena: destacar uma
   não redesenha nada em 3D.
   ========================================================================= */
const NS = "http://www.w3.org/2000/svg";
const make = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };

/** A distância de um ponto a um segmento, sem contar os `skip` px de cada ponta. */
export function toSegment(x, y, a, b, skip = 10) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (len <= skip * 2) return Infinity;
  const t = ((x - a.x) * dx + (y - a.y) * dy) / len;
  return t < skip || t > len - skip ? Infinity : Math.abs((x - a.x) * dy - (y - a.y) * dx) / len;
}

export function createLinks(ui) {
  const svg = make("svg", { class: "spice-3d-links", "aria-hidden": "true" }), items = new Map(); // chave → { g, link, a, b }
  ui.prepend(svg);
  let lit = null, focus = null;
  const paint = () => {
    const some = focus && [...items.values()].some((i) => i.link.ids.includes(focus)), bad = [...items.values()].some((i) => i.link.wrong);
    for (const [key, { g, link }] of items) {
      const on = key === lit || (some && link.ids.includes(focus));
      g.classList.toggle("is-lit", on);
      g.classList.toggle("is-dim", some && !on);
      g.classList.toggle("is-behind", bad && !link.wrong && !on);
    }
  };
  return {
    /** list: [{ key, wrong, ids, a, b }], com as pontas { x, z } na placa. As que somem por terem sido feitas (done) se despedem em verde. */
    set(list, done = new Set()) {
      const wanted = new Map(list.map((l) => [l.key, l]));
      for (const [key, item] of items) if (!wanted.has(key)) {
        items.delete(key);
        if (!done.has(key)) { item.g.remove(); continue; }
        item.g.setAttribute("class", "is-done");
        setTimeout(() => item.g.remove(), 360);
      }
      for (const [key, link] of wanted) {
        if (!items.has(key)) {
          const g = make("g", { class: link.wrong ? "is-wrong" : "" });
          g.append(make("line", { class: "is-edge" }), make("line"), make("circle", { class: "is-end", r: link.wrong ? 7 : 3.5 }), make("circle", { class: "is-end", r: link.wrong ? 7 : 3.5 }));
          if (link.wrong) g.append(make("circle", { class: "is-x", r: 9 }), make("path", { class: "is-cross", d: "M-3.500 -3.500l7 7M3.500 -3.500l-7 7" }));
          items.set(key, { g, link });
        }
        items.get(key).link = link;
      }
      // As erradas por cima
      for (const { g, link } of [...items.values()].sort((a, b) => !!a.link.wrong - !!b.link.wrong)) if (g.parentNode !== svg || link.wrong) svg.append(g);
      if (lit && !items.has(lit)) lit = null;
      paint();
    },
    /** Leva cada linha ao lugar. moved(link): outras pontas enquanto a peça está na mão, ou null para esconder a linha. */
    place(toPixels, moved = null) {
      for (const item of items.values()) {
        const { g, link } = item, ends = moved ? moved(link) : link, a = ends && toPixels(ends.a.x, 0, ends.a.z), b = ends && toPixels(ends.b.x, 0, ends.b.z);
        g.style.display = a && b ? "" : "none";
        item.a = a;
        item.b = b;
        if (!a || !b) continue;
        const [edge, line, p, q, x, cross] = g.children, near = link.wrong && Math.hypot(a.x - b.x, a.y - b.y) < 26;
        for (const l of [edge, line]) { l.setAttribute("x1", a.x); l.setAttribute("y1", a.y); l.setAttribute("x2", b.x); l.setAttribute("y2", b.y); l.style.display = near ? "none" : ""; }
        p.setAttribute("cx", a.x); p.setAttribute("cy", a.y); q.setAttribute("cx", b.x); q.setAttribute("cy", b.y);
        if (x) { const m = `translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2})`; x.setAttribute("transform", m); cross.setAttribute("transform", m); }
      }
    },
    /** A linha sob um ponto da área, ou null. */
    at(x, y, reach) {
      let best = null, least = reach;
      for (const { link, a, b, g } of items.values()) {
        if (!a || !b || g.style.display === "none") continue;
        const d = link.wrong ? Math.min(toSegment(x, y, a, b, 0), Math.hypot(x - (a.x + b.x) / 2, y - (a.y + b.y) / 2) - 9) : toSegment(x, y, a, b);
        if (d <= least) { least = d; best = link; }
      }
      return best;
    },
    middle(key) { const i = items.get(key); return i?.a && i.b ? { x: (i.a.x + i.b.x) / 2, y: (i.a.y + i.b.y) / 2 } : null; },
    light(key) { if (lit !== key) { lit = key; paint(); } },
    /** As linhas da peça `id` se destacam das outras. */
    focus(id) { if (focus !== id) { focus = id; paint(); } },
    dispose: () => svg.remove()
  };
}
